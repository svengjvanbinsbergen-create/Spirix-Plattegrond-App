#!/usr/bin/env node
/* Spirix Plattegrond · test voor de waarschuwing bij een donkere of onscherpe foto (inlezen, stap 1).
   Gebruik:  node tests/foto.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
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

(async () => {
  const srv = await startServer(), shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch(), pfout = [];
  try {
    const pg = await br.newPage({ viewport: { width: 1280, height: 800 } }); pg.on('pageerror', x => pfout.push(String(x)));
    await pg.goto(srv.basis + '/index.html'); await pg.waitForFunction(() => typeof Inlezen !== 'undefined');
    await pg.evaluate(() => { window.plan = (blur, donker, tafel) => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d');
      x.fillStyle = tafel ? '#3a3026' : '#f4f1ea'; x.fillRect(0, 0, 1600, 1200); if (tafel){ x.fillStyle = '#f4f1ea'; x.fillRect(500, 350, 600, 450); }
      x.strokeStyle = '#222'; x.lineWidth = 6; for (let i = 0; i < 12; i++) x.strokeRect(100 + i * 50, 100 + i * 30, 1400 - i * 100, 1000 - i * 60);
      x.font = '28px Arial'; x.fillStyle = '#222'; for (let i = 0; i < 20; i++) x.fillText('Kantoor ' + i, 200 + (i % 5) * 250, 300 + Math.floor(i / 5) * 150);
      const c2 = document.createElement('canvas'); c2.width = 1600; c2.height = 1200; const y = c2.getContext('2d'); if (blur) y.filter = `blur(${blur}px)`; y.drawImage(c, 0, 0); y.filter = 'none';
      if (donker){ y.fillStyle = `rgba(0,0,0,${donker})`; y.fillRect(0, 0, 1600, 1200); } return c2; }; });
    console.log('== meting');
    const m = await pg.evaluate(() => Object.fromEntries(Object.entries({ scherp: [0, 0], zacht: [1, 0], wazig: [3, 0], donker: [0, 0.65], schemer: [0, 0.35], tafel: [0, 0, true] }).map(([k, a]) => [k, Inlezen.fotoKwaliteit(plan(...a))])));
    ok(!m.scherp.donker && !m.scherp.onscherp, 'scherpe, lichte foto: geen waarschuwing', m.scherp);
    ok(!m.zacht.onscherp, 'iets zacht (0,5 px op de meetmaat): nog goed', m.zacht);
    ok(m.wazig.onscherp && !m.wazig.donker, 'wazige foto: onscherp', m.wazig);
    ok(m.donker.donker && !m.donker.onscherp, 'donkere foto: donker', m.donker);
    ok(!m.schemer.donker, 'wat schemerig maar leesbaar: geen waarschuwing', m.schemer);
    ok(!m.tafel.donker, 'licht papier op een donkere tafel: niet donker', m.tafel);
    console.log('== in de stappen');
    const laad = (blur, donker) => pg.evaluate(([blur, donker]) => new Promise(res => plan(blur, donker).toBlob(b => { Inlezen.open('Test', 'Hal', () => {}, new File([b], 'foto.jpg', { type: 'image/jpeg' })); res(); }, 'image/jpeg', 0.92)), [blur, donker]);
    await laad(3, 0.6); await pg.waitForFunction(() => { const t = Inlezen.toestand(); return t && t.hoeken; }); await pg.waitForTimeout(200);
    const t = await pg.evaluate(() => (document.querySelector('#wPaneel .melding.let') || {}).innerText || '');
    ok(/De foto is donker en onscherp/.test(t) && /meer licht/.test(t) && /houd de telefoon stil/.test(t) && /Doorgaan met deze foto kan ook/.test(t), 'waarschuwing met tips in stap 1', t);
    ok(await pg.evaluate(() => !document.getElementById('wVerder').disabled), 'doorgaan blijft mogelijk');
    if (shots) await pg.screenshot({ path: path.join(shots, 'foto-waarschuwing-1280x800.png') });
    await pg.evaluate(() => document.querySelector('#wTerug') && Inlezen.toestand() && document.getElementById('wiz') && (document.getElementById('wiz').hidden = true));
    await laad(0, 0); await pg.waitForFunction(() => { const t = Inlezen.toestand(); return t && t.hoeken; }); await pg.waitForTimeout(200);
    ok(await pg.evaluate(() => !document.querySelector('#wPaneel .melding.let') && !!document.querySelector('#wPaneel .melding.goed')), 'goede foto: geen waarschuwing');
    ok(pfout.length === 0, 'geen fouten in de pagina', pfout);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
