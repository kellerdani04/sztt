'use strict';
// Egysegtesztek az AI-szoveg feldolgozasahoz: `npm test` (node --test)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'js', 'aitext.js'), 'utf8').replace(/^import .*$/gm, '').replace(/export /g, '');
const T = new Function(src + '; return { splitDescription, sanitizeDsl, mergeDsl, analyzeDsl, typeOf, key, MAX_MEMBERS };')();
// szintetikus hosszu leiras (20 bekezdes, ~6 ezer karakter)
const spec = Array.from({ length: 20 }, (_, i) => Array.from({ length: 6 }, (_, j) => 'A ' + (i * 6 + j) + '. mondat a rendszer egy szabályáról szól, és elég hosszú.').join(' ')).join('\n');

test('a modell ismetlodo kimenete (100x azonos muvelet) egyetlen taggá tisztul', () => {
  const dsl = '@class\nabstract Szerepkör\n  -név: String\n  +hitelesít(): boolean\n' + '  +kapcsolat(): boolean\n'.repeat(100) + 'Kliens\nKliens -> Szerepkör\n';
  assert.ok(T.analyzeDsl(dsl).suspicious);
  const r = T.sanitizeDsl(dsl, false);
  const members = r.dsl.split('\n').filter(l => l.startsWith('  '));
  assert.strictEqual(members.length, 3);
  assert.ok(r.removed >= 99);
  assert.ok(!T.analyzeDsl(r.dsl).suspicious);
  assert.ok(r.dsl.includes('Kliens -> Szerepkör'));
});

test('a kulonbozo, de tul sok tagot is korlatozza', () => {
  let dsl = '@class\nOsztaly\n';
  for (let i = 0; i < 40; i++) dsl += `  +muvelet${i}(): void\n`;
  const r = T.sanitizeDsl(dsl, false);
  assert.strictEqual(r.dsl.split('\n').filter(l => l.startsWith('  ')).length, T.MAX_MEMBERS);
});

test('levagott utolso sor eldobasa', () => {
  const r = T.sanitizeDsl('@class\nA\n  -x: Int\nA -> B\nB - C : szerep', true);
  assert.ok(!r.dsl.includes('B - C'));
  assert.ok(r.dsl.includes('A -> B'));
});

test('hosszu leiras reszekre bontasa: nincs elveszo szoveg, a darabok nem tul hosszuak', () => {
  const parts = T.splitDescription(spec, 900);
  assert.ok(parts.length >= 5 && parts.length <= 10, 'reszek: ' + parts.length);
  for (const p of parts) assert.ok(p.length <= 1400, 'tul hosszu resz: ' + p.length);
  const words = s => s.replace(/\s+/g, ' ').trim();
  assert.strictEqual(words(parts.join(' ')).length >= words(spec.replace(/\n/g, ' ')).length - 5, true);
});

test('rovid leiras nem bomlik', () => {
  assert.deepStrictEqual(T.splitDescription('A Hallgato egy Szemely.', 900), ['A Hallgato egy Szemely.']);
});

test('reszek osszefuzese: azonos osztaly ekezetvaltozatai egyesulnek, a tagok es kapcsolatok nem duplazodnak', () => {
  const a = '@class\nIdősáv\n  -kezdés: Dátum\nFoglalás\n  +lemond(): void\nFoglalás -> Idősáv\n';
  const b = '@class\nIdosav\n  -ár: Decimal\n  -kezdés: Dátum\nFoglalas\n  +lemond(): void\n  +lezar(): void\nFoglalas -> Idosav\nKliens\nKliens - Foglalas : foglalasok\n';
  const m = T.mergeDsl([a, b]);
  const heads = m.dsl.split('\n').filter(l => /^[A-ZÁÉÍÓÖŐÚÜŰ]/.test(l) && !l.includes(' '));
  assert.deepStrictEqual(heads, ['Idősáv', 'Foglalás', 'Kliens']);
  assert.strictEqual((m.dsl.match(/kezdés/g) || []).length, 1);
  assert.strictEqual((m.dsl.match(/->/g) || []).length, 1);
  assert.ok(m.dsl.includes('Kliens - Foglalás : foglalasok'));
  assert.ok(m.dsl.includes('+lezar(): void'));
});

