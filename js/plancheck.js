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
     aan elke kant, ook voorbij een knooppunt op de muur die in het verlengde doorloopt (een route die net naast de deurpost
     getekend is, loopt door de deur).
     Uitzondering, bij een (nood)uitgang: daar staat vaak alleen het symbool en geen getekende deur. Een muur mag worden gekruist
     als hij hooguit UITMUUR_M van het uitgangssymbool ligt, de kruising hooguit UITKRUIS_M van het symbool, en de route van de kant
     van het symbool komt (naar buiten: het symbool hangt binnen of op de muur). Elke muur die zo dicht bij het symbool ligt telt,
     niet alleen de dichtstbijzijnde (een uitgang in een hoek). Een tussenmuur vóór de uitgang (de route kruist hem en komt pas
     daarna bij het symbool) telt gewoon.
     Een route die alleen een muureinde raakt, kruist niet; door een knooppunt van een doorlopende muur wel, als er aan beide
     kanten van de route muur zit. Geeft per route de kruisingen. */
  const DEUR_M = 0.18, UITMUUR_M = 1.5, UITKRUIS_M = 2, OPMUUR_M = 0.15, EPS = 1e-6;
  function snijpunt(a, b, c, d){
    const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], n = r[0] * q[1] - r[1] * q[0]; if (Math.abs(n) < 1e-9) return null;
    const w = [c[0] - a[0], c[1] - a[1]], t = (w[0] * q[1] - w[1] * q[0]) / n, u = (w[0] * r[1] - w[1] * r[0]) / n;
    return t > EPS && t < 1 - EPS && u > -EPS && u < 1 + EPS ? {t, u, x: a[0] + t * r[0], y: a[1] + t * r[1]} : null;
  }
  const lijnAfstand = (q, A, B) => { const dx = B[0] - A[0], dy = B[1] - A[1], L = dx*dx + dy*dy, t = L ? Math.max(0, Math.min(1, ((q[0] - A[0])*dx + (q[1] - A[1])*dy) / L)) : 0; return Math.hypot(q[0] - A[0] - t*dx, q[1] - A[1] - t*dy); };
  const kantVan = (q, A, B) => (B[0] - A[0]) * (q[1] - A[1]) - (B[1] - A[1]) * (q[0] - A[0]);
  // de muren van een gebouwdeel, met deuropeningen als stukken langs de muur (fractie)
  function murenVan(p){
    const W = p.walls; if (!W || !Array.isArray(W.segs) || !W.segs.length || typeof nmap !== 'function') return null;   // eslint-disable-line no-undef
    const N = nmap(W), mpp = mPerPx(p), marge = DEUR_M / mpp;   // eslint-disable-line no-undef
    const muren = W.segs.map(sg => { const A = N.get(sg.a), B = N.get(sg.b); if (!A || !B) return null; const L = Math.hypot(B.x - A.x, B.y - A.y); if (L < 1e-6) return null;
      const gaten = (p.openings || []).filter(o => o.seg === sg.id && o.t !== 'raam').map(o => [(o.pos * L - o.w / 2 - marge) / L, (o.pos * L + o.w / 2 + marge) / L]);
      return {id: sg.id, a: sg.a, b: sg.b, A: [A.x, A.y], B: [B.x, B.y], L, t: sg.t || 12, gaten}; }).filter(Boolean);
    const perKnoop = new Map(); for (const m of muren) for (const k of [m.a, m.b]){ if (!perKnoop.has(k)) perKnoop.set(k, []); perKnoop.get(k).push(m); }
    // een deur(marge) die voorbij een knooppunt uitsteekt, loopt door op de muur in het verlengde (binnen 5°)
    const richting = (m, k) => { const [P0, P1] = m.a === k ? [m.A, m.B] : [m.B, m.A]; return [(P1[0] - P0[0]) / m.L, (P1[1] - P0[1]) / m.L]; };
    for (const m of muren) for (const [g0, g1] of m.gaten.slice()) for (const [k, over] of [[m.a, -g0], [m.b, g1 - 1]]){
      if (!(over > 0)) continue; const r0 = richting(m, k);
      for (const v of perKnoop.get(k) || []){ if (v === m) continue; const r1 = richting(v, k); if (r0[0] * r1[0] + r0[1] * r1[1] > -Math.cos(5 * Math.PI / 180)) continue;   // tegenovergesteld = in het verlengde
        const f = over * m.L / v.L; v.gaten.push(v.a === k ? [-1, f] : [1 - f, 2]); } }
    const uitgangen = (p.symbols || []).filter(s => UIT.includes(s.t)).map(s => ({s, q: [s.x, s.y]}));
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
  // ligt q buiten het gebouw, gezien vanaf muur m? (een straal van q af, loodrecht van de muur weg, raakt geen andere muur)
  function buiten(M, q, m){
    const ks = kantVan(q, m.A, m.B); if (!ks) return false;
    const nx = -(m.B[1] - m.A[1]) / m.L * Math.sign(ks), ny = (m.B[0] - m.A[0]) / m.L * Math.sign(ks), ver = 1e6, eind = [q[0] + nx * ver, q[1] + ny * ver];
    // hangt het symbool op een andere muur (de buitenmuur), dan is m een muur binnen
    if (M.muren.some(w => w !== m && lijnAfstand(q, w.A, w.B) * M.mpp <= w.t / 2 * M.mpp + OPMUUR_M)) return false;
    return !M.muren.some(w => w !== m && snijpunt(q, eind, w.A, w.B));
  }
  // mag deze kruising (van stuk a-b door muur m in punt k) omdat er een uitgang is?
  function bijUitgang(M, a, k){
    const m = k.m;
    return M.uitgangen.some(u => {
      if (lijnAfstand(u.q, m.A, m.B) * M.mpp > UITMUUR_M || Math.hypot(k.x - u.q[0], k.y - u.q[1]) * M.mpp > UITKRUIS_M) return false;
      // het symbool hangt op de muur (binnen de halve muurdikte + OPMUUR_M), aan de kant waar de route vandaan komt (de route gaat
      // van het symbool af naar buiten), of buiten het gebouw (de route gaat door de buitenmuur naar het symbool toe). Een symbool
      // achter een tussenmuur, nog binnen, telt niet: dan loopt de route door de tussenmuur.
      const ks = kantVan(u.q, m.A, m.B), ka = kantVan(a, m.A, m.B);
      return Math.abs(ks) / m.L * M.mpp <= m.t / 2 * M.mpp + OPMUUR_M || Math.sign(ks) === Math.sign(ka) || buiten(M, u.q, m);
    });
  }
  // een knikpunt van de route precies op de hartlijn van een muur: een kruising als de punten ervoor en erna aan weerskanten liggen
  function hoekKruisingen(M, v, w, z){
    const uit = [];
    for (const m of M.muren){
      const kv = kantVan(w, m.A, m.B); if (Math.abs(kv) / m.L > 1e-6) continue;
      const dx = m.B[0] - m.A[0], dy = m.B[1] - m.A[1], u = ((w[0] - m.A[0]) * dx + (w[1] - m.A[1]) * dy) / (m.L * m.L);
      if (u <= EPS || u >= 1 - EPS || inDeur(m, u)) continue;
      if (Math.sign(kantVan(v, m.A, m.B)) * Math.sign(kantVan(z, m.A, m.B)) < 0) uit.push({x: w[0], y: w[1], m});
    }
    return uit;
  }
  function doorMuren(p){
    const M = murenVan(p); if (!M) return [];
    const uit = [];
    for (const r of routes(p)){
      const hier = [];
      for (let i = 0; i + 1 < r.pts.length; i++) for (const k of kruisingen(M, r.pts[i], r.pts[i + 1])) if (!bijUitgang(M, r.pts[i], k)) hier.push({x: k.x, y: k.y});
      for (let i = 1; i + 1 < r.pts.length; i++) for (const k of hoekKruisingen(M, r.pts[i - 1], r.pts[i], r.pts[i + 1])) if (!bijUitgang(M, r.pts[i - 1], k)) hier.push({x: k.x, y: k.y});
      if (hier.length) uit.push({r, waar: hier});
    }
    return uit;
  }

  /* ---------- loopafstand langs de vluchtroutes (zoals een routebeschrijving: hoe ver is het?) ----------
     Van "U bevindt zich hier" naar een punt op een route (hooguit 8 m, en niet door een muur), dan in de looprichting langs de
     route; bij het eind over op een route die daar aansluit (binnen 1 m), tot een (nood)uitgang of de verzamelplaats (eind
     binnen 3 m; het laatste stukje tot het symbool telt mee). De kortste weg telt: Dijkstra over een netwerk van punten op de
     routes (aansluitingen en eindpunten), met de looprichting als richting.
     Het netwerk wordt per gebouwdeel één keer gebouwd (met een raster, zodat aansluitingen zoeken niet kwadratisch is) en bewaard
     zolang routes, symbolen, muren en schaal niet veranderen; per ophanglocatie is het dan alleen nog Dijkstra. Een harde grens aan
     het rekenwerk: daarboven {teGroot: true} ("Loopafstand niet berekend: plan te groot") in plaats van een hangend tabblad.
     Geeft {m, doel, naar, geschat}, {teGroot: true}, of null als je langs de routes nergens uitkomt. */
  const MAX_STAPPEN = 3e6, NETTEN = new WeakMap();
  function segProj(q, a, b){ const dx = b[0] - a[0], dy = b[1] - a[1], L = dx*dx + dy*dy, t = L ? Math.max(0, Math.min(1, ((q[0] - a[0])*dx + (q[1] - a[1])*dy) / L)) : 0; return {t, d: Math.hypot(q[0] - a[0] - t*dx, q[1] - a[1] - t*dy)}; }
  function netwerk(p){
    const r = routes(p), mpp = mPerPx(p);
    const sleutel = JSON.stringify([mpp, p.routes, p.symbols, p.walls, p.openings]);
    const oud = NETTEN.get(p); if (oud && oud.sleutel === sleutel) return oud;
    let stappen = 0; const op = n => (stappen += n) <= MAX_STAPPEN;
    const net = {sleutel, mpp, teGroot: false, M: murenVan(p), info: [], knopen: []};
    NETTEN.set(p, net);
    // raster met de stukken van alle routes (cel ±1 m, groter op een groot gebouwdeel)
    const cel = Math.max(1 / mpp, Math.sqrt((p.w || 1000) * (p.h || 1000) / 2e5)), rooster = new Map(), sl = (i, j) => i * 100003 + j;
    const info = net.info = r.map(x => { const s = [0]; for (let k = 1; k < x.pts.length; k++) s.push(s[k - 1] + Math.hypot(x.pts[k][0] - x.pts[k - 1][0], x.pts[k][1] - x.pts[k - 1][1])); return {x, s, in: []}; });
    for (let xi = 0; xi < info.length; xi++){ const pts = info[xi].x.pts;
      for (let k = 0; k + 1 < pts.length; k++){ const i0 = Math.floor(Math.min(pts[k][0], pts[k + 1][0]) / cel), i1 = Math.floor(Math.max(pts[k][0], pts[k + 1][0]) / cel), j0 = Math.floor(Math.min(pts[k][1], pts[k + 1][1]) / cel), j1 = Math.floor(Math.max(pts[k][1], pts[k + 1][1]) / cel);
        if (!op((i1 - i0 + 1) * (j1 - j0 + 1))){ net.teGroot = true; return net; }
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++){ const c = sl(i, j); let l = rooster.get(c); if (!l) rooster.set(c, l = []); l.push(xi, k); } } }
    // per route het dichtstbijzijnde punt binnen straal (px) rond q: Map(route -> {i, t, d})
    net.dichtbij = (q, straal) => { const uit = new Map(), n = Math.ceil(straal / cel), ci = Math.floor(q[0] / cel), cj = Math.floor(q[1] / cel);
      for (let i = ci - n; i <= ci + n; i++) for (let j = cj - n; j <= cj + n; j++){ const l = rooster.get(sl(i, j)); if (!l) continue; if (!op(l.length)) return null;
        for (let z = 0; z < l.length; z += 2){ const xi = l[z], k = l[z + 1], pts = info[xi].x.pts, pr = segProj(q, pts[k], pts[k + 1]); if (pr.d > straal) continue;
          const b = uit.get(xi); if (!b || pr.d < b.d) uit.set(xi, {i: k, t: pr.t, d: pr.d}); } }
      return uit; };
    const knoop = () => { const k = {id: net.knopen.length, buren: [], doel: null}; net.knopen.push(k); return k; };
    const posOp = (I, pr) => I.s[pr.i] + (I.s[pr.i + 1] - I.s[pr.i]) * pr.t;
    const doelen = (p.symbols || []).filter(s => UIT.includes(s.t) || s.t === 'verzamelplaats');
    // eind van elke route: een doel (met het laatste stukje erbij), en aansluitingen op andere routes binnen 1 m
    net.eind = info.map(I => { const k = knoop(), e = I.x.pts.at(-1);
      let bd = 3 / mpp; for (const d of doelen){ const a = Math.hypot(e[0] - d.x, e[1] - d.y); if (a <= bd){ bd = a; k.doel = {d, rest: a}; } }
      return k; });
    for (let xi = 0; xi < info.length; xi++){ const bij = net.dichtbij(info[xi].x.pts.at(-1), 1 / mpp); if (!bij){ net.teGroot = true; return net; }
      for (const [yi, pr] of bij){ if (yi === xi) continue; const k = knoop(); info[yi].in.push([posOp(info[yi], pr), k]); net.eind[xi].buren.push([k, pr.d]); } }
    // langs elke route: van aansluiting naar aansluiting in de looprichting, de laatste naar het eind
    info.forEach((I, xi) => { const L = I.s.at(-1); I.in.sort((a, b) => a[0] - b[0]);
      I.in.forEach(([pos, kn], k) => { const v = I.in[k + 1]; kn.buren.push(v ? [v[1], v[0] - pos] : [net.eind[xi], L - pos]); }); });
    net.posOp = posOp; net.opnieuw = () => { stappen = 0; };
    return net;
  }
  function loopafstand(p, o){
    if (!o || !routes(p).length) return null;
    const net = netwerk(p); if (net.teGroot) return {teGroot: true}; net.opnieuw();
    // al eens uitgerekend voor deze plek (en dit netwerk)? Dan meteen
    const mk = o.x + ',' + o.y; net.memo = net.memo || new Map(); if (net.memo.has(mk)) return net.memo.get(mk);
    const uitk = loopafstandIn(p, o, net); net.memo.set(mk, uitk); return uitk;
  }
  function loopafstandIn(p, o, net){
    const mpp = net.mpp, M = net.M, info = net.info;
    // begin: elke route binnen 8 m, waar de rechte lijn erheen niet door een muur gaat; instappen op de eerstvolgende aansluiting
    const bij = net.dichtbij([o.x, o.y], 8 / mpp); if (!bij) return {teGroot: true};
    const start = [];
    for (const [xi, pr] of bij){ const I = info[xi], a = I.x.pts[pr.i], b = I.x.pts[pr.i + 1], q = [a[0] + (b[0] - a[0]) * pr.t, a[1] + (b[1] - a[1]) * pr.t];
      if (pr.d > 1e-9 && M && kruisingen(M, [o.x, o.y], q).length) continue;
      const pos = net.posOp(I, pr), v = I.in.find(([s]) => s >= pos - 1e-9);
      start.push(v ? [v[1], pr.d + v[0] - pos] : [net.eind[xi], pr.d + I.s.at(-1) - pos]); }
    if (!start.length) return null;
    // Dijkstra (binaire heap)
    const dist = new Float64Array(net.knopen.length).fill(Infinity), h = [];
    const push = (k, d) => { h.push([d, k]); let i = h.length - 1; while (i){ const q = (i - 1) >> 1; if (h[q][0] <= h[i][0]) break; [h[q], h[i]] = [h[i], h[q]]; i = q; } };
    const pop = () => { const top = h[0], l = h.pop(); if (h.length){ h[0] = l; let i = 0; for (;;){ const a = 2 * i + 1, b = a + 1; let m = i; if (a < h.length && h[a][0] < h[m][0]) m = a; if (b < h.length && h[b][0] < h[m][0]) m = b; if (m === i) break; [h[m], h[i]] = [h[i], h[m]]; i = m; } } return top; };
    for (const [k, d] of start) if (d < dist[k.id]){ dist[k.id] = d; push(k, d); }
    let best = null, stappen = 0;
    while (h.length){ if (++stappen > MAX_STAPPEN) return {teGroot: true};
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
  const TE_GROOT = 'Loopafstand niet berekend: plan te groot.';
  function loopHTML(){
    const rij = []; for (const [p, o] of lijstNu()){ if (!o) continue; const a = loopafstand(p, o); if (a) rij.push([o.name || 'Ophanglocatie', a]); }
    if (!rij.length) return '';
    return `<div class="pc-loop"><h4>Loopafstand langs de vluchtroute</h4><ul>${rij.map(([n, a]) => a.teGroot ? `<li><span>${esc(n)}</span><span class="muted">${TE_GROOT}</span></li>` : `<li><span>${esc(n)}</span><b>${meterTekst(a.m)} m</b> <span class="muted">tot ${esc(a.naar)}${a.geschat ? ' (geschat: schaal niet ingesteld)' : ''}</span></li>`).join('')}</ul></div>`;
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
        <div class="pc-loop-plek"></div>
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
      // de loopafstanden pas na het openen (op een groot plan kost dat even; het venster wacht er niet op)
      setTimeout(() => { const pl = d.querySelector('.pc-loop-plek'); if (pl && d.open) try { pl.outerHTML = loopHTML(); } catch(e){ pl.remove(); } }, 0);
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
  return {punten: (l, d) => l ? punten(l, d) : nu(), venster, knop, magAfdrukken, loopafstand, doorMuren, meterTekst, TE_GROOT};
})();
