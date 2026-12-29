import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { AcpPromptUnsentError, AcpRequestError } from './acp-client.mjs';
import { AcpTurn, DISPLAY_TOOL } from './turn.mjs';
import { installDisplayTool } from './display.mjs';
import { formatAcpError } from './errors.mjs';
import { historyBackend, historyMessage, readImage, seedHistory } from './history.mjs';

export { DISPLAY_TOOL };
export const PROVIDER = 'acp-bridge';

const DEFAULT_ROUTE = 'aaa';
const DEFAULT_PREFIX = DEFAULT_ROUTE + '@';
const BACKEND_PREFIX = 'b:';
export const ACP_MANAGED_CONTEXT_WINDOW = Number.MAX_SAFE_INTEGER;

function findCompactCommand(commands) {
  if (!Array.isArray(commands)) return null;
  const hit = commands.find(item => typeof item?.name === 'string' && item.name.trim().toLowerCase() === 'compact');
  return hit ? hit.name.trim() : null;
}

function isValidContextWindow(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

class ContextWindowCache {
  constructor(stateDir, logger) {
    this.file = join(stateDir, 'context-windows.json');
    this.directory = stateDir;
    this.logger = logger;
    this.windows = new Map();
    this.saving = Promise.resolve();
    this.#load();
  }

  #load() {
    let raw;
    try {
      raw = readFileSync(this.file, 'utf8');
    } catch (error) {
      if (error.code !== 'ENOENT') {
        this.logger?.warn?.(`读取 ACP 模型上下文容量缓存失败：${error.message}`);
      }
      return;
    }
    try {
      const parsed = JSON.parse(raw);
      const entries = parsed?.windows;
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return;
      for (const [backendKey, models] of Object.entries(entries)) {
        if (!backendKey || !models || typeof models !== 'object' || Array.isArray(models)) continue;
        const map = new Map();
        for (const [modelId, size] of Object.entries(models)) {
          if (modelId && isValidContextWindow(size)) map.set(modelId, size);
        }
        if (map.size > 0) this.windows.set(backendKey, map);
      }
    } catch (error) {
      this.logger?.warn?.(`解析 ACP 模型上下文容量缓存失败，将重新采集：${error.message}`);
    }
  }

  get(backendKey, modelId) {
    return this.windows.get(backendKey)?.get(modelId);
  }

  forBackend(backendKey) {
    const map = this.windows.get(backendKey);
    return map ? Object.fromEntries(map) : {};
  }

  set(backendKey, modelId, size) {
    if (!backendKey || !modelId || !isValidContextWindow(size)) return false;
    let map = this.windows.get(backendKey);
    if (!map) {
      map = new Map();
      this.windows.set(backendKey, map);
    }
    if (map.get(modelId) === size) return false;
    map.set(modelId, size);
    this.#scheduleSave();
    return true;
  }

  #scheduleSave() {
    const snapshot = {};
    for (const [backendKey, map] of this.windows) {
      if (map.size > 0) snapshot[backendKey] = Object.fromEntries(map);
    }
    const payload = JSON.stringify({ version: 1, windows: snapshot }, null, 2);
    this.saving = this.saving.then(async () => {
      await mkdir(this.directory, { recursive: true, mode: 0o700 });
      const temp = `${this.file}.${randomUUID()}.tmp`;
      try {
        await writeFile(temp, payload, { flag: 'wx', mode: 0o600 });
        await rename(temp, this.file);
      } finally {
        await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; });
      }
    }).catch(error => {
      this.logger?.warn?.(`保存 ACP 模型上下文容量缓存失败：${error.message}`);
    });
  }

  flush() {
    return this.saving;
  }
}

const forwardedSources = new Set(['user', 'goal', 'dsh-acp-bridge', 'agent-message', 'subagent-settled']);
const historyUserSources = new Set([...forwardedSources, 'compact-checkpoint']);
const preDispatchErrors = new Set([-32601, -32602]);
const prompts = new WeakMap();
const turns = new WeakMap();
const enteringFromNative = new WeakSet();

export function prepareStep(agent, step, decision, acpRoute = false) {
  if (decision.kind !== 'enter') return decision;
  const messages = decision.messages.filter(message => forwardedSources.has(message.source?.kind));
  if (step === 1) {
    const ticket = new Set(messages.map(message => message.id));
    prompts.set(agent, ticket);
    const previous = agent.session.requestHeader?.()?.config.provider;
    if (previous && previous !== PROVIDER) enteringFromNative.add(ticket);
  }
  return acpRoute ? { ...decision, messages } : decision;
}

export function captureHostTool(agent, name, args, callId, result) {
  turns.get(agent)?.capture(name, args ?? {}, callId, result);
}

export function displayedCall(exec) {
  const call = turns.get(exec.agent)?.displayCalls.get(exec.callId);
  return call?.name === exec.name ? call : undefined;
}

export async function displayResult(exec) {
  const call = displayedCall(exec);
  if (call) return call.result ?? call.outcome.promise;
  const message = '当前对话中无法读取该 ACP 工具的返回结果。';
  return { isError: true, error: { message }, content: [{ type: 'text', text: message }] };
}

class SessionBindings {
  constructor(stateDir, legacyBackend) {
    this.directory = join(stateDir, 'sessions');
    this.legacyBackend = legacyBackend;
  }

