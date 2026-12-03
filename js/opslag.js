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
    if (r.data) Revisie.migreer(r.data, r.naam);
    return r;
  }

  return {
    nieuwId,
    migreer,
    alle: () => tx('readonly', s => s.getAll()).then(l => (l||[]).map(migreer).sort((a,b) => (b.gewijzigd||'').localeCompare(a.gewijzigd||''))),
    lees: id => tx('readonly', s => s.get(id)).then(migreer),
    // elke keer bewaren: klopt een vastgesteld plan nog met wat er is vastgesteld? (anders concept, volgende versie)
    bewaar: rec => { if (rec.data) Revisie.controleer(rec.data, rec.naam); rec.gewijzigd = new Date().toISOString(); rec.stempel = nieuwId(); return tx('readwrite', s => s.put(rec)).then(() => rec); },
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
          // de status: nooit een lagere "laatst vastgestelde versie" dan er al stond, en vastgesteld alleen als de inhoud klopt
          if (rec.data && rec.data.settings){ Revisie.hoogste(rec.data.settings, oud.data && oud.data.settings && oud.data.settings.revisie); Revisie.controleer(rec.data, rec.naam); }
          rec.gewijzigd = new Date().toISOString(); rec.stempel = nieuwId(); s.put(rec);
        };
        t.oncomplete = () => res(uit); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
      });
    },
    stempel,
    // precies zo terugzetten als het was (ongedaan maken op het startscherm): gewijzigd en stempel blijven gelijk
    terugzetten: rec => tx('readwrite', s => s.put(rec)).then(() => rec),
    // het project weg: ook de foto's van zijn rondgangen (aparte opslag, zie Fotos)
    verwijder: id => tx('readwrite', s => s.delete(id)).then(r => { try { Fotos.verwijderProject(id).catch(() => {}); } catch(e){} return r; }),
    // vraag de browser om de opslag niet zomaar op te ruimen
    vastzetten: () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch(e){} }
  };
})();

/* Foto's van de rondgang (js/rondgang.js): een aparte database, zodat het project zelf klein blijft (alleen verwijzingen) en
   een oudere versie van de app, die de projectdatabase met versie 1 opent, gewoon blijft werken.
   Eén record per foto: {sleutel: project + '/' + id, project, id, punt, blob (JPEG), t}. Alleen in deze browser; een reservekopie
   neemt ze mee als {id: data-URL} (alsData / uitData), dupliceren niet. */
