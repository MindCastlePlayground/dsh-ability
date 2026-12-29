import { createInterface } from 'node:readline';

async function relay(line) {
  let id = null;
  try {
    ({ id } = JSON.parse(line));
    const res = await fetch(process.env.DSH_BRIDGE_URL, { method: 'POST', headers: {
      Authorization: 'Bearer ' + process.env.DSH_BRIDGE_TOKEN, 'Content-Type': 'application/json',
    }, body: line });
    if (!res.ok) throw Error('DSH gateway returned HTTP ' + res.status);
    if (id !== undefined) process.stdout.write(JSON.stringify(await res.json()) + '\n');
  } catch (error) {
    if (id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32603, message: error.message } }) + '\n');
  }
}
createInterface({ input: process.stdin, crlfDelay: Infinity }).on('line', line => void relay(line));
