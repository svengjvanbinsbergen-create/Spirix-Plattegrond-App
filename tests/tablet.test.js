#!/usr/bin/env node
/* Spirix Plattegrond · test voor de tekentafel op een tablet en een telefoon: de kaart de hele breedte, panelen die erover schuiven.
   Gebruik:  node tests/tablet.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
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
    const d = nieuwDeel({ id: 'dt', name: 'Hal', w: 1600, h: 1000, ulAlpha: false, rev: '01-12-2026' });
    d.walls = { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 1500, y: 100 }, { id: 'c', x: 1500, y: 900 }, { id: 'd', x: 100, y: 900 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] };
    d.locations = [{ id: 'o1', name: 'Kantine', x: 400, y: 500, rot: 0, lab: 'onder' }];
    d.symbols = [{ id: 'y1', t: 'nooduitgang', x: 1500, y: 500, dir: 0 }, { id: 'y2', t: 'brandblusser', x: 700, y: 300 }];
    d.routes = [{ id: 'r1', pts: [[420, 500], [1480, 500]] }];
    const data = leegProjectData('Tablet BV', 'Weg 1'); data.parts = [d];
    await Opslag.bewaar({ id: 'tab', schema: 2, naam: 'Tablet BV', adres: '', gemaakt: new Date().toISOString(), data });
    const v = JSON.parse(JSON.stringify(data)); Revisie.kies(v, { vast: true, datum: '2026-12-01', versie: 1, door: 'QHSE' });
    await Opslag.bewaar({ id: 'tabvast', schema: 2, naam: 'Tablet BV', adres: '', gemaakt: new Date().toISOString(), data: v });
  });
  await pg.close();
}
async function open(ctx, basis, id, fouten){
  const pg = await ctx.newPage(); pg.on('pageerror', e => fouten.push(id + ': ' + e));
  await pg.goto(basis + '/bewerken.html?p=' + id);
  await pg.waitForFunction(() => typeof WERKRUIMTE !== 'undefined' && !document.getElementById('laden'));
  await pg.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  await pg.waitForTimeout(250); return pg;
}
const maat = (pg, s) => pg.evaluate(s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(), st = getComputedStyle(e);
  return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), zicht: st.visibility !== 'hidden' && st.display !== 'none' && r.right > 1 && r.left < innerWidth - 1 && r.top < innerHeight - 1 }; }, s);
const breed = pg => pg.evaluate(() => document.documentElement.scrollWidth);
const naarKaart = (pg, x, y) => pg.evaluate(([x, y]) => { const m = mapCTM(), q = cv.createSVGPoint(); q.x = x; q.y = y; const r = q.matrixTransform(m); return [r.x, r.y]; }, [x, y]);

(async () => {
  const srv = await startServer(), shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch(), pfout = [];
  try {
    for (const [W, H] of [[1440, 900], [1024, 768]]){
      console.log(`== bureaublad en laptop met muis (${W} breed): niets veranderd`);
      const ctx = await br.newContext({ viewport: { width: W, height: H } }); await zaai(ctx, srv.basis); const e = await open(ctx, srv.basis, 'tab', pfout);
      const st = await maat(e, '#stage'), l = await maat(e, '.side.left'), r = await maat(e, '#props'), k = await maat(e, '.wr-knoppen');
      ok(st.w === W - 272 - 300 && l.zicht && r.zicht && !k.zicht, `${W}: gereedschap en eigenschappen vast naast de kaart, geen paneelknoppen`, { st, l, r, k });
      await ctx.close(); }

    for (const [naam, w, h] of [['tablet staand', 820, 1180], ['tablet liggend', 1024, 768]]){
      console.log(`== ${naam} (${w} × ${h})`);
      const ctx = await br.newContext({ viewport: { width: w, height: h }, hasTouch: true }); await zaai(ctx, srv.basis); const e = await open(ctx, srv.basis, 'tab', pfout);
      const st = await maat(e, '#stage');
      ok(st.w === w && await breed(e) === w, 'de kaart krijgt de hele breedte, de pagina schuift niet opzij', { st, breed: await breed(e) });
      ok(!(await maat(e, '.side.left')).zicht && !(await maat(e, '#props')).zicht && (await maat(e, '#wrLinks')).zicht && (await maat(e, '#wrRechts')).zicht, 'panelen dicht, knoppen Gereedschap en Eigenschappen bovenaan');
      const zoom0 = await e.evaluate(() => JSON.stringify(view[P().id]));
      await e.tap('#wrLinks'); await e.waitForTimeout(300);
      ok((await maat(e, '.side.left')).zicht && await e.getAttribute('#wrLinks', 'aria-expanded') === 'true', 'Gereedschap schuift over de kaart');
      ok(await e.evaluate(() => JSON.stringify(view[P().id])) === zoom0 && (await maat(e, '#stage')).w === w, 'de kaart blijft staan (zelfde zoom, zelfde breedte)');
      await e.tap('#palette button.pi[data-k="brandblusser"]'); await e.waitForTimeout(300);
      ok(!(await maat(e, '.side.left')).zicht, 'symbool gekozen: het paneel gaat dicht');
      const n0 = await e.evaluate(() => P().symbols.length), [px, py] = await naarKaart(e, 900, 700);
      await e.touchscreen.tap(px, py); await e.waitForTimeout(300);
      const n1 = await e.evaluate(() => P().symbols.length);
      ok(n1 === n0 + 1 && await e.evaluate(() => P().symbols.at(-1).t) === 'brandblusser', 'tik op de kaart zet het symbool', { n0, n1 });
      if (shots) await e.screenshot({ path: path.join(shots, `tablet-${w}.png`) });
      // selecteren en de eigenschappen
      await e.evaluate(() => { setTool('select'); sel = [P().symbols.at(-1).id]; renderProps(); render(); });
      ok(await e.textContent('#wrRechts .wr-tel') === '1', 'Eigenschappen telt wat er geselecteerd is', await e.textContent('#wrRechts .wr-tel'));
      await e.tap('#wrRechts'); await e.waitForTimeout(300);
      const r = await maat(e, '#props');
      ok(r.zicht && r.x + r.w <= w + 1 && r.w <= 320, 'Eigenschappen schuift van rechts over de kaart', r);
      ok(await e.evaluate(() => /Brandblusser/i.test(document.getElementById('props').textContent)), 'en toont het gekozen symbool');
      await e.tap('#wrLinks'); await e.waitForTimeout(300);
      const twee = (await maat(e, '.side.left')).zicht && (await maat(e, '#props')).zicht;
      ok(w < 900 ? !twee : twee, w < 900 ? 'smal: Gereedschap open sluit Eigenschappen' : 'breder: beide panelen kunnen tegelijk open');
      await e.keyboard.press('Escape'); await e.waitForTimeout(300);
      ok(!(await maat(e, '.side.left')).zicht && !(await maat(e, '#props')).zicht, 'Esc sluit de panelen');
      // Ctrl+Z blijft werken
      await e.keyboard.press('Control+z'); await e.waitForTimeout(200);
      ok(await e.evaluate(() => P().symbols.length) === n0, 'Ongedaan maken haalt het symbool weer weg');
      // Esc in een tekstveld sluit het paneel niet
      await e.tap('#wrRechts'); await e.waitForTimeout(300); await e.evaluate(() => { const i = document.querySelector('#props input'); if (i) i.focus(); });
      await e.keyboard.press('Escape'); await e.waitForTimeout(200);
      ok((await maat(e, '#props')).zicht, 'Esc in een tekstveld laat het paneel open');
      // het schermtoetsenbord (35%): het paneel houdt erboven op, het veld blijft zichtbaar
      const kb = await e.evaluate(() => { const f = [...document.querySelectorAll('#props input')].filter(i => i.offsetParent).at(-1); if (!f) return null; f.focus({ preventScroll: true });
        const vh = Math.round(innerHeight * 0.65); WERKRUIMTE.blad({ offsetTop: 0, height: vh }); const b = document.getElementById('props').getBoundingClientRect(), r = f.getBoundingClientRect();
        const uit = { vh, blad: Math.round(b.bottom), veld: [Math.round(r.top), Math.round(r.bottom)] }; f.blur(); WERKRUIMTE.blad(); return uit; });
      ok(kb && kb.blad <= kb.vh + 1 && kb.veld[1] <= kb.vh + 1 && kb.veld[0] >= 0, 'toetsenbord open: Eigenschappen houdt erboven op en het veld is zichtbaar', kb);
      // Bekijken: geen panelen en geen knoppen
      await e.evaluate(() => document.activeElement && document.activeElement.blur()); await e.click('#vmView'); await e.waitForTimeout(250);
      ok(!(await maat(e, '#props')).zicht && !(await maat(e, '#wrLinks')).zicht, 'Bekijken: panelen dicht, knoppen weg');
      await e.click('#vmEdit'); await e.waitForTimeout(200);
      await ctx.close();
    }

    console.log('== telefoon (390 × 844): kleine correcties');
    { const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await zaai(ctx, srv.basis); const e = await open(ctx, srv.basis, 'tab', pfout);
      ok(await breed(e) === 390 && (await maat(e, '#stage')).w === 390, 'geen 572 px brede pagina meer: kaart 390 breed, niets schuift opzij', { breed: await breed(e) });
      const kn = await e.evaluate(() => [...document.querySelectorAll('.top button')].filter(b => b.offsetParent && getComputedStyle(b).display !== 'none').map(b => { const r = b.getBoundingClientRect(); return [b.id || b.className, Math.round(r.right), Math.round(r.height)]; }));
      ok(kn.every(([, r]) => r <= 390) && kn.find(k => k[0] === 'bSave'), 'alle knoppen bovenaan binnen het scherm, ook Opslaan', kn);
      // naam van de ophanglocatie verbeteren via het onderblad
      await e.evaluate(() => { setTool('select'); sel = ['o1']; renderProps(); render(); });
      await e.tap('#wrRechts'); await e.waitForTimeout(300);
      const r = await maat(e, '#props');
      ok(r.zicht && r.x === 0 && r.w === 390 && r.y > 844 * 0.35 && r.y + r.h <= 845, 'Eigenschappen als blad van onderen, de kaart erboven blijft zichtbaar', r);
      const veld = await e.evaluate(() => { const i = [...document.querySelectorAll('#props input')].find(i => i.value === 'Kantine'); if (!i) return false; i.id = i.id || 'tNaamTest'; return '#' + i.id; });
      ok(!!veld, 'het naamveld van de ophanglocatie staat in het onderblad');
      if (veld){ await e.tap(veld); await e.fill(veld, 'Kantine 1e'); await e.keyboard.press('Enter'); await e.waitForTimeout(200);
        ok(await e.evaluate(() => P().locations[0].name) === 'Kantine 1e', 'naam verbeterd', await e.evaluate(() => P().locations[0].name)); }
      if (shots) await e.screenshot({ path: path.join(shots, 'telefoon-eigenschappen.png') });
      // het schermtoetsenbord (iOS: alleen de zichtbare viewport krimpt, 336 px toetsenbord): het blad schuift erboven, het veld blijft in beeld
      const tb = await e.evaluate(() => { const f = [...document.querySelectorAll('#props input, #props select')].filter(i => i.offsetParent).at(-1); f.focus({ preventScroll: true });
        WERKRUIMTE.blad({ offsetTop: 0, height: 844 - 336 }); const b = document.getElementById('props').getBoundingClientRect(), r = f.getBoundingClientRect();
        const uit = { blad: [Math.round(b.top), Math.round(b.bottom)], veld: [Math.round(r.top), Math.round(r.bottom)] }; f.blur(); WERKRUIMTE.blad(); uit.terug = document.getElementById('props').style.bottom; return uit; });
      ok(tb.blad[1] <= 844 - 336 + 1 && tb.blad[0] >= 0 && tb.veld[0] >= tb.blad[0] && tb.veld[1] <= tb.blad[1], 'toetsenbord open: het blad staat erboven en het veld waarin je typt is zichtbaar', tb);
      ok(tb.terug === '0px' || tb.terug === '', 'toetsenbord dicht: het blad weer onderaan', tb.terug);
      await e.evaluate(() => Bewaren.nu());
      ok(await e.evaluate(async () => (await Opslag.lees('tab')).data.parts[0].locations[0].name) === 'Kantine 1e', 'bewaard');
      // een tik die de browser naar een muurknooppunt in de buurt trekt (23 px ernaast) kiest dat knooppunt niet; een tik er precies op wel
      const tik = await e.evaluate(() => { WERKRUIMTE.zet && document.querySelectorAll('.wr-open').forEach(x => x.classList.remove('wr-open'));
        setWallEdit(true); setTool('select'); sel = []; render();
        const vang = Element.prototype.setPointerCapture; Element.prototype.setPointerCapture = function(id){ try { vang.call(this, id); } catch(x){} };   // nagebootste vinger: geen echte pointer
        const c = document.querySelector('circle[data-node="b"]'), q = c.ownerSVGElement.createSVGPoint(); q.x = +c.getAttribute('cx'); q.y = +c.getAttribute('cy'); const m = q.matrixTransform(c.getScreenCTM());
        const druk = (dx, dy) => { const el = document.querySelector('circle[data-node="b"]'); el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: m.x + dx, clientY: m.y + dy, button: 0, buttons: 1 }));
          window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, clientX: m.x + dx, clientY: m.y + dy })); document.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId: 7, pointerType: 'touch', clientX: m.x + dx, clientY: m.y + dy })); return sel.join(','); };
        const uit = { ver: druk(-23, 0) }; sel = []; render(); uit.dicht = druk(3, 2); sel = []; render(); Element.prototype.setPointerCapture = vang; return uit; });
      ok(tik.ver !== 'b', 'tik 23 px naast een muurknooppunt: het knooppunt wordt niet gekozen', tik);
      ok(tik.dicht === 'b', 'tik op het muurknooppunt zelf: gekozen', tik);
      ok(await e.evaluate(async () => JSON.stringify((await Opslag.lees('tab')).data.parts[0].walls.nodes.find(n => n.id === 'b'))) === JSON.stringify({ id: 'b', x: 1500, y: 100 }), 'het knooppunt is niet verschoven');
      await ctx.close(); }

    console.log('== vastgesteld plan op een tablet: openen en panelen verandert niets');
    { const ctx = await br.newContext({ viewport: { width: 820, height: 1180 }, hasTouch: true }); await zaai(ctx, srv.basis);
      const p0 = await ctx.newPage(); await p0.goto(srv.basis + '/index.html'); const voor = await p0.evaluate(async () => JSON.stringify((await Opslag.lees('tabvast')).data)); await p0.close();
      const e = await open(ctx, srv.basis, 'tabvast', pfout);
      await e.tap('#wrLinks'); await e.waitForTimeout(250); await e.tap('#wrLinks'); await e.tap('#wrRechts'); await e.waitForTimeout(250); await e.keyboard.press('Escape');
      ok(await e.evaluate(() => Revisie.van(DATA.settings).status) === 'vastgesteld', 'nog steeds vastgesteld');
      await e.evaluate(() => Bewaren.nu()); await e.close();
      const p1 = await ctx.newPage(); await p1.goto(srv.basis + '/index.html'); const na = await p1.evaluate(async () => JSON.stringify((await Opslag.lees('tabvast')).data)); await p1.close();
      ok(voor === na, 'de opslag is precies hetzelfde gebleven');
      await ctx.close(); }

    ok(pfout.length === 0, 'geen fouten in de pagina', pfout);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
