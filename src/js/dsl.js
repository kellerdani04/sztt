// Szoveges (DSL) formatum <-> diagram. Ugyanaz a tomor formatum, amit a finomhangolt UML-modell ad.
import { newDiagram, makeNode, makeEdge, fillAttrTypes, flowInput, TYPE_NAMES, OBJECT_KINDS, NOTE_KINDS } from './model.js';
import { layoutNode } from './render.js';
import { autoLayout } from './layout.js';

const NAME = '(\\p{L}[\\p{L}\\p{N}_]*)';
// az egyszeru neven kivul idezojeles nev is allhat ("E-mail cím"); azonos vagy ures nevnel: "Név" as azonosito
const Q = '"(?:[^"\\\\]|\\\\.)*"';
const QNAME = '(' + Q + '|\\p{L}[\\p{L}\\p{N}_]*)';
const ASSOC_CLS = new RegExp('^' + QNAME + '\\s*=\\s*' + QNAME + '\\s*-\\s*' + QNAME + '$', 'u');
const REL_RE = new RegExp('^' + QNAME + '(?:\\s*\\[([^\\]]*)\\])?\\s+(\\.\\.\\|>|\\.\\.>|\\.\\.|\\*-|o-|->|-)\\s+(?:\\[([^\\]]*)\\]\\s*)?' + QNAME + '\\s*(?::\\s*(.*))?$', 'u');
const HEAD_RE = new RegExp('^(?:(abstract|interface|enum|datatype)\\s+)?' + QNAME + '(?:\\s+as\\s+' + NAME + ')?$', 'u');
const DECL_RE = new RegExp('^(' + Q + ')(?:\\s+as\\s+' + NAME + ')?$', 'u');
const quote = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '').replace(/\n/g, '\\n').replace(/\t/g, '\\t') + '"';
const unquote = s => s[0] === '"' ? s.slice(1, -1).replace(/\\(.)/g, (_m, c) => c === 'n' ? '\n' : c === 't' ? '\t' : c) : s;
// deklaracio: { name, id }
function decl(s) {
  const m = DECL_RE.exec(s);
  if (!m) return { name: s, id: s };
  const name = unquote(m[1]);
  return { name, id: m[2] || (name === '[*]' ? m[1] : name) };
}
// hivatkozas kapcsolatban (az idezojeles "[*]" nev nem a kezdo-/vegpont)
const ref = s => s[0] === '"' ? decl(s).id : s;
const MEMBER_RE = new RegExp('^([+\\-#~]?)\\s*' + NAME + '\\s*(\\(.*?\\))?\\s*(?::\\s*(.*))?$', 'u');
const ARROW = new RegExp('^(' + Q + '|[^"].*?)(?:\\s*(\\.\\.\\|>|\\.\\.>|-->|->>|->)\\s*|\\s+(\\.\\.|\\*-|o-|-)\\s+)(.+)$', 'u');
const TARGET = new RegExp('^(' + Q + ')\\s*(?::\\s*(.*))?$', 'u');
const TYPE_LINE = /^(actor|usecase|use case|state|composite|terminate|history|deephistory|entrypoint|exitpoint|constraint|nary|assocclass|datastore|centralbuffer|buffer|parameter|submachine|call|inpin|outpin|valuepin|participant|action|send|accept|time|decision|choice|merge|fork|join|bar|object|initial|final|flowfinal|note|class|interface|enum|abstract)\s*:\s*(.+)$/iu;

