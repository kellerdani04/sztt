// Tulajdonsagok ablak (dupla kattintasra, mint a Modelio-ban): a kijelolt elem / el / diagram szerkesztese.
import { h, toast, showDialog } from './ui.js';
import { addPart } from './render.js';
import { NODE_KINDS, EDGE_KINDS, KIND_GROUPS, PALETTE, TYPE_NAMES, MULTI_OPERAND, ASSOC_KINDS, fillAttrTypes, canConnect, aggOf, syncAssocKind, setAssocKind, interruptProblem, memberMods, setMemberMod, newDiagram, splitTransition, joinTransition, splitFlow, joinFlow, activations, setExecEnd, pairReplies, boundReply, addReply, hasOwnRoute, resetRoute, flipLabels } from './model.js';
import { projectTypes, typeChoices, isIdentifier, renameType, parseAttr, formatAttr, parseOp, formatOp, parseParams, formatParam, typeGroups, lines, checkAttrLines, checkOpLines, checkMult, VISIBILITY, splitInstance, joinInstance, operationsOf, messageOpName, findClassifier } from './members.js';

const OPERATORS = [['alt', 'alt – választás'], ['opt', 'opt – elhagyható'], ['loop', 'loop – ciklus'], ['par', 'par – párhuzamos'], ['seq', 'seq – gyenge sorrend (weak sequencing)'], ['strict', 'strict – szigorú sorrend'],
  ['break', 'break – megszakítás'], ['critical', 'critical – kritikus szakasz'], ['neg', 'neg – érvénytelen lefutás'], ['assert', 'assert – kötelező lefutás'], ['ignore', 'ignore – figyelmen kívül hagyott üzenetek'], ['consider', 'consider – figyelembe vett üzenetek'], ['ref', 'ref – hivatkozás']];
const NAME_KINDS = new Set(['class', 'interface', 'enum', 'usecase', 'actor', 'state', 'action', 'object', 'lifeline', 'system', 'swimlane', 'decision', 'choice', 'composite', 'sendSignal', 'acceptEvent', 'timeEvent', 'package',
  'naryAssoc', 'entryPoint', 'exitPoint', 'dataStore', 'callBehavior', 'inputPin', 'outputPin', 'valuePin', 'interruptRegion',
  'submachine', 'centralBuffer', 'activityParameter', 'expansionRegion', 'expansionNode']);

const FIELDS = 'input,textarea,select,button';

// az eppen nyitott tulajdonsagablak (egyszerre legfeljebb egy)
let open = null;
// (ha az ablakot kivulrol vettek ki a dokumentumbol, mar nem szamit nyitottnak)
const alive = () => { if (open && !open.box.isConnected) open = null; return open; };
export function propsOpen() { return !!alive(); }
export function propsBox() { return alive() ? open.box : null; }

// Megnyitas a jelenlegi kijelolesre (ures kijeloles: a diagram beallitasai)
export function openProps(app) {
  if (!app.diag) return;
  if (alive()) open.close();
  const box = h('div', { id: 'props', class: 'props' }), titleEl = h('span', null, 'Tulajdonságok');
  const d = showDialog({ title: titleEl, content: box, width: 460,
    buttons: [{ label: 'Bezárás', primary: true }],
    onClose: () => { if (open && open.box === box) open = null; app.editor.svg.focus({ preventScroll: true }); } });
  d.dlg.classList.add('props-dlg');
  open = { box, titleEl, close: d.close, key: null };
  draw(app, box, titleEl);
  box._key = keyOf(app);
  open.key = box._key;
  // az elso szerkesztheto mezo kapja a fokuszt (a nev, ha van)
  const first = box.querySelector('input[type=text],textarea,input[type=number]');
  setTimeout(() => { if (first && first.isConnected) { first.focus(); if (first.select && first.tagName === 'INPUT') first.select(); } }, 20);
}
export function closeProps() { if (alive()) open.close(); }

const keyOf = app => app.diag ? app.diag.id + '|' + [...app.editor.sel].sort().join(',') : '';

// Frissites (pl. visszavonas vagy fajtavaltas utan); ha az ablak targya megszunt, az ablak bezarul
export function refreshOpenProps(app) {
  if (!alive()) return;
  if (keyOf(app) !== open.key) { open.close(); return; }
  renderProps(app, open.box, open.titleEl);
}
// Ujrarajzolas ugy, hogy az ugyanahhoz az elemhez tartozo mezo fokusza es kurzora megmaradjon
export function renderProps(app, box, titleEl) {
  const a = document.activeElement, inside = !!a && a !== box && box.contains(a);
  const i = inside ? [...box.querySelectorAll(FIELDS)].indexOf(a) : -1, tag = inside ? a.tagName : '';
  let pos = null;
  if (inside) {
    try { pos = [a.selectionStart, a.selectionEnd]; } catch (e) { /* nincs kurzor */ }
    a.blur();   // a begepelt szoveg elobb a modellbe kerul (kulonben a csere kozben futna le a valtozasesemeny)
  }
  const key = keyOf(app);
  const same = box._key === key;
  box._key = key;
  draw(app, box, titleEl);
  if (!same || i < 0) return;
  const b = box.querySelectorAll(FIELDS)[i];
  if (!b || b.tagName !== tag) return;
  b.focus({ preventScroll: true });
  try { if (pos && pos[0] !== null) b.setSelectionRange(pos[0], pos[1]); } catch (e) { /* nincs kurzor */ }
}

