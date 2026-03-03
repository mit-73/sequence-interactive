/**
 * APP CONTROLLER — tab navigation, module connector.
 */
import { store, compileRule, compileActions } from './store.js';
import { Engine }             from './engine.js';
import { Renderer }           from './renderer.js';
import { mountDiagramSetup }  from './ui-diagram.js';
import { mountHandlesEditor } from './ui-handles.js';
import { mountRulesEditor }   from './ui-rules.js';
import { mountDataTab }       from './ui-data.js';
import { mountVarsEditor }    from './ui-vars.js';
import mermaid                from 'mermaid';

// ── Loader helpers ──────────────────────────────────────────────────────────
const loaderEl  = document.getElementById('app-loader');
const loaderSts = document.getElementById('loader-status');
const appEl     = document.getElementById('app');

function _loaderStatus(msg) {
  if (loaderSts) loaderSts.textContent = msg;
}

function _hideLoader() {
  if (!loaderEl) return;
  loaderEl.classList.add('fade-out');
  appEl?.classList.add('ready');
  setTimeout(() => loaderEl.classList.add('hidden'), 380);
}

function _loaderError(msg) {
  if (!loaderEl) return;
  loaderEl.classList.add('loader-error');
  if (loaderSts) loaderSts.innerHTML = msg;
  // Retry button
  const btn = document.createElement('button');
  btn.className = 'loader-retry';
  btn.textContent = '↺ Reload';
  btn.onclick = () => location.reload();
  loaderEl.querySelector('.loader-card')?.appendChild(btn);
}

// Guard: block store.subscribe reactions until init is done
let _appReady = false;

// ── DOM refs ────────────────────────────────────────────────────────────────
const tabs        = document.querySelectorAll('.tab-btn');
const panels      = document.querySelectorAll('.tab-panel');
const containerEl = document.getElementById('diagram-container');
const inspEl      = document.getElementById('inspector-panel');
const handlesBar = document.getElementById('sim-handles-bar');
const stateEl    = document.getElementById('state-display');
const speedSlider = document.getElementById('speed-slider');
const speedLabel  = document.getElementById('speed-label');
const nodiagHint  = document.getElementById('no-diagram-hint');

const engine   = new Engine({ actors:[], flows:[] }, [], []);
const renderer = new Renderer(containerEl, inspEl, engine);

// ── Zoom controls ────────────────────────────────────────────────────────────
document.getElementById('zoom-out')?.addEventListener('click', () => renderer.zoomOut());
document.getElementById('zoom-in')?.addEventListener('click',  () => renderer.zoomIn());
document.getElementById('zoom-fit')?.addEventListener('click', () => renderer.zoomFit());
document.getElementById('zoom-reset')?.addEventListener('click', () => renderer.zoomReset());

// ── Tab navigation ──────────────────────────────────────────────────────────

function switchTab(id) {
  tabs.forEach(t => t.classList.toggle('active', t.dataset.tab === id));
  panels.forEach(p => p.classList.toggle('active', p.id === 'tab-' + id));
  if (id === 'run') _refreshSimulation();
}
tabs.forEach(t => t.addEventListener('click', () => switchTab(t.dataset.tab)));

// ── Simulation tab ──────────────────────────────────────────────────────────

async function _refreshSimulation() {
  if (!_appReady) return;   // don't run until app is ready
  const { diagram, handles, rules, rawMermaid, vars } = store.getState();
  if (!diagram || !diagram.actors || !diagram.actors.length) {
    if (nodiagHint) nodiagHint.style.display = '';
    engine.reset();
    _buildHandlesBar([]);
    return;
  }
  if (nodiagHint) nodiagHint.style.display = 'none';

  const varsArr = vars || [];
  const compiledRules = (rules || []).map(r => ({
    ...r,
    check:        compileRule(r),
    applyActions: compileActions(r, varsArr),
  }));
  engine.updateData(diagram, compiledRules, handles || [], varsArr);
  engine.reset();
  await renderer.mount(diagram, rules || [], rawMermaid || '', vars || []);
  _buildHandlesBar(handles || []);
}

