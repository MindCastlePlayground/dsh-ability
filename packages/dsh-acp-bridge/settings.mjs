import { resolveDefaultBackend } from './config.mjs';
import { reviewable, requestResume } from './recovery.mjs';

const OWNER_METHODS = new Set([
  'update',
  'saveConfig',
  'upsertBackend',
  'deleteBackend',
  'setDefaultBackend',
  'toggleBackend',
  'testBackend',
  'runCompact',
  'resume',
]);

export function registerSettings(ctx, stateDir, actions) {
  const {
    getStore,
    getRegistry,
    getConfigError,
    getWarnings = () => [],
    getCompactStatus = async () => ({ mode: 'native', supported: false, busy: false, reason: '未启用压缩服务' }),
    runCompact = async () => { throw Error('未启用压缩服务。'); },
    getPresets,
    upsertBackend,
    deleteBackend,
    setDefaultBackend,
    toggleBackend,
    testBackend,
  } = actions;

  function serializeConfig(editable) {
    const store = getStore();
    const defaultBackend = resolveDefaultBackend(store);
    const warnings = getWarnings();
    if (!editable) {
      return {
        editable: false,
        configured: store.backends.some(b => b.enabled),
        backends: store.backends.map(({ id, name, enabled, backendModel }) => ({ id, name, enabled, backendModel })),
        defaultBackendId: store.defaultBackendId,
        presets: [],
        warnings,
      };
    }
    return {
      editable: true,
      configured: store.backends.some(b => b.enabled),
      backends: store.backends,
      defaultBackendId: store.defaultBackendId,
      presets: getPresets(),
      config: defaultBackend,
      configError: getConfigError(),
      warnings,
    };
  }

  ctx.inject(['connection', 'webServer'], web => {
    const rpc = web.connection.rpc;
    const handler = async (method, payload, _signal, peer) => {
      try {
        const isOwner = Boolean(rpc?.handle && peer?.principal?.kind === 'owner');
        if (method === 'getConfig') {
          return { ok: true, value: serializeConfig(isOwner) };
        }
        if (method === 'compactStatus') {
          const status = await getCompactStatus(payload?.sessionId);
          return {
            ok: true,
            value: isOwner
              ? { ...status, editable: true }
              : { ...status, editable: false, supported: false, reason: '当前连接权限仅支持查看，无法执行上下文压缩。' },
          };
        }
        if (OWNER_METHODS.has(method)) {
          if (!isOwner) throw Error('当前连接没有执行该操作的权限。');
          if (method === 'update') {
            return { ok: true, value: actions.updater.request(payload?.action) };
          }
          if (method === 'runCompact') {
            return { ok: true, value: await runCompact(payload?.sessionId, _signal) };
          }
          if (method === 'saveConfig') {
            // Backward-compatible single-backend save.
            const store = getStore();
            const targetId = payload?.id || store.defaultBackendId || 'aaa';
            await upsertBackend({ ...payload, id: targetId }, { setAsDefault: true });
            return { ok: true, value: serializeConfig(true) };
          }
          if (method === 'upsertBackend') {
            await upsertBackend(payload?.backend ?? payload, { setAsDefault: Boolean(payload?.setAsDefault) });
            return { ok: true, value: serializeConfig(true) };
          }
          if (method === 'deleteBackend') {
            await deleteBackend(payload?.id);
            return { ok: true, value: serializeConfig(true) };
          }
          if (method === 'setDefaultBackend') {
            await setDefaultBackend(payload?.id);
            return { ok: true, value: serializeConfig(true) };
          }
          if (method === 'toggleBackend') {
            await toggleBackend(payload?.id, payload?.enabled);
            return { ok: true, value: serializeConfig(true) };
          }
          if (method === 'testBackend') {
            const result = await testBackend(payload?.backend ?? payload);
            return { ok: true, value: result };
          }
          if (method === 'resume') {
            const pending = await reviewable(stateDir);
            const row = pending.find(r => r.sessionId === payload?.sessionId && r.id === payload?.turnId);
            if (!row) throw Error('该轮次已结束或仍在执行，请刷新后再试。');
            await requestResume(stateDir, row);
            return { ok: true, value: { accepted: true } };
          }
        }
        const pending = await reviewable(stateDir);
        const { defaultBackend, enabled } = getRegistry();
        if (method === 'status') {
          return {
            ok: true,
            value: {
              editable: isOwner,
              agentId: defaultBackend?.config.name ?? defaultBackend?.app.id ?? null,
              backendModel: defaultBackend?.config.backendModel || null,
              backendCount: enabled.length,
              skills: [],
              mcpServers: enabled.length ? ['bridge', 'dsh'] : [],
              pending: pending.map(({ sessionId, id, dispatchedAt }) => ({ sessionId, id, dispatchedAt })),
              warnings: getWarnings(),
            },
          };
        }
        throw Error('未知的 AAA 操作。');
      } catch (error) {
        const message = error.code || error instanceof SyntaxError ? '读取或保存会话状态失败。' : error.message;
        return { ok: false, error: { code: 'aaa_request_failed', message, details: {} } };
      }
    };
    if (!rpc?.handle) {
      web.effect(() => web.connection.register(web, '/aaa', handler));
      return;
    }
    try {
      rpc.handle('/aaa', handler);
    } catch (error) {
      // DSH 0.2.2-rc.5 loses the webServer injection when rpc.handle binds the caller.
      if (error.message !== 'cannot get property "webServer" without inject' ||
          typeof web.connection.register !== 'function') throw error;
      web.connection.register(web, '/aaa', handler);
    }
  });
}
