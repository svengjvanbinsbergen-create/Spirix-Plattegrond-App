#!/usr/bin/env node
/* Spirix Plattegrond · test voor "Indeling aanpassen" op het afdrukblad (zoals Canva en Venngage):
   slimme hulplijnen en kleven (randen van het blad, marge, midden, andere blokken) met maten in mm, blokken blijven op het blad,
   grepen op alle hoeken en zijkanten, pijltjestoetsen (Shift = 10 mm), en Ongedaan maken voor alles.
   Gebruik:  node tests/indeling.test.js        (start zelf een python3 -m http.server op een vrije poort)
             BASIS=http://127.0.0.1:9932 node tests/indeling.test.js
             SHOTS=/pad/naar/map node tests/indeling.test.js      (schermafbeeldingen op 1440x900 en 1024x768) */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const fs = require('fs');

const MAP = path.resolve(__dirname, '..');
let fouten = 0, goed = 0;
function ok(cond, naam, extra){ if (cond){ goed++; console.log('  ok   ' + naam); } else { fouten++; console.log('  FOUT ' + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); } }
const dicht = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

function vrijePoort(){ return new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }
async function startServer(){
  if (process.env.BASIS) return { basis: process.env.BASIS.replace(/\/$/, ''), stop(){} };
  const poort = await vrijePoort();
  const pr = spawn('python3', ['-m', 'http.server', String(poort), '--bind', '127.0.0.1'], { cwd: MAP, stdio: 'ignore' });
  for (let i = 0; i < 50; i++){ try { await new Promise((res, rej) => net.connect(poort, '127.0.0.1').on('connect', function(){ this.end(); res(); }).on('error', rej)); break; } catch(e){ await new Promise(r => setTimeout(r, 100)); } }
  return { basis: `http://127.0.0.1:${poort}`, stop(){ pr.kill(); } };
}
async function zaai(ctx, basis){
  const pg = await ctx.newPage();
  await pg.goto(basis + '/index.html');
  await pg.evaluate(() => new Promise(res => {
    const hal = nieuwDeel({ id: 'dhal', name: 'Begane grond', w: 1600, h: 1000, ulAlpha: false });
    hal.walls = { nodes: [{ id: 'a', x: 200, y: 200 }, { id: 'b', x: 1400, y: 200 }, { id: 'c', x: 1400, y: 800 }, { id: 'd', x: 200, y: 800 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] };
    hal.symbols = [{ id: 'y1', t: 'brandblusser', x: 400, y: 400 }];
    hal.locations = [{ id: 'o1', name: 'Kantine', x: 900, y: 600, rot: 0, lab: 'onder' }];
    const rec = { id: 'indeling', naam: 'Indelingstest', adres: '', gemaakt: '2026-12-01T00:00:00.000Z', gewijzigd: '2026-12-01T00:00:00.000Z', data: { settings: { bedrijf: 'Indelingstest' }, parts: [hal] } };
    const r = indexedDB.open('spirix-plattegrond', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('projecten', { keyPath: 'id' });
    r.onsuccess = () => { const t = r.result.transaction('projecten', 'readwrite'); t.objectStore('projecten').put(rec); t.oncomplete = () => { r.result.close(); res(); }; };
  }));
  await pg.evaluate(() => { localStorage.setItem('opg-bekijken', '0'); localStorage.setItem('opg-help-gezien', '1'); });
  await pg.close();
}

async function scenario(br, basis, W, H, shots){
  const ctx = await br.newContext({ viewport: { width: W, height: H } });
  await zaai(ctx, basis);
  const pg = await ctx.newPage(), pagefouten = [];
  pg.on('pageerror', e => pagefouten.push(String(e)));
  const shot = async naam => { if (shots) await pg.screenshot({ path: path.join(shots, `indeling-${naam}-${W}x${H}.png`) }); };
  await pg.goto(basis + '/bewerken.html?p=indeling');
  await pg.waitForFunction(() => typeof NAV !== 'undefined' && !document.getElementById('laden'));
  await pg.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); const d = document.getElementById('dlgHelp'); if (d && d.open) d.close(); });
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap');
  await pg.click('#bwKnop'); await pg.evaluate(() => document.activeElement.blur()); await pg.waitForTimeout(100);
  console.log(`== ${W}x${H}: indeling aanpassen`);

  const T = () => pg.evaluate(() => { const T = BLAD.sjabloon(false); return { staand: T.staand, blokken: T.blokken.map(b => ({ id: b.id, type: b.type, x: b.x, y: b.y, w: b.w, h: b.h })) }; });
  const blok = async type => (await T()).blokken.find(b => b.type === type);
  const W0 = 297, H0 = 420;
  // schermpunt van (x, y) mm op het blad
  const scherm = (x, y) => pg.evaluate(([x, y]) => { const r = document.querySelector('#pvPages .page.blad').getBoundingClientRect(), f = r.width / 297; return [r.left + x * f, r.top + y * f, f]; }, [x, y]);
  const undo = () => pg.evaluate(() => undoStack.length);
  // slepen zonder loslaten (om de hulplijnen te bekijken), daarna los
  async function sleep(van, naar, opt = {}){
    await pg.mouse.move(van[0], van[1]); await pg.mouse.down();
    if (opt.alt) await pg.keyboard.down('Alt');
    if (opt.shift) await pg.keyboard.down('Shift');
    await pg.mouse.move((van[0] + naar[0]) / 2, (van[1] + naar[1]) / 2, { steps: 3 }); await pg.mouse.move(naar[0], naar[1], { steps: 3 });
    const tijdens = await pg.evaluate(() => ({ v: document.querySelectorAll('#pvPages .bw-gids .gl-v').length, h: document.querySelectorAll('#pvPages .bw-gids .gl-h').length,
      maten: [...document.querySelectorAll('#pvPages .bw-gids .gm-lbl')].map(e => e.textContent) }));
    if (opt.shot) await shot(opt.shot);
    await pg.mouse.up(); if (opt.alt) await pg.keyboard.up('Alt'); if (opt.shift) await pg.keyboard.up('Shift');
    return tijdens;
  }
  const midden = async b => scherm(b.x + b.w / 2, b.y + b.h / 2);

  // grepen op alle hoeken en zijkanten
  const zichtbaar = () => pg.evaluate(() => [...document.querySelectorAll('#pvPages .bb.sel .bg-grip')].filter(g => g.getBoundingClientRect().width > 6).map(g => g.dataset.g).sort().join(','));
  let p = await midden(await blok('kaart')); await pg.mouse.click(p[0], p[1] + 60);
  let grepen = await zichtbaar();
  ok(grepen === 'e,n,ne,nw,s,se,sw,w', 'gekozen blok heeft grepen op alle hoeken en zijkanten (en die zijn op elke zoom te pakken)', grepen);
  p = await midden(await blok('legenda')); await pg.mouse.click(p[0] + 100, p[1]);
  grepen = await zichtbaar(); ok(grepen === 'n,ne,nw,s,se,sw', 'laag blok (legenda): geen grepen links en rechts die op de hoeken zouden liggen', grepen);
  let n = await blok('noord');
  p = await midden(n); await pg.mouse.click(p[0], p[1]);
  grepen = await zichtbaar();
  ok(grepen === 'ne,nw,se,sw', 'klein blok op het scherm: alleen hoekgrepen, zodat je het blok zelf nog kunt pakken', grepen);

  // naar het midden van het blad: kleeft, roze lijn en maten in mm
  let u0 = await undo();
  const f = p[2], doel = await scherm(W0 / 2 + 1.2, n.y + n.h / 2);   // 1,2 mm naast het midden
  let t = await sleep(p, doel, { shot: 'hulplijnen' });
  let b = await blok('noord');
  ok(dicht(b.x + b.w / 2, W0 / 2), 'slepen naar het midden van het blad kleeft precies op het midden', b);
  ok(t.v >= 1, 'tijdens slepen: roze hulplijn waaraan het blok kleeft', t);
  ok(t.maten.length >= 2 && t.maten.every(m => /^(= )?\d+(,\d+)? mm$/.test(m)), 'tijdens slepen: maten in mm tot het naaste blok of de rand', t.maten);
  ok(await undo() === u0 + 1 && await pg.evaluate(() => !document.querySelector('#pvPages .bw-gids .gl')), 'slepen is één stap in Ongedaan maken; hulplijnen weg na loslaten');

  // marge van 8 mm
  p = await midden(b); t = await sleep(p, await scherm(8 + b.w / 2 + 0.5, b.y + b.h / 2));
  b = await blok('noord'); ok(dicht(b.x, 8), 'kleeft aan de marge (8 mm van de rand)', b);
  // Alt = niet kleven
  p = await midden(b); await sleep(p, await scherm(8 + b.w / 2 + 1.3, b.y + b.h / 2), { alt: true });
  b = await blok('noord'); ok(!dicht(b.x, 8, 0.2), 'met Alt kleeft het niet', b);
  ok(Math.round(b.x * 10) !== Math.round(b.x) * 10, 'met Alt: stappen van 0,1 mm (fijn verschuiven)', b);

  // blijft op het blad: ver naar links, boven, rechts en onder slepen
  p = await midden(b); await sleep(p, [p[0] - 2000, p[1] - 2000]);
  b = await blok('noord'); ok(b.x === 0 && b.y === 0, 'naar linksboven buiten het blad slepen: stopt op de rand', b);
  p = await midden(b); await sleep(p, [p[0] + 3000, p[1] + 3000]);
  b = await blok('noord'); ok(dicht(b.x, W0 - b.w) && dicht(b.y, H0 - b.h), 'naar rechtsonder buiten het blad slepen: stopt op de rand', b);

  // kleven aan een ander blok: bovenkant noordpijl tegen de onderkant van de legenda
  const leg = await blok('legenda');
  p = await midden(b); t = await sleep(p, await scherm(leg.x + 40, leg.y + leg.h + 0.5 + b.h / 2));
  b = await blok('noord'); ok(dicht(b.y, leg.y + leg.h) && t.h >= 1, 'kleeft aan de rand van een ander blok, met hulplijn', { b, leg, t });
  ok(t.maten.some(m => m === '0 mm') === false, 'geen maatlabel van 0 mm');

  // grepen: elke hoek en zijkant, de andere kant blijft staan
  const rand = q => ({ l: q.x, t: q.y, r: q.x + q.w, b: q.y + q.h });
  async function greep(g, dx, dy){
    const q = await blok('noord'), el = await pg.locator(`#pvPages .bb.sel .bg-grip[data-g="${g}"]`).boundingBox();
    await sleep([el.x + el.width / 2, el.y + el.height / 2], [el.x + el.width / 2 + dx, el.y + el.height / 2 + dy], { alt: true });
    return [rand(q), rand(await blok('noord'))];
  }
  // eerst ergens vrij neerzetten
  await pg.evaluate(() => { const b = BLAD.sjabloon(false).blokken.find(x => x.type === 'noord'); b.x = 150; b.y = 150; b.w = 60; b.h = 60; const l = BLAD.sjabloon(false).blokken; l.push(l.splice(l.indexOf(b), 1)[0]); BLAD.zoom.actie('fit'); });
  await pg.waitForTimeout(50); p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]);
  const mmPx = (await scherm(0, 0))[2];
  let [a, z] = await greep('nw', -10 * mmPx, -5 * mmPx);
  ok(dicht(z.l, a.l - 10, 0.6) && dicht(z.t, a.t - 5, 0.6) && z.r === a.r && z.b === a.b, 'greep linksboven: linker- en bovenkant bewegen, rechtsonder blijft staan', { a, z });
  [a, z] = await greep('ne', 6 * mmPx, 4 * mmPx);
  ok(dicht(z.r, a.r + 6, 0.6) && dicht(z.t, a.t + 4, 0.6) && z.l === a.l && z.b === a.b, 'greep rechtsboven', { a, z });
  [a, z] = await greep('sw', -4 * mmPx, 7 * mmPx);
  ok(dicht(z.l, a.l - 4, 0.6) && dicht(z.b, a.b + 7, 0.6) && z.r === a.r && z.t === a.t, 'greep linksonder', { a, z });
  [a, z] = await greep('n', 0, -6 * mmPx);
  ok(dicht(z.t, a.t - 6, 0.6) && z.l === a.l && z.r === a.r && z.b === a.b, 'greep boven', { a, z });
  [a, z] = await greep('w', 5 * mmPx, 0);
  ok(dicht(z.l, a.l + 5, 0.6) && z.t === a.t && z.r === a.r && z.b === a.b, 'greep links', { a, z });
  [a, z] = await greep('e', 3 * mmPx, 0);
  ok(dicht(z.r, a.r + 3, 0.6) && z.l === a.l, 'greep rechts', { a, z });
  [a, z] = await greep('s', 0, 3 * mmPx);
  ok(dicht(z.b, a.b + 3, 0.6) && z.t === a.t, 'greep onder', { a, z });
  [a, z] = await greep('se', 4 * mmPx, 4 * mmPx);
  ok(dicht(z.r, a.r + 4, 0.6) && dicht(z.b, a.b + 4, 0.6) && z.l === a.l && z.t === a.t, 'greep rechtsonder', { a, z });
  // maat slepen voorbij de rand van het blad: stopt op de rand; kleiner dan het minimum kan niet
  [a, z] = await greep('nw', -3000, -3000); ok(z.l === 0 && z.t === 0 && z.r === a.r && z.b === a.b, 'greep voorbij de rand van het blad: stopt op de rand', z);
  [a, z] = await greep('se', 5000, 5000); ok(dicht(z.r, W0) && dicht(z.b, H0), 'greep rechtsonder voorbij de rand: stopt op de rand', z);
  [a, z] = await greep('se', -6000, -6000); ok(dicht(z.r - z.l, 5) && dicht(z.b - z.t, 4), 'kleiner dan 5 × 4 mm kan niet', z);
  u0 = await undo();
  await pg.keyboard.press('Control+z'); b = await blok('noord');
  ok(await undo() === u0 - 1 && dicht(b.x + b.w, W0) && dicht(b.y + b.h, H0), 'Ctrl+Z zet de vorige maat terug', b);

  // pijltjestoetsen: 1 mm, Shift = 10 mm; een reeks tikken is één stap; blijft op het blad
  await pg.evaluate(() => { const b = BLAD.sjabloon(false).blokken.find(x => x.type === 'noord'); b.x = 100; b.y = 100; b.w = 20; b.h = 20; BLAD.zoom.actie('fit'); });
  await pg.waitForTimeout(50); p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]);
  u0 = await undo();
  await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('ArrowRight'); await pg.keyboard.press('Shift+ArrowDown'); await pg.keyboard.press('ArrowUp');
  b = await blok('noord');
  ok(b.x === 102 && b.y === 109, 'pijltjes: 1 mm per tik, met Shift 10 mm', b);
  { const u1 = pg.url(); await pg.keyboard.press('Alt+ArrowLeft'); await pg.keyboard.press('Alt+ArrowLeft'); await pg.keyboard.press('Alt+ArrowUp'); const q = await blok('noord');
    ok(dicht(q.x, 101.8, 0.001) && dicht(q.y, 108.9, 0.001) && pg.url() === u1, 'Alt+pijltje: 0,1 mm (en de browser gaat niet terug)', q);
    await pg.keyboard.press('Alt+ArrowRight'); await pg.keyboard.press('Alt+ArrowRight'); await pg.keyboard.press('Alt+ArrowDown'); }
  ok(await undo() === u0 + 1, 'een reeks pijltjestikken is één stap in Ongedaan maken', { u: await undo(), u0 });
  ok(await pg.evaluate(() => document.getElementById('bwX').value === '102' && document.getElementById('bwY').value === '109'), 'de velden X en Y in het paneel lopen mee');
  await shot('pijltjes');
  await pg.waitForTimeout(1100); await pg.keyboard.press('ArrowLeft');
  ok(await undo() === u0 + 2, 'na een pauze is een nieuwe tik een nieuwe stap');
  await pg.keyboard.press('Control+z'); b = await blok('noord'); ok(b.x === 102 && b.y === 109, 'Ctrl+Z: de laatste stap terug', b);
  await pg.keyboard.press('Control+z'); b = await blok('noord'); ok(b.x === 100 && b.y === 100, 'Ctrl+Z: de hele reeks pijltjes terug', b);
  await pg.keyboard.press('Control+y'); b = await blok('noord'); ok(b.x === 102 && b.y === 109, 'Ctrl+Y: opnieuw');
  for (let i = 0; i < 15; i++) await pg.keyboard.press('Shift+ArrowLeft');
  b = await blok('noord'); ok(b.x === 0, 'pijltjes: niet voorbij de rand van het blad', b);
  // pijltjes in een veld van het paneel blijven van dat veld
  const voor = await blok('noord');
  await pg.focus('#bwFont'); await pg.keyboard.press('ArrowDown');
  b = await blok('noord'); ok(b.x === voor.x && b.y === voor.y, 'pijltjes in een keuzelijst van het paneel verschuiven het blok niet', b);
  await pg.evaluate(() => document.activeElement.blur());
  // zonder gekozen blok doen pijltjes niets met de blokken
  await pg.evaluate(() => { const b = document.querySelector('#pvPages .bw'); b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });
  const alle0 = JSON.stringify(await T()); await pg.keyboard.press('ArrowRight'); ok(JSON.stringify(await T()) === alle0, 'zonder gekozen blok verschuiven pijltjes niets');

  // ingezoomd: kleven blijft even gevoelig op het scherm (drempel in schermpixels)
  await pg.evaluate(() => { const b = BLAD.sjabloon(false).blokken.find(x => x.type === 'noord'); b.x = 120; b.y = 100; const l = BLAD.sjabloon(false).blokken; l.push(l.splice(l.indexOf(b), 1)[0]); BLAD.zoom.actie('fit'); });   // vooraan (over de kaart)
  await pg.waitForTimeout(50); p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]);
  await pg.keyboard.press('Shift+2'); await pg.waitForTimeout(50);
  const el = await pg.locator('#pvPages .bb-noord').boundingBox();
  if (el){ const q = await blok('noord'), s2 = (await scherm(0, 0))[2];
    await sleep([el.x + el.width / 2, el.y + el.height / 2], [el.x + el.width / 2 + (W0 / 2 - (q.x + q.w / 2)) * s2 + 3, el.y + el.height / 2]);
    b = await blok('noord'); ok(dicht(b.x + b.w / 2, W0 / 2), 'ingezoomd: 3 schermpixels naast het midden kleeft nog', b); }
  await shot('ingezoomd');

  // velden X, Y, B, H (mm): typen zet het blok, binnen het blad; elke wijziging is een stap in Ongedaan maken
  await pg.evaluate(() => { const b = BLAD.sjabloon(false).blokken.find(x => x.type === 'noord'); b.x = 100; b.y = 100; b.w = 20; b.h = 20; BLAD.zoom.actie('fit'); });
  await pg.waitForTimeout(50); p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]);
  u0 = await undo();
  await pg.fill('#bwX', '50.5'); await pg.press('#bwX', 'Enter');
  await pg.fill('#bwW', '30'); await pg.press('#bwW', 'Enter');
  b = await blok('noord'); ok(b.x === 50.5 && b.w === 30 && await undo() === u0 + 2, 'X en B typen: blok verschuift en wordt breder (twee stappen)', b);
  await pg.fill('#bwY', '9999'); await pg.press('#bwY', 'Enter');
  b = await blok('noord'); ok(dicht(b.y, H0 - b.h), 'Y te groot: het blok blijft op het blad', b);
  await pg.fill('#bwH', '1'); await pg.press('#bwH', 'Enter');
  b = await blok('noord'); ok(b.h === 4, 'H kleiner dan het minimum: 4 mm', b);
  await pg.fill('#bwW', '9999'); await pg.press('#bwW', 'Enter');
  b = await blok('noord'); ok(dicht(b.x + b.w, W0), 'B te groot: tot de rand van het blad', b);
  await pg.keyboard.press('ArrowLeft'); b = await blok('noord'); ok(dicht(b.x + b.w, W0), 'pijltjes in een maatveld veranderen het getal, niet (ook) het blok', b);
  await pg.evaluate(() => document.activeElement.blur());
  for (let i = 0; i < 5; i++) await pg.keyboard.press('Control+z');
  b = await blok('noord'); ok(b.x === 100 && b.y === 100 && b.w === 20 && b.h === 20, 'vijf keer Ctrl+Z: alles van de velden terug', b);

  // Esc: eerst het blok loslaten, de tweede Esc sluit het afdrukscherm
  p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]); await pg.evaluate(() => document.activeElement.blur());
  await pg.keyboard.press('Escape');
  ok(await pg.evaluate(() => !document.getElementById('printView').hidden && !document.querySelector('#pvPages .bb.sel')), 'Esc laat eerst het gekozen blok los (afdrukscherm blijft open)');
  await pg.keyboard.press('Escape');
  ok(await pg.evaluate(() => document.getElementById('printView').hidden), 'nog een Esc sluit het afdrukscherm');

  // Ctrl+Z op de tekentafel, terwijl de laatste stap een indelingsstap was: niet stil, maar het blad openen met uitleg
  await pg.evaluate(() => { openPrint('part'); }); await pg.waitForSelector('#pvPages .pv-wrap');
  if (!(await pg.evaluate(() => BLAD.bewerken))) await pg.click('#bwKnop');
  p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]); await pg.evaluate(() => document.activeElement.blur());
  await pg.keyboard.press('Shift+ArrowRight'); const na10 = (await blok('noord')).x;
  await pg.click('#pvBack'); await pg.waitForTimeout(100);
  await pg.evaluate(() => { const d = document.querySelector('dialog[open]'); if (d) d.close(); document.activeElement.blur(); });
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  const zt = await pg.evaluate(() => ({ open: !document.getElementById('printView').hidden, bw: BLAD.bewerken, m: (document.getElementById('bwMelding') || {}).textContent || '' }));
  b = await blok('noord');
  ok(b.x === na10 - 10 && zt.open && zt.bw && /indeling van het afdrukblad/.test(zt.m), 'Ctrl+Z op de tekentafel na een indelingsstap: het blad gaat open met uitleg', { x: b.x, na10, zt });
  await shot('ongedaan-indeling-vanaf-tekentafel');
  await pg.click('#bwKnop'); await pg.click('#pvBack');

  // een oude tekenstap van vóór het eerste openen van het blad ongedaan maken: de indeling blijft (wordt niet opnieuw standaard)
  const ids0 = JSON.stringify(await T());
  await pg.evaluate(() => { const o = JSON.parse(snapshot()); delete o.s.blad; o.p[0].symbols = []; undoStack.push(JSON.stringify(o)); });
  await pg.evaluate(() => document.activeElement.blur()); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok(JSON.stringify(await T()) === ids0 && await pg.evaluate(() => P().symbols.length === 0 && document.getElementById('printView').hidden), 'Ctrl+Z van een tekenstap van vóór het blad: tekening terug, indeling van het blad blijft staan');
  // gelijke tussenruimte (zoals Canva): drie blokken in een rij
  await pg.evaluate(() => { openPrint('part'); }); await pg.waitForSelector('#pvPages .pv-wrap');
  if (!(await pg.evaluate(() => BLAD.bewerken))) await pg.click('#bwKnop');
  await pg.evaluate(() => { const T = BLAD.sjabloon(false), zet = (b, x, y, w, h) => Object.assign(b, { x, y, w, h });
    const m = T.blokken.find(x => x.type === 'mini'), r = T.blokken.find(x => x.type === 'regel' && x.tekst === '{deel}'), n = T.blokken.find(x => x.type === 'noord');
    T.blokken = [zet(m, 20, 100, 30, 20), zet(r, 80, 100, 30, 20), zet(n, 150, 160, 20, 20)]; BLAD.zoom.actie('fit'); });
  await pg.waitForTimeout(80);
  n = await blok('noord'); p = await midden(n); await pg.mouse.click(p[0], p[1]);
  t = await sleep(p, await scherm(141.2 + 10, 110), { shot: 'gelijke-ruimte' });
  const gelijk = () => pg.evaluate(() => [...document.querySelectorAll('#pvPages .bw-gids .gm-lbl.gm-gelijk')].map(e => e.textContent));
  b = await blok('noord');
  ok(b.x === 140 && b.y === 100, 'rechts naast twee blokken: kleeft op dezelfde tussenruimte (30 mm)', b);
  ok(t.maten.filter(m => m === '= 30 mm').length === 2, 'tijdens slepen: twee maatlabels "= 30 mm"', t.maten);
  // voorrang: de rand van het blad-midden (138,5 mm, middenlijn) ligt dichterbij dan 140, toch kleeft gelijke ruimte binnen de zone
  p = await midden(b); t = await sleep(p, await scherm(139 + 10, 110));
  b = await blok('noord'); ok(b.x === 140, 'gelijke tussenruimte gaat vóór een gewone randlijn vlakbij', b);
  // Alt+pijltje zonder gekozen blok: de browser gaat niet terug
  { await pg.evaluate(() => { const x = document.querySelector('#pvPages .bw'); x.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); });
    const u1 = pg.url(), h1 = await pg.evaluate(() => history.length); await pg.keyboard.press('Alt+ArrowLeft'); await pg.waitForTimeout(300);
    ok(pg.url() === u1 && await pg.evaluate(() => !document.getElementById('printView').hidden), 'Alt+pijltje zonder gekozen blok: blijft op het blad (geen Terug)', { u1, nu: pg.url(), h1 });
    p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]); }
  // gelijke tussenruimte houdt vast: over een stuk van minstens 4 schermpixels aan weerszijden blijft hij op 140 mm staan
  { p = await midden(b); const f0 = (await scherm(0, 0))[2], c0 = await scherm(150, 110); await pg.mouse.move(p[0], p[1]); await pg.mouse.down(); const xs = [];
    for (const i of [0, 1, 2, 3, 4, 3, 2, 1, 0, -1, -2, -3, -4]){ await pg.mouse.move(c0[0] + i, c0[1]); xs.push((await blok('noord')).x); }
    await pg.mouse.up();
    ok(xs.every(x => x === 140), 'gelijke tussenruimte blijft staan als je ±4 schermpixels doorschuift', { xs, f0 }); b = await blok('noord'); }
  p = await midden(b); t = await sleep(p, await scherm(55.8 + 10, 110));
  b = await blok('noord'); ok(b.x === 55 && t.maten.filter(m => m === '= 5 mm').length === 2, 'tussen twee blokken: precies in het midden, "= 5 mm" aan beide kanten', { b, m: t.maten });
  await pg.waitForFunction(() => !document.querySelector('#pvPages .bw-gids .gm-gelijk'), null, { timeout: 3000 }).catch(() => {});
  ok((await gelijk()).length === 0, 'na loslaten zijn de labels weg');
  // even groot als een ander blok: dat blok licht op; een greep kleeft aan dezelfde breedte
  p = await midden(await blok('noord')); await pg.mouse.move(p[0], p[1]); await pg.mouse.down(); await pg.mouse.move(p[0] + 5, p[1] + 40, { steps: 3 });
  await pg.waitForFunction(() => document.querySelectorAll('#pvPages .bw-gids .gz').length >= 2, null, { timeout: 3000 }).catch(() => {});
  const gz = await pg.evaluate(() => [...document.querySelectorAll('#pvPages .bw-gids .gz')].map(e => e.title));
  await pg.mouse.up();
  ok(gz.length === 2 && gz.every(x => /zelfde hoogte/.test(x)), 'blokken met dezelfde hoogte lichten op tijdens slepen', gz);
  await pg.evaluate(() => { const b = BLAD.sjabloon(false).blokken.find(x => x.type === 'noord'); Object.assign(b, { x: 150, y: 200, w: 20, h: 60 }); BLAD.zoom.actie('fit'); });
  await pg.waitForTimeout(50); p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]);
  let el2 = await pg.locator('#pvPages .bb.sel .bg-grip[data-g="e"]').boundingBox(), s3 = (await scherm(0, 0))[2];
  t = await sleep([el2.x + el2.width / 2, el2.y + el2.height / 2], [el2.x + el2.width / 2 + 10.9 * s3, el2.y + el2.height / 2]);
  b = await blok('noord'); ok(b.w === 30 && b.x === 150, 'greep rechts: kleeft aan de breedte van een ander blok (30 mm)', b);
  // hoek met Shift: verhouding blijft (30 × 20 → 45 × 30), de tegenoverliggende hoek blijft staan
  await pg.evaluate(() => { const b = BLAD.sjabloon(false).blokken.find(x => x.type === 'noord'); Object.assign(b, { x: 150, y: 200, w: 30, h: 20 }); BLAD.zoom.actie('fit'); });
  await pg.waitForTimeout(50); p = await midden(await blok('noord')); await pg.mouse.click(p[0], p[1]);
  el2 = await pg.locator('#pvPages .bb.sel .bg-grip[data-g="se"]').boundingBox();
  await sleep([el2.x + el2.width / 2, el2.y + el2.height / 2], [el2.x + el2.width / 2 + 15 * s3, el2.y + el2.height / 2 + 3 * s3], { shift: true, shot: 'verhouding' });
  b = await blok('noord'); ok(dicht(b.w / b.h, 1.5, 0.02) && dicht(b.w, 45, 0.6) && b.x === 150 && b.y === 200, 'Shift + hoek: verhouding blijft, grootste beweging telt', b);
  el2 = await pg.locator('#pvPages .bb.sel .bg-grip[data-g="nw"]').boundingBox();
  await sleep([el2.x + el2.width / 2, el2.y + el2.height / 2], [el2.x - 3000, el2.y - 3000], { shift: true });
  const b2 = await blok('noord'); ok(dicht(b2.w / b2.h, 1.5, 0.02) && b2.x >= 0 && b2.y >= 0 && dicht(b2.x + b2.w, b.x + b.w) && dicht(b2.y + b2.h, b.y + b.h), 'Shift + hoek voorbij de rand: blijft op het blad, in verhouding', b2);
  ok(pagefouten.length === 0, 'geen fouten in de pagina', pagefouten);
  await ctx.close();
}

(async () => {
  const srv = await startServer();
  const shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch();
  try {
    await scenario(br, srv.basis, 1440, 900, shots);
    await scenario(br, srv.basis, 1024, 768, shots);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
