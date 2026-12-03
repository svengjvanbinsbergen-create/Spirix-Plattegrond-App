"use strict";
/* Spirix Plattegrond · rondgang op locatie
   Met de tablet langs de blusmiddelen, uitgangen, ophanglocaties en vluchtroutes: per onderdeel aanvinken dat het er is en klopt
   (In orde) of dat er iets mis is (Afwijking), en een bevinding met foto vastpinnen op een plek op de kaart. Na afloop: een lijst
   met openstaande punten, en per rondgang een datum, wie hem liep en een verslag om af te drukken of als PDF te bewaren.
   - Alles staat in DATA.rondgang, naast de plattegronden: buiten de vingerafdruk (Revisie.hash kijkt alleen naar settings en parts)
     en buiten Ongedaan maken. Afvinken maakt van een vastgesteld plan dus nooit een concept.
   - Bewijs: afronden legt een momentopname vast (rd.verslag: elk onderdeel met naam, soort, gebouwdeel, resultaat en tijd, en de
     bevindingen zoals ze toen waren) met een controlegetal (SHA-256). Het verslag van een afgeronde rondgang komt alleen uit die
     momentopname. Afhandelen, heropenen of verwijderen van een bevinding daarna is een aparte gebeurtenis met datum (rondgang.log)
     en verandert een oud verslag nooit.
   - Alleen de ontruimingsplattegrond: voorzieningen voor de brandweer en gebouwdelen die alleen op de brandweerplattegrond staan,
     horen niet bij deze rondgang (het verslag zegt dat).
   - Foto's: verkleind (hooguit 1280 px) en opnieuw opgeslagen als JPEG, dus zonder EXIF (geen GPS-plek of toestel). Ze staan in een
     aparte opslag in deze browser (Fotos in opslag.js); het project bevat alleen hun id's. Een reservekopie neemt ze mee,
     dupliceren niet. Centrale opslag: zie verbeterloop/ontwerp-fotoopslag.md (nog niet gebouwd).
   - Twee tabbladen: vinkjes hebben een tijd (weghalen is een vinkje zonder resultaat), zodat samenvoegen het laatste neemt.
   DATA.rondgang = {v: 2, rondes: [{id, start, eind?, door?, plan, vinkjes: {deelId: {itemId: {s: 'ok'|'afw'|'', t}}}, verslag?, controle?}],
                    punten: [{id, ronde, deel, x, y, item?, tekst, fotos?: [foto-id], t, w, af?}], weg: [punt-id], log: [{t, soort, punt}]}
   Draait na js/werkruimte.js. */
