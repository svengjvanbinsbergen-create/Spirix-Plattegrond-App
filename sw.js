"use strict";
/* Spirix Plattegrond · werken zonder internet (op locatie, in een kelder of een hal zonder bereik)
   - VERSIE is een vingerafdruk van alle kernbestanden (tools/sw_versie.py zet hem, ook bij elke publicatie). Verandert er één
     bestand, dan verandert sw.js, dus installeert de browser deze versie opnieuw.
   - Installeren haalt ALLE kernbestanden in één keer op, in een eigen kast voor deze versie. Lukt er één niet (of geeft de server
     een fout), dan blijft de vorige versie in gebruik: nooit een halve set. Bij activeren gaan de kasten van oudere versies weg.
   - Eerst het netwerk; komt er na 3 seconden niets, of geen verbinding, dan de bewaarde kopie van deze versie. Zo krijg je met
     verbinding de nieuwste bestanden, en zonder verbinding een complete set van één versie (de kast wordt nooit met losse nieuwe
     bestanden bijgewerkt). Wat niet tot de kern hoort (pdf.js), wordt los bewaard.
   - "/app" zonder slash, "/app/bewerken" zonder .html (Cloudflare Pages) en "?p=..." vinden ook hun bewaarde pagina.
   De projecten zelf staan al in de browser (IndexedDB), niet hier. Alleen bestanden van deze website. */
const VERSIE = '94e55600b85fcd6c';
const KAST = 'spirix-plattegrond-app-' + VERSIE, LOS = 'spirix-plattegrond-los';
const KERN = ['index.html', 'bewerken.html', 'spirix-basis.css', 'manifest.json', 'css/start.css', 'css/editor.css', 'css/blad.css',
  'js/opslag.js', 'js/offline.js', 'js/herkennen.js', 'js/dxf.js', 'js/inlezen.js', 'js/start.js', 'js/laden.js', 'js/editor.js', 'js/blad.js', 'js/navigatie.js',
  'js/status.js', 'js/plancheck.js', 'js/routevoorstel.js', 'js/wijzigingen.js', 'js/werkruimte.js', 'js/rondgang.js',
  'fonts/nunito-latin-wght-normal.woff2', 'fonts/nunito-latin-ext-wght-normal.woff2', 'icons/icon.svg', 'icons/spirix-beeldmerk-64.png'];
const WACHT = 3000;
const BASIS = new URL('./', self.location).pathname;   // de map van de app, bijv. "/" of "/app/"
const URL_VAN = rel => new URL(rel, self.location).href;

// een antwoord zonder "redirected" (een omgeleide pagina mag een navigatie niet beantwoorden)
async function schoon(r){ if (!r.redirected) return r; const b = await r.blob(); return new Response(b, {status: r.status, statusText: r.statusText, headers: r.headers}); }
self.addEventListener('install', ev => {
  ev.waitUntil((async () => {
    const k = await caches.open(KAST);
    await Promise.all(KERN.map(async rel => {
      const r = await fetch(new Request(URL_VAN(rel), {cache: 'reload'}));
      if (!r.ok) throw new Error(rel + ': ' + r.status);
      await k.put(URL_VAN(rel), await schoon(r));
    }));
    await self.skipWaiting();
  })().catch(async e => { await caches.delete(KAST); throw e; }));
});
self.addEventListener('activate', ev => {
  ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('spirix-plattegrond-app-') && k !== KAST).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// welk kernbestand hoort bij dit adres (zonder ?..., "/app" = "/app/" = index.html, "bewerken" = bewerken.html)
function kernVan(u){
  let p = u.pathname;
  if (p + '/' === BASIS) p = BASIS;
  if (!p.startsWith(BASIS)) return null;
  let rel = p.slice(BASIS.length);
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  if (!KERN.includes(rel) && KERN.includes(rel + '.html')) rel += '.html';
  return KERN.includes(rel) ? URL_VAN(rel) : null;
}
self.addEventListener('fetch', ev => {
  const r = ev.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  const kern = kernVan(u);
  if (!kern && !u.pathname.startsWith(BASIS)) return;
  ev.respondWith((async () => {
    const bewaard = kern ? caches.open(KAST).then(k => k.match(kern)) : caches.open(LOS).then(k => k.match(r, {ignoreSearch: true}));
    const net = fetch(r).then(async a => {
      // alleen goede antwoorden; een 500 tijdens een publicatie nooit (de kast van de kern wordt hier nooit bijgewerkt)
      if (!kern && a.ok && a.type === 'basic'){ const c = a.clone(); caches.open(LOS).then(k => k.put(r, c)).catch(() => {}); }
      // een fout van de server: de bewaarde kopie. Een doorverwijzing (bewerken.html -> bewerken) is geen fout: die volgt de browser.
      if (kern && !a.ok && a.type !== 'opaqueredirect'){ const b = await bewaard; if (b) return b; }
      return a;
    });
    // niet langer dan WACHT op het netwerk wachten als er een bewaarde kopie is
    const telaat = new Promise(res => setTimeout(() => res('telaat'), WACHT));
    try {
      const eerst = await Promise.race([net, telaat]);
      if (eerst !== 'telaat') return eerst;
      const b = await bewaard; if (b) return b;
      return await net;
    } catch(e){
      const b = await bewaard; if (b) return b;
      return Response.error();
    }
  })());
});
