#!/usr/bin/env node
/* Spirix Plattegrond · test voor het startscherm met veel klanten (150 projecten, 40 klanten, elk met een onderlegger).
   Maatstaf: lijsten zoals Linear en Notion. Snel openen, zoeken, sorteren (ook op status), groeperen per klant met kopjes
   die je dichtklapt (blijft bewaard), en alles met het toetsenbord.
   Gebruik:  node tests/klanten.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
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

const KLANTEN = 40, PROJECTEN = 150;
async function zaai(ctx, basis){
  const pg = await ctx.newPage();
  await pg.goto(basis + '/index.html');
  await pg.evaluate(([K, N]) => new Promise(res => {
    const namen = ['Bakkerij', 'Garage', 'Zorgcentrum', 'Smederij', 'Kapsalon', 'Logistiek', 'Café', 'Aannemer'], plaatsen = ['Sneek', 'Joure', 'Leeuwarden', 'Harlingen', 'Drachten'];
    const beeld = i => { const c = document.createElement('canvas'); c.width = 1200; c.height = 800; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1200, 800);
      for (let j = 0; j < 60; j++){ x.strokeStyle = `hsl(${(i * 37 + j * 11) % 360},40%,40%)`; x.lineWidth = 3; x.strokeRect((j * 97 + i * 13) % 1100, (j * 53 + i * 7) % 700, 80 + j % 90, 60 + j % 70); }
      x.font = 'bold 120px sans-serif'; x.fillStyle = '#333'; x.fillText('P' + i, 450, 450); return c.toDataURL('image/jpeg', 0.85); };
    const recs = [];
    for (let i = 0; i < N; i++){
      const k = i % K, klant = `${namen[k % namen.length]} ${['De Vries', 'Bouma', 'Postma', 'Visser', 'Smit'][k % 5]} ${k + 1}`;
      const d = new Date(Date.UTC(2026, 10, 1, 9, 0) + i * 3600e3).toISOString();
      const data = leegProjectData(`${klant} – vestiging ${Math.floor(i / K) + 1}`, `Straat ${i}, ${plaatsen[i % 5]}`); data.settings.bedrijf = klant;
      data.parts = [nieuwDeel({ id: 'd' + i, name: 'Begane grond', underlay: beeld(i), locations: [{ id: 'o1', name: 'Hal', x: 10, y: 10 }] })];
      if (i === 0) data.settings.bedrijf = '  bakkerij  de VRIES 1 ';   // andere schrijfwijze: hoort bij dezelfde klant
      if (i === 83 || i === 123) data.settings.bedrijf = data.settings.bedrijf.toLowerCase();   // 2 tegen 2: de schrijfwijze met hoofdletters wint
      if (i === 1 || i === 2) data.settings.bedrijf = '';            // geen bedrijfsnaam: "Zonder klant"
      if (i % 2){ data.settings.revisie = { status: 'vastgesteld', datum: '2026-11-15', versie: 2 }; data.settings.vastgesteld = 'QHSE'; data.settings.revisie.hash = Revisie.hash(data); }
      recs.push({ id: 'p' + i, naam: data.settings.bedrijf + ' – vestiging ' + (Math.floor(i / K) + 1), adres: `Straat ${i}, ${plaatsen[i % 5]}`, gemaakt: d, gewijzigd: d, stempel: 's' + i, schema: 2, data });
    }
    const r = indexedDB.open('spirix-plattegrond', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('projecten', { keyPath: 'id' });
    r.onsuccess = () => { const t = r.result.transaction('projecten', 'readwrite'), s = t.objectStore('projecten'); s.clear(); recs.forEach(x => s.put(x)); t.oncomplete = () => { r.result.close(); res(); }; };
  }), [KLANTEN, PROJECTEN]);
  await pg.evaluate(() => { localStorage.removeItem('opg-start-groep'); localStorage.removeItem('opg-start-dicht'); localStorage.removeItem('opg-start-sorteer'); });
  await pg.close();
}
const focusOp = pg => pg.evaluate(() => { const a = document.activeElement; return !a ? '' : a.classList.contains('proj') ? 'kaart:' + a.dataset.id : a.classList.contains('gknop') ? 'kop:' + a.querySelector('.gnaam').textContent : a.id || a.tagName; });
const wacht = (pg, ms = 120) => pg.waitForTimeout(ms);

async function scenario(br, basis, W, H, shots, eerste){
  const ctx = await br.newContext({ viewport: { width: W, height: H } });
  const pagefouten = [];
  if (eerste) { console.log('  (150 projecten met onderlegger aanmaken)'); }
  await zaai(ctx, basis);
  const pg = await ctx.newPage(); pg.on('pageerror', e => pagefouten.push(String(e)));
  const shot = async naam => { if (shots) await pg.screenshot({ path: path.join(shots, `klanten-${naam}-${W}x${H}.png`) }); };
  console.log(`== ${W}x${H}: startscherm met ${PROJECTEN} projecten van ${KLANTEN} klanten`);
  const t0 = Date.now();
  await pg.goto(basis + '/index.html');
  await pg.waitForFunction(n => document.querySelectorAll('#lijst .proj').length === n, PROJECTEN);
  const ms = Date.now() - t0;
  ok(ms < 3000, `${PROJECTEN} projecten in beeld binnen 3 s (${ms} ms)`, ms);
  const geladen = () => pg.evaluate(() => [...document.querySelectorAll('#lijst img[data-beeld]')].filter(i => i.getAttribute('src')).length);
  await wacht(pg, 300); let g = await geladen(); ok(g > 0 && g < 40, 'voorbeelden worden pas geladen als ze (bijna) in beeld komen', g);
  ok(await pg.textContent('#aantal') === String(PROJECTEN), 'aantal: 150');

  // groeperen per klant
  await pg.selectOption('#groep', 'klant'); await wacht(pg);
  let o = await pg.evaluate(() => ({ kop: [...document.querySelectorAll('#lijst .groep')].map(g => g.querySelector('.gnaam').textContent), aantal: document.getElementById('aantal').textContent,
    eerste: document.querySelector('#lijst .groep .gaantal').textContent, concept: (document.querySelector('#lijst .groep .gconcept') || {}).textContent }));
  ok(o.kop.length === KLANTEN + 1 && o.aantal === `${PROJECTEN} · ${KLANTEN} klanten`, 'per klant: 40 klanten plus "Zonder klant", en "150 · 40 klanten"', o.aantal);
  ok(/ 30$/.test(o.kop[0]) && /^\d+ projecten$/.test(o.eerste), 'laatst gewijzigd: de klant met het laatst gewijzigde project bovenaan, met het aantal projecten', o);
  ok(await pg.evaluate(() => { const l = [...document.querySelectorAll('#lijst > *')], n = t => t.replace(/\s+/g, ' ').trim().toLowerCase(); let k = null; return l.every(e => { if (e.classList.contains('groep')){ k = e.querySelector('.gnaam').textContent; return true; } return k === 'Zonder klant' || n(e.querySelector('.pnaam').textContent).startsWith(n(k)); }); }), 'elk project staat onder zijn eigen klant');

  o = await pg.evaluate(() => { const g = [...document.querySelectorAll('#lijst .groep')], z = g.find(x => x.querySelector('.gnaam').textContent === 'Zonder klant'), b = g.filter(x => /bakkerij de vries 1$/i.test(x.querySelector('.gnaam').textContent));
    const leden = k => { const n = []; let e = k.nextElementSibling; while (e && !e.classList.contains('groep')){ n.push(e.dataset.id); e = e.nextElementSibling; } return n; };
    return { laatst: g[g.length - 1] === z, zonder: z && leden(z).sort(), bakker: b.map(x => x.querySelector('.gnaam').textContent), bleden: b[0] && leden(b[0]).length }; });
  ok(o.laatst && JSON.stringify(o.zonder) === '["p1","p2"]', 'zonder bedrijfsnaam: samen in "Zonder klant" (onderaan), niet onder de projectnaam', o);
  ok(o.bakker.length === 1 && o.bakker[0] === 'Bakkerij De Vries 1' && o.bleden === 4, 'andere hoofdletters en spaties: dezelfde klant, kopje in de meest gebruikte schrijfwijze', o);
  o = await pg.evaluate(() => [...document.querySelectorAll('#lijst .groep .gnaam')].map(e => e.textContent).filter(t => /smederij visser 4$/i.test(t)));
  ok(o.length === 1 && o[0] === 'Smederij Visser 4', 'evenveel van twee schrijfwijzen: die met hoofdletters', o);
  await pg.selectOption('#sorteer', 'naam'); await wacht(pg);
  o = await pg.evaluate(() => [...document.querySelectorAll('#lijst .groep .gnaam')].map(e => e.textContent));
  ok(o[o.length - 1] === 'Zonder klant', 'A–Z: "Zonder klant" blijft onderaan'); o = o.filter(x => x !== 'Zonder klant');
  const abc = o.slice().sort((a, b) => a.localeCompare(b, 'nl', { numeric: true, sensitivity: 'base' }));
  ok(JSON.stringify(o) === JSON.stringify(abc), 'sorteren op naam: klanten A–Z (Aannemer Bouma 8 vóór Aannemer Bouma 16)', o.slice(0, 4));
  await shot('per-klant');

  // dichtklappen: klik, pijltje links/rechts op het kopje, blijft na herladen
  const kop1 = o[0];
  await pg.click('#lijst .groep:first-child .gknop'); await wacht(pg, 60);
  o = await pg.evaluate(() => { const g = document.querySelector('#lijst .groep'), n = []; let e = g.nextElementSibling; while (e && !e.classList.contains('groep')){ n.push(e.hidden); e = e.nextElementSibling; } return { exp: g.querySelector('.gknop').getAttribute('aria-expanded'), n }; });
  ok(o.exp === 'false' && o.n.length > 0 && o.n.every(Boolean), 'klik op een kopje: klapt dicht (projecten verborgen)', o);
  ok(await focusOp(pg) === 'kop:' + kop1, 'focus blijft op het kopje');
  await pg.keyboard.press('ArrowRight'); await wacht(pg, 60);
  ok(await pg.getAttribute('#lijst .groep:first-child .gknop', 'aria-expanded') === 'true', 'pijltje rechts op het kopje: open');
  await pg.keyboard.press('ArrowDown'); o = await focusOp(pg);
  ok(/^kaart:/.test(o) && await pg.evaluate(() => document.activeElement.previousElementSibling.classList.contains('groep')), 'pijltje omlaag vanaf het kopje: eerste project van die klant', o);
  await pg.keyboard.press('ArrowUp'); ok(await focusOp(pg) === 'kop:' + kop1, 'pijltje omhoog: terug naar het kopje');
  await pg.keyboard.press('ArrowLeft'); await wacht(pg, 60);
  await pg.keyboard.press('ArrowDown'); o = await focusOp(pg);
  ok(/^kop:/.test(o) && o !== 'kop:' + kop1, 'dichtgeklapt: pijltje omlaag gaat naar de volgende klant', o);
  await pg.reload(); await pg.waitForFunction(n => document.querySelectorAll('#lijst .proj').length === n, PROJECTEN); await wacht(pg);
  o = await pg.evaluate(() => ({ groep: document.getElementById('groep').value, exp: document.querySelector('#lijst .groep .gknop').getAttribute('aria-expanded') }));
  ok(o.groep === 'klant' && o.exp === 'false', 'na herladen: nog per klant, en dichtgeklapt blijft dicht', o);

  // zoeken: ook in dichtgeklapte klanten, kopjes zonder treffer verdwijnen, pijltje omlaag naar de eerste treffer
  await pg.keyboard.press('/'); ok(await focusOp(pg) === 'zoek', '/ gaat naar het zoekveld');
  const term = kop1.split(' ')[1], re = new RegExp(term); await pg.keyboard.type(term.toLowerCase()); await wacht(pg);
  o = await pg.evaluate(() => ({ kop: [...document.querySelectorAll('#lijst .groep')].filter(g => !g.hidden).map(g => g.textContent), zicht: [...document.querySelectorAll('#lijst .proj')].filter(k => !k.hidden).map(k => k.querySelector('.pnaam').textContent), aantal: document.getElementById('aantal').textContent }));
  ok(o.zicht.length > 0 && o.zicht.every(n => re.test(n)) && o.kop.length === 8 && o.kop.every(k => re.test(k)) && o.kop.some(k => / van \d+ project/.test(k)), 'zoeken: alleen klanten met een treffer, met "x van y"', o);
  ok(o.zicht.some(n => n.startsWith(kop1)), 'zoeken vindt ook projecten in een dichtgeklapte klant', kop1);
  await pg.keyboard.press('ArrowDown'); o = await focusOp(pg);
  ok(/^kaart:/.test(o), 'pijltje omlaag in het zoekveld: naar de eerste treffer', o);
  await pg.keyboard.press('Enter'); await pg.waitForURL(/bewerken\.html\?p=/); ok(/bewerken\.html\?p=p\d+/.test(pg.url()), 'Enter opent het project');
  await pg.goBack(); await pg.waitForFunction(n => document.querySelectorAll('#lijst .proj').length === n, PROJECTEN);
  await pg.evaluate(() => { const z = document.getElementById('zoek'); z.value = ''; z.dispatchEvent(new Event('input')); });

  // Home / End, PageDown; sorteren op status
  await pg.selectOption('#groep', 'geen'); await wacht(pg);
  await pg.focus('#lijst .proj:nth-child(3)'); await pg.keyboard.press('End');
  ok(await pg.evaluate(() => document.activeElement === [...document.querySelectorAll('#lijst .proj')].filter(k => !k.hidden).pop()), 'End: laatste project (en in beeld)');
  await pg.keyboard.press('PageUp'); o = await pg.evaluate(() => { const r = document.activeElement.getBoundingClientRect(); return r.top >= -2 && r.bottom <= innerHeight + 2; });
  ok(o, 'PageUp: een scherm terug, het gekozen project in beeld');
  await pg.keyboard.press('Home');
  ok(await pg.evaluate(() => document.activeElement === document.querySelector('#lijst .proj:not([hidden])')), 'Home: eerste project');
  await pg.selectOption('#sorteer', 'status'); await wacht(pg);
  o = await pg.evaluate(() => [...document.querySelectorAll('#lijst .proj')].map(k => /Concept/.test(k.querySelector('.pstatus').textContent) ? 'c' : 'v').join(''));
  ok(o === 'c'.repeat(75) + 'v'.repeat(75), 'sorteren op status: concept eerst', o.slice(0, 80));
  g = await geladen(); await pg.evaluate(() => document.querySelector('#lijst .proj:last-child').scrollIntoView()); await wacht(pg, 300);
  ok(await pg.evaluate(() => !!document.querySelector('#lijst .proj:last-child img').getAttribute('src')), 'na scrollen naar onderen: ook daar het voorbeeld');

  // smal scherm, per klant
  await pg.selectOption('#groep', 'klant'); await pg.selectOption('#sorteer', 'recent');
  for (const [w, h] of [[390, 844]]){
    await pg.setViewportSize({ width: w, height: h }); await wacht(pg, 200); await pg.evaluate(() => scrollTo(0, document.getElementById('lijstKop').offsetTop - 10));
    o = await pg.evaluate(() => ({ sw: document.documentElement.scrollWidth, uit: [...document.querySelectorAll('#lijst .groep *, .lijstkop *')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).length }));
    ok(o.sw <= w && o.uit === 0, `per klant op ${w}px: geen horizontale scroll`, o);
    if (shots) await pg.screenshot({ path: path.join(shots, `klanten-per-klant-${w}x${h}.png`) });
  }
  ok(pagefouten.length === 0, 'geen fouten in de pagina', pagefouten);
  await ctx.close();
}

(async () => {
  const srv = await startServer();
  const shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch();
  try {
    await scenario(br, srv.basis, 1440, 900, shots, true);
    await scenario(br, srv.basis, 1024, 768, shots);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
