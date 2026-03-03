/**
 * STORE — application state management + localStorage persistence.
 *
 * Data schema:
 * {
 *   rawMermaid: string,          // pasted mermaid text
 *   diagram: { actors, flows },  // parsed diagram
 *   handles: Handle[],           // user-defined entry points
 *   rules:   Rule[],             // declarative rules
 *   vars:    DataVar[],          // state machine variables
 * }
 *
 * Variable (DataVar):
 * {
 *   id:          string,
 *   key:         string,    // variable name within owner-namespace
 *   owner:       string,    // actor name or 'global'
 *   type:        'number' | 'string' | 'boolean' | 'array' | 'object',
 *   initial:     any,       // initial value (JSON-serializable)
 *   description: string,
 * }
 *
 * Rule (declarative):
 * {
 *   id:          string,
 *   flowId:      string,
 *   label:       string,
 *   description: string,
 *   condition: {
 *     type:      'always' | 'requires_any' | 'requires_all' | 'custom_expr' | 'data_expr',
 *     flowIds:   string[],   // for requires_any / requires_all
 *     expr:      string,     // for custom_expr — variables: completed, state
 *     dataExpr:  string,     // for data_expr   — variables: data, completed, state
 *   },
 *   actions: RuleAction[],  // data transformations on flow execution
 * }
 *
 * Rule action (RuleAction):
 * {
 *   id:    string,
 *   type:  'set' | 'push' | 'pop' | 'increment' | 'decrement' | 'expr',
 *   varId: string,   // variable id (from vars)
 *   value: any,      // for 'set' / 'push'
 *   expr:  string,   // for 'expr' — JS expression, available: data, flow, completed
 * }
 *
 * Entry point (Handle):
 * {
 *   id:          string,
 *   label:       string,
 *   icon:        string,
 *   description: string,
 *   color:       string,
 *   startFlowId: string | null,
 *   autoNext:    string[],
 * }
 */

const LS_KEY = 'seq_interactive_v2';

function _defaultState() {
  return {
    rawMermaid: '',
    diagram:    { actors: [], flows: [] },
    handles:    [],
    rules:      [],
    vars:       [],
  };
}

let _state = _load();
const _listeners = new Set();

function _load() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) return { ..._defaultState(), ...JSON.parse(raw) };
  } catch (_) {}
  return _defaultState();
}

function _save() {
  try { localStorage.setItem(LS_KEY, JSON.stringify(_state)); } catch (_) {}
}

function _notify() {
  _listeners.forEach(fn => { try { fn({ ..._state }); } catch (_) {} });
}

// ── Public API ──────────────────────────────────────────────────────────────