  #legacyKey() {
    return typeof this.legacyBackend === 'function' ? this.legacyBackend() : this.legacyBackend;
  }

  path(id, backendKey, versionKey = null) {
    const rawKey = versionKey ? `${id}#edit:${versionKey}` : id;
    const file = `${createHash('sha256').update(rawKey).digest('hex')}.json`;
    return backendKey === this.#legacyKey() ? join(this.directory, file) : join(this.directory, backendKey, file);
  }

  async read(id, cwd, backendKey, versionKey = null, previousKey) {
    let value;
    try {
      value = JSON.parse(await readFile(this.path(id, backendKey, versionKey), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return previousKey ? this.read(id, cwd, previousKey, versionKey) : undefined;
      throw error;
    }
    if (value.cwd !== cwd) return undefined;
    if (typeof value.sessionId !== 'string' || !value.sessionId) throw new Error('已保存的 ACP 会话标识无效，请新建对话重试。');
    const syncedMessageId = Object.hasOwn(value, 'syncedMessageId')
      ? (typeof value.syncedMessageId === 'string' && value.syncedMessageId ? value.syncedMessageId : null)
      : undefined;
    return { sessionId: value.sessionId, syncedMessageId };
  }

  async save(id, cwd, sessionId, backendKey, syncedMessageId, versionKey = null) {
    const path = this.path(id, backendKey, versionKey);
    await mkdir(backendKey === this.#legacyKey() ? this.directory : join(this.directory, backendKey),
      { recursive: true, mode: 0o700 });
    const record = { cwd, sessionId };
    if (syncedMessageId !== undefined) record.syncedMessageId = syncedMessageId;
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
      await writeFile(temp, JSON.stringify(record), { flag: 'wx', mode: 0o600 });
      await rename(temp, path);
    } finally {
      await unlink(temp).catch(error => { if (error.code !== 'ENOENT') throw error; });
    }
  }
}

const EDIT_EVENT_SOURCE = 'dswb.msg-edit';

/**
 * Derive the active in-session edit-version key from `dswb.msg-edit` hook events.
 * Returns `null` when no in-session edits exist or when on the original (v0)
 * unbranched root path, so unedited & v0 paths stay 100% compatible with existing
 * session bindings, while every edited branch gets its own isolated ACP session.
 */
