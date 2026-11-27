// Mondatelemzes alapu (Abbott-fele) diagramjavaslat: a UDPipe CoNLL-U kimenetebol (szofaj, szoto, mondatreszek)
// szabalyokkal osztaly-, attributum-, muvelet- es kapcsolatjelolteket keszit, magyar es angol szovegre.
//   fonev (alany / targy / birtokos)         -> osztaly
//   birtokolt fonev ("X-nek van Y-a", "X has Y", "Y of X", "X Y-a"), tarolt adat, melleknev -> attributum
//   ige (alany + targy)                       -> muvelet az alany osztalyaban + asszociacio az alany es a targy kozott
//   "X egy Y", "X is a Y"                     -> oroklodes;  "X lehet A vagy B", "X can be A or B" -> A, B oroklodik X-bol
//   "tartalmaz / all / contains / consists"   -> kompozicio
// A fuggvenyek DOM-fuggetlenek (Node-ban tesztelhetok).

// ---------------------------------------------------------------- CoNLL-U
export function parseConllu(text) {
  const sents = [];
  let cur = null;
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (!line) { if (cur && cur.tokens.length) sents.push(cur); cur = null; continue; }
    if (!cur) cur = { text: '', tokens: [] };
    if (line.startsWith('#')) { const m = /^# text = (.*)$/.exec(line); if (m) cur.text = m[1]; continue; }
    const c = line.split('\t');
    if (c.length < 8 || !/^\d+$/.test(c[0])) continue;   // tobbszavas tokenek (1-2) es ures csomopontok kihagyasa
    const feats = {};
    if (c[5] && c[5] !== '_') for (const f of c[5].split('|')) { const i = f.indexOf('='); if (i > 0) feats[f.slice(0, i)] = f.slice(i + 1); }
    cur.tokens.push({ id: +c[0], form: c[1], lemma: c[2] === '_' ? c[1] : c[2], upos: c[3], xpos: c[4], feats, head: +c[6], deprel: c[7], misc: c[9] || '_' });
  }
  if (cur && cur.tokens.length) sents.push(cur);
  return sents;
}

// ---------------------------------------------------------------- nyelvfelismeres
const HU_WORDS = new Set(['az', 'es', 'egy', 'van', 'hogy', 'nem', 'is', 'meg', 'minden', 'vagy', 'kell', 'lehet', 'tud', 'ha', 'akkor', 'amely', 'ami', 'aki', 'mint', 'pedig']);
const EN_WORDS = new Set(['the', 'and', 'is', 'of', 'to', 'an', 'has', 'are', 'on', 'this', 'in', 'can', 'has', 'have', 'each', 'with', 'for', 'are', 'be', 'or', 'that', 'which', 'who', 'it', 'by']);
export function detectLanguage(text) {
  const s = String(text || '').toLowerCase();
  let hu = (s.match(/[őűáéíóúöü]/g) || []).length * 0.5, en = 0;
  for (const w of s.normalize('NFD').replace(/[̀-ͯ]/g, '').split(/[^a-z]+/)) {
    if (HU_WORDS.has(w)) hu += 1;
    if (EN_WORDS.has(w)) en += 1;
  }
  return hu > en ? 'hu' : 'en';
}

// Elokeszites az elemzonek: a mondat belsejeben nagybetuvel irt kozneveket ("a Vasarlo rendelest ad le") az elemzo tulajdonnevnek
// veszi, ezert kisbetusitjuk (a mondatkezdo szavak es a csupa nagybetus roviditesek maradnak).
export function prepareText(text) {
  return String(text || '').replace(/(?<=[^.!?:\n\s•\-*][ \t]+)(\p{Lu}\p{Ll}+)/gu, (w) => w.toLowerCase());
}

