'use strict';
// A mondatelemzes alapu javaslat szabalyai, rogzitett UDPipe-kimeneten (CoNLL-U) - a teszthez nem kell a UDPipe program.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { load } = require('./load');
const N = load(['nlp.js'], 'parseConllu, detectLanguage, prepareText, fixTokens, extractModel, modelToDsl, taggedText, nominalize, lemmaIndex, isGrounded, pascal, camel');
const A = load(['aitext.js'], 'parseClass, key');
const fx = (n) => fs.readFileSync(path.join(__dirname, 'fixtures', n), 'utf8');
const model = (file, lang) => N.extractModel(N.fixTokens(N.parseConllu(fx(file)), lang), lang);

test('nyelvfelismeres es elokeszites', () => {
  assert.strictEqual(N.detectLanguage('A vásárló rendelést ad le, és a rendelésnek van dátuma.'), 'hu');
  assert.strictEqual(N.detectLanguage('A librarian registers new members.'), 'en');
  assert.strictEqual(N.detectLanguage('Each customer has an address and places orders.'), 'en');
  assert.strictEqual(N.prepareText('Egy webshopban a Vásárló rendelést ad le. A Termék ára ISBN kód.'), 'Egy webshopban a vásárló rendelést ad le. A termék ára ISBN kód.');
});

test('CoNLL-U beolvasas', () => {
  const s = N.parseConllu(fx('nlp-en-library.conllu'));
  assert.ok(s.length >= 7);
  const t = s[0].tokens.find(x => x.form === 'books');
  assert.strictEqual(t.lemma, 'book'); assert.strictEqual(t.upos, 'NOUN'); assert.strictEqual(t.feats.Number, 'Plur');
});

test('magyar webshop: osztalyok, attributumok, muvelet, kompozicio, oroklodes', () => {
  const m = model('nlp-hu-webshop.conllu', 'hu');
  const dsl = N.modelToDsl(m, 'class');
  const p = A.parseClass(dsl);
  const cls = (n) => p.classes.get(A.key(n));
  for (const n of ['Vasarlo', 'Rendeles', 'Tetel', 'Termek', 'Fizetes', 'BankkartyasFizetes', 'UtalasosFizetes']) assert.ok(cls(n), 'hianyzik: ' + n + '\n' + dsl);
  const attrs = (n) => cls(n).attrs.map(a => a.text).join(' ');
  assert.match(attrs('Vasarlo'), /nev : String/);
  assert.match(attrs('Rendeles'), /datum : Date/);
  assert.match(attrs('Termek'), /ar : double/);
  assert.match(cls('Vasarlo').ops.map(o => o.text).join(' '), /lead\(rendeles : Rendeles\)/);
  const rels = p.rels.map(r => r.a + ' ' + r.tok + ' ' + r.b);
  assert.ok(rels.includes('Rendeles *- Tetel'), rels.join('\n'));
  assert.ok(rels.includes('BankkartyasFizetes -> Fizetes'));
  assert.ok(rels.includes('Vasarlo - Rendeles'));
  assert.ok(rels.includes('Tetel - Termek'));
});

test('angol konyvtar: has -> attributum / aggregacio, is a -> oroklodes, can be A or B -> altipusok', () => {
  const m = model('nlp-en-library.conllu', 'en');
  const p = A.parseClass(N.modelToDsl(m, 'class'));
  const cls = (n) => p.classes.get(A.key(n));
  assert.deepStrictEqual(cls('Book').attrs.map(a => a.text), ['- title : String', '- author : String', '- isbn : String']);
  assert.match(cls('Loan').attrs[0].text, /dueDate : Date/);
  assert.match(cls('Member').attrs.map(a => a.text).join(' '), /email/);
  const rels = p.rels.map(r => r.a + ' ' + r.tok + ' ' + r.b);
  for (const r of ['Member -> Person', 'CardPayment -> Payment', 'Transfer -> Payment', 'Library o- Book', 'Member - Book', 'Member - Club']) assert.ok(rels.includes(r), r + '\n' + rels.join('\n'));
});

