window.__ModuleLoader__.load({ id: 'dsh-acp-bridge', factory(require) {
const React = require('react');
const { useState, useEffect, useCallback, useRef, useMemo } = React;

const h = React.createElement;

const PLUGIN = Object.freeze({
  NAME: 'aaa-agents',
  BUILD: '0.10.0',
});

const SLOT = Object.freeze({
  NAME: 'settings.section',
  ID: 'aaa-agents',
  ORDER: 119,
  LABEL: 'AAA',
  COMPACT_SLOT: 'conversation.input.right',
  COMPACT_ID: 'aaa-compact',
  COMPACT_ORDER: 50,
  SLOTS: 'slots',
  CONN: 'connection',
});

const RPC = Object.freeze({
  PATH: '/aaa',
  UPDATE: 'update',
  STATUS: 'status',
  RESUME: 'resume',
  GET_CONFIG: 'getConfig',
  UPSERT_BACKEND: 'upsertBackend',
  DELETE_BACKEND: 'deleteBackend',
  SET_DEFAULT: 'setDefaultBackend',
  TOGGLE_BACKEND: 'toggleBackend',
  TEST_BACKEND: 'testBackend',
  COMPACT_STATUS: 'compactStatus',
  RUN_COMPACT: 'runCompact',
});

const LIMIT = Object.freeze({
  LABEL_MAX: 96,
  ERR_MAX: 160,
  SHORT_ID: 18,
  TICK_MS: 30000,
});

const COPY = Object.freeze({
  TITLE: 'ACP 后端',
  SUBTITLE: '连接本机 ACP 程序后，即可在聊天的模型菜单中使用其模型。',
  ADD_BACKEND: '添加后端',
  CUSTOM_ADD: '自定义配置',
  REFRESH: '刷新',
  REFRESHING: '刷新中…',
  RETRY: '重试',
  SAVE: '保存配置',
  SAVING: '正在保存…',
  CANCEL: '取消',
  EDIT: '编辑',
  DELETE: '删除',
  CONFIRM_DELETE: '确认删除',
  ENABLE: '启用',
  DISABLE: '停用',
  SET_DEFAULT: '设为默认',
  BADGE_DEFAULT: '默认',
  BADGE_DISABLED: '已停用',
  BADGE_DETECTED: '已检测',
  TEST_CONN: '测试连接并获取模型',
  TESTING_CONN: '正在连接…',
  DEFAULT_MODEL_FOLLOW: '跟随后端默认',
  CUSTOM_MODEL_OPT: '__custom__',
  EMPTY_TITLE: '尚未配置 ACP 后端',
  EMPTY_DESC: '选择一个常用模板快速开始，或手动填写任意本机 ACP 程序的启动命令。',
  READONLY_HINT: '当前连接权限仅支持查看，无法修改本机 ACP 后端配置。',
  INBOX_TITLE: '待确认恢复的会话',
  INBOX_DESC: '以下会话在上一轮执行期间连接意外中断。为避免重复操作，队列已暂停；核实上一步结果后可点击继续。',
  INBOX_ALL_DONE: '已全部提交恢复',
  ITEM_WAIT: '等待确认后继续',
  ITEM_ACCEPTED: '恢复请求已受理',
  DISPATCHED_AT: '派发于',
  SUBMITTED_AT: '提交于',
  TIME_UNKNOWN: '时间未知',
  TURN_PREFIX: '轮次',
  BTN_REVIEW: '核实继续',
  BTN_FOLD: '收起',
  BTN_CONFIRM: '确认并继续',
  BTN_RETRY_SUBMIT: '重试提交',
  BTN_SUBMITTING: '提交中…',
  BADGE_ACCEPTED: '已提交继续',
  DETAIL_SUMMARY: '查看会话标识与时间',
  DETAIL_SESSION: '会话 ID',
  DETAIL_TURN: '轮次 ID',
  DETAIL_DISPATCHED: '派发时间',
  DETAIL_ACCEPTED: '回执时间',
  CONFIRM_PREFIX: '确认已核实会话',
  CONFIRM_MID: '的上一步结果，并恢复后续消息队列？',
  RECEIPTS_TITLE: '本次恢复回执',
  CLEAR_RECEIPTS: '清空',
  ERR_LOAD: '无法读取 AAA 后端配置，请稍后重试。',
  ERR_OLD_HOST: 'AAA 页面与当前插件的版本不一致，请刷新页面并在「插件」中核对加载状态。',
  ERR_RESUME: '提交恢复失败，请稍后重试。',
  ERR_REJECTED: '服务端未受理此次恢复请求，请刷新后重试。',
  ERR_NO_RPC: '当前连接未提供 AAA RPC 通道。',
});

const RX = Object.freeze({
  CTRL: /[\u0000-\u001f\u007f]/g,
});

const STYLE_CSS = `
.aaa-sec {
  container-type: inline-size;
  --aaa-fg: currentColor;
  --aaa-muted: var(--dsh-text-muted, var(--text-muted, var(--muted-foreground, color-mix(in srgb, currentColor 58%, transparent))));
  --aaa-border: var(--dsh-border, var(--border-color, var(--border, color-mix(in srgb, currentColor 12%, transparent))));
  --aaa-border-strong: color-mix(in srgb, currentColor 22%, transparent);
  --aaa-surface: var(--dsh-surface, var(--surface-color, var(--card, color-mix(in srgb, currentColor 2.6%, transparent))));
  --aaa-surface-2: color-mix(in srgb, currentColor 4.8%, transparent);
  --aaa-hover: color-mix(in srgb, currentColor 4.2%, transparent);
  --aaa-accent: var(--dsh-accent, var(--accent-color, var(--primary, #2563eb)));
  --aaa-accent-fg: #ffffff;
  --aaa-amber: #b45309;
  --aaa-amber-bg: color-mix(in srgb, #d97706 11%, transparent);
  --aaa-amber-bd: color-mix(in srgb, #d97706 28%, transparent);
  --aaa-ok: #047857;
  --aaa-ok-bg: color-mix(in srgb, #059669 10%, transparent);
  --aaa-ok-bd: color-mix(in srgb, #059669 26%, transparent);
  --aaa-err: #b91c1c;
  --aaa-err-bg: color-mix(in srgb, #dc2626 9%, transparent);
  --aaa-err-bd: color-mix(in srgb, #dc2626 28%, transparent);
  --aaa-mono: ui-monospace, 'SFMono-Regular', 'JetBrains Mono', 'Cascadia Code', Menlo, Consolas, monospace;
  --aaa-ease: cubic-bezier(0.22, 1, 0.36, 1);

  container-type: inline-size;
  container-name: aaa;
  box-sizing: border-box;
  width: 100%;
  max-width: 820px;
  color: inherit;
  font-family: inherit;
  line-height: 1.5;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

@media (prefers-color-scheme: dark) {
  .aaa-sec {
    --aaa-accent: var(--dsh-accent, var(--accent-color, var(--primary, #60a5fa)));
    --aaa-accent-fg: #0b1120;
    --aaa-amber: #fbbf24;
    --aaa-amber-bg: color-mix(in srgb, #f59e0b 14%, transparent);
    --aaa-amber-bd: color-mix(in srgb, #f59e0b 32%, transparent);
    --aaa-ok: #34d399;
    --aaa-ok-bg: color-mix(in srgb, #10b981 13%, transparent);
    --aaa-ok-bd: color-mix(in srgb, #10b981 30%, transparent);
    --aaa-err: #f87171;
    --aaa-err-bg: color-mix(in srgb, #ef4444 13%, transparent);
    --aaa-err-bd: color-mix(in srgb, #ef4444 32%, transparent);
  }
}

:is(.dark, [data-theme='dark'], [data-color-scheme='dark']) .aaa-sec {
  --aaa-accent: var(--dsh-accent, var(--accent-color, var(--primary, #60a5fa)));
  --aaa-accent-fg: #0b1120;
  --aaa-amber: #fbbf24;
  --aaa-amber-bg: color-mix(in srgb, #f59e0b 14%, transparent);
  --aaa-amber-bd: color-mix(in srgb, #f59e0b 32%, transparent);
  --aaa-ok: #34d399;
  --aaa-ok-bg: color-mix(in srgb, #10b981 13%, transparent);
  --aaa-ok-bd: color-mix(in srgb, #10b981 30%, transparent);
  --aaa-err: #f87171;
  --aaa-err-bg: color-mix(in srgb, #ef4444 13%, transparent);
  --aaa-err-bd: color-mix(in srgb, #ef4444 32%, transparent);
}

:is(.light, [data-theme='light'], [data-color-scheme='light']) .aaa-sec {
  --aaa-accent: var(--dsh-accent, var(--accent-color, var(--primary, #2563eb)));
  --aaa-accent-fg: #ffffff;
  --aaa-amber: #b45309;
  --aaa-amber-bg: color-mix(in srgb, #d97706 11%, transparent);
  --aaa-amber-bd: color-mix(in srgb, #d97706 28%, transparent);
  --aaa-ok: #047857;
  --aaa-ok-bg: color-mix(in srgb, #059669 10%, transparent);
  --aaa-ok-bd: color-mix(in srgb, #059669 26%, transparent);
  --aaa-err: #b91c1c;
  --aaa-err-bg: color-mix(in srgb, #dc2626 9%, transparent);
  --aaa-err-bd: color-mix(in srgb, #dc2626 28%, transparent);
}

.aaa-sec *, .aaa-sec *::before, .aaa-sec *::after {
  box-sizing: border-box;
}

.aaa-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.aaa-mono {
  font-family: var(--aaa-mono);
  font-variant-numeric: tabular-nums;
}

.aaa-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px 16px;
}

.aaa-head-text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.aaa-title {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  letter-spacing: -0.015em;
  line-height: 1.3;
}

.aaa-subtitle {
  margin: 0;
  font-size: 12.5px;
  color: var(--aaa-muted);
}

.aaa-head-ctrl {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.aaa-update {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px 14px;
  padding: 9px 12px;
  border: 1px solid var(--aaa-border);
  border-radius: 10px;
  background: var(--aaa-surface);
  font-size: 12.5px;
  line-height: 1.5;
}
.aaa-update-main, .aaa-update-actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 5px 10px;
  min-width: 0;
}
.aaa-update-actions { justify-content: flex-end; gap: 6px; }
.aaa-update-version { font-weight: 600; font-variant-numeric: tabular-nums; }
.aaa-update-muted { color: var(--aaa-muted); }
.aaa-update-ok { color: var(--aaa-ok); }
.aaa-update-error { color: var(--aaa-err); }
.aaa-update-extra {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  min-width: 0;
}
.aaa-update details summary { width: fit-content; cursor: pointer; }
.aaa-update details p { white-space: pre-wrap; margin: 6px 0; max-height: 14em; overflow: auto; }
.aaa-update a { color: var(--aaa-accent); text-underline-offset: 3px; }
.aaa-update progress { width: 100%; height: 6px; accent-color: var(--aaa-accent); }
.aaa-update-path { font-size: 12px; user-select: all; }
@container (max-width: 560px) {
  .aaa-update { grid-template-columns: minmax(0, 1fr); }
  .aaa-update-actions { justify-content: flex-start; }
}

.aaa-btn {
  appearance: none;
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  line-height: 1;
  min-height: 32px;
  padding: 6px 12px;
  border-radius: 8px;
  border: 1px solid var(--aaa-border-strong);
  background: transparent;
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  white-space: nowrap;
  transition: background-color 150ms var(--aaa-ease), border-color 150ms var(--aaa-ease), color 150ms var(--aaa-ease), transform 110ms var(--aaa-ease), opacity 150ms var(--aaa-ease);
}

.aaa-btn:hover:not(:disabled) {
  background: var(--aaa-hover);
  border-color: color-mix(in srgb, currentColor 32%, transparent);
}

.aaa-btn:active:not(:disabled) {
  transform: translateY(0.5px);
}

.aaa-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.aaa-btn:focus-visible,
.aaa-input:focus-visible,
.aaa-preset-card:focus-visible,
.aaa-sum:focus-visible,
.aaa-id-sum:focus-visible,
.aaa-confirm:focus-visible {
  outline: 2px solid var(--aaa-accent);
  outline-offset: 2px;
}

.aaa-btn-ghost {
  border-color: transparent;
  color: var(--aaa-muted);
}

.aaa-btn-ghost:hover:not(:disabled) {
  color: inherit;
  background: var(--aaa-hover);
  border-color: transparent;
}

.aaa-btn-primary {
  border-color: color-mix(in srgb, var(--aaa-accent) 36%, transparent);
  background: color-mix(in srgb, var(--aaa-accent) 10%, transparent);
  color: var(--aaa-accent);
}

.aaa-btn-primary:hover:not(:disabled) {
  background: color-mix(in srgb, var(--aaa-accent) 17%, transparent);
  border-color: color-mix(in srgb, var(--aaa-accent) 52%, transparent);
}

.aaa-btn-accent {
  border-color: var(--aaa-accent);
  background: var(--aaa-accent);
  color: var(--aaa-accent-fg);
}

.aaa-btn-accent:hover:not(:disabled) {
  background: color-mix(in srgb, var(--aaa-accent) 88%, #000);
  border-color: color-mix(in srgb, var(--aaa-accent) 88%, #000);
}

.aaa-btn-danger {
  border-color: var(--aaa-err-bd);
  background: var(--aaa-err-bg);
  color: var(--aaa-err);
}

.aaa-btn-danger:hover:not(:disabled) {
  background: color-mix(in srgb, var(--aaa-err) 18%, transparent);
}

.aaa-btn-sm {
  min-height: 28px;
  padding: 4px 10px;
  font-size: 12px;
  border-radius: 7px;
}

.aaa-card {
  position: relative;
  border: 1px solid var(--aaa-border);
  border-radius: 12px;
  background: var(--aaa-surface);
  overflow: hidden;
}

.aaa-card-pad {
  padding: 16px;
}

.aaa-toast {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--aaa-ok-bd);
  background: var(--aaa-ok-bg);
  color: var(--aaa-ok);
  font-size: 13px;
  animation: aaa-fade-up 170ms var(--aaa-ease);
}

.aaa-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--aaa-err-bd);
  background: var(--aaa-err-bg);
  color: var(--aaa-err);
  font-size: 13px;
}

.aaa-warn-banner {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 14px;
  border-radius: 10px;
  border: 1px solid var(--aaa-amber-bd);
  background: var(--aaa-amber-bg);
  color: var(--aaa-amber);
  font-size: 13px;
  line-height: 1.5;
}

.aaa-err-body {
  display: flex;
  align-items: flex-start;
  gap: 7px;
  min-width: 0;
  flex: 1;
}

.aaa-err-body svg {
  flex-shrink: 0;
  margin-top: 2px;
}

.aaa-pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  line-height: 1.4;
  border: 1px solid var(--aaa-border);
  background: var(--aaa-surface-2);
  color: var(--aaa-muted);
  font-variant-numeric: tabular-nums;
}

.aaa-pill.is-accent {
  color: var(--aaa-accent);
  background: color-mix(in srgb, var(--aaa-accent) 11%, transparent);
  border-color: color-mix(in srgb, var(--aaa-accent) 30%, transparent);
  font-weight: 500;
}

.aaa-pill.is-ok {
  color: var(--aaa-ok);
  background: var(--aaa-ok-bg);
  border-color: var(--aaa-ok-bd);
  font-weight: 500;
}

.aaa-pill.is-amber {
  color: var(--aaa-amber);
  background: var(--aaa-amber-bg);
  border-color: var(--aaa-amber-bd);
  font-weight: 600;
}

.aaa-onboard {
  padding: 22px 20px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.aaa-onboard-head {
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.aaa-onboard-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
}

.aaa-onboard-desc {
  margin: 0;
  font-size: 12.5px;
  color: var(--aaa-muted);
}

.aaa-preset-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}

.aaa-preset-card {
  appearance: none;
  text-align: left;
  font: inherit;
  color: inherit;
  padding: 12px 14px;
  border-radius: 10px;
  border: 1px solid var(--aaa-border);
  background: var(--aaa-surface-2);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 5px;
  transition: border-color 150ms var(--aaa-ease), background-color 150ms var(--aaa-ease);
}

.aaa-preset-card:hover {
  border-color: color-mix(in srgb, var(--aaa-accent) 48%, transparent);
  background: color-mix(in srgb, var(--aaa-accent) 6%, transparent);
}

.aaa-preset-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.aaa-preset-name {
  font-size: 13.5px;
  font-weight: 600;
}

.aaa-preset-cmd {
  font-size: 12px;
  color: var(--aaa-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.aaa-preset-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.aaa-chip {
  appearance: none;
  font: inherit;
  font-size: 12px;
  padding: 4px 10px;
  border-radius: 999px;
  border: 1px solid var(--aaa-border-strong);
  background: var(--aaa-surface-2);
  color: inherit;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  transition: border-color 140ms var(--aaa-ease), background-color 140ms var(--aaa-ease);
}

.aaa-chip:hover {
  border-color: color-mix(in srgb, var(--aaa-accent) 52%, transparent);
  background: color-mix(in srgb, var(--aaa-accent) 9%, transparent);
}

.aaa-chip-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--aaa-ok);
}

.aaa-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.aaa-backend-item {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  transition: background-color 150ms var(--aaa-ease);
}

.aaa-backend-item + .aaa-backend-item {
  border-top: 1px solid var(--aaa-border);
}

.aaa-backend-item:hover {
  background: var(--aaa-hover);
}

.aaa-backend-item.is-disabled {
  opacity: 0.72;
}

.aaa-backend-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.aaa-backend-info {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.aaa-backend-title-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
}

.aaa-status-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--aaa-ok);
  box-shadow: 0 0 0 3px var(--aaa-ok-bg);
  flex-shrink: 0;
}

.aaa-status-dot.is-off {
  background: var(--aaa-muted);
  box-shadow: none;
  opacity: 0.55;
}

.aaa-backend-name {
  font-size: 14px;
  font-weight: 600;
}

.aaa-backend-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 10px;
  font-size: 12px;
  color: var(--aaa-muted);
  overflow-wrap: anywhere;
}

.aaa-backend-acts {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
  flex-shrink: 0;
}

.aaa-form-card {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  border-color: color-mix(in srgb, var(--aaa-accent) 30%, var(--aaa-border));
  animation: aaa-fade-up 160ms var(--aaa-ease);
}

.aaa-form-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.aaa-form-title {
  margin: 0;
  font-size: 14.5px;
  font-weight: 600;
}

.aaa-form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}

.aaa-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  font-size: 12.5px;
}

.aaa-field-label {
  font-weight: 500;
  color: inherit;
}

.aaa-field-hint {
  font-size: 11.5px;
  color: var(--aaa-muted);
}

.aaa-input {
  width: 100%;
  padding: 7px 10px;
  border: 1px solid var(--aaa-border-strong);
  border-radius: 8px;
  background: var(--aaa-surface);
  color: inherit;
  font: inherit;
  font-size: 13px;
}

textarea.aaa-input {
  resize: vertical;
  min-height: 62px;
}

select.aaa-input {
  cursor: pointer;
}

.aaa-test-bar {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px 12px;
}

.aaa-test-ok {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 12.5px;
  color: var(--aaa-ok);
}

.aaa-test-err {
  width: 100%;
  padding: 8px 11px;
  border-radius: 8px;
  border: 1px solid var(--aaa-err-bd);
  background: var(--aaa-err-bg);
  color: var(--aaa-err);
  font-size: 12.5px;
  display: flex;
  align-items: flex-start;
  gap: 7px;
}

.aaa-adv {
  border: 1px solid var(--aaa-border);
  border-radius: 9px;
  background: var(--aaa-surface-2);
}

.aaa-sum {
  list-style: none;
  cursor: pointer;
  padding: 9px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 500;
  user-select: none;
}

.aaa-sum::-webkit-details-marker {
  display: none;
}

.aaa-sum-left {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.aaa-chev {
  flex-shrink: 0;
  color: var(--aaa-muted);
  transition: transform 170ms var(--aaa-ease);
}

details[open] > summary .aaa-chev {
  transform: rotate(90deg);
}

.aaa-adv-body {
  padding: 0 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.aaa-cap-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) auto;
  gap: 8px;
  align-items: center;
}

.aaa-check-row {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 13px;
  cursor: pointer;
  user-select: none;
}

.aaa-form-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding-top: 4px;
  border-top: 1px solid var(--aaa-border);
}

.aaa-form-btns {
  display: flex;
  align-items: center;
  gap: 8px;
}

.aaa-confirm {
  padding: 11px 13px;
  border-radius: 9px;
  border: 1px solid color-mix(in srgb, var(--aaa-accent) 28%, var(--aaa-border));
  background: color-mix(in srgb, var(--aaa-accent) 5%, transparent);
  display: flex;
  flex-direction: column;
  gap: 9px;
  animation: aaa-fade-up 160ms var(--aaa-ease);
}

.aaa-confirm.is-danger {
  border-color: var(--aaa-err-bd);
  background: var(--aaa-err-bg);
}

.aaa-confirm-msg {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.5;
}

.aaa-confirm-acts {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.aaa-inbox-head {
  padding: 13px 16px;
  border-bottom: 1px solid var(--aaa-border);
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.aaa-inbox-title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.aaa-inbox-title-wrap {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.aaa-inbox-title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.aaa-row {
  position: relative;
  padding: 13px 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.aaa-row + .aaa-row {
  border-top: 1px solid var(--aaa-border);
}

.aaa-row-main {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.aaa-row-lead {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  min-width: 0;
  flex: 1;
}

.aaa-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-top: 6px;
  background: var(--aaa-amber);
  box-shadow: 0 0 0 3px var(--aaa-amber-bg);
  flex-shrink: 0;
}

.aaa-row-body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.aaa-row-head {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px 8px;
}

.aaa-sid {
  font-size: 13.5px;
  font-weight: 600;
}

.aaa-turn {
  font-size: 11.5px;
  padding: 1px 7px;
  border-radius: 6px;
  border: 1px solid var(--aaa-border);
  background: var(--aaa-surface-2);
  color: var(--aaa-muted);
}

.aaa-row-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 4px 8px;
  font-size: 12px;
  color: var(--aaa-muted);
}

.aaa-id-sum {
  list-style: none;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12px;
  color: var(--aaa-muted);
  user-select: none;
}

.aaa-id-sum::-webkit-details-marker {
  display: none;
}

.aaa-dl {
  margin: 6px 0 0;
  padding: 9px 11px;
  border-radius: 8px;
  border: 1px solid var(--aaa-border);
  background: var(--aaa-surface-2);
  display: grid;
  grid-template-columns: 76px minmax(0, 1fr);
  gap: 4px 10px;
  font-size: 12px;
}

.aaa-dl dt {
  color: var(--aaa-muted);
  margin: 0;
}

.aaa-dl dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.aaa-code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--aaa-surface-2);
  border: 1px solid var(--aaa-border);
  font-size: 12px;
}

.aaa-receipts {
  border-top: 1px solid var(--aaa-border);
  background: color-mix(in srgb, var(--aaa-ok) 4%, transparent);
  padding: 10px 16px 12px;
  display: flex;
  flex-direction: column;
  gap: 7px;
}

.aaa-receipts-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--aaa-muted);
}

.aaa-receipt-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--aaa-ok-bd);
  background: var(--aaa-ok-bg);
  font-size: 12px;
}

.aaa-skel-wrap {
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.aaa-skel {
  height: 14px;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--aaa-surface-2) 25%, var(--aaa-hover) 50%, var(--aaa-surface-2) 75%);
  background-size: 220% 100%;
  animation: aaa-shimmer 1.35s linear infinite;
}

.aaa-spin {
  animation: aaa-spin 820ms linear infinite;
}

@keyframes aaa-spin {
  to { transform: rotate(360deg); }
}

@keyframes aaa-shimmer {
  0% { background-position: 100% 0; }
  100% { background-position: -120% 0; }
}

@keyframes aaa-fade-up {
  from { opacity: 0; transform: translateY(3px); }
  to { opacity: 1; transform: translateY(0); }
}

@container aaa (max-width: 560px) {
  .aaa-head, .aaa-backend-top, .aaa-row-main {
    flex-direction: column;
    align-items: stretch;
  }
  .aaa-preset-grid, .aaa-form-grid {
    grid-template-columns: 1fr;
  }
  .aaa-cap-row {
    grid-template-columns: 1fr;
  }
}

@media (max-width: 640px) {
  .aaa-update { grid-template-columns: minmax(0, 1fr); }
  .aaa-update-actions { justify-content: flex-start; }
  .aaa-head, .aaa-backend-top, .aaa-row-main {
    flex-direction: column;
    align-items: stretch;
  }
  .aaa-preset-grid, .aaa-form-grid {
    grid-template-columns: 1fr;
  }
  .aaa-cap-row {
    grid-template-columns: 1fr;
  }
}
`;

function safeErr(err, fallback) {
  const raw = typeof err === 'string' ? err : err && typeof err.message === 'string' ? err.message : '';
  const line = raw.split(/\r?\n/, 1)[0].replace(RX.CTRL, '').trim();
  if (!line) return fallback;
  return line.length > LIMIT.ERR_MAX ? `${line.slice(0, LIMIT.ERR_MAX - 1)}…` : line;
}

function shortId(s) {
  if (!s) return '';
  if (s.length <= LIMIT.SHORT_ID) return s;
  return `${s.slice(0, 8)}…${s.slice(-6)}`;
}

function turnKey(sessionId, id) {
  return `${sessionId}\u0000${id}`;
}

function parseTime(val) {
  let ms = NaN;
  if (typeof val === 'number' && Number.isFinite(val)) ms = val > 0 && val < 1e12 ? val * 1000 : val;
  else if (typeof val === 'string' && val.trim()) ms = Date.parse(val.trim());
  if (!Number.isFinite(ms)) return { valid: false, ms: 0, iso: '' };
  return { valid: true, ms, iso: new Date(ms).toISOString() };
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function absTime(ms) {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}

function relTime(ms, now) {
  const diff = now - ms;
  if (diff < 45000 && diff > -60000) return '刚刚';
  if (diff >= 45000 && diff < 3600000) return `${Math.max(1, Math.round(diff / 60000))} 分钟前`;
  if (diff >= 3600000 && diff < 86400000) return `${Math.round(diff / 3600000)} 小时前`;
  return `${Math.round(diff / 86400000)} 天前`;
}

function icoRefresh(spinning) {
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
    className: spinning ? 'aaa-spin' : undefined,
  }, h('path', { d: 'M13.5 8a5.5 5.5 0 1 1-1.35-3.6' }), h('path', { d: 'M13.5 2.75v2.75h-2.75' }));
}

function icoPlus() {
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.7, strokeLinecap: 'round', 'aria-hidden': 'true',
  }, h('path', { d: 'M8 3.25v9.5M3.25 8h9.5' }));
}