// Az elemzo tipikus magyar hibainak javitasa: birtokos alaku attributum-szavak ("neve", "cime", "ara") fonevkent, helyes szotovel;
// igekotos igek ("ad le" -> "lead", "log in" -> "log in") osszevonasa a szotoben.
const HU_POSS_SUFFIX = /^(a|e|ja|je|ai|ei|uk|uk|juk|juk|at|et|jat|jet|ait|eit|aik|eik|ak|ek|nak|nek|val|vel|ra|re|ban|ben)$/;
export function fixTokens(sents, lang) {
  // szoto-egyeztetes a szovegen belul: ha egy fonev alakja egy masutt elofordulo, hosszabb fonevi szotovel kezdodik
  // ("termekre" -> "terme" helyett "termek"), azt hasznaljuk
  const known = new Map();   // szoto -> elofordulas
  for (const sent of sents) for (const t of sent.tokens) if (t.upos === 'NOUN' && t.lemma.length >= 3) { const l = t.lemma.toLowerCase(); known.set(l, (known.get(l) || 0) + 1); }
  const cnt = (l) => known.get(l) || 0;
  for (const sent of sents) for (const t of sent.tokens) {
    if (t.upos !== 'NOUN' && t.upos !== 'PROPN') continue;
    const f = t.form.toLowerCase(), l = t.lemma.toLowerCase(), fk = K(f), lk = K(l);
    let best = '';
    for (const k of known.keys()) if (k.length > l.length && k.length > best.length && fk.startsWith(K(k)) && (K(k).startsWith(lk) || (lk === fk && fk.length - K(k).length <= 4)) && cnt(k) >= cnt(l) &&
      !(lang === 'hu' && lk.length >= 3 && K(k).startsWith(lk) && /^(t|at|et|ot)$/.test(K(k).slice(lk.length)))) best = k;
    if (!best && lang === 'hu' && l === f && /.{4,}(ja|je|jat|jet|ja|jet)$/.test(K(l))) { t.lemma = t.lemma.replace(/(ja|je|ját|jét|jat|jet)$/i, ''); t.feats['Person[psor]'] = '3'; continue; }
    // "konyve" -> "konyv", "varolistar" -> "varolista", "klubj" -> "klub": a szoto egy ismert szotobol es egy rovid ragmaradekbol all
    if (!best) for (const k of known.keys()) if ((cnt(k) > cnt(l) || (lang === 'hu' && cnt(k) >= cnt(l) && t.feats.Case === 'Acc' && /^(t|at|et|ot)$/.test(l.slice(k.length)))) && l.length > k.length && l.startsWith(k) && l.length - k.length <= 2 && /^(a|e|ja|je|i|j|r|ra|re|t|at|et|k|ok|ek|ai|ei)$/.test(l.slice(k.length)) && k.length >= 3) { t.lemma = k; break; }
    if (best) { t.lemma = best; if (lang === 'hu' && f.length - best.length <= 3 && !/k/.test(f.slice(best.length, best.length + 1))) t.feats.Number = 'Sing'; }
  }
  // modalis ige + fonevi igenev szerkezet rendbetetele: "az ugyfel penzt tud felvenni", "a vendeg rendelni tud pizzat"
  if (lang === 'hu') for (const sent of sents) {
    const T = sent.tokens, by = (id) => T.find(x => x.id === id);
    for (const t of T) {
      // kotoszohoz kotott targy ("es egyenleget tud"): a kotoszo fejehez
      const h = by(t.head);
      if (isNoun(t) && /^(obj|nsubj|obl)/.test(t.deprel) && h && h.upos === 'CCONJ') { const hh = by(h.head); if (hh) t.head = hh.id; }
    }
    for (const t of T) {
      // targy vagy alanyesetu fonev egy masik fonev ala kotve ("az ugyfel penzt", "dolgozoja penzt"): a legkozelebbi ige ala
      let h = by(t.head);
      if (t.upos === 'NOUN' && h && isNoun(h) && ((t.deprel === 'obj' && t.feats.Case === 'Acc') || (t.deprel === 'obl' && t.feats.Case === 'Nom' && !kids(sent, t, 'case').length))) {
        let v = h; for (let n = 0; v && v.upos !== 'VERB' && n < 5; n++) v = by(v.head);
        if (v && v.upos === 'VERB') t.head = v.id;
      }
    }
    for (const t of T) {
      // "az olvaso konyvet kolcsonoz ki": az alanyt az elemzo a birtokjel nelkuli targy birtokosanak veszi -> az ige alanya
      const h = by(t.head), v = h && by(h.head), poss = h && h.feats['Person[psor]'] && h.feats['Person[psor]'] !== 'None';
      if (t.upos === 'NOUN' && t.deprel === 'nmod:att' && t.feats.Case === 'Nom' && h && isNoun(h) && !poss && h.deprel === 'obj' && t.id < h.id &&
        v && v.upos === 'VERB' && !kids(sent, v, /^nsubj/).length && v.id > h.id && !T.some(x => x.id > t.id && x.id < v.id && /^(CCONJ|PUNCT)$/.test(x.upos))) { t.head = v.id; t.deprel = 'nsubj'; }
    }
    for (const t of T) {
      // alanyesetu, nevelos, nevutonelkuli fonev hatarozokent elemezve, az igenek nincs alanya: alany
      const h = by(t.head);
      if (t.upos === 'NOUN' && t.deprel === 'obl' && t.feats.Case === 'Nom' && h && h.upos === 'VERB' && !kids(sent, h, /^(case)$/).length && !kids(sent, t, 'case').length && !kids(sent, h, /^nsubj/).length) t.deprel = 'nsubj';
    }
    for (const y of T) {
      // "neve es e-mail cime": az elemzo a felsorolas elso tagjat a masodik birtokosanak veszi -> mellerendeles
      const x = by(y.head), poss = (t) => t && t.feats['Person[psor]'] && t.feats['Person[psor]'] !== 'None';
      if (!(isNoun(y) && y.deprel === 'nmod:att' && poss(y) && poss(x) && isNoun(x))) continue;
      const c = kids(sent, y, 'conj').find(z => z.id < x.id);
      if (!c && !kids(sent, y, 'cc').length) continue;
      y.head = x.head; y.deprel = x.deprel; x.head = y.id; x.deprel = 'conj';
      for (const z of T) if (z.head === y.id && z.deprel === 'cc') z.head = x.id;
      if (c) { c.head = x.id; c.deprel = 'compound'; }
    }
    for (const t of T) {
      // "meg tudja nezni az orarendet es le tud iratkozni": a kotoszo elotti targy az elozo tagmondat igejehez tartozik
      const h = by(t.head);
      if (t.upos === 'NOUN' && t.deprel === 'obj' && h && h.upos === 'VERB' && h.deprel === 'conj' && t.id < h.id) {
        const cc = kids(sent, h, 'cc')[0], prevV = by(h.head);
        if (cc && t.id < cc.id && prevV && prevV.upos === 'VERB' && prevV.id < t.id) t.head = prevV.id;
      }
    }
    for (const t of T) {
      if (t.upos !== 'VERB' || !/^(tud|akar|fog|kell|szokott|szeretne|szeret|kezd|probal)$/.test(K(t.lemma))) continue;
      const x = T.filter(y => y.head === t.id && /^xcomp/.test(y.deprel) && y.upos === 'VERB' && y.feats.VerbForm === 'Inf').sort((a, b) => Math.abs(a.id - t.id) - Math.abs(b.id - t.id))[0];
      if (!x) continue;
      // targy a modalis igen -> a fonevi igenevre
      if (!kids(sent, x, /^obj$/).length) for (const o of kids(sent, t, /^obj$/)) o.head = x.id;
      // alany a fonevi igeneven -> a modalis igere
      if (!kids(sent, t, /^nsubj/).length) for (const s of kids(sent, x, /^nsubj$/)) s.head = t.id;
      // igekoto, amely a modalis ige elott all, de egy fonevhez kototte az elemzo ("a futar ki tudja szallitani")
      const prev = by(t.id - 1);
      if (prev && prev.deprel === 'compound:preverb' && prev.head !== x.id) { prev.head = x.id; }
    }
  }
  for (const sent of sents) {
    for (const t of sent.tokens) {
      if (lang === 'hu' && t.upos !== 'VERB' && t.upos !== 'DET' && t.upos !== 'PRON') {
        const f = K(t.form);
        for (const w of ATTR_WORDS) {
          if (w.length < 2 || !f.startsWith(w) || f === w) continue;
          if (!HU_POSS_SUFFIX.test(f.slice(w.length))) continue;
          if (w.length < 3 && !['ar'].includes(w)) continue;
          t.upos = 'NOUN'; t.lemma = t.form.slice(0, w.length); t.feats['Person[psor]'] = t.feats['Person[psor]'] && t.feats['Person[psor]'] !== 'None' ? t.feats['Person[psor]'] : '3';
          break;
        }
      }
      // "a vasarlo rendelest ad le": a mondat eleji -o/-o kepzos szot az elemzo melleknevi igenevnek veszi; ha az igenek nincs alanya, ez az alany
      if (lang === 'hu' && t.upos === 'ADJ' && t.feats.VerbForm === 'PartPres' && /^amod/.test(t.deprel)) {
        const head = sent.tokens.find(x => x.id === t.head);
        const verb = head && sent.tokens.find(x => x.id === head.head && x.upos === 'VERB');
        const prev = sent.tokens.find(x => x.id === t.id - 1);
        if (head && head.feats.Case === 'Acc' && verb && !sent.tokens.some(x => x.head === verb.id && /^nsubj/.test(x.deprel)) && prev && prev.upos === 'DET') {
          t.upos = 'NOUN'; t.head = verb.id; t.deprel = 'nsubj'; t.feats.Case = 'Nom';
        }
      }
      if (t.upos === 'VERB' && /^(tud|akar|fog|kell|lehet|szokott|szeretne|szeret|kezd|probal)$/.test(K(t.lemma))) {
        const prt = sent.tokens.find(x => x.deprel === 'compound:preverb' && (x.head === t.id || x.id === t.id - 1));
        const x = sent.tokens.find(y => y.head === t.id && /^xcomp/.test(y.deprel) && y.upos === 'VERB' && y.id > t.id);
        if (prt && x) prt.head = x.id;
      }
      if (lang === 'hu' && t.upos === 'NOUN' && t.feats.Number === 'Plur') {
        const rest = K(t.form).slice(K(t.lemma).length);
        if (!/[ki]/.test(rest)) t.feats.Number = 'Sing';
      }
      if (lang === 'hu' && t.upos === 'VERB' && /.{3,}(hat|het)$/.test(t.lemma)) {
        const irr = [[/vehet$/, 'vesz'], [/tehet$/, 'tesz'], [/vihet$/, 'visz'], [/mehet$/, 'megy'], [/jöhet$/, 'jön'], [/ehet$/, 'eszik'], [/ihat$/, 'iszik']].find(([rx]) => rx.test(t.lemma));
        t.lemma = irr ? t.lemma.replace(irr[0], irr[1]) : t.lemma.replace(/(hat|het)$/, '');
      }
      if (lang === 'hu' && t.upos === 'VERB' && /(zz|ss|jj)$/.test(t.lemma)) t.lemma = t.lemma.slice(0, -1);
      // targyragos (-t) fonev alanykent elemezve: targy
      if (lang === 'hu' && t.upos === 'NOUN' && t.deprel === 'nsubj' && /t$/.test(K(t.form)) && !/t$/.test(K(t.lemma)) && K(t.form) !== K(t.lemma)) { t.deprel = 'obj'; t.feats.Case = 'Acc'; }
      if (lang === 'hu' && t.upos === 'VERB') {
        const nyv = sent.tokens.find(x => x.head === t.id && K(x.form) === 'nyilvan');
        if (nyv) { t.lemma = 'nyilvántart'.startsWith(t.lemma) || t.lemma === 'tart' ? 'nyilvántart' : t.lemma; nyv.deprel = 'compound:done'; }
      }
      if (t.upos === 'VERB') {
        const prt = sent.tokens.find(x => x.head === t.id && (x.deprel === 'compound:preverb' || x.deprel === 'compound:prt'));
        if (prt) t.lemma = lang === 'hu' ? prt.form.toLowerCase() + t.lemma : t.lemma + ' ' + prt.form.toLowerCase();
      }
    }
  }
  return sents;
}

