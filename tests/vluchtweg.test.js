#!/usr/bin/env node
/* Spirix Plattegrond · test voor de vluchtroute in de plancheck: een route door een muur, en de loopafstand langs de routes tot de uitgang.
   Gebruik:  node tests/vluchtweg.test.js     (BASIS=http://127.0.0.1:9932 en SHOTS=/pad/naar/map kan ook) */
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
    d.routes = [{ id: 'r1', pts: [[400, 300], [400, 700]] }, { id: 'r2', pts: [[200, 700], [1880, 700], [1880, 320]] }];
    const a = leegProjectData('Route BV', 'Weg 1'); a.parts = [d, z];
    await Opslag.bewaar({ id: 'route', schema: 2, naam: 'Route BV', adres: '', gemaakt: new Date().toISOString(), data: a });
    const v = JSON.parse(JSON.stringify(a)); v.parts[0].routes.push({ id: 'r3', pts: [[400, 500], [1880, 500]] }); Revisie.kies(v, { vast: true, datum: '2026-12-01', versie: 2, door: 'QHSE' });
    await Opslag.bewaar({ id: 'routevast', schema: 2, naam: 'Route BV', adres: '', gemaakt: new Date().toISOString(), data: v });
  });
  await pg.close();
}
async function open(ctx, basis, id, fouten){
  const pg = await ctx.newPage(); pg.on('pageerror', e => fouten.push(id + ': ' + e));
  await pg.goto(basis + '/bewerken.html?p=' + id);
  await pg.waitForFunction(() => typeof PLANCHECK !== 'undefined' && typeof ROUTEVOORSTEL !== 'undefined' && !document.getElementById('laden'));
  await pg.evaluate(() => { window.print = () => {}; if (!document.getElementById('home').hidden) setMode('ontr'); document.querySelectorAll('dialog[open]').forEach(d => d.close()); });
  await pg.waitForTimeout(150); return pg;
}
// de plancheck van dit gebouwdeel met deze routes (alleen in het geheugen)
const metRoutes = (pg, routes) => pg.evaluate(rs => { const p = DATA.parts[0], oud = p.routes; p.routes = rs.map((pts, i) => ({ id: 't' + i, pts }));
  const uit = { muur: PLANCHECK.doorMuren(p).map(x => x.r.id), loop: PLANCHECK.loopafstand(p, p.locations[0]), punt: PLANCHECK.punten([[p, p.locations[0]]], [p]).filter(x => /door een muur/.test(x.tekst)).map(x => x.ids) };
  if (uit.loop) uit.loop = { m: Math.round(uit.loop.m * 100) / 100, naar: uit.loop.naar };
  p.routes = oud; return uit; }, routes);

