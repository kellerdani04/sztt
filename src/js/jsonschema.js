// JSON-peldabol osztalydiagram: egy feladatkiiras gyakran tartalmaz "peldaadat" JSON-t, amely pontosan megadja az entitasokat,
// azok adatait es a hivatkozasokat (xxxId / xxxIds mezok). Ez determinisztikusan, AI nelkul is kiolvashato.
// DOM-fuggetlen (Node-ban tesztelheto).

// ---------------------------------------------------------------- JSON-blokkok kinyerese a szovegbol
function balancedEnd(text, start) {
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{') depth += 1;
    else if (c === '}') { depth -= 1; if (depth === 0) return i; }
  }
  return -1;
}


// PDF-bol masolt JSON-ba oldaltoreseknel fejlec / oldalszam sorok keveredhetnek ("Szoftvertechnologia ... II. hazi feladat", "10"): ezeket kiszurjuk.
const JSON_LINE = /^\s*(["{}\[\],]|true\b|false\b|null\b|-?\d)/;
function tryParse(t) { try { return JSON.parse(t.replace(/,\s*([}\]])/g, '$1')); } catch (e) { return null; } }
function parseLenient(raw) {
  let o = tryParse(raw);
  if (o) return o;
  const lines = raw.split('\n');
  const jsonish = lines.filter(l => !l.trim() || JSON_LINE.test(l));
  o = tryParse(jsonish.join('\n'));
  if (o) return o;
  // onallo szamot tartalmazo sorok (oldalszam) is kiesnek
  const noNums = jsonish.filter(l => !/^\s*-?\d+(\.\d+)?\s*$/.test(l));
  return tryParse(noNums.join('\n'));
}

function hasEntityArrays(o) {
  return o && typeof o === 'object' && !Array.isArray(o) &&
    Object.values(o).some(v => Array.isArray(v) && v.length && v.every(x => x && typeof x === 'object' && !Array.isArray(x)));
}

export function extractJson(text) {
  const blocks = [];
  const ranges = [];
  let i = 0;
  const s = String(text || '');
  while (i < s.length) {
    const open = s.indexOf('{', i);
    if (open < 0) break;
    const end = balancedEnd(s, open);
    if (end < 0) break;
    const raw = s.slice(open, end + 1);
    const obj = parseLenient(raw);
    if (hasEntityArrays(obj)) { blocks.push(obj); ranges.push([open, end + 1]); i = end + 1; } else i = open + 1;
  }
  let narrative = s;
  for (const [a, b] of ranges.slice().reverse()) narrative = narrative.slice(0, a) + narrative.slice(b);
  // a JSON-t bevezeto "Példa adatsor ..." sorok is elhagyhatok (nem a rendszer leirasa)
  narrative = narrative.replace(/Példa adatsor[\s\S]*?(?=\n[^\n]*\n|$)/g, '').replace(/\n{3,}/g, '\n\n').trim();
  return { blocks, narrative };
}

// ---------------------------------------------------------------- nevek
const cap = (w) => w.charAt(0).toUpperCase() + w.slice(1);
export function singular(key) {
  let w = String(key);
  if (/ies$/i.test(w) && w.length > 4) w = w.slice(0, -3) + 'y';
  else if (/(ss|us|is)$/i.test(w)) { /* marad */ }
  else if (/(sses|xes|ches|shes)$/i.test(w)) w = w.slice(0, -2);
  else if (/s$/i.test(w)) w = w.slice(0, -1);
  else if (/List$/.test(w)) w = w + 'Entry';
  return cap(w);
}
const lower = (s) => String(s).toLowerCase();

function valueType(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'boolean') return 'boolean';
  if (typeof v === 'number') return Number.isInteger(v) ? 'int' : 'double';
  if (typeof v === 'string') {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v)) return 'LocalDateTime';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return 'LocalDate';
    return 'String';
  }
  if (Array.isArray(v)) return 'List';
  return 'Object';
}