// ---------------------------------------------------------------- nevek
export function ascii(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9 _-]/g, ''); }
function words(s) { return ascii(s).split(/[\s_-]+/).filter(Boolean); }
export function pascal(s) { return words(s).map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(''); }
export function camel(s) { const p = pascal(s); return p ? p[0].toLowerCase() + p.slice(1) : p; }
const K = (s) => ascii(s).toLowerCase().replace(/[^a-z0-9]/g, '');

// ---------------------------------------------------------------- szokeszletek (szoto, ekezet nelkul)
// tipikusan attributumot jelolo fonevek (ha birtokoltak, nem kulon osztalyok)
const ATTR_WORDS = new Set(('nev name email cim address telefon telefonszam phone date datum ido time idopont price ar osszeg amount cost koltseg dij fee ' +
  'mennyiseg quantity szam number darabszam count status allapot id azonosito identifier title leiras description szin color colour kor age meret size ' +
  'suly weight kapacitas capacity letszam password jelszo username felhasznalonev birthdate szuletesidatum hatarido deadline rating ertekeles pontszam score ' +
  'kod code tipus type kategorianev nyelv language url link megjegyzes note comment hossz length szelesseg width magassag height ertek value ' +
  'hely kezdes kezdet start veg end vege lejarat expiry expiration hely location helyszin varos city orszag country iranyitoszam zip zipcode isbn ' +
  'salary szuletesnap birthday nem gender evfolyam year ev honap month nap day ora hour perc minute keszlet stock egyenleg balance szazalek percent').split(' '));
// tul altalanos fonevek: nem lesznek osztalyok
const STOP_NOUNS = new Set(('dolog thing resz part mod way eset case lehetoseg possibility alkalom occasion fajta kind tipus type fele sort mas egyeb other ' +
  'tobb more lot sok minden everything valami something semmi nothing barmi anything rendszer system alkalmazas application app program software szoftver ' +
  'adat data informacio information funkcio function feature funkcionalitas lista list kovetelmeny requirement cel goal feladat task pelda example ' +
  'egyseg unit szint level oldal page kepernyo screen menu gomb button felulet interface folyamat process modszer method muvelet operation ' +
  'fajl file adatbazis database json tabla table mezo field ertek value szoveg text esetben eseten alapjan basis kozott between soran during mellett ' +
  'erdekeben vegett szerint according tobbi rest egyik one masik another elso first utolso last uj new kovetkezo next ' +
  'barmikor mindig soha gyakran az ez fo max min alap altal kezdo let pl stb inaktiv aktiv kozott mint illetve valamint ill eseten eset ok vonatkozas reszlet attekintes osszesites ' +
  'mukodes tamogatas megorzes biztonsag hivatkozas jogosultsag hozzaferes kezeles nyilvantartas kovetes toplista statusz allapot').split(' '));
// allitmanyi melleknevek, amelyek hosszu szovegben is attributumok (logikai allapot)
const ATTR_ADJ = /^(aktiv|active|elerheto|available|torolt|deleted|lezart|closed|nyitott|open|fizetett|paid|ervenyes|valid|jovahagyott|approved|tiltott|blocked)$/;
const isTechnical = (k) => /^(ugyvitel|json|fajl|file|program|szoftver|adatbazis|felulet|szerepkor|konfig|betoltes|adatbetoltes|felhasznalofiok)/.test(k) || (k.length > 8 && k.endsWith('rendszer'));
// "birtokol / tarol / tartalmaz" igek
const HAVE_VERBS = new Set(['van', 'rendelkezik', 'birtokol', 'tarol', 'nyilvantart', 'rogzit', 'megad', 'have', 'own', 'store', 'keep', 'hold', 'record', 'track', 'possess']);
const PART_VERBS = new Set(['tartalmaz', 'all', 'magaban', 'foglal', 'contain', 'include', 'comprise', 'consist']);
// nem muvelet igek (segedige, letige, modalis)
const SKIP_VERBS = new Set(['van', 'lesz', 'lehet', 'kell', 'tud', 'szokott', 'akar', 'fog', 'nincs', 'vannak', 'be', 'have', 'do', 'can', 'may', 'must', 'shall', 'should', 'will', 'would', 'could', 'need', 'get', 'become']);
// tobbes / sok mennyisegre utalo szavak
const MANY_WORDS = new Set(['tobb', 'szamos', 'sok', 'osszes', 'tobbfele', 'kulonbozo', 'many', 'several', 'multiple', 'more', 'all', 'various', 'any', 'some']);
// szemelyre utalo fonevek (hasznalati eset: szereplo)
const PERSON_RE = /(felhasznalo|vasarlo|ugyfel|kliens|vendeg|admin|adminisztrator|tag|olvaso|tanar|diak|hallgato|oktato|orvos|beteg|pszichologus|dolgozo|munkatars|alkalmazott|vezeto|operator|ugyintezo|kezelo|tulajdonos|szerzo|elado|vevo|latogato|jelentkezo|onkentes|szervezo|futar|sofor|pincer|recepcios|konyvtaros|ugyelet|user|customer|client|guest|member|student|teacher|doctor|patient|employee|staff|manager|owner|author|seller|buyer|visitor|volunteer|organizer|librarian|clerk|operator)$/;
const PERSON_SUFFIX_HU = /(os|es|os|as|o|ö|ő)$/;

