/* Kör alla webbläsartester:  npm run test:ui
 * Bara några:  node test/ui/kor.js malvakt plats
 * Varje fil som slutar på .test.js exporterar en funktion som får { open, shot, Core }. */
'use strict';
const fs = require('fs'), path = require('path');
const { start } = require('./hjalp');

(async () => {
  const only = process.argv.slice(2);
  const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js'))
    .filter((f) => !only.length || only.some((o) => f.includes(o))).sort();
  if (!files.length) { console.log('Inga tester hittades.'); process.exit(1); }

  const app = await start();
  let failed = 0;
  try {
    for (const f of files) {
      const name = f.replace(/\.test\.js$/, '');
      try {
        await require(path.join(__dirname, f))(app);
        await app.finish();
        console.log('  ok   ' + name);
      } catch (e) {
        failed++;
        console.log('  FEL  ' + name + '\n       ' + String(e.message).split('\n').join('\n       '));
        await app.finish().catch(() => {});
      }
    }
  } finally {
    await app.close();
  }
  console.log('\n' + (files.length - failed) + ' godkända, ' + failed + ' misslyckade (webbläsare)');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e.message); process.exit(1); });
