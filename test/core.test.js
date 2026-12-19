/* Tester för core.js. Kör med:  node test/core.test.js */
'use strict';
const assert = require('node:assert/strict');
const Core = require('../core.js');

/* Fyra registreringar i period 1 med 12 minuters uppehåll i mitten, och ett skott tillagt i efterhand. */
function periodSetup() {
  const s = Core.emptyState();
  const ids = ['A', 'B', 'C'].map((name) => Core.addPlayer(s, { name }).id);
  const m = Core.createMatch(s, { opponent: 'X', rosterIds: ids });
  const shot = (team, extra) => Core.addEvent(s, m, Object.assign({ type: 'shot', team, onTarget: true }, extra));
  shot('for'); shot('for'); shot('against');
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'lika', onIce: ids });
  shot('for', { period: 1, added: true });
  [0, 2, 14, 15, 40].forEach((min, i) => { m.events[i].at = 1e12 + min * 60000; });
  return { s, m };
}

let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { failed++; console.log('  FEL  ' + name + '\n       ' + e.message); }
}

/* Testlag: 10 utespelare och en målvakt. */
function setup() {
  const s = Core.emptyState();
  const names = ['Anna', 'Bea', 'Cia', 'Dina', 'Ella', 'Fia', 'Gun', 'Hedda', 'Ida', 'Jill'];
  const p = {};
  names.forEach((n, i) => { p[n] = Core.addPlayer(s, { name: n, number: i + 2 }).id; });
  p.MV = Core.addPlayer(s, { name: 'Målvakt', number: 1, role: 'mv' }).id;
  const L1 = [p.Anna, p.Bea, p.Cia, p.Dina, p.Ella];
  const L2 = [p.Fia, p.Gun, p.Hedda, p.Ida, p.Jill];
  const m = Core.createMatch(s, { opponent: 'IBK Test', date: '2026-12-20', rosterIds: Object.values(p) });
  return { s, p, m, L1, L2 };
}

console.log('Plus/minus');

test('mål FÖR i lika ger +1 till de fem som var inne', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  const pm = Core.matchSummary(s, m).plusMinus;
  for (const id of L1) assert.deepEqual(pm[id], { plus: 1, minus: 0, net: 1 });
});

test('mål MOT i lika ger −1', () => {
  const { s, m, L2 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'lika', onIce: L2 });
  const pm = Core.matchSummary(s, m).plusMinus;
  for (const id of L2) assert.deepEqual(pm[id], { plus: 0, minus: 1, net: -1 });
});

test('mål i PP och BP påverkar inte plus/minus men räknas som mål', () => {
  const { s, m, p } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp' });
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'bp' });
  const sum = Core.matchSummary(s, m);
  assert.equal(sum.goalsFor.total, 1);
  assert.equal(sum.goalsAgainst.total, 1);
  for (const id in sum.plusMinus) assert.equal(sum.plusMinus[id].net, 0);
  assert.equal(sum.plusMinus[p.Anna].plus, 0);
});

test('6 mot 5 (tom kasse) räknas: sex spelare får plus/minus', () => {
  const { s, m, L1, p } = setup();
  const six = L1.concat(p.Fia);
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'lika', onIce: six });
  const pm = Core.matchSummary(s, m).plusMinus;
  for (const id of six) assert.equal(pm[id].minus, 1);
});

test('3 mot 3 räknas: tre spelare får plus/minus', () => {
  const { s, m, p } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: [p.Anna, p.Bea, p.Fia] });
  assert.equal(Core.matchSummary(s, m).plusMinus[p.Fia].plus, 1);
});

test('färre än 3 eller fler än 6 utespelare nekas', () => {
  const { s, m, p, L1 } = setup();
  assert.throws(() => Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: [p.Anna, p.Bea] }), /3–6/);
  assert.throws(() => Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1.concat(p.Fia, p.Gun) }), /3–6/);
  assert.equal(m.events.length, 0);
});

test('målvakten kan inte väljas och får aldrig plus/minus', () => {
  const { s, m, p } = setup();
  assert.throws(() => Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: [p.Anna, p.Bea, p.Cia, p.Dina, p.MV] }), /målvakt/);
  assert.equal(Core.matchSummary(s, m).plusMinus[p.MV], undefined);
});

test('spelare som inte är med i dagens trupp nekas', () => {
  const { s, p } = setup();
  const m2 = Core.createMatch(s, { opponent: 'X', rosterIds: [p.Anna, p.Bea, p.Cia, p.Dina, p.Ella] });
  assert.throws(() => Core.addEvent(s, m2, { type: 'goal', team: 'for', strength: 'lika', onIce: [p.Anna, p.Bea, p.Cia, p.Fia] }), /trupp/);
});

test('samma spelare två gånger räknas bara en gång', () => {
  const { s, m, p } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: [p.Anna, p.Anna, p.Bea, p.Cia] });
  assert.equal(Core.matchSummary(s, m).plusMinus[p.Anna].plus, 1);
});

console.log('Skott och perioder');

test('mål räknas automatiskt som skott', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'shot', team: 'for' });
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'pp' });
  const sum = Core.matchSummary(s, m);
  assert.equal(sum.shotsFor.total, 2);
  assert.equal(sum.shotsAgainst.total, 1);
});

test('skott delas upp per period, förlängning visas bara när den används', () => {
  const { s, m } = setup();
  Core.addEvent(s, m, { type: 'shot', team: 'for' });
  m.period = 2; Core.addEvent(s, m, { type: 'shot', team: 'for' }); Core.addEvent(s, m, { type: 'shot', team: 'against' });
  m.period = 3; Core.addEvent(s, m, { type: 'shot', team: 'for' });
  let sum = Core.matchSummary(s, m);
  assert.deepEqual(sum.shotsFor.perPeriod, { 1: 1, 2: 1, 3: 1, 4: 0 });
  assert.equal(sum.shotsAgainst.perPeriod[2], 1);
  assert.deepEqual(sum.periods, [1, 2, 3]);
  m.period = 4; Core.addEvent(s, m, { type: 'shot', team: 'for' });
  sum = Core.matchSummary(s, m);
  assert.deepEqual(sum.periods, [1, 2, 3, 4]);
  assert.equal(sum.shotsFor.perPeriod[4], 1);
});

test('skott delas upp i på mål och ej på mål, mål räknas som skott på mål', () => {
  const { s, m } = setup();
  Core.addEvent(s, m, { type: 'shot', team: 'for', onTarget: true });
  Core.addEvent(s, m, { type: 'shot', team: 'for', onTarget: false });
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp' });
  m.period = 2;
  Core.addEvent(s, m, { type: 'shot', team: 'against', onTarget: false });
  const sum = Core.matchSummary(s, m);
  assert.equal(sum.shotsFor.total, 3);
  assert.equal(sum.onTargetFor.total, 2);
  assert.equal(sum.shotsAgainst.perPeriod[2], 1);
  assert.equal(sum.onTargetAgainst.total, 0);
  const season = Core.seasonSummary(s);
  assert.deepEqual([season.onTargetFor, season.shotsFor, season.onTargetAgainst, season.shotsAgainst], [2, 3, 0, 1]);
  assert.equal(season.matches[0].onTargetFor, 2);
});

test('skott sparade före uppdelningen räknas som på mål', () => {
  const { s, m } = setup();
  m.events.push({ id: 'gammal', type: 'shot', team: 'for', period: 1, at: 1 });
  assert.equal(Core.matchSummary(s, m).onTargetFor.total, 1);
});

test('andel på mål i hela procent, null utan skott', () => {
  assert.equal(Core.onTargetPercent(12, 20), 60);
  assert.equal(Core.onTargetPercent(2, 3), 67);
  assert.equal(Core.onTargetPercent(0, 0), null);
});

