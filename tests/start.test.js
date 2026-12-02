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
async function zaai(ctx, basis, aantal, extra = true){
  const pg = await ctx.newPage();
  await pg.goto(basis + '/index.html');
  await pg.evaluate(([lijst, aantal, extra]) => new Promise(res => {
    const r = indexedDB.open('spirix-plattegrond', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('projecten', { keyPath: 'id' });
    r.onsuccess = () => {
      const t = r.result.transaction('projecten', 'readwrite'), s = t.objectStore('projecten'); s.clear();
      const maak = (id, naam, adres, delen, i) => { const d = new Date(Date.UTC(2026, 10, 20 + i, 9, 0)).toISOString();
        const data = leegProjectData(naam, adres); data.parts = delen.map((n, j) => nieuwDeel({ id: `d${i}${j}`, name: n, rev: '01-11-2026', checked: '01-11-2026', locations: [{ id: 'o' + j, name: n + ' – locatie 1', x: 10, y: 10 }] }));
        return { id, naam, adres, gemaakt: d, gewijzigd: d, stempel: 's' + i, data }; };
      lijst.slice(0, aantal).forEach(([naam, adres, delen], i) => {
        const rec = maak('k' + i, naam, adres, delen, i);
        if (i === 1){ rec.data.settings.revisie = { status: 'vastgesteld', datum: '2026-11-15', versie: 3 }; rec.data.settings.vastgesteld = 'QHSE-manager'; rec.data.settings.revisie.hash = Revisie.hash(rec.data); }
        s.put(rec);
      });
      if (extra && aantal){
        // oud project (vóór schema 2): projectnaam wordt eenmalig de huidige bedrijfsnaam
        // en zonder status, maar met "vastgesteld door": dat wordt vastgesteld, versie 1, op de revisiedatum van de gebouwdelen
        const oud = maak('k7', 'Oude projectnaam', 'Kerkstraat 1, Sneek', ['Begane grond'], 7); oud.data.settings.bedrijf = 'Smederij Bouma BV';
        delete oud.data.settings.revisie; oud.data.settings.vastgesteld = 'Brandweer-adviseur'; s.put(oud);
        // in de prullenbak: 2 dagen en 31 dagen geleden (die laatste is na 30 dagen definitief weg)
        const b1 = maak('k8', 'Kapsalon Knip', 'Dorpsweg 2, Joure', ['Salon'], 8); b1.schema = 2; b1.prullenbak = new Date(Date.now() - 2 * 864e5).toISOString(); s.put(b1);
        const b2 = maak('k9', 'Oud Archief', 'Laan 9, Sneek', ['Archief'], 9); b2.schema = 2; b2.prullenbak = new Date(Date.now() - 31 * 864e5).toISOString(); s.put(b2);
      }
      t.oncomplete = () => { r.result.close(); res(); };
    };
  }), [KLANTEN, aantal, extra]);
  await pg.close();
}
const kaarten = pg => pg.evaluate(() => [...document.querySelectorAll('#lijst .proj')].filter(k => !k.hidden).map(k => k.querySelector('.pnaam').textContent));
const record = (pg, id) => pg.evaluate(id => Opslag.lees(id), id);
const ruw = (pg, id) => pg.evaluate(id => new Promise(res => { const r = indexedDB.open('spirix-plattegrond', 1); r.onsuccess = () => { const g = r.result.transaction('projecten').objectStore('projecten').get(id); g.onsuccess = () => { r.result.close(); res(g.result || null); }; }; }), id);
const toastTekst = pg => pg.evaluate(() => { const t = document.getElementById('startToast'); return t.hidden ? '' : t.textContent; });
const focusOp = pg => pg.evaluate(() => { const a = document.activeElement; return a ? (a.classList.contains('proj') ? 'kaart:' + a.dataset.id : (a.dataset && a.dataset.a) || a.className || a.id || a.tagName) : ''; });
const wacht = (pg, ms = 120) => pg.waitForTimeout(ms);
const openTekentafel = async (ctx, basis, id, fouten) => { const t = await ctx.newPage(); t.on('pageerror', e => fouten.push(String(e))); await t.goto(basis + '/bewerken.html?p=' + id);
  await t.waitForFunction(() => typeof STATUS !== 'undefined' && !document.getElementById('laden')); await t.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); const d = document.getElementById('dlgHelp'); if (d && d.open) d.close(); }); return t; };

