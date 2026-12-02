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
