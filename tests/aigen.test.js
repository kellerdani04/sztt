'use strict';
// A generalas lanca (darabolas -> modellhivas -> osszefuzes) kamu modellel, hogy hitelesen tesztelheto legyen.
const test = require('node:test');
const assert = require('node:assert');
const { load } = require('./load');
const A = load(['aitext.js', 'jsonschema.js', 'aigen.js'], 'generateDsl, splitDescription, userMessage, SYSTEM_PROMPT, cleanAiOutput');

const longText = Array.from({ length: 14 }, (_, i) => Array.from({ length: 6 }, (_, j) => 'A ' + (i * 6 + j) + '. szabály a rendszer működéséről szól, és elég hosszú.').join(' ')).join('\n');

function fake(outputs) {
  const calls = [];
  return {
    calls,
    aiComplete: async (system, user, kind) => {
      calls.push({ user, kind });
      const o = outputs[Math.min(calls.length - 1, outputs.length - 1)];
      return typeof o === 'string' ? { ok: true, text: o, finish: 'stop' } : o;
    }
  };
}

test('hosszu szoveg: reszenkent hivja a modellt, automatikus tipusnal osztalydiagramot kot', async () => {
  const n = fake(['@class\nKliens\n  -nev: String\nFoglalas\n  -ido: Date\nKliens [1] - [0..*] Foglalas : foglalasok\n']);
  const r = await A.generateDsl(n, longText, 'auto', {});
  assert.ok(r.ok && r.source === 'model');
  assert.ok(n.calls.length >= 4 && n.calls.length === r.parts);
  assert.ok(n.calls.every(c => c.kind === 'class'));
  assert.ok(n.calls.every(c => c.user.startsWith('Diagram type: @class')));
  assert.strictEqual((r.dsl.match(/^Kliens$/gm) || []).length, 1, 'az azonos osztaly egyesul');
});

test('rovid szoveg: egy hivas, automatikus tipus megtartva', async () => {
  const n = fake(['@state\nstate: A\nstate: B\nA -> B : x\n']);
  const r = await A.generateDsl(n, 'Ha elindul, A allapotbol B allapotba kerul.', 'auto', {});
  assert.strictEqual(n.calls.length, 1);
  assert.strictEqual(n.calls[0].kind, 'auto');
  assert.ok(!n.calls[0].user.startsWith('Diagram type'));
  assert.strictEqual(r.dsl.split('\n')[0], '@state');
});

test('megszakitas: a kesz reszek eredmenye megmarad', async () => {
  const n = fake(['@class\nKliens\n  -nev: String\nFoglalas\n  -ido: Date\nKliens - Foglalas\n']);
  let c = 0;
  const r = await A.generateDsl(n, longText, 'class', { cancelled: () => c++ >= 2 });
  assert.ok(r.ok);
  assert.strictEqual(n.calls.length, 2);
  assert.strictEqual(r.error, 'Megszakítva.');
});

test('hiba az elso hivasnal: ok=false; kesobb: reszeredmeny + hibauzenet', async () => {
  const bad = await A.generateDsl(fake([{ ok: false, error: 'nincs modell' }]), longText, 'class', {});
  assert.ok(!bad.ok && /nincs modell/.test(bad.error));
  const part = await A.generateDsl(fake(['@class\nKliens\n  -nev: String\nFoglalas\n  -ido: Date\nKliens - Foglalas\n', { ok: false, error: 'idotullepes' }]), longText, 'class', {});
  assert.ok(part.ok && part.error === 'idotullepes' && part.done === 1);
});

test('csonka (hosszkorlat / hurok) resz: az utolso osztaly kiesik', async () => {
  const loop = { ok: true, text: '@class\nKliens\n  -nev: String\nFoglalas\n  -ido: Date\nÜgyvitel\n' + '  +a(): int\n  +b(): int\n'.repeat(6), finish: 'degenerate' };
  const r = await A.generateDsl(fake([loop]), 'Rovid leiras.', 'class', {});
  assert.ok(r.truncated === 1 && !r.dsl.includes('Ügyvitel') && r.dsl.includes('Foglalas'));
});

test('JSON-peldaval ellatott leiras: a modell nem hivodik, a diagram a JSON-bol keszul', async () => {
  const n = fake(['@class\nValami\n']);
  const text = 'A rendszer foglalasokat kezel.\nPélda adatsor\n{ "clients": [ { "clientId": "C1", "name": "A" } ], "bookings": [ { "bookingId": "B1", "clientId": "C1", "status": "x" } ] }\nVége.';
  const r = await A.generateDsl(n, text, 'auto', {});
  assert.strictEqual(r.source, 'json');
  assert.strictEqual(n.calls.length, 0);
  assert.ok(/Booking \[0\.\.\*\] - \[1\] Client : client/.test(r.dsl));
});

test('JSON + masik diagramtipus: a modell a JSON nelkuli szoveget kapja', async () => {
  const n = fake(['@usecase\nactor: A\nusecase: B\nA - B\n']);
  const text = 'A felhasznalo foglal.\n{ "clients": [ { "clientId": "C1" } ], "bookings": [ { "bookingId": "B1", "clientId": "C1" } ] }';
  const r = await A.generateDsl(n, text, 'usecase', {});
  assert.strictEqual(r.source, 'model');
  assert.ok(!n.calls[0].user.includes('clientId'));
});