function draw(app, box, titleEl) {
  box.replaceChildren();
  const ed = app.editor, diag = app.diag;
  if (!diag) return;
  // a kijelolest megszunteto / lecserelo gombok utan az ablak bezarul
  const andClose = f => () => { closeProps(); f(); };
  const nodes = ed.selectedNodes(), edges = ed.selectedEdges();
  const live = () => { ed.render(); app.markDirty(); };      // gepeles kozben
  const done = () => app.commit(true);                           // mezobol kilepes
  const row = (label, input, hint, isErr) => h('div', { class: 'prow' }, h('label', null, label), input, hint ? h('div', { class: isErr ? 'err-msg' : 'hint' }, hint) : null);
  const text = (obj, key, ph) => h('input', { type: 'text', value: obj[key] || '', placeholder: ph || '', oninput: e => { obj[key] = e.target.value; live(); }, onchange: done });
  const area = (obj, key, rows, ph, fix) => h('textarea', { rows: rows || 4, spellcheck: 'false', placeholder: ph || '', oninput: e => { obj[key] = e.target.value; live(); },
    onchange: e => { if (fix) { obj[key] = e.target.value = fix(e.target.value); live(); } done(); } }, obj[key] || '');
  const check = (obj, key, label) => h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!obj[key], onchange: e => { obj[key] = e.target.checked; ed.render(); app.markDirty(); done(); } }), label);
  const select = (cur, options, onPick) => h('select', { onchange: e => { onPick(e.target.value); } }, options.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));

  if (nodes.length + edges.length === 0) {
    titleEl.textContent = 'Diagram: ' + diag.name;
    box.append(...[
      row('Név', (() => {
        const was = diag.name, t = text(diag, 'name');
        t.addEventListener('change', () => { if (!diag.name.trim()) { diag.name = was.trim() || TYPE_NAMES[diag.type]; t.value = diag.name; toast('A diagram neve nem lehet üres.', true); live(); done(); } });
        return t;
      })()),
      row('Típus', h('div', { class: 'static' }, TYPE_NAMES[diag.type])),
      diag.type === 'sequence' ? null : row('Vonalstílus', select(diag.style, [['ortho', 'Derékszögű'], ['straight', 'Egyenes (törésponttal)']], v => { diag.style = v; ed.render(); app.markDirty(); done(); })),
      row('Megjelenítés', h('div', null, check(diag, 'grid', 'Rács és igazítás'), diag.type === 'sequence' ? check(diag, 'activations', 'Végrehajtások (aktivációs dobozok)') : check(diag, 'hops', 'Átívelés a vonalak kereszteződésénél'))),
      diag.type === 'sequence' ? row('Új üzenet', check(diag, 'autoReply', 'Szinkron üzenethez válasznyíl is készül')) : null,
      h('div', { class: 'info' }, `${diag.nodes.length} elem, ${diag.edges.length} kapcsolat.`),
      h('div', { class: 'hint' }, 'Elem vagy kapcsolat tulajdonságai: dupla kattintás rajta (vagy kijelölés után Enter). Átnevezés: F2.')
    ].filter(Boolean));
    return;
  }
  if (nodes.length + edges.length > 1) {
    titleEl.textContent = 'Kijelölés';
    box.append(h('div', { class: 'info' }, `${nodes.length} elem, ${edges.length} kapcsolat kijelölve.`));
    if (nodes.length > 1) {
      const b = (label, mode) => h('button', { class: 'btn small', type: 'button', onclick: () => ed.align(mode) }, label);
      box.append(row('Igazítás', h('div', { class: 'btnrow' }, b('Balra', 'left'), b('Középre ↔', 'hcenter'), b('Jobbra', 'right'), b('Felülre', 'top'), b('Középre ↕', 'vcenter'), b('Alulra', 'bottom'), b('Egyenletesen ↔', 'hspread'), b('Egyenletesen ↕', 'vspread'))));
    }
    box.append(h('button', { class: 'btn danger', type: 'button', onclick: andClose(() => ed.deleteSelection()) }, 'Kijelöltek törlése'));
    return;
  }

  if (nodes.length === 1) {
    const n = nodes[0];
    titleEl.textContent = NODE_KINDS[n.kind].label;
    const known = projectTypes(app.project);
    const group = KIND_GROUPS.find(g => g.includes(n.kind));
    if (group) {
      const opts = group.filter(k => (PALETTE[diag.type].nodes.includes(k)) || k === n.kind).map(k => [k, NODE_KINDS[k].label]);
      if (opts.length > 1) box.append(row('Fajta', select(n.kind, opts, v => {
        // a fajtavaltas nem tehet szabalytalanna meglevo kapcsolatot
        const was = n.kind, at = id => diag.nodes.find(x => x.id === id), errOf = e => { const p = at(e.from), q = at(e.to); return p && q ? canConnect(diag.type, e.kind, p, q) : null; };
        const ok = diag.edges.filter(e => (e.from === n.id || e.to === n.id) && !errOf(e));
        n.kind = v;
        const bad = ok.map(errOf).find(Boolean);
        n.kind = was;
        if (bad) { toast('A meglévő kapcsolatok miatt nem váltható át: ' + bad, true); app.refreshProps(); return; }
        switchKind(n, v); ed.render(); app.markDirty(); done(); app.refreshProps();
      })));
    }
    if (CLASSIFIERS.includes(n.kind)) {
      // atnevezeskor a tipusra mutato hivatkozasok (attributumok, parameterek, eletvonalak) is atirodnak
      const t = text(n, 'name'), was = String(n.name || '').trim();
      t.addEventListener('change', () => {
        const now = String(n.name || '').trim();
        if (was && now && was !== now && isIdentifier(now) && !projectTypes(app.project).has(was)) {
          const c = renameType(app.project, was, now);
          if (c) { ed.render(); toast(c + ' hivatkozás átírva: ' + was + ' → ' + now); }
        }
      });
      const nameErr = String(n.name || '').trim() && !isIdentifier(String(n.name).trim()) ? 'A név szóközt vagy írásjelet tartalmaz, ezért típusként nem választható.' : null;
      box.append(row('Név', t, nameErr, !!nameErr));
    } else if (n.kind === 'lifeline' || n.kind === 'object') box.append(...instanceRows(n, known, live, done));
    else if (NAME_KINDS.has(n.kind)) box.append(row((n.kind === 'decision' || n.kind === 'choice') ? 'Felirat' : n.kind === 'timeEvent' ? 'Időkifejezés' : n.kind === 'valuePin' ? 'Érték' : 'Név',
      text(n, 'name', n.kind === 'timeEvent' ? 'pl. 10 perc múlva' : n.kind === 'valuePin' ? 'pl. 10' : n.kind === 'callBehavior' ? 'a meghívott tevékenység neve' : ''),
      n.kind === 'callBehavior' ? 'Egy másik tevékenység (aktivitás) meghívása; a jobb alsó sarokban a „gereblye” jel mutatja.' : PIN_HINT[n.kind] || null));
    if (n.kind === 'lifeline') {
      box.append(row('Megjelenés', check(n, 'actor', 'Szereplő (pálcikaember a doboz helyett)')));
      const cls = splitInstance(n.name).type, hit = cls && findClassifier(app.project, cls);
      if (hit) box.append(h('div', { class: 'btnrow' }, h('button', { class: 'btn small', type: 'button', onclick: () => { closeProps(); app.openDiagram(hit.d.id); ed.select([hit.n.id], false); app.refreshTree(); } }, 'Osztály megnyitása (' + cls + ')')));
    }
    if (n.kind === 'actor') box.append(row('Szerep', select(n.role || '', [['', '– nincs megadva –'], ['primary', 'Elsődleges szereplő «primary»'], ['secondary', 'Másodlagos szereplő «secondary»']], v => { n.role = v; ed.render(); app.markDirty(); done(); }),
      'Elsődleges: ő kezdeményezi a használatot (célja van a rendszerrel); másodlagos: a rendszer veszi igénybe (pl. külső szolgáltatás).'));
    if (n.kind === 'submachine') box.append(...refRows(app, n, 'state', 'Hivatkozott állapotgép', 'Az állapot belseje egy másik állapotgép-diagram (alállapotgép); a felirata „név : állapotgép”.', row, select, ed, done));
    if (n.kind === 'callBehavior') box.append(...refRows(app, n, 'activity', 'Meghívott aktivitás (diagram)', 'Elhagyható: a projekt egy aktivitásdiagramja. Ha az elemnek nincs saját neve, ennek a neve látszik.', row, select, ed, done));
    if (n.kind === 'expansionRegion') box.append(row('Mód', select(n.mode || 'iterative', [['iterative', 'iterative (egymás után)'], ['parallel', 'parallel (párhuzamosan)'], ['stream', 'stream (folyamként)']], v => { n.mode = v; ed.render(); app.markDirty(); done(); }),
      'A régió a bemenő gyűjtemény minden elemére lefut. A kiterjesztési csomópontokat (négyrekeszes doboz) a keretére kell húzni.'));
    if (n.kind === 'usecase') box.append(row('Kiterjesztési pontok', area(n, 'extPoints', 3, 'pl. Kuponbeváltás'), 'Soronként egy pont (extension point). Az «extend» kapcsolat ezek közül választhat.'));
    if (n.kind === 'constraint') box.append(row('Kényszer', area(n, 'text', 3, 'pl. ar > 0'), 'A kapcsos zárójelet a program teszi köré. Megjegyzés-kapcsolattal köthető az elemekhez.'));
    if (CLASSIFIERS.includes(n.kind)) {
      dlgWide(box);
      if (n.kind === 'class') box.append(row('Absztrakt?', select(n.abstract ? 'abstract' : 'concrete', [['concrete', 'Osztály'], ['abstract', 'Absztrakt osztály']], v => { n.abstract = v === 'abstract'; ed.render(); app.markDirty(); done(); })));
      if (n.kind === 'class') box.append(row('Sztereotípia', text(n, 'stereotype', 'pl. entity')));
      box.append(typeLists(known));
      box.append(memberEditor(n, n.kind === 'enum' ? 'enum' : 'attr', known, live, done));
      if (n.kind !== 'enum') box.append(memberEditor(n, 'op', known, live, done));
    }
    if (n.kind === 'composite') box.append(...regionRows(n, ed, app, live, done, row));
    if (n.kind === 'state' || n.kind === 'composite') box.append(row('Belső tevékenységek', area(n, 'text', 3, 'entry / init()\ndo / feldolgoz()\nexit / takarit()'), n.kind === 'composite' ? 'Soronként egy sor, a fejlécben jelenik meg. Az alállapotokat a keretbe kell tenni (a keret mozgatásával együtt mozognak).' : 'Soronként egy sor, az állapot alsó részében jelenik meg.'));
    if (n.kind === 'note') box.append(row('Szöveg', area(n, 'text', 5)));
    if (n.kind === 'fragment') box.append(...fragmentRows(n, ed, app, live, done, select, text, row));
    if (n.kind === 'fragment' && n.operator === 'ref') box.append(...refRows(app, n, 'sequence', 'Hivatkozott interakció', 'A „ref” keret egy másik szekvenciadiagramra hivatkozik (interakció-használat).', row, select, ed, done));
    if (ed.canRotate(n)) box.append(row('Elhelyezés', h('div', { class: 'btnrow' }, h('span', { class: 'static' }, n.kind === 'swimlane' ? (n.horizontal ? 'Fekvő sáv' : 'Álló sáv') : (n.w >= n.h ? 'Vízszintes' : 'Függőleges')),
      h('button', { class: 'btn small', type: 'button', onclick: () => { ed.rotate([n.id]); app.refreshProps(); } }, 'Forgatás 90°'))));
    if (NODE_KINDS[n.kind].free) {
      const num = (key) => h('input', { type: 'number', min: 8, step: 10, value: Math.round(n[key]), oninput: e => { const v = Math.max(8, +e.target.value || 8); n[key] = v; if (key === 'w') n.minW = v; else n.minH = v; live(); }, onchange: done });
      box.append(row('Szélesség', num('w')), row('Magasság', num('h')));
    }
    box.append(h('div', { class: 'btnrow' },
      h('button', { class: 'btn small', type: 'button', onclick: andClose(() => ed.duplicate()) }, 'Duplikálás'),
      h('button', { class: 'btn small danger', type: 'button', onclick: andClose(() => ed.deleteSelection()) }, 'Törlés')));
    return;
  }

  const e = edges[0];
  titleEl.textContent = EDGE_KINDS[e.kind].label;
  const a = app.diag.nodes.find(x => x.id === e.from), b = app.diag.nodes.find(x => x.id === e.to);
  const kinds = PALETTE[diag.type].edges.filter(k => k === e.kind || (a && b && !canConnect(diag.type, k, a, b)));
  box.append(row('Fajta', select(e.kind, kinds.map(k => [k, EDGE_KINDS[k].label]), v => {
    // a hivashoz kotott valasz csak szinkron hivasnal ertelmes
    const rep = v !== 'sync' ? boundReply(diag, e) : null;
    if (rep) { diag.edges.splice(diag.edges.indexOf(rep), 1); toast('A hívás válasza is törölve (csak szinkron üzenetnek van válasza).'); }
    setAssocKind(e, v); ed.render(); app.markDirty(); done(); app.refreshProps(); })));
  const nameOf = n => n ? n.name || NODE_KINDS[n.kind].label : '?';
  box.append(h('div', { class: 'info' }, `${nameOf(a)}  →  ${nameOf(b)}`));
  if (e.kind !== 'noteLink') {
    const lab = text(e, 'label');
    if (diag.type === 'sequence') box.append(...messageRows(app, e, b, lab, row, live, done), ...execRows(app, e, row, live, done));
    else if (e.kind === 'transition') box.append(...transitionRows(e, row, live, done));
    else if (e.kind === 'flow' || e.kind === 'objectFlow') box.append(...flowRows(e, row, live, done));
    else box.append(row(diag.type === 'class' ? 'Név' : 'Felirat', lab));
  }
  if (diag.type === 'class' && ASSOC_KINDS.has(e.kind)) {
    dlgWide(box);
    box.append(assocEnds(e, a, b, ed, app, done, text, row));
    const cls = diag.nodes.filter(x => x.kind === 'class' && x.id !== e.from && x.id !== e.to);
    box.append(row('Asszociációs osztály', select(e.assocClass || '', [['', '– nincs –'], ...cls.map(x => [x.id, x.name || 'Osztály'])], v => { if (v) e.assocClass = v; else delete e.assocClass; ed.render(); app.markDirty(); done(); }),
      'A kapcsolat saját adatait tartó osztály; szaggatott vonallal kötődik az asszociációhoz.'));
  }
  if (diag.type === 'usecase' && e.kind === 'extend') {
    const pts = String((b && b.extPoints) || '').split('\n').map(x => x.trim()).filter(Boolean);
    if (e.extPoint && !pts.includes(e.extPoint)) pts.push(e.extPoint);
    box.append(row('Kiterjesztési pont', select(e.extPoint || '', [['', '– nincs –'], ...pts.map(x => [x, x])], v => { if (v) e.extPoint = v; else delete e.extPoint; ed.render(); app.markDirty(); done(); }),
      pts.length ? 'A kiterjesztett eset (' + (b ? b.name : '') + ') kiterjesztési pontjai.' : 'A kiterjesztett esetnek (' + (b ? b.name : '') + ') még nincs kiterjesztési pontja (dupla kattintás rajta).'));
  }
  if (diag.type === 'usecase' && e.kind === 'association') {
    const m = (key, ph) => { const t = text(e, key, ph); t.addEventListener('input', () => markErr(t, checkMult(e[key]))); setTimeout(() => markErr(t, checkMult(e[key])), 0); return t; };
    box.append(h('div', { class: 'ends' },
      h('div', { class: 'end' }, h('div', { class: 'end-h' }, nameOf(a) + ' oldal'), row('Multiplicitás', m('srcMult', 'pl. 2..*'))),
      h('div', { class: 'end' }, h('div', { class: 'end-h' }, nameOf(b) + ' oldal'), row('Multiplicitás', m('tgtMult', 'pl. 1')))),
      h('div', { class: 'hint' }, 'Pl. „a pénzeszsákot legalább két őr kíséri”: az őr (szereplő) oldalán 2..*.'));
  }
  if (diag.type === 'activity' && (e.kind === 'flow' || e.kind === 'objectFlow')) {
    const wt = text(e, 'weight', 'pl. 3 vagy *');
    const wErr = () => weightProblem(e.weight);
    wt.addEventListener('input', () => markErr(wt, wErr()));
    setTimeout(() => markErr(wt, wErr()), 0);
    box.append(row('Súly (weight)', wt, 'Hány token (adat) kell egyszerre az él végigfutásához; üresen: 1.'));
  }
  if (diag.type === 'activity' && e.kind === 'exceptionHandler') box.append(h('div', { class: 'hint' }, 'Kivételkezelő: ha a védett akcióban kivétel keletkezik, a végrehajtás a kezelő akcióval folytatódik. A felirat a kivétel típusa (pl. IOException).'));
  if (diag.type === 'activity' && (e.kind === 'flow' || e.kind === 'objectFlow')) {
    const err = interruptProblem(diag, e);
    box.append(row('Megszakítás', h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: !!e.interrupting, onchange: ev => { e.interrupting = ev.target.checked; ed.render(); app.markDirty(); done(); app.refreshProps(); } }), 'Megszakító él (villám)'), e.interrupting && err ? err : 'A megszakítható régióból kivezető él: ha végigfut, a régió minden tevékenysége leáll.', !!(e.interrupting && err)));
  }
  if (diag.type === 'sequence' && e.kind !== 'noteLink') {
    const y = h('input', { type: 'number', step: 10, min: 70, value: Math.round(e.y || 100), oninput: ev => { e.y = Math.max(70, +ev.target.value || 70); live(); }, onchange: done });
    box.append(row('Függőleges pozíció', y, 'Az üzenetek sorrendjét a pozíció adja; húzással is mozgathatók.'));
  }
  const ortho = diag.style === 'ortho' && diag.type !== 'sequence';
  const btns = h('div', { class: 'btnrow' },
    h('button', { class: 'btn small', type: 'button', onclick: () => {
      const err = a && b && !canConnect(diag.type, e.kind, a, b) ? canConnect(diag.type, e.kind, b, a) : null;
      if (err) { toast(err, true); return; }
      const rep = boundReply(diag, e);
      if (rep) [rep.from, rep.to] = [rep.to, rep.from];
      [e.from, e.to] = [e.to, e.from]; (e.wps || []).reverse(); (e.owps || []).reverse();
      flipLabels(e);
      const at = e.srcAt; e.srcAt = e.tgtAt; e.tgtAt = at;
      for (const k of ['srcAt', 'tgtAt']) if (!e[k]) delete e[k];
      [e.srcMult, e.tgtMult] = [e.tgtMult, e.srcMult]; [e.srcRole, e.tgtRole] = [e.tgtRole, e.srcRole];
      if (ASSOC_KINDS.has(e.kind)) { [e.srcAgg, e.tgtAgg] = [aggOf(e, 'tgt'), aggOf(e, 'src')]; [e.srcNav, e.navigable] = [!!e.navigable, !!e.srcNav]; }
      ed.render(); app.markDirty(); done(); app.refreshProps();
    } }, 'Irány megfordítása'),
    ...(hasOwnRoute(e) && diag.type !== 'sequence' ? [h('button', { class: 'btn small', type: 'button', onclick: () => { resetRoute(e); ed.render(); app.markDirty(); done(); app.refreshProps(); } }, 'Útvonal visszaállítása')] : []),
    h('button', { class: 'btn small danger', type: 'button', onclick: andClose(() => ed.deleteSelection()) }, 'Törlés'));
  box.append(btns);
  if (ortho && e.from !== e.to) box.append(h('div', { class: 'hint' }, 'Az útvonal a vonal szakaszainak húzásával alakítható, a két végén lévő kör pedig az elem szélén elcsúsztatható, vagy egy másik elemre (például pinre) áthúzható.'));
}