export function detectType(text) {
  const t = text;
  if (/^\s*@(class|usecase|state|sequence|activity)\b/im.test(t)) return t.match(/^\s*@(class|usecase|state|sequence|activity)\b/im)[1].toLowerCase();
  if (/^\s*participant\s*:/im.test(t)) return 'sequence';
  if (/^\s*(actor|usecase)\s*:/im.test(t)) return 'usecase';
  if (/^\s*(state|terminate|history|deephistory|entrypoint|exitpoint|submachine)\s*:/im.test(t)) return 'state';
  if (/^\s*(action|decision|fork|join|merge|bar|flowfinal|send|accept|time|datastore|centralbuffer|buffer|parameter|call|inpin|outpin|valuepin)\s*:/im.test(t)) return 'activity';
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
  const m = ARROW.exec(l);
  if (!m) return null;
  const tok = m[2] || m[3], rest = m[4], q = TARGET.exec(rest);
  if (q) return { a: ref(m[1].trim()), tok, b: ref(q[1]), label: (q[2] || '').trim() };
  const ci = rest.indexOf(':');
  return { a: ref(m[1].trim()), tok, b: (ci >= 0 ? rest.slice(0, ci) : rest).trim(), label: ci >= 0 ? rest.slice(ci + 1).trim() : '' };
}
// "note: ..." / "constraint: ..." sor: a megjegyzes / kenyszer szovege
function noteLine(diag, map, th) {
  const k = th && th[1].toLowerCase();
  if (k !== 'note' && k !== 'constraint') return false;
  const { name, id } = decl(th[2].trim());
  if (map.has(id) && !DECL_RE.test(th[2].trim())) return true;
  const n = makeNode(diag, k, 0, 0);
  n.text = name;
  diag.nodes.push(n); map.set(id, n);
  return true;
}
// a megjegyzesek a tobbi elem mellett, jobb oldalon kapnak helyet
function placeNotes(diag) {
  const notes = diag.nodes.filter(n => NOTE_KINDS.has(n.kind));
  if (!notes.length) return;
  const rest = diag.nodes.filter(n => !NOTE_KINDS.has(n.kind));
  let x = rest.length ? Math.max(...rest.map(n => n.x + n.w)) + 60 : 50, y = rest.length ? Math.min(...rest.map(n => n.y)) : 50;
  for (const n of notes) { layoutNode(n); n.x = Math.round(x / 10) * 10; n.y = Math.round(y / 10) * 10; y += n.h + 30; }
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

function ensureNode(diag, map, kind, id, name) {
  if (!map.has(id)) { const n = makeNode(diag, kind, 0, 0); n.name = name === undefined ? id : name; diag.nodes.push(n); map.set(id, n); }
  return map.get(id);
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
  const map = new Map(), assocCls = [];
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
    const th = TYPE_LINE.exec(t);
    if (!indented && noteLine(diag, map, th)) { cur = null; continue; }
    if (!indented && th && th[1].toLowerCase() === 'nary') { const dc = decl(th[2].trim()); ensureNode(diag, map, 'naryAssoc', dc.id, dc.name); cur = null; continue; }
    if (!indented && th && th[1].toLowerCase() === 'assocclass') {
      // "assocclass: Osztaly = A - B": az A es B kozotti asszociacio asszociacios osztalya
      const m = ASSOC_CLS.exec(th[2].trim());
      if (m) assocCls.push(m.slice(1, 4).map(ref)); else warnings.push('Nem értelmezett sor: ' + t);
      cur = null; continue;
    }
    const rel = REL_RE.exec(t);
    if (rel) {
      const [, A0, ma, tok, mb, B0, role] = rel, A = ref(A0), B = ref(B0);
      const a = ensureNode(diag, map, 'class', A), b = ensureNode(diag, map, 'class', B);
      if (tok === '..' || NOTE_KINDS.has(a.kind) || NOTE_KINDS.has(b.kind)) addEdge(diag, 'noteLink', a, b);
      else if (tok === '..|>') { b.kind = b.kind === 'class' && !b.attrs && !b.ops ? 'interface' : b.kind; addEdge(diag, 'realization', a, b); }
      else if (tok === '..>') addEdge(diag, 'dependency', a, b, { label: role ? role.trim() : '' });
      else if (tok === '->') addEdge(diag, 'generalization', a, b);
      else addEdge(diag, tok === '*-' ? 'composition' : tok === 'o-' ? 'aggregation' : 'association', a, b,
        { srcMult: (ma || '').trim(), tgtMult: (mb || '').trim(), tgtRole: (role || '').trim() });
      cur = null;
      continue;
    }
    const head = HEAD_RE.exec(t);
    if (head && !indented) {
      const kind = head[1] === 'interface' ? 'interface' : head[1] === 'enum' ? 'enum' : head[1] === 'datatype' ? 'datatype' : 'class';
      const dn = unquote(head[2]);
      const n = ensureNode(diag, map, 'class', head[2][0] === '"' && head[3] ? head[3] : ref(head[2]), dn);
      if (NOTE_KINDS.has(n.kind) || n.kind === 'naryAssoc') { cur = null; continue; }
      n.kind = kind;
      if (head[1] === 'abstract') n.abstract = true;
      if (kind !== 'class') n.abstract = false;
      cur = n;
      continue;
    }
    if (cur) { addMember(t); continue; }
    if (head) { cur = ensureNode(diag, map, 'class', ref(head[2]), unquote(head[2])); continue; }
    warnings.push('Nem értelmezett sor: ' + t);
  }
  // az interfeszek es enumok nem kapnak felesleges mezoket
  for (const [c, A, B] of assocCls) {
    const cn = ensureNode(diag, map, 'class', c), a = map.get(A), b = map.get(B);
    const e = a && b && diag.edges.find(x => ['association', 'aggregation', 'composition'].includes(x.kind) && ((x.from === a.id && x.to === b.id) || (x.from === b.id && x.to === a.id)));
    if (e) e.assocClass = cn.id; else warnings.push('Nincs asszociáció ' + A + ' és ' + B + ' között (assocclass: ' + c + ').');
  }
  for (const n of diag.nodes) { if (!['class', 'interface', 'enum', 'datatype'].includes(n.kind)) continue; n.attrs = n.attrs || ''; n.ops = n.kind === 'enum' ? undefined : (n.ops || ''); if (n.ops === undefined) delete n.ops; }
  finish(diag);
}