function attrType(k) {
  if (/(nev|name|cim|email|leiras|title|description|kod|code)$/.test(k)) return 'String';
  if (/(datum|date|ido|time|idopont|hatarido|deadline|lejarat|expir|kezdes|start|veg|end|szuletes|birth|nap|day)$/.test(k) || /datum|date/.test(k)) return 'Date';
  if (/(ar|price|osszeg|amount|cost|koltseg|dij|fee|fizetes|salary|egyenleg|balance|suly|weight|szazalek|percent)$/.test(k)) return 'double';
  if (/(mennyiseg|quantity|szam|number|darabszam|count|kor|age|kapacitas|capacity|letszam|pontszam|score|rating|ertekeles|keszlet|stock|ev|year|evfolyam|hossz|length)$/.test(k) && !/(telefonszam|phonenumber|azonosito)$/.test(k)) return 'int';
  return 'String';
}

// ---------------------------------------------------------------- elemzes
function kids(sent, t, rel) { return sent.tokens.filter(x => x.head === t.id && (!rel || (rel instanceof RegExp ? rel.test(x.deprel) : x.deprel === rel))); }
const isNoun = (t) => t && (t.upos === 'NOUN' || t.upos === 'PROPN');
const nominal = (t) => isNoun(t) || t.upos === 'ADJ';
function withConj(sent, t) { const out = [t]; for (const c of kids(sent, t, 'conj')) if (c.upos === t.upos || (nominal(c) && nominal(t))) out.push(...withConj(sent, c)); return out; }
function plural(sent, t) {
  if (t.feats.Number === 'Plur') return true;
  return kids(sent, t, /^(det|amod|nummod)/).some(d => MANY_WORDS.has(K(d.lemma)) || (d.upos === 'NUM' && !/^(1|egy|one)$/i.test(d.lemma)));
}

/**
 * sentences: parseConllu eredmenye; lang: 'hu' | 'en'.
 * Visszaad: { classes: [{ name, key, score, attrs: [{name,type,evidence}], ops: [{name,param,evidence}] }],
 *             rels: [{ a, b, tok, label, ma, mb, evidence }], tags: Map(sentIdx:tokId -> 'class'|'attr'|'op'|'noun'|'verb'|'adj'),
 *             actors, usecases }
 */