/* global DATA, P, cv, cur, MODE, sel:writable, drag:writable, VIEWMODE, setViewMode, setMode, renderCanvas:writable, kpx, toMapF, mapCTM, ICONS, iconSVG, Revisie, markDirty, fit, render, Bewaren, Fotos */
const RONDGANG = (() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const nu = () => new Date().toISOString();
  const nid = k => k + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const dag = iso => { try { return new Date(iso).toLocaleDateString('nl-NL', {day: 'numeric', month: 'long', year: 'numeric'}); } catch(e){ return iso || ''; } };
  const tijd = iso => { try { return new Date(iso).toLocaleTimeString('nl-NL', {hour: '2-digit', minute: '2-digit'}); } catch(e){ return ''; } };
  const kopie = v => JSON.parse(JSON.stringify(v));
  const vast = v => Array.isArray(v) ? '[' + v.map(vast).join(',') + ']' : v && typeof v === 'object' ? '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + vast(v[k])).join(',') + '}' : JSON.stringify(v === undefined ? null : v);
  const GROEP = {Vluchten: 'Uitgangen en verzamelplaats', Brand: 'Blusmiddelen en brandmelders', EHBO: 'EHBO en AED', 'Afsluiters & schakelaars': 'Afsluiters en schakelaars', Gevaar: 'Gevaarlijke stoffen', Overig: 'Overig'};
  const VOLG = [...Object.values(GROEP), 'Ophanglocaties', 'Vluchtroutes'];
  const MAX_FOTO = 1280, MAX_FOTOS = 4;
  const PID = () => (typeof Bewaren !== 'undefined' && Bewaren.id) || 'los';
  const SESSIE = () => 'opg-rondgang-aan:' + PID();
  let aan = false, plaatsen = false, keuze = null, vorigeVM = null, laatsteDeel = null, melding = '';

  /* ---------- gegevens ---------- */
  const leeg = () => ({v: 2, rondes: [], punten: [], weg: [], log: []});
  const lees = () => { const r = DATA.rondgang; return r && typeof r === 'object' ? r : leeg(); };
  function schrijf(){
    let r = DATA.rondgang; if (!r || typeof r !== 'object') r = DATA.rondgang = leeg();
    for (const k of ['rondes', 'punten', 'weg', 'log']) if (!Array.isArray(r[k])) r[k] = [];
    r.v = 2; return r;
  }
  const rondes = () => Array.isArray(lees().rondes) ? lees().rondes : [];
  const punten = () => Array.isArray(lees().punten) ? lees().punten : [];
  const huidig = () => rondes().find(x => !x.eind) || null;
  const deel = () => DATA.parts[cur];
  const deelId = () => deel() && deel().id;
  function planNu(){ const v = Revisie.van(DATA.settings); return Object.assign({status: v.status}, v.versie ? {versie: v.versie} : {}, v.datum ? {datum: v.datum} : {}); }
  function ronde(){
    const r = schrijf(); let h = r.rondes.find(x => !x.eind);
    if (!h){ h = {id: nid('rg'), start: nu(), plan: planNu(), vinkjes: {}}; r.rondes.push(h); }
    if (!h.vinkjes || typeof h.vinkjes !== 'object') h.vinkjes = {};
    return h;
  }
  const opgeslagen = () => { try { markDirty(); } catch(e){} };
  const logboek = (soort, punt) => { schrijf().log.push({t: nu(), soort, punt}); };
  const ontrDelen = () => DATA.parts.filter(p => !p.calOnly);

  // wat er op dit gebouwdeel te controleren is (alleen de ontruimingsplattegrond), in de volgorde van de lijst
  function items(p){
    const uit = [];
    for (const s of p.symbols || []){ const ic = ICONS[s.t]; if (!ic || ic.g === 'Brandweer') continue;
      uit.push({id: s.id, soort: 'sym', t: s.t, naam: ic.n, groep: GROEP[ic.g] || 'Overig', x: s.x, y: s.y}); }
    for (const l of p.locations || []) uit.push({id: l.id, soort: 'loc', naam: 'Plattegrond bij ' + (l.name ? '"' + l.name + '"' : 'ophanglocatie'), groep: 'Ophanglocaties', x: l.x, y: l.y});
    (p.routes || []).forEach((r, i) => { if (!Array.isArray(r.pts) || !r.pts.length) return; const m = midden(r.pts);
      uit.push({id: r.id, soort: 'route', naam: 'Vluchtroute ' + (i + 1) + ' vrij en begaanbaar', groep: 'Vluchtroutes', x: m[0], y: m[1], pts: r.pts}); });
    return uit.sort((a, b) => VOLG.indexOf(a.groep) - VOLG.indexOf(b.groep));
  }
  // wat er niet bij de rondgang hoort, en waarom
  function uitgesloten(){
    const uit = [];
    for (const p of DATA.parts){
      if (p.calOnly){ uit.push({deel: p.name || '', reden: 'cal'}); continue; }
      const n = (p.symbols || []).filter(s => ICONS[s.t] && ICONS[s.t].g === 'Brandweer').length + (Array.isArray(p.calSymbols) ? p.calSymbols.length : 0);
      if (n) uit.push({deel: p.name || '', reden: 'brandweer', n});
    }
    return uit;
  }
  const uitTekst = u => u.reden === 'cal' ? `Gebouwdeel "${u.deel}" staat alleen op de brandweerplattegrond (calamiteitenplan); dat hoort bij de controle met de brandweer, niet bij deze rondgang.`
    : `${u.deel}: ${u.n} voorziening${u.n === 1 ? '' : 'en'} voor de brandweer (bijv. brandweerpaneel, brandkraan, sleutelkluis). Die staan alleen op de brandweerplattegrond en horen bij de controle met de brandweer.`;
  function midden(pts){ let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let r = L / 2; for (let i = 1; i < pts.length; i++){ const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (r <= l && l){ const f = r / l; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]; } r -= l; }
    return pts[0]; }
  const vinkVan = (rd, d, id) => rd && rd.vinkjes && rd.vinkjes[d] && rd.vinkjes[d][id] ? rd.vinkjes[d][id].s || '' : '';
  function telling(rd, delen){
    if (rd && rd.verslag && !delen) return Object.assign({}, rd.verslag.telling);
    const t = {ok: 0, afw: 0, open: 0, totaal: 0};
    for (const p of delen || ontrDelen()){ for (const it of items(p)){ t.totaal++; const s = vinkVan(rd, p.id, it.id); if (s === 'ok') t.ok++; else if (s === 'afw') t.afw++; else t.open++; } }
    return t;
  }
  // weghalen = een vinkje zonder resultaat (met tijd), zodat een ander tabblad het niet terugzet
  function zetVink(id, s){
    const rd = ronde(), d = deelId(); rd.vinkjes[d] = rd.vinkjes[d] || {};
    rd.vinkjes[d][id] = {s: !s || vinkVan(rd, d, id) === s ? '' : s, t: nu()};
    opgeslagen();
  }

  /* ---------- foto's (aparte opslag; het project bevat alleen id's) ---------- */
  const URLS = new Map();
  const fotoIds = q => (q && Array.isArray(q.fotos) ? q.fotos : []).filter(f => Fotos.geldig(f));
  const veiligSrc = u => typeof u === 'string' && (/^blob:https?:\/\/[^\s"'<>]+$/.test(u) || Fotos.isData(u)) ? u : '';
  async function fotoURL(id){
    if (Fotos.isData(id)) return id;   // nog niet overgezet (oude versie)
    if (!Fotos.geldig(id)) return '';
    if (URLS.has(id)) return URLS.get(id);
    let b = null; try { b = await Fotos.lees(PID(), id); } catch(e){}
    if (!b) return '';
    const u = URL.createObjectURL(b); URLS.set(id, u); return u;
  }
  // <img data-foto="id"> in een stuk HTML invullen
  async function vulFotos(root){ for (const im of root.querySelectorAll('img[data-foto]')){ const u = veiligSrc(await fotoURL(im.dataset.foto)); if (u) im.src = u; else im.alt = 'Foto niet in deze browser'; } }
  // foto's uit de vorige versie (data-URL in het project) overzetten naar de aparte opslag; afgeronde rondgangen zonder momentopname
  // krijgen er een (achteraf, gemarkeerd)
  async function migreer(){
    const r = DATA.rondgang; if (!r || typeof r !== 'object') return;
    let anders = false;
    for (const q of Array.isArray(r.punten) ? r.punten : []){
      if (!Array.isArray(q.fotos)) continue;
      const nieuw = [];
      for (const f of q.fotos){
        if (Fotos.geldig(f)){ nieuw.push(f); continue; }
        if (!Fotos.isData(f)){ anders = true; continue; }   // ongeldig: weg
        try { const id = Fotos.nieuwId(); await Fotos.bewaar(PID(), id, Fotos.naarBlob(f), q.id); nieuw.push(id); anders = true; } catch(e){ nieuw.push(f); }
      }
      q.fotos = nieuw; if (!nieuw.length) delete q.fotos;
    }
    // alleen gegevens uit de vorige versie (v1) krijgen achteraf een momentopname. Ontbreekt die bij v2, dan is hij weggehaald:
    // dat moet in het verslag te zien zijn, niet stil worden hersteld.
    if (r.v !== 2) for (const rd of Array.isArray(r.rondes) ? r.rondes : []) if (rd.eind && !rd.verslag){ await vastleggen(rd, true); anders = true; }
    if (r.v !== 2) anders = true;
    if (!Array.isArray(r.log)){ r.log = []; anders = true; }
    if (anders){ r.v = 2; opgeslagen(); if (aan) paneel(); }
  }
  // past er nog een foto bij in deze browser?
  // navigator.storage.estimate is een schatting (Chromium noemt vaak een quotum dat in de praktijk niet haalbaar is, en negeert
  // een kleiner quotum voor deze site). Daarom ook onthouden: is bewaren net mislukt omdat de opslag vol is, dan de komende
  // minuut meteen nee zeggen tegen een nieuwe foto (tot er iets is opgeruimd of een foto toch weer lukt).
  let volTot = 0;
  async function ruimte(n){
    if (Date.now() < volTot) return false;
    try { const e = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; if (e && e.quota && e.quota - e.usage < n + 5e6) return false; } catch(e){}
    return true;
  }
  // foto's die nergens meer naar verwezen worden (geen bevinding, geen verslag): weg
  async function opruimen(ids){
    const nog = new Set(); for (const q of punten()) for (const f of fotoIds(q)) nog.add(f);
    for (const rd of rondes()) for (const q of (rd.verslag && rd.verslag.punten) || []) for (const f of q.fotos || []) nog.add(f);
    for (const id of ids) if (!nog.has(id)){ try { await Fotos.verwijder(PID(), id); volTot = 0; } catch(e){} const u = URLS.get(id); if (u){ URL.revokeObjectURL(u); URLS.delete(id); } }
  }

  /* ---------- momentopname bij afronden ---------- */
  const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
  // de inhoud van een foto (de bytes), voor in de momentopname: een verwisselde foto valt dan op
  async function fotoSom(f){
    try { const b = Fotos.isData(f) ? Fotos.naarBlob(f) : Fotos.geldig(f) ? await Fotos.lees(PID(), f) : null; if (!b) return '';
      return hex(await crypto.subtle.digest('SHA-256', await b.arrayBuffer())); } catch(e){ return ''; }
  }
  // voor het verslag: ook een foto die (nog) niet naar de foto-opslag kon, telt mee
  const fotosVoorVerslag = q => (q && Array.isArray(q.fotos) ? q.fotos : []).filter(f => Fotos.geldig(f) || Fotos.isData(f));
  async function som(v){
    const s = vast(v);
    try { const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return 'sha256:' + hex(b); }
    catch(e){ return 'cyrb:' + Revisie._cyrb(s); }
  }
  async function vastleggen(rd, achteraf, tussen){
    const eind = rd.eind || nu(), lijst = [], ps = [];
    for (const p of ontrDelen()) for (const it of items(p)){ const v = rd.vinkjes && rd.vinkjes[p.id] && rd.vinkjes[p.id][it.id];
      lijst.push({deel: p.id, deelNaam: p.name || '', id: it.id, naam: it.naam, groep: it.groep, s: (v && v.s) || '', t: (v && v.s && v.t) || ''}); }
    const t = {ok: 0, afw: 0, open: 0, totaal: lijst.length}; for (const x of lijst) t[x.s === 'ok' ? 'ok' : x.s === 'afw' ? 'afw' : 'open']++;
    punten().forEach((q, i) => {
      if (!(q.ronde === rd.id || (q.t <= eind && (!q.af || q.af >= rd.start)))) return;
      const p = DATA.parts.find(x => x.id === q.deel), it = p && q.item && items(p).find(x => x.id === q.item);
      ps.push({id: q.id, nr: i + 1, deel: q.deel, deelNaam: p ? p.name || '' : '', itemNaam: it ? it.naam : '', tekst: q.tekst || '', fotos: fotosVoorVerslag(q), t: q.t, af: q.af && q.af <= eind ? q.af : ''});
    });
    if (!tussen) for (const q of ps) q.fotoSom = await Promise.all(q.fotos.map(fotoSom));
    rd.verslag = Object.assign({v: 1, start: rd.start, eind, door: rd.door || '', plan: rd.plan || {}, items: lijst, punten: ps, uitgesloten: uitgesloten(), telling: t}, achteraf ? {achteraf: true} : {});
    rd.controle = await som(rd.verslag);
  }

  /* ---------- op de kaart ---------- */
  const spot = (q, k) => q.item ? [q.x - 17 * k, q.y - 8 * k] : [q.x, q.y];
  function laag(){
    if (!aan || !deel() || deel().calOnly) return '';
    const k = kpx(), rd = huidig(), d = deelId(); let h = '<g id="RG" style="pointer-events:none">';
    for (const it of items(deel())){
      const s = vinkVan(rd, d, it.id), x = it.x + 17 * k, y = it.y - 17 * k, r = 9.5 * k;
      if (keuze === it.id) h += `<circle cx="${it.x}" cy="${it.y}" r="${30 * k}" fill="rgba(30,102,245,.08)" stroke="#1e66f5" stroke-width="${3 * k}"/>`;
      h += `<g class="rg-b" data-rg="${esc(it.id)}" data-s="${s || 'open'}"><circle cx="${x}" cy="${y}" r="${r}" fill="${s === 'ok' ? '#1f8a4c' : s === 'afw' ? '#c62828' : '#fff'}" stroke="${s ? '#fff' : '#7b858f'}" stroke-width="${2 * k}"/>`;
      if (s === 'ok') h += `<path d="M${x - 4.5 * k} ${y}l${3 * k} ${3.2 * k} ${6 * k} -${6.5 * k}" fill="none" stroke="#fff" stroke-width="${2.4 * k}" stroke-linecap="round" stroke-linejoin="round"/>`;
      if (s === 'afw') h += `<path d="M${x} ${y - 5 * k}v${6 * k}M${x} ${y + 4.2 * k}v${0.4 * k}" stroke="#fff" stroke-width="${2.6 * k}" stroke-linecap="round"/>`;
      h += '</g>';
    }
    punten().forEach((q, i) => { if (q.deel !== d) return;
      const [x, y] = spot(q, k), kl = q.af ? '#7b858f' : '#d97706';
      h += `<g class="rg-pin" data-pin="${esc(q.id)}" data-af="${q.af ? 1 : 0}"><path d="M${x} ${y}c${-3 * k} ${-7 * k} ${-11 * k} ${-11 * k} ${-11 * k} ${-20 * k}a${11 * k} ${11 * k} 0 1 1 ${22 * k} 0c0 ${9 * k} ${-8 * k} ${13 * k} ${-11 * k} ${20 * k}z" fill="${kl}" stroke="#fff" stroke-width="${2 * k}"/>`
        + `<text x="${x}" y="${y - 16.5 * k}" text-anchor="middle" font-size="${11 * k}" font-weight="700" fill="#fff" font-family="Arial,sans-serif">${i + 1}</text></g>`;
    });
    return h + '</g>';
  }
  function teken(){
    const R = cv.querySelector('#R'); if (!R) return;
    const oud = R.querySelector('#RG'); if (oud) oud.remove();
    if (aan) R.insertAdjacentHTML('beforeend', laag());
    plaatsBalk();
    if (aan && laatsteDeel !== deelId()){ laatsteDeel = deelId(); keuze = null; paneel(); }
  }
  function raak(q){
    const k = kpx(), d = deelId(); if (!deel() || deel().calOnly) return null;
    let best = null, bd = Infinity;
    for (const pt of punten()){ if (pt.deel !== d) continue; const [sx, sy] = spot(pt, k), a = Math.hypot(q[0] - sx, q[1] - (sy - 20 * k)); if (a < 20 * k && a < bd){ best = {pin: pt}; bd = a; } }
    if (best) return best;
    const sz = Math.max(24 * k, ((DATA.settings && DATA.settings.iconSize) || 56) * 0.6);
    for (const it of items(deel())){
      let a;
      if (it.soort === 'route'){ a = Infinity; for (let i = 1; i < it.pts.length; i++) a = Math.min(a, lijn(q, it.pts[i - 1], it.pts[i])); if (a > 16 * k) continue; a += 8 * k; }
      else { a = Math.hypot(q[0] - it.x, q[1] - it.y); if (a > sz) continue; }
      if (a < bd){ best = {item: it}; bd = a; }
    }
    return best;
  }
  function lijn(q, A, B){ const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1, f = Math.max(0, Math.min(1, ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / L2)); return Math.hypot(q[0] - A[0] - f * dx, q[1] - A[1] - f * dy); }

  let neer = null; const vingers = new Set();
  cv.addEventListener('pointerdown', ev => { vingers.add(ev.pointerId); neer = aan && vingers.size === 1 ? {x: ev.clientX, y: ev.clientY, t: performance.now(), id: ev.pointerId} : null; });
  cv.addEventListener('pointercancel', ev => { vingers.delete(ev.pointerId); neer = null; });
  cv.addEventListener('pointerup', ev => {
    vingers.delete(ev.pointerId); const n = neer; neer = null;
    if (!aan || !n || n.id !== ev.pointerId || Math.hypot(ev.clientX - n.x, ev.clientY - n.y) > 8 || performance.now() - n.t > 900) return;
    const q = toMapF(ev);
    if (plaatsen){ plaatsen = false; paneel(); if (deel() && !deel().calOnly) notitie({x: Math.round(q[0]), y: Math.round(q[1])}); return; }
    const r = raak(q);
    if (r && r.pin){ keuze = null; teken(); notitie({punt: r.pin}); return; }
    keuze = r && r.item ? r.item.id : null; teken(); paneel(true);
  });

  /* ---------- het balkje bij het gekozen onderdeel ---------- */
  let balk = null;
  function plaatsBalk(){
    const it = aan && keuze && deel() ? items(deel()).find(x => x.id === keuze) : null;
    if (!it){ if (balk) balk.hidden = true; return; }
    if (!balk){ balk = document.createElement('div'); balk.id = 'rgBalk'; balk.className = 'rg-balk'; balk.setAttribute('role', 'toolbar'); $('#stage').appendChild(balk);
      balk.addEventListener('click', ev => { const b = ev.target.closest('[data-rgk]'); if (!b) return; actie(b.dataset.rgk, keuze); }); }
    const s = vinkVan(huidig(), deelId(), it.id);
    balk.innerHTML = `<b class="rg-bn">${esc(it.naam)}</b><span class="rg-bk">`
      + `<button type="button" class="btn rg-ok${s === 'ok' ? ' on' : ''}" data-rgk="ok" aria-pressed="${s === 'ok'}">✓ In orde</button>`
      + `<button type="button" class="btn rg-afw${s === 'afw' ? ' on' : ''}" data-rgk="afw" aria-pressed="${s === 'afw'}">! Afwijking</button>`
      + `<button type="button" class="btn" data-rgk="notitie">Notitie</button><button type="button" class="btn rg-x" data-rgk="sluit" aria-label="Sluiten" title="Sluiten">×</button></span>`;
    balk.hidden = false;
    const st = $('#stage').getBoundingClientRect(), pt = cv.createSVGPoint(); pt.x = it.x; pt.y = it.y; const m = pt.matrixTransform(mapCTM());
    const bw = balk.offsetWidth, bh = balk.offsetHeight;
    let x = m.x - st.left - bw / 2, y = m.y - st.top - bh - 34; if (y < 8) y = m.y - st.top + 34;
    balk.style.left = Math.round(Math.max(8, Math.min(st.width - bw - 8, x))) + 'px'; balk.style.top = Math.round(Math.max(8, Math.min(st.height - bh - 8, y))) + 'px';
  }
  function actie(wat, id){
    const it = deel() && items(deel()).find(x => x.id === id); if (!it) return;
    if (wat === 'sluit'){ keuze = null; teken(); paneel(); return; }
    const bestaand = () => punten().find(q => q.item === id && q.deel === deelId() && !q.af);
    if (wat === 'ok') zetVink(id, 'ok');
    if (wat === 'afw'){ const was = vinkVan(huidig(), deelId(), id) === 'afw'; zetVink(id, 'afw');
      if (!was){ teken(); paneel(); const b = bestaand(); notitie(b ? {punt: b} : {x: it.x, y: it.y, item: id}); return; } }
    if (wat === 'notitie'){ const b = bestaand(); notitie(b ? {punt: b} : {x: it.x, y: it.y, item: id}); return; }
    teken(); paneel();
  }

  /* ---------- notitie (bevinding op een plek, met foto's) ---------- */
  let dlg = null, bezig = null;
  function notitie(o){
    if (!dlg){ dlg = document.createElement('dialog'); dlg.id = 'dlgRondgang'; dlg.className = 'rg-dlg';
      dlg.innerHTML = `<form method="dialog" class="rg-vorm"><div class="rg-inhoud"><h3 id="rgdKop">Bevinding</h3><p class="muted" id="rgdWaar"></p>
        <label class="rg-l" for="rgdTekst">Wat zie je?</label><textarea id="rgdTekst" rows="4" placeholder="bijv. blusser hangt achter de deur, nooduitgang geblokkeerd door pallets"></textarea>
        <div class="rg-fotos" id="rgdFotos"></div>
        <label class="btn rg-foto"><input type="file" id="rgdFile" accept="image/*" multiple hidden>Foto toevoegen</label>
        <p class="muted rg-klein">Fotografeer geen personen. Foto's blijven in deze browser (en in een reservekopie); ze gaan nergens heen.</p>
        <p class="note warn rg-melding" id="rgdMelding" hidden></p>
        <label class="check"><input type="checkbox" id="rgdAf"> <span>Afgehandeld</span></label></div>
        <div class="row rg-knoppen"><button type="button" class="btn rg-weg" id="rgdWeg">Verwijderen</button><span class="rg-ruimte"></span><button type="button" class="btn" id="rgdNee">Annuleren</button><button type="submit" class="btn primary" id="rgdJa">Bewaren</button></div></form>`;
      document.body.appendChild(dlg);
      dlg.querySelector('#rgdNee').onclick = () => { for (const f of bezig.fotos) if (f.nieuw && f.url) URL.revokeObjectURL(f.url); dlg.close(); };
      dlg.querySelector('#rgdFile').onchange = async ev => { const fs = [...ev.target.files]; ev.target.value = '';
        for (const f of fs){
          if (bezig.fotos.length >= MAX_FOTOS){ zeg(`Hooguit ${MAX_FOTOS} foto's per bevinding.`); break; }
          let b; try { b = await verklein(f); } catch(e){ zeg('Deze foto kon niet worden gelezen.'); continue; }
          if (!await ruimte(b.size)){ zeg('Er is geen ruimte meer in deze browser voor foto\'s. Download een reservekopie en ruim oude projecten of foto\'s op.'); break; }
          bezig.fotos.push({id: Fotos.nieuwId(), blob: b, url: URL.createObjectURL(b), nieuw: true});
        }
        fotos(); };
      dlg.querySelector('#rgdFotos').onclick = ev => { const b = ev.target.closest('[data-fw]'); if (!b) return; bezig.fotos.splice(+b.dataset.fw, 1); fotos(); };
      dlg.querySelector('#rgdWeg').onclick = async () => { const r = schrijf(), i = r.punten.findIndex(q => q.id === bezig.id);
        if (i >= 0){ const q = r.punten[i]; r.punten.splice(i, 1); r.weg.push(bezig.id); logboek('verwijderd', bezig.id); opgeslagen(); dlg.close(); teken(); paneel(); await opruimen(fotoIds(q)); } else dlg.close(); };
      dlg.querySelector('form').onsubmit = async ev => { ev.preventDefault(); const knop = dlg.querySelector('#rgdJa'); knop.disabled = true;
        try { if (await bewaarNotitie()) dlg.close(); } finally { knop.disabled = false; } };
      // het schermtoetsenbord: het venster past in wat er zichtbaar is, de knoppen blijven onderaan in beeld
      const vv = window.visualViewport;
      if (vv){ const pas = () => { for (const d of document.querySelectorAll('dialog.rg-dlg[open]')){ d.style.maxHeight = Math.max(200, Math.round(vv.height - 16)) + 'px'; d.style.marginTop = Math.round(vv.offsetTop + 8) + 'px'; d.style.marginBottom = 'auto'; } };
        vv.addEventListener('resize', pas); vv.addEventListener('scroll', pas); dlg.addEventListener('focusin', () => setTimeout(pas, 50)); dlg._pas = pas; }
    }
    const q = o.punt;
    bezig = q ? {id: q.id, nieuw: false, fotos: (q.fotos || []).filter(f => Fotos.geldig(f) || Fotos.isData(f)).map(f => ({id: f}))} : {id: nid('rp'), nieuw: true, fotos: [], x: o.x, y: o.y, item: o.item};
    const itemId = q ? q.item : o.item, dl = q ? DATA.parts.find(x => x.id === q.deel) : deel(), it = itemId && dl && items(dl).find(x => x.id === itemId);
    dlg.querySelector('#rgdKop').textContent = q ? 'Bevinding ' + (punten().indexOf(q) + 1) : 'Nieuwe bevinding';
    dlg.querySelector('#rgdWaar').textContent = (it ? it.naam + ' · ' : 'Op de kaart · ') + (dl ? dl.name : '') + (q ? ' · ' + dag(q.t) + ' ' + tijd(q.t) : '');
    dlg.querySelector('#rgdTekst').value = q ? q.tekst || '' : '';
    dlg.querySelector('#rgdAf').checked = !!(q && q.af);
    dlg.querySelector('#rgdWeg').hidden = !q;
    zeg(''); fotos(); dlg.showModal(); if (dlg._pas) dlg._pas();
    if (!q) dlg.querySelector('#rgdTekst').focus();
  }
  function zeg(t){ const m = dlg.querySelector('#rgdMelding'); m.textContent = t; m.hidden = !t; }
  function fotos(){
    const el = dlg.querySelector('#rgdFotos');
    el.innerHTML = bezig.fotos.map((f, i) => `<span class="rg-ft"><img ${f.url ? `src="${esc(veiligSrc(f.url))}"` : `data-foto="${esc(f.id)}"`} alt="Foto ${i + 1}"><button type="button" data-fw="${i}" aria-label="Foto ${i + 1} weghalen" title="Weghalen">×</button></span>`).join('');
    vulFotos(el);
  }
  async function bewaarNotitie(){
    const tekst = dlg.querySelector('#rgdTekst').value.trim(), af = dlg.querySelector('#rgdAf').checked, r = schrijf();
    let q = r.punten.find(x => x.id === bezig.id);
    if (!q && !tekst && !bezig.fotos.length) return true;   // niets ingevuld: geen lege bevinding
    // eerst de nieuwe foto's in de aparte opslag; lukt dat niet, dan blijft het venster open (er gaat niets stil verloren)
    for (const f of bezig.fotos.filter(x => x.nieuw)){
      try { await Fotos.bewaar(PID(), f.id, f.blob, bezig.id); }
      catch(e){ if (e && e.name === 'QuotaExceededError') volTot = Date.now() + 60000;
        zeg((e && e.name === 'QuotaExceededError' ? 'De opslag van deze browser is vol: ' : 'Opslaan lukte niet: ') + 'de foto is niet bewaard. Download een reservekopie en maak ruimte.'); return false; }
      volTot = 0; URLS.set(f.id, f.url); f.nieuw = false;
    }
    if (!q){ q = {id: bezig.id, ronde: ronde().id, deel: deelId(), x: bezig.x, y: bezig.y, t: nu()}; if (bezig.item) q.item = bezig.item; r.punten.push(q); }
    const voor = fotoIds(q);
    q.tekst = tekst; const ids = bezig.fotos.map(f => f.id).filter(f => Fotos.geldig(f) || Fotos.isData(f)); if (ids.length) q.fotos = ids; else delete q.fotos;
    if (af && !q.af){ q.af = nu(); logboek('afgehandeld', q.id); }
    if (!af && q.af){ delete q.af; logboek('heropend', q.id); }
    q.w = nu(); opgeslagen(); teken(); paneel();
    await opruimen(voor.filter(f => !ids.includes(f)));
    return true;
  }
  // verkleinen en opnieuw opslaan als JPEG: kleiner, en zonder EXIF (geen GPS-plek, toestel of tijdstip in het bestand)
  function verklein(f){
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(f), img = new Image();
      img.onload = () => { try { const s = Math.min(1, MAX_FOTO / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); c.toBlob(b => b ? res(b) : rej(new Error('geen foto')), 'image/jpeg', 0.72); } catch(e){ URL.revokeObjectURL(url); rej(e); } };
      img.onerror = () => { URL.revokeObjectURL(url); rej(new Error('geen afbeelding')); };
      img.src = url;
    });
  }

  /* ---------- het paneel ---------- */
  let pan = null;
  function paneel(naarKeuze){
    if (!pan){ pan = document.createElement('aside'); pan.id = 'rgPaneel'; pan.className = 'rg-paneel'; pan.setAttribute('aria-label', 'Rondgang');
      const main = document.querySelector('.main'); (main || document.body).appendChild(pan);
      pan.addEventListener('click', klikPaneel); }
    if (!aan){ pan.innerHTML = ''; return; }
    const d = deelId(), rd = huidig(), lijst = deel() && !deel().calOnly ? items(deel()) : [], t = telling(rd, ontrDelen()), td = telling(rd, [deel()].filter(p => p && !p.calOnly));
    const af = rondes().filter(x => x.eind).slice().reverse();
    const open = punten().map((q, i) => [q, i]).filter(([q]) => !q.af);
    const groepen = {}; for (const it of lijst) (groepen[it.groep] = groepen[it.groep] || []).push(it);
    let h = `<div class="rg-kop"><button type="button" class="rg-greep" data-rga="klein" aria-label="Paneel kleiner of groter" title="Kleiner / groter"></button>
      <div class="rg-titel"><b>Rondgang</b><small>${rd ? 'Bezig sinds ' + dag(rd.start) + ', ' + tijd(rd.start) : 'Vink het eerste onderdeel af om te beginnen'}</small></div>
      <button type="button" class="btn rg-x" data-rga="stop" title="Rondgang sluiten (het afvinken blijft bewaard)" aria-label="Rondgang sluiten">×</button></div>
      <div class="rg-tel" id="rgTel"><span class="rg-balkje"><i style="width:${t.totaal ? (t.ok / t.totaal * 100).toFixed(1) : 0}%" class="ok"></i><i style="width:${t.totaal ? (t.afw / t.totaal * 100).toFixed(1) : 0}%" class="afw"></i></span>
      <span><b>${t.ok + t.afw}</b> van ${t.totaal} gecontroleerd${t.afw ? ` · <b class="rg-rood">${t.afw} afwijking${t.afw === 1 ? '' : 'en'}</b>` : ''}${ontrDelen().length > 1 && deel() ? ` <small>(${esc(deel().name || '')}: ${td.ok + td.afw} van ${td.totaal})</small>` : ''}</span></div>
      <div class="rg-acties"><button type="button" class="btn${plaatsen ? ' on' : ''}" data-rga="plaats" aria-pressed="${plaatsen}">${plaatsen ? 'Tik op de kaart…' : '+ Bevinding op de kaart'}</button>
      ${rd ? '<button type="button" class="btn primary" data-rga="afronden">Afronden</button>' : ''}</div>
      ${melding ? `<p class="note warn rg-melding">${esc(melding)}</p>` : ''}`;
    melding = '';
    h += '<div class="rg-lijst">';
    if (deel() && deel().calOnly) h += '<p class="muted">Dit gebouwdeel staat alleen op de brandweerplattegrond en hoort niet bij de rondgang.</p>';
    else if (!lijst.length) h += '<p class="muted">Op dit gebouwdeel staat nog niets om te controleren.</p>';
    for (const g of VOLG){ const l = groepen[g]; if (!l) continue;
      h += `<h4>${esc(g)}</h4><ul>` + l.map(it => { const s = vinkVan(rd, d, it.id), np = punten().filter(q => q.item === it.id && q.deel === d && !q.af).length;
        return `<li class="rg-it${keuze === it.id ? ' gekozen' : ''}" data-rgi="${esc(it.id)}" data-s="${s || 'open'}"><button type="button" class="rg-nm" data-rga="kies">${it.soort === 'sym' ? `<span class="rg-ic">${iconSVG(it.t)}</span>` : `<span class="rg-ic rg-${it.soort}"></span>`}<span>${esc(it.naam)}${np ? ` <b class="rg-rood" title="Open bevinding">●</b>` : ''}</span></button>`
          + `<span class="rg-vk"><button type="button" class="rg-ok${s === 'ok' ? ' on' : ''}" data-rga="ok" aria-pressed="${s === 'ok'}" title="In orde" aria-label="${esc(it.naam)}: in orde">✓</button><button type="button" class="rg-afw${s === 'afw' ? ' on' : ''}" data-rga="afw" aria-pressed="${s === 'afw'}" title="Afwijking" aria-label="${esc(it.naam)}: afwijking">!</button></span></li>`; }).join('') + '</ul>';
    }
    h += '</div>';
    h += `<h4>Open punten <small>(${open.length})</small></h4>`;
    h += open.length ? '<ul class="rg-punten">' + open.map(([q, i]) => { const dl = DATA.parts.find(x => x.id === q.deel), nf = fotoIds(q).length;
      return `<li><button type="button" data-rgp="${esc(q.id)}"><span class="rg-nr">${i + 1}</span><span>${esc(q.tekst || (nf ? 'Foto' : '(zonder tekst)'))}<small>${esc(dl ? dl.name : '?')} · ${dag(q.t)}${nf ? ' · ' + nf + ' foto' + (nf === 1 ? '' : "'s") : ''}</small></span></button></li>`; }).join('') + '</ul>' : '<p class="muted">Geen open punten.</p>';
    if (af.length){
      h += '<h4>Eerdere rondgangen</h4><ul class="rg-eerder">' + af.slice(0, 12).map(x => { const tt = telling(x);
        return `<li><span><b>${dag(x.eind)}</b>${x.door ? ' · ' + esc(x.door) : ''}<small>${tt.ok} in orde · ${tt.afw} afwijking${tt.afw === 1 ? '' : 'en'} · ${tt.open} niet gecontroleerd</small></span><button type="button" class="btn" data-rgv="${esc(x.id)}">Verslag</button></li>`; }).join('') + '</ul>';
    }
    if (rd) h += `<p class="rg-voet"><button type="button" class="btn" data-rgv="${esc(rd.id)}">Tussenstand (verslag tot nu toe)</button></p>`;
    pan.innerHTML = h;
    if (naarKeuze){ const li = pan.querySelector('.rg-it.gekozen'); if (li){ pan.classList.remove('klein'); li.scrollIntoView({block: 'nearest'}); } }
  }
  function klikPaneel(ev){
    const v = ev.target.closest('[data-rgv]'); if (v){ verslag(v.dataset.rgv); return; }
    const pp = ev.target.closest('[data-rgp]'); if (pp){ const q = punten().find(x => x.id === pp.dataset.rgp); if (!q) return; naarDeel(q.deel); notitie({punt: q}); return; }
    const b = ev.target.closest('[data-rga]'); if (!b) return; const a = b.dataset.rga;
    if (a === 'stop') return stop();
    if (a === 'klein'){ pan.classList.toggle('klein'); requestAnimationFrame(() => render()); return; }
    if (a === 'plaats'){ plaatsen = !plaatsen; keuze = null; teken(); paneel(); return; }
    if (a === 'afronden') return afronden();
    const li = b.closest('[data-rgi]'); if (!li) return; const id = li.dataset.rgi;
    if (a === 'kies'){ keuze = keuze === id ? null : id; teken(); paneel(); return; }
    keuze = id; actie(a, id);
  }
  function naarDeel(id){ const i = DATA.parts.findIndex(x => x.id === id); if (i < 0 || i === cur) return; const t = document.querySelector(`#tabs .tab[data-i="${i}"]`); if (t) t.click(); }

  /* ---------- afronden ---------- */
  let dlgA = null;
  function afronden(){
    const rd = huidig(); if (!rd) return;
    if (!dlgA){ dlgA = document.createElement('dialog'); dlgA.id = 'dlgRgAf'; dlgA.className = 'rg-dlg';
      dlgA.innerHTML = `<form method="dialog" class="rg-vorm"><div class="rg-inhoud"><h3>Rondgang afronden</h3><p id="rgaSam"></p>
        <label class="rg-l" for="rgaDoor">Gelopen door</label><input type="text" id="rgaDoor" autocomplete="name" placeholder="Naam">
        <p class="muted rg-klein">Het verslag wordt nu vastgelegd zoals het is, met een controlegetal. Wat je daarna aan de bevindingen doet, komt er apart bij.</p></div>
        <div class="row rg-knoppen"><span class="rg-ruimte"></span><button type="button" class="btn" id="rgaNee">Nog niet</button><button type="submit" class="btn primary">Afronden</button></div></form>`;
      document.body.appendChild(dlgA); dlgA.querySelector('#rgaNee').onclick = () => dlgA.close();
      dlgA.querySelector('form').onsubmit = async ev => { ev.preventDefault(); const h = huidig(); if (h){ const door = dlgA.querySelector('#rgaDoor').value.trim();
        h.eind = nu(); h.plan = planNu(); if (door) h.door = door; try { localStorage.setItem('opg-rondgang-door', door); } catch(e){}
        await vastleggen(h); opgeslagen(); melding = ''; } dlgA.close(); keuze = null; teken(); paneel(); }; }
    const t = telling(rd, ontrDelen()), open = punten().filter(q => !q.af).length;
    dlgA.querySelector('#rgaSam').textContent = `${t.ok} in orde, ${t.afw} met een afwijking, ${t.open} niet gecontroleerd. ${open} open punt${open === 1 ? '' : 'en'}.` + (t.open ? ' Wat niet is gecontroleerd, staat zo in het verslag.' : '');
    let door = rd.door || ''; if (!door) try { door = localStorage.getItem('opg-rondgang-door') || ''; } catch(e){}
    dlgA.querySelector('#rgaDoor').value = door; dlgA.showModal();
  }

  /* ---------- verslag (afdrukken of als PDF bewaren) ---------- */
  // afgerond: alleen uit de momentopname (met controle); bezig: een tussenstand uit wat er nu is
  async function verslagHTML(id){
    const rd = rondes().find(x => x.id === id); if (!rd) return '';
    let V = rd.verslag, controle = '', fotoFout = 0;
    if (rd.eind && V){ const s = await som(V); controle = rd.controle && s === rd.controle ? 'klopt' : 'anders';
      // de foto's zelf: dezelfde bytes als bij afronden?
      for (const q of V.punten || []) if (Array.isArray(q.fotoSom)) for (let i = 0; i < (q.fotos || []).length; i++){ if (q.fotoSom[i] && await fotoSom(q.fotos[i]) !== q.fotoSom[i]) fotoFout++; }
      if (fotoFout && controle === 'klopt') controle = 'fotos'; }
    else { const tmp = {id: rd.id, start: rd.start, eind: rd.eind, vinkjes: rd.vinkjes || {}, plan: rd.plan || planNu(), door: rd.door}; await vastleggen(tmp, false, true); V = tmp.verslag;
      if (rd.eind) controle = 'ontbreekt'; }
    const S = DATA.settings || {}, pl = V.plan || {}, t = V.telling;
    const bedrijf = String(S.bedrijf || '').trim() || 'Plattegrond';
    const status = pl.status === 'vastgesteld' ? `Vastgesteld${pl.versie ? ', versie ' + pl.versie : ''}${pl.datum ? ' (' + Revisie.dag(pl.datum) + ')' : ''}` : `Concept${pl.versie ? ', versie ' + pl.versie : ''}`;
    const st = s => s === 'ok' ? '<td class="ok">In orde</td>' : s === 'afw' ? '<td class="afw">Afwijking</td>' : '<td class="open">Niet gecontroleerd</td>';
    const fontURL = location.origin + location.pathname.replace(/[^/]*$/, '') + 'fonts/nunito-latin-wght-normal.woff2';
    let h = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Rondgang ${esc(bedrijf)} ${esc(String(V.eind || V.start || '').slice(0, 10))}</title><style>
      @font-face{font-family:Nunito;font-weight:200 1000;src:url(${esc(fontURL)}) format("woff2")}
      body{font:13px/1.4 Nunito,Arial,Helvetica,sans-serif;color:#1d2329;margin:24px}h1{font-size:20px;margin:0 0 4px;color:#0E5A3C}h2{font-size:15px;margin:22px 0 6px;color:#0E5A3C}
      table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #dde2e7;padding:4px 6px;text-align:left;vertical-align:top}th{font-size:11.5px;color:#4a545e}
      td.ok{color:#1f8a4c;font-weight:700}td.afw{color:#c62828;font-weight:700}td.open{color:#7b858f}.meta{width:auto}.meta td{border:0;padding:1px 16px 1px 0}.foto{max-width:220px;max-height:165px;margin:4px 6px 0 0;border:1px solid #dde2e7}
      .klein{color:#7b858f;font-size:11.5px}.let{border:2px solid #c62828;color:#c62828;padding:6px 10px;font-weight:700}.tussen{border:2px solid #d97706;color:#8a4b00;padding:6px 10px}
      .getal{border:1.5px solid #0E5A3C;border-radius:6px;padding:8px 12px;margin:12px 0}.getal code{display:block;font:600 13px/1.5 ui-monospace,Consolas,monospace;word-break:break-all;margin:2px 0 4px}.getal .ok{color:#1f8a4c}.getal p{margin:0}
      @media print{body{margin:12mm}h2{break-after:avoid}tr{break-inside:avoid}}</style></head><body>
      <h1>Rondgang ${esc(bedrijf)}</h1>`;
    if (!rd.eind) h += '<p class="tussen">Tussenstand: deze rondgang is nog niet afgerond. Het definitieve verslag wordt vastgelegd bij afronden.</p>';
    if (controle === 'anders') h += '<p class="let">Let op: de inhoud van dit verslag klopt niet meer met het controlegetal van het afronden. Het is daarna gewijzigd.</p>';
    if (controle === 'fotos') h += `<p class="let">Let op: ${fotoFout === 1 ? 'een foto ontbreekt of is' : fotoFout + ' foto\'s ontbreken of zijn'} na het afronden veranderd (de inhoud klopt niet meer met wat bij afronden is vastgelegd).</p>`;
    if (controle === 'ontbreekt') h += '<p class="let">Let op: verslag ontbreekt of is gewijzigd. De momentopname van het afronden is er niet (meer), dus het controlegetal klopt niet meer. Hieronder staat de stand volgens de huidige gegevens; dat is geen verslag van de rondgang.</p>';
    h += `<table class="meta"><tr><td>Begonnen</td><td>${dag(V.start)}, ${tijd(V.start)}</td></tr>
      <tr><td>Afgerond</td><td>${rd.eind ? dag(V.eind) + ', ' + tijd(V.eind) : 'nog niet afgerond'}</td></tr><tr><td>Gelopen door</td><td>${esc(V.door || '—')}</td></tr>
      <tr><td>Plattegrond</td><td>${esc(status)}</td></tr><tr><td>Resultaat</td><td>${t.ok} in orde · ${t.afw} afwijking${t.afw === 1 ? '' : 'en'} · ${t.open} niet gecontroleerd</td></tr>
      </table>`;
    if (rd.eind && rd.controle) h += `<div class="getal"><div>Controlegetal${controle === 'klopt' ? ' <b class="ok">klopt</b>' : ''}</div><code>${esc(rd.controle)}</code>
      <p class="klein">Het controlegetal laat zien of dit verslag na het afronden per ongeluk is veranderd. Het is geen bewijs tegen opzettelijk wijzigen: bewaar daarvoor dit verslag als PDF of afdruk, of noteer het getal ergens anders (bijvoorbeeld in het logboek van de BHV).${V.achteraf ? ' Vastgelegd bij het overzetten uit de vorige versie van de app.' : ''}</p></div>`;
    const perDeel = {}; for (const x of V.items) (perDeel[x.deel] = perDeel[x.deel] || {naam: x.deelNaam, l: []}).l.push(x);
    for (const g of Object.values(perDeel)) h += `<h2>${esc(g.naam || 'Gebouwdeel')}</h2><table><tr><th>Onderdeel</th><th>Soort</th><th>Resultaat</th><th>Wanneer</th></tr>`
      + g.l.map(x => `<tr><td>${esc(x.naam)}</td><td>${esc(x.groep)}</td>${st(x.s)}<td class="klein">${x.s && x.t ? tijd(x.t) : ''}</td></tr>`).join('') + '</table>';
    h += '<h2>Bevindingen</h2>' + (V.punten.length ? '<table><tr><th>Nr</th><th>Waar</th><th>Bevinding</th><th>Status bij afronden</th></tr>' + V.punten.map(q =>
      `<tr><td>${esc(q.nr)}</td><td>${esc(q.deelNaam || '?')}${q.itemNaam ? '<br><span class="klein">' + esc(q.itemNaam) + '</span>' : ''}</td><td>${esc(q.tekst)}${(q.fotos || []).map(f => `<br><img class="foto" data-foto="${esc(f)}" alt="Foto">`).join('')}</td><td>${q.af ? 'Afgehandeld ' + dag(q.af) : 'Open'}<br><span class="klein">gemeld ${dag(q.t)}</span></td></tr>`).join('') + '</table>' : '<p>Geen bevindingen.</p>');
    if (rd.eind){ const ids = new Set(V.punten.map(q => q.id)), na = (lees().log || []).filter(e => ids.has(e.punt) && e.t > V.eind);
      if (na.length) h += '<h2>Na het afronden</h2><table><tr><th>Datum</th><th>Nr</th><th>Wat</th></tr>' + na.map(e => `<tr><td>${dag(e.t)}, ${tijd(e.t)}</td><td>${esc((V.punten.find(q => q.id === e.punt) || {}).nr || '')}</td><td>${e.soort === 'afgehandeld' ? 'Afgehandeld' : e.soort === 'heropend' ? 'Weer open' : e.soort === 'verwijderd' ? 'Verwijderd' : esc(e.soort)}</td></tr>`).join('') + '</table><p class="klein">Dit staat los van het verslag hierboven; dat blijft zoals het bij afronden was.</p>'; }
    const uit = V.uitgesloten || [];
    h += '<h2>Niet in deze rondgang</h2>' + (uit.length ? '<ul>' + uit.map(u => `<li>${esc(uitTekst(u))}</li>`).join('') + '</ul>' : '<p>Niets: alle onderdelen van de ontruimingsplattegrond zijn meegenomen.</p>');
    h += `<p class="klein" style="margin-top:24px">Gemaakt met Spirix Plattegrond. Dit verslag hoort bij de plattegrond zoals hierboven vermeld; afvinken verandert de plattegrond niet.</p></body></html>`;
    return h;
  }
  async function verslag(id){
    const w = window.open('', '_blank'); if (!w){ melding = 'Het verslag kon niet worden geopend: sta pop-ups toe voor deze pagina.'; paneel(); return; }
    try { w.document.body.textContent = 'Verslag wordt gemaakt…'; } catch(e){}
    const html = await verslagHTML(id); if (!html){ w.close(); return; }
    w.document.open(); w.document.write(html); w.document.close();
    await vulFotos(w.document);
    setTimeout(() => { try { w.focus(); w.print(); } catch(e){} }, 400);
  }

  /* ---------- aan en uit ---------- */
  function start(vm){
    if (aan) return;
    if (MODE === 'cal' || !$('#home').hidden) try { setMode('ontr'); } catch(e){}
    aan = true; plaatsen = false; keuze = null; laatsteDeel = deelId();
    vorigeVM = vm === undefined ? VIEWMODE : vm; if (!VIEWMODE) setViewMode(true, true); sel = []; drag = null;
    try { if (typeof WERKRUIMTE !== 'undefined'){ WERKRUIMTE.zet('links', false); WERKRUIMTE.zet('rechts', false); } } catch(e){}   // eslint-disable-line no-undef
    document.body.classList.add('rondgang'); knop.setAttribute('aria-pressed', 'true');
    try { sessionStorage.setItem(SESSIE(), JSON.stringify({vm: vorigeVM})); } catch(e){}
    paneel(); requestAnimationFrame(() => { try { fit(); } catch(e){} render(); });
  }
  function stop(){
    if (!aan) return; aan = false; plaatsen = false; keuze = null;
    try { sessionStorage.removeItem(SESSIE()); } catch(e){}
    document.body.classList.remove('rondgang'); knop.setAttribute('aria-pressed', 'false'); paneel(); teken();
    if (vorigeVM === false && VIEWMODE) setViewMode(false, true); vorigeVM = null;
    requestAnimationFrame(() => { try { fit(); } catch(e){} render(); });
  }
  new MutationObserver(() => { if (aan && !document.body.classList.contains('viewmode')){ vorigeVM = null; stop(); } }).observe(document.body, {attributes: true, attributeFilter: ['class']});
  document.addEventListener('keydown', ev => {
    if (!aan || ev.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    const t = ev.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (plaatsen || keuze){ plaatsen = false; keuze = null; teken(); paneel(); }
  });

  const knop = document.createElement('button'); knop.type = 'button'; knop.className = 'btn rg-knop'; knop.id = 'bRondgang'; knop.setAttribute('aria-pressed', 'false');
  knop.title = 'Rondgang op locatie: blusmiddelen, uitgangen, ophanglocaties en vluchtroutes afvinken'; knop.setAttribute('aria-label', 'Rondgang');
  knop.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 4h6v3H9z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 13.5l2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="bt">Rondgang</span>';
  knop.onclick = () => { if (aan) stop(); else start(); };
  { const vm = document.querySelector('.top .vmode'); if (vm) vm.insertAdjacentElement('beforebegin', knop); }

  try { const rc = renderCanvas; renderCanvas = function(){ const r = rc.apply(this, arguments); try { teken(); } catch(e){} return r; }; } catch(e){}   // eslint-disable-line no-global-assign

  /* ---------- twee tabbladen ----------
     Samenvoegen zonder iets kwijt te raken: rondes en bevindingen per id; per vinkje (ook weggehaald) en per bevinding geldt de
     laatste wijziging; wat verwijderd is, blijft weg; het logboek van allebei. Is een rondgang aan de ene kant afgerond, dan blijft
     dat (met zijn momentopname); vinkjes van de andere kant van ná het afronden komen in een nieuwe rondgang. */
  function samengevoegd(A, B){
    const a = A && typeof A === 'object' ? kopie(A) : leeg(), b = B && typeof B === 'object' ? kopie(B) : leeg();
    for (const x of [a, b]) for (const k of ['rondes', 'punten', 'weg', 'log']) if (!Array.isArray(x[k])) x[k] = [];
    const uit = leeg(), weg = new Set([...a.weg, ...b.weg]); uit.weg = [...weg];
    const lk = new Set(); for (const e of [...a.log, ...b.log]){ const k = e.t + '|' + e.soort + '|' + e.punt; if (!lk.has(k)){ lk.add(k); uit.log.push(e); } }
    uit.log.sort((x, y) => (x.t < y.t ? -1 : 1));
    const voegVink = (doel, bron) => { for (const [d, v] of Object.entries(bron || {})){ doel[d] = doel[d] || {}; for (const [id, x] of Object.entries(v || {})) if (!doel[d][id] || (x.t || '') > (doel[d][id].t || '')) doel[d][id] = x; } };
    const na = {};
    for (const o of [...a.rondes, ...b.rondes]){
      let m = uit.rondes.find(x => x.id === o.id);
      if (!m){ m = kopie(o); m.vinkjes = {}; uit.rondes.push(m); }
      if (o.eind && (!m.eind || o.eind < m.eind)){ for (const k of ['eind', 'door', 'plan', 'verslag', 'controle']) if (o[k] !== undefined) m[k] = o[k]; }
      voegVink(m.vinkjes, o.vinkjes);
    }
    // vinkjes van na het afronden, en vinkjes die (in een ander tabblad) gezet zijn maar niet in de momentopname van het afronden
    // staan: niet stil in de afgeronde rondgang (het verslag toont ze niet), maar naar een rondgang die bezig is
    for (const m of uit.rondes){ if (!m.eind) continue;
      const vast = new Map(((m.verslag && m.verslag.items) || []).map(x => [x.deel + '|' + x.id, x]));
      for (const [d, v] of Object.entries(m.vinkjes)) for (const [id, x] of Object.entries(v)){
        const sn = m.verslag ? vast.get(d + '|' + id) : null, anders = m.verslag && (sn ? (sn.s || '') !== (x.s || '') : !!x.s);
        if ((x.t || '') > m.eind || anders){ if (x.s) (na[d] = na[d] || {})[id] = x; v[id] = sn && sn.s ? {s: sn.s, t: sn.t} : undefined; if (!v[id]) delete v[id]; } } }
    const open = uit.rondes.filter(x => !x.eind).sort((x, y) => (x.start < y.start ? -1 : 1));
    if (open.length > 1) for (const x of open.slice(1)){ voegVink(open[0].vinkjes, x.vinkjes); for (const q of [...a.punten, ...b.punten]) if (q.ronde === x.id) q.ronde = open[0].id; uit.rondes.splice(uit.rondes.indexOf(x), 1); }
    if (Object.keys(na).length){ let h = open[0]; if (!h){ const t0 = Object.values(na).flatMap(v => Object.values(v).map(x => x.t)).sort()[0] || nu(); h = {id: nid('rg'), start: t0, plan: planNu(), vinkjes: {}}; uit.rondes.push(h); } voegVink(h.vinkjes, na); }
    // verwijderd in het ene tabblad, bewerkt in het andere: het laatste wint (de tijd van verwijderen staat in het logboek)
    const wegT = new Map(); for (const e of uit.log) if (e.soort === 'verwijderd' && (e.t || '') > (wegT.get(e.punt) || '')) wegT.set(e.punt, e.t || '');
    for (const q of [...a.punten, ...b.punten]) if (weg.has(q.id) && wegT.has(q.id) && (q.w || q.t || '') > wegT.get(q.id)){ weg.delete(q.id); uit.weg = uit.weg.filter(x => x !== q.id); }
    const ps = new Map();
    for (const q of [...a.punten, ...b.punten]){ if (weg.has(q.id)) continue; const o = ps.get(q.id); if (!o || (q.w || q.t || '') > (o.w || o.t || '')) ps.set(q.id, q); }
    const volg = [...a.punten, ...b.punten].map(q => q.id).filter((id, i, l) => l.indexOf(id) === i && ps.has(id));
    uit.punten = volg.map(id => ps.get(id));
    return uit;
  }
  function samenvoegen(ander){
    const z = ander && ander.data && ander.data.rondgang; if (!z || typeof z !== 'object') return;
    DATA.rondgang = samengevoegd(DATA.rondgang, z);
    if (aan){ teken(); paneel(); }
  }

  /* ---------- in de tekentafel: de laatste rondgang bij een gebouwdeel (in plaats van "Nog niet gecontroleerd") ---------- */
  function deelStatus(p){
    if (!p || p.calOnly) return '';
    const l = rondes().filter(x => x.eind && x.verslag).sort((x, y) => (x.eind < y.eind ? 1 : -1))[0]; if (!l) return '';
    const its = l.verslag.items.filter(x => x.deel === p.id); if (!its.length) return '';
    const ok = its.filter(x => x.s === 'ok').length, afw = its.filter(x => x.s === 'afw').length, open = punten().filter(q => q.deel === p.id && !q.af).length;
    return `<div class="sec" style="padding:8px 14px"><p class="note${afw || open || ok < its.length ? ' warn' : ''}" style="margin:0;padding:5px 9px" title="Laatste afgeronde rondgang${l.door ? ', gelopen door ' + esc(l.door) : ''}"><b>Rondgang ${esc(dag(l.eind))}</b>: ${ok} van ${its.length} in orde${afw ? `, ${afw} afwijking${afw === 1 ? '' : 'en'}` : ''}${open ? ` · ${open} open punt${open === 1 ? '' : 'en'}` : ''}</p></div>`;
  }

  // na herladen (een ander tabblad bewaarde, of de pagina werd vernieuwd): verder in de rondgang
  setTimeout(() => {
    migreer().catch(e => console.warn('rondgang overzetten', e));
    let s = null; try { s = JSON.parse(sessionStorage.getItem(SESSIE()) || 'null'); } catch(e){}
    if (s && !aan) start(s.vm);
  }, 0);

  return {start, stop, get aan(){ return aan; }, items, telling, verslagHTML, samenvoegen, samengevoegd, actie, zetVink, deelStatus, uitgesloten,
    get keuze(){ return keuze; }, set keuze(v){ keuze = v; teken(); paneel(); }, _verklein: verklein, _migreer: migreer};
})();
