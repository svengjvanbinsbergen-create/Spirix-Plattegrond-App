"use strict";
/* Spirix Plattegrond · navigeren, selecteren en kopiëren op de tekentafel, zoals in Figma en tldraw.
   Draait na js/editor.js (en js/blad.js) en gebruikt diens functies en variabelen; de haakjes in de tekentafel zelf staan in
   tools/editor_reparaties.py (punt 7).
   - Touchpad: twee vingers schuiven = kaart verschuiven; knijpen of Ctrl+scrollen = zoomen rond de aanwijzer.
   - Muiswiel: zoomt rond de aanwijzer (zoals altijd in deze app); Shift+wiel schuift opzij.
   - Spatie+slepen of de middelste muisknop verschuift de kaart; de aanwijzer wordt een handje.
   - Ctrl + / Ctrl − zoomen, Ctrl 0 = passend, Shift+1 = alles in beeld, Shift+2 = naar de selectie. Het percentage rechtsonder
     opent een menu met dezelfde keuzes.
   - Ctrl+C / Ctrl+X / Ctrl+V kopiëren, knippen en plakken; Ctrl+Shift+V plakt op dezelfde plek, ook op een ander gebouwdeel.
     Rechtermuisknop op de kaart geeft een menu met deze keuzes.
   Sneltoetsen werken nooit in een tekstveld, niet in een open dialoog en niet in het afdrukscherm (dat heeft eigen zoomtoetsen). */
/* global DATA, MODE, P, cv, view, sel:writable, cur, tool, drag, spaceDown:writable, VIEWMODE, wallEdit, findEl, clone, uid, pushUndo, render,
   flash, flashWarn, nmap, openGeo, nearestSeg, tEff, objAABB, setWallEdit, bkOn, delSel, duplicate, selectAll, kpx, VR, rotPt, fit, toView,
   toMapF, setTool, applyView, SZ, Bewaren, esc */

