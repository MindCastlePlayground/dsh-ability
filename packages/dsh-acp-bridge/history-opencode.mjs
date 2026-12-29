import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnBackend } from './acp-client.mjs';

const IMPORT_TIMEOUT_MS = 60_000;
const USER_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);

function nativeId(prefix, timestamp) {
  return `${prefix}_${timestamp.toString(16).padStart(12, '0')}${randomBytes(7).toString('hex')}`;
}

function modelRef(model) {
  const match = typeof model === 'string' && /^([^/#]+)\/([^#]+)(?:#([^#]+))?$/u.exec(model);
  if (!match) return undefined;
  const [, providerID, id, variant] = match;
  return { providerID, id, ...(variant ? { variant } : {}) };
}

function historicalSource(source) {
  if (!source) return undefined;
  const { replayState: _replayState, ...metadata } = source;
  return metadata;
}

function contentBlocks(message, allowed) {
  const blocks = message.content.filter(block => block.type !== 'reasoning');
  for (const block of blocks) {
    if (!allowed.includes(block.type)) throw new Error('OpenCode 不支持导入该历史消息的内容类型。');
  }
  return blocks;
}

function toolInput(raw) {
  // A malformed or non-object input remains available as the original JSON string.
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    // DSH records the input even if its tool rejected malformed JSON.
  }
  return { input: raw };
}

function resultContent(block) {
  if (block.type === 'text') return { type: 'text', text: block.text };
  return { type: 'file', uri: `data:${block.mimeType};base64,${block.data}`, mime: block.mimeType };
}

function userRecords(record, message) {
  const records = [];
  const prefix = message.role === 'user' ? '' : `[DSH historical ${message.role} message]\n`;
  let text = [];
  let files = [];
  const addRecord = () => {
    records.push({
      ...record, type: 'user',
      id: records.length ? nativeId('msg', record.time.created) : record.id,
      text: (records.length ? '' : prefix) + text.join('\n'),
      ...(files.length ? { files } : {}),
    });
    text = [];
    files = [];
  };
  for (const block of contentBlocks(message, ['text', 'image'])) {
    if (block.type === 'text') {
      // OpenCode sends a user message's attachments after its text.
      if (files.length) addRecord();
      text.push(block.text);
    } else {
      if (!USER_IMAGE_MIMES.has(block.mimeType)) throw new Error('OpenCode 无法在用户历史中回放此图片格式。');
      files.push({ data: block.data, mime: block.mimeType, source: { type: 'inline' } });
    }
  }
  if (text.length || files.length) addRecord();
  return records;
}

function transferData(cwd, model, messages) {
  const currentModel = modelRef(model);
  const created = Date.now() - messages.length;
  const exported = [];
  const pendingCalls = new Map();
  const usedCallIds = new Set();
  for (const [index, message] of messages.entries()) {
    const time = created + index;
    const source = historicalSource(message.source);
    if (message.role === 'tool') {
      const callId = message.toolCallId ?? source?.callId;
      const call = pendingCalls.get(callId);
      if (!call) throw new Error('OpenCode 无法导入缺少对应调用的历史工具结果。');
      pendingCalls.delete(callId);
      const content = contentBlocks(message, ['text', 'image']).map(resultContent);
      const metadata = { ...call.state.metadata, dshResultId: message.id, dshResultSource: source };
      call.time.completed = time;
      call.state = message.isError
        ? {
            status: 'error', input: call.state.input, metadata,
            error: { type: 'ToolError', message: content.filter(block => block.type === 'text').map(block => block.text).join('\n') },
            ...(content.length ? { content } : {}),
          }
        : {
            status: 'completed', input: call.state.input, metadata,
            content: content.length ? content : [{ type: 'text', text: '' }],
          };
      continue;
    }

    const record = {
      id: nativeId('msg', time),
      time: { created: time },
      metadata: { dshMessageId: message.id, dshRole: message.role, dshSource: source },
    };
    if (['user', 'system', 'developer'].includes(message.role)) {
      exported.push(...userRecords(record, message));
      continue;
    }

    if (message.role !== 'assistant') throw new Error('OpenCode 不支持导入该历史消息的角色。');
    const content = contentBlocks(message, ['text', 'tool-call']).map(block => {
      if (block.type === 'text') return { type: 'text', text: block.text };
      if (!block.id || !block.name || typeof block.arguments !== 'string' || pendingCalls.has(block.id)) {
        throw new Error('OpenCode 无法导入标识或参数不完整的历史工具调用。');
      }
      const id = usedCallIds.has(block.id) ? nativeId('call', time) : block.id;
      usedCallIds.add(block.id);
      const call = {
        type: 'tool', id, name: block.name,
        time: { created: time, completed: time },
        state: {
          status: 'error', input: toolInput(block.arguments),
          error: { type: 'ImportedIncompleteTool', message: 'No result was recorded in the DSH history.' },
          metadata: { dshCallId: block.id },
        },
      };
      pendingCalls.set(block.id, call);
      return call;
    });
    if (content.length === 0) continue;
    const sourceModel = source?.provider && source?.model && { providerID: source.provider, id: source.model };
    exported.push({
      ...record, type: 'assistant', agent: 'build', content,
      model: sourceModel || currentModel || { providerID: 'dsh', id: 'history' },
      finish: content.some(part => part.type === 'tool') ? 'tool-calls' : 'stop',
      time: { ...record.time, completed: time },
    });
  }

  return {
    info: {
      id: nativeId('ses', Date.now()), projectID: 'global', title: 'DSH conversation',
      ...(currentModel ? { model: currentModel } : {}),
      cost: 0, tokens: { input: 0, output: 0, reasoning: 0, cache: { read: 0, write: 0 } },
      time: { created, updated: Date.now() }, location: { directory: cwd },
    },
    messages: exported,
  };
}

function stopImport(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    const taskkill = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'taskkill.exe');
    try {
      execFile(taskkill, ['/pid', String(child.pid), '/t', '/f'], { windowsHide: true, timeout: 2_000 }, error => {
        if (error) child.kill('SIGKILL');
      });
    } catch {
      child.kill('SIGKILL');
    }
    return;
  }
  try {
    process.kill(-child.pid, 'SIGKILL');
  } catch (error) {
    if (error.code !== 'ESRCH') child.kill('SIGKILL');
  }
}

