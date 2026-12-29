import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';
import { captureHostTool } from './provider.mjs';
import packageInfo from './package.json' with { type: 'json' };

const matches = (value, masks) => masks.some(mask => new RegExp('^' +
  mask.split('*').map(part => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(value));
const message = value => ({ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) });

export async function executeHostTool(tools, { name, args, agent, callId, signal, toolSet }) {
  if (typeof tools.resolve !== 'function' && typeof tools.getAll !== 'function') {
    return tools.execute({ name, arguments: args ?? {}, agent, callId, signal });
  }
  const { results } = await tools.execute({ agent, signal, ...(toolSet ? { toolSet } : {}), calls: [
    { type: 'tool-call', id: callId, name, arguments: JSON.stringify(args ?? {}) },
  ] });
  const reply = results.find(item => item.callId === callId)?.result;
  if (!reply) throw new Error('DSH did not return the requested tool result.');
  return reply;
}

export class HostTools {
  #bindings = new Map();
  #sessions = new Map();
  #pending = new Map();
  #server;
  #ready;

  constructor(ctx, options, displayTool) {
    this.ctx = ctx;
    this.options = options;
    this.displayTool = displayTool;
  }

  async descriptor(agent, capabilities, nodeCommand) {
    if (!this.#server) {
      this.#server = createServer((req, res) => void this.#handle(req, res));
      this.#ready = once(this.#server, 'listening');
      this.#server.listen(0, '127.0.0.1');
    }
    await this.#ready;
    let token = this.#sessions.get(agent);
    if (!token) {
      token = randomBytes(32).toString('hex');
      this.#bindings.set(token, agent);
      this.#sessions.set(agent, token);
    }
    const url = 'http://127.0.0.1:' + this.#server.address().port + '/mcp';
    const { name = 'dsh', transport = 'auto' } = this.options;
    if (transport === 'http' || (transport === 'auto' && capabilities?.mcpCapabilities?.http)) {
      return { name, type: 'http', url, headers: [{ name: 'Authorization', value: 'Bearer ' + token }] };
    }
    return { name, command: nodeCommand, args: [fileURLToPath(new URL('./host-stdio.mjs', import.meta.url))],
      env: [{ name: 'DSH_BRIDGE_URL', value: url }, { name: 'DSH_BRIDGE_TOKEN', value: token }] };
  }

  release(agent) {
    for (const request of this.#pending.get(agent)?.values() ?? []) request.abort();
    this.#pending.delete(agent);
    this.#bindings.delete(this.#sessions.get(agent));
    this.#sessions.delete(agent);
  }

  dispose() {
    for (const agent of this.#sessions.keys()) this.release(agent);
    this.#bindings.clear();
    this.#sessions.clear();
    this.#server?.close();
    this.#server?.closeAllConnections();
  }

  async #handle(req, res) {
    const end = (status, value) => {
      if (res.destroyed) return;
      res.writeHead(status, value === undefined ? {} : { 'Content-Type': 'application/json' });
      res.end(value === undefined ? undefined : JSON.stringify(value));
    };
    const agent = this.#bindings.get(req.headers.authorization?.match(/^Bearer ([a-f0-9]+)$/)?.[1]);
    if (!agent || req.url !== '/mcp') return end(404);
    if (req.method !== 'POST') return end(405);
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    let id = null;
    let toolSet;
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 4 * 1024 * 1024) return end(413);
      }
      const rpc = JSON.parse(body);
      id = rpc.id;
      if (id === undefined) {
        if (rpc.method === 'notifications/cancelled') this.#pending.get(agent)?.get(rpc.params?.requestId)?.abort();
        return end(202);
      }
      const { name, arguments: args } = rpc.params ?? {};
      let result;
      if (rpc.method === 'initialize') {
        const protocols = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
        const requestedProtocol = rpc.params?.protocolVersion;
        result = { protocolVersion: protocols.includes(requestedProtocol) ? requestedProtocol : protocols[0],
          capabilities: { tools: {} }, serverInfo: { name: 'dsh-acp-bridge', version: packageInfo.version } };
      } else if (rpc.method === 'ping') {
        result = {};
      } else if (['tools/list', 'tools/call'].includes(rpc.method)) {
        const tools = this.ctx.tools;
        const modelSelection = agent.model?.current();
        if (modelSelection && typeof tools.resolve === 'function') {
          toolSet = await tools.resolve({ agent, modelSelection, signal: abort.signal });
        }
        const { include = [], exclude = [] } = this.options.tools ?? {};
        const schemas = typeof tools.schemas === 'function'
          ? tools.schemas(agent, toolSet)
          : tools.getAll(agent);
        const visible = schemas.filter(tool =>
          tool.name !== this.displayTool && !matches(tool.name, ['acp_*', ...exclude]) &&
          (!include.length || matches(tool.name, include)));
        if (rpc.method === 'tools/list') {
          result = { tools: visible.map(t => ({ name: t.name, description: t.description, inputSchema: t.parameters })) };
        } else if (!visible.some(t => t.name === name)) {
          result = { isError: true, content: [message('Tool unavailable in this DSH session: ' + name)] };
        } else {
          const pending = this.#pending.get(agent) ?? new Map();
          this.#pending.set(agent, pending);
          pending.set(id, abort);
          try {
            const callId = randomUUID();
            const reply = await executeHostTool(tools, { name, args, agent, callId, signal: abort.signal, toolSet });
            captureHostTool(agent, name, args ?? {}, callId, reply);
            const content = (reply.content ?? []).map(block => block.type === 'text' ||
              (block.type === 'image' && typeof block.data === 'string') ? block : message(block));
            result = { content: content.length ? content : [message(reply.value ?? '')], isError: reply.isError === true };
          } catch (error) {
            result = { isError: true, content: [message(error.message)] };
          } finally {
            if (pending.get(id) === abort) pending.delete(id);
          }
        }
      } else {
        return end(200, { jsonrpc: '2.0', id, error: { code: -32601, message: 'Unknown MCP method' } });
      }
      end(200, { jsonrpc: '2.0', id, result });
    } catch (error) {
      end(200, { jsonrpc: '2.0', id: id ?? null, error: { code: -32603, message: error.message } });
    } finally {
      toolSet?.dispose();
    }
  }
}