const Fotos = (() => {
  const DB = 'spirix-plattegrond-fotos', ST = 'fotos';
  const ID = /^f[a-z0-9]{4,40}$/, DATAURL = /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/;
  let dbP = null;
  // openen; bestaat de database wel maar mist de store (half aangemaakt, of door iets anders aangemaakt), dan een versie hoger
  // openen en de store alsnog maken
  function openMet(versie){
    return new Promise((res, rej) => {
      const r = versie ? indexedDB.open(DB, versie) : indexedDB.open(DB);
      r.onupgradeneeded = () => { const db = r.result; if (!db.objectStoreNames.contains(ST)){ const s = db.createObjectStore(ST, {keyPath: 'sleutel'}); s.createIndex('project', 'project'); } };
      r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); dbP = null; }; res(db); };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('foto-opslag geblokkeerd door een ander tabblad'));
    });
  }
  function open(){
    if (dbP) return dbP;
    dbP = (async () => {
      let db = await openMet(0);
      if (!db.objectStoreNames.contains(ST)){ const v = db.version + 1; db.close(); db = await openMet(v); }
      return db;
    })().catch(e => { dbP = null; throw e; });
    return dbP;
  }
  async function tx(mode, fn){
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction(ST, mode), s = t.objectStore(ST); let out;
      const r = fn(s); if (r) r.onsuccess = () => { out = r.result; };
      t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('afgebroken'));
    });
  }
  const sleutel = (project, id) => project + '/' + id;
  const geldig = id => typeof id === 'string' && ID.test(id);
  const isData = v => typeof v === 'string' && v.length < 12e6 && DATAURL.test(v);
  function naarBlob(d){ const b = atob(d.slice(d.indexOf(',') + 1)), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new Blob([u], {type: 'image/jpeg'}); }
  const naarData = blob => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(f.error); f.readAsDataURL(blob); });
  const vanProject = project => tx('readonly', s => s.index('project').getAll(project));
  return {
    geldig, isData, naarBlob, naarData,
    nieuwId: () => 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    bewaar: (project, id, blob, punt) => { if (!geldig(id)) return Promise.reject(new Error('ongeldige foto')); return tx('readwrite', s => s.put({sleutel: sleutel(project, id), project, id, punt: punt || '', blob, t: new Date().toISOString()})); },
    lees: (project, id) => geldig(id) ? tx('readonly', s => s.get(sleutel(project, id))).then(r => r ? r.blob : null) : Promise.resolve(null),
    verwijder: (project, id) => tx('readwrite', s => s.delete(sleutel(project, id))),
    vanProject,
    // foto's van een project dat niet (meer) bestaat (bijv. een terugzetten dat halverwege werd afgebroken): weg, als ze ouder
    // zijn dan een uur (een terugzetten dat nu in een ander tabblad bezig is, blijft ongemoeid)
    wezen: (bestaand, ouderDan = 3600e3) => { const grens = new Date(Date.now() - ouderDan).toISOString(); let n = 0;
      return tx('readwrite', s => { const r = s.openCursor(); r.onsuccess = () => { const c = r.result; if (!c) return; const v = c.value;
        if (!bestaand.has(v.project) && (v.t || '') < grens){ c.delete(); n++; } c.continue(); }; }).then(() => n); },
    verwijderProject: project => tx('readwrite', s => { const r = s.index('project').openKeyCursor(IDBKeyRange.only(project)); r.onsuccess = () => { const c = r.result; if (c){ s.delete(c.primaryKey); c.continue(); } }; }),
    // voor een reservekopie: {id: data-URL}
    async alsData(project){ const uit = {}; let l = []; try { l = await vanProject(project); } catch(e){ return uit; } for (const r of l) if (geldig(r.id) && r.blob) uit[r.id] = await naarData(r.blob); return uit; },
    // uit een reservekopie terugzetten (alleen geldige ids en JPEG-data); geeft het aantal
    async uitData(project, map){ let n = 0; if (!map || typeof map !== 'object') return 0;
      for (const [id, d] of Object.entries(map)){ if (!geldig(id) || !isData(d)) continue; await tx('readwrite', s => s.put({sleutel: sleutel(project, id), project, id, punt: '', blob: naarBlob(d), t: new Date().toISOString()})); n++; }
      return n; }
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
  if (o && o.app === 'spirix-plattegrond-project' && o.project && o.project.data) return o.fotos && typeof o.fotos === 'object' ? Object.assign({}, o.project, {fotos: o.fotos}) : o.project;   // reservekopie van deze app (met de foto's van de rondgang)
  if (o && Array.isArray(o.parts)) return {naam: '', data: o};
  throw new Error('Geen plattegronden in dit bestand');
}

/* Status van een plan: concept of vastgesteld (met datum, versie en "vastgesteld door"). Eén bron: data.settings.revisie
   {status, versie, datum, laatste, hash, oud, t} en data.settings.vastgesteld (door wie). Concept met versie N = versie N in bewerking.
   Vaststellen legt vast WAT er is vastgesteld: hash = een vingerafdruk van alles wat op de bladen komt (gebouwdelen met
   onderlegger, maten, symbolen, legenda, teksten, indeling, "vastgesteld door"). Een plan is alleen vastgesteld zolang de
   inhoud die vingerafdruk nog heeft; elke andere inhoud (in de tekentafel, via het startscherm, overnemen uit een bestand,
   een ander tabblad) maakt het concept, met het volgende versienummer. Opslag.bewaar en bewaarAls controleren dat altijd.
   laatste = het hoogste ooit vastgestelde versienummer; gaat nooit omlaag (een nieuwe vaststelling moet hoger zijn).
   oud = overgenomen uit de vorige versie van de app, nog niet opnieuw vastgesteld: het blad drukt dan precies af wat het
   daar afdrukte (" · Vastgesteld: <door>", of niets als er geen "vastgesteld door" was), zonder conceptmarkering. De
   vingerafdruk van zo'n plan wordt bij het openen uit de inhoud berekend (alleen in het geheugen; pas bij bewaren mee opgeslagen). */