test('nem osztalydiagram reszeinek osszefuzese (allapotgep)', () => {
  const m = T.mergeDsl(['@state\nstate: A\nstate: B\n[*] -> A\nA -> B : x\n', '@state\nstate: B\nstate: C\nB -> C : y\nC -> [*]\n']);
  assert.strictEqual(m.type, 'state');
  assert.strictEqual(m.dsl.split('\n').filter(l => l === 'state: B').length, 1);
  assert.ok(m.dsl.includes('B -> C : y'));
});

test('szekvencia: csak az egymas utani azonos uzenet esik ki', () => {
  const m = T.mergeDsl(['@sequence\nparticipant: A\nparticipant: B\nA -> B : x\nA -> B : x\nB --> A : r\nA -> B : x\n']);
  assert.strictEqual(m.dsl.split('\n').filter(l => l === 'A -> B : x').length, 2);
});

test('csonka kimenetnel a ciklusba kerult utolso osztaly is kiesik, a korabbiak megmaradnak', () => {
  const dsl = '@class\nKliens\n  -nev: String\nFoglalas\n  -idopont: Datum\nUgyvitel\n' + '  +a(): int\n  +b(): int\n'.repeat(5);
  const r = T.sanitizeDsl(dsl, true);
  assert.ok(r.dsl.includes('Kliens') && r.dsl.includes('Foglalas'));
  assert.ok(!r.dsl.includes('Ugyvitel'));
  const only = T.sanitizeDsl('@class\nUgyvitel\n' + '  +a(): int\n'.repeat(30), true);
  assert.ok(!only.dsl.includes('Ugyvitel'));
});

test('ha a csonka kimenet kapcsolatsorokkal er veget, az utolso osztaly megmarad', () => {
  const r = T.sanitizeDsl('@class\nA\n  -x: Int\nB\nA -> B\nB - C : sze', true);
  assert.ok(r.dsl.includes('A -> B'));
  assert.ok(/^B$/m.test(r.dsl));
});

test('csonkolt reszek osszefuzese: a hurkolo resz nem szennyezi az eredmenyt', () => {
  const good = '@class\nKliens\n  -nev: String\nFoglalas\n  -idopont: Datum\nKliens - Foglalas : foglal\n';
  const loop = '@class\nUgyvitel\n' + '  +foglalasX(): void\n  +foglalasY(): void\n'.repeat(10);
  const m = T.mergeDsl([{ text: good, truncated: false }, { text: loop, truncated: true }]);
  assert.ok(m.dsl.includes('Kliens - Foglalas : foglal'));
  assert.ok(!m.dsl.includes('Ugyvitel'));
});

test('az absztrakt jeloles csak a leszarmazottal rendelkezo osztalyon marad', () => {
  const m = T.mergeDsl(['@class\nabstract Szemely\nabstract Kliens\nabstract Admin\nKliens -> Szemely\nAdmin -> Szemely\n']);
  assert.ok(m.dsl.includes('abstract Szemely'));
  assert.ok(!m.dsl.includes('abstract Kliens') && !m.dsl.includes('abstract Admin'));
});

test('egy elempar kozott egyetlen, a legjellemzobb kapcsolat marad', () => {
  const m = T.mergeDsl(['@class\nA\nB\nA ..> B\nA - B : x\nB -> A\nA - C\nA - C : y\n']);
  const rel = m.dsl.split('\n').filter(l => /\s(->|-|\.\.>)\s/.test(l));
  assert.deepStrictEqual(rel, ['B -> A', 'A - C']);
});

test('a valodi modellkimenet (hosszu feladatkiiras) tisztitva ertelmes meretu', () => {
  const fx = fs.readFileSync(path.join(__dirname, 'fixtures', 'psziho-long.dsl'), 'utf8');
  const before = T.analyzeDsl(fx);
  const m = T.mergeDsl([fx]);
  const after = T.analyzeDsl(m.dsl);
  assert.ok(after.relations < before.relations, 'kapcsolatok: ' + before.relations + ' -> ' + after.relations);
  assert.ok(after.maxMembers <= T.MAX_MEMBERS);
  assert.ok(after.classes >= 10);
});