console.log('Ångra, rätta och förslag');

test('ångra tar bort senaste registreringen och siffrorna följer med', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.addEvent(s, m, { type: 'shot', team: 'for' });
  assert.equal(Core.undoLast(m).type, 'shot');
  assert.equal(Core.undoLast(m).type, 'goal');
  assert.equal(Core.undoLast(m), null);
  const sum = Core.matchSummary(s, m);
  assert.equal(sum.shotsFor.total, 0);
  assert.equal(sum.plusMinus[L1[0]].plus, 0);
});

test('rätta efter match: ändra från Lika till PP tar bort plus/minus', () => {
  const { s, m, L1 } = setup();
  const ev = Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.updateEvent(s, m, ev.id, { strength: 'pp' });
  assert.equal(ev.onIce, undefined);
  assert.equal(Core.matchSummary(s, m).plusMinus[L1[0]].plus, 0);
  assert.equal(Core.matchSummary(s, m).goalsFor.total, 1);
});

test('rätta efter match: byta ut en spelare som var inne', () => {
  const { s, m, L1, p } = setup();
  const ev = Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.updateEvent(s, m, ev.id, { onIce: [p.Anna, p.Bea, p.Cia, p.Dina, p.Fia] });
  const pm = Core.matchSummary(s, m).plusMinus;
  assert.equal(pm[p.Ella].plus, 0);
  assert.equal(pm[p.Fia].plus, 1);
});

test('ogiltig rättning nekas och ändrar ingenting', () => {
  const { s, m, L1, p } = setup();
  const ev = Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  assert.throws(() => Core.updateEvent(s, m, ev.id, { onIce: [p.Anna] }));
  assert.deepEqual(ev.onIce, L1);
});

test('ta bort en enskild händelse', () => {
  const { s, m } = setup();
  const a = Core.addEvent(s, m, { type: 'shot', team: 'for' });
  Core.addEvent(s, m, { type: 'shot', team: 'against' });
  Core.removeEvent(m, a.id);
  const sum = Core.matchSummary(s, m);
  assert.equal(sum.shotsFor.total, 0);
  assert.equal(sum.shotsAgainst.total, 1);
});

test('förslaget är femman från förra målet i lika, PP/BP-mål hoppas över', () => {
  const { s, m, L1, L2 } = setup();
  assert.deepEqual(Core.suggestOnIce(m), []);
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp' });
  assert.deepEqual(Core.suggestOnIce(m), L1);
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'lika', onIce: L2 });
  assert.deepEqual(Core.suggestOnIce(m), L2);
});

console.log('Säsong');

