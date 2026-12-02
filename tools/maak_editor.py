#!/usr/bin/env python3
"""Zet de bewerktool uit het prototype (één los HTML-bestand) om naar js/editor.js voor Spirix Plattegrond.

Gebruik: python3 tools/maak_editor.py <prototype-editor.js> js/editor.js
Het prototype bewaarde in zichzelf of in een Claude-artefact; hier bewaart js/laden.js in de browser (IndexedDB).
Elke vervanging moet precies passen; anders stopt het script, zodat niets stilletjes misgaat.
Wijzig js/editor.js niet met de hand: zet een wijziging hier of in tools/editor_reparaties.py, anders verdwijnt hij bij de volgende omzetting.
"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from editor_reparaties import pas_toe  # noqa: E402  reparaties bovenop het prototype (zie dat bestand)

src, dst = sys.argv[1], sys.argv[2]
s = open(src, encoding="utf-8").read()


def zet(oud, nieuw, n=1):
    global s
    c = s.count(oud)
    if c != n:
        sys.exit(f"verwacht {n}x, gevonden {c}x: {oud[:90]!r}")
    s = s.replace(oud, nieuw)


def zet_blok(begin, eind, nieuw):
    """vervang alles vanaf begin tot (niet met) eind"""
    global s
    i = s.index(begin)
    j = s.index(eind, i)
    s = s[:i] + nieuw + s[j:]


# --- kop en bewaren ---
zet("""   Ontruimingsplattegronden – bewerktool (één bestand, werkt offline)
   Data staat in <script id="plan-data">; Opslaan schrijft dat blok terug.""",
    """   Spirix Plattegrond – tekentafel (gebaseerd op het prototype Ontruimingsplattegronden)
   js/laden.js zet het project in <script id="plan-data"> en bewaart via Bewaren (IndexedDB).""")
zet("const HOST = !!(window.claude && typeof window.claude.use === 'function');", "const HOST = false;   // geen Claude-artefact: bewaren gaat via js/laden.js")
zet_blok("const TEMPLATE = (()=>{", "const $ = s =>", "const TEMPLATE = '';\n")

zet("address:'ADRES:  NOARDLING BV - PIETER ZEEMANSTRAAT 6  - SNEEK'", "address:''")
zet("DATA.savedAt = DATA.savedAt || 'origineel';", "DATA.savedAt = DATA.savedAt || 'origineel';\nconst BEDRIJF = () => String(DATA.settings.bedrijf || '').trim();")

# concept in localStorage -> automatisch bewaren in de browser
zet("""  dirty = true; updateSaveState(); if (HOST) cloudSoon();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(()=>{ try { localStorage.setItem(DKEY, JSON.stringify({base:DATA.savedAt, time:new Date().toISOString(), snap:snapshot()})); } catch(e){} }, 800);""",
    """  dirty = true; updateSaveState(); Bewaren.straks();""")
zet_blok("  el.textContent = HOST ?", "  $('#bUndo').disabled", """  el.textContent = Bewaren.fout ? '⚠ Niet bewaard' : dirty ? '● Bewaren…' : 'Bewaard';
  el.title = Bewaren.fout ? 'Bewaren in deze browser lukte niet. Download een reservekopie via Instellingen.' : 'Alles wordt automatisch bewaard in deze browser.';
  el.classList.toggle('dirty', dirty || !!Bewaren.fout);
  document.title = (BEDRIJF() ? BEDRIJF() + ' · ' : '') + 'Spirix Plattegrond';