// ---------------------------------------------------------------- segedek
const CLASSIFIERS = ['class', 'interface', 'enum', 'datatype'];
// folyam sulya: pozitiv egesz vagy * (null: rendben)
export function weightProblem(w) {
  const t = String(w || '').trim();
  return !t || t === '*' || /^[1-9]\d*$/.test(t) ? null : 'A súly pozitív egész szám vagy * lehet.';
}
// hivatkozas egy masik diagramra (alallapotgep, viselkedeshivas, ref fragmens): valaszto, megnyitas, uj diagram
function refRows(app, n, type, label, hint, row, select, ed, done) {
  const ds = app.project.diagrams.filter(d => d.type === type && d !== app.diag);
  const cur = n.ref ? app.project.diagrams.find(d => d.id === n.ref) : null;
  const opts = [['', '– nincs –'], ...ds.map(d => [d.id, d.name])];
  if (n.ref && !cur) opts.push([n.ref, '(törölt diagram)']);
  const sel = select(n.ref || '', opts, v => { n.ref = v; ed.render(); app.markDirty(); done(); app.refreshProps(); });
  const btns = h('div', { class: 'btnrow' },
    cur ? h('button', { class: 'btn small', type: 'button', onclick: () => { closeProps(); app.openDiagram(cur.id); } }, 'Hivatkozott diagram megnyitása') : null,
    h('button', { class: 'btn small', type: 'button', onclick: () => {
      const d = newDiagram(type, String(n.name || '').trim() || TYPE_NAMES[type]);
      n.ref = d.id; closeProps(); app.addDiagramObject(d);
    } }, 'Új ' + TYPE_NAMES[type].toLowerCase() + ' hozzá'));
  return [row(label, sel, cur || !n.ref ? hint : 'A hivatkozott diagram már nincs a projektben.', !!(n.ref && !cur)), btns];
}
const PIN_HINT = { inputPin: 'Az akció bemenő adata; az akció keretére húzva rátapad, és vele mozog.', outputPin: 'Az akció kimenő adata; az akció keretére húzva rátapad, és vele mozog.', valuePin: 'Rögzített bemenő érték; az akció keretére húzva rátapad.' };
function dlgWide(box) { setTimeout(() => { const d = box.closest('dialog'); if (d) d.style.width = '760px'; }, 0); }
function markErr(input, err) {
  input.classList.toggle('bad', !!err);
  const row = input.closest('.prow');
  let m = row && row.querySelector(':scope > .err-msg');
  if (!err) { if (m) m.remove(); return; }
  if (!m && row) { m = h('div', { class: 'err-msg' }); row.appendChild(m); }
  if (m) m.textContent = err;
}
// tipusvalaszto listak (a beviteli mezok legordulo javaslatai)
function typeLists(known) {
  return h('div', { hidden: true },
    h('datalist', { id: 'uml-types' }, typeChoices(known, false).map(t => h('option', { value: t }))),
    h('datalist', { id: 'uml-rtypes' }, typeChoices(known, true).map(t => h('option', { value: t }))));
}

