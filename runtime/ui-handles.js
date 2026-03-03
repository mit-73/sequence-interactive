/**
 * UI — Handles Editor
 * Create, edit and delete entry points (triggers) via the UI.
 * No code required.
 */

import { store } from './store.js';

const PRESET_ICONS = ['📱','⚡','🔔','👆','🔄','♻️','🚀','🎯','📡','🔥','💡','🧩','🎛','📬','🔐'];
const PRESET_COLORS = [
  '#4f8ef7','#7c5cbf','#e07b39','#3fb68b','#f0c040',
  '#ff6b6b','#4cc9f0','#74c69d','#a8dadc','#c77dff',
];

export function mountHandlesEditor(container) {
  const s0 = store.getState();
  _render(container, s0.handles, s0.diagram || { actors: [], flows: [] });
  store.subscribe(() => {
    const s = store.getState();
    _render(container, s.handles, s.diagram || { actors: [], flows: [] });
  });
}

function _render(container, handles, diagram) {
  const flows = diagram?.flows || [];

  container.innerHTML = `
    <div class="editor-layout">
      <div class="editor-list-col">
        <div class="editor-list-header">
          <span class="editor-list-title">Entry Points (${handles.length})</span>
          <button id="btn-add-handle" class="btn-primary btn-sm">+ Add</button>
        </div>
        <div id="handles-list" class="items-list">
          ${handles.length === 0
            ? '<div class="empty-list">No entry points. Click "+ Add".</div>'
            : handles.map(h => _handleItem(h)).join('')}
        </div>
      </div>
      <div class="editor-form-col">
        <div id="handle-form-area">
          <div class="empty-state">
            <div class="empty-icon">🎛</div>
            <div>Select an entry point to edit<br>or create a new one</div>
          </div>
        </div>
      </div>
    </div>
  `;

  // Add handle
  container.querySelector('#btn-add-handle').addEventListener('click', () => {
    _openForm(container, null, flows);
  });

  // Click on item
  container.querySelectorAll('.item-row').forEach(row => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('.item-delete')) return;
      const id = row.dataset.id;
      const handle = store.getState().handles.find(h => h.id === id);
      if (handle) _openForm(container, handle, flows);
    });
    row.querySelector('.item-delete')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (confirm('Delete entry point?')) store.deleteHandle(row.dataset.id);
    });
  });
}

function _handleItem(h) {
  return `
    <div class="item-row" data-id="${h.id}">
      <span class="item-icon" style="background:${h.color}22;border-color:${h.color}">${h.icon || '🎛'}</span>
      <div class="item-info">
        <div class="item-label">${_esc(h.label || 'Untitled')}</div>
        <div class="item-sub">${h.startFlowId ? `Start: step ${_stepOf(h.startFlowId)} · ${h.autoNext?.length || 0} auto` : 'Reset only'}</div>
      </div>
      <button class="item-delete" title="Delete">✕</button>
    </div>`;
}

function _stepOf(flowId) {
  // flowId like f01, f02 — extract number
  const m = flowId?.match(/(\d+)$/);
  return m ? parseInt(m[1]) : flowId;
}

