import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';

function projectKey(cwd) {
  return process.platform === 'win32' ? resolve(cwd).toLowerCase() : resolve(cwd);
}

async function projectDir(base, cwd) {
  let registry;
  try {
    registry = JSON.parse(await readFile(join(base, 'projects.json'), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw new Error('无法读取 Gemini CLI 工作区登记表。');
  }
  const slug = registry.projects?.[projectKey(cwd)];
  if (!slug) return;
  if (basename(slug) !== slug || slug === '.' || slug === '..') throw new Error('Gemini CLI 的工作区标识无效。');
  const dir = join(base, 'tmp', slug);
  const owner = await readFile(join(dir, '.project_root'), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!owner || projectKey(owner.trim()) !== projectKey(cwd)) return;
  return dir;
}

function part(block) {
  return block.type === 'image'
    ? { inlineData: { mimeType: block.mimeType, data: block.data } }
    : { text: block.text };
}

export function geminiRecords(messages, timestamp) {
  const records = [];
  const calls = new Map();
  for (const message of messages) {
    if (message.role === 'tool') {
      const tool = calls.get(message.toolCallId);
      if (!tool) throw new Error('Gemini 历史导入无法匹配工具结果。');
      calls.delete(tool.id);
      const text = message.content.filter(block => block.type === 'text').map(block => block.text).join('\n');
      const response = message.isError ? { error: text } : { output: text };
      tool.status = message.isError ? 'error' : 'success';
      tool.result = [
        { functionResponse: { id: tool.id, name: tool.name, response } },
        ...message.content.filter(block => block.type === 'image').map(part),
      ];
      tool.resultDisplay = text;
      continue;
    }
    const assistant = message.role === 'assistant';
    const content = message.content.filter(block => block.type !== 'tool-call').map(part);
    if (!assistant && message.role !== 'user') content.unshift({ text: `[DSH history: ${message.role}]\n` });
    // The CLI filters slash commands and '?' prompts when reconstructing chat.
    if (!assistant && /^[/?]/u.test(content[0]?.text?.trimStart() ?? '')) content.unshift({ text: '[DSH user]\n' });
    const record = { id: randomUUID(), timestamp, type: assistant ? 'gemini' : 'user', content };
    if (assistant) {
      if (message.source?.model) record.model = message.source.model;
      for (const block of message.content) {
        if (block.type !== 'tool-call') continue;
        let args;
        try { args = JSON.parse(block.arguments); }
        catch { throw new Error('Gemini 历史工具参数不是有效的 JSON。'); }
        const call = { id: block.id, name: block.name, args };
        calls.set(call.id, call);
        (record.toolCalls ??= []).push(call);
      }
    }
    records.push(record);
  }
  if (calls.size) throw new Error('Gemini 历史中的工具调用缺少结果。');
  return records;
}

export async function importGeminiHistory({ cwd, env = {}, messages, signal, createSession }) {
  const home = env.GEMINI_CLI_HOME || process.env.GEMINI_CLI_HOME ||
    (process.platform === 'win32' ? env.USERPROFILE : env.HOME) || homedir();
  const base = resolve(cwd, home, '.gemini');
  let project = await projectDir(base, cwd);
  if (!project) {
    // Let Gemini itself claim the workspace slug and hold its registry lock.
    await createSession();
    project = await projectDir(base, cwd);
  }
  if (!project) throw new Error('Gemini CLI 未登记当前工作区，无法安全定位会话目录。');
  signal.throwIfAborted();
  const sessionId = randomUUID();
  const timestamp = new Date().toISOString();
  const record = {
    sessionId, projectHash: createHash('sha256').update(cwd).digest('hex'),
    startTime: timestamp, lastUpdated: timestamp, messages: geminiRecords(messages, timestamp),
  };
  const chats = join(project, 'chats');
  await mkdir(chats, { recursive: true, mode: 0o700 });
  // Avoid the current-minute recording file created by some versions during load.
  const file = `session-${timestamp.slice(0, 16).replace(':', '-')}-aaa-${sessionId.slice(0, 8)}.json`;
  await writeFile(join(chats, file), JSON.stringify(record), { mode: 0o600, flag: 'wx', signal });
  return sessionId;
}