export function extractModel(sentences, lang) {
  const nouns = new Map();   // kulcs -> { name, count, score, sents:Set }
  const owned = [];          // { owner, item(token), sent, si, kind: 'have'|'part'|'poss' }
  const verbRels = [];       // { subj, obj, verb, si, plural }
  const gens = [];           // { child, parent, si }
  const adjAttrs = [];       // { noun, adj, si }  (allitmanyi melleknev: "a konyv elerheto")
  const tags = new Map();
  const long = sentences.length > 15;   // hosszu, feladatkiiras-szeru szoveg: szigorubb valogatas

  // osszetett fonev (angol compound: "order item") -> egy nev
  const nounName = (sent, t) => {
    let comp = kids(sent, t, 'compound').filter(c => isNoun(c) && c.id < t.id).map(c => c.lemma);
    if (lang === 'hu' && !comp.length && !(t.feats['Person[psor]'] && t.feats['Person[psor]'] !== 'None')) {
      comp = kids(sent, t, /^(nmod:att|flat|amod:att)$/).filter(c => c.id === t.id - 1 && (c.upos === 'PROPN' || /^[A-Z]{2,}$/.test(c.form))).map(c => c.form);
    }
    return comp.length ? comp.concat([t.lemma]).join(' ') : t.lemma;
  };
  const noteNoun = (sent, si, t, w) => {
    const name = nounName(sent, t), k = K(name);
    if (!k || k.length < 2 || STOP_NOUNS.has(k)) return null;
    if (!nouns.has(k)) nouns.set(k, { name, key: k, count: 0, score: 0, sents: new Set(), subjObj: 0 });
    const n = nouns.get(k);
    n.score += w; n.sents.add(si);
    return n;
  };

  sentences.forEach((sent, si) => {
    for (const t of sent.tokens) {
      if (isNoun(t) && t.upos === 'NOUN') { const n = noteNoun(sent, si, t, 0); if (n) n.count += 1; }
    }
    for (const t of sent.tokens) {
      const lem = K(t.lemma);
      // --- igei szerkezetek
      if (t.upos === 'VERB' || (t.upos === 'AUX' && lang === 'hu' && /^(van|nincs)$/.test(lem))) {
        // modalis ige + fonevi igenev: "tud regisztralni", "be tud jelentkezni" -> a fonevi igenev a muvelet, az alany a modalis igee
        const subjSrc = t;
        let vlist = [t];
        if (SKIP_VERBS.has(lem)) {
          // a modalis ige ala tartozo osszes fonevi igenev (a felsorolasokat az elemzo hol xcomp-kent, hol conj-kent koti be)
          // egy kozbeiktatott, sajat alanyu ragozott ige (masik tagmondat: "..., es az olvaso le tudja foglalni") mar nem ehhez a modalis igehez tartozik
          const own = (h) => h.id !== t.id && /^(VERB|AUX)$/.test(h.upos) && h.feats.VerbForm !== 'Inf' && kids(sent, h, /^nsubj/).length;
          const under = (x) => { for (let h = x, n = 0; h && n < 30; n++) { if (h.head === t.id) return true; h = sent.tokens.find(y => y.id === h.head); if (h && own(h)) return false; } return false; };
          const xs = sent.tokens.filter(x => x.upos === 'VERB' && x.feats.VerbForm === 'Inf' && under(x));
          if (xs.length && (lang !== 'hu' || kids(sent, t, /^xcomp/).length)) vlist = xs;
        }
        for (const verb of vlist) {
        const vlem = K(verb.lemma);
        // mellerendelt igek ("can log in, browse products and place orders"): az alanyt az elso igetol oroklik
        let src = subjSrc;
        for (let n = 0; n < 10 && src.deprel === 'conj' && !kids(sent, src, /^nsubj/).length; n++) { const h = sent.tokens.find(y => y.id === src.head); if (!h || h.upos !== 'VERB') break; src = h; }
        const subjs = kids(sent, src, /^nsubj$/).filter(isNoun).flatMap(s => withConj(sent, s)).filter(isNoun);
        if (verb !== subjSrc && !subjs.length) subjs.push(...kids(sent, verb, /^nsubj$/).filter(isNoun));
        const passSubj = kids(sent, verb, /^nsubj:pass$/).filter(isNoun);
        const agent = kids(sent, verb, /^obl/).filter(o => isNoun(o) && kids(sent, o, 'case').some(c => K(c.lemma) === 'by'));
        let objs = kids(sent, verb, /^obj$/).filter(isNoun).flatMap(o => withConj(sent, o)).filter(isNoun);
        // "a termek ara ... tarol" jellegu alany: ha az alany attributum-szo es van birtokosa, a birtokos az igazi alany
        let subjects = subjs.map(s => (ATTR_WORDS.has(K(s.lemma)) && possessorsOf(sent, s, lang)[0]) || s);
        if (!subjects.length && agent.length) { subjects = agent; objs = objs.concat(passSubj); }

        // birtoklas: HU "X-nek van Y-a" (X datv., Y alany), "X rendelkezik Y-nal"; EN "X has Y"
        if (lang === 'hu' && vlem === 'tartozik') {
          const owner = kids(sent, verb, /^(obl|nmod:obl)/).find(x => isNoun(x) && x.feats.Case === 'All');
          const items = [...new Set(kids(sent, verb, /^(nsubj|conj)$/).filter(isNoun).flatMap(x => withConj(sent, x)).filter(isNoun))];
          if (owner && items.length) { for (const it of items) owned.push({ owner, item: it, sent, si, kind: 'belongs' }); tags.set(si + ':' + verb.id, 'verb'); continue; }
        }
        if (lang === 'hu' && /^(van|nincs)$/.test(vlem)) {
          const owner = sent.tokens.find(x => x.head === verb.id && isNoun(x) && (x.feats.Case === 'Dat' || (x.feats.Case === 'Gen' && /n[ae]k$/i.test(x.form))));
          const items = [...new Set(kids(sent, verb).filter(x => isNoun(x) && x !== owner && x.feats.Case !== 'Dat' && x.feats.Case !== 'Gen' && !/^(obl|nmod:obl)/.test(x.deprel)).flatMap(s => withConj(sent, s)).filter(isNoun))];
          if (owner) { for (const it of items) owned.push({ owner, item: it, sent, si, kind: 'have' }); tags.set(si + ':' + verb.id, 'verb'); continue; }
        }
        if (HAVE_VERBS.has(vlem) || PART_VERBS.has(vlem) || (lang === 'hu' && vlem === 'all' && kids(sent, verb, /^obl/).some(o => o.feats.Case === 'Ela'))) {
          const part = PART_VERBS.has(vlem) || vlem === 'all';
          let items = objs.slice();
          if (lang === 'hu' && vlem === 'rendelkezik') items = kids(sent, verb, /^obl/).filter(o => isNoun(o) && o.feats.Case === 'Ins').flatMap(o => withConj(sent, o)).filter(isNoun);
          if (lang === 'hu' && vlem === 'all') items = kids(sent, verb, /^obl/).filter(o => isNoun(o) && o.feats.Case === 'Ela').flatMap(o => withConj(sent, o)).filter(isNoun);
          if (lang === 'en' && vlem === 'consist') items = kids(sent, verb, /^obl/).filter(o => isNoun(o) && kids(sent, o, 'case').some(c => K(c.lemma) === 'of')).flatMap(o => withConj(sent, o)).filter(isNoun);
          for (const s of subjects) for (const it of items) owned.push({ owner: s, item: it, sent, si, kind: part ? 'part' : 'have' });
          // "a rendszer tarolja a vasarlok nevet": a targy birtokosa a tulajdonos
          if (!subjects.length || subjects.every(s => STOP_NOUNS.has(K(s.lemma)))) {
            for (const it of items) for (const p of possessorsOf(sent, it, lang)) owned.push({ owner: p, item: it, sent, si, kind: 'poss' });
          }
          tags.set(si + ':' + verb.id, 'verb');
          continue;
        }
        if (SKIP_VERBS.has(vlem)) {
          // "X lehet A vagy B" -> A, B altipus
          if (vlem === 'lehet' || vlem === 'lesz' || vlem === 'can' || vlem === 'may') {
            const cand = sent.tokens.filter(x => x.head === t.id && /^(xcomp|obl|ccomp|nsubj|advmod)/.test(x.deprel) && (isNoun(x) || x.upos === 'ADJ')).sort((p, q) => p.id - q.id);
            const parent = cand.find(x => isNoun(x) && x.deprel === 'nsubj');
            const preds = [...new Set(cand.filter(x => x !== parent).flatMap(x => withConj(sent, x)))].filter(x => isNoun(x) || x.upos === 'ADJ');
            if (parent && preds.length >= 2) for (const p of preds) gens.push({ child: p, parent, si, sent, adj: p.upos === 'ADJ' || (lang === 'hu' && /(as|os|es)$/.test(K(p.lemma))) });
          }
          continue;
        }
        tags.set(si + ':' + verb.id, 'op');
        // targy nelkul a hatarozo ("a tetel egy termekre vonatkozik", "a member belongs to a club") is kapcsolatot jelol
        if (!objs.length) {
          const obl = kids(sent, verb, /^(obl|nmod:obl)/).filter(o => isNoun(o) && !/^(Ine|Ade|Tem|Ess|Cau|Ter)$/.test(o.feats.Case || '') && !kids(sent, o, 'case').some(c => /^(in|at|on|during|after|before|for|until|since|from)$/.test(K(c.lemma))));
          if (obl.length) objs = withConj(sent, obl[0]).filter(isNoun);
        }
        for (const s of subjects) {
          if (!objs.length) verbRels.push({ subj: s, obj: null, verb, si, sent });
          for (const o of objs) verbRels.push({ subj: s, obj: o, verb, si, sent });
        }
        if (!subjects.length) for (const o of objs) verbRels.push({ subj: null, obj: o, verb, si, sent });
        }
      }
      // --- nevszoi allitmany: "X egy Y" / "X is a Y" -> oroklodes; "X can be A or B"; "X elerheto" -> attributum
      if ((isNoun(t) || t.upos === 'ADJ') && /^(root|ccomp|conj|xcomp)$/.test(t.deprel.split(':')[0])) {
        const subjs = kids(sent, t, /^nsubj$/).filter(isNoun).flatMap(s => withConj(sent, s)).filter(isNoun);
        if (!subjs.length) continue;
        const cop = kids(sent, t, 'cop').length > 0 || lang === 'hu';
        if (!cop) continue;
        const modal = kids(sent, t, /^(aux|cop)$/).some(a => /^(can|may|lehet)$/.test(K(a.lemma)) || K(a.form) === 'lehet' || a.feats.Mood === 'Pot');
        if (isNoun(t)) {
          const indef = kids(sent, t, 'det').some(d => (lang === 'hu' ? /^(egy)$/ : /^(a|an|one)$/).test(K(d.lemma))) ||
            (lang === 'hu' && !long && kids(sent, t, 'det').every(d => K(d.lemma) !== 'a' && K(d.lemma) !== 'az') && sentences.some((o, oi) => oi !== si && o.tokens.some(x => isNoun(x) && K(x.lemma) === K(t.lemma))));
          // "A VIP vasarlo egy vasarlo, extra kedvezmennyel": a -val/-vel hatarozo az alany attributuma
          if (lang === 'hu') for (const ins of sent.tokens.filter(x => x.head === t.id && isNoun(x) && x.feats.Case === 'Ins')) for (const sj of subjs) owned.push({ owner: sj, item: ins, sent, si, kind: 'have' });
          const preds = withConj(sent, t).filter(x => isNoun(x) || x.upos === 'ADJ');
          if (modal && preds.length >= 2) for (const s of subjs) for (const p of preds) gens.push({ child: p, parent: s, si, sent, adj: p.upos === 'ADJ' || (lang === 'hu' && /(as|os|es)$/.test(K(p.lemma))) });
          else if (indef) for (const s of subjs) gens.push({ child: s, parent: t, si, sent });
        } else if (t.upos === 'ADJ') {
          const preds = withConj(sent, t).filter(x => x.upos === 'ADJ');
          if (modal && preds.length >= 2) for (const s of subjs) for (const p of preds) gens.push({ child: p, parent: s, si, sent, adj: true });
          else for (const s of subjs) adjAttrs.push({ noun: s, adj: t, si });
        }
      }
    }
    // birtokos szerkezetek: HU "X Y-a" (nmod:att), EN "X's Y" (nmod:poss), "Y of X" (nmod + of)
    for (const t of sent.tokens) {
      if (!isNoun(t)) continue;
      for (const p of possessorsOf(sent, t, lang)) owned.push({ owner: p, item: t, sent, si, kind: 'poss' });
    }
  });

  // --- pontozas: alany / targy / birtokos szerep erosebb jel, mint az egyszeru elofordulas
  const bump = (sent, si, t, w) => { if (!t) return null; const n = noteNoun(sent, si, t, w); return n; };
  for (const r of verbRels) { const a = bump(r.sent, r.si, r.subj, 2); const b = bump(r.sent, r.si, r.obj, 2); if (a) a.subjObj += 1; if (b) b.subjObj += 1; }
  for (const o of owned) bump(o.sent, o.si, o.owner, 2);
  for (const g of gens) { if (!g.adj) bump(g.sent, g.si, g.child, 3); bump(g.sent, g.si, g.parent, 3); }
  for (const n of nouns.values()) n.score += Math.min(n.count, 4);

  // --- attributumok: a birtokolt fonev attributum, ha attributum-szo, vagy maskent alig szerepel
  const ownerName = (sent, t) => K(nounName(sent, t));
  const isAttrItem = (sent, t) => {
    const k = ownerName(sent, t);
    const lastPart = K(t.lemma);
    if (ATTR_WORDS.has(lastPart) || ATTR_WORDS.has(k)) return true;
    const n = nouns.get(k);
    return !n || (n.subjObj === 0 && n.count <= 1 && !owned.some(o => ownerName(o.sent, o.owner) === k));
  };
  const attrsOf = new Map();  // ownerKey -> Map(attrKey -> {name,type,evidence})
  const partRels = [];
  const addAttr = (ownerKey, name, type, ev) => {
    const k = K(name);
    if (!k) return;
    if (!attrsOf.has(ownerKey)) attrsOf.set(ownerKey, new Map());
    const m = attrsOf.get(ownerKey);
    if (!m.has(k)) m.set(k, { name: camel(name), type, evidence: ev });
  };
  const possCount = new Map();
  for (const o of owned) { const pk = ownerName(o.sent, o.owner) + '|' + ownerName(o.sent, o.item); possCount.set(pk, (possCount.get(pk) || 0) + 1); }
  for (const o of owned) {
    const ok = ownerName(o.sent, o.owner);
    if (!nouns.has(ok)) continue;
    // hosszu szovegben csak a biztos attributum-szavak (es jelzos alakjaik) lesznek attributumok
    if (long && o.kind !== 'part' && !ATTR_WORDS.has(K(o.item.lemma))) {
      const ik = ownerName(o.sent, o.item);
      if (o.kind !== 'poss' || (possCount.get(ok + '|' + ik) || 0) >= 2) if (nouns.has(ik) && ik !== ok) partRels.push({ a: ok, b: ik, tok: o.kind === 'poss' || o.kind === 'belongs' ? '-' : 'o-', many: plural(o.sent, o.item), evidence: o.sent.text });
      continue;
    }
    if (o.kind !== 'part' && isAttrItem(o.sent, o.item)) {
      // jelzo + fonev: "lejarati datum" -> lejaratiDatum
      const adj = kids(o.sent, o.item, /^amod/).filter(a => a.upos === 'ADJ' && !MANY_WORDS.has(K(a.lemma)) && !/^(uj|new|sajat|own|egyes|tobbi|adott|given|egy|other|mas)$/.test(K(a.lemma)));
      const mods = o.kind === 'have' || o.kind === 'belongs' ? kids(o.sent, o.item, /^(nmod:att|compound|flat)$/).filter(m => !(m.deprel === 'compound' && isNoun(m)) && ((isNoun(m) || m.upos === 'X') && m.id < o.item.id && (nouns.get(K(m.lemma)) || { count: 0 }).count <= 1 || (m.id < o.item.id && /^[A-Z]{2,}$/.test(m.form)))) : [];
      const nm = adj.concat(mods).sort((x, y) => x.id - y.id).map(a => /^[A-Z]{2,}$/.test(a.form) ? a.form : a.lemma).concat([nounName(o.sent, o.item)]).join(' ');
      addAttr(ok, nm, attrType(K(nm)), o.sent.text);
      tags.set(o.si + ':' + o.item.id, 'attr');
    } else {
      const ik = ownerName(o.sent, o.item);
      if (nouns.has(ik) && ik !== ok) partRels.push({ a: ok, b: ik, tok: o.kind === 'part' ? '*-' : o.kind === 'belongs' ? '-' : 'o-', many: plural(o.sent, o.item), evidence: o.sent.text });
    }
  }
  for (const a of adjAttrs) {
    const ok = ownerName(sentences[a.si], a.noun);
    if (!nouns.has(ok) || /(hato|heto|hatok|hetok|able|ible)$/.test(K(a.adj.lemma)) || (long && !ATTR_ADJ.test(K(a.adj.lemma)))) continue;
    addAttr(ok, a.adj.lemma, 'boolean', sentences[a.si].text);
    tags.set(a.si + ':' + a.adj.id, 'attr');
  }

  // --- osztalyok kivalasztasa: eleg eros jel (alany/targy/birtokos/oroklodes) es nem tisztan attributum
  const attrOnly = new Set();
  for (const o of owned) if (o.kind !== 'part' && isAttrItem(o.sent, o.item)) attrOnly.add(ownerName(o.sent, o.item));
  const genKeys = new Set();
  for (const g of gens) { genKeys.add(g.adj ? K(g.child.lemma + ' ' + g.parent.lemma) : ownerName(g.sent, g.child)); genKeys.add(ownerName(g.sent, g.parent)); }
  const chosen = new Map();
  // folyamatnevek (-as/-es, -cio): altalaban tevekenysegek, nem nyilvantartott dolgok; csak eros jel eseten maradnak
  const deverbal = (k) => lang === 'hu' ? /(as|es|asa|ese|cio)$/.test(k) && k.length > 5 : /(ing|tion|ment)$/.test(k) && k.length > 6;
  for (const n of nouns.values()) if (deverbal(n.key) && n.subjObj < 3) n.score *= 0.5;
  const limit = long ? Math.max(8, Math.min(16, Math.round(sentences.length / 4))) : 60;
  for (const n of [...nouns.values()].sort((x, y) => y.score - x.score)) {
    if (chosen.size >= limit) break;
    if (n.key.length < 3 || isTechnical(n.key)) continue;
    if (long && ATTR_WORDS.has(n.key)) continue;
    if (long && [...ATTR_WORDS].some(w => w.length >= 4 && n.key.endsWith(w)) && !attrsOf.has(n.key)) continue;
    if (long && (n.sents.size < 2 || n.score < 6)) continue;
    if (ATTR_WORDS.has(n.key) && !attrsOf.has(n.key)) continue;
    if (gens.some(g => g.adj && K(g.child.lemma) === n.key)) continue;   // "bankkartyas" -> BankkartyasFizetes lesz
    if (attrOnly.has(n.key) && !attrsOf.has(n.key) && n.subjObj === 0 && !genKeys.has(n.key)) continue;
    const strong = n.subjObj > 0 || attrsOf.has(n.key) || genKeys.has(n.key) || partRels.some(r => r.a === n.key || r.b === n.key);
    if (!strong && n.score < 3) continue;
    if (n.score < 2) continue;
    chosen.set(n.key, { name: pascal(n.name), key: n.key, score: n.score, attrs: [], ops: [] });
  }
  // altipusok melleknevbol ("bankkartyas fizetes")
  for (const g of gens) if (g.adj) {
    const nm = g.child.lemma + ' ' + g.parent.lemma, k = K(nm);
    if (!chosen.has(k)) chosen.set(k, { name: pascal(nm), key: k, score: 3, attrs: [], ops: [] });
  }
  for (const [k, m] of attrsOf) if (chosen.has(k)) chosen.get(k).attrs.push(...[...m.values()].filter(a => !chosen.has(K(a.name))));

  // --- muveletek es kapcsolatok
  const rels = [];
  const relSeen = new Set();
  const addRel = (r) => { const k = r.a + '|' + r.tok + '|' + r.b + '|' + (r.label || ''); if (relSeen.has(k) || r.a === r.b) return; relSeen.add(k); rels.push(r); };
  for (const r of verbRels) {
    const sk = r.subj ? ownerName(r.sent, r.subj) : null, okk = r.obj ? ownerName(r.sent, r.obj) : null;
    const owner = sk && chosen.has(sk) ? sk : null;
    if (owner && !(long && !(okk && chosen.has(okk) && okk !== owner))) {
      const c = chosen.get(owner);
      if (c.ops.length >= 6) continue;
      const param = okk && okk !== owner && chosen.has(okk) ? camel(r.obj.lemma) + ' : ' + chosen.get(okk).name : (okk && okk !== owner ? camel(r.obj.lemma) + ' : String' : '');
      const name = camel(r.verb.lemma);
      if (name && !c.ops.some(o => o.name === name)) c.ops.push({ name, param: owner === sk ? param : '', evidence: r.sent.text });
    }
    if (sk && okk && chosen.has(sk) && chosen.has(okk) && sk !== okk) addRel({ a: sk, b: okk, tok: '-', label: camel(r.verb.lemma), ma: '', mb: plural(r.sent, r.obj) ? '0..*' : '1', evidence: r.sent.text });
  }
  for (const r of partRels) if (chosen.has(r.a) && chosen.has(r.b)) addRel({ a: r.a, b: r.b, tok: r.tok, label: '', ma: '1', mb: r.many ? '0..*' : '1', evidence: r.evidence });
  for (const g of gens) {
    const ck = g.adj ? K(g.child.lemma + ' ' + g.parent.lemma) : ownerName(g.sent, g.child), pk = ownerName(g.sent, g.parent);
    if (chosen.has(ck) && chosen.has(pk) && ck !== pk) addRel({ a: ck, b: pk, tok: '->', label: '', evidence: g.sent.text });
  }
  // oroklodesi par kozott ne maradjon mas kapcsolat
  const genPair = new Set(rels.filter(r => r.tok === '->').map(r => [r.a, r.b].sort().join('|')));
  const finalRels = rels.filter(r => r.tok === '->' || !genPair.has([r.a, r.b].sort().join('|')));

  // --- kiemeles: osztaly-fonevek
  sentences.forEach((sent, si) => {
    for (const t of sent.tokens) {
      const id = si + ':' + t.id;
      if (tags.has(id)) continue;
      if (isNoun(t) && chosen.has(K(nounName(sent, t)))) tags.set(id, 'class');
      else if (isNoun(t)) tags.set(id, 'noun');
      else if (t.upos === 'VERB') tags.set(id, 'verb');
      else if (t.upos === 'ADJ') tags.set(id, 'adj');
    }
  });

  // --- hasznalati eset jeloltek: szemely-alanyok + ige(+targy)
  const actors = new Map(), usecases = [];
  for (const r of verbRels) {
    if (!r.subj) continue;
    const sk = K(r.subj.lemma);
    const person = PERSON_RE.test(sk) || (lang === 'hu' ? /(os|es|ös|as|ó|ő)$/.test(r.subj.lemma) && sk.length > 4 : /(er|or|ist|ant|ent)$/.test(sk) && sk.length > 4);
    if (!person || STOP_NOUNS.has(sk)) continue;
    const an = pascal(r.subj.lemma);
    actors.set(K(an), an);
    const uc = lang === 'hu' ? pascal((r.obj ? r.obj.lemma + ' ' : '') + nominalize(r.verb.lemma)) : pascal(r.verb.lemma + (r.obj ? ' ' + r.obj.lemma : ''));
    if (!usecases.some(u => u.actor === an && u.name === uc)) usecases.push({ actor: an, name: uc, evidence: r.sent.text });
  }

  const classes = [...chosen.values()];
  const byKey = new Map(classes.map(c => [c.key, c.name]));
  return {
    classes,
    rels: finalRels.map(r => Object.assign({}, r, { a: byKey.get(r.a), b: byKey.get(r.b) })),
    tags,
    actors: [...actors.values()],
    usecases
  };
}

