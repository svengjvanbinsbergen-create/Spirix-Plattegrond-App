#!/usr/bin/env node
/* Spirix Plattegrond · test voor de plancheck (NEN-ISO 23601: compleet en leesbaar) en het tweetalige blad (NL/EN).
   Gebruik:  node tests/plancheck.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const fs = require('fs');

const MAP = path.resolve(__dirname, '..');
let fouten = 0, goed = 0;
function ok(cond, naam, extra){ if (cond){ goed++; console.log('  ok   ' + naam); } else { fouten++; console.log('  FOUT ' + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); } }

function vrijePoort(){ return new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }
async function startServer(){
  if (process.env.BASIS) return { basis: process.env.BASIS.replace(/\/$/, ''), stop(){} };
  const poort = await vrijePoort();
  const pr = spawn('python3', ['-m', 'http.server', String(poort), '--bind', '127.0.0.1'], { cwd: MAP, stdio: 'ignore' });
  for (let i = 0; i < 50; i++){ try { await new Promise((res, rej) => net.connect(poort, '127.0.0.1').on('connect', function(){ this.end(); res(); }).on('error', rej)); break; } catch(e){ await new Promise(r => setTimeout(r, 100)); } }
  return { basis: `http://127.0.0.1:${poort}`, stop(){ pr.kill(); } };
}

async function zaai(ctx, basis){
  const pg = await ctx.newPage(); await pg.goto(basis + '/index.html');
  await pg.evaluate(async () => {
    localStorage.setItem('opg-bekijken', '0'); localStorage.setItem('opg-help-gezien', '1');
    const muren = d => { d.walls = { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 1500, y: 100 }, { id: 'c', x: 1500, y: 900 }, { id: 'd', x: 100, y: 900 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] }; };
    // leeg: alleen een ophanglocatie
    const d1 = nieuwDeel({ id: 'dl', name: 'Hal', w: 1600, h: 1000, ulAlpha: false }); muren(d1); d1.rev = '';
    d1.locations = [{ id: 'o1', name: 'Kantine', x: 400, y: 500, rot: 0, lab: 'onder' }];
    const a = leegProjectData('Leeg BV', 'Weg 1'); a.parts = [d1];
    await Opslag.bewaar({ id: 'leeg', schema: 2, naam: 'Leeg BV', adres: '', gemaakt: new Date().toISOString(), data: a });
    // compleet en vastgesteld
    const d2 = nieuwDeel({ id: 'dk', name: 'Hal', w: 1600, h: 1000, ulAlpha: false, rev: '01-12-2026' }); muren(d2);
    d2.locations = [{ id: 'o2', name: 'Kantine', x: 400, y: 500, rot: 0, lab: 'onder' }];
    d2.symbols = [{ id: 'y1', t: 'nooduitgang', x: 1500, y: 500, dir: 0 }, { id: 'y2', t: 'brandblusser', x: 700, y: 300 }, { id: 'y3', t: 'brandmelder', x: 760, y: 300 }, { id: 'y4', t: 'verzamelplaats', x: 1560, y: 950 }];
    d2.routes = [{ id: 'r1', pts: [[420, 500], [1480, 500]] }];
    const b = leegProjectData('Compleet BV', 'Weg 2'); b.parts = [d2]; Revisie.kies(b, { vast: true, datum: '2026-12-01', versie: 1, door: 'QHSE' });
    // concept met 19 soorten symbolen: de legenda past zich aan; bij Vaststellen gaat dat de indeling in
    const d3 = nieuwDeel({ id: 'dv', name: 'Hal', w: 1600, h: 1000, ulAlpha: false, rev: '01-12-2026' }); muren(d3);
    d3.locations = [{ id: 'o3', name: 'Kantine', x: 400, y: 500, rot: 0, lab: 'onder' }];
    d3.symbols = ['nooduitgang', 'uitgang', 'verzamelplaats', 'noodontgrendeling', 'brandblusser', 'co2', 'slanghaspel', 'blusdeken', 'brandmelder', 'ehbo', 'aed', 'oogdouche', 'douche', 'brancard', 'afsluiter_gas', 'afsluiter_water', 'elektra', 'bhv_knop'].map((t, i) => ({ id: 'v' + i, t, x: 200 + i * 60, y: 300 }));
    d3.routes = [{ id: 'rv', pts: [[420, 500], [220, 320]] }];
    const d4 = nieuwDeel({ id: 'dw', name: 'Kantoor', w: 1600, h: 1000, ulAlpha: false, rev: '01-12-2026' }); muren(d4);
    d4.locations = [{ id: 'o4', name: 'Gang', x: 400, y: 500, rot: 0, lab: 'onder' }]; d4.symbols = [{ id: 'w1', t: 'nooduitgang', x: 1500, y: 500 }]; d4.routes = [{ id: 'rw', pts: [[420, 500], [1480, 500]] }];
    const c3 = leegProjectData('Veel BV', 'Weg 3'); c3.parts = [d3, d4]; c3.settings.engels = true;
    await Opslag.bewaar({ id: 'veel', schema: 2, naam: 'Veel BV', adres: '', gemaakt: new Date().toISOString(), data: c3 });
    // vastgesteld op het startscherm (daar wordt de legenda niet gemeten): de legenda blijft passend, de vingerafdruk van de vaststelling blijft
    const c4 = JSON.parse(JSON.stringify(c3)); Revisie.kies(c4, { vast: true, datum: '2026-12-01', versie: 1, door: 'QHSE' });
    await Opslag.bewaar({ id: 'veelstart', schema: 2, naam: 'Veel BV', adres: '', gemaakt: new Date().toISOString(), data: c4 });
    await Opslag.bewaar({ id: 'compleet', schema: 2, naam: 'Compleet BV', adres: '', gemaakt: new Date().toISOString(), data: b });
  });
  await pg.close();
}
async function open(ctx, basis, id, fouten){
  const pg = await ctx.newPage(); pg.on('pageerror', e => fouten.push(id + ': ' + e));
  await pg.goto(basis + '/bewerken.html?p=' + id);
  await pg.waitForFunction(() => typeof PLANCHECK !== 'undefined' && !document.getElementById('laden'));
  await pg.evaluate(() => { window.print = () => { window._geprint = (window._geprint || 0) + 1; }; if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap'); await pg.waitForTimeout(150);
  return pg;
}

(async () => {
  const srv = await startServer(), shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch(), pfout = [];
  try {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    await zaai(ctx, srv.basis);
    console.log('== plancheck: een plan met alleen een ophanglocatie');
    let e = await open(ctx, srv.basis, 'leeg', pfout);
    const knop = () => e.evaluate(() => { const b = document.getElementById('pcKnop'); return b && !b.hidden ? b.textContent.replace(/\s+/g, ' ').trim() : null; });
    let k = await knop(); ok(/^Plancheck \d+$/.test(k), 'knop "Plancheck" met het aantal punten in het afdrukscherm', k);
    const tekst = await e.evaluate(() => PLANCHECK.punten().map(x => x.ernst + ': ' + x.tekst));
    for (const [re, naam] of [[/^fout: Hal: geen nooduitgang/, 'nooduitgang ontbreekt (fout)'], [/^fout: Hal: geen vluchtroute/, 'vluchtroute ontbreekt (fout)'], [/geen blusmiddel \(brandblusser, CO2-blusser, slanghaspel of blusdeken\)/, 'blusmiddel (alle soorten)'], [/geen handmelder/, 'handmelder'], [/verzamelplaats/, 'verzamelplaats'], [/revisiedatum/, 'revisiedatum']])
      ok(tekst.some(t => re.test(t)), 'plancheck meldt: ' + naam, tekst);
    await e.click('#pvGo'); await e.waitForTimeout(150);
    ok(await e.evaluate(() => document.getElementById('dlgPast').open), 'een concept: eerst de conceptvraag');
    await e.click('#pastKnoppen button:has-text("Toch afdrukken")'); await e.waitForTimeout(150);
    let d = await e.evaluate(() => { const d = document.getElementById('dlgPlancheck'); return d && d.open ? d.innerText : ''; });
    ok(/Toch afdrukken/.test(d) && /ontbreken/.test(d) && !(await e.evaluate(() => window._geprint)), 'daarna de plancheck, nog niet afgedrukt');
    if (shots) await e.screenshot({ path: path.join(shots, 'plancheck-venster-1440x900.png') });
    // Laat zien: terug naar de tekentafel, ophanglocatie gekozen
    await e.click('#dlgPlancheck [data-pc]'); await e.waitForTimeout(200);
    ok(await e.evaluate(() => document.getElementById('printView').hidden), '"Laat zien" gaat terug naar de tekentafel');
    // de vluchtroute die niet bij de ophanglocatie begint
    await e.evaluate(() => { const p = P(); p.symbols.push({ id: 'u1', t: 'nooduitgang', x: 1500, y: 500, dir: 0 }); p.routes.push({ id: 'r9', pts: [[1200, 300], [1480, 500]] }); markDirty(); });
    await e.evaluate(() => openPrint('part')); await e.waitForTimeout(150);
    let pnt = await e.evaluate(() => PLANCHECK.punten());
    const ver = pnt.find(x => x.loc === 'o1' && /dichtstbijzijnde vluchtroute ligt \d+ m/.test(x.tekst));
    ok(!!ver, 'ophanglocatie zonder route in de buurt: "dichtstbijzijnde vluchtroute ligt N m"', pnt.map(x => x.tekst));
    await e.evaluate(() => { P().routes.push({ id: 'r8', pts: [[300, 300], [350, 300]] }); markDirty(); }); await e.evaluate(() => openPrint('part')); await e.waitForTimeout(150);
    pnt = await e.evaluate(() => PLANCHECK.punten());
    ok(pnt.some(x => /komt niet uit bij een \(nood\)uitgang/.test(x.tekst) && x.ids.includes('r8')), 'een route die nergens bij een uitgang uitkomt', pnt.map(x => x.tekst));
    // een route die bij de uitgang BEGINT, loopt de verkeerde kant op: fout, met "Richting omdraaien"
    await e.evaluate(() => { P().routes.push({ id: 'r7', pts: [[1480, 520], [900, 700]] }); markDirty(); }); await e.evaluate(() => openPrint('part')); await e.waitForTimeout(150);
    pnt = await e.evaluate(() => PLANCHECK.punten());
    const om = pnt.find(x => x.omdraaien);
    ok(om && om.ernst === 'fout' && /verkeerde kant op/.test(om.tekst) && om.ids.join() === 'r7' && !pnt.some(x => /komt niet uit/.test(x.tekst) && x.ids.includes('r7')), 'route die bij de uitgang begint: "loopt de verkeerde kant op" (fout)', pnt.map(x => x.tekst));
    await e.evaluate(() => { PLANCHECK.venster(false); }); await e.waitForTimeout(100);
    await e.click('#dlgPlancheck [data-pco]'); await e.waitForTimeout(150);
    let r7 = await e.evaluate(() => ({ pts: P().routes.find(r => r.id === 'r7').pts, open: document.getElementById('dlgPlancheck').open, om: PLANCHECK.punten().some(x => x.omdraaien) }));
    ok(r7.pts[0][0] === 900 && r7.pts.at(-1)[0] === 1480 && r7.open && !r7.om, '"Richting omdraaien": route omgedraaid, lijst bijgewerkt', r7);
    await e.evaluate(() => document.getElementById('dlgPlancheck').close());
    await e.evaluate(() => { document.activeElement.blur(); closePrint(); }); await e.keyboard.press('Control+z'); await e.waitForTimeout(150);
    ok(await e.evaluate(() => P().routes.find(r => r.id === 'r7').pts[0][0] === 1480), 'omdraaien is één stap in Ongedaan maken');
    await e.evaluate(() => { P().routes = P().routes.filter(r => r.id !== 'r7'); markDirty(); });
    // CO2-blusser en blusdeken tellen als blusmiddel
    await e.evaluate(() => { P().symbols.push({ id: 'c1', t: 'co2', x: 600, y: 300 }); markDirty(); }); await e.evaluate(() => openPrint('part')); await e.waitForTimeout(100);
    ok(!(await e.evaluate(() => PLANCHECK.punten().some(x => /blusmiddel/.test(x.tekst)))), 'een CO2-blusser telt als blusmiddel');
    await e.evaluate(() => { P().symbols = P().symbols.filter(s => s.id !== 'c1'); P().symbols.push({ id: 'c2', t: 'blusdeken', x: 600, y: 300 }); renderPrint(); });
    ok(!(await e.evaluate(() => PLANCHECK.punten().some(x => /blusmiddel/.test(x.tekst)))), 'een blusdeken telt als blusmiddel');
    // een gebouwdeel zonder ophanglocatie: fout (geen stil ✓), en "Laat zien" wisselt van tabblad, met waarschuwing
    await e.evaluate(() => { const d = nieuwDeel({ id: 'dz', name: 'Kelder', w: 1600, h: 1000, ulAlpha: false }); DATA.parts.push(d); renderTabs(); markDirty(); });
    await e.evaluate(() => openPrint('all')); await e.waitForTimeout(150);
    pnt = await e.evaluate(() => PLANCHECK.punten());
    const zl = pnt.findIndex(x => /^Kelder: geen ophanglocatie/.test(x.tekst));
    ok(zl >= 0 && pnt[zl].ernst === 'fout', 'gebouwdeel zonder "U bevindt zich hier": fout', pnt.map(x => x.ernst + ': ' + x.tekst));
    await e.evaluate(() => { PLANCHECK.venster(false); }); await e.waitForTimeout(100);
    await e.click(`#dlgPlancheck li:has-text("Kelder: geen ophanglocatie") [data-pc]`); await e.waitForTimeout(250);
    const wis = await e.evaluate(() => ({ cur, naam: P().name, tab: (document.querySelector('#tabs .tab.on') || {}).textContent, hint: document.getElementById('hint').innerText }));
    ok(wis.naam === 'Kelder' && /Kelder/.test(wis.tab) && /⚠/.test(wis.hint) && !/✓/.test(wis.hint), '"Laat zien" naar een ander gebouwdeel: tabblad mee, waarschuwing (⚠)', wis);
    await e.evaluate(() => { cur = 0; DATA.parts = DATA.parts.filter(p => p.id !== 'dz'); renderTabs(); render(); markDirty(); });
    // "Laat zien" zoomt niet verder dan 200%, zodat de omgeving in beeld blijft
    await e.evaluate(() => openPrint('part')); await e.waitForTimeout(150);
    await e.evaluate(() => { PLANCHECK.venster(false); }); await e.waitForTimeout(100);
    await e.click(`#dlgPlancheck li:has-text("vluchtroute komt") [data-pc]`); await e.waitForTimeout(250);
    const z = await e.evaluate(() => ({ z: NAV.zoomNu(), sel: sel.slice() }));
    ok(z.z <= 2.01 && z.sel.includes('r8'), '"Laat zien": selectie in beeld, hooguit 200%', z);
    // het routenet als geheel: route naar de verzamelplaats, een zijtak die aansluit, een zijtak die bij een tweede uitgang begint
    await e.evaluate(() => { const p = P(); p.symbols.push({ id: 'vz', t: 'verzamelplaats', x: 1560, y: 950 }, { id: 'u2', t: 'nooduitgang', x: 100, y: 500, dir: 180 });
      p.routes.push({ id: 'ra', pts: [[1500, 520], [1560, 930]] }, { id: 'rb', pts: [[800, 800], [1340, 400]] }, { id: 'rc', pts: [[140, 520], [1340, 400]] }); markDirty(); openPrint('part'); });
    await e.waitForTimeout(150); pnt = await e.evaluate(() => PLANCHECK.punten());
    ok(!pnt.some(x => x.ids && x.ids.some(i => ['ra', 'rb', 'rc', 'r9'].includes(i))), 'routenet: uitgang → verzamelplaats, aansluitende zijtak en zijtak vanaf een tweede uitgang zijn goed', pnt.map(x => x.tekst + ' ' + (x.ids || '')));
    ok(pnt.some(x => x.ids && x.ids.includes('r8')), 'een doodlopende route wordt nog steeds gemeld');
    // verkeerd om, ook als het verkeerde eind net een goede route raakt: begint bij de uitgang en komt uit op een andere route
    await e.evaluate(() => { P().routes.push({ id: 'rd', pts: [[1495, 505], [1205, 303]] }); renderPrint(); }); await e.waitForTimeout(100);
    pnt = await e.evaluate(() => PLANCHECK.punten());
    ok(pnt.some(x => x.omdraaien && x.ids.includes('rd')), 'route vanaf de uitgang die op een andere route uitkomt: verkeerd om', pnt.map(x => x.tekst + ' ' + (x.ids || '')));
    await e.evaluate(() => { P().routes = P().routes.filter(r => r.id !== 'rd'); });
    // een zijtak die 1–3 m van een uitgang begint en via een andere route naar diezelfde uitgang terugloopt: verkeerd om
    const rev = await e.evaluate(() => { const p = P(), m = p.scale || guessMpx(p), u = p.symbols.find(s => s.id === 'u1'), d = 2 / m;
      p.routes.push({ id: 're', pts: [[u.x - d, u.y + d * 0.2], [1205, 303]] }); renderPrint(); const pnt = PLANCHECK.punten(); p.routes = p.routes.filter(r => r.id !== 're'); return pnt.filter(x => x.ids && x.ids.includes('re')).map(x => x.omdraaien ? 'om' : 'los'); });
    ok(rev.join() === 'om', 'zijtak die 2 m van de uitgang begint en terug naar die uitgang loopt: verkeerd om', rev);
    await e.evaluate(() => { const p = P(); p.symbols = p.symbols.filter(s => !['vz', 'u2'].includes(s.id)); p.routes = p.routes.filter(r => !['ra', 'rb', 'rc'].includes(r.id)); markDirty(); });
    // Ctrl+Z in het afdrukscherm na "Richting omdraaien"
    await e.evaluate(() => { P().routes.push({ id: 'r6', pts: [[1480, 480], [1000, 200]] }); markDirty(); openPrint('part'); }); await e.waitForTimeout(150);
    await e.evaluate(() => { PLANCHECK.venster(false); }); await e.waitForTimeout(100);
    await e.click('#dlgPlancheck [data-pco]'); await e.waitForTimeout(150);
    await e.evaluate(() => document.getElementById('dlgPlancheck').close()); await e.keyboard.press('Control+z'); await e.waitForTimeout(150);
    ok(await e.evaluate(() => !document.getElementById('printView').hidden && P().routes.find(r => r.id === 'r6').pts[0][0] === 1480), 'Ctrl+Z in het afdrukscherm zet "Richting omdraaien" terug');
    await e.evaluate(() => { P().routes = P().routes.filter(r => r.id !== 'r6'); markDirty(); });
    await e.evaluate(() => openPrint('part')); await e.waitForTimeout(150);
    // leesbaarheid: kleine symbolen op A4
    await e.evaluate(() => { DATA.settings.iconSize = 30; }); await e.click('#pvPaper [data-p="A4"]'); await e.waitForTimeout(150);
    pnt = await e.evaluate(() => PLANCHECK.punten());
    const lees = pnt.find(x => x.maat);
    ok(lees && /symbolen komen \d+,\d mm groot op papier \(A4\)/.test(lees.tekst), 'leesbaarheid: symboolmaat in mm op papier, met advies', lees && lees.tekst);
    await e.click('#pvPaper [data-p="A3"]'); await e.evaluate(() => { DATA.settings.iconSize = 56; renderPrint(); }); await e.waitForTimeout(100);
    await e.close();

    console.log('== plancheck: een compleet plan');
    e = await open(ctx, srv.basis, 'compleet', pfout);
    k = await knop(); pnt = await e.evaluate(() => PLANCHECK.punten());
    ok(k === 'Plancheck ✓' && pnt.length === 0, 'compleet plan: Plancheck ✓, geen punten', { k, pnt: pnt.map(x => x.tekst) });
    ok(await e.evaluate(() => Revisie.van(DATA.settings).pas === 1), 'vaststellen legt vast dat het blad zich passend maakt (revisie.pas)');
    // tekst die niet past: geen ✓
    const ovl = await e.evaluate(async () => { const S = DATA.settings, oud = S.texts && S.texts.brand; S.texts = S.texts || {}; S.texts.brand = Array(80).fill('Een hele lange regel tekst die echt niet meer in het vak past.').join('\n'); renderPrint();
      await new Promise(r => setTimeout(r, 150));
      const r = { k: document.getElementById('pcKnop').textContent.trim(), p: PLANCHECK.punten().filter(x => /Niet alle tekst past/.test(x.tekst)).map(x => x.ernst) }; S.texts.brand = oud; renderPrint(); await new Promise(r => setTimeout(r, 150)); return r; });
    ok(ovl.p[0] === 'fout' && ovl.k !== 'Plancheck ✓', 'tekst die niet past: fout in de plancheck, geen ✓', ovl);
    ok(await e.evaluate(() => document.getElementById('pcKnop').textContent.trim()) === 'Plancheck ✓', 'tekst weer passend: weer ✓');
    await e.click('#pvGo'); await e.waitForTimeout(150);
    ok(await e.evaluate(() => window._geprint === 1 && !(document.getElementById('dlgPlancheck') || {}).open), 'compleet en vastgesteld: Afdrukken drukt meteen af');
    if (shots) await e.screenshot({ path: path.join(shots, 'plancheck-compleet-1440x900.png') });

    console.log('== tweetalig blad (NL/EN)');
    await e.click('#bwKnop'); await e.waitForTimeout(150);
    await e.check('#bwEngels'); await e.waitForTimeout(200);
    const blad = () => e.evaluate(() => document.querySelector('#pvPages .page').innerText.replace(/\s+/g, ' '));
    let t = await blad();
    ok(/EVACUATION PLAN/.test(t) && /Emergency exit/.test(t) && /Fire extinguisher/.test(t) && /Escape route/.test(t), 'titel en legenda ook in het Engels', t.slice(0, 300));
    ok(await e.evaluate(() => [...document.querySelectorAll('#pvPages .page svg text')].some(x => /You are here/.test(x.textContent))), '"U bevindt zich hier" met "You are here" op de kaart');
    ok(await e.evaluate(() => Revisie.van(DATA.settings).status === 'concept'), 'het blad verandert: een vastgesteld plan wordt concept');
    const ov = await e.evaluate(() => document.querySelectorAll('#pvPages .te-veel, #pvPages [data-overloop]').length);
    ok(!/Tekst past niet/.test(await e.evaluate(() => document.getElementById('pvPages').innerText)), 'tweetalig: alle tekst past nog');
    t = await blad();
    ok(/IN CASE OF AN ACCIDENT/.test(t) && /IN CASE OF FIRE/.test(t) && /IN CASE OF EVACUATION/.test(t) && /Call 112/.test(t) && /assembly point/.test(t), 'standaardteksten: Engelse kop en korte Engelse tekst', t.slice(0, 600));
    // in elke standaardindeling past het tweetalige blad, en de plancheck blijft ✓ (geen tekst die wegvalt)
    const ind = await e.evaluate(async () => { const out = {}, S = DATA.settings, oud = S.blad.ontr;
      for (const k of ['onder', 'links', 'liggend']){ S.blad.ontr = BLAD.nieuwSjabloon(k, false); renderPrint(); await new Promise(r => setTimeout(r, 150));
        out[k] = { over: BLAD.overloop(pagesFor(printSel), false).map(f => f.naam), knop: document.getElementById('pcKnop').textContent.trim(), pc: PLANCHECK.punten().map(x => x.tekst), en: (document.querySelector('#pvPages .page').innerText.match(/IN CASE OF/g) || []).length }; }
      S.blad.ontr = oud; renderPrint(); return out; });
    ok(Object.values(ind).every(x => !x.over.length && x.en === 3 && !x.pc.some(t => /tekst past/i.test(t))), 'tweetalig past in alle standaardindelingen (onder, links, liggend)', ind);
    // A4 en tweetalig: de instructietekst blijft boven het leesadvies, en de legenda past ook met alle soorten symbolen
    const a4 = await e.evaluate(async () => { const out = {}, S = DATA.settings, oud = S.blad.ontr, sy = P().symbols, pap = paper;
      P().symbols = sy.concat(['uitgang', 'noodontgrendeling', 'co2', 'slanghaspel', 'blusdeken', 'ehbo', 'aed', 'oogdouche', 'douche', 'brancard', 'afsluiter_gas', 'afsluiter_water', 'elektra', 'bhv_knop'].map((t, i) => ({ id: 'x' + i, t, x: 200 + i * 80, y: 200 })));
      for (const pp of ['A3', 'A4']){ document.querySelector(`#pvPaper [data-p="${pp}"]`).click();
        for (const k of ['onder', 'links', 'liggend']){ S.blad.ontr = BLAD.nieuwSjabloon(k, false); renderPrint(); await new Promise(r => setTimeout(r, 120));
          const pc = PLANCHECK.punten(); out[pp + '/' + k] = { over: pc.filter(x => /tekst past/i.test(x.tekst)).map(x => x.tekst), klein: pc.filter(x => /letters komen/.test(x.tekst)).map(x => x.tekst),
            mm: Math.min(...S.blad.ontr.blokken.filter(b => b.type === 'tekst').map(b => BLAD.tekstOpPapier(b, P(), P().locations[0]))) }; } }
      // een vak dat te klein gezet is: advies in de plancheck
      S.blad.ontr = BLAD.nieuwSjabloon('onder', false); S.blad.ontr.blokken.find(b => b.bron === 'ontruiming').grootte = 2.6; delete S.engels; renderPrint(); await new Promise(r => setTimeout(r, 120));
      out.advies = PLANCHECK.punten().filter(x => /letters komen/.test(x.tekst)).map(x => x.ernst + ': ' + x.tekst); S.engels = true;
      document.querySelector(`#pvPaper [data-p="${pap}"]`).click(); P().symbols = sy; S.blad.ontr = oud; renderPrint(); return out; });
    ok(Object.entries(a4).filter(([k]) => k !== 'advies').every(([, x]) => !x.over.length && !x.klein.length && x.mm >= 2), 'tweetalig met 19 soorten symbolen: alles past, ook op A4 letters ≥ 2 mm', a4);
    ok(a4.advies.length === 1 && /^let: Tekstvak "WAT TE DOEN BIJ ONTRUIMING": de letters komen 1,8 mm groot op papier \(A4\)/.test(a4.advies[0]), 'te kleine instructietekst: advies in de plancheck', a4.advies);
    // de legenda past zich alleen aan bij een concept of een plan dat met deze werkwijze is vastgesteld; een ouder vastgesteld plan drukt zoals het was
    const lg = await e.evaluate(async () => { const S = DATA.settings, oud = S.blad.ontr, sy = P().symbols, en = S.engels, r = S.revisie, out = {};
      P().symbols = sy.concat(['uitgang', 'noodontgrendeling', 'co2', 'slanghaspel', 'blusdeken', 'ehbo', 'aed', 'oogdouche', 'douche', 'brancard', 'afsluiter_gas', 'afsluiter_water', 'elektra', 'bhv_knop'].map((t, i) => ({ id: 'x' + i, t, x: 200 + i * 80, y: 200 })));
      S.blad.ontr = BLAD.nieuwSjabloon('onder', false); S.engels = true;
      const stijl = async () => { renderPrint(); await new Promise(r => setTimeout(r, 120)); return document.querySelector('#pvPages .page .bk-leg').getAttribute('style'); };
      S.revisie = Object.assign({}, r, { status: 'vastgesteld', pas: 1 }); out.nieuw = await stijl();
      S.revisie = Object.assign({}, r, { status: 'vastgesteld' }); delete S.revisie.pas; out.oud = await stijl();
      S.revisie = { status: 'concept' }; out.concept = await stijl();
      S.revisie = r; S.engels = en; P().symbols = sy; S.blad.ontr = oud; renderPrint(); return out; });
    ok(lg.oud === 'grid-template-columns:repeat(5,1fr);font-size:3.5mm' && lg.concept !== lg.oud && lg.nieuw === lg.concept, 'legenda passend: wel bij concept en nieuw vastgesteld, niet bij een ouder vastgesteld plan', lg);
    // een zelf geschreven tekst krijgt geen (verkeerde) vertaling
    const eig = await e.evaluate(async () => { const S = DATA.settings, oud = S.texts && S.texts.brand; S.texts = S.texts || {}; S.texts.brand = 'Eigen brandinstructie.'; renderPrint(); await new Promise(r => setTimeout(r, 100));
      const t = document.querySelector('#pvPages .page').innerText; S.texts.brand = oud; renderPrint(); return { fire: /IN CASE OF FIRE/.test(t), acc: /IN CASE OF AN ACCIDENT/.test(t) }; });
    ok(!eig.fire && eig.acc, 'zelf geschreven tekst: geen Engelse standaardtekst erbij', eig);
    // "You are here" past in het label op de kaart (op twee regels, binnen de achtergrond)
    const lab = await e.evaluate(() => { const tx = [...document.querySelectorAll('#pvPages .page svg text')].find(x => /You are here/.test(x.textContent)); if (!tx) return null;
      const g = tx.parentNode, r = g.querySelector('rect'), a = r.getBoundingClientRect(), out = [...g.querySelectorAll('text')].map(x => x.getBoundingClientRect());
      return out.every(b => b.left >= a.left - 0.5 && b.right <= a.right + 0.5 && b.top >= a.top - 0.5 && b.bottom <= a.bottom + 0.5); });
    ok(lab === true, '"You are here" valt binnen het label', lab);
    if (shots) await e.screenshot({ path: path.join(shots, 'blad-tweetalig-1440x900.png') });
    await e.evaluate(() => document.activeElement.blur()); await e.keyboard.press('Control+z'); await e.waitForTimeout(200); t = await blad();
    ok(!/EVACUATION PLAN/.test(t) && await e.evaluate(() => !DATA.settings.engels && Revisie.van(DATA.settings).status === 'vastgesteld'), 'Ctrl+Z: weer alleen Nederlands, weer Vastgesteld', { ov });
    await e.close();
    console.log('== vaststellen legt de passend gemaakte legenda per gebouwdeel vast');
    e = await open(ctx, srv.basis, 'veel', pfout);
    const leg = () => e.evaluate(async () => { openPrint('all'); await new Promise(r => setTimeout(r, 200)); const b = DATA.settings.blad.ontr.blokken.find(b => b.type === 'legenda');
      return { stijl: [...document.querySelectorAll('#pvPages .page .bk-leg')].map(x => x.getAttribute('style')), b: { kolommen: b.kolommen, grootte: b.grootte, vast: b.vast } }; });
    const voor = await leg();
    await e.evaluate(() => closePrint()); await e.click('#statusKnop'); await e.check('#dlgStatusEd input[value=vastgesteld]'); await e.fill('#seDoor', 'QHSE'); await e.click('#seKnop'); await e.waitForTimeout(200);
    const na = await leg(), st = await e.evaluate(() => Revisie.van(DATA.settings).status);
    ok(voor.stijl.length === 2 && voor.stijl[0] !== voor.stijl[1], 'concept: de legenda past zich per gebouwdeel aan (19 soorten vs. 1)', voor);
    ok(st === 'vastgesteld' && JSON.stringify(na.stijl) === JSON.stringify(voor.stijl) && na.b.kolommen === 5 && na.b.grootte === 3.5 && na.b.vast && na.b.vast.dv && !na.b.vast.dw,
      'Vaststellen: per gebouwdeel vastgelegd (alleen waar het afwijkt), elk blad precies zoals bekeken', { voor, na, st });
    ok(await e.evaluate(() => { const r = DATA.settings.revisie; return r.hash === Revisie.hash(DATA); }), 'de vastgelegde legenda zit in de vingerafdruk');
    await e.evaluate(() => { document.activeElement.blur(); closePrint(); }); await e.keyboard.press('Control+z'); await e.waitForTimeout(200);
    ok(await e.evaluate(() => { const b = DATA.settings.blad.ontr.blokken.find(b => b.type === 'legenda'); return !b.vast && Revisie.van(DATA.settings).status === 'concept'; }), 'Ctrl+Z: vastlegging en status samen terug');
    await e.close();
    e = await open(ctx, srv.basis, 'veelstart', pfout);
    const hVeel = await e.evaluate(async () => (await Opslag.lees('veelstart')).data.settings.revisie.hash);
    const vs = await e.evaluate(h0 => { const b = DATA.settings.blad.ontr.blokken.find(b => b.type === 'legenda'), r = DATA.settings.revisie; return { vast: b.vast, status: Revisie.van(DATA.settings).status, zelfde: r.hash === h0, aangevuld: Revisie.hash(DATA) !== h0 && Revisie._aangevuld.get(Revisie.hash(DATA)) === h0 }; }, hVeel);
    ok(vs.status === 'vastgesteld' && vs.zelfde && vs.aangevuld && !vs.vast, 'vastgesteld op het startscherm: legenda niet alsnog vastgelegd, vingerafdruk van de vaststelling ongewijzigd, blijft vastgesteld', vs);
    // schuiven, Ctrl+Z, bewaren: in de opslag nog steeds dezelfde vingerafdruk van de vaststelling, nog steeds vastgesteld
    await e.evaluate(() => { document.activeElement.blur(); closePrint(); pushUndo(); P().symbols[0].x += 30; markDirty(); render(); }); await e.waitForTimeout(150);
    await e.keyboard.press('Control+z'); await e.waitForTimeout(150); await e.evaluate(() => Bewaren.nu());
    const opg = await e.evaluate(async () => { const d = (await Opslag.lees('veelstart')).data; return Object.assign({}, d.settings.revisie, { klopt: Revisie.hash(d) === d.settings.revisie.hash }); });
    ok(opg.status === 'vastgesteld' && opg.hash === hVeel && opg.klopt, 'na schuiven, Ctrl+Z en bewaren: vingerafdruk van de vaststelling in de opslag ongewijzigd', opg);
    await e.close();
    e = await open(ctx, srv.basis, 'veelstart', pfout);
    ok(await e.evaluate(() => Revisie.van(DATA.settings).status === 'vastgesteld'), 'opnieuw geopend: nog steeds vastgesteld');
    await e.evaluate(() => { document.activeElement.blur(); closePrint(); pushUndo(); P().symbols[0].x += 30; markDirty(); render(); return Bewaren.nu(); });
    const opg2 = await e.evaluate(async () => (await Opslag.lees('veelstart')).data.settings.revisie);
    ok(opg2.status === 'concept' && opg2.versie === 2, 'een echte wijziging bewaard: concept, versie 2', opg2);
    await e.close();
    ok(pfout.length === 0, 'geen fouten in de pagina', pfout);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
