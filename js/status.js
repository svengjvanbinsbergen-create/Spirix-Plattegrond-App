"use strict";
/* Spirix Plattegrond · status van het plan in de tekentafel: concept of vastgesteld (datum, versie, door wie).
   Eén bron met het startscherm en de voettekst op het blad: DATA.settings.revisie {status, versie, datum, t} en
   DATA.settings.vastgesteld (door wie). Draait na editor.js, blad.js en navigatie.js.
   - Bovenaan staat de status als knop; die opent een venster om hem te veranderen (een stap in Ongedaan maken).
   - Wijzig je een vastgesteld plan (tekening, teksten of indeling van het blad), dan wordt het vanzelf weer concept, met het
     volgende versienummer, en zegt een melding dat. Ctrl+Z zet de wijziging en de status samen terug. */
/* global DATA, Revisie, undoStack, snapshot, markDirty:writable, undo:writable, redo:writable, pushUndo, NAV, flash */
const STATUS = (() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const S = () => DATA.settings;
  // de inhoud van het plan zonder de status zelf (vastgesteld door, revisie)
  const inhoud = () => { const o = JSON.parse(snapshot()); delete o.s.revisie; delete o.s.vastgesteld; return JSON.stringify(o); };
  let basis = null, herstel = false, timer = null;
  const meet = () => { basis = Revisie.van(S()).status === 'vastgesteld' ? inhoud() : null; };

  function toon(){
    let b = $('#statusKnop');
    if (!b){ b = document.createElement('button'); b.type = 'button'; b.id = 'statusKnop'; b.className = 'statuspil';
      const brand = document.querySelector('header .brand'); (brand || document.body).insertAdjacentElement('afterend', b); b.onclick = venster; }
    const v = Revisie.van(S()), vast = v.status === 'vastgesteld';
    b.classList.toggle('vast', vast);
    b.innerHTML = `<span class="stip" aria-hidden="true"></span>${vast ? 'Vastgesteld' : 'Concept'}${v.versie ? ` <small>v${esc(v.versie)}</small>` : ''}`;
    b.title = (vast ? `Vastgesteld${v.datum ? ' op ' + Revisie.dag(v.datum) : ''}${S().vastgesteld ? ' door ' + S().vastgesteld : ''}, versie ${v.versie}. Wijzig je het plan, dan wordt het weer concept.` : `Concept${v.versie ? ', versie ' + v.versie + ' in bewerking' : ''}. Klaar? Stel het plan vast.`) + ' Klik om de status te veranderen.';
    b.setAttribute('aria-label', 'Status van het plan: ' + Revisie.label(S()) + '. Status veranderen');
  }

  function venster(){
    let d = $('#dlgStatusEd');
    if (!d){
      d = document.createElement('dialog'); d.id = 'dlgStatusEd'; d.style.maxWidth = 'min(480px,94vw)';
      d.innerHTML = `<form method="dialog"><div class="dlg-h">Status van het plan <button class="btn icon x" type="button" data-x aria-label="Sluiten">✕</button></div><div class="dlg-b">
        <label class="check"><input type="radio" name="seStatus" value="concept"> <span><b>Concept</b> · nog in bewerking of nog niet goedgekeurd</span></label>
        <label class="check"><input type="radio" name="seStatus" value="vastgesteld"> <span><b>Vastgesteld</b> · goedgekeurd en in gebruik</span></label>
        <div id="seVast"><div class="row" style="gap:10px"><div class="field" style="flex:1"><label for="seDatum">Vastgesteld op</label><input type="date" id="seDatum"></div>
          <div class="field" style="width:110px"><label for="seVersie">Versie</label><input type="number" id="seVersie" min="1" max="999" step="1"></div></div>
          <div class="field"><label for="seDoor">Vastgesteld door (komt onderaan op de plattegronden)</label><input type="text" id="seDoor" maxlength="80" placeholder="bijv. QHSE-manager"></div></div>
        <p class="muted" style="margin:6px 0 12px">De status staat onderaan op elk blad. Wijzig je een vastgesteld plan, dan wordt het vanzelf weer concept met het volgende versienummer.</p>
        <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" type="button" data-x>Annuleren</button><button class="btn primary" id="seKnop">Opslaan</button></div></div></form>`;
      document.body.appendChild(d);
      d.querySelectorAll('[data-x]').forEach(x => x.onclick = () => d.close());
      d.querySelectorAll('input[name=seStatus]').forEach(x => x.onchange = bij);
      d.querySelector('form').onsubmit = ev => {
        ev.preventDefault();
        const vast = d.querySelector('input[value=vastgesteld]').checked, oud = Revisie.van(S()), t = new Date().toISOString();
        const nieuw = vast ? {status: 'vastgesteld', datum: $('#seDatum').value || Revisie.vandaag(), versie: Math.max(1, Math.round(+$('#seVersie').value || 1)), t}
          : {status: 'concept', versie: oud.status === 'vastgesteld' ? oud.versie + 1 : oud.versie, t};
        if (!nieuw.versie) delete nieuw.versie;
        const door = vast ? $('#seDoor').value.trim() : S().vastgesteld || '';
        d.close();
        if (JSON.stringify(Object.assign({}, nieuw, {t: 0})) === JSON.stringify(Object.assign({}, S().revisie || {status: 'concept'}, {t: 0})) && door === (S().vastgesteld || '')) return;
        pushUndo(); S().revisie = nieuw; S().vastgesteld = door; meet(); markDirty(); toon(); herteken();
        melding(vast ? `Vastgesteld: versie ${nieuw.versie}, ${Revisie.dag(nieuw.datum)}. Dat staat nu onderaan op elk blad.` : `Het plan is weer concept${nieuw.versie ? ', versie ' + nieuw.versie : ''}.`);
      };
    }
    function bij(){ const vast = d.querySelector('input[value=vastgesteld]').checked; $('#seVast').style.opacity = vast ? '' : '.45'; ['seDatum', 'seVersie', 'seDoor'].forEach(i => { $('#' + i).disabled = !vast; }); }
    const v = Revisie.van(S());
    d.querySelector(`input[value=${v.status}]`).checked = true;
    $('#seDatum').value = v.datum || Revisie.vandaag(); $('#seVersie').value = Revisie.volgende(S()); $('#seDoor').value = S().vastgesteld || '';
    bij(); d.showModal(); d.querySelector('input[name=seStatus]:checked').focus();
  }
  const melding = t => { try { NAV.toast(t, {sluit: true, ms: 9000}); } catch(e){ try { flash(t); } catch(x){} } };
  // de voettekst op het blad volgt de status
  function herteken(){ try { if (!$('#printView').hidden) renderPrint(); } catch(e){} }   // eslint-disable-line no-undef

  // een wijziging aan een vastgesteld plan: weer concept, met het volgende versienummer (eenmalig, met een melding)
  function controleer(){
    if (herstel || Revisie.van(S()).status !== 'vastgesteld'){ if (Revisie.van(S()).status !== 'vastgesteld') basis = null; return; }
    if (basis == null){ meet(); return; }   // net vastgesteld (bijv. teruggezet of overgenomen): dit is het uitgangspunt
    if (inhoud() === basis) return;
    const oud = Revisie.van(S()), nieuw = Revisie.naWijziging(S());
    S().revisie = nieuw; basis = null; md(); toon(); herteken();   // ook de nieuwe status bewaren
    melding(`Dit plan was vastgesteld (versie ${oud.versie}). Door deze wijziging is het weer concept, versie ${nieuw.versie}. Stel het opnieuw vast als het klaar is (status bovenaan). Ctrl+Z zet de wijziging en de status terug.`);
  }
  const md = markDirty;
  // meteen (niet later): wie direct daarna bewaart, bewaart de nieuwe status mee. Alleen bij een vastgesteld plan kost dit iets.
  // en nog eens even later: veel bewerkingen zetten eerst een stap (pushUndo, die markDirty aanroept) en veranderen daarna pas iets
  markDirty = function(){ const r = md.apply(this, arguments); controleer(); clearTimeout(timer); timer = setTimeout(() => { controleer(); toon(); }, 60); return r; };
  // ongedaan maken / opnieuw: de status komt mee terug uit de geschiedenis; daarna geldt die als nieuw uitgangspunt
  const om = f => function(){ herstel = true; clearTimeout(timer); try { return f.apply(this, arguments); } finally { herstel = false; meet(); toon(); } };
  undo = om(undo); redo = om(redo);

  meet(); toon();
  return {toon, venster, meet, get basis(){ return basis; }};
})();
