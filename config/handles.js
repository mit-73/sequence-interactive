/**
 * HANDLES CONFIG
 * Entry points — trigger buttons that start simulation chains.
 * Edit this file to change entry points — no runtime code changes needed.
 *
 * Each handle:
 *   id          — unique identifier
 *   label       — button text in UI
 *   icon        — emoji icon for button
 *   description — tooltip
 *   color       — button color (CSS value)
 *
 *   startFlowId — id of the flow (from diagram.js) where execution starts.
 *                 The chain continues automatically via autoNext (see below).
 *
 *   autoNext    — array of flow ids that execute automatically one after another
 *                 after startFlowId. Empty means only one step.
 *
 *   inject(state) → object  — optional: adds/overwrites fields in state
 *                             before the chain starts.
 */

export const handles = [
  {
    id: 'h_native_event',
    label: 'Native Event',
    icon: '📱',
    description: 'Simulates a native event (tap) from the user → MessageQueue → IntentComposer → render.',
    color: '#4f8ef7',
    startFlowId: 'f01',
    autoNext: ['f07', 'f06', 'f08', 'f09', 'f10', 'f11'],
    inject(state) {
      return {
        ...state,
        nativeEvent: { type: 'tap', target: 'button_submit', ts: Date.now() },
      };
    },
  },

  {
    id: 'h_action',
    label: 'Dispatch Action',
    icon: '⚡',
    description: 'ActionManager publishes an action into MessageQueue and receives delivery back.',
    color: '#7c5cbf',
    startFlowId: 'f02',
    autoNext: ['f03'],
    inject(state) {
      return {
        ...state,
        action: { type: 'SUBMIT_FORM', payload: { formId: 'login' } },
      };
    },
  },

  {
    id: 'h_subscribe',
    label: 'Subscribe',
    icon: '🔔',
    description: 'SubscriptionManager subscribes to MessageQueue and receives the first message.',
    color: '#3fb68b',
    startFlowId: 'f04',
    autoNext: ['f05'],
    inject(state) {
      return {
        ...state,
        subscription: { topic: 'ui.updates', subscriberId: 'sub_001' },
      };
    },
  },

  {
    id: 'h_user_tap',
    label: 'User Tap',
    icon: '👆',
    description: 'User tapped an element → onTapAction → StateManager → IntentComposer → MessageQueue.',
    color: '#ff6b6b',
    startFlowId: 'f12',
    autoNext: ['f13', 'f14'],
    inject(state) {
      return {
        ...state,
        userEvent: { type: 'onTapAction', elementId: 'btn_ok', ts: Date.now() },
      };
    },
  },

  {
    id: 'h_full_cycle',
    label: 'Full Cycle',
    icon: '🔄',
    description: 'Full cycle: native event → queue → Intent → render → tap → publish.',
    color: '#f0c040',
    startFlowId: 'f01',
    autoNext: ['f07', 'f06', 'f08', 'f09', 'f10', 'f11', 'f12', 'f13', 'f14'],
    inject(state) {
      return {
        ...state,
        nativeEvent: { type: 'tap', target: 'button_submit', ts: Date.now() },
        userEvent: null,
      };
    },
  },

  {
    id: 'h_reset',
    label: 'Reset',
    icon: '♻️',
    description: 'Reset simulation to initial state.',
    color: '#6c757d',
    startFlowId: null,   // special handle — reset only, does not start a flow
    autoNext: [],
    inject() {
      return {};          // returns empty state
    },
  },
];