function possessorsOf(sent, t, lang) {
  const out = [];
  for (const c of kids(sent, t)) {
    if (!isNoun(c)) continue;
    if (lang === 'hu' && c.feats['Person[psor]'] && c.feats['Person[psor]'] !== 'None') continue;
    if (lang === 'hu' && c.deprel === 'nmod:att' && (t.feats['Person[psor]'] || t.feats['Number[psor]'] && t.feats['Number[psor]'] !== 'None')) out.push(c);
    if (lang === 'en' && (c.deprel === 'nmod:poss' || (c.deprel === 'nmod' && kids(sent, c, 'case').some(x => K(x.lemma) === 'of')))) out.push(c);
  }
  return out;
}

// magyar ige -> fonev (regisztral -> regisztralas, kolcsonoz -> kolcsonzes): egyszeru szabaly, a hangrend szerint
const PREVERBS = ['vissza', 'hozzá', 'össze', 'végig', 'bele', 'oda', 'meg', 'fel', 'föl', 'ki', 'be', 'le', 'el', 'át', 'rá', 'szét', 'közzé', 'új'];
const IRREG_NOM = { 'vesz': 'vétel', 'tesz': 'tétel', 'visz': 'vitel', 'hisz': 'hit', 'eszik': 'evés', 'iszik': 'ivás', 'jön': 'jövés', 'megy': 'menés',
  'kölcsönöz': 'kölcsönzés', 'bérel': 'bérlés', 'őriz': 'őrzés', 'érez': 'érzés', 'regisztrál': 'regisztráció', 'ad': 'adás', 'fizet': 'fizetés', 'foglal': 'foglalás' };
