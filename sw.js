"use strict";
/* Spirix Plattegrond · werken zonder internet (op locatie, in een kelder of een hal zonder bereik)
   Eerst het netwerk, dan de bewaarde kopie: met verbinding krijg je altijd de nieuwste versie van de app (en die wordt
   bewaard); zonder verbinding de laatst bewaarde. De projecten zelf staan al in de browser (IndexedDB), niet hier.
   Alleen de app zelf (html, css, js, lettertypen, iconen) van deze website; niets van andere websites, geen projectgegevens. */
const KAST = 'spirix-plattegrond-app-v1';
const KERN = ['./', 'index.html', 'bewerken.html', 'spirix-basis.css', 'manifest.json', 'css/start.css', 'css/editor.css', 'css/blad.css',
  'js/opslag.js', 'js/offline.js', 'js/herkennen.js', 'js/dxf.js', 'js/inlezen.js', 'js/start.js', 'js/laden.js', 'js/editor.js', 'js/blad.js', 'js/navigatie.js',
  'js/status.js', 'js/plancheck.js', 'js/routevoorstel.js', 'js/wijzigingen.js', 'js/werkruimte.js', 'js/rondgang.js',
  'fonts/nunito-latin-wght-normal.woff2', 'fonts/nunito-latin-ext-wght-normal.woff2', 'icons/icon.svg', 'icons/spirix-beeldmerk-64.png'];
self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(KAST).then(k => Promise.all(KERN.map(u => fetch(u, {cache: 'no-cache'}).then(r => r.ok ? k.put(u, r) : null).catch(() => null)))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('spirix-plattegrond-app-') && k !== KAST).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', ev => {
  const r = ev.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  const pagina = r.mode === 'navigate';
  ev.respondWith(fetch(r).then(antw => {
    if (antw.ok && antw.type === 'basic'){ const kopie = antw.clone(); caches.open(KAST).then(k => k.put(pagina ? u.pathname : r, kopie)).catch(() => {}); }
    return antw;
  }).catch(() => caches.open(KAST).then(k => k.match(pagina ? u.pathname : r, {ignoreSearch: true}).then(m => m || (pagina ? k.match(u.pathname.endsWith('/') ? u.pathname + 'index.html' : u.pathname, {ignoreSearch: true}) : null)))
    .then(m => m || Response.error())));
});
