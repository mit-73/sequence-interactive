/**
 * DIAGRAM CONFIG
 * Description of participants (actors) and data flows.
 * Edit this file to change the diagram schema — no runtime code changes needed.
 *
 * Arrow types:
 *   "sync"  — solid arrow (-->)
 *   "async" — dashed arrow (--)
 *   "both"  — bidirectional (↔)
 */

export const diagram = {
  /**
   * Schema participants.
   * Order determines columns from left to right.
   */
  actors: [
    { id: 'NativeEventManager',     label: 'NativeEvent\nManager',     color: '#4f8ef7' },
    { id: 'ActionManager',          label: 'Action\nManager',          color: '#7c5cbf' },
    { id: 'MessageQueue',           label: 'Message\nQueue',           color: '#e07b39' },
    { id: 'SubscriptionManager',    label: 'Subscription\nManager',    color: '#3fb68b' },
    { id: 'VariableStore',          label: 'Variable\nStore',          color: '#d9534f' },
    { id: 'IntentComposer',         label: 'IntentComposer\n(Actor)',   color: '#f0c040' },
    { id: 'ViewTreeComposite',      label: 'ViewTree\nComposite',      color: '#4cc9f0' },
    { id: 'CodeEvalHandler',        label: 'CodeEval\nHandler',        color: '#74c69d' },
    { id: 'StateManager',           label: 'StateManager\n(Reducer)',   color: '#ff6b6b' },
    { id: 'View',                   label: 'View',                      color: '#a8dadc' },
  ],

  /**
   * Data flows between participants.
   * Each flow is one "step" of the simulation.
   *
   * Fields:
   *   id       — unique flow identifier
   *   step     — step number (for visualization and rules)
   *   from     — source actor id
   *   to       — target actor id
   *   label    — arrow label (data / event)
   *   type     — "sync" | "async" | "both"
   *   group    — (optional) logical group/phase
   *   description — description for the inspector panel
   */
  flows: [
    {
      id: 'f01', step: 1,
      from: 'NativeEventManager', to: 'MessageQueue',
      label: 'NativeEvent',
      type: 'sync',
      group: 'input',
      description: 'A native event (tap, swipe, etc.) is placed into the queue.',
    },
    {
      id: 'f02', step: 2,
      from: 'ActionManager', to: 'MessageQueue',
      label: 'Action',
      type: 'sync',
      group: 'input',
      description: 'Action Manager publishes an action into the message queue.',
    },
    {
      id: 'f03', step: 3,
      from: 'MessageQueue', to: 'ActionManager',
      label: 'Message',
      type: 'async',
      group: 'delivery',
      description: 'MessageQueue delivers the message back to ActionManager.',
    },
    {
      id: 'f04', step: 4,
      from: 'SubscriptionManager', to: 'MessageQueue',
      label: 'Subscribe',
      type: 'sync',
      group: 'input',
      description: 'SubscriptionManager subscribes to the queue.',
    },
    {
      id: 'f05', step: 5,
      from: 'MessageQueue', to: 'SubscriptionManager',
      label: 'Message',
      type: 'async',
      group: 'delivery',
      description: 'MessageQueue delivers the message to the subscriber.',
    },
    {
      id: 'f06', step: 6,
      from: 'VariableStore', to: 'IntentComposer',
      label: 'Vars',
      type: 'both',
      group: 'compose',
      description: 'VariableStore synchronizes variables with IntentComposer.',
    },
    {
      id: 'f07', step: 7,
      from: 'MessageQueue', to: 'IntentComposer',
      label: 'Message',
      type: 'async',
      group: 'compose',
      description: 'MessageQueue delivers the message to IntentComposer.',
    },
    {
      id: 'f08', step: 8,
      from: 'IntentComposer', to: 'ViewTreeComposite',
      label: 'State{Template, Vars}',
      type: 'sync',
      group: 'compose',
      description: 'IntentComposer assembles state (template + variables) and forwards it to the tree.',
    },
    {
      id: 'f09', step: 9,
      from: 'ViewTreeComposite', to: 'CodeEvalHandler',
      label: 'State{Template, Vars, ViewNode}',
      type: 'sync',
      group: 'eval',
      description: 'ViewTreeComposite adds a tree node and forwards it to the code handler.',
    },
    {
      id: 'f10', step: 10,
      from: 'CodeEvalHandler', to: 'StateManager',
      label: 'State{Template, Vars, ViewNode(+Attrs)}',
      type: 'sync',
      group: 'eval',
      description: 'CodeEvalHandler evaluates attributes and passes the full state to the reducer.',
    },
    {
      id: 'f11', step: 11,
      from: 'StateManager', to: 'View',
      label: 'ViewNode',
      type: 'sync',
      group: 'render',
      description: 'StateManager passes the ready node to View for rendering.',
    },
    {
      id: 'f12', step: 12,
      from: 'View', to: 'StateManager',
      label: 'Event: onTapAction',
      type: 'sync',
      group: 'event',
      description: 'User pressed a button — View notifies StateManager.',
    },
    {
      id: 'f13', step: 13,
      from: 'StateManager', to: 'IntentComposer',
      label: 'Event: onTapAction | State{Template, ViewNode(+Attrs)}',
      type: 'sync',
      group: 'event',
      description: 'StateManager enriches the event with context and passes it to IntentComposer.',
    },
    {
      id: 'f14', step: 14,
      from: 'IntentComposer', to: 'MessageQueue',
      label: 'Event: onTapAction | State{Template, ViewNode(+Attrs), +Vars}',
      type: 'sync',
      group: 'event',
      description: 'IntentComposer adds variables and publishes the enriched event to the queue.',
    },
  ],
};
