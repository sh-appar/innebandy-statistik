/* Kör "node bump.js" före varje publicering. Märker index.html med rätt version av core.js
 * och sw.js med rätt version av index.html, så att telefonerna hämtar den nya versionen. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');

const read = (f) => fs.readFileSync(path.join(__dirname, f), 'utf8');
const hash = (text) => crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex').slice(0, 8);
function mark(file, pattern, text) {
  const before = read(file);
  if (!pattern.test(before)) throw new Error('Hittar inte versionen i ' + file);
  const after = before.replace(pattern, text);
  if (after !== before) fs.writeFileSync(path.join(__dirname, file), after);
}

mark('index.html', /core\.js\?v=\w+/, 'core.js?v=' + hash(read('core.js')));
mark('sw.js', /INDEX_HASH = '\w+'/, "INDEX_HASH = '" + hash(read('index.html')) + "'");
console.log('Version ' + hash(read('index.html')));
