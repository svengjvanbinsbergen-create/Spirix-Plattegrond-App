#!/usr/bin/env python3
"""Reparaties aan de tekentafel die bovenop de omzetting van het prototype komen.

tools/maak_editor.py roept pas_toe() aan als laatste stap, zodat een nieuwe omzetting van het prototype ze altijd meeneemt.
Los gebruik (op een js/editor.js die nog zonder deze reparaties is gemaakt):
    python3 tools/editor_reparaties.py js/editor.js
Elke vervanging moet precies één keer passen; anders stopt het script en blijft het bestand zoals het was.
"""
import sys

REPARATIES = [
    # 1. Vluchtroutes (en Atex-zones) onder een DEKKENDE onderlegger waren onzichtbaar op het blad en in de PDF.
    #    ulAlpha zegt alleen dat de onderlegger doorzichtig bedoeld is; het inlezen maakt een dekkende JPEG/PNG met wit.
    #    Nu beslist het echte beeld: alleen bij een echt doorzichtige onderlegger liggen de vluchtroutes eronder.
    ("""function partInner(p, th, opt){""",
     """/* Is de onderlegger echt doorzichtig? (ulAlpha zegt alleen dat het zo bedoeld is.) Een dekkende onderlegger, zoals de JPEG of
   witte PNG uit het inlezen, zou vluchtroutes en Atex-zones afdekken; die komen er dan altijd bovenop. Zolang het beeld nog niet
   bekeken is, geldt: dekkend. Zo staat alles wat voor de veiligheid getekend is altijd op het blad en in de PDF. */
const UL_DOOR = new Map();
let ulT = null;
function ulDoorzichtig(p){
  if (!p.ulAlpha) return false;
  const src = p.underlay || '';
  if (!src) return true;
  if (/^data:image\\/jpe?g/i.test(src)) return false;
  const v = UL_DOOR.get(src);
  if (v !== undefined) return v === true;
  UL_DOOR.set(src, 'bezig');
  ulMeet(src).then(d => { UL_DOOR.set(src, d); if (d){ clearTimeout(ulT); ulT = setTimeout(() => { try { renderCanvas(); if (!$('#printView').hidden) renderPrint(); } catch(e){} }, 0); } }, () => UL_DOOR.set(src, false));
  return false;
}
// veel doorzichtige pixels en nauwelijks dekkend wit; een gegumd gat in een dekkende scan telt dus niet als doorzichtig
async function ulMeet(src){
  const im = new Image(); im.src = src; await im.decode();
  const f = Math.min(1, 400 / Math.max(im.naturalWidth, im.naturalHeight, 1)), w = Math.max(1, Math.round(im.naturalWidth*f)), h = Math.max(1, Math.round(im.naturalHeight*f));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(im, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, n = w*h; let door = 0, wit = 0;
  for (let i = 0; i < d.length; i += 4){ if (d[i+3] < 128) door++; else if (d[i+3] > 200 && d[i] > 225 && d[i+1] > 225 && d[i+2] > 225) wit++; }
  return door > n*0.05 && wit < n*0.2;
}
function partInner(p, th, opt){"""),
    ("""  let h = p.ulAlpha ? (opt.sub ? '' :""",
     """  const ULA = ulDoorzichtig(p);
  let h = ULA ? (opt.sub ? '' :"""),
    ("""  h += areasSVG(AB, ae, p.ulAlpha ? 'wis' : null);""",
     """  h += areasSVG(AB, ae, ULA ? 'wis' : null);"""),
    ("""  if (!p.ulAlpha && !cal) h += routesSVG(p, ed, dim);""",
     """  if (!ULA && !cal) h += routesSVG(p, ed, dim);"""),
    # gummen: alleen een echt doorzichtige onderlegger krijgt een doorzichtig gat, anders wit
    ("""  ulInit(p); const img=new Image(); img.src=p.underlay; await img.decode();
  const c=document.createElement('canvas'); c.width=p.w; c.height=p.h; const g=c.getContext('2d'); g.drawImage(img,0,0,p.w,p.h); if (p.ulAlpha) g.clearRect""",
     """  ulInit(p); const img=new Image(); img.src=p.underlay; await img.decode();
  const door = !!p.ulAlpha && !/^data:image\\/jpe?g/i.test(p.underlay||'') && await ulMeet(p.underlay).catch(()=>false);
  const c=document.createElement('canvas'); c.width=p.w; c.height=p.h; const g=c.getContext('2d'); g.drawImage(img,0,0,p.w,p.h); if (door) g.clearRect"""),

    # 4. Ctrl+A: alles op dit gebouwdeel selecteren in plaats van de hele pagina (in een tekstveld werkt Ctrl+A gewoon)
    #    Ook in Bekijken, het afdrukscherm, het startscherm van de tekentafel en open dialogen: daar alleen geen paginatekst selecteren.
    ("""  if (typing) return;
  if (!$('#home').hidden) return;""",
     """  if (typing) return;
  if ((ev.ctrlKey||ev.metaKey) && !ev.altKey && ev.key.toLowerCase()==='a'){ ev.preventDefault();
    if ($('#home').hidden && $('#printView').hidden && !VIEWMODE && !document.querySelector('dialog[open]')) selectAll(); return; }
  if (!$('#home').hidden) return;"""),
    ("""function boxSelect(d){""",
     """// Ctrl+A: alles wat je op dit gebouwdeel kunt bewerken (muren en deuren alleen als muren bewerken aan staat), zoals het selectiekader
function selectAll(){
  if (tool!=='select') setTool('select');
  const p=P(), ids=[];
  for (const k of ['symbols','routes','labels','locations','areas']) for (const e of p[k]) ids.push(e.id);
  if (bkOn()) for (const o of (p.objects||[])) ids.push(o.id);
  if (p.walls && wallEdit && bkOn()){ for (const s of p.walls.segs) ids.push(s.id); for (const o of (p.openings||[])) ids.push(o.id); }
  sel=[...new Set(ids)]; render();
  flash(sel.length ? `${sel.length} geselecteerd. Sleep er één om alles samen te verplaatsen; Delete verwijdert ze; Esc heft de selectie op.` : 'Er staat nog niets op dit gebouwdeel om te selecteren.');
}
function boxSelect(d){"""),

    # 5. enkelvoud/meervoud in het afdrukscherm
    ("""[['cal:all', `Alles (${vis.length} brandweerplattegronden)`]""",
     """[['cal:all', `Alles (${vis.length} brandweerplattegrond${vis.length===1?'':'en'})`]"""),
    ("""  opts.unshift(['all', `Alles (${DATA.parts.reduce((n,p)=>n+p.locations.length,0)} plattegronden)`]);""",
     """  { const n=DATA.parts.reduce((n,p)=>n+p.locations.length,0); opts.unshift(['all', `Alles (${n} plattegrond${n===1?'':'en'})`]); }"""),
    # 6. Na het inlezen meteen verder: de wizard zegt "klik weg wat niet klopt", dus de eerste keer na het inlezen
    #    (link met &d=<gebouwdeel>) staan muren en deuren bewerken aan (alleen nu, niet onthouden), is niets geselecteerd,
    #    komt het hulpvenster niet over de kaart en zegt één regel hoeveel muren er zijn herkend.
    ("""function setMode(m){""",
     """let naInlezenBezig = false;
function naInlezen(){
  const p=P(), n=(p.walls && p.walls.segs || []).length;
  if (!wallEdit){ wallEdit=true; cv.classList.remove('wlock'); renderWallLock(); }   // niet in localStorage: alleen deze keer
  if (tool!=='select') setTool('select'); sel=[]; render();
  let b=$('#inleesBanner');
  if (!b){ b=document.createElement('div'); b.className='banner info'; b.id='inleesBanner'; b.setAttribute('role','status'); $('#offBanner').after(b); }
  b.innerHTML=`<span class="bn-t">${n ? `${n} ${n===1?'muur':'muren'} herkend. Klik een verkeerde muur aan en druk op Delete.` : 'Er zijn geen muren herkend. Teken ze met het gereedschap Muur.'}</span><button type="button" class="btn" id="inleesWeg" aria-label="Melding sluiten" title="Sluiten">✕</button>`;
  b.hidden=false; $('#inleesWeg').onclick=()=>{ b.hidden=true; };
}
function setMode(m){"""),
    ("""  try { if (!localStorage.getItem('opg-help-gezien')) { $('#dlgHelp').showModal(); localStorage.setItem('opg-help-gezien','1'); } } catch(e){}
}""",
     """  if (!naInlezenBezig) try { if (!localStorage.getItem('opg-help-gezien')) { $('#dlgHelp').showModal(); localStorage.setItem('opg-help-gezien','1'); } } catch(e){}   // niet over de kaart direct na het inlezen
}"""),
    ("""  if (di>=0){ cur=di; if (VIEWMODE) setViewMode(false, true); setMode('ontr'); history.replaceState(null,'',location.pathname+'?p='+encodeURIComponent(Bewaren.id)); }""",
     """  if (di>=0){ cur=di; if (VIEWMODE) setViewMode(false, true); naInlezenBezig=true; setMode('ontr'); naInlezenBezig=false; history.replaceState(null,'',location.pathname+'?p='+encodeURIComponent(Bewaren.id)); naInlezen(); }"""),

    # 7. Navigeren en selecteren zoals in Figma en tldraw. De nieuwe code staat in js/navigatie.js (laadt na deze tekentafel);
    #    hier alleen de haakjes in de tekentafel zelf.
    #    a. Het oude wiel (altijd zoomen) gaat weg; js/navigatie.js doet touchpad schuiven, knijpen en Ctrl+scrollen.
    ("""cv.addEventListener('wheel', ev => {
  ev.preventDefault();
  const v=view[P().id], m=toView(ev), f = ev.deltaY>0 ? 1.15 : 1/1.15;
  const nw = Math.min(Math.max(v.w*f, 300), P().w*6); const k = nw/v.w;
  v.x = m[0]-(m[0]-v.x)*k; v.y = m[1]-(m[1]-v.y)*k; v.w = nw; v.h = v.h*k; applyView();
}, {passive:false});
function zoomBy(f){ const v=view[P().id]; const cx=v.x+v.w/2, cy=v.y+v.h/2; v.w*=f; v.h*=f; v.x=cx-v.w/2; v.y=cy-v.h/2; applyView(); }""",
     """// wiel, knijpen, zoomen en het zoompercentage: js/navigatie.js (zoomBy staat daar ook)"""),
    #    b. het zoompercentage rechtsonder bijwerken bij elke verandering van de weergave
    ("""function applyView(){ const v=view[P().id]; cv.setAttribute('viewBox',`${v.x} ${v.y} ${v.w} ${v.h}`); wallOnView(); }""",
     """function applyView(){ const v=view[P().id]; cv.setAttribute('viewBox',`${v.x} ${v.y} ${v.w} ${v.h}`); wallOnView(); if (typeof NAV!=='undefined') NAV.toonZoom(); }"""),
    #    c. Slepen op een lege plek = selectiekader (met Shift erbij); verschuiven gaat met spatie+slepen, de middelste muisknop
    #       of twee vingers op het touchpad of de tablet. In Bekijken verschuift slepen nog steeds de kaart.
    ("""  if (ev.shiftKey && tool==='select'){ const q=toMapF(ev); drag={k:'box', x0:q[0], y0:q[1], x1:q[0], y1:q[1], base:sel.slice()}; return; }   // Shift+slepen op een lege plek = selectiekader
  sel=[]; render();
  let onWall=false; if (!wallEdit && bkOn() && tool==='select' && P().walls){ const q=toMapF(ev), w=P().walls, s0=nearestSeg(w,q[0],q[1],40*kpx()), N=nmap(w); onWall=!!(s0 && distSeg(q, N.get(s0.a), N.get(s0.b)) <= tEff(s0.t)/2+3*kpx()); }
  drag={k:'pan', sx:ev.clientX, sy:ev.clientY, v:{...view[P().id]}, onWall}; cv.classList.add('pan');""",
     """  let onWall=false; if (!wallEdit && bkOn() && tool==='select' && P().walls){ const q=toMapF(ev), w=P().walls, s0=nearestSeg(w,q[0],q[1],40*kpx()), N=nmap(w); onWall=!!(s0 && distSeg(q, N.get(s0.a), N.get(s0.b)) <= tEff(s0.t)/2+3*kpx()); }
  // slepen op een lege plek = selectiekader, zoals in Figma en tldraw (ook met een vinger op een tablet); met Shift komt het bij de selectie.
  // Schuiven: gereedschap Schuiven (H), spatie, middelste muisknop of twee vingers.
  if (tool==='select'){ const q=toMapF(ev); if (!ev.shiftKey && sel.length){ sel=[]; render(); }
    drag={k:'box', x0:q[0], y0:q[1], x1:q[0], y1:q[1], base:ev.shiftKey ? sel.slice() : [], onWall, sx:ev.clientX, sy:ev.clientY}; return; }
  sel=[]; render();
  drag={k:'pan', sx:ev.clientX, sy:ev.clientY, v:{...view[P().id]}, onWall}; cv.classList.add('pan');"""),
    ("""  if (drag && drag.k==='box'){ const d=drag; drag=null; boxSelect(d); return; }""",
     """  if (drag && drag.k==='box'){ const d=drag; drag=null; boxSelect(d);
    if (d.onWall && Math.hypot(ev.clientX-d.sx, ev.clientY-d.sy)<4) flashWarn('De muren staan op slot. Zet links "Muren en deuren bewerken" aan om ze te verschuiven.');
    else if (typeof NAV!=='undefined') NAV.naKader(d, ev); return; }"""),
    #    d. Het selectiekader pakt alles wat het raakt (vluchtroutes, machines, muren), zoals in Figma; vlakken en kaders
    #       (wisvlak, kader/verdieping, Atex, zones) alleen als ze er helemaal in liggen, net als frames in Figma, anders pak
    #       je bij elk kader binnen een verdieping die hele verdieping mee.
    ("""  for (const r of p.routes) if (r.pts.length && r.pts.every(q=>inn(q[0],q[1]))) ids.push(r.id);""",
     """  const cx=(x0+x1)/2, cy=(y0+y1)/2, hx=(x1-x0)/2, hy=(y1-y0)/2, raakt=(a,b)=>segHitsRect(a[0]-cx, a[1]-cy, b[0]-cx, b[1]-cy, hx, hy);
  for (const r of p.routes) if (r.pts.length && (r.pts.some(q=>inn(q[0],q[1])) || r.pts.some((q,i)=>i>0 && raakt(r.pts[i-1], q)))) ids.push(r.id);"""),
    ("""  if (bkOn()) for (const o of (p.objects||[])) if (objCorners(o).every(q=>inn(q[0],q[1]))) ids.push(o.id);
  if (p.walls && wallEdit && bkOn()){ const N=nmap(p.walls); for (const s of p.walls.segs){ const A=N.get(s.a), B=N.get(s.b); if (A && B && inn(A.x,A.y) && inn(B.x,B.y)) ids.push(s.id); }""",
     """  if (bkOn()) for (const o of (p.objects||[])){ const c=objCorners(o), L=toLocal(o)(cx, cy);
    if (c.some(q=>inn(q[0],q[1])) || c.some((q,i)=>raakt(c[(i+3)%4], q)) || (Math.abs(L[0])<=o.w/2 && Math.abs(L[1])<=o.h/2)) ids.push(o.id); }
  if (p.walls && wallEdit && bkOn()){ const N=nmap(p.walls); for (const s of p.walls.segs){ const A=N.get(s.a), B=N.get(s.b); if (A && B && raakt([A.x,A.y],[B.x,B.y])) ids.push(s.id); }"""),
    #    e. hulpregel onderaan en sneltoetsen
    ("""<kbd>Delete</kbd> verwijderen · <kbd>Ctrl</kbd>+<kbd>D</kbd> dupliceren · <kbd>Shift</kbd>+klik = meer selecteren · <kbd>Alt</kbd>+klik = wat eronder ligt</span>` : `<span>Klik = selecteren, slepen = verplaatsen. Lege plek slepen = kaart schuiven, scrollen = zoomen.</span><span><kbd>Shift</kbd>+slepen = meerdere · <kbd>Alt</kbd>+klik = wat eronder ligt</span>`;""",
     """<kbd>Delete</kbd> verwijderen · <kbd>Ctrl</kbd>+<kbd>C</kbd> kopiëren · <kbd>Ctrl</kbd>+<kbd>D</kbd> dupliceren · <kbd>Shift</kbd>+klik = meer selecteren · <kbd>Alt</kbd>+klik = wat eronder ligt</span>` : `<span>Klik = selecteren, slepen = verplaatsen. Lege plek slepen = selectiekader.</span><span><kbd>Spatie</kbd>+slepen = schuiven · <kbd>Shift</kbd>+slepen = erbij · <kbd>Alt</kbd>+klik = wat eronder ligt</span>`;"""),

    # 8. Ronde 2 van navigeren (zie js/navigatie.js)
    #    a. Gereedschap Schuiven (H) naast Selecteren (V), zoals de hand in Figma; met titel en eigen aanwijzer en hulpregel.
    ("""const TOOLS = [
  ['select','Selecteren','<path d="M5 3l14 8-6 2-2 6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'],""",
     """const TOOL_TIP = {select:'Selecteren (V): klik of sleep een kader', hand:'Schuiven (H): sleep om de kaart te verschuiven. Kan ook met spatie ingedrukt of de middelste muisknop'};
const TOOLS = [
  ['select','Selecteren','<path d="M5 3l14 8-6 2-2 6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'],
  ['hand','Schuiven','<path d="M8 13V6a1.5 1.5 0 013 0v5m0-1V4.5a1.5 1.5 0 013 0V11m0-1V6.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-.8a6 6 0 01-4.7-2.3L4.2 15.6a1.5 1.5 0 012.3-1.9L8 15.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'],"""),
    ("""  const btn = ([k,n,ic])=>`<button class="tool ${tool===k && !(k==='wall' && wallK)?'on':''}" data-t="${k}">""",
     """  const btn = ([k,n,ic])=>`<button class="tool ${tool===k && !(k==='wall' && wallK)?'on':''}" data-t="${k}"${TOOL_TIP[k]?` title="${TOOL_TIP[k]}"`:''}>"""),
    ("""  if (ev.button===1 || spaceDown){ drag={k:'pan',""",
     """  if (ev.button===1 || spaceDown || tool==='hand'){ drag={k:'pan',"""),
    ("""  tool=t; cv.classList.toggle('place',""",
     """  tool=t; cv.classList.toggle('hand', t==='hand'); cv.classList.toggle('place',"""),
    ("""  else if (tool==='text') h=`<span>Klik waar de <b>tekst</b> moet komen.</span>`;""",
     """  else if (tool==='hand') h=`<span><b>Schuiven</b>: sleep om de kaart te verschuiven.</span><span><kbd>V</kbd> of <kbd>Esc</kbd> = terug naar selecteren · <kbd>Ctrl</kbd>+scrollen = zoomen</span>`;
  else if (tool==='text') h=`<span>Klik waar de <b>tekst</b> moet komen.</span>`;"""),
    #    b. Spatie alleen voor schuiven als de focus niet op een knop of veld staat (anders drukt spatie die knop gewoon in)
    ("""  if (ev.key===' '){ spaceDown=true; ev.preventDefault(); return; }""",
     """  if (ev.key===' ' && !(typeof NAV!=='undefined' && NAV.knopFocus())){ spaceDown=true; ev.preventDefault(); return; }"""),
    #    c. Ongedaan maken/opnieuw van iets op een ander gebouwdeel: daarheen gaan en zeggen wat er gebeurde
    ("""function undo(){ if(!undoStack.length) return; redoStack.push(snapshot()); restore(undoStack.pop()); keepSel(); markDirty(); render(); }
function redo(){ if(!redoStack.length) return; undoStack.push(snapshot()); restore(redoStack.pop()); keepSel(); markDirty(); render(); }""",
     """function undo(){ if(!undoStack.length) return; const voor=snapshot(); redoStack.push(voor); restore(undoStack.pop()); keepSel(); markDirty(); render(); if (typeof NAV!=='undefined') NAV.naHerstel(voor, 'Ongedaan gemaakt'); }
function redo(){ if(!redoStack.length) return; const voor=snapshot(); undoStack.push(voor); restore(redoStack.pop()); keepSel(); markDirty(); render(); if (typeof NAV!=='undefined') NAV.naHerstel(voor, 'Opnieuw gedaan'); }"""),
    #    d. Herladen omdat een ander tabblad bewaarde: zelfde versie, gebouwdeel en weergave (js/laden.js onthoudt die), niet het keuzescherm
    ("""/* ---------------- start ---------------- */""",
     """function standTerug(){
  const s = Bewaren.stand && Bewaren.stand(); if (!s || s.home) return false;
  const i = DATA.parts.findIndex(q=>q.id===s.deel); if (i<0) return false;
  cur = i; setMode(s.mode==='cal' ? 'cal' : 'ontr');
  const id = P().id; if (s.vr) vrot[id] = s.vr;
  if (s.view && s.view.w>0 && s.view.h>0) view[id] = s.view;
  if (Array.isArray(s.sel)) sel = s.sel.filter(x=>findEl(x)[1]);
  if (s.tool==='hand') setTool('hand');
  applyView(); render(); renderCompass();
  flash('Bijgewerkt met de versie die in een ander tabblad is bewaard. Je zit nog op dezelfde plek.');
  return true;
}
/* ---------------- start ---------------- */"""),
    ("""  else if (hm==='ontr' || hm==='cal') setMode(hm); else showHome(); }""",
     """  else if (hm==='ontr' || hm==='cal') setMode(hm); else if (!standTerug()) showHome(); }"""),

    # 9. Ronde 3: na elke weergave de werkbalk voor aanraakschermen bijwerken (js/navigatie.js)
    ("""function render(){ renderCanvas(); renderProps(); updateHint(); updateSaveState(); }""",
     """function render(){ renderCanvas(); renderProps(); updateHint(); updateSaveState(); if (typeof NAV!=='undefined') NAV.balk(); }"""),
    ("""  tool=t; cv.classList.toggle('hand', t==='hand');""",
     """  tool=t; if (typeof NAV!=='undefined') setTimeout(NAV.balk, 0); cv.classList.toggle('hand', t==='hand');"""),

    # 10. Ronde 5: "Concept" betekent nog maar een ding: de status van het plan (js/status.js). Een gebouwdeel dat nog niet
    #     tijdens een rondgang is gecontroleerd, heet voortaan zo.
    ("""><b>Concept</b> · nog niet gecontroleerd tijdens een rondgang</p>""",
     """><b>Nog niet gecontroleerd</b> tijdens een rondgang</p>"""),

    # 11. Ronde 7: overnemen uit een bestand neemt nooit de status van het plan mee (settings.revisie). Die hoort bij wat hier
    #     is vastgesteld; neem je inhoud over, dan bepaalt js/status.js (vingerafdruk) of het plan nog vastgesteld is.
    ("""  const setDiff = d.settings && !same(d.settings, DATA.settings);""",
     """  if (d.settings) delete d.settings.revisie;   // de status nooit overnemen
  const zonderStatus = s => { const o = Object.assign({}, s); delete o.revisie; return o; };
  const setDiff = d.settings && !same(d.settings, zonderStatus(DATA.settings));"""),
    ("""  if (sets && sets.checked) DATA.settings=Object.assign(DATA.settings, clone(IMP.d.settings));""",
     """  if (sets && sets.checked){ const ns=clone(IMP.d.settings); delete ns.revisie; DATA.settings=Object.assign(DATA.settings, ns); }"""),

    # 12. Ronde 7: ongedaan maken zet ook de legenda-aanvulling, de maat en een vervangen onderlegger terug (alles wat op het
    #     blad komt hoort in de geschiedenis; anders klopt de inhoud na Ctrl+Z niet meer met wat er was vastgesteld).
    ("""const EDITABLE = ['symbols','routes','areas','labels','locations','north','rev','checked','name','walls','openings','objects','scale','routeWidth','ulAlpha','calSymbols','calLabels','calLines','calAreas','compose','wallsNorm'];
const OPTIONAL = ['walls','openings','objects','scale','routeWidth','ulAlpha','calSymbols','calLabels','calLines','calAreas','compose','wallsNorm'];""",
     """const EDITABLE = ['symbols','routes','areas','labels','locations','north','rev','checked','name','walls','openings','objects','scale','routeWidth','ulAlpha','calSymbols','calLabels','calLines','calAreas','compose','wallsNorm','legendExtra','w','h'];
const OPTIONAL = ['walls','openings','objects','scale','routeWidth','ulAlpha','calSymbols','calLabels','calLines','calAreas','compose','wallsNorm','legendExtra'];"""),
    ("""      p.underlay=url||rd.result; p.ref=url||rd.result; delete p.ulAlpha; if (url) p.underlayUrl=url; p.w=img.naturalWidth; p.h=img.naturalHeight; markDirty(); fit(); render(); };""",
     """      ulInit(p); UL[p.id].push({src:url||rd.result, url}); p._ulv=UL[p.id].length-1;
      p.underlay=url||rd.result; p.ref=url||rd.result; delete p.ulAlpha; if (url) p.underlayUrl=url; else delete p.underlayUrl; p.w=img.naturalWidth; p.h=img.naturalHeight; markDirty(); fit(); render(); };"""),
    # 13. tweetalig blad (NL/EN): "U bevindt zich hier · You are here" en Engelse namen in de legenda (blad.js: legEn)
    ("""  const fs = SZ()*(ed?0.62:0.95), txt = ed ? o.name : 'U bevindt zich hier';
  const w = fs*0.56*txt.length + fs*1.4, hh = fs*1.75;""",
     """  // tweetalig: twee regels, "You are here" eronder (iets kleiner, schuin), zodat het label even breed blijft en alles erin past
  const fs = SZ()*(ed?0.62:0.95), en = !ed && DATA.settings.engels, txt = ed ? o.name : 'U bevindt zich hier';
  const w = fs*0.56*txt.length + fs*1.4, hh = fs*(en ? 2.85 : 1.75);"""),
    ("""    <text x="${cx}" y="${cy+fs*0.36}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fs}" fill="#fff">${esc(txt)}</text>""",
     """    ${en ? `<text x="${cx}" y="${cy-fs*0.2}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fs}" fill="#fff">${esc(txt)}</text><text x="${cx}" y="${cy+fs*0.95}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fs*0.82}" font-style="italic" fill="#fff">You are here</text>` : `<text x="${cx}" y="${cy+fs*0.36}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fs}" fill="#fff">${esc(txt)}</text>`}"""),
    ("""  let h = types.map(t=>`<div>${iconSVG(t)}<span>${esc(ICONS[t].n)}</span></div>`).join('');
  h += `<div>${routeLegendSVG()}<span>Vluchtrichting</span></div>`;""",
     """  const en = t => typeof legEn === 'function' ? legEn(t) : '';
  let h = types.map(t=>`<div>${iconSVG(t)}<span>${esc(ICONS[t].n)}${en(t)}</span></div>`).join('');
  h += `<div>${routeLegendSVG()}<span>Vluchtrichting${en('route')}</span></div>`;"""),
    # 14. Ronde 12: is er een rondgang afgerond, dan staat bij het gebouwdeel die uitkomst (js/rondgang.js deelStatus) in plaats
    #     van "Nog niet gecontroleerd tijdens een rondgang". p.checked (in de vingerafdruk) blijft zoals het is.
    ('  ${p.checked?\'\':`<div class="sec" style="padding:8px 14px"><p class="note warn" style="margin:0;padding:5px 9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="De symbolen zijn automatisch overgenomen uit de oude plattegrond. Zet Toon oude plattegrond aan om te vergelijken, en loop daarna een rondgang om te controleren of alles nog klopt."><b>Nog niet gecontroleerd</b> tijdens een rondgang</p></div>`}',
     '  ${(typeof RONDGANG!==\'undefined\' && RONDGANG.deelStatus(p)) || (p.checked?\'\':`<div class="sec" style="padding:8px 14px"><p class="note warn" style="margin:0;padding:5px 9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="De symbolen zijn automatisch overgenomen uit de oude plattegrond. Zet Toon oude plattegrond aan om te vergelijken, en loop daarna een rondgang om te controleren of alles nog klopt."><b>Nog niet gecontroleerd</b> tijdens een rondgang</p></div>`)}'),
]


def pas_toe(s):
    for oud, nieuw in REPARATIES:
        c = s.count(oud)
        if c != 1:
            sys.exit(f"reparatie past niet (verwacht 1x, gevonden {c}x): {oud[:90]!r}")
        s = s.replace(oud, nieuw)
    return s


if __name__ == "__main__":
    pad = sys.argv[1]
    t = pas_toe(open(pad, encoding="utf-8").read())
    open(pad, "w", encoding="utf-8").write(t)
    print("reparaties toegepast op", pad)
