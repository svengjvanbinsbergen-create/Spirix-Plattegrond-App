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
     Een route die een getekende muur kruist waar geen deuropening is (een raam telt als muur). Bij een (nood)uitgang
     (binnen UIT_M) niet: daar staat vaak alleen het symbool en geen getekende deur. Geeft per route de kruisingen. */
  const UIT_M = 1.2;
  function snijpunt(a, b, c, d){
    const r = [b[0] - a[0], b[1] - a[1]], q = [d[0] - c[0], d[1] - c[1]], n = r[0] * q[1] - r[1] * q[0]; if (Math.abs(n) < 1e-9) return null;
    const w = [c[0] - a[0], c[1] - a[1]], t = (w[0] * q[1] - w[1] * q[0]) / n, u = (w[0] * r[1] - w[1] * r[0]) / n;
    return t > 1e-6 && t < 1 - 1e-6 && u >= 0 && u <= 1 ? {t, u, x: a[0] + t * r[0], y: a[1] + t * r[1]} : null;
  }
  function doorMuren(p){
    const W = p.walls; if (!W || !Array.isArray(W.segs) || !W.segs.length || typeof nmap !== 'function') return [];   // eslint-disable-line no-undef
    const N = nmap(W), mpp = mPerPx(p), uit = [], deuren = (p.symbols || []).filter(s => UIT.includes(s.t)), bijUit = q => deuren.some(d => Math.hypot(q.x - d.x, q.y - d.y) * mpp <= UIT_M);   // eslint-disable-line no-undef
    const muren = W.segs.map(sg => { const A = N.get(sg.a), B = N.get(sg.b); if (!A || !B) return null; const L = Math.hypot(B.x - A.x, B.y - A.y); if (L < 1e-6) return null;
      // deuropeningen (geen ramen) als stukken langs de muur, met een kleine marge
      const gaten = (p.openings || []).filter(o => o.seg === sg.id && o.t !== 'raam').map(o => [(o.pos * L - o.w / 2) / L - 0.02 / (L * mpp), (o.pos * L + o.w / 2) / L + 0.02 / (L * mpp)]);
      return {A: [A.x, A.y], B: [B.x, B.y], gaten, ramen: (p.openings || []).some(o => o.seg === sg.id && o.t === 'raam')}; }).filter(Boolean);
    for (const r of routes(p)){
      const hier = [];
      for (let i = 0; i + 1 < r.pts.length; i++) for (const m of muren){
        const x = snijpunt(r.pts[i], r.pts[i + 1], m.A, m.B); if (!x) continue;
        if (m.gaten.some(([g0, g1]) => x.u >= g0 && x.u <= g1) || bijUit(x)) continue;
        hier.push({x: x.x, y: x.y});
      }
      if (hier.length) uit.push({r, waar: hier});
    }
    return uit;
  }

  /* ---------- loopafstand langs de vluchtroutes (zoals een routebeschrijving: hoe ver is het?) ----------
     Van "U bevindt zich hier" naar het dichtstbijzijnde punt van een route (hooguit 8 m), dan in de looprichting langs de route,
     bij het eind over op een route die daar aansluit (binnen 1 m), tot een (nood)uitgang of de verzamelplaats (binnen 3 m).
     De kortste mogelijkheid telt. Geeft {m, doel, naar} (m in meter) of null als je langs de routes nergens uitkomt. */
  function projectie(q, pts){
    let best = {d: Infinity, i: 0, t: 0};
    for (let i = 0; i + 1 < pts.length; i++){ const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L = dx*dx + dy*dy;
      const t = L ? Math.max(0, Math.min(1, ((q[0] - a[0])*dx + (q[1] - a[1])*dy) / L)) : 0, d = Math.hypot(q[0] - a[0] - t*dx, q[1] - a[1] - t*dy);
      if (d < best.d) best = {d, i, t}; }
    return best;
  }
  const restVan = (pts, i, t) => { const a = pts[i], b = pts[i + 1]; let L = Math.hypot(b[0] - a[0], b[1] - a[1]) * (1 - t); for (let k = i + 1; k + 1 < pts.length; k++) L += Math.hypot(pts[k + 1][0] - pts[k][0], pts[k + 1][1] - pts[k][1]); return L; };
  function loopafstand(p, o){
    const r = routes(p), mpp = mPerPx(p); if (!r.length || !o) return null;
    const doelen = (p.symbols || []).filter(s => UIT.includes(s.t) || s.t === 'verzamelplaats');
    const naast = q => { let b = null, bd = 3 / mpp; for (const d of doelen){ const a = Math.hypot(q[0] - d.x, q[1] - d.y); if (a <= bd){ b = d; bd = a; } } return b; };
    let best = null;
    // vanaf een punt op route x (segment i, fractie t): kortste weg naar een doel (px), routes niet twee keer
    const verder = (x, i, t, gehad, diepte) => {
      const eind = x.pts.at(-1), L = restVan(x.pts, i, t), d = naast(eind);
      let b = d ? {px: L, doel: d} : null;
      if (diepte > 40) return b;
      for (const y of r){ if (gehad.has(y)) continue; const pr = projectie(eind, y.pts); if (pr.d * mpp > 1) continue;
        const v = verder(y, pr.i, pr.t, new Set([...gehad, y]), diepte + 1); if (v && (!b || L + pr.d + v.px < b.px)) b = {px: L + pr.d + v.px, doel: v.doel}; }
      return b;
    };
    for (const x of r){ const pr = projectie([o.x, o.y], x.pts); if (pr.d * mpp > 8) continue;
      const v = verder(x, pr.i, pr.t, new Set([x]), 0); if (v && (!best || pr.d + v.px < best.px)) best = {px: pr.d + v.px, doel: v.doel}; }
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
        wat: 'Laat de route door een deuropening lopen, of zet de deur in de muur (Muren en deuren bewerken › Deur). Een raam telt als muur. Bij een (nood)uitgang telt het niet: daar mag de route door de buitenmuur.'});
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