// attributumok / literalok / muveletek tablazata: soronkent mezok, tipusvalaszto, ellenorzes
// a kinyitott parameterlista: { id: osztaly, i: a muvelet sorszama }
let openParams = null;
// tipus kivalasztasa listabol; a listaban nem szereplo tipus is megadhato (Egyéb…)
function typeSelect(p, known, changed) {
  const wrap = h('span', { class: 'p-type', style: { display: 'flex' } });
  const draw = (free) => {
    const groups = typeGroups(known), cur = String(p.type || '').trim(), has = groups.some(g => g[1].includes(cur));
    if (free) {
      const t = h('input', { type: 'text', style: { flex: '1' }, value: cur, placeholder: 'típus, pl. Map<String, int>', spellcheck: 'false', onchange: () => { p.type = t.value.trim(); changed(); } });
      wrap.replaceChildren(t); t.focus(); t.select();
      return;
    }
    wrap.replaceChildren(h('select', { title: 'Típus', style: { flex: '1' }, onchange: ev => { if (ev.target.value === '__other') { draw(true); return; } p.type = ev.target.value; changed(); } },
      cur ? null : h('option', { value: '', selected: true }, '– típus –'), has || !cur ? null : h('option', { value: cur, selected: true }, cur),
      groups.map(([label, list]) => h('optgroup', { label }, list.map(t => h('option', { value: t, selected: t === cur }, t)))), h('option', { value: '__other' }, 'Egyéb…')));
  };
  draw(false);
  return wrap;
}
const textMode = { attr: false, op: false, enum: false };
function memberEditor(n, mode, known, live, done) {
  const key = mode === 'op' ? 'ops' : 'attrs';
  const title = mode === 'op' ? 'Műveletek' : mode === 'enum' ? 'Literálok' : 'Attribútumok';
  const wrap = h('div', { class: 'prow members', 'data-mode': mode });
  const paramsOpen = i => mode === 'op' && !!openParams && openParams.id === n.id && openParams.i === i;
  const parse = l => mode === 'op' ? (parseOp(l) || { raw: l }) : mode === 'enum' ? { name: l.trim() } : (parseAttr(l) || { raw: l });
  let rows = lines(n[key]).map(parse);
  const fmt = r => r.raw !== undefined ? r.raw : mode === 'op' ? formatOp(r) : mode === 'enum' ? String(r.name || '').trim() : formatAttr(r);
  const filled = r => r.raw !== undefined ? String(r.raw).trim() : String(r.name || '').trim();
  const check = () => { const ls = rows.filter(filled).map(fmt); return mode === 'op' ? checkOpLines(ls, known) : checkAttrLines(ls, known, mode === 'enum'); };
  const save = () => { n[key] = rows.filter(filled).map(fmt).join('\n'); live(); };
  const toggle = h('button', { class: 'btn small link', type: 'button', title: 'Váltás táblázat és szöveg között', onclick: () => { textMode[mode] = !textMode[mode]; build(); } });
  const body = h('div');
  const summary = h('div', { class: 'msum' });
  const refreshErrs = () => {
    const errs = check();
    let k = 0, bad = 0;
    body.querySelectorAll('.mrow').forEach(div => {
      const r = rows[+div.dataset.i];
      const err = r && filled(r) ? errs[k++] : null;
      if (err) bad++;
      div.classList.toggle('bad', !!err);
      let m = div.querySelector('.err-msg');
      if (err && !m) { m = h('div', { class: 'err-msg' }); div.appendChild(m); }
      if (m) { if (err) m.textContent = err; else m.remove(); }
    });
    summary.textContent = bad ? bad + ' hibás sor (piros keret).' : '';
  };
  const build = () => {
    body.replaceChildren();
    toggle.textContent = textMode[mode] ? 'Táblázat' : 'Szövegként';
    if (textMode[mode]) {
      const list = h('div', { class: 'terrs' });
      const showTextErrs = () => {
        const ls = lines(n[key]), errs = mode === 'op' ? checkOpLines(ls, known) : checkAttrLines(ls.map(l => mode === 'attr' ? fillAttrTypes(l) : l), known, mode === 'enum');
        list.replaceChildren(...errs.map((e, i) => e ? h('div', { class: 'err-msg' }, (i + 1) + '. sor: ' + e) : null).filter(Boolean));
      };
      const ta = h('textarea', { rows: 6, spellcheck: 'false', placeholder: mode === 'op' ? '+ szamol(a : int) : int' : mode === 'enum' ? 'PIROS\nZOLD' : '- nev : String\n- kor : int',
        oninput: e => { n[key] = e.target.value; rows = lines(n[key]).map(parse); live(); showTextErrs(); },
        onchange: e => { if (mode === 'attr') { n[key] = e.target.value = fillAttrTypes(e.target.value); rows = lines(n[key]).map(parse); live(); } done(); } }, n[key] || '');
      body.append(ta, list, h('div', { class: 'hint' }, mode === 'op' ? 'Soronként egy művelet: + név(param : Típus, …) : Típus' : mode === 'enum' ? 'Soronként egy literál.' : 'Soronként egy tag: láthatóság (+ - # ~), név : Típus [multiplicitás] = kezdőérték. Típus nélkül String lesz.'));
      showTextErrs();
      return;
    }
    rows.forEach((r, i) => body.append(memberRow(r, i)));
    body.append(h('div', { class: 'btnrow' }, h('button', { class: 'btn small', type: 'button', onclick: () => {
      // mint a Modelio-ban: az uj tag azonnal kap egy egyedi alapnevet, igy a lathatosag / tipus allitasa kozben sem tunik el
      const base = mode === 'op' ? 'operation' : mode === 'enum' ? 'LITERAL' : 'attribute', used = new Set(rows.map(r => r.name));
      let k = 1; while (used.has(base + k)) k++;
      const vis = n.kind === 'interface' ? '+' : mode === 'op' ? '+' : '-';
      rows.push(mode === 'op' ? { vis, name: base + k, params: '', ret: '', props: '' } : mode === 'enum' ? { name: base + k } : { vis, name: base + k, type: 'String', mult: '', init: '', props: '' });
      save(); done();
      build();
      const ins = body.querySelectorAll('.mrow');
      const f = ins.length && ins[ins.length - 1].querySelector('input');
      if (f) { f.focus(); f.select(); }
    } }, mode === 'op' ? '+ Új művelet' : mode === 'enum' ? '+ Új literál' : '+ Új attribútum')));
    refreshErrs();
  };
  const memberRow = (r, i) => {
    const div = h('div', { class: 'mrow ' + mode, 'data-i': i });
    const inp = (k, ph, cls, list) => h('input', { type: 'text', class: cls, value: r[k] || '', placeholder: ph, spellcheck: 'false', list, oninput: ev => { r[k] = ev.target.value; save(); refreshErrs(); }, onchange: done });
    const move = (d) => { const j = i + d; if (j < 0 || j >= rows.length) return; [rows[i], rows[j]] = [rows[j], rows[i]]; if (paramsOpen(i)) openParams.i = j; else if (paramsOpen(j)) openParams.i = i; save(); done(); build(); };
    if (r.raw !== undefined) div.append(h('input', { type: 'text', class: 'm-raw', value: r.raw, spellcheck: 'false', oninput: ev => { r.raw = ev.target.value; save(); refreshErrs(); }, onchange: () => {
      // a javitott sor a megfelelo mezokre bomlik
      const p = mode === 'op' ? parseOp(r.raw) : parseAttr(r.raw);
      if (p) { rows[i] = p; save(); build(); }
      done();
    } }));
    else if (mode === 'enum') div.append(inp('name', 'LITERÁL', 'm-name'));
    else {
      div.append(h('select', { class: 'm-vis', title: 'Láthatóság', onchange: ev => { r.vis = ev.target.value; save(); done(); } }, VISIBILITY.map(([v, l]) => h('option', { value: v, selected: v === (r.vis || (mode === 'op' ? '+' : '-')) }, l))));
      div.append(inp('name', 'név', 'm-name'));
      if (mode === 'op') div.append(h('span', { class: 'm-sep' }, '('), h('button', { class: 'btn m-plist' + (paramsOpen(i) ? ' on' : ''), type: 'button', title: 'Paraméterek szerkesztése egyenként', onclick: () => { openParams = paramsOpen(i) ? null : { id: n.id, i }; build(); } }, r.params || '+ paraméter…'), h('span', { class: 'm-sep' }, ') :'), inp('ret', 'void', 'm-type', 'uml-rtypes'));
      else div.append(h('span', { class: 'm-sep' }, ':'), inp('type', 'String', 'm-type', 'uml-types'), inp('mult', 'multipl.', 'm-mult'), inp('init', 'kezdőérték', 'm-init'));
      // statikus (alahuzott) es absztrakt (dolt) tag: a sor vegi {static} / {abstract} jeloles
      const mod = (m, label, title) => h('label', { class: 'm-mod', title }, h('input', { type: 'checkbox', checked: memberMods(r.props)[m],
        onchange: ev => { r.props = setMemberMod(r.props, m, ev.target.checked); save(); refreshErrs(); done(); } }), label);
      div.append(mod('static', 'static', 'Statikus (osztályszintű) tag: aláhúzva jelenik meg'));
      if (mode === 'op' && n.kind === 'class') div.append(mod('abstract', 'abstract', 'Absztrakt művelet (nincs törzse): dőlt betűvel jelenik meg; az osztálynak is absztraktnak kell lennie'));
    }
    div.append(h('span', { class: 'm-btns' },
      h('button', { class: 'btn icon', type: 'button', title: 'Feljebb', disabled: i === 0, onclick: () => move(-1) }, '↑'),
      h('button', { class: 'btn icon', type: 'button', title: 'Lejjebb', disabled: i === rows.length - 1, onclick: () => move(1) }, '↓'),
      h('button', { class: 'btn icon danger', type: 'button', title: 'Törlés', onclick: () => { rows.splice(i, 1); if (mode === 'op' && openParams && openParams.id === n.id) { if (openParams.i === i) openParams = null; else if (openParams.i > i) openParams.i -= 1; } save(); done(); build(); } }, '✕')));
    if (mode === 'op' && r.raw === undefined && paramsOpen(i)) div.append(paramPanel(r, i));
    return div;
  };
  // egy muvelet parameterei soronkent (mint a Modelio-ban): irany, nev, tipus listabol, alapertek
  const paramPanel = (r, i) => {
    const ps = parseParams(r.params), panel = h('div', { class: 'params' });
    const store = () => {
      r.params = ps.map(formatParam).filter(Boolean).join(', '); save(); refreshErrs();
      const b = body.querySelector('.mrow[data-i="' + i + '"] .m-plist'); if (b) b.textContent = r.params || '+ paraméter…';
    };
    const redraw = () => { store(); done(); build(); };
    panel.append(h('div', { class: 'p-head' }, ps.length ? 'Paraméterek: irány, név, típus, alapérték' : 'A műveletnek még nincs paramétere.'));
    ps.forEach((p, k) => {
      const f = (key, ph, cls) => h('input', { type: 'text', class: cls, value: p[key] || '', placeholder: ph, spellcheck: 'false', oninput: ev => { p[key] = ev.target.value; store(); }, onchange: done });
      const line = h('div', { class: 'prm' });
      if (p.bad) line.append(f('text', 'név : Típus', 'p-name'));
      else line.append(
        h('select', { class: 'p-dir', title: 'Irány', onchange: ev => { p.dir = ev.target.value; store(); done(); } }, [['', 'in'], ['out', 'out'], ['inout', 'inout']].map(([v, l]) => h('option', { value: v, selected: v === (p.dir === 'in' ? '' : p.dir) }, l))),
        f('name', 'név', 'p-name'), h('span', { class: 'm-sep' }, ':'), typeSelect(p, known, () => { store(); done(); }), h('span', { class: 'm-sep' }, '='), f('def', 'alapérték', 'p-def'));
      const move = d => { [ps[k], ps[k + d]] = [ps[k + d], ps[k]]; redraw(); };
      line.append(h('button', { class: 'btn icon', type: 'button', title: 'Paraméter feljebb', disabled: k === 0, onclick: () => move(-1) }, '↑'),
        h('button', { class: 'btn icon', type: 'button', title: 'Paraméter lejjebb', disabled: k === ps.length - 1, onclick: () => move(1) }, '↓'),
        h('button', { class: 'btn icon danger', type: 'button', title: 'Paraméter törlése', onclick: () => { ps.splice(k, 1); redraw(); } }, '✕'));
      panel.append(line);
    });
    panel.append(h('button', { class: 'btn small', type: 'button', onclick: () => {
      const used = new Set(ps.map(p => p.name));
      let k = 1; while (used.has('p' + k)) k++;
      ps.push({ dir: '', name: 'p' + k, type: 'String', def: '' });
      redraw();
      const ins = body.querySelectorAll('.params .p-name'), last = ins[ins.length - 1];
      if (last) { last.focus(); last.select(); }
    } }, '+ Új paraméter'));
    return panel;
  };
  wrap.append(h('div', { class: 'mhead' }, h('label', null, title), toggle), body, summary);
  build();
  return wrap;
}