function parseUseCase(diag, lines, warnings) {
  const map = new Map();
  const rels = [];
  let cur = null;
  for (const raw of lines) {
    const t = raw.trim();
    // a hasznalati eset alatti beljebb kezdett sorok: kiterjesztesi pontok
    if (/^\s/.test(raw) && cur) { cur.extPoints = (cur.extPoints ? cur.extPoints + '\n' : '') + t; continue; }
    cur = null;
    const th = TYPE_LINE.exec(t);
    if (th && ['actor', 'usecase', 'use case'].includes(th[1].toLowerCase())) {
      const kind = th[1].toLowerCase() === 'actor' ? 'actor' : 'usecase', dc = decl(th[2].trim());
      const n = ensureNode(diag, map, kind, dc.id, dc.name);
      if (kind === 'usecase') cur = n;
      continue;
    }
    if (noteLine(diag, map, th)) continue;
    const sp = splitArrow(t);
    if (sp) rels.push(sp); else warnings.push('Nem értelmezett sor: ' + t);
  }
  for (const r of rels) {
    const a = ensureNode(diag, map, 'usecase', r.a), b = ensureNode(diag, map, 'usecase', r.b);
    const lab = r.label.toLowerCase();
    const ext = /^extend(?:\s+(.+))?$/i.exec(r.label);
    if (r.tok === '..' || NOTE_KINDS.has(a.kind) || NOTE_KINDS.has(b.kind)) addEdge(diag, 'noteLink', a, b);
    else if (r.tok === '-') {
      if (a.kind === 'usecase' && b.kind === 'actor') addEdge(diag, 'association', b, a, { label: r.label }); else addEdge(diag, 'association', a, b, { label: r.label });
    } else if (r.tok === '..>' && lab === 'include') addEdge(diag, 'include', a, b);
    else if (r.tok === '..>' && ext) { const e = addEdge(diag, 'extend', a, b); if (ext[1]) e.extPoint = ext[1].trim(); }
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
    placeNotes(diag);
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
      const k = th[1].toLowerCase(), dc = decl(th[2].trim());
      const kind = k === 'note' || k === 'constraint' ? null : isState
        ? { state: 'state', composite: 'composite', terminate: 'terminate', history: 'shallowHistory', deephistory: 'deepHistory', entrypoint: 'entryPoint', exitpoint: 'exitPoint', submachine: 'submachine', choice: 'choice', decision: 'choice', fork: 'bar', join: 'bar', bar: 'bar', initial: 'initial', final: 'final' }[k]
        : { action: 'action', call: 'callBehavior', send: 'sendSignal', accept: 'acceptEvent', time: 'timeEvent', decision: 'decision', merge: 'decision', fork: 'bar', join: 'bar', bar: 'bar', object: 'object', datastore: 'dataStore', centralbuffer: 'centralBuffer', buffer: 'centralBuffer', parameter: 'activityParameter', inpin: 'inputPin', outpin: 'outputPin', valuepin: 'valuePin', initial: 'initial', final: 'final', flowfinal: 'flowfinal' }[k];
      if (kind) { ensureNode(diag, map, kind, dc.id, dc.name); continue; }
      if (noteLine(diag, map, th)) continue;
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
    return ensureNode(diag, map, defKind, name, name === '"[*]"' ? '[*]' : name);
  };
  // fork/join/decision nevek: a sav nev nelkul rajzolodik, az elek mukodnek nev alapjan
  for (const r of rels) {
    const a = resolve(r.a, false), b = resolve(r.b, true);
    if (r.tok === '..' || NOTE_KINDS.has(a.kind) || NOTE_KINDS.has(b.kind)) { addEdge(diag, 'noteLink', a, b); continue; }
    // aktivitasban a felirat eleji "interrupt": megszakito el
    const ir = !isState && /^(?:interrupt|«interrupt»)(?=\s|$)/i.exec(r.label);
    const e = addEdge(diag, isState ? 'transition' : (OBJECT_KINDS.has(a.kind) || OBJECT_KINDS.has(b.kind)) ? 'objectFlow' : 'flow', a, b, { label: ir ? r.label.slice(ir[0].length).trim() : r.label });
    if (ir) e.interrupting = true;
    // dontesbol indulo elen a zarojel nelkuli felirat is orfeltetel
    if (!isState && a.kind === 'decision') e.label = flowInput(e, e.label);
  }
  finish(diag);
}

