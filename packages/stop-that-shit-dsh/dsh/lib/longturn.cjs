'use strict';

const { contractContext } = require('../../src/control-format.cjs');
const scopedState = require('../../src/scoped-state.cjs');

const controls = new Set([
  'longturn_clock', 'longturn_checkpoint', 'longturn_wait', 'longturn_watch_file', 'longturn_finish'
]);

function guidance(contract) {
  if (contract.intent === 'stage') {
    return 'Complete the authorized stage and preserve the user’s approval checkpoint.';
  }
  if (['review', 'answer', 'monitor'].includes(contract.mode)) {
    return 'Complete the requested investigation, answer, plan or monitoring within this boundary. A repair is not required for completion.';
  }
  return 'Default to autonomous completion within the requested scope. Continue through necessary implementation, verification and recoverable failures. Do not ask again for work already authorized.';
}

function attach(ctx, dataDir) {
  // Query at use time so activation, unloading and plugin order need no shared state.
  function active(sessionId) {
    if (!sessionId) return false;
    try {
      return ctx.bail?.('longturn/active', sessionId) === true;
    } catch {
      ctx.logger?.warn?.('LongTurn status unavailable. Keeping the normal STS policy.');
      return false;
    }
  }

  ctx.inject(['systemPrompt'], scope => {
    scope.systemPrompt.context({
      name: 'stop-that-shit:longturn', order: 710, required: true, interpolate: false,
      text({ session }) {
        if (!active(session?.id)) return '';
        const state = scopedState.read({ sessionId: session.id }, { dataDir });
        if (state.contract.level === 'off') return '';
        return 'LongTurn scope: ' + guidance(state.contract) + '\n' +
          contractContext(state.contract, state.delegation, 'active', state.directiveWarning, state.storageError);
      },
    });
  });

  return (name, sessionId) => controls.has(name) && active(sessionId);
}

module.exports = { attach };
