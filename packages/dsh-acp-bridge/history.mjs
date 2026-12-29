import { randomUUID } from 'node:crypto';
import { importCodexHistory } from './history-codex.mjs';
import { importGeminiHistory } from './history-gemini.mjs';
import { importOpenCodeHistory } from './history-opencode.mjs';
import { importClaudeHistory } from './history-claude.mjs';

function commandName(path) {
  return path.split(/[\\/]/u).at(-1).toLowerCase().replace(/\.(exe|cmd|bat|ps1)$/u, '');
}

export function historyBackend({ command, args = [] }, handshake = {}) {
  const { capabilities, agentInfo } = handshake;
  if (capabilities?._meta?.['aaa.dev/historyImport'] === 1) return 'extension';
  const executable = commandName(command);
  let name = executable;
  if (['npx', 'bunx', 'pnpm'].includes(executable)) {
    const spec = args.find(arg => !arg.startsWith('-') && arg !== 'dlx') ?? '';
    name = spec.replace(/^@(agentclientprotocol|zed-industries|google|opencode)\//u, '').split('@')[0];
    if (spec.startsWith('@opencode/cli')) name = 'opencode';
  } else if (executable === 'node') {
    const script = args[0]?.replaceAll('\\', '/') ?? '';
    const pkg = script.match(/\/(?:@agentclientprotocol|@zed-industries|@google)\/(codex-acp|claude-agent-acp|claude-code-acp|gemini-cli)\//u);
    if (pkg) name = pkg[1];
  }
  if (name === 'codex-acp' || agentInfo?.name === '@agentclientprotocol/codex-acp') return 'codex';
  if (['claude-agent-acp', 'claude-code-acp'].includes(name)
    || ['@agentclientprotocol/claude-agent-acp', '@zed-industries/claude-code-acp'].includes(agentInfo?.name)) return 'claude';
  if (['gemini', 'gemini-cli'].includes(name) && args.some(arg => ['--experimental-acp', '--acp'].includes(arg))) return 'gemini';
  if ((name === 'opencode' || agentInfo?.name === 'OpenCode') && args.includes('acp') && /^2\./u.test(agentInfo?.version ?? '')) return 'opencode';
  return null;
}

export async function readImage(ctx, block, signal) {
  if (typeof block.data === 'string' && block.mimeType) return { type: 'image', mimeType: block.mimeType, data: block.data };
  const stored = await ctx.get('attachments').readImage(block.attachment, signal);
  return { type: 'image', mimeType: stored.ref.mediaType, data: Buffer.from(stored.data).toString('base64') };
}

export function historyMessage(message) {
  const { id, role, source } = message;
  const metadata = {};
  for (const key of ['kind', 'provider', 'model', 'callId', 'form']) {
    if (typeof source?.[key] === 'string') metadata[key] = source[key];
  }
  return {
    id, role, source: metadata,
    ...(role === 'tool' ? { toolCallId: message.toolCallId ?? source?.callId, isError: Boolean(message.isError) } : {}),
    content: (message.content ?? []).filter(block => block.type !== 'reasoning'),
  };
}

export async function nativeMessages(ctx, previous, signal) {
  const result = [];
  const used = new Set();
  const pending = new Map();
  for (const raw of previous) {
    signal.throwIfAborted();
    const message = historyMessage(raw);
    const content = [];
    for (const block of message.content) {
      if (block.type === 'text') content.push({ type: 'text', text: block.text });
      else if (block.type === 'image') content.push(await readImage(ctx, block, signal));
      else if (block.type === 'tool-call') {
        if (!block.id || pending.has(block.id)) throw new Error('历史工具调用缺少唯一标识，无法配对结果。');
        const id = used.has(block.id) ? `call_${randomUUID().replaceAll('-', '')}` : block.id;
        pending.set(block.id, id);
        used.add(id);
        content.push({ type: 'tool-call', id, name: block.name, arguments: block.arguments });
      } else if (['tool-addition', 'tool-removal'].includes(block.type)) {
        content.push({ type: 'text', text: `[${block.type}] ${block.toolName}` });
      } else {
        throw new Error(`无法原生导入「${block.type}」类型的历史内容。`);
      }
    }
    if (message.role === 'tool') {
      const key = message.toolCallId;
      if (!pending.has(key)) throw new Error('历史工具结果缺少对应的调用，已停止导入。');
      message.toolCallId = pending.get(key);
      message.source.callId = message.toolCallId;
      pending.delete(key);
    }
    if (content.length || message.role === 'tool') result.push({ ...message, content });
  }
  if (pending.size) throw new Error('历史中仍有未返回结果的工具调用，已停止导入。');
  return result;
}

export async function seedHistory(ctx, config, cwd, model, previous, session) {
  const kind = historyBackend(config, session);
  if (!kind) return;
  if (!(session.capabilities.loadSession || session.capabilities.sessionCapabilities?.resume)) {
    throw new Error('此 ACP 后端未提供恢复会话的能力，无法加载原生历史。');
  }
  const messages = await nativeMessages(ctx, previous, session.signal);
  const params = {
    command: config.command, args: config.args, env: config.environment, cwd, model, messages,
    signal: session.signal, createSession: session.createSession,
  };
  const importers = { codex: importCodexHistory, claude: importClaudeHistory, opencode: importOpenCodeHistory, gemini: importGeminiHistory };
  const id = kind === 'extension'
    ? (await session.importHistory(messages)).sessionId
    : await importers[kind](params);
  if (typeof id !== 'string' || !id) throw new Error('原生历史导入未返回有效的 ACP 会话标识。');
  return id;
}
