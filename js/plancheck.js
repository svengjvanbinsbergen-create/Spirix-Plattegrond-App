"use strict";
/* Spirix Plattegrond · plancheck: is de ontruimingsplattegrond compleet en leesbaar, zoals NEN-ISO 23601 hem verwacht?
   Per afgedrukt blad (gebouwdeel + ophanglocatie):
   - een nooduitgang en een vluchtroute op de plattegrond; een vluchtroute die bij de "U bevindt zich hier" begint of langskomt,
     en routes die bij een (nood)uitgang uitkomen
   - elk gebouwdeel een ophanglocatie; routes die bij een uitgang eindigen (anders: richting omdraaien)
   - blusmiddel (blusser, CO2, slanghaspel of blusdeken) en handmelder (of BHV-alarmknop), een verzamelplaats (ergens in het project)
   - tekst die niet op het blad past
   - legenda en noordpijl op het blad, een revisiedatum per gebouwdeel
   - leesbaarheid: hoe groot de symbolen en "U bevindt zich hier" echt op papier komen (in mm)
   Het afdrukscherm toont een knop "Plancheck" met het aantal punten; Afdrukken vraagt het (na de conceptvraag) als er iets ontbreekt.
   Elk punt heeft "Laat zien": terug naar de tekentafel, op dat gebouwdeel en (waar het kan) die locatie gekozen.
   Draait na editor.js, blad.js en status.js. Verandert niets aan het plan. */
