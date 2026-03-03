import { compileActions, evaluateConditions } from './store.js';

/**
 * SIMULATION ENGINE
 * Manages simulation state: step-by-step execution, auto-play,
 * rule checking, event publishing for the renderer.
 *
 * This file does NOT contain diagram configuration — only execution logic.
 */

export class Engine {
  /**
   * @param {object} diagram  — from config/diagram.js
   * @param {Array}  rules    — from config/rules.js
   * @param {Array}  handles  — from config/handles.js
   */
  constructor(diagram, rules, handles) {
    this.diagram = diagram;
    this.rules = rules;
    this.handles = handles;

    // Indexes for fast lookup
    this._flowById = Object.fromEntries(diagram.flows.map(f => [f.id, f]));
    this._ruleByFlowId = Object.fromEntries(rules.map(r => [r.flowId, r]));

    // Simulation state
    this.state = this._emptyState();

    // Queue of flows waiting to execute (via autoNext)
    this._queue = [];

    // Saved queues per entry point (persisted between switches)
    this._handleQueues = {};

    // ID of the entry point whose queue is currently active
    this._activeHandleId = null;

    // Auto-play timer
    this._autoTimer = null;
    this.autoSpeed = 900; // ms between steps

    // Engine event listeners
    this._listeners = {};
  }

  // ─── Public API ──────────────────────────────────────────────────────────────

  /** Subscribe to an engine event */
  on(event, fn) {
    if (!this._listeners[event]) this._listeners[event] = [];
    this._listeners[event].push(fn);
    return () => this.off(event, fn);
  }

  off(event, fn) {
    this._listeners[event] = (this._listeners[event] || []).filter(f => f !== fn);
  }

  /** Load entry point queue, execute one step */
  stepHandle(handleId) {
    if (this.isAutoPlaying) this.stopAuto();
    const handle = this.handles.find(h => h.id === handleId);
    if (!handle || handle.startFlowId === null) return;
    this._switchToHandle(handleId, false);
    // If queue is empty (reached end) — automatically restart from beginning
    if (this._queue.length === 0) {
      this._queue = [handle.startFlowId, ...(handle.autoNext || [])];
      this._emit('queue-changed', { queue: [...this._queue], handleId });
    }
    this._executeNext();
  }

  /** Reset entry point queue to start and execute one step */
  stepHandleFromStart(handleId) {
    if (this.isAutoPlaying) this.stopAuto();
    const handle = this.handles.find(h => h.id === handleId);
    if (!handle || handle.startFlowId === null) return;
    this._switchToHandle(handleId, true);
    this._executeNext();
  }

  /** Load entry point queue, start/stop auto-play */
  autoHandle(handleId) {
    const handle = this.handles.find(h => h.id === handleId);
    if (!handle || handle.startFlowId === null) return;
    // Toggle: if auto is already playing for this entry point — pause
    if (this.isAutoPlaying && this._activeHandleId === handleId) {
      this.stopAuto(); return;
    }
    if (this.isAutoPlaying) this.stopAuto();
    this._switchToHandle(handleId, false);
    // If queue is exhausted — restart from beginning
    if (this._queue.length === 0) {
      this._queue = [handle.startFlowId, ...(handle.autoNext || [])];
      this._emit('queue-changed', { queue: [...this._queue], handleId });
    }
    this.startAuto();
  }

  /** @deprecated use stepHandle / autoHandle */
  triggerHandle(handleId) { this.stepHandle(handleId); }

