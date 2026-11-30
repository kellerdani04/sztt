// Szoveges (DSL) formatum <-> diagram. Ugyanaz a tomor formatum, amit a finomhangolt UML-modell ad.
import { newDiagram, makeNode, makeEdge, fillAttrTypes, TYPE_NAMES } from './model.js';
import { layoutNode } from './render.js';
import { autoLayout } from './layout.js';

const NAME = '(\\p{L}[\\p{L}\\p{N}_]*)';
const REL_RE = new RegExp('^' + NAME + '(?:\\s*\\[([^\\]]*)\\])?\\s+(\\.\\.\\|>|\\.\\.>|\\*-|o-|->|-)\\s+(?:\\[([^\\]]*)\\]\\s*)?' + NAME + '\\s*(?::\\s*(.*))?$', 'u');
const HEAD_RE = new RegExp('^(?:(abstract|interface|enum)\\s+)?' + NAME + '$', 'u');
const MEMBER_RE = new RegExp('^([+\\-#~]?)\\s*' + NAME + '\\s*(\\(.*?\\))?\\s*(?::\\s*(.*))?$', 'u');
const ARROW1 = /^(.+?)\s*(\.\.\|>|\.\.>|-->|->>|->)\s*(.+)$/u;
const ARROW2 = /^(.+?)\s+(\*-|o-|-)\s+(.+)$/u;
const TYPE_LINE = /^(actor|usecase|use case|state|participant|action|decision|merge|fork|join|object|class|interface|enum|abstract)\s*:\s*(.+)$/iu;

export function detectType(text) {
  const t = text;
  if (/^\s*@(class|usecase|state|sequence|activity)\b/im.test(t)) return t.match(/^\s*@(class|usecase|state|sequence|activity)\b/im)[1].toLowerCase();
  if (/^\s*participant\s*:/im.test(t)) return 'sequence';
  if (/^\s*(actor|usecase)\s*:/im.test(t)) return 'usecase';
  if (/^\s*state\s*:/im.test(t)) return 'state';
  if (/^\s*(action|decision|fork|join|merge)\s*:/im.test(t)) return 'activity';
  return 'class';
}