export function nominalize(verb) {
  let v = String(verb || '').toLowerCase(), pre = '';
  for (const p of PREVERBS) if (v.startsWith(p) && v.length > p.length + 1) { pre = p; v = v.slice(p.length); break; }
  if (IRREG_NOM[v]) return pre + IRREG_NOM[v];
  v = v.replace(/ik$/, '');
  const back = /[aáoóuú][^aáoóuúeéiíöőüű]*$/.test(v);
  return pre + v + (back ? 'ás' : 'és');
}

// ---------------------------------------------------------------- DSL
// opts.off: Set a kikapcsolt jeloltek azonositoival ('c:Nev', 'a:Nev.attr', 'o:Nev.op', 'r:index')
export function modelToDsl(model, kind, opts) {
  const off = (opts && opts.off) || new Set();
  if (kind === 'usecase') {
    const out = ['@usecase'];
    const acts = model.actors.filter(a => !off.has('c:' + a));
    for (const a of acts) out.push('actor: ' + a);
    const ucs = model.usecases.filter((u, i) => !off.has('u:' + i) && acts.includes(u.actor));
    const seen = new Set();
    for (const u of ucs) if (!seen.has(u.name)) { seen.add(u.name); out.push('usecase: ' + u.name); }
    for (const u of ucs) out.push(u.actor + ' - ' + u.name);
    return out.join('\n') + '\n';
  }
  const out = ['@class'];
  const live = new Set();
  for (const c of model.classes) {
    if (off.has('c:' + c.name)) continue;
    live.add(c.name);
    out.push(c.name);
    for (const a of c.attrs) if (!off.has('a:' + c.name + '.' + a.name)) out.push('  - ' + a.name + ' : ' + a.type);
    for (const o of c.ops) if (!off.has('o:' + c.name + '.' + o.name)) out.push('  + ' + o.name + '(' + (o.param || '') + ')');
  }
  model.rels.forEach((r, i) => {
    if (off.has('r:' + i) || !live.has(r.a) || !live.has(r.b)) return;
    if (r.tok === '->') out.push(r.a + ' -> ' + r.b);
    else out.push(r.a + (r.ma ? ' [' + r.ma + ']' : '') + ' ' + r.tok + ' ' + (r.mb ? '[' + r.mb + '] ' : '') + r.b + (r.label ? ' : ' + r.label : ''));
  });
  return out.join('\n') + '\n';
}

