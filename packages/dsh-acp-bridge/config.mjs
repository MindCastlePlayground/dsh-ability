import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, extname, join } from 'node:path';

const STORE_VERSION = 2;
const ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;
const NAME_MAX = 48;

export function backendIdentity(config) {
  return createHash('sha256').update(JSON.stringify([config.command, ...config.args])).digest('hex');
}

export function backendRuntimeKey(config) {
  const envEntries = Object.entries(config.environment ?? {}).sort((a, b) => a[0].localeCompare(b[0]));
  return createHash('sha256').update(JSON.stringify([
    config.id,
    config.command,
    ...(config.args ?? []),
    config.backendModel ?? '',
    envEntries,
  ])).digest('hex');
}

export function inferBackendName(command) {
  const trimmed = String(command ?? '').trim();
  if (!trimmed) return 'ACP 后端';
  const base = basename(trimmed, extname(trimmed));
  const lower = base.toLowerCase();
  if (lower === 'opencode') return 'OpenCode';
  if (lower === 'gemini') return 'Gemini CLI';
  if (lower === 'codex-acp') return 'Codex ACP';
  if (lower === 'claude-code-acp') return 'Claude Code ACP';
  return (base || trimmed).slice(0, NAME_MAX);
}

export function slugifyBackendId(name, existingIds = new Set()) {
  const base = String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .replace(/-+$/, '')
    .slice(0, 36) || 'backend';
  if (!existingIds.has(base)) return base;
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `${base}-${i}`.slice(0, 48);
    if (!existingIds.has(candidate)) return candidate;
  }
  return `b-${randomUUID().slice(0, 8)}`;
}

export function parseBackendEntry(payload, { requireId = false } = {}) {
  const {
    id,
    name,
    command,
    args = [],
    backendModel = '',
    modelContextWindows = {},
    environment = {},
    enabled = true,
  } = payload ?? {};
  if (typeof command !== 'string' || !command.trim() || /[\0\r\n]/.test(command)) {
    throw new Error('请输入 ACP 程序的名称或完整路径。');
  }
  if (!Array.isArray(args) || args.some(value => typeof value !== 'string' || /[\0\r\n]/.test(value))) {
    throw new Error('启动参数必须是字符串，每项填写一个参数。');
  }
  if (typeof backendModel !== 'string' || /[\0\r\n]/.test(backendModel)) {
    throw new Error('默认模型 ID 必须是单行文本。');
  }
  if (!modelContextWindows || typeof modelContextWindows !== 'object' || Array.isArray(modelContextWindows) ||
      Object.entries(modelContextWindows).some(([modelId, capacity]) =>
        !modelId || /[\s\0]/.test(modelId) || !Number.isSafeInteger(capacity) || capacity < 1)) {
    throw new Error('上下文容量每项需填写有效的模型 ID 和正整数。');
  }
  if (!environment || typeof environment !== 'object' || Array.isArray(environment) ||
      Object.entries(environment).some(([key, value]) =>
        !ENV_KEY_PATTERN.test(key) || typeof value !== 'string' || /[\0\r\n]/.test(value))) {
    throw new Error('环境变量名仅支持字母、数字和下划线（不能以数字开头），值必须是单行文本。');
  }
  const cleanEnvironment = Object.fromEntries(Object.entries(environment));
  const cleanCommand = command.trim();
  const cleanName = typeof name === 'string' && name.trim() ? name.trim() : inferBackendName(cleanCommand);
  if (/[\0\r\n]/.test(cleanName) || cleanName.length > NAME_MAX) {
    throw new Error(`后端名称需为单行文本，且不超过 ${NAME_MAX} 个字符。`);
  }
  let cleanId;
  if (id !== undefined && id !== null && id !== '') {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
      throw new Error('后端标识仅支持小写字母、数字、连字符和下划线。');
    }
    cleanId = id;
  } else if (requireId) {
    throw new Error('缺少后端标识。');
  }
  return {
    ...(cleanId ? { id: cleanId } : {}),
    name: cleanName,
    command: cleanCommand,
    args: [...args],
    backendModel: backendModel.trim(),
    modelContextWindows: { ...modelContextWindows },
    environment: cleanEnvironment,
    enabled: Boolean(enabled),
  };
}

