// Modell-ellenorzes: a diagramok UML-szabalyai (az "Ellenorzes" panel listaja). A vasznon jelolt hibakat
// (hibas osztalytag, ismeretlen eletvonal-osztaly stb.) az alkalmazas teszi hozza; ez a modul ezeken tuli szabalyokat nez.
// Eredmeny: [{ diag, id, level: 'error' | 'warn', msg }]; az id null, ha a hiba az egesz diagramra vonatkozik.
import { NODE_KINDS, PIN_KINDS, ASSOC_KINDS, aggOf, memberMods, canHost } from './model.js';
import { lines, parseOp } from './members.js';

const CLS = ['class', 'interface', 'enum', 'datatype'];
const mid = n => ({ x: n.x + n.w / 2, y: n.y + n.h / 2 });
// a keret tartalmazza-e az elemet (az elem kozeppontja a kereten belul)
const within = (f, n) => { const c = mid(n); return f.id !== n.id && c.x > f.x && c.x < f.x + f.w && c.y > f.y && c.y < f.y + f.h; };
const nm = n => String(n.name || '').trim();
const label = n => nm(n) ? '„' + nm(n) + '”' : NODE_KINDS[n.kind].label;
const hasGuard = e => /\[[^\]]*\S[^\]]*\]/.test(String(e.label || ''));

export function validateProject(project) {
  const out = [];
  for (const d of project.diagrams) {
    const add = (id, level, msg) => out.push({ diag: d.id, id: id || null, level, msg });
    const rule = RULES[d.type];
    if (rule) rule(d, add);
    // hivatkozas masik diagramra (alallapotgep, viselkedeshivas, ref fragmens)
    for (const n of d.nodes) {
      const refKind = n.kind === 'submachine' ? 'state' : n.kind === 'callBehavior' ? 'activity' : n.kind === 'fragment' && n.operator === 'ref' ? 'sequence' : null;
      if (!refKind) continue;
      if (!n.ref) { if (n.kind === 'submachine') add(n.id, 'warn', label(n) + ': nincs megadva, melyik állapotgépet tartalmazza (Tulajdonságok → Hivatkozott állapotgép).'); continue; }
      const t = project.diagrams.find(x => x.id === n.ref);
      if (!t) add(n.id, 'error', label(n) + ': a hivatkozott diagram már nincs a projektben.');
      else if (t.type !== refKind) add(n.id, 'error', label(n) + ': a hivatkozott diagram („' + t.name + '”) nem megfelelő típusú.');
      else if (t.id === d.id) add(n.id, 'warn', label(n) + ': saját diagramjára hivatkozik.');
    }
  }
  return out;
}