// Reactively refresh Run tab on any store change (including import)
store.subscribe(() => _refreshSimulation());

// ── Async init ──────────────────────────────────────────────────────────────
async function _init() {
  try {
    // 1. Warm up mermaid — load CDN module and initialize before first render
    _loaderStatus('Loading mermaid…');
    mermaid.initialize({
      startOnLoad:   false,
      securityLevel: 'loose',
      theme:         'dark',
      sequence: {
        mirrorActors:  false,
        messageMargin: 40,
        useMaxWidth:   false,
      },
    });
    // Test render to verify the module is working
    await mermaid.render('__warmup__', 'sequenceDiagram\nA->>B: ok').catch(() => {});
    document.getElementById('__warmup__')?.remove();
    document.querySelector('[id="d__warmup__"]')?.remove();

    // 2. Mount UI panels (synchronously)
    _loaderStatus('Initializing UI…');
    mountDiagramSetup(
      document.getElementById('tab-diagram'),
      () => switchTab('handles')
    );
    mountHandlesEditor(document.getElementById('tab-handles'));
    mountRulesEditor(document.getElementById('tab-rules'));
    mountVarsEditor(document.getElementById('tab-vars'));
    mountDataTab(document.getElementById('tab-json'));

    // 3. Allow store reactions and start simulation
    _appReady = true;
    _loaderStatus('Restoring state…');
    const { diagram } = store.getState();
    await _refreshSimulation();

    // 4. Navigate to the appropriate tab
    switchTab(diagram && diagram.actors && diagram.actors.length ? 'run' : 'diagram');

    _hideLoader();
  } catch (err) {
    console.error('[init]', err);
    _loaderError('Load error.<br><span style="font-size:10px;opacity:.6">' + (err?.message || err) + '</span>');
  }
}

_init();

function _buildHandlesBar(handles) {
  if (!handlesBar) return;
  handlesBar.innerHTML = '';
  if (!handles.length) {
    handlesBar.innerHTML = '<span class="handles-empty muted">No entry points — add them on the Entry Points tab</span>';
    return;
  }
  // Reset button
  const rb = document.createElement('button');
  rb.className = 'handle-btn handle-btn-reset';
  rb.style.setProperty('--handle-color', '#6c757d');
  rb.title = 'Reset simulation';
  rb.innerHTML = '<span class="handle-icon">♻️</span><span class="handle-label">Reset</span>';
  rb.addEventListener('click', () => engine.reset());
  handlesBar.appendChild(rb);

  // Entry point cards
  handles.forEach(h => {
    const card = document.createElement('div');
    card.className = 'handle-card';
    card.dataset.handleId = h.id;
    card.innerHTML =
      '<div class="handle-card-header" style="--handle-color:' + (h.color || '#888') + '">' +
        '<span class="handle-icon">' + (h.icon || '🎛') + '</span>' +
        '<span class="handle-card-label">' + _escHTML(h.label || '') + '</span>' +
        '<div class="handle-card-btns">' +
          '<button class="ctrl-btn handle-step-btn" title="Continue from current position">⏭ Step</button>' +
          '<button class="ctrl-btn handle-start-btn" title="Step from beginning">⏮ Restart</button>' +
          '<button class="ctrl-btn handle-auto-btn" title="Auto-play">▶ Auto</button>' +
        '</div>' +
      '</div>' +
      '<div class="handle-queue-wrap hidden"></div>';
    card.querySelector('.handle-step-btn').addEventListener('click',  () => engine.stepHandle(h.id));
    card.querySelector('.handle-start-btn').addEventListener('click', () => engine.stepHandleFromStart(h.id));
    card.querySelector('.handle-auto-btn').addEventListener('click',  () => engine.autoHandle(h.id));
    handlesBar.appendChild(card);
  });
}

// ── Simulation controls ─────────────────────────────────────────────────────

