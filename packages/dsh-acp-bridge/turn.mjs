import { randomUUID } from 'node:crypto';

export const DISPLAY_TOOL = 'acp_bridge_display';

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

function textContent(block) {
  if (block?.type === 'text') return block.text;
  if (block?.type === 'resource_link') return block.uri;
  if (block?.type === 'resource') return block.resource?.text ?? block.resource?.uri;
}

function outputContent(call) {
  const lines = (call.content ?? []).flatMap(block => {
    if (block.type === 'diff') return [String(block.path), String(block.newText ?? '')];
    if (block.type === 'terminal') return [`Terminal ${block.terminalId}`];
    const text = textContent(block.type === 'content' ? block.content : block);
    return typeof text === 'string' ? [text] : [];
  });
  if (lines.length === 0 && call.rawOutput !== undefined) {
    lines.push(typeof call.rawOutput === 'string' ? call.rawOutput : JSON.stringify(call.rawOutput));
  }
  return lines;
}

function toolError(call, lines, endReason) {
  if (call.status !== 'completed') {
    if (call.status === 'failed') return 'ACP 工具执行失败。';
    if (call.status === 'cancelled') return 'ACP 工具执行已取消。';
    return `ACP 工具未返回最终状态（${endReason}）。`;
  }
  if (call.kind !== 'execute' || typeof call.rawInput?.command !== 'string') return;
  const exit = call.rawOutput?.metadata?.exit;
  if (!Number.isInteger(exit)) return;
  if (exit !== 0) return `ACP 终端命令异常退出（退出码 ${exit}）。`;

  // OpenCode's Windows shell can return exit 0 after a non-terminating
  // PowerShell command-resolution error. Match the error record or its concise form.
  const output = lines.join('\n').replace(/\x1b\[[0-9;]*m/g, '');
  if (process.platform === 'win32' && (
    /^\s*\+ FullyQualifiedErrorId\s*:\s*CommandNotFoundException\s*$/m.test(output)
    || /^[^:\r\n]+:\s+The term '[^'\r\n]+' is not recognized as a name of a cmdlet, function, script file, or executable program\./m.test(output)
  )) return 'PowerShell 报告命令不存在（退出码 0）。';
}

