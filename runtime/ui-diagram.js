/**
 * UI — Diagram Setup
 * Paste Mermaid text, parse, preview, save to store.
 */

import { parseMermaid } from './parser.js';
import { store }        from './store.js';
import mermaid          from 'mermaid';

// ── Generate entry points and rules from diagram ────────────────────────────────────

const _H_COLORS = ['#4f8ef7','#7c5cbf','#e07b39','#3fb68b','#f0c040','#4cc9f0','#ff6b6b','#a8dadc','#c77dff'];
const _H_ICONS  = ['🎛','🚀','⚡','🔧','📡','🎯','🔑','📦','🖥'];
function _uid2(p) { return `${p}_${Math.random().toString(36).slice(2,8)}`; }

function _generateFromDiagram(diagram) {
  const { actors, flows } = diagram;
  // Group flows by actor-from
  const byActor = {};
  actors.forEach(a => { byActor[a.id] = []; });
  flows.forEach(f => {
    if (!byActor[f.from]) byActor[f.from] = [];
    byActor[f.from].push(f.id);
  });

  const handles = actors
    .filter(a => (byActor[a.id] || []).length > 0)
    .map((a, i) => ({
      id:          _uid2('h'),
      label:       a.label || a.id,
      icon:        _H_ICONS[i % _H_ICONS.length],
      description: '',
      color:       _H_COLORS[i % _H_COLORS.length],
      startFlowId: byActor[a.id][0] || null,
      autoNext:    byActor[a.id].slice(1),
      _actorId:    a.id,
    }));

  const rules = flows.map(f => ({
    id:          _uid2('r'),
    flowId:      f.id,
    label:       f.label || `Step ${f.step}`,
    description: '',
    condition:   { type: 'always', flowIds: [], expr: '' },
  }));

  return { handles, rules };
}

// ── Merge strategy modal dialog ────────────────────────────────────────

function _showMergeDialog(generated) {
  return new Promise(resolve => {
    const { handles: gH, rules: gR } = generated;
    const { handles: eH, rules: eR } = store.getState();

    const newHandlesCnt = gH.filter(h => !eH.some(e => e.label === h.label)).length;
    const newRulesCnt   = gR.filter(r => !eR.some(e => e.flowId === r.flowId)).length;
    const updHandlesCnt = gH.filter(h =>  eH.some(e => e.label === h.label)).length;
    const updRulesCnt   = gR.filter(r =>  eR.some(e => e.flowId === r.flowId)).length;

    const el = document.createElement('div');
    el.className = 'modal-backdrop';
    el.innerHTML = `
      <div class="modal-box">
        <div class="modal-title">🔀 Update entry points and rules?</div>
        <div class="modal-sub">
          From diagram: <b>${gH.length}</b> entry points, <b>${gR.length}</b> rules.<br>
          Already exists: <b>${eH.length}</b> entry points, <b>${eR.length}</b> rules.<br>
          New: +${newHandlesCnt} entry points, +${newRulesCnt} rules.
          Matches: ${updHandlesCnt} entry points, ${updRulesCnt} rules.
        </div>
        <div class="modal-options">
          ${[
            ['nothing',  '🚫 Do nothing',                     'Keep current entry points and rules unchanged'],
            ['add_new',  '➕ Add new only',                       `Add ${newHandlesCnt} entry points and ${newRulesCnt} rules without touching existing ones`],
            ['merge',    '🔄 Add new and update matches',     `Update ${updHandlesCnt} entry points and ${updRulesCnt} rules, add new ones`],
            ['replace',  '♻️ Replace all with new',            'Delete all current entry points and rules, create new ones from the diagram'],
          ].map(([val, label, desc], i) => `
            <label class="modal-option${i === 0 ? ' sel' : ''}">
              <input type="radio" name="merge-mode" value="${val}"${i === 0 ? ' checked' : ''}>
              <div><div class="modal-opt-label">${label}</div><div class="modal-opt-desc">${desc}</div></div>
            </label>
          `).join('')}
        </div>
        <div class="modal-actions">
          <button class="btn-ghost btn-sm" id="modal-cancel">Cancel</button>
          <button class="btn-primary btn-sm" id="modal-ok">Apply</button>
        </div>
      </div>
    `;

    // Highlight selected option
    el.querySelectorAll('.modal-option').forEach(opt => {
      opt.addEventListener('change', () => {
        el.querySelectorAll('.modal-option').forEach(o => o.classList.remove('sel'));
        opt.classList.add('sel');
      });
      opt.querySelector('input').addEventListener('change', () => {
        el.querySelectorAll('.modal-option').forEach(o => o.classList.remove('sel'));
        opt.classList.add('sel');
      });
    });

    el.querySelector('#modal-cancel').addEventListener('click', () => { el.remove(); resolve(null); });
    el.querySelector('#modal-ok').addEventListener('click', () => {
      const mode = el.querySelector('input[name=merge-mode]:checked')?.value || 'nothing';
      el.remove();
      resolve(mode);
    });
    el.addEventListener('click', e => { if (e.target === el) { el.remove(); resolve(null); } });

    document.body.appendChild(el);
  });
}