function icoChevron() {
  return h('svg', {
    width: 13, height: 13, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
    className: 'aaa-chev',
  }, h('path', { d: 'M6 3.75 10.25 8 6 12.25' }));
}

function icoCheck() {
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  }, h('circle', { cx: 8, cy: 8, r: 6.25, strokeOpacity: 0.35 }), h('path', { d: 'M5.3 8.15 7.15 10 10.8 6.2' }));
}

function icoAlert() {
  return h('svg', {
    width: 14, height: 14, viewBox: '0 0 16 16', fill: 'none', stroke: 'currentColor',
    strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true',
  }, h('circle', { cx: 8, cy: 8, r: 6.25 }), h('path', { d: 'M8 5v3.4' }), h('circle', { cx: 8, cy: 11.1, r: 0.65, fill: 'currentColor', stroke: 'none' }));
}

function formatCommandPreview(backend) {
  if (!backend?.command) return '';
  return [backend.command, ...(backend.args ?? [])].join(' ');
}

function windowsToRows(obj) {
  return Object.entries(obj ?? {}).map(([modelId, capacity]) => ({
    key: `${modelId}-${Math.random().toString(36).slice(2, 7)}`,
    modelId,
    capacity: String(capacity),
  }));
}

function envToRows(obj) {
  return Object.entries(obj ?? {}).map(([name, value]) => ({
    key: `${name}-${Math.random().toString(36).slice(2, 7)}`,
    name,
    value: String(value),
  }));
}