function cleanLines(text) {
  const out = [];
  for (let raw of String(text).replace(/\r/g, '').split('\n')) {
    if (/^\s*```/.test(raw)) continue;
    if (/^(#|\/\/)/.test(raw)) continue;
    if (!raw.trim()) continue;
    if (/^\s*@\w+\s*$/.test(raw)) continue;
    out.push(raw.replace(/\t/g, '  '));
  }
  return out;
}

function splitArrow(l) {
  let m = ARROW1.exec(l);
  let tok;
  if (!m) { m = ARROW2.exec(l); if (!m) return null; }
  tok = m[2];
  let a = m[1].trim(), rest = m[3];
  let label = '';
  const ci = rest.indexOf(':');
  let b = rest;
  if (ci >= 0) { b = rest.slice(0, ci); label = rest.slice(ci + 1).trim(); }
  return { a, tok, b: b.trim(), label };
}

// ---------------------------------------------------------------- feldolgozas
export function parseDSL(text, forcedType) {
  const type = forcedType && forcedType !== 'auto' ? forcedType : detectType(text);
  const diag = newDiagram(type, TYPE_NAMES[type]);
  const warnings = [];
  const lines = cleanLines(text);
  const P = { class: parseClass, usecase: parseUseCase, state: parseFlow, activity: parseFlow, sequence: parseSequence }[type];
  P(diag, lines, warnings);
  return { diagram: diag, warnings };
}

function ensureNode(diag, map, kind, name, warnings) {
  if (!map.has(name)) { const n = makeNode(diag, kind, 0, 0); n.name = name; diag.nodes.push(n); map.set(name, n); }
  return map.get(name);
}
function addEdge(diag, kind, a, b, extra) {
  if (!a || !b) return null;
  const dup = diag.edges.find(e => e.kind === kind && e.from === a.id && e.to === b.id && (!extra || (e.label === (extra.label || '') && (e.tgtRole || '') === (extra.tgtRole || ''))));
  if (dup) return dup;
  const e = Object.assign(makeEdge(kind, a.id, b.id), extra || {});
  diag.edges.push(e);
  return e;
}

function formatMember(vis, name, params, type, isOp) {
  const v = vis || (isOp ? '+' : '-');
  return v + ' ' + name + (isOp ? (params || '()') : '') + (type ? ' : ' + type.trim() : '');
}

function parseClass(diag, lines, warnings) {
  const map = new Map();
  let cur = null;
  const addMember = (raw) => {
    const s = raw.trim();
    if (cur.kind === 'enum') { cur.attrs += (cur.attrs ? '\n' : '') + s.replace(/[,;]$/, ''); return; }
    const m = MEMBER_RE.exec(s);
    if (!m) { cur.attrs += (cur.attrs ? '\n' : '') + s; warnings.push('Nem értelmezett tag: ' + s); return; }
    const isOp = m[3] !== undefined;
    const full = formatMember(m[1], m[2], m[3], m[4], isOp);
    const line = isOp ? full : fillAttrTypes(full);
    if (isOp) cur.ops += (cur.ops ? '\n' : '') + line; else cur.attrs += (cur.attrs ? '\n' : '') + line;
  };
  for (const raw of lines) {
    const t = raw.trim();
    const indented = /^\s/.test(raw);
    const rel = REL_RE.exec(t);
    if (rel) {
      const [, A, ma, tok, mb, B, role] = rel;
      const a = ensureNode(diag, map, 'class', A), b = ensureNode(diag, map, 'class', B);
      if (tok === '..|>') { b.kind = b.kind === 'class' && !b.attrs && !b.ops ? 'interface' : b.kind; addEdge(diag, 'realization', a, b); }
      else if (tok === '..>') addEdge(diag, 'dependency', a, b, { label: role ? role.trim() : '' });
      else if (tok === '->') addEdge(diag, 'generalization', a, b);
      else addEdge(diag, tok === '*-' ? 'composition' : tok === 'o-' ? 'aggregation' : 'association', a, b,
        { srcMult: (ma || '').trim(), tgtMult: (mb || '').trim(), tgtRole: (role || '').trim() });
      cur = null;
      continue;
    }
    const head = HEAD_RE.exec(t);
    if (head && !indented) {
      const kind = head[1] === 'interface' ? 'interface' : head[1] === 'enum' ? 'enum' : 'class';
      const n = ensureNode(diag, map, 'class', head[2]);
      n.kind = kind;
      if (head[1] === 'abstract') n.abstract = true;
      if (kind !== 'class') n.abstract = false;
      cur = n;
      continue;
    }
    if (cur) { addMember(t); continue; }
    if (head) { cur = ensureNode(diag, map, 'class', head[2]); continue; }
    warnings.push('Nem értelmezett sor: ' + t);
  }
  // az interfeszek es enumok nem kapnak felesleges mezoket
  for (const n of diag.nodes) { n.attrs = n.attrs || ''; n.ops = n.kind === 'enum' ? undefined : (n.ops || ''); if (n.ops === undefined) delete n.ops; }
  finish(diag);
}

function parseUseCase(diag, lines, warnings) {
  const map = new Map();
  const rels = [];
  for (const raw of lines) {
    const t = raw.trim();
    const th = TYPE_LINE.exec(t);
    if (th && ['actor', 'usecase', 'use case'].includes(th[1].toLowerCase())) {
      const kind = th[1].toLowerCase() === 'actor' ? 'actor' : 'usecase';
      ensureNode(diag, map, kind, th[2].trim());
      continue;
    }
    const sp = splitArrow(t);
    if (sp) rels.push(sp); else warnings.push('Nem értelmezett sor: ' + t);
  }
  for (const r of rels) {
    const a = ensureNode(diag, map, 'usecase', r.a), b = ensureNode(diag, map, 'usecase', r.b);
    const lab = r.label.toLowerCase();
    if (r.tok === '-') {
      if (a.kind === 'usecase' && b.kind === 'actor') addEdge(diag, 'association', b, a); else addEdge(diag, 'association', a, b);
    } else if (r.tok === '..>' && lab === 'include') addEdge(diag, 'include', a, b);
    else if (r.tok === '..>' && lab === 'extend') addEdge(diag, 'extend', a, b);
    else if (r.tok === '->' || r.tok === '..|>') addEdge(diag, 'generalization', a, b);
    else addEdge(diag, 'association', a, b, { label: r.label });
  }
  finish(diag);
  const ucs = diag.nodes.filter(n => n.kind === 'usecase');
  if (ucs.length) {
    const x0 = Math.min(...ucs.map(n => n.x)) - 40, y0 = Math.min(...ucs.map(n => n.y)) - 50;
    const x1 = Math.max(...ucs.map(n => n.x + n.w)) + 40, y1 = Math.max(...ucs.map(n => n.y + n.h)) + 40;
    const s = makeNode(diag, 'system', x0, y0);
    s.w = x1 - x0; s.h = y1 - y0;
    diag.nodes.unshift(s);
  }
}

function parseFlow(diag, lines, warnings) {
  const isState = diag.type === 'state';
  const map = new Map();
  const defKind = isState ? 'state' : 'action';
  let initial = null, fin = null;
  const rels = [];
  for (const raw of lines) {
    const t = raw.trim();
    const th = TYPE_LINE.exec(t);
    if (th) {
      const k = th[1].toLowerCase(), nm = th[2].trim();
      if (isState && k === 'state') { ensureNode(diag, map, 'state', nm); continue; }
      if (!isState && ['action', 'decision', 'merge', 'fork', 'join', 'object'].includes(k)) {
        const kind = k === 'action' ? 'action' : k === 'object' ? 'object' : (k === 'fork' || k === 'join') ? 'bar' : 'decision';
        ensureNode(diag, map, kind, nm);
        continue;
      }
    }
    const sp = splitArrow(t);
    if (sp) rels.push(sp); else warnings.push('Nem értelmezett sor: ' + t);
  }
  const resolve = (name, asTarget) => {
    if (name === '[*]') {
      if (asTarget) { if (!fin) { fin = makeNode(diag, 'final', 0, 0); diag.nodes.push(fin); } return fin; }
      if (!initial) { initial = makeNode(diag, 'initial', 0, 0); diag.nodes.push(initial); }
      return initial;
    }
    return ensureNode(diag, map, defKind, name);
  };
  // fork/join/decision nevek: a sav nev nelkul rajzolodik, az elek mukodnek nev alapjan
  for (const r of rels) {
    const a = resolve(r.a, false), b = resolve(r.b, true);
    addEdge(diag, isState ? 'transition' : 'flow', a, b, { label: r.label });
  }
  finish(diag);
}

function parseSequence(diag, lines, warnings) {
  const map = new Map();
  const msgs = [];
  for (const raw of lines) {
    const t = raw.trim();
    const th = TYPE_LINE.exec(t);
    if (th && ['participant', 'actor', 'class'].includes(th[1].toLowerCase())) { ensureNode(diag, map, 'lifeline', th[2].trim()); continue; }
    const sp = splitArrow(t);
    if (sp) msgs.push(sp); else warnings.push('Nem értelmezett sor: ' + t);
  }
  for (const m of msgs) { ensureNode(diag, map, 'lifeline', m.a); ensureNode(diag, map, 'lifeline', m.b); }
  let x = 40;
  for (const n of diag.nodes) { layoutNode(n); n.x = x; n.y = 30; x += Math.max(n.w + 60, 170); }
  let y = 110;
  for (const m of msgs) {
    const a = map.get(m.a), b = map.get(m.b);
    const reply = m.tok === '-->' || /^(return|visszat|válasz|valasz)/i.test(m.label);
    const kind = reply ? 'reply' : m.tok === '->>' ? 'async' : 'sync';
    const e = makeEdge(kind, a.id, b.id);
    e.label = m.label; e.y = y;
    diag.edges.push(e);
    y += a === b ? 62 : 48;
  }
  diag.style = 'straight';
}

function finish(diag) {
  for (const n of diag.nodes) layoutNode(n);
  autoLayout(diag);
}

// ---------------------------------------------------------------- diagram -> szoveg
export function toDSL(diag) {
  const out = ['@' + diag.type];
  const name = {};
  for (const n of diag.nodes) name[n.id] = (n.name || n.kind).replace(/\s+/g, '_');
  const nm = id => name[id];
  const flowNames = id => { const n = diag.nodes.find(x => x.id === id); return n.kind === 'initial' ? '[*]' : n.kind === 'final' || n.kind === 'flowfinal' ? '[*]' : nm(id); };
  switch (diag.type) {
    case 'class': {
      for (const n of diag.nodes.filter(x => ['class', 'interface', 'enum'].includes(x.kind))) {
        out.push((n.kind === 'interface' ? 'interface ' : n.kind === 'enum' ? 'enum ' : n.abstract ? 'abstract ' : '') + nm(n.id));
        for (const l of String(n.attrs || '').split('\n')) if (l.trim()) out.push('  ' + l.trim());
        if (n.kind !== 'enum') for (const l of String(n.ops || '').split('\n')) if (l.trim()) out.push('  ' + l.trim());
      }
      for (const e of diag.edges) {
        if (e.kind === 'noteLink') continue;
        const A = nm(e.from), B = nm(e.to);
        const ma = e.srcMult ? ' [' + e.srcMult + ']' : '', mb = e.tgtMult ? '[' + e.tgtMult + '] ' : '';
        const role = e.tgtRole || e.label ? ' : ' + (e.tgtRole || e.label) : '';
        switch (e.kind) {
          case 'generalization': out.push(A + ' -> ' + B); break;
          case 'realization': out.push(A + ' ..|> ' + B); break;
          case 'dependency': out.push(A + ' ..> ' + B + (e.label ? ' : ' + e.label : '')); break;
          case 'aggregation': out.push(A + ma + ' o- ' + mb + B + role); break;
          case 'composition': out.push(A + ma + ' *- ' + mb + B + role); break;
          default: out.push(A + ma + ' - ' + mb + B + role);
        }
      }
      break;
    }
    case 'usecase':
      for (const n of diag.nodes) { if (n.kind === 'actor') out.push('actor: ' + nm(n.id)); if (n.kind === 'usecase') out.push('usecase: ' + nm(n.id)); }
      for (const e of diag.edges) {
        if (e.kind === 'noteLink') continue;
        const A = nm(e.from), B = nm(e.to);
        if (e.kind === 'include') out.push(A + ' ..> ' + B + ' : include');
        else if (e.kind === 'extend') out.push(A + ' ..> ' + B + ' : extend');
        else if (e.kind === 'generalization') out.push(A + ' -> ' + B);
        else out.push(A + ' - ' + B);
      }
      break;
    case 'state':
      for (const n of diag.nodes) if (n.kind === 'state') out.push('state: ' + nm(n.id));
      for (const e of diag.edges) if (e.kind !== 'noteLink') out.push(flowNames(e.from) + ' -> ' + flowNames(e.to) + (e.label ? ' : ' + e.label : ''));
      break;
    case 'activity':
      for (const n of diag.nodes) {
        if (n.kind === 'action') out.push('action: ' + nm(n.id));
        else if (n.kind === 'decision') out.push('decision: ' + nm(n.id));
        else if (n.kind === 'object') out.push('object: ' + nm(n.id));
        else if (n.kind === 'bar') out.push('fork: ' + (n.name || 'sav_' + n.id.slice(-4)));
      }
      for (const e of diag.edges) if (e.kind !== 'noteLink') out.push(flowNames(e.from) + ' -> ' + flowNames(e.to) + (e.label ? ' : ' + e.label : ''));
      break;
    case 'sequence':
      for (const n of diag.nodes) if (n.kind === 'lifeline') out.push('participant: ' + nm(n.id));
      for (const e of diag.edges.filter(x => x.kind !== 'noteLink').sort((p, q) => (p.y || 0) - (q.y || 0)))
        out.push(nm(e.from) + (e.kind === 'reply' ? ' --> ' : e.kind === 'async' ? ' ->> ' : ' -> ') + nm(e.to) + (e.label ? ' : ' + e.label : ''));
      break;
  }
  return out.join('\n') + '\n';
}