// eletvonal / objektumcsomopont: objektumnev es osztaly kulon (az osztaly a projekt tipusai kozul valaszthato)
function instanceRows(n, known, live, done) {
  const cur = splitInstance(n.name);
  const obj = h('input', { type: 'text', value: cur.obj, placeholder: n.kind === 'lifeline' ? 'pl. v (elhagyható)' : 'pl. rendelés' });
  const typ = h('input', { type: 'text', value: cur.type, placeholder: 'válassz osztályt', list: 'uml-cls', spellcheck: 'false' });
  const ok = () => { const t = typ.value.trim(); return !t || known.has(t) ? null : 'Nincs ilyen osztály a projekt osztálydiagramjain: ' + t + '.'; };
  const upd = () => { n.name = joinInstance(obj.value, typ.value); markErr(typ, ok()); live(); };
  for (const f of [obj, typ]) { f.addEventListener('input', upd); f.addEventListener('change', done); }
  const r1 = h('div', { class: 'prow' }, h('label', null, n.kind === 'lifeline' ? 'Objektum neve' : 'Név'), obj);
  const r2 = h('div', { class: 'prow' }, h('label', null, n.kind === 'lifeline' ? 'Osztály (típus)' : 'Típus (osztály, elhagyható)'), typ,
    h('datalist', { id: 'uml-cls' }, [...known.keys()].sort((p, q) => p.localeCompare(q, 'hu')).map(t => h('option', { value: t }))),
    h('div', { class: 'hint' }, known.size ? 'A projekt osztálydiagramjain szereplő osztályok közül választható.' : 'Még nincs osztály a projektben: előbb vegyél fel egyet egy osztálydiagramon.'));
  setTimeout(() => markErr(typ, ok()), 0);
  return [r1, r2];
}

