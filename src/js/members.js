// Osztalytagok (attributumok, muveletek) es tipusok: feldolgozas, formazas, ellenorzes, a projekt sajat tipusai.
export const PRIMITIVES = ['String', 'int', 'long', 'short', 'byte', 'double', 'float', 'boolean', 'char', 'Date', 'Object'];
export const COLLECTIONS = ['List', 'Set', 'Collection', 'Map'];
export const VISIBILITY = [['+', '+ public'], ['-', '- private'], ['#', '# protected'], ['~', '~ package']];
const ID = /^[\p{L}_][\p{L}\p{N}_]*$/u;
const CLASSIFIERS = ['class', 'interface', 'enum', 'datatype'];

export function isIdentifier(s) { return ID.test(String(s || '')); }

// a projekt sajat tipusai (osztaly, interfesz, enum, adattipus az osztalydiagramokon): nev -> fajta
export function projectTypes(project) {
  const m = new Map();
  for (const d of (project && project.diagrams) || []) {
    if (d.type !== 'class') continue;
    for (const n of d.nodes) if (CLASSIFIERS.includes(n.kind) && String(n.name || '').trim()) m.set(String(n.name).trim(), n.kind);
  }
  return m;
}
// a tipusvalaszto listaja: beepitett tipusok, gyujtemenyek, majd a projekt sajat tipusai
export function typeChoices(known, forReturn) {
  const own = [...known.keys()].sort((a, b) => a.localeCompare(b, 'hu'));
  return [...(forReturn ? ['void'] : []), ...PRIMITIVES, ...own, ...own.slice(0, 6).map(t => 'List<' + t + '>'), 'List<String>'];
}

