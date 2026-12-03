"use strict";
/* Spirix Plattegrond · werken zonder internet (op locatie, in een kelder of een hal zonder bereik)
   - VERSIE is een vingerafdruk van alle kernbestanden (tools/sw_versie.py zet hem, ook bij elke publicatie). Verandert er één
     bestand, dan verandert sw.js, dus installeert de browser deze versie opnieuw.
   - Installeren haalt ALLE kernbestanden in één keer op, in een eigen kast voor deze versie. Lukt er één niet (of geeft de server
     een fout), dan blijft de vorige versie in gebruik: nooit een halve set. Bij activeren gaan de kasten van oudere versies weg.
   - Een pagina en haar scripts komen altijd uit één versie. De pagina's vragen hun scripts en stijlen op met "?v=<VERSIE>"
     (gezet door tools/sw_versie.py). Is er een kast van die versie, dan komt het bestand daaruit; anders van het netwerk, en
     nooit uit de kast van een andere versie.
   - Pagina's: eerst het netwerk; na 3 seconden zonder antwoord, of zonder verbinding, de pagina uit de kast van deze versie (en
     dan ook haar scripts uit die kast). Het netwerkverzoek wordt dan afgebroken, zodat een nieuwe versie niet blijft wachten.
     De kast wordt nooit met losse nieuwe bestanden bijgewerkt. Wat niet tot de kern hoort (pdf.js), wordt los bewaard.
   - "/app/bewerken" zonder .html (Cloudflare Pages) en "?p=..." vinden ook hun bewaarde pagina; "/app" zonder slash opent
     zonder verbinding via de bewaarde doorverwijzing (js/offline.js). Het bereik is precies de map: "/apple" hoort er niet bij.
   De projecten zelf staan al in de browser (IndexedDB), niet hier. Alleen bestanden van deze website. */
const VERSIE = '9edfc117c089cf26';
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
// een antwoord zonder "redirected" (een omgeleide pagina mag een navigatie niet beantwoorden)
async function schoon(r){ if (!r.redirected) return r; const b = await r.blob(); return new Response(b, {status: r.status, statusText: r.statusText, headers: r.headers}); }
self.addEventListener('install', ev => {
  ev.waitUntil((async () => {
    const k = await caches.open(KAST);
    await Promise.all(KERN.map(async rel => {
      const r = await fetch(new Request(URL_VAN(rel), {cache: 'reload'}));
      if (!r.ok) throw new Error(rel + ': ' + r.status);
      // een pagina van een andere publicatie (de server werd net bijgewerkt): niet installeren, de volgende keer opnieuw
      if (rel.endsWith('.html')){ const t = await r.clone().text(); if (/\?v=[0-9a-f]{16}/.test(t) && !t.includes('?v=' + VERSIE)) throw new Error(rel + ': andere versie'); }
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
const isVersie = v => /^[0-9a-f]{16}$/.test(v || '');
self.addEventListener('fetch', ev => {
  const r = ev.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== self.location.origin) return;
  const kern = kernVan(u);
  if (!kern && !u.pathname.startsWith(BASIS)) return;
  const v = u.searchParams.get('v');
  // een script of stijl van een bepaalde versie: uit de kast van die versie, of van het netwerk; nooit uit een andere versie
  if (kern && isVersie(v)){
    ev.respondWith((async () => {
      const naam = 'spirix-plattegrond-app-' + v;
      if (await caches.has(naam)){ const b = await (await caches.open(naam)).match(kern); if (b) return b; }
      return fetch(r);
    })());
    return;
  }
  ev.respondWith((async () => {
    const bewaard = kern ? caches.open(KAST).then(k => k.match(kern)) : caches.open(LOS).then(k => k.match(r, {ignoreSearch: true}));
    const stop = new AbortController();
    const net = fetch(r, {signal: stop.signal}).then(async a => {
      // alleen goede antwoorden; een 500 tijdens een publicatie nooit (de kast van de kern wordt hier nooit bijgewerkt)
      if (!kern && a.ok && a.type === 'basic'){ const c = a.clone(); caches.open(LOS).then(k => k.put(r, c)).catch(() => {}); }
      // een fout van de server: de bewaarde kopie. Een doorverwijzing (bewerken.html -> bewerken) is geen fout: die volgt de browser.
      if (kern && !a.ok && a.type !== 'opaqueredirect'){ const b = await bewaard; if (b) return b; }
      return a;
    });
    // niet langer dan WACHT op het netwerk wachten als er een bewaarde kopie is; dan het verzoek afbreken (het mag het activeren
    // van een nieuwe versie niet ophouden)
    let klok; const telaat = new Promise(res => { klok = setTimeout(() => res('telaat'), WACHT); });
    try {
      const eerst = await Promise.race([net, telaat]);
      if (eerst !== 'telaat'){ clearTimeout(klok); return eerst; }
      const b = await bewaard; if (b){ stop.abort(); net.catch(() => {}); return b; }
      return await net;
    } catch(e){
      clearTimeout(klok);
      const b = await bewaard; if (b) return b;
      return Response.error();
    }
  })());
});
