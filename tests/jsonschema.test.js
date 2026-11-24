'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { load } = require('./load');
const J = load(['jsonschema.js'], 'extractJson, analyzeJson, jsonToDsl, singular');

const SAMPLE = `Valami szöveg a rendszerről.
Példa adatsor
Az alábbi JSON szemlélteti a fő entitásokat.
{
  "categories": [ { "categoryId": "CAT01", "name": "Sci-Fi", "active": true } ],
  "books": [ { "bookId": "B1", "title": "Dűne", "publishedYear": 1965, "categoryId": "CAT01", "active": true } ],
  "members": [ { "memberId": "M1", "name": "Anna", "email": "a@x.hu", "role": "club_leader" }, { "memberId": "M2", "name": "Péter", "email": "p@x.hu", "role": "member" } ],
  "clubs": [ { "clubId": "C1", "name": "Olvasókör", "categoryId": "CAT01", "leaderId": "M1", "memberIds": ["M1", "M2"], "active": true } ],
  "events": [ { "eventId": "E1", "clubId": "C1", "bookId": "B1", "dateTime": "2026-11-15T18:00:00", "maxCapacity": 10 } ],
  "waitingList": [ { "waitId": "W1", "clientId": "M2", "createdAt": "2026-10-20T09:30:00", "status": "active", "eventId": null } ]
}
Ez már megint szöveg.`;

test('az egyes szamu es osszetett nevek egyes szamuva alakulnak', () => {
  assert.strictEqual(J.singular('specializations'), 'Specialization');
  assert.strictEqual(J.singular('timeSlots'), 'TimeSlot');
  assert.strictEqual(J.singular('categories'), 'Category');
  assert.strictEqual(J.singular('waitingList'), 'WaitingListEntry');
  assert.strictEqual(J.singular('addresses'), 'Address');
});

test('JSON-blokk kinyerese: a szoveg marad, a JSON kikerul belole', () => {
  const r = J.extractJson(SAMPLE);
  assert.strictEqual(r.blocks.length, 1);
  assert.ok(r.narrative.includes('Valami szöveg') && r.narrative.includes('megint szöveg'));
  assert.ok(!r.narrative.includes('categoryId'));
});

test('JSON -> osztaly-DSL: entitasok, attributumok, hivatkozasok (kapcsolatok)', () => {
  const r = J.jsonToDsl(J.extractJson(SAMPLE).blocks);
  const d = r.dsl;
  for (const c of ['Category', 'Book', 'Member', 'Club', 'Event', 'WaitingListEntry']) assert.ok(new RegExp('^' + c + '$', 'm').test(d), c);
  assert.ok(d.includes('  -title: String') && d.includes('  -publishedYear: int') && d.includes('  -dateTime: LocalDateTime'));
  assert.ok(!d.includes('  -leaderId') && !d.includes('  -memberIds'), 'a hivatkozasok nem attributumok');
  const book = d.split('\n').slice(d.split('\n').indexOf('Book') + 1).join('\n').split(/^\S/m)[0];
  assert.ok(!book.includes('categoryId'), 'a Book osztalyban nincs categoryId attributum');
  assert.ok(/Book \[0\.\.\*\] - \[1\] Category : category/.test(d));
  assert.ok(/Club \[0\.\.\*\] - \[1\] Member : leader/.test(d));
  assert.ok(/Club \[0\.\.\*\] - \[1\.\.\*\] Member : members/.test(d));
  assert.ok(/Event \[0\.\.\*\] - \[1\] Club : club/.test(d));
  assert.ok(/WaitingListEntry \[0\.\.\*\] - \[0\.\.1\] Event : event/.test(d), 'null hivatkozas -> 0..1');
});

test('a hivatkozas ertek alapjan is feloldodik (leaderId -> Member)', () => {
  const a = J.analyzeJson(J.extractJson(SAMPLE).blocks);
  const leader = a.rels.find(r => r.field === 'leaderId');
  assert.ok(leader && leader.to.name === 'Member');
});

test('nem entitas-JSON-t (peldaul konfiguracio) nem kezel diagramkent', () => {
  assert.strictEqual(J.extractJson('{"a": 1, "b": "x"}').blocks.length, 0);
});

const dir = path.join(__dirname, '..', 'tools');
for (const [n, ents, rels] of [[1, ['Specialization', 'Psychologist', 'Client', 'TimeSlot', 'Booking', 'WaitingListEntry'], 8], [2, ['Category', 'Book', 'Member', 'Club', 'Event', 'Registration', 'Review'], 10], [3, ['Sector', 'Kennel', 'Caretaker', 'Animal', 'HealthRecord', 'Adopter'], 5]]) {
  const f = path.join(dir, 'spec-' + n + '-json.txt');
  test('helyi feladatkiiras #' + n + ' JSON-peldaja (ha letezik)', { skip: !fs.existsSync(f) }, () => {
    const r = J.jsonToDsl(J.extractJson(fs.readFileSync(f, 'utf8')).blocks);
    for (const e of ents) assert.ok(new RegExp('^' + e + '$', 'm').test(r.dsl), e + ' hianyzik');
    assert.ok(r.relations >= rels, 'kapcsolatok: ' + r.relations);
  });
}

test('PDF-bol masolt, oldaltoresekkel (fejlec, oldalszam) szetszurt JSON is feldolgozhato', () => {
  const noisy = `Példa adatsor
{
  "sectors": [
    { "id": 1, "name": "Északi", "active": true },
    { "id": 2, "name": "Déli", "active": true }
  ],
Szoftvertechnológia és technikák • II. házi feladat
9
  "kennels": [
    { "id": 101, "sectorId": 1, "capacity": 3 },

10
Szoftvertechnológia és technikák • II. házi feladat
    { "id": 102, "sectorId": 2, "capacity": 2 }
  ]
}
Vége`;
  const r = J.extractJson(noisy);
  assert.strictEqual(r.blocks.length, 1);
  const d = J.jsonToDsl(r.blocks).dsl;
  assert.ok(/^Sector$/m.test(d) && /^Kennel$/m.test(d));
  assert.ok(/Kennel \[0\.\.\*\] - \[1\] Sector : sector/.test(d));
});
