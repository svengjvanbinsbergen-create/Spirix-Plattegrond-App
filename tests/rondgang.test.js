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
    e.calSymbols = [{ id: 'c1', t: 'bw_bmc', x: 100, y: 100 }];   // alleen op de brandweerplattegrond: niet in de rondgang
    const t = nieuwDeel({ id: 'dt', name: 'Terrein', w: 800, h: 600, ulAlpha: false }); t.calOnly = true; t.symbols = [{ id: 't1', t: 'brandblusser', x: 100, y: 100 }];
    const data = leegProjectData('Rondgang BV', 'Weg 1'); data.parts = [d, e, t];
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
      await e.click(rij(e, 'y2') + ' .rg-ok'); ok(await e.evaluate(() => { const v = DATA.rondgang.rondes[0].vinkjes.dh.y2; return v.s === '' && !!v.t && document.querySelector('#RG [data-rg="y2"]').dataset.s === 'open'; }), 'nog eens tikken: niet meer afgevinkt (met tijd, zodat een ander tabblad het niet terugzet)');
      await e.click(rij(e, 'y2') + ' .rg-ok'); await e.click(rij(e, 'o1') + ' .rg-ok'); await e.click(rij(e, 'r1') + ' .rg-ok');
      // op de kaart tikken op de AED: balkje, afwijking met notitie en foto
      const [ax, ay] = await scherm(e, 1000, 750); await e.mouse.click(ax, ay); await e.waitForSelector('#rgBalk:not([hidden])');
      ok(/AED/.test(await e.textContent('#rgBalk')), 'tik op de AED op de kaart: balkje met In orde / Afwijking / Notitie', await e.textContent('#rgBalk'));
      ok(await e.evaluate(() => document.querySelector('#rgPaneel .rg-it.gekozen') && document.querySelector('#rgPaneel .rg-it.gekozen').dataset.rgi) === 'y3', 'en in de lijst gekozen');
      ok(await e.evaluate(() => JSON.stringify(P().symbols.find(s => s.id === 'y3'))) === JSON.stringify({ id: 'y3', t: 'aed', x: 1000, y: 750 }), 'de AED is niet verschoven');
      await e.click('#rgBalk [data-rgk="afw"]'); await e.waitForSelector('#dlgRondgang[open]');
      await e.fill('#rgdTekst', 'AED-kast leeg, apparaat ligt bij de receptie');
      await e.setInputFiles('#rgdFile', foto); await e.waitForSelector('#rgdFotos img');
      await e.click('#rgdJa'); await e.waitForSelector('#dlgRondgang', { state: 'hidden' });
      const p1 = await e.evaluate(async () => { const q = DATA.rondgang.punten[0]; const b = q && q.fotos && await Fotos.lees(Bewaren.id, q.fotos[0]);
        return q && { item: q.item, deel: q.deel, x: q.x, y: q.y, tekst: q.tekst, n: (q.fotos || []).length, ref: Fotos.geldig(q.fotos[0]), jpg: !!b && b.type === 'image/jpeg', kb: b && Math.round(b.size / 1024), s: DATA.rondgang.rondes[0].vinkjes.dh.y3.s }; });
      ok(p1 && p1.item === 'y3' && p1.deel === 'dh' && p1.x === 1000 && p1.y === 750 && p1.s === 'afw' && /AED-kast leeg/.test(p1.tekst), 'afwijking: bevinding vastgepind op de AED', p1);
      const dim = await e.evaluate(async () => { const b = await Fotos.lees(Bewaren.id, DATA.rondgang.punten[0].fotos[0]); const i = await createImageBitmap(b); return [i.width, i.height]; });
      ok(p1 && p1.n === 1 && p1.ref && p1.jpg && dim[0] === 1280 && dim[1] === 960, 'foto verkleind naar 1280 × 960, opnieuw opgeslagen als JPEG (zonder EXIF), in de aparte foto-opslag; het project heeft alleen het id', { dim, p1 });
      ok(await e.evaluate(() => document.querySelectorAll('#RG .rg-pin[data-af="0"]').length) === 1, 'op de kaart: een speld met nummer 1');
      // een bevinding op een losse plek
      await e.click('#rgPaneel [data-rga="plaats"]');
      const [bx, by] = await scherm(e, 1200, 300); await e.mouse.click(bx, by); await e.waitForSelector('#dlgRondgang[open]');
      await e.fill('#rgdTekst', 'Pallets voor de nooduitgang'); await e.click('#rgdJa'); await e.waitForSelector('#dlgRondgang', { state: 'hidden' });
      const p2 = await e.evaluate(() => DATA.rondgang.punten[1]);
      ok(p2 && p2.x === Math.round(p2.x) && Math.abs(p2.x - 1200) < 3 && Math.abs(p2.y - 300) < 3 && !p2.item, 'bevinding op de kaart: op de plek waar je tikte', p2);
      // annuleren of leeg laten: geen lege bevinding
      await e.click('#rgPaneel [data-rga="plaats"]'); const [cx2, cy2] = await scherm(e, 600, 700); await e.mouse.click(cx2, cy2); await e.waitForSelector('#dlgRondgang[open]'); await e.click('#rgdJa'); await e.waitForSelector('#dlgRondgang', { state: 'hidden' });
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
      ok(!/data:image/.test(JSON.stringify(na)) && JSON.stringify(na).length < 60000, 'het project bevat geen foto\'s (alleen verwijzingen): klein bij elk vinkje', JSON.stringify(na).length);
      // afronden
      await e.click('#rgPaneel [data-rga="afronden"]'); await e.waitForSelector('#dlgRgAf[open]');
      const sam = await e.textContent('#rgaSam');
      ok(/3 in orde, 1 met een afwijking, 3 niet gecontroleerd\. 2 open punten/.test(sam), 'afronden: samenvatting', sam);
      await e.fill('#rgaDoor', 'J. de Vries'); await e.click('#dlgRgAf button[type=submit]'); await e.waitForSelector('#dlgRgAf', { state: 'hidden' });
      const rd = await e.evaluate(() => DATA.rondgang.rondes[0]);
      ok(rd.verslag && rd.verslag.items.length === 7 && rd.verslag.items.find(x => x.id === 'y3').s === 'afw' && rd.verslag.items.find(x => x.id === 'y3').naam === 'AED' && rd.verslag.punten.length === 2 && /^sha256:[0-9a-f]{64}$/.test(rd.controle), 'afronden legt een momentopname vast (7 onderdelen, 2 bevindingen) met een SHA-256-controlegetal', { n: rd.verslag && rd.verslag.items.length, c: rd.controle });
      ok(rd.eind && rd.door === 'J. de Vries' && rd.plan.status === 'vastgesteld' && rd.plan.versie === 3, 'afgerond: datum, door wie en welke versie van het plan', rd);
      ok(/Eerdere rondgangen/.test(await e.textContent('#rgPaneel')) && /Open punten\s*\(2\)/.test(await e.textContent('#rgPaneel')), 'paneel: eerdere rondgang erbij, de open punten blijven staan');
      // verslag
      const [pop] = await Promise.all([ctx.waitForEvent('page'), e.click('#rgPaneel .rg-eerder [data-rgv]')]);
      await pop.waitForLoadState(); await pop.waitForFunction(() => document.body && /Rondgang/.test(document.body.innerText), null, { timeout: 10000 }).catch(() => {}); const vt = await pop.evaluate(() => document.body.innerText);
      ok(/Rondgang Rondgang BV/.test(vt) && /J\. de Vries/.test(vt) && /Vastgesteld, versie 3/.test(vt), 'verslag: kop, door wie, plattegrond vastgesteld versie 3', vt.slice(0, 300));
      ok(/Brandblusser\s+Blusmiddelen en brandmelders\s+In orde/.test(vt) && /AED\s+EHBO en AED\s+Afwijking/.test(vt) && /Brandslanghaspel\s+Blusmiddelen en brandmelders\s+Niet gecontroleerd/.test(vt), 'verslag: per onderdeel in orde, afwijking of niet gecontroleerd (ook de Loods)', vt);
      await pop.waitForFunction(() => { const i = document.querySelector('img.foto'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 }).catch(() => {});
      ok(/AED-kast leeg/.test(vt) && /Pallets voor de nooduitgang/.test(vt) && await pop.evaluate(() => { const i = document.querySelectorAll('img.foto'); return i.length === 1 && i[0].naturalWidth === 1280; }), 'verslag: bevindingen met foto');
      ok(/Controlegetal\s+klopt\s+sha256:[0-9a-f]{64}/.test(vt) && /per ongeluk/.test(vt) && /PDF of afdruk/.test(vt), "verslag: controlegetal groot in beeld, klopt, met uitleg wat het wel en niet bewijst");
      ok(/Niet in deze rondgang/.test(vt) && /Loods: 1 voorziening voor de brandweer/.test(vt) && /"Terrein" staat alleen op de brandweerplattegrond/.test(vt), 'verslag: wat er niet bij hoort en waarom (brandweervoorziening, gebouwdeel alleen voor de brandweer)', vt.slice(-700));
      if (shots) await pop.screenshot({ path: path.join(shots, 'rondgang-verslag.png'), fullPage: true });
      await pop.close();
      // afhandelen en verwijderen
      await e.click('#rgPaneel [data-rgp]'); await e.waitForSelector('#dlgRondgang[open]');
      ok(await e.inputValue('#rgdTekst') === 'AED-kast leeg, apparaat ligt bij de receptie' && await e.evaluate(() => document.querySelectorAll('#rgdFotos img').length) === 1, 'open punt aanklikken: de bevinding met foto');
      await e.check('#rgdAf'); await e.click('#rgdJa'); await e.waitForSelector('#dlgRondgang', { state: 'hidden' });
      ok(await e.evaluate(() => !!DATA.rondgang.punten[0].af && document.querySelector('#RG .rg-pin[data-af="1"]') !== null) && /Open punten\s*\(1\)/.test(await e.textContent('#rgPaneel')), 'afgehandeld: grijze speld, nog 1 open punt');
      await e.click('#rgPaneel [data-rgp]'); await e.waitForSelector('#dlgRondgang[open]'); await e.click('#rgdWeg');
      ok(await e.evaluate(() => DATA.rondgang.punten.length === 1 && DATA.rondgang.weg.length === 1), 'verwijderd (en onthouden, zodat een ander tabblad hem niet terugzet)');
      // het oude verslag verandert niet: niet door afhandelen of verwijderen, niet door de tekening te wijzigen
      const oud = await e.evaluate(async () => { const id = DATA.rondgang.rondes[0].id, v0 = JSON.stringify(DATA.rondgang.rondes[0].verslag);
        const P0 = JSON.parse(JSON.stringify(DATA.parts[0].symbols)); DATA.parts[0].symbols = DATA.parts[0].symbols.filter(x => x.id !== 'y2'); DATA.parts[0].symbols.push({ id: 'nieuw2', t: 'brandblusser', x: 300, y: 800 });
        const h = await RONDGANG.verslagHTML(id); DATA.parts[0].symbols = P0;
        return { zelfde: JSON.stringify(DATA.rondgang.rondes[0].verslag) === v0, h }; });
      const ot = oud.h.replace(/<style[\s\S]*?<\/style>/, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      ok(oud.zelfde && /Brandblusser Blusmiddelen en brandmelders In orde/.test(ot) && (ot.match(/Niet gecontroleerd/g) || []).length === 3 + 0 && /AED-kast leeg.*Open/.test(ot), 'oud verslag: blusser weg en een nieuwe erbij in de tekening, bevinding afgehandeld en een verwijderd: het verslag blijft zoals bij afronden', ot.slice(0, 600));
      ok(/Na het afronden.*Afgehandeld.*Verwijderd/.test(ot) && /los van het verslag hierboven/.test(ot), 'afhandelen en verwijderen staan apart, met datum, onder "Na het afronden"', ot.slice(-500));
      const vals = await e.evaluate(async () => { const r = DATA.rondgang.rondes[0], v = JSON.parse(JSON.stringify(r.verslag)); r.verslag.items[0].s = 'ok'; const h = await RONDGANG.verslagHTML(r.id); r.verslag = v; return h; });
      ok(/klopt niet meer met het controlegetal/.test(vals), 'met de hand gewijzigd verslag: het verslag zegt dat het controlegetal niet klopt');
      ok(await e.evaluate(async () => !!(await Fotos.lees(Bewaren.id, DATA.rondgang.rondes[0].verslag.punten[0].fotos[0]))), 'de foto van het verslag blijft bewaard');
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
      await e2.evaluate(() => { sel = []; render(); });
      const pt = await e2.textContent('#props');
      ok(/Rondgang [^:]{4,30}: \d+ van \d+ in orde/.test(pt) && !/Nog niet gecontroleerd/.test(pt), 'eigenschappen van het gebouwdeel: de uitkomst van de laatste rondgang, niet "Nog niet gecontroleerd"', pt.replace(/\s+/g, ' ').slice(0, 300));
      await e2.evaluate(() => { pushUndo(); P().symbols.push({ id: 'nieuw', t: 'brandblusser', x: 200, y: 200 }); markDirty(); render(); });
      await e2.waitForTimeout(150);
      ok(await e2.evaluate(() => Revisie.van(DATA.settings).status) === 'concept', 'een symbool erbij: wel concept');
      await e2.keyboard.press('Control+z'); await e2.waitForTimeout(150);
      ok(await e2.evaluate(() => Revisie.van(DATA.settings).status === 'vastgesteld' && DATA.rondgang.rondes.length === 2), 'Ctrl+Z: weer vastgesteld, de rondgang blijft');
      await e2.close();
      await ctx.close(); }

    console.log('== twee tabbladen');
    { const ctx = await br.newContext({ viewport: { width: 1280, height: 860 } }); await zaai(ctx, srv.basis);
      // (de pagina kan net herladen: opnieuw proberen tot hij er is)
      const klaar = async pg => { for (let i = 0; i < 40; i++){ try { if (await pg.evaluate(() => typeof RONDGANG !== 'undefined' && !document.getElementById('laden') && RONDGANG.aan)) return true; } catch(e){} await pg.waitForTimeout(250); } return false; };
      const vk = d => Object.fromEntries(Object.entries(d.rondgang.rondes.find(x => !x.eind).vinkjes.dh || {}).map(([k, v]) => [k, v.s]));
      let a = await open(ctx, srv.basis, 'rg', pfout), b = await open(ctx, srv.basis, 'rg', pfout);
      await a.click('#bRondgang'); await b.click('#bRondgang'); await a.waitForSelector('#rgPaneel .rg-lijst'); await b.waitForSelector('#rgPaneel .rg-lijst');
      let dialoog = false; const kijk = b.waitForSelector('#dlgBewaren[open]', { timeout: 4000 }).then(() => { dialoog = true; }).catch(() => {});
      // allebei alleen afgevinkt, vlak na elkaar: geen vraag, alles samen, en b blijft in de rondgang
      await a.evaluate(() => { document.querySelector('#rgPaneel [data-rgi="y2"] [data-rga="ok"]').click(); });
      await b.evaluate(() => { document.querySelector('#rgPaneel [data-rgi="y1"] [data-rga="afw"]').click(); }); await b.fill('#rgdTekst', 'Deur klemt'); await b.click('#rgdJa'); await b.waitForSelector('#dlgRondgang', { state: 'hidden' });
      await a.evaluate(() => Bewaren.nu()); await b.evaluate(() => Bewaren.nu()).catch(() => {}); await kijk; await b.waitForTimeout(500);
      ok(!dialoog && await klaar(b), 'alleen afgevinkt in allebei: geen vraag, en het tabblad blijft in de rondgang', { dialoog });
      let d = await lees(a, 'rg');
      ok(JSON.stringify(vk(d)) === JSON.stringify({ y2: 'ok', y1: 'afw' }) && d.rondgang.punten.length === 1 && d.rondgang.rondes.length === 1, 'opgeslagen: het vinkje uit het ene tabblad en de afwijking uit het andere, één rondgang', vk(d));
      // weghalen in het ene tabblad, iets anders afvinken in het andere: het weggehaalde vinkje komt niet terug
      await a.close(); a = await open(ctx, srv.basis, 'rg', pfout); await klaar(a).catch(() => {}); if (!await a.evaluate(() => RONDGANG.aan)) await a.click('#bRondgang');
      await a.evaluate(() => document.querySelector('#rgPaneel [data-rgi="y2"] [data-rga="ok"]').click());
      await b.evaluate(() => document.querySelector('#rgPaneel [data-rgi="o1"] [data-rga="ok"]').click());
      await a.evaluate(() => Bewaren.nu()); await b.evaluate(() => Bewaren.nu()).catch(() => {}); await b.waitForTimeout(800); await klaar(b);
      d = await lees(a, 'rg');
      ok(JSON.stringify(vk(d)) === JSON.stringify({ y2: '', y1: 'afw', o1: 'ok' }), 'weggehaald in het ene, afgevinkt in het andere: weggehaald blijft weg', vk(d));
      // een tabblad dat niets doet tijdens de rondgang: laadt de nieuwe versie en blijft in de rondgang
      await a.evaluate(() => { document.querySelector('#rgPaneel [data-rgi="r1"] [data-rga="ok"]').click(); return Bewaren.nu(); }); await b.waitForTimeout(1500);
      ok(await klaar(b) && await b.evaluate(() => (DATA.rondgang.rondes[0].vinkjes.dh.r1 || {}).s === 'ok'), 'tabblad zonder eigen wijzigingen: nieuwe versie geladen, nog in de rondgang', await b.evaluate(() => [dirty, JSON.stringify(DATA.rondgang.rondes)]));
      // de tekening veranderd in het ene tabblad, afgevinkt in het andere; "Andere versie laden" houdt de vinkjes van hier
      await a.click('#rgPaneel [data-rga="stop"]');
      await a.evaluate(() => { pushUndo(); P().symbols.push({ id: 'extra', t: 'brandblusser', x: 200, y: 200 }); markDirty(); });
      await b.evaluate(() => document.querySelector('#rgPaneel [data-rgi="y3"] [data-rga="ok"]').click());
      await b.evaluate(() => Bewaren.nu());
      const vr = a.waitForSelector('#dlgBewaren[open]', { timeout: 5000 }).then(() => a.click('#bwrKnoppen button:has-text("Andere versie laden")')).then(() => true).catch(() => false);
      await a.evaluate(() => Bewaren.nu()).catch(() => {}); const gevraagd = await vr; await a.waitForTimeout(800);
      d = await lees(b, 'rg');
      ok(gevraagd && vk(d).y3 === 'ok', 'tekening gewijzigd: wel de vraag; de rondgang van allebei blijft bewaard', { gevraagd, v: vk(d) });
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
      await e.fill('#rgdTekst', 'Noodverlichting boven de deur doet het niet'); await e.setInputFiles('#rgdFile', foto); await e.waitForSelector('#rgdFotos img'); await e.click('#rgdJa'); await e.waitForSelector('#dlgRondgang', { state: 'hidden' });
      await e.evaluate(() => Bewaren.nu());
      const d = await lees(e, 'rgvast');
      ok(d.rondgang && d.rondgang.rondes[0].vinkjes.dh.y3.s === 'ok' && d.rondgang.punten[0].fotos.length === 1 && d.settings.revisie.status === 'vastgesteld', 'zonder internet: afvinken, bevinding met foto, bewaard; plan vastgesteld');
      await e.reload(); await e.waitForFunction(() => typeof RONDGANG !== 'undefined' && !document.getElementById('laden'), null, { timeout: 10000 });
      ok(await e.evaluate(() => DATA.rondgang && DATA.rondgang.punten.length === 1), 'opnieuw geladen zonder internet: de bevinding is er nog');
      // het startscherm werkt ook zonder verbinding
      await e.goto(srv.basis + '/index.html'); await e.waitForFunction(() => typeof Opslag !== 'undefined');
      ok(await e.evaluate(async () => !!(await Opslag.lees('rgvast'))), 'startscherm zonder internet');
      await ctx.setOffline(false); await ctx.close(); }

    console.log('== foto\'s: reservekopie, terugzetten, overzetten uit de vorige versie, alleen veilige afbeeldingen');
    { const ctx = await br.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true }); await zaai(ctx, srv.basis);
      // een project uit de vorige versie: foto als data-URL in het project, een afgeronde rondgang zonder momentopname, en een
      // bevinding met een foto-"adres" dat HTML probeert te injecteren
      const pg = await ctx.newPage(); await pg.goto(srv.basis + '/index.html');
      const kleineJpg = await pg.evaluate(async () => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const g = c.getContext('2d'); g.fillStyle = '#c00'; g.fillRect(0, 0, 64, 48); return c.toDataURL('image/jpeg', 0.8); });
      await pg.evaluate(async j => { const r = await Opslag.lees('rgvast'); const d = r.data;
        d.rondgang = { v: 1, rondes: [{ id: 'oud1', start: '2026-11-01T09:00:00.000Z', eind: '2026-11-01T10:00:00.000Z', door: 'Oud', plan: { status: 'vastgesteld', versie: 3 }, vinkjes: { dh: { y1: { s: 'ok', t: '2026-11-01T09:10:00.000Z' } } } }],
          punten: [{ id: 'po', ronde: 'oud1', deel: 'dh', x: 500, y: 500, tekst: 'oude foto', fotos: [j], t: '2026-11-01T09:20:00.000Z' },
                   { id: 'px', ronde: 'oud1', deel: 'dh', x: 600, y: 500, tekst: 'vreemd', fotos: ['x" onerror="window.__xss=1', 'javascript:alert(1)'], t: '2026-11-01T09:30:00.000Z' }], weg: [] };
        await Opslag.bewaar({ id: 'rgoud', schema: 2, naam: 'Oud BV', adres: '', gemaakt: new Date().toISOString(), data: d }); }, kleineJpg);
      const e = await open(ctx, srv.basis, 'rgoud', pfout);
      await e.waitForFunction(() => DATA.rondgang && DATA.rondgang.v === 2, null, { timeout: 5000 }).catch(() => {});
      const m = await e.evaluate(async () => { const q = DATA.rondgang.punten.find(x => x.id === 'po'), x = DATA.rondgang.punten.find(x => x.id === 'px'), b = q && q.fotos && await Fotos.lees(Bewaren.id, q.fotos[0]);
        return { ref: q && Fotos.geldig(q.fotos[0]), blob: !!b && b.type, vreemd: x.fotos === undefined, verslag: !!DATA.rondgang.rondes[0].verslag && DATA.rondgang.rondes[0].verslag.achteraf === true, c: DATA.rondgang.rondes[0].controle }; });
      ok(m.ref && m.blob === 'image/jpeg' && m.vreemd, 'overgezet: de foto staat in de foto-opslag, het project heeft het id; ongeldige foto-adressen zijn weg', m);
      ok(m.verslag && /^sha256:/.test(m.c), 'afgeronde rondgang uit de vorige versie: krijgt een momentopname (gemarkeerd als achteraf)', m);
      await e.click('#bRondgang'); await e.waitForSelector('#rgPaneel .rg-lijst');
      // de oude, injecterende waarde nog eens in het geheugen zetten en de bevinding openen: er komt geen <img> van
      await e.evaluate(() => { DATA.rondgang.punten.find(x => x.id === 'px').fotos = ['x" onerror="window.__xss=1']; });
      await e.click('#rgPaneel [data-rgp="px"]'); await e.waitForSelector('#dlgRondgang[open]'); await e.waitForTimeout(200);
      ok(await e.evaluate(() => !window.__xss && document.querySelectorAll('#rgdFotos img').length === 0), 'een foto-adres dat geen JPEG of foto-id is: niet getoond, geen script');
      await e.click('#rgdNee');
      await e.click('#rgPaneel [data-rgp="po"]'); await e.waitForSelector('#dlgRondgang[open]');
      await e.waitForFunction(() => { const i = document.querySelector('#rgdFotos img'); return i && /^blob:/.test(i.src) && i.naturalWidth === 64; }, null, { timeout: 5000 }).catch(() => {});
      ok(await e.evaluate(() => { const i = document.querySelector('#rgdFotos img'); return !!i && /^blob:/.test(i.src) && i.naturalWidth === 64; }), 'de overgezette foto is te zien');
      await e.click('#rgdNee'); await e.evaluate(() => Bewaren.nu()); await e.close();
      // reservekopie op het startscherm: met de foto's; terugzetten: de foto's zijn er weer, ook in het nieuwe project
      await pg.reload(); await pg.waitForSelector('.proj[data-id="rgoud"]');
      const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 8000 }), pg.evaluate(() => document.querySelector('.proj[data-id="rgoud"] [data-a="kopie"]').click())]);
      const bk = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
      const fid = bk.project.data.rondgang.punten.find(x => x.id === 'po').fotos[0];
      ok(bk.fotos && /^data:image\/jpeg;base64,/.test(bk.fotos[fid]) && !/data:image/.test(JSON.stringify(bk.project)), 'reservekopie: de foto\'s erbij (apart), het project zelf zonder', Object.keys(bk.fotos || {}));
      const bkPad = path.join(require('os').tmpdir(), 'rondgang-test-kopie.json'); fs.writeFileSync(bkPad, JSON.stringify(bk));
      await pg.setInputFiles('#fImport', bkPad); await pg.waitForTimeout(1200); fs.unlinkSync(bkPad);
      const terug = await pg.evaluate(async fid => { const r = (await Opslag.alle()).find(x => /hersteld/.test(x.naam)); if (!r) return null; const b = await Fotos.lees(r.id, fid); return { id: r.id, blob: !!b, rg: !!r.data.rondgang }; }, fid);
      ok(terug && terug.blob && terug.rg, 'reservekopie teruggezet: rondgang en foto\'s er weer', terug);
      // een reservekopie waarin een foto ontbreekt: terugzetten lukt, met een duidelijke melding
      { const bk2 = JSON.parse(JSON.stringify(bk)); delete bk2.fotos[fid]; const p2 = path.join(require('os').tmpdir(), 'rondgang-test-kopie2.json'); fs.writeFileSync(p2, JSON.stringify(bk2));
        await pg.setInputFiles('#fImport', p2); const mt = await pg.waitForSelector('#dlgMelding[open]', { timeout: 5000 }).then(() => pg.textContent('#mTekst')).catch(() => ''); fs.unlinkSync(p2);
        ok(/één foto van de rondgang ontbreekt in deze reservekopie/.test(mt), 'reservekopie zonder een van de foto\'s: teruggezet, met een melding dat er een foto ontbreekt', mt);
        await pg.click('#mJa').catch(() => {});
        const r2 = await pg.evaluate(async () => { const l = (await Opslag.alle()).filter(x => /hersteld/.test(x.naam)); for (const r of l) if (!(await Fotos.vanProject(r.id)).length){ await Opslag.verwijder(r.id); return true; } return false; }); ok(r2, 'het project zonder foto staat er (en is weer opgeruimd)'); }
      // project definitief weg: de foto's ook
      const weg = await pg.evaluate(async id => { await Opslag.verwijder(id); await new Promise(r => setTimeout(r, 300)); return (await Fotos.vanProject(id)).length; }, terug && terug.id);
      ok(weg === 0, 'project definitief verwijderd: zijn foto\'s ook', weg);
      const wz = await pg.evaluate(async () => { const b = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }); await Fotos.bewaar('bestaatniet', 'fwees1', b);
        const ids = new Set((await Opslag.alle()).map(r => r.id)); const vers = await Fotos.wezen(ids); const oud = await Fotos.wezen(ids, -1000); return { vers, oud, nog: !!(await Fotos.lees('bestaatniet', 'fwees1')), rg: (await Fotos.vanProject('rgoud')).length }; });
      ok(wz.vers === 0 && wz.oud === 1 && !wz.nog && wz.rg > 0, 'foto\'s zonder project (afgebroken terugzetten): na een uur opgeruimd, die van bestaande projecten niet', wz);
      // het controlegetal: een verwisselde foto en een weggehaalde momentopname vallen op
      { const t = await open(ctx, srv.basis, 'rgoud', pfout);
        const sn = await t.evaluate(() => { const q = DATA.rondgang.rondes[0].verslag.punten.find(x => x.id === 'po'); return q && q.fotoSom && q.fotoSom[0]; });
        ok(/^[0-9a-f]{64}$/.test(sn || ''), 'de momentopname bevat de SHA-256 van elke foto', sn);
        await t.evaluate(async id => { const c = document.createElement('canvas'); c.width = 50; c.height = 50; c.getContext('2d').fillRect(0, 0, 50, 50); const b = await new Promise(r => c.toBlob(r, 'image/jpeg')); await Fotos.bewaar(Bewaren.id, id, b); }, fid);
        let h = await t.evaluate(() => RONDGANG.verslagHTML('oud1'));
        ok(/foto ontbreekt of is na het afronden veranderd/.test(h) && !/<b class="ok">klopt/.test(h), 'een foto met dezelfde naam maar andere inhoud: het verslag waarschuwt', h.match(/<p class="let">[^<]*/g));
        await t.evaluate(() => { const r = DATA.rondgang.rondes[0]; delete r.verslag; delete r.controle; markDirty(); return Bewaren.nu(); }); await t.close();
        const t2 = await open(ctx, srv.basis, 'rgoud', pfout); await t2.waitForTimeout(800);
        const m2 = await t2.evaluate(async () => ({ v: !!DATA.rondgang.rondes[0].verslag, h: await RONDGANG.verslagHTML('oud1') }));
        ok(!m2.v && /verslag ontbreekt of is gewijzigd/.test(m2.h), 'momentopname weggehaald (v2): niet stil opnieuw gemaakt, het verslag zegt "verslag ontbreekt of is gewijzigd"', m2.v);
        await t2.close(); }
      // de foto-opslag bestaat al, maar zonder store (half aangemaakt): de app maakt hem alsnog
      { const c2 = await br.newContext(); const q2 = await c2.newPage(); await q2.goto(srv.basis + '/manifest.json');
        await q2.evaluate(() => new Promise(r => { const o = indexedDB.open('spirix-plattegrond-fotos', 1); o.onsuccess = () => { o.result.close(); r(); }; }));
        await q2.goto(srv.basis + '/index.html');
        const st = await q2.evaluate(async () => { const b = new Blob([new Uint8Array([255, 216, 255, 217])], { type: 'image/jpeg' }); await Fotos.bewaar('x', 'ftest1', b); const l = await Fotos.lees('x', 'ftest1'); return !!l && l.size; });
        ok(st === 4, 'foto-opslag zonder store: een versie hoger geopend, store gemaakt, foto bewaard', st); await c2.close(); }
      // foto toevoegen bij een (bijna) volle opslag: navigator.storage.estimate zegt nee, dan een melding in het venster, geen foto
      { const z = await open(ctx, srv.basis, 'rg', pfout); await z.click('#bRondgang'); await z.waitForSelector('#rgPaneel .rg-lijst');
        await z.evaluate(() => { window.__est = navigator.storage.estimate; navigator.storage.estimate = async () => ({ quota: 50e6, usage: 49e6 }); });
        await z.click(rij(z, 'y3') + ' .rg-afw'); await z.waitForSelector('#dlgRondgang[open]');
        await z.setInputFiles('#rgdFile', foto); await z.waitForTimeout(1200);
        const vol = await z.evaluate(() => ({ m: document.getElementById('rgdMelding').textContent, n: document.querySelectorAll('#rgdFotos img').length }));
        ok(/geen ruimte meer/.test(vol.m) && vol.n === 0, 'foto toevoegen, opslag bijna vol (storage.estimate): melding in het venster, de foto wordt niet toegevoegd', vol);
        // de foto-opslag weigert bij Bewaren: het venster blijft open met een melding, de bevinding is niet stil zonder foto bewaard
        await z.evaluate(() => { navigator.storage.estimate = window.__est; window.__fb = Fotos.bewaar; Fotos.bewaar = () => Promise.reject(new DOMException('vol', 'QuotaExceededError')); });
        await z.setInputFiles('#rgdFile', foto); await z.waitForFunction(() => document.querySelectorAll('#rgdFotos img').length === 1, null, { timeout: 8000 });
        await z.fill('#rgdTekst', 'met foto'); await z.click('#rgdJa'); await z.waitForTimeout(500);
        const fb = await z.evaluate(() => ({ open: !!document.querySelector('#dlgRondgang[open]'), m: document.getElementById('rgdMelding').textContent, n: ((DATA.rondgang && DATA.rondgang.punten) || []).filter(q => q.tekst === 'met foto').length }));
        ok(fb.open && /opslag van deze browser is vol/.test(fb.m) && fb.n === 0, 'foto bewaren lukt niet: venster blijft open met melding, niets half bewaard', fb);
        await z.setInputFiles('#rgdFile', foto); await z.waitForFunction(() => /geen ruimte/.test(document.getElementById('rgdMelding').textContent), null, { timeout: 8000 }).catch(() => {});
        const nog = await z.evaluate(() => ({ m: document.getElementById('rgdMelding').textContent, n: document.querySelectorAll('#rgdFotos img').length }));
        ok(/geen ruimte meer/.test(nog.m) && nog.n === 1, 'daarna nog een foto: meteen "geen ruimte" (ook als storage.estimate te ruim schat)', nog);
        await z.evaluate(() => { Fotos.bewaar = window.__fb; }); await z.click('#rgdJa'); await z.waitForSelector('#dlgRondgang', { state: 'hidden' });
        ok(await z.evaluate(() => DATA.rondgang.punten.filter(q => q.tekst === 'met foto' && q.fotos && q.fotos.length === 1).length === 1), 'weer ruimte: dezelfde bevinding met foto bewaard');
        await z.evaluate(() => { DATA.rondgang.punten = DATA.rondgang.punten.filter(q => q.tekst !== 'met foto'); markDirty(); return Bewaren.nu(); }); await z.close(); }
      // bewaren lukt niet (opslag vol): een duidelijke melding die je moet wegklikken, met een reservekopie
      const q = await open(ctx, srv.basis, 'rg', pfout);
      // de browser weigert te schrijven zoals bij een volle opslag (QuotaExceededError uit IndexedDB)
      await q.evaluate(() => { window.__echt = Opslag.bewaarAls; Opslag.bewaarAls = () => Promise.reject(new DOMException('Quota exceeded', 'QuotaExceededError')); DATA.parts[0].name = DATA.parts[0].name + ' '; markDirty(); return Bewaren.nu(); });
      const fm = await q.waitForSelector('#dlgBewaren[open]', { timeout: 5000 }).then(() => q.textContent('#bwrTekst')).catch(() => '');
      ok(/Bewaren lukt niet: de opslag van deze browser is vol/.test(fm) && /NIET/.test(fm) && await q.isVisible('#bwrKnoppen button:has-text("Reservekopie downloaden")'), 'opslag vol: melding in een venster (niet alleen het labeltje), met Reservekopie downloaden', fm);
      await q.click('#bwrKnoppen button:has-text("Sluiten")');
      const weer = await q.evaluate(async () => { Opslag.bewaarAls = window.__echt; DATA.parts[0].name = DATA.parts[0].name.trim(); markDirty(); const r = await Bewaren.nu(); return { r, fout: !!Bewaren.fout, open: !!document.querySelector('#dlgBewaren[open]') }; });
      ok(weer.r && !weer.fout && !weer.open, 'daarna weer ruimte: gewoon bewaard, geen melding meer', weer);
      await q.close();
      await ctx.close(); }

    console.log('== iPhone 13: het venster van een bevinding, de werkbalk van een muur');
    { const { devices } = require('playwright'); const ctx = await br.newContext({ ...devices['iPhone 13'] }); await zaai(ctx, srv.basis);
      const e = await open(ctx, srv.basis, 'rg', pfout);
      await e.tap('#bRondgang'); await e.waitForSelector('#rgPaneel .rg-lijst');
      await e.tap(rij(e, 'y3') + ' .rg-afw'); await e.waitForSelector('#dlgRondgang[open]');
      await e.setInputFiles('#rgdFile', [foto, foto, foto, foto]); await e.waitForFunction(() => document.querySelectorAll('#rgdFotos img').length === 4, null, { timeout: 15000 });
      const dl = await e.evaluate(() => { const j = document.getElementById('rgdJa').getBoundingClientRect(), d = document.getElementById('dlgRondgang').getBoundingClientRect(); return { ja: [Math.round(j.top), Math.round(j.bottom)], dlg: [Math.round(d.top), Math.round(d.bottom)], vh: innerHeight }; });
      ok(dl.ja[1] <= dl.vh && dl.ja[0] >= 0 && dl.dlg[1] <= dl.vh, 'met 4 foto\'s: Bewaren staat onderaan in beeld (de inhoud schuift, de knoppen niet)', dl);
      // het schermtoetsenbord (iOS: alleen de zichtbare viewport krimpt): het venster past erboven
      const kb = await e.evaluate(() => { const d = document.getElementById('dlgRondgang'); Object.defineProperty(window.visualViewport, 'height', { configurable: true, get: () => innerHeight - 300 }); window.visualViewport.dispatchEvent(new Event('resize'));
        const j = document.getElementById('rgdJa').getBoundingClientRect(); return { ja: Math.round(j.bottom), zicht: innerHeight - 300 }; });
      ok(kb.ja <= kb.zicht + 1, 'toetsenbord open: Bewaren blijft boven het toetsenbord', kb);
      await e.tap('#rgdJa'); await e.waitForSelector('#dlgRondgang', { state: 'hidden' });
      ok(await e.evaluate(() => DATA.rondgang.punten.length === 1 && DATA.rondgang.punten[0].fotos.length === 4), 'bewaard met 4 foto\'s');
      await e.tap('#rgPaneel [data-rga="stop"]');
      // de werkbalk van een muur: vast linksonder, niet over de symbolen
      await e.evaluate(() => { setViewMode(false, true); setWallEdit(true); setTool('select'); sel = ['s1']; render(); });
      await e.waitForSelector('#wtb:not([hidden])');
      const wb = await e.evaluate(() => { const w = document.getElementById('wtb').getBoundingClientRect(), st = document.getElementById('stage').getBoundingClientRect();
        const syms = P().symbols.map(s => { const q = cv.createSVGPoint(); q.x = s.x; q.y = s.y; const m = q.matrixTransform(mapCTM()); return [m.x, m.y]; });
        return { w: [Math.round(w.left - st.left), Math.round(st.bottom - w.bottom)], over: syms.filter(([x, y]) => x >= w.left && x <= w.right && y >= w.top && y <= w.bottom).length }; });
      ok(wb.w[0] === 8 && wb.w[1] >= 30 && wb.over === 0, 'werkbalk van de muur vast linksonder op de kaart, over geen enkel symbool', wb);
      await ctx.close(); }

    console.log('== samenvoegen: een afgeronde rondgang en een vinkje uit een ander tabblad');
    { const ctx = await br.newContext({ viewport: { width: 1280, height: 860 } }); await zaai(ctx, srv.basis); const e = await open(ctx, srv.basis, 'rg', pfout);
      const m = await e.evaluate(() => { const T = s => '2026-12-01T10:' + s + ':00.000Z';
        const A = { v: 2, rondes: [{ id: 'r1', start: T('00'), eind: T('30'), door: 'X', plan: {}, vinkjes: { dh: { y1: { s: 'ok', t: T('05') } } }, verslag: { items: [{ deel: 'dh', id: 'y1', s: 'ok', t: T('05') }, { deel: 'dh', id: 'y2', s: '', t: '' }] }, controle: 'sha256:x' }], punten: [], weg: [], log: [] };
        const B = { v: 2, rondes: [{ id: 'r1', start: T('00'), plan: {}, vinkjes: { dh: { y1: { s: 'ok', t: T('05') }, y2: { s: 'afw', t: T('20') }, y3: { s: 'ok', t: T('40') } } } }], punten: [], weg: [], log: [] };
        const z = RONDGANG.samengevoegd(A, B), af = z.rondes.find(r => r.id === 'r1'), op = z.rondes.find(r => !r.eind);
        return { af: Object.keys(af.vinkjes.dh || {}).join(','), controle: af.controle, open: op ? Object.entries(op.vinkjes.dh || {}).map(([k, v]) => k + ':' + v.s).join(',') : null }; });
      const dv = await e.evaluate(() => { const T = s => '2026-12-01T10:' + s + ':00.000Z', q = (w, tekst) => ({ id: 'p1', ronde: 'r1', deel: 'dh', x: 1, y: 1, tekst, t: T('01'), w });
        const weg = { v: 2, rondes: [], punten: [], weg: ['p1'], log: [{ t: T('20'), soort: 'verwijderd', punt: 'p1' }] };
        const later = RONDGANG.samengevoegd(weg, { v: 2, rondes: [], punten: [q(T('30'), 'later bewerkt')], weg: [], log: [] });
        const eerder = RONDGANG.samengevoegd({ v: 2, rondes: [], punten: [q(T('10'), 'eerder bewerkt')], weg: [], log: [] }, weg);
        return { later: later.punten.map(x => x.tekst).join(), laterWeg: later.weg.join(), eerder: eerder.punten.length, eerderWeg: eerder.weg.join() }; });
      ok(dv.later === 'later bewerkt' && dv.laterWeg === '' && dv.eerder === 0 && dv.eerderWeg === 'p1', 'verwijderd in het ene tabblad, bewerkt in het andere: het laatste wint', dv);
      ok(m.af === 'y1' && m.controle === 'sha256:x' && m.open === 'y2:afw,y3:ok', 'afgeronde rondgang blijft gelijk aan de momentopname; een vinkje van een ander tabblad (ervoor of erna) gaat naar een rondgang die bezig is, niet stil verloren', m);
      await e.close(); await ctx.close(); }

    console.log('== publicatie: sw.js heeft de vingerafdruk van precies deze bestanden');
    { const r = require('child_process').spawnSync('python3', ['tools/sw_versie.py', '--controle'], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
      ok(r.status === 0, 'tools/sw_versie.py --controle: de VERSIE in sw.js klopt (anders: python3 tools/sw_versie.py)', (r.stdout + r.stderr).trim()); }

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
      ok(dup && dup.rg === false && dup.n === 3, 'dupliceren: zonder rondgang en foto\'s', dup);
      await ctx.close(); }

    ok(pfout.length === 0, 'geen fouten in de pagina', pfout);
  } finally { await br.close(); srv.stop(); try { fs.unlinkSync(foto); } catch(e){} }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