test('magyar hasznalati eset: szereplok es igei funkciok (igekoto a modalis igerol)', () => {
  const m = model('nlp-hu-usecase.conllu', 'hu');
  const dsl = N.modelToDsl(m, 'usecase');
  for (const l of ['actor: Vasarlo', 'actor: Adminisztrator', 'actor: Vendeg', 'usecase: Bejelentkezes', 'usecase: TermekFelvetel', 'usecase: RendelesFeldolgozas', 'usecase: Regisztracio', 'Vendeg - Regisztracio']) assert.ok(dsl.includes(l), l + '\n' + dsl);
});

test('kikapcsolt jeloltek nem kerulnek a DSL-be', () => {
  const m = model('nlp-hu-webshop.conllu', 'hu');
  const dsl = N.modelToDsl(m, 'class', { off: new Set(['c:Tetel', 'a:Vasarlo.nev']) });
  assert.ok(!/^Tetel$/m.test(dsl) && !/Tetel -/.test(dsl) && !/- Tetel/.test(dsl));
  assert.ok(!/nev : String/.test(dsl.split('Vasarlo\n')[1].split(/\n\S/)[0]));
});

test('kiemeles: a tokenek szovegge allnak ossze, cimkekkel', () => {
  const s = N.fixTokens(N.parseConllu(fx('nlp-hu-webshop.conllu')), 'hu');
  const m = N.extractModel(s, 'hu');
  const tt = N.taggedText(s, m.tags);
  assert.ok(tt.some(t => t.tag === 'class' && /rendel/i.test(t.text)));
  assert.ok(tt.some(t => t.tag === 'attr'));
  assert.ok(tt.some(t => t.tag === 'op'));
});

test('nevkepzes es lehorgonyzas', () => {
  assert.strictEqual(N.nominalize('regisztrál'), 'regisztráció');
  assert.strictEqual(N.nominalize('felvesz'), 'felvétel');
  assert.strictEqual(N.nominalize('böngész'), 'böngészés');
  assert.strictEqual(N.nominalize('lead'), 'leadás');
  assert.strictEqual(N.pascal('kölcsönzés dátum'), 'KolcsonzesDatum');
  assert.strictEqual(N.camel('due date'), 'dueDate');
  const idx = N.lemmaIndex(N.parseConllu(fx('nlp-hu-webshop.conllu')));
  assert.ok(N.isGrounded('Rendeles', idx));
  assert.ok(N.isGrounded('RendelesTetel', idx));
  assert.ok(!N.isGrounded('Szallitmanyozo', idx));
});

test('AI-kimenet szurese: a szovegben nem szereplo osztaly es kapcsolatai kiesnek', () => {
  const C = load(['nlp.js'], 'combineWithAi, parseConllu, fixTokens, extractModel');
  const s = C.fixTokens(C.parseConllu(fx('nlp-hu-webshop.conllu')), 'hu');
  const ai = [{ name: 'Vasarlo', attrs: ['- nev : String'], ops: [] }, { name: 'Rendeles', attrs: [], ops: [] }, { name: 'Szallitmanyozo', attrs: [], ops: [] }];
  const rels = [{ a: 'Vasarlo', b: 'Rendeles', raw: 'Vasarlo - Rendeles' }, { a: 'Szallitmanyozo', b: 'Rendeles', raw: 'Szallitmanyozo - Rendeles' }];
  const r = C.combineWithAi(ai, rels, C.extractModel(s, 'hu'), s, { drop: true, add: false });
  assert.deepStrictEqual(r.dropped, ['Szallitmanyozo']);
  assert.ok(r.dsl.includes('Vasarlo - Rendeles') && !r.dsl.includes('Szallitmanyozo'));
});

test('magyar konyvtar: igekoto az ige utan, alany a birtokjel nelkuli targy elott, kulon alanyu masodik tagmondat', () => {
  // "A konyvtarban az olvaso konyvet kolcsonoz ki. ... A konyvtaros uj konyvet tud felvenni, es az olvaso le tudja foglalni a konyvet."
  const dsl = N.modelToDsl(model('nlp-hu-library.conllu', 'hu'), 'usecase');
  for (const l of ['Olvaso - KonyvKikolcsonzes', 'Konyvtaros - KonyvFelvetel', 'Olvaso - KonyvLefoglalas']) assert.ok(dsl.includes(l), l + '\n' + dsl);
  assert.ok(!dsl.includes('Konyvtaros - KonyvLefoglalas'), dsl);
});