async function scenario(br, basis, W, H, shots){
  const ctx = await br.newContext({ viewport: { width: W, height: H }, acceptDownloads: true });
  const shot = async naam => { if (shots) await pg.screenshot({ path: path.join(shots, `start-${naam}-${W}x${H}.png`) }); };
  const pagefouten = [];
  await zaai(ctx, basis, 0);
  const pg = await ctx.newPage(); pg.on('pageerror', e => pagefouten.push(String(e)));
  await pg.goto(basis + '/index.html'); await wacht(pg, 200);
  console.log(`== ${W}x${H}: startscherm`);
  ok(await pg.evaluate(() => !document.getElementById('leeg').hidden && document.getElementById('lijstKop').hidden && /Nog geen projecten/.test(document.getElementById('leeg').textContent)), 'lege toestand: "Nog geen projecten" met uitleg en knop, geen zoekbalk');
  await shot('leeg');
  await pg.click('#bNieuw3'); ok(await pg.evaluate(() => document.getElementById('dlgNieuw').open), 'lege toestand: "+ Nieuw project" opent het venster'); await pg.keyboard.press('Escape');

  await zaai(ctx, basis, KLANTEN.length); await pg.reload(); await wacht(pg, 300);
  let n = await kaarten(pg);
  ok(n.length === 8 && n[0] === 'Smederij Bouma BV' && await pg.evaluate(() => document.getElementById('aantal').textContent === '8'), 'alle projecten (niet die in de prullenbak), laatst gewijzigd bovenaan', n);
  let r = await record(pg, 'k7');
  ok(r.naam === 'Smederij Bouma BV' && r.schema === 2 && r.data.settings.bedrijf === 'Smederij Bouma BV', 'oud project: projectnaam wordt eenmalig de huidige bedrijfsnaam', { naam: r.naam });
  ok(r.data.settings.revisie.status === 'vastgesteld' && r.data.settings.revisie.versie === 1 && r.data.settings.revisie.datum === '2026-11-01' && /Vastgesteld.*versie 1 · 1 november 2026 · Brandweer-adviseur/.test(await pg.textContent('.proj[data-id="k7"] .pstatus')), 'oud project met "vastgesteld door": Vastgesteld, versie 1, op de revisiedatum', r.data.settings.revisie);
  ok(!(await ruw(pg, 'k9')) && !!(await ruw(pg, 'k8')), 'na 30 dagen in de prullenbak definitief weg; 2 dagen oud blijft');
  ok(await pg.evaluate(() => !document.getElementById('bBak').hidden && document.getElementById('bBak').textContent === 'Prullenbak (1)'), 'knop "Prullenbak (1)" in de balk');
  ok(await pg.evaluate(() => { const k = document.querySelector('.proj[data-id="k1"] .pstatus').textContent; return /Vastgesteld/.test(k) && /versie 3/.test(k) && /15 november 2026/.test(k) && /QHSE-manager/.test(k); }), 'status: vastgesteld met versie, datum en door wie op de kaart');
  ok(await pg.evaluate(() => /Concept/.test(document.querySelector('.proj[data-id="k0"] .pstatus').textContent)), 'status: concept op de kaart');
  ok(await pg.evaluate(() => [...document.querySelectorAll('.proj')].every(k => { const b = k.querySelector('[data-a="kopie"]'); return b && b.getBoundingClientRect().width > 0; })), 'Reservekopie staat zichtbaar op elke kaart');
  const dl = pg.waitForEvent('download'); await pg.click('.proj[data-id="k0"] [data-a="kopie"]'); const d = await dl;
  ok(/^plattegrond-bakkerij-de-vries-/.test(d.suggestedFilename()), 'Reservekopie downloadt het project (.json)', d.suggestedFilename());
  await shot('lijst');

  // lijstweergave: veel meer projecten in beeld
  const inBeeld = () => pg.evaluate(() => [...document.querySelectorAll('#lijst .proj')].filter(k => { const q = k.getBoundingClientRect(); return q.top >= 0 && q.bottom <= innerHeight; }).length);
  await pg.evaluate(() => scrollTo(0, document.getElementById('lijstKop').getBoundingClientRect().top + scrollY - 10));
  const rasterAantal = await inBeeld();
  await pg.click('#weergave [data-w="lijst"]'); await pg.evaluate(() => scrollTo(0, document.getElementById('lijstKop').getBoundingClientRect().top + scrollY - 10));
  const lijstAantal = await inBeeld();
  ok(lijstAantal >= (W >= 1440 ? 8 : 7) && lijstAantal >= rasterAantal, `lijstweergave: ${lijstAantal} projecten helemaal in beeld (kaarten: ${rasterAantal})`);
  ok(await pg.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'lijstweergave: niets steekt opzij uit');
  await shot('lijstweergave');
  await pg.reload(); await wacht(pg, 250);
  ok(await pg.evaluate(() => document.getElementById('lijst').classList.contains('alslijst')), 'weergave blijft bewaard na herladen');
  await pg.click('#weergave [data-w="raster"]'); await pg.evaluate(() => scrollTo(0, 0));

  // zoeken (ook op bedrijfsnaam) en sorteren
  await pg.keyboard.press('/'); ok(await pg.evaluate(() => document.activeElement.id === 'zoek'), '"/" zet de cursor in het zoekveld');
  await pg.keyboard.type('harlingen'); n = await kaarten(pg); ok(n.length === 2 && await pg.evaluate(() => document.getElementById('aantal').textContent === '2 van 8'), 'zoeken op adres', n);
  await pg.fill('#zoek', 'cafe stern'); n = await kaarten(pg); ok(n.length === 1 && n[0] === 'Café Ŝtern', 'zoeken zonder accenten, meerdere woorden', n);
  await pg.fill('#zoek', 'vleugel b'); n = await kaarten(pg); ok(n.length === 1 && n[0] === 'Zorgcentrum Het Anker', 'zoeken op gebouwdeel', n);
  await pg.fill('#zoek', 'xyz'); ok(await pg.evaluate(() => !document.getElementById('geenTreffers').hidden && /Geen projecten gevonden voor "xyz"/.test(document.getElementById('geenTekst').textContent)), 'geen treffers: duidelijke melding met "Zoekterm wissen"');
  await pg.click('#bWis'); ok((await kaarten(pg)).length === 8, 'zoekterm wissen toont alles weer');
  await pg.selectOption('#sorteer', 'naam'); n = await kaarten(pg);
  ok(JSON.stringify(n.slice(0, 6)) === JSON.stringify(['aannemer Bouwma', 'Bakkerij De Vries', 'Café Ŝtern', 'Garage Postma', 'Hal 2 Logistiek', 'Hal 10 Logistiek']), 'sorteren op naam (A–Z, getallen zoals verwacht)', n);
  await pg.selectOption('#sorteer', 'recent');

  // kaart kiezen en sneltoetsen: alleen op de kaart zelf, nooit op een knop in de kaart
  await pg.focus('.proj[data-id="k2"] [data-a="status"]'); await pg.keyboard.press('Backspace'); await pg.keyboard.press('Delete'); await pg.keyboard.press('F2'); await wacht(pg);
  ok(!!(await record(pg, 'k2')) && !(await record(pg, 'k2')).prullenbak && !(await pg.$('input.hernoem')), 'Delete, Backspace en F2 met de focus op een knop in de kaart doen niets');
  await pg.click('.proj[data-id="k2"] .pmeta'); ok(await focusOp(pg) === 'kaart:k2', 'klik op een lege plek van de kaart kiest de kaart (focusrand)');
  await shot('kaart-gekozen');
  await pg.keyboard.press('ArrowRight'); const volgend = await focusOp(pg); ok(/^kaart:/.test(volgend) && volgend !== 'kaart:k2', 'pijltje rechts: volgende kaart', volgend);
  await pg.keyboard.press('ArrowLeft'); ok(await focusOp(pg) === 'kaart:k2', 'pijltje links: terug');

  // naam wijzigen: alleen de projectnaam, niet de bedrijfsnaam op de plattegronden; geen nieuwe versie van de inhoud
  await pg.keyboard.press('F2'); await wacht(pg, 80);
  ok(await pg.evaluate(() => document.activeElement.classList.contains('hernoem')), 'F2 op een gekozen kaart: naam wijzigen');
  await pg.keyboard.press('Control+a'); await pg.keyboard.type('Bouwma – project Joure'); await pg.keyboard.press('Enter'); await wacht(pg);
  r = await record(pg, 'k2');
  ok(r.naam === 'Bouwma – project Joure' && r.data.settings.bedrijf === 'aannemer Bouwma' && r.stempel === 's2', 'naam wijzigen verandert alleen de projectnaam (bedrijfsnaam op de plattegrond blijft)', { naam: r.naam, b: r.data.settings.bedrijf, s: r.stempel });
  await pg.keyboard.press('Control+z'); await wacht(pg);
  ok((await record(pg, 'k2')).naam === 'aannemer Bouwma', 'Ctrl+Z zet de oude naam terug');

  // menu Meer
  await pg.click('.proj[data-id="k0"] .meer');
  ok(await pg.evaluate(() => !!document.querySelector('.pmenu') && document.activeElement.dataset.a === 'naam'), 'menu "Meer" opent met de focus op het eerste item');
  await shot('menu');
  await pg.keyboard.press('Escape'); ok(await pg.evaluate(() => !document.querySelector('.pmenu') && document.activeElement.classList.contains('meer')), 'Esc sluit het menu, focus terug op de knop');

  // status: vastgesteld met datum, versie en door wie; de focus komt terug op de knop
  await pg.click('.proj[data-id="k0"] [data-a="status"]'); await wacht(pg, 80);
  ok(await pg.evaluate(() => document.getElementById('dlgStatus').open && document.getElementById('stVersie').value === '1' && document.getElementById('stDoor').disabled), 'status: venster opent op concept; datum, versie en door wie pas bij vastgesteld');
  await pg.check('#dlgStatus input[value="vastgesteld"]'); await pg.fill('#stDatum', '2026-12-01'); await pg.fill('#stVersie', '2'); await pg.fill('#stDoor', 'Directie');
  await shot('status');
  await pg.click('#stKnop'); await wacht(pg);
  r = await record(pg, 'k0');
  ok(r.data.settings.revisie.status === 'vastgesteld' && r.data.settings.revisie.versie === 2 && r.data.settings.revisie.datum === '2026-12-01' && r.data.settings.vastgesteld === 'Directie' && /versie 2 · 1 december 2026 · Directie/.test(await pg.textContent('.proj[data-id="k0"] .pstatus')), 'status vastgesteld: datum, versie en door wie bewaard en op de kaart', r.data.settings.revisie);
  ok(await focusOp(pg) === 'status', 'na opslaan staat de focus weer op de knop Status', await focusOp(pg));
  await pg.keyboard.press('Backspace'); await wacht(pg); ok(!(await record(pg, 'k0')).prullenbak, 'Backspace direct na de status verwijdert niets');
  await pg.click('.proj[data-id="k0"] [data-a="status"]'); await wacht(pg, 80); await pg.keyboard.press('Escape'); await wacht(pg, 50);
  ok(await focusOp(pg) === 'status', 'na annuleren (Esc) staat de focus weer op de knop Status');
  await pg.click('.proj[data-id="k0"] [data-a="status"]'); await wacht(pg, 80); await pg.check('#dlgStatus input[value="concept"]'); await pg.click('#stKnop'); await wacht(pg);
  r = await record(pg, 'k0');
  ok(r.data.settings.revisie.status === 'concept' && r.data.settings.revisie.versie === 3, 'terug naar concept: versie 3 in bewerking', r.data.settings.revisie);
  await pg.click('.proj[data-id="k0"] [data-a="status"]'); await wacht(pg, 80);
  ok(await pg.evaluate(() => document.getElementById('stVersie').value === '3' && /Laatst vastgestelde versie: 2.*versie 3 of hoger/.test(document.getElementById('stHint').textContent)), 'vaststellen stelt dan versie 3 voor (en zegt dat 2 de laatste was)');
  await pg.check('#dlgStatus input[value="vastgesteld"]'); await pg.fill('#stVersie', '1'); await pg.click('#stKnop'); await wacht(pg);
  ok(await pg.evaluate(() => document.getElementById('dlgStatus').open && /versie 3 of hoger/.test(document.getElementById('stVersie').validationMessage)) && (await record(pg, 'k0')).data.settings.revisie.status === 'concept', 'versie 1 terug vaststellen: geweigerd, venster blijft open en zegt waarom', await pg.evaluate(() => document.getElementById('stVersie').validationMessage));
  await shot('versie-terug');
  await pg.keyboard.press('Escape'); await wacht(pg, 50);
  await pg.keyboard.press('Control+z'); await wacht(pg);
  ok(/^Ongedaan gemaakt: status van "Bakkerij De Vries": concept, versie 3\. "Bakkerij De Vries" is nu Vastgesteld · versie 2\./.test(await toastTekst(pg)), 'Ctrl+Z na een statuswijziging: melding zegt wat ongedaan is en hoe het nu is', await toastTekst(pg));
  await shot('status-ongedaan');
  await pg.keyboard.press('Control+z'); await wacht(pg);
  r = await record(pg, 'k0');
  ok(r.data.settings.revisie.status === 'concept' && r.data.settings.revisie.laatste === 2 && r.data.settings.revisie.versie === 3, 'twee keer Ctrl+Z: weer concept, maar versie 2 blijft uitgegeven (laatste 2, nu versie 3)', r.data.settings.revisie);

  // dupliceren: concept, zonder "vastgesteld door", revisiedata en controles
  await pg.click('.proj[data-id="k1"] .meer'); await pg.click('.pmenu [data-a="dup"]'); await wacht(pg, 200);
  const dupId = await pg.evaluate(() => [...document.querySelectorAll('#lijst .proj')][0].dataset.id);
  r = await record(pg, dupId);
  ok(r.naam === 'Café Ŝtern (kopie)' && r.data.settings.revisie.status === 'concept' && !r.data.settings.revisie.versie && r.data.settings.vastgesteld === '' && r.data.parts.every(p => p.rev === '' && !p.checked), 'dupliceren: concept, "vastgesteld door", revisiedatum en controles leeg', { naam: r.naam, rev: r.data.settings.revisie, door: r.data.settings.vastgesteld });

  // verwijderen = naar de prullenbak (blijft bewaard, ook na herladen); terugzetten; definitief alleen met een vraag
  await pg.click(`.proj[data-id="${dupId}"] .pmeta`); await pg.keyboard.press('Delete'); await wacht(pg, 200);
  r = await ruw(pg, dupId);
  ok(r && r.prullenbak && /staat in de prullenbak/.test(await toastTekst(pg)) && !(await kaarten(pg)).includes('Café Ŝtern (kopie)') && await pg.evaluate(() => document.getElementById('bBak').textContent === 'Prullenbak (2)'), 'Delete op een gekozen kaart: naar de prullenbak (bewaard), met melding');
  ok(/^kaart:/.test(await focusOp(pg)), 'daarna is de volgende kaart gekozen');
  await shot('naar-prullenbak');
  await pg.reload(); await wacht(pg, 250);
  await pg.click('#bBak'); await wacht(pg, 150);
  n = await kaarten(pg);
  ok(n.length === 2 && n.includes('Café Ŝtern (kopie)') && await pg.evaluate(() => /nog 30 dagen/.test(document.querySelector('.proj').textContent) && !document.getElementById('bakKop').hidden), 'na herladen staat het nog in de prullenbak, met "nog 30 dagen"', n);
  await shot('prullenbak');
  await pg.click(`.proj[data-id="${dupId}"] [data-a="herstel"]`); await wacht(pg, 200);
  ok(!(await record(pg, dupId)).prullenbak && /teruggezet/.test(await toastTekst(pg)), 'Terugzetten haalt het uit de prullenbak');
  await pg.keyboard.press('Control+z'); await wacht(pg, 150);
  ok(!!(await record(pg, dupId)).prullenbak, 'Ctrl+Z zet het weer in de prullenbak');
  await pg.click(`.proj[data-id="${dupId}"] [data-a="definitief"]`); await wacht(pg, 80);
  ok(await pg.evaluate(() => document.getElementById('dlgMelding').open && /"Café Ŝtern \(kopie\)" definitief verwijderen\?/.test(document.getElementById('mTekst').textContent)), 'Definitief verwijderen vraagt eerst, met de naam van het project');
  await shot('definitief-vraag');
  await pg.click('#mNee'); await wacht(pg); ok(!!(await ruw(pg, dupId)), 'Annuleren: blijft in de prullenbak');
  await pg.click(`.proj[data-id="${dupId}"] [data-a="definitief"]`); await wacht(pg, 80); await pg.click('#mJa'); await wacht(pg, 200);
  ok(!(await ruw(pg, dupId)) && /definitief verwijderd/.test(await toastTekst(pg)), 'bevestigd: definitief weg');
  await pg.click('#bTerugLijst'); await wacht(pg, 150);
  ok(await pg.evaluate(() => document.getElementById('kopTekst').textContent === 'Projecten'), 'terug naar alle projecten');

  // tekentafel open; project naar de prullenbak; terugzetten: de tekentafel werkt gewoon verder en bewaart
  const tt = await openTekentafel(ctx, basis, 'k6', pagefouten);
  await pg.bringToFront(); await pg.click('.proj[data-id="k6"] .pmeta'); await pg.keyboard.press('Delete'); await wacht(pg, 300);
  ok(await tt.evaluate(() => Bewaren.verwijderd && document.getElementById('dlgBewaren').open && /prullenbak/.test(document.getElementById('dlgBewaren').textContent)), 'de open tekentafel meldt: naar de prullenbak, terugzetten kan');
  await tt.evaluate(() => { DATA.parts[0].name = 'Werkplaats Noord'; markDirty(); return Bewaren.nu(); });
  ok(!!(await ruw(pg, 'k6')).prullenbak && (await ruw(pg, 'k6')).data.parts[0].name === 'Werkplaats', 'de tekentafel bewaart niet over een project in de prullenbak heen');
  await pg.click('#tTerug'); await wacht(pg, 300);
  ok(await tt.evaluate(() => !Bewaren.verwijderd && !document.getElementById('dlgBewaren').open), 'na ongedaan maken werkt de tekentafel gewoon verder');
  await tt.evaluate(() => { markDirty(); return Bewaren.nu(); });
  ok((await record(pg, 'k6')).data.parts[0].name === 'Werkplaats Noord', 'en bewaart weer');
  await tt.close();
  // een tekentafel openen van een project in de prullenbak: naar de prullenbak met uitleg
  const t2 = await ctx.newPage(); await t2.goto(basis + '/bewerken.html?p=k8'); await t2.waitForURL(/index\.html|\/$/); await wacht(t2, 400);
  ok(await t2.evaluate(() => document.getElementById('kopTekst').textContent === 'Prullenbak' && /staat in de prullenbak/.test(document.getElementById('startToast').textContent)), 'project uit de prullenbak openen: je komt in de prullenbak, met uitleg');
  await t2.close();

  // (5) een tweede startscherm ververst vanzelf; handelen op een project dat intussen weg is: dat wordt gezegd
  const p2 = await ctx.newPage(); p2.on('pageerror', e => pagefouten.push(String(e))); await p2.goto(basis + '/index.html'); await wacht(p2, 250);
  await pg.bringToFront(); await pg.click('.proj[data-id="k5"] .pmeta'); await pg.keyboard.press('Delete'); await wacht(pg, 400);
  ok(!(await p2.$('.proj[data-id="k5"]')) && await p2.evaluate(() => document.getElementById('bBak').textContent === 'Prullenbak (2)'), 'ander startscherm ververst vanzelf na verwijderen');
  await pg.click('.proj[data-id="k4"] .meer'); await pg.click('.pmenu [data-a="naam"]'); await wacht(pg, 80); await pg.keyboard.press('Control+a'); await pg.keyboard.type('Hal 2 Logistiek BV'); await pg.keyboard.press('Enter'); await wacht(pg, 400);
  ok(await p2.textContent('.proj[data-id="k4"] .pnaam') === 'Hal 2 Logistiek BV', 'ander startscherm toont de nieuwe naam');
  // zonder bericht weg (bijv. een ander apparaat later): het startscherm zegt het als je er iets mee doet
  await p2.evaluate(() => new Promise(res => { const r = indexedDB.open('spirix-plattegrond', 1); r.onsuccess = () => { const t = r.result.transaction('projecten', 'readwrite'); t.objectStore('projecten').delete('k3'); t.oncomplete = () => { r.result.close(); res(); }; }; }));
  await p2.click('.proj[data-id="k3"] .meer'); await p2.click('.pmenu [data-a="naam"]'); await wacht(p2, 200);
  ok(/intussen definitief verwijderd/.test(await toastTekst(p2)) && !(await p2.$('.proj[data-id="k3"]')) && !(await p2.$('input.hernoem')), 'een project dat intussen weg is: melding en de kaart verdwijnt');
  await p2.close();

  // (4) tekentafel met eigen wijzigingen + op het startscherm naam en status veranderd: "Mijn versie bewaren" houdt naam en status
  const t3 = await openTekentafel(ctx, basis, 'k0', pagefouten);
  await t3.evaluate(() => { pushUndo(); DATA.parts[0].symbols.push({ id: 'yX', t: 'brandblusser', x: 600, y: 600 }); markDirty(); });
  await pg.bringToFront();
  await pg.click('.proj[data-id="k0"] .meer'); await pg.click('.pmenu [data-a="naam"]'); await wacht(pg, 80); await pg.keyboard.press('Control+a'); await pg.keyboard.type('Bakkerij De Vries – filiaal'); await pg.keyboard.press('Enter'); await wacht(pg, 200);
  await pg.click('.proj[data-id="k0"] [data-a="status"]'); await wacht(pg, 80); await pg.check('#dlgStatus input[value="vastgesteld"]'); await pg.fill('#stVersie', '5'); await pg.click('#stKnop'); await wacht(pg, 200);
  await t3.evaluate(() => Bewaren.nu()); await wacht(t3, 300);
  const vraagT = await t3.evaluate(() => { const d = document.getElementById('dlgBewaren'); return d && d.open ? d.textContent : ''; });
  ok(/ander tabblad/.test(vraagT), 'tekentafel: conflict wordt gevraagd (de status is elders veranderd)');
  await t3.click('#dlgBewaren button:has-text("Mijn versie bewaren")'); await wacht(t3, 400);
  r = await record(pg, 'k0');
  // de vaststelling (v5) hoort bij de inhoud van het startscherm, niet bij mijn tekening: die wordt concept v6 (laatste 5)
  ok(r.naam === 'Bakkerij De Vries – filiaal' && r.data.settings.revisie.status === 'concept' && r.data.settings.revisie.versie === 6 && r.data.settings.revisie.laatste === 5 && r.data.parts[0].symbols.some(y => y.id === 'yX'), '"Mijn versie bewaren": tekening van de tekentafel en naam van het startscherm; de vaststelling v5 geldt niet voor mijn tekening: concept v6', { naam: r.naam, rev: r.data.settings.revisie });
  ok(await t3.evaluate(() => document.getElementById('statusKnop').textContent.replace(/\s+/g, ' ').trim() === 'Concept v6'), 'de tekentafel toont daarna Concept v6');
  await t3.close();

  // ongedaan maken weigert als het project intussen elders is gewijzigd
  await pg.reload(); await wacht(pg, 250);
  await pg.click('.proj[data-id="k6"] .meer'); await pg.click('.pmenu [data-a="naam"]'); await wacht(pg, 80); await pg.keyboard.press('Control+a'); await pg.keyboard.type('Garage Postma & Zn'); await pg.keyboard.press('Enter'); await wacht(pg, 200);
  const t4 = await openTekentafel(ctx, basis, 'k6', pagefouten);
  await t4.evaluate(() => { DATA.parts[0].name = 'Werkplaats Zuid'; markDirty(); return Bewaren.nu(); });
  ok((await record(pg, 'k6')).naam === 'Garage Postma & Zn', 'bewaren in de tekentafel laat de projectnaam van het startscherm staan');
  await t4.close(); await pg.bringToFront();
  await pg.click('.proj[data-id="k6"] .pmeta'); await pg.keyboard.press('Control+z'); await wacht(pg, 150);
  ok((await record(pg, 'k6')).naam === 'Garage Postma & Zn' && /intussen gewijzigd/.test(await toastTekst(pg)), 'ongedaan maken overschrijft geen werk uit een ander tabblad');

  // reservekopie terugzetten houdt de projectnaam (niet de bedrijfsnaam)
  await pg.click('.proj[data-id="k2"] .meer'); await pg.click('.pmenu [data-a="naam"]'); await wacht(pg, 80); await pg.keyboard.press('Control+a'); await pg.keyboard.type('Vestiging Noord (kopie terug)'); await pg.keyboard.press('Enter'); await wacht(pg, 200);
  const dl2 = pg.waitForEvent('download'); await pg.click('.proj[data-id="k2"] [data-a="kopie"]'); const dlx = await dl2, bestand = path.join(require('os').tmpdir(), `pg-test-${process.pid}-${dlx.suggestedFilename()}`); await dlx.saveAs(bestand);
  // het project raakt kwijt (definitief weg); de reservekopie terugzetten geeft het terug onder zijn projectnaam
  await pg.evaluate(async () => { await Opslag.verwijder('k2'); }); await pg.reload(); await wacht(pg, 250);
  await pg.setInputFiles('#fImport', bestand); await wacht(pg, 400);
  const NM = 'Vestiging Noord (kopie terug)';
  const terug = await pg.evaluate(nm => Opslag.alle().then(l => l.filter(r => r.naam === nm).map(r => ({ id: r.id, schema: r.schema, bedrijf: r.data.settings.bedrijf }))), NM);
  const kaartNaam = terug[0] && await pg.textContent(`.proj[data-id="${terug[0].id}"] .pnaam`);
  ok(terug.length === 1 && terug[0].schema === 2 && kaartNaam === NM && terug[0].bedrijf !== kaartNaam, 'hernoemen → reservekopie → terugzetten: de projectnaam blijft (schema 2)', { terug, kaartNaam });
  await pg.reload(); await wacht(pg, 250);
  ok(terug[0] && await pg.textContent(`.proj[data-id="${terug[0].id}"] .pnaam`) === NM, 'ook na herladen');
  // dezelfde reservekopie nog eens: "(hersteld)", en daarna "(hersteld 2)"
  await pg.setInputFiles('#fImport', bestand); await wacht(pg, 400);
  await pg.setInputFiles('#fImport', bestand); await wacht(pg, 400); try { fs.unlinkSync(bestand); } catch(e){}
  const namen = await pg.evaluate(nm => Opslag.alle().then(l => l.map(r => r.naam).filter(n => n.startsWith(nm)).sort()), NM);
  ok(JSON.stringify(namen) === JSON.stringify([NM, NM + ' (hersteld 2)', NM + ' (hersteld)'].sort()), 'nog eens terugzetten: "(hersteld)", "(hersteld 2)"', namen);

  // Backspace in het zoekveld wist tekst, geen project
  await pg.fill('#zoek', 'ab'); await pg.keyboard.press('Backspace'); ok(!(await record(pg, 'k0')).prullenbak, 'Backspace in het zoekveld verwijdert geen project');
  await pg.fill('#zoek', '');
  // prullenbak leegmaken: met een vraag
  await pg.click('#bBak'); await wacht(pg, 150); await pg.click('#bLeegmaken'); await wacht(pg, 80);
  ok(await pg.evaluate(() => document.getElementById('dlgMelding').open && /definitief verwijderen/.test(document.getElementById('mTekst').textContent)), 'Prullenbak leegmaken vraagt eerst');
  await pg.click('#mJa'); await wacht(pg, 250);
  ok(!(await ruw(pg, 'k8')) && !(await ruw(pg, 'k5')) && await pg.evaluate(() => document.getElementById('bBak').hidden && document.getElementById('kopTekst').textContent === 'Projecten'), 'leeg: terug naar de projecten, knop Prullenbak weg');
  // lijstweergave op tablet en telefoon: niets steekt opzij uit
  await pg.click('#weergave [data-w="lijst"]');
  for (const [w, h] of [[768, 1024], [390, 844]]){
    await pg.setViewportSize({ width: w, height: h }); await wacht(pg, 200);
    const o = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, uit: [...document.querySelectorAll('.proj *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).length }));
    ok(o.sw <= w && o.uit === 0, `lijstweergave op ${w}px: geen horizontale scroll, niets steekt uit`, o);
    if (shots) await pg.screenshot({ path: path.join(shots, `start-lijst-${w}x${h}.png`) });
  }
  await pg.setViewportSize({ width: W, height: H }); await pg.click('#weergave [data-w="raster"]');
  ok(pagefouten.length === 0, 'geen fouten in de pagina', pagefouten);
  await ctx.close();
}
function Revisie_concept(r){ const v = r.data.settings.revisie || {}; return v.status !== 'vastgesteld' && !v.versie; }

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
