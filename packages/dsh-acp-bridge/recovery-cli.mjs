import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pendingTurn, requestResume } from './recovery.mjs';

function parseArgs(argv) {
  let stateDir;
  const rest = [];
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--state-dir' && argv[i + 1]) {
      stateDir = argv[++i];
    } else {
      rest.push(argv[i]);
    }
  }
  return { stateDir, rest };
}

function resolveDefaultStateDir() {
  if (process.env.DSH_ACP_BRIDGE_STATE) return process.env.DSH_ACP_BRIDGE_STATE;
  const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh');
  const direct = join(dshHome, 'aaa-managed');
  const desktop = join(dshHome, 'profiles', 'desktop', 'aaa-managed');
  if (existsSync(direct)) return direct;
  if (existsSync(desktop)) return desktop;
  return direct;
}

const { stateDir: argStateDir, rest } = parseArgs(process.argv.slice(2));
const [action, sessionId, confirmedTurn] = rest;
if (!['status', 'resume'].includes(action) || !sessionId) {
  throw new Error('用法：node recovery-cli.mjs [--state-dir <目录>] status <session-id> 或 resume <session-id> <turn-id>');
}
const stateDir = argStateDir ?? resolveDefaultStateDir();
const run = await pendingTurn(stateDir, sessionId);
if (!run) {
  process.stdout.write('当前会话没有待确认恢复的 ACP 轮次。\n');
} else if (action === 'status') {
  process.stdout.write(`待确认的 ACP 轮次：${run.id}（派发于 ${run.dispatchedAt}）。\n`);
} else {
  if (run.id !== confirmedTurn) throw new Error('请传入 status 命令显示的待确认轮次 ID。');
  await requestResume(stateDir, run);
  process.stdout.write('已提交恢复请求，正在运行的 DSH 将继续处理队列。\n');
}
