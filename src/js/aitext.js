// A leirasbol-generalas szovegfeldolgozasa (DOM-fuggetlen, Node-ban is tesztelheto):
// hosszu leiras reszekre bontasa, az AI-kimenet megtisztitasa (ismetlodesek, levagott sor), reszek osszefuzese.

const LETTER = '\\p{L}[\\p{L}\\p{N}_]*';
const REL = new RegExp('^(' + LETTER + ')(?:\\s*\\[[^\\]]*\\])?\\s+(\\.\\.\\|>|\\.\\.>|\\*-|o-|->|-)\\s+(?:\\[[^\\]]*\\]\\s*)?(' + LETTER + ')\\s*(?::\\s*(.*))?$', 'u');
const HEAD = new RegExp('^(abstract|interface|enum)?\\s*(' + LETTER + ')$', 'u');
const MEMBER = new RegExp('^([+\\-#~]?)\\s*(' + LETTER + ')\\s*(\\(.*?\\))?\\s*(?::\\s*(.*))?$', 'u');
const TYPE_LINE = /^(actor|usecase|state|participant|action|decision|merge|fork|join|object)\s*:\s*(.+)$/iu;

export const MAX_MEMBERS = 12;   // tagok osztalyonkent (attributum / muvelet kulon) - ennel tobb gyakorlatilag mindig modell-ismetlodes

