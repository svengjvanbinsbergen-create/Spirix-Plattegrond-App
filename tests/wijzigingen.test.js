#!/usr/bin/env node
/* Spirix Plattegrond · test voor "wat is er veranderd sinds de vorige vaststelling" (statusvenster en op de kaart).
   Gebruik:  node tests/wijzigingen.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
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
    const deel = (id, naam) => { const d = nieuwDeel({ id, name: naam, w: 1600, h: 1000, ulAlpha: false, rev: '01-12-2026' }); d.scale = 0.01;
      d.walls = { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 1500, y: 100 }, { id: 'c', x: 1500, y: 900 }, { id: 'd', x: 100, y: 900 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] };
      d.locations = [{ id: 'o' + id, name: 'Kantine', x: 400, y: 500, rot: 0, lab: 'onder' }];
      d.symbols = [{ id: 'x' + id, t: 'nooduitgang', x: 1500, y: 500, dir: 0 }, { id: 'b' + id, t: 'brandblusser', x: 700, y: 300 }, { id: 'm' + id, t: 'brandmelder', x: 760, y: 300 }, { id: 'v' + id, t: 'verzamelplaats', x: 1560, y: 950 }];
      d.routes = [{ id: 'r' + id, pts: [[420, 500], [1480, 500]] }]; return d; };
    const a = leegProjectData('Wijzig BV', 'Weg 1'); a.parts = [deel('d1', 'Hal'), deel('d2', 'Kantoor')];
    Revisie.kies(a, { vast: true, datum: '2026-11-01', versie: 3, door: 'QHSE' });
    await Opslag.bewaar({ id: 'wijzig', schema: 2, naam: 'Wijzig BV', adres: '', gemaakt: new Date().toISOString(), data: a });
    // vastgesteld vóór deze functie: geen samenvatting
    const b = leegProjectData('Oud BV', 'Weg 2'); b.parts = [deel('d3', 'Hal')]; Revisie.kies(b, { vast: true, datum: '2026-10-01', versie: 1, door: 'QHSE' }); delete b.settings.revisie.inhoud;
    await Opslag.bewaar({ id: 'oud', schema: 2, naam: 'Oud BV', adres: '', gemaakt: new Date().toISOString(), data: b });
  });
  await pg.close();
}
async function open(ctx, basis, id, fouten){
  const e = await ctx.newPage(); e.on('pageerror', x => fouten.push(id + ': ' + x));
  await e.goto(basis + '/bewerken.html?p=' + id);
  await e.waitForFunction(() => typeof WIJZIGINGEN !== 'undefined' && !document.getElementById('laden'));
  await e.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  return e;
}

(async () => {
  const srv = await startServer(), shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch(), pfout = [];
  try {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    await zaai(ctx, srv.basis);
    console.log('== een vastgesteld plan aanpassen');
    let e = await open(ctx, srv.basis, 'wijzig', pfout);
    ok(await e.evaluate(() => Revisie.van(DATA.settings).status === 'vastgesteld' && !!DATA.settings.revisie.inhoud && WIJZIGINGEN.lijst().leeg), 'vastgesteld met een samenvatting van de inhoud; nog niets veranderd');
    await e.evaluate(() => { const p = DATA.parts[0]; pushUndo();
      p.symbols.push({ id: 'n1', t: 'aed', x: 900, y: 700 }); p.symbols.find(s => s.id === 'bd1').x = 760; p.symbols = p.symbols.filter(s => s.id !== 'md1');
      p.routes.push({ id: 'rn', pts: [[900, 700], [1480, 520]] }); p.locations[0].name = 'Kantine begane grond';
      DATA.settings.texts = Object.assign({}, DATA.settings.texts, { brand: 'Nieuwe brandinstructie.' }); markDirty(); render(); });
    await e.waitForTimeout(150);
    const st = await e.evaluate(() => ({ status: Revisie.van(DATA.settings).status, inhoud: !!DATA.settings.revisie.inhoud }));
    ok(st.status === 'concept' && st.inhoud, 'na een wijziging: concept, de samenvatting van versie 3 blijft bewaard', st);
    await e.click('#statusKnop'); await e.waitForTimeout(150);
    const t = await e.evaluate(() => document.getElementById('seWijz').innerText);
    for (const [re, naam] of [[/Sinds versie 3 veranderd/, 'kop met de versie'], [/Hal/, 'per gebouwdeel'], [/Symbool erbij: AED/, 'nieuw symbool'], [/Symbool weg: Brandmelder/, 'weggehaald symbool'],
      [/Symbool verplaatst: Brandblusser/, 'verplaatst symbool'], [/Vluchtroutes: 1 nieuw/, 'nieuwe vluchtroute'], [/"Kantine" heet nu "Kantine begane grond"/, 'hernoemde ophanglocatie'], [/Instructieteksten gewijzigd/, 'teksten'], [/6 wijzigingen/, 'aantal']])
      ok(re.test(t), 'statusvenster: ' + naam, t);
    ok(!/Kantoor/.test(t), 'een gebouwdeel zonder wijzigingen staat er niet bij');
    if (shots) await e.screenshot({ path: path.join(shots, 'wijzigingen-venster-1440x900.png') });
    await e.click('#wzKaart'); await e.waitForTimeout(250);
    const k = await e.evaluate(() => ({ open: document.getElementById('dlgStatusEd').open, cirkels: document.querySelectorAll('#cv #wzLaag circle').length, weg: document.querySelectorAll('#cv #wzLaag title').length, route: document.querySelectorAll('#cv #wzLaag polyline').length, balk: (document.getElementById('wzBalk') || {}).innerText || '' }));
    // AED, brandblusser en ophanglocatie omcirkeld (2 cirkels per stuk: halo + rand), de brandmelder als "weg", de nieuwe route oranje
    ok(!k.open && k.cirkels === 7 && k.weg === 1 && k.route === 1 && /Sinds versie 3/.test(k.balk), 'Op de kaart: nieuw, verplaatst en aangepast omcirkeld, weggehaald als kruisje, nieuwe route gemarkeerd', k);
    if (shots) await e.screenshot({ path: path.join(shots, 'wijzigingen-kaart-1440x900.png') });
    await e.keyboard.press('Escape'); await e.waitForTimeout(100);
    ok(await e.evaluate(() => !document.querySelector('#cv #wzLaag') && !document.getElementById('wzBalk')), 'Esc: markering weg');
    ok(await e.evaluate(() => Revisie.van(DATA.settings).status === 'concept' && DATA.parts[0].symbols.some(s => s.id === 'n1')), 'kijken verandert niets aan het plan');
    // opnieuw vaststellen: nieuwe samenvatting, daarna niets meer veranderd
    await e.click('#statusKnop'); await e.check('#dlgStatusEd input[value=vastgesteld]'); await e.click('#seKnop'); await e.waitForTimeout(200);
    const na = await e.evaluate(() => ({ status: Revisie.van(DATA.settings).status, versie: Revisie.van(DATA.settings).versie, leeg: WIJZIGINGEN.lijst().leeg }));
    ok(na.status === 'vastgesteld' && na.versie === 4 && na.leeg, 'opnieuw vastgesteld (versie 4): de vergelijking begint opnieuw', na);
    await e.click('#statusKnop'); await e.waitForTimeout(100);
    ok(await e.evaluate(() => document.getElementById('seWijz').innerText.trim() === ''), 'vastgesteld en niets veranderd: geen lijst');
    await e.evaluate(() => document.getElementById('dlgStatusEd').close());

    console.log('== kleine verschuiving');
    await e.evaluate(() => { pushUndo(); DATA.parts[0].symbols.find(s => s.id === 'bd1').x += 0.4; markDirty(); render(); }); await e.waitForTimeout(150);
    const kl = await e.evaluate(() => ({ st: Revisie.van(DATA.settings).status, l: WIJZIGINGEN.lijst() }));
    ok(kl.st === 'concept' && !kl.l.leeg && /Symbool verplaatst: Brandblusser/.test(JSON.stringify(kl.l.delen)), 'een verschuiving van 0,4 eenheid: concept én "verplaatst" in de lijst', kl);
    await e.evaluate(() => { document.activeElement.blur(); }); await e.keyboard.press('Control+z'); await e.waitForTimeout(150);
    await e.close();

    console.log('== op een telefoon (390 px)');
    const mctx = await br.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await zaai(mctx, srv.basis); e = await open(mctx, srv.basis, 'wijzig', pfout);
    await e.evaluate(() => { pushUndo(); DATA.parts[0].symbols.push({ id: 'n9', t: 'aed', x: 900, y: 700 }); markDirty(); render(); }); await e.waitForTimeout(150);
    await e.evaluate(() => document.getElementById('statusKnop').click()); await e.waitForTimeout(200);
    const dl = await e.evaluate(() => { const d = document.getElementById('dlgStatusEd').getBoundingClientRect(), vv = visualViewport; return { l: d.left - vv.offsetLeft, r: d.right - vv.offsetLeft, w: vv.width }; });
    ok(dl.l >= 0 && dl.r <= dl.w, 'statusvenster valt binnen het zichtbare scherm', dl);
    let klik = 'ok'; try { await e.click('#wzKaart', { timeout: 3000 }); } catch(x){ klik = 'niet klikbaar'; }
    await e.waitForTimeout(250);
    const bk = await e.evaluate(() => { const b = document.getElementById('wzBalk'); if (!b) return null; const r = b.getBoundingClientRect(), vv = visualViewport; return { w: Math.round(r.width), l: Math.round(r.left - vv.offsetLeft), r: Math.round(r.right - vv.offsetLeft), vw: vv.width }; });
    ok(klik === 'ok' && bk && bk.w >= 300 && bk.l >= 0 && bk.r <= bk.vw, '"Op de kaart" klikbaar, balk over de breedte van het scherm', { klik, bk });
    if (shots) await e.screenshot({ path: path.join(shots, 'wijzigingen-kaart-390x844.png') });
    await e.close(); await mctx.close();
    e = null;

    console.log('== vastgesteld vóór deze functie');
    e = await open(ctx, srv.basis, 'oud', pfout);
    await e.evaluate(() => { pushUndo(); DATA.parts[0].symbols.push({ id: 'q', t: 'aed', x: 900, y: 700 }); markDirty(); render(); }); await e.waitForTimeout(150);
    await e.click('#statusKnop'); await e.waitForTimeout(100);
    ok(/Niet bekend: versie 1 is vastgesteld vóór deze functie/.test(await e.evaluate(() => document.getElementById('seWijz').innerText)), 'uitleg als de vorige vaststelling geen samenvatting heeft');
    await e.close();
    ok(pfout.length === 0, 'geen fouten in de pagina', pfout);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
