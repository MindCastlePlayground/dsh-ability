import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout } from 'node:timers/promises';
const executing = new Set();

export async function reviewable(stateDir) {
  const directory = join(stateDir, 'pending');
  let files;
  try { files = await readdir(directory); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  const rows = [];
  for (const file of files.filter(name => name.endsWith('.json'))) {
    const path = join(directory, file);
    if (executing.has(path)) continue;
    try { rows.push(JSON.parse(await readFile(path, 'utf8'))); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return rows;
}

export function recoveryPath(stateDir, sessionId) {
  const name = createHash('sha256').update(sessionId).digest('hex');
  return join(stateDir, 'pending', `${name}.json`);
}

export async function pendingTurn(stateDir, sessionId) {
  try {
    return JSON.parse(await readFile(recoveryPath(stateDir, sessionId), 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
    throw error;
  }
}

export async function beginTurn(stateDir, sessionId, isCancelled, onPause) {
  await mkdir(join(stateDir, 'pending'), { recursive: true, mode: 0o700 });
  const filename = recoveryPath(stateDir, sessionId);
  const run = { id: randomUUID(), sessionId, dispatchedAt: new Date().toISOString() };
  let announced = false;
  while (!isCancelled()) {
    try {
      await writeFile(filename, JSON.stringify(run), { flag: 'wx', mode: 0o600 });
      executing.add(filename);
      return {
        release() { executing.delete(filename); },
        async confirm() {
          const current = await pendingTurn(stateDir, sessionId);
          if (current?.id === run.id) await unlink(filename);
          executing.delete(filename);
        },
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      if (!announced) {
        announced = true;
        onPause(sessionId);
      }
      await setTimeout(250);
    }
  }
  throw new Error('The paused ACP turn was cancelled before sending.');
}

export async function requestResume(stateDir, run) {
  const directory = join(stateDir, 'resume');
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(join(directory, `${run.id}.json`), JSON.stringify(run), { mode: 0o600 });
}

export async function resumeRequested(stateDir, wake) {
  const directory = join(stateDir, 'resume');
  let names;
  try {
    names = await readdir(directory);
  } catch (error) {
    if (error.code === 'ENOENT') return;
    throw error;
  }
  for (const name of names) {
    const file = join(directory, name);
    const run = JSON.parse(await readFile(file, 'utf8'));
    const pending = await pendingTurn(stateDir, run.sessionId);
    if (pending?.id === run.id) {
      await wake(run.sessionId, async () => {
        try { await unlink(recoveryPath(stateDir, run.sessionId)); }
        catch (error) { if (error.code !== 'ENOENT') throw error; }
      });
    }
    await unlink(file);
  }
}
