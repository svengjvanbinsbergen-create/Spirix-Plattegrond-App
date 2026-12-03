"use strict";
/* Spirix Plattegrond · navigeren, selecteren en kopiëren op de tekentafel, zoals in Figma en tldraw.
   Draait na js/editor.js (en js/blad.js) en gebruikt diens functies en variabelen; de haakjes in de tekentafel zelf staan in
   tools/editor_reparaties.py (punt 7).
   - Touchpad: twee vingers schuiven = kaart verschuiven; knijpen of Ctrl+scrollen = zoomen rond de aanwijzer.
   - Muiswiel: zoomt rond de aanwijzer (zoals altijd in deze app; in het zoommenu om te zetten naar schuiven); Shift+wiel schuift opzij.
   - Tablet: een vinger schuift, twee vingers knijpen zoomt.
   - Gereedschap Schuiven (H) naast Selecteren (V); de eerste keer dat je een selectiekader sleept, legt een melding uit hoe schuiven gaat.
   - Spatie+slepen of de middelste muisknop verschuift de kaart; de aanwijzer wordt een handje.
   - Ctrl + / Ctrl − zoomen, Ctrl 0 = passend, Shift+0 = 100%, Shift+1 = alles in beeld, Shift+2 = naar de selectie. Het percentage rechtsonder
     opent een menu met dezelfde keuzes.
   - Ctrl+C / Ctrl+X / Ctrl+V kopiëren, knippen en plakken; Ctrl+Shift+V plakt op dezelfde plek, ook op een ander gebouwdeel.
     Rechtermuisknop op de kaart geeft een menu met deze keuzes.
   Sneltoetsen werken nooit in een tekstveld, niet in een open dialoog en niet in het afdrukscherm (dat heeft eigen zoomtoetsen). */
