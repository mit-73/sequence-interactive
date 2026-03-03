/**
 * MAIN — application entry point.
 * Initializes Engine, Renderer, builds UI panels.
 * Does not contain diagram configuration.
 */

import { diagram } from '../config/diagram.js';
import { rules }   from '../config/rules.js';
import { handles } from '../config/handles.js';
import { Engine }  from './engine.js';
import { Renderer } from './renderer.js';

// ── DOM elements ────────────────────────────────────────────────────────────

const svgEl        = document.getElementById('diagram-svg');
const inspectorEl  = document.getElementById('inspector-panel');
const handlesPanel = document.getElementById('handles-panel');
const controlBar   = document.getElementById('control-bar');
const speedSlider  = document.getElementById('speed-slider');
const speedLabel   = document.getElementById('speed-label');
const queueDisplay = document.getElementById('queue-display');
const stateDisplay = document.getElementById('state-display');
const autoBtn      = document.getElementById('btn-auto');
const stepBtn      = document.getElementById('btn-step');

// ── Init Engine ─────────────────────────────────────────────────────────────

const engine = new Engine(diagram, rules, handles);
const renderer = new Renderer(svgEl, inspectorEl, diagram, rules, engine);

renderer._clearInspector?.();
renderer.mount();

// ── Handles panel ───────────────────────────────────────────────────────────

for (const handle of handles) {
  const btn = document.createElement('button');
  btn.className = 'handle-btn';
  btn.style.setProperty('--handle-color', handle.color);
  btn.title = handle.description;
  btn.innerHTML = `<span class="handle-icon">${handle.icon}</span>
                   <span class="handle-label">${handle.label}</span>`;
  btn.addEventListener('click', () => {
    engine.triggerHandle(handle.id);
  });
  handlesPanel.appendChild(btn);
}

// ── Control bar ─────────────────────────────────────────────────────────────

stepBtn.addEventListener('click', () => {
  engine.stepForward();
});

autoBtn.addEventListener('click', () => {
  if (engine.isAutoPlaying) {
    engine.stopAuto();
  } else {
    const hasQueue = engine._queue.length > 0;
    if (!hasQueue) {
      // If queue is empty — trigger Full Cycle
      engine.triggerHandle('h_full_cycle');
    } else {
      engine.startAuto();
    }
  }
});

speedSlider.addEventListener('input', () => {
  const ms = Number(speedSlider.value);
  engine.setSpeed(ms);
  speedLabel.textContent = `${(ms / 1000).toFixed(1)}s`;
});

engine.setSpeed(Number(speedSlider.value));
speedLabel.textContent = `${(Number(speedSlider.value) / 1000).toFixed(1)}s`;

// ── Engine events → UI update ────────────────────────────────────────────────

engine.on('auto-started', () => {
  autoBtn.textContent = '⏸ Pause';
  autoBtn.classList.add('active');
  stepBtn.disabled = true;
});

engine.on('auto-stopped', () => {
  autoBtn.textContent = '▶ Auto';
  autoBtn.classList.remove('active');
  stepBtn.disabled = false;
});

engine.on('auto-finished', () => {
  autoBtn.textContent = '▶ Auto';
  autoBtn.classList.remove('active');
  stepBtn.disabled = false;
});

engine.on('queue-changed', ({ queue }) => {
  _updateQueueDisplay(queue);
});

engine.on('state-changed', ({ state }) => {
  _updateStateDisplay(state);
});

engine.on('reset', () => {
  _updateQueueDisplay([]);
  _updateStateDisplay({});
});

engine.on('flow-blocked', ({ flow, rule }) => {
  stepBtn.classList.add('warn');
  setTimeout(() => stepBtn.classList.remove('warn'), 1600);
});

// ── Queue display ────────────────────────────────────────────────────────────

function _updateQueueDisplay(queue) {
  if (!queueDisplay) return;
  if (queue.length === 0) {
    queueDisplay.innerHTML = '<span class="muted">Queue empty</span>';
    return;
  }
  const flowById = Object.fromEntries(diagram.flows.map(f => [f.id, f]));
  queueDisplay.innerHTML = queue.map((fid, i) => {
    const f = flowById[fid];
    const label = f ? `${f.step}. ${(f.label || fid).substring(0, 28)}` : fid;
    return `<span class="queue-item ${i === 0 ? 'next' : ''}">${label}</span>`;
  }).join('');
}

// ── State display ────────────────────────────────────────────────────────────

function _updateStateDisplay(state) {
  if (!stateDisplay) return;
  const completed = state.completedFlows?.length ?? 0;
  const total = diagram.flows.length;

  // Collect only "user" data (exclude internal engine fields)
  const serviceKeys = new Set(['completedFlows', 'activeFlowId', 'blockedFlowId', 'blockedReason']);
  const userData = Object.fromEntries(
    Object.entries(state).filter(([k]) => !serviceKeys.has(k))
  );

  const hasUserData = Object.keys(userData).length > 0;

  stateDisplay.innerHTML = `
    <div class="state-progress">
      <div class="progress-bar">
        <div class="progress-fill" style="width:${(completed/total)*100}%"></div>
      </div>
      <span class="progress-label">${completed} / ${total} steps</span>
    </div>
    ${state.blockedFlowId ? `
      <div class="state-blocked">
        ⛔ Blocked at step <b>${diagram.flows.find(f => f.id === state.blockedFlowId)?.step ?? '?'}</b>
        <div class="state-blocked-reason">${state.blockedReason || ''}</div>
      </div>` : ''}
    ${hasUserData ? `
      <div class="state-data">
        <pre>${JSON.stringify(userData, null, 2)}</pre>
      </div>` : '<div class="muted" style="font-size:11px;padding:4px 0;">Data will appear after triggering an entry point</div>'}
  `;
}

// ── Init ─────────────────────────────────────────────────────────────────────

_updateQueueDisplay([]);
_updateStateDisplay({});