function normalizeStore(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('后端配置格式无效。');
  }
  if (!Array.isArray(raw.backends)) {
    // Migrate v0.4.x single-backend format seamlessly.
    const single = parseBackendEntry({ ...raw, id: 'aaa' }, { requireId: true });
    const legacyBackend = Object.hasOwn(raw, 'legacyBackend') ? raw.legacyBackend : backendIdentity(single);
    return {
      version: STORE_VERSION,
      defaultBackendId: single.enabled ? single.id : null,
      backends: [single],
      legacyBackend,
    };
  }
  const seen = new Set();
  const backends = raw.backends.map(item => {
    const parsed = parseBackendEntry(item, { requireId: true });
    if (seen.has(parsed.id)) throw new Error(`存在重复的后端标识：${parsed.id}`);
    seen.add(parsed.id);
    return parsed;
  });
  const enabledList = backends.filter(item => item.enabled);
  const requestedDefault = typeof raw.defaultBackendId === 'string' ? raw.defaultBackendId : null;
  const defaultBackendId = enabledList.some(item => item.id === requestedDefault)
    ? requestedDefault
    : (enabledList[0]?.id ?? null);
  const legacyBackend = Object.hasOwn(raw, 'legacyBackend') ? raw.legacyBackend : null;
  return { version: STORE_VERSION, defaultBackendId, backends, legacyBackend };
}

export function resolveDefaultBackend(store) {
  if (!store?.backends?.length) return null;
  const enabled = store.backends.filter(item => item.enabled);
  if (!enabled.length) return null;
  return enabled.find(item => item.id === store.defaultBackendId) ?? enabled[0];
}

export function backendSettings(stateDir) {
  const path = join(stateDir, 'backend.json');

  async function writeStore(store) {
    const normalized = normalizeStore(store);
    const temp = path + '.' + randomUUID() + '.tmp';
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    try {
      await writeFile(temp, JSON.stringify(normalized, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      await rename(temp, path);
    } finally {
      await rm(temp, { force: true });
    }
    return normalized;
  }

  return {
    read() {
      try {
        const saved = JSON.parse(readFileSync(path, 'utf8'));
        return normalizeStore(saved);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        return { version: STORE_VERSION, defaultBackendId: null, backends: [], legacyBackend: null };
      }
    },
    saveStore: writeStore,
    async upsert(currentStore, payload, { setAsDefault = false } = {}) {
      const existing = currentStore?.backends ?? [];
      const existingIds = new Set(existing.map(item => item.id));
      const parsed = parseBackendEntry(payload);
      const isEdit = Boolean(parsed.id && existingIds.has(parsed.id));
      const id = parsed.id ?? slugifyBackendId(parsed.name, existingIds);
      const entry = { ...parsed, id };
      const backends = isEdit
        ? existing.map(item => (item.id === id ? entry : item))
        : [...existing, entry];
      const defaultBackendId = setAsDefault && entry.enabled
        ? id
        : (currentStore?.defaultBackendId ?? (entry.enabled ? id : null));
      return writeStore({
        version: STORE_VERSION,
        defaultBackendId,
        backends,
        legacyBackend: currentStore?.legacyBackend ?? null,
      });
    },
    async remove(currentStore, id) {
      const existing = currentStore?.backends ?? [];
      if (!existing.some(item => item.id === id)) throw new Error('未找到要删除的后端配置。');
      const backends = existing.filter(item => item.id !== id);
      const defaultBackendId = currentStore?.defaultBackendId === id ? null : currentStore?.defaultBackendId;
      return writeStore({
        version: STORE_VERSION,
        defaultBackendId,
        backends,
        legacyBackend: currentStore?.legacyBackend ?? null,
      });
    },
    async setDefault(currentStore, id) {
      const target = currentStore?.backends?.find(item => item.id === id);
      if (!target) throw new Error('未找到指定的后端配置。');
      if (!target.enabled) throw new Error('请先启用该后端，再将其设为默认。');
      return writeStore({
        ...currentStore,
        defaultBackendId: id,
      });
    },
    async toggle(currentStore, id, enabled) {
      const existing = currentStore?.backends ?? [];
      if (!existing.some(item => item.id === id)) throw new Error('未找到指定的后端配置。');
      const backends = existing.map(item => (item.id === id ? { ...item, enabled: Boolean(enabled) } : item));
      const defaultBackendId = !enabled && currentStore?.defaultBackendId === id ? null : currentStore?.defaultBackendId;
      return writeStore({
        ...currentStore,
        defaultBackendId,
        backends,
      });
    },
  };
}
