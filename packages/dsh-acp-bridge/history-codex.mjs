import { AcpTransport, findExecutableOnPath } from './acp-client.mjs';

function inputPart(block) {
  if (block.type === 'image') return { type: 'input_image', image_url: `data:${block.mimeType};base64,${block.data}` };
  return { type: 'input_text', text: block.text };
}

export function codexHistoryItems(messages) {
  const items = [];
  for (const message of messages) {
    if (message.role === 'tool') {
      const parts = message.content.map(inputPart);
      if (message.isError) parts.unshift({ type: 'input_text', text: '[Tool error]\n' });
      const output = parts.every(part => part.type === 'input_text') ? parts.map(part => part.text).join('') : parts;
      items.push({ type: 'function_call_output', call_id: message.toolCallId, output });
    } else if (message.role === 'assistant') {
      for (const block of message.content) {
        if (block.type === 'tool-call') {
          items.push({ type: 'function_call', name: block.name, arguments: block.arguments, call_id: block.id });
        } else if (block.type === 'text') {
          items.push({ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: block.text }] });
        } else {
          throw new Error('Codex 历史导入暂不支持助手生成的图片。');
        }
      }
    } else {
      const content = message.content.map(inputPart);
      if (message.role !== 'user') content.unshift({ type: 'input_text', text: `[DSH history: ${message.role}]\n` });
      items.push({ type: 'message', role: 'user', content });
    }
  }
  return items;
}

// Use a separate, short-lived app server. Closing it releases the writer lock
// before codex-acp resumes this thread in its own server.
export async function importCodexHistory({ cwd, env = {}, messages, signal }) {
  const environment = { ...process.env, ...env };
  const executable = environment.CODEX_PATH || findExecutableOnPath('codex', { cwd, env: environment });
  if (!executable) throw new Error('导入历史需要 Codex CLI。请在 AAA 后端环境变量中将 CODEX_PATH 指向 Codex 可执行文件。');
  signal?.throwIfAborted();
  const items = codexHistoryItems(messages);
  const rpc = new AcpTransport({
    command: executable, args: ['app-server', '--listen', 'stdio://'], cwd, env: environment,
    protocol: 'codex-app-server',
  }, (connection, message) => {
    if (message.id != null) connection.send({ id: message.id, error: { code: -32601, message: 'History import only' } });
  });
  const abort = () => rpc.close(signal.reason);
  signal?.addEventListener('abort', abort, { once: true });
  const call = (method, params) => rpc.request(method, params, 60_000);
  try {
    await call('initialize', {
      clientInfo: { name: 'aaa-dsh', version: '1.0.0' },
      capabilities: { experimentalApi: true },
    });
    rpc.send({ method: 'initialized', params: {} });
    const { thread } = await call('thread/start', {
      cwd, ephemeral: false, config: { mcp_servers: {}, check_for_update_on_startup: false },
    });
    if (!thread?.id || thread.ephemeral) throw new Error('Codex 未创建可恢复的会话。');
    await call('thread/inject_items', { threadId: thread.id, items });
    await rpc.end();
    return thread.id;
  } catch (error) {
    await rpc.close();
    signal?.throwIfAborted();
    const detail = error.code === -32601 ? '当前 Codex CLI 不支持 thread/inject_items，请升级 Codex CLI。'
      : error.method ? `${error.method} 返回错误 ${error.code}。` : error.message;
    throw new Error(`Codex 原生历史导入失败。${detail}`);
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}