// a CoNLL-U tokenjeibol a szoveg visszaepitese, kiemelesi cimkekkel (a parbeszed szinezesehez)
export function taggedText(sentences, tags) {
  const out = [];
  sentences.forEach((sent, si) => {
    for (const t of sent.tokens) {
      out.push({ text: t.form, tag: tags.get(si + ':' + t.id) || '', space: !/SpaceAfter=No/.test(t.misc) });
    }
    out.push({ text: '\n', tag: '', space: false });
  });
  return out;
}

// AI-kimenet ellenorzese: az osztalynev "lehorgonyzott", ha valamelyik (>= 4 betus) resze a szoveg egy fonevenek vagy igejenek szotovevel kezdodik
export function lemmaIndex(sentences) {
  const s = new Set();
  for (const sent of sentences) for (const t of sent.tokens) if (/^(NOUN|PROPN|VERB|ADJ)$/.test(t.upos)) { const k = K(t.lemma); if (k.length >= 3) s.add(k); }
  return s;
}
export function isGrounded(name, index) {
  const parts = String(name).replace(/([a-z0-9])([A-Z])/g, '$1 $2').split(/\s+/).map(K).filter(p => p.length >= 3);
  if (!parts.length) return true;
  for (const p of parts) {
    const pre = p.slice(0, Math.min(5, p.length));
    for (const l of index) if (l.startsWith(pre) || (l.length >= 4 && p.startsWith(l.slice(0, Math.min(5, l.length))))) return true;
  }
  return false;
}

// ---------------------------------------------------------------- AI-kimenet es mondatelemzes egyesitese (osztalydiagram)
// aiClasses / aiRels: az AI-DSL feldolgozva ({ name, prefix, attrs: [szoveg], ops: [szoveg] }, { a, b, raw }).
// - opts.drop: a szovegben nem "lehorgonyzott" AI-osztalyok (kitalalt nevek) es kapcsolataik elhagyasa
// - opts.add: a mondatelemzes eros osztalyjeloltjei kozul azok hozzaadasa, amelyeket az AI kihagyott (tagjaikkal, kapcsolataikkal)
export function combineWithAi(aiClasses, aiRels, model, sentences, opts) {
  const o = Object.assign({ drop: true, add: true, addLimit: 6 }, opts || {});
  const index = lemmaIndex(sentences);
  const near = (a, b) => { const x = K(a), y = K(b); return x === y || (x.length >= 5 && y.length >= 5 && (x.startsWith(y.slice(0, 5)) && y.startsWith(x.slice(0, 5))) && Math.abs(x.length - y.length) <= 3); };
  const out = [], dropped = [], added = [];
  for (const c of aiClasses) {
    if (o.drop && !isGrounded(c.name, index)) { dropped.push(c.name); continue; }
    out.push({ name: c.name, prefix: c.prefix || '', attrs: c.attrs.slice(), ops: c.ops.slice() });
  }
  const find = (n) => out.find(c => near(c.name, n));
  if (o.add) {
    const cand = model.classes.filter(c => !find(c.name)).sort((x, y) => y.score - x.score).slice(0, o.addLimit);
    for (const c of cand) {
      // csak az, aminek van kapcsolata egy meglevo (vagy hozzaadott) osztallyal, vagy tagja
      const linked = model.rels.some(r => (r.a === c.name && find(r.b)) || (r.b === c.name && find(r.a)));
      if (!linked && !c.attrs.length) continue;
      out.push({ name: c.name, prefix: '', attrs: c.attrs.map(a => '- ' + a.name + ' : ' + a.type), ops: c.ops.map(x => '+ ' + x.name + '(' + (x.param || '') + ')') });
      added.push(c.name);
    }
  }
  const names = new Set(out.map(c => K(c.name)));
  const rels = aiRels.filter(r => names.has(K(r.a)) && names.has(K(r.b))).map(r => r.raw);
  const pairs = new Set(aiRels.map(r => { const a = find(r.a), b = find(r.b); return a && b ? [K(a.name), K(b.name)].sort().join('|') : ''; }));
  for (const r of model.rels) {
    const a = find(r.a), b = find(r.b);
    if (!a || !b || a === b) continue;
    const pk = [K(a.name), K(b.name)].sort().join('|');
    if (pairs.has(pk)) continue;
    if (!added.includes(a.name) && !added.includes(b.name) && !o.addRels) continue;   // a meglevo AI-osztalyok kozott csak kerésre
    pairs.add(pk);
    rels.push(r.tok === '->' ? a.name + ' -> ' + b.name : a.name + (r.ma ? ' [' + r.ma + ']' : '') + ' ' + r.tok + ' ' + (r.mb ? '[' + r.mb + '] ' : '') + b.name + (r.label ? ' : ' + r.label : ''));
  }
  const lines = ['@class'];
  for (const c of out) { lines.push((c.prefix ? c.prefix + ' ' : '') + c.name); for (const m of c.attrs.concat(c.ops)) lines.push('  ' + m); }
  return { dsl: lines.concat(rels).join('\n') + '\n', dropped, added };
}
