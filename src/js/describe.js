// Leirasbol diagram: AI (helyi finomhangolt modell / API) vagy kozvetlenul a szoveges formatumbol.
import { h, showDialog, toast } from './ui.js';
import { parseDSL, detectType } from './dsl.js';
import { splitDescription, sanitizeDsl, analyzeDsl, parseClass } from './aitext.js';
import { SYSTEM_PROMPT, userMessage, cleanAiOutput, CHUNK_CHARS, generateDsl } from './aigen.js';
import { diagramToSVG } from './render.js';
import { TYPE_NAMES, TYPE_ORDER } from './model.js';
import { extractJson } from './jsonschema.js';
import { parseConllu, detectLanguage, prepareText, fixTokens, extractModel, modelToDsl, taggedText, combineWithAi } from './nlp.js';

export { SYSTEM_PROMPT, userMessage, cleanAiOutput, CHUNK_CHARS, generateDsl };

export const EXAMPLES = {
  class: 'Egy webshopban a Vásárló rendelést ad le. A Rendelés tételeket tartalmaz, minden tétel egy Termékre vonatkozik. A Vásárlónak van neve és e-mail címe. A Rendelésnek van dátuma és állapota. A Termék ára és neve mellett készletet is tárol. A Fizetés lehet Bankkártyás vagy Utalásos.',
  usecase: 'A vendég tud regisztrálni. A vásárló be tud jelentkezni, böngészni a termékek között, kosárba tenni és rendelést leadni. A rendelés leadásához be kell jelentkezni. Az adminisztrátor tud terméket felvenni és rendelést feldolgozni.',
  state: 'A rendelés Új állapotban indul. Fizetés után Kifizetett lesz, majd a csomagolás után Szállítás alatt. Kézbesítéskor Teljesítve, a fizetés előtt lemondható, ilyenkor Törölt.',
  sequence: 'A felhasználó bejelentkezik: a Böngésző elküldi a hitelesítési kérést a Szervernek, a Szerver lekérdezi az Adatbázist, az Adatbázis visszaadja a felhasználót, a Szerver tokent küld vissza a Böngészőnek.',
  activity: 'A folyamat a rendelés beérkezésével indul. Ellenőrizzük a készletet; ha van készlet, csomagolunk és szállítunk, ha nincs, értesítjük a vásárlót. A végén a rendelést lezárjuk.'
};

export const SAMPLE_DSL = {
  class: '@class\nabstract Szemely\n  - nev : String\n  - email : String\nVasarlo\n  + rendelesLead() : Rendeles\nRendeles\n  - datum : Date\n  + osszeg() : double\nTermek\n  - nev : String\n  - ar : double\ninterface Fizetheto\n  + fizet() : boolean\nBankkartya\nVasarlo -> Szemely\nBankkartya ..|> Fizetheto\nVasarlo [1] - [0..*] Rendeles : rendelesek\nRendeles *- [1..*] Termek : tetelek\nRendeles ..> Fizetheto\n',
  usecase: '@usecase\nactor: Vendeg\nactor: Vasarlo\nactor: Admin\nusecase: Regisztracio\nusecase: Bejelentkezes\nusecase: Rendeles\nusecase: Fizetes\nusecase: TermekFelvetel\nVendeg - Regisztracio\nVasarlo - Bejelentkezes\nVasarlo - Rendeles\nAdmin - TermekFelvetel\nRendeles ..> Bejelentkezes : include\nFizetes ..> Rendeles : extend\nVendeg -> Vasarlo\n',
  state: '@state\nstate: Uj\nstate: Kifizetett\nstate: SzallitasAlatt\nstate: Teljesitve\nstate: Torolt\n[*] -> Uj\nUj -> Kifizetett : fizetes\nKifizetett -> SzallitasAlatt : csomagolas\nSzallitasAlatt -> Teljesitve : kezbesites\nUj -> Torolt : lemondas\nTeljesitve -> [*]\nTorolt -> [*]\n',
  sequence: '@sequence\nparticipant: Bongeszo\nparticipant: Szerver\nparticipant: Adatbazis\nBongeszo -> Szerver : bejelentkezes(email, jelszo)\nSzerver -> Adatbazis : felhasznaloLekerdez(email)\nAdatbazis --> Szerver : felhasznalo\nSzerver --> Bongeszo : token\n',
  activity: '@activity\naction: RendelesBeerkezik\naction: KeszletEllenorzes\ndecision: VanKeszlet\naction: Csomagolas\naction: Szallitas\naction: VasarloErtesites\naction: Lezaras\n[*] -> RendelesBeerkezik\nRendelesBeerkezik -> KeszletEllenorzes\nKeszletEllenorzes -> VanKeszlet\nVanKeszlet -> Csomagolas : [van]\nVanKeszlet -> VasarloErtesites : [nincs]\nCsomagolas -> Szallitas\nSzallitas -> Lezaras\nVasarloErtesites -> Lezaras\nLezaras -> [*]\n'
};