test('säsongen summerar plus/minus, matcher och skott över flera matcher', () => {
  const { s, p, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.addEvent(s, m, { type: 'shot', team: 'against' });
  const m2 = Core.createMatch(s, { opponent: 'FBC Två', date: '2026-12-27', rosterIds: [p.Anna, p.Bea, p.Cia, p.Dina, p.Fia, p.MV] });
  Core.addEvent(s, m2, { type: 'goal', team: 'against', strength: 'lika', onIce: [p.Anna, p.Bea, p.Cia, p.Dina, p.Fia] });
  Core.addEvent(s, m2, { type: 'goal', team: 'against', strength: 'bp' });

  const season = Core.seasonSummary(s);
  assert.deepEqual(season.players[p.Anna], { games: 2, plus: 1, minus: 1, net: 0 });
  assert.deepEqual(season.players[p.Ella], { games: 1, plus: 1, minus: 0, net: 1 });
  assert.deepEqual(season.players[p.Fia], { games: 2, plus: 0, minus: 1, net: -1 });
  assert.equal(season.players[p.MV], undefined);
  assert.equal(season.shotsFor, 1);
  assert.equal(season.shotsAgainst, 3);
  assert.deepEqual(season.matches.map((x) => x.opponent), ['IBK Test', 'FBC Två']);
});

console.log('Matchtrupp');

test('match kräver motståndare, minst 3 utespelare och högst 20 spelare', () => {
  const { s, p, L1 } = setup();
  assert.throws(() => Core.createMatch(s, { opponent: ' ', rosterIds: L1 }), /möter/);
  assert.throws(() => Core.createMatch(s, { opponent: 'X', rosterIds: [p.Anna, p.Bea, p.MV] }), /minst 3/);
  const many = [];
  for (let i = 0; i < 21; i++) many.push(Core.addPlayer(s, { name: 'P' + i, number: 40 + i }).id);
  assert.throws(() => Core.createMatch(s, { opponent: 'X', rosterIds: many }), /Högst 20/);
  assert.equal(Core.createMatch(s, { opponent: 'X', rosterIds: many.slice(0, 20) }).rosterIds.length, 20);
});

test('ändra match: sen spelare kan läggas till, men inte någon med registrerat mål tas bort', () => {
  const { s, p, L1 } = setup();
  const m = Core.createMatch(s, { opponent: 'X', rosterIds: L1.concat(p.Fia) });
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.updateMatch(s, m, { opponent: 'Y', rosterIds: L1.concat(p.Gun) });
  assert.equal(m.opponent, 'Y');
  assert.equal(m.rosterIds.includes(p.Gun), true);
  assert.throws(() => Core.updateMatch(s, m, { rosterIds: [p.Bea, p.Cia, p.Dina] }), /registrerad vid ett mål/);
  assert.equal(m.rosterIds.length, 6);
  assert.equal(m.events.length, 1);
});

test('pågående match hittas, och borttagen match försvinner ur säsongen', () => {
  const { s, m } = setup();
  Core.addEvent(s, m, { type: 'shot', team: 'for' });
  assert.equal(Core.activeMatch(s), m);
  m.finished = true;
  assert.equal(Core.activeMatch(s), null);
  Core.removeMatch(s, m.id);
  assert.equal(Core.seasonSummary(s).shotsFor, 0);
});

test('utespelarna grupperas per femma, utan femma sist, aldrig målvakt', () => {
  const { s, p, m, L1 } = setup();
  Core.addLine(s, { name: 'F1', playerIds: L1 });
  Core.addLine(s, { name: 'F2', playerIds: [p.Fia, p.Gun] });
  const g = Core.rosterGroups(s, m);
  assert.deepEqual(g.map((x) => x.name + ':' + x.players.length), ['F1:5', 'F2:2', 'Utan femma:3']);
  assert.equal(g.some((x) => x.players.some((q) => q.id === p.MV)), false);
});

console.log('Trupp och lagring');

test('spelare som finns i en match arkiveras i stället för att tas bort', () => {
  const { s, p } = setup();
  const line = Core.addLine(s, { name: 'Femma 1', playerIds: [p.Anna, p.Bea] });
  assert.equal(Core.removePlayer(s, p.Anna), 'archived');
  assert.equal(Core.getPlayer(s, p.Anna).archived, true);
  assert.deepEqual(line.playerIds, [p.Bea]);
  const ny = Core.addPlayer(s, { name: 'Ny' });
  assert.equal(Core.removePlayer(s, ny.id), 'removed');
  assert.equal(Core.getPlayer(s, ny.id), null);
});

test('spelare måste ha namn och nummer 0–99', () => {
  const s = Core.emptyState();
  assert.throws(() => Core.addPlayer(s, { name: '  ' }), /namn/);
  assert.throws(() => Core.addPlayer(s, { name: 'A', number: 100 }), /0–99/);
  assert.throws(() => Core.addPlayer(s, { name: 'A', number: 'x' }), /0–99/);
  assert.equal(Core.addPlayer(s, { name: ' Anna ', number: '' }).name, 'Anna');
});

test('två aktiva spelare kan inte ha samma nummer', () => {
  const { s, p } = setup();
  assert.throws(() => Core.addPlayer(s, { name: 'Ny', number: 2 }), /används redan av Anna/);
  assert.throws(() => Core.updatePlayer(s, p.Bea, { number: 2 }), /Anna/);
  Core.updatePlayer(s, p.Anna, { number: 2, name: 'Anna B' }); /* eget nummer går bra */
  assert.equal(Core.getPlayer(s, p.Anna).name, 'Anna B');
});

test('arkiverad spelare frigör numret, och återställning nekas om numret är taget', () => {
  const { s, p } = setup();
  Core.removePlayer(s, p.Anna);
  const ny = Core.addPlayer(s, { name: 'Ny', number: 2 });
  assert.throws(() => Core.restorePlayer(s, p.Anna), /Nummer 2/);
  Core.updatePlayer(s, ny.id, { number: 50 });
  assert.equal(Core.restorePlayer(s, p.Anna).archived, false);
});

test('sortering på nummer, spelare utan nummer sist, arkiverade döljs', () => {
  const s = Core.emptyState();
  Core.addPlayer(s, { name: 'Utan' });
  Core.addPlayer(s, { name: 'Tio', number: 10 });
  Core.addPlayer(s, { name: 'Tre', number: 3 });
  const gone = Core.addPlayer(s, { name: 'Borta', number: 1 });
  gone.archived = true;
  assert.deepEqual(Core.sortedPlayers(s).map((x) => x.name), ['Tre', 'Tio', 'Utan']);
  assert.equal(Core.sortedPlayers(s, { includeArchived: true })[0].name, 'Borta');
});

test('femma: högst fem utespelare, ingen målvakt, får gärna vara ofullständig', () => {
  const { s, p, L1 } = setup();
  assert.throws(() => Core.addLine(s, { playerIds: L1.concat(p.Fia) }), /högst 5/);
  assert.throws(() => Core.addLine(s, { playerIds: [p.Anna, p.MV] }), /målvakt/);
  const l = Core.addLine(s, { playerIds: [p.Anna, p.Bea] });
  assert.equal(l.name, 'Femma 1');
  Core.updateLine(s, l.id, { name: 'Första', playerIds: L1 });
  assert.deepEqual(Core.getLine(s, l.id).playerIds, L1);
  Core.removeLine(s, l.id);
  assert.equal(s.lines.length, 0);
});

test('en spelare ingår i högst en femma: vald spelare flyttas från sin gamla femma', () => {
  const { s, p, L1 } = setup();
  const f1 = Core.addLine(s, { name: 'F1', playerIds: L1 });
  const f2 = Core.addLine(s, { name: 'F2', playerIds: [p.Fia, p.Anna] });
  assert.equal(f1.playerIds.includes(p.Anna), false);
  assert.equal(Core.lineOfPlayer(s, p.Anna).name, 'F2');
  Core.updateLine(s, f1.id, { playerIds: f1.playerIds.concat(p.Fia) });
  assert.deepEqual(f2.playerIds, [p.Anna]);
  assert.equal(Core.lineOfPlayer(s, p.Gun), null);
});

test('spelare som blir målvakt tas bort ur sina femmor', () => {
  const { s, p, L1 } = setup();
  const l = Core.addLine(s, { playerIds: L1 });
  Core.updatePlayer(s, p.Anna, { role: 'mv' });
  assert.equal(l.playerIds.includes(p.Anna), false);
});

test('namnformat "7. Anna Svensson", smeknamn visas bara när inställningen är på', () => {
  const s = Core.emptyState();
  const a = Core.addPlayer(s, { name: 'Anna Svensson', number: 7, nickname: ' Sanna ' });
  const b = Core.addPlayer(s, { name: 'Cia Berg', number: 9 });
  const c = Core.addPlayer(s, { name: 'Utan Nummer' });
  assert.equal(a.nickname, 'Sanna');
  assert.equal(Core.playerLabel(s, a), '7. Anna Svensson');
  s.settings.showNicknames = true;
  assert.equal(Core.playerLabel(s, a), '7. Sanna');
  assert.equal(Core.playerLabel(s, b), '9. Cia Berg');
  assert.equal(Core.playerLabel(s, c), 'Utan Nummer');
  Core.updatePlayer(s, a.id, { nickname: '' });
  assert.equal(Core.playerLabel(s, a), '7. Anna Svensson');
});

test('rättning: mål byter lag, period och spelform, plus/minus räknas om', () => {
  const { s, m, L1 } = setup();
  const g = Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.updateEvent(s, m, g.id, { team: 'against', period: 2 });
  let sum = Core.matchSummary(s, m);
  assert.equal(sum.goalsFor.total, 0);
  assert.equal(sum.goalsAgainst.perPeriod[2], 1);
  assert.equal(sum.plusMinus[L1[0]].net, -1);
  Core.updateEvent(s, m, g.id, { strength: 'bp', onIce: L1 });
  sum = Core.matchSummary(s, m);
  assert.equal(sum.plusMinus[L1[0]].net, 0);
  assert.throws(() => Core.updateEvent(s, m, g.id, { period: 5 }));
  assert.throws(() => Core.updateEvent(s, m, g.id, { team: 'x' }));
  assert.equal(g.period, 2);
});

test('rättning: ta bort skott rör bara rätt lag, sort och period, aldrig mål', () => {
  const { s, m } = setup();
  Core.addEvent(s, m, { type: 'shot', team: 'for', onTarget: true, period: 1 });
  Core.addEvent(s, m, { type: 'shot', team: 'for', onTarget: false, period: 1 });
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp', period: 1 });
  assert.equal(Core.removeShot(m, { team: 'for', onTarget: true, period: 2 }), null);
  assert.equal(Core.removeShot(m, { team: 'against', onTarget: true, period: 1 }), null);
  assert.ok(Core.removeShot(m, { team: 'for', onTarget: true, period: 1 }));
  assert.equal(Core.removeShot(m, { team: 'for', onTarget: true, period: 1 }), null);
  assert.deepEqual(m.events.map((e) => e.type), ['shot', 'goal']);
});

test('mållistan går i periodordning med löpande ställning', () => {
  const { s, m } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp', period: 2 });
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'bp', period: 1 });
  assert.deepEqual(Core.goalList(m).map((g) => [g.event.period, g.goalsFor, g.goalsAgainst]), [[1, 0, 1], [2, 1, 1]]);
  assert.equal(m.events[0].period, 2);
});

test('äldre sparad data utan inställningar får standardvärden', () => {
  const old = { getItem() { return JSON.stringify({ players: [], lines: [], matches: [] }); } };
  assert.deepEqual(Core.load(old).settings, { teamName: '', showNicknames: false, seasonTypes: ['serie', 'cup'] });
});

test('spara och läsa tillbaka ger samma data', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  const mem = { data: {}, getItem(k) { return this.data[k] ?? null; }, setItem(k, v) { this.data[k] = v; } };
  Core.save(mem, s);
  assert.deepEqual(Core.load(mem), s);
});

test('trasig eller tom lagring ger ett tomt läge i stället för krasch', () => {
  const bad = { getItem() { return '{inte json'; } };
  assert.deepEqual(Core.load(bad), Core.emptyState());
  const empty = { getItem() { return null; } };
  assert.deepEqual(Core.load(empty), Core.emptyState());
});

test('säsong: vinster, oavgjorda och förluster, pågående match kan hoppas över', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  m.finished = true;
  const play = (team, finished) => {
    const x = Core.createMatch(s, { opponent: 'X', rosterIds: m.rosterIds });
    if (team) Core.addEvent(s, x, { type: 'goal', team, strength: 'lika', onIce: L1 });
    x.finished = finished;
  };
  play('against', true); play('against', true); play(null, true); play('for', false);
  const r = Core.seasonSummary(s, { finishedOnly: true });
  assert.deepEqual([r.wins, r.draws, r.losses, r.matches.length], [1, 1, 2, 4]);
  assert.deepEqual(r.players[L1[0]], { games: 4, plus: 1, minus: 2, net: -1 });
  assert.equal(Core.seasonSummary(s).matches.length, 5);
});