const RULES = {
  class(d, add) {
    const byId = new Map(d.nodes.map(n => [n.id, n]));
    const cls = d.nodes.filter(n => CLS.includes(n.kind));
    const seen = new Set();
    for (const n of cls) {
      if (!nm(n)) { add(n.id, 'warn', NODE_KINDS[n.kind].label + ' név nélkül.'); continue; }
      if (seen.has(nm(n))) add(n.id, 'warn', label(n) + ' kétszer szerepel ezen a diagramon.');
      seen.add(nm(n));
      if (n.kind === 'enum' && !lines(n.attrs).length) add(n.id, 'warn', label(n) + ': a felsorolásnak nincs literálja.');
      if (n.kind === 'class' && !n.abstract) {
        const abs = lines(n.ops).map(parseOp).filter(o => o && memberMods(o.props).abstract).map(o => o.name + '()');
        if (abs.length) add(n.id, 'error', label(n) + ': absztrakt művelete van (' + abs.join(', ') + '), ezért az osztálynak is absztraktnak kell lennie.');
      }
    }
    const gen = d.edges.filter(e => e.kind === 'generalization');
    const parents = id => gen.filter(e => e.from === id && e.to !== id).map(e => e.to);
    for (const n of cls) {
      const stack = parents(n.id), vis = new Set();
      let cyc = false;
      while (stack.length) { const x = stack.pop(); if (x === n.id) { cyc = true; break; } if (vis.has(x)) continue; vis.add(x); stack.push(...parents(x)); }
      if (cyc) add(n.id, 'error', label(n) + ': öröklési kör (önmaga őse).');
    }
    for (const e of gen) {
      const a = byId.get(e.from), b = byId.get(e.to);
      if (a && b && (a.kind === 'interface') !== (b.kind === 'interface')) add(e.id, 'error', 'Osztály és interfész között általánosítás helyett megvalósítás kell (' + label(a) + ' → ' + label(b) + ').');
    }
    for (const e of d.edges) if (ASSOC_KINDS.has(e.kind) && aggOf(e, 'src') !== 'none' && aggOf(e, 'tgt') !== 'none')
      add(e.id, 'error', 'Az asszociáció mindkét vége aggregáció/kompozíció: legfeljebb az egyik vég lehet az „egész”.');
    // a megvalosito (nem absztrakt) osztaly az interfesz minden muveletet megvalositja (sajat vagy orokolt muvelettel)
    const opsOf = (c) => {
      const names = new Set(), todo = [c.id], vis = new Set();
      while (todo.length) {
        const id = todo.pop();
        if (vis.has(id)) continue;
        vis.add(id);
        const x = byId.get(id);
        if (!x) continue;
        for (const l of lines(x.ops)) { const o = parseOp(l); if (o) names.add(o.name); }
        todo.push(...parents(id));
      }
      return names;
    };
    for (const e of d.edges.filter(x => x.kind === 'realization')) {
      const c = byId.get(e.from), i = byId.get(e.to);
      if (!c || !i || c.kind !== 'class' || c.abstract || i.kind !== 'interface') continue;
      const have = opsOf(c);
      const miss = lines(i.ops).map(parseOp).filter(o => o && !have.has(o.name)).map(o => o.name + '()');
      if (miss.length) add(c.id, 'warn', label(c) + ' nem valósítja meg a(z) ' + label(i) + ' interfész műveleteit: ' + miss.join(', ') + '.');
    }
  },

  usecase(d, add) {
    const byId = new Map(d.nodes.map(n => [n.id, n]));
    const sys = d.nodes.filter(n => n.kind === 'system');
    const touches = id => d.edges.some(e => e.kind !== 'noteLink' && (e.from === id || e.to === id));
    for (const n of d.nodes) {
      if (n.kind === 'actor') {
        if (!d.edges.some(e => (e.kind === 'association' || e.kind === 'generalization') && (e.from === n.id || e.to === n.id)))
          add(n.id, 'warn', 'A(z) ' + label(n) + ' szereplő nincs összekötve egyetlen használati esettel sem.');
        if (sys.some(s => within(s, n))) add(n.id, 'warn', 'A(z) ' + label(n) + ' szereplő a rendszerhatáron belül áll; a szereplők a rendszeren kívül vannak.');
      } else if (n.kind === 'usecase') {
        if (!touches(n.id)) add(n.id, 'warn', 'A(z) ' + label(n) + ' használati esetnek nincs kapcsolata.');
        if (sys.length && !sys.some(s => within(s, n))) add(n.id, 'warn', 'A(z) ' + label(n) + ' használati eset a rendszerhatáron kívül esik.');
      }
    }
    // include-kor
    const inc = d.edges.filter(e => e.kind === 'include');
    for (const n of d.nodes.filter(x => x.kind === 'usecase')) {
      const stack = inc.filter(e => e.from === n.id).map(e => e.to), vis = new Set();
      let cyc = false;
      while (stack.length) { const x = stack.pop(); if (x === n.id) { cyc = true; break; } if (vis.has(x)) continue; vis.add(x); stack.push(...inc.filter(e => e.from === x).map(e => e.to)); }
      if (cyc) add(n.id, 'error', 'A(z) ' + label(n) + ' használati eset (közvetve) önmagát tartalmazza (include-kör).');
    }
    for (const e of d.edges.filter(x => x.kind === 'extend' && x.extPoint)) {
      const b = byId.get(e.to);
      const pts = String((b && b.extPoints) || '').split('\n').map(x => x.trim()).filter(Boolean);
      if (b && !pts.includes(String(e.extPoint).trim())) add(e.id, 'error', 'A kiterjesztett esetnek (' + label(b) + ') nincs „' + e.extPoint + '” kiterjesztési pontja.');
    }
  },

  state(d, add) {
    const comps = d.nodes.filter(n => n.kind === 'composite');
    const parentOf = n => comps.filter(c => within(c, n)).sort((p, q) => p.w * p.h - q.w * q.h)[0] || null;
    const trans = d.edges.filter(e => e.kind === 'transition');
    const outs = id => trans.filter(e => e.from === id), ins = id => trans.filter(e => e.to === id);
    const initials = d.nodes.filter(n => n.kind === 'initial');
    const topInit = initials.filter(n => !parentOf(n));
    if (d.nodes.some(n => n.kind === 'state' || n.kind === 'composite' || n.kind === 'submachine') && !topInit.length) add(null, 'warn', 'Az állapotgépnek nincs kezdőállapota (legfelső szinten).');
    for (const n of initials) if (outs(n.id).length !== 1) add(n.id, 'warn', 'A kezdőállapotból pontosan egy átmenet induljon (most ' + outs(n.id).length + ').');
    for (const n of d.nodes.filter(x => x.kind === 'choice')) {
      const o = outs(n.id);
      if (o.length < 2) add(n.id, 'warn', 'A döntésből legalább két átmenet induljon.');
      else for (const e of o) if (!hasGuard(e)) add(e.id, 'warn', 'A döntésből induló átmenetnek nincs őrfeltétele ([feltétel]).');
    }
    barRule(d.nodes.filter(x => x.kind === 'bar'), outs, ins, add);
    // elerhetoseg a kezdoallapotbol: az osszetett allapotba lepes a belso kezdoallapotot is inditja
    if (!topInit.length) return;
    const reach = new Set(), queue = [];
    const visit = n => {
      if (!n || reach.has(n.id)) return;
      reach.add(n.id); queue.push(n);
      for (let p = parentOf(n); p; p = parentOf(p)) if (!reach.has(p.id)) { reach.add(p.id); queue.push(p); }
    };
    const byId = new Map(d.nodes.map(n => [n.id, n]));
    topInit.forEach(visit);
    while (queue.length) {
      const n = queue.shift();
      for (const e of outs(n.id)) visit(byId.get(e.to));
      if (n.kind === 'composite') for (const m of d.nodes) if ((m.kind === 'initial' || m.kind === 'shallowHistory' || m.kind === 'deepHistory') && parentOf(m) === n) visit(m);
      // a keret pszeudoallapotai (belepesi / kilepesi pont) a kerettel egyutt aktivak
      if (n.kind === 'composite') for (const m of d.nodes) if ((m.kind === 'entryPoint' || m.kind === 'exitPoint') && near(n, m)) visit(m);
    }
    for (const n of d.nodes) if (['state', 'composite', 'submachine', 'final'].includes(n.kind) && !reach.has(n.id))
      add(n.id, 'warn', label(n) + ': a kezdőállapotból nem érhető el.');
  },

  activity(d, add) {
    const byId = new Map(d.nodes.map(n => [n.id, n]));
    // a pin (kiterjesztesi csomopont) a gazdaelemehez tartozik
    const hostOf = new Map();
    for (const p of d.nodes) {
      if (!PIN_KINDS.has(p.kind)) continue;
      const c = mid(p), h = d.nodes.find(n => n.id !== p.id && canHost(n, p) && c.x >= n.x - 3 && c.x <= n.x + n.w + 3 && c.y >= n.y - 3 && c.y <= n.y + n.h + 3);
      if (h) hostOf.set(p.id, h.id);
    }
    for (const p of d.nodes) if (PIN_KINDS.has(p.kind) && !hostOf.has(p.id)) add(p.id, 'warn', label(p) + (p.kind === 'expansionNode' ? ': a kiterjesztési csomópontot egy kiterjesztési régió keretére kell húzni.' : ': a pint egy akció keretére kell húzni.'));
    const k = id => hostOf.get(id) || id;
    const flows = d.edges.filter(e => e.kind === 'flow' || e.kind === 'objectFlow' || e.kind === 'exceptionHandler');
    const outs = id => flows.filter(e => k(e.from) === id), ins = id => flows.filter(e => k(e.to) === id);
    const rawOuts = id => flows.filter(e => e.from === id), rawIns = id => flows.filter(e => e.to === id);
    const work = d.nodes.filter(n => ['action', 'callBehavior', 'sendSignal', 'acceptEvent', 'timeEvent'].includes(n.kind));
    const initials = d.nodes.filter(n => n.kind === 'initial');
    if (work.length && !initials.length) add(null, 'warn', 'Az aktivitásnak nincs kezdőpontja.');
    for (const e of flows) if ((e.kind === 'flow' || e.kind === 'objectFlow') && String(e.weight || '').trim() && !/^([1-9]\d*|\*)$/.test(String(e.weight).trim()))
      add(e.id, 'error', 'A folyam súlya („' + e.weight + '”) pozitív egész szám vagy * lehet.');
    for (const n of d.nodes.filter(x => x.kind === 'decision')) {
      const o = rawOuts(n.id), i = rawIns(n.id);
      if (o.length >= 2) { for (const e of o) if (e.kind !== 'exceptionHandler' && !hasGuard(e)) add(e.id, 'warn', 'A döntésből induló élnek nincs őrfeltétele ([feltétel]).'); }
      else if (i.length < 2) add(n.id, 'warn', 'A döntésnek legalább két kimenete, az összefuttatásnak legalább két bemenete legyen.');
    }
    barRule(d.nodes.filter(x => x.kind === 'bar'), rawOuts, rawIns, add);
    for (const n of work) if (!outs(n.id).filter(e => e.kind !== 'exceptionHandler').length)
      add(n.id, 'warn', label(n) + ': nincs kimenő éle (zsákutca); a folyamat végét végpont jelölje.');
    // elerhetoseg a kezdopontbol (vagy egy bemenet nelkuli esemenyfogadasbol / parameterbol)
    if (!initials.length) return;
    const starts = d.nodes.filter(n => n.kind === 'initial' || ((n.kind === 'acceptEvent' || n.kind === 'timeEvent' || n.kind === 'activityParameter') && !ins(n.id).length));
    const reach = new Set(starts.map(n => n.id)), queue = [...reach];
    while (queue.length) {
      const id = queue.shift();
      for (const e of outs(id)) { const t = k(e.to); if (!reach.has(t)) { reach.add(t); queue.push(t); } }
    }
    for (const n of d.nodes) {
      if (PIN_KINDS.has(n.kind) || NODE_KINDS[n.kind].back || ['note', 'constraint', 'initial', 'dataStore', 'centralBuffer', 'activityParameter', 'object'].includes(n.kind)) continue;
      if (!reach.has(n.id)) add(n.id, 'warn', label(n) + ': a kezdőpontból nem érhető el.');
    }
    void byId;
  },

  sequence(d, add) {
    const byId = new Map(d.nodes.map(n => [n.id, n]));
    const msgs = d.edges.filter(e => e.kind !== 'noteLink').sort((p, q) => (p.y || 0) - (q.y || 0));
    const created = new Map();
    for (const m of msgs.filter(x => x.kind === 'create')) {
      if (m.from === m.to) continue;
      if (created.has(m.to)) add(m.id, 'error', 'A(z) ' + label(byId.get(m.to) || {}) + ' életvonal többször jön létre.');
      else created.set(m.to, m.y || 0);
    }
    for (const m of msgs) {
      if (m.kind === 'create' && created.get(m.to) === (m.y || 0)) continue;
      const early = [m.from, m.to].find(id => created.has(id) && (m.y || 0) < created.get(id));
      if (early) add(m.id, 'error', 'Az üzenet idején a(z) ' + label(byId.get(early)) + ' életvonal még nem létezik (később jön létre).');
      if ((m.kind === 'sync' || m.kind === 'async') && !String(m.label || '').trim()) add(m.id, 'warn', 'Az üzenetnek nincs neve.');
      if (m.kind === 'reply' && !msgs.some(c => c.kind === 'sync' && c.from === m.to && c.to === m.from && (c.y || 0) < (m.y || 0)))
        add(m.id, 'warn', 'A válaszüzenetnek nincs előtte álló szinkron hívása (' + label(byId.get(m.to) || {}) + ' → ' + label(byId.get(m.from) || {}) + ').');
    }
    for (const f of d.nodes.filter(n => n.kind === 'fragment')) {
      const op = f.operator || 'alt';
      if (op === 'alt' && !(f.parts || []).length) add(f.id, 'warn', 'Az alt fragmensnek legalább két ága legyen (Tulajdonságok → + Új operandus); egy ághoz az opt való.');
      if (op === 'ref') continue;
      const inside = msgs.some(m => {
        const a = byId.get(m.from), b = byId.get(m.to);
        if (!a || !b) return false;
        const x1 = Math.min(a.x + a.w / 2, b.x + b.w / 2), x2 = Math.max(a.x + a.w / 2, b.x + b.w / 2);
        return (m.y || 0) > f.y && (m.y || 0) < f.y + f.h && x2 > f.x && x1 < f.x + f.w;
      });
      if (!inside) add(f.id, 'warn', 'Üres ' + op + ' fragmens: nincs benne üzenet.');
    }
  }
};

// fork/join sav: egy bemenet es tobb kimenet (fork), vagy tobb bemenet es egy kimenet (join)
function barRule(bars, outs, ins, add) {
  for (const n of bars) {
    const o = outs(n.id).length, i = ins(n.id).length;
    if (!((i === 1 && o >= 2) || (i >= 2 && o === 1))) add(n.id, 'warn', 'A fork/join sávnak egy bemenete és több kimenete (fork), vagy több bemenete és egy kimenete (join) legyen (most ' + i + ' be, ' + o + ' ki).');
  }
}
// a pont a keret szelen (belepesi / kilepesi pont)
function near(f, n) {
  const c = mid(n), m = 14;
  return c.x >= f.x - m && c.x <= f.x + f.w + m && c.y >= f.y - m && c.y <= f.y + f.h + m;
}
