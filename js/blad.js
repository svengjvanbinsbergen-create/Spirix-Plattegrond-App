"use strict";
/* Spirix Plattegrond · het afdrukblad: indeling, teksten, legenda en kleuren helemaal zelf te kiezen.
   Een blad is een lijst blokken met een plek en maat in millimeters op A3 (A4 wordt verkleind).
   DATA.settings.blad = {ontr: sjabloon, cal: sjabloon}. Draait na js/editor.js en gebruikt diens functies. */
/* global DATA, MODE, P, partInner, rotBox, legendHTML, calLegendHTML, textHTML, northSVG, rotImgSVG, esc, storeRows, calTableHTML, brwText,
   calParts, pushUndo, markDirty, printSel:writable, paper, pagesFor, flash, renderPrint:writable, pageHTML:writable, DEFAULT_TEXTS, clone, uid,
   snapshot, undo, redo, undoStack, redoStack, openPrint:writable, NAV */

const BLAD = (() => {
  const $ = s => document.querySelector(s);
  const ISO_GROEN = '#138F4A', BW_ROOD = '#C8102E';

  /* ---------- sjablonen (startindelingen) ---------- */
  const regel = (o) => Object.assign({type: 'regel', vet: true, uitlijning: 'midden', grootte: 7}, o);
  const tekst = (bron, kop, o) => Object.assign({type: 'tekst', bron, kop, grootte: 3.95, kopGrootte: 6.6, kolommen: 1, kopTonen: true}, o);
  const met = l => l.map(b => Object.assign({id: uid('b')}, b));
  const VOORBEELDEN = {
    onder: {naam: 'Kaart boven, teksten onder', staand: true, maak: () => met([
      regel({x: 0, y: 0, w: 297, h: 24, tekst: 'ONTRUIMINGSPLATTEGROND', grootte: 18, achtergrond: 'hoofd', kleur: '#ffffff'}),
      {type: 'mini', x: 8, y: 27, w: 90, h: 31},
      regel({x: 100, y: 27, w: 97, h: 31, tekst: '{deel}', grootte: 9, hoofdletters: true}),
      {type: 'noord', x: 266, y: 31, w: 22, h: 22},
      // de teksten krijgen 121 mm hoogte: zo passen de standaardteksten helemaal, op 3,3 mm (passen tot ±3,4 mm)
      {type: 'kaart', x: 6, y: 60, w: 285, h: 190},
      {type: 'legenda', x: 10, y: 251, w: 277, h: 22, kolommen: 5, grootte: 3.5},
      tekst('ongeval', 'WAT TE DOEN\nBIJ EEN ONGEVAL', {x: 0, y: 275, w: 99, h: 121, grootte: 3.3, rechts: true}),
      tekst('brand', 'WAT TE DOEN\nBIJ BRAND', {x: 99, y: 275, w: 99, h: 121, grootte: 3.3, rechts: true}),
      tekst('ontruiming', 'WAT TE DOEN\nBIJ ONTRUIMING', {x: 198, y: 275, w: 99, h: 121, grootte: 3.3}),
      regel({x: 0, y: 397, w: 297, h: 11, tekst: '{adres}', grootte: 7, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 409, w: 180, h: 9, tekst: '{locatie}{vastgesteld}', grootte: 3.4, vet: false, uitlijning: 'links'}),
      regel({x: 190, y: 409, w: 99, h: 9, tekst: 'Revisie {revisie}', grootte: 3.4, vet: false, uitlijning: 'rechts'})
    ])},
    links: {naam: 'Teksten links, kaart rechts', staand: true, maak: () => met([
      regel({x: 0, y: 0, w: 297, h: 24, tekst: 'ONTRUIMINGSPLATTEGROND', grootte: 18, achtergrond: 'hoofd', kleur: '#ffffff'}),
      tekst('ongeval', 'WAT TE DOEN\nBIJ EEN ONGEVAL', {x: 0, y: 29, w: 95, h: 180, grootte: 4.5, kopGrootte: 7.4}),
      tekst('brand', 'WAT TE DOEN\nBIJ BRAND', {x: 0, y: 211, w: 95, h: 185, grootte: 4.5, kopGrootte: 7.4}),
      {type: 'mini', x: 100, y: 28, w: 66, h: 26},
      regel({x: 168, y: 28, w: 98, h: 26, tekst: '{deel}', grootte: 7.4, hoofdletters: true}),
      {type: 'noord', x: 270, y: 30, w: 21, h: 21},
      {type: 'kaart', x: 99, y: 56, w: 146, h: 262},
      {type: 'legenda', x: 246, y: 60, w: 48, h: 255, kolommen: 1, grootte: 3.2},
      tekst('ontruiming', 'WAT TE DOEN BIJ ONTRUIMING', {x: 99, y: 320, w: 198, h: 76, grootte: 4.5, kopGrootte: 7.4, kolommen: 2}),
      regel({x: 0, y: 397, w: 297, h: 11, tekst: '{adres}', grootte: 7, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 409, w: 180, h: 9, tekst: '{locatie}{vastgesteld}', grootte: 3.4, vet: false, uitlijning: 'links'}),
      regel({x: 190, y: 409, w: 99, h: 9, tekst: 'Revisie {revisie}', grootte: 3.4, vet: false, uitlijning: 'rechts'})
    ])},
    liggend: {naam: 'Liggend: kaart links, teksten rechts', staand: false, maak: () => met([
      regel({x: 0, y: 0, w: 420, h: 18, tekst: 'ONTRUIMINGSPLATTEGROND · {deel}', grootte: 11, achtergrond: 'hoofd', kleur: '#ffffff', hoofdletters: true}),
      // tekstkolom 136 mm breed: de standaardteksten passen helemaal, op 3,1 mm (passen tot ±3,2 mm)
      {type: 'kaart', x: 5, y: 22, w: 275, h: 220},
      {type: 'noord', x: 257, y: 24, w: 20, h: 20},
      {type: 'legenda', x: 8, y: 244, w: 270, h: 30, kolommen: 4, grootte: 3.3},
      tekst('ongeval', 'BIJ EEN ONGEVAL', {x: 284, y: 22, w: 136, h: 90, grootte: 3.1, kopGrootte: 5.2}),
      tekst('brand', 'BIJ BRAND', {x: 284, y: 114, w: 136, h: 90, grootte: 3.1, kopGrootte: 5.2}),
      tekst('ontruiming', 'BIJ ONTRUIMING', {x: 284, y: 206, w: 136, h: 68, grootte: 3.1, kopGrootte: 5.2}),
      regel({x: 0, y: 276, w: 420, h: 10, tekst: '{adres}', grootte: 6, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 287, w: 250, h: 8, tekst: '{locatie}{vastgesteld}', grootte: 3.3, vet: false, uitlijning: 'links'}),
      regel({x: 262, y: 287, w: 150, h: 8, tekst: 'Revisie {revisie}', grootte: 3.3, vet: false, uitlijning: 'rechts'})
    ])},
    brandweer: {naam: 'Brandweer: liggend met tabel', staand: false, cal: true, maak: () => met([
      regel({x: 0, y: 0, w: 420, h: 17, tekst: 'BRANDWEERPLATTEGROND · {deel}', grootte: 11, achtergrond: 'hoofd', kleur: '#ffffff', hoofdletters: true}),
      {type: 'mini', x: 6, y: 20, w: 80, h: 24},
      {type: 'noord', x: 270, y: 21, w: 20, h: 20},
      {type: 'kaart', x: 4, y: 44, w: 292, h: 230},
      regel({x: 302, y: 20, w: 114, h: 8, tekst: 'LEGENDA', grootte: 4.6, uitlijning: 'links'}),
      {type: 'legenda', x: 302, y: 29, w: 114, h: 76, kolommen: 2, grootte: 3},
      regel({x: 302, y: 107, w: 114, h: 8, tekst: "GEVAARLIJKE STOFFEN EN RISICO'S", grootte: 4.6, uitlijning: 'links'}),
      {type: 'tabel', x: 302, y: 116, w: 114, h: 82},
      tekst('brw', 'INFORMATIE VOOR DE BRANDWEER', {x: 302, y: 200, w: 114, h: 74, grootte: 3.2, kopGrootte: 4.4}),
      regel({x: 0, y: 276, w: 420, h: 10, tekst: '{adres}', grootte: 5.6, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 287, w: 260, h: 8, tekst: 'Calamiteitenplattegrond – versie voor de brandweer{vastgesteld}', grootte: 3.3, vet: false, uitlijning: 'links'}),
      regel({x: 270, y: 287, w: 142, h: 8, tekst: 'Revisie {revisie}', grootte: 3.3, vet: false, uitlijning: 'rechts'})
    ])}
  };
  /* De vorige standaardindelingen (tot december 2026). Daarin pasten de standaardteksten niet: wat niet paste, viel weg.
     Een project dat nog precies zo'n indeling heeft, krijgt bij de waarschuwing vóór afdrukken één klik om de nieuwe
     standaardindeling toe te passen. We schrijven nooit zonder te vragen een indeling om. */
  const OUD = {
    onder: () => [
      regel({x: 0, y: 0, w: 297, h: 24, tekst: 'ONTRUIMINGSPLATTEGROND', grootte: 18, achtergrond: 'hoofd', kleur: '#ffffff'}),
      {type: 'mini', x: 8, y: 27, w: 90, h: 31},
      regel({x: 100, y: 27, w: 97, h: 31, tekst: '{deel}', grootte: 9, hoofdletters: true}),
      {type: 'noord', x: 266, y: 31, w: 22, h: 22},
      {type: 'kaart', x: 6, y: 60, w: 285, h: 232},
      {type: 'legenda', x: 10, y: 294, w: 277, h: 27, kolommen: 5, grootte: 3.5},
      tekst('ongeval', 'WAT TE DOEN\nBIJ EEN ONGEVAL', {x: 0, y: 322, w: 99, h: 74, rechts: true}),
      tekst('brand', 'WAT TE DOEN\nBIJ BRAND', {x: 99, y: 322, w: 99, h: 74, rechts: true}),
      tekst('ontruiming', 'WAT TE DOEN\nBIJ ONTRUIMING', {x: 198, y: 322, w: 99, h: 74}),
      regel({x: 0, y: 397, w: 297, h: 11, tekst: '{adres}', grootte: 7, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 409, w: 180, h: 9, tekst: '{locatie}{vastgesteld}', grootte: 3.4, vet: false, uitlijning: 'links'}),
      regel({x: 190, y: 409, w: 99, h: 9, tekst: 'Revisie {revisie}', grootte: 3.4, vet: false, uitlijning: 'rechts'})
    ],
    liggend: () => [
      regel({x: 0, y: 0, w: 420, h: 18, tekst: 'ONTRUIMINGSPLATTEGROND · {deel}', grootte: 11, achtergrond: 'hoofd', kleur: '#ffffff', hoofdletters: true}),
      {type: 'kaart', x: 5, y: 22, w: 290, h: 220},
      {type: 'noord', x: 272, y: 24, w: 20, h: 20},
      {type: 'legenda', x: 8, y: 244, w: 284, h: 30, kolommen: 4, grootte: 3.3},
      tekst('ongeval', 'BIJ EEN ONGEVAL', {x: 300, y: 22, w: 120, h: 82, grootte: 3.5, kopGrootte: 5.2}),
      tekst('brand', 'BIJ BRAND', {x: 300, y: 106, w: 120, h: 82, grootte: 3.5, kopGrootte: 5.2}),
      tekst('ontruiming', 'BIJ ONTRUIMING', {x: 300, y: 190, w: 120, h: 84, grootte: 3.5, kopGrootte: 5.2}),
      regel({x: 0, y: 276, w: 420, h: 10, tekst: '{adres}', grootte: 6, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 287, w: 250, h: 8, tekst: '{locatie}{vastgesteld}', grootte: 3.3, vet: false, uitlijning: 'links'}),
      regel({x: 262, y: 287, w: 150, h: 8, tekst: 'Revisie {revisie}', grootte: 3.3, vet: false, uitlijning: 'rechts'})
    ]
  };
  // vaste volgorde van sleutels, zodat de vergelijking niet afhangt van hoe het bewaard is
  const vast = v => Array.isArray(v) ? v.map(vast) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => (o[k] = vast(v[k]), o), {}) : v;
  const zonderId = l => JSON.stringify(vast(l.map(b => { const c = Object.assign({}, b); delete c.id; return c; })));
  // heeft dit blad nog ongewijzigd een oude standaardindeling? Dan de naam van die indeling, anders null
  function oudeStandaard(T){
    const k = T && T.voorbeeld;
    if (!OUD[k] || !Array.isArray(T.blokken) || !!T.staand !== !!VOORBEELDEN[k].staand) return null;
    return zonderId(T.blokken) === zonderId(OUD[k]()) ? k : null;
  }
  function nieuwSjabloon(soort, cal){
    const V = VOORBEELDEN[soort] || VOORBEELDEN.onder;
    return {v: 1, voorbeeld: soort, staand: V.staand, hoofdkleur: cal ? BW_ROOD : ISO_GROEN, lettertype: 'Arial', blokken: V.maak()};
  }
  function sjabloon(cal){
    const S = DATA.settings; S.blad = S.blad || {};
    const k = cal ? 'cal' : 'ontr';
    if (!S.blad[k] || !Array.isArray(S.blad[k].blokken)) S.blad[k] = nieuwSjabloon(cal ? 'brandweer' : 'onder', cal);
    return S.blad[k];
  }
  const maat = T => T.staand ? [297, 420] : [420, 297];

  /* ---------- een blad tekenen ---------- */
  const FONTS = {Arial: 'Arial,Helvetica,sans-serif', Verdana: 'Verdana,Geneva,sans-serif', Nunito: 'Nunito,Arial,sans-serif', Georgia: 'Georgia,serif'};
  /* tweetalig blad (Instellingen van het blad: "Ook in het Engels"): voor internationale medewerkers en bezoekers.
     Titel, legenda en "U bevindt zich hier · You are here". De drie standaardteksten (ongeval, brand, ontruiming) krijgen een Engelse kop
     en een korte Engelse samenvatting, iets kleiner gezet zodat ze in hetzelfde vak passen; een zelf geschreven tekst blijft zoals hij is. */
  const EN = {nooduitgang: 'Emergency exit', uitgang: 'Exit', verzamelplaats: 'Assembly point', noodontgrendeling: 'Emergency door release',
    brandblusser: 'Fire extinguisher', co2: 'CO2 extinguisher', slanghaspel: 'Fire hose reel', blusdeken: 'Fire blanket', brandmelder: 'Fire alarm call point',
    brandweerkluis: 'Fire service key box', ehbo: 'First aid', aed: 'AED (defibrillator)', oogdouche: 'Eye wash', douche: 'Emergency shower', brancard: 'Stretcher',
    afsluiter_gas: 'Gas shut-off', afsluiter_water: 'Water shut-off', elektra: 'Main electrical switch', neon: 'Neon emergency switch', cv: 'Heating emergency switch',
    gas: 'Gas cylinders', zuurstof: 'Oxygen', bhv_knop: 'Emergency alarm button', route: 'Escape route'};
  const engels = () => !!(DATA.settings && DATA.settings.engels);
  /* de drie standaardteksten in het Engels (kort), alleen zolang de tekst nog de standaardtekst is: wie hem zelf schrijft, schrijft ook de vertaling */
  const EN_TEKST = {
    ongeval: {kop: 'IN CASE OF AN ACCIDENT', tekst: 'Press the nearest emergency alarm button, or alert the nearest supervisor or emergency responder (BHV). Call 112: give your name, what happened, the help needed, the number of casualties and the location. Stay with the victim until help arrives.'},
    brand: {kop: 'IN CASE OF FIRE', tekst: 'Press the nearest emergency alarm button, or alert the nearest supervisor or emergency responder (BHV). Call 112: give your name, what happened, the help needed and the location. Follow the evacuation procedure.'},
    ontruiming: {kop: 'IN CASE OF EVACUATION', tekst: 'Switch off equipment, close windows and doors. Leave by the safest route, follow instructions and report at the assembly point.'}};
  const KOPPEN = {ongeval: ['WAT TE DOEN BIJ EEN ONGEVAL', 'BIJ EEN ONGEVAL'], brand: ['WAT TE DOEN BIJ BRAND', 'BIJ BRAND'], ontruiming: ['WAT TE DOEN BIJ ONTRUIMING', 'BIJ ONTRUIMING']};
  // korte versie: als de lange Engelse tekst alleen past met letters onder het leesadvies (vooral op A4)
  const EN_KORT = {
    ongeval: {kop: 'IN CASE OF AN ACCIDENT', tekst: 'Press the nearest alarm button or call 112. Stay with the victim.'},
    brand: {kop: 'IN CASE OF FIRE', tekst: 'Press the nearest alarm button or call 112. Follow the evacuation procedure.'},
    ontruiming: {kop: 'IN CASE OF EVACUATION', tekst: 'Leave by the safest route and report at the assembly point.'}};
  const MIN_LEES = 2.0;   // advies: kleinste lettergrootte (mm, op het papier zelf) voor instructietekst; ±1,4 mm hoofdletterhoogte
  const papierSchaal = () => paper === 'A4' ? 210 / 297 : 1;
  /* automatisch passend maken bij het tekenen (alleen de weergave; de indeling zelf blijft zoals je hem instelde).
     Elke keuze wordt één keer gemeten en onthouden. */
  const keuzes = new Map();
  function onthoud(key, f){ if (keuzes.has(key)) return keuzes.get(key); if (keuzes.size > 300) keuzes.clear(); const v = f(); keuzes.set(key, v); return v; }
  // tweetalige standaardtekst: zo groot mogelijk, liefst boven het leesadvies op het gekozen papier; anders de korte Engelse tekst
  function tekstKeuze(T, b, p, o, cal){
    const g0 = b.grootte || 4, sch = papierSchaal();
    return onthoud(JSON.stringify(['t', b.bron, b.w, b.h, g0, b.kolommen, b.kop, b.kopGrootte, b.kopTonen, T.lettertype, T.staand, sch]), () => {
      const past = (g, kort) => !blokPastNiet(T, Object.assign({}, b, {_keuze: {g, kort}}), p, o, cal);
      const stappen = [1, 0.95, 0.9, 0.85, 0.8];
      // lang, kort, en als laatste alleen de Engelse kop (dan blijft de Nederlandse tekst op zijn eigen maat)
      for (const kort of [0, 1, 2]) for (const f of stappen){ const g = g0 * f; if (g * sch < MIN_LEES - 1e-9 && f < 1) break; if (past(g, kort)) return {g, kort}; }
      for (const f of stappen) if (past(g0 * f, 1)) return {g: g0 * f, kort: 1};
      return {g: g0, kort: 2};
    });
  }
  // een vastgesteld plan drukt precies zoals het werd vastgesteld: alleen concepten en plannen die zijn vastgesteld met deze werkwijze (revisie.pas) passen zich aan
  const pasAan = () => { const r = Revisie.van(DATA.settings); return r.status !== 'vastgesteld' || r.pas >= 1; };
  // legenda: eerst meer kolommen (als ze breed genoeg blijven), dan stap voor stap kleinere regels tot de leesbare ondergrens
  function legendaKeuze(T, b, p, o, cal, h){
    const g0 = b.grootte || 3.5, k0 = Math.max(1, b.kolommen || 1), kmax = Math.max(k0, Math.min(k0 + 2, Math.floor(b.w / 30)));
    return onthoud(JSON.stringify(['l', b.w, b.h, g0, k0, T.lettertype, cal, h]), () => {
      const past = (kol, g) => !blokPastNiet(T, Object.assign({}, b, {_keuze: {kol, g}}), p, o, cal);
      if (past(k0, g0)) return {kol: k0, g: g0};
      for (let g = g0; g >= MEETBAAR.legenda - 1e-9; g = Math.round((g - 0.1) * 100) / 100)
        for (let kol = k0; kol <= kmax; kol++) if (past(kol, g)) return {kol, g};
      return {kol: k0, g: g0};
    });
  }
  /* bij Vaststellen: wat de legenda per gebouwdeel zelf passend maakte (kolommen, lettergrootte) vastleggen in de indeling
     (legenda.vast = {deel-id: {kol, g}}; alleen delen die afwijken van de ingestelde maat). Dan zit het in de vingerafdruk, en drukt
     elk blad precies af zoals het werd bekeken toen het werd vastgesteld, ook als de manier van passend maken later verandert.
     Een concept past zich gewoon aan; bij de volgende vaststelling wordt het opnieuw vastgelegd. Geeft het aantal legenda's. */
  function legendaVastleggen(){
    let n = 0;
    for (const cal of [false, true]){
      const T = sjabloon(cal), list = alleBladen(cal);
      for (const b of T.blokken.filter(x => x.type === 'legenda')){
        const k0 = Math.max(1, b.kolommen || 1), g0 = b.grootte || 3.5, vast = {};
        for (const [p, o] of bladenVoor(b, list)){ const k = legendaKeuze(T, b, p, o, cal, cal ? calLegendHTML(p) : legendHTML(p));
          if (k.kol !== k0 || Math.abs(k.g - g0) > 1e-9) vast[p.id] = {kol: k.kol, g: Math.round(k.g * 100) / 100}; }
        b.vast = vast; n++;
      }
    }
    return n;
  }
  // zijn de legenda's al vastgelegd (na een vaststelling met deze werkwijze)?
  const legendaVastgelegd = () => [false, true].every(cal => sjabloon(cal).blokken.filter(x => x.type === 'legenda').every(b => b.vast && typeof b.vast === 'object'));
  // de lettergrootte van een tekstvak zoals hij wordt afgedrukt, in mm op het papier zelf (plancheck)
  function tekstOpPapier(b, p, o){
    const T = sjabloon(false), k = tweetalig(b) ? tekstKeuze(T, b, p, o, false) : null;
    return (k ? k.g : (b.grootte || 4)) * papierSchaal();
  }
  function tweetalig(b){
    if (!engels() || !EN_TEKST[b.bron]) return null;
    const S = DATA.settings, t = S.texts && S.texts[b.bron] != null ? S.texts[b.bron] : DEFAULT_TEXTS[b.bron];
    return String(t).trim() === String(DEFAULT_TEXTS[b.bron]).trim() ? EN_TEKST[b.bron] : null;
  }
  window.legEn = t => engels() && EN[t] ? ` <i class="en">/ ${esc(EN[t])}</i>` : '';
  function kleurVan(T, c){ return c === 'hoofd' ? T.hoofdkleur : c || ''; }
  function vul(t, p, o, cal){
    const S = DATA.settings;
    return String(t || '').replace(/\{(\w+)\}/g, (m, k) => ({
      deel: p.name || '', locatie: o ? o.name || '' : (cal ? '' : ''), adres: S.address || '', bedrijf: S.bedrijf || '', revisie: p.rev || '',
      // status van het plan (zelfde bron als het startscherm en de tekentafel): " · Vastgesteld op 1 december 2026 door … · versie 3" of " · Concept, versie 4"
      vastgesteld: Revisie.voet(S), status: Revisie.van(S).status === 'vastgesteld' ? 'Vastgesteld' : 'Concept', versie: String(Revisie.van(S).versie || ''),
      vastgesteldop: Revisie.van(S).status === 'vastgesteld' ? Revisie.dag(Revisie.van(S).datum) : '', door: S.vastgesteld || '', datum: new Date().toLocaleDateString('nl-NL')
    }[k] ?? m));
  }
  function tekstVan(b){
    const S = DATA.settings; S.texts = S.texts || clone(DEFAULT_TEXTS);
    if (b.bron === 'eigen') return b.eigen || '';
    if (b.bron === 'brw') return brwText();
    return S.texts[b.bron] != null ? S.texts[b.bron] : (DEFAULT_TEXTS[b.bron] || '');
  }
  function blokInhoud(T, b, p, o, cal, th){
    const k = kleurVan(T, 'hoofd');
    switch (b.type){
      case 'kaart': {
        let [x, y, vw, vh] = rotBox(p.w, p.h, th); const mg = cal ? 60 : 90; x -= mg; y -= mg; vw += 2*mg; vh += 2*mg;
        return `<svg viewBox="${x} ${y} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" class="bk-kaart"><g transform="rotate(${th} ${p.w/2} ${p.h/2})">${partInner(p, th, cal ? {cal: true} : {loc: o})}</g></svg>`; }
      case 'mini': return p.mini ? rotImgSVG(p.mini, p.miniW, p.miniH, th) : (BLAD.bewerken ? '<div class="bk-leeg">Overzichtskaartje<br><small>alleen als het gebouwdeel er een heeft</small></div>' : '');
      case 'noord': return northSVG((p.north || 0) + th);
      case 'legenda': {
        const h = cal ? calLegendHTML(p) : legendHTML(p);
        // veel soorten symbolen (of tweetalig): eerst zelf passend maken (meer kolommen, kleinere regels), pas daarna "past niet"
        // vastgesteld en vastgelegd: precies zoals bij het vaststellen; anders (concept, of vastgesteld vóór het vastleggen) passend maken
        const basis = {kol: Math.max(1, b.kolommen || 1), g: b.grootte || 3.5}, vastNu = Revisie.van(DATA.settings).status === 'vastgesteld';
        const k = b._keuze || (vastNu && b.vast && typeof b.vast === 'object' ? (b.vast[p.id] || basis) : pasAan() ? legendaKeuze(T, b, p, o, cal, h) : basis);
        return `<div class="bk-leg" style="grid-template-columns:repeat(${k.kol},1fr);font-size:${+k.g.toFixed(2)}mm">${h}</div>`; }
      case 'tekst': {
        const k = tweetalig(b) ? b._keuze || tekstKeuze(T, b, p, o, cal) : null, en = k && (k.kort ? EN_KORT[b.bron] : EN_TEKST[b.bron]), enTekst = en && k.kort !== 2, kopEn = en && KOPPEN[b.bron].includes(String(b.kop || '').replace(/\s+/g, ' ').trim().toUpperCase()) ? `${/\n/.test(b.kop) ? '<br>' : ' · '}<span class="en">${en.kop}</span>` : '';   // kop van één regel: Engels erachter
        const kop = b.kopTonen !== false && b.kop ? `<h4 style="background:${esc(kleurVan(T, b.kopKleur || 'hoofd'))};color:${esc(b.kopTekstKleur || '#fff')};font-size:${b.kopGrootte || 6.6}mm">${esc(b.kop).replace(/\n/g, '<br>')}${kopEn}</h4>` : '';
        // tweetalig: de standaardtekst krijgt een korte Engelse samenvatting eronder; alles iets kleiner zodat het in hetzelfde vak past
        const g = k ? k.g : (b.grootte || 4);
        return `${kop}<div class="t" style="font-size:${+g.toFixed(2)}mm;columns:${Math.max(1, b.kolommen || 1)}">${textHTML(tekstVan(b))}${enTekst ? `<p class="en-t" lang="en">${esc(en.tekst)}</p>` : ''}</div>`; }
      case 'regel': {
        // geen revisiedatum: geen los woord "Revisie" (een plan uit de vorige versie drukt af zoals het daar deed)
        let t = vul(b.tekst, p, o, cal); if (/^\s*Revisie\s*$/i.test(t) && !Revisie.van(DATA.settings).oud) t = ''; if (b.hoofdletters) t = t.toUpperCase();
        // tweetalig: de titel krijgt "EVACUATION PLAN" (een losse titel eronder, kleiner; een titel met meer erin, ernaast)
        if (!cal && engels() && /^\s*ontruimingsplattegrond/i.test(t)){
          if (/^\s*ontruimingsplattegrond\s*$/i.test(t)) return `<div class="bk-regel" style="flex-direction:column;line-height:1.02;font-size:${(b.grootte || 6) * 0.74}mm;font-weight:${b.vet ? 700 : 400};color:${esc(b.kleur || '#111')};text-align:center;justify-content:center"><span>${esc(t)}</span><span class="en" style="font-size:.56em;letter-spacing:.04em">EVACUATION PLAN</span></div>`;
          t = t.replace(/^(\s*ontruimingsplattegrond)/i, '$1 / ' + (b.hoofdletters || /^\s*ONTRUIMINGS/.test(t) ? 'EVACUATION PLAN' : 'Evacuation plan'));
        }
        return `<div class="bk-regel" style="font-size:${b.grootte || 6}mm;font-weight:${b.vet ? 700 : 400};text-align:${{links: 'left', rechts: 'right'}[b.uitlijning] || 'center'};justify-content:${{links: 'flex-start', rechts: 'flex-end'}[b.uitlijning] || 'center'};color:${esc(b.kleur || '#111')}">${esc(t)}</div>`; }
      case 'logo': return b.beeld ? `<img src="${esc(b.beeld)}" alt="">` : (BLAD.bewerken ? '<div class="bk-leeg">Logo of afbeelding<br><small>kies rechts een bestand</small></div>' : '');
      case 'tabel': {
        const rows = p.calOnly ? [...storeRows(p), ...DATA.parts.filter(q => !q.calOnly).flatMap(storeRows)] : storeRows(p);
        return `<div class="t tbl${rows.length > 10 ? ' small' : ''}" style="font-size:${b.grootte || 3.2}mm">${calTableHTML(rows, p.calOnly)}</div>`; }
    }
    return '';
  }
  function blokHTML(T, b, p, o, cal, th, sel){
    const bg = kleurVan(T, b.achtergrond);
    const st = `left:${b.x}mm;top:${b.y}mm;width:${b.w}mm;height:${b.h}mm;${bg ? `background:${esc(bg)};` : ''}${b.rand ? `box-shadow:inset 0 0 0 ${b.randDikte || 0.5}mm ${esc(kleurVan(T, b.rand))};` : ''}${b.rechts ? `border-right:.5mm solid ${esc(T.hoofdkleur)};` : ''}`;
    return `<div class="bb bb-${b.type}${sel === b.id ? ' sel' : ''}" data-b="${esc(b.id)}" style="${st}">${blokInhoud(T, b, p, o, cal, th)}</div>`;
  }
  const paginaOpen = (T, cal) => { const [W, H] = maat(T); return `<div class="page blad${cal ? ' cal' : ''}" style="width:${W}mm;height:${H}mm;font-family:${FONTS[T.lettertype] || FONTS.Arial}">`; };
  function bladHTML(p, o, cal, sel){
    const T = sjabloon(cal), th = cal ? 0 : (o && o.rot) || 0;
    return paginaOpen(T, cal) + T.blokken.map(b => blokHTML(T, b, p, o, cal, th, sel)).join('') + conceptHTML(T) + '</div>';
  }
  // een concept krijgt een duidelijke markering schuin over het blad (donker met een witte rand, ook zichtbaar op een donkere
  // onderlegger en in grijs), en nooit bij vastgesteld
  function conceptHTML(T){
    if (!Revisie.markeren(DATA.settings)) return '';
    const v = Revisie.van(DATA.settings), [W, H] = maat(T), hoek = -Math.atan2(H, W) * 180 / Math.PI;
    return `<div class="blad-concept" title="Concept${v.versie ? ', versie ' + esc(v.versie) : ''}: nog niet vastgesteld"><span style="transform:rotate(${hoek.toFixed(1)}deg);font-size:${Math.round(Math.min(W, H) * 0.2)}mm">CONCEPT</span></div>`;
  }

  /* ---------- tekst die niet past ----------
     Tekstvakken en de legenda knippen af wat niet past (overflow:hidden; teveel tekst loopt in onzichtbare kolommen).
     Na elke weergave meten we dat: rode rand en "Tekst past niet" in het scherm, een waarschuwing vóór afdrukken,
     en "Automatisch passend" maakt de letters stap voor stap (0,1 mm) kleiner tot alles past. */
  const MEETBAAR = {tekst: 2.5, legenda: 2.2};   // kleinste lettergrootte in mm die we automatisch kiezen
  function pastNiet(el){
    // alleen de inhoud meten: de grepen om de maat te slepen en het label zelf steken soms bewust uit
    const over = x => !!x && (x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1);
    const r = el.getBoundingClientRect(), m = 0.5;
    const buiten = x => { const q = x.getBoundingClientRect(); return q.top < r.top - m || q.bottom > r.bottom + m || q.left < r.left - m || q.right > r.right + m; };
    if (el.classList.contains('bb-tekst')){
      const h = el.querySelector(':scope > h4');
      return over(el.querySelector(':scope > .t')) || (!!h && (over(h) || buiten(h)));
    }
    // de legenda staat verticaal gecentreerd: wat boven uitsteekt telt niet mee in scrollHeight, dus de vakjes zelf bekijken
    if (el.classList.contains('bb-legenda')) return [...el.querySelectorAll('.bk-leg > div')].some(buiten);
    return false;
  }
  let meetBak = null;
  const gemeten = new Map();   // blok-HTML → past niet (leeg bij nieuwe lettertypen)
  function blokPastNiet(T, b, p, o, cal){
    if (!meetBak || !meetBak.isConnected){
      meetBak = document.createElement('div'); meetBak.setAttribute('aria-hidden', 'true');
      meetBak.style.cssText = 'position:fixed;left:-30000px;top:0;visibility:hidden;pointer-events:none';
      document.body.appendChild(meetBak);
    }
    // alleen blokken meten die veranderden: dezelfde HTML op hetzelfde blad geeft dezelfde uitkomst
    const html = paginaOpen(T, cal) + blokHTML(T, b, p, o, cal, 0) + '</div>';
    if (gemeten.has(html)) return gemeten.get(html);
    meetBak.innerHTML = html;
    const r = pastNiet(meetBak.querySelector('.bb')); meetBak.innerHTML = '';
    if (gemeten.size > 500) gemeten.clear(); gemeten.set(html, r); return r;
  }
  // op welke bladen moet dit blok passen? Een tekst is overal gelijk; de legenda hangt af van het gebouwdeel.
  function bladenVoor(b, list){
    if (!list.length) return [];
    if (b.type === 'tekst') return [list[0]];
    const gezien = new Set(); return list.filter(([p]) => !gezien.has(p) && gezien.add(p));
  }
  const alleBladen = cal => { const l = pagesFor(cal ? 'cal:all' : 'all'); if (l.length) return l; const h = huidig(); return h ? [h] : []; };
  function blokNaam(b){
    if (b.type === 'legenda') return 'Legenda';
    const kop = String(b.kop || '').replace(/\s+/g, ' ').trim();
    return `Tekstvak "${kop || BRONNEN[b.bron] || 'tekst'}"`;
  }
  // alle blokken die op deze bladen niet passen: [{b, naam}]
  function overloop(list, cal){
    const T = sjabloon(cal), uit = [];
    for (const b of T.blokken){
      if (!MEETBAAR[b.type]) continue;
      const fout = bladenVoor(b, list).filter(([p, o]) => blokPastNiet(T, b, p, o, cal));
      if (!fout.length) continue;
      const delen = b.type === 'legenda' && new Set(list.map(([p]) => p)).size > 1 ? ` (${fout.map(([p]) => p.name).join(', ')})` : '';
      uit.push({b, naam: blokNaam(b) + delen});
    }
    return uit;
  }
  const pastNietOveral = (b, cal) => bladenVoor(b, alleBladen(cal)).some(([p, o]) => blokPastNiet(sjabloon(cal), b, p, o, cal));
  // rode rand en "Tekst past niet" op de blokken in het scherm (niet op de afdruk: die komt uit #printRoot)
  function markeer(box, extra){
    if (!box) return;
    box.querySelectorAll('.bb-past-niet').forEach(x => x.remove());
    box.querySelectorAll('.bb').forEach(el => {
      el.classList.remove('past-niet');
      if (!el.classList.contains('bb-tekst') && !el.classList.contains('bb-legenda')) return;
      if (!pastNiet(el) && !(extra && extra(el))) return;
      const s = el.offsetWidth ? el.getBoundingClientRect().width / el.offsetWidth : 1;
      el.classList.add('past-niet'); el.style.setProperty('--pn', String(1 / (s || 1)));
      el.insertAdjacentHTML('beforeend', '<span class="bb-past-niet">Tekst past niet</span>');
    });
  }
  let pasInfo = null;   // uitkomst van "Automatisch passend" voor het gekozen blok: {id, tekst, fout}
  const mm = v => String(Math.round(v*100)/100).replace('.', ',');
  function automatischPassend(T, b, cal){
    const list = bladenVoor(b, alleBladen(cal)), past = () => !list.some(([p, o]) => blokPastNiet(T, b, p, o, cal));
    const oud = b.grootte || (b.type === 'legenda' ? 3.5 : 4), min = MEETBAAR[b.type];
    if (past()) return {id: b.id, tekst: 'Deze tekst past al in het vak.'};
    for (let g = Math.floor(oud*10 - 1e-6)/10; g >= min - 1e-9; g = Math.round((g - 0.1)*10)/10){
      b.grootte = g;
      if (past()) return {id: b.id, tekst: `Past nu: lettergrootte ${mm(oud)} → ${mm(g)} mm.`};
    }
    b.grootte = oud;
    return {id: b.id, fout: true, tekst: `Past niet, ook niet op de kleinste lettergrootte (${mm(min)} mm). Maak het vak groter, ${b.type === 'tekst' ? 'zet de tekst in meer kolommen of maak hem korter' : 'geef de legenda meer kolommen'}.`};
  }

  /* ---------- afdrukken: de editor gebruikt voortaan deze bladen ---------- */
  pageHTML = function(p, o){ return bladHTML(p, o, !o); };
  renderPrint = function(){
    const list = pagesFor(printSel), cal = !!(printSel && printSel.startsWith('cal:')), T = sjabloon(cal), [PW, PH] = maat(T);
    $('#printRoot').innerHTML = list.map(([p, o]) => pageHTML(p, o)).join(''); $('#printRoot').className = paper === 'A4' ? 'a4' : '';
    $('#pageStyle').textContent = `@page{size:${paper} ${T.staand ? 'portrait' : 'landscape'};margin:0}`;
    $('#pvCount').textContent = `${list.length} pagina${list.length === 1 ? '' : "'s"}`;
    if (BLAD.bewerken){ teken(); return; }
    const box = $('#pvPages'), pxPerMm = 96/25.4, sx = box.scrollLeft, sy = box.scrollTop;
    sc = zoom || Math.min(1, Math.min(box.clientWidth - 48, PW > PH ? 1250 : 900) / (PW*pxPerMm));
    box.innerHTML = list.map(([p, o]) => `<div class="pv-wrap" style="width:${PW*pxPerMm*sc}px;height:${PH*pxPerMm*sc}px"><div style="transform:scale(${sc});transform-origin:0 0">${pageHTML(p, o)}</div></div>`).join('') || '<p style="color:#fff">Geen ophanglocaties om af te drukken. Plaats eerst een ophanglocatie op de kaart (gereedschap "Ophanglocatie").</p>';
    if (zoom == null) ofs = null;
    zetPlek(); box.scrollLeft = sx; box.scrollTop = sy; toonZoom();
    markeer(box);
  };

  /* ---------- indeling bewerken ---------- */
  let sel = null, sleep = null, sc = 1;
  /* ---------- zoomen op het afdrukblad, zoals op de tekentafel ----------
     Ctrl+scrollen of knijpen (ook met twee vingers op een tablet) zoomt rond de aanwijzer; het punt onder de aanwijzer blijft staan.
     Twee vingers op het touchpad schuiven. Het muiswiel zoomt in "Indeling aanpassen" (zoals op de tekentafel, instelbaar in het
     zoommenu) en schuift in de lijst met bladen. Spatie+slepen of de middelste muisknop schuift altijd.
     Ctrl + / Ctrl − zoomen, Ctrl 0 en Shift+1 = passend, Shift+0 = 100% (ware grootte van het A3-blad), Shift+2 = naar het gekozen blok.
     Passend staan de bladen in het midden; ingezoomd of geschoven liggen ze vast op een plek (ofs), zoals op een tekentafel, zodat
     het centreren niet halverwege een zoom het blad onder de aanwijzer vandaan trekt. */
  let zoom = null;   // null = passend
  let ofs = null;    // ingezoomd: marge vóór het eerste blad {x, y} in px; null = gecentreerd
  const PXMM = 96/25.4, ZMIN = 0.1, ZMAX = 8;
  function passendIndeling(box, W, H){ return Math.min((box.clientWidth - 40) / (W*PXMM), (box.clientHeight - 40) / (H*PXMM)); }
  function toonZoom(){ const b = document.getElementById('pvZoom'); if (b) b.textContent = Math.round(sc*100) + '%'; }
  const bladen = () => [...$('#pvPages').querySelectorAll('.pv-wrap')];
  function zetPlek(){
    bladen().forEach((el, i) => {
      if (!ofs){ el.style.margin = ''; return; }
      el.style.marginLeft = ofs.x + 'px'; el.style.marginRight = '0';
      if (i === 0){ el.style.marginTop = ofs.y + 'px'; el.style.marginBottom = '0'; }
    });
  }
  // zet blad w met de linkerbovenhoek op (L, T) op het scherm: marge vóór het blad plus scroll.
  // Schuiven (grens = true) is begrensd op de randen van de inhoud: past alles in beeld, dan blijft het helemaal in beeld; is het
  // groter, dan schuift het niet verder dan de rand (geen lege ruimte naast of boven de bladen). Zoomen houdt het punt onder de
  // aanwijzer precies vast en mag daarvoor even buiten die grens komen; schuiven gaat dan alleen terug naar binnen, nooit verder weg.
  function plaats(w, L, T, grens){
    const box = $('#pvPages'), r = box.getBoundingClientRect(), cs = getComputedStyle(box), ws = bladen();
    const pl = parseFloat(cs.paddingLeft) || 0, pt = parseFloat(cs.paddingTop) || 0, pr = parseFloat(cs.paddingRight) || 0, pb = parseFloat(cs.paddingBottom) || 0;
    const boven = w.offsetTop - ws[0].offsetTop, laatste = ws[ws.length - 1];
    const bw = w.getBoundingClientRect().width, bh = laatste.offsetTop - ws[0].offsetTop + laatste.getBoundingClientRect().height;   // breedte en hoogte van alle bladen samen
    const vw = box.clientWidth - pl - pr, vh = box.clientHeight - pt - pb;
    const q0 = ws[0].getBoundingClientRect(), nuX = q0.left - (r.left + box.clientLeft) - pl, nuY = q0.top - (r.top + box.clientTop) - pt;
    const binnen = (v, maat, ruimte, nu) => { if (!grens) return v; const lo = Math.min(0, ruimte - maat), hi = Math.max(0, ruimte - maat);
      return Math.min(Math.max(v, Math.min(lo, nu)), Math.max(hi, nu)); };
    let x = binnen(L - (r.left + box.clientLeft) - pl, bw, vw, nuX), y = binnen(T - (r.top + box.clientTop) - pt - boven, bh, vh, nuY), sl = 0, st = 0;
    // scroll gaat in hele pixels; het restje blijft in de marge, anders schuift het blad bij elk zoomstapje een fractie weg
    if (x < 0){ sl = Math.ceil(-x); x += sl; } if (y < 0){ st = Math.ceil(-y); y += st; }
    ofs = {x, y}; zetPlek(); box.scrollLeft = sl; box.scrollTop = st;
  }
  // het blad onder (cx, cy), of het dichtstbijzijnde, en waar op dat blad het punt ligt (0..1)
  function ankerBij(cx, cy){
    let w = bladen()[0], bd = Infinity;
    for (const el of bladen()){ const q = el.getBoundingClientRect(), d = Math.max(0, q.top - cy, cy - q.bottom); if (d < bd){ bd = d; w = el; } }
    const q = w.getBoundingClientRect(); return {w, fx: (cx - q.left) / q.width, fy: (cy - q.top) / q.height};
  }
  function zetZoom(z, cx, cy, anker){
    const box = $('#pvPages'); if (!bladen().length) return;
    z = Math.min(ZMAX, Math.max(ZMIN, z)); if (!isFinite(z)) return;
    const r = box.getBoundingClientRect(); if (cx == null){ cx = r.left + r.width/2; cy = r.top + r.height/2; }
    const a = anker || ankerBij(cx, cy), [W, H] = maat(sjabloon(isCal()));
    zoom = sc = z;
    for (const el of bladen()){ el.style.width = W*PXMM*z + 'px'; el.style.height = H*PXMM*z + 'px'; if (el.firstElementChild){ el.firstElementChild.style.transform = `scale(${z})`; el.firstElementChild.style.setProperty('--isc', String(1/z)); } }
    plaats(a.w, cx - a.fx*W*PXMM*z, cy - a.fy*H*PXMM*z);
    toonZoom(); if (B.bewerken) klein();
  }
  // schuiven met dx, dy schermpixels (spatie+slepen, middelste knop, touchpad, een vinger op een tablet)
  function schuifStart(){ const w = bladen()[0]; if (!w) return null; if (zoom == null) zoom = sc; const q = w.getBoundingClientRect(); return {w, L: q.left, T: q.top}; }
  function zoomPassend(){ zoom = null; ofs = null; renderPrint(); const box = $('#pvPages'); box.scrollLeft = 0; box.scrollTop = 0; }   // terug naar het begin
  function zoomBlok(){
    if (!B.bewerken || !sel || !blok(sel)){ melding('Kies eerst een blok in "Indeling aanpassen"; Shift+2 zoomt daarop.'); return; }
    const b = blok(sel), box = $('#pvPages'), r = box.getBoundingClientRect();
    zetZoom(Math.min(4, (r.width - 80) / (b.w*PXMM), (r.height - 80) / (b.h*PXMM)));
    const el = box.querySelector(`.bb[data-b="${sel}"]`), w = bladen()[0]; if (!el || !w) return;
    const e = el.getBoundingClientRect(), q = w.getBoundingClientRect();
    plaats(w, q.left + (r.left + r.width/2) - (e.left + e.width/2), q.top + (r.top + r.height/2) - (e.top + e.height/2));
  }
  function zoomActie(a){
    if (a === 'in') zetZoom(sc*1.3); else if (a === 'uit') zetZoom(sc/1.3); else if (a === 'fit') zoomPassend(); else if (a === 'sel') zoomBlok();
    else if (/^\d+$/.test(a)) zetZoom(+a/100);
    else if (a.startsWith('wiel:') && typeof NAV !== 'undefined') NAV.zetWiel(a.slice(5));
  }
  const B = {bewerken: false};
  // korte melding in het afdrukscherm (de meldregel van de tekentafel ligt eronder en is dan niet te zien)
  let meldT = null;
  function melding(tekst, ms){
    let el = document.getElementById('bwMelding');
    if (!el){ el = document.createElement('div'); el.id = 'bwMelding'; el.className = 'bw-melding'; el.setAttribute('role', 'status'); $('#printView').appendChild(el); }
    el.textContent = tekst; el.hidden = false; clearTimeout(meldT); meldT = setTimeout(() => { el.hidden = true; }, ms || 2600);
  }
  /* Indelingsstappen staan in dezelfde geschiedenis als de tekentafel (zodat alles in één volgorde blijft), maar zijn gemerkt.
     Ctrl+Z in de indeling maakt alleen gemerkte stappen ongedaan; daaronder ligt tekenwerk, en dat blijft dan staan. */
  const INDELING = new Set();   // snapshots in undoStack/redoStack die bij een indelingsstap horen
  function merk(snap){ INDELING.add(snap);
    if (INDELING.size > 60) for (const x of INDELING) if (!undoStack.includes(x) && !redoStack.includes(x)) INDELING.delete(x); }
  // een stap in Ongedaan maken alleen als er echt iets veranderde (voor = snapshot() van vóór de wijziging)
  function stapAls(voor){
    if (snapshot() === voor) return false;
    undoStack.push(voor); if (undoStack.length > 150) undoStack.shift(); redoStack.length = 0; merk(voor); markDirty(); return true;
  }
  function huidig(){ const list = pagesFor(printSel); return list[0] || null; }
  function isCal(){ return !!(printSel && printSel.startsWith('cal:')); }
  function teken(){
    const box = $('#pvPages'), h = huidig();
    if (!h){ box.innerHTML = '<p style="color:#fff;padding:20px">Er is nog geen ophanglocatie. Plaats er eerst een op de kaart; dan kun je hier de indeling van het blad maken.</p>'; paneel(); return; }
    const [p, o] = h, T = sjabloon(isCal()), [W, H] = maat(T), pxPerMm = 96/25.4, sx = box.scrollLeft, sy = box.scrollTop;
    sc = zoom || passendIndeling(box, W, H);
    box.innerHTML = `<div class="pv-wrap bw" style="width:${W*pxPerMm*sc}px;height:${H*pxPerMm*sc}px"><div class="bw-in" style="transform:scale(${sc});transform-origin:0 0;--isc:${1/sc}">${bladHTML(p, o, isCal(), sel)}</div><div class="bw-gids" aria-hidden="true"></div></div>`;
    box.querySelectorAll('.bb').forEach(el => {
      el.insertAdjacentHTML('beforeend', GREPEN.map(g => `<i class="bg-grip" data-g="${g}"></i>`).join(''));
      el.onpointerdown = ev => start(ev, el.dataset.b, ev.target.dataset.g || 'move');
    });
    klein();
    box.querySelector('.bw').onpointerdown = ev => { if (ev.target.closest('.bb')) return; sel = null; teken(); };
    if (zoom == null) ofs = null;
    zetPlek(); box.scrollLeft = sx; box.scrollTop = sy; toonZoom();
    markeerScherm();
    paneel();
  }
  // in de indeling krijgt ook een legenda die op een ander gebouwdeel niet past de markering
  function markeerScherm(){
    const box = $('#pvPages'), cal = isCal();
    if (!B.bewerken) return markeer(box);
    markeer(box, el => el.classList.contains('bb-legenda') && !!blok(el.dataset.b) && pastNietOveral(blok(el.dataset.b), cal));
  }
  function blok(id){ return sjabloon(isCal()).blokken.find(b => b.id === id); }
  // kleine blokken (op het scherm): alleen de hoekgrepen, anders bedekken de grepen het hele blok
  // (laag: geen grepen links en rechts, die zouden op de hoekgrepen liggen; smal: geen grepen boven en onder)
  function klein(){ document.querySelectorAll('#pvPages .bw .bb').forEach(el => { const b = blok(el.dataset.b); if (!b) return;
    el.classList.toggle('laag', b.h*PXMM*sc < 72); el.classList.toggle('smal', b.w*PXMM*sc < 72); }); }
  function start(ev, id, g){
    ev.preventDefault(); ev.stopPropagation();
    const b = blok(id); if (!b) return;
    if (sel !== id){ sel = id; teken(); }
    const voor = snapshot();   // pas bij loslaten een stap in Ongedaan maken, en alleen als het blok echt verschoof
    sleep = {id, g, x0: ev.clientX, y0: ev.clientY, b0: {x: b.x, y: b.y, w: b.w, h: b.h}};
    const mv = e => beweeg(e), up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); sleep = null; verbergGidsen(); stapAls(voor); teken(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
  }
  /* Slimme hulplijnen (zoals Canva en Figma): een blok kleeft aan de randen van het blad, de marge (8 mm), het midden van het
     blad en de randen en middens van andere blokken. Roze lijnen tonen waaraan het kleeft; maatlabels tonen de afstand in mm tot
     het dichtstbijzijnde blok (of de rand van het blad) aan elke kant. Een blok blijft altijd binnen het blad.
     Ook gelijke tussenruimte (zoals Canva): ligt een blok in een rij met twee andere, dan kleeft het op dezelfde afstand
     (links, rechts of precies ertussen) en tonen twee maatlabels "= 12 mm" dat. Bij een andere maat kleeft de breedte of hoogte
     aan die van een ander blok (dat blok licht dan op). Hoek met Shift = verhouding houden (zoals Figma).
     Alt = niet kleven en stappen van 0,1 mm; Shift = ook 0,1 mm, behalve op een hoek (daar houdt Shift de verhouding, zoals Figma).
     Gelijke tussenruimte blijft staan zolang je binnen de kleefafstand blijft, ook als een randlijn vlakbij dichterbij komt. */
  const MARGE = 8, GREPEN = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'], MINB = 5, MINH = 4;
  const rond = v => Math.round(v*100)/100;
  function lijnenVoor(T, b){
    const [W, H] = maat(T), X = [[0, null], [W, null], [MARGE, null], [W - MARGE, null], [W/2, null]], Y = [[0, null], [H, null], [MARGE, null], [H - MARGE, null], [H/2, null]];
    for (const q of T.blokken) if (q.id !== b.id){ X.push([q.x, q], [q.x + q.w, q], [q.x + q.w/2, q]); Y.push([q.y, q], [q.y + q.h, q], [q.y + q.h/2, q]); }
    return {X, Y};
  }
  // gelijke tussenruimte op één as: paren andere blokken die met het blok in een rij liggen (overlap op de andere as).
  // Geeft kandidaten voor het begin van het blok: [positie, {paren: [[a1, a2], [b1, b2]], gap, dwars}]
  function gelijkVoor(T, b, as, p0){
    const [A, L, D, DL] = as === 'x' ? ['x', 'w', 'y', 'h'] : ['y', 'h', 'x', 'w'];
    const lengte = b[L], d1 = b[D], d2 = b[D] + b[DL], uit = [];
    const rij = T.blokken.filter(q => q.id !== b.id && Math.min(q[D] + q[DL], d2) - Math.max(q[D], d1) > 0.5).sort((a, c) => a[A] - c[A]);
    for (let i = 0; i < rij.length; i++) for (let j = 0; j < rij.length; j++){
      const q1 = rij[i], q2 = rij[j]; if (q1 === q2) continue;
      const gap = q2[A] - (q1[A] + q1[L]); if (gap < 2) continue;
      const dw = (Math.max(d1, q1[D], q2[D]) + Math.min(d2, q1[D] + q1[DL], q2[D] + q2[DL])) / 2;
      // rechts van q2 op dezelfde afstand, links van q1, of precies tussen q1 en q2
      uit.push([q2[A] + q2[L] + gap, {paren: [[q1[A] + q1[L], q2[A]], [q2[A] + q2[L], q2[A] + q2[L] + gap]], gap, dwars: dw}]);
      uit.push([q1[A] - gap - lengte, {paren: [[q1[A] - gap, q1[A]], [q1[A] + q1[L], q2[A]]], gap, dwars: dw}]);
      const tussen = (gap - lengte) / 2; if (tussen >= 2) uit.push([q1[A] + q1[L] + tussen, {paren: [[q1[A] + q1[L], q1[A] + q1[L] + tussen], [q2[A] - tussen, q2[A]]], gap: tussen, dwars: dw}]);
    }
    return uit.filter(([v]) => Number.isFinite(v) && Math.abs(v - p0) < 200);
  }
  // beste kleefpunt voor een of meer randen (posities v + offset); geeft de verschuiving, of 0
  function kleefBij(randen, lijnen, drempel){
    let best = null;
    for (const v of randen) for (const [l] of lijnen){ const d = l - v; if (Math.abs(d) <= drempel && (!best || Math.abs(d) < Math.abs(best))) best = d; }
    return best;
  }
  function beweeg(ev){
    if (!sleep) return;
    const b = blok(sleep.id), T = sjabloon(isCal()), [W, H] = maat(T), mm = 25.4/96/sc;
    const dx = (ev.clientX - sleep.x0) * mm, dy = (ev.clientY - sleep.y0) * mm, b0 = sleep.b0, g = sleep.g;
    const fijn = ev.altKey || (ev.shiftKey && !(g !== 'move' && g.length === 2)), stap = v => fijn ? Math.round(v*10)/10 : Math.round(v);
    const drempel = 7 * mm, L = lijnenVoor(T, b), vrij = ev.altKey;
    const zetAs = (pos, maatV, randen, lijnen, max, gelijk, as) => {   // verplaatsen: kleven op begin, midden of eind, of gelijke tussenruimte; dan binnen het blad
      let k = vrij ? null : kleefBij(randen.map(o => pos + o), lijnen, drempel);
      // gelijke tussenruimte: wint als hij het dichtst bij is, en blijft dan staan zolang je binnen de drempel blijft
      // (ook als een randlijn vlakbij intussen dichterbij komt), zodat hij niet na een paar pixels wegspringt
      const vast = sleep.vast && sleep.vast[as];
      if (!vrij && vast != null && gelijk.some(([v]) => Math.abs(v - vast) < 0.01) && Math.abs(vast - pos) <= drempel) k = vast - pos;
      else { let gw = false;
        // binnen de kleefafstand gaat gelijke tussenruimte vóór een gewone randlijn (die kleeft alleen als hij er precies op ligt)
        if (!vrij) for (const [v] of gelijk){ const d = v - pos; if (Math.abs(d) <= drempel && (k == null || !gw && Math.abs(k) > 0.01 || Math.abs(d) < Math.abs(k) - 0.01)){ k = d; gw = true; } }
        sleep.vast = Object.assign(sleep.vast || {}, {[as]: gw ? rond(pos + k) : null}); }
      const v = k != null ? rond(pos + k) : stap(pos);
      return Math.max(0, Math.min(Math.max(0, max - maatV), v));
    };
    if (g === 'move'){
      const tx = Object.assign({}, b0, {x: b0.x + dx, y: b0.y + dy});
      b.x = zetAs(b0.x + dx, b0.w, [0, b0.w/2, b0.w], L.X, W, gelijkVoor(T, tx, 'x', tx.x), 'x');
      b.y = zetAs(b0.y + dy, b0.h, [0, b0.h/2, b0.h], L.Y, H, gelijkVoor(T, Object.assign({}, tx, {x: b.x}), 'y', tx.y), 'y');
    } else {
      const rand = (v, lijnen) => { const k = vrij ? null : kleefBij([v], lijnen, drempel); return k != null ? rond(v + k) : stap(v); };
      // dezelfde breedte of hoogte als een ander blok telt ook als kleefpunt
      const anderen = T.blokken.filter(q => q.id !== b.id), maten = (vast, richting, k) => anderen.map(q => [vast + richting * q[k], null]);
      let x1 = b0.x, x2 = b0.x + b0.w, y1 = b0.y, y2 = b0.y + b0.h;
      if (g.includes('e')) x2 = Math.min(W, Math.max(x1 + MINB, rand(x2 + dx, L.X.concat(maten(x1, 1, 'w')))));
      if (g.includes('w')) x1 = Math.max(0, Math.min(x2 - MINB, rand(x1 + dx, L.X.concat(maten(x2, -1, 'w')))));
      if (g.includes('s')) y2 = Math.min(H, Math.max(y1 + MINH, rand(y2 + dy, L.Y.concat(maten(y1, 1, 'h')))));
      if (g.includes('n')) y1 = Math.max(0, Math.min(y2 - MINH, rand(y1 + dy, L.Y.concat(maten(y2, -1, 'h')))));
      // hoek met Shift: verhouding houden (de tegenoverliggende hoek blijft staan), binnen het blad
      if (ev.shiftKey && g.length === 2 && b0.w > 0 && b0.h > 0){
        const r = b0.w / b0.h; let w = x2 - x1, h = y2 - y1;
        if (w / h > r) h = w / r; else w = h * r;   // de grootste beweging telt
        const maxW = g.includes('e') ? W - x1 : x2, maxH = g.includes('s') ? H - y1 : y2;
        if (w > maxW){ w = maxW; h = w / r; } if (h > maxH){ h = maxH; w = h * r; }
        if (w < MINB){ w = MINB; h = w / r; } if (h < MINH){ h = MINH; w = h * r; }
        if (g.includes('e')) x2 = x1 + w; else x1 = x2 - w;
        if (g.includes('s')) y2 = y1 + h; else y1 = y2 - h;
      }
      b.x = rond(x1); b.y = rond(y1); b.w = rond(x2 - x1); b.h = rond(y2 - y1);
    }
    naBlokWijziging(b, T, !vrij);
  }
  function naBlokWijziging(b, T, gidsen){
    const el = document.querySelector(`#pvPages .bb[data-b="${b.id}"]`);
    if (el){ el.style.left = b.x + 'mm'; el.style.top = b.y + 'mm'; el.style.width = b.w + 'mm'; el.style.height = b.h + 'mm'; }
    for (const [k, v] of [['bwX', b.x], ['bwY', b.y], ['bwW', b.w], ['bwH', b.h]]){ const f = document.getElementById(k); if (f && document.activeElement !== f) f.value = rond(v); }
    toonGidsen(b, T, gidsen);
  }
  // roze hulplijnen en maatlabels, in schermpixels over het blad (scherp op elke zoom)
  function toonGidsen(b, T, gidsen){
    const o = document.querySelector('#pvPages .bw-gids'); if (!o) return;
    const [W, H] = maat(T), f = PXMM*sc, h = [], E = 0.01;
    const lijn = (x1, y1, x2, y2, cls) => h.push(`<i class="${cls}" style="left:${Math.min(x1, x2)*f}px;top:${Math.min(y1, y2)*f}px;width:${Math.max(1, Math.abs(x2 - x1)*f)}px;height:${Math.max(1, Math.abs(y2 - y1)*f)}px"></i>`);
    if (gidsen){
      const L = lijnenVoor(T, b), gezien = new Set();
      for (const v of [b.x, b.x + b.w/2, b.x + b.w]) for (const [l, q] of L.X) if (Math.abs(l - v) < E){
        const y1 = q ? Math.min(q.y, b.y) : 0, y2 = q ? Math.max(q.y + q.h, b.y + b.h) : H, k = `x${rond(l)}:${y1}:${y2}`; if (gezien.has(k)) continue; gezien.add(k);
        lijn(l, y1, l, y2, 'gl gl-v'); }
      for (const v of [b.y, b.y + b.h/2, b.y + b.h]) for (const [l, q] of L.Y) if (Math.abs(l - v) < E){
        const x1 = q ? Math.min(q.x, b.x) : 0, x2 = q ? Math.max(q.x + q.w, b.x + b.w) : W, k = `y${rond(l)}:${x1}:${x2}`; if (gezien.has(k)) continue; gezien.add(k);
        lijn(x1, l, x2, l, 'gl gl-h'); }
    }
    // afstand tot het dichtstbijzijnde blok aan elke kant (dat ernaast ligt), anders tot de rand van het blad
    const naast = (a1, a2, c1, c2) => Math.min(a2, c2) - Math.max(a1, c1) > E;
    const andere = T.blokken.filter(q => q.id !== b.id);
    const kant = (gap, x1, y1, x2, y2) => { if (gap < 0.05) return;
      lijn(x1, y1, x2, y2, 'gm ' + (y1 === y2 ? 'gm-h' : 'gm-v'));
      h.push(`<span class="gm-lbl" style="left:${(x1 + x2)/2*f}px;top:${(y1 + y2)/2*f}px">${mm(rond(gap))} mm</span>`); };
    const cy = b.y + b.h/2, cx = b.x + b.w/2;
    let l = 0; for (const q of andere) if (naast(q.y, q.y + q.h, b.y, b.y + b.h) && q.x + q.w <= b.x + E) l = Math.max(l, q.x + q.w); kant(b.x - l, l, cy, b.x, cy);
    let r = W; for (const q of andere) if (naast(q.y, q.y + q.h, b.y, b.y + b.h) && q.x >= b.x + b.w - E) r = Math.min(r, q.x); kant(r - b.x - b.w, b.x + b.w, cy, r, cy);
    let t = 0; for (const q of andere) if (naast(q.x, q.x + q.w, b.x, b.x + b.w) && q.y + q.h <= b.y + E) t = Math.max(t, q.y + q.h); kant(b.y - t, cx, t, cx, b.y);
    let u = H; for (const q of andere) if (naast(q.x, q.x + q.w, b.x, b.x + b.w) && q.y >= b.y + b.h - E) u = Math.min(u, q.y); kant(u - b.y - b.h, cx, b.y + b.h, cx, u);
    if (gidsen){
      // gelijke tussenruimte: twee maatlabels "= 12 mm"
      for (const as of ['x', 'y']) for (const [v, info] of gelijkVoor(T, b, as, as === 'x' ? b.x : b.y)) if (Math.abs(v - (as === 'x' ? b.x : b.y)) < E){
        for (const [a1, a2] of info.paren){
          if (as === 'x') lijn(a1, info.dwars, a2, info.dwars, 'gm gm-h gm-gelijk'); else lijn(info.dwars, a1, info.dwars, a2, 'gm gm-v gm-gelijk');
          const mx = as === 'x' ? (a1 + a2)/2 : info.dwars, my = as === 'x' ? info.dwars : (a1 + a2)/2;
          h.push(`<span class="gm-lbl gm-gelijk" style="left:${mx*f}px;top:${my*f}px">= ${mm(rond(info.gap))} mm</span>`);
        }
        break;
      }
      // dezelfde breedte of hoogte als een ander blok: dat blok licht op
      for (const q of andere){ const bz = Math.abs(q.w - b.w) < E, hz = Math.abs(q.h - b.h) < E; if (!bz && !hz) continue;
        h.push(`<i class="gz" title="${bz ? 'zelfde breedte' : ''}${bz && hz ? ' en ' : ''}${hz ? 'zelfde hoogte' : ''}" style="left:${q.x*f}px;top:${q.y*f}px;width:${q.w*f}px;height:${q.h*f}px"></i>`); }
    }
    o.innerHTML = h.join(''); o.hidden = false;
  }
  const verbergGidsen = () => { const o = document.querySelector('#pvPages .bw-gids'); if (o){ o.innerHTML = ''; o.hidden = true; } };
  // pijltjestoetsen: 1 mm, Shift = 10 mm, Alt = 0,1 mm; een reeks tikken vlak na elkaar is één stap in Ongedaan maken
  let duw = null, duwT = null, duwM = 0;
  function duwBlok(dx, dy){
    const b = sel && blok(sel); if (!b) return false;
    const T = sjabloon(isCal()), [W, H] = maat(T), nu = Date.now();
    const vervolg = duw && duw.id === b.id && nu - duw.t < 1000 && undoStack[undoStack.length - 1] === duw.voor;
    const voor = vervolg ? null : snapshot();
    b.x = rond(Math.max(0, Math.min(Math.max(0, W - b.w), b.x + dx))); b.y = rond(Math.max(0, Math.min(Math.max(0, H - b.h), b.y + dy)));
    if (vervolg){ duw.t = nu; markDirty(); }
    else if (stapAls(voor)) duw = {id: b.id, voor, t: nu};
    naBlokWijziging(b, T, false);
    // meten pas als de toetsen even stilstaan (bij ingedrukt houden niet bij elke stap)
    cancelAnimationFrame(duwM); duwM = requestAnimationFrame(markeerScherm);
    clearTimeout(duwT); duwT = setTimeout(verbergGidsen, 1200);
    return true;
  }

  const NAMEN = {kaart: 'Plattegrond', mini: 'Overzichtskaartje', noord: 'Noordpijl', legenda: 'Legenda', tekst: 'Tekstvak', regel: 'Tekstregel', logo: 'Logo of afbeelding', tabel: 'Tabel gevaarlijke stoffen'};
  const BRONNEN = {ongeval: 'Wat te doen bij een ongeval', brand: 'Wat te doen bij brand', ontruiming: 'Wat te doen bij ontruiming', brw: 'Informatie voor de brandweer', eigen: 'Eigen tekst (alleen dit vak)'};
  function paneel(){
    const el = $('#bwPaneel'); if (!el) return;
    if (pasInfo && pasInfo.id !== sel) pasInfo = null;
    const cal = isCal(), T = sjabloon(cal), b = sel && blok(sel);
    const kleurVeld = (id, v, lbl) => `<label class="bw-f"><span>${lbl}</span><input type="color" id="${id}" value="${esc(v)}"></label>`;
    let h = `<div class="bw-sec"><h3>Blad ${cal ? '· brandweer' : '· ontruiming'}</h3>
      <label class="bw-f"><span>Begin met een indeling</span><select id="bwVoorbeeld"><option value="">Kies…</option>${Object.entries(VOORBEELDEN).filter(([, v]) => !!v.cal === cal || !v.cal).map(([k, v]) => `<option value="${k}">${esc(v.naam)}</option>`).join('')}</select></label>
      <div class="bw-rij"><div class="seg" id="bwStand"><button data-s="1" class="${T.staand ? 'on' : ''}">Staand</button><button data-s="0" class="${T.staand ? '' : 'on'}">Liggend</button></div></div>
      <div class="bw-rij">${kleurVeld('bwKleur', T.hoofdkleur, 'Hoofdkleur')}
      <label class="bw-f"><span>Lettertype</span><select id="bwFont">${Object.keys(FONTS).map(f => `<option ${f === T.lettertype ? 'selected' : ''}>${f}</option>`).join('')}</select></label></div>
      ${cal ? '' : `<label class="check bw-en"><input type="checkbox" id="bwEngels" ${engels() ? 'checked' : ''}> <span>Ook in het Engels<br><small class="muted">Titel, legenda, "You are here" en de standaardteksten (kort), voor wie geen Nederlands leest. Een zelf geschreven tekst vertaal je zelf (Instellingen).</small></span></label>`}
      <p class="muted">Groen is de kleur voor vluchten (NEN-ISO 7010), rood voor brand. Kies je een andere kleur, houd het dan goed leesbaar.</p>
      <label class="bw-f"><span>Blok toevoegen</span><select id="bwNieuw"><option value="">Kies…</option>${Object.entries(NAMEN).filter(([k]) => k !== 'tabel' || cal).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>`;
    if (b){
      h += `<div class="bw-sec"><h3>${esc(NAMEN[b.type] || b.type)}</h3><div class="bw-maat" id="bwPos" role="group" aria-label="Plek en maat in mm">${[['bwX', 'X', b.x, 'Afstand tot de linkerrand van het blad (mm)'], ['bwY', 'Y', b.y, 'Afstand tot de bovenrand van het blad (mm)'], ['bwW', 'B', b.w, 'Breedte (mm)'], ['bwH', 'H', b.h, 'Hoogte (mm)']].map(([id, l, v, t]) => `<label class="bw-f" title="${t}"><span>${l}</span><input type="number" id="${id}" step="0.5" min="0" value="${rond(v)}" aria-label="${t}"></label>`).join('')}</div>
        <p class="muted">In mm vanaf linksboven op het blad. Pijltjestoetsen: 1 mm verschuiven, met Shift 10 mm, met Alt 0,1 mm. Esc: blok loslaten.</p>`;
      // bovenaan, zodat je het meteen ziet
      if (MEETBAAR[b.type]){
        const pn = pastNietOveral(b, cal), info = pasInfo && pasInfo.id === b.id ? pasInfo : null;
        h += `<div class="bw-pas">${pn ? `<p class="bw-waarsch" role="alert"><b>Tekst past niet.</b> Wat niet in het vak past, valt weg op de afdruk.</p>` : ''}
          <button class="btn${pn ? ' primary' : ''}" id="bwPas" title="Maakt de letters stap voor stap 0,1 mm kleiner tot alles past (niet kleiner dan ${mm(MEETBAAR[b.type])} mm)">Automatisch passend</button>
          ${info ? `<p class="${info.fout ? 'bw-waarsch' : 'muted'}" id="bwPasInfo" role="status">${esc(info.tekst)}</p>` : ''}</div>`;
      }
      if (b.type === 'regel') h += `<label class="bw-f"><span>Tekst</span><input id="bwTekst" value="${esc(b.tekst || '')}"></label>
        <p class="muted">Vult zichzelf in: {deel} {locatie} {adres} {bedrijf} {revisie} {datum} (vandaag). Status van het plan: {vastgesteld} (alles in één: " · Vastgesteld op … door … · versie 3", of " · Concept"), of los {status} {versie} {vastgesteldop} {door}. Een concept krijgt schuin CONCEPT over het blad.</p>
        <div class="bw-rij"><label class="bw-f"><span>Grootte (mm)</span><input type="number" id="bwGrootte" min="1.5" max="40" step="0.1" value="${b.grootte || 6}"></label>
        <label class="bw-f"><span>Uitlijning</span><select id="bwUit">${['links', 'midden', 'rechts'].map(u => `<option ${u === (b.uitlijning || 'midden') ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
        <label class="check"><input type="checkbox" id="bwVet" ${b.vet ? 'checked' : ''}> Vet</label>
        <label class="check"><input type="checkbox" id="bwHoofd" ${b.hoofdletters ? 'checked' : ''}> HOOFDLETTERS</label>
        ${kleurVeld('bwTekstKleur', b.kleur || '#111111', 'Tekstkleur')}`;
      if (b.type === 'tekst') h += `<label class="bw-f"><span>Kop</span><textarea id="bwKop" rows="2">${esc(b.kop || '')}</textarea></label>
        <label class="check"><input type="checkbox" id="bwKopTonen" ${b.kopTonen !== false ? 'checked' : ''}> Kop tonen</label>
        <label class="bw-f"><span>Welke tekst</span><select id="bwBron">${Object.entries(BRONNEN).filter(([k]) => k !== 'brw' || cal || b.bron === 'brw').map(([k, v]) => `<option value="${k}" ${k === b.bron ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="bw-f"><span>${b.bron === 'eigen' ? 'Tekst' : 'Tekst (staat op álle plattegronden)'}</span><textarea id="bwInhoud" rows="9">${esc(tekstVan(b))}</textarea></label>
        <p class="muted">Begin een regel met - voor een opsommingsteken. Een lege regel geeft witruimte.</p>
        <div class="bw-rij"><label class="bw-f"><span>Tekst (mm)</span><input type="number" id="bwGrootte" min="2" max="12" step="0.05" value="${b.grootte || 4}"></label>
        <label class="bw-f"><span>Kop (mm)</span><input type="number" id="bwKopGrootte" min="2" max="20" step="0.1" value="${b.kopGrootte || 6.6}"></label>
        <label class="bw-f"><span>Kolommen</span><input type="number" id="bwKol" min="1" max="4" value="${b.kolommen || 1}"></label></div>
        ${kleurVeld('bwKopKleur', kleurVan(T, b.kopKleur || 'hoofd'), 'Kleur van de kop')}
        <label class="check"><input type="checkbox" id="bwLijn" ${b.rechts ? 'checked' : ''}> Lijn rechts</label>`;
      if (b.type === 'legenda') h += `<div class="bw-rij"><label class="bw-f"><span>Kolommen</span><input type="number" id="bwKol" min="1" max="8" value="${b.kolommen || 1}"></label>
        <label class="bw-f"><span>Grootte (mm)</span><input type="number" id="bwGrootte" min="2" max="8" step="0.1" value="${b.grootte || 3.5}"></label></div>
        <p class="muted">De legenda toont vanzelf alleen de symbolen die op het gebouwdeel staan.</p>`;
      if (b.type === 'tabel') h += `<label class="bw-f"><span>Grootte (mm)</span><input type="number" id="bwGrootte" min="2" max="6" step="0.1" value="${b.grootte || 3.2}"></label>`;
      if (b.type === 'logo') h += `<label class="btn"><input type="file" id="bwBeeld" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden>Afbeelding kiezen</label>`;
      if (b.type !== 'tekst') h += `<div class="bw-rij">${kleurVeld('bwAchter', kleurVan(T, b.achtergrond) || '#ffffff', 'Achtergrond')}<label class="check" style="align-self:end"><input type="checkbox" id="bwGeenAchter" ${b.achtergrond ? '' : 'checked'}> Geen</label></div>`;
      h += `<label class="check"><input type="checkbox" id="bwRand" ${b.rand ? 'checked' : ''}> Rand eromheen</label>
        <div class="bw-rij"><button class="btn" id="bwVoor">Naar voren</button><button class="btn" id="bwAchterNaar">Naar achteren</button></div>
        <div class="bw-rij"><button class="btn" id="bwDup">Dupliceren</button><button class="btn danger" id="bwWeg">Verwijderen</button></div></div>`;
    } else h += `<div class="bw-sec"><p class="muted" style="margin:0">Klik een blok op het blad om het aan te passen. Sleep om te verplaatsen, sleep een hoek of zijkant voor de maat. Blokken kleven aan de randen van het blad, de marge (8 mm), het midden en andere blokken; roze lijnen en maten in mm laten zien waaraan, ook bij gelijke tussenruimte ("= 12 mm") en dezelfde maat als een ander blok (Alt = niet kleven en op 0,1 mm; Shift = op 0,1 mm, maar een hoek met Shift houdt de verhouding). Pijltjestoetsen schuiven 1 mm, met Shift 10 mm, met Alt 0,1 mm. Een blok blijft altijd op het blad.</p></div>`;
    // het veld waarin je net iets veranderde (Enter) houdt de focus, ook al is het paneel opnieuw opgebouwd
    const a = document.activeElement, fid = a && a.id && el.contains(a) && /^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName) ? a.id : null;
    el.innerHTML = h; bindPaneel(T, b);
    if (fid){ const f = document.getElementById(fid); if (f){ f.focus({preventScroll: true}); if (f.select && f.type === 'number') f.select(); } }
  }
  function bindPaneel(T, b){
    const on = (id, ev, fn) => { const x = document.getElementById(id); if (x) x[ev] = fn; };
    const wijzig = (fn, opnieuw = true) => { const voor = snapshot(); fn(); stapAls(voor); if (opnieuw) teken(); else { const h = huidig(); if (h){ const el = document.querySelector('.bw-in'); if (el){ el.innerHTML = bladHTML(h[0], h[1], isCal(), sel); teken(); } } } };
    on('bwVoorbeeld', 'onchange', e => { const k = e.target.value; if (!k) return; wijzig(() => { const cal = isCal(), oud = sjabloon(cal), n = nieuwSjabloon(k, cal); n.hoofdkleur = oud.hoofdkleur; n.lettertype = oud.lettertype; DATA.settings.blad[cal ? 'cal' : 'ontr'] = n; sel = null; }); melding('Nieuwe indeling. Ongedaan maken kan met Ctrl+Z.'); });
    document.querySelectorAll('#bwStand button').forEach(x => x.onclick = () => wijzig(() => {
      const st = x.dataset.s === '1'; if (st === T.staand) return;
      // blokken meeschalen naar de nieuwe verhouding
      const [W, H] = maat(T); T.staand = st; const [W2, H2] = maat(T), fx = W2/W, fy = H2/H;
      for (const q of T.blokken){ q.x = Math.round(q.x*fx); q.w = Math.round(q.w*fx); q.y = Math.round(q.y*fy); q.h = Math.round(q.h*fy); } }));
    on('bwKleur', 'onchange', e => wijzig(() => { T.hoofdkleur = e.target.value; }));
    on('bwFont', 'onchange', e => wijzig(() => { T.lettertype = e.target.value; }));
    on('bwEngels', 'onchange', e => wijzig(() => { if (e.target.checked) DATA.settings.engels = true; else delete DATA.settings.engels; }));
    on('bwNieuw', 'onchange', e => { const t = e.target.value; if (!t) return; wijzig(() => {
      const [W, H] = maat(T), n = {id: uid('b'), type: t, x: Math.round(W/2 - 40), y: Math.round(H/2 - 20), w: 80, h: 40};
      if (t === 'tekst') Object.assign(n, {bron: 'eigen', kop: 'NIEUWE TEKST', eigen: 'Typ hier je tekst.', grootte: 4, kopGrootte: 6, kolommen: 1, kopTonen: true, h: 60});
      if (t === 'regel') Object.assign(n, {tekst: 'Nieuwe tekstregel', grootte: 6, vet: true, uitlijning: 'midden', h: 12});
      if (t === 'legenda') Object.assign(n, {kolommen: 2, grootte: 3.5});
      if (t === 'noord') Object.assign(n, {w: 20, h: 20});
      if (t === 'kaart') Object.assign(n, {w: 150, h: 110});
      T.blokken.push(n); sel = n.id; }); });
    if (!b) return;
    const num = (v, d) => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : d; };
    const [BW, BH] = maat(T), klem = (v, lo, hi) => rond(Math.max(lo, Math.min(hi, v)));
    on('bwX', 'onchange', e => wijzig(() => { b.x = klem(num(e.target.value, b.x), 0, Math.max(0, BW - b.w)); }));
    on('bwY', 'onchange', e => wijzig(() => { b.y = klem(num(e.target.value, b.y), 0, Math.max(0, BH - b.h)); }));
    on('bwW', 'onchange', e => wijzig(() => { b.w = klem(num(e.target.value, b.w), MINB, BW - b.x); }));
    on('bwH', 'onchange', e => wijzig(() => { b.h = klem(num(e.target.value, b.h), MINH, BH - b.y); }));
    on('bwPas', 'onclick', () => { let r = null; wijzig(() => { r = automatischPassend(T, b, isCal()); pasInfo = r; }); melding(r.tekst); });
    on('bwTekst', 'onchange', e => wijzig(() => { b.tekst = e.target.value; }));
    on('bwGrootte', 'onchange', e => wijzig(() => { b.grootte = num(e.target.value, b.grootte); }));
    on('bwKopGrootte', 'onchange', e => wijzig(() => { b.kopGrootte = num(e.target.value, b.kopGrootte); }));
    on('bwKol', 'onchange', e => wijzig(() => { b.kolommen = Math.max(1, Math.round(num(e.target.value, 1))); }));
    on('bwUit', 'onchange', e => wijzig(() => { b.uitlijning = e.target.value; }));
    on('bwVet', 'onchange', e => wijzig(() => { b.vet = e.target.checked; }));
    on('bwHoofd', 'onchange', e => wijzig(() => { b.hoofdletters = e.target.checked; }));
    on('bwTekstKleur', 'onchange', e => wijzig(() => { b.kleur = e.target.value; }));
    on('bwKop', 'onchange', e => wijzig(() => { b.kop = e.target.value; }));
    on('bwKopTonen', 'onchange', e => wijzig(() => { b.kopTonen = e.target.checked; }));
    on('bwBron', 'onchange', e => wijzig(() => { if (e.target.value === 'eigen' && b.bron !== 'eigen') b.eigen = tekstVan(b); b.bron = e.target.value; }));
    on('bwInhoud', 'onchange', e => wijzig(() => { if (b.bron === 'eigen') b.eigen = e.target.value; else if (b.bron === 'brw') DATA.settings.texts.brw = e.target.value; else DATA.settings.texts[b.bron] = e.target.value; }));
    on('bwKopKleur', 'onchange', e => wijzig(() => { b.kopKleur = e.target.value.toLowerCase() === T.hoofdkleur.toLowerCase() ? 'hoofd' : e.target.value; }));
    on('bwLijn', 'onchange', e => wijzig(() => { b.rechts = e.target.checked; }));
    on('bwAchter', 'onchange', e => wijzig(() => { b.achtergrond = e.target.value.toLowerCase() === T.hoofdkleur.toLowerCase() ? 'hoofd' : e.target.value; }));
    on('bwGeenAchter', 'onchange', e => wijzig(() => { if (e.target.checked) delete b.achtergrond; else b.achtergrond = 'hoofd'; }));
    on('bwRand', 'onchange', e => wijzig(() => { if (e.target.checked) b.rand = 'hoofd'; else delete b.rand; }));
    on('bwVoor', 'onclick', () => wijzig(() => { const l = T.blokken, i = l.indexOf(b); l.splice(i, 1); l.push(b); }));
    on('bwAchterNaar', 'onclick', () => wijzig(() => { const l = T.blokken, i = l.indexOf(b); l.splice(i, 1); l.unshift(b); }));
    on('bwDup', 'onclick', () => wijzig(() => { const n = Object.assign(clone(b), {id: uid('b'), x: b.x + 5, y: b.y + 5}); T.blokken.push(n); sel = n.id; }));
    on('bwWeg', 'onclick', () => wijzig(() => { T.blokken.splice(T.blokken.indexOf(b), 1); sel = null; }));
    on('bwBeeld', 'onchange', async e => { const f = e.target.files[0]; if (!f) return;
      const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
      let beeld = url;
      if (!/svg/.test(f.type)){ const im = new Image(); im.src = url; await im.decode(); const s = Math.min(1, 1200 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width*s); c.height = Math.round(im.height*s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); beeld = c.toDataURL('image/png'); }
      wijzig(() => { b.beeld = beeld; }); });
  }

  // eigen vraagvenster (de tekentafel gebruikt #dlgAsk, het bewaren #dlgBewaren); antwoord = sleutel van de knop, of null bij Esc
  function vraag(html, knoppen){
    let d = document.getElementById('dlgPast');
    if (!d){ d = document.createElement('dialog'); d.id = 'dlgPast'; d.style.maxWidth = 'min(520px,94vw)';
      d.innerHTML = '<div class="dlg-b" style="padding:18px 20px"><div id="pastTekst" class="bw-pasvraag"></div><div class="row" id="pastKnoppen" style="justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:14px"></div></div>';
      document.body.appendChild(d); }
    d.querySelector('#pastTekst').innerHTML = html;
    const k = d.querySelector('#pastKnoppen'); k.innerHTML = '';
    return new Promise(res => {
      knoppen.forEach(([sleutel, label, hoofd]) => { const x = document.createElement('button'); x.type = 'button'; x.className = 'btn' + (hoofd ? ' primary' : ''); x.textContent = label;
        x.onclick = () => { d.oncancel = null; d.close(); res(sleutel); }; k.appendChild(x); });
      d.oncancel = () => { d.oncancel = null; res(null); };
      if (d.open) d.close();
      d.showModal(); const h = k.querySelector('.primary'); if (h) h.focus();
    });
  }
  // een concept afdrukken: eerst vragen (het blad draagt dan de markering CONCEPT)
  async function conceptVraag(){
    if (!Revisie.markeren(DATA.settings)) return true;
    const v = Revisie.van(DATA.settings);
    const k = await vraag(`<p style="margin:0 0 10px;line-height:1.45"><b>Dit plan is nog Concept${v.versie ? ' v' + esc(v.versie) : ''} — toch afdrukken?</b></p>
      <p style="margin:0;line-height:1.45">Op elk blad staat dan schuin <b>CONCEPT</b>. Is het plan goedgekeurd, stel het dan eerst vast: dan verdwijnt de markering en staan datum, versie en "vastgesteld door" onderaan.</p>`,
      [['nee', 'Annuleren'], ['vast', 'Eerst vaststellen…'], ['toch', 'Toch afdrukken', true]]);
    if (k === 'vast' && typeof STATUS !== 'undefined') STATUS.venster();   // eslint-disable-line no-undef
    return k === 'toch';
  }
  // daarna de plancheck (plancheck.js): ontbreekt er iets of is het niet leesbaar, dan eerst dat laten zien
  const plancheck = async () => typeof PLANCHECK === 'undefined' || PLANCHECK.magAfdrukken();   // eslint-disable-line no-undef
  async function magAfdrukken(){
    if (!await conceptVraag()) return false;
    const cal = isCal(), fout = overloop(pagesFor(printSel), cal);
    if (!fout.length) return plancheck();
    const T = sjabloon(cal), oud = oudeStandaard(T);
    const k = await vraag(`<p style="margin:0 0 10px;line-height:1.45"><b>Niet alle tekst past op het blad.</b> Wat niet past, valt weg op de afdruk en in de PDF:</p>
      <ul style="margin:0 0 10px;padding-left:20px;line-height:1.5">${fout.map(f => `<li>${esc(f.naam)}</li>`).join('')}</ul>
      ${oud ? `<p style="margin:0 0 8px;line-height:1.45">Dit blad heeft nog de oude standaardindeling "${esc(VOORBEELDEN[oud].naam)}". In de nieuwe passen de standaardteksten wel. Je kleur en lettertype blijven; ongedaan maken kan met Ctrl+Z.</p>` : ''}
      <p style="margin:0;line-height:1.45">Kies <b>Indeling aanpassen</b> en dan <b>Automatisch passend</b>, of maak het vak groter.</p>`,
      [['toch', 'Toch afdrukken'], ['pas', 'Indeling aanpassen', !oud], ...(oud ? [['standaard', 'Standaardindeling opnieuw toepassen', true]] : [])]);
    if (k === 'pas'){ if (!B.bewerken) aanUit(true); sel = fout[0].b.id; teken(); }
    if (k === 'standaard'){
      const voor = snapshot(), n = nieuwSjabloon(oud, cal); n.hoofdkleur = T.hoofdkleur; n.lettertype = T.lettertype;
      DATA.settings.blad[cal ? 'cal' : 'ontr'] = n; sel = null; stapAls(voor); renderPrint();
      const nog = overloop(pagesFor(printSel), cal);
      melding(nog.length ? 'Standaardindeling toegepast, maar nog niet alle tekst past (rood omrand).' : 'Standaardindeling toegepast: alle tekst past. Bekijk het blad en druk dan af.');
    }
    return k === 'toch' && plancheck();
  }
  function aanUit(aan){
    B.bewerken = !!aan; document.getElementById('printView').classList.toggle('bw-aan', B.bewerken);
    $('#bwKnop').classList.toggle('on', B.bewerken); $('#bwKnop').textContent = B.bewerken ? 'Klaar met indeling' : 'Indeling aanpassen';
    sel = null; zoom = null; ofs = null; renderPrint();
  }
  // knop en paneel in het afdrukscherm
  (function init(){
    const top = document.querySelector('.pv-top'), go = $('#pvGo');
    go.insertAdjacentHTML('beforebegin', '<button class="btn" id="bwKnop">Indeling aanpassen</button>');
    $('#bwKnop').onclick = () => aanUit(!B.bewerken);
    const afdrukken = go.onclick;   // van de tekentafel: window.print()
    go.onclick = async ev => { if (await magAfdrukken()) afdrukken.call(go, ev); };
    document.addEventListener('keydown', ev => {
      if ($('#printView').hidden) return;
      // Esc in een vraagvenster sluit alleen dat venster, niet ook het afdrukscherm
      if (ev.key === 'Escape' && document.querySelector('dialog[open]')){ ev.stopImmediatePropagation(); return; }
      // Ctrl+P in het afdrukscherm gaat langs dezelfde controle als de knop
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || ev.key.toLowerCase() !== 'p' || document.querySelector('dialog[open]')) return;
      ev.preventDefault(); ev.stopImmediatePropagation(); go.click();
    }, true);
    // lettertypes die later binnenkomen veranderen de maat van de tekst: opnieuw meten
    try { document.fonts.addEventListener('loadingdone', () => { gemeten.clear(); keuzes.clear(); if (!$('#printView').hidden) markeerScherm(); }); } catch(e){}
    $('#printView').insertAdjacentHTML('beforeend', '<aside id="bwPaneel" class="bw-paneel"></aside>');
    // zoomen: percentage met menu, wiel, knijpen (touchpad en tablet), spatie+slepen en de middelste muisknop
    $('#pvCount').insertAdjacentHTML('afterend', '<button class="btn pv-zoom" id="pvZoom" type="button" title="Zoom: klik voor meer keuzes" aria-haspopup="menu">100%</button>');
    $('#pvZoom').onclick = () => { if (typeof NAV === 'undefined') return; if (NAV.menuOpen()){ NAV.sluitMenus(); return; } const r = $('#pvZoom').getBoundingClientRect();
      NAV.menu([['in', 'Inzoomen', 'Ctrl +'], ['uit', 'Uitzoomen', 'Ctrl −'], ['fit', 'Passend maken', 'Ctrl 0'], ['100', '100% (ware grootte)', 'Shift 0'], ['sel', 'Naar gekozen blok', 'Shift 2', !(B.bewerken && sel)],
        null, ['50', '50%'], ['200', '200%'], null, ...NAV.wielItems()], {x: r.left, y: r.bottom + 4}, zoomActie, 'Zoom afdrukblad'); };
    const box = $('#pvPages');
    const schuifMet = (dx, dy) => { const s0 = schuifStart(); if (s0) plaats(s0.w, s0.L - dx, s0.T - dy, true); };
    box.addEventListener('wheel', ev => {
      const nav = typeof NAV !== 'undefined';
      if (ev.ctrlKey || ev.metaKey){ ev.preventDefault(); zetZoom(sc * (nav ? NAV.zoomFactor(ev) : (ev.deltaY > 0 ? 1/1.15 : 1.15)), ev.clientX, ev.clientY); return; }
      if (B.bewerken && nav && !ev.shiftKey && NAV.isMuis(ev) && NAV.wielZoomt()){ ev.preventDefault(); zetZoom(sc * (ev.deltaY > 0 ? 1/1.15 : 1.15), ev.clientX, ev.clientY); return; }
      // schuiven (touchpad in twee richtingen; muiswiel in de lijst); Shift = opzij
      ev.preventDefault();
      const k = ev.deltaMode === 1 ? 33 : ev.deltaMode === 2 ? 600 : 1;
      let dx = ev.deltaX * k, dy = ev.deltaY * k; if (ev.shiftKey && !dx){ dx = dy; dy = 0; }
      schuifMet(dx, dy);
    }, {passive: false});
    let gz = null;
    box.addEventListener('gesturestart', ev => { ev.preventDefault(); gz = {z: sc, a: ankerBij(ev.clientX, ev.clientY)}; });
    box.addEventListener('gesturechange', ev => { ev.preventDefault(); if (gz) zetZoom(gz.z * ev.scale, ev.clientX, ev.clientY, gz.a); });
    box.addEventListener('gestureend', ev => { ev.preventDefault(); gz = null; });
    let ruimte = false, pan = null;
    const vingers = new Map(); let knijp = null;
    box.addEventListener('mousedown', ev => { if (ev.button === 1) ev.preventDefault(); });
    box.addEventListener('pointerdown', ev => {
      if (!bladen().length) return;
      if (ev.pointerType === 'touch'){
        vingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
        if (vingers.size === 2){   // tweede vinger: knijpen (een blok dat de eerste vinger pakte, blijft staan)
          ev.preventDefault(); ev.stopPropagation(); pan = null;
          // de eerste vinger pakte een blok: dat blok terug naar waar het was (wordt het knijpen, dan verschuift er niets)
          if (sleep){ const b = blok(sleep.id); if (b){ Object.assign(b, sleep.b0); const el = document.querySelector(`#pvPages .bb[data-b="${b.id}"]`);
            if (el){ el.style.left = b.x + 'mm'; el.style.top = b.y + 'mm'; el.style.width = b.w + 'mm'; el.style.height = b.h + 'mm'; } } }
          sleep = null;
          const [a, b] = [...vingers.values()], m = [(a[0] + b[0])/2, (a[1] + b[1])/2];
          knijp = {z: sc, d: Math.max(10, Math.hypot(a[0] - b[0], a[1] - b[1])), a: ankerBij(m[0], m[1])}; return; }
        if (vingers.size > 2) { ev.stopPropagation(); return; }
        if (B.bewerken && ev.target.closest('.bb')) return;   // een vinger op een blok: blok verslepen
      } else if (!(ev.button === 1 || (ruimte && ev.button === 0))) return;
      ev.preventDefault(); ev.stopPropagation();   // niet ook een blok pakken
      const s0 = schuifStart(); if (!s0) return;
      pan = Object.assign(s0, {x: ev.clientX, y: ev.clientY, id: ev.pointerId}); box.classList.add('pv-pannen');
      try { box.setPointerCapture(ev.pointerId); } catch(e){}
    }, true);
    box.addEventListener('pointermove', ev => {
      if (ev.pointerType === 'touch' && vingers.has(ev.pointerId)){ vingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
        if (knijp && vingers.size >= 2){ ev.stopPropagation(); const [a, b] = [...vingers.values()], m = [(a[0] + b[0])/2, (a[1] + b[1])/2];
          zetZoom(knijp.z * Math.hypot(a[0] - b[0], a[1] - b[1]) / knijp.d, m[0], m[1], knijp.a); return; } }
      if (!pan || ev.pointerId !== pan.id) return; plaats(pan.w, pan.L + (ev.clientX - pan.x), pan.T + (ev.clientY - pan.y), true);
    }, true);
    const panKlaar = ev => {
      if (ev.pointerType === 'touch'){ vingers.delete(ev.pointerId); if (vingers.size < 2) knijp = null; }
      if (pan && ev.pointerId === pan.id){ pan = null; box.classList.remove('pv-pannen'); }
    };
    box.addEventListener('pointerup', panKlaar, true); box.addEventListener('pointercancel', panKlaar, true);
    const ruimteUit = () => { ruimte = false; box.classList.remove('pv-ruimte'); };
    document.addEventListener('keyup', ev => { if (ev.key === ' ') ruimteUit(); });
    window.addEventListener('blur', ruimteUit);
    // bij openen van het afdrukscherm: passend
    if (typeof openPrint === 'function'){ const open = openPrint; openPrint = function(){ zoom = null; ofs = null; return open.apply(this, arguments); }; }
    // spatie alleen voor schuiven als er geen knop of veld de focus heeft (anders drukt spatie die knop gewoon in)
    const knopFocus = () => typeof NAV !== 'undefined' ? NAV.knopFocus() : !!(document.activeElement && document.activeElement !== document.body && document.activeElement.closest('button,a[href],summary,select,input,textarea,[role=button]'));
    document.addEventListener('keydown', ev => {
      if ($('#printView').hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.querySelector('dialog[open]')) return;
      const ctrl = ev.ctrlKey || ev.metaKey, k = ev.key, c = ev.code, stop = () => { ev.preventDefault(); ev.stopImmediatePropagation(); if (typeof NAV !== 'undefined') NAV.sluitMenus(); };
      if (k === ' ' && !ctrl){ if (knopFocus() || (typeof NAV !== 'undefined' && NAV.menuOpen())) return; ev.preventDefault(); ruimte = true; box.classList.add('pv-ruimte'); return; }
      if (ctrl && !ev.altKey && (k === '+' || k === '=' || c === 'NumpadAdd')){ stop(); zoomActie('in'); return; }
      if (ctrl && !ev.altKey && (k === '-' || k === '_' || c === 'NumpadSubtract')){ stop(); zoomActie('uit'); return; }
      if (ctrl && !ev.altKey && (k === '0' || c === 'Digit0' || c === 'Numpad0')){ stop(); zoomPassend(); return; }
      if (!ctrl && !ev.altKey && ev.shiftKey && c === 'Digit0'){ stop(); zetZoom(1); return; }
      if (!ctrl && !ev.altKey && ev.shiftKey && c === 'Digit1'){ stop(); zoomPassend(); return; }
      if (!ctrl && !ev.altKey && ev.shiftKey && c === 'Digit2'){ stop(); zoomBlok(); return; }
      if (B.bewerken && !ctrl && !(ev.altKey && ev.shiftKey) && /^Arrow(Left|Right|Up|Down)$/.test(k) && sel){
        const d = ev.altKey ? 0.1 : ev.shiftKey ? 10 : 1, ddx = {ArrowLeft: -d, ArrowRight: d}[k] || 0, ddy = {ArrowUp: -d, ArrowDown: d}[k] || 0;
        if (duwBlok(ddx, ddy)) stop(); return; }
      // Alt+pijltje zonder gekozen blok: niets doen, maar ook niet de browser terug of vooruit laten gaan (weg van het blad)
      if (B.bewerken && !ctrl && ev.altKey && /^Arrow(Left|Right|Up|Down)$/.test(k)){ ev.preventDefault(); return; }
    }, true);
    $('#pvBack').addEventListener('click', () => { if (B.bewerken) aanUit(false); });
    document.addEventListener('keydown', ev => {
      if ($('#printView').hidden || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.querySelector('dialog[open]')) return;
      // Ongedaan maken / opnieuw voor de indeling, ook in het gewone afdrukscherm (de tekentafel luistert niet zolang het afdrukscherm open is)
      const ctrl = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
      if (ctrl && (k === 'z' || k === 'y')){
        ev.preventDefault(); ev.stopImmediatePropagation();
        const terug = k === 'z' && !ev.shiftKey, stapel = terug ? undoStack : redoStack;
        if (!stapel.length){ melding(terug ? 'Er is niets meer ongedaan te maken in de indeling.' : 'Er is niets opnieuw te doen in de indeling.'); return; }
        // daaronder ligt tekenwerk: dat blijft staan, en we zeggen hoe je het wel ongedaan maakt
        if (!INDELING.has(stapel[stapel.length - 1])){ melding(terug ? 'Ctrl+Z werkt hier op de indeling (die is niet meer gewijzigd). Tekening ongedaan maken: sluit eerst het afdrukvoorbeeld.' : 'Ctrl+Y werkt hier op de indeling. Tekening opnieuw doen: sluit eerst het afdrukvoorbeeld.', 6000); return; }
        if (terug){ undo(); merk(redoStack[redoStack.length - 1]); } else { redo(); merk(undoStack[undoStack.length - 1]); }
        if (sel && !blok(sel)) sel = null;
        if (B.bewerken) teken(); else renderPrint();
        return;
      }
      if (!B.bewerken || !sel) return;
      const b = blok(sel); if (!b) return;
      const st = ev.shiftKey ? 10 : 1, d = {ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st]}[ev.key];
      if (d){ ev.preventDefault(); ev.stopImmediatePropagation(); pushUndo(); b.x += d[0]; b.y += d[1]; markDirty(); teken(); }
      else if (ev.key === 'Delete' || ev.key === 'Backspace'){ ev.preventDefault(); ev.stopImmediatePropagation(); pushUndo(); const T = sjabloon(isCal()); T.blokken.splice(T.blokken.indexOf(b), 1); sel = null; markDirty(); teken(); }
      else if (ev.key === 'Escape'){ ev.preventDefault(); ev.stopImmediatePropagation(); sel = null; teken(); }   // eerst het blok loslaten; nog een Esc sluit het afdrukscherm
    }, true);
    void top;
  })();
  /* Het blad (DATA.settings.blad.ontr / .cal) wordt pas gemaakt als je het afdrukscherm voor het eerst opent; dat is geen stap in
     Ongedaan maken. Oudere stappen kennen het blad dus niet. Ongedaan maken van zo'n oude tekenstap mag het blad (en je indeling)
     niet weghalen: wat de oude stap niet kent, blijft staan. */
  if (typeof restore === 'function'){ const r0 = restore; restore = function(str){   // eslint-disable-line no-global-assign
    const oud = DATA.settings && DATA.settings.blad; const uit = r0.apply(this, arguments);
    if (oud){ const nu = DATA.settings.blad = DATA.settings.blad || {}; for (const k of Object.keys(oud)) if (!(k in nu)) nu[k] = oud[k]; }
    return uit; }; }
  B.legendaVastleggen = legendaVastleggen; B.legendaVastgelegd = legendaVastgelegd;
  B.sjabloon = sjabloon; B.bladHTML = bladHTML; B.overloop = overloop; B.tekstOpPapier = tekstOpPapier; B.MIN_LEES = MIN_LEES;
  B.merkStap = () => { if (undoStack.length) merk(undoStack[undoStack.length - 1]); };   // plancheck: deze tekenstap mag ook in het afdrukscherm ongedaan   // plancheck.js: tekst die niet past
  // Ctrl+Z op de tekentafel raakte de indeling van het blad: laat dat zien in plaats van het stil terug te draaien op de achtergrond
  B.toonIndeling = (tekst) => { if ($('#printView').hidden) openPrint('part'); if (!B.bewerken) aanUit(true); melding(tekst, 7000); };
  B.zoom = {zet: zetZoom, actie: zoomActie, get schaal(){ return sc; }, get vast(){ return zoom; }};
  // welke blokken passen niet (namen), voor alle bladen van de ontruimings- of brandweerversie; ook handig om te testen
  B.pastNiet = cal => overloop(alleBladen(!!cal), !!cal).map(f => f.naam);
  B.nieuwSjabloon = nieuwSjabloon; B.VOORBEELDEN = VOORBEELDEN;
  return B;
})();
