// Leirasbol diagram: AI (helyi finomhangolt modell / API) vagy kozvetlenul a szoveges formatumbol.
import { h, showDialog, toast } from './ui.js';
import { parseDSL, detectType } from './dsl.js';
import { splitDescription, sanitizeDsl, analyzeDsl } from './aitext.js';
import { SYSTEM_PROMPT, userMessage, cleanAiOutput, CHUNK_CHARS, generateDsl } from './aigen.js';
import { diagramToSVG } from './render.js';
import { TYPE_NAMES, TYPE_ORDER } from './model.js';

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
  const desc = h('textarea', { rows: 5, class: 'full', placeholder: 'Írd le a rendszert (magyarul vagy angolul), vagy Java kódot a szekvenciadiagramhoz…' });
  const typeSel = h('select', null, h('option', { value: 'auto' }, 'Automatikus felismerés'), TYPE_ORDER.map(t => h('option', { value: t }, TYPE_NAMES[t])));
  const dsl = h('textarea', { rows: 9, class: 'full mono', spellcheck: 'false', placeholder: '@class\nSzemely\n  - nev : String\n…' });
  const status = h('div', { class: 'ai-status' }, '');
  const warn = h('div', { class: 'warn' });
  const prev = h('div', { class: 'preview' }, h('div', { class: 'muted' }, 'Az előnézet itt jelenik meg.'));
  const aiBtn = h('button', { class: 'btn primary', type: 'button' }, 'AI generálás');
  const exBtn = h('button', { class: 'btn', type: 'button' }, 'Példa');
  let cur = null, timer = null;

  const update = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const t = dsl.value.trim();
      prev.replaceChildren(); warn.textContent = ''; cur = null;
      if (!t) { prev.appendChild(h('div', { class: 'muted' }, 'Az előnézet itt jelenik meg.')); return; }
      try {
        const an = analyzeDsl(t);
        const clean = an.suspicious ? sanitizeDsl(t, false) : null;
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

  let running = false, cancel = false;
  aiBtn.addEventListener('click', async () => {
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
    dsl.value = r.dsl; update();
    const notes = [];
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
    h('div', { class: 'row2' }, h('label', null, 'Leírás'), h('div', { class: 'grow' }), typeSel, exBtn, aiBtn),
    desc, status,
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