test('räddningsprocent och effektivitet: täckta skott och missar ingår inte', () => {
  assert.equal(Core.savePercent(2, 20), 90);
  assert.equal(Core.scoringPercent(2, 20), 10);
  assert.equal(Core.savePercent(0, 0), null);
  assert.equal(Core.scoringPercent(0, 0), null);
  assert.equal(Core.savePercent(1, 8) + Core.scoringPercent(1, 8), 100);
});

test('mål per spelform och säsong per period', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp', period: 1 });
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'bp', period: 3 });
  const m2 = Core.createMatch(s, { opponent: 'X', rosterIds: m.rosterIds });
  Core.addEvent(s, m2, { type: 'goal', team: 'for', strength: 'lika', onIce: L1, period: 3 });
  Core.addEvent(s, m2, { type: 'shot', team: 'against', onTarget: false, period: 3 });
  assert.deepEqual(Core.matchSummary(s, m).strengthGoals, { lika: { for: 0, against: 0 }, '6mot5': { for: 0, against: 0 }, '5mot6': { for: 0, against: 0 }, pp: { for: 1, against: 0 }, bp: { for: 0, against: 1 } });
  const r = Core.seasonSummary(s);
  assert.deepEqual(r.strengthGoals, { lika: { for: 1, against: 0 }, '6mot5': { for: 0, against: 0 }, '5mot6': { for: 0, against: 0 }, pp: { for: 1, against: 0 }, bp: { for: 0, against: 1 } });
  assert.deepEqual(r.perPeriod[3], { goalsFor: 1, goalsAgainst: 1, onTargetFor: 1, onTargetAgainst: 1, shotsFor: 1, shotsAgainst: 2 });
  assert.equal(r.perPeriod[4].shotsFor, 0);
});

test('säkerhetskopia: ut och in ger samma data', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.addEvent(s, m, { type: 'shot', team: 'against', onTarget: false });
  Core.addLine(s, { name: 'Ettan', playerIds: [] });
  s.settings.showNicknames = true;
  const r = Core.readBackup('\ufeff' + Core.createBackup(s));
  assert.deepEqual(r.state, s);
  assert.match(r.savedAt, /^\d{4}-\d\d-\d\d \d\d:\d\d$/);
});

test('säkerhetskopia: klockslag i filen och filnamnet, äldre kopior med bara datum går att läsa', () => {
  const { s } = setup();
  const now = new Date(2026, 11, 16, 9, 5);
  assert.equal(Core.backupName(s, now), 'innebandy-2026-12-16-09.05.txt');
  const text = Core.createBackup(s, now);
  assert.equal(Core.readBackup(text).savedAt, '2026-12-16 09:05');
  assert.equal(Core.readBackup(text.replace('2026-12-16 09:05', '2026-12-16')).savedAt, '2026-12-16');
  assert.equal(Core.readBackup(text.replace('2026-12-16 09:05', 'x')).savedAt, null);
});

test('säkerhetskopia: främmande, skadade och nyare filer nekas', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  assert.throws(() => Core.readBackup('hej'), /inte från Innebandystatistik/);
  assert.throws(() => Core.readBackup('{"players":[]}'), /inte från Innebandystatistik/);
  assert.throws(() => Core.readBackup(Core.createBackup(s).slice(0, -20)), /inte från Innebandystatistik/);
  const broken = (change) => {
    const b = JSON.parse(Core.createBackup(s));
    change(b.data);
    return () => Core.readBackup(JSON.stringify(b));
  };
  assert.throws(broken((d) => { d.schema = 99; }), /nyare version/);
  assert.throws(broken((d) => { d.players[0].id = '"><img>'; }), /skadad/);
  assert.throws(broken((d) => { d.players.shift(); }), /skadad/);
  assert.throws(broken((d) => { d.players[0].number = '<b>'; }), /skadad/);
  assert.throws(broken((d) => { d.matches[0].events[0].period = 9; }), /skadad/);
  assert.throws(broken((d) => { delete d.matches; }), /skadad/);
});

test('dela: text för match och säsong, Excel-fil med semikolon', () => {
  const { s, m, L1 } = setup();
  m.opponent = 'A; "B"';
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'bp', period: 2 });
  m.period = 2;
  const live = Core.matchText(s, m);
  assert.ok(live.startsWith('Vi – A; "B" 1–1\n') && live.includes('pågår, period 2') && !live.includes('P3:'));
  m.finished = true;
  const t = Core.matchText(s, m);
  assert.ok(t.includes('P3: på mål 0–0') && t.includes('1–1 A; "B" (P2, BP)') && t.includes('+1 (1 plus, 0 minus)'));
  assert.ok(Core.seasonText(s).includes('Vinster 0, oavgjorda 1, förluster 0'));
  const csv = Core.seasonCsv(s);
  assert.ok(csv.startsWith('\ufeffNummer;Spelare;'));
  assert.ok(csv.includes(m.date + ';"A; ""B""";Serie;;1;1;1;1;0;0;1;1\r\n'));
});

test('mål utan spelare: räknas som mål, ger plus/minus först när det är ifyllt', () => {
  const { s, m, L1 } = setup();
  const g = Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: null });
  assert.equal('onIce' in g, false);
  assert.equal(Core.matchSummary(s, m).goalsFor.total, 1);
  assert.equal(Core.matchSummary(s, m).plusMinus[L1[0]].net, 0);
  assert.deepEqual(Core.goalsMissingPlayers(m), [g]);
  assert.equal(Core.seasonSummary(s).missingPlayers, 1);
  assert.ok(Core.matchText(s, m).includes('spelare saknas'));
  assert.deepEqual(Core.readBackup(Core.createBackup(s)).state, s);
  assert.throws(() => Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: [] }));
  Core.updateEvent(s, m, g.id, { team: 'against', onIce: null });
  assert.equal(Core.goalsMissingPlayers(m).length, 1);
  Core.updateEvent(s, m, g.id, { onIce: L1 });
  assert.equal(Core.goalsMissingPlayers(m).length, 0);
  assert.equal(Core.matchSummary(s, m).plusMinus[L1[0]].net, -1);
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp' });
  assert.equal(Core.goalsMissingPlayers(m).length, 0);
});

test('matchtyp: träning räknas inte i säsongen förrän den väljs', () => {
  const { s, m } = setup();
  assert.equal(m.type, 'serie');
  m.finished = true;
  const t = Core.createMatch(s, { opponent: 'T', rosterIds: m.rosterIds, type: 'traning' });
  t.finished = true;
  assert.equal(Core.selectedSeason(s).matches.length, 1);
  assert.equal(Core.seasonSummary(s).matches.length, 2);
  assert.ok(Core.seasonText(s).startsWith('Säsongen (serie, cup), 1 match\n'));
  assert.ok(Core.matchText(s, t).includes(', träningsmatch\n'));
  Core.toggleSeasonType(s, 'traning');
  assert.deepEqual(s.settings.seasonTypes, ['serie', 'cup', 'traning']);
  assert.equal(Core.selectedSeason(s).matches.length, 2);
  Core.toggleSeasonType(s, 'serie');
  Core.toggleSeasonType(s, 'cup');
  assert.equal(Core.toggleSeasonType(s, 'traning'), false);
  assert.deepEqual(s.settings.seasonTypes, ['traning']);
  Core.updateMatch(s, t, { type: 'cup' });
  assert.equal(t.type, 'cup');
  Core.updateMatch(s, t, { opponent: 'Ny' });
  assert.equal(t.type, 'cup');
  assert.throws(() => Core.updateMatch(s, t, { type: 'x' }));
});