// uzenet: felirat es a fogado eletvonal osztalyanak muveletei
export function messageProblem(project, e, recvNode) {
  if (!recvNode || e.kind === 'reply' || e.kind === 'noteLink' || e.kind === 'create' || e.kind === 'destroy') return null;
  const recv = splitInstance(recvNode.name).type;
  if (!recv) return null;
  const known = projectTypes(project);
  if (!known.has(recv)) return 'A fogadó életvonal osztálya (' + recv + ') nem szerepel a projekt osztálydiagramjain.';
  if (!String(e.label || '').trim()) return null;
  const ops = operationsOf(project, recv), nm = messageOpName(e.label);
  if (!nm) return 'Az üzenet nem művelethívás alakú (pl. ' + (ops[0] ? ops[0].name : 'muvelet') + '(…)).';
  return ops.some(o => o.name === nm) ? null : 'A(z) ' + recv + ' osztálynak nincs ' + nm + ' nevű művelete.';
}
function messageRows(app, e, b, lab, row, live, done) {
  const out = [];
  const recv = b ? splitInstance(b.name).type : '';
  const known = projectTypes(app.project);
  const ops = recv && known.has(recv) ? operationsOf(app.project, recv) : [];
  lab.addEventListener('input', () => markErr(lab, messageProblem(app.project, e, b)));
  out.push(row(e.kind === 'reply' ? 'Visszatérési érték' : 'Üzenet', lab));
  setTimeout(() => markErr(lab, messageProblem(app.project, e, b)), 0);
  if (e.kind !== 'reply' && e.kind !== 'destroy') {
    if (ops.length) {
      const sel = h('select', { onchange: ev => {
        const o = ops[+ev.target.value];
        if (!o) return;
        e.label = o.name + '(' + parseParams(o.params).map(p => p.name).join(', ') + ')';
        lab.value = e.label; markErr(lab, messageProblem(app.project, e, b)); live(); done();
      } }, h('option', { value: '' }, '– válassz műveletet –'), ops.map((o, i) => h('option', { value: i, selected: messageOpName(e.label) === o.name }, o.name + '(' + o.params + ')' + (o.ret ? ' : ' + o.ret : '') + (o.owner !== recv ? '   [' + o.owner + ']' : ''))));
      out.push(row('Művelet (' + recv + ')', sel, 'A fogadó osztály (és ősei) műveletei; a paraméterneveket az üzenetben a tényleges értékekre cserélheted.'));
    } else out.push(h('div', { class: 'hint' }, recv && known.has(recv) ? 'A(z) ' + recv + ' osztálynak még nincs művelete.' : 'Rendelj osztályt a fogadó életvonalhoz (dupla kattintás rajta), és a műveletei közül választhatsz.'));
  }
  return out;
}

