"use strict";
/* Spirix Plattegrond · project laden in de tekentafel en automatisch bewaren in de browser */
const Bewaren = (() => {
  const q = new URLSearchParams(location.search), id = q.get('p');
  let rec = null, timer = null, bezig = false, nogEens = false;
  const B = {
    id, fout: null,
    get record(){ return rec; },
    _koppel(r){ rec = r; },
    straks(){ clearTimeout(timer); timer = setTimeout(() => B.nu(), 900); },
    async nu(){
      clearTimeout(timer);
      if (!rec) return false;
      if (bezig){ nogEens = true; return true; }
      bezig = true; let ok = true;
      try {
        rec.data = JSON.parse(JSON.stringify(DATA));   // eslint-disable-line no-undef
        if (rec.data.settings && rec.data.settings.bedrijf) rec.naam = rec.data.settings.bedrijf;
        await Opslag.bewaar(rec); B.fout = null; dirty = false;   // eslint-disable-line no-undef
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
  window.addEventListener('pagehide', () => { if (dirty) Bewaren.nu(); });   // eslint-disable-line no-undef
})();
