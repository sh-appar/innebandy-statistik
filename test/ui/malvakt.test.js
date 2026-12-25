/* Målvakter: välja vem som börjar, byta under match, glömt byte och val i efterhand för en äldre match. */
'use strict';
const assert = require('node:assert/strict');
const { helpers } = require('./hjalp');

module.exports = async ({ open, shot, Core }) => {
  const s = Core.emptyState();
  const ids = Array.from({ length: 6 }, (_, i) => Core.addPlayer(s, { name: 'Spelare ' + (i + 1), number: i + 2 }).id);
  const mv = [['Maja Nord', 1], ['Fia Holmström-Berg', 30]].map(([name, number]) => Core.addPlayer(s, { name, number, role: 'mv' }).id);
  /* En äldre match med två målvakter där ingen är vald */
  const old = Core.createMatch(s, { opponent: 'Pixbo', date: '2026-12-01', rosterIds: ids.concat(mv), venue: 'hemma' });
  const t0 = new Date(2026, 11, 1, 18, 0).getTime();
  for (let i = 0; i < 12; i++) {
    const e = i % 5 === 4 ? Core.addEvent(s, old, { type: 'goal', team: 'against', strength: 'lika', onIce: ids.slice(0, 5) })
      : Core.addEvent(s, old, { type: 'shot', team: 'against', onTarget: i % 6 !== 3 });
    e.at = t0 + i * 60000;
  }
  old.finished = true;
  delete old.keeperId;

  const p = await open(s);
  const { tap, text } = { tap: (q) => helpers.tap(p, q), text: (q) => helpers.text(p, q) };
  const stats = (i) => p.evaluate((i) => Core.matchSummary(state, state.matches[i]).keepers, i);
  const toKeepers = () => p.evaluate(() => [...document.querySelectorAll('h2')].find((h) => h.textContent === 'Målvakter').scrollIntoView({ block: 'center' }));

  /* Ny match: vem som börjar måste väljas */
  await tap('[data-tab=match]');
  assert.match(await text('#view'), /Målvakt saknas/);
  await tap('[data-match=new]'); await p.type('#mOpponent', 'IBK Test');
  assert.equal(await p.$eval('#mKeeper', (e) => e.hidden), false);
  await tap('#mSave');
  assert.match(await text('#mError'), /börjar i mål/);
  await tap('#mTrack [data-track=plusminus]');   /* utan skott behövs ingen målvakt */
  assert.equal(await p.$eval('#mKeeper', (e) => e.hidden), true);
  await tap('#mTrack [data-track=allt]');
  await tap('#mKeeperPick [data-pick="' + mv[0] + '"]');
  await p.$eval('#mKeeper', (e) => e.scrollIntoView({ block: 'center' }));
  await shot(p, 'malvakt-ny-match');
  await tap('#mSave');
  assert.equal(await p.$eval('#dlgMatch', (d) => d.open), false);
  await tap('#xCancel');

  /* Byte under match. Knapparna för skott och mål ska sitta kvar på samma plats. */
  const y = () => p.$eval('.big.goal.for', (e) => e.getBoundingClientRect().top + scrollY);
  const before = await y();
  for (let i = 0; i < 4; i++) await tap('[data-match=on][data-value=against]');
  await tap('[data-match=keeper]');
  assert.equal(await p.$eval('#kPick [aria-pressed=true]', (e) => e.dataset.pick), mv[1]);
  assert.equal(await p.$eval('#kList [aria-pressed=true]', (e) => e.dataset.from), 'now');
  await tap('#kSave');
  assert.match(await text('[data-match=keeper]'), /I mål: 30\. Fia/);
  await tap('[data-match=on][data-value=against]');
  assert.equal(await y(), before);
  assert.deepEqual((await stats(1)).players, { [mv[0]]: { shots: 4, goals: 0, saves: 4 }, [mv[1]]: { shots: 1, goals: 0, saves: 1 } });
  await p.evaluate(() => scrollTo(0, 9999));
  await shot(p, 'malvakt-matchvy');

  /* Glömt byte: från tredje skottet */
  await tap('[data-match=keeper]');
  await tap('#kPick [data-pick="' + mv[1] + '"]');
  await tap('#kList button:nth-child(4)');
  await shot(p, 'malvakt-byte');
  await tap('#kSave');
  assert.deepEqual((await stats(1)).players, { [mv[0]]: { shots: 2, goals: 0, saves: 2 }, [mv[1]]: { shots: 3, goals: 0, saves: 3 } });

  /* Äldre match: välj målvakt i efterhand */
  await tap('[data-tab=sasong]');
  assert.match(await text('#view'), /1 match saknar målvakt/);
  await tap('[data-match=open]');
  assert.match(await text('.missing'), /saknar målvakt/);
  await tap('[data-match=keeper]');
  assert.equal(await p.$eval('#kSave', (e) => e.disabled), true);
  await tap('#kPick [data-pick="' + mv[0] + '"]'); await tap('#kSave');
  assert.equal((await stats(0)).missing, 0);
  await helpers.fitsWidth(p);
  await toKeepers();
  await shot(p, 'malvakt-rapport');

  await tap('[data-match=close]');
  assert.doesNotMatch(await text('#view'), /saknar målvakt/);
  await helpers.fitsWidth(p);
  await toKeepers();
  await shot(p, 'malvakt-sasong');
  await tap('.kp [data-match=player]');
  assert.match(await text('#view'), /I mål, match för match/);
  await helpers.fitsWidth(p);
  await shot(p, 'malvakt-spelarsida');
  await p.reload();
  assert.equal((await stats(0)).missing, 0);
};
