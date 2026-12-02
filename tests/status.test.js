#!/usr/bin/env node
/* Spirix Plattegrond · test voor de status van het plan in de tekentafel en op het blad.
   Eén bron (data.settings.revisie + vastgesteld door): label bovenaan in de tekentafel, voettekst op het blad, een wijziging
   aan een vastgesteld plan maakt het weer concept (volgende versie) met een melding, Ctrl+Z zet beide terug.
   Gebruik:  node tests/status.test.js        (start zelf een python3 -m http.server op een vrije poort)
             BASIS=http://127.0.0.1:9933 node tests/status.test.js
             SHOTS=/pad/naar/map node tests/status.test.js */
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
  const pg = await ctx.newPage();
  await pg.goto(basis + '/index.html');
  await pg.evaluate(() => new Promise(res => {
    const deel = id => { const d = nieuwDeel({ id, name: 'Begane grond', w: 1600, h: 1000, ulAlpha: false, rev: '01-11-2026' });
      d.walls = { nodes: [{ id: 'a', x: 200, y: 200 }, { id: 'b', x: 1400, y: 200 }, { id: 'c', x: 1400, y: 800 }, { id: 'd', x: 200, y: 800 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] };
      d.symbols = [{ id: 'y1', t: 'brandblusser', x: 400, y: 400 }]; d.locations = [{ id: 'o1', name: 'Kantine', x: 900, y: 600, rot: 0, lab: 'onder' }]; return d; };
    const a = leegProjectData('Zuivelfabriek Frico', 'Industrieweg 2, Leeuwarden'); a.parts = [deel('da')];
    a.settings.revisie = { status: 'vastgesteld', datum: '2026-11-15', versie: 3, t: '2026-11-15T10:00:00.000Z' }; a.settings.vastgesteld = 'QHSE-manager J. de Boer';
    const b = leegProjectData('Garage Hoekstra', 'Industrieweg 3, Sneek'); b.parts = [deel('db')]; b.settings.vastgesteld = 'Directie';   // concept, wel een naam ingevuld
    const r = indexedDB.open('spirix-plattegrond', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('projecten', { keyPath: 'id' });
    r.onsuccess = () => { const t = r.result.transaction('projecten', 'readwrite'), s = t.objectStore('projecten'); s.clear();
      s.put({ id: 'va', schema: 2, naam: 'Frico', adres: '', gemaakt: '2026-11-01T00:00:00.000Z', gewijzigd: '2026-11-01T00:00:00.000Z', stempel: 'x1', data: a });
      s.put({ id: 'co', schema: 2, naam: 'Hoekstra', adres: '', gemaakt: '2026-11-01T00:00:00.000Z', gewijzigd: '2026-11-02T00:00:00.000Z', stempel: 'x2', data: b });
      t.oncomplete = () => { r.result.close(); res(); }; };
  }));
  await pg.evaluate(() => { localStorage.setItem('opg-bekijken', '0'); localStorage.setItem('opg-help-gezien', '1'); });
  await pg.close();
}
async function open(ctx, basis, id, fouten){
  const pg = await ctx.newPage(); pg.on('pageerror', e => fouten.push(String(e)));
  await pg.goto(basis + '/bewerken.html?p=' + id);
  await pg.waitForFunction(() => typeof STATUS !== 'undefined' && !document.getElementById('laden'));
  await pg.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); const d = document.getElementById('dlgHelp'); if (d && d.open) d.close(); });
  await pg.waitForTimeout(100); return pg;
}
const voet = pg => pg.evaluate(() => [...document.querySelectorAll('#pvPages .bb-regel')].map(e => e.textContent).join(' | '));
const pil = pg => pg.evaluate(() => document.getElementById('statusKnop').textContent.replace(/\s+/g, ' ').trim());
const toast = pg => pg.evaluate(() => { const t = document.getElementById('navToast'); return t && !t.hidden ? t.textContent : ''; });