export const store = {
  /** Subscribe to changes */
  subscribe(fn) {
    _listeners.add(fn);
    return () => _listeners.delete(fn);
  },

  /** Get current state (snapshot) */
  getState() { return { ..._state }; },

  /** Save parsed diagram */
  setDiagram(rawMermaid, diagram) {
    _state = { ..._state, rawMermaid, diagram };
    _save(); _notify();
  },

  // ── Handles ──────────────────────────────────────────────────────────────

  addHandle(handle) {
    const item = { ...handle, id: handle.id || _uid('h') };
    _state = { ..._state, handles: [..._state.handles, item] };
    _save(); _notify();
    return item;
  },

  updateHandle(id, patch) {
    _state = {
      ..._state,
      handles: _state.handles.map(h => h.id === id ? { ...h, ...patch } : h),
    };
    _save(); _notify();
  },

  deleteHandle(id) {
    _state = { ..._state, handles: _state.handles.filter(h => h.id !== id) };
    _save(); _notify();
  },

  reorderHandles(ids) {
    const map = Object.fromEntries(_state.handles.map(h => [h.id, h]));
    _state = { ..._state, handles: ids.map(id => map[id]).filter(Boolean) };
    _save(); _notify();
  },

  // ── Rules ────────────────────────────────────────────────────────────────

  addRule(rule) {
    const item = { ...rule, id: rule.id || _uid('r') };
    _state = { ..._state, rules: [..._state.rules, item] };
    _save(); _notify();
    return item;
  },

  updateRule(id, patch) {
    _state = {
      ..._state,
      rules: _state.rules.map(r => r.id === id ? { ...r, ...patch } : r),
    };
    _save(); _notify();
  },

  deleteRule(id) {
    _state = { ..._state, rules: _state.rules.filter(r => r.id !== id) };
    _save(); _notify();
  },

  /** Full replacement of entry points */
  setHandles(handles) {
    _state = { ..._state, handles: [...handles] };
    _save(); _notify();
  },

  /** Full replacement of rules */
  setRules(rules) {
    _state = { ..._state, rules: [...rules] };
    _save(); _notify();
  },

  /** Atomic replacement of both entry points and rules (no double notify) */
  setHandlesAndRules(handles, rules) {
    _state = { ..._state, handles: [...handles], rules: [...rules] };
    _save(); _notify();
  },

  // ── Vars ─────────────────────────────────────────────────────────────────

  addVar(v) {
    const item = { ...v, id: v.id || _uid('v') };
    _state = { ..._state, vars: [...(_state.vars || []), item] };
    _save(); _notify();
    return item;
  },

  updateVar(id, patch) {
    _state = {
      ..._state,
      vars: (_state.vars || []).map(v => v.id === id ? { ...v, ...patch } : v),
    };
    _save(); _notify();
  },

  deleteVar(id) {
    _state = { ..._state, vars: (_state.vars || []).filter(v => v.id !== id) };
    _save(); _notify();
  },

  setVars(vars) {
    _state = { ..._state, vars: [...vars] };
    _save(); _notify();
  },

  /** Full reset */
  reset() {
    _state = _defaultState();
    _save(); _notify();
  },

  /** Export full state to plain object (for JSON) */
  exportState() {
    const { rawMermaid, diagram, handles, rules, vars } = _state;
    return { rawMermaid, diagram, handles, rules, vars: vars || [] };
  },

  /**
   * Import state from plain object.
   * If obj === null/undefined — full reset.
   */
  importState(obj) {
    if (!obj) {
      _state = _defaultState();
    } else {
      _state = {
        rawMermaid: obj.rawMermaid || '',
        diagram:    obj.diagram   || { actors: [], flows: [] },
        handles:    Array.isArray(obj.handles) ? obj.handles : [],
        rules:      Array.isArray(obj.rules)   ? obj.rules   : [],
        vars:       Array.isArray(obj.vars)    ? obj.vars    : [],
      };
    }
    _save(); _notify();
  },
};