function _openForm(container, handle, flows) {
  const isNew = !handle;
  const h = handle || {
    id: null, label: '', icon: '🎛', description: '', color: PRESET_COLORS[0],
    startFlowId: flows[0]?.id || null, autoNext: [],
  };

  const flowOptions = flows.map(f =>
    `<option value="${f.id}" ${f.id === h.startFlowId ? 'selected' : ''}>
       Step ${f.step}: ${f.from} → ${f.to}${f.label ? ' · ' + f.label.substring(0,30) : ''}
     </option>`
  ).join('');

  const autoNextOptions = flows.map(f =>
    `<label class="checkbox-row">
       <input type="checkbox" value="${f.id}" ${(h.autoNext||[]).includes(f.id) ? 'checked' : ''}>
       <span>Step ${f.step}: ${f.from} → ${f.to}${f.label ? ' · ' + f.label.substring(0,24) : ''}</span>
     </label>`
  ).join('');

  const iconBtns = PRESET_ICONS.map(ic =>
    `<button class="icon-btn ${ic === h.icon ? 'selected' : ''}" data-icon="${ic}">${ic}</button>`
  ).join('');

  const colorBtns = PRESET_COLORS.map(c =>
    `<button class="color-btn ${c === h.color ? 'selected' : ''}" data-color="${c}" style="background:${c}"></button>`
  ).join('');

  const formArea = container.querySelector('#handle-form-area');
  formArea.innerHTML = `
    <div class="form-card">
      <div class="form-title">${isNew ? '+ New entry point' : 'Edit entry point'}</div>

      <label class="form-label">Name</label>
      <input id="hf-label" class="form-input" value="${_esc(h.label)}" placeholder="Native Event">

      <label class="form-label">Description (tooltip)</label>
      <input id="hf-desc" class="form-input" value="${_esc(h.description)}" placeholder="What this entry point does...">

      <label class="form-label">Icon</label>
      <div class="icon-grid">${iconBtns}</div>
      <input id="hf-icon" class="form-input" value="${h.icon}" placeholder="or type any emoji">

      <label class="form-label">Color</label>
      <div class="color-grid">${colorBtns}</div>
      <input id="hf-color" class="form-input" value="${h.color}" placeholder="#4f8ef7">

      <label class="form-label">Start flow</label>
      <select id="hf-start" class="form-select">
        <option value="">— reset only —</option>
        ${flowOptions}
      </select>

      <label class="form-label">Auto-execute after start</label>
      <div class="checkbox-list">${autoNextOptions}</div>

      <div class="form-actions">
        <button id="hf-save" class="btn-primary">${isNew ? 'Create' : 'Save'}</button>
        <button id="hf-cancel" class="btn-ghost">Cancel</button>
        ${!isNew ? `<button id="hf-delete" class="btn-danger">Delete</button>` : ''}
      </div>
    </div>
  `;

  // Icon picker
  formArea.querySelectorAll('.icon-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      formArea.querySelectorAll('.icon-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      formArea.querySelector('#hf-icon').value = btn.dataset.icon;
    });
  });

  // Color picker
  formArea.querySelectorAll('.color-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      formArea.querySelectorAll('.color-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      formArea.querySelector('#hf-color').value = btn.dataset.color;
    });
  });

  // Save
  formArea.querySelector('#hf-save').addEventListener('click', () => {
    const label  = formArea.querySelector('#hf-label').value.trim();
    if (!label) { alert('Enter entry point name'); return; }

    const autoNext = [...formArea.querySelectorAll('.checkbox-list input:checked')].map(i => i.value);

    const data = {
      label,
      description:  formArea.querySelector('#hf-desc').value.trim(),
      icon:         formArea.querySelector('#hf-icon').value || '🎛',
      color:        formArea.querySelector('#hf-color').value || '#4f8ef7',
      startFlowId:  formArea.querySelector('#hf-start').value || null,
      autoNext,
    };

    if (isNew) {
      store.addHandle(data);
    } else {
      store.updateHandle(h.id, data);
    }

    // Do not close form — store.subscribe will re-render
  });

  formArea.querySelector('#hf-cancel')?.addEventListener('click', () => {
    formArea.innerHTML = `<div class="empty-state"><div class="empty-icon">🎛</div><div>Select an entry point to edit</div></div>`;
  });

  formArea.querySelector('#hf-delete')?.addEventListener('click', () => {
    if (confirm('Delete entry point?')) {
      store.deleteHandle(h.id);
      formArea.innerHTML = `<div class="empty-state"><div class="empty-icon">🎛</div><div>Entry point deleted</div></div>`;
    }
  });
}

function _esc(s) { return (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;'); }
