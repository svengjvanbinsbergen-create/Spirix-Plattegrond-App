"use strict";
/* Spirix Plattegrond · project laden in de tekentafel en automatisch bewaren in de browser */
/* Twee tabbladen met hetzelfde project: elk tabblad onthoudt welke versie (stempel) het kent.
   - Geen eigen onbewaarde wijzigingen en elders bewaard: stil de nieuwere versie laden (nooit schrijven of vragen).
   - Wel eigen wijzigingen: bewaren schrijft alleen als het opgeslagen project nog de bekende versie is; anders vragen:
     de andere versie laden of de eigen versie bewaren.
   - Project in een ander tabblad verwijderd: niet stilletjes opnieuw aanmaken, maar melden (met reservekopie).
   Een BroadcastChannel meldt de andere tabbladen meteen dat er bewaard of verwijderd is. */
// de versie van de app waaruit deze pagina komt ("?v=..." achter laden.js, gezet door tools/sw_versie.py): de scripts van de
// tekentafel komen uit dezelfde versie (zie sw.js), nooit een mengsel van een oude pagina en nieuwe scripts
const APP_VERSIE = (() => { try { const v = new URL(document.currentScript.src).searchParams.get('v'); return /^[0-9a-f]{16}$/.test(v || '') ? v : ''; } catch(e){ return ''; } })();
const Bewaren = (() => {
  const q = new URLSearchParams(location.search), id = q.get('p');
  // de status van het plan zoals die in de opslag stond toen dit tabblad laadde of bewaarde: zo zie je bij een conflict of een
  // ander tabblad (het startscherm) de status veranderde
  const statusVan = s => JSON.stringify({r: (s && s.revisie) || null, v: (s && s.vastgesteld) || ''});
  let basisStatus = '';
  // de tekening (alles in de vingerafdruk) en de status zoals bij het laden of het laatste bewaren: is er sindsdien alleen aan de
  // rondgang gewerkt, dan kan een conflict met een ander tabblad zonder vragen worden opgelost (rondgangen samenvoegen). Alles behalve de rondgang telt mee.
  let basisTekening = '';
  const tekeningVan = d => { try { const c = Object.assign({}, d); delete c.rondgang; delete c.savedAt; return Revisie._cyrb(JSON.stringify(c)); } catch(e){ return ''; } };
  // zonder wat het openen aanvulde, zolang een vastgesteld plan niet veranderde (status.js)
  const opslagVorm = d => { try { return typeof STATUS !== 'undefined' && STATUS.opslagVorm ? STATUS.opslagVorm(d) : d; } catch(e){ return d; } };   // eslint-disable-line no-undef
  let rec = null, timer = null, bezig = false, nogEens = false, basis = '', herladen = false, kanaal = null, weg = false, wijzigingen = 0;
  function schrijf(){
    try { if (typeof STATUS !== 'undefined') STATUS.controleer(); } catch(e){}   // eslint-disable-line no-undef
    rec.data = opslagVorm(JSON.parse(JSON.stringify(DATA)));   // eslint-disable-line no-undef
    // de projectnaam is van het startscherm (los van de bedrijfsnaam op de plattegronden); bewaarAls neemt hem over uit de opslag
    return Opslag.bewaarAls(rec, basis).then(r => {
      if (r.ok){ basis = Opslag.stempel(rec); basisTekening = tekeningVan(DATA); try { if (kanaal) kanaal.postMessage({id, stempel: basis}); } catch(e){}   // eslint-disable-line no-undef
        basisStatus = statusVan(rec.data.settings);
        // de opslag bewaakt de status ook (vingerafdruk, laatste versie): wat daar is bewaard, geldt hier ook
        const S = DATA.settings;   // eslint-disable-line no-undef
        if (JSON.stringify(rec.data.settings.revisie || null) !== JSON.stringify(S.revisie || null)){ S.revisie = JSON.parse(JSON.stringify(rec.data.settings.revisie));
          try { STATUS.toon(); } catch(e){} }   // eslint-disable-line no-undef
      }
      return r;
    });
  }
  // herladen met de versie uit een ander tabblad: eerst onthouden waar je was (versie, gebouwdeel, weergave), zodat de
  // tekentafel daar terugkomt in plaats van op het keuzescherm "Wat wil je bewerken?"
  const STAND = 'spirix-plattegrond-stand:' + id;
  function onthoudStand(){
    try {
      /* global MODE, cur, view, vrot, sel, tool */
      const home = !document.getElementById('home') || !document.getElementById('home').hidden, p = DATA.parts[cur];   // eslint-disable-line no-undef
      sessionStorage.setItem(STAND, JSON.stringify({t: Date.now(), home, mode: MODE, deel: p && p.id, view: p && view[p.id], vr: p && vrot[p.id] || 0, sel: sel.slice(0, 500), tool}));   // eslint-disable-line no-undef
    } catch(e){}
  }
  // "Mijn versie bewaren": mijn tekening, maar de status die elders (startscherm) is gezet blijft, tenzij ik hem hier daarna
  // zelf nog veranderde. Naam en prullenbak neemt Opslag.bewaarAls altijd uit de opslag.
  function neemStatusOver(ander){
    const zij = ander && ander.data && ander.data.settings || {}, mijn = DATA.settings;   // eslint-disable-line no-undef
    if (statusVan(zij) === basisStatus) return;   // elders niet veranderd
    const t = v => (v && v.t) || '', mijnVeranderd = statusVan(mijn) !== basisStatus;
    if (!mijnVeranderd || t(zij.revisie) > t(mijn.revisie)){
      mijn.revisie = zij.revisie; mijn.vastgesteld = zij.vastgesteld || '';
      // de status van daar hoort bij de inhoud van daar: met mijn (andere) inhoud wordt het concept, volgende versie
      try { if (typeof STATUS !== 'undefined') STATUS.overgenomen(); } catch(e){}   // eslint-disable-line no-undef
    }
  }
  // bewust herladen (wat hier nog niet bewaard was, is samengevoegd of de gebruiker koos de andere versie): geen "Pagina verlaten?"
  function herlaad(){ herladen = true; onthoudStand(); try { dirty = false; } catch(e){} location.reload(); }   // eslint-disable-line no-undef
  // de versie uit het andere tabblad bewaren met de rondgangen van hier erbij (zie RONDGANG.samengevoegd)
  async function rondgangOp(ander, RG){
    try {
      const mijn = DATA.rondgang; if (!mijn) return;   // eslint-disable-line no-undef
      const r2 = JSON.parse(JSON.stringify(ander)); r2.data.rondgang = RG.samengevoegd(ander.data && ander.data.rondgang, mijn);
      delete r2.stempel; const r = await Opslag.bewaarAls(r2, Opslag.stempel(ander));
      if (r.ok) try { if (kanaal) kanaal.postMessage({id, stempel: Opslag.stempel(r2)}); } catch(e){}   // de andere tabbladen laden dit ook
    } catch(e){ console.warn('rondgang samenvoegen mislukt', e); }
  }
  // bewaren lukt niet (opslag vol, geen toegang): duidelijk zeggen, niet alleen het labeltje bovenaan; één keer tot het weer lukt
  let gemeld = false;
  async function meldFout(e){
    if (gemeld) return; gemeld = true;
    const vol = e && (e.name === 'QuotaExceededError' || /quota/i.test(String(e.message || e)));
    const k = await vraag(`Bewaren lukt niet${vol ? ': de opslag van deze browser is vol' : ''}. Wat je hier sinds het laatste bewaren hebt gedaan, staat nog NIET veilig. `
      + 'Download nu een reservekopie (met de foto\'s van de rondgang). ' + (vol ? 'Maak daarna ruimte: verwijder oude projecten uit de prullenbak of foto\'s die je niet meer nodig hebt.' : 'Probeer het daarna opnieuw.'),
      [['sluiten', 'Sluiten'], ['kopie', 'Reservekopie downloaden', true]]);
    if (k === 'kopie') download(metHuidigeData());
  }
  // eigen dialoog (de tekentafel gebruikt #dlgAsk voor haar eigen vragen); antwoord = sleutel van de knop, of null bij Esc
  function vraag(tekst, knoppen){
    let d = document.getElementById('dlgBewaren');
    if (!d){ d = document.createElement('dialog'); d.id = 'dlgBewaren'; d.style.maxWidth = 'min(480px,94vw)';
      d.innerHTML = '<div class="dlg-b" style="padding:18px 20px"><p id="bwrTekst" style="margin:0 0 14px;line-height:1.45"></p><div class="row" id="bwrKnoppen" style="justify-content:flex-end;gap:8px;flex-wrap:wrap"></div></div>';
      document.body.appendChild(d); }
    d.querySelector('#bwrTekst').textContent = tekst;
    const k = d.querySelector('#bwrKnoppen'); k.innerHTML = '';
    return new Promise(res => {
      knoppen.forEach(([sleutel, label, hoofd]) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn' + (hoofd ? ' primary' : ''); b.textContent = label;
        b.onclick = () => { d.oncancel = null; d.close(); res(sleutel); }; k.appendChild(b); });
      d.oncancel = () => { d.oncancel = null; res(null); };
      if (d.open) d.close();
      d.showModal();
    });
  }
  function vraagConflict(ander){
    const wanneer = ander && ander.gewijzigd ? new Date(ander.gewijzigd).toLocaleTimeString('nl-NL', {hour: '2-digit', minute: '2-digit'}) : '';
    return vraag(`Dit project is${wanneer ? ' om ' + wanneer : ''} in een ander tabblad of venster gewijzigd, terwijl je hier ook wijzigingen had. Welke versie wil je houden? `
      + 'Met "Andere versie laden" herlaadt deze pagina met die versie; wat je hier nog niet had bewaard, gaat dan verloren. '
      + 'Met "Mijn versie bewaren" overschrijft wat je hier ziet de versie uit het andere tabblad.',
      [['mijn', 'Mijn versie bewaren'], ['laden', 'Andere versie laden', true]]);
  }
  // met de foto's van de rondgangen (aparte opslag, zie Fotos in opslag.js)
  async function download(r){
    let fotos = {}; try { fotos = await Fotos.alsData(id); } catch(e){}
    const blob = new Blob([JSON.stringify(Object.assign({app: 'spirix-plattegrond-project', versie: 1, gemaakt: new Date().toISOString(), project: r}, Object.keys(fotos).length ? {fotos} : {}))], {type: 'application/json'});
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
    a.download = `plattegrond-${(r.naam || 'project').replace(/[^\w-]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  function metHuidigeData(){ const r = Object.assign({}, rec, {data: opslagVorm(JSON.parse(JSON.stringify(DATA)))}); delete r.stempel; return r; }   // eslint-disable-line no-undef
  async function verwijderd(){
    if (weg) return; weg = true;
    B.fout = new Error('Dit project is verwijderd in een ander tabblad'); B.fout.weg = true;
    try { updateSaveState(); } catch(e){}   // eslint-disable-line no-undef
    const k = await vraag('Dit project is verwijderd (naar de prullenbak), in een ander tabblad of venster. Wat je hier verandert, wordt niet meer bewaard. '
      + 'Terugzetten kan op het startscherm onder "Prullenbak"; dan werk je hier gewoon verder. Wil je dit werk nu al veilig hebben? Download dan een reservekopie.',
      [['sluiten', 'Sluiten'], ['kopie', 'Reservekopie downloaden', true]]);
    if (k === 'kopie') download(metHuidigeData());
  }
  const B = {
    id, fout: null,
    get record(){ return rec; },
    get herladen(){ return herladen; },
    get verwijderd(){ return weg; },
    // eenmalig: de plek van vóór het herladen (hooguit een minuut oud), of null
    stand(){ try { const s = JSON.parse(sessionStorage.getItem(STAND) || 'null'); sessionStorage.removeItem(STAND); return s && Date.now() - s.t < 60000 ? s : null; } catch(e){ return null; } },
    _koppel(r){ rec = r; basis = Opslag.stempel(r); basisStatus = statusVan(r.data && r.data.settings); basisTekening = tekeningVan(DATA);   // eslint-disable-line no-undef
      try { kanaal = new BroadcastChannel('spirix-plattegrond');
        kanaal.onmessage = ev => { const m = ev.data || {}; if (m.id !== id || herladen) return;
          if (m.weg) return verwijderd();
          // verwijderen ongedaan gemaakt op het startscherm: het project is terug, precies zoals het was; gewoon verder werken
          if (m.terug && weg && m.stempel === basis){ weg = false; B.fout = null; const d = document.getElementById('dlgBewaren'); if (d && d.open) d.close();
            try { updateSaveState(); } catch(e){} if (dirty) B.straks(); return; }   // eslint-disable-line no-undef
          if (!m.stempel || m.stempel === basis) return;
          if (!dirty && !bezig) herlaad(); else B.nu(); };   // eslint-disable-line no-undef
      } catch(e){ kanaal = null; } },
    straks(){ wijzigingen++; clearTimeout(timer); timer = setTimeout(() => B.nu(), 900); },
    async nu(){
      clearTimeout(timer);
      if (!rec || herladen) return false;
      if (weg){ B.fout = B.fout || new Error('verwijderd'); try { updateSaveState(); } catch(e){} return false; }   // eslint-disable-line no-undef
      if (bezig){ nogEens = true; return true; }
      bezig = true; let ok = true; const n0 = wijzigingen;
      try {
        if (!dirty){   // eslint-disable-line no-undef
          // niets te bewaren: alleen kijken of er elders een nieuwere versie is, en die dan stil laden
          const r = await Opslag.lees(id);
          if (!r){ bezig = false; verwijderd(); return false; }
          if (Opslag.stempel(r) !== basis){ herlaad(); bezig = false; return false; }
        } else {
          let r = await schrijf();
          if (r.weg){ bezig = false; verwijderd(); return false; }
          if (r.conflict){
            const RG = typeof RONDGANG !== 'undefined' ? RONDGANG : null;   // eslint-disable-line no-undef
            // hier alleen afgevinkt (de tekening en de status zijn niet veranderd): de andere versie nemen met de rondgangen van
            // allebei, en verder in de rondgang (na het herladen gaat de rondgang weer aan). Niets te vragen.
            if (RG && tekeningVan(DATA) === basisTekening){ await rondgangOp(r.ander, RG); herlaad(); bezig = false; return false; }   // eslint-disable-line no-undef
            const keus = await vraagConflict(r.ander);
            // de andere versie laden: de rondgang van dit tabblad gaat mee (samengevoegd), alleen de tekening van hier vervalt
            if (keus === 'laden'){ if (RG) await rondgangOp(r.ander, RG); herlaad(); bezig = false; return false; }
            if (keus === 'mijn'){ basis = Opslag.stempel(r.ander); neemStatusOver(r.ander); try { if (typeof RONDGANG !== 'undefined') RONDGANG.samenvoegen(r.ander); } catch(e){}   // eslint-disable-line no-undef
              r = await schrijf(); if (r.weg){ bezig = false; verwijderd(); return false; } }
          }
          if (r.ok){ B.fout = null; gemeld = false; if (wijzigingen === n0) dirty = false; }   // eslint-disable-line no-undef
          else { ok = false; B.fout = new Error('Dit project is in een ander tabblad gewijzigd'); B.fout.conflict = true; }
        }
      } catch(e){ console.warn('bewaren mislukt', e); ok = false; B.fout = e; meldFout(e); }
      bezig = false;
      try { updateSaveState(); } catch(e){}   // eslint-disable-line no-undef
      if (nogEens){ nogEens = false; B.straks(); }
      return ok;
    },
    async reservekopie(){
      await B.nu(); if (herladen) return;
      await download(weg ? metHuidigeData() : rec);
    },
    async gebouwdeelToevoegen(){ await B.nu(); if (herladen || weg) return; location.href = './?p=' + encodeURIComponent(id) + '&toevoegen=1'; }
  };
  return B;
})();

(async () => {
  const naarStart = () => { location.replace('./'); };
  if (!Bewaren.id) return naarStart();
  let rec;
  try { rec = await Opslag.lees(Bewaren.id); } catch(e){ rec = null; }
  if (!rec) return naarStart();
  if (rec.prullenbak){ location.replace('./?prullenbak=' + encodeURIComponent(rec.id)); return; }   // staat in de prullenbak: daar terugzetten
  const d = rec.data = rec.data || {};
  d.parts = d.parts || []; d.settings = d.settings || {};
  // de inhoud zoals hij in de opslag staat (vóór wat er bij het openen wordt aangevuld): daaraan toetst status.js de
  // vingerafdruk. Aanvullen bij het openen (bedrijfsnaam, standaardteksten, standaardindeling) maakt nooit concept.
  window.PLAN_OPSLAG = JSON.stringify(d); window.PLAN_NAAM = rec.naam || '';
  if (!String(d.settings.bedrijf || '').trim()) d.settings.bedrijf = Revisie.drukNaam(d, rec.naam);   // dezelfde schrijfwijze als bij vaststellen
  if (!d.parts.some(p => !p.calOnly)){ location.replace('./?p=' + encodeURIComponent(rec.id) + '&toevoegen=1'); return; }
  document.getElementById('plan-data').textContent = JSON.stringify(d);
  const laad = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src + (APP_VERSIE ? '?v=' + APP_VERSIE : ''); s.onload = res; s.onerror = rej; document.body.appendChild(s); });
  try {
    await laad('js/editor.js');
    await laad('js/blad.js');
    await laad('js/navigatie.js');
    await laad('js/status.js');
    await laad('js/plancheck.js');
    await laad('js/routevoorstel.js');
    await laad('js/wijzigingen.js');
    await laad('js/werkruimte.js');
    await laad('js/rondgang.js');
  } catch(e){ document.getElementById('laden').textContent = 'De tekentafel kon niet worden geladen. Herlaad de pagina.'; console.error(e); return; }
  Bewaren._koppel(rec);
  document.getElementById('laden').remove();
  Opslag.vastzetten();
  window.addEventListener('pagehide', () => { if (dirty && !Bewaren.herladen && !Bewaren.verwijderd) Bewaren.nu(); });   // eslint-disable-line no-undef
})();
