/* Sortera plus/minus-tabellen: åt båda hållen, sidan hoppar inte, och raden öppnar fortfarande spelaren. */
'use strict';
const assert = require('node:assert/strict');
const { helpers } = require('./hjalp');

module.exports = async ({ open, shot, Core }) => {
  const s = Core.emptyState();
  const ids = Array.from({ length: 8 }, (_, i) => Core.addPlayer(s, { name: 'Spelare ' + (i + 1), number: i + 2 }).id);
  [[4, 1], [1, 3], [2, 2], [3, 2]].forEach(([a, b], k) => {
    const m = Core.createMatch(s, { opponent: 'Lag ' + (k + 1), date: '2026-12-0' + (k + 1), rosterIds: ids.slice(0, 8 - k) });
    for (let i = 0; i < a + b; i++) {
      Core.addEvent(s, m, { type: 'goal', team: i < a ? 'for' : 'against', strength: 'lika', onIce: ids.slice(i % 2, i % 2 + 3 + k % 2) });
    }
    m.finished = true;
  });

  const p = await open(s);
  const T = '.pm:has(thead button)';
  const num = (n) => p.$$eval(T + ' tbody tr', (r, n) => r.map((x) => Number(x.children[n].textContent.replace('−', '-'))), n);
  const names = () => p.$$eval(T + ' tbody tr', (r) => r.map((x) => x.children[0].textContent));
  const tap = async (v) => (await p.$('[data-match=sort][data-value="' + v + '"]')).click();
  const desc = (x) => { assert.ok(x.length > 3); assert.deepEqual(x, [...x].sort((a, b) => b - a)); };
  const asc = (x) => assert.deepEqual(x, [...x].sort((a, b) => a - b));

  await p.click('[data-tab=sasong]');
  desc(await num(4));   /* +/− från början */
  await p.$eval(T, (e) => e.scrollIntoView({ block: 'center' }));
  const y = await p.evaluate(() => scrollY);
  await tap('season plus'); desc(await num(2));
  await tap('season plus'); asc(await num(2));
  await tap('season games'); desc(await num(1));
  await tap('season minus'); desc(await num(3));
  assert.equal(await p.evaluate(() => scrollY), y);   /* sidan hoppar inte */
  await helpers.fitsWidth(p);
  await shot(p, 'sortering-sasong');

  await (await p.$(T + ' tbody td')).click();   /* raden öppnar fortfarande spelaren */
  assert.ok(await p.evaluate(() => !!playerId));
  assert.equal((await p.$$('[data-match=sort]')).length, 0);
  await p.click('[data-match=closeplayer]');
  desc(await num(3));   /* sorteringen finns kvar */

  await helpers.tap(p, '[data-match=open]');
  desc(await num(3));   /* matchrapporten sorteras för sig, efter +/− */
  await tap('match player');
  const first = await names();
  await tap('match player');
  assert.deepEqual(await names(), first.reverse());
  await shot(p, 'sortering-rapport');
};
