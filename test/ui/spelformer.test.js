/* 6 mot 5 och 5 mot 6: räknaren visar "av 6", PP gömmer spelarvalet, och spelformerna syns i rapporten. */
'use strict';
const assert = require('node:assert/strict');
const { helpers } = require('./hjalp');

module.exports = async ({ open, shot, Core }) => {
  const s = Core.emptyState();
  const ids = Array.from({ length: 17 }, (_, i) => Core.addPlayer(s, { name: 'Spelare ' + (i + 1), number: i + 2 }).id);
  const m = Core.createMatch(s, { opponent: 'IBK Test', rosterIds: ids });
  Core.setMatchLines(s, m, [0, 1, 2].map((k) => ({ id: 'l' + k, name: 'Femma ' + (k + 1), playerIds: ids.slice(k * 5, k * 5 + 5) })));

  const p = await open(s);
  const count = () => p.$eval('#gCount', (e) => e.textContent);

  await p.click('[data-match=goal][data-value=for]');
  await p.click('[data-line=l0]');
  assert.equal(await count(), '5 inne');
  await p.click('[data-strength="6mot5"]');
  assert.equal(await count(), '5 av 6 inne');
  await p.click('[data-ice="' + ids[6] + '"]');
  assert.equal(await count(), '6 av 6 inne');
  await shot(p, 'spelformer-mal');
  await p.click('#formGoal [type=submit]');

  await p.click('[data-match=goal][data-value=against]');
  await p.click('[data-strength=pp]');
  assert.equal(await count(), '');
  assert.equal(await p.$eval('#gLater', (e) => e.hidden), true);
  await p.click('[data-strength="5mot6"]');
  await p.click('#gLater');
  assert.deepEqual(await p.evaluate(() => state.matches[0].events.map((e) => [e.team, e.strength, (e.onIce || []).length])),
    [['for', '6mot5', 6], ['against', '5mot6', 0]]);
  assert.ok(await p.$('.missing'));

  await p.click('[data-match=report]');
  await helpers.fitsWidth(p);
  await p.evaluate(() => document.querySelector('.totals').scrollIntoView({ block: 'center' }));
  await shot(p, 'spelformer-rapport');
};