// allapotatmenet: esemeny, orfeltetel es akcio kulon mezoben (a rajzon: esemeny [orfeltetel] / akcio)
function transitionRows(e, row, live, done) {
  const t = splitTransition(e.label);
  const f = (key, ph) => h('input', { type: 'text', value: t[key], placeholder: ph, oninput: ev => { t[key] = ev.target.value; e.label = joinTransition(t.trigger, t.guard, t.effect); live(); }, onchange: done });
  return [row('Esemény (trigger)', f('trigger', 'pl. fizetés')), row('Őrfeltétel (guard)', f('guard', 'pl. osszeg > 0'), 'A szögletes zárójelet a program teszi köré.'),
    row('Akció (effect)', f('effect', 'pl. szamlaKuld()'), 'A „/” jelet a program teszi elé. A rajzon: esemény [őrfeltétel] / akció')];
}
// aktivitas ele: orfeltetel es nev kulon (a rajzon: nev [orfeltetel])
function flowRows(e, row, live, done) {
  const t = splitFlow(e.label);
  const f = (key, ph) => h('input', { type: 'text', value: t[key], placeholder: ph, oninput: ev => { t[key] = ev.target.value; e.label = joinFlow(t.name, t.guard); live(); }, onchange: done });
  return [row('Őrfeltétel (guard)', f('guard', 'pl. van készlet'), 'A szögletes zárójelet a program teszi köré.'), row('Név (elhagyható)', f('name', ''))];
}
// szinkron / aszinkron uzenet: a vegrehajtas (doboz) hossza, valasz hozzaadasa
function execRows(app, e, row, live, done) {
  const a = activations(app.diag).find(x => x.id === e.id), out = [];
  if (a && app.diag.activations) out.push(row('Végrehajtás (doboz) hossza', h('input', { type: 'number', min: 10, step: 10, value: Math.round(a.end - a.start), oninput: ev => { setExecEnd(app.diag, e.id, a.start + (+ev.target.value || 10)); live(); }, onchange: done }),
    a.reply ? 'A doboz a válaszüzenetig tart. A vásznon a doboz alja és teteje húzható.' : 'A vásznon a doboz alja és teteje húzható.'));
  if (e.kind === 'sync' && e.from !== e.to && !pairReplies(app.diag).has(e.id)) out.push(h('div', { class: 'btnrow' }, h('button', { class: 'btn small', type: 'button', onclick: () => { addReply(app.diag, e); app.editor.render(); app.markDirty(); done(); app.refreshProps(); } }, '+ Válasz hozzáadása')));
  return out;
}

