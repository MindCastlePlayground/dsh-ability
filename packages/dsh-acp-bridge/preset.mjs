// Agent presets run outside the profile loader. Keep this entry independent
// so the preset cannot pin the provider and its dependency graph during HMR.
const PROVIDER = 'acp-bridge';

export const name = 'dsh-acp-bridge-preset';

export function apply(ctx, { model = 'aaa' } = {}) {
  const hasSelection = agent => {
    const selection = ctx.get('sessionProjections')?.stateOf(agent.session, 'modelSelection');
    return Boolean(selection?.pending || selection?.lastUsed);
  };
  ctx.on('agent/created', ({agent}) => {
    if (typeof agent.model?.select === 'function' && !hasSelection(agent)) {
      agent.model.select({provider: PROVIDER, model});
    }
  });
  ctx.on('agent/request', async ({agent}, next) => {
    const config = await next();
    if (typeof agent.model?.select === 'function' || hasSelection(agent)) return config;
    const {reasoningEffort: _effort, ...rest} = config;
    return {...rest, provider: PROVIDER, model};
  }, {prepend:true});
}
