import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { PROVIDER, activeEditVersionKey } from './provider.mjs';

const validId = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const validBackendId = /^[a-z0-9][a-z0-9_-]{0,47}$/;
const text = description => ({ type: 'string', description });

async function rootOf(directory, id) {
  if (!validId.test(id)) throw new Error('Invalid DSH session id.');
  try {
    return JSON.parse(await readFile(join(directory, `${id}.json`), 'utf8')).root;
  } catch (error) {
    if (error.code === 'ENOENT') return id;
    throw error;
  }
}

function result(name, description, parameters, execute) {
  return {
    name, description, execute,
    parameters: {type: 'object', properties: parameters, required: ['action']},
    output: { schema: {}, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }] },
  };
}

export function registerSessionTools(ctx, stateDir) {
  const directory = join(stateDir, 'session-families');
  ctx.tools.register(result('dsh_session',
    'Create an ACP conversation in the current workspace, list related conversations, read their history, or enqueue a message in FIFO order. Omitting session_id addresses the current conversation.', {
      action: { ...text('Session operation.'), enum: ['create', 'list', 'read', 'send'] },
      session_id: text('A conversation returned by list or create.'),
      backend: text('Optional ACP backend id to target when creating a conversation (defaults to the default ACP backend).'),
      message: text('Message for send.'),
      request_id: text('Optional stable id for safely retrying an enqueue request.'),
    }, async ({ action, session_id, backend, message, request_id }, { agent, signal }) => {
      if (!agent?.id) throw new Error('An owning DSH agent is required.');
      const root = await rootOf(directory, agent.id);
      const sessionId = session_id ?? agent.id;
      if (action === 'create') {
        if (backend !== undefined && (typeof backend !== 'string' || !validBackendId.test(backend))) {
          throw new Error('Invalid ACP backend id.');
        }
        const commands = ctx.sessionController.commands;
        if (backend && typeof commands.selectModel !== 'function') {
          throw new Error('This DSH version cannot select an ACP backend for a new session.');
        }
        const registry = ctx.get?.('workspaceRegistry');
        const workspace = typeof registry?.resolveBySession === 'function' ? registry.resolveBySession(agent.id) : undefined;
        const location = workspace
          ? { workspaceId: workspace.id }
          : { cwd: await ctx.workingDirectory.ensure(agent, signal) };
        const created = await commands.create({ ...location, agentPreset: 'acp-bridge' });
        if (!validId.test(created.sessionId)) throw new Error('DSH returned an invalid session id.');
        if (backend) {
          await ctx.sessionController.commands.selectModel({
            sessionId: created.sessionId,
            provider: PROVIDER,
            model: `b:${backend}`,
          });
        }
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await writeFile(join(directory, `${created.sessionId}.json`), JSON.stringify({ root }), { flag: 'wx', mode: 0o600 });
        return { sessionId: created.sessionId, ...(backend ? { backend } : {}) };
      }
      if (action === 'list') {
        let files;
        try { files = await readdir(directory); }
        catch (error) { if (error.code !== 'ENOENT') throw error; files = []; }
        const ids = new Set([agent.id, root]);
        for (const file of files) {
          const id = basename(file, '.json');
          if (file.endsWith('.json') && validId.test(id) && await rootOf(directory, id) === root) ids.add(id);
        }
        return { sessionIds: [...ids] };
      }
      if (await rootOf(directory, sessionId) !== root) throw new Error('Session is outside this conversation family.');
      if (action === 'send') {
        if (!message?.trim()) throw new Error('A non-empty message is required.');
        const requestId = request_id ?? randomUUID();
        if (!validId.test(requestId)) throw new Error('Invalid request id.');
        const target = await ctx.sessionController.commands.resolveAgent(sessionId);
        const accepted = (source) => source.kind === 'dsh-acp-bridge' && source.senderSessionId === agent.id && source.requestId === requestId;
        const queued = target.inbox.nextTurn.some((item) => accepted(item.source));
        const logged = target.session.snapshotEvents().some(({ type, data }) => type === 'user/message' && accepted(data.source));
        if (!queued && !logged) {
          const summary = `Message from DSH session ${agent.id}`;
          target.followup({
            id: randomUUID(), role: 'user',
            source: { kind: 'dsh-acp-bridge', form: 'notice', summary, senderSessionId: agent.id, requestId },
            content: [{ type: 'text', text: `[${summary}]\n${message}` }],
          });
        }
        return { sessionId, requestId, accepted: true };
      }
      const observation = await ctx.sessionQuery.observeSession(sessionId, { signal, projectionMode: 'all' });
      try {
        const events = observation.events.filter(({ type }) => [
          'user/message', 'assistant/message', 'assistant/attempt', 'turn/start', 'turn/end', 'tool/result',
        ].includes(type));
        const entries = [];
        let budget = 48_000;
        for (const event of events.slice(-50).reverse()) {
          const serialized = JSON.stringify(event);
          if (serialized.length > budget) break;
          entries.unshift(event);
          budget -= serialized.length;
        }
        const editVersionKey = activeEditVersionKey({ events: observation.events });
        return {
          sessionId, events: entries, olderEventsOmitted: events.length - entries.length,
          inbox: observation.projections?.values?.inbox,
          ...(editVersionKey ? { editVersionKey } : {}),
        };
      } finally {
        observation[Symbol.dispose]();
      }
    }));

  ctx.tools.register(result('dsh_goal',
    'Read or update the current conversation’s DSH goal.', {
      action: { ...text('Goal operation.'), enum: ['get', 'create', 'pause', 'resume', 'complete'] },
      objective: text('Outcome to pursue when creating a goal.'),
    }, ({ action, objective }, { agent }) => {
      if (!agent?.id) throw new Error('An owning DSH agent is required.');
      const goal = ctx.goals.get(agent);
      if (action === 'get') return goal ?? null;
      if (action === 'create') {
        if (!objective?.trim()) throw new Error('A goal objective is required.');
        return ctx.goals.create(agent, { objective });
      }
      if (!goal) throw new Error('This conversation has no goal.');
      return ctx.goals[action](agent, { id: goal.id, revision: goal.revision });
    }));
}
