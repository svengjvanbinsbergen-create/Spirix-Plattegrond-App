#!/usr/bin/env node
/* Spirix Plattegrond · test: vastgesteld is een vastgelegde inhoud.
   Vaststellen legt een vingerafdruk vast van alles wat op de bladen komt. Elke andere inhoud maakt het plan concept, met het
   volgende versienummer, langs welke weg dan ook:
   1 een gebouwdeel toevoegen via het startscherm      2 de onderlegger vervangen (zelfde maat)
   3 overnemen uit een bestand (nooit de status zelf, ook alleen een legenda-aanvulling telt)
   4 twee tabbladen, "Mijn versie bewaren" op niet-vastgestelde inhoud
   5 de laatst vastgestelde versie gaat nooit omlaag (ongedaan maken in de tekentafel en op het startscherm)
   En: alleen kijken (afdrukvoorbeeld, indeling aan/uit, brandweerbladen) verandert niets.
   Gebruik:  node tests/vaststelling.test.js   (of BASIS=http://127.0.0.1:9933, SHOTS=/pad) */
'use strict';
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');
const net = require('net');
const fs = require('fs');
const os = require('os');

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
const pil = pg => pg.evaluate(() => document.getElementById('statusKnop').textContent.replace(/\s+/g, ' ').trim());
const lees = (pg, id) => pg.evaluate(id => Opslag.lees(id), id);
async function open(ctx, basis, id, pfouten){
  const pg = await ctx.newPage(); pg.on('pageerror', e => pfouten.push(id + ': ' + e));
  await pg.goto(basis + '/bewerken.html?p=' + id);
  await pg.waitForFunction(() => typeof STATUS !== 'undefined' && !document.getElementById('laden'));
  await pg.evaluate(() => { window.print = () => {}; if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  await pg.waitForTimeout(100); return pg;
}

(async () => {
  const srv = await startServer(), basis = srv.basis, shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch(), pfouten = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pg-vast-'));
  try {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    const st = await ctx.newPage(); st.on('pageerror', e => pfouten.push('start: ' + e));
    await st.goto(basis + '/index.html');
    // plannen: vastgesteld v3 (met het startscherm vastgesteld, dus op de ruwe inhoud), met een onderlegger van 400x300
    const png = await st.evaluate(async () => {
      localStorage.setItem('opg-bekijken', '0'); localStorage.setItem('opg-help-gezien', '1');
      const c = document.createElement('canvas'); c.width = 400; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#ddd'; g.fillRect(0, 0, 400, 300); g.fillStyle = '#000'; g.fillRect(50, 50, 100, 100);
      const ul = c.toDataURL();
      const deel = id => { const d = nieuwDeel({ id, name: 'Hal', w: 400, h: 300, ulAlpha: false, rev: '01-11-2026', underlay: ul, ref: ul });
        d.symbols = [{ id: 'y1', t: 'brandblusser', x: 100, y: 100 }]; d.locations = [{ id: 'o1', name: 'Kantine', x: 200, y: 150, rot: 0, lab: 'onder' }]; return d; };
      for (const id of ['v1', 'v2', 'v3', 'v4', 'v5', 'v6']){
        const data = leegProjectData('Plan ' + id, 'Weg 1'); data.parts = [deel('d' + id)];
        Revisie.kies(data, { vast: true, datum: '2026-11-15', versie: 3, door: 'Directie' });
        await Opslag.bewaar({ id, schema: 2, naam: 'Plan ' + id, adres: '', gemaakt: new Date().toISOString(), data });
      }
      g.fillStyle = '#c00'; g.fillRect(0, 0, 400, 300); return c.toDataURL().split(',')[1];
    });
    const rood = path.join(tmp, 'rood.png'); fs.writeFileSync(rood, Buffer.from(png, 'base64'));
    await st.reload(); await st.waitForTimeout(300);
    ok(await st.evaluate(() => (Revisie.hash.length === 1) && Opslag.lees('v1').then(r => !!r.data.settings.revisie.hash)), 'vaststellen legt een vingerafdruk vast');

    console.log('== alleen kijken');
    { const e = await open(ctx, basis, 'v6', pfouten);
      ok(await pil(e) === 'Vastgesteld v3', 'tekentafel: Vastgesteld v3');
      for (const w of ['part', 'cal']){ await e.evaluate(w => openPrint(w), w); await e.waitForTimeout(250); await e.click('#bwKnop'); await e.waitForTimeout(150); await e.click('#bwKnop'); await e.click('#pvBack'); await e.waitForTimeout(150); }
      await e.evaluate(() => { const p = P(); sel = [p.symbols[0].id]; render(); sel = []; render(); }); await e.waitForTimeout(150);
      await e.evaluate(() => Bewaren.nu());
      ok(await pil(e) === 'Vastgesteld v3' && (await lees(e, 'v6')).data.settings.revisie.status === 'vastgesteld', 'afdrukvoorbeeld, brandweerbladen, indeling aan/uit, selecteren: blijft Vastgesteld v3');
      await e.close(); }

    console.log('== aanvullen bij het openen maakt nooit concept (lege of rare velden)');
    { const ids = await st.evaluate(async () => {
        const maak = async (id, naam, pas) => { const d = nieuwDeel({ id: 'd' + id, name: 'Hal', w: 400, h: 300 }); d.locations = [{ id: 'o1', name: 'K', x: 50, y: 50, rot: 0, lab: 'onder' }];
          const data = leegProjectData('', ''); data.parts = [d]; pas(data, d); Revisie.kies(data, { vast: true, datum: '2026-11-15', versie: 3, door: 'Dir' });
          await Opslag.bewaar({ id, schema: 2, naam, adres: '', gemaakt: new Date().toISOString(), data }); return id; };
        return [
          await maak('e1', 'Gemeente X', () => {}),                                                      // geen bedrijfsnaam
          await maak('e2', 'Spaties', s => { s.settings.bedrijf = '   '; s.settings.adres = null; }),   // alleen spaties, adres null
          await maak('e3', 'Zonder teksten', s => { delete s.settings.texts; delete s.settings.blad; delete s.settings.bladCal; }),
          await maak('e4', 'Kaal deel', (s, d) => { d.symbols = []; d.locations = []; delete d.walls; delete d.rev; s.settings.bedrijf = ''; }),
          await maak('e5', '', s => { for (const k of Object.keys(s.settings)) delete s.settings[k]; }),   // geen naam, lege instellingen
        ]; });
      for (const id of ids){
        const e = await open(ctx, basis, id, pfouten);
        const p1 = await pil(e), toast = await e.evaluate(() => /Dit plan was vastgesteld/.test(document.body.innerText));
        await e.evaluate(() => { markDirty(); return Bewaren.nu(); }); await e.waitForTimeout(100);
        const r = await lees(e, id); await e.close();
        const e2 = await open(ctx, basis, id, pfouten); const p2 = await pil(e2); await e2.close();
        ok(p1 === 'Vastgesteld v3' && !toast && r.data.settings.revisie.status === 'vastgesteld' && r.data.settings.revisie.versie === 3 && p2 === 'Vastgesteld v3',
          `${id}: openen, bewaren en opnieuw openen blijft Vastgesteld v3`, { p1, p2, toast, rev: r.data.settings.revisie });
      }
      await st.reload(); await st.waitForTimeout(300);
      const kaarten = await st.evaluate(ids => ids.map(id => document.querySelector(`.proj[data-id="${id}"] .pstatus`).textContent), ids);
      ok(kaarten.every(k => /^Vastgesteld versie 3/.test(k.replace(/\s+/g, ' ').trim())), 'startscherm: alle vijf nog Vastgesteld versie 3', kaarten);
    }

    console.log('== projectnaam wijzigen bij een plan zonder bedrijfsnaam (die naam staat op de plattegronden)');
    { await st.evaluate(async () => { const d = nieuwDeel({ id: 'dn1', name: 'Hal', w: 400, h: 300 }); d.locations = [{ id: 'o1', name: 'K', x: 50, y: 50, rot: 0, lab: 'onder' }];
        const data = leegProjectData('', ''); data.parts = [d]; await Opslag.bewaar({ id: 'n1', schema: 2, naam: 'Gemeente X', adres: '', gemaakt: new Date().toISOString(), data }); });
      await st.reload(); await st.waitForTimeout(300);
      await st.click('.proj[data-id="n1"] [data-a="status"]'); await st.waitForTimeout(150); await st.check('#dlgStatus input[value="vastgesteld"]'); await st.fill('#stVersie', '3'); await st.click('#stKnop'); await st.waitForTimeout(300);
      let r = await lees(st, 'n1'); ok(r.data.settings.revisie.status === 'vastgesteld' && r.data.settings.revisie.bedrijf === 'Gemeente X', 'vaststellen legt de afgedrukte naam vast (projectnaam, want geen bedrijfsnaam)', r.data.settings.revisie);
      { const e = await open(ctx, basis, 'n1', pfouten); ok(await pil(e) === 'Vastgesteld v3', 'openen: blijft Vastgesteld (de tekentafel vult dezelfde naam in)'); await e.close(); }
      await st.click('.proj[data-id="n1"] .meer'); await st.click('.pmenu [data-a="naam"]'); await st.waitForTimeout(80); await st.keyboard.press('Control+a'); await st.keyboard.type('Gemeente Y'); await st.keyboard.press('Enter'); await st.waitForTimeout(300);
      r = await lees(st, 'n1'); const kaart = await st.textContent('.proj[data-id="n1"] .pstatus'), toast = await st.evaluate(() => document.getElementById('startToast').textContent);
      ok(r.data.settings.revisie.status === 'concept' && r.data.settings.revisie.versie === 4 && /Concept/.test(kaart) && /op de plattegronden/.test(toast), 'andere projectnaam (die op de plattegronden staat): Concept v4, met uitleg', { rev: r.data.settings.revisie, toast });
      { const e = await open(ctx, basis, 'n1', pfouten); ok(await pil(e) === 'Concept v4' && await e.evaluate(() => DATA.settings.bedrijf) === 'Gemeente Y', 'tekentafel: Concept v4, met de nieuwe naam'); await e.close(); }
      await st.keyboard.press('Escape'); await st.click('.proj[data-id="n1"] .pmeta'); await st.keyboard.press('Control+z'); await st.waitForTimeout(300);
      r = await lees(st, 'n1'); ok(r.naam === 'Gemeente X' && r.data.settings.revisie.status === 'vastgesteld' && r.data.settings.revisie.versie === 3, 'Ctrl+Z: oude naam en weer Vastgesteld v3', { naam: r.naam, rev: r.data.settings.revisie });
      // dubbele spaties in de projectnaam (zonder bedrijfsnaam): overal dezelfde schrijfwijze, dus niet steeds concept
      await st.evaluate(async () => { const d = nieuwDeel({ id: 'dn2', name: 'Hal', w: 400, h: 300 }); d.locations = [{ id: 'o1', name: 'K', x: 50, y: 50, rot: 0, lab: 'onder' }];
        const data = leegProjectData('', ''); data.parts = [d]; await Opslag.bewaar({ id: 'n2', schema: 2, naam: 'Gemeente  Dubbel ', adres: '', gemaakt: new Date().toISOString(), data }); });
      await st.reload(); await st.waitForTimeout(300);
      await st.click('.proj[data-id="n2"] [data-a="status"]'); await st.waitForTimeout(150); await st.check('#dlgStatus input[value="vastgesteld"]'); await st.click('#stKnop'); await st.waitForTimeout(300);
      { const e = await open(ctx, basis, 'n2', pfouten); const p1 = await pil(e); await e.evaluate(() => { markDirty(); return Bewaren.nu(); }); await e.close();
        const e2 = await open(ctx, basis, 'n2', pfouten); const p2 = await pil(e2); await e2.close(); await st.reload(); await st.waitForTimeout(300);
        const r2 = await lees(st, 'n2');
        ok(/^Vastgesteld/.test(p1) && /^Vastgesteld/.test(p2) && r2.data.settings.revisie.status === 'vastgesteld' && r2.data.settings.revisie.bedrijf === 'Gemeente Dubbel', 'dubbele spaties in de projectnaam: openen en bewaren blijft Vastgesteld', { p1, p2, rev: r2.data.settings.revisie, b: r2.data.settings.bedrijf }); }
      // met een bedrijfsnaam: de projectnaam staat niet op de bladen, hernoemen verandert niets aan de status
      await st.evaluate(async () => { const r = await Opslag.lees('v5'); r.naam = 'Plan v5 hernoemd'; await Opslag.terugzetten(r); });
      ok((await lees(st, 'v5')).data.settings.revisie.status === 'vastgesteld', 'met een bedrijfsnaam: andere projectnaam laat het plan Vastgesteld');
    }

    console.log('== bewerkt buiten deze versie (bijv. in de vorige versie van de app)');
    { await st.evaluate(() => new Promise(res => { const r = indexedDB.open('spirix-plattegrond', 1); r.onsuccess = () => { const t = r.result.transaction('projecten', 'readwrite'), s = t.objectStore('projecten'), g = s.get('v6');
        g.onsuccess = () => { const x = g.result; x.data.parts[0].symbols.push({ id: 'buiten', t: 'brandblusser', x: 50, y: 50 }); s.put(x); }; t.oncomplete = () => { r.result.close(); res(); }; }; }));
      await st.reload(); await st.waitForTimeout(300);
      const k = await st.evaluate(() => document.querySelector('.proj[data-id="v6"] .pstatus').textContent.replace(/\s+/g, ' ').trim());
      ok(/^Concept versie 4\b/.test(k), 'inhoud buiten de app om veranderd: bij openen Concept versie 4', k);
      const e = await open(ctx, basis, 'v6', pfouten); ok(await pil(e) === 'Concept v4', 'ook in de tekentafel'); await e.close(); }

    console.log('== vastgesteld zonder vingerafdruk (bijv. een met de hand bewerkte reservekopie)');
    { await st.evaluate(async () => { const r = await Opslag.lees('v6'); r.data.settings.revisie = { status: 'vastgesteld', versie: 8, laatste: 8, datum: '2026-01-01' }; r.id = 'hand'; r.naam = 'Handwerk'; delete r.stempel;
        await new Promise(res => { const q = indexedDB.open('spirix-plattegrond', 1); q.onsuccess = () => { const t = q.result.transaction('projecten', 'readwrite'); t.objectStore('projecten').put(r); t.oncomplete = () => { q.result.close(); res(); }; }; }); });
      await st.reload(); await st.waitForTimeout(300);
      const k = await st.evaluate(() => document.querySelector('.proj[data-id="hand"] .pstatus').textContent.replace(/\s+/g, ' ').trim());
      ok(/^Concept versie 9\b/.test(k), 'geen vingerafdruk en niet uit de vorige versie: niet aantoonbaar vastgesteld, dus Concept versie 9', k);
      await st.evaluate(() => Opslag.verwijder('hand')); }

    console.log('== 1. gebouwdeel toevoegen via het startscherm');
    { await st.bringToFront();
      // zelfde weg als "+ Gebouwdeel toevoegen" op het startscherm (start.js gebouwdeelToevoegen): opnieuw lezen, deel erbij, bewaren
      await st.evaluate(async () => { const vers = await Opslag.lees('v1'); vers.data.parts.push(nieuwDeel({ name: 'Nieuw deel', w: 400, h: 300 })); await Opslag.bewaar(vers); });
      await st.reload(); await st.waitForTimeout(300);
      const k = await st.evaluate(() => document.querySelector('.proj[data-id="v1"] .pstatus').textContent.replace(/\s+/g, ' ').trim());
      ok(/^Concept versie 4\b/.test(k), 'kaart na een extra gebouwdeel: Concept versie 4', k);
      const r = await lees(st, 'v1'); ok(r.data.settings.revisie.laatste === 3 && !r.data.settings.revisie.hash, 'bewaard als concept 4 (laatst vastgesteld: 3)', r.data.settings.revisie);
      const e = await open(ctx, basis, 'v1', pfouten); ok(await pil(e) === 'Concept v4', 'tekentafel: Concept v4'); await e.close(); }

    console.log('== 2. onderlegger vervangen (zelfde maat)');
    { const e = await open(ctx, basis, 'v2', pfouten);
      await e.evaluate(() => { sel = []; render(); });
      await e.setInputFiles('#pUnder', rood); await e.waitForTimeout(800);
      ok(await pil(e) === 'Concept v4', 'na een andere onderlegger: Concept v4', await pil(e));
      await e.evaluate(() => Bewaren.nu()); await e.waitForTimeout(200);
      ok((await lees(e, 'v2')).data.settings.revisie.status === 'concept', 'en zo bewaard');
      await e.evaluate(() => document.activeElement.blur()); await e.keyboard.press('Control+z'); await e.waitForTimeout(200);
      ok(await pil(e) === 'Vastgesteld v3', 'Ctrl+Z: oude onderlegger terug, weer Vastgesteld v3', await e.evaluate(() => [document.getElementById('statusKnop').textContent, undoStack.length, document.activeElement.id]));
      await e.close(); }

    console.log('== 3. overnemen uit een bestand');
    { const e = await open(ctx, basis, 'v3', pfouten);
      const lijst = await e.evaluate(() => { const ex = JSON.parse(exportText()); ex.parts[0].legendExtra = ['atex']; delete ex.settings; readImport(JSON.stringify(ex)); const L = document.getElementById('imList').textContent; document.getElementById('imApply').click(); return L; });
      await e.waitForTimeout(200);
      ok(await pil(e) === 'Concept v4', 'alleen een legenda-aanvulling overgenomen: Concept v4', { lijst, pil: await pil(e) });
      await e.evaluate(() => document.activeElement.blur()); await e.keyboard.press('Control+z'); await e.waitForTimeout(200);
      ok(await pil(e) === 'Vastgesteld v3', 'Ctrl+Z: weer Vastgesteld v3', await e.evaluate(() => [document.getElementById('statusKnop').textContent, undoStack.length, document.activeElement.id]));
      // een bestand met een (oudere) status: die wordt nooit overgenomen
      const r = await e.evaluate(() => { const ex = JSON.parse(exportText()); ex.settings.revisie = { status: 'vastgesteld', versie: 1, laatste: 1, datum: '2020-01-01' }; readImport(JSON.stringify(ex));
        return { apply: !document.getElementById('imApply').hidden, tekst: document.getElementById('imIntro').textContent }; });
      ok(!r.apply && /niets over te nemen/.test(r.tekst), 'alleen een andere status in het bestand: niets over te nemen', r);
      await e.evaluate(() => document.getElementById('dlgImport').close());
      await e.evaluate(() => { const ex = JSON.parse(exportText()); ex.settings.revisie = { status: 'vastgesteld', versie: 1, laatste: 1, datum: '2020-01-01' }; ex.settings.address = 'ANDER ADRES'; readImport(JSON.stringify(ex)); document.getElementById('imApply').click(); });
      await e.waitForTimeout(200);
      const s = await e.evaluate(() => DATA.settings.revisie);
      ok(await pil(e) === 'Concept v4' && s.laatste === 3 && s.datum === undefined, 'teksten met een oude status overgenomen: status niet overgenomen; andere teksten = Concept v4', s);
      await e.close(); }

    console.log('== 4. twee tabbladen: "Mijn versie bewaren"');
    { const e = await open(ctx, basis, 'v4', pfouten);
      // eerst zelf concept maken, dan in het andere tabblad (startscherm) opnieuw vaststellen
      await e.evaluate(() => { pushUndo(); P().symbols.push({ id: 'NIET-GOEDGEKEURD', t: 'brandblusser', x: 300, y: 200 }); markDirty(); render(); });
      await e.waitForTimeout(100);
      ok(await pil(e) === 'Concept v4', 'tekentafel: eigen wijziging, Concept v4');
      await st.bringToFront();
      await st.evaluate(async () => { const r = await Opslag.lees('v4'); Revisie.kies(r.data, { vast: true, datum: '2026-12-02', versie: 5, door: 'Directie' }); await Opslag.bewaar(r);
        new BroadcastChannel('spirix-plattegrond').postMessage({ id: 'v4', stempel: Opslag.stempel(r) }); });
      await e.bringToFront(); await e.waitForTimeout(800);
      const knop = await e.$('#dlgBewaren[open] button:has-text("Mijn versie bewaren")');
      ok(!!knop, 'tekentafel vraagt welke versie');
      if (shots) await e.screenshot({ path: path.join(shots, 'vast-twee-tabbladen-vraag.png') });
      if (knop) await knop.click(); await e.waitForTimeout(800);
      const r = await lees(e, 'v4');
      ok(r.data.parts[0].symbols.some(y => y.id === 'NIET-GOEDGEKEURD') && r.data.settings.revisie.status === 'concept' && r.data.settings.revisie.versie === 6 && r.data.settings.revisie.laatste === 5,
        'mijn (niet vastgestelde) tekening bewaard als Concept v6: de vaststelling v5 hoort bij de andere inhoud', r.data.settings.revisie);
      ok(await pil(e) === 'Concept v6', 'tekentafel toont Concept v6', await pil(e));
      await e.close(); }

    console.log('== 5. laatste versie gaat nooit omlaag');
    { const e = await open(ctx, basis, 'v5', pfouten);
      await e.click('#statusKnop'); await e.check('#dlgStatusEd input[value=vastgesteld]'); await e.fill('#seVersie', '7'); await e.fill('#seDatum', '2026-12-01'); await e.click('#seKnop'); await e.waitForTimeout(200);
      ok(await pil(e) === 'Vastgesteld v7', 'vastgesteld als versie 7');
      await e.evaluate(() => Bewaren.nu());
      await e.keyboard.press('Control+z'); await e.waitForTimeout(200);
      const s = await e.evaluate(() => DATA.settings.revisie);
      ok(s.laatste === 7 && s.status === 'concept' && s.versie === 8, 'Ctrl+Z: laatste blijft 7 (concept versie 8)', s);
      await e.click('#statusKnop'); await e.check('#dlgStatusEd input[value=vastgesteld]'); await e.fill('#seVersie', '4'); await e.click('#seKnop'); await e.waitForTimeout(150);
      ok(await e.evaluate(() => document.getElementById('dlgStatusEd').open && /versie 8 of hoger/.test(document.getElementById('seVersie').validationMessage)), 'versie 4 vaststellen: geweigerd ("versie 8 of hoger")');
      await e.click('#dlgStatusEd .dlg-b [data-x]');
      await e.evaluate(() => Bewaren.nu()); ok((await lees(e, 'v5')).data.settings.revisie.laatste === 7, 'bewaard met laatste 7');
      await e.close();
      // startscherm: vaststellen v9, ongedaan maken met de knop in de melding
      await st.bringToFront(); await st.reload(); await st.waitForTimeout(300);
      await st.click('.proj[data-id="v5"] [data-a="status"]'); await st.waitForTimeout(100);
      await st.check('#dlgStatus input[value="vastgesteld"]'); await st.fill('#stVersie', '9'); await st.click('#stKnop'); await st.waitForTimeout(300);
      await st.click('#tTerug'); await st.waitForTimeout(300);
      const r = await lees(st, 'v5');
      ok(r.data.settings.revisie.laatste === 9 && r.data.settings.revisie.status === 'concept' && r.data.settings.revisie.versie === 10, 'startscherm, ongedaan maken na vaststellen v9: laatste blijft 9 (concept 10)', r.data.settings.revisie);
      ok(/is nu Concept · versie 10/.test(await st.evaluate(() => document.getElementById('startToast').textContent)), 'melding zegt "is nu Concept · versie 10"'); }

    ok(pfouten.length === 0, 'geen fouten in de pagina', pfouten);
    await ctx.close();
  } finally { await br.close(); srv.stop(); fs.rmSync(tmp, { recursive: true, force: true }); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