function nonNegativeInt(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function safeAdd(...values) {
  let total = 0;
  for (const value of values) {
    total += value;
    if (!Number.isSafeInteger(total)) return undefined;
  }
  return total;
}

// Normalize ACP PromptResponse.usage into DSH's disjoint TokenUsage contract so
// both Trajectory (token breakdown & TPS) and dsh-token-meter accept it cleanly.
export function normalizeAcpUsage(usage) {
  if (!usage || typeof usage !== 'object') return undefined;
  const rawInput = nonNegativeInt(usage.inputTokens);
  const rawOutput = nonNegativeInt(usage.outputTokens);
  if (rawInput === undefined || rawOutput === undefined) return undefined;

  const cacheRead = nonNegativeInt(usage.cachedReadTokens ?? usage.cacheReadTokens);
  const cacheWrite = nonNegativeInt(usage.cachedWriteTokens ?? usage.cacheWriteTokens);
  const rawReasoning = nonNegativeInt(usage.thoughtTokens ?? usage.reasoningTokens);
  const rawTotal = nonNegativeInt(usage.totalTokens);

  const cacheTotal = safeAdd(cacheRead ?? 0, cacheWrite ?? 0);
  if (cacheTotal === undefined) return undefined;

  const disjointPrompt = safeAdd(rawInput, cacheTotal);
  const inclusivePrompt = cacheTotal > 0 && rawInput >= cacheTotal ? rawInput : undefined;
  const foldedOutput = rawReasoning !== undefined ? safeAdd(rawOutput, rawReasoning) : undefined;
  const disjointTotal = disjointPrompt !== undefined ? safeAdd(disjointPrompt, rawOutput) : undefined;
  const inclusiveTotal = inclusivePrompt !== undefined ? safeAdd(inclusivePrompt, rawOutput) : undefined;
  const disjointFoldedTotal = disjointPrompt !== undefined && foldedOutput !== undefined
    ? safeAdd(disjointPrompt, foldedOutput)
    : undefined;
  const inclusiveFoldedTotal = inclusivePrompt !== undefined && foldedOutput !== undefined
    ? safeAdd(inclusivePrompt, foldedOutput)
    : undefined;

  let inputTokens = rawInput;
  let outputTokens = rawOutput;
  let reasoningTokens = rawReasoning !== undefined && rawReasoning <= rawOutput ? rawReasoning : undefined;
  let totalTokens;

  if (rawTotal !== undefined) {
    if (disjointTotal !== undefined && disjointTotal === rawTotal) {
      totalTokens = rawTotal;
    } else if (inclusiveTotal !== undefined && inclusiveTotal === rawTotal) {
      inputTokens = rawInput - cacheTotal;
      totalTokens = rawTotal;
    } else if (disjointFoldedTotal !== undefined && disjointFoldedTotal === rawTotal) {
      outputTokens = foldedOutput;
      reasoningTokens = rawReasoning;
      totalTokens = rawTotal;
    } else if (inclusiveFoldedTotal !== undefined && inclusiveFoldedTotal === rawTotal) {
      inputTokens = rawInput - cacheTotal;
      outputTokens = foldedOutput;
      reasoningTokens = rawReasoning;
      totalTokens = rawTotal;
    } else if (
      disjointTotal !== undefined
      && (cacheRead === undefined || cacheWrite === undefined)
      && rawTotal >= disjointTotal
    ) {
      totalTokens = rawTotal;
    } else if (
      inclusiveTotal !== undefined
      && (cacheRead === undefined || cacheWrite === undefined)
      && rawTotal >= inclusiveTotal
    ) {
      inputTokens = rawInput - cacheTotal;
      totalTokens = rawTotal;
    } else if (disjointTotal !== undefined) {
      totalTokens = disjointTotal;
    }
  } else if (disjointTotal !== undefined) {
    totalTokens = disjointTotal;
  }

  if (reasoningTokens !== undefined && reasoningTokens > outputTokens) {
    reasoningTokens = undefined;
  }

  return {
    inputTokens,
    outputTokens,
    ...(totalTokens !== undefined ? { totalTokens } : {}),
    ...(cacheRead !== undefined ? { cacheReadTokens: cacheRead } : {}),
    ...(cacheWrite !== undefined ? { cacheWriteTokens: cacheWrite } : {}),
    ...(reasoningTokens !== undefined ? { reasoningTokens } : {}),
  };
}

// One backend prompt can span several DSH steps. A card settles its step so the
// host can render it and await the result while the ACP connection stays live.
export class AcpTurn {
  queue = [];
  readIndex = 0;
  waiting;
  calls = new Map();
  displayCalls = new Map();
  abort = new AbortController();

  constructor(ticket, signal) {
    this.ticket = ticket;
    this.signal = signal ? AbortSignal.any([signal, this.abort.signal]) : this.abort.signal;
  }

  push(event) {
    this.queue.push(event);
    this.waiting?.resolve();
  }

  async next(signal) {
    signal?.throwIfAborted();
    if (this.readIndex === this.queue.length) {
      this.waiting = deferred();
      const abort = () => this.waiting.resolve();
      signal?.addEventListener('abort', abort, { once: true });
      try {
        await this.waiting.promise;
        signal?.throwIfAborted();
      } finally {
        signal?.removeEventListener('abort', abort);
        this.waiting = undefined;
      }
    }
    const event = this.queue[this.readIndex++];
    if (this.readIndex === this.queue.length) {
      this.queue = [];
      this.readIndex = 0;
    }
    return event;
  }

  update(update) {
    switch (update.sessionUpdate) {
      case 'agent_message_chunk':
      case 'agent_thought_chunk': {
        const text = textContent(update.content);
        if (text) this.push({ type: update.sessionUpdate === 'agent_message_chunk' ? 'text' : 'reasoning', text });
        break;
      }
      case 'tool_call':
      case 'tool_call_update':
        this.tool(update);
        break;
    }
  }

  tool(update, permission = false) {
    const id = update?.toolCallId;
    if (typeof id !== 'string' || !id) return undefined;
    let call = this.calls.get(id);
    if (!call) {
      call = { id: randomUUID(), name: DISPLAY_TOOL, backendId: id, ready: deferred(), outcome: deferred() };
      this.calls.set(id, call);
    }
    for (const key of ['title', 'kind', 'content', 'rawInput', 'rawOutput', 'status']) {
      if (update[key] !== undefined && update[key] !== null) call[key] = update[key];
    }
    const finished = ['completed', 'failed', 'cancelled'].includes(call.status);
    if (permission || finished || update.sessionUpdate === 'tool_call' || call.title || call.rawInput !== undefined) {
      this.announce(call);
    }
    // A pending event can contain only a placeholder title and partial input.
    if (permission || finished || (update.status === 'in_progress' && update.rawInput != null)) call.ready.resolve();
    if (finished && (call.content?.length || call.rawOutput !== undefined)) this.resolveTool(call);
    return call;
  }

  announce(call) {
    if (this.displayCalls.has(call.id)) return;
    this.displayCalls.set(call.id, call);
    this.push({ type: 'tool', call });
  }

  capture(name, args, id, result) {
    if (this.settled || this.signal.aborted) return;
    this.announce({ id, name, args, result });
  }

  resolveTool(call, endReason) {
    const lines = outputContent(call);
    const message = toolError(call, lines, endReason);
    const latestInput = JSON.stringify(call.rawInput);
    if (call.presented && latestInput !== undefined && latestInput !== call.presentedInput) {
      lines.unshift(`ACP tool input: ${latestInput}`);
    }
    const content = lines.map(text => ({ type: 'text', text }));
    if (!message) {
      call.outcome.resolve({ isError: false, content, value: { content } });
      return;
    }
    call.outcome.resolve({ isError: true, error: { message }, content: [{ type: 'text', text: message }, ...content] });
  }

  finish(result) {
    this.settled = true;
    for (const call of this.calls.values()) {
      call.ready.resolve();
      this.resolveTool(call, result.response?.stopReason ?? 'connection interrupted');
    }
    this.push({ type: 'end', ...result });
  }

  async *segment(signal) {
    let index = 0;
    let block;
    const close = () => ({ type: 'block-end', index: index++, block });
    while (true) {
      const event = await this.next(signal);
      if (event.type === 'text' || event.type === 'reasoning') {
        if (block?.type !== event.type) {
          if (block) yield close();
          block = { type: event.type, text: '' };
          yield { type: 'block-start', index, blockType: block.type };
        }
        block.text += event.text;
        yield { ...event, type: `${block.type}-delta`, index };
        continue;
      }
      if (block) yield close();
      if (event.type === 'tool') {
        const { call } = event;
        await call.ready?.promise;
        signal?.throwIfAborted();
        const { id, name, backendId, title, kind, rawInput, args: nativeArgs } = call;
        call.presented = true;
        call.presentedInput = JSON.stringify(rawInput);
        const args = JSON.stringify(name === DISPLAY_TOOL
          ? { description: title ?? kind ?? 'ACP tool', ...(kind ? { kind } : {}), toolCallId: backendId, input: rawInput }
          : nativeArgs);
        yield { type: 'block-start', index, blockType: 'tool-call' };
        yield { type: 'tool-call-delta', index, id, name, argumentsDelta: args };
        yield { type: 'block-end', index, block: { type: 'tool-call', id, name, arguments: args } };
      } else {
        this.consumed = true;
        this.calls.clear();
        this.displayCalls.clear();
        if (event.error) throw event.error;
        const { stopReason, usage } = event.response;
        const normalizedUsage = normalizeAcpUsage(usage);
        if (normalizedUsage) {
          yield { type: 'usage', usage: normalizedUsage };
        }
        if (stopReason === 'max_tokens') {
          yield { type: 'finish', reason: { kind: 'max-tokens' } };
          return;
        }
        if (stopReason !== 'end_turn') throw new Error(`ACP stopped the turn with ${stopReason}.`);
      }
      yield { type: 'finish', reason: { kind: 'stop' } };
      return;
    }
  }
}
