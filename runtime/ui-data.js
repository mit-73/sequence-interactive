/**
 * UI — Export / Import
 * A single text field with JSON state (diagram + entry points + rules).
 * Copy to save, paste to restore.
 * Empty field + "Apply" = full reset.
 */

import { store } from './store.js';

export function mountDataTab(container) {
  _render(container);

  // Update field when store changes (if tab is active)
  store.subscribe(() => {
    const ta = container.querySelector('#data-textarea');
    if (ta && document.activeElement !== ta) {
      ta.value = _serialize();
    }
  });
}

function _render(container) {
  container.innerHTML = `
    <div class="data-layout">
      <div class="data-card">
        <div class="data-card-title">⇅ Export / Import</div>
        <p class="data-hint">
          This stores everything: diagram, entry points, rules.<br>
          <b>Export:</b> copy the field contents.<br>
          <b>Import:</b> paste previously copied data and click "Apply".<br>
          <b>Reset:</b> clear the field and click "Apply".
        </p>
        <div class="data-actions">
          <button id="btn-data-copy" class="btn-primary">📋 Copy</button>
          <button id="btn-data-apply" class="btn-primary">✅ Apply</button>
          <button id="btn-data-clear" class="btn-ghost">🗑 Clear</button>
        </div>
        <div id="data-status" class="data-status hidden"></div>
        <textarea id="data-textarea" class="data-textarea" spellcheck="false"
          placeholder="JSON data will appear here&#10;or paste previously exported data"></textarea>
      </div>
    </div>
  `;

  const ta      = container.querySelector('#data-textarea');
  const status  = container.querySelector('#data-status');
  const btnCopy  = container.querySelector('#btn-data-copy');
  const btnApply = container.querySelector('#btn-data-apply');
  const btnClear = container.querySelector('#btn-data-clear');

  // Fill with current state
  ta.value = _serialize();

  function _showStatus(msg, isError) {
    status.textContent = msg;
    status.className = 'data-status ' + (isError ? 'data-status-error' : 'data-status-ok');
    clearTimeout(status._timer);
    status._timer = setTimeout(() => { status.className = 'data-status hidden'; }, 3000);
  }

  btnCopy.addEventListener('click', () => {
    ta.value = _serialize();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(ta.value)
        .then(() => _showStatus('✓ Copied to clipboard'))
        .catch(() => { ta.select(); _showStatus('Select text and copy manually'); });
    } else {
      ta.select();
      _showStatus('Select and copy manually (Ctrl+C / ⌘C)');
    }
  });

  btnClear.addEventListener('click', () => {
    ta.value = '';
    _showStatus('Field cleared. Click "Apply" to reset all data.');
  });

  btnApply.addEventListener('click', () => {
    const raw = ta.value.trim();
    if (!raw) {
      if (!confirm('Clear everything — diagram, entry points and rules?')) return;
      store.importState(null);
      ta.value = '';
      _showStatus('✓ Data reset');
      return;
    }
    try {
      const obj = JSON.parse(raw);
      store.importState(obj);
      _showStatus('✓ Data applied');
    } catch (e) {
      _showStatus('✗ Error: ' + e.message, true);
    }
  });
}

function _serialize() {
  const data = store.exportState();
  if (!data.rawMermaid && !data.handles.length && !data.rules.length) return '';
  return JSON.stringify(data, null, 2);
}
