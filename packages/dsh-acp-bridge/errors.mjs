const ERROR_PATTERNS = Object.freeze([
  {
    match: /Could not run the ACP agent \(([^)]+)\)/i,
    format: (match, command) => {
      const code = match[1];
      const target = command ? `「${command}」` : '指定的 ACP 程序';
      if (code === 'ENOENT') return `找不到 ${target}，请确认已安装并加入 PATH，或在「设置 → AAA」中填写完整路径。`;
      if (code === 'EACCES' || code === 'EPERM') return `没有权限运行 ${target}，请检查文件权限或安全软件拦截。`;
      return `无法启动 ${target}（错误码：${code}），请检查程序路径和启动参数。`;
    },
  },
  {
    match: /timed out/i,
    format: () => '连接或等待 ACP 后端响应超时，请确认程序支持 ACP 模式且启动参数正确。',
  },
  {
    match: /closed its output|closed its input/i,
    format: () => 'ACP 后端进程意外退出，请检查启动参数是否正确（例如 OpenCode 需填写 acp）或确认登录状态有效。',
  },
  {
    match: /invalid JSON-RPC/i,
    format: () => 'ACP 后端输出了非协议内容，请确认启动参数已启用 ACP stdio 模式。',
  },
  {
    match: /protocol version 1/i,
    format: () => '该程序不支持 ACP v1 协议，请升级对应客户端后重试。',
  },
  {
    match: /cannot reopen the original session/i,
    format: () => '当前 ACP 后端不支持恢复历史会话，请新建对话继续。',
  },
  {
    match: /working directory changed|different working directory/i,
    format: () => '当前对话的工作目录已变更，请新建对话以使用新的工作目录。',
  },
  {
    match: /batch launcher must use an absolute path/i,
    format: () => 'Windows 下的 .cmd / .bat 启动脚本需要填写绝对路径。',
  },
  {
    match: /batch launcher has unsupported characters/i,
    format: () => '启动路径或参数包含不受支持的特殊字符，请检查后重试。',
  },
  {
    match: /already active in this session/i,
    format: () => '当前对话已有正在执行的 ACP 请求，请等待完成后再发送。',
  },
  {
    match: /did not confirm cancellation/i,
    format: () => 'ACP 后端未及时响应取消请求，已自动断开连接。',
  },
  {
    match: /did not return a session ID/i,
    format: () => 'ACP 后端未返回有效的会话标识，请检查后端版本或重试。',
  },
  {
    match: /tried to replace the persisted session/i,
    format: () => 'ACP 后端返回了不一致的会话标识，已中止本次请求以保护上下文。',
  },
  {
    match: /did not return a prompt stop reason/i,
    format: () => 'ACP 后端未返回本轮结束原因，请升级后端或重试。',
  },
  {
    match: /ACP (?:client|agent connection) was disposed/i,
    format: () => 'ACP 后端连接已关闭，请重新发送消息。',
  },
  {
    match: /Could not (?:write to the|send a JSON-RPC message to the|read the) ACP agent/i,
    format: () => '与 ACP 后端进程通信中断，请检查后端是否异常退出后重试。',
  },
  {
    match: /returned an invalid .+ response/i,
    format: () => 'ACP 后端返回了格式无效的协议响应，请检查后端版本或重试。',
  },
  {
    match: /paused ACP turn was cancelled before sending/i,
    format: () => '已取消当前处于恢复等待中的 ACP 请求。',
  },
]);

export function formatAcpError(error, command) {
  const raw = typeof error === 'string' ? error : String(error?.message ?? '');
  if (!raw) return '与 ACP 后端通信失败，请稍后重试。';
  for (const rule of ERROR_PATTERNS) {
    const matched = raw.match(rule.match);
    if (matched) return rule.format(matched, command);
  }
  const stopMatch = raw.match(/^ACP stopped the turn with (.+)\.$/i);
  if (stopMatch) return `ACP 后端提前结束了本轮回复（原因：${stopMatch[1]}）。`;
  const selectMatch = raw.match(/^The ACP agent selected (.+) instead of (.+)\.$/i);
  if (selectMatch) return `ACP 后端未切换到目标模型「${selectMatch[2]}」（当前仍为「${selectMatch[1]}」），请检查该模型是否可用。`;
  return raw;
}