// asszociacio ket vege: szerepnev, multiplicitas, aggregacio, navigalhatosag
function assocEnds(e, a, b, ed, app, done, text, row) {
  const end = (side, node) => {
    const src = side === 'src';
    const mult = text(e, src ? 'srcMult' : 'tgtMult', 'pl. 0..*');
    mult.addEventListener('input', () => markErr(mult, checkMult(mult.value)));
    setTimeout(() => markErr(mult, checkMult(mult.value)), 0);
    const agg = h('select', { onchange: ev => { e[src ? 'srcAgg' : 'tgtAgg'] = ev.target.value; syncAssocKind(e); ed.render(); app.markDirty(); done(); app.refreshProps(); } },
      [['none', 'nincs (egyszerű vég)'], ['shared', 'aggregáció ◇ (ez az egész)'], ['composite', 'kompozíció ◆ (ez az egész)']].map(([v, l]) => h('option', { value: v, selected: aggOf(e, side) === v }, l)));
    const nav = h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: src ? !!e.srcNav : !!e.navigable, onchange: ev => { if (src) e.srcNav = ev.target.checked; else e.navigable = ev.target.checked; ed.render(); app.markDirty(); done(); } }), 'Navigálható ide (nyíl)');
    return h('div', { class: 'end', 'data-end': side }, h('div', { class: 'end-h' }, (src ? 'Kezdő vég: ' : 'Cél vég: ') + (node ? node.name || NODE_KINDS[node.kind].label : '?')),
      row('Szerepnév', text(e, src ? 'srcRole' : 'tgtRole')), row('Multiplicitás', mult), row('Aggregáció', agg), nav);
  };
  const both = aggOf(e, 'src') !== 'none' && aggOf(e, 'tgt') !== 'none';
  return h('div', null, h('div', { class: 'ends' }, end('src', a), end('tgt', b)),
    both ? h('div', { class: 'warn' }, 'Mindkét vég aggregáció/kompozíció: az UML szerint legfeljebb az egyik vég lehet az „egész”.') : null);
}

// fragmens: operator, operandusok (orfeltetellel), uj operandus / torles
function fragmentRows(n, ed, app, live, done, select, text, row) {
  const out = [];
  out.push(row('Operátor', select(n.operator || 'alt', OPERATORS, v => {
    n.operator = v;
    n.parts = n.parts || [];
    if (MULTI_OPERAND.has(v) && !n.parts.length) n.parts.push({ dy: Math.round(n.h / 2), guard: v === 'alt' ? 'else' : '' });
    if (!MULTI_OPERAND.has(v)) n.parts = [];
    if (v !== 'alt') for (const q of n.parts) if (q.guard === 'else') q.guard = '';   // az else csak az alt aga
    ed.render(); app.markDirty(); done(); app.refreshProps();
  }), 'alt, par, seq és strict: több operandus (blokk), szaggatott vonallal elválasztva; az elválasztó a vásznon húzható.'));
  out.push(row(MULTI_OPERAND.has(n.operator) ? '1. operandus őrfeltétele' : 'Őrfeltétel', text(n, 'guard', 'pl. x > 0')));
  if (MULTI_OPERAND.has(n.operator)) {
    (n.parts || []).slice().sort((p, q) => p.dy - q.dy).forEach((q, i) => {
      const t = h('input', { type: 'text', value: q.guard || '', placeholder: n.operator === 'alt' ? 'pl. else' : '', oninput: ev => { q.guard = ev.target.value; live(); }, onchange: done });
      const del = h('button', { class: 'btn icon danger', type: 'button', title: 'Operandus törlése', onclick: () => { n.parts.splice(n.parts.indexOf(q), 1); ed.render(); app.markDirty(); done(); app.refreshProps(); } }, '✕');
      out.push(h('div', { class: 'prow' }, h('label', null, (i + 2) + '. operandus őrfeltétele'), h('div', { class: 'inl' }, t, del)));
    });
    out.push(h('div', { class: 'btnrow' }, h('button', { class: 'btn small', type: 'button', onclick: () => { addPart(n); ed.render(); app.markDirty(); done(); app.refreshProps(); } }, '+ Új operandus')));
  }
  return out;
}

// osszetett allapot parhuzamos regioi (ortogonalis regiok): nev, uj regio, torles
function regionRows(n, ed, app, live, done, row) {
  const out = [];
  const parts = (n.parts || []).slice().sort((p, q) => p.dy - q.dy);
  const nameIn = (obj, key, ph) => h('input', { type: 'text', value: obj[key] || '', placeholder: ph, oninput: ev => { obj[key] = ev.target.value; live(); }, onchange: done });
  if (parts.length) {
    out.push(row('1. régió neve', nameIn(n, 'guard', 'elhagyható')));
    parts.forEach((q, i) => {
      const del = h('button', { class: 'btn icon danger', type: 'button', title: 'Régió törlése', onclick: () => { n.parts.splice(n.parts.indexOf(q), 1); ed.render(); app.markDirty(); done(); app.refreshProps(); } }, '✕');
      out.push(h('div', { class: 'prow' }, h('label', null, (i + 2) + '. régió neve'), h('div', { class: 'inl' }, nameIn(q, 'guard', 'elhagyható'), del)));
    });
  }
  out.push(row('Párhuzamos régiók (partíciók)', h('div', { class: 'btnrow' }, h('button', { class: 'btn small', type: 'button', onclick: () => { addPart(n); ed.render(); app.markDirty(); done(); app.refreshProps(); } }, '+ Új régió')),
    'Minden gombnyomás egy szaggatott vonallal tovább osztja a keretet; a régiók egyszerre aktívak. Az elválasztó a vásznon húzható, az alállapotokat a megfelelő régióba kell tenni.'));
  return out;
}

function switchKind(n, k) {
  n.kind = k;
  const def = NODE_KINDS[k];
  if (k === 'class' || k === 'interface' || k === 'datatype') { n.attrs = n.attrs || ''; n.ops = n.ops || ''; }
  if (k === 'composite') n.parts = n.parts || [];
  if (k === 'constraint' || k === 'note') n.text = n.text || '';
  if (k === 'enum') n.attrs = n.attrs || '';
  if (k !== 'class') n.abstract = false;
  n.minW = 0; n.minH = 0;
  n.w = def.w; n.h = def.h;
}