(async () => {
  const srv = await startServer(), shots = process.env.SHOTS || '';
  if (shots) fs.mkdirSync(shots, { recursive: true });
  const br = await chromium.launch(), pfout = [];
  try {
    const ctx = await br.newContext({ viewport: { width: 1440, height: 900 } });
    await zaai(ctx, srv.basis);
    const e = await open(ctx, srv.basis, 'route', pfout);

    console.log('== vluchtroute door een muur');
    let x = await metRoutes(e, [[[400, 300], [400, 700], [1880, 700], [1880, 320]]]);
    ok(!x.muur.length && !x.punt.length, 'door de deur in de tussenmuur: geen punt', x);
    x = await metRoutes(e, [[[400, 300], [1880, 300]]]);
    ok(x.muur.length === 1 && x.punt.length === 1 && x.punt[0][0] === 't0', 'door het raam: punt "loopt door een muur" (een raam telt als muur)', x);
    x = await metRoutes(e, [[[400, 500], [1880, 500]]]);
    ok(x.muur.length === 1, 'door de dichte tussenmuur: punt', x);
    x = await metRoutes(e, [[[1500, 400], [1960, 400]]]);
    ok(!x.muur.length, 'door de buitenmuur vlak bij de nooduitgang (1 m): geen punt', x);
    x = await metRoutes(e, [[[1500, 600], [1960, 600]]]);
    ok(x.muur.length === 1, 'door de buitenmuur 3 m van de nooduitgang: punt', x);
    x = await metRoutes(e, [[[1500, 300], [1960, 300]]]);
    ok(!x.muur.length, 'door de deur in de buitenmuur: geen punt', x);
    x = await metRoutes(e, [[[400, 300], [900, 300]], [[900, 300], [900, 600]]]);
    ok(!x.muur.length, 'twee routes die alleen elkaar raken: geen punt', x);

    console.log('== loopafstand langs de vluchtroute');
    x = await metRoutes(e, [[[400, 300], [400, 700], [1880, 700], [1880, 320]]]);
    ok(x.loop && Math.abs(x.loop.m - 22.8) < 0.05 && x.loop.naar === 'Nooduitgang', 'een route: 22,8 m tot de nooduitgang (langs de knikpunten, en het laatste stukje van 0,2 m tot het symbool)', x.loop);
    x = await metRoutes(e, [[[400, 300], [400, 700]], [[200, 700], [1880, 700], [1880, 320]]]);
    ok(x.loop && Math.abs(x.loop.m - 22.8) < 0.05, 'een zijtak die op de hoofdroute uitkomt: langs de hoofdroute verder (22,8 m)', x.loop);
    x = await metRoutes(e, [[[400, 800], [400, 300], [450, 300], [450, 700], [1880, 700], [1880, 320]]]);
    ok(x.loop && Math.abs(x.loop.m - 22.8) < 0.05, 'de route loopt langs "U bevindt zich hier": vanaf daar gerekend (22,8 m, niet de 5 m ervoor)', x.loop);
    x = await metRoutes(e, [[[400, 350], [400, 700], [1880, 700], [1880, 320]]]);
    ok(x.loop && Math.abs(x.loop.m - 22.8) < 0.05, 'de route begint 0,5 m van "U bevindt zich hier": die 0,5 m telt mee (22,8 m)', x.loop);
    x = await metRoutes(e, [[[400, 300], [400, 700], [1880, 700], [1880, 320]], [[400, 300], [1000, 300], [1700, 300], [1860, 300]]]);
    ok(x.loop && Math.abs(x.loop.m - 14.8) < 0.05, 'twee routes: de kortste telt (14,8 m)', x.loop);
    x = await metRoutes(e, [[[400, 300], [600, 300]]]);
    ok(x.loop === null, 'een route die nergens uitkomt: geen loopafstand', x.loop);
    x = await metRoutes(e, [[[400, 300], [400, 700], [900, 700]], [[900, 700], [400, 300]]]);
    ok(x.loop === null, 'twee routes in een kring: geen loopafstand (en geen eindeloze lus)', x.loop);

    x = await metRoutes(e, [[[400, 300], [400, 700], [1300, 700]], [[1300, 700], [1200, 600]], [[1200, 600], [1300, 700]], [[1300, 700], [1880, 700], [1880, 320]]]);
    ok(x.loop && Math.abs(x.loop.m - 22.8) < 0.05, 'een kringetje onderweg: de weg eromheen telt niet mee (22,8 m)', x.loop);

    console.log('== muren: marge bij een deur, uitgang, muureinden, knooppunten');
    x = await metRoutes(e, [[[400, 300], [990, 600], [1010, 600], [1880, 600], [1880, 320]]]);
    ok(x.muur.length === 1, 'door de tussenmuur 45 cm boven de deur: punt', x);
    x = await metRoutes(e, [[[400, 300], [990, 650], [1010, 650], [1880, 650], [1880, 320]]]);
    ok(!x.muur.length, 'net naast de deurpost (5 cm boven de deur van 90 cm): geen punt (deur met 18 cm marge)', x);
    x = await metRoutes(e, [[[1880, 300], [1960, 700], [1960, 960]]]);
    ok(!x.muur.length, 'van de nooduitgang naar de verzamelplaats, door de buitenmuur 2,2 m van het symbool: geen punt (eerste stuk van de route bij de uitgang)', x);
    x = await metRoutes(e, [[[1500, 500], [1960, 700], [1960, 960]]]);
    ok(x.muur.length === 1, 'zelfde buitenmuur, maar de route begint niet bij de uitgang: punt', x);
    // een binnenmuur 1 m voor de nooduitgang zonder deur: telt (de uitzondering geldt alleen de muur waar de uitgang in zit)
    const binnen = await e.evaluate(() => { const p = DATA.parts[0], W = JSON.parse(JSON.stringify(p.walls)), oud = p.routes;
      p.walls.nodes.push({ id: 'g', x: 1800, y: 100 }, { id: 'h', x: 1800, y: 900 }); p.walls.segs.push({ id: 's6', a: 'g', b: 'h', t: 12 });
      p.routes = [{ id: 'tb', pts: [[1500, 300], [1880, 300]] }]; const uit = PLANCHECK.doorMuren(p).length; p.walls = W; p.routes = oud; return uit; });
    ok(binnen === 1, 'een binnenmuur 1 m voor de nooduitgang, zonder deur: punt');
    // muureinde en knooppunt
    const knoop = await e.evaluate(() => { const p = DATA.parts[0], W = JSON.parse(JSON.stringify(p.walls)), oud = p.routes, uit = {};
      p.walls.nodes.push({ id: 'k1', x: 600, y: 100 }, { id: 'k2', x: 600, y: 450 }, { id: 'k3', x: 600, y: 900 });
      p.walls.segs.push({ id: 'k12', a: 'k1', b: 'k2', t: 12 });
      p.routes = [{ id: 'te', pts: [[500, 350], [700, 550]] }]; uit.einde = PLANCHECK.doorMuren(p).length;      // precies door het vrije muureinde (600,450)
      p.walls.segs.push({ id: 'k23', a: 'k2', b: 'k3', t: 12 }); uit.knoop = PLANCHECK.doorMuren(p).length;       // nu loopt de muur door: door het knooppunt
      p.walls = W; p.routes = oud; return uit; });
    ok(knoop.einde === 0, 'precies door een vrij muureinde: geen punt', knoop);
    ok(knoop.knoop === 1, 'precies door het knooppunt van een doorlopende muur: punt', knoop);
    // loopafstand niet door een muur naar een route
    const achter = await e.evaluate(() => { const p = DATA.parts[0], oud = p.routes; p.routes = [{ id: 'ta', pts: [[1200, 300], [1880, 300]] }];
      const a = PLANCHECK.loopafstand(p, { id: 'q', x: 900, y: 300 }); const b = PLANCHECK.loopafstand(p, { id: 'q', x: 1100, y: 300 }); p.routes = oud; return [a && a.m, b && Math.round(b.m * 100) / 100]; });
    ok(achter[0] === null && achter[1] === 7.8, 'naar een route achter een muur zonder deur: geen loopafstand; aan dezelfde kant wel (7,8 m)', achter);

    console.log('== snel, ook met veel losse stukjes route');
    const snel = await e.evaluate(() => { const p = DATA.parts[0], oud = p.routes, uit = {};
      p.routes = []; for (let i = 0; i < 40; i++) p.routes.push({ id: 'c' + i, pts: [[1020 + 21.5 * i, 300], [1020 + 21.5 * (i + 1), 300]] });
      const o = { id: 'q', x: 1020, y: 300 }; let t0 = performance.now(), a = PLANCHECK.loopafstand(p, o); uit.stukken = [Math.round(performance.now() - t0), a && Math.round(a.m * 100) / 100];
      p.routes = [{ id: 'm', pts: [[1000, 700], [1880, 700], [1880, 320]] }]; for (let i = 0; i < 12; i++){ const h = (i / 12) * Math.PI; p.routes.push({ id: 'h' + i, pts: [[1300 + Math.cos(h) * 200, 690 - Math.sin(h) * 200], [1300, 700]] }); }
      t0 = performance.now(); a = PLANCHECK.loopafstand(p, { id: 'q', x: 1500, y: 680 }); uit.takken = [Math.round(performance.now() - t0), a && Math.round(a.m * 100) / 100];
      p.routes = []; for (let i = 0; i < 300; i++) p.routes.push({ id: 'z' + i, pts: [[1020 + 2.8667 * i, 300], [1020 + 2.8667 * (i + 1), 300]] });
      t0 = performance.now(); a = PLANCHECK.loopafstand(p, o); uit.veel = [Math.round(performance.now() - t0), a && Math.round(a.m * 100) / 100];
      p.routes = oud; return uit; });
    ok(snel.stukken[0] < 50 && snel.stukken[1] === 8.6, 'een gang in 40 stukjes: 8,6 m in minder dan 50 ms', snel.stukken);
    ok(snel.takken[0] < 50 && snel.takken[1] > 0, '12 zijtakken die op één punt samenkomen: in minder dan 50 ms', snel.takken);
    ok(snel.veel[0] < 500 && snel.veel[1] === 8.6, '300 stukjes route: nog steeds snel (harde grens aan het rekenwerk)', snel.veel);

    console.log('== muren bij deuren en uitgangen: de gevallen van de controle (1 px = 2 cm, uitgang rechts in de buitenmuur)');
    const gevallen = await e.evaluate(() => {
      const base = () => ({ id: 'dd', name: 'Hal', w: 1700, h: 1000, scale: 0.02,
        walls: { nodes: [{ id: 'a', x: 100, y: 100 }, { id: 'b', x: 1500, y: 100 }, { id: 'c', x: 1500, y: 900 }, { id: 'd', x: 100, y: 900 }], segs: [{ id: 's1', a: 'a', b: 'b', t: 18 }, { id: 's2', a: 'b', b: 'c', t: 18 }, { id: 's3', a: 'c', b: 'd', t: 18 }, { id: 's4', a: 'd', b: 'a', t: 18 }] },
        openings: [], symbols: [{ id: 'x1', t: 'nooduitgang', x: 1500, y: 500 }, { id: 'vz', t: 'verzamelplaats', x: 1650, y: 960 }],
        locations: [{ id: 'o1', name: 'Kantine', x: 400, y: 500, rot: 0, lab: 'onder' }], routes: [{ id: 'm', pts: [[420, 500], [1480, 500]] }] });
      const W = (d, id, a, b, t = 12) => { d.walls.nodes.push({ id: id + 'a', x: a[0], y: a[1] }, { id: id + 'b', x: b[0], y: b[1] }); d.walls.segs.push({ id, a: id + 'a', b: id + 'b', t }); };
      const Wn = (d, id, a, b, t = 12) => { d.walls.segs.push({ id, a, b, t }); };
      const sym = (d, x, y) => { d.symbols[0].x = x; d.symbols[0].y = y; };
      const boog = (d, deur) => { const n = 12, cx = 800, cy = 500, R = 250, ids = []; for (let i = 0; i <= n; i++){ const a = Math.PI / 2 + Math.PI * i / n; d.walls.nodes.push({ id: 'k' + i, x: cx + R * Math.cos(a), y: cy - R * Math.sin(a) }); ids.push('k' + i); } for (let i = 0; i < n; i++) Wn(d, 'c' + i, ids[i], ids[i + 1]);
        if (deur){ d.openings.push({ id: 'o', seg: 'c5', t: 'deur', pos: 0.5, w: 45 }); const A = d.walls.nodes.find(x => x.id === 'k5'), B = d.walls.nodes.find(x => x.id === 'k6'), mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
          d.locations[0].x = 800; d.locations[0].y = 500; d.routes = [{ id: 'm', pts: [[790, 500], [mx - (cx - mx) * 0.3, my - (cy - my) * 0.3], [mx - (cx - mx) * 0.6, 120], [1480, 120], [1480, 480]] }]; }
        else { d.locations[0].x = 700; d.routes = [{ id: 'm', pts: [[700, 500], [400, 500], [400, 300], [1480, 300], [1480, 480]] }]; } };
      const C = {
        'deur tot aan een knooppunt, route er net binnen': [false, d => { d.walls.nodes.push({ id: 'p', x: 800, y: 100 }, { id: 'q', x: 800, y: 545 }, { id: 'r', x: 800, y: 900 }); Wn(d, 'w', 'p', 'q'); Wn(d, 'v', 'q', 'r'); d.openings.push({ id: 'o', seg: 'w', t: 'deur', pos: 1 - 22.5 / 445, w: 45 }); }],
        'deur tot aan een knooppunt, route 10 cm voorbij het knooppunt (marge loopt door)': [false, d => { d.walls.nodes.push({ id: 'p', x: 800, y: 100 }, { id: 'q', x: 800, y: 520 }, { id: 'r', x: 800, y: 900 }); Wn(d, 'w', 'p', 'q'); Wn(d, 'v', 'q', 'r'); d.openings.push({ id: 'o', seg: 'w', t: 'deur', pos: 1 - 22.5 / 420, w: 45 }); d.routes = [{ id: 'm', pts: [[420, 500], [780, 525], [820, 525], [1480, 500]] }]; }],
        'dubbele deur uit het midden': [false, d => { W(d, 'w', [800, 100], [800, 900]); d.openings.push({ id: 'o', seg: 'w', t: 'dubbele_deur', pos: (530 - 100) / 800, w: 90 }); }],
        'roldeur': [false, d => { W(d, 'w', [800, 100], [800, 900]); d.openings.push({ id: 'o', seg: 'w', t: 'roldeur', pos: 0.5, w: 150 }); }],
        'uitgangssymbool 0,5 m binnen de muur, route naar buiten': [false, d => { sym(d, 1475, 500); d.routes.push({ id: 'out', pts: [[1480, 500], [1650, 950]] }); }],
        'uitgangssymbool 0,7 m binnen de muur, route naar buiten': [false, d => { sym(d, 1465, 500); d.routes = [{ id: 'm', pts: [[420, 500], [1460, 500]] }, { id: 'out', pts: [[1465, 500], [1650, 500], [1650, 950]] }]; }],
        'uitgangssymbool 0,7 m binnen de muur, één route erdoor': [false, d => { sym(d, 1465, 500); d.routes = [{ id: 'm', pts: [[420, 500], [1600, 500], [1650, 950]] }]; }],
        'twee uitgangen dicht bij elkaar': [false, d => { sym(d, 1500, 450); d.symbols.push({ id: 'x2', t: 'nooduitgang', x: 1500, y: 560 }); d.routes = [{ id: 'm', pts: [[420, 500], [1480, 560]] }, { id: 'out', pts: [[1480, 560], [1650, 560], [1650, 950]] }]; }],
        'uitgang in een hoek, naast een tussenmuur': [false, d => { sym(d, 1480, 515); W(d, 'w', [1300, 530], [1500, 530]); d.openings.push({ id: 'o', seg: 'w', t: 'deur', pos: 0.3, w: 45 }); d.routes = [{ id: 'm', pts: [[420, 500], [1600, 500], [1650, 950]] }]; }],
        'gebogen muur met deur': [false, d => boog(d, true)],
        'schuine muur met deur': [false, d => { W(d, 'w', [600, 100], [1100, 900]); d.openings.push({ id: 'o', seg: 'w', t: 'deur', pos: Math.hypot(250, 400) / Math.hypot(500, 800), w: 45 }); }],
        'van de uitgang naar de verzamelplaats, door de buitenmuur 1,8 m van het symbool': [false, d => { d.routes.push({ id: 'out', pts: [[1480, 500], [1580, 950]] }); }],
        'laatste stuk lang, maar door de buitenmuur 0,2 m van het symbool': [false, d => { d.routes = [{ id: 'm', pts: [[420, 500], [1300, 800], [1520, 260]] }]; d.symbols[0].y = 300; }],
        'gebogen muur zonder deur': [true, d => boog(d, false)],
        'eerste stuk vanaf de uitgang kruist de buitenmuur 3 m verder': [true, d => { d.routes.push({ id: 'out', pts: [[1480, 500], [1520, 800], [1650, 950]] }); }],
        'tussenmuur 1,2 m vóór de uitgang': [true, d => { W(d, 'w', [1440, 100], [1440, 900]); }],
        'twee muren door een knooppunt, geen deur': [true, d => { d.walls.nodes.push({ id: 'p', x: 800, y: 100 }, { id: 'q', x: 800, y: 500 }, { id: 'r', x: 800, y: 900 }); Wn(d, 'w', 'p', 'q'); Wn(d, 'v', 'q', 'r'); }],
        'muur tussen deur en raam (56 cm naast de deur)': [true, d => { W(d, 'w', [800, 100], [800, 900]); d.openings.push({ id: 'o', seg: 'w', t: 'deur', pos: (450 - 100) / 800, w: 45 }, { id: 'r', seg: 'w', t: 'raam', pos: (540 - 100) / 800, w: 60 }); }],
        'routeknik precies op de lijn van een tussenmuur, verder aan de andere kant': [true, d => { W(d, 'w', [800, 100], [800, 900]); d.routes = [{ id: 'm', pts: [[420, 500], [800, 500], [1480, 500]] }]; }],
        'routeknik precies op een schuine muur, verder aan de andere kant': [true, d => { W(d, 'w', [600, 100], [1000, 900]); d.routes = [{ id: 'm', pts: [[420, 500], [800, 500], [1480, 520]] }]; }],
        'routeknik raakt de muur en gaat terug aan dezelfde kant': [false, d => { W(d, 'w', [800, 100], [800, 900]); d.routes = [{ id: 'm', pts: [[420, 500], [800, 400], [420, 300]] }]; }],
        'uitgangssymbool 0,3 m buiten de buitenmuur': [false, d => { sym(d, 1515, 500); d.routes = [{ id: 'm', pts: [[420, 500], [1515, 500]] }]; }],
        'uitgangssymbool 1 m buiten de buitenmuur, route eindigt erop': [false, d => { sym(d, 1550, 500); d.routes = [{ id: 'm', pts: [[420, 500], [1550, 500]] }]; }],
        'uitgangssymbool buiten, route 2 m verder door de buitenmuur': [true, d => { sym(d, 1550, 500); d.routes = [{ id: 'm', pts: [[420, 600], [1520, 600], [1550, 500]] }]; }],
        'door de buitenmuur 5 m van het uitgangssymbool': [true, d => { d.routes = [{ id: 'm', pts: [[420, 250], [1480, 250]] }, { id: 'n', pts: [[1480, 250], [1600, 250], [1650, 950]] }]; }],
      };
      return Object.entries(C).map(([n, [verwacht, f]]) => { const d = base(); f(d); return [n, verwacht, PLANCHECK.doorMuren(d).length > 0]; });
    });
    for (const [n, verwacht, kreeg] of gevallen) ok(kreeg === verwacht, `${n}: ${verwacht ? 'punt' : 'geen punt'}`, { verwacht, kreeg });

    console.log('== een heel groot plan');
    const groot = await e.evaluate(() => { const d = { id: 'gr', w: 4000, h: 3000, scale: 0.02, walls: { nodes: [], segs: [] }, openings: [], symbols: [{ id: 'x', t: 'nooduitgang', x: 3000, y: 500 }], locations: [{ id: 'o', name: 'L', x: 500, y: 500 }], routes: [] };
      for (let i = 0; i < 3000; i++) d.routes.push({ id: 'g' + i, pts: [[500 + (i % 7), 500], [3000, 500]] });
      const t0 = performance.now(), a = PLANCHECK.loopafstand(d, d.locations[0]); return { ms: Math.round(performance.now() - t0), a, tekst: PLANCHECK.TE_GROOT }; });
    ok(groot.a && groot.a.teGroot && groot.ms < 1500 && /niet berekend: plan te groot/.test(groot.tekst), '3000 routes op één plek: "Loopafstand niet berekend: plan te groot", binnen een seconde of zo', { ms: groot.ms, a: groot.a });

    console.log('== in het paneel en in de plancheck');
    await e.evaluate(() => { setTool('select'); sel = ['o1']; renderProps(); render(); });
    const pan = await e.evaluate(() => { const l = document.getElementById('rvLoop'); return l && l.textContent.replace(/\s+/g, ' ').trim(); });
    ok(pan === 'Loopafstand langs de vluchtroute: 23 m tot Nooduitgang', 'paneel van de ophanglocatie: loopafstand langs de vluchtroute', pan);
    await e.evaluate(() => openPrint('loc:o1')); await e.waitForSelector('#pcKnop'); await e.click('#pcKnop'); await e.waitForSelector('#dlgPlancheck[open] .pc-loop');
    const lp = await e.evaluate(() => { const l = document.querySelector('#dlgPlancheck .pc-loop'); return l && l.textContent.replace(/\s+/g, ' ').trim(); });
    ok(lp && /Kantine\s*23 m tot Nooduitgang/.test(lp), 'plancheck: loopafstand per ophanglocatie', lp);
    if (shots) await e.screenshot({ path: path.join(shots, 'plancheck-loopafstand.png') });
    await e.click('#dlgPlancheck [data-x]'); await e.evaluate(() => closePrint());
    // schaal niet ingesteld: geschat
    const gs = await e.evaluate(() => { const p = DATA.parts[0], s = p.scale; delete p.scale; const a = PLANCHECK.loopafstand(p, p.locations[0]); p.scale = s; return a && a.geschat; });
    ok(gs === true, 'zonder ingestelde schaal staat er "geschat" bij');
    await e.close();

    console.log('== vastgesteld plan: de plancheck verandert niets');
    const p0 = await ctx.newPage(); await p0.goto(srv.basis + '/index.html'); const voor = await p0.evaluate(async () => JSON.stringify((await Opslag.lees('routevast')).data)); await p0.close();
    const v = await open(ctx, srv.basis, 'routevast', pfout);
    await v.evaluate(() => openPrint('loc:o1')); await v.waitForSelector('#pcKnop'); await v.click('#pcKnop'); await v.waitForSelector('#dlgPlancheck[open]');
    const it = await v.evaluate(() => [...document.querySelectorAll('#dlgPlancheck .pc-lijst li')].map(l => l.textContent).find(t => /door een muur/.test(t)) || '');
    ok(/1 vluchtroute|een vluchtroute loopt door een muur/.test(it), 'vastgesteld plan met een route door de tussenmuur: punt in de plancheck', it);
    const zie = await v.evaluate(() => { const li = [...document.querySelectorAll('#dlgPlancheck .pc-lijst li')].find(l => /door een muur/.test(l.textContent)); const b = li && li.querySelector('[data-pc]'); if (b) b.click(); return !!b; });
    await v.waitForTimeout(300);
    ok(zie && await v.evaluate(() => sel.join(',') === 'r3' && document.getElementById('printView').hidden), '"Laat zien" kiest de route op de tekentafel');
    ok(await v.evaluate(() => Revisie.van(DATA.settings).status) === 'vastgesteld', 'nog steeds vastgesteld');
    await v.evaluate(() => Bewaren.nu()); await v.close();
    const p1 = await ctx.newPage(); await p1.goto(srv.basis + '/index.html'); const na = await p1.evaluate(async () => JSON.stringify((await Opslag.lees('routevast')).data)); await p1.close();
    ok(voor === na, 'de opslag is precies hetzelfde gebleven');

    ok(pfout.length === 0, 'geen fouten in de pagina', pfout);
  } finally { await br.close(); srv.stop(); }
  console.log(`\n${goed} goed, ${fouten} fout`);
  process.exit(fouten ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