test('äldre matcher utan typ blir serie, okända inställningar rättas', () => {
  const s = Core.normalize({ settings: { seasonTypes: ['x'] }, matches: [{ id: 'a' }] });
  assert.equal(s.matches[0].type, 'serie');
  assert.deepEqual(s.settings.seasonTypes, ['serie', 'cup']);
});

test('lagnamn: i filnamn och delade texter, annars "innebandy" och "Vi"', () => {
  const { s, m } = setup();
  assert.equal(Core.filePrefix(s), 'innebandy');
  assert.ok(Core.matchText(s, m).startsWith('Vi – '));
  Core.setTeamName(s, '  Västerås   IBF / Dam ');
  assert.equal(s.settings.teamName, 'Västerås IBF / Dam');
  assert.equal(Core.filePrefix(s), 'vasteras-ibf-dam');
  assert.ok(Core.matchText(s, m).startsWith('Västerås IBF / Dam – '));
  assert.ok(Core.seasonText(s).startsWith('Västerås IBF / Dam, säsongen (serie, cup)'));
  assert.equal(Core.readBackup(Core.createBackup(s)).state.settings.teamName, 'Västerås IBF / Dam');
  Core.setTeamName(s, '!!');
  assert.equal(Core.filePrefix(s), 'innebandy');
  assert.equal(Core.normalize({ settings: { teamName: 5 } }).settings.teamName, '');
});

test('matchfil: läggs till utan att röra annat, känner igen spelare och match', () => {
  const { s, m, L1 } = setup();
  const coach = Core.readBackup(Core.createBackup(Object.assign({}, s, { matches: [] }))).state;
  const own = Core.createMatch(coach, { opponent: 'Egen', rosterIds: m.rosterIds });
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  m.finished = true;
  const f = Core.readBackup(Core.createMatchFile(s, m));
  assert.equal(f.kind, 'match');
  assert.equal(Core.readBackup(Core.createBackup(s)).kind, 'backup');
  const before = JSON.stringify(coach);
  const r = Core.importMatch(coach, f.state);
  assert.equal(JSON.stringify(coach), before);
  assert.deepEqual([r.replaced, r.added.length, r.state.matches.length], [null, 0, 2]);
  assert.deepEqual(r.state.matches[0], own);
  assert.deepEqual(r.state.matches[1], m);
  assert.deepEqual(r.state.settings, coach.settings);
  assert.deepEqual(r.state.lines, coach.lines);
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp' });
  const again = Core.importMatch(r.state, Core.readBackup(Core.createMatchFile(s, m)).state);
  assert.equal(again.state.matches.length, 2);
  assert.equal(Core.matchSummary(again.state, again.replaced).goalsFor.total, 1);
  assert.equal(Core.matchSummary(again.state, again.match).goalsFor.total, 2);
});

test('matchfil: annan trupp, samma namn kopplas ihop och nya spelare läggs till', () => {
  const a = Core.emptyState(), b = Core.emptyState();
  const pa = ['Anna', 'Cia', 'Maja', 'Ny'].map((name, i) => Core.addPlayer(a, { name, number: i + 1 }));
  const pb = ['anna ', 'Cia', 'Maja'].map((name, i) => Core.addPlayer(b, { name, number: i + 2 }));
  const m = Core.createMatch(a, { opponent: 'Å/Ö Lag', rosterIds: pa.map((p) => p.id) });
  Core.addEvent(a, m, { type: 'goal', team: 'for', strength: 'lika', onIce: pa.map((p) => p.id) });
  const r = Core.importMatch(b, Core.readBackup(Core.createMatchFile(a, m)).state);
  assert.deepEqual(r.added.map((p) => [p.name, p.number]), [['Ny', null]]);
  assert.deepEqual(r.match.events[0].onIce, pb.map((p) => p.id).concat(pa[3].id));
  assert.equal(Core.matchSummary(r.state, r.match).plusMinus[pb[0].id].net, 1);
  assert.equal(Core.matchFileName(m), 'match-a-o-lag-' + m.date + '.txt');
});

test('bara plus/minus: skotten hålls utanför, målen räknas', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'shot', team: 'against' });
  Core.addEvent(s, m, { type: 'shot', team: 'against' });
  Core.addEvent(s, m, { type: 'goal', team: 'against', strength: 'lika', onIce: L1 });
  m.finished = true;
  const x = Core.createMatch(s, { opponent: 'X', rosterIds: m.rosterIds, track: 'plusminus' });
  Core.addEvent(s, x, { type: 'goal', team: 'against', strength: 'lika', onIce: L1 });
  x.finished = true;
  const r = Core.seasonSummary(s);
  assert.deepEqual([r.goalsAgainst, r.onTargetAgainst, r.shotGoalsAgainst, r.shotMatches, r.playerMatches], [2, 3, 1, 1, 2]);
  assert.equal(r.players[L1[0]].net, -2);
  assert.deepEqual([r.perPeriod[1].goalsAgainst, r.perPeriod[1].onTargetAgainst], [2, 3]);
  const t = Core.matchText(s, x);
  assert.ok(!t.includes('Skott') && !t.includes('räddningsprocent') && t.includes('Plus/minus'));
  assert.ok(Core.seasonText(s).includes('Skott (1 av 2 matcher): på mål 0–3'));
  assert.ok(Core.seasonText(s).includes('Vår räddningsprocent: 67 %'));
  assert.ok(Core.seasonCsv(s).includes(';X;Serie;;0;1;;;;;;\r\n'));
});

test('bara skott: inget plus/minus, inga påminnelser, matchen räknas inte för spelarna', () => {
  const { s, m, L1 } = setup();
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: L1 });
  Core.updateMatch(s, m, { track: 'skott' });
  Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'lika', onIce: null });
  assert.equal(Core.goalsMissingPlayers(m).length, 0);
  assert.deepEqual(Core.matchSummary(s, m).plusMinus, {});
  const r = Core.seasonSummary(s);
  assert.deepEqual([r.players, r.shotMatches, r.playerMatches], [{}, 1, 0]);
  const t = Core.matchText(s, m);
  assert.ok(t.includes('Skott (') && !t.includes('Plus/minus') && !t.includes('inne:') && !t.includes('saknas'));
  Core.updateMatch(s, m, { track: 'allt' });
  assert.equal(Core.goalsMissingPlayers(m).length, 1);
  assert.equal(Core.matchSummary(s, m).plusMinus[L1[0]].net, 1);
  assert.throws(() => Core.updateMatch(s, m, { track: 'x' }));
  assert.equal(Core.normalize({ matches: [{ id: 'a' }] }).matches[0].track, 'allt');
});

test('ångra hoppar över skott som inte förs', () => {
  const { s, m } = setup();
  const g = Core.addEvent(s, m, { type: 'goal', team: 'for', strength: 'pp' });
  Core.addEvent(s, m, { type: 'shot', team: 'for' });
  Core.updateMatch(s, m, { track: 'plusminus' });
  assert.equal(Core.undoLast(m), g);
  assert.equal(Core.undoLast(m), null);
  assert.equal(m.events.length, 1);
});