export function describeDialog(app) {
  const native = window.native;
  // a nagy magyar nyelvi modell betoltese (kb. 4-5 s) a hatterben indul, mire a leiras elkeszul
  if (native && native.nlpWarm) native.nlpWarm('hu').catch(() => {});
  const desc = h('textarea', { rows: 5, class: 'full', placeholder: 'Írd le a rendszert (magyarul vagy angolul), vagy Java kódot a szekvenciadiagramhoz…' });
  const typeSel = h('select', null, h('option', { value: 'auto' }, 'Automatikus felismerés'), TYPE_ORDER.map(t => h('option', { value: t }, TYPE_NAMES[t])));
  const dsl = h('textarea', { rows: 9, class: 'full mono', spellcheck: 'false', placeholder: '@class\nSzemely\n  - nev : String\n…' });
  const status = h('div', { class: 'ai-status' }, '');
  const warn = h('div', { class: 'warn' });
  const prev = h('div', { class: 'preview' }, h('div', { class: 'muted' }, 'Az előnézet itt jelenik meg.'));
  const aiBtn = h('button', { class: 'btn primary', type: 'button' }, 'AI generálás');
  const exBtn = h('button', { class: 'btn', type: 'button' }, 'Példa');
  const nlpBtn = h('button', { class: 'btn', type: 'button', title: 'Gyors, AI-modell nélküli javaslat a mondatok szófajai alapján (főnév → osztály, melléknév → attribútum, ige → művelet)' }, 'Mondatelemzés');
  const nlpPanel = h('div', { class: 'nlp-panel', hidden: true });
  let cur = null, timer = null;

  const update = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const t = dsl.value.trim();
      prev.replaceChildren(); warn.textContent = ''; cur = null;
      if (!t) { prev.appendChild(h('div', { class: 'muted' }, 'Az előnézet itt jelenik meg.')); return; }
      try {
        const an = analyzeDsl(t);
        const clean = an.suspicious && !t.includes('"') ? sanitizeDsl(t, false) : null;
        const r = parseDSL(clean ? clean.dsl : t, typeSel.value);
        if (!r.diagram.nodes.length) { prev.appendChild(h('div', { class: 'muted' }, 'Nem található elem a szövegben.')); return; }
        cur = r.diagram;
        const s = diagramToSVG(r.diagram, 12);
        const wrap = h('div', { class: 'svgwrap' });
        wrap.innerHTML = s.svg;
        const svg = wrap.firstChild; svg.removeAttribute('width'); svg.removeAttribute('height'); svg.style.width = '100%'; svg.style.maxHeight = '300px';
        prev.appendChild(wrap);
        const w = [];
        if (clean) w.push(clean.removed + ' ismétlődő vagy felesleges tag/sor kimaradt a diagramból (a modell ismétlődő kimenetet adott).');
        if (r.warnings.length) w.push(r.warnings.length + ' sor nem értelmezhető: ' + r.warnings.slice(0, 3).join(' | '));
        warn.textContent = w.join(' ');
      } catch (e) { prev.appendChild(h('div', { class: 'err' }, 'Hiba: ' + e.message)); }
    }, 250);
  };
  dsl.addEventListener('input', update);
  typeSel.addEventListener('change', update);
  exBtn.addEventListener('click', () => {
    const t = typeSel.value === 'auto' ? app.diag.type : typeSel.value;
    desc.value = EXAMPLES[t];
    dsl.value = SAMPLE_DSL[t];
    update();
  });

  // ---------------------------------------------------------------- mondatelemzes (UDPipe + Abbott-szabalyok)
  nlpBtn.addEventListener('click', async () => {
    const d0 = desc.value.trim();
    if (!d0) { toast('Írd le a rendszert a leírás mezőben.', true); return; }
    if (!native || !native.nlpParse) { status.className = 'ai-status err'; status.textContent = 'A mondatelemzés csak a telepített alkalmazásban érhető el.'; return; }
    const kind = typeSel.value === 'auto' ? (app.diag && app.diag.type === 'usecase' ? 'usecase' : 'class') : typeSel.value;
    if (kind !== 'class' && kind !== 'usecase') { status.className = 'ai-status err'; status.textContent = 'A mondatelemzés osztály- és használati eset diagramot javasol; ehhez a típushoz használd az AI generálást.'; return; }
    const js = extractJson(d0);
    const d = js && js.text ? js.text : d0;
    const lang = detectLanguage(d);
    nlpBtn.disabled = true; status.className = 'ai-status busy'; status.textContent = 'Mondatelemzés (' + (lang === 'hu' ? 'magyar' : 'angol') + ')…';
    const t0 = Date.now();
    const what = status.textContent;
    if (native.onNlpProgress) native.onNlpProgress(p => { if (nlpBtn.disabled) status.textContent = what + ' ' + p + '%'; });
    const r = await native.nlpParse(prepareText(d), lang);
    nlpBtn.disabled = false;
    if (!document.body.contains(dsl)) return;
    if (!r.ok) { status.className = 'ai-status err'; status.textContent = r.error; return; }
    const sents = fixTokens(parseConllu(r.conllu), lang);
    const model = extractModel(sents, lang);
    showNlp(sents, model, kind);
    const n = kind === 'usecase' ? model.actors.length + ' szereplő, ' + model.usecases.length + ' használati eset' : model.classes.length + ' osztály, ' + model.rels.length + ' kapcsolat';
    status.className = 'ai-status ok';
    status.textContent = 'Mondatelemzés kész (' + ((Date.now() - t0) / 1000).toFixed(1) + ' mp, ' + sents.length + ' mondat, ' + (lang === 'hu' ? 'magyar' : 'angol') + '): ' + n + '. Szabályalapú javaslat: a jelölőnégyzetekkel válogass, a szöveges formátumban javíts.';
  });

  function showNlp(sents, model, kind) {
    const off = new Set();
    const regen = () => { dsl.value = modelToDsl(model, kind, { off }); update(); };
    const box = (id, label, title, sub) => {
      const cb = h('input', { type: 'checkbox' });
      cb.checked = true;
      cb.addEventListener('change', () => { if (cb.checked) off.delete(id); else off.add(id); regen(); });
      return h('label', { class: 'nlp-item' + (sub ? ' sub' : ''), title: title || '' }, cb, ' ', label);
    };
    // kiemelt szoveg
    const text = h('div', { class: 'nlp-text' });
    for (const t of taggedText(sents, model.tags)) {
      if (t.text === '\n') { text.appendChild(document.createTextNode(' ')); continue; }
      text.appendChild(t.tag ? h('span', { class: 'tg-' + t.tag }, t.text) : document.createTextNode(t.text));
      if (t.space) text.appendChild(document.createTextNode(' '));
    }
    const legend = h('div', { class: 'nlp-legend' },
      h('span', { class: 'tg-class' }, 'osztály (főnév)'), h('span', { class: 'tg-attr' }, 'attribútum'), h('span', { class: 'tg-op' }, 'művelet (ige)'),
      h('span', { class: 'tg-noun' }, 'egyéb főnév'), h('span', { class: 'tg-verb' }, 'egyéb ige'), h('span', { class: 'tg-adj' }, 'melléknév'));
    const list = h('div', { class: 'nlp-list' });
    if (kind === 'usecase') {
      list.appendChild(h('div', { class: 'nlp-h' }, 'Szereplők'));
      for (const a of model.actors) list.appendChild(box('c:' + a, a));
      list.appendChild(h('div', { class: 'nlp-h' }, 'Használati esetek'));
      model.usecases.forEach((u, i) => list.appendChild(box('u:' + i, u.name + ' (' + u.actor + ')', u.evidence)));
    } else {
      list.appendChild(h('div', { class: 'nlp-h' }, 'Osztályok és tagjaik'));
      for (const c of model.classes) {
        list.appendChild(box('c:' + c.name, h('b', null, c.name)));
        for (const a of c.attrs) list.appendChild(box('a:' + c.name + '.' + a.name, '− ' + a.name + ' : ' + a.type, a.evidence, true));
        for (const o of c.ops) list.appendChild(box('o:' + c.name + '.' + o.name, '+ ' + o.name + '(' + (o.param || '') + ')', o.evidence, true));
      }
      if (model.rels.length) list.appendChild(h('div', { class: 'nlp-h' }, 'Kapcsolatok'));
      const sym = { '-': '—', 'o-': '◇—', '*-': '◆—', '->': '—▷' };
      model.rels.forEach((r, i) => list.appendChild(box('r:' + i, r.a + ' ' + (sym[r.tok] || r.tok) + ' ' + r.b + (r.label ? ' : ' + r.label : ''), r.evidence)));
    }
    nlpPanel.replaceChildren(h('div', { class: 'nlp-cols' }, h('div', { class: 'nlp-left' }, legend, text), list));
    nlpPanel.hidden = false;
    regen();
  }

  let running = false, cancel = false;
  aiBtn.addEventListener('click', async () => {
    nlpPanel.hidden = true;
    if (running) { cancel = true; aiBtn.disabled = true; status.textContent = 'Megszakítás… (a folyamatban lévő rész még befejeződik)'; return; }
    const d = desc.value.trim();
    if (!d) { toast('Írd le a rendszert a leírás mezőben.', true); return; }
    if (!native || !native.aiComplete) { status.textContent = 'AI-hívás csak a telepített alkalmazásban érhető el.'; return; }
    running = true; cancel = false; aiBtn.textContent = 'Megszakítás'; status.className = 'ai-status busy';
    const t0 = Date.now();
    let label = 'Generálás…';
    const tick = setInterval(() => { if (document.body.contains(dsl)) status.textContent = label + ' (' + Math.round((Date.now() - t0) / 1000) + ' mp)'; }, 1000);
    const nParts = splitDescription(d, CHUNK_CHARS).length;
    if (nParts > 1) toast('A hosszú leírást ' + nParts + ' részre bontom, részenként generálok.');
    const r = await generateDsl(native, d, typeSel.value, {
      cancelled: () => cancel || !document.body.contains(dsl),
      progress: (i, n) => { label = n > 1 ? 'Generálás: ' + (i + 1) + '/' + n + '. rész (processzoron részenként ~0,5–2 perc; az első híváskor a modell is betöltődik)' : 'Generálás (processzoron 1–3 perc is lehet; az első híváskor a modell is betöltődik)'; },
      partial: (text) => { if (document.body.contains(dsl)) { dsl.value = text; update(); } }
    });
    clearInterval(tick); running = false; aiBtn.textContent = 'AI generálás'; aiBtn.disabled = false;
    if (!document.body.contains(dsl)) return;
    if (!r.ok) { status.className = 'ai-status err'; status.textContent = r.error; return; }
    dsl.value = r.dsl;
    const notes = [];
    // hosszu szovegnel az AI neha a szovegben nem szereplo osztalyokat talal ki: a mondatelemzes szototarával kiszurjuk oket
    if (r.source !== 'json' && r.type === 'class' && r.parts > 1 && native.nlpParse) {
      try {
        const js = extractJson(d);
        const t = js && js.text ? js.text : d;
        const lang = detectLanguage(t);
        const pr = await native.nlpParse(prepareText(t), lang);
        if (pr.ok && document.body.contains(dsl)) {
          const sents = fixTokens(parseConllu(pr.conllu), lang);
          const pc = parseClass(r.dsl);
          const ai = [...pc.classes.values()].map(c => ({ name: c.name, prefix: c.prefix, attrs: c.attrs.map(a => a.text), ops: c.ops.map(a => a.text) }));
          const cmb = combineWithAi(ai, pc.rels, extractModel(sents, lang), sents, { drop: true, add: false });
          if (cmb.dropped.length) { dsl.value = cmb.dsl; notes.push(cmb.dropped.length + ' kitalált osztály kiszűrve, mert a neve nem szerepel a szövegben (' + cmb.dropped.join(', ') + ')'); }
        }
      } catch (e) { /* a szures elhagyhato */ }
    }
    update();
    if (r.removed) notes.push(r.removed + ' ismétlődő/felesleges sor kitisztítva');
    if (r.truncated) notes.push(r.truncated + ' rész a hosszkorlát miatt csonka lett – ellenőrizd, hogy nem hiányzik-e elem');
    if (r.error) notes.push('nem minden rész készült el: ' + r.error);
    status.className = 'ai-status ' + (r.error || r.truncated ? 'err' : 'ok');
    if (r.source === 'json') {
      status.className = 'ai-status ok';
      status.textContent = 'A leírásban talált JSON-példaadatból készült a diagram (' + r.entities.length + ' osztály, ' + r.relations + ' kapcsolat; AI nélkül, azonnal). A mezők típusai az értékekből, a kapcsolatok az xxxId / xxxIds hivatkozásokból származnak. A szöveges leírás műveleteit nem tartalmazza – szükség esetén egészítsd ki.';
      return;
    }
    status.textContent = 'Kész ('+ Math.round((Date.now() - t0) / 1000) + ' mp, ' + r.done + '/' + r.parts + ' rész).' + (notes.length ? ' ' + notes.join('; ') + '.' : '') + ' Ellenőrizd az előnézetet, szükség esetén javítsd a szöveget, majd Létrehozás.';
  });

  const body = h('div', { class: 'desc-dlg' },
    h('div', { class: 'row2' }, h('label', null, 'Leírás'), h('div', { class: 'grow' }), typeSel, exBtn, nlpBtn, aiBtn),
    desc, status, nlpPanel,
    h('label', null, 'Szöveges formátum (szerkeszthető – ezt építi diagrammá)'),
    dsl, warn, prev);
  showDialog({
    title: 'Diagram leírásból', width: 760, content: body,
    buttons: [{ label: 'Mégse', value: null }, { label: 'Létrehozás', primary: true, onClick: () => {
      if (!cur) { toast('Nincs létrehozható diagram – adj meg szöveges formátumot.', true); return false; }
      app.addDiagramObject(cur);
      return true;
    } }]
  });
  // ha van kijelolt tipus, javasolja a peldat
  desc.focus();
  void detectType;
}
