#!/usr/bin/env node
/* Spirix Plattegrond · test voor "Vluchtroute voorstellen": kortste route om de muren heen, door deuren, als voorstel.
   Gebruik:  node tests/routevoorstel.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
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
    // 20 x 10 m (1 px = 1 cm): twee ruimtes, een deur in de tussenmuur (onder), een raam in de tussenmuur (boven), de nooduitgang rechts boven
    const d = nieuwDeel({ id: 'dr', name: 'Hal', w: 2000, h: 1000, ulAlpha: false, rev: '01-12-2026' }); d.scale = 0.01;
    d.walls = { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 1900, y: 100 }, { id: 'c', x: 1900, y: 900 }, { id: 'd', x: 100, y: 900 }, { id: 'e', x: 1000, y: 100 }, { id: 'f', x: 1000, y: 900 }],
      segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }, { id: 's5', a: 'e', b: 'f', t: 12 }] };
    d.openings = [{ id: 'op1', seg: 's5', t: 'deur', pos: 0.75, w: 90 }, { id: 'op2', seg: 's5', t: 'raam', pos: 0.25, w: 120 }, { id: 'op3', seg: 's2', t: 'deur', pos: 0.25, w: 100 }];
    d.symbols = [{ id: 'x1', t: 'nooduitgang', x: 1880, y: 300, dir: 0 }, { id: 'b1', t: 'brandblusser', x: 300, y: 150 }, { id: 'm1', t: 'brandmelder', x: 350, y: 150 }, { id: 'v1', t: 'verzamelplaats', x: 1960, y: 960 }];
    d.locations = [{ id: 'o1', name: 'Kantine', x: 400, y: 300, rot: 0, lab: 'onder' }];
    const z = nieuwDeel({ id: 'dz', name: 'Loods', w: 1000, h: 600, ulAlpha: false, rev: '01-12-2026' }); z.scale = 0.01;
    z.symbols = [{ id: 'x2', t: 'nooduitgang', x: 950, y: 300, dir: 0 }]; z.locations = [{ id: 'o2', name: 'Loods', x: 200, y: 300, rot: 0, lab: 'onder' }];
    const a = leegProjectData('Route BV', 'Weg 1'); a.parts = [d, z];
    await Opslag.bewaar({ id: 'route', schema: 2, naam: 'Route BV', adres: '', gemaakt: new Date().toISOString(), data: a });
  });
  await pg.close();
}

(async () => {
  const srv = await startServer(), shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch(), pfout = [];
  try {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    await zaai(ctx, srv.basis);
    const e = await ctx.newPage(); e.on('pageerror', x => pfout.push(String(x)));
    await e.goto(srv.basis + '/bewerken.html?p=route');
    await e.waitForFunction(() => typeof ROUTEVOORSTEL !== 'undefined' && !document.getElementById('laden'));
    await e.evaluate(() => { if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });

    console.log('== de berekening');
    const r = await e.evaluate(() => { const p = DATA.parts[0], r = ROUTEVOORSTEL.bereken(p, p.locations[0]); return { pts: r.pts, m: r.m, naar: r.naar && r.naar.id, fout: r.fout }; });
    ok(!r.fout && r.naar === 'x1', 'route gevonden naar de nooduitgang', r);
    const recht = Math.hypot(r.pts.at(-1)[0] - 400, r.pts.at(-1)[1] - 300) * 0.01;
    ok(r.m > recht + 1 && r.m < recht + 4, `lengte ${r.m && r.m.toFixed(1)} m: om de tussenmuur heen via de deur (recht zou ${recht.toFixed(1)} m zijn)`, { m: r.m, recht });
    // waar de route de tussenmuur (x = 1000) kruist: alleen in de deur (y 655–745), niet door het raam (y 240–360)
    const kruis = []; for (let i = 1; i < r.pts.length; i++){ const [a, b] = [r.pts[i - 1], r.pts[i]]; if ((a[0] - 1000) * (b[0] - 1000) <= 0 && a[0] !== b[0]){ const t = (1000 - a[0]) / (b[0] - a[0]); kruis.push(a[1] + t * (b[1] - a[1])); } }
    ok(kruis.length === 1 && kruis[0] > 655 && kruis[0] < 745, 'door de deur in de tussenmuur, niet door het raam', kruis);
    ok(r.pts[0][0] === 400 && r.pts[0][1] === 300, 'begint bij "U bevindt zich hier"', r.pts[0]);
    const eind = r.pts.at(-1); ok(Math.hypot(eind[0] - 1880, eind[1] - 300) <= 120, 'eindigt bij de nooduitgang (binnen 1,2 m)', eind);
    // nergens door een muur: elk stukje van de route ligt buiten de muren (op de deuropeningen na)
    const door = await e.evaluate(pts => { const p = DATA.parts[0], N = nmap(p.walls); let slecht = 0;
      for (let i = 1; i < pts.length; i++) for (let s = 0; s <= 50; s++){ const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * s / 50, y = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * s / 50;
        for (const g of p.walls.segs){ const A = N.get(g.a), B = N.get(g.b), L = Math.hypot(B.x - A.x, B.y - A.y), u = [(B.x - A.x) / L, (B.y - A.y) / L], l = (x - A.x) * u[0] + (y - A.y) * u[1], dw = Math.abs(-(x - A.x) * u[1] + (y - A.y) * u[0]);
          if (l < 0 || l > L || dw > g.t / 2) continue;
          if ((p.openings || []).some(o => o.seg === g.id && o.t !== 'raam' && Math.abs(l - o.pos * L) <= o.w / 2)) continue; slecht++; } }
      return slecht; }, r.pts);
    ok(door === 0, 'de route gaat nergens door een muur', door);
    ok(r.pts.length <= 6, 'rechtgetrokken: weinig knikpunten', r.pts.length);
    // een muur zonder deur: geen doorgang
    const dicht = await e.evaluate(() => { const p = JSON.parse(JSON.stringify(DATA.parts[0])); p.openings = p.openings.filter(o => o.id !== 'op1'); return ROUTEVOORSTEL.bereken(p, p.locations[0]).fout; });
    ok(/geen doorgang/.test(dicht || ''), 'tussenmuur zonder deur: "geen doorgang naar een nooduitgang"', dicht);
    const t0 = await e.evaluate(() => { const t = performance.now(); ROUTEVOORSTEL.bereken(DATA.parts[0], DATA.parts[0].locations[0]); return performance.now() - t; });
    ok(t0 < 500, `snel genoeg (${Math.round(t0)} ms)`, t0);

    console.log('== als voorstel op de kaart');
    await e.evaluate(() => { cur = 0; sel = ['o1']; renderTabs(); render(); }); await e.waitForTimeout(100);
    await e.click('#rvKnop'); await e.waitForTimeout(250);
    let st = await e.evaluate(() => ({ balk: (document.getElementById('rvBalk') || {}).innerText || '', laag: !!document.querySelector('#cv #rvLaag'), routes: P().routes.length }));
    ok(/Voorgestelde vluchtroute/.test(st.balk) && /\d+ m naar Nooduitgang/.test(st.balk) && st.laag && st.routes === 0, 'gestreept voorstel met lengte, nog niet in het plan', st);
    if (shots) await e.screenshot({ path: path.join(shots, 'routevoorstel-1440x900.png') });
    await e.keyboard.press('Escape'); await e.waitForTimeout(100);
    ok(await e.evaluate(() => !document.getElementById('rvBalk') && !document.querySelector('#cv #rvLaag') && P().routes.length === 0), 'Esc: voorstel weg, plan onveranderd');
    await e.click('#rvKnop'); await e.waitForTimeout(250);
    await e.click('#rvBalk [data-rv=ja]'); await e.waitForTimeout(200);
    st = await e.evaluate(() => ({ routes: P().routes.length, sel: sel.slice(), balk: !!document.getElementById('rvBalk'), pc: (openPrint('part'), PLANCHECK.punten().filter(x => /vluchtroute/.test(x.tekst)).map(x => x.tekst)) }));
    await e.evaluate(() => closePrint());
    ok(st.routes === 1 && !st.balk && st.pc.length === 0, 'Overnemen: route in het plan, plancheck tevreden over de vluchtroute', st);
    await e.evaluate(() => document.activeElement.blur()); await e.keyboard.press('Control+z'); await e.waitForTimeout(150);
    ok(await e.evaluate(() => P().routes.length === 0), 'Ctrl+Z haalt de overgenomen route weg');

    console.log('== vanuit de plancheck, en zonder muren');
    await e.evaluate(() => openPrint('all')); await e.waitForTimeout(200);
    await e.evaluate(() => { PLANCHECK.venster(false); }); await e.waitForTimeout(150);
    const knoppen = await e.evaluate(() => [...document.querySelectorAll('#dlgPlancheck [data-pcr]')].map(b => b.closest('li').querySelector('b').textContent));
    ok(knoppen.some(t => /Hal: geen vluchtroute/.test(t)) && knoppen.some(t => /Loods: geen vluchtroute/.test(t)), '"Route voorstellen" bij "geen vluchtroute getekend"', knoppen);
    await e.click('#dlgPlancheck li:has-text("Hal: geen vluchtroute") [data-pcr]'); await e.waitForTimeout(300);
    ok(await e.evaluate(() => document.getElementById('printView').hidden && !!document.getElementById('rvBalk') && P().name === 'Hal'), 'klik: terug naar de tekentafel met het voorstel');
    await e.evaluate(() => ROUTEVOORSTEL.annuleren());
    await e.evaluate(() => ROUTEVOORSTEL.toon('o2')); await e.waitForTimeout(200);
    const h = await e.evaluate(() => ({ hint: document.getElementById('hint').innerText, balk: !!document.getElementById('rvBalk'), naam: P().name }));
    ok(/geen muren getekend/.test(h.hint) && /⚠/.test(h.hint) && !h.balk && h.naam === 'Loods', 'zonder muren: uitleg (⚠), geen voorstel', h);
    console.log('== randgevallen: ruimte naast de uitgang, dunne muren op een groot gebouwdeel');
    const kruist = (p, pts) => { const N = nmap(p.walls), X = (a, b, c, d) => { const o = (p, q, r) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; }; let n = 0;
      for (const s of p.walls.segs){ const A = N.get(s.a), B = N.get(s.b), L = Math.hypot(B.x - A.x, B.y - A.y), u = [(B.x - A.x) / L, (B.y - A.y) / L];
        const g = (p.openings || []).filter(o => o.seg === s.id && o.t !== 'raam').map(o => [o.pos * L - o.w / 2, o.pos * L + o.w / 2]).sort((a, b) => a[0] - b[0]); let t = 0; const st = [];
        for (const [g0, g1] of g){ if (g0 > t) st.push([t, g0]); t = Math.max(t, g1); } if (t < L) st.push([t, L]);
        for (const [t0, t1] of st) for (let i = 1; i < pts.length; i++) if (X(pts[i - 1], pts[i], [A.x + u[0] * t0, A.y + u[1] * t0], [A.x + u[0] * t1, A.y + u[1] * t1])) n++; } return n; };
    const rand = await e.evaluate(src => { const kruist = (0, eval)('(' + src + ')'), out = {};
      const doos = (W, H) => ({ nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: W - 100, y: 100 }, { id: 'c', x: W - 100, y: H - 100 }, { id: 'd', x: 100, y: H - 100 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] });
      const muur = (p, id, a, b, t) => { p.walls.nodes.push({ id: id + 'a', x: a[0], y: a[1] }, { id: id + 'b', x: b[0], y: b[1] }); p.walls.segs.push({ id, a: id + 'a', b: id + 'b', t }); };
      // de nooduitgang zit in de ruimte erboven; vanaf de ophanglocatie eronder moet de route via de deur van die ruimte (links)
      const n = { w: 2000, h: 1000, scale: 0.01, walls: doos(2000, 1000), openings: [{ id: 'ex', seg: 's2', t: 'deur', pos: 0.25, w: 100 }], symbols: [{ id: 'x', t: 'nooduitgang', x: 1900, y: 300 }] };
      muur(n, 'w1', [1000, 380], [1900, 380], 12); n.openings.push({ id: 'dd', seg: 'w1', t: 'deur', pos: 0.1, w: 90 }); muur(n, 'w2', [1000, 100], [1000, 380], 12);
      const rn = ROUTEVOORSTEL.bereken(n, { x: 1800, y: 800 }); out.naast = { eind: rn.pts.at(-1), door: kruist(n, rn.pts), eindOnder: rn.pts.at(-1)[1] < 380, viaDeur: rn.pts.some(q => q[0] < 1200) };
      // 200 x 100 m, 5 cm per px, twee muren van 10 cm met een deur onderaan
      for (const [naam, W, t, xs] of [['groot', 4000, 2, [2013.4, 2513.4]], ['zeergroot', 8000, 4, [4013.3, 5013.3]]]){
        const g = { w: W, h: 2000, scale: 0.05, walls: doos(W, 2000), openings: [], symbols: [{ id: 'x', t: 'nooduitgang', x: W - 100, y: 300 }] };
        xs.forEach((x, k) => { muur(g, 'w' + k, [x, 100], [x, 1900], t); g.openings.push({ id: 'd' + k, seg: 'w' + k, t: 'deur', pos: 0.95, w: 20 }); });
        const t0 = performance.now(), r = ROUTEVOORSTEL.bereken(g, { x: 400, y: 300 }); out[naam] = { door: r.pts ? kruist(g, r.pts) : -1, ms: Math.round(performance.now() - t0), fout: r.fout }; }
      return out; }, kruist.toString());
    ok(rand.naast.door === 0 && rand.naast.eindOnder && rand.naast.viaDeur, 'uitgang in de ruimte ernaast: route via de deur van die ruimte, eindigt aan de kant van de uitgang', rand.naast);
    ok(rand.groot.door === 0 && rand.zeergroot.door === 0 && !rand.groot.fout && !rand.zeergroot.fout, 'groot gebouwdeel met muren van 10–20 cm: nergens door een muur', rand);
    ok(rand.groot.ms < 2000 && rand.zeergroot.ms < 2000, `snel genoeg op een groot gebouwdeel (${rand.groot.ms} / ${rand.zeergroot.ms} ms)`, rand);

    console.log('== in Bekijken');
    await e.evaluate(() => { setViewMode(true); cur = 0; renderTabs(); ROUTEVOORSTEL.toon('o1'); }); await e.waitForTimeout(250);
    const vm = await e.evaluate(() => ({ ja: !!document.querySelector('#rvBalk [data-rv=ja]'), bewerk: !!document.querySelector('#rvBalk [data-rv=bewerk]'), tekst: document.getElementById('rvBalk').innerText }));
    ok(!vm.ja && vm.bewerk && /overnemen kan in Bewerken/.test(vm.tekst), 'Bekijken: geen Overnemen, wel "Naar Bewerken"', vm);
    await e.evaluate(() => ROUTEVOORSTEL.overnemen()); await e.waitForTimeout(100);
    ok(await e.evaluate(() => P().routes.length === 0), 'Bekijken: overnemen verandert niets aan het plan');
    await e.click('#rvBalk [data-rv=bewerk]'); await e.waitForTimeout(250);
    ok(await e.evaluate(() => !VIEWMODE && !!document.querySelector('#rvBalk [data-rv=ja]')), '"Naar Bewerken": daarna kan Overnemen');
    await e.evaluate(() => ROUTEVOORSTEL.annuleren());
    ok(pfout.length === 0, 'geen fouten in de pagina', pfout);
    await e.close();
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
