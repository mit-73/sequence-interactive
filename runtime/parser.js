/**
 * MERMAID SEQUENCE DIAGRAM PARSER
 * Uses the official mermaid library (CDN) for parsing.
 * Exports: parseMermaid(text) -> Promise<{ actors, flows, errors }>
 */

import mermaid from 'mermaid';

const ACTOR_COLORS = [
  '#4f8ef7','#7c5cbf','#e07b39','#3fb68b','#d9534f',
  '#f0c040','#4cc9f0','#74c69d','#ff6b6b','#a8dadc',
  '#c77dff','#f9844a','#43aa8b','#577590','#f94144',
];

const LT = {
  SOLID:        0,
  DOTTED:       1,
  NOTE:         2,
  SOLID_CROSS:  3,
  DOTTED_CROSS: 4,
  SOLID_OPEN:   5,
  DOTTED_OPEN:  6,
};

let _ready = false;

function _ensureInit() {
  if (_ready) return;
  mermaid.initialize({ startOnLoad: false, securityLevel: 'loose', theme: 'dark' });
  _ready = true;
}

function _mapLineType(lt) {
  if (lt === LT.DOTTED || lt === LT.DOTTED_CROSS || lt === LT.DOTTED_OPEN) return 'async';
  if (lt === LT.SOLID_OPEN) return 'both';
  return 'sync';
}

function _isArrow(msg) {
  const t = msg.type;
  return t !== LT.NOTE && t < 10 && msg.from != null && msg.to != null;
}

export async function parseMermaid(text) {
  _ensureInit();
  const errors = [];
  // Normalize: add header if missing, strip @{} participant metadata
  // (in case the mermaid version does not support this syntax)
  const stripped = text.replace(/^([ \t]*(?:participant|actor)[ \t]+[^@\n]+?)\s*@\{[^}]*\}/gm, '$1');
  const normalised = /^\s*sequenceDiagram\b/i.test(stripped)
    ? stripped.trim()
    : ('sequenceDiagram\n' + stripped.trim());
  try {
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(normalised);
    const db = diagram.db;
    const actorsObj = db.getActors();
    const actorIds  = (db.getActorKeys?.() ?? Object.keys(actorsObj));
    const actors = actorIds.map((id, idx) => {
      const a = actorsObj[id] ?? {};
      return { id, label: a.description || a.name || id, color: ACTOR_COLORS[idx % ACTOR_COLORS.length] };
    });
    const messages  = db.getMessages();
    const arrowMsgs = messages.filter(_isArrow);
    const knownIds = new Set(actorIds);
    const extraActors = [];
    for (const msg of arrowMsgs) {
      for (const side of [msg.from, msg.to]) {
        if (!knownIds.has(side)) {
          knownIds.add(side);
          const idx = actors.length + extraActors.length;
          extraActors.push({ id: side, label: side, color: ACTOR_COLORS[idx % ACTOR_COLORS.length] });
        }
      }
    }
    const allActors = [...actors, ...extraActors];
    const flows = arrowMsgs.map((msg, i) => ({
      id:          'f' + String(i + 1).padStart(2, '0'),
      step:        i + 1,
      from:        msg.from,
      to:          msg.to,
      label:       msg.message ?? '',
      type:        _mapLineType(msg.type),
      group:       '',
      description: '',
    }));
    if (allActors.length === 0) errors.push('No actors found.');
    return { actors: allActors, flows, errors };
  } catch (err) {
    const msg = err?.message ?? String(err);
    return { actors: [], flows: [], errors: ['Parse error: ' + msg] };
  }
}