test('femmor per match: egna, ärvs till nästa match, truppen och gamla matcher orörda', () => {
  const s = Core.emptyState();
  const ids = [];
  for (let i = 1; i <= 12; i++) ids.push(Core.addPlayer(s, { name: 'S' + i, number: i }).id);
  Core.addLine(s, { name: 'Ettan', playerIds: ids.slice(0, 5) });
  Core.addLine(s, { name: 'Tvåan', playerIds: ids.slice(5, 10) });
  const squad = JSON.stringify(s.lines);
  const a = Core.createMatch(s, { opponent: 'A', rosterIds: ids });
  assert.deepEqual(a.lines.map((l) => l.playerIds), [ids.slice(0, 5), ids.slice(5, 10)]);

  let lines = Core.movePlayer(a.lines, ids[0], { playerId: ids[5] });      /* mellan femmor */
  lines = Core.movePlayer(lines, ids[1], { playerId: ids[10] });          /* mot en utan femma */
  assert.deepEqual(lines.map((l) => l.playerIds), [[ids[5], ids[10], ids[2], ids[3], ids[4]], [ids[0], ids[6], ids[7], ids[8], ids[9]]]);
  assert.throws(() => Core.movePlayer(lines, ids[1], { lineId: lines[0].id }), /full/);
  lines = Core.movePlayer(lines, ids[4], null);
  lines = Core.movePlayer(lines, ids[1], { lineId: lines[0].id });
  assert.deepEqual(lines[0].playerIds, [ids[5], ids[10], ids[2], ids[3], ids[1]]);
  assert.equal(a.lines[0].playerIds[0], ids[0]);   /* originalet ändras inte */
  Core.setMatchLines(s, a, Core.addMatchLine(lines));
  assert.equal(a.lines.length, 2);                 /* tomma femmor sparas inte */
  assert.equal(JSON.stringify(s.lines), squad);
  assert.deepEqual(Core.rosterGroups(s, a).map((g) => [g.name, g.players.length]), [['Ettan', 5], ['Tvåan', 5], ['Utan femma', 2]]);
  a.finished = true;

  const b = Core.createMatch(s, { opponent: 'B', rosterIds: ids.filter((id) => id !== ids[5]) });
  assert.deepEqual(b.lines[0].playerIds, [ids[10], ids[2], ids[3], ids[1]]);
  Core.updateMatch(s, b, { rosterIds: b.rosterIds.filter((id) => id !== ids[10]) });
  assert.deepEqual(b.lines[0].playerIds, [ids[2], ids[3], ids[1]]);
  assert.equal(a.lines[0].playerIds.length, 5);
  assert.throws(() => Core.setMatchLines(s, b, [{ id: 'x', name: 'x', playerIds: [ids[1]] }, { id: 'y', name: 'y', playerIds: [ids[1]] }]));
  assert.deepEqual(Core.readBackup(Core.createBackup(s)).state, s);
  const bad = JSON.parse(Core.createBackup(s));
  bad.data.matches[0].lines[0].playerIds.push('finnsinte');
  assert.throws(() => Core.readBackup(JSON.stringify(bad)), /skadad/);
});

test('femmor per match: äldre matcher använder truppens, matchfil kopplar om spelarna', () => {
  const s = Core.emptyState(), other = Core.emptyState();
  const ids = ['A', 'B', 'C'].map((name) => Core.addPlayer(s, { name }).id);
  const own = ['A', 'B', 'C'].map((name) => Core.addPlayer(other, { name }).id);
  Core.addLine(s, { name: 'Ettan', playerIds: ids });
  const m = Core.createMatch(s, { opponent: 'X', rosterIds: ids });
  const r = Core.importMatch(other, Core.readBackup(Core.createMatchFile(s, m)).state);
  assert.deepEqual(r.match.lines[0].playerIds, own);
  delete m.lines;
  assert.equal(Core.rosterGroups(s, m)[0].name, 'Ettan');
});

test('glömt byta period: pausen föreslås, allt efter flyttas och flytten går att ångra', () => {
  const { s, m } = periodSetup();
  const ids = m.events.map((e) => e.id);
  const found = Core.suggestPeriodStart(m, 1);
  assert.equal(found.event.id, ids[2]);
  assert.equal(found.gap, 12);
  const before = JSON.stringify(m);

  const move = Core.moveToNextPeriod(m, ids[2]);
  assert.deepEqual(m.events.map((e) => e.period), [1, 1, 2, 2, 1]);   /* den sista är tillagd i efterhand */
  assert.equal(m.period, 2);
  const sum = Core.matchSummary(s, m);
  assert.equal(sum.shotsFor.perPeriod[1], 3);
  assert.equal(sum.goalsAgainst.perPeriod[2], 1);
  assert.equal(sum.shotsFor.total + sum.shotsAgainst.total, 5);

  Core.undoPeriodMove(m, move);
  assert.equal(JSON.stringify(m), before);
});

test('glömt byta period: perioden behålls om den redan är bytt eller matchen är slut', () => {
  const a = periodSetup().m;
  a.period = 2;
  const later = { id: 'senare', type: 'shot', team: 'for', onTarget: true, period: 2, at: 1 };
  a.events.push(later);
  const move = Core.moveToNextPeriod(a, a.events[2].id);
  assert.equal(a.period, 2);
  Core.undoPeriodMove(a, move);
  assert.equal(later.period, 2);
  assert.equal(a.period, 2);

  const b = periodSetup().m;
  b.finished = true;
  Core.moveToNextPeriod(b, b.events[2].id);
  assert.equal(b.period, 1);
  b.events[3].period = 4;
  assert.throws(() => Core.moveToNextPeriod(b, b.events[3].id), /förlängningen/);
  assert.throws(() => Core.moveToNextPeriod(b, 'finnsinte'), /finns inte/);
});

test('glömt byta period: utan klockslag eller långt uppehåll föreslås inget', () => {
  const { m } = periodSetup();
  m.events.forEach((e, i) => { e.at = i * 60000; });
  assert.equal(Core.suggestPeriodStart(m, 1), null);
  m.events.forEach((e) => { delete e.at; });
  assert.equal(Core.suggestPeriodStart(m, 1), null);
  assert.equal(Core.periodEvents(m, 1).length, 4);
});

test('spelarsida: match för match, senaste först, samma summa som säsongen', () => {
  const s = Core.emptyState();
  const ids = ['A', 'B', 'C', 'D'].map((name) => Core.addPlayer(s, { name }).id);
  const add = (date, extra, goals, roster) => {
    const m = Core.createMatch(s, Object.assign({ opponent: date, date, rosterIds: roster || ids }, extra));
    for (const team of goals) Core.addEvent(s, m, { type: 'goal', team, strength: 'lika', onIce: (roster || ids).slice(0, 3) });
    m.finished = true;
    return m;
  };
  add('2026-12-10', {}, ['for', 'for', 'against']);
  add('2026-12-01', { type: 'cup' }, ['against']);
  add('2026-12-05', {}, ['for'], ids.slice(1));              /* A var inte med */
  add('2026-12-06', { type: 'traning' }, ['for']);           /* matchtypen är inte vald */
  add('2026-12-07', { track: 'skott' }, ['for']);            /* plus/minus fördes inte */
  const a = Core.playerSeason(s, ids[0]);
  assert.deepEqual(a.matches.map((x) => [x.date, x.plus, x.minus, x.net]), [['2026-12-10', 2, 1, 1], ['2026-12-01', 0, 1, -1]]);
  assert.deepEqual(a.total, { games: 2, plus: 2, minus: 2, net: 0 });
  assert.equal(a.playerMatches, 3);
  for (const id of ids) {
    const x = Core.playerSeason(s, id);
    assert.equal(x.matches.reduce((n, m) => n + m.net, 0), Core.selectedSeason(s).players[id].net);
    assert.equal(x.matches.length, x.total.games);
  }
  assert.equal(Core.playerSeason(s, 'finnsinte').total, null);
});