/* global DATA, P, SZ, cur:writable, sel:writable, render, renderPrint, pushUndo, markDirty, pagesFor, printSel, paper, closePrint, guessMpx, BLAD, NAV, flash */
const PLANCHECK = (() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const OM_M = 3;      // m: een route die zo dicht bij een uitgang begint en niet goed uitkomt, loopt verkeerd om
  const BEGIN_M = 1;   // m: een route die zo dicht bij een uitgang begint, begint bij die uitgang (van de uitgang af = verkeerd om)
  const MIN_SYMBOOL = 7, MIN_TEKST = 3;   // mm op papier: advies (veelgebruikte ondergrens voor herkenbare veiligheidssymbolen)
  const UIT = ['nooduitgang', 'uitgang'], BLUS = ['brandblusser', 'co2', 'slanghaspel', 'blusdeken'], MELD = ['brandmelder', 'bhv_knop'];
  const heeft = (p, l) => (p.symbols || []).some(s => l.includes(s.t));
  const mPerPx = p => p.scale || (typeof guessMpx === 'function' ? guessMpx(p) : 0.02);
  // kortste afstand van punt q tot een polylijn
  function afstand(q, pts){
    let d = Infinity;
    for (let i = 0; i < pts.length; i++){ const a = pts[i], b = pts[i + 1] || a, dx = b[0] - a[0], dy = b[1] - a[1], L = dx*dx + dy*dy;
      const t = L ? Math.max(0, Math.min(1, ((q[0] - a[0])*dx + (q[1] - a[1])*dy) / L)) : 0;
      d = Math.min(d, Math.hypot(q[0] - a[0] - t*dx, q[1] - a[1] - t*dy)); }
    return d;
  }
  const routes = p => (p.routes || []).filter(r => r.pts && r.pts.length >= 2);

  /* ---------- vluchtroute door een muur ----------
     Een route die een getekende muur kruist waar geen deuropening is (een raam telt als muur). Een deur telt met DEUR_M marge
     aan elke kant (een route die net naast de deurpost getekend is, loopt door de deur). Uitzondering: de muur waar een
     (nood)uitgang in zit (de muur die het dichtst bij het symbool ligt, hooguit UITMUUR_M ervan): daar staat vaak alleen het symbool
     en geen getekende deur. Die muur mag worden gekruist binnen UIT_M van het symbool, en door het eerste of laatste stuk van een
     route die bij die uitgang begint of eindigt (bijvoorbeeld van de nooduitgang naar de verzamelplaats). Een andere muur vlak
     bij de uitgang telt gewoon. Een route die alleen een muureinde raakt, kruist niet; door een knooppunt van muren heen wel,
     als er aan beide kanten van de route muur zit. Geeft per route de kruisingen. */
  const UIT_M = 1.2, DEUR_M = 0.18, UITMUUR_M = 0.6, EPS = 1e-6;
  function snijpunt(a, b, c, d){
    const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], n = r[0] * q[1] - r[1] * q[0]; if (Math.abs(n) < 1e-9) return null;
    const w = [c[0] - a[0], c[1] - a[1]], t = (w[0] * q[1] - w[1] * q[0]) / n, u = (w[0] * r[1] - w[1] * r[0]) / n;
    return t > EPS && t < 1 - EPS && u > -EPS && u < 1 + EPS ? {t, u, x: a[0] + t * r[0], y: a[1] + t * r[1]} : null;
  }
  const lijnAfstand = (q, A, B) => { const dx = B[0] - A[0], dy = B[1] - A[1], L = dx*dx + dy*dy, t = L ? Math.max(0, Math.min(1, ((q[0] - A[0])*dx + (q[1] - A[1])*dy) / L)) : 0; return Math.hypot(q[0] - A[0] - t*dx, q[1] - A[1] - t*dy); };
  // de muren van een gebouwdeel, met deuropeningen als stukken langs de muur (fractie), en per uitgang de muur waar hij in zit
  function murenVan(p){
    const W = p.walls; if (!W || !Array.isArray(W.segs) || !W.segs.length || typeof nmap !== 'function') return null;   // eslint-disable-line no-undef
    const N = nmap(W), mpp = mPerPx(p), marge = DEUR_M / mpp;   // eslint-disable-line no-undef
    const muren = W.segs.map(sg => { const A = N.get(sg.a), B = N.get(sg.b); if (!A || !B) return null; const L = Math.hypot(B.x - A.x, B.y - A.y); if (L < 1e-6) return null;
      const gaten = (p.openings || []).filter(o => o.seg === sg.id && o.t !== 'raam').map(o => [(o.pos * L - o.w / 2 - marge) / L, (o.pos * L + o.w / 2 + marge) / L]);
      return {id: sg.id, a: sg.a, b: sg.b, A: [A.x, A.y], B: [B.x, B.y], L, gaten}; }).filter(Boolean);
    const perKnoop = new Map(); for (const m of muren) for (const k of [m.a, m.b]){ if (!perKnoop.has(k)) perKnoop.set(k, []); perKnoop.get(k).push(m); }
    const uitgangen = (p.symbols || []).filter(s => UIT.includes(s.t)).map(s => { const q = [s.x, s.y], ds = muren.map(m => lijnAfstand(q, m.A, m.B)), min = Math.min(Infinity, ...ds);
      return {s, q, muren: new Set(min * mpp <= UITMUUR_M ? muren.filter((m, i) => ds[i] <= min + 0.05 / mpp).map(m => m.id) : [])}; });
    return {muren, perKnoop, uitgangen, mpp};
  }
  const inDeur = (m, u) => m.gaten.some(([g0, g1]) => u >= g0 && u <= g1);
  // kruist het stuk a-b een muur? (zonder uitzonderingen voor uitgangen; voor de loopafstand en als basis)
  function kruisingen(M, a, b){
    const uit = [], knopen = new Set();
    for (const m of M.muren){
      const x = snijpunt(a, b, m.A, m.B); if (!x) continue;
      const rand = x.u < EPS ? m.a : x.u > 1 - EPS ? m.b : null;
      if (!rand){ if (!inDeur(m, x.u)) uit.push({x: x.x, y: x.y, m}); continue; }
      // door een knooppunt (of langs een muureinde): kruisen als er aan beide kanten van de route muur zit, zonder deur bij dat punt
      if (knopen.has(rand)) continue; knopen.add(rand);
      const bij = M.perKnoop.get(rand) || [], d = [b[0] - a[0], b[1] - a[1]];
      const kant = mm => { const ander = mm.a === rand ? mm.B : mm.A; return Math.sign(d[0] * (ander[1] - x.y) - d[1] * (ander[0] - x.x)); };
      const kanten = new Set(bij.map(kant).filter(Boolean));
      if (kanten.size < 2) continue;
      if (bij.some(mm => inDeur(mm, mm.a === rand ? 0 : 1))) continue;
      uit.push({x: x.x, y: x.y, m: bij[0]});
    }
    return uit;
  }
  function doorMuren(p){
    const M = murenVan(p); if (!M) return [];
    const uit = [], dicht = 3 / M.mpp;
    for (const r of routes(p)){
      const hier = [], n = r.pts.length;
      // bij welke uitgang begint of eindigt deze route?
      const bijBegin = M.uitgangen.filter(u => Math.hypot(r.pts[0][0] - u.q[0], r.pts[0][1] - u.q[1]) <= dicht), bijEind = M.uitgangen.filter(u => Math.hypot(r.pts[n - 1][0] - u.q[0], r.pts[n - 1][1] - u.q[1]) <= dicht);
      for (let i = 0; i + 1 < n; i++) for (const k of kruisingen(M, r.pts[i], r.pts[i + 1])){
        const mag = M.uitgangen.some(u => u.muren.has(k.m.id) && Math.hypot(k.x - u.q[0], k.y - u.q[1]) * M.mpp <= UIT_M)
          || (i === 0 && bijBegin.some(u => u.muren.has(k.m.id))) || (i === n - 2 && bijEind.some(u => u.muren.has(k.m.id)));
        if (!mag) hier.push({x: k.x, y: k.y});
      }
      if (hier.length) uit.push({r, waar: hier});
    }
    return uit;
  }

  /* ---------- loopafstand langs de vluchtroutes (zoals een routebeschrijving: hoe ver is het?) ----------
     Van "U bevindt zich hier" naar een punt op een route (hooguit 8 m, en niet door een muur), dan in de looprichting langs de
     route; bij het eind over op een route die daar aansluit (binnen 1 m), tot een (nood)uitgang of de verzamelplaats (eind
     binnen 3 m; het laatste stukje tot het symbool telt mee). De kortste weg telt: Dijkstra over een netwerk van punten op de
     routes (begin, knikpunten, aansluitingen, eind), met de looprichting als richting. Met een harde grens aan het rekenwerk,
     zodat ook een plan met honderden losse stukjes route het tabblad nooit laat hangen.
     Geeft {m, doel, naar, geschat} (m in meter) of null als je langs de routes nergens uitkomt. */
  const MAX_STAPPEN = 2e6;
  function projectie(q, pts){
    let best = {d: Infinity, i: 0, t: 0};
    for (let i = 0; i + 1 < pts.length; i++){ const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = dx*dx + dy*dy;
      const t = L ? Math.max(0, Math.min(1, ((q[0] - a[0])*dx + (q[1] - a[1])*dy) / L)) : 0, d = Math.hypot(q[0] - a[0] - t*dx, q[1] - a[1] - t*dy);
      if (d < best.d) best = {d, i, t}; }
    return best;
  }
  function loopafstand(p, o){
    const r = routes(p), mpp = mPerPx(p); if (!r.length || !o) return null;
    const M = murenVan(p), doorMuur = (a, b) => !!M && kruisingen(M, a, b).length > 0;
    const doelen = (p.symbols || []).filter(s => UIT.includes(s.t) || s.t === 'verzamelplaats');
    let stappen = 0; const op = n => (stappen += n) <= MAX_STAPPEN;
    // per route: lengte tot elk knikpunt (s), en de punten op de route waar je instapt (positie s, knoop)
    const info = r.map(x => { const s = [0]; for (let k = 1; k < x.pts.length; k++) s.push(s[k - 1] + Math.hypot(x.pts[k][0] - x.pts[k - 1][0], x.pts[k][1] - x.pts[k - 1][1])); return {x, s, in: []}; });
    const knopen = [];   // knoop = {buren: [[knoop, kosten]], doel?}
    const knoop = () => { const k = {id: knopen.length, buren: [], klaar: 0, doel: null}; knopen.push(k); return k; };
    const bron = knoop();
    const posOp = (I, pr) => I.s[pr.i] + (I.s[pr.i + 1] - I.s[pr.i]) * pr.t;
    const instap = (I, pos) => { const k = knoop(); I.in.push([pos, k]); return k; };
    // begin: elke route binnen 8 m, waar de rechte lijn erheen niet door een muur gaat
    for (const I of info){ if (!op(I.x.pts.length)) return null; const pr = projectie([o.x, o.y], I.x.pts); if (pr.d * mpp > 8) continue;
      const a = I.x.pts[pr.i], b = I.x.pts[pr.i + 1], q = [a[0] + (b[0] - a[0]) * pr.t, a[1] + (b[1] - a[1]) * pr.t];
      if (pr.d > 1e-9 && doorMuur([o.x, o.y], q)) continue;
      bron.buren.push([instap(I, posOp(I, pr)), pr.d]); }
    if (!bron.buren.length) return null;
    // eind van elke route: een doel (met het laatste stukje erbij), en aansluitingen op andere routes binnen 1 m
    const eindKnoop = info.map(I => { const k = knoop(), e = I.x.pts.at(-1);
      let bd = 3 / mpp; for (const d of doelen){ const a = Math.hypot(e[0] - d.x, e[1] - d.y); if (a <= bd){ bd = a; k.doel = {d, rest: a}; } }
      return k; });
    info.forEach((I, xi) => { const e = I.x.pts.at(-1);
      info.forEach((J, yi) => { if (xi === yi) return; if (!op(J.x.pts.length)) return; const pr = projectie(e, J.x.pts); if (pr.d * mpp > 1) return;
        eindKnoop[xi].buren.push([instap(J, posOp(J, pr)), pr.d]); }); });
    if (stappen > MAX_STAPPEN) return null;
    // langs elke route: van instappunt naar instappunt in de looprichting, het laatste naar het eind
    info.forEach((I, xi) => { const L = I.s.at(-1), rij = I.in.sort((a, b) => a[0] - b[0]);
      for (let k = 0; k < rij.length; k++){ const [pos, kn] = rij[k], volgende = rij[k + 1];
        kn.buren.push(volgende ? [volgende[1], volgende[0] - pos] : [eindKnoop[xi], L - pos]); } });
    // Dijkstra (binaire heap)
    const dist = new Float64Array(knopen.length).fill(Infinity), h = [];
    const push = (k, d) => { h.push([d, k]); let i = h.length - 1; while (i){ const q = (i - 1) >> 1; if (h[q][0] <= h[i][0]) break; [h[q], h[i]] = [h[i], h[q]]; i = q; } };
    const pop = () => { const top = h[0], l = h.pop(); if (h.length){ h[0] = l; let i = 0; for (;;){ const a = 2 * i + 1, b = a + 1; let m = i; if (a < h.length && h[a][0] < h[m][0]) m = a; if (b < h.length && h[b][0] < h[m][0]) m = b; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; };
    dist[bron.id] = 0; push(bron, 0); let best = null;
    while (h.length){ if (!op(1)) return null;
      const [d, k] = pop(); if (d > dist[k.id]) continue;
      if (best && d >= best.px) break;
      if (k.doel){ const t = d + k.doel.rest; if (!best || t < best.px) best = {px: t, doel: k.doel.d}; }
      for (const [b, c] of k.buren){ const nd = d + c; if (nd < dist[b.id]){ dist[b.id] = nd; push(b, nd); } } }
    if (!best) return null;
    const NAMEN = {nooduitgang: 'Nooduitgang', uitgang: 'Uitgang', verzamelplaats: 'Verzamelplaats'};
    return {m: best.px * mpp, doel: best.doel, naar: NAMEN[best.doel.t] || 'uitgang', geschat: !p.scale};
  }
  const meterTekst = m => m < 10 ? m.toFixed(1).replace('.', ',') : String(Math.round(m));

  // welke gebouwdelen horen bij wat er wordt afgedrukt (ook als ze nog geen ophanglocatie hebben, en dus geen blad)
  function delenVoor(wat){
    wat = String(wat || '');
    if (wat.startsWith('cal:')) return [];
    if (wat.startsWith('loc:')){ const id = wat.slice(4); return DATA.parts.filter(p => !p.calOnly && (p.locations || []).some(o => o.id === id)); }
    if (wat === 'part') return P() && !P().calOnly ? [P()] : [];
    return DATA.parts.filter(p => !p.calOnly);
  }
  const UITLEG_BLUS = 'brandblusser, CO2-blusser, slanghaspel of blusdeken';
  // de controle zelf (zonder het scherm): lijst van {ernst: 'fout'|'let', tekst, wat, deel, loc, ids, omdraaien, blad, maat}
  function punten(lijst, delen){
    const uit = []; delen = delen || [...new Set(lijst.map(([p]) => p))];
    const alleDelen = DATA.parts.filter(p => !p.calOnly);
    for (const p of delen){
      const i = DATA.parts.indexOf(p), nm = p.name || 'Gebouwdeel', r = routes(p), mpp = mPerPx(p);
      if (!(p.locations || []).length) uit.push({ernst: 'fout', deel: i, tekst: `${nm}: geen ophanglocatie ("U bevindt zich hier").`, wat: 'Elke ontruimingsplattegrond hangt ergens: zet met Ophanglocatie de plek waar hij hangt. Zonder ophanglocatie wordt er voor dit gebouwdeel geen blad afgedrukt.'});
      if (!heeft(p, UIT)) uit.push({ernst: 'fout', deel: i, tekst: `${nm}: geen nooduitgang op de plattegrond.`, wat: 'Zet bij elke uitgang het symbool Nooduitgang (groep Vluchten).'});
      if (!r.length) uit.push({ernst: 'fout', deel: i, voorstel: (p.locations || [])[0] && p.locations[0].id, tekst: `${nm}: geen vluchtroute getekend.`, wat: 'Teken met Vluchtroute (R) de route in de looprichting naar de uitgang.'});
      else {
        // het routenet als geheel: een route is goed als je, de pijlen volgend, bij een uitgang of verzamelplaats komt,
        // of uitkomt op een andere route die dat doet (een zijtak). Elke goede route weet bij welk doel hij uitkomt.
        // Een zijtak telt niet als hij vlak bij een uitgang begint (≤ BEGIN_M), of binnen OM_M begint bij precies de uitgang
        // waar zijn vervolg naartoe gaat: dan loopt hij van die uitgang af en via de andere route terug, dus verkeerd om.
        // Verkeerd om (fout): niet goed en begint binnen OM_M van een uitgang. Anders: komt niet uit bij een uitgang.
        const doelen = (p.symbols || []).filter(s => UIT.includes(s.t) || s.t === 'verzamelplaats'), deuren = doelen.filter(s => UIT.includes(s.t));
        const dicht = 3 / mpp, aan = 1 / mpp, begin = BEGIN_M / mpp, omGrens = OM_M / mpp;
        const naast = (q, l, max) => { let b = null, bd = max; for (const d of l){ const a = Math.hypot(q[0] - d.x, q[1] - d.y); if (a <= bd){ b = d; bd = a; } } return b; };
        const bijDeur = q => !!naast(q, deuren, begin);
        // eenmaal uitrekenen wie op wie uitkomt, dan vanaf de routes die bij een doel eindigen terug het net in (ook bij honderden routes snel)
        const toevoer = new Map(r.map(y => [y, []]));
        for (const x of r) if (!bijDeur(x.pts[0])) for (const y of r) if (y !== x && afstand(x.pts.at(-1), y.pts) <= aan) toevoer.get(y).push(x);
        const doel = new Map(); for (const x of r){ const d = naast(x.pts.at(-1), doelen, dicht); if (d) doel.set(x, d); }
        const goed = new Set(doel.keys()), rij = [...goed];
        while (rij.length){ const y = rij.pop();
          for (const x of toevoer.get(y)) if (!goed.has(x) && naast(x.pts[0], deuren, omGrens) !== doel.get(y)){ goed.add(x); doel.set(x, doel.get(y)); rij.push(x); } }
        const fout = deuren.length ? r.filter(x => !goed.has(x)) : [];
        const om = fout.filter(x => !!naast(x.pts[0], deuren, omGrens)), los = fout.filter(x => !om.includes(x));
        if (om.length) uit.push({ernst: 'fout', deel: i, ids: om.map(x => x.id), omdraaien: true, tekst: `${nm}: ${om.length === 1 ? 'een vluchtroute loopt' : om.length + ' vluchtroutes lopen'} de verkeerde kant op (de pijlen wijzen van de uitgang af).`, wat: 'Draai de richting om: de pijlen moeten naar de uitgang wijzen.'});
        if (los.length) uit.push({ernst: 'let', deel: i, ids: los.map(x => x.id), tekst: `${nm}: ${los.length === 1 ? 'een vluchtroute komt' : los.length + ' vluchtroutes komen'} niet uit bij een (nood)uitgang.`, wat: 'Laat elke route eindigen bij een Nooduitgang, Uitgang of de verzamelplaats, of laat hem aansluiten op een andere vluchtroute.'});
      }
      const dm = doorMuren(p);
      if (dm.length) uit.push({ernst: 'let', deel: i, ids: dm.map(x => x.r.id), tekst: `${nm}: ${dm.length === 1 ? 'een vluchtroute loopt' : dm.length + ' vluchtroutes lopen'} door een muur (geen deur getekend).`,
        wat: 'Laat de route door een deuropening lopen, of zet de deur in de muur (Muren en deuren bewerken › Deur). Een raam telt als muur. Door de muur waar een (nood)uitgang in zit, mag de route bij die uitgang wel.'});
      if (!heeft(p, BLUS)) uit.push({ernst: 'let', deel: i, tekst: `${nm}: geen blusmiddel (${UITLEG_BLUS}).`, wat: 'Staan er blusmiddelen? Zet ze op de plattegrond (groep Brand).'});
      if (!heeft(p, MELD)) uit.push({ernst: 'let', deel: i, tekst: `${nm}: geen handmelder of BHV-alarmknop.`, wat: 'Zet de brandmelders of alarmknoppen op de plattegrond.'});
      if (!String(p.rev || '').trim()) uit.push({ernst: 'let', deel: i, tekst: `${nm}: geen revisiedatum.`, wat: 'Vul de revisiedatum in bij het gebouwdeel (rechts in het paneel).'});
    }
    // per ophanglocatie: begint of loopt er een vluchtroute vlakbij "U bevindt zich hier"?
    for (const [p, o] of lijst){
      if (!o) continue; const r = routes(p); if (!r.length) continue;
      const d = Math.min(...r.map(x => afstand([o.x, o.y], x.pts))) * mPerPx(p);
      if (d > 8) uit.push({ernst: 'let', deel: DATA.parts.indexOf(p), loc: o.id, voorstel: o.id, tekst: `"${o.name}": de dichtstbijzijnde vluchtroute ligt ${Math.round(d)} m van "U bevindt zich hier".`, wat: 'Wie voor de plattegrond staat, moet zien hoe hij vanaf daar naar buiten komt: laat een route bij de ophanglocatie beginnen.'});
    }
    if (delen.length && !alleDelen.some(p => heeft(p, ['verzamelplaats']))) uit.push({ernst: 'let', deel: DATA.parts.indexOf(delen[0]), tekst: 'Geen verzamelplaats in het project.', wat: 'Zet de verzamelplaats op de plattegrond (groep Vluchten), ook als die buiten ligt.'});
    // het blad zelf: legenda, noordpijl, en tekst die niet past (valt weg op de afdruk)
    try { const T = BLAD.sjabloon(false), t = new Set(T.blokken.map(b => b.type));
      if (!t.has('legenda')) uit.push({ernst: 'fout', blad: true, tekst: 'Het blad heeft geen legenda.', wat: 'Indeling aanpassen › Blok toevoegen › Legenda.'});
      if (!t.has('noord')) uit.push({ernst: 'let', blad: true, tekst: 'Het blad heeft geen noordpijl.', wat: 'Indeling aanpassen › Blok toevoegen › Noordpijl.'});
      // instructietekst: hoe groot komen de letters op het gekozen papier?
      if (lijst.length && BLAD.tekstOpPapier) for (const b of T.blokken.filter(b => b.type === 'tekst')){
        const g = BLAD.tekstOpPapier(b, lijst[0][0], lijst[0][1]), nmB = String(b.kop || 'tekst').replace(/\s+/g, ' ').trim();
        if (g < BLAD.MIN_LEES - 0.005) uit.push({ernst: 'let', blad: true, maat: true, bid: b.id, tekst: `Tekstvak "${nmB}": de letters komen ${g.toFixed(1).replace('.', ',')} mm groot op papier (${paper}).`,
          wat: `Advies: minstens ${String(BLAD.MIN_LEES).replace('.', ',')} mm, zodat de instructie leesbaar is. Maak het vak groter, de tekst korter, of druk op A3 af.`});
      }
      if (lijst.length && BLAD.overloop) for (const f of BLAD.overloop(lijst, false)) uit.push({ernst: 'fout', blad: true, bid: f.b.id, tekst: `Niet alle tekst past: ${f.naam}.`, wat: 'Wat niet past, valt weg op de afdruk. Indeling aanpassen › kies het vak › Automatisch passend, of maak het vak groter.'});
    } catch(e){}
    return uit.concat(leesbaarheid(lijst));
  }

  // hoe groot komen symbolen en "U bevindt zich hier" op papier? Gemeten aan de kaart op elk blad in het afdrukvoorbeeld.
  // (Op A4 is alles 0,71 keer zo groot als op A3; het voorbeeld toont het gekozen formaat.)
  function maten(lijst){
    const uit = [], kaarten = [...document.querySelectorAll('#pvPages .pv-wrap')];
    lijst.forEach(([p, o], i) => {
      const svg = kaarten[i] && kaarten[i].querySelector('svg.bk-kaart'); if (!svg) return;
      const vb = (svg.getAttribute('viewBox') || '').split(/\s+/).map(Number); if (vb.length !== 4 || !vb[2]) return;
      // de blokken staan in mm op een A3-blad; A4 is hetzelfde blad, verkleind (210/297)
      const blok = svg.closest('[style*="mm"]'); if (!blok) return;
      const f = paper === 'A4' ? 210 / 297 : 1, mmW = parseFloat(blok.style.width) * f, mmH = parseFloat(blok.style.height) * f;
      const mmPerPx = Math.min(mmW / vb[2], mmH / vb[3]); if (!(mmPerPx > 0)) return;
      uit.push({p, o, symbool: SZ() * (p.symScale || 1) * mmPerPx, tekst: SZ() * 0.95 * mmPerPx * 0.72});   // hoofdletterhoogte ≈ 0,72 × korpsgrootte
    });
    return uit;
  }
  function leesbaarheid(lijst){
    const uit = [], gezien = new Set();
    for (const m of maten(lijst)){
      const nm = (m.o ? `"${m.o.name}"` : m.p.name), k = m.p.id + (m.o ? m.o.id : '');
      if (gezien.has(k)) continue; gezien.add(k);
      if (m.symbool < MIN_SYMBOOL) uit.push({ernst: 'let', deel: DATA.parts.indexOf(m.p), loc: m.o && m.o.id, maat: true,
        tekst: `${nm}: symbolen komen ${m.symbool.toFixed(1).replace('.', ',')} mm groot op papier (${paper}).`,
        wat: `Advies: minstens ${MIN_SYMBOOL} mm, zodat ze vanaf een paar meter herkenbaar zijn. Maak de symbolen groter (Instellingen › Symboolgrootte of per gebouwdeel), de kaart op het blad groter, of druk op A3 af.`});
      else if (m.tekst < MIN_TEKST) uit.push({ernst: 'let', deel: DATA.parts.indexOf(m.p), loc: m.o && m.o.id, maat: true,
        tekst: `${nm}: "U bevindt zich hier" komt ${m.tekst.toFixed(1).replace('.', ',')} mm hoog op papier.`, wat: `Advies: minstens ${MIN_TEKST} mm hoofdletterhoogte. Maak de symbolen (en daarmee de tekst) groter.`});
    }
    return uit;
  }

  /* ---------- in het afdrukscherm ---------- */
  const isOntr = () => printSel && !String(printSel).startsWith('cal:');
  const lijstNu = () => isOntr() ? pagesFor(printSel) : [];
  const nu = () => isOntr() ? punten(lijstNu(), delenVoor(printSel)) : [];
  function knop(){
    let b = $('#pcKnop');
    if (!b){ const go = $('#pvGo'); if (!go) return; go.insertAdjacentHTML('beforebegin', '<button class="btn" id="pcKnop" type="button" title="Is de plattegrond compleet en leesbaar (NEN-ISO 23601)?">Plancheck</button>'); b = $('#pcKnop'); b.onclick = () => venster(); }
    b.hidden = !isOntr(); if (b.hidden) return;
    const l = nu(), f = l.filter(x => x.ernst === 'fout').length;
    b.innerHTML = 'Plancheck' + (l.length ? ` <span class="pc-tel${f ? ' fout' : ''}">${l.length}</span>` : ' <span class="pc-tel goed">✓</span>');
    b.setAttribute('aria-label', `Plancheck: ${l.length ? l.length + ' punt' + (l.length === 1 ? '' : 'en') + (f ? ', waarvan ' + f + ' ontbrekend' : '') : 'alles in orde'}`);
  }
  function lijstHTML(l){
    if (!l.length) return '<p class="pc-ok">✓ Alles wat de plancheck kent, staat erop: nooduitgang, vluchtroutes vanaf elke "U bevindt zich hier", blusmiddelen, melders, verzamelplaats, legenda, noordpijl, revisiedatum en leesbare symbolen.</p>';
    return `<ul class="pc-lijst">${l.map((x, i) => `<li class="${x.ernst}"><span class="pc-ic" aria-hidden="true">${x.ernst === 'fout' ? '!' : 'i'}</span><div><b>${esc(x.tekst)}</b><small>${esc(x.wat)}</small></div><span class="pc-kn">${x.voorstel && typeof ROUTEVOORSTEL !== 'undefined' ? `<button class="btn" type="button" data-pcr="${i}">Route voorstellen</button>` : ''}${x.omdraaien && !(typeof VIEWMODE !== 'undefined' && VIEWMODE) ? `<button class="btn" type="button" data-pco="${i}">Richting omdraaien</button>` : ''}${x.blad ? `<button class="btn" type="button" data-pcb="${i}">Indeling</button>` : x.deel >= 0 ? `<button class="btn" type="button" data-pc="${i}">Laat zien</button>` : ''}</span></li>`).join('')}</ul>`;
  }
  // per afgedrukte ophanglocatie: hoe ver is het lopen, langs de vluchtroutes, tot de uitgang? (informatie, geen punt)
  function loopHTML(){
    const rij = []; for (const [p, o] of lijstNu()){ if (!o) continue; const a = loopafstand(p, o); if (a) rij.push([o.name || 'Ophanglocatie', a]); }
    if (!rij.length) return '';
    return `<div class="pc-loop"><h4>Loopafstand langs de vluchtroute</h4><ul>${rij.map(([n, a]) => `<li><span>${esc(n)}</span><b>${meterTekst(a.m)} m</b> <span class="muted">tot ${esc(a.naar)}${a.geschat ? ' (geschat: schaal niet ingesteld)' : ''}</span></li>`).join('')}</ul></div>`;
  }
  // venster met de punten; bij afdrukken met de keuze "Toch afdrukken"
  function venster(afdrukken){
    return new Promise(res => {
      const l = nu(), f = l.filter(x => x.ernst === 'fout').length;
      let d = $('#dlgPlancheck');
      if (!d){ d = document.createElement('dialog'); d.id = 'dlgPlancheck'; d.style.maxWidth = 'min(640px,94vw)'; document.body.appendChild(d); }
      d.innerHTML = `<form method="dialog"><div class="dlg-h">Plancheck <button class="btn icon x" type="button" data-x aria-label="Sluiten">✕</button></div><div class="dlg-b">
        <p class="muted" style="margin:0 0 10px">Wat een ontruimingsplattegrond volgens NEN-ISO 23601 nodig heeft, voor de ${l.length ? 'bladen die je nu afdrukt' : 'bladen in dit voorbeeld'}.${afdrukken && l.length ? ` <b>${f ? f + (f === 1 ? ' punt ontbreekt.' : ' punten ontbreken.') : 'Er zijn aandachtspunten.'}</b>` : ''}</p>
        ${lijstHTML(l)}
        ${loopHTML()}
        <div class="row" style="justify-content:flex-end;gap:8px;margin-top:12px">${afdrukken ? '<button class="btn" type="button" data-x>Terug</button><button class="btn primary" type="button" data-toch>Toch afdrukken</button>' : '<button class="btn primary" type="button" data-x>Sluiten</button>'}</div></div></form>`;
      const klaar = v => { d.oncancel = null; if (d.open) d.close(); res(v); };
      d.querySelectorAll('[data-x]').forEach(x => x.onclick = () => klaar(false));
      const t = d.querySelector('[data-toch]'); if (t) t.onclick = () => klaar(true);
      d.oncancel = () => klaar(false);
      d.querySelectorAll('[data-pc]').forEach(x => x.onclick = () => { klaar(false); laatZien(l[+x.dataset.pc]); });
      // de routes omdraaien (één stap in Ongedaan maken), daarna de lijst opnieuw
      d.querySelectorAll('[data-pco]').forEach(x => x.onclick = () => { const it = l[+x.dataset.pco], p = DATA.parts[it.deel]; if (typeof VIEWMODE !== 'undefined' && VIEWMODE) return; pushUndo(); if (BLAD.merkStap) BLAD.merkStap();
        for (const r of p.routes || []) if (it.ids.includes(r.id)) r.pts.reverse();
        markDirty(); try { renderPrint(); } catch(e){}   // eslint-disable-line no-undef
        d.oncancel = null; d.close(); venster(afdrukken).then(res); });
      // een vluchtroute laten voorstellen (routevoorstel.js): naar de tekentafel, daar overnemen of annuleren
      d.querySelectorAll('[data-pcr]').forEach(x => x.onclick = () => { const it = l[+x.dataset.pcr]; klaar(false); closePrint(); ROUTEVOORSTEL.toon(it.voorstel); });   // eslint-disable-line no-undef
      d.querySelectorAll('[data-pcb]').forEach(x => x.onclick = () => { klaar(false); if (!BLAD.bewerken){ const k = $('#bwKnop'); if (k) k.click(); } });
      d.showModal(); const h = d.querySelector('.primary'); if (h) h.focus();
    });
  }
  function laatZien(x){
    closePrint();
    const ander = x.deel >= 0 && x.deel !== cur;
    if (ander){   // zelfde wissel als een klik op het tabblad (tabbladen, gereedschap, beeld en kompas mee)
      try { renderTabs(); } catch(e){}   // eslint-disable-line no-undef
      const t = document.querySelector(`#tabs .tab[data-i="${x.deel}"]`);
      if (t) t.click(); else { cur = x.deel; sel = []; try { renderTabs(); } catch(e){} }   // eslint-disable-line no-undef
    }
    sel = x.loc ? [x.loc] : x.ids ? x.ids.slice() : [];
    render();
    // erheen, maar met de omgeving in beeld: niet verder dan 200%
    try { if (sel.length){ NAV.zoomSelectie(); if (NAV.zoomNu() > 2) NAV.zoomOp(2); } else NAV.zoomAlles(); } catch(e){}
    try { (typeof flashWarn === 'function' ? flashWarn : flash)(x.tekst.replace(/\.$/, '') + ' — ' + x.wat); } catch(e){}   // eslint-disable-line no-undef
  }
  // vóór afdrukken: alleen vragen als er iets ontbreekt of niet leesbaar is
  async function magAfdrukken(){
    if (!isOntr()) return true;
    const l = nu();
    if (!l.some(x => x.ernst === 'fout' || x.maat)) return true;
    return venster(true);
  }

  (function init(){
    const go = $('#pvGo'); if (!go) return;
    knop();
    // Afdrukken: blad.js vraagt dit na de conceptvraag en de controle of alle tekst past (PLANCHECK.magAfdrukken)
    // de knop bijwerken als het afdrukvoorbeeld opnieuw wordt getekend
    const pv = $('#pvPages'); if (pv) new MutationObserver(() => { clearTimeout(init.t); init.t = setTimeout(knop, 60); }).observe(pv, {childList: true});
  })();
  return {punten: (l, d) => l ? punten(l, d) : nu(), venster, knop, magAfdrukken, loopafstand, doorMuren, meterTekst};
})();
