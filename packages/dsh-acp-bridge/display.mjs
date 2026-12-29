import { DISPLAY_TOOL } from './turn.mjs';

export function installDisplayTool(ctx, provider) {
  return ctx.tools.register({
    name: DISPLAY_TOOL,
    description: 'Show the result of a tool call made by the ACP agent.',
    parameters: {
      type: 'object',
      properties: { description: { type: 'string' }, kind: { type: 'string' }, toolCallId: { type: 'string' }, input: {} },
    },
    output: {schema: {type: 'object'}, render: (_args, value) => value.content},
    execute() { throw new Error('ACP 工具结果只能由所属 ACP 对话轮次提供。'); },
  }, { when: ({ modelSelection }) => modelSelection.provider === provider });
}