export async function importOpenCodeHistory({ command, args, env, cwd, model, messages, signal }) {
  const acpIndex = args.lastIndexOf('acp');
  if (acpIndex < 0) throw new Error('OpenCode 启动参数中缺少 acp 子命令，无法原生导入历史。');
  signal?.throwIfAborted();
  const data = transferData(cwd, model, messages);
  const inputDir = await mkdtemp(join(tmpdir(), 'aaa-opencode-history-'));
  try {
    const file = join(inputDir, 'session.json');
    await writeFile(file, JSON.stringify(data), { mode: 0o600, signal });
    const timeout = AbortSignal.timeout(IMPORT_TIMEOUT_MS);
    const runSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
    const importArgs = [...args.slice(0, acpIndex), 'session', 'import', '--standalone', '--log-level', 'none', '--directory', cwd, file];
    await new Promise((resolve, reject) => {
      runSignal.throwIfAborted();
      const child = spawnBackend(command, importArgs, {
        cwd, env: env && { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'ignore'], detached: process.platform !== 'win32',
      });
      const abort = () => stopImport(child);
      runSignal.addEventListener('abort', abort, { once: true });
      let stdout = '';
      let spawnError;
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => { stdout = (stdout + chunk).slice(-8192); });
      child.on('error', error => { spawnError = error; });
      child.once('close', code => {
        runSignal.removeEventListener('abort', abort);
        if (signal?.aborted) return reject(signal.reason);
        if (timeout.aborted) return reject(new Error('OpenCode 原生会话导入超时。'));
        if (spawnError) return reject(new Error(`无法启动 OpenCode 会话导入程序（${spawnError.code ?? 'process error'}）。`));
        if (code !== 0 || !stdout.split(/\r?\n/u).some(line => line.trim() === `Imported session: ${data.info.id}`)) {
          return reject(new Error('OpenCode 未确认原生会话导入成功。请确认后端支持 OpenCode 2 的会话导入命令。'));
        }
        resolve();
      });
    });
    return data.info.id;
  } finally {
    await rm(inputDir, { recursive: true, force: true });
  }
}