function parseSequence(diag, lines, warnings) {
  const map = new Map();
  const msgs = [];
  for (const raw of lines) {
    const t = raw.trim();
    const th = TYPE_LINE.exec(t);
    if (th && ['participant', 'actor', 'class'].includes(th[1].toLowerCase())) { const dc = decl(th[2].trim()); const n = ensureNode(diag, map, 'lifeline', dc.id, dc.name); if (th[1].toLowerCase() === 'actor') n.actor = true; continue; }
    if (noteLine(diag, map, th)) continue;
    const sp = splitArrow(t);
    if (sp) msgs.push(sp); else warnings.push('Nem értelmezett sor: ' + t);
  }
  for (const m of msgs) { ensureNode(diag, map, 'lifeline', m.a); ensureNode(diag, map, 'lifeline', m.b); }
  let x = 40;
  for (const n of diag.nodes) { if (NOTE_KINDS.has(n.kind)) continue; layoutNode(n); n.x = x; n.y = 30; x += Math.max(n.w + 60, 170); }
  let y = 110;
  for (const m of msgs) {
    const a = map.get(m.a), b = map.get(m.b);
    if (m.tok === '..' || NOTE_KINDS.has(a.kind) || NOTE_KINDS.has(b.kind)) { addEdge(diag, 'noteLink', a, b); continue; }
    const reply = m.tok === '-->' || /^(return|visszat|válasz|valasz)/i.test(m.label);
    // «create» / «destroy» a felirat elejen: letrehozo / megszunteto uzenet
    const st = /^(?:«(create|destroy)»|<<(create|destroy)>>|(create|destroy))(?=\s|$)/i.exec(m.label || '');
    const kind = st ? (st[1] || st[2] || st[3]).toLowerCase() : reply ? 'reply' : m.tok === '->>' ? 'async' : 'sync';
    const e = makeEdge(kind, a.id, b.id);
    e.label = st ? m.label.slice(st[0].length).trim() : m.label; e.y = y;
    diag.edges.push(e);
    y += a === b ? 62 : 48;
  }
  diag.style = 'straight';
  placeNotes(diag);
}