test('6 mot 5 och 5 mot 6 ger plus/minus och räknas som egna spelformer', () => {
  const s = Core.emptyState();
  const ids = ['A', 'B', 'C', 'D', 'E', 'F'].map((name) => Core.addPlayer(s, { name }).id);
  const m = Core.createMatch(s, { opponent: 'X', rosterIds: ids });
  const goal = (team, strength, onIce) => Core.addEvent(s, m, { type: 'goal', team, strength, onIce });
  goal('for', 'lika', ids.slice(0, 5));
  goal('for', '6mot5', ids);
  goal('against', '6mot5', ids);
  goal('for', '5mot6', ids.slice(0, 5));
  const later = goal('against', '5mot6', null);
  let r = Core.matchSummary(s, m);
  assert.deepEqual(r.plusMinus[ids[0]], { plus: 3, minus: 1, net: 2 });
  assert.deepEqual(r.plusMinus[ids[5]], { plus: 1, minus: 1, net: 0 });
  assert.deepEqual(r.strengthGoals['6mot5'], { for: 1, against: 1 });
  assert.deepEqual(r.strengthGoals['5mot6'], { for: 1, against: 1 });
  assert.deepEqual(Core.goalsMissingPlayers(m), [later]);
  assert.deepEqual(Core.suggestOnIce(m), ids.slice(0, 5));   /* inte de sex från 6 mot 5 */
  assert.match(Core.matchText(s, m), /6 mot 5/);
  assert.throws(() => goal('for', '6mot5', ids.slice(0, 2)), /Välj 3–6/);
  Core.updateEvent(s, m, later.id, { strength: 'pp' });
  assert.equal(Core.goalsMissingPlayers(m).length, 0);
  assert.deepEqual(Core.readBackup(Core.createBackup(s)).state, s);
  m.finished = true;
  r = Core.selectedSeason(s);
  assert.deepEqual(r.strengthGoals['6mot5'], { for: 1, against: 1 });
});

test('säkerhetskopia från förra versionen går att läsa in', () => {
  const s = Core.emptyState();
  Core.addPlayer(s, { name: 'A' });
  const old = JSON.parse(Core.createBackup(s));
  old.data.schema = 1;
  assert.deepEqual(Core.readBackup(JSON.stringify(old)).state, s);
});

test('hemma och borta: säsongen delas upp, delas och ändras', () => {
  const s = Core.emptyState();
  const ids = ['A', 'B', 'C'].map((name) => Core.addPlayer(s, { name }).id);
  const add = (venue, goals, extra) => {
    const m = Core.createMatch(s, Object.assign({ opponent: 'X', date: '2026-12-01', rosterIds: ids, venue }, extra));
    for (const team of goals) Core.addEvent(s, m, { type: 'goal', team, strength: 'pp' });
    m.finished = true;
    return m;
  };
  add('hemma', ['for', 'for', 'against']);
  add('hemma', ['for', 'against']);
  const away = add('borta', ['against']);
  add('neutral', ['for'], { type: 'traning' });   /* matchtypen är inte vald */
  const old = add(undefined, ['for']);
  assert.equal(old.venue, null);
  const r = Core.selectedSeason(s);
  assert.deepEqual(r.perVenue.hemma, { matches: 2, wins: 1, draws: 1, losses: 0, goalsFor: 3, goalsAgainst: 2 });
  assert.deepEqual(r.perVenue.borta, { matches: 1, wins: 0, draws: 0, losses: 1, goalsFor: 0, goalsAgainst: 1 });
  assert.equal(r.perVenue.neutral.matches, 0);
  assert.equal(r.perVenue.okand.matches, 1);
  assert.equal(Object.values(r.perVenue).reduce((n, x) => n + x.matches, 0), r.matches.length);

  assert.match(Core.matchText(s, away), /2026-12-01, serie, borta/);
  assert.match(Core.matchText(s, old), /2026-12-01, serie\n/);
  assert.match(Core.seasonText(s), /Borta: vinster 0, oavgjorda 0, förluster 1, mål 0–1/);
  assert.doesNotMatch(Core.seasonText(s), /Neutral/);
  assert.ok(Core.seasonCsv(s).includes(';X;Serie;Borta;0;1;'));

  Core.updateMatch(s, away, { opponent: 'Y' });
  assert.equal(away.venue, 'borta');
  Core.updateMatch(s, old, { venue: 'neutral' });
  assert.equal(Core.selectedSeason(s).perVenue.neutral.matches, 1);
  assert.throws(() => Core.updateMatch(s, old, { venue: 'månen' }), /plats/);
  assert.deepEqual(Core.readBackup(Core.createBackup(s)).state, s);
});

test('hemma och borta: äldre och trasiga värden blir ej angivet, matchfil utan plats behåller vår', () => {
  const s = Core.emptyState();
  const ids = ['A', 'B', 'C'].map((name) => Core.addPlayer(s, { name }).id);
  const m = Core.createMatch(s, { opponent: 'X', rosterIds: ids, venue: 'borta' });
  const file = JSON.parse(Core.createMatchFile(s, m));
  delete file.data.matches[0].venue;
  const incoming = Core.readBackup(JSON.stringify(file)).state;
  assert.equal(incoming.matches[0].venue, null);
  assert.equal(Core.importMatch(s, incoming).match.venue, 'borta');
  assert.equal(Core.importMatch(Core.emptyState(), incoming).match.venue, null);
  file.data.matches[0].venue = '<b>';
  assert.equal(Core.readBackup(JSON.stringify(file)).state.matches[0].venue, null);
});

test('plus/minus-tabellen går att sortera åt båda hållen, netto avgör vid lika', () => {
  const s = Core.emptyState();
  const [a, b, c] = ['A', 'B', 'C'].map((name, i) => Core.addPlayer(s, { name, number: i + 1 }).id);
  const pm = { [a]: { games: 2, plus: 3, minus: 3, net: 0 }, [b]: { games: 1, plus: 3, minus: 1, net: 2 }, [c]: { games: 3, plus: 0, minus: 2, net: -2 } };
  const order = (...args) => Core.plusMinusOrder(s, pm, ...args).map((p) => p.name).join('');
  assert.equal(order(), 'BAC');
  assert.equal(order('net', true), 'CAB');
  assert.equal(order('plus'), 'BAC');
  assert.equal(order('plus', true), 'CBA');
  assert.equal(order('minus'), 'ACB');
  assert.equal(order('games'), 'CAB');
  assert.equal(order('player'), 'ABC');
  assert.equal(order('player', true), 'CBA');
});

/* Tre utespelare och två målvakter. */
function keeperSetup(goalies = ['M1', 'M2'], start) {
  const s = Core.emptyState();
  const out = ['A', 'B', 'C'].map((name) => Core.addPlayer(s, { name }).id);
  const mv = goalies.map((name) => Core.addPlayer(s, { name, role: 'mv' }).id);
  const m = Core.createMatch(s, { opponent: 'X', rosterIds: out.concat(mv), keeperId: start === undefined ? undefined : mv[start] });
  const shot = (extra) => Core.addEvent(s, m, Object.assign({ type: 'shot', team: 'against', onTarget: true }, extra));
  const goal = (strength = 'pp', extra) => Core.addEvent(s, m, Object.assign({ type: 'goal', team: 'against', strength, onIce: strength === 'pp' ? undefined : out }, extra));
  const stats = () => Core.matchSummary(s, m).keepers;
  return { s, m, out, mv, shot, goal, stats };
}

