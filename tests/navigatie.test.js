#!/usr/bin/env node
/* Spirix Plattegrond · test voor navigeren, selecteren en kopiëren (zoals Figma en tldraw).
   Gebruik:  node tests/navigatie.test.js            (start zelf een python3 -m http.server op een vrije poort)
             BASIS=http://127.0.0.1:9931 node tests/navigatie.test.js   (tegen een server die al draait)
             SHOTS=/pad/naar/map node tests/navigatie.test.js           (ook schermafbeeldingen op 1440x900 en 1024x768)
   Nodig: Playwright met Chromium (require('playwright')). Er gaat niets naar internet; alles draait in deze map. */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const fs = require('fs');

const MAP = path.resolve(__dirname, '..');
let fouten = 0, goed = 0;
function ok(cond, naam, extra){ if (cond){ goed++; console.log('  ok   ' + naam); } else { fouten++; console.log('  FOUT ' + naam + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); } }
const dicht = (a, b, tol = 1) => Math.abs(a - b) <= tol;

function vrijePoort(){ return new Promise(res => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); }); }
async function startServer(){
  if (process.env.BASIS) return { basis: process.env.BASIS.replace(/\/$/, ''), stop(){} };
  const poort = await vrijePoort();
  const pr = spawn('python3', ['-m', 'http.server', String(poort), '--bind', '127.0.0.1'], { cwd: MAP, stdio: 'ignore' });
  const basis = `http://127.0.0.1:${poort}`;
  for (let i = 0; i < 50; i++){ try { await new Promise((res, rej) => net.connect(poort, '127.0.0.1').on('connect', function(){ this.end(); res(); }).on('error', rej)); break; } catch(e){ await new Promise(r => setTimeout(r, 100)); } }
  return { basis, stop(){ pr.kill(); } };
}

