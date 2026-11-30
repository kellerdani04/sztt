'use strict';
// Adatvesztes elleni vedelem es attributumtipus-kitoltes (a felulethez nem kotott reszek).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { writeFileAtomic } = require('../fs-atomic.js');
const { load } = require('./load');
const M = load(['model.js'], 'normalizeProject, fillAttrTypes');
const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'uml-atomic-'));

test('atomi mentes: uj es letezo fajl, ideiglenes fajl nem marad', async () => {
  const d = dir(), f = path.join(d, 'árvíztűrő terv.umlproj');
  await writeFileAtomic(f, 'egy'); assert.strictEqual(fs.readFileSync(f, 'utf8'), 'egy');
  await writeFileAtomic(f, 'kettő'); assert.strictEqual(fs.readFileSync(f, 'utf8'), 'kettő');
  assert.deepStrictEqual(fs.readdirSync(d), ['árvíztűrő terv.umlproj']);
});

test('atomi mentes: megszakadt iras vagy atnevezes utan az eredeti ep marad', async () => {
  for (const broken of ['writeFileSync', 'fsyncSync', 'renameSync']) {
    const d = dir(), f = path.join(d, 'a.umlproj');
    fs.writeFileSync(f, 'EREDETI');
    const fake = Object.assign({}, fs, { [broken]: () => { throw Object.assign(new Error('megszakadt'), { code: 'EIO' }); } });
    await assert.rejects(writeFileAtomic(f, 'UJ', fake), /megszakadt/);
    assert.strictEqual(fs.readFileSync(f, 'utf8'), 'EREDETI', broken);
    assert.deepStrictEqual(fs.readdirSync(d), ['a.umlproj'], broken);
  }
});

test('atomi mentes: atmeneti zarolasnal (EBUSY) ujraprobalja', async () => {
  const d = dir(), f = path.join(d, 'a.umlproj'); let n = 0;
  const fake = Object.assign({}, fs, { renameSync: (a, b) => { if (n++ < 2) throw Object.assign(new Error('busy'), { code: 'EBUSY' }); fs.renameSync(a, b); } });
  await writeFileAtomic(f, 'ok', fake);
  assert.strictEqual(fs.readFileSync(f, 'utf8'), 'ok'); assert.strictEqual(n, 3);
});

test('projektellenorzes: hibas szerkezet es ismeretlen diagramtipus hibat ad', () => {
  const p = (diagrams) => ({ format: 'sztt-uml-studio', version: 1, name: 'x', diagrams });
  for (const bad of [null, {}, p('x'), p([null]), p([{ type: 'component' }]), p([{ type: 'toString' }]), p([{ type: 'class', nodes: 'x' }]), p([{ type: 'class', nodes: [null] }]), p([{ type: 'class', nodes: [{ kind: 'nincs' }] }]), p([{ type: 'class', edges: [{ kind: 'nincs' }] }])]) {
    assert.throws(() => M.normalizeProject(bad), Error, JSON.stringify(bad));
  }
  assert.strictEqual(M.normalizeProject(p([{ type: 'class' }])).diagrams[0].nodes.length, 0);
});

test('attributum tipusa: hianyzo tipus helyere String kerul, a megadott marad', () => {
  const f = M.fillAttrTypes;
  assert.strictEqual(f('nev'), 'nev : String');
  assert.strictEqual(f('- nev\n+ kor : int\n# cím'), '- nev : String\n+ kor : int\n# cím : String');
  assert.strictEqual(f('-nev:'), '-nev : String');
  assert.strictEqual(f('- nev : String'), '- nev : String');
  assert.strictEqual(f('- nev {readOnly}'), '- nev : String {readOnly}');
  assert.strictEqual(f('- nev = "Béla"'), '- nev : String = "Béla"');
  assert.strictEqual(f('- telefon [0..*]'), '- telefon : String [0..*]');
  assert.strictEqual(f('/ teljesNev'), '/ teljesNev : String');
});

test('attributum tipusa: nem egyertelmu sorokhoz nem nyul', () => {
  for (const s of ['', '\n', '  ', '- db = 5', '+ szamol()', '-', '- ', '// megjegyzes', '«id»', 'ez egy hosszú mondat, vesszővel']) assert.strictEqual(M.fillAttrTypes(s), s);
});
