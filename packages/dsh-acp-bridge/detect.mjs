import { findExecutableOnPath } from './acp-client.mjs';

export { findExecutableOnPath };

export const ACP_PRESETS = Object.freeze([
  {
    key: 'opencode',
    name: 'OpenCode',
    command: 'opencode',
    args: ['acp'],
    hint: '使用本机 OpenCode CLI 作为 ACP 后端',
  },
  {
    key: 'gemini',
    name: 'Gemini CLI',
    command: 'gemini',
    args: ['--experimental-acp'],
    hint: '使用本机 Gemini CLI（实验性 ACP 模式）',
  },
  {
    key: 'codex-acp',
    name: 'Codex ACP',
    command: 'codex-acp',
    args: [],
    hint: '使用本机 Codex ACP 适配器',
  },
  {
    key: 'claude-code-acp',
    name: 'Claude Code ACP',
    command: 'claude-code-acp',
    args: [],
    hint: '使用本机 Claude Code ACP 适配器',
  },
]);

export function detectAcpPresets() {
  return ACP_PRESETS.map(preset => {
    const resolvedPath = findExecutableOnPath(preset.command);
    return {
      ...preset,
      args: [...preset.args],
      installed: Boolean(resolvedPath),
      resolvedPath,
    };
  });
}
