/* Hjälp för webbläsartesterna: startar appen i Chrome i mobilstorlek, med påhittad data.
 * Används av kor.js, som kör alla filer som slutar på .test.js i den här mappen. */
'use strict';
const fs = require('fs'), path = require('path'), http = require('http');
const puppeteer = require('puppeteer-core');

const ROOT = path.join(__dirname, '..', '..');
const Core = require(path.join(ROOT, 'core.js'));
const BILDER = path.join(__dirname, 'bilder');

/* Den Chrome eller Edge som redan finns på datorn. CHROME_PATH går före om den är satt. */
function browserPath() {
  const env = process.env;
  const candidates = [
    env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Google/Chrome/Application/chrome.exe'),
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ];
  const found = candidates.find((p) => p && fs.existsSync(p));
  if (!found) throw new Error('Hittar ingen Chrome. Sätt CHROME_PATH till sökvägen.');
  return found;
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

/* En liten webbserver för projektmappen, så att appen körs som på riktigt. */
function startServer() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]).replace(/^\/$/, '/index.html'));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((ok) => server.listen(0, '127.0.0.1', () => ok(server)));
}

/* Startar webbläsaren och servern. Returnerar det som testerna får, plus close. */
async function start() {
  const server = await startServer();
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await puppeteer.launch({ executablePath: browserPath(), headless: true });
  const pages = [], contexts = [];

  /* Öppnar appen med state sparat i telefonen, i en egen tom profil så att tester inte ser
   * varandras data. Det sparas bara första gången, så att en omladdning (p.reload) behåller
   * det som testet har ändrat. */
  async function open(state) {
    const context = await browser.createBrowserContext();
    contexts.push(context);
    const p = await context.newPage();
    p.errs = [];
    p.on('pageerror', (e) => p.errs.push(e.message));
    await p.setViewport({ width: 360, height: 740, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    if (state) {
      await p.evaluateOnNewDocument((k, v) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, Core.STORAGE_KEY, JSON.stringify(state));
    }
    await p.goto(url);
    pages.push(p);
    return p;
  }

  /* Skärmbild till test/ui/bilder, för att titta på efteråt. Mappen sparas inte i git. */
  async function shot(p, name, opts) {
    fs.mkdirSync(BILDER, { recursive: true });
    await p.screenshot(Object.assign({ path: path.join(BILDER, name + '.png') }, opts));
  }

  /* Fel i sidans JavaScript gör att testet misslyckas, även om inget annat märktes. */
  async function finish() {
    const errs = pages.flatMap((p) => p.errs);
    pages.length = 0;
    for (const c of contexts.splice(0)) await c.close();
    if (errs.length) throw new Error('Fel i sidan: ' + errs.join(' | '));
  }

  async function close() {
    await browser.close();
    server.close();
  }

  return { open, shot, finish, close, Core };
}

/* Små hjälpare som flera tester använder. */
const helpers = {
  /* Klick via sidan, för knappar som kan ligga utanför skärmen. */
  tap: (p, q) => p.evaluate((q) => { const e = document.querySelector(q); if (!e) throw new Error('Saknas: ' + q); e.click(); }, q),
  text: (p, q) => p.$eval(q, (e) => e.innerText),
  /* Inget får sticka ut åt sidan på en smal telefon. */
  fitsWidth: async (p) => {
    const w = await p.evaluate(() => document.documentElement.scrollWidth);
    if (w > 360) throw new Error('Sidan är ' + w + ' px bred, högst 360 får plats.');
  },
};

module.exports = { start, helpers, Core, ROOT };