  /**
   * Run the full workflow — all flows from all entry points, sorted by step.
   * Respects guards/rules. Pauses on block with details.
   */
  runAll() {
    if (this.isRunningAll) { this.stopAll(); return; }
    if (this.isAutoPlaying) this.stopAuto();
    // Collect unique flowIds from all entry points, sorted by step
    const allFlowIds = [];
    const seen = new Set();
    const sortedFlows = [...(this.diagram.flows || [])]
      .sort((a, b) => (a.step || 0) - (b.step || 0));
    // For each diagram flow — add it if it appears in at least one handle
    const handleFlowSet = new Set();
    (this.handles || []).forEach(h => {
      if (h.startFlowId) handleFlowSet.add(h.startFlowId);
      (h.autoNext || []).forEach(fid => handleFlowSet.add(fid));
    });
    sortedFlows.forEach(f => {
      if (!seen.has(f.id) && (handleFlowSet.has(f.id) || !handleFlowSet.size)) {
        allFlowIds.push(f.id);
        seen.add(f.id);
      }
    });
    if (!allFlowIds.length) return;
    this._isRunningAll = true;
    this._queue = allFlowIds;
    this._activeHandleId = null;
    this._emit('queue-changed', { queue: [...this._queue], handleId: null });
    this._emit('run-all-started');
    this.startAuto();
  }

  stopAll() {
    this._isRunningAll = false;
    this.stopAuto();
    this._emit('run-all-stopped');
  }

  get isRunningAll() { return !!this._isRunningAll; }

  /** Manual step forward (not tied to an entry point) */
  stepForward() {
    if (this._queue.length === 0) return;
    this._executeNext();
  }

  /** Replay a specific flow (skipping rule check) */
  replayFlow(flowId) {
    this._animateFlow(flowId, true);
  }

  /** Start auto-play */
  startAuto() {
    if (this._autoTimer) return;
    this._autoTimer = setInterval(() => {
      if (this._queue.length === 0) {
        this.stopAuto();
        this._emit('auto-finished');
        return;
      }
      this._executeNext();
    }, this.autoSpeed);
    this._emit('auto-started');
  }

  /** Stop auto-play */
  stopAuto() {
    if (this._autoTimer) {
      clearInterval(this._autoTimer);
      this._autoTimer = null;
    }
    this._emit('auto-stopped');
  }

  get isAutoPlaying() { return !!this._autoTimer; }

  /** Reset everything */
  reset() {
    this.stopAuto();
    this._isRunningAll = false;
    this._queue = [];
    this._handleQueues = {};
    this._activeHandleId = null;
    this.state = this._emptyState();
    this._initDataState();
    this._emit('reset');
    this._emit('state-changed', { state: { ...this.state } });
    this._emit('queue-changed', { queue: [], handleId: null });
    this._emit('data-changed', { dataState: { ...this.dataState } });
  }

  setSpeed(ms) {
    this.autoSpeed = ms;
    if (this._autoTimer) {
      this.stopAuto();
      this.startAuto();
    }
  }

  /**
   * Update data without resetting event listeners.
   * Called when switching to the Run tab.
   */
  updateData(diagram, rules, handles, vars = []) {
    this.diagram = diagram;
    this.rules   = rules;
    this.handles = handles;
    this.vars    = vars;
    this._flowById      = Object.fromEntries((diagram.flows || []).map(f => [f.id, f]));
    this._ruleByFlowId  = Object.fromEntries((rules  || []).map(r => [r.flowId, r]));
    // Reset saved queues when data is updated
    this._handleQueues  = {};
    this._initDataState();
  }

  // ─── Internal ────────────────────────────────────────────────────────────────

  /**
   * Switch to entry point handleId.
   * forceReset=true — start from beginning; false — continue from saved position.
   */
  _switchToHandle(handleId, forceReset) {
    const handle = this.handles.find(h => h.id === handleId);
    if (!handle) return;

    if (this._activeHandleId === handleId && !forceReset) {
      // Same entry point, no reset — queue is already current (don't touch current position)
      return;
    }

    // Save current queue when switching TO A DIFFERENT entry point
    if (this._activeHandleId && this._activeHandleId !== handleId) {
      this._handleQueues[this._activeHandleId] = [...this._queue];
    }

    this._activeHandleId = handleId;

    if (forceReset) {
      this._queue = [handle.startFlowId, ...(handle.autoNext || [])];
      delete this._handleQueues[handleId];
    } else {
      const saved = this._handleQueues[handleId];
      // If there is a saved non-empty queue — restore, otherwise — start from beginning
      if (saved && saved.length > 0) {
        this._queue = [...saved];
      } else {
        this._queue = [handle.startFlowId, ...(handle.autoNext || [])];
      }
      delete this._handleQueues[handleId];
    }

    this._emit('queue-changed', { queue: [...this._queue], handleId });
    this._emit('state-changed', { state: { ...this.state } });
  }

