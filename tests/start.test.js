#!/usr/bin/env node
/* Spirix Plattegrond · test voor het startscherm met veel projecten (zoals een bestandsbrowser: Figma, Google Drive).
   Zoeken, sorteren, status (concept / vastgesteld met datum en versie), naam wijzigen, dupliceren, verwijderen met ongedaan
   maken, lege toestand, en dat een open tekentafel het merkt.
   Gebruik:  node tests/start.test.js                    (start zelf een python3 -m http.server op een vrije poort)
             BASIS=http://127.0.0.1:9932 node tests/start.test.js
             SHOTS=/pad/naar/map node tests/start.test.js      (schermafbeeldingen op 1440x900 en 1024x768) */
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

// veel klanten: namen met hoofdletters, accenten en getallen (sorteren als een mens: "Hal 2" vóór "Hal 10")
const KLANTEN = [
  ['Bakkerij De Vries', 'Industrieweg 12, Sneek', ['Begane grond', 'Eerste verdieping']],
  ['Café Ŝtern', 'Markt 3, Leeuwarden', ['Begane grond']],
  ['aannemer Bouwma', 'Dijkweg 8, Joure', ['Kantoor', 'Hal 2']],
  ['Hal 10 Logistiek', 'Havenstraat 40, Harlingen', ['Hal 10']],
  ['Hal 2 Logistiek', 'Havenstraat 38, Harlingen', ['Hal 2']],
  ['Zorgcentrum Het Anker', 'Zuiderkade 1, Heerenveen', ['Vleugel A', 'Vleugel B', 'Keuken']],
  ['Garage Postma', 'Stationsweg 5, Drachten', ['Werkplaats']],
];
async function zaai(ctx, basis, aantal){
  const pg = await ctx.newPage();
  await pg.goto(basis + '/index.html');
  await pg.evaluate(([lijst, aantal]) => new Promise(res => {
    const r = indexedDB.open('spirix-plattegrond', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('projecten', { keyPath: 'id' });
    r.onsuccess = () => {
      const t = r.result.transaction('projecten', 'readwrite'), s = t.objectStore('projecten'); s.clear();
      lijst.slice(0, aantal).forEach(([naam, adres, delen], i) => {
        const d = new Date(Date.UTC(2026, 10, 20 + i, 9, 0)).toISOString();
        const data = leegProjectData(naam, adres); data.parts = delen.map((n, j) => nieuwDeel({ id: `d${i}${j}`, name: n, locations: [{ id: 'o' + j, name: n + ' – locatie 1', x: 10, y: 10 }] }));
        if (i === 1) data.settings.revisie = { status: 'vastgesteld', datum: '2026-11-15', versie: 3 };
        s.put({ id: 'k' + i, naam, adres, gemaakt: d, gewijzigd: d, stempel: 's' + i, data });
      });
      t.oncomplete = () => { r.result.close(); res(); };
    };
  }), [KLANTEN, aantal]);
  await pg.close();
}
const kaarten = pg => pg.evaluate(() => [...document.querySelectorAll('#lijst .proj')].filter(k => !k.hidden).map(k => k.querySelector('.pnaam').textContent));
const record = (pg, id) => pg.evaluate(id => Opslag.lees(id), id);
const toastTekst = pg => pg.evaluate(() => { const t = document.getElementById('startToast'); return t.hidden ? '' : t.textContent; });

async function scenario(br, basis, W, H, shots){
  const ctx = await br.newContext({ viewport: { width: W, height: H } });
  const shot = async naam => { if (shots) await pg.screenshot({ path: path.join(shots, `start-${naam}-${W}x${H}.png`) }); };
  const pagefouten = [];
  // lege toestand
  await zaai(ctx, basis, 0);
  const pg = await ctx.newPage(); pg.on('pageerror', e => pagefouten.push(String(e)));
  await pg.goto(basis + '/index.html'); await pg.waitForTimeout(200);
  console.log(`== ${W}x${H}: startscherm`);
  ok(await pg.evaluate(() => !document.getElementById('leeg').hidden && document.getElementById('lijstKop').hidden && /Nog geen projecten/.test(document.getElementById('leeg').textContent)), 'lege toestand: "Nog geen projecten" met uitleg en knop, geen zoekbalk');
  await shot('leeg');
  await pg.click('#bNieuw3'); ok(await pg.evaluate(() => document.getElementById('dlgNieuw').open), 'lege toestand: "+ Nieuw project" opent het venster'); await pg.keyboard.press('Escape');

  await zaai(ctx, basis, KLANTEN.length); await pg.reload(); await pg.waitForTimeout(250);
  let n = await kaarten(pg);
  ok(n.length === 7 && n[0] === 'Garage Postma' && await pg.evaluate(() => document.getElementById('aantal').textContent === '7'), 'alle projecten, laatst gewijzigd bovenaan, met aantal', n);
  ok(await pg.evaluate(() => { const k = document.querySelector('.proj[data-id="k1"] .pstatus').textContent; return /Vastgesteld/.test(k) && /versie 3/.test(k) && /15 november 2026/.test(k); }), 'status: vastgesteld met versie en datum op de kaart');
  ok(await pg.evaluate(() => /Concept/.test(document.querySelector('.proj[data-id="k0"] .pstatus').textContent)), 'status: concept op de kaart');
  await shot('lijst');

  // zoeken: op naam, adres en gebouwdeel, zonder accenten en hoofdletters
  await pg.keyboard.press('/'); ok(await pg.evaluate(() => document.activeElement.id === 'zoek'), '"/" zet de cursor in het zoekveld');
  await pg.keyboard.type('harlingen');
  n = await kaarten(pg); ok(n.length === 2 && await pg.evaluate(() => document.getElementById('aantal').textContent === '2 van 7'), 'zoeken op adres', n);
  await pg.fill('#zoek', 'cafe stern'); n = await kaarten(pg); ok(n.length === 1 && n[0] === 'Café Ŝtern', 'zoeken zonder accenten, meerdere woorden', n);
  await pg.fill('#zoek', 'vleugel b'); n = await kaarten(pg); ok(n.length === 1 && n[0] === 'Zorgcentrum Het Anker', 'zoeken op gebouwdeel', n);
  await pg.fill('#zoek', 'xyz'); ok(await pg.evaluate(() => !document.getElementById('geenTreffers').hidden && /Geen projecten gevonden voor "xyz"/.test(document.getElementById('geenTekst').textContent)), 'geen treffers: duidelijke melding met "Zoekterm wissen"');
  await shot('geen-treffers');
  await pg.click('#bWis'); n = await kaarten(pg); ok(n.length === 7, 'zoekterm wissen toont alles weer');
  await pg.fill('#zoek', 'hal'); await pg.keyboard.press('Escape'); ok((await kaarten(pg)).length === 7, 'Esc in het zoekveld wist de zoekterm');

  // sorteren op naam, zoals een mens (accenten, hoofdletters, getallen), en dat blijft bewaard
  await pg.selectOption('#sorteer', 'naam'); n = await kaarten(pg);
  ok(JSON.stringify(n) === JSON.stringify(['aannemer Bouwma', 'Bakkerij De Vries', 'Café Ŝtern', 'Garage Postma', 'Hal 2 Logistiek', 'Hal 10 Logistiek', 'Zorgcentrum Het Anker']), 'sorteren op naam (A–Z, hoofdletters en getallen zoals verwacht)', n);
  await pg.reload(); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => document.getElementById('sorteer').value === 'naam') && (await kaarten(pg))[0] === 'aannemer Bouwma', 'sortering blijft bewaard na herladen');
  await pg.selectOption('#sorteer', 'recent');

  // menu Meer: met toetsenbord te bedienen
  await pg.click('.proj[data-id="k0"] .meer');
  ok(await pg.evaluate(() => !!document.querySelector('.pmenu') && document.activeElement.dataset.a === 'naam'), 'menu "Meer" opent met de focus op het eerste item');
  await shot('menu');
  await pg.keyboard.press('ArrowDown'); ok(await pg.evaluate(() => document.activeElement.dataset.a === 'dup'), 'pijl omlaag in het menu');
  await pg.keyboard.press('Escape'); ok(await pg.evaluate(() => !document.querySelector('.pmenu') && document.activeElement.classList.contains('meer')), 'Esc sluit het menu, focus terug op de knop');

  // naam wijzigen (ook de naam op de plattegronden), Esc annuleert, Ctrl+Z zet terug
  await pg.click('.proj[data-id="k0"] .meer'); await pg.click('.pmenu [data-a="naam"]'); await pg.waitForTimeout(80);
  ok(await pg.evaluate(() => document.activeElement.classList.contains('hernoem')), 'naam wijzigen: invoerveld op de kaart');
  await pg.keyboard.press('Escape'); ok((await record(pg, 'k0')).naam === 'Bakkerij De Vries', 'Esc annuleert het wijzigen van de naam');
  await pg.dblclick('.proj[data-id="k0"] h3'); await pg.waitForTimeout(80);
  await pg.keyboard.press('Control+a'); await pg.keyboard.type('Bakkerij De Vries B.V.'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(100);
  let r = await record(pg, 'k0');
  ok(r.naam === 'Bakkerij De Vries B.V.' && r.data.settings.bedrijf === 'Bakkerij De Vries B.V.' && /Naam gewijzigd/.test(await toastTekst(pg)), 'naam wijzigen (dubbelklik): bewaard, ook als bedrijfsnaam op de plattegrond, met melding', { naam: r.naam, b: r.data.settings.bedrijf });
  await shot('hernoemd');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(100);
  r = await record(pg, 'k0');
  ok(r.naam === 'Bakkerij De Vries' && r.data.settings.bedrijf === 'Bakkerij De Vries' && r.stempel === 's0', 'Ctrl+Z zet de oude naam precies terug', { naam: r.naam, s: r.stempel });
  // F2 op een gefocuste kaart
  await pg.focus('.proj[data-id="k2"] .meer'); await pg.keyboard.press('F2'); await pg.waitForTimeout(80);
  ok(await pg.evaluate(() => document.activeElement.classList.contains('hernoem') && document.activeElement.closest('.proj').dataset.id === 'k2'), 'F2 wijzigt de naam van het gefocuste project');
  await pg.keyboard.press('Control+z'); ok(await pg.evaluate(() => document.activeElement.classList.contains('hernoem')), 'Ctrl+Z in het naamveld blijft van het tekstveld (geen ongedaan maken van de lijst)');
  await pg.keyboard.press('Escape');

  // dupliceren
  await pg.click('.proj[data-id="k5"] .meer'); await pg.click('.pmenu [data-a="dup"]'); await pg.waitForTimeout(150);
  n = await kaarten(pg);
  const dupId = await pg.evaluate(() => [...document.querySelectorAll('#lijst .proj')][0].dataset.id);
  r = await record(pg, dupId);
  ok(n.length === 8 && n[0] === 'Zorgcentrum Het Anker (kopie)' && r.data.parts.length === 3 && r.data.settings.revisie.status === 'concept' && dupId !== 'k5', 'dupliceren: kopie met alle gebouwdelen bovenaan, begint als concept', { n: n[0], id: dupId });
  await pg.click('#tTerug'); await pg.waitForTimeout(150);
  ok((await kaarten(pg)).length === 7 && !(await record(pg, dupId)), '"Ongedaan maken" in de melding haalt de kopie weer weg');

  // status: vastgesteld met datum en versie; terug naar concept; ongedaan
  await pg.click('.proj[data-id="k0"] [data-a="status"]'); await pg.waitForTimeout(80);
  ok(await pg.evaluate(() => document.getElementById('dlgStatus').open && document.getElementById('stVersie').value === '1' && document.getElementById('stDatum').disabled), 'status: venster opent op concept; datum en versie pas bij vastgesteld');
  await pg.check('#dlgStatus input[value="vastgesteld"]'); await pg.fill('#stDatum', '2026-12-01'); await pg.fill('#stVersie', '2');
  await shot('status');
  await pg.click('#stKnop'); await pg.waitForTimeout(100);
  r = await record(pg, 'k0');
  ok(JSON.stringify(r.data.settings.revisie) === JSON.stringify({ status: 'vastgesteld', datum: '2026-12-01', versie: 2 }) && /versie 2 · 1 december 2026/.test(await pg.textContent('.proj[data-id="k0"] .pstatus')), 'status vastgesteld: datum en versie bewaard en op de kaart', r.data.settings.revisie);
  await pg.click('.proj[data-id="k0"] [data-a="status"]'); await pg.waitForTimeout(80);
  ok(await pg.evaluate(() => document.getElementById('stVersie').value === '2' && document.getElementById('stDatum').value === '2026-12-01'), 'status opnieuw openen toont de vastgestelde versie');
  await pg.check('#dlgStatus input[value="concept"]'); await pg.click('#stKnop'); await pg.waitForTimeout(100);
  r = await record(pg, 'k0');
  ok(r.data.settings.revisie.status === 'concept' && r.data.settings.revisie.versie === 2, 'terug naar concept: versienummer blijft onthouden', r.data.settings.revisie);
  await pg.click('.proj[data-id="k0"] [data-a="status"]'); await pg.waitForTimeout(80);
  ok(await pg.evaluate(() => document.getElementById('stVersie').value === '3'), 'opnieuw vaststellen stelt de volgende versie voor (3)');
  await pg.keyboard.press('Escape');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(100);
  ok((await record(pg, 'k0')).data.settings.revisie.status === 'vastgesteld', 'Ctrl+Z: weer vastgesteld');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(100);
  ok((await record(pg, 'k0')).data.settings.revisie.status === 'concept' && !(await record(pg, 'k0')).data.settings.revisie.versie, 'nog een Ctrl+Z: zoals het was');

  // verwijderen met ongedaan maken (geen vraag vooraf); een open tekentafel merkt het en gaat verder na ongedaan maken
  const tt = await ctx.newPage(); tt.on('pageerror', e => pagefouten.push(String(e)));
  await tt.goto(basis + '/bewerken.html?p=k6'); await tt.waitForFunction(() => typeof NAV !== 'undefined' && !document.getElementById('laden'));
  await pg.bringToFront();
  await pg.focus('.proj[data-id="k6"] .meer'); await pg.keyboard.press('Delete'); await pg.waitForTimeout(200);
  ok(!(await record(pg, 'k6')) && (await kaarten(pg)).length === 6 && /"Garage Postma" verwijderd/.test(await toastTekst(pg)) && await pg.evaluate(() => !document.querySelector('dialog[open]')), 'Delete verwijdert meteen (geen vraag), met "Ongedaan maken" in de melding');
  ok(await pg.evaluate(() => document.activeElement && document.activeElement.classList.contains('meer')), 'na verwijderen staat de focus op het volgende project');
  await shot('verwijderd');
  await tt.waitForTimeout(300);
  ok(await tt.evaluate(() => Bewaren.verwijderd && document.getElementById('dlgBewaren').open), 'de open tekentafel meldt dat het project is verwijderd');
  await pg.click('#tTerug'); await pg.waitForTimeout(300);
  r = await record(pg, 'k6');
  ok(r && r.stempel === 's6' && (await kaarten(pg))[0] === 'Garage Postma', 'ongedaan maken zet het project precies terug, op zijn plek');
  ok(await tt.evaluate(() => !Bewaren.verwijderd && !document.getElementById('dlgBewaren').open && !Bewaren.fout), 'de open tekentafel werkt gewoon verder na ongedaan maken');
  await tt.evaluate(() => { DATA.parts[0].name = 'Werkplaats Noord'; markDirty(); return Bewaren.nu(); });
  ok((await record(pg, 'k6')).data.parts[0].name === 'Werkplaats Noord', 'en bewaart daarna weer');
  // ongedaan maken weigert als het project intussen elders is gewijzigd
  await pg.reload(); await pg.waitForTimeout(200);
  await pg.click('.proj[data-id="k6"] .meer'); await pg.click('.pmenu [data-a="naam"]'); await pg.waitForTimeout(80); await pg.keyboard.press('Control+a'); await pg.keyboard.type('Garage Postma & Zn'); await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
  await tt.waitForFunction(() => typeof NAV !== 'undefined' && !document.getElementById('laden') && DATA.settings.bedrijf === 'Garage Postma & Zn', null, { timeout: 8000 });
  ok(true, 'tekentafel zonder eigen wijzigingen laadt de nieuwe naam stil');
  await tt.evaluate(() => { DATA.parts[0].name = 'Werkplaats Zuid'; markDirty(); return Bewaren.nu(); });
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok((await record(pg, 'k6')).naam === 'Garage Postma & Zn' && /intussen gewijzigd/.test(await toastTekst(pg)), 'ongedaan maken overschrijft geen werk uit een ander tabblad');
  await tt.close();

  // Delete in het zoekveld wist tekst, geen project
  await pg.fill('#zoek', 'ab'); await pg.keyboard.press('Backspace'); ok((await kaarten(pg)).length >= 1 && !!(await record(pg, 'k0')), 'Backspace in het zoekveld verwijdert geen project');
  await pg.fill('#zoek', '');
  // alles weg: lege toestand terug, en ongedaan maken brengt de lijst terug
  for (const id of ['k0', 'k1']){ await pg.focus(`.proj[data-id="${id}"] .meer`); await pg.keyboard.press('Delete'); await pg.waitForTimeout(120); }
  ok((await kaarten(pg)).length === 5, 'meerdere projecten na elkaar verwijderen');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(120); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok(!!(await record(pg, 'k0')) && !!(await record(pg, 'k1')) && (await kaarten(pg)).length === 7, 'twee keer Ctrl+Z brengt beide terug');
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