speedSlider && speedSlider.addEventListener('input', () => {
  const ms = Number(speedSlider.value);
  engine.setSpeed(ms);
  if (speedLabel) speedLabel.textContent = (ms / 1000).toFixed(1) + 's';
});
if (speedSlider) engine.setSpeed(Number(speedSlider.value));

// ── Engine events ───────────────────────────────────────────────────────────

engine.on('auto-started', () => {
  const hid = engine._activeHandleId;
  if (handlesBar) {
    handlesBar.querySelectorAll('.handle-step-btn, .handle-start-btn').forEach(b => { b.disabled = true; });
    if (hid) {
      const card = handlesBar.querySelector('[data-handle-id="' + hid + '"]');
      if (card) card.querySelector('.handle-auto-btn').textContent = '⏸ Pause';
    }
  }
});

function _restoreHandleBtns() {
  if (!handlesBar) return;
  handlesBar.querySelectorAll('.handle-step-btn, .handle-start-btn').forEach(b => { b.disabled = false; });
  handlesBar.querySelectorAll('.handle-auto-btn').forEach(b => { b.textContent = '▶ Auto'; });
}

engine.on('auto-stopped',  _restoreHandleBtns);
engine.on('auto-finished', _restoreHandleBtns);
engine.on('queue-changed', ({ queue, handleId }) => {
  _updateHandleQueue(handleId, queue);
  // Highlight active card
  if (handlesBar) {
    handlesBar.querySelectorAll('.handle-card').forEach(c => {
      c.classList.toggle('is-active', c.dataset.handleId === handleId && queue && queue.length > 0);
    });
  }
});
engine.on('state-changed', ({ state }) => _updateState(state));
engine.on('data-changed',  ({ dataState }) => _updateDataPanel(dataState));
engine.on('reset', () => {
  _updateHandleQueue(null, []);
  _updateState({});
  _restoreHandleBtns();
  if (handlesBar) handlesBar.querySelectorAll('.handle-card').forEach(c => c.classList.remove('is-active'));
  _updateDataPanel(engine.dataState);
});

function _updateHandleQueue(handleId, queue) {
  if (!handlesBar) return;
  // Clear queue from all cards
  handlesBar.querySelectorAll('.handle-queue-wrap').forEach(el => {
    el.classList.add('hidden');
    el.innerHTML = '';
  });
  if (!handleId || !queue || !queue.length) return;
  const card = handlesBar.querySelector('[data-handle-id="' + handleId + '"]');
  if (!card) return;
  const qEl = card.querySelector('.handle-queue-wrap');
  const flows = (store.getState().diagram && store.getState().diagram.flows) || [];
  const fm = {};
  flows.forEach(f => { fm[f.id] = f; });
  qEl.innerHTML = queue.map((fid, i) => {
    const f = fm[fid];
    const lbl = f ? f.step + '. ' + (f.label || fid).substring(0, 28) : fid;
    return '<span class="queue-item ' + (i === 0 ? 'next' : '') + '">' + _escHTML(lbl) + '</span>';
  }).join('');
  qEl.classList.remove('hidden');
}

function _updateState(state) {
  if (!stateEl) return;
  const diagram = store.getState().diagram || {};
  const flows = diagram.flows || [];
  const total = flows.length;
  const done  = (state && state.completedFlows) ? state.completedFlows.length : 0;
  const pct   = total ? (done / total * 100) : 0;
  let blocked = '';
  if (state && state.blockedFlowId) {
    const bf = flows.find(f => f.id === state.blockedFlowId);
    blocked = '<div class="state-blocked">\u26D4 Blocked at step <b>' + (bf ? bf.step : '?') + '</b>'
            + '<div class="state-blocked-reason">' + _escHTML(state.blockedReason || '') + '</div></div>';
  }
  stateEl.innerHTML = '<div class="state-progress"><div class="progress-bar"><div class="progress-fill" style="width:' + pct + '%"></div></div><span class="progress-label">' + done + ' / ' + total + '</span></div>' + blocked;
}

