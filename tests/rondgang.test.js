#!/usr/bin/env node
/* Spirix Plattegrond · test voor de rondgang op locatie: afvinken, bevindingen met foto op de kaart, afronden, verslag,
   open punten, twee tabbladen, telefoon, zonder internet. Een vastgesteld plan blijft vastgesteld en staat na de rondgang
   precies zo in de opslag (alleen DATA.rondgang komt erbij).
   Gebruik:  node tests/rondgang.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const fs = require('fs');
const zlib = require('zlib');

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
// een foto van 1600 × 1200 (PNG), om het verkleinen te testen
function png(w, h){
  const crc = b => { let c, t = []; for (let n = 0; n < 256; n++){ c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let x = 0xffffffff; for (const y of b) x = t[(x ^ y) & 0xff] ^ (x >>> 8); return (x ^ 0xffffffff) >>> 0; };
  const blok = (tp, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(tp), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 2;
  const rij = Buffer.alloc(1 + w * 3); for (let x = 0; x < w; x++){ rij[1 + x * 3] = (x * 7) & 255; rij[2 + x * 3] = 120; rij[3 + x * 3] = 60; }
  const ruw = Buffer.concat(Array.from({ length: h }, () => rij));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), blok('IHDR', ih), blok('IDAT', zlib.deflateSync(ruw)), blok('IEND', Buffer.alloc(0))]);
}
async function zaai(ctx, basis){
  const pg = await ctx.newPage(); await pg.goto(basis + '/index.html');
  await pg.evaluate(async () => {
    localStorage.setItem('opg-bekijken', '0'); localStorage.setItem('opg-help-gezien', '1');
    const d = nieuwDeel({ id: 'dh', name: 'Hal', w: 1600, h: 1000, ulAlpha: false, rev: '01-12-2026' });
    d.walls = { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 1500, y: 100 }, { id: 'c', x: 1500, y: 900 }, { id: 'd', x: 100, y: 900 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] };
    d.locations = [{ id: 'o1', name: 'Kantine', x: 400, y: 500, rot: 0, lab: 'onder' }];
    d.symbols = [{ id: 'y1', t: 'nooduitgang', x: 1500, y: 500, dir: 0 }, { id: 'y2', t: 'brandblusser', x: 700, y: 300 }, { id: 'y3', t: 'aed', x: 1000, y: 750 }];
    d.routes = [{ id: 'r1', pts: [[420, 500], [1480, 500]] }];
    const e = nieuwDeel({ id: 'dl', name: 'Loods', w: 1000, h: 600, ulAlpha: false, rev: '01-12-2026' });
    e.symbols = [{ id: 'z1', t: 'slanghaspel', x: 300, y: 300 }, { id: 'z2', t: 'nooduitgang', x: 950, y: 300, dir: 0 }];
    const data = leegProjectData('Rondgang BV', 'Weg 1'); data.parts = [d, e];
    await Opslag.bewaar({ id: 'rg', schema: 2, naam: 'Rondgang BV', adres: '', gemaakt: new Date().toISOString(), data });
    const v = JSON.parse(JSON.stringify(data)); Revisie.kies(v, { vast: true, datum: '2026-12-01', versie: 3, door: 'QHSE' });
    await Opslag.bewaar({ id: 'rgvast', schema: 2, naam: 'Rondgang BV', adres: '', gemaakt: new Date().toISOString(), data: v });
  });
  await pg.close();
}
async function open(ctx, basis, id, fouten){
  const pg = await ctx.newPage(); pg.on('pageerror', e => fouten.push(id + ': ' + e));
  await pg.goto(basis + '/bewerken.html?p=' + id);
  await pg.waitForFunction(() => typeof RONDGANG !== 'undefined' && !document.getElementById('laden'));
  await pg.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  await pg.waitForTimeout(250); return pg;
}
const lees = (pg, id) => pg.evaluate(async id => (await Opslag.lees(id)).data, id);
// wat er bij elk bewaren in de tekentafel al werd bijgewerkt (buiten de vingerafdruk, ook zonder rondgang): savedAt en de samenvatting
// voor "wat is er veranderd" (revisie.inhoud, opnieuw berekend over de bij het openen aangevulde inhoud). De rest moet precies gelijk zijn.
const zonderRondgang = d => { const c = JSON.parse(JSON.stringify(d)); delete c.rondgang; delete c.savedAt; if (c.settings && c.settings.revisie) delete c.settings.revisie.inhoud; return vast(c); };
const vast = v => Array.isArray(v) ? '[' + v.map(vast).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + vast(v[k])).join(',') + '}' : JSON.stringify(v);   // sleutels gesorteerd
// waar staat dit punt van de kaart op het scherm
const scherm = (pg, x, y) => pg.evaluate(([x, y]) => { const q = cv.createSVGPoint(); q.x = x; q.y = y; const r = q.matrixTransform(mapCTM()); return [r.x, r.y]; }, [x, y]);
const rij = (pg, id) => `#rgPaneel [data-rgi="${id}"]`;

(async () => {
  const srv = await startServer(), shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch(), pfout = [];
  const foto = path.join(require('os').tmpdir(), 'rondgang-test-foto.png'); fs.writeFileSync(foto, png(1600, 1200));
  try {
    console.log('== bureaublad: een rondgang over een vastgesteld plan');
    { const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } }); await zaai(ctx, srv.basis);
      const p0 = await ctx.newPage(); await p0.goto(srv.basis + '/index.html'); const voor = await lees(p0, 'rgvast'); await p0.close();
      const e = await open(ctx, srv.basis, 'rgvast', pfout);
      ok(await e.evaluate(() => Revisie.van(DATA.settings).status) === 'vastgesteld', 'het plan is vastgesteld (versie 3)');
      ok(await e.isVisible('#bRondgang'), 'knop Rondgang bovenaan');
      await e.click('#bRondgang'); await e.waitForSelector('#rgPaneel .rg-lijst');
      const st = await e.evaluate(() => ({ vm: VIEWMODE, cls: document.body.classList.contains('rondgang'), rijen: [...document.querySelectorAll('#rgPaneel [data-rgi]')].map(l => l.textContent.replace(/[✓!●]/g, '').replace(/\s+/g, ' ').trim()), kop: [...document.querySelectorAll('#rgPaneel h4')].map(h => h.textContent) }));
      ok(st.vm && st.cls, 'rondgang aan: de kaart staat op Bekijken (niets kan per ongeluk verschuiven)', st);
      ok(st.rijen.length === 5 && st.rijen.includes('Nooduitgang') && st.rijen.includes('Brandblusser') && st.rijen.includes('AED') && st.rijen.includes('Plattegrond bij "Kantine"') && st.rijen.includes('Vluchtroute 1 vrij en begaanbaar'), 'lijst: uitgang, blusser, AED, ophanglocatie en vluchtroute', st.rijen);
      ok(st.kop[0] === 'Uitgangen en verzamelplaats' && st.kop.includes('Ophanglocaties') && st.kop.includes('Vluchtroutes'), 'gegroepeerd, uitgangen eerst', st.kop);
      ok(await e.evaluate(() => DATA.rondgang === undefined), 'alleen openen maakt nog niets aan');
      // afvinken in de lijst
      await e.click(rij(e, 'y2') + ' .rg-ok');
      ok(await e.evaluate(() => DATA.rondgang.rondes.length === 1 && DATA.rondgang.rondes[0].vinkjes.dh.y2.s === 'ok' && DATA.rondgang.rondes[0].plan.status === 'vastgesteld' && DATA.rondgang.rondes[0].plan.versie === 3), 'blusser in orde: de rondgang begint, met de versie van het plan erbij');
      ok(await e.evaluate(() => document.querySelector('#RG [data-rg="y2"]').dataset.s) === 'ok', 'op de kaart: groen vinkje bij de blusser');
      ok(/1\s*van 7 gecontroleerd/.test(await e.textContent('#rgTel')), 'teller: 1 van 7 (alle gebouwdelen)', await e.textContent('#rgTel'));
      // nog een keer tikken: weer open
      await e.click(rij(e, 'y2') + ' .rg-ok'); ok(await e.evaluate(() => !DATA.rondgang.rondes[0].vinkjes.dh), 'nog eens tikken: niet meer afgevinkt');
      await e.click(rij(e, 'y2') + ' .rg-ok'); await e.click(rij(e, 'o1') + ' .rg-ok'); await e.click(rij(e, 'r1') + ' .rg-ok');
      // op de kaart tikken op de AED: balkje, afwijking met notitie en foto
      const [ax, ay] = await scherm(e, 1000, 750); await e.mouse.click(ax, ay); await e.waitForSelector('#rgBalk:not([hidden])');
      ok(/AED/.test(await e.textContent('#rgBalk')), 'tik op de AED op de kaart: balkje met In orde / Afwijking / Notitie', await e.textContent('#rgBalk'));
      ok(await e.evaluate(() => document.querySelector('#rgPaneel .rg-it.gekozen') && document.querySelector('#rgPaneel .rg-it.gekozen').dataset.rgi) === 'y3', 'en in de lijst gekozen');
      ok(await e.evaluate(() => JSON.stringify(P().symbols.find(s => s.id === 'y3'))) === JSON.stringify({ id: 'y3', t: 'aed', x: 1000, y: 750 }), 'de AED is niet verschoven');
      await e.click('#rgBalk [data-rgk="afw"]'); await e.waitForSelector('#dlgRondgang[open]');
      await e.fill('#rgdTekst', 'AED-kast leeg, apparaat ligt bij de receptie');
      await e.setInputFiles('#rgdFile', foto); await e.waitForSelector('#rgdFotos img');
      await e.click('#rgdJa');
      const p1 = await e.evaluate(() => { const q = DATA.rondgang.punten[0]; return q && { item: q.item, deel: q.deel, x: q.x, y: q.y, tekst: q.tekst, n: (q.fotos || []).length, jpg: /^data:image\/jpeg;base64,/.test(q.fotos[0]), kb: Math.round(q.fotos[0].length * 0.75 / 1024), s: DATA.rondgang.rondes[0].vinkjes.dh.y3.s }; });
      ok(p1 && p1.item === 'y3' && p1.deel === 'dh' && p1.x === 1000 && p1.y === 750 && p1.s === 'afw' && /AED-kast leeg/.test(p1.tekst), 'afwijking: bevinding vastgepind op de AED', p1);
      const dim = await e.evaluate(() => new Promise(r => { const i = new Image(); i.onload = () => r([i.naturalWidth, i.naturalHeight]); i.src = DATA.rondgang.punten[0].fotos[0]; }));
      ok(p1 && p1.n === 1 && p1.jpg && dim[0] === 1280 && dim[1] === 960, 'foto verkleind naar 1280 × 960 en opnieuw opgeslagen als JPEG (zonder EXIF)', { dim, kb: p1 && p1.kb });
      ok(await e.evaluate(() => document.querySelectorAll('#RG .rg-pin[data-af="0"]').length) === 1, 'op de kaart: een speld met nummer 1');
      // een bevinding op een losse plek
      await e.click('#rgPaneel [data-rga="plaats"]');
      const [bx, by] = await scherm(e, 1200, 300); await e.mouse.click(bx, by); await e.waitForSelector('#dlgRondgang[open]');
      await e.fill('#rgdTekst', 'Pallets voor de nooduitgang'); await e.click('#rgdJa');
      const p2 = await e.evaluate(() => DATA.rondgang.punten[1]);
      ok(p2 && p2.x === Math.round(p2.x) && Math.abs(p2.x - 1200) < 3 && Math.abs(p2.y - 300) < 3 && !p2.item, 'bevinding op de kaart: op de plek waar je tikte', p2);
      // annuleren of leeg laten: geen lege bevinding
      await e.click('#rgPaneel [data-rga="plaats"]'); const [cx2, cy2] = await scherm(e, 600, 700); await e.mouse.click(cx2, cy2); await e.waitForSelector('#dlgRondgang[open]'); await e.click('#rgdJa');
      ok(await e.evaluate(() => DATA.rondgang.punten.length) === 2, 'lege bevinding: niet bewaard');
      ok(/Open punten\s*\(2\)/.test(await e.textContent('#rgPaneel')), 'twee open punten in het paneel');
      if (shots) await e.screenshot({ path: path.join(shots, 'rondgang-bureaublad.png') });
      // Ctrl+Z tijdens de rondgang: verandert niets (de kaart staat op Bekijken; afvinken staat buiten Ongedaan maken)
      await e.keyboard.press('Control+z'); await e.waitForTimeout(100);
      ok(await e.evaluate(() => DATA.rondgang.rondes[0].vinkjes.dh.y2.s === 'ok' && DATA.rondgang.punten.length === 2 && Revisie.van(DATA.settings).status === 'vastgesteld'), 'Ctrl+Z: vinkjes en bevindingen blijven');
      ok(await e.evaluate(() => Revisie.van(DATA.settings).status === 'vastgesteld' && /Vastgesteld/.test(document.getElementById('statusKnop').textContent)), 'na afvinken en bevindingen: nog steeds vastgesteld');
      await e.evaluate(() => Bewaren.nu());
      const na = await lees(e, 'rgvast');
      ok(na.settings.revisie.status === 'vastgesteld' && na.settings.revisie.hash === voor.settings.revisie.hash && na.settings.revisie.versie === 3, 'opgeslagen: vastgesteld, dezelfde vingerafdruk, versie 3', na.settings.revisie);
      ok(zonderRondgang(na) === zonderRondgang(voor), 'opgeslagen: de plattegronden precies zoals ze waren, alleen de rondgang erbij');
      ok(await e.evaluate(d => Revisie.hash(d) === d.settings.revisie.hash, na), 'de vingerafdruk van de opgeslagen inhoud klopt met de vaststelling');
      ok(na.rondgang && na.rondgang.punten.length === 2 && na.rondgang.rondes[0].vinkjes.dh.y3.s === 'afw', 'de rondgang staat in de opslag');
      // afronden
      await e.click('#rgPaneel [data-rga="afronden"]'); await e.waitForSelector('#dlgRgAf[open]');
      const sam = await e.textContent('#rgaSam');
      ok(/3 in orde, 1 met een afwijking, 3 niet gecontroleerd\. 2 open punten/.test(sam), 'afronden: samenvatting', sam);
      await e.fill('#rgaDoor', 'J. de Vries'); await e.click('#dlgRgAf button[type=submit]');
      const rd = await e.evaluate(() => DATA.rondgang.rondes[0]);
      ok(rd.eind && rd.door === 'J. de Vries' && rd.plan.status === 'vastgesteld' && rd.plan.versie === 3, 'afgerond: datum, door wie en welke versie van het plan', rd);
      ok(/Eerdere rondgangen/.test(await e.textContent('#rgPaneel')) && /Open punten\s*\(2\)/.test(await e.textContent('#rgPaneel')), 'paneel: eerdere rondgang erbij, de open punten blijven staan');
      // verslag
      const [pop] = await Promise.all([ctx.waitForEvent('page'), e.click('#rgPaneel .rg-eerder [data-rgv]')]);
      await pop.waitForLoadState(); const vt = await pop.evaluate(() => document.body.innerText);
      ok(/Rondgang Rondgang BV/.test(vt) && /J\. de Vries/.test(vt) && /Vastgesteld, versie 3/.test(vt), 'verslag: kop, door wie, plattegrond vastgesteld versie 3', vt.slice(0, 300));
      ok(/Brandblusser\s+Blusmiddelen en brandmelders\s+In orde/.test(vt) && /AED\s+EHBO en AED\s+Afwijking/.test(vt) && /Brandslanghaspel\s+Blusmiddelen en brandmelders\s+Niet gecontroleerd/.test(vt), 'verslag: per onderdeel in orde, afwijking of niet gecontroleerd (ook de Loods)', vt);
      ok(/AED-kast leeg/.test(vt) && /Pallets voor de nooduitgang/.test(vt) && await pop.evaluate(() => document.querySelectorAll('img.foto').length) === 1, 'verslag: bevindingen met foto');
      if (shots) await pop.screenshot({ path: path.join(shots, 'rondgang-verslag.png'), fullPage: true });
      await pop.close();
      // afhandelen en verwijderen
      await e.click('#rgPaneel [data-rgp]'); await e.waitForSelector('#dlgRondgang[open]');
      ok(await e.inputValue('#rgdTekst') === 'AED-kast leeg, apparaat ligt bij de receptie' && await e.evaluate(() => document.querySelectorAll('#rgdFotos img').length) === 1, 'open punt aanklikken: de bevinding met foto');
      await e.check('#rgdAf'); await e.click('#rgdJa');
      ok(await e.evaluate(() => !!DATA.rondgang.punten[0].af && document.querySelector('#RG .rg-pin[data-af="1"]') !== null) && /Open punten\s*\(1\)/.test(await e.textContent('#rgPaneel')), 'afgehandeld: grijze speld, nog 1 open punt');
      await e.click('#rgPaneel [data-rgp]'); await e.waitForSelector('#dlgRondgang[open]'); await e.click('#rgdWeg');
      ok(await e.evaluate(() => DATA.rondgang.punten.length === 1 && DATA.rondgang.weg.length === 1), 'verwijderd (en onthouden, zodat een ander tabblad hem niet terugzet)');
      // sluiten: weer Bewerken zoals het was
      await e.click('#rgPaneel [data-rga="stop"]');
      ok(await e.evaluate(() => !VIEWMODE && !document.body.classList.contains('rondgang') && !document.getElementById('RG')), 'rondgang dicht: weer Bewerken, geen vinkjes op de kaart');
      await e.evaluate(() => Bewaren.nu()); await e.close();
      // opnieuw openen: alles is er nog, en het plan is nog vastgesteld
      const e2 = await open(ctx, srv.basis, 'rgvast', pfout);
      ok(await e2.evaluate(() => Revisie.van(DATA.settings).status === 'vastgesteld' && DATA.rondgang.rondes.length === 1 && DATA.rondgang.punten.length === 1), 'opnieuw geopend: vastgesteld, rondgang en punt bewaard');
      await e2.click('#bRondgang'); await e2.waitForSelector('#rgPaneel .rg-lijst');
      ok(/Vink het eerste onderdeel af/.test(await e2.textContent('#rgPaneel')) && await e2.evaluate(() => document.querySelectorAll('#RG [data-s="ok"]').length) === 0, 'een nieuwe rondgang begint leeg; de vorige staat onder "Eerdere rondgangen"');
      await e2.click(rij(e2, 'y1') + ' .rg-ok');
      ok(await e2.evaluate(() => DATA.rondgang.rondes.length === 2 && !DATA.rondgang.rondes[1].eind), 'eerste vinkje: tweede rondgang');
      await e2.evaluate(() => Bewaren.nu());
      const na2 = await lees(e2, 'rgvast');
      ok(zonderRondgang(na2) === zonderRondgang(voor) && na2.settings.revisie.status === 'vastgesteld', 'nog steeds precies de vastgestelde inhoud in de opslag');
      // een wijziging aan de tekening maakt wel concept (de rondgang verandert daar niets aan)
      await e2.click('#rgPaneel [data-rga="stop"]');
      await e2.evaluate(() => { pushUndo(); P().symbols.push({ id: 'nieuw', t: 'brandblusser', x: 200, y: 200 }); markDirty(); render(); });
      await e2.waitForTimeout(150);
      ok(await e2.evaluate(() => Revisie.van(DATA.settings).status) === 'concept', 'een symbool erbij: wel concept');
      await e2.keyboard.press('Control+z'); await e2.waitForTimeout(150);
      ok(await e2.evaluate(() => Revisie.van(DATA.settings).status === 'vastgesteld' && DATA.rondgang.rondes.length === 2), 'Ctrl+Z: weer vastgesteld, de rondgang blijft');
      await e2.close();
      await ctx.close(); }

    console.log('== twee tabbladen: "Mijn versie bewaren" houdt de vinkjes van allebei');
    { const ctx = await br.newContext({ viewport: { width: 1280, height: 860 } }); await zaai(ctx, srv.basis);
      const a = await open(ctx, srv.basis, 'rg', pfout), b = await open(ctx, srv.basis, 'rg', pfout);
      await a.click('#bRondgang'); await b.click('#bRondgang'); await a.waitForSelector('#rgPaneel .rg-lijst'); await b.waitForSelector('#rgPaneel .rg-lijst');
      await a.click(rij(a, 'y2') + ' .rg-ok'); await b.click(rij(b, 'y1') + ' .rg-afw'); await b.waitForSelector('#dlgRondgang[open]'); await b.fill('#rgdTekst', 'Deur klemt'); await b.click('#rgdJa');
      await a.evaluate(() => Bewaren.nu());
      const keus = b.waitForSelector('#dlgBewaren[open]', { timeout: 5000 }).then(() => b.click('#bwrKnoppen button:has-text("Mijn versie bewaren")')).catch(() => null);
      await b.evaluate(() => Bewaren.nu()); await keus; await b.waitForTimeout(400); await b.evaluate(() => Bewaren.nu());
      const d = await lees(b, 'rg');
      const v = d.rondgang && d.rondgang.rondes.length === 1 && d.rondgang.rondes[0].vinkjes.dh;
      ok(v && v.y2 && v.y2.s === 'ok' && v.y1 && v.y1.s === 'afw' && d.rondgang.punten.length === 1, 'opgeslagen: het vinkje uit het ene tabblad en de afwijking uit het andere, één rondgang', d.rondgang);
      await ctx.close(); }

    console.log('== telefoon (390 × 844): paneel van onderen, tikken op de kaart');
    { const ctx = await br.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); await zaai(ctx, srv.basis);
      const e = await open(ctx, srv.basis, 'rgvast', pfout);
      const kn = await e.evaluate(() => [...document.querySelectorAll('.top button')].filter(b => b.offsetParent && getComputedStyle(b).display !== 'none').map(b => { const r = b.getBoundingClientRect(); return [b.id || b.className, Math.round(r.right)]; }));
      ok(kn.every(([, r]) => r <= 390) && kn.find(k => k[0] === 'bRondgang'), 'alle knoppen bovenaan binnen het scherm, ook Rondgang', kn);
      await e.tap('#bRondgang'); await e.waitForSelector('#rgPaneel .rg-lijst');
      const r = await e.evaluate(() => { const b = document.getElementById('rgPaneel').getBoundingClientRect(), s = document.getElementById('stage').getBoundingClientRect(); return { x: Math.round(b.x), w: Math.round(b.width), y: Math.round(b.y), onder: Math.round(b.bottom), kaart: Math.round(s.width) }; });
      ok(r.x === 0 && r.w === 390 && r.y > 844 * 0.45 && r.onder <= 845 && r.kaart === 390, 'paneel als blad van onderen, de kaart de hele breedte erboven', r);
      ok(await e.evaluate(() => document.documentElement.scrollWidth) === 390, 'niets schuift opzij');
      const kn2 = await e.evaluate(() => [...document.querySelectorAll('#rgPaneel .rg-vk button')].slice(0, 2).map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }));
      ok(kn2.every(([w, h]) => w >= 44 && h >= 44), 'vinkknoppen minstens 44 × 44 px', kn2);
      await e.tap(rij(e, 'y2') + ' .rg-ok');
      ok(await e.evaluate(() => DATA.rondgang.rondes[0].vinkjes.dh.y2.s) === 'ok', 'tik op ✓: afgevinkt');
      // de nooduitgang op de kaart aantikken (boven het blad)
      await e.evaluate(() => { const v = view[P().id]; v.x = 1100; v.y = 200; v.w = 800; v.h = 800 * cv.clientHeight / cv.clientWidth; renderCanvas(); });
      const [nx, ny] = await scherm(e, 1500, 500); await e.touchscreen.tap(nx, ny); await e.waitForSelector('#rgBalk:not([hidden])');
      ok(/Nooduitgang/.test(await e.textContent('#rgBalk')), 'tik op de nooduitgang op de kaart: balkje', { nx, ny });
      await e.tap('#rgBalk [data-rgk="ok"]');
      ok(await e.evaluate(() => DATA.rondgang.rondes[0].vinkjes.dh.y1.s) === 'ok', 'In orde via het balkje');
      ok(await e.evaluate(() => JSON.stringify(P().symbols.find(s => s.id === 'y1'))) === JSON.stringify({ id: 'y1', t: 'nooduitgang', x: 1500, y: 500, dir: 0 }), 'de nooduitgang is niet verschoven');
      if (shots) await e.screenshot({ path: path.join(shots, 'rondgang-telefoon.png') });
      await e.tap('#rgPaneel .rg-greep');
      const kl = await e.evaluate(() => Math.round(document.getElementById('rgPaneel').getBoundingClientRect().height));
      ok(kl < 150, 'greep: het blad klein (alleen kop en teller), meer kaart', kl);
      await e.evaluate(() => Bewaren.nu());
      ok(await e.evaluate(async () => { const d = (await Opslag.lees('rgvast')).data; return d.settings.revisie.status === 'vastgesteld' && Revisie.hash(d) === d.settings.revisie.hash; }), 'bewaard en nog steeds vastgesteld');
      await ctx.close(); }

    console.log('== zonder internet');
    { const ctx = await br.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true }); await zaai(ctx, srv.basis);
      const e = await open(ctx, srv.basis, 'rgvast', pfout);
      await e.evaluate(() => navigator.serviceWorker && navigator.serviceWorker.ready);
      await e.reload(); await e.waitForFunction(() => typeof RONDGANG !== 'undefined' && !document.getElementById('laden'));
      ok(await e.evaluate(() => !!navigator.serviceWorker.controller), 'de app is bewaard voor gebruik zonder verbinding');
      await ctx.setOffline(true);
      await e.reload(); await e.waitForFunction(() => typeof RONDGANG !== 'undefined' && !document.getElementById('laden'), null, { timeout: 10000 });
      ok(await e.evaluate(() => !navigator.onLine), 'geen verbinding');
      await e.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
      await e.click('#bRondgang'); await e.waitForSelector('#rgPaneel .rg-lijst');
      await e.click(rij(e, 'y3') + ' .rg-ok');
      await e.click('#rgPaneel [data-rga="plaats"]'); const [px, py] = await scherm(e, 800, 600); await e.mouse.click(px, py); await e.waitForSelector('#dlgRondgang[open]');
      await e.fill('#rgdTekst', 'Noodverlichting boven de deur doet het niet'); await e.setInputFiles('#rgdFile', foto); await e.waitForSelector('#rgdFotos img'); await e.click('#rgdJa');
      await e.evaluate(() => Bewaren.nu());
      const d = await lees(e, 'rgvast');
      ok(d.rondgang && d.rondgang.rondes[0].vinkjes.dh.y3.s === 'ok' && d.rondgang.punten[0].fotos.length === 1 && d.settings.revisie.status === 'vastgesteld', 'zonder internet: afvinken, bevinding met foto, bewaard; plan vastgesteld');
      await e.reload(); await e.waitForFunction(() => typeof RONDGANG !== 'undefined' && !document.getElementById('laden'), null, { timeout: 10000 });
      ok(await e.evaluate(() => DATA.rondgang && DATA.rondgang.punten.length === 1), 'opnieuw geladen zonder internet: de bevinding is er nog');
      // het startscherm werkt ook zonder verbinding
      await e.goto(srv.basis + '/index.html'); await e.waitForFunction(() => typeof Opslag !== 'undefined');
      ok(await e.evaluate(async () => !!(await Opslag.lees('rgvast'))), 'startscherm zonder internet');
      await ctx.setOffline(false); await ctx.close(); }

    console.log('== vingerafdruk: de rondgang telt niet mee');
    { const ctx = await br.newContext(); await zaai(ctx, srv.basis); const pg = await ctx.newPage(); await pg.goto(srv.basis + '/index.html');
      const h = await pg.evaluate(async () => { const d = (await Opslag.lees('rgvast')).data, h0 = Revisie.hash(d);
        d.rondgang = { v: 1, rondes: [{ id: 'x', start: '2026-12-03T10:00:00Z', vinkjes: { dh: { y1: { s: 'afw', t: 'x' } } } }], punten: [{ id: 'p', deel: 'dh', x: 1, y: 2, tekst: 't', fotos: ['data:image/jpeg;base64,' + 'A'.repeat(5000)] }] };
        const h1 = Revisie.hash(d), c = Revisie.controleer(d, 'Rondgang BV');
        await Opslag.bewaar({ id: 'rgvast2', schema: 2, naam: 'Rondgang BV', adres: '', gemaakt: new Date().toISOString(), data: d });
        const t = (await Opslag.lees('rgvast2')).data; return { h0, h1, c, st: t.settings.revisie.status }; });
      ok(h.h0 === h.h1 && h.c === false && h.st === 'vastgesteld', 'Revisie.hash gelijk met en zonder rondgang; bewaren via het startscherm houdt het vastgesteld', h);
      // dupliceren op het startscherm: de kopie krijgt de rondgangen, bevindingen en foto's niet mee
      await pg.reload(); await pg.waitForSelector('.proj[data-id="rgvast2"]');
      await pg.click('.proj[data-id="rgvast2"] .meer'); await pg.click('.pmenu [data-a="dup"]'); await pg.waitForTimeout(300);
      const dup = await pg.evaluate(async () => { const l = await Opslag.alle(); const r = l.find(x => / \(kopie\)$/.test(x.naam)); return r && { rg: 'rondgang' in r.data, n: r.data.parts.length }; });
      ok(dup && dup.rg === false && dup.n === 2, 'dupliceren: zonder rondgang en foto\'s', dup);
      await ctx.close(); }

    ok(pfout.length === 0, 'geen fouten in de pagina', pfout);
  } finally { await br.close(); srv.stop(); try { fs.unlinkSync(foto); } catch(e){} }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