const ENV_KEY_RX = /^[A-Za-z_][A-Za-z0-9_]{0,127}$/;

function BackendEditor({ initial, presets, isFirst, onSave, onTest, onCancel }) {
  const isEdit = Boolean(initial?.id);
  const [name, setName] = useState(initial?.name ?? '');
  const [command, setCommand] = useState(initial?.command ?? '');
  const [argsText, setArgsText] = useState((initial?.args ?? []).join('\n'));
  const [backendModel, setBackendModel] = useState(initial?.backendModel ?? '');
  const [customModelMode, setCustomModelMode] = useState(false);
  const [capRows, setCapRows] = useState(() => windowsToRows(initial?.modelContextWindows));
  const [envRows, setEnvRows] = useState(() => envToRows(initial?.environment));
  const [advOpen, setAdvOpen] = useState(() =>
    Object.keys(initial?.modelContextWindows ?? {}).length > 0
    || Object.keys(initial?.environment ?? {}).length > 0);
  const [setAsDefault, setSetAsDefault] = useState(Boolean(initial?.isDefault || isFirst));
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const [testError, setTestError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const discoveredModels = testResult?.models ?? [];
  const datalistId = useMemo(() => `aaa-models-${Math.random().toString(36).slice(2, 8)}`, []);

  function parseArgs() {
    if (!argsText.trim()) return [];
    return argsText.replace(/\r\n/g, '\n').split('\n').filter(line => line.length > 0);
  }

  function parseEnvironment() {
    const environment = {};
    for (const row of envRows) {
      const key = row.name.trim();
      const val = row.value;
      if (!key && !val) continue;
      if (!ENV_KEY_RX.test(key)) throw new Error(`环境变量名「${key || '(空)'}」无效，仅支持字母、数字和下划线且不能以数字开头。`);
      if (/[\0\r\n]/.test(val)) throw new Error(`环境变量「${key}」的值必须是单行文本。`);
      if (Object.hasOwn(environment, key)) throw new Error(`环境变量「${key}」重复填写。`);
      environment[key] = val;
    }
    return environment;
  }

  function applyPreset(preset) {
    setName(preset.name);
    setCommand(preset.command);
    setArgsText((preset.args ?? []).join('\n'));
    setTestResult(null);
    setTestError('');
    setCustomModelMode(false);
    setFormError('');
  }

  async function handleTest() {
    if (testing) return;
    setTesting(true);
    setTestError('');
    setTestResult(null);
    setFormError('');
    try {
      const environment = parseEnvironment();
      const res = await onTest({ name: name || undefined, command, args: parseArgs(), environment });
      const models = Array.isArray(res?.models) ? res.models : [];
      setTestResult({ models });
      if (backendModel && models.length > 0 && !models.some(m => m.id === backendModel)) {
        setCustomModelMode(true);
      } else {
        setCustomModelMode(false);
      }
    } catch (err) {
      setTestError(safeErr(err, '连接测试失败，请检查程序路径与启动参数。'));
    } finally {
      setTesting(false);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setFormError('');
    try {
      const modelContextWindows = {};
      for (const row of capRows) {
        const mid = row.modelId.trim();
        const capText = row.capacity.trim();
        if (!mid && !capText) continue;
        if (!mid || /\s/.test(mid)) throw new Error('模型上下文容量中的模型 ID 不能为空且不能包含空格。');
        if (!/^[1-9]\d*$/.test(capText)) throw new Error(`模型「${mid}」的上下文容量必须是正整数。`);
        if (Object.hasOwn(modelContextWindows, mid)) throw new Error(`模型「${mid}」的上下文容量重复填写。`);
        modelContextWindows[mid] = Number(capText);
      }
      const environment = parseEnvironment();
      await onSave({
        ...(initial?.id ? { id: initial.id } : {}),
        name: name.trim(),
        command: command.trim(),
        args: parseArgs(),
        backendModel: backendModel.trim(),
        modelContextWindows,
        environment,
        enabled: initial?.enabled ?? true,
      }, { setAsDefault });
    } catch (err) {
      setFormError(safeErr(err, '无法保存 ACP 后端配置。'));
    } finally {
      setSaving(false);
    }
  }

  const showModelSelect = discoveredModels.length > 0 && !customModelMode;
  const advCount = capRows.length + envRows.length;

  return h('form', {
    className: 'aaa-card aaa-form-card',
    'aria-label': isEdit ? `编辑 ${initial.name}` : '添加 ACP 后端',
    onSubmit: handleSubmit,
  },
    h('div', { className: 'aaa-form-head' },
      h('h3', { className: 'aaa-form-title' }, isEdit ? `编辑后端：${initial.name}` : '添加 ACP 后端'),
      h('button', { type: 'button', className: 'aaa-btn aaa-btn-ghost aaa-btn-sm', onClick: onCancel, disabled: saving }, COPY.CANCEL),
    ),
    !isEdit && presets.length > 0 && h('div', { className: 'aaa-field' },
      h('span', { className: 'aaa-field-hint' }, '快捷模板（点击自动填充）'),
      h('div', { className: 'aaa-preset-chips' },
        presets.map(preset => h('button', {
          key: preset.key,
          type: 'button',
          className: 'aaa-chip',
          onClick: () => applyPreset(preset),
        },
          preset.installed ? h('span', { className: 'aaa-chip-dot', title: COPY.BADGE_DETECTED }) : null,
          preset.name,
          preset.installed ? h('span', { style: { color: 'var(--aaa-ok)', fontSize: '11px' } }, COPY.BADGE_DETECTED) : null,
        )),
      ),
    ),
    h('div', { className: 'aaa-form-grid' },
      h('label', { className: 'aaa-field' },
        h('span', { className: 'aaa-field-label' }, '显示名称'),
        h('input', {
          className: 'aaa-input',
          placeholder: '例如 OpenCode',
          value: name,
          maxLength: 48,
          disabled: saving,
          onChange: e => setName(e.target.value),
        }),
      ),
      h('label', { className: 'aaa-field' },
        h('span', { className: 'aaa-field-label' }, 'ACP 程序'),
        h('input', {
          className: 'aaa-input aaa-mono',
          placeholder: '例如 opencode 或完整路径',
          required: true,
          spellCheck: false,
          autoComplete: 'off',
          value: command,
          disabled: saving,
          onChange: e => { setCommand(e.target.value); setTestResult(null); setTestError(''); setCustomModelMode(false); },
        }),
      ),
    ),
    h('label', { className: 'aaa-field' },
      h('span', { className: 'aaa-field-label' }, '启动参数（每行一项）'),
      h('textarea', {
        className: 'aaa-input aaa-mono',
        placeholder: '例如\nacp',
        rows: 2,
        spellCheck: false,
        autoComplete: 'off',
        value: argsText,
        disabled: saving,
        onChange: e => { setArgsText(e.target.value); setTestResult(null); setTestError(''); setCustomModelMode(false); },
      }),
    ),
    h('div', { className: 'aaa-test-bar' },
      h('button', {
        type: 'button',
        className: 'aaa-btn aaa-btn-primary',
        disabled: testing || saving || !command.trim(),
        onClick: handleTest,
      }, testing ? icoRefresh(true) : null, testing ? COPY.TESTING_CONN : COPY.TEST_CONN),
      testResult && h('span', { className: 'aaa-test-ok', role: 'status' },
        icoCheck(),
        discoveredModels.length > 0
          ? `连接成功，发现 ${discoveredModels.length} 个可用模型`
          : '连接成功（将使用后端默认模型）',
      ),
      testError && h('div', { className: 'aaa-test-err', role: 'alert' },
        icoAlert(),
        h('span', null, testError),
      ),
    ),
    h('label', { className: 'aaa-field' },
      h('span', { className: 'aaa-field-label' }, '默认模型（选填）'),
      showModelSelect
        ? h('select', {
            className: 'aaa-input aaa-mono',
            value: backendModel,
            disabled: saving,
            onChange: e => {
              if (e.target.value === COPY.CUSTOM_MODEL_OPT) {
                setCustomModelMode(true);
              } else {
                setBackendModel(e.target.value);
              }
            },
          },
            h('option', { value: '' }, COPY.DEFAULT_MODEL_FOLLOW),
            discoveredModels.map(m => h('option', { key: m.id, value: m.id },
              m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id)),
            h('option', { value: COPY.CUSTOM_MODEL_OPT }, '手动输入其他模型 ID…'),
          )
        : h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center' } },
            h('input', {
              className: 'aaa-input aaa-mono',
              placeholder: '留空则跟随后端默认模型',
              spellCheck: false,
              autoComplete: 'off',
              value: backendModel,
              disabled: saving,
              onChange: e => setBackendModel(e.target.value),
            }),
            discoveredModels.length > 0 && h('button', {
              type: 'button',
              className: 'aaa-btn aaa-btn-sm',
              onClick: () => {
                setCustomModelMode(false);
                if (!discoveredModels.some(m => m.id === backendModel)) setBackendModel('');
              },
            }, '从列表选择'),
          ),
    ),
    h('details', { className: 'aaa-adv', open: advOpen, onToggle: e => setAdvOpen(e.currentTarget.open) },
      h('summary', { className: 'aaa-sum' },
        h('span', { className: 'aaa-sum-left' }, icoChevron(), '高级选项：上下文容量与环境变量'),
        advCount > 0 ? h('span', { className: 'aaa-pill' }, `${advCount} 项`) : null,
      ),
      h('div', { className: 'aaa-adv-body' },
        h('span', { className: 'aaa-field-label' }, '模型上下文容量'),
        h('span', { className: 'aaa-field-hint' }, 'ACP 会话始终由 ACP 后端自行管理压缩；未单独配置时将从 ACP usage_update 自动同步真实容量用于界面展示，也可在此手动指定。'),
        h('datalist', { id: datalistId },
          h('option', { value: 'aaa' }),
          discoveredModels.map(m => h('option', { key: m.id, value: m.id })),
        ),
        capRows.map((row, idx) => h('div', { key: row.key, className: 'aaa-cap-row' },
          h('input', {
            className: 'aaa-input aaa-mono',
            list: datalistId,
            placeholder: '模型 ID（如 aaa）',
            value: row.modelId,
            disabled: saving,
            onChange: e => setCapRows(prev => prev.map((r, i) => i === idx ? { ...r, modelId: e.target.value } : r)),
          }),
          h('input', {
            className: 'aaa-input aaa-mono',
            inputMode: 'numeric',
            placeholder: 'Token 数（如 128000）',
            value: row.capacity,
            disabled: saving,
            onChange: e => setCapRows(prev => prev.map((r, i) => i === idx ? { ...r, capacity: e.target.value } : r)),
          }),
          h('button', {
            type: 'button',
            className: 'aaa-btn aaa-btn-ghost aaa-btn-sm',
            disabled: saving,
            onClick: () => setCapRows(prev => prev.filter((_, i) => i !== idx)),
          }, COPY.DELETE),
        )),
        h('div', null,
          h('button', {
            type: 'button',
            className: 'aaa-btn aaa-btn-sm',
            disabled: saving,
            onClick: () => setCapRows(prev => [...prev, { key: `row-${Date.now()}-${prev.length}`, modelId: '', capacity: '' }]),
          }, icoPlus(), '添加模型容量'),
        ),
        h('span', { className: 'aaa-field-label', style: { marginTop: '6px' } }, '环境变量（选填）'),
        h('span', { className: 'aaa-field-hint' }, '启动该 ACP 后端进程时注入的环境变量（如 HTTP_PROXY、API Key 等），仅本机管理员可见。'),
        envRows.map((row, idx) => h('div', { key: row.key, className: 'aaa-cap-row' },
          h('input', {
            className: 'aaa-input aaa-mono',
            placeholder: '变量名（如 HTTP_PROXY）',
            spellCheck: false,
            autoComplete: 'off',
            value: row.name,
            disabled: saving,
            onChange: e => setEnvRows(prev => prev.map((r, i) => i === idx ? { ...r, name: e.target.value } : r)),
          }),
          h('input', {
            className: 'aaa-input aaa-mono',
            placeholder: '变量值',
            spellCheck: false,
            autoComplete: 'off',
            value: row.value,
            disabled: saving,
            onChange: e => setEnvRows(prev => prev.map((r, i) => i === idx ? { ...r, value: e.target.value } : r)),
          }),
          h('button', {
            type: 'button',
            className: 'aaa-btn aaa-btn-ghost aaa-btn-sm',
            disabled: saving,
            onClick: () => setEnvRows(prev => prev.filter((_, i) => i !== idx)),
          }, COPY.DELETE),
        )),
        h('div', null,
          h('button', {
            type: 'button',
            className: 'aaa-btn aaa-btn-sm',
            disabled: saving,
            onClick: () => setEnvRows(prev => [...prev, { key: `env-${Date.now()}-${prev.length}`, name: '', value: '' }]),
          }, icoPlus(), '添加环境变量'),
        ),
      ),
    ),
    formError && h('div', { className: 'aaa-test-err', role: 'alert' }, icoAlert(), h('span', null, formError)),
    h('div', { className: 'aaa-form-foot' },
      h('label', { className: 'aaa-check-row' },
        h('input', {
          type: 'checkbox',
          checked: setAsDefault,
          disabled: saving || isFirst,
          onChange: e => setSetAsDefault(e.target.checked),
        }),
        h('span', null, '设为默认后端（用于 ACP Agent 预设与子代理）'),
      ),
      h('div', { className: 'aaa-form-btns' },
        h('button', { type: 'button', className: 'aaa-btn', onClick: onCancel, disabled: saving }, COPY.CANCEL),
        h('button', { type: 'submit', className: 'aaa-btn aaa-btn-accent', disabled: saving },
          saving ? icoRefresh(true) : null,
          saving ? COPY.SAVING : COPY.SAVE),
      ),
    ),
  );
}

const UPDATE_BUSY = new Set(['checking', 'downloading', 'waiting', 'installing']);

function Updates({ call }) {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const sequence = useRef(0);
  const timer = useRef(null);

  const run = useCallback(async function request(action) {
    const id = ++sequence.current;
    clearTimeout(timer.current);
    if (action !== 'status') setSending(true);
    try {
      const next = await call(RPC.UPDATE, { action });
      if (id !== sequence.current) return;
      setError('');
      setStatus(next);
      if (UPDATE_BUSY.has(next.phase)) {
        timer.current = setTimeout(() => request('status'), next.phase === 'waiting' ? 900 : 450);
      }
    } catch (err) {
      if (id !== sequence.current) return;
      setError(safeErr(err, '无法获取更新状态，请重试。'));
    } finally {
      if (id === sequence.current) setSending(false);
    }
  }, [call]);

  useEffect(() => {
    void run('status');
    return () => { sequence.current++; clearTimeout(timer.current); };
  }, [run]);

  if (!status && !error) return null;
  const { phase, currentVersion, latestVersion, hasUpdate, filePath, releaseUrl,
    notes, size, received, installBlocked } = status ?? {};
  const busy = UPDATE_BUSY.has(phase);
  const available = !busy && hasUpdate && phase !== 'restart';
  const button = (label, action, primary = false) => h('button', {
    type: 'button', className: `aaa-btn aaa-btn-sm${primary ? ' aaa-btn-accent' : ''}`,
    disabled: sending, onClick: () => run(action),
  }, label);
  const sizeText = size ? (size < 1048576 ? `${Math.ceil(size / 1024)} KB` : `${(size / 1048576).toFixed(1)} MB`) : '';
  const percent = size ? Math.floor((received || 0) * 100 / size) : 0;
  const messages = {
    checking: '正在检查更新…',
    current: latestVersion === currentVersion ? '已是最新版本' : '暂无更新',
    available: `发现新版本 v${latestVersion} · ${sizeText}`,
    downloading: `正在下载 ${percent}%`,
    downloaded: `已下载并校验 v${latestVersion}`,
    waiting: '正在等待会话空闲，随后自动安装',
    installing: `正在安装 v${latestVersion}…`,
    applied: '更新已生效',
    restart: `已安装 v${latestVersion}，DSH 提示重启后生效`,
  };
  const issue = error || status?.error;
  const stalePage = currentVersion && !PLUGIN.BUILD.startsWith('__') && PLUGIN.BUILD !== currentVersion;
  return h('section', { className: 'aaa-update', 'aria-label': 'AAA 插件更新' },
    h('div', { className: 'aaa-update-main' },
      h('span', { className: 'aaa-update-version' }, currentVersion ? `AAA v${currentVersion}` : 'AAA'),
      h('span', {
        role: issue ? 'alert' : 'status',
        className: issue ? 'aaa-update-error' : ['applied', 'downloaded', 'current'].includes(phase) ? 'aaa-update-ok' : 'aaa-update-muted',
      }, issue || messages[phase] || ''),
    ),
    h('div', { className: 'aaa-update-actions' },
      error ? button('重试', 'status') : busy
        ? phase !== 'installing' && button('取消', 'cancel')
        : available
          ? h(React.Fragment, null,
            !filePath && button(installBlocked ? '下载更新' : '仅下载', 'download'),
            !installBlocked && button(filePath ? '安装更新' : '下载并安装', 'install', true),
            button('重新检查', 'check'),
          )
          : phase !== 'restart' && button('检查更新', 'check'),
    ),
    phase === 'downloading' && h('progress', {
      className: 'aaa-update-extra', 'aria-label': '更新下载进度', value: received || 0, max: size || 1,
    }),
    available && installBlocked && h('div', { className: 'aaa-update-extra aaa-update-muted' }, installBlocked),
    issue && !available && h('a', {
      className: 'aaa-update-extra', href: 'https://github.com/MindCastlePlayground/aaa-dsh-releases/releases/latest',
      target: '_blank', rel: 'noopener noreferrer',
    }, '在 GitHub 上查看最新版本'),
    available && filePath && h('details', { className: 'aaa-update-extra', key: 'file' },
      h('summary', null, '安装包位置'),
      h('p', { className: 'aaa-update-path aaa-mono', tabIndex: 0 }, filePath),
    ),
    available && h('details', { className: 'aaa-update-extra', key: 'release' },
      h('summary', null, `v${latestVersion} 更新说明`),
      notes && h('p', { tabIndex: 0 }, notes),
      h('a', { href: releaseUrl, target: '_blank', rel: 'noopener noreferrer' }, '在 GitHub 上查看'),
    ),
    stalePage && !busy && h('div', { className: 'aaa-update-extra' },
      '当前页面仍在使用旧版界面，刷新页面即可加载新版。'),
  );
}

function Section(props) {
  const call = props && typeof props.call === 'function' ? props.call : null;

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [configState, setConfigState] = useState(null);
  const [pending, setPending] = useState([]);
  const [loadErr, setLoadErr] = useState('');
  const [toast, setToast] = useState('');
  const [dismissedWarnings, setDismissedWarnings] = useState(() => new Set());
  const [editor, setEditor] = useState(null); // null | { mode: 'add' | 'edit', initial }
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [confirmKey, setConfirmKey] = useState(null);
  const [rowState, setRowState] = useState({});
  const [receipts, setReceipts] = useState([]);
  const [now, setNow] = useState(() => Date.now());

  const mountedRef = useRef(true);
  const confirmPanelRef = useRef(null);
  const triggerRefs = useRef(new Map());

  const receiptMap = useMemo(() => {
    const map = new Map();
    for (const item of receipts) map.set(item.key, item);
    return map;
  }, [receipts]);

  const loadAll = useCallback(async (isManual = false) => {
    if (!call) {
      setLoadErr(COPY.ERR_NO_RPC);
      setLoading(false);
      return;
    }
    if (isManual) setRefreshing(true);
    else setLoading(true);
    setLoadErr('');
    try {
      const [cfg, st] = await Promise.all([
        call(RPC.GET_CONFIG, {}),
        call(RPC.STATUS, {}),
      ]);
      if (!mountedRef.current) return;
      setConfigState(cfg);
      const rawPending = Array.isArray(st?.pending) ? st.pending : [];
      setPending(rawPending.map(item => ({
        key: turnKey(item.sessionId, item.id),
        sessionId: item.sessionId,
        id: item.id,
        time: parseTime(item.dispatchedAt),
      })));
    } catch (err) {
      if (!mountedRef.current) return;
      setLoadErr(err?.message === '未知的 AAA 操作。' ? COPY.ERR_OLD_HOST : safeErr(err, COPY.ERR_LOAD));
    } finally {
      if (mountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [call]);

  useEffect(() => {
    mountedRef.current = true;
    void loadAll(false);
    return () => { mountedRef.current = false; };
  }, [loadAll]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), LIMIT.TICK_MS);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (confirmKey && confirmPanelRef.current) confirmPanelRef.current.focus({ preventScroll: true });
  }, [confirmKey]);

  const backends = configState?.backends ?? [];
  const presets = configState?.presets ?? [];
  const defaultBackendId = configState?.defaultBackendId ?? null;
  const editable = Boolean(configState?.editable);

  async function handleSaveBackend(backend, options) {
    const next = await call(RPC.UPSERT_BACKEND, { backend, setAsDefault: options.setAsDefault });
    setConfigState(next);
    setEditor(null);
    setToast(`已保存「${backend.name || backend.command}」，聊天的模型菜单已实时更新。`);
  }

  async function handleDeleteBackend(id, label) {
    setBusyId(id);
    setLoadErr('');
    try {
      const next = await call(RPC.DELETE_BACKEND, { id });
      setConfigState(next);
      setDeleteConfirmId(null);
      if (editor?.initial?.id === id) setEditor(null);
      setToast(`已删除后端「${label}」。`);
    } catch (err) {
      setLoadErr(safeErr(err, '删除后端失败。'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleSetDefault(id, label) {
    setBusyId(id);
    setLoadErr('');
    try {
      const next = await call(RPC.SET_DEFAULT, { id });
      setConfigState(next);
      setToast(`已将「${label}」设为默认 ACP 后端。`);
    } catch (err) {
      setLoadErr(safeErr(err, '设置默认后端失败。'));
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggle(backend) {
    setBusyId(backend.id);
    setLoadErr('');
    try {
      const next = await call(RPC.TOGGLE_BACKEND, { id: backend.id, enabled: !backend.enabled });
      setConfigState(next);
      setToast(backend.enabled ? `已停用「${backend.name}」。` : `已启用「${backend.name}」。`);
    } catch (err) {
      setLoadErr(safeErr(err, '更新后端状态失败。'));
    } finally {
      setBusyId(null);
    }
  }

  async function submitResume(item) {
    const { key } = item;
    setRowState(prev => ({ ...prev, [key]: { submitting: true, error: '' } }));
    try {
      const res = await call(RPC.RESUME, { sessionId: item.sessionId, turnId: item.id });
      if (!res?.accepted) throw new Error(COPY.ERR_REJECTED);
      setReceipts(prev => [{ key, sessionId: item.sessionId, id: item.id, accepted: parseTime(Date.now()) }, ...prev.filter(r => r.key !== key)]);
      setRowState(prev => { const next = { ...prev }; delete next[key]; return next; });
      setConfirmKey(cur => (cur === key ? null : cur));
    } catch (err) {
      setRowState(prev => ({ ...prev, [key]: { submitting: false, error: safeErr(err, COPY.ERR_RESUME) } }));
    }
  }

  const remainingCount = pending.filter(p => !receiptMap.has(p.key)).length;
  const pendingKeySet = useMemo(() => new Set(pending.map(p => p.key)), [pending]);
  const archivedReceipts = receipts.filter(r => !pendingKeySet.has(r.key));

  function renderOnboarding() {
    return h('div', { className: 'aaa-card aaa-onboard' },
      h('div', { className: 'aaa-onboard-head' },
        h('h3', { className: 'aaa-onboard-title' }, COPY.EMPTY_TITLE),
        h('p', { className: 'aaa-onboard-desc' }, editable ? COPY.EMPTY_DESC : COPY.READONLY_HINT),
      ),
      editable && presets.length > 0 && h('div', { className: 'aaa-preset-grid' },
        presets.map(preset => h('button', {
          key: preset.key,
          type: 'button',
          className: 'aaa-preset-card',
          onClick: () => {
            setToast('');
            setEditor({ mode: 'add', initial: { name: preset.name, command: preset.command, args: preset.args, isDefault: true } });
          },
        },
          h('div', { className: 'aaa-preset-top' },
            h('span', { className: 'aaa-preset-name' }, preset.name),
            preset.installed ? h('span', { className: 'aaa-pill is-ok' }, COPY.BADGE_DETECTED) : null,
          ),
          h('span', { className: 'aaa-preset-cmd aaa-mono' }, formatCommandPreview(preset)),
        )),
      ),
      editable && h('div', null,
        h('button', {
          type: 'button',
          className: 'aaa-btn aaa-btn-primary',
          onClick: () => {
            setToast('');
            setEditor({ mode: 'add', initial: { isDefault: true } });
          },
        }, icoPlus(), COPY.CUSTOM_ADD),
      ),
    );
  }

  function renderBackendList() {
    return h('div', { className: 'aaa-card', role: 'region', 'aria-label': '已配置的 ACP 后端' },
      h('ul', { className: 'aaa-list' },
        backends.map(backend => {
          const isDefault = backend.id === defaultBackendId;
          const isBusy = busyId === backend.id;
          const isDeleting = deleteConfirmId === backend.id;
          const capCount = Object.keys(backend.modelContextWindows ?? {}).length;
          const envCount = Object.keys(backend.environment ?? {}).length;
          return h('li', {
            key: backend.id,
            className: `aaa-backend-item${backend.enabled ? '' : ' is-disabled'}`,
          },
            h('div', { className: 'aaa-backend-top' },
              h('div', { className: 'aaa-backend-info' },
                h('div', { className: 'aaa-backend-title-row' },
                  h('span', { className: `aaa-status-dot${backend.enabled ? '' : ' is-off'}`, 'aria-hidden': 'true' }),
                  h('span', { className: 'aaa-backend-name' }, backend.name),
                  isDefault && backend.enabled ? h('span', { className: 'aaa-pill is-accent' }, COPY.BADGE_DEFAULT) : null,
                  !backend.enabled ? h('span', { className: 'aaa-pill' }, COPY.BADGE_DISABLED) : null,
                ),
                h('div', { className: 'aaa-backend-meta' },
                  backend.command ? h('span', { className: 'aaa-mono' }, formatCommandPreview(backend)) : null,
                  h('span', null, backend.backendModel ? `默认模型：${backend.backendModel}` : COPY.DEFAULT_MODEL_FOLLOW),
                  capCount > 0 ? h('span', null, `已设 ${capCount} 项容量`) : null,
                  envCount > 0 ? h('span', null, `已设 ${envCount} 项环境变量`) : null,
                ),
              ),
              editable && h('div', { className: 'aaa-backend-acts' },
                backend.enabled && !isDefault && h('button', {
                  type: 'button',
                  className: 'aaa-btn aaa-btn-sm',
                  disabled: isBusy,
                  onClick: () => handleSetDefault(backend.id, backend.name),
                }, COPY.SET_DEFAULT),
                h('button', {
                  type: 'button',
                  className: 'aaa-btn aaa-btn-sm',
                  disabled: isBusy,
                  onClick: () => {
                    setToast('');
                    setDeleteConfirmId(null);
                    setEditor({ mode: 'edit', initial: { ...backend, isDefault } });
                  },
                }, COPY.EDIT),
                h('button', {
                  type: 'button',
                  className: 'aaa-btn aaa-btn-ghost aaa-btn-sm',
                  disabled: isBusy,
                  onClick: () => handleToggle(backend),
                }, backend.enabled ? COPY.DISABLE : COPY.ENABLE),
                h('button', {
                  type: 'button',
                  className: 'aaa-btn aaa-btn-ghost aaa-btn-sm',
                  disabled: isBusy,
                  onClick: () => setDeleteConfirmId(isDeleting ? null : backend.id),
                }, COPY.DELETE),
              ),
            ),
            isDeleting && h('div', { className: 'aaa-confirm is-danger', role: 'region', 'aria-label': `确认删除 ${backend.name}` },
              h('p', { className: 'aaa-confirm-msg' }, `删除后「${backend.name}」的模型将从模型菜单移除，确认删除吗？`),
              h('div', { className: 'aaa-confirm-acts' },
                h('button', {
                  type: 'button',
                  className: 'aaa-btn aaa-btn-danger aaa-btn-sm',
                  disabled: isBusy,
                  onClick: () => handleDeleteBackend(backend.id, backend.name),
                }, COPY.CONFIRM_DELETE),
                h('button', {
                  type: 'button',
                  className: 'aaa-btn aaa-btn-ghost aaa-btn-sm',
                  disabled: isBusy,
                  onClick: () => setDeleteConfirmId(null),
                }, COPY.CANCEL),
              ),
            ),
          );
        }),
      ),
    );
  }

  function renderInboxCard() {
    if (pending.length === 0 && archivedReceipts.length === 0) return null;
    return h('div', { className: 'aaa-card', role: 'region', 'aria-label': COPY.INBOX_TITLE },
      h('div', { className: 'aaa-inbox-head' },
        h('div', { className: 'aaa-inbox-title-row' },
          h('div', { className: 'aaa-inbox-title-wrap' },
            h('h3', { className: 'aaa-inbox-title' }, COPY.INBOX_TITLE),
            h('span', { className: remainingCount > 0 ? 'aaa-pill is-amber' : 'aaa-pill' }, String(remainingCount)),
          ),
          pending.length > 0 && remainingCount === 0 ? h('span', { className: 'aaa-field-hint' }, COPY.INBOX_ALL_DONE) : null,
        ),
        h('span', { className: 'aaa-field-hint' }, COPY.INBOX_DESC),
      ),
      pending.length > 0 && h('ol', { className: 'aaa-list' },
        pending.map(item => {
          const receipt = receiptMap.get(item.key);
          const st = rowState[item.key];
          const isAccepted = Boolean(receipt);
          const isSubmitting = Boolean(st?.submitting);
          const isConfirming = !isAccepted && confirmKey === item.key;
          return h('li', { key: item.key, className: 'aaa-row' },
            h('div', { className: 'aaa-row-main' },
              h('div', { className: 'aaa-row-lead' },
                isAccepted ? icoCheck() : h('span', { className: 'aaa-dot', 'aria-hidden': 'true' }),
                h('div', { className: 'aaa-row-body' },
                  h('div', { className: 'aaa-row-head' },
                    h('span', { className: 'aaa-sid aaa-mono', title: item.sessionId }, shortId(item.sessionId)),
                    h('span', { className: 'aaa-turn aaa-mono', title: item.id }, `${COPY.TURN_PREFIX} ${shortId(item.id)}`),
                    isAccepted ? h('span', { className: 'aaa-pill is-ok' }, COPY.BADGE_ACCEPTED) : null,
                  ),
                  h('div', { className: 'aaa-row-meta' },
                    h('span', null, isAccepted ? COPY.ITEM_ACCEPTED : COPY.ITEM_WAIT),
                    h('span', null, '·'),
                    h('span', null, isAccepted ? `${COPY.SUBMITTED_AT} ${relTime(receipt.accepted.ms, now)}`
                      : item.time.valid ? `${COPY.DISPATCHED_AT} ${relTime(item.time.ms, now)}` : COPY.TIME_UNKNOWN),
                  ),
                ),
              ),
              editable && !isAccepted && h('div', null,
                isSubmitting
                  ? h('button', { type: 'button', className: 'aaa-btn aaa-btn-primary aaa-btn-sm', disabled: true }, icoRefresh(true), COPY.BTN_SUBMITTING)
                  : isConfirming
                    ? h('button', { type: 'button', className: 'aaa-btn aaa-btn-ghost aaa-btn-sm', onClick: () => setConfirmKey(null) }, COPY.BTN_FOLD)
                    : h('button', {
                        type: 'button',
                        className: 'aaa-btn aaa-btn-primary aaa-btn-sm',
                        ref: el => { if (el) triggerRefs.current.set(item.key, el); else triggerRefs.current.delete(item.key); },
                        onClick: () => setConfirmKey(item.key),
                      }, COPY.BTN_REVIEW),
              ),
            ),
            h('details', null,
              h('summary', { className: 'aaa-id-sum' }, icoChevron(), COPY.DETAIL_SUMMARY),
              h('dl', { className: 'aaa-dl' },
                h('dt', null, COPY.DETAIL_SESSION), h('dd', { className: 'aaa-mono' }, item.sessionId),
                h('dt', null, COPY.DETAIL_TURN), h('dd', { className: 'aaa-mono' }, item.id),
                h('dt', null, COPY.DETAIL_DISPATCHED), h('dd', { className: 'aaa-mono' }, item.time.valid ? absTime(item.time.ms) : COPY.TIME_UNKNOWN),
              ),
            ),
            isConfirming && h('div', {
              ref: confirmPanelRef,
              tabIndex: -1,
              className: 'aaa-confirm',
              onKeyDown: e => {
                if (e.key === 'Escape' && !isSubmitting) {
                  e.stopPropagation();
                  setConfirmKey(null);
                  triggerRefs.current.get(item.key)?.focus();
                }
              },
            },
              h('p', { className: 'aaa-confirm-msg' },
                COPY.CONFIRM_PREFIX, ' ', h('code', { className: 'aaa-code aaa-mono' }, shortId(item.sessionId)), COPY.CONFIRM_MID),
              st?.error ? h('div', { className: 'aaa-test-err', role: 'alert' }, icoAlert(), h('span', null, st.error)) : null,
              h('div', { className: 'aaa-confirm-acts' },
                h('button', { type: 'button', className: 'aaa-btn aaa-btn-accent aaa-btn-sm', disabled: isSubmitting, onClick: () => submitResume(item) },
                  st?.error ? COPY.BTN_RETRY_SUBMIT : COPY.BTN_CONFIRM),
                h('button', { type: 'button', className: 'aaa-btn aaa-btn-ghost aaa-btn-sm', disabled: isSubmitting, onClick: () => setConfirmKey(null) }, COPY.CANCEL),
              ),
            ),
          );
        }),
      ),
      archivedReceipts.length > 0 && h('div', { className: 'aaa-receipts' },
        h('div', { className: 'aaa-receipts-head' },
          h('span', null, `${COPY.RECEIPTS_TITLE} · ${archivedReceipts.length}`),
          h('button', { type: 'button', className: 'aaa-btn aaa-btn-ghost aaa-btn-sm', onClick: () => setReceipts([]) }, COPY.CLEAR_RECEIPTS),
        ),
        archivedReceipts.map(r => h('div', { key: r.key, className: 'aaa-receipt-item' },
          h('span', { className: 'aaa-mono' }, `${shortId(r.sessionId)} · ${COPY.BADGE_ACCEPTED}`),
          h('span', null, relTime(r.accepted.ms, now)),
        )),
      ),
    );
  }

  return h('section', { className: 'aaa-sec', 'aria-label': COPY.TITLE },
    h('style', { 'data-aaa-style': '1' }, STYLE_CSS),
    h('header', { className: 'aaa-head' },
      h('div', { className: 'aaa-head-text' },
        h('h2', { className: 'aaa-title' }, COPY.TITLE),
        h('p', { className: 'aaa-subtitle' }, COPY.SUBTITLE),
      ),
      h('div', { className: 'aaa-head-ctrl' },
        editable && !editor && backends.length > 0 && h('button', {
          type: 'button',
          className: 'aaa-btn aaa-btn-accent',
          onClick: () => {
            setToast('');
            setDeleteConfirmId(null);
            setEditor({ mode: 'add', initial: { isDefault: false } });
          },
        }, icoPlus(), COPY.ADD_BACKEND),
        h('button', {
          type: 'button',
          className: 'aaa-btn',
          disabled: loading || refreshing,
          onClick: () => loadAll(true),
        }, icoRefresh(loading || refreshing), h('span', null, refreshing ? COPY.REFRESHING : COPY.REFRESH)),
      ),
    ),
    editable && !editor && h(Updates, { call }),
    toast && h('div', { className: 'aaa-toast', role: 'status' },
      h('span', { className: 'aaa-err-body' }, icoCheck(), h('span', null, toast)),
      h('button', { type: 'button', className: 'aaa-btn aaa-btn-ghost aaa-btn-sm', onClick: () => setToast('') }, '知道了'),
    ),
    (loadErr || configState?.configError) && h('div', { className: 'aaa-banner', role: 'alert' },
      h('span', { className: 'aaa-err-body' }, icoAlert(), h('span', null, loadErr || configState.configError)),
      h('button', { type: 'button', className: 'aaa-btn aaa-btn-sm', onClick: () => loadAll(true) }, COPY.RETRY),
    ),
    ...(Array.isArray(configState?.warnings) ? configState.warnings : [])
      .filter(w => w?.message && !dismissedWarnings.has(`${w.key}:${w.message}`))
      .map(w => h('div', { key: w.key, className: 'aaa-warn-banner', role: 'note' },
        h('span', { className: 'aaa-err-body' }, icoAlert(), h('span', null, w.message)),
        h('button', {
          type: 'button',
          className: 'aaa-btn aaa-btn-ghost aaa-btn-sm',
          onClick: () => setDismissedWarnings(prev => new Set(prev).add(`${w.key}:${w.message}`)),
        }, '知道了'),
      )),
    loading && !configState
      ? h('div', { className: 'aaa-card aaa-skel-wrap', 'aria-busy': 'true' },
          h('div', { className: 'aaa-skel', style: { width: '36%' } }),
          h('div', { className: 'aaa-skel', style: { width: '100%', height: '48px' } }),
          h('div', { className: 'aaa-skel', style: { width: '82%' } }),
        )
      : [
          editor && h(BackendEditor, {
            key: editor.initial?.id ?? 'new',
            initial: editor.initial,
            presets,
            isFirst: backends.length === 0,
            onSave: handleSaveBackend,
            onTest: backend => call(RPC.TEST_BACKEND, { backend }),
            onCancel: () => setEditor(null),
          }),
          backends.length > 0 ? h(React.Fragment, { key: 'list' }, renderBackendList()) : (!editor && configState ? h(React.Fragment, { key: 'empty' }, renderOnboarding()) : null),
          !editable && configState && backends.length > 0 ? h('p', { key: 'ro', className: 'aaa-field-hint' }, COPY.READONLY_HINT) : null,
          h(React.Fragment, { key: 'inbox' }, renderInboxCard()),
        ],
  );
}

function icoCompact(spinning) {
  return h('svg', {
    width: 14,
    height: 14,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': 'true',
    style: spinning ? { animation: 'aaa-compact-spin 0.9s linear infinite' } : undefined,
  },
    h('path', { d: 'M3 4h10' }),
    h('path', { d: 'M5 8h6' }),
    h('path', { d: 'M3 12h10' }),
  );
}

function CompactButton({ sessionId, call }) {
  const [status, setStatus] = useState(null);
  const [running, setRunning] = useState(false);
  const [feedback, setFeedback] = useState(null); // { kind: 'ok' | 'err', text: string }
  const mountedRef = useRef(true);
  const feedbackTimerRef = useRef(null);

  const refresh = useCallback(async () => {
    if (!call || !sessionId) return;
    try {
      const next = await call(RPC.COMPACT_STATUS, { sessionId });
      if (mountedRef.current) setStatus(next);
    } catch {
      // Non-blocking: keep previous state on transient RPC error
    }
  }, [call, sessionId]);

  useEffect(() => {
    mountedRef.current = true;
    void refresh();
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
        void refresh();
      }
    }, 2000);
    const onVisible = () => { void refresh(); };
    if (typeof window !== 'undefined') window.addEventListener('focus', onVisible);
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);
    return () => {
      mountedRef.current = false;
      clearInterval(timer);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (typeof window !== 'undefined') window.removeEventListener('focus', onVisible);
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
    };
  }, [refresh]);

  const showFeedback = useCallback((kind, text) => {
    if (!mountedRef.current) return;
    setFeedback({ kind, text });
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      if (mountedRef.current) setFeedback(null);
    }, 3200);
  }, []);

  const handleClick = useCallback(async () => {
    if (!call || !sessionId || running || !status?.supported || status?.busy) return;
    setRunning(true);
    setFeedback(null);
    try {
      const res = await call(RPC.RUN_COMPACT, { sessionId });
      showFeedback('ok', res?.text || '已完成压缩');
      await refresh();
    } catch (error) {
      showFeedback('err', error?.message || '压缩失败');
    } finally {
      if (mountedRef.current) setRunning(false);
    }
  }, [call, sessionId, running, status, showFeedback, refresh]);

  const isAcp = status?.mode === 'acp';
  const supported = Boolean(status?.supported);
  const busy = Boolean(status?.busy);
  const disabled = !status || running || !supported || busy;

  const title = feedback
    ? feedback.text
    : !status
      ? '正在检查压缩能力…'
      : running
        ? '正在压缩上下文…'
        : !supported
          ? (status.reason || (isAcp ? '当前 ACP 后端不支持压缩' : '当前环境未启用压缩'))
          : busy
            ? (status.reason || '当前对话正在执行中')
            : isAcp
              ? `由 ACP 后端压缩上下文（/${status.commandName || 'compact'}）`
              : '压缩当前对话上下文';

  const label = running
    ? '压缩中…'
    : feedback?.kind === 'ok'
      ? '已压缩'
      : feedback?.kind === 'err'
        ? '压缩失败'
        : '压缩';

  return h('span', { style: { display: 'inline-flex', alignItems: 'center' } },
    h('style', { 'data-aaa-compact-style': '1' },
      '@keyframes aaa-compact-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }' +
      '.aaa-compact-btn { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 8px; border-radius: 6px; border: 1px solid transparent; background: transparent; color: inherit; font-size: 12px; font-weight: 500; line-height: 1; white-space: nowrap; transition: opacity 140ms ease, background-color 140ms ease; }' +
      '.aaa-compact-btn:hover:not(:disabled) { background: color-mix(in srgb, currentColor 8%, transparent); }' +
      '.aaa-compact-btn.is-ok { color: #047857; }' +
      '.aaa-compact-btn.is-err { color: #b91c1c; }' +
      '@media (prefers-color-scheme: dark) { .aaa-compact-btn.is-ok { color: #34d399; } .aaa-compact-btn.is-err { color: #f87171; } }' +
      ':is(.dark, [data-theme="dark"], [data-color-scheme="dark"]) .aaa-compact-btn.is-ok { color: #34d399; }' +
      ':is(.dark, [data-theme="dark"], [data-color-scheme="dark"]) .aaa-compact-btn.is-err { color: #f87171; }' +
      ':is(.light, [data-theme="light"], [data-color-scheme="light"]) .aaa-compact-btn.is-ok { color: #047857; }' +
      ':is(.light, [data-theme="light"], [data-color-scheme="light"]) .aaa-compact-btn.is-err { color: #b91c1c; }',
    ),
    h('button', {
      type: 'button',
      className: `aaa-compact-btn${feedback?.kind === 'ok' ? ' is-ok' : feedback?.kind === 'err' ? ' is-err' : ''}`,
      disabled,
      title,
      'aria-label': title,
      'data-aaa-compact-mode': status?.mode ?? 'loading',
      'data-aaa-compact-supported': String(supported),
      onMouseDown: e => e.preventDefault(),
      onClick: handleClick,
      style: {
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: !supported || busy || !status ? 0.42 : running ? 0.7 : 0.85,
      },
    },
      icoCompact(running),
      h('span', null, label),
    ),
  );
}

const name = PLUGIN.NAME;
const inject = [SLOT.SLOTS, SLOT.CONN];

function apply(ctx) {
  const rpcCall = async (method, data) => {
    // Client HMR can mount before the replacement host has registered /aaa.
    // Only state reads are safe to retry during this gap.
    const read = method === RPC.GET_CONFIG || method === RPC.STATUS || method === RPC.COMPACT_STATUS
      || (method === RPC.UPDATE && data?.action === 'status');
    const delays = [150, 300, 500, 800, 1200, 1800];
    for (let i = 0; ; i++) {
      try {
        const result = await ctx.get(SLOT.CONN).rpc.call(RPC.PATH, method, data ?? {});
        if (!result.ok) throw Error(result.error.message);
        return result.value;
      } catch (error) {
        if (!read || i >= delays.length || !/HTTP (404|405)\b/.test(error?.message)) throw error;
        await new Promise(resolve => setTimeout(resolve, delays[i]));
      }
    }
  };
  ctx.effect(() =>
    ctx.slots.inject(SLOT.NAME, () =>
      ctx.slots.register(
        {
          name: SLOT.NAME,
          id: SLOT.ID,
          order: SLOT.ORDER,
          label: () => SLOT.LABEL,
          inject: () => ({ call: rpcCall }),
        },
        Section,
      ),
    ),
  );
  ctx.effect(() =>
    ctx.slots.inject(SLOT.COMPACT_SLOT, () =>
      ctx.slots.register(
        {
          name: SLOT.COMPACT_SLOT,
          id: SLOT.COMPACT_ID,
          order: SLOT.COMPACT_ORDER,
          inject: sessionId => ({ sessionId, call: rpcCall }),
        },
        CompactButton,
      ),
    ),
  );
}

return { name, inject, apply };
}});