// project met twee verdiepingen; op beide ligt dezelfde muur (zo kun je een deur "op dezelfde plek" plakken)
async function zaaiProject(ctx, basis){
  const pg = await ctx.newPage();
  await pg.goto(basis + '/index.html');
  await pg.evaluate(() => new Promise(res => {
    const muur = (p, ids) => { p.walls = { nodes: [{ id: ids + 'a', x: 200, y: 200 }, { id: ids + 'b', x: 1400, y: 200 }, { id: ids + 'c', x: 1400, y: 800 }, { id: ids + 'd', x: 200, y: 800 }],
      segs: [{ id: ids + '1', a: ids + 'a', b: ids + 'b', t: 18 }, { id: ids + '2', a: ids + 'b', b: ids + 'c', t: 18 }, { id: ids + '3', a: ids + 'c', b: ids + 'd', t: 18 }, { id: ids + '4', a: ids + 'd', b: ids + 'a', t: 18 }] }; };
    const hal = nieuwDeel({ id: 'dhal', name: 'Begane grond', w: 1600, h: 1000, ulAlpha: false });
    muur(hal, 'h');
    hal.symbols = [{ id: 's1', t: 'brandblusser', x: 400, y: 400 }, { id: 's2', t: 'slanghaspel', x: 600, y: 400 }, { id: 's3', t: 'ehbo', x: 1200, y: 650 }];
    hal.routes = [{ id: 'r1', pts: [[300, 500], [700, 500], [700, 700]] }];
    hal.labels = [{ id: 'l1', text: 'Kantine', x: 1000, y: 300, size: 40, bold: true }];
    hal.locations = [{ id: 'o1', name: 'Begane grond – locatie 1', x: 900, y: 600, rot: 0, lab: 'onder' }];
    hal.openings = [{ id: 'd1', seg: 'h1', pos: 0.5, w: 90, t: 'deur' }];
    const v1 = nieuwDeel({ id: 'dv1', name: 'Eerste verdieping', w: 1600, h: 1000, ulAlpha: false });
    muur(v1, 'v');
    const rec = { id: 'navtest', naam: 'Navigatietest', adres: '', gemaakt: '2026-12-01T00:00:00.000Z', gewijzigd: '2026-12-01T00:00:00.000Z',
      data: { settings: { bedrijf: 'Navigatietest' }, parts: [hal, v1] } };
    const r = indexedDB.open('spirix-plattegrond', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('projecten', { keyPath: 'id' });
    r.onsuccess = () => { const t = r.result.transaction('projecten', 'readwrite'); t.objectStore('projecten').put(rec); t.oncomplete = () => { r.result.close(); res(); }; };
  }));
  await pg.evaluate(() => { localStorage.setItem('opg-bekijken', '0'); localStorage.setItem('opg-help-gezien', '1'); localStorage.removeItem('spirix-plattegrond-klembord'); localStorage.removeItem('opg-uitleg-kader'); localStorage.removeItem('opg-muiswiel'); });
  await pg.close();
}
async function openTekentafel(ctx, basis, fouten){
  const pg = await ctx.newPage();
  pg.on('pageerror', e => { fouten.push(String(e)); console.log('  PAGINAFOUT ' + String(e)); });
  await pg.goto(basis + '/bewerken.html?p=navtest');
  await pg.waitForFunction(() => typeof NAV !== 'undefined' && !document.getElementById('laden'));
  await pg.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); const d = document.getElementById('dlgHelp'); if (d && d.open) d.close(); });
  await pg.waitForTimeout(150);
  return pg;
}
const staat = pg => pg.evaluate(() => ({ v: { ...view[P().id] }, z: NAV.zoomNu(), sel: sel.slice(), pct: document.getElementById('zPct').textContent }));
const naarScherm = (pg, x, y) => pg.evaluate(([x, y]) => { const pt = cv.createSVGPoint(); pt.x = x; pt.y = y; const q = pt.matrixTransform(mapCTM()); return [q.x, q.y]; }, [x, y]);
const naarKaart = (pg, x, y) => pg.evaluate(([x, y]) => toMapF({ clientX: x, clientY: y }), [x, y]);
async function wiel(pg, x, y, o){ await pg.evaluate(([x, y, o]) => { cv.dispatchEvent(new WheelEvent('wheel', Object.assign({ clientX: x, clientY: y, bubbles: true, cancelable: true }, o))); }, [x, y, o]); }
async function wielOp(pg, sel, x, y, o){ await pg.evaluate(([s, x, y, o]) => { document.querySelector(s).dispatchEvent(new WheelEvent('wheel', Object.assign({ clientX: x, clientY: y, bubbles: true, cancelable: true }, o))); }, [sel, x, y, o]); }
async function midden(pg){ return pg.evaluate(() => { const r = cv.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); }

async function ronde2(pg, ctx, W, H, shot, pagefouten){
  const [mx, my] = await midden(pg);
  const toastTekst = () => pg.evaluate(() => { const t = document.getElementById('navToast'); return t && !t.hidden ? t.textContent : ''; });
  await pg.evaluate(() => { setMode('ontr'); cur = 0; renderTabs(); fit(); sel = []; wallEdit = false; render(); });
  // 2. gereedschap Schuiven (H)
  // tablet: het gereedschap staat in het paneel Gereedschap, dat na de keuze dichtgaat (js/werkruimte.js)
  if (await pg.evaluate(() => typeof WERKRUIMTE !== 'undefined' && WERKRUIMTE.smal())){ await pg.click('#wrLinks'); await pg.waitForTimeout(250); }
  await pg.click('#tools .tool[data-t="hand"]'); await pg.waitForTimeout(300);
  ok(await pg.evaluate(() => tool === 'hand' && cv.classList.contains('hand') && getComputedStyle(cv).cursor === 'grab'), '2. knop Schuiven: hand-gereedschap met handje');
  ok(/Schuiven \(H\)/.test(await pg.getAttribute('#tools .tool[data-t="hand"]', 'title')) && /Selecteren \(V\)/.test(await pg.getAttribute('#tools .tool[data-t="select"]', 'title')), '2. de knoppen noemen hun sneltoets (V en H)');
  await shot('gereedschap-schuiven');
  const s1 = await naarScherm(pg, 400, 400); let a = await staat(pg);
  await pg.mouse.move(s1[0], s1[1]); await pg.mouse.down(); await pg.mouse.move(s1[0] + 90, s1[1] + 50, { steps: 4 }); await pg.mouse.up();
  let b = await staat(pg);
  ok(b.v.x < a.v.x && await pg.evaluate(() => P().symbols.find(s => s.id === 's1').x === 400), '2. met de hand verschuift slepen de kaart, ook óp een symbool');
  await pg.keyboard.press('v'); ok(await pg.evaluate(() => tool === 'select'), '2. V = selecteren');
  await pg.keyboard.press('h'); ok(await pg.evaluate(() => tool === 'hand'), '2. H = schuiven');
  await pg.keyboard.press('Escape'); ok(await pg.evaluate(() => tool === 'select'), '2. Esc = terug naar selecteren');
  // 3. spatie op een knop drukt die knop in
  await pg.evaluate(() => NAV.zoomOp(2)); await pg.focus('#zFit'); await pg.keyboard.press('Space');
  ok(await pg.evaluate(() => Math.abs(NAV.zoomNu() - 2) > 0.01 && !cv.classList.contains('ruimte')), '3. spatie op een knop (passend maken) drukt die knop in, geen schuiven');
  await pg.evaluate(() => document.activeElement.blur());
  // 4. Shift+0 = 100%
  await pg.keyboard.press('Shift+Digit0'); ok(dicht((await staat(pg)).z, 1, 1e-9) && (await staat(pg)).pct === '100%', '4. Shift+0 = 100% op de tekentafel');
  await pg.evaluate(() => fit());
  // 6. muren op slot: kader en kopiëren zeggen dat muren en deuren niet meegaan
  const k1 = await naarScherm(pg, 150, 150), k2 = await naarScherm(pg, 700, 450);
  await pg.mouse.move(k1[0], k1[1]); await pg.mouse.down(); await pg.mouse.move(k2[0], k2[1], { steps: 4 }); await pg.mouse.up();
  ok(/geselecteerd; muren en deuren staan op slot/.test(await pg.textContent('#hint')), '6. kader met muren op slot zegt dat muren en deuren niet zijn meegenomen');
  await pg.keyboard.press('Control+c');
  ok(/gekopieerd; muren en deuren staan op slot/.test(await toastTekst()), '6. kopiëren zegt het ook', await toastTekst());
  // 5. muren op dezelfde plek op een verdieping die ze al heeft: overslaan en zeggen
  await pg.evaluate(() => { wallEdit = true; sel = ['h1', 'h2', 'h3', 'h4', 'd1']; render(); });
  await pg.keyboard.press('Control+c');
  await pg.click('.tab[data-i="1"]'); await pg.waitForTimeout(50);
  const u0 = await pg.evaluate(() => undoStack.length);
  await pg.keyboard.press('Control+Shift+v');
  let r = await pg.evaluate(() => ({ segs: P().walls.segs.length, nodes: P().walls.nodes.length, d: P().openings.map(o => [o.seg, Math.round(o.pos * 100) / 100]), t: document.getElementById('navToast').textContent }));
  ok(r.segs === 4 && r.nodes === 4 && r.d.length === 1 && r.d[0][0] === 'v1' && /4 muren bestonden al en zijn overgeslagen/.test(r.t), '5. dezelfde muren op dezelfde plek: overgeslagen en gemeld, de deur komt op de bestaande muur', r);
  await shot('muren-overgeslagen');
  await pg.keyboard.press('Control+Shift+v');
  r = await pg.evaluate(u => ({ segs: P().walls.segs.length, d: P().openings.length, t: document.getElementById('navToast').textContent, u: undoStack.length - u }), u0);
  ok(r.segs === 4 && r.d === 1 && /niets geplakt/i.test(r.t) && /deur of raam zat er al/.test(r.t) && r.u === 1, '5. nog een keer: niets dubbel, geen lege stap in Ongedaan maken', r);
  // een muur die er nog niet ligt wordt wel gezet en sluit aan op de bestaande hoek
  await pg.evaluate(() => { const p = DATA.parts[0]; p.walls.nodes.push({ id: 'hx', x: 1400, y: 950 }); p.walls.segs.push({ id: 'h5', a: 'hc', b: 'hx', t: 18 }); });
  await pg.click('.tab[data-i="0"]'); await pg.evaluate(() => { sel = ['h5']; render(); }); await pg.keyboard.press('Control+c');
  await pg.click('.tab[data-i="1"]'); await pg.keyboard.press('Control+Shift+v');
  r = await pg.evaluate(() => { const s = P().walls.segs.find(z => sel.includes(z.id)); return { segs: P().walls.segs.length, a: s && s.a }; });
  ok(r.segs === 5 && r.a === 'vc', '5. een nieuwe muur sluit aan op het bestaande hoekpunt', r);
  // 7. Ctrl+Z op een ander gebouwdeel: daarheen en zeggen wat er gebeurde
  await pg.click('.tab[data-i="0"]'); await pg.waitForTimeout(50);
  await pg.keyboard.press('Control+z');
  r = await pg.evaluate(() => ({ cur, segs: P().walls.segs.length, t: document.getElementById('navToast').textContent }));
  ok(r.cur === 1 && r.segs === 4 && /Ongedaan gemaakt op "Eerste verdieping": 1 onderdeel weggehaald/.test(r.t), '7. Ctrl+Z van een plakactie op een ander gebouwdeel: daarheen, met melding', r);
  await shot('ongedaan-ander-gebouwdeel');
  await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z');
  await pg.evaluate(() => { const p = DATA.parts[0]; p.walls.segs = p.walls.segs.filter(s => s.id !== 'h5'); p.walls.nodes = p.walls.nodes.filter(n => n.id !== 'hx'); cur = 0; renderTabs(); fit(); sel = []; wallEdit = false; render(); });
  // 8. tablet: twee vingers knijpen zoomt rond het midden, ook in Bekijken
  const cdp = await ctx.newCDPSession(pg);
  const knijpen = async (cx, cy, van, naar) => { const pts = d => [{ x: cx - d, y: cy, id: 1 }, { x: cx + d, y: cy, id: 2 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pts(van) });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: pts(van + (naar - van) * i / 6) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
  for (const bekijken of [false, true]){
    await pg.evaluate(b => { setViewMode(b, true); fit(); }, bekijken); await pg.waitForTimeout(30);
    a = await staat(pg); const k0 = await naarKaart(pg, mx - 50, my);
    await knijpen(mx - 50, my, 60, 150);
    b = await staat(pg); const k1b = await naarKaart(pg, mx - 50, my);
    ok(dicht(b.z / a.z, 2.5, 0.05) && dicht(k0[0], k1b[0], 1) && dicht(k0[1], k1b[1], 1) && b.sel.length === 0, `8. twee vingers knijpen zoomt rond het midden${bekijken ? ' (Bekijken)' : ''}`, { z: b.z / a.z, k0, k1b, sel: b.sel });
  }
  await pg.evaluate(() => setViewMode(false, true));
  // 8. ook op het afdrukblad
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap');
  const pc = await pg.evaluate(() => { const r = document.querySelector('#pvPages .pv-wrap').getBoundingClientRect(); return [r.left + r.width * 0.4, r.top + Math.min(r.height * 0.4, 280)]; });
  const fr = () => pg.evaluate(([x, y]) => { const r = document.querySelector('#pvPages .pv-wrap').getBoundingClientRect(); return [(x - r.left) / r.width, (y - r.top) / r.height, r.width]; }, pc);
  const sc0 = await pg.evaluate(() => BLAD.zoom.schaal), f0 = await fr();
  await knijpen(pc[0], pc[1], 50, 100);
  const sc1 = await pg.evaluate(() => BLAD.zoom.schaal), f1 = await fr();
  ok(dicht(sc1 / sc0, 2, 0.05) && Math.abs(f1[0] - f0[0]) * f1[2] < 1.5 && Math.abs(f1[1] - f0[1]) * f1[2] < 1.5, '8. twee vingers knijpen op het afdrukblad zoomt rond het midden', { sc0, sc1, f0, f1 });
  // 3. spatie op een knop in het afdrukscherm drukt die knop in
  await pg.focus('#bwKnop'); await pg.keyboard.press('Space');
  ok(await pg.evaluate(() => BLAD.bewerken === true), '3. spatie op "Indeling aanpassen" (focus) drukt die knop in');
  // 4. knijpen in de indeling: het punt onder de aanwijzer blijft staan
  const ic = await pg.evaluate(() => { const r = document.querySelector('#pvPages .pv-wrap').getBoundingClientRect(); return [r.left + r.width * 0.25, r.top + r.height * 0.3]; });
  const fi = () => pg.evaluate(([x, y]) => { const r = document.querySelector('#pvPages .pv-wrap').getBoundingClientRect(); return [(x - r.left) / r.width, (y - r.top) / r.height, r.width]; }, ic);
  const g0 = await fi();
  for (let i = 0; i < 12; i++) await wielOp(pg, '#pvPages', ic[0], ic[1], { deltaY: -8, ctrlKey: true });
  const g1 = await fi();
  ok(g1[2] > g0[2] * 2 && Math.abs(g1[0] - g0[0]) * g1[2] < 1.5 && Math.abs(g1[1] - g0[1]) * g1[2] < 1.5, '4. knijpen in de indeling: het punt onder de aanwijzer schuift niet weg', { g0, g1 });
  await shot('indeling-geknepen');
  await pg.evaluate(() => document.activeElement.blur());
  await pg.click('#bwKnop'); await pg.click('#pvBack');
}

// 1. muiswiel of touchpad, bij elke schaal van Windows (100% tot 200%), en de instelling in het zoommenu
async function wielSchaal(br, basis){
  for (const dsf of [1, 1.25, 1.5, 1.75, 2]){
    const ctx = await br.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: dsf });
    await zaaiProject(ctx, basis); const fout = []; const pg = await openTekentafel(ctx, basis, fout);
    await pg.evaluate(() => fit()); const [mx, my] = await midden(pg); await pg.mouse.move(mx - 80, my - 40);
    const k0 = await naarKaart(pg, mx - 80, my - 40); let a = await staat(pg);
    for (let i = 0; i < 3; i++){ await pg.mouse.wheel(0, -100); await pg.waitForTimeout(80); }
    let b = await staat(pg); const k1 = await naarKaart(pg, mx - 80, my - 40);
    ok(dicht(b.z / a.z, 1.15 ** 3, 0.01) && dicht(k0[0], k1[0], 1) && dicht(k0[1], k1[1], 1), `1. schaal ${dsf * 100}%: drie wielklikken zoomen rond de aanwijzer`, { dsf, ratio: b.z / a.z });
    a = b; for (let i = 0; i < 6; i++) await pg.mouse.wheel(2.5, 1.75); b = await staat(pg);
    ok(dicht(b.z, a.z, 1e-9) && b.v.x > a.v.x, `1. schaal ${dsf * 100}%: twee vingers op het touchpad schuiven`);
    await pg.waitForTimeout(200); a = await staat(pg); await pg.mouse.wheel(0, -100); b = await staat(pg);   // losse wielklik na stilte
    ok(dicht(b.z / a.z, 1.15, 0.01), `1. schaal ${dsf * 100}%: een losse wielklik na een touchpadveeg zoomt`, b.z / a.z);
    // reeksen met naloop, 16 ms na elkaar: nooit zoomen, ook niet als er een rond getal langskomt
    const reeks = (dys) => pg.evaluate(([x, y, dys]) => new Promise(res => { let i = 0; const stap = () => { if (i >= dys.length) return setTimeout(res, 200);
      cv.dispatchEvent(new WheelEvent('wheel', { clientX: x, clientY: y, deltaY: dys[i++], bubbles: true, cancelable: true })); setTimeout(stap, 16); }; stap(); }), [mx - 80, my - 40, dys]);
    const win = []; for (let v = 141; v > 0.4; v *= 0.93) win.push(+(v / dsf).toFixed(4));
    a = await staat(pg); await reeks(win); b = await staat(pg);
    ok(dicht(b.z, a.z, 1e-9) && b.v.y > a.v.y, `1. schaal ${dsf * 100}%: touchpadnaloop van Windows (141 → 0,4) schuift alleen`, { n: win.length });
    a = b; await reeks([2, 6, 14, 30, 58, 98, 120, 98, 76, 60, 44, 30, 18, 9, 4, 2, 1]); b = await staat(pg);
    ok(dicht(b.z, a.z, 1e-9) && b.v.y > a.v.y, `1. schaal ${dsf * 100}%: touchpadveeg van de Mac (langs 98 en 120) schuift alleen`);
    a = b; await reeks([-100 / dsf, -100 / dsf, -100 / dsf]); b = await staat(pg);
    ok(dicht(b.z / a.z, 1.15 ** 3, 0.01), `1. schaal ${dsf * 100}%: snel draaien aan het wiel (gelijke klikken) zoomt`, b.z / a.z);
    for (const regels of [1, 5]){ a = await staat(pg); await reeks([-(100 / 3) * regels / dsf]); b = await staat(pg);
      ok(dicht(b.z / a.z, 1.15, 0.01), `1. schaal ${dsf * 100}%: Windows-muis op ${regels} regel${regels > 1 ? 's' : ''} per klik zoomt`, b.z / a.z); }
    if (dsf === 1){
      await pg.waitForTimeout(200); a = await staat(pg); await reeks([60, 48.5, 30]); b = await staat(pg);
      ok(dicht(b.z, a.z, 1e-9) && b.v.y > a.v.y, '1. snelle touchpadveeg die met 60 begint: schuiven, niet zoomen');
      await pg.waitForTimeout(200); a = await staat(pg); await reeks([-4.000244140625 * 3, -4.000244140625 * 3, -4.000244140625 * 3]); b = await staat(pg);
      ok(b.z > a.z * 0.99 && !dicht(b.z, a.z, 1e-9), '1. muiswiel van Chrome op de Mac (stappen van 4,000244) zoomt');
      // instelling: muiswiel schuift
      await pg.click('#zPct'); await pg.click('.navmenu button[data-m="wiel:schuif"]');
      a = await staat(pg); await pg.mouse.wheel(0, 100); b = await staat(pg);
      ok(dicht(b.z, a.z, 1e-9) && b.v.y > a.v.y && await pg.evaluate(() => localStorage.getItem('opg-muiswiel') === 'schuif'), '1. instelling "Muiswiel: schuiven": het wiel schuift (onthouden)');
      await pg.click('#zPct');
      ok(await pg.getAttribute('.navmenu button[data-m="wiel:schuif"]', 'aria-checked') === 'true', '1. het zoommenu toont welke instelling aan staat');
      await pg.screenshot({ path: process.env.SHOTS ? path.join(process.env.SHOTS, 'zoommenu-muiswiel-1280x800.png') : '/dev/null' }).catch(() => {});
      await pg.keyboard.press('Escape'); await pg.mouse.move(mx - 80, my - 40);
      await pg.keyboard.down('Control'); a = await staat(pg); await pg.mouse.wheel(0, -100); await pg.keyboard.up('Control'); b = await staat(pg);
      ok(b.z > a.z, '1. met "schuiven" zoomt Ctrl+scrollen nog steeds');
      await pg.click('#zPct'); await pg.click('.navmenu button[data-m="wiel:zoom"]'); await pg.mouse.move(mx - 80, my - 40);
      a = await staat(pg); await pg.mouse.wheel(0, -100); b = await staat(pg);
      ok(b.z > a.z, '1. terug naar "Muiswiel: zoomen"');
    }
    ok(fout.length === 0, `1. schaal ${dsf * 100}%: geen fouten`, fout);
    await ctx.close();
  }
}

