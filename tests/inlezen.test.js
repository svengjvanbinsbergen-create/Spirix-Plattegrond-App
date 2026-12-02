#!/usr/bin/env node
/* Spirix Plattegrond · test voor het inlezen: vergrootglas bij de hoekpunten en schaalpunten, randen verschuiven,
   versleepbare schaalpunten (maatstaf: CamScanner en Adobe Scan).
   Gebruik:  node tests/inlezen.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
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
const dicht = (a, b, tol = 0.6) => Math.abs(a - b) <= tol;

async function scenario(br, basis, W, H, shots, touch){
  const ctx = await br.newContext({ viewport: { width: W, height: H }, hasTouch: !!touch });
  const pg = await ctx.newPage(), pagefouten = [];
  pg.on('pageerror', e => pagefouten.push(String(e)));
  const shot = async naam => { if (shots) await pg.screenshot({ path: path.join(shots, `inlezen-${naam}-${W}x${H}.png`) }); };
  await pg.goto(basis + '/index.html'); await pg.waitForFunction(() => typeof Inlezen !== 'undefined');
  console.log(`== ${W}x${H}: inlezen`);
  ok(await pg.evaluate(() => { const c = document.createElement('canvas'); c.width = 800; c.height = 600; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 800, 600); x.strokeRect(100, 100, 600, 400); return Herkennen.papier(c) === null; }), 'een scan (papier vult het beeld): geen hoeken gezocht, de hoeken van het beeld blijven');
  // een scheef gefotografeerde plattegrond: wit papier met lijnen op een donkere tafel
  await pg.evaluate(() => new Promise(res => {
    const c = document.createElement('canvas'); c.width = 1600; c.height = 1100; const x = c.getContext('2d');
    x.fillStyle = '#5a4a3a'; x.fillRect(0, 0, 1600, 1100);
    x.fillStyle = '#fafaf5'; x.beginPath(); x.moveTo(220, 160); x.lineTo(1420, 120); x.lineTo(1500, 980); x.lineTo(160, 1000); x.closePath(); x.fill();
    x.strokeStyle = '#222'; x.lineWidth = 8; x.strokeRect(400, 300, 800, 500); x.beginPath(); x.moveTo(800, 300); x.lineTo(800, 800); x.stroke();
    c.toBlob(b => { window._klaar = null; Inlezen.open('Testproject', 'Begane grond', d => { window._klaar = d; }, new File([b], 'foto.jpg', { type: 'image/jpeg' })); res(); }, 'image/jpeg', 0.9);
  }));
  await pg.waitForFunction(() => { const t = Inlezen.toestand(); return t && t.hoeken; });
  await pg.click('#wVerder'); await pg.waitForTimeout(100);
  const st = () => pg.evaluate(() => Inlezen.toestand());
  // schermpunt van een beeldpunt
  const scherm = (x, y) => pg.evaluate(([x, y]) => { const r = document.getElementById('wCanvas').getBoundingClientRect(), T = Inlezen.toestand().T; return [r.left + T.ox + x * T.s, r.top + T.oy + y * T.s, T.s]; }, [x, y]);
  let s = await st(); ok(s.stap === 'recht' && s.hoeken.length === 4, 'stap 2: vier hoekpunten');
  // de hoeken van het papier zijn al gezocht (foto op een donkere tafel); "Hele afbeelding" zet ze op de hoeken van het beeld
  const papier = [[220, 160], [1420, 120], [1500, 980], [160, 1000]];
  ok(s.hoeken.every((h, i) => Math.hypot(h[0] - papier[i][0], h[1] - papier[i][1]) < 16) && /hoeken van het papier zijn gezocht/.test(await pg.textContent('#wPaneel')), 'foto: de hoeken van het papier worden vanzelf gevonden', s.hoeken.map(h => h.map(Math.round)));
  ok(await pg.evaluate(() => { const d = document.getElementById('iRechts').getBoundingClientRect(), p = document.getElementById('wPaneel').getBoundingClientRect(); return d.bottom <= p.bottom && d.bottom <= innerHeight && d.width > 0; }), 'knoppen (ook Draaien) in beeld zonder scrollen');
  ok(await pg.evaluate(() => document.getElementById('wCanvas').clientHeight) >= (W <= 820 ? 434 : 500), 'genoeg ruimte voor de plattegrond', await pg.evaluate(() => document.getElementById('wCanvas').clientHeight));
  if (touch){
    // vinger: het glas staat aan de andere kant van het midden, niet onder de hand
    const v = await pg.evaluate(() => { const c = document.getElementById('wCanvas'), r = c.getBoundingClientRect(), t = Inlezen.toestand(), h = t.hoeken[0], x = r.left + t.T.ox + h[0] * t.T.s, y = r.top + t.T.oy + h[1] * t.T.s;
      const e = (type, dx, dy) => c.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', pointerId: 7, isPrimary: true, clientX: x + dx, clientY: y + dy, bubbles: true }));
      e('pointerdown', 0, 0); e('pointermove', 5, 5); const u = Inlezen.toestand(); e('pointerup', 5, 5); return { vx: x - r.left, vy: y - r.top, l: u.loepScherm, bw: r.width, bh: r.height }; });
    ok(v.l && (v.vx < v.bw / 2) === (v.l[0] > v.bw / 2) && (v.vy < v.bh / 2) === (v.l[1] > v.bh / 2), 'vinger: vergrootglas aan de andere kant van het midden van het beeld', v);
    await shot('vinger-vergrootglas');
  }
  await pg.click('#iHeel'); s = await st();
  ok(dicht(s.hoeken[2][0], 1600) && dicht(s.hoeken[2][1], 1100), 'Hele afbeelding: de hoeken van het beeld');

  // hoek 1 slepen naar de hoek van het papier: vergrootglas tijdens het slepen, weg na loslaten
  let p = await scherm(0, 0), doel = await scherm(220, 160);
  await pg.mouse.move(p[0] + 6, p[1] + 6); await pg.mouse.down();
  s = await st(); ok(dicht(s.hoeken[0][0], 0) && dicht(s.hoeken[0][1], 0), 'pakken naast het punt: het punt springt niet naar de muis', s.hoeken[0]);
  ok(s.loep && dicht(s.loep[0], 0) && s.loepScherm, 'vergrootglas verschijnt zodra je een hoek pakt', s.loep);
  await pg.mouse.move(doel[0] + 6, doel[1] + 6, { steps: 6 });
  s = await st();
  ok(dicht(s.hoeken[0][0], 220, 2 / p[2]) && dicht(s.hoeken[0][1], 160, 2 / p[2]), 'hoek schuift mee met de muis (vanaf waar je hem pakte)', s.hoeken[0]);
  ok(dicht(s.loep[0], s.hoeken[0][0], 0.01) && dicht(s.loep[1], s.hoeken[0][1], 0.01), 'het glas toont precies het hoekpunt', s.loep);
  const ls = await pg.evaluate(() => { const r = document.getElementById('wCanvas').getBoundingClientRect(), t = Inlezen.toestand(); return { x: r.left + t.loepScherm[0], y: r.top + t.loepScherm[1] }; });
  ok(Math.hypot(ls.x - doel[0], ls.y - doel[1]) > 66 + 20, 'het glas staat naast de vinger, niet eronder', { ls, doel });
  await shot('hoek-vergrootglas');
  await pg.mouse.up(); s = await st();
  ok(!s.loep, 'na loslaten is het glas weg');

  // rand verschuiven: het streepje midden op de rechterrand (hoek 2 en 3 schuiven samen)
  const h0 = s.hoeken; const m = await scherm((h0[1][0] + h0[2][0]) / 2, (h0[1][1] + h0[2][1]) / 2);
  await pg.mouse.move(m[0], m[1]); await pg.mouse.down(); await pg.mouse.move(m[0] - 40, m[1], { steps: 4 });
  s = await st(); ok(s.loep, 'ook bij een rand: vergrootglas');
  await pg.mouse.up(); s = await st();
  ok(dicht(s.hoeken[1][0], h0[1][0] - 40 / m[2], 0.6) && dicht(s.hoeken[2][0], h0[2][0] - 40 / m[2], 0.6) && dicht(s.hoeken[1][1], h0[1][1]) && dicht(s.hoeken[0][0], h0[0][0]), 'streepje midden op een rand: die hele rand schuift (twee hoeken), de rest blijft', s.hoeken);

  // toetsenbord: 3 kiest hoek 3, Shift+pijltje = 10 schermpixels
  const h3 = s.hoeken[2].slice();
  await pg.keyboard.press('3'); await pg.keyboard.press('Shift+ArrowLeft'); await pg.keyboard.press('ArrowUp');
  s = await st(); ok(s.actief === 2 && dicht(s.hoeken[2][0], h3[0] - 10 / m[2], 0.1) && dicht(s.hoeken[2][1], h3[1] - 1 / m[2], 0.1) && s.loep, 'toetsenbord: 3 kiest hoek 3, pijltjes verschuiven hem (met glas)', { a: s.hoeken[2], h3 });

  // gekruiste vierhoek: rood en Verder legt het uit (geen alert); Hele afbeelding herstelt
  p = await scherm(s.hoeken[0][0], s.hoeken[0][1]); doel = await scherm(1550, 1050);
  await pg.mouse.move(p[0], p[1]); await pg.mouse.down(); await pg.mouse.move(doel[0], doel[1], { steps: 5 }); await pg.mouse.up();
  let dlg = false; pg.once('dialog', d => { dlg = true; d.dismiss(); });
  await pg.click('#wVerder'); await pg.waitForTimeout(100); s = await st();
  ok(s.stap === 'recht' && /geen goede vierhoek/.test(await pg.textContent('#wPaneel')) && !dlg, 'gekruiste vierhoek: blijft op deze stap, met uitleg in het paneel (geen pop-up)', s.fout);
  await shot('gekruist');
  await pg.click('#iHeel'); s = await st(); ok(!s.fout && !/geen goede vierhoek/.test(await pg.textContent('#wPaneel')), 'Hele afbeelding: melding weg');
  // weer naar het papier en verder
  for (const [i, x, y] of [[0, 220, 160], [1, 1420, 120], [2, 1500, 980], [3, 160, 1000]]){ const a = await scherm(...s.hoeken[i]), b = await scherm(x, y); await pg.mouse.move(a[0], a[1]); await pg.mouse.down(); await pg.mouse.move(b[0], b[1], { steps: 3 }); await pg.mouse.up(); s = await st(); }
  await pg.click('#wVerder'); await pg.waitForFunction(() => Inlezen.toestand().stap === 'schoon', null, { timeout: 15000 });
  await pg.click('#wVerder'); await pg.waitForFunction(() => Inlezen.toestand().stap === 'schaal');

  // schaal: twee klikken, bijna horizontaal kleeft recht; punten verslepen, met glas; de ingevulde lengte blijft staan
  const b = await pg.evaluate(() => { const T = Inlezen.toestand().T, c = document.getElementById('wCanvas'); return { w: (c.clientWidth - 2 * T.ox) / T.s, h: (c.clientHeight - 2 * T.oy) / T.s }; });
  const A = await scherm(b.w * 0.2, b.h * 0.5), B = await scherm(b.w * 0.8, b.h * 0.5);
  await pg.mouse.click(A[0], A[1]); ok(/eindpunt/.test(await pg.textContent('#wPaneel')), 'eerste klik: het paneel vraagt om het eindpunt');
  await pg.mouse.move(B[0], B[1] + 6); await pg.mouse.down(); s = await st();
  ok(s.loep && s.schaalPts.length === 2, 'tweede punt: glas zolang je de muis vasthoudt (meteen bijstellen)');
  await shot('schaal-vergrootglas');
  await pg.mouse.up(); s = await st();
  ok(dicht(s.schaalPts[1][1], s.schaalPts[0][1], 0.001), 'bijna horizontaal: de lijn kleeft recht', s.schaalPts);
  await pg.fill('#iMeter', '12,5');
  const v0 = s.schaalPts[1].slice(); const P1 = await scherm(...v0);
  await pg.mouse.move(P1[0] + 5, P1[1] + 4); await pg.mouse.down(); await pg.mouse.move(P1[0] + 45, P1[1] + 4 + 40, { steps: 4 });
  s = await st(); ok(s.loep && s.schaalPts.length === 2, 'een gezet punt oppakken: niet opnieuw beginnen, glas erbij');
  await pg.mouse.up(); s = await st();
  ok(dicht(s.schaalPts[1][0], v0[0] + 40 / A[2], 0.6) && dicht(s.schaalPts[1][1], v0[1] + 40 / A[2], 0.6), 'punt versleept (schuin mag)', { v0, nu: s.schaalPts[1] });
  ok(await pg.inputValue('#iMeter') === '12,5', 'de ingevulde lengte blijft staan tijdens het verslepen');
  // Shift: altijd recht
  const P2 = await scherm(...s.schaalPts[1]);
  await pg.keyboard.down('Shift'); await pg.mouse.move(P2[0], P2[1]); await pg.mouse.down(); await pg.mouse.move(P2[0] + 10, P2[1] + 60, { steps: 3 }); await pg.mouse.up(); await pg.keyboard.up('Shift');
  s = await st(); ok(dicht(s.schaalPts[1][0], s.schaalPts[0][0], 0.001) || dicht(s.schaalPts[1][1], s.schaalPts[0][1], 0.001), 'met Shift: altijd horizontaal of verticaal', s.schaalPts);
  // pijltjes verschuiven het gekozen punt
  const v2 = s.schaalPts[1].slice(); await pg.keyboard.press('ArrowRight'); s = await st();
  ok(dicht(s.schaalPts[1][0], v2[0] + 1 / A[2], 0.05), 'pijltje verschuift het gekozen schaalpunt', s.schaalPts[1]);
  await pg.click('#iSchaal'); s = await st(); ok(s.schaalPts.length === 0 && /1 meter =/.test(await pg.textContent('#wPaneel')), 'Schaal instellen werkt met de versleepte punten');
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
    await scenario(br, srv.basis, 390, 844, shots, true);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
