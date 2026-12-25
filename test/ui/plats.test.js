/* Hemma och borta: tabellen i säsongen, plats i efterhand för äldre matcher, Hemma förvalt för nya. */
'use strict';
const assert = require('node:assert/strict');
const { helpers } = require('./hjalp');

module.exports = async ({ open, shot, Core }) => {
  const s = Core.emptyState();
  const ids = Array.from({ length: 6 }, (_, i) => Core.addPlayer(s, { name: 'Spelare ' + (i + 1), number: i + 2 }).id);
  [['hemma', 4, 1], ['borta', 1, 3], ['hemma', 2, 2], [undefined, 3, 2]].forEach(([venue, a, b], k) => {
    const m = Core.createMatch(s, { opponent: 'Lag ' + (k + 1), date: '2026-12-0' + (k + 1), rosterIds: ids, venue });
    for (let i = 0; i < a + b; i++) Core.addEvent(s, m, { type: 'goal', team: i < a ? 'for' : 'against', strength: 'lika', onIce: ids.slice(0, 5) });
    if (!venue) delete m.venue;   /* som en match från innan valet fanns */
    m.finished = true;
  });

  const p = await open(s);
  const picked = () => p.$$eval('#mVenue [aria-pressed=true]', (x) => x.map((e) => e.dataset.venue));
  const table = () => p.evaluate(() => [...document.querySelectorAll('section')].find((x) => x.textContent.startsWith('Hemma och borta')).innerText);

  await p.click('[data-tab=sasong]');
  assert.match(await table(), /Ej angivet/);
  assert.doesNotMatch(await table(), /Neutral/);
  await helpers.fitsWidth(p);
  await shot(p, 'plats-sasong');

  /* Äldre match: inget är förvalt, platsen fylls i */
  await helpers.tap(p, '[data-match=open][data-value="' + s.matches[3].id + '"]');
  assert.match(await p.$eval('.report-date', (e) => e.textContent), /Plats ej angiven/);
  await p.click('[data-match=edit]');
  assert.deepEqual(await picked(), []);
  await p.click('[data-venue=neutral]'); await p.click('#mSave');
  assert.match(await p.$eval('.report-date', (e) => e.textContent), /Neutral/);
  await p.click('[data-match=close]');
  assert.match(await table(), /Neutral/);
  assert.doesNotMatch(await table(), /Ej angivet/);

  /* Ny match: Hemma är förvalt */
  await p.click('[data-tab=match]'); await p.click('[data-match=new]');
  assert.deepEqual(await picked(), ['hemma']);
  await p.click('[data-venue=borta]'); await p.type('#mOpponent', 'IBK Test');
  await shot(p, 'plats-ny-match');
  await p.click('#mSave');
  assert.equal(await p.evaluate(() => Core.activeMatch(state).venue), 'borta');
};