async function scenario(br, basis, W, H, shots){
  const ctx = await br.newContext({ viewport: { width: W, height: H } });
  await zaai(ctx, basis);
  const fouten = [];
  console.log(`== ${W}x${H}: status van het plan`);
  const pg = await open(ctx, basis, 'va', fouten);
  const shot = async (p, naam) => { if (shots) await p.screenshot({ path: path.join(shots, `status-${naam}-${W}x${H}.png`) }); };
  ok(/^Vastgesteld v3$/.test(await pil(pg)), 'tekentafel: status bovenaan ("Vastgesteld v3")', await pil(pg));
  const kop = await pg.evaluate(() => { const b = document.getElementById('statusKnop').getBoundingClientRect(), h = document.querySelector('header').getBoundingClientRect(); return b.top >= h.top && b.bottom <= h.bottom && b.width > 0; });
  ok(kop, 'het label staat in de kopbalk');
  ok(await pg.evaluate(() => !/Concept/.test(document.getElementById('props').textContent) && /Nog niet gecontroleerd/.test(document.getElementById('props').textContent)), 'per gebouwdeel heet het nu "Nog niet gecontroleerd" (Concept betekent alleen de status van het plan)');
  await shot(pg, 'tekentafel');
  // voettekst op het blad
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap'); await pg.waitForTimeout(100);
  let v = await voet(pg);
  ok(/Kantine · Vastgesteld op 15 november 2026 door QHSE-manager J\. de Boer · versie 3/.test(v), 'blad: voettekst met status, datum, door wie en versie', v);
  await shot(pg, 'blad-vastgesteld');
  await pg.click('#pvBack');

  // een wijziging aan een vastgesteld plan: weer concept, versie 4, met melding; Ctrl+Z zet beide terug
  const u0 = await pg.evaluate(() => undoStack.length);
  await pg.evaluate(() => { pushUndo(); P().symbols.push({ id: 'y9', t: 'brandblusser', x: 700, y: 400 }); markDirty(); render(); });
  await pg.waitForTimeout(200);
  let s = await pg.evaluate(() => DATA.settings.revisie);
  ok(s.status === 'concept' && s.versie === 4 && /^Concept v4$/.test(await pil(pg)), 'wijziging aan een vastgesteld plan: weer concept, versie 4', s);
  ok(/was vastgesteld \(versie 3\).*weer concept, versie 4/.test(await toast(pg)), 'met een melding die het uitlegt', await toast(pg));
  await shot(pg, 'weer-concept');
  await pg.evaluate(() => { pushUndo(); P().symbols.push({ id: 'y10', t: 'brandblusser', x: 800, y: 400 }); markDirty(); render(); }); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => DATA.settings.revisie.versie) === 4, 'een volgende wijziging telt niet nog eens op (eenmalig)');
  await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  s = await pg.evaluate(() => DATA.settings.revisie);
  ok(s.status === 'vastgesteld' && s.versie === 3 && await pg.evaluate(() => P().symbols.length) === 1 && /^Vastgesteld v3$/.test(await pil(pg)) && await pg.evaluate(() => undoStack.length) === u0, 'Ctrl+Z: wijziging en status samen terug (vastgesteld v3)', s);
  await pg.evaluate(() => Bewaren.nu());
  // daarna weer wijzigen: weer concept
  await pg.evaluate(() => { pushUndo(); P().symbols[0].x += 10; markDirty(); render(); }); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => DATA.settings.revisie.status === 'concept'), 'na ongedaan maken en opnieuw wijzigen: weer concept');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(100);
  // direct na een wijziging bewaren (zonder te wachten): de nieuwe status gaat mee
  await pg.evaluate(async () => { pushUndo(); P().symbols = []; markDirty(); await Bewaren.nu(); });
  let opg = await pg.evaluate(() => Opslag.lees('va'));
  ok(opg.data.settings.revisie.status === 'concept' && opg.data.settings.revisie.versie === 4 && opg.data.parts[0].symbols.length === 0, 'meteen bewaren na een wijziging: bewaard als concept v4', opg.data.settings.revisie);
  await pg.keyboard.press('Control+z'); await pg.evaluate(() => Bewaren.nu());
  // een bewerking die alleen een stap zet en dan iets verandert (zoals "Gecontroleerd" aanvinken): ook weer concept, en bewaard
  await pg.click('#pChecked'); await pg.waitForTimeout(1500);
  opg = await pg.evaluate(() => Opslag.lees('va'));
  ok(opg.data.settings.revisie.status === 'concept' && /^Concept v4$/.test(await pil(pg)), '"Gecontroleerd" veranderen: weer concept, ook bewaard', opg.data.settings.revisie);
  await pg.evaluate(() => document.activeElement.blur()); await pg.keyboard.press('Control+z'); await pg.evaluate(() => Bewaren.nu());
  ok(await pg.evaluate(() => DATA.settings.revisie.status === 'vastgesteld'), 'Ctrl+Z: weer vastgesteld');
  // "vastgesteld door" in Instellingen veranderen is geen wijziging van het plan
  await pg.evaluate(() => { const i = document.getElementById('tVast'); i.value = 'QHSE-manager A. Visser'; i.dispatchEvent(new Event('change')); }); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => DATA.settings.revisie.status === 'vastgesteld' && DATA.settings.vastgesteld === 'QHSE-manager A. Visser'), '"Vastgesteld door" aanpassen houdt het plan vastgesteld');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(100);
  // indeling van het blad wijzigen telt ook
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap'); await pg.click('#bwKnop'); await pg.waitForTimeout(100);
  const nb = await pg.evaluate(() => { const b = BLAD.sjabloon(false).blokken.find(x => x.type === 'noord'); const e = document.querySelector(`#pvPages .bb[data-b="${b.id}"]`).getBoundingClientRect(); return [e.left + e.width / 2, e.top + e.height / 2]; });
  await pg.mouse.click(nb[0], nb[1]); await pg.evaluate(() => document.activeElement.blur()); await pg.keyboard.press('ArrowLeft'); await pg.waitForTimeout(200);
  ok(await pg.evaluate(() => DATA.settings.revisie.status === 'concept' && DATA.settings.revisie.versie === 4), 'een blok op het blad verschuiven maakt een vastgesteld plan ook weer concept');
  ok(/Concept, versie 4/.test(await voet(pg)), 'en de voettekst volgt meteen ("Concept, versie 4")', await voet(pg));
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => DATA.settings.revisie.status === 'vastgesteld') && /Vastgesteld op/.test(await voet(pg)), 'Ctrl+Z in de indeling: weer vastgesteld');
  await pg.click('#bwKnop'); await pg.click('#pvBack');

  // status veranderen in de tekentafel: venster, stap in Ongedaan maken
  await pg.click('#statusKnop'); await pg.waitForTimeout(80);
  ok(await pg.evaluate(() => document.getElementById('dlgStatusEd').open && document.getElementById('seVersie').value === '3' && document.getElementById('seDoor').value === 'QHSE-manager J. de Boer'), 'klik op de status: venster met de gegevens van het plan');
  await shot(pg, 'statusvenster');
  await pg.check('#dlgStatusEd input[value=concept]'); await pg.click('#seKnop'); await pg.waitForTimeout(150);
  ok(/^Concept v4$/.test(await pil(pg)), 'zelf terug naar concept: versie 4 in bewerking');
  await pg.click('#statusKnop'); await pg.check('#dlgStatusEd input[value=vastgesteld]'); await pg.fill('#seDatum', '2026-12-02');
  ok(await pg.evaluate(() => document.getElementById('seVersie').value === '4'), 'vaststellen stelt versie 4 voor');
  await pg.click('#seKnop'); await pg.waitForTimeout(150);
  ok(/^Vastgesteld v4$/.test(await pil(pg)), 'vastgesteld als versie 4');
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap');
  ok(/Vastgesteld op 2 december 2026 door QHSE-manager J\. de Boer · versie 4/.test(await voet(pg)), 'blad volgt de nieuwe status', await voet(pg));
  await pg.click('#pvBack');
  await pg.keyboard.press('Control+z'); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok(/^Vastgesteld v3$/.test(await pil(pg)), 'Ctrl+Z (twee keer): terug naar vastgesteld v3');
  await pg.evaluate(() => Bewaren.nu());
  const rec = await pg.evaluate(() => Opslag.lees('va'));
  ok(rec.data.settings.revisie.versie === 3 && rec.naam === 'Frico' && rec.data.settings.bedrijf === 'Zuivelfabriek Frico', 'bewaard: status, projectnaam en bedrijfsnaam blijven elk van zichzelf');
  await pg.close();

  // concept-plan: geen "vastgesteld door" op het blad, ook al is die naam ingevuld
  const p2 = await open(ctx, basis, 'co', fouten);
  ok(/^Concept$/.test(await pil(p2)), 'concept zonder versie: label "Concept"');
  await p2.evaluate(() => openPrint('part')); await p2.waitForSelector('#pvPages .pv-wrap'); await p2.waitForTimeout(100);
  v = await voet(p2);
  ok(/Kantine · Concept/.test(v) && !/Directie/.test(v) && !/Vastgesteld/.test(v), 'blad van een concept: "Concept", geen "Vastgesteld: …"', v);
  await shot(p2, 'blad-concept');
  // losse plaatshouders in een eigen tekstregel
  await p2.evaluate(() => { const T = BLAD.sjabloon(false), b = T.blokken.find(x => x.type === 'regel' && /revisie/.test(x.tekst)); b.tekst = '{status} {versie} {vastgesteldop} {door}'; renderPrint(); });
  ok(/Concept\s*\|?/.test(await voet(p2)), 'plaatshouders {status} {versie} {vastgesteldop} {door} werken');
  await p2.close();
  ok(fouten.length === 0, 'geen fouten in de pagina', fouten);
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