const NAV = (() => {
  const $ = s => document.querySelector(s);
  const ZOOM_MAX = 16, STAP = 1.3;   // 1600%; Ctrl + en de knoppen zoomen per 1,3×
  const N = {};

  /* ---------- zoomen ---------- */
  // zoom = schermpixels per tekeningpixel (100% = één pixel van de tekening is één pixel op het scherm)
  function maat(){ const r = cv.getBoundingClientRect(); return [r.width || 1000, r.height || 700, r]; }
  function zoomNu(){ const v = view[P().id], [W, H] = maat(); return v ? Math.min(W / v.w, H / v.h) : 1; }
  function zoomMin(){ const p = P(), [W] = maat(); return Math.min(W / (Math.max(p.w, p.h) * 6), 0.02); }   // hooguit 6× de tekening in beeld
  // zoom naar z; het punt onder (cx, cy) op het scherm blijft staan (zonder punt: het midden)
  function zoomOp(z, cx, cy){
    const v = view[P().id]; if (!v) return;
    const [W, H, r] = maat(); if (cx == null){ cx = r.left + W / 2; cy = r.top + H / 2; }
    z = Math.min(ZOOM_MAX, Math.max(zoomMin(), z));
    const m = toView({clientX: cx, clientY: cy}), k = zoomNu() / z;
    if (!isFinite(k) || k <= 0) return;
    v.x = m[0] - (m[0] - v.x) * k; v.y = m[1] - (m[1] - v.y) * k; v.w *= k; v.h *= k; applyView();
  }
  // vak in tekeningcoördinaten in beeld brengen (de draaiing van de weergave telt mee); pad = rand in schermpixels
  function zoomNaarVak(x0, y0, x1, y1, pad, maxZ){
    const p = P(), th = VR(), h = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(q => rotPt(p, q[0], q[1], th));
    const xs = h.map(q => q[0]), ys = h.map(q => q[1]), a = Math.min(...xs), b = Math.max(...xs), c = Math.min(...ys), d = Math.max(...ys);
    const [W, H] = maat(); let z = Math.min((W - 2 * pad) / Math.max(b - a, 1), (H - 2 * pad - 30) / Math.max(d - c, 1));   // 30 = de hulpregel onderaan
    z = Math.min(maxZ || ZOOM_MAX, Math.max(zoomMin(), z));
    const vw = W / z, vh = H / z; view[p.id] = {x: (a + b) / 2 - vw / 2, y: (c + d) / 2 - vh / 2 + 15 / z, w: vw, h: vh}; applyView();
  }
  // omhullende van onderdelen (ids: Set) of van alles op dit gebouwdeel (ids = null)
  function vakVan(p, ids){
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const neem = (x, y) => { if (!isFinite(x) || !isFinite(y)) return; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    const wil = id => !ids || ids.has(id), half = SZ() / 2;
    for (const k of ['symbols', 'labels', 'locations']) for (const e of (p[k] || [])) if (wil(e.id)){ neem(e.x - half, e.y - half); neem(e.x + half, e.y + half); }
    for (const r of (p.routes || [])) if (wil(r.id)) for (const q of r.pts) neem(q[0], q[1]);
    for (const a of (p.areas || [])) if (wil(a.id)){ neem(a.x, a.y); neem(a.x + a.w, a.y + a.h); }
    if (bkOn()){
      for (const o of (p.objects || [])) if (wil(o.id)){ const b = objAABB(o); neem(b.x0, b.y0); neem(b.x1, b.y1); }
      if (p.walls){ const Nm = nmap(p.walls);
        for (const s of p.walls.segs) if (wil(s.id)) for (const id of [s.a, s.b]){ const n = Nm.get(id); if (n) neem(n.x, n.y); }
        if (ids) for (const n of p.walls.nodes) if (ids.has(n.id)) neem(n.x, n.y);
        for (const o of (p.openings || [])) if (wil(o.id)){ const g = openGeo(p, o, Nm); if (g){ neem(g.cx - o.w / 2, g.cy - o.w / 2); neem(g.cx + o.w / 2, g.cy + o.w / 2); } } }
    }
    return x0 <= x1 ? {x0, y0, x1, y1} : null;
  }
  function zoomAlles(){ const p = P(), b = vakVan(p, null);
    zoomNaarVak(Math.min(0, b ? b.x0 : 0), Math.min(0, b ? b.y0 : 0), Math.max(p.w, b ? b.x1 : 0), Math.max(p.h, b ? b.y1 : 0), 40); }
  function zoomSelectie(){
    if (!sel.length){ flash('Selecteer eerst iets; Shift+2 zoomt daar naartoe.'); return; }
    const b = vakVan(P(), new Set(sel)); if (!b) return;
    zoomNaarVak(b.x0, b.y0, b.x1, b.y1, 80, Math.max(4, zoomNu()));   // niet verder dan 400% (tenzij je al verder was)
  }
  N.zoomOp = zoomOp; N.zoomNu = zoomNu; N.zoomAlles = zoomAlles; N.zoomSelectie = zoomSelectie;
  window.zoomBy = f => zoomOp(zoomNu() / f);   // de knoppen + en − van de tekentafel: f > 1 = uitzoomen

  /* ---------- wiel, touchpad en knijpen ---------- */
  // Een muiswiel geeft grote, hele stappen zonder zijwaartse beweging; een touchpad kleine of zijwaartse. Binnen één beweging
  // (tot 300 ms stilte) blijft de keuze staan, zodat een snelle veeg op het touchpad niet halverwege gaat zoomen.
  let wielSoort = null, wielT = 0;
  function isMuis(ev){
    const nu = performance.now(); if (nu - wielT > 300) wielSoort = null; wielT = nu;
    if (!wielSoort){ const ay = Math.abs(ev.deltaY), ax = Math.abs(ev.deltaX);
      wielSoort = ev.deltaMode !== 0 || (ax === 0 && ay >= 40 && Math.abs(ay - Math.round(ay)) < 1e-6) ? 'muis' : 'pad'; }
    return wielSoort === 'muis';
  }
  const px = (ev, d) => d * (ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 600 : 1);
  function zoomFactor(ev){
    const dy = px(ev, ev.deltaY);
    if (Math.abs(dy) >= 40) return dy > 0 ? 1 / 1.15 : 1.15;   // muiswiel (met Ctrl): vaste stap
    return Math.exp(-dy / 100);                                // knijpen: vloeiend
  }
  N.isMuis = isMuis; N.zoomFactor = zoomFactor;
  cv.addEventListener('wheel', ev => {
    ev.preventDefault(); sluitMenus();
    if (ev.ctrlKey || ev.metaKey){ zoomOp(zoomNu() * zoomFactor(ev), ev.clientX, ev.clientY); return; }   // knijpen geeft ctrlKey
    if (!ev.shiftKey && isMuis(ev)){ zoomOp(zoomNu() * (ev.deltaY > 0 ? 1 / 1.15 : 1.15), ev.clientX, ev.clientY); return; }
    let dx = px(ev, ev.deltaX), dy = px(ev, ev.deltaY); if (ev.shiftKey && !dx){ dx = dy; dy = 0; }
    const v = view[P().id], k = 1 / zoomNu(); if (!v) return; v.x += dx * k; v.y += dy * k; applyView();
  }, {passive: false});
  // Safari op de Mac: knijpen komt als gesture-gebeurtenis
  let gz = null;
  cv.addEventListener('gesturestart', ev => { ev.preventDefault(); gz = zoomNu(); });
  cv.addEventListener('gesturechange', ev => { ev.preventDefault(); if (gz) zoomOp(gz * ev.scale, ev.clientX, ev.clientY); });
  cv.addEventListener('gestureend', ev => { ev.preventDefault(); gz = null; });
  // middelste muisknop: geen automatisch scrollen van de browser (Windows), de tekentafel verschuift dan zelf
  cv.addEventListener('mousedown', ev => { if (ev.button === 1) ev.preventDefault(); });

  /* ---------- spatie = handje ---------- */
  const tikt = () => { const a = document.activeElement; return !!a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable); };
  function ruimte(aan){ cv.classList.toggle('ruimte', aan); }
  document.addEventListener('keydown', ev => { if (ev.key === ' ' && !tikt() && $('#printView').hidden && $('#home').hidden && !document.querySelector('dialog[open]')) ruimte(true); });
  document.addEventListener('keyup', ev => { if (ev.key === ' ') ruimte(false); });
  window.addEventListener('blur', () => { spaceDown = false; ruimte(false); });

  /* ---------- zoompercentage en menu ---------- */
  const ZM = [['in', 'Inzoomen', 'Ctrl +'], ['uit', 'Uitzoomen', 'Ctrl −'], ['fit', 'Passend maken', 'Ctrl 0'], ['alles', 'Alles in beeld', 'Shift 1'], ['sel', 'Naar selectie', 'Shift 2'],
    null, ['50', '50%'], ['100', '100%'], ['200', '200%']];
  function zoomActie(a){
    if (a === 'in') zoomOp(zoomNu() * STAP); else if (a === 'uit') zoomOp(zoomNu() / STAP);
    else if (a === 'fit') fit(); else if (a === 'alles') zoomAlles(); else if (a === 'sel') zoomSelectie();
    else if (/^\d+$/.test(a)) zoomOp(+a / 100);
  }
  N.zoomActie = zoomActie;
  N.toonZoom = () => { const b = $('#zPct'); if (b) b.textContent = Math.round(zoomNu() * 100) + '%'; };
  function menuHTML(items){
    return items.map(it => it ? `<button type="button" role="menuitem" data-m="${it[0]}"${it[3] ? ' disabled' : ''}><span>${esc(it[1])}</span>${it[2] ? `<kbd>${esc(it[2])}</kbd>` : ''}</button>` : '<hr>').join('');
  }
  let menuEl = null;
  function sluitMenus(){ if (menuEl){ menuEl.remove(); menuEl = null; const z = $('#zPct'); if (z) z.setAttribute('aria-expanded', 'false'); } }
  function openMenu(items, plek, kies, label){
    sluitMenus();
    const m = document.createElement('div'); m.className = 'navmenu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', label);
    m.innerHTML = menuHTML(items); document.body.appendChild(m); menuEl = m;
    const r = m.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    let x = plek.x, y = plek.y; if (plek.links) x -= r.width; if (plek.boven) y -= r.height;
    m.style.left = Math.max(8, Math.min(W - r.width - 8, x)) + 'px'; m.style.top = Math.max(8, Math.min(H - r.height - 8, y)) + 'px';
    m.addEventListener('click', ev => { const b = ev.target.closest('button[data-m]'); if (!b || b.disabled) return; sluitMenus(); kies(b.dataset.m); });
    m.addEventListener('keydown', ev => {
      const knop = [...m.querySelectorAll('button:not([disabled])')], i = knop.indexOf(document.activeElement);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp'){ ev.preventDefault(); const n = knop.length; knop[(i + (ev.key === 'ArrowDown' ? 1 : n - 1) + n) % n].focus(); }
    });
    const eerste = m.querySelector('button:not([disabled])'); if (eerste) eerste.focus({preventScroll: true});
    return m;
  }
  N.sluitMenus = sluitMenus; N.menu = openMenu; N.menuOpen = () => !!menuEl;
  document.addEventListener('pointerdown', ev => { if (menuEl && !menuEl.contains(ev.target) && !(ev.target.closest && ev.target.closest('#zPct,#pvZoom'))) sluitMenus(); }, true);
  // Esc sluit eerst een open menu (en niet ook het afdrukscherm of de selectie)
  window.addEventListener('keydown', ev => { if (menuEl && ev.key === 'Escape'){ ev.preventDefault(); ev.stopImmediatePropagation(); sluitMenus(); } }, true);
  window.addEventListener('resize', () => { sluitMenus(); N.toonZoom(); });
  { const z = $('#zPct');
    if (z) z.onclick = () => { if (menuEl){ sluitMenus(); return; } const r = z.getBoundingClientRect();
      openMenu(ZM.map(it => it && it[0] === 'sel' && !sel.length ? [...it, true] : it), {x: r.left - 6, y: r.bottom, links: true, boven: true}, zoomActie, 'Zoom');
      z.setAttribute('aria-expanded', 'true'); }; }

  /* ---------- kopiëren en plakken ---------- */
  // Het klembord staat in het geheugen én in localStorage, zodat je ook in een ander tabblad of project kunt plakken.
  // Plakken is altijd één stap in Ongedaan maken; het bewaren (ook met twee tabbladen) gaat zoals bij elke andere wijziging.
  const KB = 'spirix-plattegrond-klembord', PFX = {symbols: 's', routes: 'r', areas: 'a', labels: 'l', locations: 'o', objects: 'x', segs: 'w', nodes: 'n', openings: 'd'};
  const LIJST = ['symbols', 'routes', 'areas', 'labels', 'locations'];
  let klembord = null;
  function leesKlembord(){
    let K = klembord;
    try { const s = localStorage.getItem(KB); if (s){ const o = JSON.parse(s); if (o && o.v === 1 && (!K || o.t > K.t)) K = o; } } catch(e){}
    if (K && klembord && K.t === klembord.t) K = klembord;   // zelfde inhoud: de teller voor herhaald plakken uit het geheugen
    return K;
  }
  function telItems(it){ return Object.keys(PFX).filter(k => k !== 'nodes').reduce((n, k) => n + (it[k] || []).length, 0); }
  function kopieer(knip){
    if (!sel.length){ flash('Selecteer eerst wat je wilt kopiëren.'); return false; }
    const p = P(), ids = new Set(sel), it = {};
    for (const k of Object.keys(PFX)) it[k] = [];
    for (const id of sel){ const [k, e] = findEl(id); if (e && LIJST.includes(k)) it[k].push(clone(e)); }
    if (bkOn()){
      for (const o of (p.objects || [])) if (ids.has(o.id)) it.objects.push(clone(o));
      if (p.walls){ const Nm = nmap(p.walls), nodes = new Set();
        for (const s of p.walls.segs) if (ids.has(s.id)){ it.segs.push(clone(s)); nodes.add(s.a); nodes.add(s.b); }
        for (const id of nodes){ const n = Nm.get(id); if (n) it.nodes.push(clone(n)); }
        for (const o of (p.openings || [])) if (ids.has(o.id)){ const g = openGeo(p, o, Nm); if (!g) continue; const c = clone(o); c._x = g.cx; c._y = g.cy; it.openings.push(c); } }
    }
    const n = telItems(it); if (!n){ flash('Hier valt niets te kopiëren. Selecteer symbolen, routes, teksten, muren of machines.'); return false; }
    const b = vakVan(p, ids), q = DATA.parts[cur];
    klembord = {v: 1, t: Date.now(), mode: MODE, project: Bewaren.id, van: q.id, vanNaam: q.name || '', vak: b, items: it, n, keer: 0};
    try { localStorage.setItem(KB, JSON.stringify(klembord)); } catch(e){}
    if (knip){ delSel(); flash(`${n === 1 ? '1 onderdeel' : n + ' onderdelen'} geknipt. Ctrl+V plakt; Ctrl+Z zet het terug.`); }
    else flash(`${n === 1 ? '1 onderdeel' : n + ' onderdelen'} gekopieerd. Ctrl+V plakt; Ctrl+Shift+V plakt op dezelfde plek, ook op een ander gebouwdeel.`);
    return true;
  }
  // hoe: 'auto' (Ctrl+V), 'plek' (op dezelfde plek, Ctrl+Shift+V) of 'hier' (rechtermuisknop: waar je klikte; pt in tekeningcoördinaten)
  function plak(hoe, pt){
    if (VIEWMODE) return false;
    const K = leesKlembord();
    if (!K){ flash('Er is nog niets gekopieerd. Selecteer iets en druk op Ctrl+C.'); return false; }
    if (K.mode !== MODE){ flashWarn(K.mode === 'cal' ? 'Dit is gekopieerd in de brandweerversie. Plak het daar, of kopieer iets uit de ontruimingsplattegrond.' : 'Dit is gekopieerd in de ontruimingsplattegrond. Plak het daar, of kopieer iets uit de brandweerversie.'); return false; }
    const p = P(), it = K.items, zelfde = K.project === Bewaren.id && K.van === DATA.parts[cur].id, b = K.vak;
    const bouw = !!(it.segs.length || it.objects.length || it.openings.length);
    if (bouw && !bkOn()){ flashWarn('Muren, deuren en machines plak je in de ontruimingsplattegrond.'); return false; }
    let dx = 0, dy = 0;
    if (hoe === 'hier' && pt && b){ dx = Math.round(pt[0] - (b.x0 + b.x1) / 2); dy = Math.round(pt[1] - (b.y0 + b.y1) / 2); }
    else if (hoe === 'auto' && b){
      const nogDaar = zelfde && LIJST.concat(['objects', 'segs', 'openings']).some(k => it[k].some(e => findEl(e.id)[1]));
      if (nogDaar){ K.keer = (K.keer || 0) + 1; dx = dy = 40 * K.keer; }   // het origineel staat er nog: een stukje verschoven, elke keer verder
      else { const v = view[p.id], th = VR(), m = rotPt(p, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, th);
        if (v && !(m[0] > v.x && m[0] < v.x + v.w && m[1] > v.y && m[1] < v.y + v.h)){   // valt buiten beeld: in het midden van het scherm
          const c = rotPt(p, v.x + v.w / 2, v.y + v.h / 2, -th); dx = Math.round(c[0] - (b.x0 + b.x1) / 2); dy = Math.round(c[1] - (b.y0 + b.y1) / 2); } }
    }
    pushUndo();
    const nieuw = [], ver = (x, y) => [Math.round((x + dx) * 10) / 10, Math.round((y + dy) * 10) / 10];
    for (const k of LIJST) for (const e0 of it[k]){
      if (k === 'locations' && MODE === 'cal') continue;
      const e = clone(e0); e.id = uid(PFX[k]);
      if (Array.isArray(e.pts)) e.pts = e.pts.map(q => ver(q[0], q[1])); else if (typeof e.x === 'number'){ [e.x, e.y] = ver(e.x, e.y); }
      if (k === 'locations'){ const naam = String(e.name || '');
        e.name = zelfde ? naam + ' (kopie)' : K.vanNaam && naam.startsWith(K.vanNaam) ? (p.name || '') + naam.slice(K.vanNaam.length) : naam; }
      p[k].push(e); nieuw.push(e.id); }
    let zonderMuur = 0;
    if (bkOn()){
      if (it.objects.length){ if (!Array.isArray(p.objects)) p.objects = [];
        for (const o0 of it.objects){ const o = clone(o0); o.id = uid('x'); [o.x, o.y] = ver(o.x, o.y); p.objects.push(o); nieuw.push(o.id); } }
      const segMap = {};
      if (it.segs.length){ if (!p.walls) p.walls = {nodes: [], segs: []}; const nm = {};
        for (const n0 of it.nodes){ const n = {id: uid('n')}; [n.x, n.y] = ver(n0.x, n0.y); p.walls.nodes.push(n); nm[n0.id] = n.id; }
        for (const s0 of it.segs){ if (!nm[s0.a] || !nm[s0.b]) continue; const s = clone(s0); s.id = uid('w'); s.a = nm[s0.a]; s.b = nm[s0.b]; p.walls.segs.push(s); segMap[s0.id] = s.id; nieuw.push(s.id); } }
      for (const o0 of it.openings){
        const o = clone(o0), x = o0._x + dx, y = o0._y + dy; delete o._x; delete o._y; o.id = uid('d');
        if (segMap[o0.seg]) o.seg = segMap[o0.seg];   // de muur is meegekopieerd
        else {   // los gekopieerd: op de muur die daar ligt (zo plak je een deur op dezelfde plek op een andere verdieping)
          const s = p.walls && nearestSeg(p.walls, x, y, Math.max(tEff(s0T(p, o0)) , 12)), Nm = s && nmap(p.walls), A = s && Nm.get(s.a), B = s && Nm.get(s.b);
          if (!A || !B){ zonderMuur++; continue; }
          const L = Math.hypot(B.x - A.x, B.y - A.y); if (L < (o.w || 0) + 2){ zonderMuur++; continue; }
          const f = ((x - A.x) * (B.x - A.x) + (y - A.y) * (B.y - A.y)) / (L * L), hw = (o.w || 0) / 2 / L;
          o.seg = s.id; o.pos = Math.min(1 - hw, Math.max(hw, f)); }
        if (!Array.isArray(p.openings)) p.openings = [];
        p.openings.push(o); nieuw.push(o.id); }
      if ((it.segs.length || it.openings.length) && !wallEdit) setWallEdit(true, true);
    }
    if (tool !== 'select') setTool('select');
    sel = nieuw; render();
    const n = nieuw.length, wat = n === 1 ? '1 onderdeel' : n + ' onderdelen';
    if (!n){ flashWarn('Er is niets geplakt: er lag geen muur op de plek van de deur of het raam.'); return false; }
    if (zonderMuur) flashWarn(`${wat} geplakt. ${zonderMuur === 1 ? '1 deur of raam' : zonderMuur + ' deuren of ramen'} niet: daar ligt geen muur. Ctrl+Z maakt het plakken ongedaan.`);
    else flash(`${wat} geplakt${hoe === 'plek' ? ' op dezelfde plek' : ''}. Ctrl+Z maakt het ongedaan.`);
    // op dezelfde plek, maar buiten beeld: laten zien waar het staat
    if (hoe === 'plek'){ const bb = vakVan(p, new Set(nieuw)), v = view[p.id];
      if (bb && v){ const m = rotPt(p, (bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, VR()); if (!(m[0] > v.x && m[0] < v.x + v.w && m[1] > v.y && m[1] < v.y + v.h)) zoomSelectie(); } }
    return true;
  }
  const s0T = (p, o) => { const s = p.walls && p.walls.segs.find(z => z.id === o.seg); return s ? s.t : 0; };
  N.kopieer = kopieer; N.plak = plak; N.klembord = leesKlembord;

  /* ---------- rechtermuisknop ---------- */
  cv.addEventListener('contextmenu', ev => {
    ev.preventDefault();
    if (drag) return;
    const r = $('#printView'); if (r && !r.hidden) return;
    if (!VIEWMODE){
      const g = ev.target.closest && ev.target.closest('[data-id],[data-wall],[data-obj],[data-open]'), id = g && (g.dataset.id || g.dataset.wall || g.dataset.obj || g.dataset.open);
      const [k, e] = id ? findEl(id) : [null, null];   // rechtsklik op iets dat nog niet geselecteerd is: dat selecteren (zoals Figma)
      const mag = LIJST.includes(k) || (bkOn() && (k === 'objects' || (wallEdit && (k === 'segs' || k === 'openings'))));
      if (e && mag && !sel.includes(id)){ sel = [id]; render(); }
    }
    const pt = toMapF(ev), K = VIEWMODE ? null : leesKlembord(), geen = !sel.length;
    const items = VIEWMODE ? [] : [['knip', 'Knippen', 'Ctrl X', geen], ['kopie', 'Kopiëren', 'Ctrl C', geen], ['hier', 'Hier plakken', 'Ctrl V', !K], ['plek', 'Plakken op dezelfde plek', 'Ctrl Shift V', !K],
      ['dup', 'Dupliceren', 'Ctrl D', geen], ['del', 'Verwijderen', 'Delete', geen], null, ['alles', 'Alles selecteren', 'Ctrl A'], null];
    items.push(['zsel', 'Naar selectie', 'Shift 2', geen], ['zalles', 'Alles in beeld', 'Shift 1'], ['fit', 'Passend maken', 'Ctrl 0']);
    openMenu(items, {x: ev.clientX + 2, y: ev.clientY + 2}, a => {
      if (a === 'knip') kopieer(true); else if (a === 'kopie') kopieer(false); else if (a === 'hier') plak('hier', pt); else if (a === 'plek') plak('plek');
      else if (a === 'dup') duplicate(); else if (a === 'del') delSel(); else if (a === 'alles') selectAll();
      else if (a === 'zsel') zoomSelectie(); else if (a === 'zalles') zoomAlles(); else if (a === 'fit') fit();
    }, 'Bewerken');
  });

  /* ---------- sneltoetsen ---------- */
  // vóór de tekentafel (capture), zodat bijv. Ctrl+V niet ook het gereedschap "Selecteren" (V) kiest
  document.addEventListener('keydown', ev => {
    if (tikt() || !$('#home').hidden || !$('#printView').hidden || document.querySelector('dialog[open]')) return;
    const ctrl = ev.ctrlKey || ev.metaKey, k = ev.key, code = ev.code, stop = () => { ev.preventDefault(); ev.stopImmediatePropagation(); sluitMenus(); };
    // zoomen (ook in Bekijken)
    if (ctrl && !ev.altKey && (k === '+' || k === '=' || code === 'NumpadAdd')){ stop(); zoomOp(zoomNu() * STAP); return; }
    if (ctrl && !ev.altKey && (k === '-' || k === '_' || code === 'NumpadSubtract')){ stop(); zoomOp(zoomNu() / STAP); return; }
    if (ctrl && !ev.altKey && (k === '0' || code === 'Digit0' || code === 'Numpad0')){ stop(); fit(); return; }
    if (!ctrl && !ev.altKey && ev.shiftKey && code === 'Digit1'){ stop(); zoomAlles(); return; }
    if (!ctrl && !ev.altKey && ev.shiftKey && code === 'Digit2'){ stop(); zoomSelectie(); return; }
    if (VIEWMODE || !ctrl || ev.altKey) return;
    const l = k.toLowerCase();
    if (l === 'c' && !ev.shiftKey){ if (!sel.length) return; stop(); kopieer(false); return; }   // niets geselecteerd: de browser kopieert gewone tekst
    if (l === 'x' && !ev.shiftKey){ if (!sel.length) return; stop(); kopieer(true); return; }
    if (l === 'v'){ stop(); plak(ev.shiftKey ? 'plek' : 'auto'); return; }
  }, true);

  N.toonZoom();
  return N;
})();
