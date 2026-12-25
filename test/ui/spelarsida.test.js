/* Spelarsidan: öppnas från säsongen, bakåt går ett steg i taget, och man hamnar på samma ställe i säsongen. */
'use strict';
const assert = require('node:assert/strict');
const { helpers } = require('./hjalp');

module.exports = async ({ open, shot, Core }) => {
  const s = Core.emptyState();
  const ids = ['Anna Svensson', 'Bea Lind', 'Cia Berg', 'Dina Ek', 'Ella Ros', 'Fia Holm', 'Gun Alm', 'Maximiliana Hammarström-Lund']
    .map((name, i) => Core.addPlayer(s, { name, number: i + 2 }).id);
  ['IBK Test', 'Västerås Innebandyförening', 'Storvreta', 'Pixbo'].forEach((opponent, k) => {
    const m = Core.createMatch(s, { opponent, date: '2026-12-0' + (k + 1), type: k === 1 ? 'cup' : 'serie', rosterIds: k === 2 ? ids.slice(1) : ids });
    for (let i = 0; i < 5; i++) {
      Core.addEvent(s, m, { type: 'goal', team: (i + k) % 3 ? 'for' : 'against', strength: 'lika', onIce: k === 3 && i === 4 ? null : m.rosterIds.slice(i % 3, i % 3 + 5) });
    }
    m.finished = true;
  });

  const p = await open(s);
  const view = () => p.evaluate(() => [tab, playerId, !!reportId]);
  const until = (f) => p.waitForFunction(f, { timeout: 5000 });

  await p.click('[data-tab=sasong]');
  await p.$eval('[data-value="' + ids[0] + '"][data-match=player]', (e) => e.scrollIntoView({ block: 'center' }));
  const y = await p.evaluate(() => scrollY);
  assert.ok(y > 100);
  await shot(p, 'spelarsida-sasong');
  await (await p.$('tr:has([data-value="' + ids[0] + '"]) td.net')).click();   /* var som helst på raden */
  assert.deepEqual(await view(), ['sasong', ids[0], false]);
  assert.equal((await p.$$('.pm tbody tr')).length, 3);   /* Anna var inte med i en match */
  await helpers.fitsWidth(p);
  await shot(p, 'spelarsida');
  await p.reload();
  assert.deepEqual(await view(), ['sasong', ids[0], false]);

  /* Telefonens bakåtknapp: match → spelare → säsong → Match */
  await p.click('[data-match=open]');
  assert.deepEqual(await view(), ['sasong', ids[0], true]);
  await until(() => history.state && history.state.depth === 4);
  await p.evaluate(() => history.back()); await until(() => !reportId);
  assert.deepEqual(await view(), ['sasong', ids[0], false]);
  await p.evaluate(() => history.back()); await until(() => !playerId);
  assert.deepEqual(await view(), ['sasong', null, false]);
  await p.evaluate(() => history.back()); await until(() => tab === 'match');

  /* Knappen på sidan tar en tillbaka till samma plats i säsongen */
  await p.click('[data-tab=sasong]');
  await p.evaluate((y) => scrollTo(0, y), y);
  await p.click('[data-value="' + ids[0] + '"][data-match=player]');
  await p.click('[data-match=open]'); await p.click('[data-match=close]');
  assert.deepEqual(await view(), ['sasong', ids[0], false]);
  await p.click('[data-match=closeplayer]');
  assert.deepEqual(await view(), ['sasong', null, false]);
  assert.ok(Math.abs(await p.evaluate(() => scrollY) - y) < 3);
};