async function ronde3(pg, ctx, W, H, shot){
  const doos = (pg, s) => pg.evaluate(s => { const e = document.querySelector(s); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width }; }, s);
  const raakt = (a, b) => a && b && a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;
  // 3. meldingen: midden boven de kaart, boven de zoomknoppen, nooit over knoppen
  await pg.evaluate(() => { cur = 0; renderTabs(); fit(); sel = []; render(); NAV.toast('Een wat langere melding om te kijken waar die komt te staan op een klein scherm met de zoomknoppen rechtsonder.', { ms: 8000 }); });
  let m = await doos(pg, '#navToast'); const zm = await doos(pg, '.zoom'), kaart = await doos(pg, '#cv');
  const knoppen = await pg.evaluate(() => [...document.querySelectorAll('button, .tab')].filter(b => b.getClientRects().length && !b.closest('#navToast')).map(b => { const r = b.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, n: b.id || b.textContent.trim().slice(0, 20) }; }));
  const overKnop = knoppen.filter(k => raakt(m, k)).map(k => k.n);
  ok(m && !raakt(m, zm) && dicht((m.l + m.r) / 2, (kaart.l + kaart.r) / 2, 2) && m.b <= zm.t - 8 && overKnop.length === 0, `3. melding (${W}x${H}): midden boven de kaart, boven de zoomknoppen, over geen enkele knop`, { m, zm, overKnop });
  await shot('melding-plaats');
  await pg.evaluate(() => { document.getElementById('navToast').hidden = true; });

  // 4. na Ctrl+Shift+V op een ander gebouwdeel: Ctrl+V legt de kopie verschoven neer, niet onzichtbaar erbovenop
  await pg.evaluate(() => { sel = ['s1']; render(); }); await pg.keyboard.press('Control+c');
  await pg.click('.tab[data-i="1"]'); await pg.waitForTimeout(50);
  await pg.keyboard.press('Control+Shift+v');
  for (let i = 0; i < 2; i++) await pg.keyboard.press('Control+v');
  let r = await pg.evaluate(() => P().symbols.filter(s => s.t === 'brandblusser').map(s => [s.x, s.y]));
  const uniek = new Set(r.map(String)).size;
  ok(r.length === 3 && uniek === 3 && r[0][0] === 400 && r[1][0] === 440 && r[1][1] === 440 && r[2][0] === 480, '4. Ctrl+V na plakken op dezelfde plek: verschoven, niet onzichtbaar erbovenop', r);
  await pg.keyboard.press('Control+Shift+v');
  r = await pg.evaluate(() => ({ n: P().symbols.filter(s => s.t === 'brandblusser').length, t: document.getElementById('navToast').textContent }));
  ok(r.n === 4, '4. Ctrl+Shift+V blijft precies op de plek plakken (zoals gevraagd)', r);
  await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z');
  ok(await pg.evaluate(() => P().symbols.length === 0), '4. Ctrl+Z haalt de plakacties weer weg');
  await pg.evaluate(() => { cur = 0; renderTabs(); fit(); sel = []; render(); });

  // 6. tablet: werkbalk met kopiëren en plakken, ook op een ander gebouwdeel op dezelfde plek
  { const lp = await naarScherm(pg, 1500, 950); await pg.touchscreen.tap(lp[0], lp[1]); } await pg.waitForTimeout(50);
  ok(await pg.evaluate(() => { const e = document.getElementById('aanraakBalk'); return !!e && !e.hidden && e.querySelector('[data-b="kopie"]').disabled; }), '6. tablet: werkbalk staat er; Kopiëren is uit zolang niets geselecteerd is');
  await pg.evaluate(() => { sel = ['s3']; render(); }); await pg.waitForTimeout(20);
  await pg.tap('#aanraakBalk [data-b="kopie"]');
  await pg.click('.tab[data-i="1"]'); await pg.waitForTimeout(50);
  await pg.tap('#aanraakBalk [data-b="plek"]');
  r = await pg.evaluate(() => P().symbols.map(s => [s.t, s.x, s.y]));
  ok(r.length === 1 && r[0][0] === 'ehbo' && r[0][1] === 1200 && r[0][2] === 650, '6. tablet: Kopiëren en "Op dezelfde plek" via de werkbalk', r);
  await pg.tap('#aanraakBalk [data-b="plak"]');
  r = await pg.evaluate(() => P().symbols.map(s => [s.x, s.y]));
  ok(r.length === 2 && r[1][0] !== r[0][0], '6. tablet: Plakken via de werkbalk komt er niet bovenop', r);
  await pg.tap('#aanraakBalk [data-b="alles"]');
  ok(await pg.evaluate(() => sel.length >= 2), '6. tablet: Alles selecteren via de werkbalk');
  await shot('aanraakbalk-selectie');
  await pg.tap('#aanraakBalk [data-b="del"]');
  ok(await pg.evaluate(() => P().symbols.length === 0 && P().walls.segs.length === 4), '6. tablet: Verwijderen via de werkbalk (vergrendelde muren blijven)', await pg.evaluate(() => [P().symbols.length, P().walls.segs.length]));
  await pg.keyboard.press('Control+z');
  await pg.evaluate(() => { const p = P(); p.symbols = []; cur = 0; renderTabs(); fit(); sel = []; render(); });
  await pg.tap('#aanraakBalk [data-b="hand"]');
  ok(await pg.evaluate(() => tool === 'hand' && document.querySelector('#aanraakBalk [data-b="hand"]').getAttribute('aria-pressed') === 'true'), '6. tablet: de knop Schuiven zet de hand aan');
  await pg.tap('#aanraakBalk [data-b="select"]');
  ok(await pg.evaluate(() => tool === 'select'), '6. tablet: terug naar Selecteren');

  // 1. afdrukscherm: niet de lege ruimte in schuiven; Ctrl+0 zet alles terug
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap'); await pg.waitForTimeout(50);
  const blad = () => pg.evaluate(() => { const b = document.getElementById('pvPages'), r = document.querySelector('#pvPages .pv-wrap').getBoundingClientRect(), q = b.getBoundingClientRect();
    return { x: Math.round(r.left - q.left), y: Math.round(r.top - q.top), b: Math.round(r.bottom - q.top), h: b.clientHeight, sc: BLAD.zoom.schaal }; });
  for (const indeling of [false, true]){
    if (indeling){ await pg.click('#bwKnop'); await pg.evaluate(() => document.activeElement.blur()); await pg.waitForTimeout(200); }
    // in de lijst schuift het muiswiel; in de indeling zoomt het muiswiel, daar schuift het touchpad (geen rond getal)
    const dy = indeling ? 37.3 : 66.67;
    const naam = indeling ? 'Indeling aanpassen' : 'lijst';
    const b0 = await blad(); const c = await pg.evaluate(() => { const r = document.getElementById('pvPages').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
    for (let i = 0; i < 10; i++) await wielOp(pg, '#pvPages', c[0], c[1], { deltaY: -dy });
    let b1 = await blad();
    ok(dicht(b1.y, b0.y, 1) && dicht(b1.x, b0.x, 1), `1. ${naam}: bovenaan 10× omhoog scrollen schuift het blad niet de lege ruimte in`, { b0, b1 });
    for (let i = 0; i < 30; i++) await wielOp(pg, '#pvPages', c[0], c[1], { deltaY: dy });
    b1 = await blad();
    ok(b1.b >= Math.min(b0.b, b1.h) - 25, `1. ${naam}: ook onderaan stopt het schuiven bij de rand`, { b0, b1 });
    // ingezoomd: slepen met spatie kan niet voorbij de rand van het blad
    await pg.evaluate(() => BLAD.zoom.zet(2)); await pg.waitForTimeout(30);
    await pg.mouse.move(c[0], c[1]); await pg.keyboard.down('Space'); await pg.mouse.down(); await pg.mouse.move(c[0] + 3000, c[1] + 3000, { steps: 6 }); await pg.mouse.up(); await pg.keyboard.up('Space');
    b1 = await blad();
    ok(b1.x <= 30 && b1.y <= 30 && b1.x >= 0 && b1.y >= 0, `1. ${naam}: ingezoomd slepen stopt bij de linkerbovenhoek van het blad`, b1);
    await pg.keyboard.press('Control+0'); await pg.waitForTimeout(30);
    b1 = await blad();
    ok(dicht(b1.y, b0.y, 1) && dicht(b1.x, b0.x, 1) && dicht(b1.sc, b0.sc, 1e-6), `1. ${naam}: Ctrl+0 zet zoom en plek terug`, { b0, b1 });
  }
  // 5. tablet, indeling: een knijpbeweging die op een blok begint, laat het blok staan
  const cdp = await ctx.newCDPSession(pg);
  const blokId = await pg.evaluate(() => BLAD.sjabloon(false).blokken.find(x => x.type === 'legenda').id);
  const voor = await pg.evaluate(id => { const b = BLAD.sjabloon(false).blokken.find(x => x.id === id); return { x: b.x, y: b.y, u: undoStack.length }; }, blokId);
  const bb = await pg.locator(`#pvPages .bb[data-b="${blokId}"]`).boundingBox();
  const f1 = { x: bb.x + 10, y: bb.y + 10, id: 1 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [f1] });
  for (let i = 1; i <= 3; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...f1, x: f1.x + 8 * i, y: f1.y + 5 * i }] });
  const tussen = await pg.evaluate(id => { const b = BLAD.sjabloon(false).blokken.find(x => x.id === id); return { x: b.x, y: b.y }; }, blokId);
  const f1b = { ...f1, x: f1.x + 24, y: f1.y + 15 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [f1b, { x: f1b.x + 120, y: f1b.y + 40, id: 2 }] });
  for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ ...f1b, x: f1b.x - 10 * i }, { x: f1b.x + 120 + 10 * i, y: f1b.y + 40, id: 2 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const na = await pg.evaluate(id => { const b = BLAD.sjabloon(false).blokken.find(x => x.id === id); return { x: b.x, y: b.y, u: undoStack.length, sc: BLAD.zoom.schaal }; }, blokId);
  ok((tussen.x !== voor.x || tussen.y !== voor.y) && na.x === voor.x && na.y === voor.y && na.u === voor.u, '5. tablet, indeling: knijpen dat op een blok begint zet het blok terug (geen stap in Ongedaan maken)', { voor, tussen, na });
  await shot('indeling-na-knijpen');
  await pg.click('#bwKnop'); await pg.click('#pvBack');
}