function _escHTML(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/** Update live data panel on the Run tab */
function _updateDataPanel(dataState) {
  const panel = document.getElementById('run-data-panel');
  if (!panel) return;
  const vars = store.getState().vars || [];
  if (!vars.length) {
    panel.innerHTML = '<div class="inspector-hint">No variables.<br>Add them on the Variables tab.</div>';
    return;
  }
  // Group by owner
  const byOwner = {};
  vars.forEach(v => {
    if (!byOwner[v.owner]) byOwner[v.owner] = [];
    byOwner[v.owner].push(v);
  });
  panel.innerHTML = Object.entries(byOwner).map(([owner, ownVars]) => {
    const rows = ownVars.map(v => {
      const ns  = (dataState && dataState[owner]) || {};
      const val = ns[v.key];
      let display = '';
      try { display = JSON.stringify(val); } catch (_) { display = String(val); }
      return `<div class="data-var-row">
        <span class="data-var-key">${_escHTML(v.key)}</span>
        <span class="data-var-val" data-varid="${v.id}">${_escHTML(display)}</span>
      </div>`;
    }).join('');
    return `<div class="data-owner-block">
      <div class="data-owner-title">${_escHTML(owner)}</div>
      <div class="data-owner-vars">${rows}</div>
    </div>`;
  }).join('');
}


// ── Init ────────────────────────────────────────────────────────────────────

// Run All button
const runAllBtn = document.getElementById('btn-run-all');
if (runAllBtn) {
  runAllBtn.addEventListener('click', () => {
    if (engine.isRunningAll) {
      engine.stopAll();
    } else {
      engine.runAll();
    }
  });
  engine.on('run-all-started', () => {
    runAllBtn.textContent = '⏹ Stop';
    runAllBtn.classList.add('running');
  });
  const _stopRunAll = () => {
    runAllBtn.textContent = '▶ Run All';
    runAllBtn.classList.remove('running');
  };
  engine.on('run-all-stopped', _stopRunAll);
  engine.on('auto-finished',   _stopRunAll);
  engine.on('reset',           _stopRunAll);
}

// ── Bottom Drawer UI ─────────────────────────────────────────────────────────
const drawer      = document.getElementById('run-bottom-drawer');
const drawerResize = document.getElementById('drawer-resize-handle');
const drawerToggle = document.getElementById('drawer-toggle');
const drawerTabs   = drawer ? drawer.querySelectorAll('.drawer-tab') : [];

// Collapse toggle
if (drawerToggle && drawer) {
  drawerToggle.addEventListener('click', () => {
    drawer.classList.toggle('collapsed');
    drawerToggle.textContent = drawer.classList.contains('collapsed') ? '▲' : '▼';
  });
}

// Tab switching
drawerTabs.forEach(tab => {
  tab.addEventListener('click', () => {
    const panel = tab.dataset.panel;
    drawerTabs.forEach(t => t.classList.toggle('active', t === tab));
    if (drawer) {
      drawer.querySelector('#drawer-inspector')?.classList.toggle('hidden', panel !== 'inspector');
      drawer.querySelector('#drawer-data')?.classList.toggle('hidden', panel !== 'data');
      if (panel === 'data') _updateDataPanel(engine.dataState);
    }
  });
});

// Resize by drag
if (drawerResize && drawer) {
  let _startY = 0;
  let _startH = 0;
  const onMove = (e) => {
    const dy = _startY - (e.clientY || e.touches?.[0]?.clientY || _startY);
    const newH = Math.min(Math.max(_startH + dy, 40), window.innerHeight * 0.6);
    drawer.style.height = newH + 'px';
    if (newH > 42 && drawer.classList.contains('collapsed')) {
      drawer.classList.remove('collapsed');
      drawerToggle.textContent = '▼';
    }
  };
  const onUp = () => {
    drawerResize.classList.remove('dragging');
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('mouseup', onUp);
  };
  drawerResize.addEventListener('mousedown', (e) => {
    _startY = e.clientY;
    _startH = drawer.offsetHeight;
    drawerResize.classList.add('dragging');
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    e.preventDefault();
  });
}

