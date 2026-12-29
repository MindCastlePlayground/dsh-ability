'use strict'

const { readFileSync } = require('node:fs')
const { homedir } = require('node:os')
const { join, dirname } = require('node:path')
const bridge = require('./dsh/lib/bridge.cjs')
const { handleDshHook } = require('./src/adapters/dsh-hooks.cjs')
const { DEFAULT_AGENT_LIMIT } = require('./src/contracts.cjs')
const { runtimeCommand, runtimeResultText, contractContext } = require('./src/control-format.cjs')
const scopedState = require('./src/scoped-state.cjs')
const { readRuntime } = require('./src/runtime-audit.cjs')
const { recordAnnotation } = require('./src/runtime-annotations.cjs')

function bundledSkill(name) {
  const path = join(__dirname, 'skills', name, 'SKILL.md')
  const markdown = readFileSync(path, 'utf8')
  const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/.exec(markdown)
  const description = front && /^description: (.+)$/m.exec(front[1])?.[1]
  if (!description) throw new Error('Missing skill description in ' + path)
  return {
    name, path, description, source: 'bundled',
    content: markdown.slice(front[0].length).trim(),
    resourceBase: { kind: 'directory', path: dirname(path) },
  }
}

function eventCommand(command, options) {
  const { eventId, label } = command
  const runtime = readRuntime({ eventId }, options)
  if (!runtime.events.length) return { kind: 'error', text: '未找到事件 ' + eventId }
  const annotation = label && recordAnnotation(eventId, label, options)
  if (label && !annotation) return { kind: 'error', text: '无法保存事件标注 ' + eventId }
  return { kind: 'success', text: runtimeResultText(command, runtime, annotation) }
}

function apply(ctx, config = {}) {
  const dataDir = config.dataDir?.trim() || join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'stop-that-shit')
  bridge.apply(ctx, { dataDir })
  // Recovery rounds can start without a fresh user message. Resolve the
  // scope at assembly time, without turning persistence into a saved grant.
  ctx.inject(['systemPrompt'], scope => {
    scope.systemPrompt.context({
      name: 'stop-that-shit:longturn', order: 710, required: true, interpolate: false,
      text({ session }) {
        if (!session?.id || ctx.bail?.('longturn/active', session.id) !== true) return ''
        const state = scopedState.read({ sessionId: session.id }, { dataDir })
        if (state.contract.level === 'off') return ''
        const next = state.contract.intent === 'stage'
          ? 'Complete the authorized stage and preserve the user’s approval checkpoint.'
          : ['review', 'answer', 'monitor'].includes(state.contract.mode)
          ? 'Complete the requested investigation, answer, plan or monitoring within this boundary. A repair is not required for completion.'
          : 'Default to autonomous completion within the requested scope. Continue through necessary implementation, verification and recoverable failures. Do not ask again for work already authorized.'
        return 'LongTurn scope: ' + next + '\n' +
          contractContext(state.contract, state.delegation, 'active', state.directiveWarning, state.storageError)
      },
    })
  })
  ctx.inject(['skills'], scope => {
    for (const name of ['stop-that-shit', 'stss']) scope.skills.register(bundledSkill(name))
  })
  ctx.inject(['commands'], scope => {
    const hint = 'status | runtime [all] | timeline | explain latest | explain <evt_id> | label <evt_id> <correct|incorrect|inconclusive>'
    scope.commands.register({
      name: 'sts',
      description: 'Stop That Shit · 查询任务范围、查看和标注拦截记录',
      input: { hint },
      handler({ agent, commandId, rawInput }) {
        const prompt = '$stop-that-shit ' + (rawInput.trim().toLowerCase() || 'status')
        const command = runtimeCommand(prompt)
        if (!command) {
          return { kind: 'error', text: '/sts ' + hint + '\n设置模式请发送 $stop-that-shit review 或 $stop-that-shit change。' }
        }
        if (ctx.subagents.rootOf(agent) !== agent) {
          return { kind: 'error', text: '请在主会话中使用 /sts。' }
        }
        if (command.eventId) return eventCommand(command, { dataDir })
        const result = handleDshHook('agent/pre-step', {
          session: { id: agent.session.id }, userMessageId: commandId, prompt,
        }, { dataDir })
        if (result?.kind === 'context') {
          const text = command.name === 'status'
            ? result.text.replace('/' + DEFAULT_AGENT_LIMIT + ' reserved', '/unlimited reserved')
            : result.text
          return { kind: 'success', text }
        }
        return { kind: 'error', text: result?.reason || 'Stop That Shit 未返回查询结果。' }
      },
    })
  })
}

module.exports = { name: bridge.name, inject: bridge.inject, apply }
module.exports.default = module.exports