/* global DATA, MODE, P, cv, view, sel:writable, cur:writable, tool, drag:writable, spaceDown:writable, VIEWMODE, wallEdit, findEl, clone, uid, pushUndo, render,
   flash, flashWarn, nmap, openGeo, nearestSeg, tEff, objAABB, setWallEdit, bkOn, delSel, duplicate, selectAll, kpx, VR, rotPt, fit, toView,
   toMapF, setTool, applyView, SZ, Bewaren, esc, distSeg, segHitsRect, snapshot, restore, undoStack, updateSaveState, renderTabs, renderCompass,
   partVisible, calParts, rectDraft:writable */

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
  N.zoomOp = zoomOp; N.zoomNu = zoomNu; N.zoomAlles = zoomAlles; N.zoomSelectie = zoomSelectie; N.zoomNaarVak = zoomNaarVak;
  window.zoomBy = f => zoomOp(zoomNu() / f);   // de knoppen + en − van de tekentafel: f > 1 = uitzoomen

  /* ---------- wiel, touchpad en knijpen ---------- */
  // Muiswiel of touchpad?
  // - deltaMode regels/pagina's: muiswiel (Firefox). Zijwaartse beweging: touchpad.
  // - Een wielklik is een veelvoud van 100, 120 of 100/3 apparaatpixels (deltaY × devicePixelRatio): zo klopt het bij Windows-schaal
  //   125–200% (deltaY 80, 66,67, 57,14) en bij Windows-muizen op 1 of 5 regels (33,33 / 166,67). Chrome op de Mac: stappen van 4,000244.
  // - Een touchpad (met naloop) geeft een snelle reeks: gebeurtenissen < 50 ms na elkaar met wisselende grootte. Zo'n reeks blijft
  //   touchpad tot 150 ms stilte, ook als er onderweg een "rond" getal langskomt (120, 98, 100). Een losse wielklik na stilte is weer een muis.
  // Twijfel je, zet dan in het zoommenu "Muiswiel: schuiven"; Ctrl+scrollen zoomt altijd.
  const OORDEEL = new WeakMap(); let wLaatst = 0, wGrootte = 0, wPad = false;
  function veelvoud(ay){
    const dpr = window.devicePixelRatio || 1;
    for (const f of dpr === 1 ? [1] : [dpr, 1]) for (const stap of [100, 120, 100 / 3]){ const k = ay * f / stap; if (k > 0.97 && Math.abs(k - Math.round(k)) < 0.004 * Math.max(1, Math.round(k))) return true; }
    const m = ay / 4.000244140625; return !Number.isInteger(ay) && m >= 0.99 && Math.abs(m - Math.round(m)) < 1e-3;
  }
  function isMuis(ev){
    if (OORDEEL.has(ev)) return OORDEEL.get(ev);
    const nu = ev.timeStamp || performance.now(), dt = nu - wLaatst, ay = Math.abs(ev.deltaY);
    let muis;
    if (dt > 150) wPad = false;                                    // stilte: nieuwe beweging
    if (ev.deltaMode !== 0) muis = true;
    else if (ev.deltaX !== 0 || !ay) muis = false;
    else if (wPad) muis = false;                                   // in een touchpadreeks
    else if (dt < 50 && Math.abs(ay - wGrootte) > 0.5 && !(veelvoud(ay) && veelvoud(wGrootte))) muis = false;   // snelle reeks met wisselende grootte
    else muis = veelvoud(ay);
    if (!muis && ev.deltaMode === 0) wPad = true;
    wLaatst = nu; wGrootte = ay; OORDEEL.set(ev, muis);
    return muis;
  }
  const px = (ev, d) => d * (ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 600 : 1);
  function zoomFactor(ev){
    if (isMuis(ev)) return ev.deltaY > 0 ? 1 / 1.15 : 1.15;   // muiswiel (met Ctrl): vaste stap
    return Math.exp(-Math.max(-50, Math.min(50, px(ev, ev.deltaY))) / 100);   // knijpen: vloeiend
  }
  // instelling: wat doet het muiswiel zonder Ctrl? 'zoom' (standaard) of 'schuif'; per browser onthouden
  const WIEL = 'opg-muiswiel';
  function wielZoomt(){ try { return localStorage.getItem(WIEL) !== 'schuif'; } catch(e){ return true; } }
  function zetWiel(m){ try { localStorage.setItem(WIEL, m === 'schuif' ? 'schuif' : 'zoom'); } catch(e){}
    toast(m === 'schuif' ? 'Muiswiel schuift nu de kaart. Zoomen: Ctrl+scrollen.' : 'Muiswiel zoomt nu. Schuiven: spatie+slepen of de middelste muisknop.'); }
  const wielItems = () => [['wiel:zoom', 'Muiswiel: zoomen', '', false, wielZoomt()], ['wiel:schuif', 'Muiswiel: schuiven', '', false, !wielZoomt()]];
  N.wielZoomt = wielZoomt; N.zetWiel = zetWiel; N.wielItems = wielItems;
  N.isMuis = isMuis; N.zoomFactor = zoomFactor;
  cv.addEventListener('wheel', ev => {
    ev.preventDefault(); sluitMenus();
    if (ev.ctrlKey || ev.metaKey){ zoomOp(zoomNu() * zoomFactor(ev), ev.clientX, ev.clientY); return; }   // knijpen geeft ctrlKey
    if (!ev.shiftKey && isMuis(ev) && wielZoomt()){ zoomOp(zoomNu() * (ev.deltaY > 0 ? 1 / 1.15 : 1.15), ev.clientX, ev.clientY); return; }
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
  // staat de focus op een knop, link of veld? Dan hoort spatie bij die knop (indrukken), niet bij schuiven
  function knopFocus(){ const a = document.activeElement;
    return !!a && a !== document.body && !!a.closest && !!a.closest('button,a[href],summary,select,input,textarea,[role=button],[role=menuitem],[role=menuitemradio],[role=tab],[contenteditable=""],[contenteditable="true"]'); }
  N.knopFocus = knopFocus;
  function ruimte(aan){ cv.classList.toggle('ruimte', aan); }
  document.addEventListener('keydown', ev => { if (ev.key === ' ' && !tikt() && !knopFocus() && $('#printView').hidden && $('#home').hidden && !document.querySelector('dialog[open]')) ruimte(true); });
  document.addEventListener('keyup', ev => { if (ev.key === ' ') ruimte(false); });
  window.addEventListener('blur', () => { spaceDown = false; ruimte(false); });

  /* ---------- korte melding die de hulpregel niet overschrijft ---------- */
  let toastT = null;
  function toast(tekst, opt){
    opt = opt || {};
    let el = document.getElementById('navToast');
    if (!el){ el = document.createElement('div'); el.id = 'navToast'; el.className = 'nav-toast'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); document.body.appendChild(el); }
    el.innerHTML = `<span>${esc(tekst)}</span>` + (opt.sluit ? '<button type="button" aria-label="Melding sluiten" title="Sluiten">✕</button>' : '');
    el.hidden = false; plaatsToast(el); clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, opt.ms || 4500);
    const b = el.querySelector('button'); if (b) b.onclick = () => { el.hidden = true; clearTimeout(toastT); };
  }
  N.toast = toast;
  // midden boven het werkvlak (de kaart, of de bladen in het afdrukscherm), boven de zoomknoppen rechtsonder: nooit over knoppen
  function plaatsToast(el){
    const zicht = e => e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
    const pv = $('#printView'), vlak = pv && !pv.hidden ? $('#pvPages') : ($('#home').hidden ? cv : null);
    if (!zicht(vlak)){ el.style.left = '50%'; el.style.bottom = '24px'; el.style.top = ''; el.style.maxWidth = 'min(560px, calc(100vw - 32px))'; return; }
    const r = vlak.getBoundingClientRect(); let onder = innerHeight - r.bottom + 16;
    if (vlak === cv){ const z = $('.zoom'), h = $('#hint');
      if (zicht(z)) onder = Math.max(onder, innerHeight - z.getBoundingClientRect().top + 12);
      else if (zicht(h)) onder = Math.max(onder, innerHeight - h.getBoundingClientRect().top + 12); }
    el.style.left = (r.left + r.width / 2) + 'px'; el.style.bottom = onder + 'px'; el.style.top = '';
    el.style.maxWidth = Math.max(220, Math.min(560, r.width - 32)) + 'px';
  }
  window.addEventListener('resize', () => { const el = document.getElementById('navToast'); if (el && !el.hidden) plaatsToast(el); });

  /* ---------- tablet: een vinger schuift (tekentafel), twee vingers knijpen = zoomen rond het midden ---------- */
  const vingers = new Map(); let knijp = null, slikken = false, selVoor = [];
  const midden2 = () => { const [a, b] = [...vingers.values()]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1]))]; };
  cv.addEventListener('pointerdown', ev => {
    if (ev.pointerType !== 'touch') return;
    vingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (vingers.size === 1) selVoor = sel.slice();   // de eerste vinger kan iets selecteren; wordt het knijpen, dan telt dat niet
    if (vingers.size === 2){
      ev.preventDefault(); ev.stopImmediatePropagation();
      // wat de eerste vinger begon (verslepen, kader) afbreken: terug naar hoe het was
      if (drag && drag.moved && drag.k !== 'pan' && undoStack.length){ restore(undoStack.pop()); updateSaveState(); }
      drag = null; rectDraft = null; cv.classList.remove('pan'); sel = selVoor;
      const [mx, my, d] = midden2(); knijp = {z: zoomNu(), d, m: toView({clientX: mx, clientY: my})}; slikken = true; render(); return;
    }
    if (slikken) ev.stopImmediatePropagation();
  }, true);
  cv.addEventListener('pointermove', ev => {
    if (ev.pointerType !== 'touch' || !vingers.has(ev.pointerId)) return;
    vingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if (!slikken) return; ev.stopImmediatePropagation();
    if (!knijp || vingers.size < 2) return;
    const [mx, my, d] = midden2(), [W, H, r] = maat(), v = view[P().id]; if (!v) return;
    const z = Math.min(ZOOM_MAX, Math.max(zoomMin(), knijp.z * d / knijp.d));
    v.w = W / z; v.h = H / z; v.x = knijp.m[0] - (mx - r.left) / z; v.y = knijp.m[1] - (my - r.top) / z; applyView();
  }, true);
  const vingerLos = ev => {
    if (ev.pointerType !== 'touch') return;
    vingers.delete(ev.pointerId);
    if (!slikken) return; ev.stopImmediatePropagation();
    if (vingers.size < 2) knijp = null;
    if (!vingers.size){ slikken = false; drag = null; cv.classList.remove('pan'); }
  };
  cv.addEventListener('pointerup', vingerLos, true); cv.addEventListener('pointercancel', vingerLos, true);

  /* ---------- zoompercentage en menu ---------- */
  const ZM = () => [['in', 'Inzoomen', 'Ctrl +'], ['uit', 'Uitzoomen', 'Ctrl −'], ['fit', 'Passend maken', 'Ctrl 0'], ['100', '100%', 'Shift 0'], ['alles', 'Alles in beeld', 'Shift 1'], ['sel', 'Naar selectie', 'Shift 2', !sel.length],
    null, ['50', '50%'], ['200', '200%'], null, ...wielItems()];
  function zoomActie(a){
    if (a === 'in') zoomOp(zoomNu() * STAP); else if (a === 'uit') zoomOp(zoomNu() / STAP);
    else if (a === 'fit') fit(); else if (a === 'alles') zoomAlles(); else if (a === 'sel') zoomSelectie();
    else if (/^\d+$/.test(a)) zoomOp(+a / 100);
    else if (a.startsWith('wiel:')) zetWiel(a.slice(5));
  }
  N.zoomActie = zoomActie;
  N.toonZoom = () => { const b = $('#zPct'); if (b) b.textContent = Math.round(zoomNu() * 100) + '%'; };
  function menuHTML(items){
    // it = [sleutel, tekst, sneltoets, uit, aangevinkt]; aangevinkt (true/false) maakt er een keuzerondje van
    return items.map(it => !it ? '<hr>' : it[4] != null
      ? `<button type="button" role="menuitemradio" aria-checked="${!!it[4]}" data-m="${it[0]}"><span>${esc(it[1])}</span><kbd>${it[4] ? '✓' : ''}</kbd></button>`
      : `<button type="button" role="menuitem" data-m="${it[0]}"${it[3] ? ' disabled' : ''}><span>${esc(it[1])}</span>${it[2] ? `<kbd>${esc(it[2])}</kbd>` : ''}</button>`).join('');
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
      openMenu(ZM(), {x: r.left - 6, y: r.bottom, links: true, boven: true}, zoomActie, 'Zoom');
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
  // hoeveel muren en deuren liggen in dit vak, terwijl ze op slot staan (en dus niet geselecteerd of gekopieerd worden)?
  function opSlotIn(x0, y0, x1, y1){
    const p = P(); if (!bkOn() || wallEdit || !p.walls) return 0;
    const N0 = nmap(p.walls), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, hx = (x1 - x0) / 2, hy = (y1 - y0) / 2; let n = 0;
    for (const s of p.walls.segs){ const A = N0.get(s.a), B = N0.get(s.b); if (A && B && segHitsRect(A.x - cx, A.y - cy, B.x - cx, B.y - cy, hx, hy)) n++; }
    for (const o of (p.openings || [])){ const g = openGeo(p, o, N0); if (g && g.cx >= x0 && g.cx <= x1 && g.cy >= y0 && g.cy <= y1) n++; }
    return n;
  }
  // na een selectiekader (vanuit de tekentafel): uitleg over muren op slot, en de eerste keer hoe schuiven nu gaat
  const TIP = 'opg-uitleg-kader';
  let laatsteKader = null;   // {sel, slot}: het laatste kader liet muren/deuren op slot liggen
  N.naKader = (d, ev) => {
    if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) < 4) return;
    const slot = opSlotIn(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.max(d.x0, d.x1), Math.max(d.y0, d.y1));
    laatsteKader = slot ? {sel: sel.slice().sort().join(','), slot} : null;
    if (slot) flash(`${sel.length ? sel.length + ' geselecteerd' : 'Niets geselecteerd'}; muren en deuren staan op slot en zijn niet meegenomen. Zet links "Muren en deuren bewerken" aan om ze mee te selecteren.`);
    let al = true; try { al = !!localStorage.getItem(TIP); if (!al) localStorage.setItem(TIP, '1'); } catch(e){ al = !!N._tip; N._tip = true; }
    if (!al) toast(ev.pointerType === 'touch' ? 'Een vinger selecteert. Schuiven: met twee vingers, of kies Schuiven.' : 'Slepen selecteert. Schuiven: spatie ingedrukt houden, middelste muisknop, of kies de hand (H).', {sluit: true, ms: 12000});
  };
  // na Ongedaan maken / Opnieuw: gebeurde het op een ander gebouwdeel, ga daarheen en zeg wat er veranderde
  const TEL = ['symbols', 'routes', 'areas', 'labels', 'locations', 'objects', 'openings', 'calSymbols', 'calLabels', 'calLines', 'calAreas'];
  const telDeel = q => q ? TEL.reduce((n, k) => n + (Array.isArray(q[k]) ? q[k].length : 0), 0) + (q.walls && Array.isArray(q.walls.segs) ? q.walls.segs.length : 0) : 0;
  N.naHerstel = (voor, wat) => {
    if (!$('#printView').hidden || !$('#home').hidden) return;
    let o, nu; try { o = JSON.parse(voor); nu = JSON.parse(snapshot()); } catch(e){ return; }
    // de stap was een wijziging in de indeling van het afdrukblad: niet stil op de achtergrond, maar het blad laten zien
    // (de bij vaststellen vastgelegde legenda, blok.vast, telt niet: dat is de vaststelling zelf, niet een andere indeling)
    const indeling = s => JSON.stringify((s || {}).blad || null, (k, v) => k === 'vast' ? undefined : v);
    if (typeof BLAD !== 'undefined' && BLAD.toonIndeling && indeling(o.s) !== indeling(nu.s)){
      BLAD.toonIndeling(`${wat} in de indeling van het afdrukblad (die stap stond als laatste in de geschiedenis). Daarom zie je nu het blad. Terug naar de tekening: "Terug naar bewerken".`); return; }
    const anders = []; (o.p || []).forEach((q, i) => { if (JSON.stringify(q) !== JSON.stringify(nu.p[i])) anders.push(i); });
    if (!anders.length || anders.includes(cur)) return;
    const zichtbaar = i => DATA.parts[i] && (MODE === 'cal' ? calParts().includes(DATA.parts[i]) : partVisible(DATA.parts[i]));
    const i = anders.find(zichtbaar); if (i == null) return;
    const verschil = telDeel(nu.p[i]) - telDeel(o.p[i]);
    const wat2 = verschil < 0 ? `${-verschil === 1 ? '1 onderdeel' : -verschil + ' onderdelen'} weggehaald` : verschil > 0 ? `${verschil === 1 ? '1 onderdeel' : verschil + ' onderdelen'} teruggezet` : 'een wijziging teruggedraaid';
    cur = i; sel = []; renderTabs(); if (!view[P().id]) fit(); else applyView(); render(); renderCompass();
    const t = `${wat} op "${P().name}": ${wat2}. Daarom zie je nu dit gebouwdeel.`;
    flash(t); toast(t, {ms: 6000});
  };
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
    else { const slot = (laatsteKader && laatsteKader.sel === sel.slice().sort().join(',') ? laatsteKader.slot : 0) || (b ? opSlotIn(b.x0, b.y0, b.x1, b.y1) : 0);
      if (slot) { const t = `${n === 1 ? '1 onderdeel' : n + ' onderdelen'} gekopieerd; muren en deuren staan op slot en zijn niet meegekopieerd. Zet links "Muren en deuren bewerken" aan om ze mee te nemen.`; flash(t); toast(t, {ms: 6000}); }
      else flash(`${n === 1 ? '1 onderdeel' : n + ' onderdelen'} gekopieerd. Ctrl+V plakt; Ctrl+Shift+V plakt op dezelfde plek, ook op een ander gebouwdeel.`); }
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
      const v = view[p.id], th = VR(), m = rotPt(p, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, th);
      if (v && !(m[0] > v.x && m[0] < v.x + v.w && m[1] > v.y && m[1] < v.y + v.h)){   // valt buiten beeld: in het midden van het scherm
        const c = rotPt(p, v.x + v.w / 2, v.y + v.h / 2, -th); dx = Math.round(c[0] - (b.x0 + b.x1) / 2); dy = Math.round(c[1] - (b.y0 + b.y1) / 2); }
      // zou het precies op een gelijk onderdeel landen (het origineel, of een eerdere plak op dezelfde plek)? Dan een stukje verschoven, elke keer verder
      const bezet = bezettePlekken(p);
      for (let n = 1; n < 60 && opElkaar(it, dx, dy, bezet); n++){ dx += 40; dy += 40; }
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
    let zonderMuur = 0, muurAl = 0, deurAl = 0;
    if (bkOn()){
      if (it.objects.length){ if (!Array.isArray(p.objects)) p.objects = [];
        for (const o0 of it.objects){ const o = clone(o0); o.id = uid('x'); [o.x, o.y] = ver(o.x, o.y); p.objects.push(o); nieuw.push(o.id); } }
      // Muren die er al liggen (beide einden op een bestaande muur) worden niet nog eens gezet: plak je de muren van de
      // begane grond op dezelfde plek op een verdieping met dezelfde buitenmuren, dan komen er geen dubbele muren.
      // Een hoekpunt op een bestaand hoekpunt wordt dat hoekpunt, zodat de nieuwe muren aansluiten.
      const segMap = {}, TOL = 3;
      if (it.segs.length){ if (!p.walls) p.walls = {nodes: [], segs: []};
        const N0 = nmap(p.walls), oud = p.walls.segs.slice(), oudeNodes = p.walls.nodes.slice(), plek = {}, nm = {};
        for (const n0 of it.nodes) plek[n0.id] = ver(n0.x, n0.y);
        const ligtOp = (q) => oud.filter(s => { const A = N0.get(s.a), B = N0.get(s.b); return A && B && distSeg(q, A, B) <= TOL; });
        const node = id => { if (nm[id]) return nm[id]; const q = plek[id]; if (!q) return null;
          const al = oudeNodes.find(n => Math.hypot(n.x - q[0], n.y - q[1]) <= TOL);
          if (al) return (nm[id] = al.id);
          const n = {id: uid('n'), x: q[0], y: q[1]}; p.walls.nodes.push(n); return (nm[id] = n.id); };
        for (const s0 of it.segs){ const a = plek[s0.a], b = plek[s0.b]; if (!a || !b) continue;
          const opA = ligtOp(a), dubbel = opA.find(s => ligtOp(b).includes(s));
          if (dubbel){ muurAl++; segMap[s0.id] = '=' + dubbel.id; continue; }   // bestond al: deuren daarop gaan naar de bestaande muur
          const s = clone(s0); s.id = uid('w'); s.a = node(s0.a); s.b = node(s0.b); p.walls.segs.push(s); segMap[s0.id] = s.id; nieuw.push(s.id); } }
      for (const o0 of it.openings){
        const o = clone(o0), x = o0._x + dx, y = o0._y + dy; delete o._x; delete o._y; o.id = uid('d');
        const m = segMap[o0.seg];
        if (m && m[0] !== '=') o.seg = m;   // de muur is meegekopieerd
        else {   // los gekopieerd, of de muur bestond al: op de muur die daar ligt (zo plak je een deur op dezelfde plek op een andere verdieping)
          const s = m ? p.walls.segs.find(z => z.id === m.slice(1)) : p.walls && nearestSeg(p.walls, x, y, Math.max(tEff(18), 12)), Nm = s && nmap(p.walls), A = s && Nm.get(s.a), B = s && Nm.get(s.b);
          if (!A || !B){ zonderMuur++; continue; }
          const L = Math.hypot(B.x - A.x, B.y - A.y); if (L < (o.w || 0) + 2){ zonderMuur++; continue; }
          const f = ((x - A.x) * (B.x - A.x) + (y - A.y) * (B.y - A.y)) / (L * L), hw = (o.w || 0) / 2 / L;
          o.seg = s.id; o.pos = Math.min(1 - hw, Math.max(hw, f));
          // zit daar al een deur of raam? Dan niet nog een
          if ((p.openings || []).some(q => q.seg === s.id && Math.abs(q.pos - o.pos) * L < Math.max(5, (o.w || 0) / 2))){ deurAl++; continue; } }
        if (!Array.isArray(p.openings)) p.openings = [];
        p.openings.push(o); nieuw.push(o.id); }
      if ((it.segs.length || it.openings.length) && !wallEdit) setWallEdit(true, true);
    }
    if (tool !== 'select') setTool('select');
    sel = nieuw; render();
    const n = nieuw.length, wat = n === 1 ? '1 onderdeel' : n + ' onderdelen';
    const over = [];
    if (muurAl) over.push(`${muurAl} ${muurAl === 1 ? 'muur bestond' : 'muren bestonden'} al en ${muurAl === 1 ? 'is' : 'zijn'} overgeslagen`);
    if (deurAl) over.push(`${deurAl} ${deurAl === 1 ? 'deur of raam zat' : 'deuren of ramen zaten'} er al`);
    if (zonderMuur) over.push(`${zonderMuur === 1 ? '1 deur of raam' : zonderMuur + ' deuren of ramen'} niet: daar ligt geen muur`);
    if (!n){ undoStack.pop(); updateSaveState(); flashWarn(over.length ? 'Er is niets geplakt: ' + over.join('; ') + '.' : 'Er is niets geplakt.'); if (over.length) toast('Niets geplakt: ' + over.join('; ') + '.'); return false; }
    if (over.length){ const t = `${wat} geplakt${hoe === 'plek' ? ' op dezelfde plek' : ''}. ${over.join('; ')}.`; flashWarn(t + ' Ctrl+Z maakt het plakken ongedaan.'); toast(t, {ms: 6000}); }
    else flash(`${wat} geplakt${hoe === 'plek' ? ' op dezelfde plek' : ''}. Ctrl+Z maakt het ongedaan.`);
    // op dezelfde plek, maar buiten beeld: laten zien waar het staat
    if (hoe === 'plek'){ const bb = vakVan(p, new Set(nieuw)), v = view[p.id];
      if (bb && v){ const m = rotPt(p, (bb.x0 + bb.x1) / 2, (bb.y0 + bb.y1) / 2, VR()); if (!(m[0] > v.x && m[0] < v.x + v.w && m[1] > v.y && m[1] < v.y + v.h)) zoomSelectie(); } }
    return true;
  }
  // vingerafdruk van een onderdeel op een plek (soort, type of tekst, plek afgerond); gelijk = precies hetzelfde op dezelfde plek
  const rd = v => Math.round(v);
  function sleutel(k, e, dx, dy){
    if (Array.isArray(e.pts)) return k + '|' + (e.t || '') + '|' + e.pts.map(q => rd(q[0] + dx) + ',' + rd(q[1] + dy)).join(';');
    return [k, e.t || '', e.text || '', rd(e.x + dx), rd(e.y + dy), rd(e.w || 0), rd(e.h || 0)].join('|');
  }
  const muurSleutel = (a, b) => { const A = rd(a[0]) + ',' + rd(a[1]), B = rd(b[0]) + ',' + rd(b[1]); return 'w|' + (A < B ? A + ';' + B : B + ';' + A); };
  function bezettePlekken(p){
    const set = new Set();
    for (const k of LIJST) for (const e of (p[k] || [])) set.add(sleutel(k, e, 0, 0));
    if (bkOn()){ for (const o of (p.objects || [])) set.add(sleutel('objects', o, 0, 0));
      if (p.walls){ const Nm = nmap(p.walls); for (const s of p.walls.segs){ const A = Nm.get(s.a), B = Nm.get(s.b); if (A && B) set.add(muurSleutel([A.x, A.y], [B.x, B.y])); } } }
    return set;
  }
  function opElkaar(it, dx, dy, set){
    for (const k of LIJST) for (const e of it[k]) if (set.has(sleutel(k, e, dx, dy))) return true;
    for (const o of it.objects) if (set.has(sleutel('objects', o, dx, dy))) return true;
    if (it.segs.length){ const N1 = {}; for (const n of it.nodes) N1[n.id] = [n.x + dx, n.y + dy];
      for (const s of it.segs) if (N1[s.a] && N1[s.b] && set.has(muurSleutel(N1[s.a], N1[s.b]))) return true; }
    return false;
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

  /* ---------- aanraakschermen: werkbalk voor selecteren, kopiëren en plakken (zoals tldraw) ----------
     Zodra iemand met een vinger werkt, staat linksboven op de kaart een kleine werkbalk: Selecteren (een vinger trekt een
     selectiekader) of Schuiven (een vinger schuift), en voor wat geselecteerd is: Kopiëren, Plakken, Plakken op dezelfde plek,
     Dupliceren, Verwijderen en Alles selecteren. Twee vingers schuiven en zoomen altijd. */
  let aanraak = false;
  document.addEventListener('pointerdown', ev => { if (ev.pointerType === 'touch' && !aanraak){ aanraak = true; document.body.classList.add('aanraak'); N.balk(); } }, true);
  const IC = {
    select: '<path d="M5 3l14 8-6 2-2 6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    hand: '<path d="M8 13V6a1.5 1.5 0 013 0v5m0-1V4.5a1.5 1.5 0 013 0V11m0-1V6.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-.8a6 6 0 01-4.7-2.3L4.2 15.6a1.5 1.5 0 012.3-1.9L8 15.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    kopie: '<rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3" fill="none" stroke="currentColor" stroke-width="2"/>',
    plak: '<rect x="5" y="5" width="14" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9" y="3" width="6" height="4" rx="1" fill="currentColor"/>',
    plek: '<rect x="5" y="5" width="14" height="16" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9" y="3" width="6" height="4" rx="1" fill="currentColor"/><circle cx="12" cy="14" r="2.5" fill="currentColor"/>',
    dup: '<rect x="4" y="4" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="2"/>',
    del: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>',
    alles: '<rect x="4" y="4" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2.5"/><path d="M9 12l2 2 4-4" fill="none" stroke="currentColor" stroke-width="2"/>'
  };
  N.balk = () => {
    let el = document.getElementById('aanraakBalk');
    const zicht = aanraak && !VIEWMODE && $('#home').hidden && $('#printView').hidden;
    if (!zicht){ if (el) el.hidden = true; return; }
    if (!el){
      el = document.createElement('div'); el.id = 'aanraakBalk'; el.className = 'aanraak-balk'; el.setAttribute('role', 'toolbar'); el.setAttribute('aria-label', 'Selecteren, kopiëren en plakken');
      $('#stage').appendChild(el);
      el.addEventListener('click', ev => { const b = ev.target.closest('button[data-b]'); if (!b || b.disabled) return; const a = b.dataset.b;
        if (a === 'select' || a === 'hand') setTool(a); else if (a === 'kopie') kopieer(false); else if (a === 'plak') plak('auto'); else if (a === 'plek') plak('plek');
        else if (a === 'dup') duplicate(); else if (a === 'del') delSel(); else if (a === 'alles') selectAll(); N.balk(); });
    }
    const geen = !sel.length, kb = !leesKlembord();
    const knop = (k, t, uit, aan) => `<button type="button" data-b="${k}" title="${t}" aria-label="${t}"${uit ? ' disabled' : ''}${aan != null ? ` aria-pressed="${aan}"` : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${IC[k]}</svg><span>${t}</span></button>`;
    el.innerHTML = knop('select', 'Selecteren', false, tool !== 'hand') + knop('hand', 'Schuiven', false, tool === 'hand') + '<i class="sep"></i>'
      + knop('kopie', 'Kopiëren', geen) + knop('plak', 'Plakken', kb) + knop('plek', 'Op dezelfde plek', kb) + knop('dup', 'Dupliceren', geen) + knop('del', 'Verwijderen', geen) + knop('alles', 'Alles selecteren');
    el.hidden = false;
  };

  /* ---------- sneltoetsen ---------- */
  // vóór de tekentafel (capture), zodat bijv. Ctrl+V niet ook het gereedschap "Selecteren" (V) kiest
  document.addEventListener('keydown', ev => {
    if (tikt() || !$('#printView').hidden || document.querySelector('dialog[open]')) return;
    if (!$('#home').hidden){   // keuzescherm "Wat wil je bewerken?": plakken kan hier niet, zeg waarom
      if ((ev.ctrlKey || ev.metaKey) && !ev.altKey && ev.key.toLowerCase() === 'v'){ ev.preventDefault(); toast(leesKlembord() ? 'Plakken kan op de tekentafel. Kies eerst wat je wilt bewerken: de ontruimingsplattegronden of de brandweerversie.' : 'Er is nog niets gekopieerd. Kies eerst wat je wilt bewerken; daar kopieer en plak je.'); }
      return; }
    const ctrl = ev.ctrlKey || ev.metaKey, k = ev.key, code = ev.code, stop = () => { ev.preventDefault(); ev.stopImmediatePropagation(); sluitMenus(); };
    // zoomen (ook in Bekijken)
    if (ctrl && !ev.altKey && (k === '+' || k === '=' || code === 'NumpadAdd')){ stop(); zoomOp(zoomNu() * STAP); return; }
    if (ctrl && !ev.altKey && (k === '-' || k === '_' || code === 'NumpadSubtract')){ stop(); zoomOp(zoomNu() / STAP); return; }
    if (ctrl && !ev.altKey && (k === '0' || code === 'Digit0' || code === 'Numpad0')){ stop(); fit(); return; }
    if (!ctrl && !ev.altKey && ev.shiftKey && code === 'Digit0'){ stop(); zoomOp(1); return; }
    if (!ctrl && !ev.altKey && ev.shiftKey && code === 'Digit1'){ stop(); zoomAlles(); return; }
    if (!ctrl && !ev.altKey && !ev.shiftKey && k.toLowerCase() === 'h' && !VIEWMODE){ stop(); setTool('hand'); return; }
    if (!ctrl && !ev.altKey && ev.shiftKey && code === 'Digit2'){ stop(); zoomSelectie(); return; }
    if (VIEWMODE && ctrl && !ev.altKey && k.toLowerCase() === 'v'){ ev.preventDefault(); toast('Je bent in Bekijken. Zet rechtsboven Bewerken aan om te plakken.'); return; }
    if (VIEWMODE || !ctrl || ev.altKey) return;
    const l = k.toLowerCase();
    if (l === 'c' && !ev.shiftKey){ if (!sel.length) return; stop(); kopieer(false); return; }   // niets geselecteerd: de browser kopieert gewone tekst
    if (l === 'x' && !ev.shiftKey){ if (!sel.length) return; stop(); kopieer(true); return; }
    if (l === 'v'){ stop(); plak(ev.shiftKey ? 'plek' : 'auto'); return; }
  }, true);

  N.toonZoom();
  return N;
})();