// vesszovel elvalasztott lista a legfelso szinten (a <...> es (...) belsejet nem vagja szet)
export function splitTop(s) {
  const out = [];
  let depth = 0, cur = '';
  for (const c of String(s)) {
    if (c === '<' || c === '(' || c === '[') depth++;
    else if (c === '>' || c === ')' || c === ']') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  if (cur.trim() || out.length) out.push(cur.trim());
  return out;
}

// tipus ellenorzese: null = rendben, kulonben a hiba leirasa
export function checkType(type, known, allowVoid) {
  const t = String(type || '').trim();
  if (!t) return 'Hiányzik a típus.';
  if (/\[\s*\]$/.test(t)) return checkType(t.replace(/\[\s*\]$/, ''), known, false);
  const g = /^([\p{L}_][\p{L}\p{N}_]*)\s*<(.*)>$/u.exec(t);
  if (g) {
    if (!COLLECTIONS.includes(g[1]) && !known.has(g[1])) return 'Ismeretlen típus: ' + g[1] + '.';
    const args = splitTop(g[2]);
    if (g[1] === 'Map' && args.length !== 2) return 'A Map két típusparamétert vár: Map<Kulcs, Érték>.';
    if (COLLECTIONS.includes(g[1]) && g[1] !== 'Map' && args.length !== 1) return 'A(z) ' + g[1] + ' egy típusparamétert vár, pl. ' + g[1] + '<String>.';
    for (const a of args) { const e = checkType(a, known, false); if (e) return e; }
    return null;
  }
  if (t === 'void') return allowVoid ? null : 'A void csak művelet visszatérési típusa lehet.';
  if (PRIMITIVES.includes(t) || known.has(t)) return null;
  if (!ID.test(t)) return 'Érvénytelen típus: „' + t + '”.';
  return 'Ismeretlen típus: ' + t + ' (válassz a listából, vagy hozz létre ilyen nevű osztályt).';
}

export function checkMult(m) {
  const s = String(m || '').trim();
  if (!s) return null;
  const r = /^(\d+|\*)(?:\s*\.\.\s*(\d+|\*))?$/.exec(s);
  if (!r) return 'Érvénytelen multiplicitás: „' + s + '” (pl. 1, 0..1, 1..*, *).';
  if (r[2] !== undefined && r[1] === '*') return 'Érvénytelen multiplicitás: az alsó határ nem lehet *.';
  if (r[2] !== undefined && r[2] !== '*' && +r[1] > +r[2]) return 'Érvénytelen multiplicitás: az alsó határ nagyobb a felsőnél.';
  return null;
}

// ---------------------------------------------------------------- attributum: "- /nev : Tipus [1..*] = kezdoertek {readOnly}"
const ATTR = /^\s*([+\-#~])?\s*(\/)?\s*([^\s:=[{(]+)\s*(?::\s*([^=[{]*?))?\s*(?:\[([^\]]*)\])?\s*(?:=\s*([^{]*?))?\s*(\{[^}]*\})?\s*$/u;
export function parseAttr(line) {
  const m = ATTR.exec(String(line || ''));
  if (!m) return null;
  return { vis: m[1] || '', derived: !!m[2], name: m[3], type: (m[4] || '').trim(), mult: (m[5] || '').trim(), init: (m[6] || '').trim(), props: m[7] || '' };
}
export function formatAttr(a) {
  return (a.vis || '-') + ' ' + (a.derived ? '/' : '') + String(a.name || '').trim() + ' : ' + (String(a.type || '').trim() || 'String')
    + (String(a.mult || '').trim() ? ' [' + a.mult.trim() + ']' : '') + (String(a.init || '').trim() ? ' = ' + a.init.trim() : '') + (a.props ? ' ' + a.props : '');
}

// ---------------------------------------------------------------- muvelet: "+ nev(a : int, b : String) : Tipus"
const OP = /^\s*([+\-#~])?\s*([^\s(:]+)\s*\((.*)\)\s*(?::\s*(.*?))?\s*(\{[^}]*\})?\s*$/u;
export function parseOp(line) {
  const m = OP.exec(String(line || ''));
  if (!m) return null;
  return { vis: m[1] || '', name: m[2], params: m[3].trim(), ret: (m[4] || '').trim(), props: m[5] || '' };
}
export function formatOp(o) {
  const ret = String(o.ret || '').trim();
  return (o.vis || '+') + ' ' + String(o.name || '').trim() + '(' + String(o.params || '').trim() + ')' + (ret ? ' : ' + ret : '') + (o.props ? ' ' + o.props : '');
}
// parameter: "[in|out|inout] nev : Tipus [= alapertek]"
export function parseParams(s) {
  return splitTop(s).filter(Boolean).map(p => {
    const m = /^(?:(in|out|inout)\s+)?([^\s:=]+)\s*(?::\s*([^=]*?))?\s*(?:=\s*(.*))?$/u.exec(p);
    return m ? { text: p, dir: m[1] || '', name: m[2], type: (m[3] || '').trim(), def: (m[4] || '').trim() } : { text: p, bad: true };
  });
}

export function formatParam(p) {
  if (p.bad) return String(p.text || '').trim();
  const type = String(p.type || '').trim(), def = String(p.def || '').trim();
  return (p.dir ? p.dir + ' ' : '') + String(p.name || '').trim() + (type ? ' : ' + type : '') + (def ? ' = ' + def : '');
}
// a parameterek tipuslistaja csoportokban: beepitett tipusok, a projekt sajat tipusai, gyujtemenyek
export function typeGroups(known) {
  const own = [...known.keys()].sort((a, b) => a.localeCompare(b, 'hu'));
  return [['Alaptípusok', PRIMITIVES], ['A projekt típusai', own], ['Gyűjtemények', ['String', ...own].map(t => 'List<' + t + '>')]].filter(g => g[1].length);
}

// ---------------------------------------------------------------- egy osztaly tagjainak ellenorzese
// eredmeny: { attrs: [hiba|null soronkent], ops: [...], count }; a sorok a nem ures sorok sorrendjeben
export function lines(s) { return String(s || '').split('\n').filter(l => l.trim()); }
export function checkAttrLines(list, known, isEnum) {
  const seen = new Set();
  return list.map(l => {
    if (isEnum) {
      const v = l.trim().replace(/[,;]$/, '');
      if (!ID.test(v)) return 'Érvénytelen literál: „' + v + '” (betűvel kezdődő név, szóköz nélkül).';
      if (seen.has(v)) return 'Ismétlődő literál: ' + v + '.';
      seen.add(v); return null;
    }
    const a = parseAttr(l);
    if (!a) return 'Nem értelmezhető sor. Alakja: - név : Típus';
    if (!ID.test(a.name)) return 'Érvénytelen név: „' + a.name + '” (betűvel kezdődik, szóköz és írásjel nélkül).';
    if (seen.has(a.name)) return 'Ismétlődő attribútumnév: ' + a.name + '.';
    seen.add(a.name);
    return checkType(a.type || 'String', known, false) || checkMult(a.mult);
  });
}
export function checkOpLines(list, known) {
  const seen = new Set();
  return list.map(l => {
    const o = parseOp(l);
    if (!o) return 'Nem értelmezhető sor. Alakja: + név(param : Típus) : Típus';
    if (!ID.test(o.name)) return 'Érvénytelen műveletnév: „' + o.name + '”.';
    const ps = parseParams(o.params), names = new Set();
    for (const p of ps) {
      if (p.bad || !ID.test(p.name)) return 'Érvénytelen paraméter: „' + p.text + '” (alakja: név : Típus).';
      if (names.has(p.name)) return 'Ismétlődő paraméternév: ' + p.name + '.';
      names.add(p.name);
      if (!p.type) return 'A(z) ' + p.name + ' paraméternek nincs típusa (alakja: ' + p.name + ' : Típus).';
      const e = checkType(p.type, known, false);
      if (e) return 'Paraméter (' + p.name + '): ' + e;
    }
    if (o.ret) { const e = checkType(o.ret, known, true); if (e) return 'Visszatérési típus: ' + e; }
    const sig = o.name + '(' + ps.map(p => p.type.replace(/\s+/g, '')).join(',') + ')';
    if (seen.has(sig)) return 'Ismétlődő művelet (azonos név és paramétertípusok): ' + sig + '.';
    seen.add(sig);
    return null;
  });
}
export function memberErrors(n, known) {
  if (!CLASSIFIERS.includes(n.kind)) return { attrs: [], ops: [], count: 0 };
  const attrs = checkAttrLines(lines(n.attrs), known, n.kind === 'enum');
  const ops = n.kind === 'enum' ? [] : checkOpLines(lines(n.ops), known);
  return { attrs, ops, count: attrs.filter(Boolean).length + ops.filter(Boolean).length };
}

// ---------------------------------------------------------------- osztaly muveletei (orokolt es interfeszbol szarmazo is)
export function findClassifier(project, name) {
  for (const d of project.diagrams) if (d.type === 'class') { const n = d.nodes.find(x => CLASSIFIERS.includes(x.kind) && String(x.name || '').trim() === name); if (n) return { d, n }; }
  return null;
}
export function operationsOf(project, name) {
  const out = [], seen = new Set(), todo = [name];
  while (todo.length) {
    const cur = todo.shift();
    if (seen.has(cur)) continue;
    seen.add(cur);
    for (const d of project.diagrams) {
      if (d.type !== 'class') continue;
      const n = d.nodes.find(x => CLASSIFIERS.includes(x.kind) && String(x.name || '').trim() === cur);
      if (!n) continue;
      for (const l of lines(n.ops)) { const o = parseOp(l); if (o && !out.some(x => x.name === o.name && x.params === o.params)) out.push(Object.assign(o, { owner: cur })); }
      for (const e of d.edges) if ((e.kind === 'generalization' || e.kind === 'realization') && e.from === n.id) { const p = d.nodes.find(x => x.id === e.to); if (p && p.name) todo.push(String(p.name).trim()); }
    }
  }
  return out;
}

// ---------------------------------------------------------------- eletvonal / objektum: "nev : Tipus"
export function splitInstance(s) {
  const t = String(s || ''), i = t.indexOf(':');
  return i < 0 ? { obj: t.trim(), type: '' } : { obj: t.slice(0, i).trim(), type: t.slice(i + 1).trim() };
}
export function joinInstance(obj, type) {
  obj = String(obj || '').trim(); type = String(type || '').trim();
  return type ? (obj ? obj + ' : ' + type : ': ' + type) : obj;
}
// uzenet felirata -> muvelet neve ("szamol(a, 2)" -> "szamol"; "x = szamol(a)" -> "szamol")
export function messageOpName(label) {
  const m = /^\s*(?:[\p{L}_][\p{L}\p{N}_]*\s*:?=\s*)?([\p{L}_][\p{L}\p{N}_]*)\s*\(/u.exec(String(label || ''));
  return m ? m[1] : null;
}

// ---------------------------------------------------------------- atnevezett tipus atvezetese a projekten
// (attributumok es parameterek tipusa, visszateresi tipus, eletvonalak es objektumok tipusa)
export function renameType(project, from, to) {
  from = String(from || '').trim(); to = String(to || '').trim();
  if (!from || !to || from === to || !ID.test(from)) return 0;
  const re = new RegExp('(?<![\\p{L}\\p{N}_])' + from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}_])', 'gu');
  let count = 0;
  const after = (s, i) => { if (i < 0) return s; const r = s.slice(0, i) + s.slice(i).replace(re, () => { count++; return to; }); return r; };
  for (const d of project.diagrams) for (const n of d.nodes) {
    if (d.type === 'class' && (n.kind === 'class' || n.kind === 'interface' || n.kind === 'datatype')) {
      n.attrs = String(n.attrs || '').split('\n').map(l => after(l, l.indexOf(':'))).join('\n');
      if (n.ops !== undefined) n.ops = String(n.ops || '').split('\n').map(l => after(l, l.indexOf('('))).join('\n');
    } else if (n.kind === 'lifeline' || n.kind === 'object') {
      const s = String(n.name || ''), i = s.indexOf(':');
      if (i >= 0) n.name = after(s, i);
    }
  }
  return count;
}
