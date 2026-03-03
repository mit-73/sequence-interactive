/**
 * UI — Rules Editor (Extended)
 *
 * Condition types:
 *   always       — flow always passes
 *   requires_any — at least one of the selected flows is completed
 *   requires_all — all selected flows are completed
 *   data_expr    — JS expression on data (data.owner.key ...)
 *   custom_expr  — arbitrary JS expression (completed, state)
 *
 * Actions (data transformations on flow execution):
 *   set, push, pop, increment, decrement, expr
 */

import { store } from './store.js';

const ACTION_TYPES = [
  { val: 'set',       lbl: '= Set value' },
  { val: 'push',      lbl: '▶ Push to array' },
  { val: 'pop',       lbl: '◄ Remove from array (pop)' },
  { val: 'increment', lbl: '+ Increment' },
  { val: 'decrement', lbl: '− Decrement' },
  { val: 'expr',      lbl: '🔧 JS expression (free code)' },
];

export function mountRulesEditor(container) {
  const s0 = store.getState();
  _render(container, s0.rules, s0.diagram || { actors: [], flows: [] }, s0.vars || []);
  store.subscribe(() => {
    const s = store.getState();
    _render(container, s.rules, s.diagram || { actors: [], flows: [] }, s.vars || []);
  });
}

function _render(container, rules, diagram, vars) {
  const flows = diagram?.flows || [];

  container.innerHTML = `
    <div class="editor-layout">
      <div class="editor-list-col">
        <div class="editor-list-header">
          <span class="editor-list-title">Rules (${rules.length})</span>
          <button id="btn-add-rule" class="btn-primary btn-sm">+ Add</button>
        </div>
        <div id="rules-list" class="items-list">
          ${rules.length === 0
            ? '<div class="empty-list">No rules. Without rules all flows always pass. Rules can conditionally block flows and transform data.</div>'
            : rules.map(r => _ruleItem(r, flows)).join('')}
        </div>
      </div>
      <div class="editor-form-col">
        <div id="rule-form-area">
          <div class="empty-state">
            <div class="empty-icon">⚑</div>
            <div>Select a rule to edit<br>or create a new one</div>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-add-rule').addEventListener('click', () => {
    _openForm(container, null, flows, vars);
  });

  container.querySelectorAll('.item-row').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.item-delete')) return;
      const id = row.dataset.id;
      const rule = store.getState().rules.find(r => r.id === id);
      if (rule) _openForm(container, rule, flows, vars);
    });
    row.querySelector('.item-delete')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('Delete rule?')) store.deleteRule(row.dataset.id);
    });
  });
}

function _ruleItem(r, flows) {
  const flow = flows.find(f => f.id === r.flowId);
  const condLabel = _condLabel(r, flows);
  const actCount  = (r.actions || []).length;
  return `
    <div class="item-row" data-id="${r.id}">
      <span class="rule-icon-badge">⚑</span>
      <div class="item-info">
        <div class="item-label">${_esc(r.label || 'Rule')}</div>
        <div class="item-sub">
          ${flow ? `Step ${flow.step}: ${flow.from} → ${flow.to}` : r.flowId}
        </div>
        <div class="item-cond">${condLabel}</div>
        ${actCount ? `<div class="item-sub" style="color:var(--blue)">⚡ ${actCount} action${actCount !== 1 ? 's' : ''}</div>` : ''}
      </div>
      <button class="item-delete" title="Delete">✕</button>
    </div>`;
}

/** Normalizes rule conditions: supports both conditions[] and legacy condition{} */
function _getRuleConditions(r) {
  if (r.conditions && r.conditions.length) return r.conditions;
  if (r.condition && r.condition.type && r.condition.type !== 'always') return [r.condition];
  return [];
}

function _condLabel(r, flows) {
  const conditions = _getRuleConditions(r);
  if (!conditions.length) return '<span class="cond-tag always">Always</span>';
  return conditions.map(cond => {
    if (!cond || cond.type === 'always')
      return '<span class="cond-tag always">Always</span>';
    if (cond.type === 'requires_any') {
      const names = (cond.flowIds||[]).map(id => { const f = flows.find(fl => fl.id === id); return f ? `Step ${f.step}` : id; });
      return `<span class="cond-tag any">Any: ${names.join(', ')}</span>`;
    }
    if (cond.type === 'requires_all') {
      const names = (cond.flowIds||[]).map(id => { const f = flows.find(fl => fl.id === id); return f ? `Step ${f.step}` : id; });
      return `<span class="cond-tag all">All: ${names.join(', ')}</span>`;
    }
    if (cond.type === 'custom_expr')
      return `<span class="cond-tag custom">expr: ${_esc((cond.expr||'').substring(0,30))}</span>`;
    if (cond.type === 'data_expr')
      return `<span class="cond-tag custom" style="background:rgba(79,142,247,0.12);color:var(--blue)">data: ${_esc((cond.dataExpr||'').substring(0,30))}</span>`;
    return '';
  }).join('<span style="color:var(--muted);font-size:9px;margin:0 3px">AND</span>');
}

function _openForm(container, rule, flows, vars) {
  const isNew = !rule;
  const r = rule || {
    id: null, flowId: flows[0]?.id || '', label: '', description: '',
    conditions: [],
    actions: [],
  };

  // Backward compat: if old format — convert
  const initConditions = _getRuleConditions(r).map(c => ({ ...c, flowIds: [...(c.flowIds||[])] }));
  const actions = (r.actions || []).map(a => ({ ...a }));

  const flowOptions = flows.map(f =>
    `<option value="${f.id}" ${f.id === r.flowId ? 'selected' : ''}>
       Step ${f.step}: ${f.from} → ${f.to}${f.label ? ' · ' + f.label.substring(0,30) : ''}
     </option>`
  ).join('');

  const formArea = container.querySelector('#rule-form-area');
  formArea.innerHTML = `
    <div class="form-card">
      <div class="form-title">${isNew ? '+ New rule' : 'Edit rule'}</div>

      <label class="form-label">Applies to flow</label>
      <select id="rf-flow" class="form-select">${flowOptions}</select>

      <label class="form-label">Rule name</label>
      <input id="rf-label" class="form-input" value="${_esc(r.label)}" placeholder="e.g. Queue has messages">

      <label class="form-label">Description (shown when blocked)</label>
      <textarea id="rf-desc" class="form-input" rows="2" placeholder="What needs to be done to unblock this flow...">${_esc(r.description)}</textarea>

      <div style="margin-top:16px;border-top:1px solid var(--border);padding-top:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
          <label class="form-label" style="margin:0">🔒 Conditions (guard) — all joined by AND</label>
          <button id="rf-add-cond" class="btn-primary btn-sm">+ Condition</button>
        </div>
        <div class="expr-hint" style="margin-bottom:8px">Without conditions the flow always passes. Multiple conditions = all must be true.</div>
        <div id="rf-cond-list" class="actions-list"></div>
      </div>

      <div style="margin-top:16px;border-top:1px solid var(--border);padding-top:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
          <label class="form-label" style="margin:0">⚡ Actions on execution</label>
          <button id="rf-add-action" class="btn-primary btn-sm">+ Action</button>
        </div>
        <div class="expr-hint" style="margin-bottom:8px">Change variables when the flow is successfully executed.</div>
        <div id="rf-actions-list" class="actions-list"></div>
      </div>

      <div class="form-actions" style="margin-top:20px">
        <button id="rf-save" class="btn-primary">${isNew ? 'Create' : 'Save'}</button>
        <button id="rf-cancel" class="btn-ghost">Cancel</button>
        ${!isNew ? `<button id="rf-delete" class="btn-danger">Delete</button>` : ''}
      </div>
    </div>
  `;

  let editingConditions = initConditions;
  let editingActions    = actions;

  _renderConditions(formArea.querySelector('#rf-cond-list'), editingConditions, flows, vars);
  _renderActions(formArea.querySelector('#rf-actions-list'), editingActions, vars);

  formArea.querySelector('#rf-add-cond').addEventListener('click', () => {
    editingConditions.push({ id: _uid('c'), type: 'always', flowIds: [], expr: '', dataExpr: '' });
    _renderConditions(formArea.querySelector('#rf-cond-list'), editingConditions, flows, vars);
  });

  formArea.querySelector('#rf-add-action').addEventListener('click', () => {
    editingActions.push({ id: _uid('a'), type: 'set', varId: vars[0]?.id || '', value: '', expr: '' });
    _renderActions(formArea.querySelector('#rf-actions-list'), editingActions, vars);
  });

  formArea.querySelector('#rf-save').addEventListener('click', () => {
    const label = formArea.querySelector('#rf-label').value.trim();
    if (!label) { alert('Enter rule name'); return; }

    // Validate conditions
    for (const cond of editingConditions) {
      if ((cond.type === 'requires_any' || cond.type === 'requires_all') && !(cond.flowIds||[]).length) {
        alert('Please specify dependent steps for condition "' + cond.type + '"'); return;
      }
      if (cond.type === 'custom_expr' && !cond.expr?.trim()) { alert('Enter a JS expression for the condition'); return; }
      if (cond.type === 'data_expr' && !cond.dataExpr?.trim()) { alert('Enter a data expression for the condition'); return; }
    }

    const data = {
      flowId:      formArea.querySelector('#rf-flow').value,
      label,
      description: formArea.querySelector('#rf-desc').value.trim(),
      conditions:  editingConditions,
      actions:     editingActions,
    };

    if (isNew) { store.addRule(data);          }
    else       { store.updateRule(r.id, data); }
  });

  formArea.querySelector('#rf-cancel')?.addEventListener('click', () => {
    formArea.innerHTML = `<div class="empty-state"><div class="empty-icon">⚑</div><div>Select a rule to edit</div></div>`;
  });

  formArea.querySelector('#rf-delete')?.addEventListener('click', () => {
    if (confirm('Delete rule?')) {
      store.deleteRule(r.id);
      formArea.innerHTML = `<div class="empty-state"><div class="empty-icon">⚑</div><div>Rule deleted</div></div>`;
    }
  });
}

const COND_TYPES = [
  { val: 'always',       lbl: '✅ Always — no restrictions' },
  { val: 'requires_any', lbl: '◐ Any of — at least one step is completed' },
  { val: 'requires_all', lbl: '⬛ All — all dependent steps are completed' },
  { val: 'data_expr',    lbl: '📊 Data — condition on variables (data.X.y ...)' },
  { val: 'custom_expr',  lbl: '🔧 Expression — arbitrary JS (completed, state)' },
];

function _renderConditions(container, conditions, flows, vars) {
  if (!conditions.length) {
    container.innerHTML = `<div class="empty-list" style="font-size:10.5px;padding:8px 0">
      No conditions — flow always executes. Click "+ Condition" to add a restriction.
    </div>`;
    return;
  }

  const varHints = vars.map(v => `<code>${_esc(v.owner)}.${_esc(v.key)}</code>`).join(', ') || 'no variables';

  container.innerHTML = conditions.map((cond, i) => {
    const typeOpts = COND_TYPES.map(t =>
      `<option value="${t.val}" ${cond.type === t.val ? 'selected' : ''}>${t.lbl}</option>`
    ).join('');
    const showDeps = cond.type === 'requires_any' || cond.type === 'requires_all';
    const showExpr = cond.type === 'custom_expr';
    const showData = cond.type === 'data_expr';
    const flowCbs  = flows.map(f =>
      `<label class="checkbox-row">
         <input type="checkbox" value="${f.id}" ${(cond.flowIds||[]).includes(f.id) ? 'checked' : ''}>
         <span>Step ${f.step}: ${f.from} → ${f.to}${f.label ? ' · ' + f.label.substring(0,24) : ''}</span>
       </label>`
    ).join('');

    return `
      <div class="action-row cond-row" data-idx="${i}">
        <div class="action-row-header">
          ${i > 0 ? `<span style="font-size:9px;color:var(--muted);flex-shrink:0;padding-right:2px">AND</span>` : ''}
          <select class="form-select cond-type" style="flex:1">${typeOpts}</select>
          <button class="item-delete cond-remove" title="Remove condition">✕</button>
        </div>
        <div class="cond-deps-block ${showDeps ? '' : 'hidden'}" style="margin-top:6px">
          <label class="form-label" style="margin:0 0 4px">Dependent steps</label>
          <div class="checkbox-list" style="max-height:130px">${flowCbs}</div>
        </div>
        <div class="cond-expr-block ${showExpr ? '' : 'hidden'}" style="margin-top:6px">
          <label class="form-label" style="margin:0 0 3px">JS expression</label>
          <div class="expr-hint"><code>completed</code> — array of completed step IDs, <code>state</code></div>
          <textarea class="form-input mono cond-expr" rows="2"
            placeholder="completed.includes('f01')">${_esc(cond.expr||'')}</textarea>
        </div>
        <div class="cond-data-block ${showData ? '' : 'hidden'}" style="margin-top:6px">
          <label class="form-label" style="margin:0 0 3px">Data expression</label>
          <div class="expr-hint"><code>data</code> = <code>{ owner: { key: val } }</code> · ${varHints}</div>
          <textarea class="form-input mono cond-data-expr" rows="2"
            placeholder="data.Broker.queue.length > 0">${_esc(cond.dataExpr||'')}</textarea>
        </div>
      </div>`;
  }).join('');

  container.querySelectorAll('.cond-row').forEach(row => {
    const idx = Number(row.dataset.idx);

    row.querySelector('.cond-remove').addEventListener('click', () => {
      conditions.splice(idx, 1);
      _renderConditions(container, conditions, flows, vars);
    });

    row.querySelector('.cond-type').addEventListener('change', (e) => {
      conditions[idx] = { ...conditions[idx], type: e.target.value };
      _renderConditions(container, conditions, flows, vars);
    });

    row.querySelectorAll('.cond-deps-block input[type=checkbox]').forEach(cb => {
      cb.addEventListener('change', () => {
        conditions[idx].flowIds = [...row.querySelectorAll('.cond-deps-block input:checked')].map(i => i.value);
      });
    });

    row.querySelector('.cond-expr')?.addEventListener('input', (e) => {
      conditions[idx].expr = e.target.value;
    });

    row.querySelector('.cond-data-expr')?.addEventListener('input', (e) => {
      conditions[idx].dataExpr = e.target.value;
    });
  });
}

function _renderActions(container, actions, vars) {
  if (!actions.length) {
    container.innerHTML = `<div class="empty-list" style="font-size:10.5px;padding:8px 0">No actions — flows pass without changing data</div>`;
    return;
  }

  const varOptions = (selectedId) =>
    vars.map(v => `<option value="${v.id}" ${v.id === selectedId ? 'selected' : ''}>${_esc(v.owner)}.${_esc(v.key)} (${v.type})</option>`).join('');

  container.innerHTML = actions.map((a, i) => {
    const needsValue = ['set','push','increment','decrement'].includes(a.type);
    const needsExpr  = a.type === 'expr';
    const noVar      = a.type === 'expr';
    const valStr = (a.value !== undefined && a.value !== null)
      ? (typeof a.value === 'object' ? JSON.stringify(a.value) : String(a.value))
      : '';
    return `
      <div class="action-row" data-idx="${i}">
        <div class="action-row-header">
          <span class="action-num">${i + 1}</span>
          ${noVar ? '' : `
            <select class="form-select action-var" style="flex:1;min-width:0">
              <option value="">— variable —</option>
              ${varOptions(a.varId)}
            </select>
          `}
          <select class="form-select action-type" style="width:190px">
            ${ACTION_TYPES.map(t => `<option value="${t.val}" ${t.val === a.type ? 'selected' : ''}>${t.lbl}</option>`).join('')}
          </select>
          <button class="item-delete action-remove" title="Remove action">✕</button>
        </div>
        <div class="action-value-row ${needsValue ? '' : 'hidden'}">
          <label class="form-label" style="margin:4px 0 3px">Value</label>
          <input class="form-input mono action-value"
                 placeholder="${a.type === 'increment' || a.type === 'decrement' ? '1' : 'value'}"
                 value="${_esc(valStr)}" />
        </div>
        <div class="action-expr-row ${needsExpr ? '' : 'hidden'}">
          <label class="form-label" style="margin:4px 0 3px">JS code (data, flow, completed)</label>
          <div class="expr-hint">Mutate via <code>data.Owner.key = ...</code> or <code>data.Owner.arr.push(...)</code></div>
          <textarea class="form-input mono action-expr" rows="3"
                    placeholder="data.Broker.queue.push(flow.label)">${_esc(a.expr||'')}</textarea>
        </div>
      </div>`;
  }).join('');

  container.querySelectorAll('.action-row').forEach(row => {
    const idx = Number(row.dataset.idx);

    row.querySelector('.action-remove').addEventListener('click', () => {
      actions.splice(idx, 1);
      _renderActions(container, actions, vars);
    });

    row.querySelector('.action-type').addEventListener('change', (e) => {
      actions[idx].type = e.target.value;
      _renderActions(container, actions, vars);
    });

    row.querySelector('.action-var')?.addEventListener('change', (e) => {
      actions[idx].varId = e.target.value;
    });

    row.querySelector('.action-value')?.addEventListener('input', (e) => {
      actions[idx].value = e.target.value;
    });

    row.querySelector('.action-expr')?.addEventListener('input', (e) => {
      actions[idx].expr = e.target.value;
    });
  });
}

function _uid(p) { return `${p}_${Math.random().toString(36).slice(2, 8)}`; }

function _esc(s) {
  return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
}