  _emptyState() {
    return {
      completedFlows: [],   // array of completed flow IDs
      activeFlowId: null,
      blockedFlowId: null,
      blockedReason: null,
      data: {},             // state machine runtime data
    };
  }

  /** Initialize dataState from the variables schema */
  _initDataState() {
    const ds = {};
    (this.vars || []).forEach(v => {
      if (!ds[v.owner]) ds[v.owner] = {};
      let val = v.initial;
      // Deserialize if stored as a string
      if (typeof val === 'string' && (v.type === 'array' || v.type === 'object' || v.type === 'number' || v.type === 'boolean')) {
        try { val = JSON.parse(val); } catch (_) {}
      }
      ds[v.owner][v.key] = val !== undefined ? val : _defaultForType(v.type);
    });
    this.dataState = ds;
    this.state = { ...this.state, data: ds };
  }

  _executeNext() {
    if (this._queue.length === 0) return;

    const flowId = this._queue.shift();
    this._emit('queue-changed', { queue: [...this._queue], handleId: this._activeHandleId });

    const flow = this._flowById[flowId];
    if (!flow) {
      console.warn(`[Engine] Unknown flow id: ${flowId}`);
      return;
    }

    // Check rule
    const rule = this._ruleByFlowId[flowId];
    if (rule) {
      let passed = false;
      const evalState = { ...this.state, data: this.dataState };
      try { passed = rule.check(evalState); } catch (e) { passed = false; }
      if (!passed) {
        const conditionResults = evaluateConditions(rule, evalState);
        this.state = {
          ...this.state,
          blockedFlowId: flowId,
          blockedReason: rule.description,
        };
        this.stopAuto();
        this._emit('flow-blocked', { flow, rule, conditionResults });
        return;
      }
    }

    // Clear block
    this.state = {
      ...this.state,
      blockedFlowId: null,
      blockedReason: null,
      activeFlowId: flowId,
    };
    this._emit('state-changed', { state: { ...this.state } });
    this._animateFlow(flowId, false);
  }

  _animateFlow(flowId, skipRuleCheck) {
    const flow = this._flowById[flowId];
    const rule = this._ruleByFlowId[flowId];
    this._emit('flow-started', { flow });

    const duration = this._getAnimDuration();
    setTimeout(() => {
      // Apply rule actions (transform data) if present
      if (rule && rule.applyActions) {
        try {
          const newData = rule.applyActions(this.dataState, flow, this.state.completedFlows || []);
          if (newData) {
            this.dataState = newData;
            this._emit('data-changed', { dataState: { ...this.dataState }, flowId, flow });
          }
        } catch (_) {}
      }

      this.state = {
        ...this.state,
        completedFlows: this.state.completedFlows.includes(flowId)
          ? this.state.completedFlows
          : [...this.state.completedFlows, flowId],
        activeFlowId: this.state.activeFlowId === flowId ? null : this.state.activeFlowId,
        data: this.dataState,
      };
      this._emit('flow-completed', { flow, state: { ...this.state } });
      this._emit('state-changed', { state: { ...this.state } });
    }, duration);
  }

  _getAnimDuration() {
    // Slightly less than autoSpeed so animation has time to complete
    return Math.max(300, this.autoSpeed * 0.75);
  }

  _emit(event, data = {}) {
    (this._listeners[event] || []).forEach(fn => {
      try { fn(data); } catch (e) { console.error(`[Engine] listener error (${event}):`, e); }
    });
  }
}

function _defaultForType(type) {
  switch (type) {
    case 'number':  return 0;
    case 'boolean': return false;
    case 'array':   return [];
    case 'object':  return {};
    default:        return '';
  }
}