async function scenario(br, basis, W, H, shots){
  const ctx = await br.newContext({ viewport: { width: W, height: H }, hasTouch: true });
  await zaaiProject(ctx, basis);
  const pagefouten = [];
  const pg = await openTekentafel(ctx, basis, pagefouten);
  const shot = async naam => { if (shots) await pg.screenshot({ path: path.join(shots, `${naam}-${W}x${H}.png`) }); };
  const [mx, my] = await midden(pg);
  await pg.evaluate(() => fit());

  console.log(`\n== ${W}x${H}: 4. touchpad schuift, knijpen en Ctrl+scrollen zoomen rond de aanwijzer`);
  let a = await staat(pg);
  await wiel(pg, mx, my, { deltaX: 30.5, deltaY: 20.25 });
  let b = await staat(pg);
  ok(dicht(b.z, a.z, 1e-9) && b.v.x > a.v.x && b.v.y > a.v.y, 'twee vingers schuiven verschuift (zoom blijft)', [a.z, b.z]);
  await pg.waitForTimeout(350);
  const punt = [mx - 120, my - 60], kaart0 = await naarKaart(pg, ...punt);
  a = await staat(pg);
  await wiel(pg, punt[0], punt[1], { deltaY: -12, ctrlKey: true });
  b = await staat(pg); let kaart1 = await naarKaart(pg, ...punt);
  ok(b.z > a.z && dicht(kaart0[0], kaart1[0], 0.5) && dicht(kaart0[1], kaart1[1], 0.5), 'knijpen zoomt in rond de aanwijzer', { z: [a.z, b.z], kaart0, kaart1 });
  ok(dicht(b.z / a.z, Math.exp(0.12), 1e-6), 'knijpen is vloeiend (klein stapje)', b.z / a.z);
  await wiel(pg, punt[0], punt[1], { deltaY: 100, ctrlKey: true });
  const c = await staat(pg); kaart1 = await naarKaart(pg, ...punt);
  ok(c.z < b.z && dicht(kaart0[0], kaart1[0], 0.5), 'Ctrl+muiswiel zoomt uit rond de aanwijzer', [b.z, c.z]);
  await pg.waitForTimeout(350);
  await wiel(pg, punt[0], punt[1], { deltaY: -100 });
  const d = await staat(pg); kaart1 = await naarKaart(pg, ...punt);
  ok(d.z > c.z && dicht(kaart0[0], kaart1[0], 0.5), 'gewoon muiswiel zoomt (zoals voorheen) rond de aanwijzer', [c.z, d.z]);
  await pg.waitForTimeout(350);
  a = await staat(pg);
  await wiel(pg, mx, my, { deltaY: 100, shiftKey: true });
  b = await staat(pg);
  ok(dicht(b.z, a.z, 1e-9) && b.v.x > a.v.x && dicht(b.v.y, a.v.y, 1e-6), 'Shift+muiswiel schuift opzij', [a.v, b.v]);
  // echte muis van Playwright (Ctrl ingedrukt) gaat via dezelfde weg
  await pg.waitForTimeout(350);
  a = await staat(pg); await pg.mouse.move(mx, my); await pg.keyboard.down('Control'); await pg.mouse.wheel(0, -100); await pg.keyboard.up('Control'); await pg.waitForTimeout(100);
  b = await staat(pg);
  ok(b.z > a.z, 'Ctrl+scrollen met de echte muis zoomt in', [a.z, b.z]);

  console.log(`== ${W}x${H}: 5. zoomtoetsen en het zoompercentage`);
  await pg.evaluate(() => fit()); const fitZ = (await staat(pg)).z;
  ok((await staat(pg)).pct === Math.round(fitZ * 100) + '%', 'het percentage toont de zoom', [(await staat(pg)).pct, fitZ]);
  await pg.mouse.move(mx, my);
  await pg.keyboard.press('Control+Equal'); a = await staat(pg);
  ok(dicht(a.z, fitZ * 1.3, 1e-6), 'Ctrl + zoomt in', [fitZ, a.z]);
  await pg.keyboard.press('Control+Minus'); await pg.keyboard.press('Control+Minus'); b = await staat(pg);
  ok(dicht(b.z, fitZ / 1.3, 1e-6), 'Ctrl − zoomt uit', [fitZ, b.z]);
  await pg.keyboard.press('Control+0'); b = await staat(pg);
  ok(dicht(b.z, fitZ, 1e-9), 'Ctrl 0 = passend', [fitZ, b.z]);
  // iets ver buiten de tekening: Shift+1 brengt alles in beeld
  await pg.evaluate(() => { P().symbols.push({ id: 'sver', t: 'ehbo', x: 3000, y: 1500 }); render(); });
  await pg.keyboard.press('Shift+Digit1'); await pg.waitForTimeout(50);
  const zicht = await pg.evaluate(() => { const r = cv.getBoundingClientRect(), e = cv.querySelector('[data-id="sver"]').getBoundingClientRect(), z = cv.querySelector('[data-id="s1"]').getBoundingClientRect();
    return e.left >= r.left && e.right <= r.right && e.top >= r.top && e.bottom <= r.bottom && z.left >= r.left; });
  ok(zicht, 'Shift+1 brengt alles in beeld (ook buiten de tekening)');
  await pg.evaluate(() => { P().symbols = P().symbols.filter(s => s.id !== 'sver'); sel = ['s3']; render(); });
  await pg.keyboard.press('Shift+Digit2'); await pg.waitForTimeout(50);
  const naarSel = await pg.evaluate(() => { const r = cv.getBoundingClientRect(), e = cv.querySelector('[data-id="s3"]').getBoundingClientRect();
    return { dx: (e.left + e.right) / 2 - (r.left + r.width / 2), dy: (e.top + e.bottom) / 2 - (r.top + r.height / 2), z: NAV.zoomNu() }; });
  ok(Math.abs(naarSel.dx) < 3 && Math.abs(naarSel.dy) < 30 && naarSel.z > fitZ * 2, 'Shift+2 zoomt naar de selectie', naarSel);
  // menu van het percentage
  await pg.click('#zPct'); await pg.waitForSelector('.navmenu');
  ok(await pg.locator('.navmenu button').count() >= 8, 'het percentage opent een menu');
  await shot('zoommenu');
  await pg.click('.navmenu button[data-m="100"]');
  b = await staat(pg);
  ok(dicht(b.z, 1, 1e-9) && b.pct === '100%' && !(await pg.locator('.navmenu').count()), '100% uit het menu', b);
  await pg.click('#zPct'); await pg.keyboard.press('Escape');
  ok(!(await pg.locator('.navmenu').count()) && (await staat(pg)).sel.length === 1, 'Esc sluit het menu en laat de selectie staan');
  // niet in een tekstveld
  await pg.evaluate(() => fit()); a = await staat(pg);
  // op een tablet (aanraakscherm tot 1100 px) staat het zoekveld in het paneel Gereedschap (js/werkruimte.js)
  const smal = await pg.evaluate(() => typeof WERKRUIMTE !== 'undefined' && WERKRUIMTE.smal()); if (smal){ await pg.click('#wrLinks'); await pg.waitForTimeout(250); }
  await pg.focus('#q'); await pg.keyboard.press('Control+Equal'); await pg.keyboard.press('Shift+Digit1');
  b = await staat(pg);
  ok(dicht(a.z, b.z, 1e-9) && (await pg.inputValue('#q')) === '!', 'zoomtoetsen werken niet in een tekstveld (daar typ je gewoon)', [a.z, b.z]);
  await pg.fill('#q', ''); await pg.evaluate(() => document.activeElement.blur());
  if (smal){ await pg.evaluate(() => WERKRUIMTE.zet('links', false)); await pg.waitForTimeout(300); }

  console.log(`== ${W}x${H}: 7. selecteren zoals in elke tekenapp`);
  await pg.evaluate(() => { fit(); sel = []; render(); });
  const s1 = await naarScherm(pg, 350, 350), s2 = await naarScherm(pg, 650, 520);
  await pg.mouse.move(s1[0], s1[1]); await pg.mouse.down(); await pg.mouse.move((s1[0] + s2[0]) / 2, (s1[1] + s2[1]) / 2, { steps: 3 }); await pg.mouse.move(s2[0], s2[1], { steps: 3 });
  ok(await pg.evaluate(() => drag && drag.k === 'box' && !!cv.querySelector('#WO rect')), 'slepen op een lege plek tekent een selectiekader');
  await shot('selectiekader');
  a = await staat(pg); await pg.mouse.up(); b = await staat(pg);
  ok(JSON.stringify(b.sel.slice().sort()) === JSON.stringify(['r1', 's1', 's2']) && dicht(a.v.x, b.v.x, 1e-9), 'het kader selecteert wat het raakt (symbolen en de route die erdoor loopt), de kaart schuift niet', b.sel);
  const tip = () => pg.evaluate(() => { const t = document.getElementById('navToast'); return t && !t.hidden ? t.textContent : ''; });
  ok(/Slepen selecteert\. Schuiven: spatie ingedrukt houden, middelste muisknop, of kies de hand \(H\)/.test(await tip()), '2. de eerste keer slepen: korte uitleg hoe schuiven nu gaat');
  await shot('uitleg-eerste-kader');
  await pg.waitForTimeout(3000);
  ok(/Slepen selecteert/.test(await tip()) && !/Slepen selecteert/.test(await pg.textContent('#hint')), '2. de hulpregel overschrijft de uitleg niet (na 3 s nog zichtbaar)');
  await pg.click('#navToast button');
  await pg.mouse.move(s1[0], s1[1]); await pg.mouse.down(); await pg.mouse.move(s2[0], s2[1], { steps: 4 }); await pg.mouse.up();
  ok(!(await tip()), '2. de uitleg komt maar één keer');
  const t1 = await naarScherm(pg, 850, 250), t2 = await naarScherm(pg, 1250, 700);
  await pg.keyboard.down('Shift'); await pg.mouse.move(t1[0], t1[1]); await pg.mouse.down(); await pg.mouse.move(t2[0], t2[1], { steps: 4 }); await pg.mouse.up(); await pg.keyboard.up('Shift');
  b = await staat(pg);
  ok(['r1', 's1', 's2', 's3', 'l1', 'o1'].every(id => b.sel.includes(id)), 'Shift+slepen voegt toe', b.sel);
  const p2 = await naarScherm(pg, 600, 400);
  await pg.keyboard.down('Shift'); await pg.mouse.click(p2[0], p2[1]); await pg.keyboard.up('Shift');
  b = await staat(pg);
  ok(!b.sel.includes('s2') && b.sel.includes('s1'), 'Shift+klik haalt eruit', b.sel);
  const leeg = await naarScherm(pg, 1500, 950);
  await pg.mouse.click(leeg[0], leeg[1]); b = await staat(pg);
  ok(b.sel.length === 0, 'klik op een lege plek heft de selectie op', b.sel);
  // spatie + slepen verschuift, met een handje
  await pg.evaluate(() => { sel = ['s1']; render(); });
  await pg.mouse.move(mx, my); await pg.keyboard.down('Space');
  const hand = await pg.evaluate(() => [cv.classList.contains('ruimte'), getComputedStyle(cv).cursor]);
  ok(hand[0] && hand[1] === 'grab', 'spatie ingedrukt: aanwijzer wordt een handje', hand);
  a = await staat(pg); await pg.mouse.down(); await pg.mouse.move(mx + 80, my + 40, { steps: 4 });
  const greep = await pg.evaluate(() => getComputedStyle(cv).cursor);
  await pg.mouse.up(); await pg.keyboard.up('Space'); b = await staat(pg);
  ok(b.v.x < a.v.x && b.v.y < a.v.y && JSON.stringify(b.sel) === '["s1"]' && greep === 'grabbing', 'spatie+slepen verschuift de kaart (selectie blijft)', { a: a.v, b: b.v, greep });
  ok(!(await pg.evaluate(() => cv.classList.contains('ruimte'))), 'spatie los: handje weg');
  // middelste muisknop
  a = await staat(pg); await pg.mouse.move(mx, my); await pg.mouse.down({ button: 'middle' }); await pg.mouse.move(mx - 60, my - 30, { steps: 3 }); await pg.mouse.up({ button: 'middle' }); b = await staat(pg);
  ok(b.v.x > a.v.x && b.v.y > a.v.y && JSON.stringify(b.sel) === '["s1"]', 'middelste muisknop verschuift', [a.v, b.v]);
  // tablet: met een vinger slepen verschuift nog steeds (geen selectiekader)
  { const cdp = await ctx.newCDPSession(pg); a = await staat(pg);
    const t = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const t1 = await naarScherm(pg, 350, 350), t2 = await naarScherm(pg, 650, 450);
    await t('touchStart', t1[0], t1[1]); for (let i = 1; i <= 4; i++) await t('touchMove', t1[0] + (t2[0] - t1[0]) * i / 4, t1[1] + (t2[1] - t1[1]) * i / 4); await t('touchEnd');
    b = await staat(pg);
    ok(dicht(b.v.x, a.v.x, 1e-9) && JSON.stringify(b.sel.slice().sort()) === '["s1","s2"]', '6. tablet, Selecteren: een vinger trekt een selectiekader', [a.v, b.v, b.sel]);
    ok(await pg.evaluate(() => { const e = document.getElementById('aanraakBalk'); return !!e && !e.hidden; }), '6. tablet: de werkbalk voor selecteren en kopiëren staat in beeld');
    await shot('aanraakbalk');
    await pg.evaluate(() => setTool('hand')); a = await staat(pg);
    await t('touchStart', mx, my); for (let i = 1; i <= 4; i++) await t('touchMove', mx + 20 * i, my + 10 * i); await t('touchEnd');
    b = await staat(pg);
    ok(b.v.x < a.v.x && b.v.y < a.v.y, '6. tablet, Schuiven: een vinger schuift de kaart', [a.v, b.v]);
    await pg.evaluate(() => { setTool('select'); sel = ['s1']; render(); }); }
  // muren op slot: klik op een muur meldt dat nog steeds
  const mw = await naarScherm(pg, 800, 800);
  await pg.mouse.click(mw[0], mw[1]);
  ok(/op slot/.test(await pg.textContent('#hint')), 'klik op een muur op slot geeft nog de melding');
  // Bekijken: slepen verschuift nog steeds
  await pg.evaluate(() => setViewMode(true)); await pg.waitForTimeout(50); a = await staat(pg);
  await pg.mouse.move(mx, my); await pg.mouse.down(); await pg.mouse.move(mx + 50, my, { steps: 3 }); await pg.mouse.up(); b = await staat(pg);
  ok(b.v.x < a.v.x, 'in Bekijken verschuift slepen de kaart');
  await pg.keyboard.press('Control+Equal'); ok((await staat(pg)).z > b.z, 'zoomtoetsen werken ook in Bekijken');
  await pg.evaluate(() => setViewMode(false)); await pg.waitForTimeout(50);

  console.log(`== ${W}x${H}: 6. kopiëren en plakken`);
  await pg.evaluate(() => { fit(); sel = ['s1', 'r1']; render(); });
  const und0 = await pg.evaluate(() => undoStack.length);
  await pg.keyboard.press('Control+c');
  ok(/gekopieerd/.test(await pg.textContent('#hint')), 'Ctrl+C kopieert (met uitleg)');
  await pg.keyboard.press('Control+v');
  let plak = await pg.evaluate(() => ({ n: P().symbols.length, r: P().routes.length, sel: sel.slice(), s: sel.map(id => findEl(id)[1]), undo: undoStack.length, tool }));
  const ps = plak.s.find(e => e.t === 'brandblusser'), pr = plak.s.find(e => e.pts);
  ok(plak.n === 4 && plak.r === 2 && plak.sel.length === 2 && !plak.sel.includes('s1') && ps.x === 440 && ps.y === 440 && pr.pts[0][0] === 340, 'Ctrl+V plakt een kopie, iets verschoven, en selecteert die', plak);
  ok(plak.undo === und0 + 1, 'plakken is één stap in Ongedaan maken', [und0, plak.undo]);
  await pg.keyboard.press('Control+v');
  plak = await pg.evaluate(() => sel.map(id => findEl(id)[1]).find(e => e.t === 'brandblusser'));
  ok(plak.x === 480, 'nog een keer Ctrl+V: weer een stukje verder', plak);
  await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z');
  ok(await pg.evaluate(() => P().symbols.length === 3 && P().routes.length === 1), 'Ctrl+Z haalt het plakken weg');
  // knippen en terugplakken op dezelfde plek
  await pg.evaluate(() => { sel = ['s2']; render(); });
  await pg.keyboard.press('Control+x');
  ok(await pg.evaluate(() => !P().symbols.some(s => s.id === 's2')) && /geknipt/.test(await pg.textContent('#hint')), 'Ctrl+X knipt');
  await pg.keyboard.press('Control+v');
  ok(await pg.evaluate(() => P().symbols.some(s => s.t === 'slanghaspel' && s.x === 600 && s.y === 400)), 'na knippen plakt Ctrl+V op de oude plek');
  // op dezelfde plek op een andere verdieping, met deur (op de muur die daar ligt) en ophanglocatie
  await pg.evaluate(() => { wallEdit = true; sel = ['s1', 'd1', 'o1', 'l1']; render(); });
  await pg.keyboard.press('Control+c');
  await pg.click('.tab[data-i="1"]'); await pg.waitForTimeout(50);
  await pg.keyboard.press('Control+Shift+v');
  plak = await pg.evaluate(() => ({ deel: P().name, s: P().symbols.map(s => [s.t, s.x, s.y]), d: P().openings.map(o => [o.seg, o.pos, o.w]), o: P().locations.map(o => [o.name, o.x, o.y]), l: P().labels.map(l => [l.text, l.x, l.y]), sel: sel.length }));
  ok(plak.deel === 'Eerste verdieping' && JSON.stringify(plak.s) === '[["brandblusser",400,400]]' && JSON.stringify(plak.l) === '[["Kantine",1000,300]]', 'Ctrl+Shift+V plakt op dezelfde plek op een andere verdieping', plak);
  ok(plak.d.length === 1 && plak.d[0][0] === 'v1' && dicht(plak.d[0][1], 0.5, 1e-6), 'een losse deur komt op de muur die daar ligt', plak.d);
  ok(plak.o.length === 1 && plak.o[0][0] === 'Eerste verdieping – locatie 1', 'een ophanglocatie krijgt de naam van deze verdieping', plak.o);
  ok(plak.sel === 4, 'wat geplakt is, is geselecteerd');
  await pg.keyboard.press('Control+z');
  ok(await pg.evaluate(() => !P().symbols.length && !P().openings.length && !P().locations.length), 'Ctrl+Z op de andere verdieping haalt alles in één keer weg');
  // muren meekopiëren: deur blijft op de gekopieerde muur
  await pg.click('.tab[data-i="0"]'); await pg.waitForTimeout(50);
  await pg.evaluate(() => { sel = ['h1', 'd1']; render(); });
  await pg.keyboard.press('Control+c'); await pg.keyboard.press('Control+v');
  plak = await pg.evaluate(() => { const ns = sel.map(id => findEl(id)); const seg = ns.find(x => x[0] === 'segs'), op = ns.find(x => x[0] === 'openings'); return { seg: seg && seg[1].id, op: op && op[1].seg, segs: P().walls.segs.length }; });
  ok(plak.seg && plak.op === plak.seg && plak.segs === 5, 'muur met deur: de kopie van de deur zit op de kopie van de muur', plak);
  await pg.keyboard.press('Control+z');
  // rechtermuisknop
  await pg.evaluate(() => { sel = []; render(); });
  const rk = await naarScherm(pg, 1200, 650);
  await pg.mouse.click(rk[0], rk[1], { button: 'right' });
  ok(await pg.locator('.navmenu').count() === 1 && await pg.evaluate(() => JSON.stringify(sel) === '["s3"]'), 'rechtermuisknop op een symbool: menu, en het symbool is geselecteerd');
  await shot('rechtermuisknop');
  await pg.click('.navmenu button[data-m="kopie"]');
  const hier = await naarScherm(pg, 500, 650);
  await pg.mouse.click(hier[0], hier[1], { button: 'right' });
  await pg.click('.navmenu button[data-m="hier"]');
  plak = await pg.evaluate(() => sel.map(id => findEl(id)[1]));
  ok(plak.length === 1 && plak[0].t === 'ehbo' && dicht(plak[0].x, 500, 4) && dicht(plak[0].y, 650, 4), '"Hier plakken" zet het waar je klikte', plak);
  await pg.keyboard.press('Control+z');
  // Ctrl+D werkt nog, Ctrl+V niet in een tekstveld
  await pg.evaluate(() => { sel = ['s3']; render(); });
  await pg.keyboard.press('Control+d');
  ok(await pg.evaluate(() => P().symbols.length === 4), 'Ctrl+D dupliceert nog steeds');
  await pg.keyboard.press('Control+z');
  await pg.evaluate(() => { sel = ['l1']; render(); });
  if (smal){ await pg.click('#wrRechts'); await pg.waitForTimeout(250); }   // tablet: de eigenschappen staan in het paneel Eigenschappen
  await pg.waitForSelector('#pText');
  await pg.focus('#pText'); await pg.keyboard.press('Control+a'); await pg.keyboard.press('Control+c'); await pg.keyboard.press('Control+v');
  ok(await pg.evaluate(() => P().labels.length === 1 && P().symbols.length === 3), 'in een tekstveld doen Ctrl+C en Ctrl+V niets met de tekening');
  await pg.evaluate(() => document.activeElement.blur());
  if (smal){ await pg.evaluate(() => WERKRUIMTE.zet('rechts', false)); await pg.waitForTimeout(300); }
  // brandweerversie: niet tussen de versies plakken
  await pg.evaluate(() => { sel = ['s1']; render(); });
  await pg.keyboard.press('Control+c');
  await pg.evaluate(() => setMode('cal')); await pg.waitForTimeout(50);
  const calVoor = await pg.evaluate(() => P().symbols.length);
  await pg.keyboard.press('Control+v');
  ok(await pg.evaluate(n => P().symbols.length === n, calVoor) && /brandweer|ontruimingsplattegrond/.test(await pg.textContent('#hint')), 'niet plakken van de ontruimingsplattegrond in de brandweerversie (met uitleg)');
  await pg.evaluate(() => setMode('ontr')); await pg.waitForTimeout(50);

  console.log(`== ${W}x${H}: 3. zoomen op het afdrukblad`);
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap');
  const pv = () => pg.evaluate(() => ({ sc: BLAD.zoom.schaal, vast: BLAD.zoom.vast, pct: document.getElementById('pvZoom').textContent, sl: document.getElementById('pvPages').scrollLeft, st: document.getElementById('pvPages').scrollTop }));
  let q0 = await pv();
  ok(q0.vast === null && q0.pct === Math.round(q0.sc * 100) + '%', 'afdrukscherm: passend, met percentage', q0);
  const bx = await pg.evaluate(() => { const r = document.querySelector('#pvPages .pv-wrap').getBoundingClientRect(); return [r.left + r.width * 0.3, r.top + Math.min(r.height * 0.3, 300)]; });
  const fr = () => pg.evaluate(([x, y]) => { const r = document.querySelector('#pvPages .pv-wrap').getBoundingClientRect(); return [(x - r.left) / r.width, (y - r.top) / r.height]; }, bx);
  let f0 = await fr();
  await wielOp(pg, '#pvPages', bx[0], bx[1], { deltaY: -20, ctrlKey: true });
  let q1 = await pv(), f1 = await fr();
  // zolang het blad smaller is dan het scherm blijft het horizontaal in het midden; verticaal blijft het punt staan
  ok(q1.sc > q0.sc && dicht(f0[0], f1[0], 0.002) && dicht(f0[1], f1[1], 0.002), '4. knijpen op het blad (passend) zoomt precies rond de aanwijzer, ook opzij', { q0, q1, f0, f1 });
  { const f2 = await fr(); for (let i = 0; i < 8; i++) await wielOp(pg, '#pvPages', bx[0], bx[1], { deltaY: -6.5, ctrlKey: true }); const f3 = await fr();
    const px = await pg.evaluate(() => document.querySelector('#pvPages .pv-wrap').getBoundingClientRect().width);
    ok(Math.abs(f3[0] - f2[0]) * px < 1.5 && Math.abs(f3[1] - f2[1]) * px < 1.5, '4. acht knijpstapjes: het punt onder de aanwijzer schuift minder dan 1,5 px', { f2, f3 }); }
  await pg.keyboard.press('Shift+Digit0'); ok((await pv()).sc === 1, '4. Shift+0 = 100% op het blad');
  await pg.keyboard.press('Control+0');
  await pg.evaluate(() => BLAD.zoom.zet(2)); f0 = await fr();
  await wielOp(pg, '#pvPages', bx[0], bx[1], { deltaY: -15, ctrlKey: true }); q1 = await pv(); f1 = await fr();
  ok(q1.sc > 2 && dicht(f0[0], f1[0], 0.002) && dicht(f0[1], f1[1], 0.002), 'ingezoomd blijft het punt onder de aanwijzer precies staan', { q1, f0, f1 });
  await shot('afdrukblad-ingezoomd');
  await pg.keyboard.press('Control+Equal'); q1 = await pv();
  await pg.keyboard.press('Control+0'); let q2 = await pv();
  ok(q2.vast === null && dicht(q2.sc, q0.sc, 1e-9), 'Ctrl 0 op het blad = passend', q2);
  await pg.click('#pvZoom'); await pg.click('.navmenu button[data-m="100"]'); q2 = await pv();
  ok(q2.sc === 1 && q2.pct === '100%', '100% (ware grootte) uit het menu op het blad', q2);
  await pg.evaluate(() => { const b = document.getElementById('pvPages'); b.scrollLeft = 0; b.scrollTop = 0; }); q2 = await pv();
  const sl0 = q2; await pg.mouse.move(W / 2, H / 2); await pg.keyboard.down('Space'); await pg.mouse.down(); await pg.mouse.move(W / 2 - 100, H / 2 - 120, { steps: 4 }); await pg.mouse.up(); await pg.keyboard.up('Space'); q2 = await pv();
  ok(q2.sl >= sl0.sl && dicht(q2.st - sl0.st, 120, 2), 'spatie+slepen verschuift het blad', [sl0, q2]);
  ok(await pg.evaluate(() => !document.getElementById('printView').hidden), 'spatie in het afdrukscherm doet verder niets');
  await pg.keyboard.press('Shift+Digit1'); q2 = await pv(); ok(q2.vast === null, 'Shift+1 op het blad = passend');
  // indeling aanpassen: blok kiezen, Shift+2, slepen klopt in mm, Ctrl+Z blijft werken
  await pg.click('#bwKnop'); await pg.waitForSelector('.pv-wrap.bw');
  const fitB = (await pv()).sc;
  const blokId = await pg.evaluate(() => { const T = BLAD.sjabloon(false), b = T.blokken.find(x => x.type === 'legenda'); return b.id; });
  const noordId = await pg.evaluate(() => BLAD.sjabloon(false).blokken.find(x => x.type === 'noord').id);
  await pg.click(`#pvPages .bb[data-b="${noordId}"]`, { position: { x: 5, y: 5 } });
  await pg.keyboard.press('Shift+Digit2'); q2 = await pv();
  const nb = await pg.evaluate(id => { const r = document.getElementById('pvPages').getBoundingClientRect(), e = document.querySelector(`#pvPages .bb[data-b="${id}"]`).getBoundingClientRect();
    return [e.left + e.width / 2 - (r.left + r.width / 2), e.top + e.height / 2 - (r.top + r.height / 2)]; }, noordId);
  ok(q2.sc > fitB * 2 && Math.abs(nb[0]) < 20 && Math.abs(nb[1]) < 20, 'Shift+2 zoomt naar het gekozen blok (in het midden)', [fitB, q2.sc, nb]);
  await pg.keyboard.press('Control+0'); await pg.waitForTimeout(30);
  await wielOp(pg, '#pvPages', W / 2 - 150, H / 2, { deltaY: -100 }); q2 = await pv();
  ok(q2.sc > fitB, 'in de indeling zoomt het muiswiel, zoals op de tekentafel', [fitB, q2.sc]);
  await pg.click('#pvZoom'); await pg.click('.navmenu button[data-m="200"]');
  await pg.click(`#pvPages .bb[data-b="${blokId}"]`, { position: { x: 5, y: 5 } });
  const voor = await pg.evaluate(id => { const b = BLAD.sjabloon(false).blokken.find(x => x.id === id); return { x: b.x, y: b.y, u: undoStack.length }; }, blokId);
  const el = await pg.locator(`#pvPages .bb[data-b="${blokId}"]`).boundingBox();
  const sx = Math.min(el.x + 20, W - 400), sy = Math.min(el.y + 10, H - 60);
  await pg.mouse.move(sx, sy); await pg.mouse.down(); await pg.mouse.move(sx + 76, sy + 38, { steps: 5 }); await pg.mouse.up();
  const na = await pg.evaluate(id => { const b = BLAD.sjabloon(false).blokken.find(x => x.id === id); return { x: b.x, y: b.y, u: undoStack.length }; }, blokId);
  const mm = 76 / (96 / 25.4 * 2);
  ok(dicht(na.x - voor.x, mm, 1.01) && dicht(na.y - voor.y, mm / 2, 1.01) && na.u === voor.u + 1, 'ingezoomd een blok slepen verschuift het juiste aantal mm (één stap)', { voor, na, mm });
  ok((await pv()).sc === 2, 'na het slepen blijft de zoom staan');
  await pg.mouse.move(W / 2, H / 2); const sp0 = await pv(); await pg.keyboard.down('Space'); await pg.mouse.down(); await pg.mouse.move(W / 2 + 50, H / 2 + 50, { steps: 3 }); await pg.mouse.up(); await pg.keyboard.up('Space');
  const na2 = await pg.evaluate(id => { const b = BLAD.sjabloon(false).blokken.find(x => x.id === id); return { x: b.x, y: b.y }; }, blokId);
  ok(na2.x === na.x && na2.y === na.y && ((await pv()).sl !== sp0.sl || (await pv()).st !== sp0.st), 'spatie+slepen in de indeling verschuift het blad, niet het blok');
  await pg.keyboard.press('Control+z');
  const terug = await pg.evaluate(id => { const b = BLAD.sjabloon(false).blokken.find(x => x.id === id); return { x: b.x, y: b.y }; }, blokId);
  ok(terug.x === voor.x && terug.y === voor.y, 'Ctrl+Z in de indeling zet het blok terug (gemerkte stap)', terug);
  await shot('indeling-ingezoomd');
  await pg.click('#pvZoom'); ok(await pg.locator('.navmenu').count() === 1, 'zoommenu op het blad'); await shot('afdrukblad-zoommenu');
  await pg.keyboard.press('Escape');
  ok(!(await pg.locator('.navmenu').count()) && await pg.evaluate(() => !document.getElementById('printView').hidden), 'Esc sluit alleen het menu, niet het afdrukscherm');
  await pg.click('#bwKnop'); await pg.click('#pvBack');
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap');
  ok((await pv()).vast === null, 'opnieuw openen van het afdrukscherm begint passend');
  await pg.click('#pvBack');
  await shot('tekentafel');

  console.log(`== ${W}x${H}: ronde 2`);
  await ronde2(pg, ctx, W, H, shot, pagefouten);

  console.log(`== ${W}x${H}: ronde 3`);
  await ronde3(pg, ctx, W, H, shot);

  console.log(`== ${W}x${H}: twee tabbladen`);
  await pg.evaluate(() => { cur = 0; renderTabs(); fit(); sel = ['s3']; render(); });
  await pg.keyboard.press('Control+c');
  // tabblad A staat op de eerste verdieping, ingezoomd; tabblad B bewaart iets: A laadt die versie en blijft waar hij was
  await pg.click('.tab[data-i="1"]'); await pg.waitForTimeout(50);
  await pg.evaluate(() => { fit(); NAV.zoomOp(NAV.zoomNu() * 1.7); });
  const standA = await staat(pg);
  await pg.waitForTimeout(1300);
  await pg.evaluate(() => { window.__oud = 1; });
  const pg2 = await openTekentafel(ctx, basis, pagefouten);
  await pg2.evaluate(() => { cur = 1; renderTabs(); fit(); render(); });
  await pg2.keyboard.press('Control+Shift+v'); await pg2.waitForTimeout(1500);
  ok(await pg2.evaluate(() => P().symbols.some(s => s.t === 'ehbo' && s.x === 1200)), 'in een tweede tabblad plakken wat in het eerste is gekopieerd');
  ok(await pg2.evaluate(() => !document.querySelector('dialog[open]') && !Bewaren.fout), 'tweede tabblad bewaart zonder vraag');
  await pg.waitForFunction(() => !window.__oud && typeof NAV !== 'undefined' && !document.getElementById('laden'), null, { timeout: 8000 });
  await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => !document.querySelector('dialog[open]')), 'eerste tabblad (zonder eigen wijzigingen) vraagt niets');
  const naA = await pg.evaluate(() => ({ home: !document.getElementById('home').hidden, cur, mode: MODE, v: view[P().id], ehbo: P().symbols.some(s => s.t === 'ehbo' && s.x === 1200) }));
  ok(!naA.home && naA.cur === 1 && naA.mode === 'ontr' && naA.ehbo && dicht(naA.v.x, standA.v.x, 0.5) && dicht(naA.v.w, standA.v.w, 0.5), '9. na bewaren in een ander tabblad: zelfde gebouwdeel en weergave, niet het keuzescherm', { naA, standA: standA.v });
  await pg.evaluate(() => showHome()); await pg.keyboard.press('Control+v');
  ok(/Plakken kan op de tekentafel/.test(await pg.evaluate(() => document.getElementById('navToast').textContent)), '9. Ctrl+V op het keuzescherm zegt waarom er niets gebeurt');
  await shot('keuzescherm-plakken');
  const opgeslagen = await pg2.evaluate(() => Opslag.lees('navtest').then(r => r.data.parts[1].symbols.length));
  ok(opgeslagen >= 1, 'geplakt symbool is bewaard', opgeslagen);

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
    console.log('\n== 1. muiswiel bij schaal 100% t/m 200%');
    await wielSchaal(br, srv.basis);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
