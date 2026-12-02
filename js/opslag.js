"use strict";
/* Spirix Plattegrond · opslag in de browser (IndexedDB)
   Eén record per project: {id, naam, adres, gemaakt, gewijzigd, data}. data = de plattegronden (gebouwdelen, teksten, indeling).
   Later komt hier een koppeling met Supabase (per bedrijf); de rest van de app praat alleen met deze functies. */
const Opslag = (() => {
  const DBNAAM = 'spirix-plattegrond', VERSIE = 1, STORE = 'projecten';
  let dbP = null;
  function open(){
    if (dbP) return dbP;
    dbP = new Promise((res, rej) => {
      const r = indexedDB.open(DBNAAM, VERSIE);
      r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, {keyPath:'id'}); };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbP;
  }
  async function tx(mode, fn){
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(STORE, mode), s = t.objectStore(STORE); let out;
      const r = fn(s); if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    });
  }
  const nieuwId = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const stempel = r => r ? r.stempel || r.gewijzigd || '' : '';   // versie van een record (oudere records hebben alleen gewijzigd)
  return {
    nieuwId,
    alle: () => tx('readonly', s => s.getAll()).then(l => (l||[]).sort((a,b) => (b.gewijzigd||'').localeCompare(a.gewijzigd||''))),
    lees: id => tx('readonly', s => s.get(id)),
    bewaar: rec => { rec.gewijzigd = new Date().toISOString(); rec.stempel = nieuwId(); return tx('readwrite', s => s.put(rec)).then(() => rec); },
    // alleen bewaren als het opgeslagen record nog de versie is die deze pagina kent (verwacht = stempel(...) van die versie).
    // Lezen en schrijven in één transactie, zodat een ander tabblad er niet tussen kan komen.
    // Geeft {ok:true}, {ok:false, conflict:true, ander:<het nieuwere record>} of {ok:false, weg:true} (verwijderd).
    bewaarAls: async (rec, verwacht) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction(STORE, 'readwrite'), s = t.objectStore(STORE), g = s.get(rec.id); let uit = {ok: true};
        g.onsuccess = () => {
          const oud = g.result;
          if (!oud){ uit = {ok: false, weg: true}; return; }   // intussen verwijderd: niet opnieuw aanmaken
          if (stempel(oud) !== verwacht){ uit = {ok: false, conflict: true, ander: oud}; return; }
          rec.gewijzigd = new Date().toISOString(); rec.stempel = nieuwId(); s.put(rec);
        };
        t.oncomplete = () => res(uit); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
      });
    },
    stempel,
    // precies zo terugzetten als het was (ongedaan maken op het startscherm): gewijzigd en stempel blijven gelijk
    terugzetten: rec => tx('readwrite', s => s.put(rec)).then(() => rec),
    verwijder: id => tx('readwrite', s => s.delete(id)),
    // vraag de browser om de opslag niet zomaar op te ruimen
    vastzetten: () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch(e){} }
  };
})();

/* Een leeg project: alleen teksten en instellingen. Gebouwdelen komen erbij via "Plattegrond inlezen". */
function leegProjectData(naam, adres){
  return {
    version: 1, app: 'spirix-plattegrond', parts: [], shapes: {},
    settings: { bedrijf: naam || '', address: adres ? 'ADRES:  ' + adres.toUpperCase() : '', iconSize: 56, routeWidth: 40, greyPrint: true, vastgesteld: '', revisie: {status: 'concept'} }
  };
}

/* Een nieuw gebouwdeel in het formaat van de bewerktool. */
function nieuwDeel(o){
  return Object.assign({
    id: 'd' + Math.random().toString(36).slice(2, 8), name: 'Gebouwdeel', w: 3000, h: 2000, north: 0,
    underlay: '', ref: '', mini: '', miniW: 0, miniH: 0,
    symbols: [], routes: [], areas: [], labels: [], locations: [], legendExtra: [], checked: null,
    walls: {nodes: [], segs: []}, openings: [], objects: [], ulAlpha: true,
    calSymbols: [], calLabels: [], calLines: [], calAreas: [], wallsNorm: 1,
    rev: new Date().toLocaleDateString('nl-NL')
  }, o || {});
}

/* Plattegronddata uit een ander bestand halen: het oude losse HTML-bestand, of een reservekopie (.json). */
function leesPlattegrondBestand(txt){
  txt = String(txt || '').trim();
  const tag = '<script id="plan-data" type="application/json">', i = txt.indexOf(tag);
  let o;
  if (i >= 0){ const j = txt.indexOf('</' + 'script>', i); o = JSON.parse(txt.slice(i + tag.length, j)); }
  else o = JSON.parse(txt);
  if (o && o.app === 'spirix-plattegrond-project' && o.project && o.project.data) return o.project;   // reservekopie van deze app
  if (o && Array.isArray(o.parts)) return {naam: '', data: o};
  throw new Error('Geen plattegronden in dit bestand');
}
