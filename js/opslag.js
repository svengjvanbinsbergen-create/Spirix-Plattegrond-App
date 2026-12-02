"use strict";
/* Spirix Plattegrond · opslag in de browser (IndexedDB)
   Eén record per project: {id, naam, adres, gemaakt, gewijzigd, stempel, schema, prullenbak?, data}.
   data = de plattegronden (gebouwdelen, teksten, indeling, en in data.settings.revisie de status van het plan).
   Metagegevens die het startscherm beheert: naam (de projectnaam, los van de bedrijfsnaam op de plattegronden) en
   prullenbak (tijdstip van verwijderen; na 30 dagen definitief weg). De status hoort bij het plan zelf (data.settings.revisie).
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
  // schema 2: projectnaam los van de bedrijfsnaam. Oudere projecten krijgen eenmalig de huidige bedrijfsnaam als projectnaam
  // (bij lezen; het wordt bewaard bij de volgende keer bewaren). Zo verandert er voor de gebruiker niets: de vorige versie
  // van het startscherm liet ook de bedrijfsnaam zien.
  // Elk plan zonder status (gemaakt met de vorige versie) krijgt die uit wat het al had: zie Revisie.uitOud.
  function migreer(r){
    if (!r) return r;
    if (!(r.schema >= 2)){
      const b = r.data && r.data.settings && String(r.data.settings.bedrijf || '').trim();
      if (b) r.naam = b;
      r.schema = 2;
    }
    if (r.data) Revisie.migreer(r.data);
    return r;
  }

  return {
    nieuwId,
    migreer,
    alle: () => tx('readonly', s => s.getAll()).then(l => (l||[]).map(migreer).sort((a,b) => (b.gewijzigd||'').localeCompare(a.gewijzigd||''))),
    lees: id => tx('readonly', s => s.get(id)).then(migreer),
    bewaar: rec => { rec.gewijzigd = new Date().toISOString(); rec.stempel = nieuwId(); return tx('readwrite', s => s.put(rec)).then(() => rec); },
    // alleen bewaren als het opgeslagen record nog de versie is die deze pagina kent (verwacht = stempel(...) van die versie).
    // Lezen en schrijven in één transactie, zodat een ander tabblad er niet tussen kan komen.
    // Geeft {ok:true}, {ok:false, conflict:true, ander:<het nieuwere record>} of {ok:false, weg:true} (verwijderd of in de prullenbak).
    // Metagegevens van het startscherm komen altijd uit het opgeslagen record (de tekentafel verandert ze niet): naam, schema.
    bewaarAls: async (rec, verwacht) => {
      const db = await open();
      return new Promise((res, rej) => {
        const t = db.transaction(STORE, 'readwrite'), s = t.objectStore(STORE), g = s.get(rec.id); let uit = {ok: true};
        g.onsuccess = () => {
          const oud = g.result;
          if (!oud || oud.prullenbak){ uit = {ok: false, weg: true}; return; }   // intussen verwijderd: niet opnieuw aanmaken
          if (stempel(oud) !== verwacht){ uit = {ok: false, conflict: true, ander: oud}; return; }
          rec.naam = oud.naam; rec.schema = Math.max(oud.schema || 0, 2); delete rec.prullenbak;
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

/* Status van een plan: concept of vastgesteld (met datum, versie en "vastgesteld door"). Eén bron: data.settings.revisie
   {status, versie, datum, laatste, oud, t} en data.settings.vastgesteld (door wie). Concept met versie N = versie N in bewerking.
   laatste = het laatst vastgestelde versienummer (een nieuwe vaststelling moet hoger zijn: versies gaan nooit terug).
   oud = overgenomen uit de vorige versie van de app, nog niet opnieuw vastgesteld: het blad drukt dan precies af wat het
   daar afdrukte (" · Vastgesteld: <door>", of niets als er geen "vastgesteld door" was), zonder conceptmarkering. */
