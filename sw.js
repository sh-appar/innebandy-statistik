/* Service worker: sparar appen i telefonen så att den öppnas utan internet.
 * INDEX_HASH sätts av "node bump.js" före varje publicering. När den ändras hämtar
 * telefonen den nya versionen i bakgrunden, och appen visar knappen "Uppdatera". */
'use strict';

const INDEX_HASH = 'cbd483bb';
const CACHE = 'innebandy-' + INDEX_HASH;
const OTHER_FILES = ['manifest.webmanifest', 'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

async function hashOf(text) {
  const bytes = new TextEncoder().encode(text.replace(/\r\n/g, '\n'));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 8);
}

/* Hämtar förbi webbläsarens cache och kontrollerar att det är rätt version.
 * Är den fel avbryts installationen, och telefonen försöker igen senare. */
async function fetchChecked(url, hash) {
  const res = await fetch(url, { cache: 'reload' });
  if (!res.ok) throw new Error('Kunde inte hämta ' + url);
  if (hash && (await hashOf(await res.clone().text())) !== hash) throw new Error('Fel version av ' + url);
  return res;
}

async function install() {
  const index = await fetchChecked('./', INDEX_HASH);
  const coreHash = (await index.clone().text()).match(/core\.js\?v=(\w+)/)[1];
  const coreUrl = 'core.js?v=' + coreHash;
  const core = await fetchChecked(coreUrl, coreHash);
  const others = await Promise.all(OTHER_FILES.map((url) => fetchChecked(url)));
  const cache = await caches.open(CACHE);
  await Promise.all([cache.put('./', index), cache.put(coreUrl, core)].concat(OTHER_FILES.map((url, i) => cache.put(url, others[i]))));
}

self.addEventListener('install', (e) => e.waitUntil(install()));

/* Andra appar på samma adress har egna cachar, rör bara våra. */
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('innebandy-') && k !== CACHE).map((k) => caches.delete(k))))
));

/* Den nya versionen tar över först när användaren trycker på "Uppdatera". */
self.addEventListener('message', (e) => { if (e.data === 'uppdatera') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(CACHE).then((c) => c.match(key)).then((hit) => hit || fetch(e.request)));
});
