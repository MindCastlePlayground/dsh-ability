import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { checkRelease, downloadRelease, verifyReleaseFile } from './update-release.mjs';

const NAME = 'dsh-acp-bridge';
const STATE = Symbol.for('dsh-acp-bridge.update.v1');
const cancellable = new Set(['checking', 'downloading', 'waiting']);
const readManifest = path => JSON.parse(readFileSync(path, 'utf8'));

function installBlock(profileDir, manager) {
  if (!profileDir || typeof manager?.installBundle !== 'function') {
    return '当前环境没有可用的 DSH 插件管理器。可下载后在「插件」中添加安装包。';
  }
  let source;
  try {
    source = readManifest(join(profileDir, 'package.json')).dependencies?.[NAME];
  } catch {
    return '无法读取当前配置目录，请在「插件」中手动安装。';
  }
  if (!source) return '当前配置中没有独立安装的 AAA 插件，请在「插件」中手动安装。';
  if (/^(link:|workspace:)/i.test(source) || (/^file:/i.test(source) && !/\.tgz$/i.test(source))) {
    return '当前使用本地开发目录。为保留源码链接，仅提供下载。';
  }
  return null;
}

// DSH can unload this very module during installBundle. Keep only the live operation
// and its receipt across that replacement, scoped to this profile in this process.
export function createUpdater({
  version, stateDir, profileDir, getManager, isBusy, hasActivityTracking = () => true,
  check = checkRelease, download = downloadRelease, verify = verifyReleaseFile,
}) {
  const profiles = globalThis[STATE] ??= new Map();
  const previous = profiles.get(stateDir);
  const shared = previous?.phase === 'installing' ? previous : { phase: 'idle' };
  profiles.set(stateDir, shared);
  const token = Symbol();
  shared.owner = token;
  shared.running = version;

  function blockedReason() {
    if (!hasActivityTracking()) return '旧版 ACP 后端模块仍在运行。请等对话结束后，在「插件」中停用再启用 AAA。';
    return installBlock(profileDir, getManager());
  }

  function snapshot() {
    const latest = shared.latest;
    return {
      phase: shared.phase,
      currentVersion: shared.running,
      latestVersion: latest?.version,
      releaseUrl: latest?.releaseUrl,
      notes: latest?.notes?.slice(0, 6000),
      size: latest?.size,
      received: shared.received,
      filePath: shared.file,
      checkedAt: shared.checkedAt,
      error: shared.error,
      restartReason: shared.restartReason,
      installBlocked: latest?.hasUpdate ? blockedReason() : null,
      hasUpdate: Boolean(latest?.hasUpdate && latest.version !== shared.running),
    };
  }

  async function install(signal) {
    shared.phase = 'waiting';
    const latest = shared.latest;
    do {
      while (isBusy()) await delay(400, undefined, { signal });
      try {
        await verify(shared.file, latest);
      } catch {
        shared.file = undefined;
        throw Error('本地安装包校验失败，请重新下载。');
      }
    } while (isBusy());
    signal.throwIfAborted();
    const manager = getManager();
    const blocked = blockedReason();
    if (blocked) throw Error(blocked);
    const diskVersion = () => {
      const pkg = readManifest(join(profileDir, 'node_modules', NAME, 'package.json'));
      if (pkg.name !== NAME) throw Error('当前目录中的插件名称不匹配。');
      return pkg.version;
    };
    if (diskVersion() !== version) throw Error('磁盘上的 AAA 版本已发生变化，请在「插件」中核对当前版本。');
    shared.phase = 'installing';
    // Let Plugin Manager own the profile lock, package resolution and HMR. Never
    // remove the running bundle first or infer a live upgrade from disk alone.
    let result;
    try {
      result = await manager.installBundle(shared.file, { enabled: true });
    } catch {
      throw Error('无法完成安装，请在「插件」中查看本次操作。');
    }
    if (result?.application === 'cancelled') throw Error('DSH 已取消安装。');
    if (result?.application === 'overridden') throw Error('配置覆盖了 AAA 的启用状态，请在「插件」中核对。');
    if (!['applied', 'restart-required'].includes(result?.application)) {
      throw Error('DSH 未能安装或加载更新，请在「插件」中查看该操作的详细信息。');
    }
    if (diskVersion() !== latest.version) throw Error('已安装的 AAA 版本与下载版本不一致，请在「插件」中核对。');
    if (result.application === 'restart-required') {
      shared.phase = 'restart';
      shared.restartReason = result.restartReason;
    } else if (shared.running !== latest.version) {
      throw Error('已写入更新，但尚未确认新版本运行。请在「插件」中核对加载状态。');
    } else {
      shared.phase = 'applied';
    }
  }

  async function execute(action, signal) {
    if (action === 'check') {
      const release = await check(version, { signal });
      signal.throwIfAborted();
      if (release.sha256 !== shared.latest?.sha256) shared.file = undefined;
      shared.latest = release;
      shared.checkedAt = Date.now();
      shared.phase = !release.hasUpdate ? 'current' : shared.file ? 'downloaded' : 'available';
      return;
    }
    if (!shared.file) {
      shared.received = 0;
      shared.file = await download(shared.latest, join(stateDir, 'updates'), {
        signal,
        onProgress: received => { shared.received = received; },
      });
      signal.throwIfAborted();
    }
    if (action === 'download') shared.phase = 'downloaded';
    else await install(signal);
  }

  function request(action) {
    if (action === 'status') return snapshot();
    if (action === 'cancel') {
      if (cancellable.has(shared.phase)) shared.abort?.abort();
      return snapshot();
    }
    if (!['check', 'download', 'install'].includes(action)) throw Error('未知的更新操作。');
    if (cancellable.has(shared.phase) || shared.phase === 'installing' || shared.owner !== token) {
      throw Error('正在处理更新，请稍后再试。');
    }
    if (shared.phase === 'restart') throw Error('更新已安装，等待 DSH 重新启动。');
    if (action !== 'check') {
      if (!shared.latest?.hasUpdate || shared.latest.version === shared.running) throw Error('请先检查可用更新。');
      if (action === 'install') {
        const blocked = blockedReason();
        if (blocked) throw Error(blocked);
      }
    }
    const abort = shared.abort = new AbortController();
    shared.error = null;
    shared.phase = action === 'check' ? 'checking' : 'downloading';
    void execute(action, abort.signal).catch(error => {
      if (abort.signal.aborted) {
        shared.phase = shared.file ? 'downloaded' : shared.latest?.hasUpdate ? 'available' : 'idle';
      } else {
        shared.error = error.code || shared.phase === 'installing' && error.name !== 'Error'
          ? '更新操作失败，请检查网络、磁盘和 DSH 插件管理器。' : error.message;
        shared.phase = 'error';
      }
    }).finally(() => {
      if (shared.abort !== abort) return;
      shared.abort = undefined;
      if (!shared.owner && profiles.get(stateDir) === shared) profiles.delete(stateDir);
    });
    return snapshot();
  }

  return {
    request,
    isInstalling: () => shared.phase === 'installing',
    dispose() {
      if (shared.owner !== token) return;
      shared.owner = null;
      if (shared.phase === 'installing') return;
      shared.abort?.abort();
      if (profiles.get(stateDir) === shared) profiles.delete(stateDir);
    },
  };
}