test('målvakt: en målvakt räknas automatiskt, även i äldre matcher, miss och tom kasse räknas inte', () => {
  const { s, m, mv, shot, goal, stats } = keeperSetup(['M1']);
  shot(); shot(); shot(); shot({ onTarget: false }); shot({ team: 'for' });
  goal(); goal('6mot5');
  assert.deepEqual(stats(), { players: { [mv[0]]: { shots: 4, goals: 1, saves: 3 } }, missing: 0 });
  assert.equal(Core.savePercent(1, 4), 75);
  m.events.forEach((e) => { delete e.keeperId; });   /* så ser en match från förra versionen ut */
  m.keeperId = null;
  assert.deepEqual(stats().players[mv[0]], { shots: 4, goals: 1, saves: 3 });
  m.track = 'plusminus';
  assert.deepEqual(stats(), { players: {}, missing: 0 });
  assert.equal(Core.matchKeepers(s, m.rosterIds).length, 1);
});

test('målvakt: byte under match, glömt byte och hela matchen', () => {
  const { s, m, mv: [a, b], shot, goal, stats } = keeperSetup(undefined, 0);
  shot(); const second = shot(); goal();
  Core.setKeeper(s, m, b, 'now');
  shot();
  assert.deepEqual(stats().players, { [a]: { shots: 3, goals: 1, saves: 2 }, [b]: { shots: 1, goals: 0, saves: 1 } });
  Core.setKeeper(s, m, b, second.id);
  assert.deepEqual(stats().players, { [a]: { shots: 1, goals: 0, saves: 1 }, [b]: { shots: 3, goals: 1, saves: 2 } });
  Core.setKeeper(s, m, a, 'start');
  assert.deepEqual(stats().players, { [a]: { shots: 4, goals: 1, saves: 3 } });
  assert.throws(() => Core.setKeeper(s, m, m.rosterIds[0], 'now'), /målvakt/);
  assert.throws(() => Core.setKeeper(s, m, a, 'finnsinte'), /finns inte/);
  assert.throws(() => Core.createMatch(s, { opponent: 'Y', rosterIds: m.rosterIds.slice(0, 4), keeperId: b }), /målvakt/);
});

test('målvakt: tillagt i efterhand hamnar på den som stod i perioden, ändrat lag följer med', () => {
  const { s, m, mv: [a, b], shot, goal } = keeperSetup(undefined, 0);
  shot(); m.period = 2;
  Core.setKeeper(s, m, b, 'now');
  shot();
  assert.equal(shot({ period: 1, added: true }).keeperId, a);
  assert.equal(shot({ period: 3, added: true }).keeperId, b);
  const g = goal();
  Core.updateEvent(s, m, g.id, { team: 'for' });
  assert.ok(!('keeperId' in g));
  Core.updateEvent(s, m, g.id, { team: 'against', period: 1 });
  assert.equal(g.keeperId, a);
});

test('målvakt: två målvakter utan val räknas som saknade tills någon väljs', () => {
  const { s, m, mv, shot, stats } = keeperSetup();
  shot(); shot(); m.finished = true;
  assert.deepEqual(stats(), { players: {}, missing: 2 });
  assert.equal(Core.selectedSeason(s).missingKeeper, 1);
  Core.setKeeper(s, m, mv[1], 'start');
  assert.deepEqual(stats(), { players: { [mv[1]]: { shots: 2, goals: 0, saves: 2 } }, missing: 0 });
  assert.equal(Core.selectedSeason(s).missingKeeper, 0);
});

test('målvakt: ändrad matchtrupp', () => {
  const { s, m, out, mv: [a, b], shot, stats } = keeperSetup(undefined, 0);
  shot();
  Core.updateMatch(s, m, { rosterIds: out.concat(b) });   /* a var inte med: skotten var b:s */
  assert.deepEqual(stats().players, { [b]: { shots: 1, goals: 0, saves: 1 } });
  m.events.forEach((e) => { delete e.keeperId; });
  Core.updateMatch(s, m, { rosterIds: out.concat(a, b) });   /* b får sällskap men behåller skottet */
  assert.deepEqual(stats(), { players: { [b]: { shots: 1, goals: 0, saves: 1 } }, missing: 0 });
  Core.updateMatch(s, m, { rosterIds: out });
  assert.equal(m.keeperId, null);
  assert.equal(stats().missing, 1);
  assert.deepEqual(Core.readBackup(Core.createBackup(s)).state, s);
});

test('målvakt: säsong, spelarsida, text och Excel', () => {
  const { s, m, mv: [a, b], shot, goal } = keeperSetup(undefined, 0);
  shot(); shot(); shot(); goal();
  Core.setKeeper(s, m, b, 'now'); shot();
  m.finished = true;
  const m2 = Core.createMatch(s, { opponent: 'Y', rosterIds: m.rosterIds, keeperId: a });
  Core.addEvent(s, m2, { type: 'shot', team: 'against', onTarget: true });
  m2.finished = true;
  const r = Core.selectedSeason(s);
  assert.deepEqual(r.keepers, { [a]: { games: 2, shots: 5, goals: 1, saves: 4 }, [b]: { games: 1, shots: 1, goals: 0, saves: 1 } });
  const page = Core.playerSeason(s, a);
  assert.equal(page.total, null);
  assert.deepEqual(page.keeper.total, r.keepers[a]);
  assert.deepEqual(page.keeper.matches.map((x) => [x.shots, x.goals]).sort(), [[1, 0], [4, 1]]);
  assert.match(Core.matchText(s, m), /Målvakter\nM1: 75 % \(3 räddningar, 1 insläppt\)\nM2: 100 % \(1 räddning, 0 insläppta\)/);
  assert.match(Core.seasonText(s), /M1: 80 % \(4 räddningar, 1 insläppt, 2 matcher\)/);
  assert.ok(Core.seasonCsv(s).includes(';M1;2;5;4;1;80\r\n'));
});

test('målvakt: kopia och matchfil', () => {
  const { s, m, mv: [a, b], shot } = keeperSetup(undefined, 0);
  shot(); Core.setKeeper(s, m, b, 'now'); shot();
  assert.deepEqual(Core.readBackup(Core.createBackup(s)).state, s);
  const incoming = () => Core.readBackup(Core.createMatchFile(s, m)).state;
  /* annan telefon: samma namn men andra id:n */
  const other = Core.emptyState();
  for (const name of ['A', 'B', 'C']) Core.addPlayer(other, { name });
  const [oa, ob] = ['M1', 'M2'].map((name) => Core.addPlayer(other, { name, role: 'mv' }).id);
  const got = Core.importMatch(other, incoming()).match;
  assert.deepEqual(got.events.map((e) => e.keeperId), [oa, ob]);
  assert.equal(got.keeperId, ob);
  /* filen saknar målvakter: våra val behålls */
  const bare = incoming();
  bare.matches[0].keeperId = null;
  bare.matches[0].events.forEach((e) => { delete e.keeperId; });
  const kept = Core.importMatch(s, bare).match;
  assert.deepEqual(kept.events.map((e) => e.keeperId), [a, b]);
  assert.equal(kept.keeperId, b);
  const bad = JSON.parse(Core.createBackup(s));
  bad.data.matches[0].events[0].keeperId = 'finnsinte';
  assert.throws(() => Core.readBackup(JSON.stringify(bad)), /skadad/);
});

/* Utan rätt version kan telefonen blanda ny index.html med gammal, cachad core.js. */
test('index.html och sw.js är märkta med rätt version', () => {
  const fs = require('fs'), path = require('path');
  const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8').replace(/\r\n/g, '\n');
  const v = require('crypto').createHash('sha256').update(read('core.js')).digest('hex').slice(0, 8);
  assert.ok(read('index.html').includes('src="core.js?v=' + v + '"'), 'kör node bump.js');
  const i = require('crypto').createHash('sha256').update(read('index.html')).digest('hex').slice(0, 8);
  assert.ok(read('sw.js').includes("INDEX_HASH = '" + i + "'"), 'kör node bump.js');
});

console.log('\n' + passed + ' godkända, ' + failed + ' misslyckade');
process.exit(failed ? 1 : 0);