export function activeEditVersionKey(session) {
  const events = typeof session?.snapshotEvents === 'function'
    ? session.snapshotEvents()
    : Array.isArray(session?.events) ? session.events : null;
  if (!Array.isArray(events) || events.length === 0) return null;
  const activeByBp = new Map();
  const initialByBp = new Map();
  for (const ev of events) {
    if (!ev || ev.type !== 'hook/invoked' || ev.data?.source !== EDIT_EVENT_SOURCE) continue;
    const d = ev.data;
    if (d.op === 'branch' && typeof d.branchPointId === 'string' && typeof d.newVersionId === 'string') {
      if (!initialByBp.has(d.branchPointId) && typeof d.existingVersionId === 'string') {
        initialByBp.set(d.branchPointId, d.existingVersionId);
      }
      activeByBp.set(d.branchPointId, d.newVersionId);
    } else if (d.op === 'switch' && typeof d.branchPointId === 'string' && typeof d.toVersionId === 'string') {
      activeByBp.set(d.branchPointId, d.toVersionId);
    }
  }
  if (activeByBp.size === 0) return null;
  // If every branch point is currently switched back to its original v0 version,
  // return null so AAA can resume the original pre-edit ACP session directly.
  let allInitial = true;
  const parts = [];
  for (const [bpId, verId] of [...activeByBp.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (initialByBp.get(bpId) !== verId) allInitial = false;
    parts.push(`${bpId}=${verId}`);
  }
  return allInitial ? null : parts.join('|');
}

export function extractPendingHistory(messages, ticket, { savedId, syncedMessageId, fromNative = false } = {}) {
  const firstTicketIndex = messages.findIndex(message => ticket.has(message.id));
  const previous = firstTicketIndex > 0 ? messages.slice(0, firstTicketIndex) : [];
  if (previous.length === 0) return [];

  let slice;
  if (savedId === undefined || syncedMessageId === null) {
    slice = previous;
  } else if (typeof syncedMessageId === 'string') {
    const anchorIndex = previous.findIndex(message => message.id === syncedMessageId);
    if (anchorIndex === -1) {
      slice = previous;
    } else {
      let start = anchorIndex + 1;
      while (start < previous.length) {
        const message = previous[start];
        if (['tool', 'system', 'developer'].includes(message.role)
          || (message.role === 'user' && !historyUserSources.has(message.source?.kind))
          || (message.role === 'assistant' && message.source?.provider === PROVIDER)) {
          start += 1;
        } else {
          break;
        }
      }
      slice = previous.slice(start);
    }
  } else if (fromNative) {
    const lastAcp = previous.findLastIndex(message => message.role === 'assistant' && message.source?.provider === PROVIDER);
    slice = previous.slice(lastAcp + 1);
  } else {
    return [];
  }

  return slice
    .filter(message =>
      message.role === 'assistant'
      || message.role === 'tool'
      || (message.role === 'user' && historyUserSources.has(message.source?.kind)))
    .map(historyMessage)
    .filter(message => message.content.length || message.role === 'tool');
}

async function promptContent(ctx, options, ticket) {
  const blocks = [];
  let lastUserMessageId;
  for (const message of options.messages) {
    if (message.role !== 'user' || !ticket.has(message.id)) continue;
    lastUserMessageId = message.id;
    for (const block of message.content) {
      if (block.type === 'text') {
        if (block.text) blocks.push({ type: 'text', text: block.text });
      } else if (block.type === 'image') {
        blocks.push(await readImage(ctx, block, options.signal));
      } else if (block.type === 'audio' && typeof block.data === 'string' && typeof block.mimeType === 'string') {
        blocks.push({ type: 'audio', mimeType: block.mimeType, data: block.data });
      } else if (block.type === 'resource_link' && typeof block.uri === 'string') {
        blocks.push({ type: 'resource_link', uri: block.uri, ...(block.name ? { name: block.name } : {}) });
      } else if (block.type === 'resource' && block.resource) {
        blocks.push({ type: 'resource', resource: block.resource });
      } else {
        throw new Error(`当前 ACP 后端暂不支持「${block.type}」类型的输入内容。`);
      }
    }
  }
  if (blocks.length === 0) throw new Error('本轮未包含可发送给 ACP 后端的用户内容。');
  return { blocks, lastUserMessageId };
}

export async function requestPermission(ctx, agent, turn, params, signal) {
  const call = turn?.tool(params.toolCall, true);
  const options = params.options ?? [];
  const allowOnce = options.find(option => option.kind === 'allow_once');
  const allowAlways = options.find(option => option.kind === 'allow_always');
  const allow = allowOnce ?? allowAlways;
  const reject = options.find(option => option.kind === 'reject_once')
    ?? options.find(option => option.kind === 'reject_always');
  const approval = ctx.get('approval');
  if (!approval || !allow || signal.aborted) return reject?.optionId;
  const decision = await approval.request({
    agent,
    toolName: DISPLAY_TOOL,
    callId: call?.id,
    reason: params.toolCall?.title,
    signal,
  });
  if (decision === 'allowed-always') return (allowAlways ?? allowOnce)?.optionId;
  if (decision === 'allowed-once') return (allowOnce ?? allowAlways)?.optionId;
  return decision !== 'cancelled' ? reject?.optionId : undefined;
}

function parseRoute(requested, registry) {
  if (!requested || requested === DEFAULT_ROUTE) {
    return { backend: registry.defaultBackend, backendModel: undefined, isDefaultRoute: true };
  }
  if (requested.startsWith(DEFAULT_PREFIX) && requested.length > DEFAULT_PREFIX.length) {
    return {
      backend: registry.defaultBackend,
      backendModel: requested.slice(DEFAULT_PREFIX.length),
      isDefaultRoute: false,
    };
  }
  if (requested.startsWith(BACKEND_PREFIX)) {
    const rest = requested.slice(BACKEND_PREFIX.length);
    const sep = rest.indexOf('@');
    if (sep === -1) {
      return { backend: registry.byId(rest), backendModel: undefined, isDefaultRoute: true };
    }
    const backendId = rest.slice(0, sep);
    const modelId = rest.slice(sep + 1);
    if (backendId && modelId) {
      return { backend: registry.byId(backendId), backendModel: modelId, isDefaultRoute: false };
    }
  }
  return null;
}

export function registerProvider(ctx, { getRegistry, legacyBackend, runtime, begin, stateDir, isUpdating = () => false }) {
  installDisplayTool(ctx, PROVIDER);
  const bindings = new SessionBindings(stateDir, legacyBackend);
  const contextWindows = new ContextWindowCache(stateDir, ctx.logger);
  const warnings = new Map();
  const clients = new Map();
  const activeTurns = new Set();
  const activeCompactions = new Set();

  function assertNotUpdating() {
    if (isUpdating()) throw new Error('AAA 插件正在更新，请等待更新完成后重试。');
  }

  function trackTurn(turn) {
    activeTurns.add(turn);
    const cleanup = () => {
      if (!turn.taskDone || (!turn.consumed && !turn.signal.aborted)) return;
      activeTurns.delete(turn);
      turn.signal.removeEventListener('abort', cleanup);
    };
    turn.signal.addEventListener('abort', cleanup, { once: true });
    turn.cleanupActivity = cleanup;
    return () => { turn.taskDone = true; cleanup(); };
  }

  function recordWarning(key, item) {
    const prev = warnings.get(key);
    if (prev?.message === item.message) return;
    warnings.set(key, { key, ...item, updatedAt: Date.now() });
    ctx.logger?.warn?.(`[dsh-acp-bridge] ${item.message}`);
  }

  function clearModelWarnings(backendKey, modelId) {
    warnings.delete(`missing-context:${backendKey}:${modelId}`);
    warnings.delete(`no-usage-update:${backendKey}:${modelId}`);
    warnings.delete(`invalid-usage:${backendKey}:${modelId}`);
  }

  function notifyModelsUpdated() {
    try {
      ctx.emit?.('llm/models-updated', PROVIDER);
    } catch (error) {
      ctx.logger?.warn?.(`ACP model catalog notification failed: ${error.message}`);
    }
  }

  function resolveContextWindow(backend, backendId) {
    const windows = backend.config.modelContextWindows ?? {};
    if (Object.hasOwn(windows, backendId) && isValidContextWindow(windows[backendId])) {
      return windows[backendId];
    }
    return contextWindows.get(backend.key, backendId);
  }

  function formatLabel(backend, label, multi) {
    return multi ? `${backend.config.name} · ${label}` : label;
  }

  function modelInfo(backend, id, label, backendId, description, multi) {
    const contextWindow = resolveContextWindow(backend, backendId);
    return {
      provider: PROVIDER,
      id,
      name: formatLabel(backend, label, multi),
      ...(description ? { description } : {}),
      ...(contextWindow === undefined ? {} : { context: { contextWindow } }),
    };
  }

  function defaultModelInfo(backend, routeId, multi) {
    const configured = backend.config.backendModel;
    const lookupKey = configured || DEFAULT_ROUTE;
    return modelInfo(backend, routeId, configured || '默认模型', lookupKey, undefined, multi);
  }

  const COMPACT_PROBE_COOLDOWN_MS = 15_000;

  async function discoverBackend(source, isDefault, multi, { forceProbe = false } = {}) {
    const baseRoute = isDefault ? DEFAULT_ROUTE : `${BACKEND_PREFIX}${source.id}`;
    const routePrefix = `${baseRoute}@`;
    if (!forceProbe && source.catalog && source.catalogMulti === multi && source.catalogBase === baseRoute) {
      return source.catalog;
    }
    if (forceProbe) {
      source.discoveredChoices = undefined;
    }
    source.discovery ??= source.app.listModels().then(choices => {
      source.discoveredChoices = choices;
      source.lastCompactProbeAt = Date.now();
      if (Array.isArray(choices?.commands) && (choices.commandsKnown || choices.commands.length > 0)) {
        source.compactCommand = findCompactCommand(choices.commands);
      }
      return choices;
    }).finally(() => { source.discovery = undefined; });

    const choices = source.discoveredChoices ?? await source.discovery;
    const rows = new Map([[baseRoute, defaultModelInfo(source, baseRoute, multi)]]);
    for (const choice of choices) {
      const id = choice.id === source.config.backendModel ? baseRoute : routePrefix + choice.id;
      rows.set(id, modelInfo(source, id, choice.name || choice.id, choice.id, choice.description, multi));
    }
    source.catalog = [...rows.values()];
    source.catalogMulti = multi;
    source.catalogBase = baseRoute;
    return source.catalog;
  }

  async function listModels() {
    const registry = getRegistry();
    const enabled = registry.enabled;
    if (!enabled.length) return [];
    const multi = enabled.length > 1;
    const settled = await Promise.allSettled(
      enabled.map(source => discoverBackend(source, source === registry.defaultBackend, multi)),
    );
    const rows = [];
    let firstError;
    for (let i = 0; i < settled.length; i += 1) {
      const item = settled[i];
      if (item.status === 'fulfilled') {
        rows.push(...item.value);
      } else {
        firstError ??= item.reason;
        ctx.logger.warn(`ACP model discovery failed for ${enabled[i].config.name}: ${item.reason?.message}`);
        if (multi) {
          const source = enabled[i];
          const baseRoute = source === registry.defaultBackend ? DEFAULT_ROUTE : `${BACKEND_PREFIX}${source.id}`;
          rows.push(defaultModelInfo(source, baseRoute, multi));
        }
      }
    }
    if (!rows.length && firstError) throw new Error(formatAcpError(firstError, enabled[0]?.config.command));
    return rows;
  }

  function retire(agent, binding) {
    if (clients.get(agent) !== binding) return;
    clients.delete(agent);
    void binding.client.dispose().catch(error => ctx.logger.warn(`ACP session disposal failed: ${error.message}`));
  }

  async function prepareHistory(agent, options, turn, backend, binding, model, prompt) {
    const history = extractPendingHistory(options.messages, turn.ticket, {
      savedId: binding.savedId, syncedMessageId: binding.syncedMessageId,
      fromNative: enteringFromNative.has(turn.ticket),
    });
    if (!history.length) return;
    const current = binding.client;
    const known = current.handshake;
    let imported;
    if (current.connect && (!known || historyBackend(backend.config, known))) {
      const candidate = known
        ? runtime(backend, agent.session.id, binding.cwd, binding.savedId, (params, { signal }) =>
          requestPermission(ctx, agent, turns.get(agent), params, signal))
        : current;
      try {
        const sessionId = await candidate.connect(model, {
          signal: turn.signal,
          prepareSession: async session => {
            const end = options.messages.findIndex(message => turn.ticket.has(message.id));
            imported = await seedHistory(ctx, backend.config, binding.cwd, model, options.messages.slice(0, end), session);
            if (imported && imported === binding.savedId) throw new Error('导入历史必须创建独立的 ACP 会话。');
            return imported;
          },
        });
        turn.signal.throwIfAborted();
        if (imported && sessionId !== imported) throw new Error('后端未加载刚导入的 ACP 会话。');
        if (candidate !== current) {
          binding.client = candidate;
          await current.dispose();
        }
      } catch (error) {
        if (candidate !== current) await candidate.dispose();
        else retire(agent, binding);
        throw error;
      }
    }
    const warningKey = `history:${backend.key}`;
    if (imported) {
      warnings.delete(warningKey);
      // Commit the replacement only after loading, at the usual dispatch boundary.
      binding.savedId = undefined;
      binding.syncedMessageId = null;
      return;
    }
    recordWarning(warningKey, {
      code: 'HISTORY_AS_TEXT', backendId: backend.id, backendName: backend.config.name, modelId: model ?? DEFAULT_ROUTE,
      message: `「${backend.config.name}」未启用原生历史导入，跨后端对话将以文本交接，历史图片不会传递。`,
    });
    const textHistory = history.map(message => ({
      ...message, content: message.content.filter(block => ['text', 'tool-call'].includes(block.type)),
    }));
    prompt.unshift({ type: 'text', text: 'Previous DSH conversation (history):\n' + JSON.stringify(textHistory) });
  }

  async function run(agent, options, turn, backend, requestedModelId) {
    let marker;
    let binding;
    try {
      const cwd = await ctx.workingDirectory.ensure(agent, turn.signal);
      turn.signal.throwIfAborted();
      const versionKey = activeEditVersionKey(agent.session);
      const targetRuntimeKey = backend.runtimeKey ?? backend.key;
      binding = clients.get(agent);
      if (binding && (binding.runtimeKey !== targetRuntimeKey || binding.cwd !== cwd || (binding.versionKey ?? null) !== versionKey)) {
        retire(agent, binding);
        binding = undefined;
      }
      if (!binding) {
        const saved = await bindings.read(agent.session.id, cwd, backend.sessionKey ?? backend.key, versionKey, backend.previousKey);
        turn.signal.throwIfAborted();
        const resumeId = saved?.sessionId;
        const client = runtime(backend, agent.session.id, cwd, resumeId, (params, { signal }) =>
          requestPermission(ctx, agent, turns.get(agent), params, signal));
        binding = {
          key: backend.key,
          runtimeKey: targetRuntimeKey,
          cwd,
          versionKey,
          client,
          savedId: resumeId,
          syncedMessageId: saved ? saved.syncedMessageId : null,
        };
        clients.set(agent, binding);
      }
      binding.busy = true;
      const { blocks: prompt, lastUserMessageId } = await promptContent(ctx, options, turn.ticket);
      const effectiveModel = requestedModelId ?? (backend.config.backendModel || undefined);
      await prepareHistory(agent, options, turn, backend, binding, effectiveModel, prompt);
      const lookupId = effectiveModel || DEFAULT_ROUTE;
      let receivedUsageSize = false;
      assertNotUpdating();
      const response = await binding.client.prompt(prompt, {
        model: effectiveModel,
        signal: turn.signal,
        onUpdate: update => {
          if (update?.sessionUpdate === 'available_commands_update' && Array.isArray(update.availableCommands)) {
            backend.compactCommand = findCompactCommand(update.availableCommands);
          }
          if (update?.sessionUpdate === 'usage_update') {
            const size = update.size;
            if (isValidContextWindow(size)) {
              receivedUsageSize = true;
              const keys = new Set([lookupId]);
              if (effectiveModel) keys.add(effectiveModel);
              if (!requestedModelId && !backend.config.backendModel) keys.add(DEFAULT_ROUTE);
              let changed = false;
              for (const key of keys) {
                clearModelWarnings(backend.key, key);
                if (contextWindows.set(backend.key, key, size)) changed = true;
              }
              if (changed) {
                backend.catalog = undefined;
                notifyModelsUpdated();
              }
            } else if (size !== undefined) {
              recordWarning(`invalid-usage:${backend.key}:${lookupId}`, {
                code: 'CONTEXT_WINDOW_INVALID',
                backendId: backend.id,
                backendName: backend.config.name,
                modelId: lookupId,
                message: `ACP 后端「${backend.config.name}」为模型「${lookupId}」上报了无效的上下文容量（${String(size)}），已忽略。可在「设置 → AAA → 高级选项」手动配置该模型容量。`,
              });
            }
          }
          turn.update(update);
        },
        async onDispatch({ sessionId, signal }) {
          if (binding.savedId === undefined) {
            await bindings.save(agent.session.id, cwd, sessionId, backend.sessionKey ?? backend.key, null, binding.versionKey ?? null);
            binding.savedId = sessionId;
            binding.syncedMessageId = null;
          } else if (binding.savedId !== sessionId) {
            throw new Error('ACP 后端返回了不一致的会话标识，已中止本次请求以保护上下文。');
          }
          marker = await begin(agent.session.id, () => signal.aborted);
        },
      });
      await marker.confirm();
      if (lastUserMessageId && binding.syncedMessageId !== lastUserMessageId) {
        binding.syncedMessageId = lastUserMessageId;
        await bindings.save(agent.session.id, cwd, binding.savedId, backend.sessionKey ?? backend.key, lastUserMessageId, binding.versionKey ?? null)
          .catch(error => ctx.logger?.warn?.(`保存 ACP 历史同步游标失败：${error.message}`));
      }
      if (Array.isArray(binding.client.commands) && binding.client.commands.length > 0) {
        backend.compactCommand = findCompactCommand(binding.client.commands);
      }
      if (!receivedUsageSize && resolveContextWindow(backend, lookupId) === undefined) {
        warnings.delete(`missing-context:${backend.key}:${lookupId}`);
        recordWarning(`no-usage-update:${backend.key}:${lookupId}`, {
          code: 'USAGE_UPDATE_MISSING',
          backendId: backend.id,
          backendName: backend.config.name,
          modelId: lookupId,
          message: `ACP 后端「${backend.config.name}」在模型「${lookupId}」完成回复后未上报 usage_update.size，暂无法展示真实上下文容量（不影响对话与 ACP 自动压缩）；如需展示容量，可在「设置 → AAA → 高级选项」手动填写。`,
        });
      }
      turn.finish({ response });
    } catch (error) {
      if (error instanceof AcpPromptUnsentError
        || (error instanceof AcpRequestError && error.method === 'session/prompt' && preDispatchErrors.has(error.code))) {
        try { await marker?.confirm(); }
        catch (confirmError) { error = new AggregateError([error, confirmError], '确认 ACP 恢复标记失败。'); }
      }
      const friendly = error instanceof AggregateError ? error : new Error(formatAcpError(error, backend.config.command));
      turn.finish({ error: friendly });
    } finally {
      marker?.release?.();
      if (binding) {
        binding.busy = false;
        const stillExists = getRegistry().enabled.some(item => (item.runtimeKey ?? item.key) === binding.runtimeKey);
        if (!stillExists) retire(agent, binding);
      }
    }
  }

  async function* stream(options, resolvedTarget) {
    if (options.purpose === 'session-title' || options.purpose === 'session-title-first-prompt') {
      throw new Error('当前 ACP 模型路由暂不支持自动生成会话标题。');
    }
    if (options.purpose === 'compaction') {
      const agent = ctx.agents.get(options.sessionId);
      const pending = agent && ctx.get('sessionProjections')?.stateOf(agent.session, 'modelSelection')?.pending;
      const fallback = ctx.get('agentDefaultModel')?.currentSelection?.();
      const target = pending && pending.provider && pending.provider !== PROVIDER
        ? pending
        : fallback && fallback.provider && fallback.provider !== PROVIDER
          ? fallback
          : undefined;
      if (target?.provider && target?.model) {
        yield* ctx.llm.stream({ ...options, provider: target.provider, model: target.model });
        return;
      }
      throw new Error('ACP 会话由 ACP 后端自行管理压缩，请使用输入框工具栏的压缩按钮触发 ACP 压缩。');
    }
    if (options.purpose !== undefined) throw new Error(`当前 ACP 模型路由不支持 ${options.purpose} 用途。`);
    const agent = ctx.agents.get(options.sessionId);
    const ticket = agent && prompts.get(agent);
    if (!ticket?.size) throw new Error('本轮未包含可发送给 ACP 后端的用户内容。');
    let turn = turns.get(agent);
    if (turn?.ticket !== ticket) {
      if (turn) {
        turn.abort.abort();
        await turn.task;
      }
      options.signal?.throwIfAborted();
      assertNotUpdating();
      const target = resolvedTarget ?? parseRoute(options.model ?? DEFAULT_ROUTE, getRegistry());
      if (!target?.backend) throw new Error('请先在 DSH 的「设置 → AAA」中添加并启用 ACP 后端。');
      turn = new AcpTurn(ticket, options.signal);
      turn.model = options.model ?? DEFAULT_ROUTE;
      turns.set(agent, turn);
      const done = trackTurn(turn);
      turn.task = run(agent, options, turn, target.backend, target.backendModel).finally(done);
    }
    if (turn.consumed) throw new Error('当前 ACP 轮次已完成回复。');
    try {
      yield* turn.segment(options.signal);
    } finally {
      turn.cleanupActivity?.();
    }
  }

  function resolveModel(registry, provider, requested) {
    if (provider !== PROVIDER) throw new Error(`未知的模型路由：${provider}/${requested}。`);
    const parsed = parseRoute(requested, registry);
    if (!parsed) throw new Error(`未知的 ACP 模型路由：${requested}。`);
    if (!parsed.backend) throw new Error('请先在 DSH 的「设置 → AAA」中添加并启用 ACP 后端。');
    const multi = registry.enabled.length > 1;
    const isDefault = parsed.backend === registry.defaultBackend;
    const baseRoute = isDefault ? DEFAULT_ROUTE : `${BACKEND_PREFIX}${parsed.backend.id}`;
    const cached = parsed.backend.catalog?.find(row => row.id === requested);
    let info;
    if (cached && parsed.backend.catalogMulti === multi && parsed.backend.catalogBase === baseRoute) {
      info = cached;
    } else if (!parsed.backendModel) {
      info = defaultModelInfo(parsed.backend, requested, multi);
    } else {
      info = modelInfo(parsed.backend, requested, parsed.backendModel, parsed.backendModel, undefined, multi);
    }
    if (info.context === undefined) {
      const lookupId = parsed.backendModel || parsed.backend.config.backendModel || DEFAULT_ROUTE;
      recordWarning(`missing-context:${parsed.backend.key}:${lookupId}`, {
        code: 'CONTEXT_WINDOW_UNKNOWN',
        backendId: parsed.backend.id,
        backendName: parsed.backend.config.name,
        modelId: lookupId,
        message: `模型「${parsed.backend.config.name} / ${lookupId}」尚未获取到真实上下文容量（不影响对话与 ACP 自动压缩）。首轮运行后将自动从 ACP usage_update.size 同步，也可在「设置 → AAA → 高级选项」手动配置。`,
      });
    }
    return info;
  }

  function activeRouteFor(agent) {
    const selected = agent && ctx.get('sessionProjections')?.stateOf(agent.session, 'modelSelection')?.pending;
    if (selected?.provider && selected?.model) return selected;
    const header = agent?.session?.requestHeader?.()?.config;
    if (header?.provider && header?.model) return { provider: header.provider, model: header.model };
    if (agent?.options?.provider && agent?.options?.model) {
      return { provider: agent.options.provider, model: agent.options.model };
    }
    const def = ctx.get('agentDefaultModel')?.currentSelection?.();
    if (def?.provider && def?.model) return { provider: def.provider, model: def.model };
    return null;
  }

  async function getCompactStatus(sessionId) {
    const agent = sessionId ? ctx.agents.get(sessionId) : undefined;
    const route = activeRouteFor(agent);
    const provider = route?.provider;
    if (provider !== PROVIDER) {
      const supported = Boolean(ctx.get('commands') || ctx.get('compaction'));
      const busy = Boolean(agent && typeof agent.status === 'string' && agent.status !== 'idle');
      return {
        mode: 'native',
        supported,
        busy,
        reason: !supported ? '当前环境未启用上下文压缩服务' : busy ? '当前对话正在执行中' : undefined,
      };
    }
    const registry = getRegistry();
    const parsed = parseRoute(route?.model ?? DEFAULT_ROUTE, registry);
    const backend = parsed?.backend ?? null;
    if (!backend) {
      return { mode: 'acp', supported: false, busy: false, commandName: null, reason: '请先在「设置 → AAA」中启用 ACP 后端' };
    }
    const binding = agent ? clients.get(agent) : undefined;
    const liveCommands = binding && binding.key === backend.key ? binding.client?.commands : undefined;
    const liveKnown = Boolean(binding && binding.key === backend.key && (binding.client?.commandsReceived || liveCommands?.length > 0));
    if (liveKnown && Array.isArray(liveCommands)) {
      backend.compactCommand = findCompactCommand(liveCommands);
    } else if (
      backend.compactCommand === undefined
      && !backend.discovery
      && (!backend.lastCompactProbeAt || Date.now() - backend.lastCompactProbeAt >= COMPACT_PROBE_COOLDOWN_MS)
    ) {
      const isDefault = backend === registry.defaultBackend;
      const multi = registry.enabled.length > 1;
      void discoverBackend(backend, isDefault, multi, { forceProbe: Boolean(backend.lastCompactProbeAt) }).catch(() => {});
    }
    const commandName = backend.compactCommand ?? null;
    const busy = Boolean(
      (binding && binding.key === backend.key && binding.busy)
      || (agent && activeTurns.has(turns.get(agent)))
      || (agent && typeof agent.status === 'string' && agent.status !== 'idle'),
    );
    const supported = Boolean(commandName);
    return {
      mode: 'acp',
      supported,
      busy,
      commandName,
      reason: !supported ? '当前 ACP 后端不支持压缩' : busy ? '当前对话正在执行中' : undefined,
    };
  }

  async function runCompact(sessionId, signal) {
    if (!sessionId || typeof sessionId !== 'string') throw new Error('缺少会话标识。');
    const agent = ctx.agents.get(sessionId)
      ?? await ctx.sessionController?.commands?.resolveAgent?.(sessionId);
    if (!agent) throw new Error('未找到对应的 DSH 会话。');
    const status = await getCompactStatus(sessionId);
    if (status.mode === 'native') {
      if (!status.supported) throw new Error(status.reason || '当前环境未启用上下文压缩服务。');
      if (status.busy) throw new Error('当前对话正在执行中，请等待本轮结束后再压缩。');
      const commands = ctx.get('commands');
      if (commands?.execute) {
        const exec = await commands.execute(agent, '/compact', [], signal ?? new AbortController().signal);
        const result = exec?.result;
        if (result?.kind === 'error') throw new Error(result.text || '上下文压缩失败。');
        return { mode: 'native', text: result?.text || '已完成上下文压缩。' };
      }
      const compaction = ctx.get('compaction');
      const res = await compaction.compactNow(agent, signal ?? new AbortController().signal);
      return { mode: 'native', text: res ? `已压缩 ${res.shadowedSeqs.length} 条历史消息。` : '当前尚无可压缩的历史消息。' };
    }
    if (!status.supported || !status.commandName) {
      throw new Error(status.reason || '当前 ACP 后端不支持压缩。');
    }
    if (status.busy) throw new Error('当前对话正在执行中，请等待本轮结束后再压缩。');
    assertNotUpdating();
    if (activeCompactions.has(sessionId)) throw new Error('当前对话正在执行中，请等待本轮结束后再压缩。');
    activeCompactions.add(sessionId);
    try {
      return await compactAcp(agent, status, signal);
    } finally {
      activeCompactions.delete(sessionId);
    }
  }

  async function compactAcp(agent, status, signal) {
    const registry = getRegistry();
    const route = activeRouteFor(agent);
    const parsed = parseRoute(route?.model ?? DEFAULT_ROUTE, registry);
    const backend = parsed?.backend;
    if (!backend) throw new Error('请先在「设置 → AAA」中启用 ACP 后端。');
    const effectiveModel = parsed.backendModel ?? (backend.config.backendModel || undefined);
    const lookupId = effectiveModel || DEFAULT_ROUTE;
    const cwd = await ctx.workingDirectory.ensure(agent, signal);
    const versionKey = activeEditVersionKey(agent.session);
    const targetRuntimeKey = backend.runtimeKey ?? backend.key;
    let binding = clients.get(agent);
    if (binding && (binding.runtimeKey !== targetRuntimeKey || binding.cwd !== cwd || (binding.versionKey ?? null) !== versionKey)) {
      retire(agent, binding);
      binding = undefined;
    }
    if (!binding) {
      const persisted = await bindings.read(agent.session.id, cwd, backend.sessionKey ?? backend.key, versionKey, backend.previousKey);
      if (!persisted?.sessionId) {
        return { mode: 'acp', noop: true, text: '当前 ACP 会话尚无可压缩的上下文。' };
      }
      const client = runtime(backend, agent.session.id, cwd, persisted.sessionId, (params, { signal: permSignal }) =>
        requestPermission(ctx, agent, turns.get(agent), params, permSignal));
      binding = {
        key: backend.key,
        runtimeKey: targetRuntimeKey,
        cwd,
        versionKey,
        client,
        savedId: persisted.sessionId,
        syncedMessageId: persisted.syncedMessageId,
      };
      clients.set(agent, binding);
    }
    if (binding.busy) throw new Error('当前对话正在执行中，请等待本轮结束后再压缩。');
    binding.busy = true;
    try {
      assertNotUpdating();
      await binding.client.prompt([{ type: 'text', text: `/${status.commandName}` }], {
        model: effectiveModel,
        signal,
        onUpdate: update => {
          if (update?.sessionUpdate === 'available_commands_update' && Array.isArray(update.availableCommands)) {
            backend.compactCommand = findCompactCommand(update.availableCommands);
          }
          if (update?.sessionUpdate === 'usage_update' && isValidContextWindow(update.size)) {
            const keys = new Set([lookupId]);
            if (effectiveModel) keys.add(effectiveModel);
            if (!parsed.backendModel && !backend.config.backendModel) keys.add(DEFAULT_ROUTE);
            let changed = false;
            for (const key of keys) {
              clearModelWarnings(backend.key, key);
              if (contextWindows.set(backend.key, key, update.size)) changed = true;
            }
            if (changed) {
              backend.catalog = undefined;
              notifyModelsUpdated();
            }
          }
        },
      });
      return { mode: 'acp', text: '已由 ACP 后端完成上下文压缩。' };
    } catch (error) {
      throw new Error(formatAcpError(error, backend.config.command));
    } finally {
      binding.busy = false;
    }
  }

  const adapter = {
    providerInfo: id => {
      const { enabled } = getRegistry();
      const name = enabled.length === 1 ? `ACP · ${enabled[0].config.name}` : 'ACP 后端';
      return { id, name };
    },
    providerRetryPolicy: () => ({ mode: 'normal', maxRetries: 0, retryableCodes: [] }),
    imageRequestPricing: () => undefined,
    listModels,
    resolveModel: async (provider, model) => {
      const info = resolveModel(getRegistry(), provider, model);
      // Always delegate compaction to ACP backends; never let DSH compact ACP routes.
      return { ...info, context: { contextWindow: ACP_MANAGED_CONTEXT_WINDOW } };
    },
    prepareCall: async (provider, model) => {
      const registry = getRegistry();
      const resolved = resolveModel(registry, provider, model);
      const target = parseRoute(model, registry);
      return { model: resolved, stream: options => stream(options, target) };
    },
    stream,
  };

  async function release(agent) {
    const turn = turns.get(agent);
    const binding = clients.get(agent);
    turns.delete(agent);
    clients.delete(agent);
    turn?.abort.abort();
    await binding?.client.dispose();
    await turn?.task;
  }

  const global = { global: true, prepend: true };
  ctx.on('agent/pre-step', async ({ agent, step }, next) => {
    const decision = await next();
    const selected = ctx.get('sessionProjections')?.stateOf(agent.session, 'modelSelection')?.pending;
    const provider = selected?.provider ?? agent.session.requestHeader()?.config.provider
      ?? agent.options?.provider ?? ctx.get('agentDefaultModel')?.currentSelection().provider;
    return prepareStep(agent, step, decision, provider === PROVIDER);
  }, global);
  ctx.on('agent/request', async ({ agent, step }, next) => {
    const config = await next();
    const pending = turns.get(agent);
    if (step > 1 && pending && pending.ticket === prompts.get(agent) && !pending.consumed) {
      const { reasoningEffort: _effort, ...rest } = config;
      return { ...rest, provider: PROVIDER, model: pending.model };
    }
    return config;
  }, global);
  ctx.on('tools/pre-execute', (exec, next) => displayedCall(exec) ? { kind: 'allow' } : next(), global);
  ctx.on('tools/execute', (exec, next) => displayedCall(exec) ? displayResult(exec) : next(), global);
  ctx.on('tools/post-execute', (exec, result, next) => {
    const call = displayedCall(exec);
    if (!call) return next();
    return !result.isError && call.result ? { kind: 'accept', content: call.result.content } : { kind: 'accept' };
  }, global);

  ctx.on('agent/disposed', ({ agent }) => {
    void release(agent).catch(error => ctx.logger.warn(`ACP session disposal failed: ${error.message}`));
  }, { global: true });
  ctx.on('dswb:message-edit/context-changed', (payload) => {
    const sid = typeof payload?.sessionId === 'string' ? payload.sessionId : null;
    if (!sid) return;
    const agent = ctx.agents.get(sid);
    if (!agent) return;
    const turn = turns.get(agent);
    if (turn) {
      turns.delete(agent);
      turn.abort.abort();
    }
    const binding = clients.get(agent);
    if (binding) retire(agent, binding);
  }, { global: true });
  ctx.effect(() => {
    const unregister = ctx.llm.registerAdapter([PROVIDER], adapter);
    return async () => {
      unregister();
      await Promise.all([...clients.keys()].map(release));
    };
  }, 'dsh-acp-bridge: model adapter');

  const backendChanged = () => {
    const enabled = getRegistry().enabled;
    const activeRuntimeKeys = new Set(enabled.map(item => item.runtimeKey ?? item.key));
    const activeById = new Map(enabled.map(item => [item.id, item]));
    for (const [agent, binding] of clients) {
      if (!binding.busy && !activeRuntimeKeys.has(binding.runtimeKey)) retire(agent, binding);
    }
    for (const [key, item] of warnings) {
      const backend = activeById.get(item.backendId);
      if (!backend || (item.code !== 'HISTORY_AS_TEXT' && resolveContextWindow(backend, item.modelId) !== undefined)) {
        warnings.delete(key);
      }
    }
    notifyModelsUpdated();
  };

  return Object.assign(backendChanged, {
    isBusy: () => activeTurns.size > 0 || activeCompactions.size > 0,
    getWarnings: () => [...warnings.values()],
    getLearnedContextWindows: backendKey => contextWindows.forBackend(backendKey),
    flushContextWindows: () => contextWindows.flush(),
    getCompactStatus,
    runCompact,
  });
}
