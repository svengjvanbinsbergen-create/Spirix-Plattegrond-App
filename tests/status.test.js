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
    a.settings.revisie = { status: 'vastgesteld', datum: '2026-11-15', versie: 3, t: '2026-11-15T10:00:00.000Z' }; a.settings.vastgesteld = 'QHSE-manager J. de Boer'; a.settings.revisie.hash = Revisie.hash(a);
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
  // "vastgesteld door" in Instellingen veranderen is een wijziging: weer concept, volgende versie (net als elke andere)
  await pg.evaluate(() => { const i = document.getElementById('tVast'); i.value = 'QHSE-manager A. Visser'; i.dispatchEvent(new Event('change')); }); await pg.waitForTimeout(200);
  s = await pg.evaluate(() => DATA.settings.revisie);
  ok(s.status === 'concept' && s.versie === 4 && await pg.evaluate(() => DATA.settings.vastgesteld) === 'QHSE-manager A. Visser' && /^Concept v4$/.test(await pil(pg)), '"Vastgesteld door" veranderen bij een vastgesteld plan: weer concept, versie 4', s);
  ok(/weer concept, versie 4/.test(await toast(pg)), 'met dezelfde melding als bij andere wijzigingen', await toast(pg));
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap'); await pg.waitForTimeout(100);
  ok(!/Visser/.test(await voet(pg)) && /Concept, versie 4/.test(await voet(pg)), 'het blad zegt geen "vastgesteld door Visser" (die heeft het niet vastgesteld)', await voet(pg));
  await pg.click('#pvBack');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => DATA.settings.revisie.status === 'vastgesteld' && DATA.settings.revisie.versie === 3 && DATA.settings.vastgesteld === 'QHSE-manager J. de Boer'), 'Ctrl+Z: naam en status samen terug (vastgesteld v3, J. de Boer)');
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
  ok(/Revisie 01-11-2026/.test(await voet(pg)) && await pg.evaluate(() => DATA.parts.every(p => p.rev === '01-11-2026')), 'de revisiedatum per gebouwdeel blijft; de datum van vaststellen staat apart ("Vastgesteld op")', await voet(pg));
  ok(await pg.evaluate(() => document.querySelectorAll('#pvPages .blad-concept').length) === 0, 'vastgesteld: geen CONCEPT op het blad');
  await pg.click('#pvBack');
  // versies gaan nooit terug: opnieuw vaststellen vraagt een hogere versie
  await pg.click('#statusKnop'); await pg.waitForTimeout(80);
  ok(await pg.evaluate(() => document.getElementById('seVersie').value === '4' && /Laatst vastgestelde versie: 4.*versie 5 of hoger/.test(document.getElementById('seHint').textContent)), 'venster: laatst vastgestelde versie 4, opnieuw kan met 5 of hoger', await pg.evaluate(() => document.getElementById('seHint').textContent));
  await pg.fill('#seDoor', 'Directie'); await pg.click('#seKnop'); await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => document.getElementById('dlgStatusEd').open && /versie 5 of hoger/.test(document.getElementById('seVersie').validationMessage) && DATA.settings.vastgesteld === 'QHSE-manager J. de Boer'), 'andere "vastgesteld door" met dezelfde versie 4: geweigerd, venster blijft open en zegt waarom', await pg.evaluate(() => document.getElementById('seVersie').validationMessage));
  await pg.fill('#seVersie', '2'); await pg.click('#seKnop'); await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => document.getElementById('dlgStatusEd').open && DATA.settings.revisie.versie === 4), 'versie 2 (lager): geweigerd');
  await shot(pg, 'versie-terug-geweigerd');
  await pg.fill('#seVersie', '5'); await pg.click('#seKnop'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => !document.getElementById('dlgStatusEd').open && DATA.settings.revisie.versie === 5 && DATA.settings.vastgesteld === 'Directie') && /^Vastgesteld v5$/.test(await pil(pg)), 'versie 5: opnieuw vastgesteld door Directie');
  await pg.evaluate(() => Bewaren.nu());
  // ongedaan maken laat de laatst vastgestelde versie niet zakken: versie 5 is uitgegeven (misschien al afgedrukt)
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(100);
  s = await pg.evaluate(() => DATA.settings.revisie);
  ok(/^Concept v6$/.test(await pil(pg)) && s.laatste === 5 && await pg.evaluate(() => DATA.settings.vastgesteld) === 'QHSE-manager J. de Boer', 'Ctrl+Z na vaststellen v5: inhoud terug, maar concept v6 (laatste blijft 5)', s);
  await pg.click('#statusKnop'); await pg.check('#dlgStatusEd input[value=vastgesteld]');
  ok(await pg.evaluate(() => document.getElementById('seVersie').value === '6'), 'vaststellen stelt dan versie 6 voor');
  await pg.fill('#seVersie', '5'); await pg.click('#seKnop'); await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => document.getElementById('dlgStatusEd').open && DATA.settings.revisie.status === 'concept'), 'versie 5 nog eens vaststellen (na ongedaan maken): geweigerd');
  await pg.fill('#seVersie', '2'); await pg.click('#seKnop'); await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => document.getElementById('dlgStatusEd').open), 'versie 2: geweigerd');
  await pg.click('#dlgStatusEd .dlg-b [data-x]');
  await pg.evaluate(() => Bewaren.nu());
  ok((await pg.evaluate(() => Opslag.lees('va'))).data.settings.revisie.laatste === 5, 'ook bewaard: laatste 5');

  // een concept afdrukken: eerst een vraag, en CONCEPT op het blad
  await pg.evaluate(() => { window.__afgedrukt = 0; window.print = () => { window.__afgedrukt++; }; });
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap'); await pg.waitForTimeout(100);
  const nPag = await pg.evaluate(() => document.querySelectorAll('#pvPages .page').length);
  ok(nPag > 0 && await pg.evaluate(() => document.querySelectorAll('#pvPages .blad-concept').length) === nPag, 'concept: elk blad heeft de markering CONCEPT');
  ok(await pg.evaluate(() => { const e = document.querySelector('#pvPages .blad-concept'); return getComputedStyle(e).pointerEvents === 'none' && e.textContent === 'CONCEPT'; }), 'de markering zit klikken niet in de weg');
  await shot(pg, 'blad-concept-markering');
  await pg.click('#pvGo'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => document.getElementById('dlgPast').open && /Dit plan is nog Concept v6 — toch afdrukken\?/.test(document.getElementById('pastTekst').textContent)), 'Afdrukken: eerst "Dit plan is nog Concept v6 — toch afdrukken?"', await pg.evaluate(() => (document.getElementById('pastTekst') || {}).textContent));
  await shot(pg, 'concept-afdrukvraag');
  await pg.click('#pastKnoppen button:has-text("Annuleren")'); await pg.waitForTimeout(100);
  ok(await pg.evaluate(() => window.__afgedrukt) === 0, 'Annuleren: niet afgedrukt');
  await pg.keyboard.press('Control+p'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => document.getElementById('dlgPast').open), 'Ctrl+P vraagt het ook');
  await pg.click('#pastKnoppen button:has-text("Toch afdrukken")'); await pg.waitForTimeout(150);
  // daarna de plancheck (dit testplan heeft geen nooduitgang en geen vluchtroute)
  ok(await pg.evaluate(() => (document.getElementById('dlgPlancheck') || {}).open), 'na de conceptvraag: de plancheck (er ontbreekt iets)');
  await pg.click('#dlgPlancheck [data-toch]'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(() => window.__afgedrukt) === 1, 'Toch afdrukken: afgedrukt (met CONCEPT)');
  await pg.click('#pvBack');
  await pg.click('#statusKnop'); await pg.check('#dlgStatusEd input[value=vastgesteld]'); await pg.fill('#seDatum', '2026-12-02'); await pg.click('#seKnop'); await pg.waitForTimeout(150);
  ok(/^Vastgesteld v6$/.test(await pil(pg)), 'vastgesteld als versie 6');
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap');
  await pg.click('#pvGo'); await pg.waitForTimeout(150);
  if (await pg.evaluate(() => (document.getElementById('dlgPlancheck') || {}).open)){ await pg.click('#dlgPlancheck [data-toch]'); await pg.waitForTimeout(150); }
  ok(await pg.evaluate(() => !document.getElementById('dlgPast').open && window.__afgedrukt === 2), 'vastgesteld: afdrukken zonder conceptvraag');
  // Ctrl+Z in het afdrukvoorbeeld werkt op de indeling; zonder indelingsstap zegt het hoe je de tekening ongedaan maakt
  await pg.click('#pvBack');
  await pg.evaluate(() => { pushUndo(); P().symbols.push({ id: 'y11', t: 'brandblusser', x: 900, y: 400 }); markDirty(); render(); }); await pg.waitForTimeout(150);
  const nSym = await pg.evaluate(() => P().symbols.length);
  await pg.evaluate(() => openPrint('part')); await pg.waitForSelector('#pvPages .pv-wrap');
  await pg.keyboard.press('Control+z'); await pg.waitForTimeout(100);
  ok(await pg.evaluate(n => P().symbols.length === n && /Ctrl\+Z werkt hier op de indeling.*sluit eerst het afdrukvoorbeeld/.test(document.getElementById('bwMelding').textContent), nSym), 'afdrukvoorbeeld: Ctrl+Z laat de tekening staan en zegt "sluit eerst het afdrukvoorbeeld"', await pg.evaluate(() => (document.getElementById('bwMelding') || {}).textContent));
  await pg.click('#pvBack'); await pg.keyboard.press('Control+z'); await pg.waitForTimeout(150);
  ok(await pg.evaluate(n => P().symbols.length === n - 1, nSym) && /^Vastgesteld v6$/.test(await pil(pg)), 'op de tekentafel maakt Ctrl+Z de tekening wel ongedaan (en het plan is weer vastgesteld v6)');
  await pg.evaluate(() => Bewaren.nu());
  const rec = await pg.evaluate(() => Opslag.lees('va'));
  ok(rec.data.settings.revisie.versie === 6 && rec.naam === 'Frico' && rec.data.settings.bedrijf === 'Zuivelfabriek Frico', 'bewaard: status, projectnaam en bedrijfsnaam blijven elk van zichzelf');
  await pg.close();

  // concept-plan: geen "vastgesteld door" op het blad, ook al is die naam ingevuld
  const p2 = await open(ctx, basis, 'co', fouten);
  ok(/^Concept$/.test(await pil(p2)), 'concept zonder versie: label "Concept"');
  await p2.evaluate(() => openPrint('part')); await p2.waitForSelector('#pvPages .pv-wrap'); await p2.waitForTimeout(100);
  v = await voet(p2);
  ok(/Kantine · Concept/.test(v) && !/Directie/.test(v) && !/Vastgesteld/.test(v), 'blad van een concept: "Concept", geen "Vastgesteld: …"', v);
  ok(await p2.evaluate(() => document.querySelectorAll('#pvPages .blad-concept').length) > 0, 'en CONCEPT schuin over het blad');
  await p2.evaluate(() => { window.print = () => {}; }); await p2.click('#pvGo'); await p2.waitForTimeout(150);
  ok(await p2.evaluate(() => /Dit plan is nog Concept — toch afdrukken\?/.test(document.getElementById('pastTekst').textContent)), 'concept zonder versie: "Dit plan is nog Concept — toch afdrukken?"');
  await p2.keyboard.press('Escape'); await p2.waitForTimeout(80);
  ok(await p2.evaluate(() => !document.getElementById('dlgPast').open && !document.getElementById('printView').hidden), 'Esc sluit alleen de vraag');
  await shot(p2, 'blad-concept');
  // losse plaatshouders in een eigen tekstregel
  await p2.evaluate(() => { const T = BLAD.sjabloon(false), b = T.blokken.find(x => x.type === 'regel' && /revisie/.test(x.tekst)); b.tekst = '{status} {versie} {vastgesteldop} {door}'; renderPrint(); });
  ok(/Concept\s*\|?/.test(await voet(p2)), 'plaatshouders {status} {versie} {vastgesteldop} {door} werken');
  await p2.close();
  ok(fouten.length === 0, 'geen fouten in de pagina', fouten);
  await ctx.close();
}