// ---------------------------------------------------------------- szerkezet
export function analyzeJson(blocks) {
  const entities = new Map();   // Class -> {name, key, rows[]}
  for (const b of blocks) {
    for (const [key, v] of Object.entries(b)) {
      if (!Array.isArray(v) || !v.length || !v.every(x => x && typeof x === 'object' && !Array.isArray(x))) continue;
      const name = singular(key);
      if (!entities.has(name)) entities.set(name, { name, key, rows: [] });
      entities.get(name).rows.push(...v);
    }
  }
  const list = [...entities.values()];
  // mezok (sorrend: elso elofordulas), tipusok, null-ok
  for (const e of list) {
    e.fields = new Map();
    for (const r of e.rows) {
      for (const [k, v] of Object.entries(r)) {
        if (!e.fields.has(k)) e.fields.set(k, { type: null, nulls: 0, count: 0, values: [] });
        const f = e.fields.get(k);
        f.count += 1;
        const t = valueType(v);
        if (t === null) f.nulls += 1;
        else if (!f.type || (f.type === 'int' && t === 'double')) f.type = t;
        f.values.push(v);
      }
    }
    for (const [k, f] of e.fields) f.optional = f.nulls > 0 || f.count < e.rows.length;
    // sajat azonosito (PK): "id" vagy az elso, csupa kulonbozo erteku xxxId mezo
    e.pk = null;
    if (e.fields.has('id')) e.pk = 'id';
    else for (const [k, f] of e.fields) { if (/Id$/.test(k) && new Set(f.values.map(String)).size === f.values.length && f.nulls === 0) { e.pk = k; break; } }
  }
  // hivatkozasok (FK): xxxId / xxxIds
  const rels = [];
  const byLower = new Map(list.map(e => [lower(e.name), e]));
  const resolve = (base, values) => {
    const b = lower(base.replace(/Ids?$/, ''));
    if (byLower.has(b)) return byLower.get(b);
    for (const e of list) if (lower(e.name).endsWith(b) && b.length >= 3) return e;
    // ertek alapjan: melyik entitas azonositoi kozott szerepelnek az ertekek (csak szoveges azonositoknal egyertelmu)
    const vals = values.flatMap(v => Array.isArray(v) ? v : [v]).filter(v => v !== null && v !== undefined).map(String);
    if (!vals.length || vals.every(v => /^\d+$/.test(v))) return null;
    let best = null, bs = 0;
    for (const e of list) {
      if (!e.pk) continue;
      const ids = new Set(e.fields.get(e.pk).values.map(String));
      const hit = vals.filter(v => ids.has(v)).length;
      if (hit > bs) { bs = hit; best = e; }
    }
    return bs === vals.length ? best : null;
  };
  for (const e of list) {
    for (const [k, f] of e.fields) {
      if (k === e.pk || k === 'id' || !/Ids?$/.test(k)) continue;
      const target = resolve(k, f.values);
      if (!target) continue;
      const many = /Ids$/.test(k) || f.values.some(Array.isArray);
      const role = k.replace(/Ids?$/, '') + (many ? 's' : '');
      rels.push({ from: e, to: target, field: k, role, many, optional: f.optional });
      f.fk = true;
    }
  }
  return { entities: list, rels };
}

export function jsonToDsl(blocks) {
  const a = analyzeJson(blocks);
  if (!a.entities.length) return null;
  const out = ['@class'];
  for (const e of a.entities) {
    out.push(e.name);
    let n = 0;
    for (const [k, f] of e.fields) {
      if (f.fk || n >= 10) continue;
      out.push('  -' + k + ': ' + (f.type || 'String'));
      n += 1;
    }
  }
  for (const r of a.rels) {
    const same = r.from === r.to;
    const ma = '0..*';
    const mb = r.many ? '1..*' : (r.optional ? '0..1' : '1');
    out.push(r.from.name + ' [' + ma + '] - [' + mb + '] ' + r.to.name + ' : ' + r.role);
    void same;
  }
  return { dsl: out.join('\n') + '\n', entities: a.entities.map(e => e.name), relations: a.rels.length };
}
