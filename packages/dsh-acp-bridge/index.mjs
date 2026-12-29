import { homedir } from 'node:os';
import { join } from 'node:path';
import { AAA } from '@aaa/runtime';
import {
  backendIdentity,
  backendRuntimeKey,
  backendSettings,
  parseBackendEntry,
  resolveDefaultBackend,
} from './config.mjs';
import { detectAcpPresets } from './detect.mjs';
import { formatAcpError } from './errors.mjs';
import { registerSettings } from './settings.mjs';
import { createUpdater } from './updater.mjs';
import manifest from './package.json' with { type: 'json' };
import { registerProvider, DISPLAY_TOOL } from './provider.mjs';
import { HostTools } from './host-tools.mjs';
import { beginTurn, resumeRequested } from './recovery.mjs';
import { registerSessionTools } from './sessions.mjs';

export const name = 'dsh-acp-bridge';
export const inject = ['llm', 'tools', 'workingDirectory', 'agents', 'sessionController', 'sessionQuery', 'goals'];

const TEST_TIMEOUT_MS = 20_000;
const build = '0.10.0';

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
    timer.unref?.();
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function apply(ctx) {
  const profileDir = ctx.get('profileContext')?.dir;
  const stateDir = join(profileDir ?? process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'aaa-managed');
  const managed = backendSettings(stateDir);

  let store = { version: 2, defaultBackendId: null, backends: [], legacyBackend: null };
  let runtimeMap = new Map();
  let configError;

  function buildRuntime(config) {
    const env = config.environment && Object.keys(config.environment).length > 0 ? config.environment : undefined;
    const app = new AAA({
      id: config.id,
      command: [config.command, ...config.args],
      backendModel: config.backendModel || undefined,
      ...(env ? { environment: env } : {}),
    });
    return {
      id: config.id,
      app,
      config,
      key: backendIdentity(config),
      runtimeKey: backendRuntimeKey(config),
    };
  }

  function syncRuntimes(nextStore) {
    const nextMap = new Map();
    const commands = nextStore.backends.map(backendIdentity);
    for (const config of nextStore.backends) {
      if (!config.enabled) continue;
      const existing = runtimeMap.get(config.id);
      const nextRuntimeKey = backendRuntimeKey(config);
      if (existing && existing.runtimeKey === nextRuntimeKey) {
        existing.config = config;
        existing.catalog = undefined;
        nextMap.set(config.id, existing);
      } else {
        nextMap.set(config.id, buildRuntime(config));
      }
      const backend = nextMap.get(config.id);
      // The same executable can serve separate accounts or session directories.
      backend.sessionKey = `${backend.key}.${config.id}`;
      backend.previousKey = commands.indexOf(backend.key) === commands.lastIndexOf(backend.key) ? backend.key : undefined;
    }
    store = nextStore;
    runtimeMap = nextMap;
  }

  try {
    syncRuntimes(managed.read());
  } catch (error) {
    configError = '无法读取已保存的 ACP 后端配置，请重新添加或修复配置。';
    ctx.logger.warn('Unable to read the AAA backend configuration: ' + (error.code ?? error.name));
  }

  const getRegistry = () => {
    const defaultEntry = resolveDefaultBackend(store);
    const defaultBackend = defaultEntry ? runtimeMap.get(defaultEntry.id) ?? null : null;
    const enabled = store.backends
      .filter(item => item.enabled)
      .map(item => runtimeMap.get(item.id))
      .filter(Boolean);
    return {
      defaultBackend,
      enabled,
      byId: id => runtimeMap.get(id) ?? null,
    };
  };

  const node = process.env.DSH_PRIMARY_RUNTIME
    ? join(process.env.DSH_PRIMARY_RUNTIME, 'dependencies', 'node', 'bin', process.platform === 'win32' ? 'node.exe' : 'node')
    : process.execPath;
  const gateway = new HostTools(ctx, {}, DISPLAY_TOOL);
  registerSessionTools(ctx, stateDir);

  let writing = 0;
  const updater = createUpdater({
    version: build.startsWith('__') ? manifest.version : build, stateDir, profileDir,
    getManager: () => ctx.get('pluginManager'),
    hasActivityTracking: () => typeof backendChanged.isBusy === 'function',
    isBusy: () => writing > 0 || backendChanged.isBusy(),
  });
  ctx.effect(() => () => updater.dispose());
  const backendChanged = registerProvider(ctx, {
    isUpdating: updater.isInstalling,
    getRegistry,
    legacyBackend: () => store.legacyBackend,
    stateDir,
    begin: (id, cancelled) => beginTurn(stateDir, id, cancelled, () =>
      ctx.logger.warn(`ACP session ${id} is paused while an earlier turn is unconfirmed.`)),
    runtime({ app }, id, cwd, sessionId, requestPermission) {
      const agent = ctx.agents.get(id);
      if (!agent) throw new Error('所属 DSH 对话已关闭，请重新打开对话。');
      const host = {
        cwd,
        sessionId,
        requestPermission,
        scope: id,
        node,
        state: join(stateDir, 'capabilities'),
        goal: false,
        servers: async ({ capabilities }) => [await gateway.descriptor(agent, capabilities, node)],
      };
      return agent.parent ? app.subagent(host) : app.agent(host);
    },
  });

  let saving = Promise.resolve();
  function mutateStore(fn) {
    if (updater.isInstalling()) throw Error('正在更新 AAA，请在更新完成后保存。');
    writing++;
    const update = saving.then(async () => {
      const nextStore = await fn(store);
      syncRuntimes(nextStore);
      configError = undefined;
      backendChanged();
      return nextStore;
    });
    saving = update.catch(() => {}).finally(() => { writing--; });
    return update;
  }

  async function testBackend(payload) {
    const parsed = parseBackendEntry(payload);
    const env = parsed.environment && Object.keys(parsed.environment).length > 0 ? parsed.environment : undefined;
    const probe = new AAA({
      command: [parsed.command, ...parsed.args],
      ...(env ? { environment: env } : {}),
    });
    try {
      const models = await withTimeout(
        probe.listModels(),
        TEST_TIMEOUT_MS,
        '连接 ACP 后端超时（20 秒），请确认启动参数是否正确。',
      );
      return {
        models: models.map(m => ({ id: m.id, name: m.name || m.id, description: m.description || '' })),
      };
    } catch (error) {
      throw new Error(formatAcpError(error, parsed.command));
    }
  }

  registerSettings(ctx, stateDir, {
    updater,
    getStore: () => store,
    getRegistry,
    getConfigError: () => configError,
    getWarnings: () => backendChanged.getWarnings(),
    getCompactStatus: sessionId => backendChanged.getCompactStatus(sessionId),
    runCompact: (sessionId, signal) => backendChanged.runCompact(sessionId, signal),
    getPresets: () => detectAcpPresets(),
    upsertBackend: (payload, options) => mutateStore(current => managed.upsert(current, payload, options)),
    deleteBackend: id => mutateStore(current => managed.remove(current, id)),
    setDefaultBackend: id => mutateStore(current => managed.setDefault(current, id)),
    toggleBackend: (id, enabled) => mutateStore(current => managed.toggle(current, id, enabled)),
    testBackend,
  });

  ctx.on('agent/disposed', ({ agent }) => gateway.release(agent), { global: true });
  ctx.effect(() => () => gateway.dispose());
  ctx.effect(() => {
    let processing = false;
    const timer = setInterval(async () => {
      if (processing) return;
      processing = true;
      try {
        await resumeRequested(stateDir, async (id, confirm) => {
          const agent = await ctx.sessionController.commands.resolveAgent(id);
          await confirm();
          if (agent.inbox.nextTurn.length) agent.wakeDriver();
        });
      } catch (error) {
        ctx.logger.warn('ACP queue resume failed: ' + error.message);
      } finally {
        processing = false;
      }
    }, 500);
    timer.unref();
    return () => clearInterval(timer);
  });
}