// kopbalk op tablet: het statuslabel duwt geen tabblad van een gebouwdeel onder de weergaveknop
async function kopbalk(br, basis, shots){
  console.log('== kopbalk op tablet en laptop');
  for (const [W, H, touch] of [[768, 1024, true], [820, 1180, true], [1024, 768, false], [1180, 820, true], [1440, 900, false]]){
    const ctx = await br.newContext({ viewport: { width: W, height: H }, hasTouch: touch });
    await zaai(ctx, basis);
    const z = await ctx.newPage(); await z.goto(basis + '/index.html');
    await z.evaluate(async () => { const r = await Opslag.lees('va'); const d2 = JSON.parse(JSON.stringify(r.data.parts[0])); d2.id = 'db2'; d2.name = 'Verdieping'; r.data.parts[0].name = 'Begane grond'; r.data.parts.push(d2); await Opslag.bewaar(r); });
    await z.close();
    const fouten = [], pg = await open(ctx, basis, 'va', fouten);
    const m = await pg.evaluate(() => {
      const nav = document.getElementById('tabs').getBoundingClientRect();
      const tabs = [...document.querySelectorAll('#tabs > *')].map(t => { const r = t.getBoundingClientRect(); return r.left >= nav.left - 1 && r.right <= nav.right + 1; });
      const kids = [...document.querySelector('header').querySelectorAll('button, .brand, #statusKnop, a')].filter(e => e.offsetWidth); const ov = [];
      for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++){ const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect(); if (kids[i].contains(kids[j]) || kids[j].contains(kids[i])) continue;
        if (a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2) ov.push((kids[i].id || kids[i].textContent.trim().slice(0, 12)) + ' x ' + (kids[j].id || kids[j].textContent.trim().slice(0, 12))); }
      const k = document.getElementById('statusKnop'); return { tabs, ov, sw: document.documentElement.scrollWidth, pil: k.textContent.replace(/\s+/g, ' ').trim(), pilZichtbaar: k.getBoundingClientRect().right <= innerWidth };
    });
    ok(m.tabs.length >= 3 && m.tabs.every(Boolean) && !m.ov.length && m.sw <= W && m.pilZichtbaar, `${W}x${H}: alle tabbladen helemaal zichtbaar, niets overlapt, label "${m.pil}"`, m);
    if (shots) await pg.screenshot({ path: path.join(shots, `status-kopbalk-${W}x${H}.png`), clip: { x: 0, y: 0, width: W, height: 140 } });
    ok(!fouten.length, `${W}x${H}: geen fouten`, fouten);
    await ctx.close();
  }
}

(async () => {
  const srv = await startServer();
  const shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch();
  try {
    await scenario(br, srv.basis, 1440, 900, shots);
    await scenario(br, srv.basis, 1024, 768, shots);
    await kopbalk(br, srv.basis, shots);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
