/* Glömt byta period: pausen föreslås, flytten går att ångra, det tillagda i efterhand flyttas inte. */
'use strict';
const assert = require('node:assert/strict');

module.exports = async ({ open, shot, Core }) => {
  const s = Core.emptyState();
  const ids = ['Anna', 'Bea', 'Cia', 'Dina', 'Ella'].map((name, i) => Core.addPlayer(s, { name, number: i + 2 }).id);
  const m = Core.createMatch(s, { opponent: 'IBK Test', rosterIds: ids });
  const t0 = new Date(); t0.setHours(18, 2, 0, 0);
  for (let i = 0; i < 24; i++) {
    const e = i % 8 === 5 ? Core.addEvent(s, m, { type: 'goal', team: i % 2 ? 'for' : 'against', strength: 'lika', onIce: ids })
      : Core.addEvent(s, m, { type: 'shot', team: i % 3 ? 'for' : 'against', onTarget: i % 4 > 0 });
    e.at = +t0 + (i + (i >= 16 ? 12 : 0)) * 60000;   /* 12 minuters paus efter 16 registreringar */
  }

  const p = await open(s);
  const txt = (q) => p.$eval(q, (e) => e.textContent);
  const periods = () => p.evaluate(() => [1, 2].map((n) => state.matches[0].events.filter((e) => e.period === n).length).concat(state.matches[0].period));

  await shot(p, 'period-matchvy', { fullPage: true });
  await p.click('[data-match=move]');
  assert.equal(await txt('#vMove'), 'Flytta 8 till P2');
  await shot(p, 'period-dialog');
  await p.click('.mv.moves + .mv');
  assert.equal(await txt('#vMove'), 'Flytta 7 till P2');
  await p.click('#vMove');
  assert.deepEqual(await periods(), [17, 7, 2]);
  await p.click('#vCancel');   /* Ångra flytten */
  assert.deepEqual(await periods(), [24, 0, 1]);
  assert.equal(await txt('#vMove'), 'Flytta 8 till P2');
  await p.click('#vMove'); await p.click('#vMove');
  assert.deepEqual(await periods(), [16, 8, 2]);
  assert.equal(await p.$eval('#dlgMove', (d) => d.open), false);
  await p.reload();
  assert.deepEqual(await periods(), [16, 8, 2]);

  await p.click('[data-match=report]'); await p.click('[data-match=shots]');
  await p.click('#sRows [data-step="1"]'); await p.click('#sClose');
  assert.equal(await p.evaluate(() => state.matches[0].events.at(-1).added), true);
  await p.click('[data-match=move]'); await p.click('#vPeriod [data-period="3"]');
  assert.equal(await p.$eval('#vMove', (x) => x.disabled), true);
  await p.click('#vPeriod [data-period="2"]');
  assert.equal((await p.$$('.mv')).length, 8);   /* det tillagda skottet visas inte */
};
