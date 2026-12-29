import { randomUUID } from 'node:crypto';
import { link, mkdir, open, realpath, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const UUID = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/i;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const TOOL_ID = /^[\w-]+$/;
const TOOL_NAME = /^[\w-]{1,128}$/;

function claudeProjectKey(cwd) {
  // Claude Code uses the ASCII-sanitized absolute path, with a hash for long paths.
  const sanitized = cwd.replace(/[^a-zA-Z0-9]/g, '-');
  if (sanitized.length <= 200) return sanitized;
  let hash = 0;
  for (let i = 0; i < cwd.length; i++) hash = (Math.imul(hash, 31) + cwd.charCodeAt(i)) | 0;
  return `${sanitized.slice(0, 200)}-${Math.abs(hash).toString(36)}`;
}

function historicalContent(content) {
  const blocks = [];
  for (const block of content) {
    if (block.type === 'text' && block.text.trim()) blocks.push(block);
    if (block.type === 'image') {
      if (!IMAGE_TYPES.has(block.mimeType) || !block.data) {
        throw new Error('Claude Code 无法导入历史图片的格式或数据。');
      }
      blocks.push({
        type: 'image',
        source: { type: 'base64', media_type: block.mimeType, data: block.data },
      });
    }
  }
  return blocks;
}

function plainText(text) {
  return { type: 'text', text };
}

function toolInput(rawArguments) {
  try {
    const parsed = JSON.parse(rawArguments);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
  } catch {
    // A failed call can contain the original unparseable arguments.
  }
  return { dsh_raw_arguments: rawArguments };
}

function pairTools(messages) {
  const openCalls = new Map();
  const byCall = new Map();
  const byResult = new Map();
  const usedIds = new Set();
  let afterResult = false;

  for (const message of messages) {
    if (message.role === 'tool') {
      const pair = openCalls.get(message.toolCallId);
      if (pair) {
        const originalId = pair.call.id;
        const id = TOOL_ID.test(originalId) && !usedIds.has(originalId)
          ? originalId : `toolu_${randomUUID().replaceAll('-', '')}`;
        usedIds.add(id);
        pair.id = id;
        byCall.set(pair.call, pair);
        byResult.set(message, pair);
        openCalls.delete(originalId);
      }
      afterResult = true;
      continue;
    }

    if (message.role === 'system' || message.role === 'developer') continue;
    if (message.role !== 'assistant' || afterResult) openCalls.clear();
    afterResult = false;
    if (message.role !== 'assistant') continue;

    for (const block of message.content) {
      if (block.type === 'tool-call' && block.id && TOOL_NAME.test(block.name)) {
        openCalls.set(block.id, { call: block, assistant: message });
      }
    }
  }
  return { byCall, byResult };
}

function transcriptRecords(sessionId, cwd, messages) {
  const { byCall, byResult } = pairTools(messages);
  const usedUuids = new Set();
  const assistantUuids = new Map();
  const records = [];
  const timestamp = new Date().toISOString();
  let parentUuid = null;
  let assistantMessageId;

  for (const item of messages) {
    const role = item.role === 'assistant' ? 'assistant' : 'user';
    const pair = byResult.get(item);
    let content;

    if (role === 'assistant') {
      content = item.content.flatMap(block => {
        if (block.type !== 'tool-call') return historicalContent([block]);
        const matched = byCall.get(block);
        return [matched ? {
          type: 'tool_use', name: block.name, id: matched.id, input: toolInput(block.arguments),
        } : plainText(`Historical DSH tool call without a linked result: ${block.name} (${block.id})\n${block.arguments}`)];
      });
    } else {
      content = historicalContent(item.content);
      if (item.role === 'tool') {
        content = pair ? [{
          type: 'tool_result',
          tool_use_id: pair.id,
          content,
          is_error: Boolean(item.isError),
        }] : [plainText(`Historical DSH tool ${item.isError ? 'error' : 'result'} without a linked call (${item.toolCallId}):`), ...content];
      } else if (content.length && (item.role === 'system' || item.role === 'developer')) {
        content.unshift(plainText(`Historical DSH ${item.role} context:`));
      }
    }
    if (!content.length) continue;

    const uuid = UUID.test(item.id) && !usedUuids.has(item.id.toLowerCase())
      ? item.id.toLowerCase() : randomUUID();
    usedUuids.add(uuid);
    // Consecutive assistant fragments belong to the same Claude message.
    assistantMessageId = role === 'assistant' ? assistantMessageId ?? `msg_${uuid.replaceAll('-', '')}` : undefined;
    const message = role === 'assistant' ? {
      id: assistantMessageId,
      type: 'message',
      role,
      model: '<dsh-history>',
      content,
      stop_reason: content.some(block => block.type === 'tool_use') ? 'tool_use' : 'end_turn',
      stop_sequence: null,
      usage: { input_tokens: 0, output_tokens: 0 },
    } : { role, content };

    if (role === 'assistant') assistantUuids.set(item, uuid);
    records.push({
      type: role,
      uuid,
      parentUuid,
      sessionId,
      cwd,
      timestamp,
      isSidechain: false,
      userType: 'external',
      message,
      ...(pair && { sourceToolAssistantUUID: assistantUuids.get(pair.assistant) }),
      dshHistory: { id: item.id, role: item.role, source: item.source },
    });
    parentUuid = uuid;
  }
  if (!records.length) throw new Error('没有可导入 Claude Code 的历史消息。');
  return records;
}

export async function importClaudeHistory({ env = {}, cwd, messages, signal }) {
  signal?.throwIfAborted();
  const project = (await realpath(cwd)).normalize('NFC');
  const configuredDir = env.CLAUDE_CONFIG_DIR ?? process.env.CLAUDE_CONFIG_DIR;
  if (configuredDir === '') throw new Error('CLAUDE_CONFIG_DIR 为空，Claude Code 与 ACP 无法共享历史目录。');
  const userHome = (process.platform === 'win32' ? env.USERPROFILE : env.HOME) || homedir();
  const configDir = configuredDir === undefined ? join(userHome, '.claude') : resolve(cwd, configuredDir);
  const directory = join(configDir.normalize('NFC'), 'projects', claudeProjectKey(project));
  const sessionId = randomUUID();
  const records = transcriptRecords(sessionId, project, messages);
  const transcript = join(directory, `${sessionId}.jsonl`);
  const staging = join(directory, `${sessionId}.tmp`);

  signal?.throwIfAborted();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const file = await open(staging, 'wx', 0o600);
  try {
    try {
      await file.writeFile(`${records.map(record => JSON.stringify(record)).join('\n')}\n`, { signal });
    } finally {
      await file.close();
    }
    signal?.throwIfAborted();
    await link(staging, transcript);
  } finally {
    await unlink(staging);
  }
  return sessionId;
}