function _uid(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Compiles a declarative rule into a check(state) → boolean function.
 * Used by the engine during simulation.
 */
export function compileRule(rule) {
  // Support both new conditions[] and legacy condition{}
  const conditions = (rule.conditions && rule.conditions.length)
    ? rule.conditions
    : (rule.condition && rule.condition.type && rule.condition.type !== 'always')
      ? [rule.condition]
      : [];

  if (!conditions.length) return () => true;

  const fns = conditions.map(_compileOneCondition).filter(Boolean);
  if (!fns.length) return () => true;
  // All conditions are ANDed
  return (state) => fns.every(fn => fn(state));
}

function _compileOneCondition(condition) {
  if (!condition) return null;
  switch (condition.type) {
    case 'always':
      return () => true;

    case 'requires_any':
      return (state) =>
        (condition.flowIds || []).some(fid => state.completedFlows?.includes(fid));

    case 'requires_all':
      return (state) =>
        (condition.flowIds || []).every(fid => state.completedFlows?.includes(fid));

    case 'custom_expr':
      try {
        // eslint-disable-next-line no-new-func
        const fn = new Function('completed', 'state', `return !!(${condition.expr})`);
        return (state) => {
          try { return fn(state.completedFlows || [], state); } catch (_) { return false; }
        };
      } catch (_) { return () => false; }

    case 'data_expr':
      try {
        // eslint-disable-next-line no-new-func
        const fn = new Function('data', 'completed', 'state',
          `return !!(${condition.dataExpr || condition.expr || 'true'})`);
        return (state) => {
          try { return fn(state.data || {}, state.completedFlows || [], state); } catch (_) { return false; }
        };
      } catch (_) { return () => false; }

    default:
      return () => true;
  }
}

/**
 * Compiles rule actions into an apply(dataState, flow) → newDataState function.
 * Used by the engine to transform data when a flow is executed.
 *
 * @param {Rule}      rule — rule with an actions[] field
 * @param {DataVar[]} vars — variable schema (for lookup by varId)
 */
export function compileActions(rule, vars = []) {
  const actions = rule.actions || [];
  if (!actions.length) return null;

  const compiled = actions.map(action => {
    const varDef = vars.find(v => v.id === action.varId);
    if (!varDef && action.type !== 'expr') return null;

    switch (action.type) {
      case 'set':
        return (data) => {
          const ns = data[varDef.owner] || {};
          return { ...data, [varDef.owner]: { ...ns, [varDef.key]: _parseVal(action.value, varDef.type) } };
        };
      case 'push':
        return (data) => {
          const ns = data[varDef.owner] || {};
          const arr = Array.isArray(ns[varDef.key]) ? ns[varDef.key] : [];
          return { ...data, [varDef.owner]: { ...ns, [varDef.key]: [...arr, _parseVal(action.value, 'any')] } };
        };
      case 'pop':
        return (data) => {
          const ns = data[varDef.owner] || {};
          const arr = Array.isArray(ns[varDef.key]) ? ns[varDef.key] : [];
          return { ...data, [varDef.owner]: { ...ns, [varDef.key]: arr.slice(0, -1) } };
        };
      case 'increment':
        return (data) => {
          const ns = data[varDef.owner] || {};
          const n = Number(ns[varDef.key] || 0) + (Number(action.value) || 1);
          return { ...data, [varDef.owner]: { ...ns, [varDef.key]: n } };
        };
      case 'decrement':
        return (data) => {
          const ns = data[varDef.owner] || {};
          const n = Number(ns[varDef.key] || 0) - (Number(action.value) || 1);
          return { ...data, [varDef.owner]: { ...ns, [varDef.key]: n } };
        };
      case 'expr':
        try {
          // eslint-disable-next-line no-new-func
          const fn = new Function('data', 'flow', 'completed', `${action.expr}; return data;`);
          return (data, flow, completed) => {
            try {
              // deep-clone for safe mutation inside expr
              const clone = JSON.parse(JSON.stringify(data));
              return fn(clone, flow, completed) || clone;
            } catch (_) { return data; }
          };
        } catch (_) { return null; }
      default:
        return null;
    }
  }).filter(Boolean);

  return (dataState, flow, completedFlows) => {
    let d = { ...dataState };
    compiled.forEach(fn => { d = fn(d, flow, completedFlows) || d; });
    return d;
  };
}

function _parseVal(value, type) {
  if (type === 'number')  return Number(value);
  if (type === 'boolean') return value === 'true' || value === true;
  if (type === 'array') {
    try { return JSON.parse(value); } catch (_) { return []; }
  }
  if (type === 'object') {
    try { return JSON.parse(value); } catch (_) { return {}; }
  }
  return value; // string / any
}

/**
 * Evaluates each rule condition individually and returns detailed results.
 * @returns {Array<{ type, passed, label, detail, expr }>}
 */
export function evaluateConditions(rule, state) {
  const conditions = (rule.conditions && rule.conditions.length)
    ? rule.conditions
    : (rule.condition && rule.condition.type && rule.condition.type !== 'always')
      ? [rule.condition]
      : [];

  if (!conditions.length) {
    return [{ type: 'always', passed: true, label: 'Always', detail: 'No conditions — flow always passes' }];
  }

  return conditions.map(cond => {
    if (!cond || cond.type === 'always') {
      return { type: 'always', passed: true, label: 'Always', detail: 'No restrictions' };
    }

    if (cond.type === 'requires_any' || cond.type === 'requires_all') {
      const flowIds   = cond.flowIds || [];
      const completed = state.completedFlows || [];
      const results   = flowIds.map(fid => ({ fid, done: completed.includes(fid) }));
      const passed    = cond.type === 'requires_any'
        ? results.some(r => r.done)
        : results.every(r => r.done);
      const label = cond.type === 'requires_any' ? 'Any of' : 'All';
      const detail = results.map(r => `${r.done ? '✓' : '✗'} ${r.fid}`).join(', ');
      return { type: cond.type, passed, label, detail, flowIds: results };
    }

    if (cond.type === 'custom_expr') {
      const expr = cond.expr || '';
      let passed = false; let err = null;
      try {
        // eslint-disable-next-line no-new-func
        const fn = new Function('completed', 'state', `return !!(${expr})`);
        passed = fn(state.completedFlows || [], state);
      } catch (e) { err = e.message; }
      return { type: 'custom_expr', passed, label: 'JS expression', detail: err ? `Error: ${err}` : (passed ? 'true' : 'false'), expr };
    }

    if (cond.type === 'data_expr') {
      const expr = cond.dataExpr || cond.expr || '';
      let passed = false; let err = null; let dataSnap = {};
      try {
        dataSnap = state.data || {};
        // eslint-disable-next-line no-new-func
        const fn = new Function('data', 'completed', 'state', `return !!(${expr})`);
        passed = fn(dataSnap, state.completedFlows || [], state);
      } catch (e) { err = e.message; }
      return { type: 'data_expr', passed, label: 'Data', detail: err ? `Error: ${err}` : (passed ? 'true' : 'false'), expr, dataSnap };
    }

    return { type: cond.type || '?', passed: true, label: '?', detail: '' };
  });
}
