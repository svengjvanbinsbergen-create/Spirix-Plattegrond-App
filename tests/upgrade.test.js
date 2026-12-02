#!/usr/bin/env node
/* Spirix Plattegrond · test van de overgang van de vorige versie (A) naar deze (B), op dezelfde plek (zelfde origin,
   dus dezelfde opslag in de browser), zoals een gebruiker die na een update de app opnieuw opent.
   - A maakt en bewerkt projecten met zijn eigen code (de versie die nu live staat, standaard commit f9ffc3f).
   - B opent dezelfde opslag. Elk blad moet precies dezelfde tekstregels afdrukken als in A (voettekst, revisie, bedrijf).
   - Een plan met "vastgesteld door" wordt Vastgesteld (versie 1, datum = laatste revisiedatum, of zonder datum).
   - Een plan zonder "vastgesteld door" blijft afdrukken zoals in A: geen " · Concept", geen markering, geen vraag.
   - Alleen kijken (afdrukvoorbeeld, indeling aan en uit) verandert de status niet.
   Gebruik:  node tests/upgrade.test.js                      (A uit git: commit f9ffc3f)
             A_REF=<commit> node tests/upgrade.test.js
             A_MAP=/pad/naar/oude/app node tests/upgrade.test.js
             SHOTS=/pad/naar/map node tests/upgrade.test.js */
'use strict';
const { chromium } = require('playwright');
const { spawn, execSync } = require('child_process');
const path = require('path');
const net = require('net');
const fs = require('fs');
const os = require('os');

const MAP = path.resolve(__dirname, '..');
let fouten = 0, goed = 0;
function ok(cond, naam, extra){ if (cond){ goed++; console.log('  ok   ' + naam); } else { fouten++; console.log('  FOUT ' + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); } }
function vrijePoort(){ return new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }

// één map met a/ (de vorige versie) en b/ (deze versie), geserveerd vanaf één origin
async function opzetten(){
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-upgrade-'));
  if (process.env.A_MAP) fs.symlinkSync(path.resolve(process.env.A_MAP), path.join(root, 'a'));
  else { fs.mkdirSync(path.join(root, 'a')); execSync(`git archive ${process.env.A_REF || 'f9ffc3f'} | tar -x -C "${path.join(root, 'a')}"`, { cwd: MAP, stdio: ['ignore', 'ignore', 'inherit'], shell: '/bin/bash' }); }
  fs.symlinkSync(MAP, path.join(root, 'b'));
  const poort = await vrijePoort();
  const pr = spawn('python3', ['-m', 'http.server', String(poort), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 50; i++){ try { await new Promise((res, rej) => net.connect(poort, '127.0.0.1').on('connect', function(){ this.end(); res(); }).on('error', rej)); break; } catch(e){ await new Promise(r => setTimeout(r, 100)); } }
  return { basis: `http://127.0.0.1:${poort}`, stop(){ pr.kill(); fs.rmSync(root, { recursive: true, force: true }); } };
}

const IDS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'];
async function openEd(ctx, url, id, pfouten){
  const pg = await ctx.newPage(); pg.on('pageerror', e => pfouten.push(id + ': ' + e));
  await pg.goto(url + '/bewerken.html?p=' + id);
  await pg.waitForFunction(() => typeof DATA !== 'undefined' && !document.getElementById('laden'), null, { timeout: 15000 });
  await pg.evaluate(() => { window.print = () => { window.__afgedrukt = (window.__afgedrukt || 0) + 1; }; if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  await pg.waitForTimeout(150); return pg;
}
// alle tekstregels van elk blad (ontruiming per ophanglocatie, en de brandweerbladen)
async function bladen(pg){
  const uit = {};
  for (const wat of ['part', 'cal']){
    await pg.evaluate(w => openPrint(w), wat); await pg.waitForTimeout(250);
    uit[wat] = await pg.evaluate(() => [...document.querySelectorAll('#pvPages .page')].map(p => [...p.querySelectorAll('.bb-regel')].map(e => e.textContent).join(' | ')));
    await pg.evaluate(() => document.getElementById('pvBack').click()); await pg.waitForTimeout(100);
  }
  return uit;
}

(async () => {
  const srv = await opzetten();
  const A = srv.basis + '/a', B = srv.basis + '/b', shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch();
  const pfouten = [];
  try {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.route('**/*', r => r.continue());   // geen HTTP-cache tussen a/ en b/
    // ---------- A: projecten maken met de eigen functies van A ----------
    let pg = await ctx.newPage();
    await pg.goto(A + '/index.html');
    ok(await pg.evaluate(() => typeof Revisie === 'undefined'), 'A is de vorige versie (zonder status)');
    await pg.evaluate(async () => {
      localStorage.setItem('opg-bekijken', '0'); localStorage.setItem('opg-help-gezien', '1');
      const deel = (id, name, rev) => { const d = nieuwDeel({ id, name, w: 1600, h: 1000, ulAlpha: false, rev });
        d.walls = { nodes: [{ id: 'a', x: 200, y: 200 }, { id: 'b', x: 1400, y: 200 }, { id: 'c', x: 1400, y: 800 }, { id: 'd', x: 200, y: 800 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] };
        d.symbols = [{ id: 'y1', t: 'brandblusser', x: 400, y: 400 }, { id: 'y2', t: 'nooduitgang', x: 1380, y: 500 }];
        d.routes = [{ id: 'r1', pts: [[300, 500], [1350, 500]] }];
        d.locations = [{ id: 'o1', name: 'Kantine', x: 900, y: 600, rot: 0, lab: 'onder' }, { id: 'o2', name: 'Hal 2 ingang', x: 500, y: 700, rot: 0, lab: 'onder' }];
        return d; };
      const mk = (id, naam, bedrijf, adres, vast, parts) => { const data = leegProjectData(bedrijf, adres); data.parts = parts; data.settings.vastgesteld = vast;
        return Opslag.bewaar({ id, naam, adres, gemaakt: new Date().toISOString(), data }); };
      await mk('p1', 'Bakkerij De Vries', 'Bakkerij De Vries', 'Industrieweg 12, Sneek', 'QHSE-manager J. de Boer', [deel('d1', 'Begane grond', '01-10-2026'), deel('d2', 'Eerste verdieping', '15-10-2026')]);
      await mk('p2', 'Frico Leeuwarden', 'Frico Leeuwarden', 'Zuivelweg 2, Leeuwarden', '', [deel('d3', 'Hal', '05-11-2026')]);
      await mk('p3', 'Garage Hoekstra', 'Garage Hoekstra', 'Dorpsstraat 1', 'Directie', [deel('d4', 'Werkplaats', '')]);
      await mk('p4', 'Locatie Zuid (import)', 'Frico Leeuwarden', 'Zuidweg 9', 'Brandweer-adviseur', [deel('d5', 'Magazijn', '20-11-2026')]);
      // spaties om de naam (A drukte die letterlijk af) en een revisiedatum in de toekomst (geen datum van vaststellen)
      await mk('p5', 'Spaties BV', 'Spaties BV', 'Laan 5', '  Directie  ', [deel('d6', 'Hal', '02-03-2026')]);
      await mk('p6', 'Toekomst BV', 'Toekomst BV', 'Laan 6', 'QHSE', [deel('d7', 'Hal', '10-11-2026'), deel('d8', 'Loods', '01-01-2031')]);
    });
    await pg.close();
    // in A bewerken: eigen indeling (ook een blok half buiten het blad, wat A toeliet), een regel met {bedrijf}, een symbool
    for (const id of IDS){
      const e = await openEd(ctx, A, id, pfouten);
      await e.evaluate(id => {
        pushUndo(); P().symbols.push({ id: 'yA', t: 'brandblusser', x: 700, y: 300 });
        openPrint('part');
        const T = DATA.settings.blad.ontr; const n = T.blokken.find(b => b.type === 'noord'); n.x = -5; n.y = 31;
        T.blokken.push({ id: 'bx' + id, type: 'regel', x: 200, y: 0, w: 120, h: 10, tekst: 'Bedrijf: {bedrijf}', grootte: 4, uitlijning: 'links' });
        T.hoofdkleur = '#123456';
        markDirty(); document.getElementById('pvBack').click();
      }, id);
      await e.waitForTimeout(300); await e.evaluate(() => Bewaren.nu()); await e.waitForTimeout(200); await e.close();
    }
    const fA = {};
    for (const id of IDS){ const e = await openEd(ctx, A, id, pfouten); fA[id] = await bladen(e);
      if (id === 'p1' && shots){ await e.evaluate(() => openPrint('part')); await e.waitForTimeout(300); await e.screenshot({ path: path.join(shots, 'upgrade-A-p1-blad.png') }); }
      await e.close(); }
    pg = await ctx.newPage(); await pg.goto(A + '/index.html'); await pg.waitForTimeout(400);
    const namenA = await pg.evaluate(() => Object.fromEntries([...document.querySelectorAll('.proj')].map(k => [k.dataset.id || (k.querySelector('a[href*="p="]') || {}).href, k.querySelector('h3').textContent.trim()])));
    await pg.close();
    ok(/Kantine · Vastgesteld: QHSE-manager J\. de Boer/.test(fA.p1.part[0]) && /Revisie 01-10-2026/.test(fA.p1.part[0]), 'A drukt af: "Kantine · Vastgesteld: QHSE-manager J. de Boer … Revisie 01-10-2026"', fA.p1.part[0]);

    // ---------- B: dezelfde opslag openen ----------
    console.log('== B opent de projecten van A');
    pg = await ctx.newPage(); pg.on('pageerror', e => pfouten.push('B start: ' + e));
    await pg.goto(B + '/index.html'); await pg.waitForTimeout(500);
    ok(await pg.evaluate(() => typeof Revisie !== 'undefined'), 'B is deze versie');
    const kaart = id => pg.evaluate(id => { const k = document.querySelector(`.proj[data-id="${id}"]`); return k ? { naam: k.querySelector('.pnaam').textContent.trim(), status: k.querySelector('.pstatus').textContent.replace(/\s+/g, ' ').trim() } : null; }, id);
    const k = {}; for (const id of IDS) k[id] = await kaart(id);
    ok(/^Vastgesteld \(overgenomen\) versie 1 · 15 oktober 2026 · QHSE-manager J\. de Boer$/.test(k.p1.status), 'p1 ("vastgesteld door" + revisiedata): Vastgesteld, versie 1, op de laatste revisiedatum', k.p1);
    ok(/^Concept/.test(k.p2.status), 'p2 (geen "vastgesteld door"): Concept in de app', k.p2);
    ok(/^Vastgesteld \(overgenomen\) versie 1 · Directie$/.test(k.p3.status), 'p3 (geen revisiedatum): Vastgesteld, versie 1, zonder datum', k.p3);
    ok(/^Vastgesteld \(overgenomen\) versie 1 · 20 november 2026 · Brandweer-adviseur$/.test(k.p4.status), 'p4: Vastgesteld, versie 1, 20 november 2026', k.p4);
    ok(/^Vastgesteld \(overgenomen\) versie 1 · 2 maart 2026 · Directie$/.test(k.p5.status), 'p5 (spaties om de naam): Vastgesteld, op de kaart zonder spaties', k.p5);
    ok(/^Vastgesteld \(overgenomen\) versie 1 · 10 november 2026 · QHSE$/.test(k.p6.status), 'p6: een revisiedatum in de toekomst (2031) telt niet als datum van vaststellen', k.p6);
    ok(await pg.evaluate(() => /Overgenomen uit de vorige versie.*vastgesteld door QHSE-manager J\. de Boer/.test(document.querySelector('.proj[data-id="p1"] .pstatus .badge').title)), 'kaart: uitleg waar "vastgesteld" vandaan komt (tooltip)');
    const namenB = Object.fromEntries(IDS.map(id => [id, k[id].naam]));
    ok(/ · Vastgesteld:   Directie  $/.test(fA.p5.part[0].split(' | ').find(x => /Vastgesteld/.test(x)) || ''), 'A drukte de spaties letterlijk af', fA.p5.part[0]);
    ok(IDS.every(id => Object.values(namenA).includes(namenB[id])) && namenB.p4 === 'Frico Leeuwarden', 'projectnamen zoals A ze op het startscherm liet zien', { namenA, namenB });
    if (shots) await pg.screenshot({ path: path.join(shots, 'upgrade-B-start.png'), fullPage: true });
    await pg.close();

    const fB = {};
    for (const id of IDS){
      const e = await openEd(ctx, B, id, pfouten);
      const pil = await e.evaluate(() => document.getElementById('statusKnop').textContent.replace(/\s+/g, ' ').trim());
      ok(id === 'p2' ? pil === 'Concept' : pil === 'Vastgesteld (overgenomen) v1', `${id}: label in de tekentafel "${pil}"`);
      fB[id] = await bladen(e);
      ok(JSON.stringify(fB[id]) === JSON.stringify(fA[id]), `${id}: elk blad (${fA[id].part.length} ontruiming, ${fA[id].cal.length} brandweer) drukt precies dezelfde tekstregels af als in A`, { A: fA[id], B: fB[id] });
      await e.evaluate(() => openPrint('part')); await e.waitForTimeout(250);
      ok(await e.evaluate(() => document.querySelectorAll('#pvPages .blad-concept').length) === 0, `${id}: geen CONCEPT-markering (in A ook niet)`);
      if (id === 'p1' && shots) await e.screenshot({ path: path.join(shots, 'upgrade-B-p1-blad.png') });
      await e.click('#pvGo'); await e.waitForTimeout(150);
      ok(await e.evaluate(() => !(document.getElementById('dlgPast') || {}).open && window.__afgedrukt === 1), `${id}: afdrukken zonder vraag, zoals in A`);
      // alleen kijken: indeling aan en uit, terug, bewaren
      await e.click('#bwKnop'); await e.waitForTimeout(250); await e.click('#bwKnop'); await e.click('#pvBack'); await e.waitForTimeout(300);
      await e.evaluate(() => Bewaren.nu()); await e.waitForTimeout(150);
      const r = await e.evaluate(id => Opslag.lees(id), id);
      ok(r.data.settings.revisie.status === (id === 'p2' ? 'concept' : 'vastgesteld') && !(r.data.settings.revisie.versie > 1), `${id}: alleen kijken verandert de status niet (ook na bewaren)`, r.data.settings.revisie);
      await e.close();
    }
    // de eerste echte keer bewaren (hier: wijziging en ongedaan maken) legt de vingerafdruk vast; het blijft "overgenomen"
    { const e = await openEd(ctx, B, 'p3', pfouten);
      const ruw = () => e.evaluate(() => new Promise(res => { const r = indexedDB.open('spirix-plattegrond', 1); r.onsuccess = () => { const g = r.result.transaction('projecten').objectStore('projecten').get('p3'); g.onsuccess = () => { r.result.close(); res(g.result.data.settings.revisie || null); }; }; }));
      ok(!(await ruw()), 'p3 alleen geopend: nog niets geschreven (geen status in de opslag)');
      await e.evaluate(() => { pushUndo(); P().name = 'Werkplaats X'; markDirty(); render(); }); await e.waitForTimeout(100);
      await e.evaluate(() => undo()); await e.waitForTimeout(150);
      await e.evaluate(() => Bewaren.nu()); await e.waitForTimeout(150);
      const r = await ruw();
      ok(r && r.status === 'vastgesteld' && r.oud && !!r.hash, 'p3 na bewaren: vingerafdruk opgeslagen, nog steeds Vastgesteld (overgenomen)', r);
      ok(await e.evaluate(() => document.getElementById('statusKnop').title.startsWith('Overgenomen uit de vorige versie')), 'tekentafel: tooltip legt "overgenomen" uit');
      await e.close(); }
    // na bewaren door B: nog steeds dezelfde bladen
    for (const id of IDS){ const e = await openEd(ctx, B, id, pfouten); const f = await bladen(e); ok(JSON.stringify(f) === JSON.stringify(fA[id]), `${id}: na bewaren in B nog steeds dezelfde bladen als in A`, { A: fA[id], B: f }); await e.close(); }

    // pas een echte wijziging maakt een vastgesteld plan concept (versie 2), met markering en vraag
    const e = await openEd(ctx, B, 'p1', pfouten);
    await e.evaluate(() => { pushUndo(); P().symbols.push({ id: 'yB', t: 'brandblusser', x: 800, y: 300 }); markDirty(); render(); }); await e.waitForTimeout(200);
    ok(await e.evaluate(() => document.getElementById('statusKnop').textContent.replace(/\s+/g, ' ').trim()) === 'Concept v2', 'p1 gewijzigd in B: Concept v2');
    await e.evaluate(() => openPrint('part')); await e.waitForTimeout(250);
    const v = await e.evaluate(() => [...document.querySelectorAll('#pvPages .bb-regel')].map(x => x.textContent).join(' | '));
    ok(/Kantine · Concept, versie 2/.test(v) && await e.evaluate(() => document.querySelectorAll('#pvPages .blad-concept').length > 0), 'en het blad zegt dat: "Concept, versie 2" en CONCEPT schuin over het blad', v);
    await e.click('#pvGo'); await e.waitForTimeout(150);
    ok(await e.evaluate(() => document.getElementById('dlgPast').open && /Dit plan is nog Concept v2 — toch afdrukken\?/.test(document.getElementById('pastTekst').textContent)), 'afdrukken vraagt "Dit plan is nog Concept v2 — toch afdrukken?"');
    if (shots) await e.screenshot({ path: path.join(shots, 'upgrade-B-p1-concept-vraag.png') });
    await e.close();
    ok(pfouten.length === 0, 'geen fouten in de pagina', pfouten);
    await ctx.close();
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