const Revisie = {
  // een plan uit de vorige versie (zonder status): "vastgesteld door" ingevuld = vastgesteld, versie 1, op de laatste
  // revisiedatum van de gebouwdelen die niet in de toekomst ligt (of zonder datum); anders concept zonder versie
  uitOud(data){
    const s = data && data.settings || {}, door = String(s.vastgesteld || '').trim();
    if (!door) return {status: 'concept', oud: true};
    const nu = Revisie.vandaag(), dat = (data.parts || []).map(p => Revisie.isoVan(p && p.rev)).filter(d => d && d <= nu).sort().pop();
    return Object.assign({status: 'vastgesteld', versie: 1, laatste: 1, oud: true}, dat ? {datum: dat} : {});
  },
  // bij lezen: status afleiden (vorige versie), de vingerafdruk van een vastgesteld plan zonder vingerafdruk (in het geheugen)
  migreer(data, naam){
    const s = data && data.settings; if (!s) return data;
    if (!s.revisie || typeof s.revisie !== 'object') s.revisie = Revisie.uitOud(data);
    // ook bij lezen: klopt de inhoud niet (meer) met wat er is vastgesteld, bijv. na bewerken in de vorige versie van de app,
    // dan is het concept (in het geheugen; bewaard bij de volgende keer bewaren)
    Revisie.controleer(data, naam);
    return data;
  },
  /* ---------- vingerafdruk van wat er wordt afgedrukt ----------
     Niet mee: de status zelf, interne velden (_…), de "oude plattegrond eroverheen" (ref) en waar de onderlegger online staat.
     Lege waarden tellen als afwezig (een leeg lijstje dat de tekentafel bij het openen aanmaakt, verandert niets).
     Lange teksten (onderleggers) worden één keer per tekst berekend. */
  _lang: new Map(),
  _cyrb(str, seed){ let h1 = 0xdeadbeef ^ (seed || 0), h2 = 0x41c6ce57 ^ (seed || 0);
    for (let i = 0, ch; i < str.length; i++){ ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h2 >>> 0).toString(36) + (h1 >>> 0).toString(36); },
  _canon(v, wat){
    if (v === null || v === undefined || v === '' || v === false) return undefined;
    if (typeof v === 'string'){ if (v.length < 2000) return v;
      let h = Revisie._lang.get(v); if (!h){ h = Revisie._cyrb(v) + ':' + v.length; if (Revisie._lang.size > 40) Revisie._lang.clear(); Revisie._lang.set(v, h); } return '#' + h; }
    if (typeof v !== 'object') return v;
    if (Array.isArray(v)){ if (!v.length) return undefined; return v.map(x => { const c = Revisie._canon(x); return c === undefined ? null : c; }); }
    const uit = {}, weg = wat === 'settings' ? ['revisie'] : wat === 'part' ? ['ref', 'underlayUrl', 'refUrl'] : [];
    for (const k of Object.keys(v).sort()){ if (k[0] === '_' || weg.includes(k)) continue; const c = Revisie._canon(v[k]); if (c !== undefined) uit[k] = c; }
    return Object.keys(uit).length ? uit : undefined;
  },
  // alleen in de tekentafel, alleen in het geheugen: vingerafdruk van de bij het openen aangevulde inhoud -> die van de vaststelling
  // (zie status.js meet; bewaard wordt de inhoud zoals hij was, zodat de vingerafdruk van de vaststelling blijft kloppen)
  _aangevuld: new Map(),
  hash(data){
    const d = data || {};
    return Revisie._cyrb(JSON.stringify({s: Revisie._canon(d.settings || {}, 'settings') || null, p: (d.parts || []).map(p => Revisie._canon(p, 'part') || null)}));
  },
  // klopt de inhoud nog met wat er is vastgesteld? Zo niet: concept, volgende versie. Geeft true als het veranderde.
  // Zonder vingerafdruk: alleen een plan uit de vorige versie (oud) neemt de huidige inhoud als vastgesteld aan; elk ander
  // "vastgesteld" zonder vingerafdruk (bijv. een met de hand bewerkte reservekopie) is niet aantoonbaar vastgesteld: concept.
  // naam: de projectnaam, als die bekend is. Zonder bedrijfsnaam komt die op de plattegronden (de tekentafel vult hem bij het
  // openen in); daarom legt vaststellen ook de bedrijfsnaam vast zoals hij wordt afgedrukt (revisie.bedrijf), en is een andere
  // projectnaam bij een lege bedrijfsnaam ook een wijziging. Een plan dat zonder die naam is vastgesteld (vóór deze versie): geen toets.
  controleer(data, naam){
    const s = data && data.settings; if (!s || !s.revisie || s.revisie.status !== 'vastgesteld') return false;
    if (!s.revisie.hash){ if (s.revisie.oud){ s.revisie.hash = Revisie.hash(data); return false; } s.revisie = Revisie.naWijziging(s); return true; }
    const druk = Revisie.drukNaam(data, naam);
    const h = Revisie.hash(data);
    if ((h === s.revisie.hash || Revisie._aangevuld.get(h) === s.revisie.hash) && !(typeof s.revisie.bedrijf === 'string' && druk && druk !== s.revisie.bedrijf)) return false;
    s.revisie = Revisie.naWijziging(s); return true;
  },
  // de bedrijfsnaam zoals die op de plattegronden komt: de ingevulde bedrijfsnaam, anders de projectnaam ('' als onbekend)
  // overal dezelfde schrijfwijze (spaties samengevoegd, zoals ze ook op het blad staan): bij vaststellen, bij elke controle en bij openen
  drukNaam(data, naam){ const n = t => String(t || '').replace(/\s+/g, ' ').trim(), s = data && data.settings || {}; return n(s.bedrijf) || n(naam); },
  // laatste gaat nooit omlaag (ook niet door ongedaan maken); een concept zit altijd boven de laatst vastgestelde versie;
  // een "vastgestelde" versie onder de laatste (bijv. teruggezet met ongedaan maken) is niet meer de geldende: concept
  hoogste(s, ...andere){
    if (!s) return;
    const m = Math.max(0, ...[s.revisie, ...andere].map(r => r && typeof r === 'object' ? Math.max(r.laatste || 0, r.status === 'vastgesteld' ? r.versie || 1 : 0) : 0));
    const r = s.revisie && typeof s.revisie === 'object' ? s.revisie : null; if (!r || !m) return;
    if (r.status === 'vastgesteld' && (r.versie || 1) < m){ s.revisie = {status: 'concept', versie: m + 1, laatste: m, t: new Date().toISOString()}; if (r.inhoud) s.revisie.inhoud = r.inhoud; return; }
    r.laatste = m; if (r.status === 'concept' && !(r.versie > m)) r.versie = m + 1;
  },
  // "15-10-2026", "5-1-2026", "15/10/2026", "15.10.2026" of "2026-10-15" -> "2026-10-15" (anders '')
  isoVan(t){
    t = String(t || '').trim(); let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/), j, mn, d;
    if (m){ [j, mn, d] = [+m[1], +m[2], +m[3]]; } else if ((m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))){ [d, mn, j] = [+m[1], +m[2], +m[3]]; } else return '';
    const x = new Date(Date.UTC(j, mn - 1, d)); if (x.getUTCMonth() !== mn - 1 || x.getUTCDate() !== d) return '';
    return `${j}-${String(mn).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  },
  van(s){
    const v = s && s.revisie && typeof s.revisie === 'object' ? s.revisie : Revisie.uitOud({settings: s || {}});
    if (v.status === 'vastgesteld'){ const r = Object.assign({versie: 1}, v); if (!r.laatste || r.laatste < r.versie) r.laatste = r.versie; return r; }
    const r = Object.assign({status: 'concept'}, v.versie ? {versie: v.versie} : {}, v.laatste ? {laatste: v.laatste} : {}, v.oud ? {oud: true} : {}, v.t ? {t: v.t} : {});
    if (r.laatste && !(r.versie > r.laatste)) r.versie = r.laatste + 1;
    return r;
  },
  dag(d){ if (!d) return ''; try { return new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', {day: 'numeric', month: 'long', year: 'numeric'}); } catch(e){ return d; } },
  // korte tekst voor een label: "Vastgesteld · versie 3" of "Concept · versie 4"
  label(s){ const v = Revisie.van(s); return v.status === 'vastgesteld' ? `Vastgesteld${v.oud ? ' (overgenomen)' : ''} · versie ${v.versie}` : `Concept${v.versie ? ' · versie ' + v.versie : ''}`; },
  // uitleg bij een plan uit de vorige versie: eerlijk zeggen waar "vastgesteld" vandaan komt
  overgenomenUitleg(s){ const door = String(s && s.vastgesteld || '').trim();
    return `Overgenomen uit de vorige versie van de app${door ? ', waar "vastgesteld door ' + door + '" was ingevuld' : ''}. Nog niet in deze versie vastgesteld: stel het vast om datum en versie vast te leggen. Wijzig je het plan, dan wordt het concept.`; },
  // komt er op het blad een conceptmarkering (en een vraag vóór afdrukken)? Niet bij vastgesteld, en niet bij een plan uit de
  // vorige versie dat daar nooit een status had (dat drukt af zoals het altijd deed, tot iemand een status kiest)
  markeren(s){ const v = Revisie.van(s); return v.status === 'concept' && !v.oud; },
  // voor de voettekst op het blad ({vastgesteld})
  voet(s){ const v = Revisie.van(s), ruw = s && s.vastgesteld, door = String(ruw || '').trim();
    // een plan uit de vorige versie: letterlijk wat die afdrukte (ook met spaties zoals ze zijn ingevuld)
    if (v.oud) return ruw ? ` · Vastgesteld: ${ruw}` : '';
    if (v.status === 'vastgesteld') return ` · Vastgesteld${v.datum ? ' op ' + Revisie.dag(v.datum) : ''}${door ? ' door ' + door : ''} · versie ${v.versie}`;
    return ` · Concept${v.versie ? ', versie ' + v.versie : ''}`; },
  // het laagste versienummer dat een nieuwe vaststelling mag hebben
  minimum(s){ const v = Revisie.van(s); return (v.laatste || 0) + 1; },
  // welk versienummer bij vaststellen voorgesteld wordt: het huidige als het al vastgesteld is, anders minstens één hoger dan het vorige
  volgende(s){ const v = Revisie.van(s); return v.status === 'vastgesteld' ? v.versie : Math.max(v.versie || 1, Revisie.minimum(s)); },
  // na een wijziging aan een vastgesteld plan: weer concept, met het volgende versienummer
  naWijziging(s){ const v = Revisie.van(s), laatste = Math.max(v.laatste || 0, v.status === 'vastgesteld' ? v.versie : 0);
    const r = {status: 'concept', versie: Math.max((v.versie || 1) + 1, laatste + 1), t: new Date().toISOString()}; if (laatste) r.laatste = laatste;
    const i = Revisie._inhoudVan(s); if (i) r.inhoud = i; return r; },
  _inhoudVan(s){ const r = s && s.revisie; return r && typeof r === 'object' && r.inhoud && typeof r.inhoud === 'object' ? r.inhoud : null; },
  /* Samenvatting van de inhoud bij vaststellen (revisie.inhoud, buiten de vingerafdruk; gaat mee naar het concept dat erna komt).
     Genoeg om bij opnieuw vaststellen te zeggen wat er sinds de vorige vaststelling veranderde, per gebouwdeel: welke symbolen,
     routes en ophanglocaties erbij kwamen, weg zijn of verschoven, en of muren, de rest van de tekening, teksten of indeling anders zijn. */
  inhoud(data){
    const h = v => { const c = Revisie._canon(v); return c === undefined ? '' : Revisie._cyrb(JSON.stringify(c)); }, r = n => +n || 0;   // niet afronden: elke verschuiving die de vingerafdruk ziet, telt hier ook
    const zonder = (o, ks) => { const c = Object.assign({}, o); for (const k of ks) delete c[k]; return c; };
    const S = data.settings || {};
    return {v: 1, delen: (data.parts || []).map(p => {
      const c = Revisie._canon(p, 'part') || {};
      return {id: p.id, naam: p.name || '', rev: p.rev || '',
        sym: Object.fromEntries((p.symbols || []).map(x => [x.id, [x.t, r(x.x), r(x.y), h(zonder(x, ['x', 'y']))]])),
        rt: Object.fromEntries((p.routes || []).map(x => [x.id, h(x)])),
        loc: Object.fromEntries((p.locations || []).map(x => [x.id, [x.name || '', r(x.x), r(x.y), h(x)]])),
        muren: h([p.walls, p.openings, p.objects]),
        rest: h(zonder(c, ['id', 'name', 'rev', 'symbols', 'routes', 'locations', 'walls', 'openings', 'objects', 'checked']))};
    }), teksten: h(S.texts), blad: h(S.blad), instellingen: h(zonder(S, ['texts', 'blad', 'revisie', 'vastgesteld'])), door: String(S.vastgesteld || '')};
  },
  /* Wat is er veranderd sinds de vorige vaststelling? oud = revisie.inhoud. naamVan(type) geeft de naam van een symbool.
     -> {delen: [{i, naam, regels, ids (nieuw of aangepast), weg: [{t, x, y}]}], algemeen: [regels]} (leeg = niets veranderd) */
  verschil(oud, data, naamVan){
    const nu = Revisie.inhoud(data), nm = t => (naamVan && naamVan(t)) || t, mv = (n, een, meer) => n === 1 ? een : n + ' ' + meer;
    const lijstNamen = l => { const t = {}; for (const x of l) t[nm(x)] = (t[nm(x)] || 0) + 1; return Object.entries(t).map(([k, n]) => n > 1 ? `${n}× ${k}` : k).join(', '); };
    const uit = {delen: [], algemeen: []};
    nu.delen.forEach((d, i) => {
      const o = (oud.delen || []).find(x => x.id === d.id), regels = [], ids = [], weg = [];
      if (!o){ uit.delen.push({i, naam: d.naam, nieuw: true, regels: ['Nieuw gebouwdeel.'], ids: [], weg: []}); return; }
      if (o.naam !== d.naam) regels.push(`Naam: "${o.naam}" → "${d.naam}".`);
      const symNieuw = [], symWeg = [], symVer = [], symAnders = [];
      for (const [id, x] of Object.entries(d.sym)){ const y = o.sym[id];
        if (!y){ symNieuw.push(x[0]); ids.push(id); continue; }
        if (y[0] !== x[0] || y[3] !== x[3]){ symAnders.push(x[0]); ids.push(id); }
        else if (y[1] !== x[1] || y[2] !== x[2]){ symVer.push(x[0]); ids.push(id); } }
      for (const [id, y] of Object.entries(o.sym)) if (!d.sym[id]){ symWeg.push(y[0]); weg.push({t: y[0], x: y[1], y: y[2]}); }
      if (symNieuw.length) regels.push(`${mv(symNieuw.length, 'Symbool', 'symbolen')} erbij: ${lijstNamen(symNieuw)}.`);
      if (symWeg.length) regels.push(`${mv(symWeg.length, 'Symbool', 'symbolen')} weg: ${lijstNamen(symWeg)}.`);
      if (symVer.length) regels.push(`${mv(symVer.length, 'Symbool', 'symbolen')} verplaatst: ${lijstNamen(symVer)}.`);
      if (symAnders.length) regels.push(`${mv(symAnders.length, 'Symbool', 'symbolen')} aangepast: ${lijstNamen(symAnders)}.`);
      const rN = Object.keys(d.rt).filter(id => !(id in o.rt)), rW = Object.keys(o.rt).filter(id => !(id in d.rt)), rA = Object.keys(d.rt).filter(id => id in o.rt && o.rt[id] !== d.rt[id]);
      ids.push(...rN, ...rA);
      const rd = [rN.length && `${rN.length} nieuw`, rA.length && `${rA.length} aangepast`, rW.length && `${rW.length} weg`].filter(Boolean);
      if (rd.length) regels.push(`Vluchtroutes: ${rd.join(', ')}.`);
      for (const [id, x] of Object.entries(d.loc)){ const y = o.loc[id];
        if (!y){ regels.push(`Ophanglocatie "${x[0]}" erbij.`); ids.push(id); }
        else if (y[3] !== x[3]){ regels.push(y[0] !== x[0] ? `Ophanglocatie "${y[0]}" heet nu "${x[0]}".` : y[1] !== x[1] || y[2] !== x[2] ? `Ophanglocatie "${x[0]}" verplaatst.` : `Ophanglocatie "${x[0]}" aangepast (richting of label).`); ids.push(id); } }
      for (const [id, y] of Object.entries(o.loc)) if (!d.loc[id]){ regels.push(`Ophanglocatie "${y[0]}" weg.`); weg.push({t: 'loc', x: y[1], y: y[2]}); }
      if (o.muren !== d.muren) regels.push('Muren, deuren, ramen of inrichting gewijzigd.');
      if (o.rest !== d.rest) regels.push('Rest van de tekening gewijzigd (onderlegger, teksten of vlakken op de kaart, schaal, noorden).');
      if (o.rev !== d.rev) regels.push(`Revisiedatum: ${o.rev || '(leeg)'} → ${d.rev || '(leeg)'}.`);
      if (regels.length) uit.delen.push({i, naam: d.naam, regels, ids, weg});
    });
    for (const o of oud.delen || []) if (!nu.delen.some(d => d.id === o.id)) uit.delen.push({i: -1, naam: o.naam, regels: ['Gebouwdeel weggehaald.'], ids: [], weg: []});
    // leeg bij vaststellen = nog de standaard (de tekentafel vult teksten en indeling pas bij het openen in): niet als wijziging tellen
    if (oud.teksten && oud.teksten !== nu.teksten) uit.algemeen.push('Instructieteksten gewijzigd.');
    if (oud.blad && oud.blad !== nu.blad) uit.algemeen.push('Indeling van het blad gewijzigd.');
    if (oud.door !== undefined && oud.door !== nu.door) uit.algemeen.push(`Vastgesteld door: "${oud.door}" → "${nu.door}".`);
    if (oud.instellingen !== nu.instellingen) uit.algemeen.push('Instellingen gewijzigd (bijv. bedrijfsnaam, adres, symboolgrootte, tweetalig).');
    return uit;
  },
  /* De status kiezen (startscherm en tekentafel gebruiken allebei dit). keuze = {vast, datum, versie, door, naam (projectnaam, als bekend)}.
     Geeft {fout} als het niet mag, anders {status, gewijzigd}. Vaststellen legt de vingerafdruk van de inhoud vast. De revisiedatum
     per gebouwdeel blijft; de datum van vaststellen staat apart onderaan ("Vastgesteld op …").
     Nog eens vaststellen (iets anders dan alleen opslaan) moet een hogere versie hebben. */
  kies(data, keuze){
    const s = data.settings = data.settings || {}, oud = Revisie.van(s), t = new Date().toISOString(), doorNu = String(s.vastgesteld || '').trim();
    let nieuw;
    if (keuze.vast){
      const datum = keuze.datum || Revisie.vandaag(), versie = Math.max(1, Math.round(+keuze.versie || 0)), door = String(keuze.door || '').trim();
      // niets veranderd aan een vastgesteld plan: niets te doen (een leeg datumveld bij een plan zonder datum is ook niets)
      const zelfde = oud.status === 'vastgesteld' && versie === oud.versie && (keuze.datum || '') === (oud.datum || '') && door === doorNu;
      if (zelfde) return {gewijzigd: false};
      if (!(versie >= Revisie.minimum(s))) return {fout: `Versie ${oud.laatste || oud.versie} is al vastgesteld. Een nieuwe vaststelling krijgt versie ${Revisie.minimum(s)} of hoger.`, minimum: Revisie.minimum(s)};
      s.vastgesteld = door;
      // pas: 1 = vastgesteld met een blad dat zichzelf passend maakt (legenda); oudere vaststellingen drukken precies zoals ze toen waren
      nieuw = {status: 'vastgesteld', datum, versie, laatste: versie, t, pas: 1};
      s.revisie = nieuw; nieuw.hash = Revisie.hash(data); nieuw.inhoud = Revisie.inhoud(data);
      const druk = Revisie.drukNaam(data, keuze.naam); if (druk) nieuw.bedrijf = druk;
    } else {
      if (oud.status === 'concept' && !oud.oud) return {gewijzigd: false};
      nieuw = oud.status === 'vastgesteld' ? Revisie.naWijziging(s) : {status: 'concept', t};
      if (oud.status === 'concept' && oud.versie) nieuw.versie = oud.versie;
      if (oud.status === 'concept' && oud.laatste) nieuw.laatste = oud.laatste;
      const i = Revisie._inhoudVan(s); if (i) nieuw.inhoud = i;
      s.revisie = nieuw;
    }
    return {gewijzigd: true, status: nieuw};
  },
  vandaag(){ const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
};
