/**
 * RULES CONFIG
 * Guard conditions for each flow transition.
 * Edit this file to change rules — no runtime code changes needed.
 *
 * Each rule:
 *   flowId      — flow id from diagram.js to which the rule applies
 *   label       — short rule name (for UI)
 *   description — description (for the inspector panel)
 *   check(state, context) → boolean
 *       state   — accumulated simulation state (object with any fields)
 *       context — { flow, actors, allFlows } — current flow and lookup
 *
 * If check returns false — the flow is blocked and a warning is shown.
 * If no rule exists for a flow — it always passes.
 */

export const rules = [
  {
    flowId: 'f07',
    label: 'MessageQueue has messages',
    description: 'IntentComposer receives a message from the queue only if at least one flow has already delivered data to MessageQueue.',
    check(state) {
      // Steps f01 or f02 must have been executed
      return state.completedFlows?.some(id => id === 'f01' || id === 'f02');
    },
  },

  {
    flowId: 'f08',
    label: 'IntentComposer has Template + Vars',
    description: 'IntentComposer can pass state only if it has both Template and Vars.',
    check(state) {
      return state.completedFlows?.includes('f07') && state.completedFlows?.includes('f06');
    },
  },

  {
    flowId: 'f09',
    label: 'ViewTreeComposite has ViewNode',
    description: 'ViewTreeComposite can continue only after receiving State{Template, Vars}.',
    check(state) {
      return state.completedFlows?.includes('f08');
    },
  },

  {
    flowId: 'f10',
    label: 'CodeEvalHandler has full State',
    description: 'CodeEvalHandler must receive State with ViewNode before evaluating attributes.',
    check(state) {
      return state.completedFlows?.includes('f09');
    },
  },

  {
    flowId: 'f11',
    label: 'StateManager ready to render',
    description: 'StateManager can pass ViewNode to View only after attributes have been evaluated.',
    check(state) {
      return state.completedFlows?.includes('f10');
    },
  },

  {
    flowId: 'f12',
    label: 'View is rendered',
    description: 'User can tap only after View has been rendered.',
    check(state) {
      return state.completedFlows?.includes('f11');
    },
  },

  {
    flowId: 'f13',
    label: 'StateManager has event context',
    description: 'StateManager enriches the event only when State from the previous render is available.',
    check(state) {
      return state.completedFlows?.includes('f12') && state.completedFlows?.includes('f10');
    },
  },

  {
    flowId: 'f14',
    label: 'IntentComposer has enriched event',
    description: 'IntentComposer publishes the enriched event to the queue only when Vars are available.',
    check(state) {
      return state.completedFlows?.includes('f13') && state.completedFlows?.includes('f06');
    },
  },
];