function finish(diag) {
  for (const n of diag.nodes) layoutNode(n);
  autoLayout(diag);
  placeNotes(diag);
}

// ---------------------------------------------------------------- diagram -> szoveg
export function toDSL(diag) {
  const out = ['@' + diag.type];
  // azonosito elemenkent: az egyszeru, egyedi nev onmaga; kulonben idezojelben; azonos vagy ures nevnel kulon azonosito ("as")
  const SIMPLE = /^\p{L}[\p{L}\p{N}_]*$/u;
  const shown = n => NOTE_KINDS.has(n.kind) ? String(n.text || '') : String(n.name || '');
  const used = new Set(diag.nodes.map(shown)), taken = new Set();
  const PRE = { initial: 'kezdo', final: 'veg', flowfinal: 'vege', note: 'megj', constraint: 'kenyszer', bar: 'sav', decision: 'dontes', choice: 'dontes', naryAssoc: 'nary', entryPoint: 'belepes', exitPoint: 'kilepes', inputPin: 'pin', outputPin: 'pin', valuePin: 'pin' };
  const fresh = base => { let i = 1; while (used.has(base + '_' + i)) i += 1; used.add(base + '_' + i); return base + '_' + i; };
  const id = {}, head = {};
  // egyetlen kezdo- es vegpont: [*]
  const only = k => { const l = diag.nodes.filter(n => n.kind === k); return l.length === 1 && diag.edges.some(e => e.kind !== 'noteLink' && (k === 'initial' ? e.from : e.to) === l[0].id) && !shown(l[0]) ? l[0] : null; };
  const start = only('initial'), end = only('final');
  for (const n of diag.nodes) {
    const s = shown(n);
    if (n === start || n === end) { id[n.id] = '[*]'; continue; }
    if (s.trim() === s && s && !NOTE_KINDS.has(n.kind) && !taken.has(s) && !['initial', 'final', 'flowfinal'].includes(n.kind)) {
      taken.add(s);
      // a tipusszavak onmagukban ("interface") idezojelben: ne legyenek kulcsszonak nezhetok
      id[n.id] = head[n.id] = SIMPLE.test(s) && !/^(abstract|interface|enum|datatype)$/.test(s) ? s : quote(s);
    } else { id[n.id] = fresh(PRE[n.kind] || (SIMPLE.test(s) ? s : 'elem')); head[n.id] = quote(s) + ' as ' + id[n.id]; }
  }
  const nm = i => id[i], hd = n => head[n.id];
  const flowNames = nm;
  const lab = s => s ? ' : ' + String(s).replace(/\s*[\r\n]+\s*/g, ' ') : '';
  const notes = () => {
    for (const n of diag.nodes) if (NOTE_KINDS.has(n.kind)) out.push(n.kind + ': ' + hd(n));
    for (const e of diag.edges) if (e.kind === 'noteLink' && id[e.from] && id[e.to]) out.push(nm(e.from) + ' .. ' + nm(e.to));
  };
  switch (diag.type) {
    case 'class': {
      for (const n of diag.nodes.filter(x => ['class', 'interface', 'enum', 'datatype'].includes(x.kind))) {
        out.push((n.kind === 'interface' ? 'interface ' : n.kind === 'enum' ? 'enum ' : n.kind === 'datatype' ? 'datatype ' : n.abstract ? 'abstract ' : '') + hd(n));
        for (const l of String(n.attrs || '').split('\n')) if (l.trim()) out.push('  ' + l.trim());
        if (n.kind !== 'enum') for (const l of String(n.ops || '').split('\n')) if (l.trim()) out.push('  ' + l.trim());
      }
      for (const n of diag.nodes) if (n.kind === 'naryAssoc') out.push('nary: ' + hd(n));
      for (const e of diag.edges) {
        if (e.kind === 'noteLink') continue;
        const A = nm(e.from), B = nm(e.to);
        const ma = e.srcMult ? ' [' + e.srcMult + ']' : '', mb = e.tgtMult ? '[' + e.tgtMult + '] ' : '';
        const role = lab(e.tgtRole || e.label);
        switch (e.kind) {
          case 'generalization': out.push(A + ' -> ' + B); break;
          case 'realization': out.push(A + ' ..|> ' + B); break;
          case 'dependency': out.push(A + ' ..> ' + B + lab(e.label)); break;
          case 'aggregation': out.push(A + ma + ' o- ' + mb + B + role); break;
          case 'composition': out.push(A + ma + ' *- ' + mb + B + role); break;
          default: out.push(A + ma + ' - ' + mb + B + role);
        }
      }
      for (const e of diag.edges) if (e.assocClass && id[e.assocClass] && ['association', 'aggregation', 'composition'].includes(e.kind)) out.push('assocclass: ' + nm(e.assocClass) + ' = ' + nm(e.from) + ' - ' + nm(e.to));
      break;
    }
    case 'usecase':
      for (const n of diag.nodes) {
        if (n.kind === 'actor') out.push('actor: ' + hd(n));
        if (n.kind === 'usecase') { out.push('usecase: ' + hd(n)); for (const l of String(n.extPoints || '').split('\n')) if (l.trim()) out.push('  ' + l.trim()); }
      }
      for (const e of diag.edges) {
        if (e.kind === 'noteLink') continue;
        const A = nm(e.from), B = nm(e.to);
        if (e.kind === 'include') out.push(A + ' ..> ' + B + ' : include');
        else if (e.kind === 'extend') out.push(A + ' ..> ' + B + ' : extend' + (e.extPoint ? ' ' + e.extPoint : ''));
        else if (e.kind === 'generalization') out.push(A + ' -> ' + B);
        else out.push(A + ' - ' + B + lab(e.label));
      }
      break;
    case 'state':
      for (const n of diag.nodes) {
        const k = { state: 'state', composite: 'composite', terminate: 'terminate', shallowHistory: 'history', deepHistory: 'deephistory', entryPoint: 'entrypoint', exitPoint: 'exitpoint', submachine: 'submachine', choice: 'choice', bar: 'fork', initial: 'initial', final: 'final' }[n.kind];
        if (k && hd(n)) out.push(k + ': ' + hd(n));
      }
      for (const e of diag.edges) if (e.kind !== 'noteLink') out.push(flowNames(e.from) + ' -> ' + flowNames(e.to) + lab(e.label));
      break;
    case 'activity':
      for (const n of diag.nodes) {
        const k = { action: 'action', callBehavior: 'call', sendSignal: 'send', acceptEvent: 'accept', timeEvent: 'time', decision: 'decision', object: 'object', dataStore: 'datastore', centralBuffer: 'centralbuffer', activityParameter: 'parameter', inputPin: 'inpin', outputPin: 'outpin', valuePin: 'valuepin', bar: 'fork', initial: 'initial', final: 'final', flowfinal: 'flowfinal' }[n.kind];
        if (k && hd(n)) out.push(k + ': ' + hd(n));
      }
      for (const e of diag.edges) if (e.kind !== 'noteLink') out.push(flowNames(e.from) + ' -> ' + flowNames(e.to) + lab(e.interrupting ? ('interrupt ' + (e.label || '')).trim() : e.label));
      break;
    case 'sequence':
      for (const n of diag.nodes) if (n.kind === 'lifeline') out.push((n.actor ? 'actor: ' : 'participant: ') + hd(n));
      for (const e of diag.edges.filter(x => x.kind !== 'noteLink').sort((p, q) => (p.y || 0) - (q.y || 0)))
        out.push(nm(e.from) + (e.kind === 'reply' ? ' --> ' : e.kind === 'async' ? ' ->> ' : ' -> ') + nm(e.to) + lab(e.kind === 'destroy' || e.kind === 'create' ? (e.kind + ' ' + (e.label || '')).trim() : e.label));
      break;
  }
  notes();
  return out.join('\n') + '\n';
}
