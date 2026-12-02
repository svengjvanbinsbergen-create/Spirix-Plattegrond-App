"use strict";
/* Spirix Plattegrond · project laden in de tekentafel en automatisch bewaren in de browser */
/* Twee tabbladen met hetzelfde project: elk tabblad onthoudt welke versie (stempel) het kent. Bewaren schrijft alleen als het
   opgeslagen record nog die versie is; anders vraagt het of je de andere versie wilt laden of de jouwe wilt bewaren.
   Een BroadcastChannel meldt het andere tabblad meteen dat er bewaard is. */
const Bewaren = (() => {
  const q = new URLSearchParams(location.search), id = q.get('p');
  let rec = null, timer = null, bezig = false, nogEens = false, basis = '', herladen = false, kanaal = null;
  function schrijf(){
    rec.data = JSON.parse(JSON.stringify(DATA));   // eslint-disable-line no-undef
    if (rec.data.settings && rec.data.settings.bedrijf) rec.naam = rec.data.settings.bedrijf;
    return Opslag.bewaarAls(rec, basis).then(r => {
      if (r.ok){ basis = Opslag.stempel(rec); try { if (kanaal) kanaal.postMessage({id, stempel: basis}); } catch(e){} }
      return r;
    });
  }
  // keuze bij een conflict: 'laden', 'mijn' of null (dialoog gesloten: niets doen, bij de volgende wijziging opnieuw vragen)
  function vraagConflict(ander){
    const d = document.getElementById('dlgAsk'), wanneer = ander && ander.gewijzigd ? new Date(ander.gewijzigd).toLocaleTimeString('nl-NL', {hour: '2-digit', minute: '2-digit'}) : '';
    document.getElementById('askMsg').textContent = `Dit project is${wanneer ? ' om ' + wanneer : ''} in een ander tabblad of venster gewijzigd. Welke versie wil je houden? `
      + 'Met "Andere versie laden" herlaadt deze pagina met die versie; wat je hier nog niet had bewaard, gaat dan verloren. '
      + 'Met "Mijn versie bewaren" overschrijft wat je hier ziet de versie uit het andere tabblad.';
    document.getElementById('askYes').textContent = 'Andere versie laden';
    document.getElementById('askNo').textContent = 'Mijn versie bewaren';
    return new Promise(res => {
      const klaar = v => { d.onclose = null; res(v); };
      document.getElementById('askYes').onclick = () => { d.close(); klaar('laden'); };
      document.getElementById('askNo').onclick = () => { d.close(); klaar('mijn'); };
      d.oncancel = () => klaar(null);
      if (d.open) d.close();
      d.showModal();
    });
  }
  const B = {
    id, fout: null,
    get record(){ return rec; },
    _koppel(r){ rec = r; basis = Opslag.stempel(r);
      try { kanaal = new BroadcastChannel('spirix-plattegrond'); kanaal.onmessage = ev => { const m = ev.data || {}; if (m.id === id && m.stempel && m.stempel !== basis) B.nu(); }; } catch(e){ kanaal = null; } },
    get herladen(){ return herladen; },
    straks(){ clearTimeout(timer); timer = setTimeout(() => B.nu(), 900); },
    async nu(){
      clearTimeout(timer);
      if (!rec || herladen) return false;
      if (bezig){ nogEens = true; return true; }
      bezig = true; let ok = true;
      try {
        let r = await schrijf();
        if (r.conflict){
          const keus = await vraagConflict(r.ander);
          if (keus === 'laden'){ herladen = true; location.reload(); bezig = false; return false; }
          if (keus === 'mijn'){ basis = Opslag.stempel(r.ander); r = await schrijf(); }
        }
        if (r.ok){ B.fout = null; dirty = false; }   // eslint-disable-line no-undef
        else { ok = false; B.fout = new Error('Dit project is in een ander tabblad gewijzigd'); B.fout.conflict = true; }
      } catch(e){ console.warn('bewaren mislukt', e); ok = false; B.fout = e; }
      bezig = false;
      try { updateSaveState(); } catch(e){}   // eslint-disable-line no-undef
      if (nogEens){ nogEens = false; B.straks(); }
      return ok;
    },
    async reservekopie(){
      await B.nu();
      const blob = new Blob([JSON.stringify({app: 'spirix-plattegrond-project', versie: 1, gemaakt: new Date().toISOString(), project: rec})], {type: 'application/json'});
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `plattegrond-${(rec.naam || 'project').replace(/[^\w-]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
    async gebouwdeelToevoegen(){ await B.nu(); location.href = './?p=' + encodeURIComponent(id) + '&toevoegen=1'; }
  };
  return B;
})();

(async () => {
  const naarStart = () => { location.replace('./'); };
  if (!Bewaren.id) return naarStart();
  let rec;
  try { rec = await Opslag.lees(Bewaren.id); } catch(e){ rec = null; }
  if (!rec) return naarStart();
  const d = rec.data = rec.data || {};
  d.parts = d.parts || []; d.settings = d.settings || {};
  if (!d.settings.bedrijf) d.settings.bedrijf = rec.naam || '';
  if (!d.parts.some(p => !p.calOnly)){ location.replace('./?p=' + encodeURIComponent(rec.id) + '&toevoegen=1'); return; }
  document.getElementById('plan-data').textContent = JSON.stringify(d);
  const laad = src => new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = rej; document.body.appendChild(s); });
  try {
    await laad('js/editor.js');
    await laad('js/blad.js');
  } catch(e){ document.getElementById('laden').textContent = 'De tekentafel kon niet worden geladen. Herlaad de pagina.'; console.error(e); return; }
  Bewaren._koppel(rec);
  document.getElementById('laden').remove();
  Opslag.vastzetten();
  window.addEventListener('pagehide', () => { if (dirty && !Bewaren.herladen) Bewaren.nu(); });   // eslint-disable-line no-undef
})();