// ── Applying merge strategy ─────────────────────────────────────────────────────

function _applyMerge(mode, generated) {
  const { handles: gH, rules: gR } = generated;
  const { handles: eH, rules: eR } = store.getState();

  if (mode === 'nothing' || mode === null) return;

  if (mode === 'replace') {
    store.setHandlesAndRules(gH, gR);
    return;
  }

  if (mode === 'add_new') {
    const addH = gH.filter(h => !eH.some(e => e.label === h.label));
    const addR = gR.filter(r => !eR.some(e => e.flowId === r.flowId));
    store.setHandlesAndRules([...eH, ...addH], [...eR, ...addR]);
    return;
  }

  if (mode === 'merge') {
    // Update existing matches: entry points by label, rules by flowId
    const newHandles = eH.map(e => {
      const match = gH.find(h => h.label === e.label);
      return match ? { ...e, icon: match.icon, color: match.color, startFlowId: match.startFlowId, autoNext: match.autoNext } : e;
    });
    const addH = gH.filter(h => !eH.some(e => e.label === h.label));

    const newRules = eR.map(e => {
      const match = gR.find(r => r.flowId === e.flowId);
      return match ? { ...e, label: match.label } : e;
    });
    const addR = gR.filter(r => !eR.some(e => e.flowId === r.flowId));

    store.setHandlesAndRules([...newHandles, ...addH], [...newRules, ...addR]);
    return;
  }
}

let _mmdReady = false;
function _ensureMermaid() {
  if (_mmdReady) return;
  mermaid.initialize({
    startOnLoad:   false,
    securityLevel: 'loose',
    theme:         'dark',
    sequence: { mirrorActors: false, messageMargin: 40, useMaxWidth: false },
  });
  _mmdReady = true;
}