const Revisie = {
  // een plan uit de vorige versie (zonder status): "vastgesteld door" ingevuld = vastgesteld, versie 1, op de laatste
  // revisiedatum van de gebouwdelen (of zonder datum); anders concept zonder versie
  uitOud(data){
    const s = data && data.settings || {}, door = String(s.vastgesteld || '').trim();
    if (!door) return {status: 'concept', oud: true};
    const data_ = (data.parts || []).map(p => Revisie.isoVan(p && p.rev)).filter(Boolean).sort().pop();
    return Object.assign({status: 'vastgesteld', versie: 1, laatste: 1, oud: true}, data_ ? {datum: data_} : {});
  },
  migreer(data){ const s = data && data.settings; if (s && (!s.revisie || typeof s.revisie !== 'object')) s.revisie = Revisie.uitOud(data); return data; },
  // "15-10-2026", "5-1-2026", "15/10/2026", "15.10.2026" of "2026-10-15" -> "2026-10-15" (anders '')
  isoVan(t){
    t = String(t || '').trim(); let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), j, mn, d;
    if (m){ [j, mn, d] = [+m[1], +m[2], +m[3]]; } else if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))){ [d, mn, j] = [+m[1], +m[2], +m[3]]; } else return '';
    const x = new Date(Date.UTC(j, mn - 1, d)); if (x.getUTCMonth() !== mn - 1 || x.getUTCDate() !== d) return '';
    return `${j}-${String(mn).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  },
  // "2026-10-15" -> "15-10-2026" (zoals de revisiedatum van een gebouwdeel)
  revVan(iso){ const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; },
  van(s){
    const v = s && s.revisie && typeof s.revisie === 'object' ? s.revisie : Revisie.uitOud({settings: s || {}});
    if (v.status === 'vastgesteld'){ const r = Object.assign({versie: 1}, v); if (!r.laatste) r.laatste = r.versie; return r; }
    return Object.assign({status: 'concept'}, v.versie ? {versie: v.versie} : {}, v.laatste ? {laatste: v.laatste} : {}, v.oud ? {oud: true} : {}, v.t ? {t: v.t} : {});
  },
  dag(d){ if (!d) return ''; try { return new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', {day: 'numeric', month: 'long', year: 'numeric'}); } catch(e){ return d; } },
  // korte tekst voor een label: "Vastgesteld · versie 3" of "Concept · versie 4"
  label(s){ const v = Revisie.van(s); return v.status === 'vastgesteld' ? `Vastgesteld · versie ${v.versie}` : `Concept${v.versie ? ' · versie ' + v.versie : ''}`; },
  // komt er op het blad een conceptmarkering (en een vraag vóór afdrukken)? Niet bij vastgesteld, en niet bij een plan uit de
  // vorige versie dat daar nooit een status had (dat drukt af zoals het altijd deed, tot iemand een status kiest)
  markeren(s){ const v = Revisie.van(s); return v.status === 'concept' && !v.oud; },
  // voor de voettekst op het blad ({vastgesteld})
  voet(s){ const v = Revisie.van(s), door = String(s && s.vastgesteld || '').trim();
    if (v.status === 'vastgesteld'){
      if (v.oud) return door ? ` · Vastgesteld: ${door}` : ' · Vastgesteld';   // precies zoals de vorige versie het afdrukte
      return ` · Vastgesteld${v.datum ? ' op ' + Revisie.dag(v.datum) : ''}${door ? ' door ' + door : ''} · versie ${v.versie}`;
    }
    return v.oud ? '' : ` · Concept${v.versie ? ', versie ' + v.versie : ''}`; },
  // het laagste versienummer dat een nieuwe vaststelling mag hebben
  minimum(s){ const v = Revisie.van(s); return (v.laatste || 0) + 1; },
  // welk versienummer bij vaststellen voorgesteld wordt: het huidige als het al vastgesteld is, anders minstens één hoger dan het vorige
  volgende(s){ const v = Revisie.van(s); return v.status === 'vastgesteld' ? v.versie : Math.max(v.versie || 1, Revisie.minimum(s)); },
  // na een wijziging aan een vastgesteld plan: weer concept, met het volgende versienummer
  naWijziging(s){ const v = Revisie.van(s); return {status: 'concept', versie: Math.max((v.versie || 1) + 1, Revisie.minimum(s)), laatste: v.status === 'vastgesteld' ? v.versie : v.laatste || undefined, t: new Date().toISOString()}; },
  /* De status kiezen (startscherm en tekentafel gebruiken allebei dit). keuze = {vast, datum, versie, door}.
     Geeft {fout} als het niet mag, anders {status, gewijzigd}. Vaststellen zet ook de revisiedatum van elk gebouwdeel op de
     datum van vaststellen: één datum op het blad. Nog eens vaststellen (iets anders dan alleen opslaan) moet een hogere versie hebben. */
  kies(data, keuze){
    const s = data.settings = data.settings || {}, oud = Revisie.van(s), t = new Date().toISOString(), doorNu = String(s.vastgesteld || '').trim();
    let nieuw;
    if (keuze.vast){
      const datum = keuze.datum || Revisie.vandaag(), versie = Math.max(1, Math.round(+keuze.versie || 0)), door = String(keuze.door || '').trim();
      // niets veranderd aan een vastgesteld plan: niets te doen (een leeg datumveld bij een plan zonder datum is ook niets)
      const zelfde = oud.status === 'vastgesteld' && versie === oud.versie && (keuze.datum || '') === (oud.datum || '') && door === doorNu;
      if (zelfde) return {gewijzigd: false};
      if (!(versie >= Revisie.minimum(s))) return {fout: `Versie ${oud.laatste || oud.versie} is al vastgesteld. Een nieuwe vaststelling krijgt versie ${Revisie.minimum(s)} of hoger.`, minimum: Revisie.minimum(s)};
      nieuw = {status: 'vastgesteld', datum, versie, laatste: versie, t};
      s.revisie = nieuw; s.vastgesteld = door;
      const rev = Revisie.revVan(datum); (data.parts || []).forEach(p => { p.rev = rev; });
    } else {
      if (oud.status === 'concept' && !oud.oud) return {gewijzigd: false};
      nieuw = oud.status === 'vastgesteld' ? Revisie.naWijziging(s) : {status: 'concept', t};
      if (oud.status === 'concept' && oud.versie) nieuw.versie = oud.versie;
      if (oud.status === 'concept' && oud.laatste) nieuw.laatste = oud.laatste;
      Object.keys(nieuw).forEach(k => nieuw[k] === undefined && delete nieuw[k]);
      s.revisie = nieuw;
    }
    return {gewijzigd: true, status: nieuw};
  },
  vandaag(){ const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
};
