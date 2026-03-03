/**
 * UI — Variables Editor
 *
 * Manage the state machine variables schema:
 * - Variable list (name, type, owner actor, initial value)
 * - Create/edit form
 *
 * DataVar:
 * { id, key, owner, type, initial, description }
 */

import { store } from './store.js';

const TYPES = ['string', 'number', 'boolean', 'array', 'object'];
const TYPE_ICON = { string: '🔤', number: '🔢', boolean: '☑', array: '📋', object: '📦' };
const TYPE_PLACEHOLDER = {
  string:  'Hello',
  number:  '0',
  boolean: 'false',
  array:   '[]',
  object:  '{}',
};

export function mountVarsEditor(container) {
  if (!container) return;
  _render(container);
  store.subscribe(() => _render(container));
}

function _render(container) {
  const { vars = [], diagram } = store.getState();
  const actors = (diagram?.actors || []).map(a => (typeof a === 'string' ? a : (a.name || a.id || ''))).filter(Boolean);

  container.innerHTML = `
    <div class="editor-layout vars-layout">
      <div class="editor-list-col">
        <div class="editor-list-header">
          <span class="editor-list-title">Variables (${vars.length})</span>
          <button id="btn-add-var" class="btn-primary btn-sm">+ Add</button>
        </div>

        ${actors.length ? `
          <div class="vars-actors-hint">
            <span class="muted" style="font-size:10px">
              Actors: ${actors.map(a => `<b>${_esc(a)}</b>`).join(', ')}, global
            </span>
          </div>` : ''}

        <div id="vars-list" class="items-list">
          ${vars.length === 0
            ? `<div class="empty-list">
                 No variables.<br>
                 Variables are data stored by actors.<br>
                 Rules can read and modify them during simulation.
               </div>`
            : vars.map(v => _varItem(v)).join('')}
        </div>
      </div>
      <div class="editor-form-col">
        <div id="var-form-area">
          <div class="empty-state">
            <div class="empty-icon">📊</div>
            <div>Select a variable or create a new one</div>
          </div>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#btn-add-var').addEventListener('click', () => {
    _openForm(container, null, actors);
  });

  container.querySelectorAll('.item-row').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.item-delete')) return;
      const id  = row.dataset.id;
      const v   = store.getState().vars.find(x => x.id === id);
      if (v) _openForm(container, v, actors);
    });
    row.querySelector('.item-delete')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('Delete variable?')) store.deleteVar(row.dataset.id);
    });
  });
}

function _varItem(v) {
  const icon = TYPE_ICON[v.type] || '📌';
  let initStr = '';
  try { initStr = JSON.stringify(v.initial); } catch (_) { initStr = String(v.initial); }
  return `
    <div class="item-row" data-id="${v.id}">
      <span class="rule-icon-badge" style="font-size:15px">${icon}</span>
      <div class="item-info">
        <div class="item-label">${_esc(v.owner)}<span class="muted">.</span><b>${_esc(v.key)}</b></div>
        <div class="item-sub">${TYPES.includes(v.type) ? v.type : 'string'} &nbsp;·&nbsp; initial: <code>${_esc(initStr.substring(0, 30))}</code></div>
        ${v.description ? `<div class="item-sub muted">${_esc(v.description)}</div>` : ''}
      </div>
      <button class="item-delete" title="Delete">✕</button>
    </div>`;
}

function _openForm(container, varObj, actors) {
  const isNew = !varObj;
  const v = varObj || {
    id: null, key: '', owner: actors[0] || 'global', type: 'string', initial: '', description: '',
  };

  let initStr = '';
  try { initStr = (v.initial !== undefined && v.initial !== '') ? JSON.stringify(v.initial) : ''; } catch (_) { initStr = String(v.initial); }

  // Owners: all actors + global
  const ownerOptions = [...new Set(['global', ...actors])].map(a =>
    `<option value="${_esc(a)}" ${a === v.owner ? 'selected' : ''}>${_esc(a)}</option>`
  ).join('');

  const typeOptions = TYPES.map(t =>
    `<option value="${t}" ${t === v.type ? 'selected' : ''}>${TYPE_ICON[t]} ${t}</option>`
  ).join('');

  const formArea = container.querySelector('#var-form-area');
  formArea.innerHTML = `
    <div class="form-card">
      <div class="form-title">${isNew ? '+ New variable' : 'Edit variable'}</div>

      <label class="form-label">Owner (actor)</label>
      <select id="vf-owner" class="form-select">${ownerOptions}
        <option value="global" ${v.owner === 'global' ? 'selected' : ''}>global</option>
      </select>

      <label class="form-label">Variable name (key)</label>
      <input id="vf-key" class="form-input mono" value="${_esc(v.key)}"
             placeholder="e.g. queue, connected, counter">

      <label class="form-label">Type</label>
      <select id="vf-type" class="form-select">${typeOptions}</select>

      <label class="form-label">Initial value</label>
      <input id="vf-initial" class="form-input mono" value="${_esc(initStr)}"
             placeholder="${_esc(TYPE_PLACEHOLDER[v.type] || '')}">
      <div class="expr-hint" id="vf-initial-hint">
        For <code>array</code>/<code>object</code> — JSON. For <code>boolean</code> — <code>true</code>/<code>false</code>.
      </div>

      <label class="form-label">Description (optional)</label>
      <input id="vf-desc" class="form-input" value="${_esc(v.description || '')}"
             placeholder="What this variable stores">

      <div class="form-actions">
        <button id="vf-save" class="btn-primary">${isNew ? 'Create' : 'Save'}</button>
        <button id="vf-cancel" class="btn-ghost">Cancel</button>
        ${!isNew ? `<button id="vf-delete" class="btn-danger">Delete</button>` : ''}
      </div>
    </div>
  `;

  // Update placeholder when type changes
  const typeSelect = formArea.querySelector('#vf-type');
  const initInput  = formArea.querySelector('#vf-initial');
  typeSelect.addEventListener('change', () => {
    initInput.placeholder = TYPE_PLACEHOLDER[typeSelect.value] || '';
  });

  // Save
  formArea.querySelector('#vf-save').addEventListener('click', () => {
    const key   = formArea.querySelector('#vf-key').value.trim();
    const owner = formArea.querySelector('#vf-owner').value.trim() || 'global';
    const type  = formArea.querySelector('#vf-type').value;
    const initRaw = formArea.querySelector('#vf-initial').value.trim();
    const desc  = formArea.querySelector('#vf-desc').value.trim();

    if (!key) { alert('Enter variable name'); return; }
    if (!/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key)) {
      alert('Variable name must be a valid JS identifier');
      return;
    }

    let initial;
    if (initRaw === '') {
      initial = _defaultInitial(type);
    } else {
      if (type === 'number') {
        initial = Number(initRaw);
        if (isNaN(initial)) { alert('Initial value is not a valid number'); return; }
      } else if (type === 'boolean') {
        initial = initRaw === 'true';
      } else if (type === 'array' || type === 'object') {
        try { initial = JSON.parse(initRaw); }
        catch (_) { alert('Initial value is not valid JSON'); return; }
      } else {
        initial = initRaw; // string
      }
    }

    const data = { key, owner, type, initial, description: desc };
    if (isNew) {
      store.addVar(data);
    } else {
      store.updateVar(v.id, data);
    }
  });

  formArea.querySelector('#vf-cancel')?.addEventListener('click', () => {
    formArea.innerHTML = `<div class="empty-state"><div class="empty-icon">📊</div><div>Select a variable or create a new one</div></div>`;
  });

  formArea.querySelector('#vf-delete')?.addEventListener('click', () => {
    if (confirm('Delete variable?')) {
      store.deleteVar(v.id);
      formArea.innerHTML = `<div class="empty-state"><div class="empty-icon">📊</div><div>Variable deleted</div></div>`;
    }
  });
}

function _defaultInitial(type) {
  switch (type) {
    case 'number':  return 0;
    case 'boolean': return false;
    case 'array':   return [];
    case 'object':  return {};
    default:        return '';
  }
}

function _esc(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
}