export function mountDiagramSetup(container, onParsed) {
  const { rawMermaid, diagram } = store.getState();

  container.innerHTML = `
    <div class="setup-layout">
      <div class="setup-left">
        <div class="setup-card">
          <div class="setup-card-title">📋 Paste a Mermaid sequence diagram</div>
          <div class="setup-hint">Format: <code>sequenceDiagram</code> + arrows like <code>A->>B: message</code></div>
          <textarea id="mermaid-input" class="mermaid-textarea" spellcheck="false" placeholder="sequenceDiagram
    Alice->>Bob: Hello
    Bob-->>Alice: Reply
    Alice->>Server: Request
    Server-->>Alice: Response">${rawMermaid || ''}</textarea>
          <div class="setup-actions">
            <button id="btn-parse" class="btn-primary">⚡ Parse</button>
            <button id="btn-clear-input" class="btn-ghost">Clear</button>
          </div>
          <div id="parse-errors" class="parse-errors hidden"></div>
        </div>
      </div>
      <div class="setup-right">
        <div class="setup-card" id="preview-card" style="${diagram?.actors?.length ? '' : 'display:none'}">
          <div class="setup-card-title">✅ Parse result</div>
          <div id="preview-content"></div>
          <button id="btn-use" class="btn-primary" style="margin-top:12px">Use this diagram →</button>
        </div>
        <div id="empty-preview" class="empty-state" style="${diagram?.actors?.length ? 'display:none' : ''}">
          <div class="empty-icon">⬡</div>
          <div>Paste a diagram and click Parse</div>
        </div>
      </div>
    </div>
  `;

  const textarea   = container.querySelector('#mermaid-input');
  const btnParse   = container.querySelector('#btn-parse');
  const btnClear   = container.querySelector('#btn-clear-input');
  const errorsEl   = container.querySelector('#parse-errors');
  const previewCard = container.querySelector('#preview-card');
  const previewContent = container.querySelector('#preview-content');
  const emptyPreview = container.querySelector('#empty-preview');
  const btnUse     = container.querySelector('#btn-use');

  // If diagram already exists — allow navigation immediately
  if (diagram?.actors?.length) {
    _renderPreview(previewContent, rawMermaid || '');
    btnUse._parsedResult = diagram;
  }

  // ── Update UI on store import/reset ───────────
  store.subscribe(async () => {
    const s = store.getState();
    // Update textarea if it's not focused (don't interrupt user input)
    if (document.activeElement !== textarea) {
      textarea.value = s.rawMermaid || '';
    }
    // Update preview
    if (s.diagram?.actors?.length) {
      previewCard.style.display = '';
      emptyPreview.style.display = 'none';
      btnUse._parsedResult = s.diagram;
      await _renderPreview(previewContent, s.rawMermaid || '');
    } else {
      previewCard.style.display = 'none';
      emptyPreview.style.display = '';
      btnUse._parsedResult = null;
    }
  });

  btnParse.addEventListener('click', async () => {
    const text = textarea.value.trim();
    if (!text) return;

    btnParse.disabled = true;
    btnParse.textContent = '⏳ Parsing…';

    const result = await parseMermaid(text);

    btnParse.disabled = false;
    btnParse.textContent = '⚡ Parse';

    errorsEl.classList.toggle('hidden', result.errors.length === 0);
    errorsEl.innerHTML = result.errors.map(e => `<div class="error-line">⚠ ${e}</div>`).join('');

    if (result.actors.length > 0) {
      await _renderPreview(previewContent, text);
      previewCard.style.display = '';
      emptyPreview.style.display = 'none';
      // Auto-save
      store.setDiagram(text, { actors: result.actors, flows: result.flows });
      // Mark diagram as new — needed outside
      btnUse._parsedResult = result;
    }
  });

  btnClear.addEventListener('click', () => {
    textarea.value = '';
    errorsEl.classList.add('hidden');
  });

  btnUse.addEventListener('click', async () => {
    const s = store.getState();
    const result = btnUse._parsedResult || s.diagram;
    if (!result) return;

    // Generate entry points and rules from diagram
    const generated = _generateFromDiagram(result);
    const hasExisting = (s.handles && s.handles.length > 0) || (s.rules && s.rules.length > 0);

    if (hasExisting) {
      // Show merge strategy dialog
      const mode = await _showMergeDialog(generated);
      _applyMerge(mode, generated);
    } else {
      // Nothing exists — apply everything immediately
      store.setHandlesAndRules(generated.handles, generated.rules);
    }

    onParsed(result);
  });

  // If diagram already exists — allow navigation immediately (end of mount)
}

async function _renderPreview(container, rawMermaid) {
  if (!rawMermaid) {
    container.innerHTML = '';
    return;
  }
  _ensureMermaid();
  const text = /^\s*sequenceDiagram\b/i.test(rawMermaid)
    ? rawMermaid.trim()
    : ('sequenceDiagram\n' + rawMermaid.trim());
  try {
    const id = 'mmd-prev-' + Date.now();
    const { svg } = await mermaid.render(id, text);
    container.innerHTML = `<div class="mmd-preview-wrap">${svg}</div>`;
  } catch (e) {
    container.innerHTML = `<div class="error-line">⚠ Preview error: ${e.message}</div>`;
  }
}
