"use strict";
/* Spirix Plattegrond · status van het plan in de tekentafel: concept of vastgesteld (datum, versie, door wie).
   Eén bron met het startscherm en de voettekst op het blad: DATA.settings.revisie {status, versie, datum, laatste, hash, oud, t} en
   DATA.settings.vastgesteld (door wie). Draait na editor.js, blad.js en navigatie.js.
   - Bovenaan staat de status als knop; die opent een venster om hem te veranderen (een stap in Ongedaan maken).
   - Wijzig je een vastgesteld plan (tekening, teksten of indeling van het blad), dan wordt het vanzelf weer concept, met het
     volgende versienummer, en zegt een melding dat. Ctrl+Z zet de wijziging en de status samen terug. */
/* global DATA, Revisie, undoStack, snapshot, markDirty:writable, undo:writable, redo:writable, pushUndo, NAV, flash */
const STATUS = (() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const S = () => DATA.settings;
  // Vastgesteld = de inhoud heeft nog de vingerafdruk van het moment van vaststellen (Revisie.hash: alles wat op de bladen
  // komt, ook de onderlegger, maten, legenda en "vastgesteld door"). piek = hoogste ooit vastgestelde versie in dit tabblad.
  let herstel = false, timer = null, piek = 0;
  const bijPiek = () => { const v = Revisie.van(S()); piek = Math.max(piek, v.laatste || 0, v.status === 'vastgesteld' ? v.versie : 0); };
  // bij het openen: wat de tekentafel en het blad zelf aanvullen (standaardteksten, standaardindeling) eerst aanmaken, en dan
  // de vingerafdruk van wat er nu staat als uitgangspunt nemen (alleen in het geheugen; bewaard wordt pas bij een wijziging).
  // Elke schrijfactie (startscherm, ander tabblad, bestand) controleert de vingerafdruk al bij het bewaren.
  let rauw = null, rauw0 = null;
  // wat er wordt bewaard (laden.js): is het plan nog vastgesteld met dezelfde vaststelling en is er sinds het openen niets aan de
  // inhoud veranderd, dan de inhoud zoals hij in de opslag stond (zonder wat het openen aanvulde; dat vult het openen weer aan).
  // Alleen wat buiten de vingerafdruk valt (status, onderlegger, interne velden) komt uit de tekentafel. Zo blijft de vingerafdruk
  // van de vaststelling kloppen, ook voor een ander tabblad en een oudere versie van de app.
  function opslagVorm(d){
    const r = d && d.settings && d.settings.revisie;
    if (!rauw || !r || r.status !== 'vastgesteld' || r.hash !== rauw.h0 || Revisie.hash(d) !== rauw.h1) return d;
    const uit = JSON.parse(rauw.json), los = k => k[0] === '_' || ['ref', 'underlayUrl', 'refUrl'].includes(k);
    for (const k of Object.keys(d)) if (k !== 'settings' && k !== 'parts') uit[k] = d[k];
    uit.settings = uit.settings || {}; for (const k of Object.keys(uit.settings)) if (k[0] === '_') delete uit.settings[k];
    for (const k of Object.keys(d.settings)) if (k === 'revisie' || k[0] === '_') uit.settings[k] = d.settings[k];
    (uit.parts || []).forEach((p, i) => { const q = d.parts[i] || {}; for (const k of Object.keys(p)) if (los(k)) delete p[k]; for (const k of Object.keys(q)) if (los(k)) p[k] = q[k]; });
    return Revisie.hash(uit) === r.hash ? uit : d;
  }
  function meet(){
    rauw = null; rauw0 = null;
    // eerst: klopt wat er is geladen (zoals het in de opslag staat, vóór wat laden.js en de tekentafel zelf aanvullen) met de opgeslagen
    // vingerafdruk? Zo niet: concept. Pas daarna aanvullen en de vingerafdruk opnieuw berekenen.
    const r0 = S().revisie;
    if (r0 && typeof r0 === 'object' && r0.status === 'vastgesteld'){
      let geladen = null; try { geladen = JSON.parse(window.PLAN_OPSLAG || document.getElementById('plan-data').textContent); } catch(e){}
      if (geladen && geladen.settings){ geladen.settings.revisie = JSON.parse(JSON.stringify(r0)); if (Revisie.controleer(geladen, window.PLAN_NAAM)){ S().revisie = geladen.settings.revisie; bijPiek(); return; }
        if (r0.hash && Revisie.hash(geladen) === r0.hash) rauw0 = JSON.stringify(geladen); }
    }
    try { const T = S(); if (!T.texts && typeof DEFAULT_TEXTS !== 'undefined') T.texts = JSON.parse(JSON.stringify(DEFAULT_TEXTS)); if (typeof BLAD !== 'undefined'){ BLAD.sjabloon(false); BLAD.sjabloon(true); } } catch(e){}   // eslint-disable-line no-undef
    // De vingerafdruk van een vaststelling (r.hash) verandert nooit. Verandert het aanvullen bij het openen iets (een plan dat op
    // het startscherm is vastgesteld en nog nooit in de tekentafel open was), dan geldt de aangevulde inhoud in dit tabblad als
    // dezelfde (Revisie._aangevuld, alleen in het geheugen), en bewaart opslagVorm de inhoud zoals hij in de opslag stond zolang
    // er niets aan veranderde. De legenda wordt bij het openen niet vastgelegd: een op het startscherm vastgesteld plan houdt
    // een passende legenda (pas:1); alleen vaststellen in de tekentafel legt hem vast zoals hij dan op het blad staat.
    // (en de afgedrukte bedrijfsnaam vastleggen als die nog niet bij de vaststelling stond; bewaard bij de volgende keer bewaren)
    const r = S().revisie; if (r && typeof r === 'object' && r.status === 'vastgesteld'){ const h = Revisie.hash(DATA);
      if (!r.hash) r.hash = h;   // vastgesteld in de vorige versie van de app (zonder vingerafdruk): de inhoud van nu
      else if (h !== r.hash && rauw0 !== null){ Revisie._aangevuld.set(h, r.hash); rauw = {json: rauw0, h0: r.hash, h1: h}; }
      if (r.inhoud) r.inhoud = Revisie.inhoud(DATA); if (typeof r.bedrijf !== 'string' && Revisie.drukNaam(DATA)) r.bedrijf = Revisie.drukNaam(DATA); }
    bijPiek();
  }

  function toon(){
    let b = $('#statusKnop');
    if (!b){ b = document.createElement('button'); b.type = 'button'; b.id = 'statusKnop'; b.className = 'statuspil';
      const brand = document.querySelector('header .brand'); (brand || document.body).insertAdjacentElement('afterend', b); b.onclick = venster; }
    const v = Revisie.van(S()), vast = v.status === 'vastgesteld';
    b.classList.toggle('vast', vast);
    // op een smal scherm (tablet) alleen het bolletje en het versienummer, zodat de tabbladen van de gebouwdelen ruimte houden
    b.classList.toggle('mv', !!v.versie);
    b.innerHTML = `<span class="stip" aria-hidden="true"></span><span class="stw" data-k="${vast ? 'Vastg.' : 'Concept'}">${vast ? 'Vastgesteld' : 'Concept'}</span>${vast && v.oud ? '<span class="sto"> (overgenomen)</span>' : ''}${v.versie ? ` <small>v${esc(v.versie)}</small>` : ''}`;
    b.title = vast && v.oud ? Revisie.overgenomenUitleg(S()) + ' Klik om de status te veranderen.' : (vast ? `Vastgesteld${v.datum ? ' op ' + Revisie.dag(v.datum) : ''}${S().vastgesteld ? ' door ' + S().vastgesteld : ''}, versie ${v.versie}. Wijzig je het plan, dan wordt het weer concept.` : `Concept${v.versie ? ', versie ' + v.versie + ' in bewerking' : ''}. Klaar? Stel het plan vast.`) + ' Klik om de status te veranderen.';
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
          <div class="field"><label for="seDoor">Vastgesteld door (komt onderaan op de plattegronden)</label><input type="text" id="seDoor" maxlength="80" placeholder="bijv. QHSE-manager"></div>
          <p class="muted" id="seHint" style="margin:0 0 6px"></p></div>
        <div id="seWijz"></div>
        <p class="muted" style="margin:6px 0 12px">De status staat onderaan op elk blad; een concept krijgt daar ook de markering CONCEPT. Wijzig je een vastgesteld plan (ook "vastgesteld door"), dan wordt het vanzelf weer concept met het volgende versienummer.</p>
        <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn" type="button" data-x>Annuleren</button><button class="btn primary" id="seKnop">Opslaan</button></div></div></form>`;
      document.body.appendChild(d);
      d.querySelectorAll('[data-x]').forEach(x => x.onclick = () => d.close());
      d.querySelectorAll('input[name=seStatus]').forEach(x => x.onchange = bij);
      d.querySelector('form').onsubmit = ev => {
        ev.preventDefault();
        const vast = d.querySelector('input[value=vastgesteld]').checked;
        const keuze = {vast, datum: $('#seDatum').value, versie: $('#seVersie').value, door: $('#seDoor').value};
        // eerst op een kopie proberen: mag het (versies gaan nooit terug) en verandert er iets?
        const proef = Revisie.kies(JSON.parse(JSON.stringify({settings: S(), parts: DATA.parts.map(p => ({rev: p.rev}))})), keuze);
        if (proef.fout){ const x = $('#seVersie'); x.setCustomValidity(proef.fout); x.reportValidity(); x.focus(); x.select(); return; }
        d.close();
        if (!proef.gewijzigd) return;
        pushUndo();
        // vaststellen: de passend gemaakte legenda in de indeling vastleggen (zit dan in de vingerafdruk)
        if (vast) try { if (typeof BLAD !== 'undefined' && BLAD.legendaVastleggen) BLAD.legendaVastleggen(); } catch(e){}   // eslint-disable-line no-undef
        const nieuw = Revisie.kies(DATA, keuze).status; bijPiek(); markDirty(); toon(); herteken(); try { renderProps(); } catch(e){}   // eslint-disable-line no-undef
        // (de revisiedatum in het paneel volgt de datum van vaststellen)
        melding(vast ? `Vastgesteld: versie ${nieuw.versie}, ${Revisie.dag(nieuw.datum)}. Dat staat nu onderaan op elk blad.` : `Het plan is concept${nieuw.versie ? ', versie ' + nieuw.versie : ''}. Op het blad staat nu CONCEPT.`);
      };
    }
    function bij(){ const vast = d.querySelector('input[value=vastgesteld]').checked; $('#seVast').style.opacity = vast ? '' : '.45'; ['seDatum', 'seVersie', 'seDoor'].forEach(i => { $('#' + i).disabled = !vast; }); }
    const v = Revisie.van(S());
    d.querySelector(`input[value=${v.status}]`).checked = true;
    $('#seDatum').value = v.status === 'vastgesteld' ? v.datum || '' : Revisie.vandaag(); $('#seVersie').value = Revisie.volgende(S()); $('#seDoor').value = S().vastgesteld || '';
    $('#seVersie').setCustomValidity(''); $('#seVersie').oninput = () => $('#seVersie').setCustomValidity('');
    $('#seHint').textContent = (v.laatste ? `Laatst vastgestelde versie: ${v.laatste}. Opnieuw vaststellen kan met versie ${Revisie.minimum(S())} of hoger. ` : '') + 'De datum van vaststellen staat onderaan op elk blad ("Vastgesteld op …"); de revisiedatum per gebouwdeel blijft.';
    // wat er sinds de vorige vaststelling veranderde (wijzigingen.js), met "Op de kaart"
    try { const w = $('#seWijz'); w.innerHTML = typeof WIJZIGINGEN !== 'undefined' ? WIJZIGINGEN.html() : '';   // eslint-disable-line no-undef
      const k = $('#wzKaart'); if (k) k.onclick = () => { d.close(); WIJZIGINGEN.toon(); }; } catch(e){}   // eslint-disable-line no-undef
    bij(); d.showModal(); passendOpScherm(d); d.querySelector('input[name=seStatus]:checked').focus();   // focus schuift het beeld naar het venster
  }
  // op een smal scherm (telefoon) kan de tekentafel breder zijn dan wat je ziet: het venster dan in het zichtbare deel, en scrollbaar
  function passendOpScherm(d){
    const vv = window.visualViewport, w = vv ? vv.width : innerWidth, h = vv ? vv.height : innerHeight;
    if (w >= 520){ d.style.position = ''; d.style.left = ''; d.style.top = ''; d.style.margin = ''; d.style.width = ''; d.style.maxHeight = ''; return; }
    // links bovenin de pagina (niet in het midden van een tekentafel die breder is dan het scherm), op schermbreedte
    Object.assign(d.style, {position: 'fixed', margin: '0', left: '8px', top: '8px', width: (w - 16) + 'px', maxWidth: (w - 16) + 'px', maxHeight: (h - 16) + 'px', overflow: 'auto'});
  }
  const melding = t => { try { NAV.toast(t, {sluit: true, ms: 9000}); } catch(e){ try { flash(t); } catch(x){} } };
  // de voettekst op het blad volgt de status
  function herteken(){ try { if (!$('#printView').hidden) renderPrint(); } catch(e){} }   // eslint-disable-line no-undef

  // een vastgesteld plan waarvan de inhoud niet meer klopt met wat er is vastgesteld: concept, volgende versie (met een melding)
  function controleer(stil){
    if (herstel || Revisie.van(S()).status !== 'vastgesteld') return false;
    const oud = Revisie.van(S());
    if (!Revisie.controleer(DATA)) return false;
    const nieuw = Revisie.van(S()); md(); toon(); herteken();   // ook de nieuwe status bewaren
    if (!stil) melding(`Dit plan was vastgesteld (versie ${oud.versie}). Door deze wijziging is het weer concept, versie ${nieuw.versie}. Stel het opnieuw vast als het klaar is (status bovenaan). Ctrl+Z zet de wijziging en de status terug.`);
    return true;
  }
  const md = markDirty;
  // meteen (niet later): wie direct daarna bewaart, bewaart de nieuwe status mee. Alleen bij een vastgesteld plan kost dit iets.
  // en nog eens even later: veel bewerkingen zetten eerst een stap (pushUndo, die markDirty aanroept) en veranderen daarna pas iets
  markDirty = function(){ const r = md.apply(this, arguments); controleer(); clearTimeout(timer); timer = setTimeout(() => { controleer(); toon(); }, 60); return r; };
  // ongedaan maken / opnieuw: de status komt mee terug uit de geschiedenis (met de vingerafdruk), maar de laatst vastgestelde
  // versie gaat nooit omlaag; klopt de inhoud niet met de status, dan concept
  const om = f => function(){ herstel = true; clearTimeout(timer); try { return f.apply(this, arguments); } finally { herstel = false; Revisie.hoogste(S(), {laatste: piek}); controleer(true); bijPiek(); toon(); herteken(); } };
  undo = om(undo); redo = om(redo);

  meet(); toon();
  return {toon, venster, meet, controleer, opslagVorm, get piek(){ return piek; },
    // status uit een ander tabblad overgenomen ("Mijn versie bewaren"): die geldt alleen voor de inhoud die daar is vastgesteld
    overgenomen(){ Revisie.hoogste(S(), {laatste: piek}); controleer(); bijPiek(); toon(); herteken(); }};
})();