""")
zet_blok("function checkDraft(){", "/* ---------------- online opslag", "function checkDraft(){}\n\n")
zet_blok("async function downloadHTML(){", "async function askChoice(", """async function downloadHTML(){ Bewaren.reservekopie(); }
""")
zet_blok("async function save(){", "let flashT=null;", """async function save(){ const ok = await Bewaren.nu(); flash(ok ? 'Bewaard in deze browser. Wijzigingen worden ook automatisch bewaard.' : 'Bewaren lukte niet. Download een reservekopie via Instellingen.'); }
""")
zet_blok("function showOffBanner(){", "function openExport(){", "function showOffBanner(){}\n")

# afdrukken: gewoon de browser
zet("""$('#pvGo').onclick = () => { if (!HOST){ window.print(); return; }""", """$('#pvGo').onclick = () => { window.print(); return;""")

# namen van het bedrijf in plaats van Noardling
zet("""  $('.bname').innerHTML = MODE==='cal' ? 'Calamiteitenplattegronden<small>Brandweer · Noardling B.V. · Sneek</small>' : 'Ontruimingsplattegronden<small>Noardling B.V. · Sneek</small>';""",
    """  $('.bname').innerHTML = MODE==='cal' ? `Calamiteitenplattegronden<small>Brandweer · ${esc(BEDRIJF())}</small>` : `Ontruimingsplattegronden<small>${esc(BEDRIJF())}</small>`;""")

# tabbladen: + gebouwdeel toevoegen
zet("""<span class="chk" title="Gecontroleerd">✓</span>':''}</button>`; }).join('');""",
    """<span class="chk" title="Gecontroleerd">✓</span>':''}</button>`; }).join('') + (MODE==='cal' ? '' : `<button class="tab plus" id="tabPlus" title="Nog een gebouwdeel of verdieping inlezen">+ Gebouwdeel</button>`);
  { const t=$('#tabPlus'); if (t) t.onclick=()=>Bewaren.gebouwdeelToevoegen(); }""")

# gebouwdeel verwijderen (in het overzicht rechts)
zet("""    <label class="check"><input type="checkbox" id="pChecked" ${p.checked?'checked':''}> <span>Gecontroleerd tijdens rondgang${p.checked?`<br><span class="muted">op ${esc(p.checked)}</span>`:''}</span></label>
  </div>""",
    """    <label class="check"><input type="checkbox" id="pChecked" ${p.checked?'checked':''}> <span>Gecontroleerd tijdens rondgang${p.checked?`<br><span class="muted">op ${esc(p.checked)}</span>`:''}</span></label>
    <button class="btn danger" id="pDelPart" style="margin-top:8px">Gebouwdeel verwijderen…</button>
  </div>""")
zet("""  on('#pRev','change',ev=>{ pushUndo(); p.rev=ev.target.value; });""",
    """  on('#pRev','change',ev=>{ pushUndo(); p.rev=ev.target.value; });
  on('#pDelPart','click',()=>delPart(p));""")
zet("""/* ---------------- startscherm en versie kiezen ---------------- */""",
    """async function delPart(p){
  const n=DATA.parts.filter(q=>!q.calOnly).length; if (n<=1){ flashWarn('Dit is het enige gebouwdeel. Lees eerst een ander gebouwdeel in, of verwijder het hele project op het startscherm.'); return; }
  if (!await askChoice(`"${p.name}" verwijderen, met alle muren, symbolen, vluchtroutes en ophanglocaties? Ongedaan maken (Ctrl+Z) kan niet bij verwijderen.`, 'Verwijderen', 'Annuleren')) return;
  DATA.parts.splice(DATA.parts.indexOf(p),1); for (const q of DATA.parts) if (q.compose) q.compose=q.compose.filter(c=>c.id!==p.id);
  undoStack=[]; redoStack=[]; cur=Math.max(0, DATA.parts.findIndex(partVisible)); sel=[]; markDirty(); renderTabs(); fit(); render(); renderCompass(); flash('Gebouwdeel verwijderd.');
}
/* ---------------- startscherm en versie kiezen ---------------- */""")

# eerste keer: meteen in de ontruimingsplattegronden als je net een gebouwdeel hebt ingelezen
zet("""{ const hm=(location.hash||'').slice(1); if (hm==='ontr' || hm==='cal') setMode(hm); else showHome(); }""",
    """{ const hm=(location.hash||'').slice(1), d=new URLSearchParams(location.search).get('d'), di=d ? DATA.parts.findIndex(q=>q.id===d) : -1;
  if (di>=0){ cur=di; if (VIEWMODE) setViewMode(false, true); setMode('ontr'); history.replaceState(null,'',location.pathname+'?p='+encodeURIComponent(Bewaren.id)); }
  else if (hm==='ontr' || hm==='cal') setMode(hm); else showHome(); }""")

# startscherm: naam van het bedrijf
zet("""function renderHome(){""", """function renderHome(){
  { const b=$('#homeBedrijf'); if (b) b.textContent=BEDRIJF(); }""")

# knoppen voor losse kopie / gedeelde versie bestaan niet meer
zet("$('#bExport').onclick = openExport;", "")
zet("$('#bImport').onclick = openImport;", "")

# een leeg gebouwdeel zonder onderlegger mag geen kapotte afbeelding geven

# reparaties na het prototype (vluchtroutes boven een dekkende onderlegger, Ctrl+A, ...): tools/editor_reparaties.py
s = pas_toe(s)

open(dst, "w", encoding="utf-8").write(s)
print("editor.js gemaakt,", len(s), "tekens")
