/**
 * DIAGRAM RENDERER  (mermaid-based, v3)
 * - Renders via mermaid.render()
 * - Patches SVG for visible arrowheads
 * - Overlay rects + glow filter for step highlighting
 * - Zoom: zoomIn / zoomOut / zoomFit / zoomReset
 */

import mermaid from 'mermaid';
import { evaluateConditions } from './store.js';

function _esc(s) {
  return String(s == null ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
}

let _mmdReady = false;
function _ensureMermaid() {
  if (_mmdReady) return;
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
  _mmdReady = true;
}

export class Renderer {
  constructor(container, inspector, engine) {
    this.container  = container;
    this.inspector  = inspector;
    this.engine     = engine;

    this.diagram    = { actors: [], flows: [] };
    this.rules      = [];
    this._vars         = [];
    this._ruleByFlowId = {};
    this._actorById    = {};

    this._overlayRects = [];
    this._overlayLines = [];
    this._msgLines     = [];
    this._svgEl        = null;
    this._currentState = {};
    this._selectedFlowId = null;

    this._scale = 1;
    this._natW  = 0;
    this._natH  = 0;

    this._onFlowStarted   = this._onFlowStarted.bind(this);
    this._onFlowCompleted = this._onFlowCompleted.bind(this);
    this._onFlowBlocked   = this._onFlowBlocked.bind(this);
    this._onStateChanged  = this._onStateChanged.bind(this);
    this._onReset         = this._onReset.bind(this);
  }

  // ── Public API ──────────────────────────────────────────────────────────────

  async mount(diagram, rules, rawMermaid, vars) {
    _ensureMermaid();

    this.diagram = diagram || { actors: [], flows: [] };
    this.rules   = rules   || [];
    this._vars   = vars    || [];
    this._ruleByFlowId = Object.fromEntries(this.rules.map(r  => [r.flowId, r]));
    this._actorById    = Object.fromEntries(this.diagram.actors.map(a => [a.id, a]));

    if (!rawMermaid || !this.diagram.flows.length) {
      this.container.innerHTML = '';
      this._overlayRects = [];
      this._overlayLines = [];
      this._msgLines     = [];
      this._svgEl        = null;
      this._subscribeToEngine();
      return;
    }

    const _toMmd = (src) => /^\s*sequenceDiagram\b/i.test(src)
      ? src.trim()
      : ('sequenceDiagram\n' + src.trim());

    // Try original; if mermaid doesn't support @{} — strip metadata
    const textOriginal = _toMmd(rawMermaid);
    const textFallback = _toMmd(rawMermaid.replace(
      /^([ \t]*(?:participant|actor)[ \t]+[^@\n]+?)\s*@\{[^}]*\}/gm, '$1'
    ));

    let svgHtml;
    try {
      const result = await mermaid.render('mmd-run', textOriginal);
      svgHtml = result.svg;
    } catch (_) {
      try {
        const result = await mermaid.render('mmd-run', textFallback);
        svgHtml = result.svg;
      } catch (e) {
        this.container.innerHTML =
          `<div style="color:#ff6b6b;padding:20px">Render error: ${e.message}</div>`;
        this._subscribeToEngine();
        return;
      }
    }

    this.container.innerHTML = svgHtml;
    const svgEl = this.container.querySelector('svg');
    if (!svgEl) { this._subscribeToEngine(); return; }
    this._svgEl = svgEl;

    svgEl.style.maxWidth  = '';
    svgEl.style.width     = '';
    svgEl.style.height    = '';
    svgEl.style.display   = 'block';
    svgEl.setAttribute('preserveAspectRatio', 'xMinYMin meet');

    const vb   = svgEl.viewBox?.baseVal;
    this._natW = (vb && vb.width  > 0) ? vb.width  : 800;
    this._natH = (vb && vb.height > 0) ? vb.height : 600;

    this._patchArrows(svgEl);
    this._injectGlowFilter(svgEl);

    this._msgLines     = [...svgEl.querySelectorAll('.messageLine0, .messageLine1')];
    this._overlayRects = [];
    this._overlayLines = [];

    this.diagram.flows.forEach((flow, i) => {
      const mLine = this._msgLines[i];
      if (!mLine) {
        this._overlayRects.push(null);
        this._overlayLines.push(null);
        return;
      }

      const x1   = parseFloat(mLine.getAttribute('x1') || 0);
      const x2   = parseFloat(mLine.getAttribute('x2') || 0);
      const y1   = parseFloat(mLine.getAttribute('y1') || 0);
      const y2   = parseFloat(mLine.getAttribute('y2') || y1);
      const midY = (y1 + y2) / 2;

      // Colored overlay line (hidden initially)
      const cLine = document.createElementNS('http://www.w3.org/2000/svg', 'line');
      cLine.setAttribute('x1', x1);
      cLine.setAttribute('y1', y1);
      cLine.setAttribute('x2', x2);
      cLine.setAttribute('y2', y2);
      cLine.setAttribute('stroke-width', '2.5');
      // Store marker type for color change on activation
      const mType    = mLine._siMarkerType || 'filled';
      const hasStart = mLine._siHasStart   || false;
      const dash     = mLine.style.strokeDasharray;
      const endUrl   = this._markerEndUrl(mType, 'w');
      if (endUrl) cLine.setAttribute('marker-end', endUrl);
      if (hasStart) cLine.setAttribute('marker-start', 'url(#si-arr-w)');
      if (dash) cLine.setAttribute('stroke-dasharray', dash);
      cLine.style.pointerEvents = 'none';
      cLine.style.display       = 'none';
      svgEl.appendChild(cLine);
      this._overlayLines.push({ line: cLine, mType, hasStart });

      // Transparent click/hover rect
      const left  = Math.min(x1, x2) - 20;
      const width = Math.abs(x2 - x1) + 40;

      const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      rect.setAttribute('x',      left);
      rect.setAttribute('y',      midY - 22);
      rect.setAttribute('width',  width);
      rect.setAttribute('height', 44);
      rect.setAttribute('rx',     4);
      rect.setAttribute('fill',   'transparent');
      rect.style.cursor     = 'pointer';
      rect.style.transition = 'fill 0.18s';

      rect.addEventListener('mouseenter', () => {
        const fid = flow.id;
        if (this._currentState?.activeFlowId  !== fid &&
            this._currentState?.blockedFlowId !== fid &&
            !this._currentState?.completedFlows?.includes(fid)) {
          rect.setAttribute('fill', 'rgba(255,255,255,0.07)');
        }
      });
      rect.addEventListener('mouseleave', () => {
        const fid = flow.id;
        if (this._currentState?.activeFlowId  !== fid &&
            this._currentState?.blockedFlowId !== fid &&
            !this._currentState?.completedFlows?.includes(fid)) {
          rect.setAttribute('fill', 'transparent');
        }
      });
      rect.addEventListener('click', () => this._onFlowClick(flow));
      svgEl.appendChild(rect);
      this._overlayRects.push({ rect, flow });
    });

    this._applyScale(this._scale);
    this._subscribeToEngine();
    this._applyStateToOverlays(this._currentState);
  }

  // ── Zoom ────────────────────────────────────────────────────────────────────

  zoomIn()    { this._applyScale(Math.min(3,   this._scale + 0.2)); }
  zoomOut()   { this._applyScale(Math.max(0.2, this._scale - 0.2)); }
  zoomReset() { this._applyScale(1); }

  zoomFit() {
    if (!this._svgEl || !this._natW) return;
    const scrollEl = this.container.parentElement;
    if (!scrollEl) return;
    const availW = scrollEl.clientWidth  - 24;
    const availH = scrollEl.clientHeight - 24;
    const s = Math.max(0.2, Math.min(availW / this._natW, availH / this._natH, 1));
    this._applyScale(s);
  }

  // Returns url(#...) for the marker of the required type and color, or null if no arrowhead
  _markerEndUrl(mType, suffix) {
    if (mType === 'none')  return null;
    if (mType === 'cross') return `url(#si-arr-cross-${suffix})`;
    if (mType === 'async') return `url(#si-arr-open-${suffix})`;
    return `url(#si-arr-${suffix})`; // filled (default)
  }

  _applyScale(s) {
    this._scale = s;
    const zoomEl = document.getElementById('zoom-val');
    if (zoomEl) zoomEl.textContent = Math.round(s * 100) + '%';
    if (!this._svgEl) return;
    this._svgEl.style.transform       = `scale(${s})`;
    this._svgEl.style.transformOrigin = '0 0';
    this._svgEl.style.width           = this._natW + 'px';
    this._svgEl.style.height          = this._natH + 'px';
    this.container.style.width        = (this._natW * s) + 'px';
    this.container.style.height       = (this._natH * s) + 'px';
  }

  // ── SVG patches ─────────────────────────────────────────────────────────────

  _patchArrows(svgEl) {
    const NS = 'http://www.w3.org/2000/svg';

    // 1. Inject our own white markers, independent of mermaid's theme
    let defs = svgEl.querySelector('defs');
    if (!defs) {
      defs = document.createElementNS(NS, 'defs');
      svgEl.insertBefore(defs, svgEl.firstChild);
    }

    // Create markers for each state color
    const STATE_COLORS = [
      ['w',   'rgba(255,255,255,0.82)', 'rgba(255,255,255,0.5)'],  // white (default)
      ['y',   '#f0c040',                '#f0c040'],                 // active
      ['g',   '#64c878',                '#64c878'],                 // done
      ['r',   '#ff6b6b',                '#ff6b6b'],                 // blocked
    ];
    const markers = [];
    STATE_COLORS.forEach(([suffix, fill, stroke]) => {
      markers.push(
        // Closed triangle (->> / <<-))
        { id: `si-arr-${suffix}`,       d: 'M0,0 L0,8 L9,4 z',      fill,         stroke: 'none', refX: 9, refY: 4, w: 10, h: 8, sw: '1',   orient: 'auto-start-reverse' },
        // Open arrow async (-) / --))
        { id: `si-arr-open-${suffix}`,  d: 'M0,0 L9,4 L0,8',         fill: 'none', stroke,         refX: 9, refY: 4, w: 10, h: 8, sw: '1.5', orient: 'auto' },
        // Cross (-x / --x)
        { id: `si-arr-cross-${suffix}`, d: 'M0,0 L8,8 M8,0 L0,8',   fill: 'none', stroke,         refX: 8, refY: 4, w: 9,  h: 9, sw: '1.8', orient: 'auto' }
      );
    });

    markers.forEach(({ id, d, fill, stroke, refX, refY, w, h, sw, orient }) => {
      const existing = svgEl.querySelector('#' + id);
      if (existing) existing.remove();
      const marker = document.createElementNS(NS, 'marker');
      marker.setAttribute('id',           id);
      marker.setAttribute('viewBox',      `0 0 ${w} ${h}`);
      marker.setAttribute('refX',         refX);
      marker.setAttribute('refY',         refY);
      marker.setAttribute('markerWidth',  8);
      marker.setAttribute('markerHeight', 8);
      marker.setAttribute('orient',       orient || 'auto-start-reverse');
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d',            d);
      path.setAttribute('fill',         fill);
      path.setAttribute('stroke',       stroke);
      path.setAttribute('stroke-width', sw || '1.2');
      marker.appendChild(path);
      defs.appendChild(marker);
    });

    // Determine arrow type by path shape in original mermaid marker
    const detectType = (markerEnd) => {
      if (!markerEnd) return 'none';
      const id = (markerEnd.match(/url\(#([^)]+)\)/) || [])[1];
      if (!id) return 'none';
      const escaped = id.replace(/([.:()[\]{}*+?^$|\\])/g, '\\$1');
      const el = svgEl.querySelector(`#${escaped}`);
      if (!el) return 'filled';
      const pathEl = el.querySelector('path, polyline');
      if (!pathEl) return 'filled';
      const d    = pathEl.getAttribute('d') || '';
      const fill = (pathEl.getAttribute('fill') || pathEl.style?.fill || '').trim();
      // Cross: multiple sub-paths (≥2 M commands)
      if ((d.match(/M/gi) || []).length >= 2) return 'cross';
      // Open/async: no fill, no closing z
      if ((fill === 'none' || fill === '') && !/z/i.test(d)) return 'async';
      return 'filled';
    };

    // 2. Redirect all messageLines to our markers
    svgEl.querySelectorAll('.messageLine0, .messageLine1').forEach(line => {
      const origEnd   = line.getAttribute('marker-end');
      const origStart = line.getAttribute('marker-start');
      const mType     = detectType(origEnd);

      line._siMarkerType = mType;
      line._siHasStart   = !!origStart;

      const endUrl = this._markerEndUrl(mType, 'w');
      if (endUrl) {
        line.setAttribute('marker-end', endUrl);
      } else {
        line.removeAttribute('marker-end');
      }
      if (origStart) {
        line.setAttribute('marker-start', 'url(#si-arr-w)');
      } else {
        line.removeAttribute('marker-start');
      }

      // Force visible stroke over any mermaid inline styles
      line.style.stroke      = 'rgba(255,255,255,0.72)';
      line.style.strokeWidth = '1.5px';
      if (line.classList.contains('messageLine1')) {
        line.style.strokeDasharray = '5,3';
      } else {
        line.style.removeProperty('stroke-dasharray');
      }
    });

    // 3. CSS for text, actor boxes and other elements
    const style = document.createElementNS(NS, 'style');
    style.textContent = `
      .messageText  { fill: rgba(255,255,255,0.85) !important; }
      .actor         { stroke: rgba(255,255,255,0.18) !important; fill: #1e2333 !important; }
      .actor > text  { fill: rgba(255,255,255,0.88) !important; }
      .labelBox, .loopLine { stroke: rgba(255,180,50,0.4) !important; fill: rgba(255,180,50,0.06) !important; }
      .loopText, .labelText { fill: rgba(255,180,50,0.9) !important; }
      .note     { fill: #242840 !important; stroke: rgba(255,255,255,0.15) !important; }
      .noteText { fill: rgba(255,255,255,0.8) !important; }
    `;
    svgEl.appendChild(style);
  }

  _injectGlowFilter(svgEl) {
    let defs = svgEl.querySelector('defs');
    if (!defs) {
      defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
      svgEl.insertBefore(defs, svgEl.firstChild);
    }
    const f = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
    f.setAttribute('id', 'siGlow');
    f.setAttribute('x', '-20%'); f.setAttribute('y', '-20%');
    f.setAttribute('width', '140%'); f.setAttribute('height', '140%');
    f.innerHTML = `
      <feGaussianBlur stdDeviation="3" result="blur"/>
      <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
    `;
    defs.appendChild(f);
  }

  // ── Engine ──────────────────────────────────────────────────────────────────

  _subscribeToEngine() {
    this.engine.off('flow-started',   this._onFlowStarted);
    this.engine.off('flow-completed', this._onFlowCompleted);
    this.engine.off('flow-blocked',   this._onFlowBlocked);
    this.engine.off('state-changed',  this._onStateChanged);
    this.engine.off('reset',          this._onReset);

    this.engine.on('flow-started',   this._onFlowStarted);
    this.engine.on('flow-completed', this._onFlowCompleted);
    this.engine.on('flow-blocked',   this._onFlowBlocked);
    this.engine.on('state-changed',  this._onStateChanged);
    this.engine.on('reset',          this._onReset);
  }

  _applyStateToOverlays(state) {
    const completed = state?.completedFlows || [];
    this._overlayRects.forEach((item, i) => {
      if (!item) return;
      const fid = item.flow.id;
      let rectFill  = 'transparent';
      let lineColor = null;
      let lineGlow  = false;

      if      (state?.blockedFlowId === fid) { rectFill = 'rgba(255,107,107,0.18)'; lineColor = '#ff6b6b'; }
      else if (state?.activeFlowId  === fid) { rectFill = 'rgba(240,192,64,0.14)';  lineColor = '#f0c040'; lineGlow = true; }
      else if (completed.includes(fid))      { rectFill = 'rgba(100,200,120,0.1)';  lineColor = 'rgba(100,200,120,0.85)'; }

      item.rect.setAttribute('fill', rectFill);
      this._setOverlayLine(i, lineColor, lineGlow);
    });
  }

  _setOverlayLine(i, color, glow = false) {
    const item  = this._overlayLines[i];
    const mLine = this._msgLines[i];

    // Determine the color suffix for markers
    const suffix = !color ? 'w'
      : color === '#f0c040' ? 'y'
      : color === '#ff6b6b' ? 'r'
      : (color.includes('100,200') ? 'g' : 'w');

    if (item) {
      if (color) {
        item.line.style.display = '';
        item.line.style.stroke  = color;
        item.line.setAttribute('filter', glow ? 'url(#siGlow)' : '');
        // Update markers to colored variants
        const endUrlI = this._markerEndUrl(item.mType, suffix);
        if (endUrlI) item.line.setAttribute('marker-end', endUrlI);
        else         item.line.removeAttribute('marker-end');
        if (item.hasStart) item.line.setAttribute('marker-start', `url(#si-arr-${suffix})`);
      } else {
        item.line.style.display = 'none';
      }
    }
    if (mLine) {
      if (color) {
        mLine.style.stroke      = color;
        mLine.style.strokeWidth = '2px';
        // Paint markers on the original line too
        const endUrlM = this._markerEndUrl(mLine._siMarkerType || 'filled', suffix);
        if (endUrlM) mLine.setAttribute('marker-end', endUrlM);
        else         mLine.removeAttribute('marker-end');
        if (mLine._siHasStart) mLine.setAttribute('marker-start', `url(#si-arr-${suffix})`);
      } else {
        mLine.style.stroke      = 'rgba(255,255,255,0.72)';
        mLine.style.strokeWidth = '1.5px';
        // Reset markers to white
        const endUrlW = this._markerEndUrl(mLine._siMarkerType || 'filled', 'w');
        if (endUrlW) mLine.setAttribute('marker-end', endUrlW);
        else         mLine.removeAttribute('marker-end');
        if (mLine._siHasStart) mLine.setAttribute('marker-start', 'url(#si-arr-w)');
      }
    }
  }

  _onFlowStarted({ flow }) {
    const i = this.diagram.flows.findIndex(f => f.id === flow.id);
    if (i < 0) return;
    const item = this._overlayRects[i];
    if (item) item.rect.setAttribute('fill', 'rgba(240,192,64,0.14)');
    this._setOverlayLine(i, '#f0c040', true);
  }

  _onFlowCompleted({ flow }) {
    const i = this.diagram.flows.findIndex(f => f.id === flow.id);
    if (i < 0) return;
    const item = this._overlayRects[i];
    if (item) item.rect.setAttribute('fill', 'rgba(100,200,120,0.1)');
    this._setOverlayLine(i, 'rgba(100,200,120,0.85)', false);
  }

  _onFlowBlocked({ flow, rule, conditionResults }) {
    const i = this.diagram.flows.findIndex(f => f.id === flow.id);
    if (i < 0) return;
    const item = this._overlayRects[i];
    if (item) item.rect.setAttribute('fill', 'rgba(255,107,107,0.18)');
    this._setOverlayLine(i, '#ff6b6b', false);

    const results = conditionResults || evaluateConditions(rule, { ...this.engine.state, data: this.engine.dataState });
    this._showFlowInspector(flow, rule, results);
  }

  _onStateChanged({ state }) {
    this._currentState = state;
    this._applyStateToOverlays(state);
  }

  _onReset() {
    this._currentState = {};
    this._overlayRects.forEach(item => { if (item) item.rect.setAttribute('fill', 'transparent'); });
    this._overlayLines.forEach((_, i) => this._setOverlayLine(i, null));
    this._clearInspector();
  }

  // ── Inspector ───────────────────────────────────────────────────────────────

  _onFlowClick(flow) {
    this._selectedFlowId = flow.id;
    const rule      = this._ruleByFlowId[flow.id];
    const evalState = { ...this.engine.state, data: this.engine.dataState };
    const condResults = rule ? evaluateConditions(rule, evalState) : null;
    this._showFlowInspector(flow, rule, condResults);
  }

  // ── Rich inspector ──────────────────────────────────────────────────────────

  _showFlowInspector(flow, rule, condResults) {
    const state     = this._currentState;
    const isDone    = state?.completedFlows?.includes(flow.id);
    const isActive  = state?.activeFlowId  === flow.id;
    const isBlocked = state?.blockedFlowId === flow.id;

    const statusBadge = isBlocked
      ? '<span class="badge blocked">⛔ Blocked</span>'
      : isDone    ? '<span class="badge done">✓ Done</span>'
      : isActive  ? '<span class="badge active">▶ Active</span>'
      :             '<span class="badge pending">○ Pending</span>';

    const fromActor = this._actorById[flow.from];
    const toActor   = this._actorById[flow.to];

    // ── Guard section ────────────────────────────────────────────────────────
    let guardHtml = '';
    if (!rule) {
      guardHtml = '<div class="insp-section"><div class="insp-section-title">🔓 Guard</div>'
        + '<div class="insp-pass-row"><span class="insp-pass ok">✓</span> No rules — flow always passes</div></div>';
    } else {
      const allPassed = condResults ? condResults.every(r => r.passed) : true;
      const headerColor = isBlocked ? '#ff6b6b' : allPassed ? '#64c878' : '#f0c040';
      guardHtml = '<div class="insp-section">'
        + `<div class="insp-section-title" style="color:${headerColor}">⚑ ${_esc(rule.label)}</div>`;

      if (rule.description) {
        guardHtml += `<div class="insp-rule-desc">${_esc(rule.description)}</div>`;
      }

      if (condResults && condResults.length) {
        guardHtml += '<div class="insp-cond-list">';
        condResults.forEach((cr, idx) => {
          const icon = cr.passed ? '✓' : '✗';
          const cls  = cr.passed ? 'ok' : 'fail';
          guardHtml += `<div class="insp-cond-row">`;
          if (condResults.length > 1) {
            guardHtml += `<span style="font-size:9px;color:var(--muted);min-width:24px">${idx > 0 ? 'AND' : ''}</span>`;
          }
          guardHtml += `<span class="insp-pass ${cls}">${icon}</span>`;
          guardHtml += `<div class="insp-cond-body">`;
          guardHtml += `<div class="insp-cond-type">${_esc(cr.label)}</div>`;

          if (cr.type === 'requires_any' || cr.type === 'requires_all') {
          // Show each dependent step
          const diagram = this.diagram;
          (cr.flowIds || []).forEach(({ fid, done }) => {
            const depFlow = diagram.flows.find(f => f.id === fid);
            const stepLabel = depFlow ? `Step ${depFlow.step}: ${depFlow.from} → ${depFlow.to}` : fid;
              guardHtml += `<div class="insp-dep-row ${done ? 'done' : 'pend'}">`
                + `<span>${done ? '✓' : '○'}</span><span>${_esc(stepLabel)}</span></div>`;
            });
          } else if (cr.type === 'data_expr' || cr.type === 'custom_expr') {
            if (cr.expr) guardHtml += `<div class="insp-expr">${_esc(cr.expr)}</div>`;
            guardHtml += `<div class="insp-expr-result ${cr.passed ? 'ok' : 'fail'}">${_esc(cr.detail)}</div>`;
            if (cr.type === 'data_expr' && cr.dataSnap) {
              try {
                const snap = JSON.stringify(cr.dataSnap, null, 1);
                guardHtml += `<div class="insp-data-snap">data = ${_esc(snap.length > 200 ? snap.substring(0,200)+'…' : snap)}</div>`;
              } catch (_) {}
            }
          } else {
            if (cr.detail) guardHtml += `<div class="insp-cond-detail">${_esc(cr.detail)}</div>`;
          }

          guardHtml += `</div></div>`; // insp-cond-body, insp-cond-row
        });
        guardHtml += '</div>'; // insp-cond-list
      }
      guardHtml += '</div>'; // insp-section
    }

    // ── Actions (what this flow changes) ─────────────────────────────────────
    let actHtml = '';
    if (rule && rule.actions && rule.actions.length) {
      actHtml = '<div class="insp-section"><div class="insp-section-title">⚡ Actions</div>';
      const vars = this._vars || [];
      rule.actions.forEach(a => {
        const v = vars.find(x => x.id === a.varId);
        if (a.type === 'expr') {
          actHtml += `<div class="insp-action-row">🔧 <span class="insp-expr">${_esc((a.expr||'').substring(0,60))}</span></div>`;
        } else if (v) {
          const label = a.type === 'set' ? `${v.owner}.${v.key} = ${_esc(String(a.value).substring(0,30))}`
            : a.type === 'push'      ? `${v.owner}.${v.key}.push(${_esc(String(a.value).substring(0,20))})`
            : a.type === 'pop'       ? `${v.owner}.${v.key}.pop()`
            : a.type === 'increment' ? `${v.owner}.${v.key} += ${a.value || 1}`
            : a.type === 'decrement' ? `${v.owner}.${v.key} -= ${a.value || 1}`
            : `${v.owner}.${v.key} [${a.type}]`;
          actHtml += `<div class="insp-action-row"><code>${_esc(label)}</code></div>`;
        }
      });
      actHtml += '</div>';
    }

    // ── Current variable values ───────────────────────────────────────────────
    const dataState = this.engine.dataState || {};
    const vars      = this._vars || [];
    let dataHtml = '';
    if (vars.length) {
      // Show only variables of actors involved in this flow
      const relevant = vars.filter(v => v.owner === flow.from || v.owner === flow.to || v.owner === 'global');
      if (relevant.length) {
        dataHtml = '<div class="insp-section"><div class="insp-section-title">📊 Step variables</div>';
        const grouped = {};
        relevant.forEach(v => {
          if (!grouped[v.owner]) grouped[v.owner] = [];
          grouped[v.owner].push(v);
        });
        Object.entries(grouped).forEach(([owner, vs]) => {
          dataHtml += `<div class="insp-owner-lbl">${_esc(owner)}</div>`;
          vs.forEach(v => {
            const ns  = dataState[owner] || {};
            let val = '';
            try { val = JSON.stringify(ns[v.key]); } catch (_) { val = String(ns[v.key]); }
            dataHtml += `<div class="insp-var-row"><span class="insp-var-key">${_esc(v.key)}</span><span class="insp-var-val">${_esc(val)}</span></div>`;
          });
        });
        dataHtml += '</div>';
      }
    }

    const color = isBlocked ? '#ff6b6b' : isActive ? '#f0c040' : isDone ? '#64c878' : 'rgba(255,255,255,0.3)';
    const typeLabels = {
      '->': '→', '->>': '→>', '<-': '←', '<<-': '<<-', '-->>': '-->>',
      '-->': '-->', '--)': '--)','--x': '--x', '-x': '-x',
    };

    this._showInspector({
      title: `Step ${flow.step}: ${_esc(flow.label || flow.id)}`,
      body:
        `<div class="insp-meta-row">${statusBadge}`
        + `<span class="actor-chip" style="border-color:${fromActor?.color||'#888'}">${_esc((fromActor?.label||flow.from).replace('\\n',' '))}</span>`
        + `<span style="color:var(--muted);font-size:11px">${typeLabels[flow.type]||'→'}</span>`
        + `<span class="actor-chip" style="border-color:${toActor?.color||'#888'}">${_esc((toActor?.label||flow.to).replace('\\n',' '))}</span>`
        + `</div>`
        + (flow.description ? `<div class="insp-rule-desc" style="margin:4px 0 8px">${_esc(flow.description)}</div>` : '')
        + guardHtml
        + actHtml
        + dataHtml,
      color,
    });
  }

  _showInspector({ title, body, color }) {
    if (!this.inspector) return;
    this.inspector.innerHTML =
      '<div class="inspector-title" style="border-left-color:' + color + '">' + title + '</div>'
      + '<div class="inspector-body">' + body + '</div>';
  }

  _clearInspector() {
    if (!this.inspector) return;
    this.inspector.innerHTML = '<div class="inspector-hint">Click an arrow for details</div>';
  }
}