export function key(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

// ---------------------------------------------------------------- leiras darabolasa
// A modellt rovid (nehany mondatos) leirasokon tanitottuk: a hosszu szoveget bekezdes-/mondathatarnal darabokra bontjuk.
export function splitDescription(text, maxChars) {
  maxChars = maxChars || 900;
  const clean = String(text || '').replace(/\r/g, '').trim();
  if (clean.length <= maxChars * 1.25) return [clean];
  // mondatokra bontas (a bekezdeshatar is mondathatar)
  const units = [];
  for (const para of clean.split(/\n+/)) {
    const p = para.trim();
    if (!p) continue;
    const sentences = p.match(/[^.!?…]+(?:[.!?…]+["”')\]]*|$)\s*/gu) || [p];
    for (const s of sentences) { const t = s.trim(); if (t) units.push({ t, para: units.length === 0 ? 0 : -1 }); }
    if (units.length) units[units.length - 1].end = true;   // bekezdes vege
  }
  const parts = [];
  let cur = '';
  for (const u of units) {
    if (cur && (cur.length + u.t.length + 1) > maxChars) { parts.push(cur); cur = ''; }
    cur += (cur ? ' ' : '') + u.t;
    if (cur.length > maxChars * 1.1 && u.end) { parts.push(cur); cur = ''; }
  }
  if (cur) parts.push(cur);
  // a tul rovid utolso darab az elozohoz kerul
  if (parts.length > 1 && parts[parts.length - 1].length < maxChars * 0.25) {
    const last = parts.pop();
    parts[parts.length - 1] += ' ' + last;
  }
  return parts;
}

// ---------------------------------------------------------------- elemzes (szerkezetre bontas)
function lines(dsl) {
  return String(dsl || '').replace(/\r/g, '').split('\n').filter(l => l.trim() !== '' && !/^\s*```/.test(l) && !/^\s*@\w+\s*$/.test(l));
}
export function typeOf(dsl) {
  const m = String(dsl || '').match(/^\s*@(class|usecase|state|sequence|activity)\b/m);
  if (m) return m[1];
  if (/^\s*participant\s*:/im.test(dsl)) return 'sequence';
  if (/^\s*(actor|usecase)\s*:/im.test(dsl)) return 'usecase';
  if (/^\s*state\s*:/im.test(dsl)) return 'state';
  if (/^\s*(action|decision|fork|join|merge)\s*:/im.test(dsl)) return 'activity';
  return 'class';
}

function parseClass(dsl) {
  const classes = new Map();        // key -> {name, prefix, attrs[], ops[]}
  const rels = [];
  let cur = null;
  const get = (name) => { const k = key(name); if (!classes.has(k)) classes.set(k, { name, prefix: '', attrs: [], ops: [] }); return classes.get(k); };
  for (const raw of lines(dsl)) {
    const t = raw.trim();
    const indented = /^\s/.test(raw);
    const rel = REL.exec(t);
    if (rel) { rels.push({ raw: t, a: rel[1], tok: rel[2], b: rel[3] }); cur = null; continue; }
    const head = HEAD.exec(t);
    if (head && !indented) { cur = get(head[2]); if (head[1]) cur.prefix = cur.prefix === 'abstract' || head[1] === 'abstract' ? 'abstract' : head[1]; continue; }
    if (!cur) continue;
    const m = MEMBER.exec(t);
    if (cur.prefix === 'enum') { cur.attrs.push({ k: key(t), text: t }); continue; }
    if (!m) continue;
    const isOp = m[3] !== undefined;
    (isOp ? cur.ops : cur.attrs).push({ k: key(m[2]), text: t });
  }
  return { classes, rels, last: cur };   // last: a kimenet vegen nyitott osztaly (ha nem kapcsolat-sor zarta)
}

// ---------------------------------------------------------------- megtisztitas
// - levagott utolso sor eldobasa (ha a modell a token-korlatnal megallt)
// - azonos tagok es kapcsolatok ismetlodesenek eltavolitasa, tagok szamanak korlatozasa
export function sanitizeDsl(dsl, truncated) {
  let removed = 0;
  let src = String(dsl || '').replace(/\r/g, '');
  if (truncated) {
    const ls = src.replace(/\s+$/, '').split('\n');
    ls.pop(); removed += 1;
    src = ls.join('\n');
  }
  const type = typeOf(src);
  if (type === 'class') {
    const { classes, rels, last } = parseClass(src);
    // csonka kimenetnel az utolso (feltehetoen ismetlodo ciklusba kerult) osztalyt eldobjuk
    if (truncated && last && classes.size > 0) { classes.delete(key(last.name)); removed += 1 + last.attrs.length + last.ops.length; }
    const out = ['@class'];
    for (const c of classes.values()) {
      out.push((c.prefix ? c.prefix + ' ' : '') + c.name);
      for (const list of [c.attrs, c.ops]) {
        const seen = new Set();
        let n = 0;
        for (const m of list) {
          if (seen.has(m.k) || n >= MAX_MEMBERS) { removed += 1; continue; }
          seen.add(m.k); n += 1;
          out.push('  ' + m.text);
        }
      }
    }
    const seenRel = new Set();
    for (const r of rels) {
      const k = key(r.a) + '|' + r.tok + '|' + key(r.b);
      if (seenRel.has(k) || key(r.a) === key(r.b) && r.tok !== '-') { removed += 1; continue; }
      seenRel.add(k); out.push(r.raw);
    }
    return { dsl: out.join('\n') + '\n', removed, type };
  }
  // egyeb tipusok: egymas utani azonos sorok es pontos duplikatumok (a szekvencia uzenetei ismetlodhetnek, ott csak az egymas utaniak)
  const out = [];
  const seen = new Set();
  let prev = null;
  for (const l of lines(src)) {
    const n = l.trim().replace(/\s+/g, ' ');
    if (type === 'sequence') { if (n === prev) { removed += 1; continue; } }
    else if (seen.has(n)) { removed += 1; continue; }
    seen.add(n); prev = n; out.push(l.trimEnd());
  }
  return { dsl: '@' + type + '\n' + out.join('\n') + '\n', removed, type };
}

// ---------------------------------------------------------------- reszek osszefuzese
export function mergeDsl(parts) {
  const cleaned = parts.map(p => (typeof p === 'string' ? { text: p, truncated: false } : p)).map(p => sanitizeDsl(p.text, p.truncated));
  const type = cleaned.length ? cleaned[0].type : 'class';
  let removed = cleaned.reduce((s, c) => s + c.removed, 0);
  if (type === 'class') {
    const all = new Map();
    const rels = [];
    for (const c of cleaned) {
      const p = parseClass(c.dsl);
      for (const [k, v] of p.classes) {
        if (!all.has(k)) all.set(k, { name: v.name, prefix: v.prefix, attrs: [], ops: [] });
        const t = all.get(k);
        if (v.prefix && (!t.prefix || v.prefix === 'abstract')) t.prefix = v.prefix;
        for (const f of ['attrs', 'ops']) for (const m of v[f]) { if (!t[f].some(x => x.k === m.k)) t[f].push(m); else removed += 1; }
      }
      for (const r of p.rels) rels.push(r);
    }
    // a kis modell tul gyakran jelol "abstract"-nak minden osztalyt: csak az marad absztrakt, amelynek van leszarmazottja
    const parents = new Set(rels.filter(r => r.tok === '->').map(r => key(r.b)));
    for (const [k, c] of all) if (c.prefix === 'abstract' && !parents.has(k)) c.prefix = '';
    const canon = (n) => (all.get(key(n)) || { name: n }).name;
    const out = ['@class'];
    for (const c of all.values()) {
      out.push((c.prefix ? c.prefix + ' ' : '') + c.name);
      for (const list of [c.attrs.slice(0, MAX_MEMBERS), c.ops.slice(0, MAX_MEMBERS)]) for (const m of list) out.push('  ' + m.text);
    }
    // egy elempar kozott egyetlen kapcsolat marad (a legjellemzobb: megvalositas > oroklés > kompozicio > aggregacio > asszociacio > fuggoseg); a zajos modell tobbszor is osszeköti ugyanazt a parat
    const PRI = { '..|>': 6, '->': 5, '*-': 4, 'o-': 3, '-': 2, '..>': 1 };
    const best = new Map();
    for (const r of rels) { const pk = [key(r.a), key(r.b)].sort().join('|'); const cur = best.get(pk); if (!cur || (PRI[r.tok] || 0) > (PRI[cur.tok] || 0)) best.set(pk, r); }
    const seenRel = new Set();
    for (const r of rels) {
      const k = key(r.a) + '|' + r.tok + '|' + key(r.b);
      const kr = key(r.b) + '|' + r.tok + '|' + key(r.a);
      const pk = [key(r.a), key(r.b)].sort().join('|');
      if (key(r.a) !== key(r.b) && best.get(pk) !== r) { removed += 1; continue; }
      if (seenRel.has(k) || (r.tok === '-' && seenRel.has(kr))) { removed += 1; continue; }
      seenRel.add(k);
      out.push(r.raw.replace(new RegExp('^' + r.a + '\\b'), canon(r.a)).replace(new RegExp('(\\s)' + r.b + '(\\s*(?::.*)?)$'), '$1' + canon(r.b) + '$2'));
    }
    return { dsl: out.join('\n') + '\n', removed, type };
  }
  const seen = new Set();
  const out = ['@' + type];
  for (const c of cleaned) {
    for (const l of lines(c.dsl)) {
      const n = l.trim().replace(/\s+/g, ' ');
      if (type !== 'sequence') { if (seen.has(n)) { removed += 1; continue; } seen.add(n); }
      else if (TYPE_LINE.test(n)) { if (seen.has(n)) { removed += 1; continue; } seen.add(n); }
      out.push(l.trimEnd());
    }
  }
  return { dsl: out.join('\n') + '\n', removed, type };
}

// ---------------------------------------------------------------- diagnosztika
export function analyzeDsl(dsl) {
  const type = typeOf(dsl);
  const res = { type, classes: 0, maxMembers: 0, relations: 0, repeated: 0 };
  if (type === 'class') {
    const p = parseClass(dsl);
    res.classes = p.classes.size; res.relations = p.rels.length;
    for (const c of p.classes.values()) {
      res.maxMembers = Math.max(res.maxMembers, c.attrs.length, c.ops.length);
      for (const list of [c.attrs, c.ops]) { const s = new Set(); for (const m of list) { if (s.has(m.k)) res.repeated += 1; s.add(m.k); } }
    }
  } else res.relations = lines(dsl).filter(l => /->|-/.test(l)).length;
  res.suspicious = res.maxMembers > MAX_MEMBERS || res.repeated > 3;
  return res;
}
