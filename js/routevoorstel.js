"use strict";
/* Spirix Plattegrond · vluchtroute voorstellen: de kortste looproute van "U bevindt zich hier" naar de dichtstbijzijnde
   (nood)uitgang, om de muren heen en door de deuren (geen ramen). Een voorstel: het staat gestreept op de kaart tot je het
   overneemt (één stap in Ongedaan maken) of annuleert. Werkt op de getekende muren; zonder muren is er geen voorstel.
   Rekenwijze: een raster van ±15 cm over het gebouwdeel, muren (met een kleine marge) dicht, deuropeningen open; A* met
   8 richtingen (zonder hoeken af te snijden), daarna rechtgetrokken tot zo weinig mogelijk knikpunten.
   Draait na editor.js en plancheck.js. Verandert niets aan het plan tot je "Overnemen" kiest. */
/* global DATA, P, cur:writable, sel:writable, render, renderCanvas:writable, renderProps:writable, pushUndo, markDirty, uid, findEl,
   guessMpx, nmap, RW, flash, flashWarn, esc, NAV, renderTabs */
const ROUTEVOORSTEL = (() => {
  const $ = s => document.querySelector(s);
  const UIT = ['nooduitgang', 'uitgang'];
  const NAAM = {nooduitgang: 'Nooduitgang', uitgang: 'Uitgang'};
  const MARGE_M = 0.1, CEL_M = 0.15, MAX_CELLEN = 600, DOEL_M = 1.2;
  const mPerPx = p => p.scale || (typeof guessMpx === 'function' ? guessMpx(p) : 0.02);
  let voorstel = null;   // {deel, loc, pts, m, naar}

  // het raster: 1 = dicht (muur), 0 = vrij
  function raster(p){
    const mpp = mPerPx(p), cel = Math.max(CEL_M / mpp, Math.max(p.w, p.h) / MAX_CELLEN);
    const nx = Math.ceil(p.w / cel), ny = Math.ceil(p.h / cel), dicht = new Uint8Array(nx * ny);
    const W = p.walls, N = nmap(W), marge = MARGE_M / mpp;
    for (const s of W.segs){
      const A = N.get(s.a), B = N.get(s.b); if (!A || !B) continue;
      const L = Math.hypot(B.x - A.x, B.y - A.y); if (L < 1) continue;
      const u = [(B.x - A.x) / L, (B.y - A.y) / L], r = (s.t || 6) / 2 + marge;   // getekende dikte (niet de schermminimum-dikte: die hangt van de zoom af)
      // de muur zonder de deuropeningen (ramen blijven dicht)
      const gaten = (p.openings || []).filter(o => o.seg === s.id && o.t !== 'raam').map(o => [o.pos * L - o.w / 2, o.pos * L + o.w / 2]).sort((a, b) => a[0] - b[0]);
      const stukken = []; let t = 0;
      for (const [g0, g1] of gaten){ if (g0 > t) stukken.push([t, g0]); t = Math.max(t, g1); }
      if (t < L) stukken.push([t, L]);
      for (const [t0, t1] of stukken){
        // aan een muureinde (hoek, aansluiting) loopt de muur rond door; langs een deur recht af, zodat de opening open blijft
        const e0 = t0 <= 0 ? r : 0, e1 = t1 >= L ? r : 0;
        const xs = [A.x + u[0] * t0, A.x + u[0] * t1], ys = [A.y + u[1] * t0, A.y + u[1] * t1];
        const i0 = Math.max(0, Math.floor((Math.min(...xs) - r) / cel)), i1 = Math.min(nx - 1, Math.ceil((Math.max(...xs) + r) / cel));
        const j0 = Math.max(0, Math.floor((Math.min(...ys) - r) / cel)), j1 = Math.min(ny - 1, Math.ceil((Math.max(...ys) + r) / cel));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++){
          const cx = (i + 0.5) * cel - A.x, cy = (j + 0.5) * cel - A.y, lang = cx * u[0] + cy * u[1], dwars = Math.abs(-cx * u[1] + cy * u[0]);
          if (lang < t0 - e0 || lang > t1 + e1 || dwars > r) continue;
          if (lang < t0 || lang > t1){ const q = lang < t0 ? t0 : t1; if (Math.hypot(lang - q, dwars) > r) continue; }
          dicht[j * nx + i] = 1;
        }
      }
    }
    return {nx, ny, cel, dicht, mpp};
  }
  const vrij = (R, i, j) => i >= 0 && j >= 0 && i < R.nx && j < R.ny && !R.dicht[j * R.nx + i];
  // dichtstbijzijnde vrije cel (als de ophanglocatie op een muur staat)
  function vrijeCel(R, i, j){
    if (vrij(R, i, j)) return [i, j];
    for (let d = 1; d < 40; d++) for (let a = -d; a <= d; a++) for (const [x, y] of [[i + a, j - d], [i + a, j + d], [i - d, j + a], [i + d, j + a]]) if (vrij(R, x, y)) return [x, y];
    return null;
  }
  // kleine binaire heap op kosten
  function heap(){ const a = [], k = [];
    return { get size(){ return a.length; },
      push(v, f){ a.push(v); k.push(f); let i = a.length - 1; while (i){ const p = (i - 1) >> 1; if (k[p] <= k[i]) break; [a[p], a[i]] = [a[i], a[p]]; [k[p], k[i]] = [k[i], k[p]]; i = p; } },
      pop(){ const top = a[0], lv = a.pop(), lk = k.pop(); if (a.length){ a[0] = lv; k[0] = lk; let i = 0;
        for (;;){ const l = 2 * i + 1, r = l + 1; let m = i; if (l < a.length && k[l] < k[m]) m = l; if (r < a.length && k[r] < k[m]) m = r; if (m === i) break; [a[m], a[i]] = [a[i], a[m]]; [k[m], k[i]] = [k[i], k[m]]; i = m; } }
        return top; } }; }
  // rechte lijn tussen twee punten (in cellen) helemaal vrij? (stapjes van een kwart cel)
  function zicht(R, a, b){
    const [x0, y0] = a, [x1, y1] = b, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 4) || 1;
    for (let s = 0; s <= n; s++) if (!vrij(R, Math.floor(x0 + (x1 - x0) * s / n), Math.floor(y0 + (y1 - y0) * s / n))) return false;
    return true;
  }

  // de route zelf: {pts (in tekening-coördinaten), m (lengte in meters), naar (symbool)} of {fout}
  function bereken(p, o){
    if (!p.walls || !p.walls.segs || !p.walls.segs.length) return {fout: 'Er zijn nog geen muren getekend. Een voorstel loopt om de muren heen; teken (of herken) eerst de muren.'};
    const uit = (p.symbols || []).filter(s => UIT.includes(s.t));
    if (!uit.length) return {fout: 'Er staat nog geen nooduitgang op de plattegrond. Zet eerst het symbool Nooduitgang bij de uitgang.'};
    const R = raster(p), c = (x, y) => [Math.floor(x / R.cel), Math.floor(y / R.cel)];
    const st = vrijeCel(R, ...c(o.x, o.y)); if (!st) return {fout: 'De ophanglocatie staat midden in een muur. Zet hem in de ruimte waar hij hangt.'};
    // doel: vrije cellen vlak bij een uitgang
    const doel = new Map(), rd = Math.ceil(DOEL_M / R.mpp / R.cel);
    for (const s of uit){ const [ci, cj] = c(s.x, s.y);
      for (let j = cj - rd; j <= cj + rd; j++) for (let i = ci - rd; i <= ci + rd; i++)
        if (vrij(R, i, j) && Math.hypot((i + 0.5) * R.cel - s.x, (j + 0.5) * R.cel - s.y) <= DOEL_M / R.mpp) doel.set(j * R.nx + i, s); }
    if (!doel.size) return {fout: 'Bij de nooduitgang is geen vrije ruimte: staat het symbool midden in een muur?'};
    const h = (i, j) => { let m = Infinity; for (const s of uit){ const d = Math.hypot(i - s.x / R.cel, j - s.y / R.cel) - DOEL_M / R.mpp / R.cel; if (d < m) m = d; } return Math.max(0, m); };
    const n = R.nx * R.ny, g = new Float64Array(n).fill(Infinity), van = new Int32Array(n).fill(-1), q = heap();
    const s0 = st[1] * R.nx + st[0]; g[s0] = 0; q.push(s0, h(...st));
    const D = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
    let eind = -1;
    while (q.size){
      const k = q.pop(), i = k % R.nx, j = (k - i) / R.nx;
      if (doel.has(k)){ eind = k; break; }
      for (const [di, dj, w] of D){ const x = i + di, y = j + dj; if (!vrij(R, x, y)) continue;
        if (di && dj && (!vrij(R, i + di, j) || !vrij(R, i, j + dj))) continue;   // geen hoek afsnijden langs een muur
        const kk = y * R.nx + x, ng = g[k] + w; if (ng < g[kk]){ g[kk] = ng; van[kk] = k; q.push(kk, ng + h(x, y)); } }
    }
    if (eind < 0) return {fout: 'Er is geen doorgang naar een nooduitgang gevonden: zitten er deuren in de muren tussen deze plek en de uitgang?'};
    // het pad terug, dan rechttrekken
    const cellen = []; for (let k = eind; k >= 0; k = van[k]) cellen.push([k % R.nx + 0.5, Math.floor(k / R.nx) + 0.5]);
    cellen.reverse();
    const kort = [cellen[0]]; let a = 0;
    while (a < cellen.length - 1){ let b = cellen.length - 1; while (b > a + 1 && !zicht(R, cellen[a], cellen[b])) b--; kort.push(cellen[b]); a = b; }
    const pts = kort.map(([x, y]) => [Math.round(x * R.cel), Math.round(y * R.cel)]);
    if (vrij(R, ...c(o.x, o.y)) && zicht(R, [o.x / R.cel, o.y / R.cel], kort[1] || kort[0])) pts[0] = [Math.round(o.x), Math.round(o.y)];
    let m = 0; for (let i = 1; i < pts.length; i++) m += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * R.mpp;
    return {pts, m, naar: doel.get(eind)};
  }

  /* ---------- op de kaart: gestreept voorstel + balk met Overnemen / Annuleren ---------- */
  function tekenVoorstel(){
    const L = document.querySelector('#cv #L'); if (!L) return;
    const oud = L.querySelector('#rvLaag'); if (oud) oud.remove();
    if (!voorstel || DATA.parts[voorstel.deel] !== P()) return;
    const w = RW(), pts = voorstel.pts.map(q => q.join(',')).join(' ');
    L.insertAdjacentHTML('beforeend', `<g id="rvLaag" style="pointer-events:none"><polyline points="${pts}" fill="none" stroke="#7fcf98" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" opacity=".55"/>
      <polyline points="${pts}" fill="none" stroke="#0E5A3C" stroke-width="${Math.max(3, w / 6)}" stroke-dasharray="${w / 1.5} ${w / 2.5}" stroke-linejoin="round"/></g>`);
  }
  function balk(){
    let b = $('#rvBalk');
    if (!voorstel){ if (b) b.remove(); return; }
    if (!b){ b = document.createElement('div'); b.id = 'rvBalk'; b.className = 'rv-balk'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Voorgestelde vluchtroute'); ($('#stage') || document.body).appendChild(b); }
    const m = voorstel.m < 10 ? voorstel.m.toFixed(1).replace('.', ',') : String(Math.round(voorstel.m));
    b.innerHTML = `<span><b>Voorgestelde vluchtroute</b> · ${m} m naar ${esc(NAAM[voorstel.naar.t] || 'de uitgang')}, om de muren heen en door de deuren. Klopt hij? Neem hem over, of teken hem zelf.</span>
      <span class="rv-kn"><button class="btn" type="button" data-rv="nee">Annuleren</button><button class="btn primary" type="button" data-rv="ja">Overnemen</button></span>`;
    b.querySelector('[data-rv=ja]').onclick = overnemen; b.querySelector('[data-rv=nee]').onclick = annuleren;
    b.querySelector('[data-rv=ja]').focus();
  }
  function annuleren(){ voorstel = null; tekenVoorstel(); balk(); }
  function overnemen(){
    if (!voorstel) return; const v = voorstel, p = DATA.parts[v.deel]; voorstel = null; balk();
    pushUndo(); const id = uid('r'); p.routes.push({id, pts: v.pts.map(q => q.slice())});
    if (DATA.parts[cur] !== p){ cur = v.deel; try { renderTabs(); } catch(e){} }
    sel = [id]; markDirty(); render();
    try { flash('Vluchtroute overgenomen. Pas hem gerust aan; Ctrl+Z haalt hem weg.'); } catch(e){}
  }
  // het voorstel maken en laten zien voor ophanglocatie locId (op het gebouwdeel waar die staat)
  function toon(locId){
    const i = DATA.parts.findIndex(p => (p.locations || []).some(o => o.id === locId)); if (i < 0) return {fout: 'Ophanglocatie niet gevonden.'};
    const p = DATA.parts[i], o = p.locations.find(x => x.id === locId), r = bereken(p, o);
    if (i !== cur){ const t = document.querySelector(`#tabs .tab[data-i="${i}"]`); if (t) t.click(); else { cur = i; try { renderTabs(); } catch(e){} } }
    if (r.fout){ voorstel = null; balk(); sel = [locId]; render(); try { flashWarn(r.fout); } catch(e){} return r; }
    voorstel = {deel: i, loc: locId, pts: r.pts, m: r.m, naar: r.naar};
    sel = [locId]; render(); balk();
    // het hele voorstel in beeld (met wat ruimte), niet verder in dan 200%
    try { const xs = r.pts.map(q => q[0]), ys = r.pts.map(q => q[1]);
      if (NAV.zoomNaarVak) NAV.zoomNaarVak(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), 120, 2); } catch(e){}
    return r;
  }

  // in het paneel van een ophanglocatie: "Vluchtroute voorstellen"
  function knopInPaneel(){
    const el = $('#props'); if (!el || sel.length !== 1) return;
    const [k, o] = findEl(sel[0]); if (k !== 'locations' || !o) return;
    const sec = el.querySelector('.sec'); if (!sec || sec.querySelector('#rvKnop')) return;
    sec.insertAdjacentHTML('beforeend', `<div class="field rv-veld"><button class="btn" type="button" id="rvKnop">Vluchtroute voorstellen</button>
      <span class="muted">De kortste route van hier naar de dichtstbijzijnde nooduitgang, om de muren heen. Je ziet hem eerst als voorstel.</span></div>`);
    el.querySelector('#rvKnop').onclick = () => toon(o.id);
  }

  (function init(){
    const rc = renderCanvas; renderCanvas = function(){ const r = rc.apply(this, arguments); tekenVoorstel(); return r; };   // eslint-disable-line no-global-assign
    const rp = renderProps; renderProps = function(){ const r = rp.apply(this, arguments); try { knopInPaneel(); } catch(e){} return r; };   // eslint-disable-line no-global-assign
    // Esc annuleert het voorstel (niet in een tekstveld, niet als er een venster open is)
    document.addEventListener('keydown', ev => {
      if (!voorstel || ev.key !== 'Escape' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.querySelector('dialog[open]')) return;
      ev.preventDefault(); ev.stopImmediatePropagation(); annuleren();
    }, true);
  })();
  return {bereken, toon, overnemen, annuleren, get voorstel(){ return voorstel; }};
})();
