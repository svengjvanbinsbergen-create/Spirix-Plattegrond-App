"use strict";
/* Spirix Plattegrond · rondgang op locatie
   Met de tablet langs de blusmiddelen, uitgangen, ophanglocaties en vluchtroutes: per onderdeel aanvinken dat het er is en klopt
   (In orde) of dat er iets mis is (Afwijking), en een bevinding met foto vastpinnen op een plek op de kaart. Na afloop: een lijst
   met openstaande punten, en per rondgang een datum, wie hem liep en een verslag om af te drukken of als PDF te bewaren.
   - Alles staat in DATA.rondgang, naast de plattegronden: buiten de vingerafdruk (Revisie.hash kijkt alleen naar settings en parts)
     en buiten Ongedaan maken. Afvinken maakt van een vastgesteld plan dus nooit een concept, en de opslag van de vastgestelde
     inhoud blijft precies gelijk (status.js opslagVorm neemt alles buiten settings en parts uit de tekentafel over).
   - De kaart staat tijdens de rondgang op Bekijken: slepen verschuift de kaart, er kan niets per ongeluk verschuiven.
   - Werkt zonder internet: alles staat in de browser (IndexedDB); sw.js bewaart de app zelf voor gebruik zonder verbinding.
   - Foto's: verkleind (hooguit 1280 px) en opnieuw opgeslagen als JPEG, dus zonder EXIF (geen GPS-plek of toestel). Ze staan
     alleen in deze browser en in een reservekopie. Centrale opslag: zie verbeterloop/ontwerp-fotoopslag.md (nog niet gebouwd).
   DATA.rondgang = {v: 1, rondes: [{id, start, eind?, door?, plan: {status, versie, datum}, vinkjes: {deelId: {itemId: {s: 'ok'|'afw', t}}}}],
                    punten: [{id, ronde, deel, x, y, item?, tekst, fotos?: [dataURL], t, w, af?}], weg: [punt-id]}
   Draait na js/werkruimte.js. */
/* global DATA, P, cv, cur, MODE, sel:writable, drag:writable, VIEWMODE, setViewMode, renderCanvas:writable, kpx, toMapF, mapCTM, ICONS, iconSVG, Revisie, markDirty, fit, render */
const RONDGANG = (() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const nu = () => new Date().toISOString();
  const nid = k => k + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const dag = iso => { try { return new Date(iso).toLocaleDateString('nl-NL', {day: 'numeric', month: 'long', year: 'numeric'}); } catch(e){ return iso || ''; } };
  const tijd = iso => { try { return new Date(iso).toLocaleTimeString('nl-NL', {hour: '2-digit', minute: '2-digit'}); } catch(e){ return ''; } };
  const GROEP = {Vluchten: 'Uitgangen en verzamelplaats', Brand: 'Blusmiddelen en brandmelders', EHBO: 'EHBO en AED', 'Afsluiters & schakelaars': 'Afsluiters en schakelaars', Gevaar: 'Gevaarlijke stoffen', Overig: 'Overig', Brandweer: 'Voor de brandweer'};
  const VOLG = [...Object.values(GROEP), 'Ophanglocaties', 'Vluchtroutes'];
  const MAX_FOTO = 1280, MAX_FOTOS = 4;
  let aan = false, plaatsen = false, keuze = null, vorigeVM = null, laatsteDeel = null, melding = '';

  /* ---------- gegevens ---------- */
  // alleen lezen: geen lege rondgang aanmaken (dan verandert er niets aan wat er wordt bewaard)
  const lees = () => { const r = DATA.rondgang; return r && typeof r === 'object' ? r : {v: 1, rondes: [], punten: [], weg: []}; };
  function schrijf(){
    let r = DATA.rondgang; if (!r || typeof r !== 'object') r = DATA.rondgang = {v: 1, rondes: [], punten: [], weg: []};
    if (!Array.isArray(r.rondes)) r.rondes = []; if (!Array.isArray(r.punten)) r.punten = []; if (!Array.isArray(r.weg)) r.weg = [];
    return r;
  }
  const rondes = () => Array.isArray(lees().rondes) ? lees().rondes : [];
  const punten = () => Array.isArray(lees().punten) ? lees().punten : [];
  const huidig = () => rondes().find(x => !x.eind) || null;
  const deelId = () => DATA.parts[cur] && DATA.parts[cur].id;
  function planNu(){ const v = Revisie.van(DATA.settings); return Object.assign({status: v.status}, v.versie ? {versie: v.versie} : {}, v.datum ? {datum: v.datum} : {}); }
  // de rondgang die bezig is; bij het eerste vinkje of de eerste notitie begint er een
  function ronde(){
    const r = schrijf(); let h = r.rondes.find(x => !x.eind);
    if (!h){ h = {id: nid('rg'), start: nu(), plan: planNu(), vinkjes: {}}; r.rondes.push(h); }
    if (!h.vinkjes || typeof h.vinkjes !== 'object') h.vinkjes = {};
    return h;
  }
  const opgeslagen = () => { try { markDirty(); } catch(e){} };

  // wat er op dit gebouwdeel te controleren is (in de volgorde van de lijst)
  function items(p, voorCal){
    const cal = voorCal === undefined ? MODE === 'cal' : voorCal, uit = [];
    for (const s of p.symbols || []){ const ic = ICONS[s.t]; if (!ic || (!cal && ic.g === 'Brandweer')) continue;
      uit.push({id: s.id, soort: 'sym', t: s.t, naam: ic.n, groep: GROEP[ic.g] || 'Overig', x: s.x, y: s.y}); }
    for (const l of p.locations || []) uit.push({id: l.id, soort: 'loc', naam: 'Plattegrond bij ' + (l.name ? '"' + l.name + '"' : 'ophanglocatie'), groep: 'Ophanglocaties', x: l.x, y: l.y});
    if (!cal) (p.routes || []).forEach((r, i) => { if (!Array.isArray(r.pts) || !r.pts.length) return; const m = midden(r.pts);
      uit.push({id: r.id, soort: 'route', naam: 'Vluchtroute ' + (i + 1) + ' vrij en begaanbaar', groep: 'Vluchtroutes', x: m[0], y: m[1], pts: r.pts}); });
    return uit.sort((a, b) => VOLG.indexOf(a.groep) - VOLG.indexOf(b.groep));
  }
  function midden(pts){ let L = 0; for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    let r = L / 2; for (let i = 1; i < pts.length; i++){ const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (r <= l && l){ const f = r / l; return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f]; } r -= l; }
    return pts[0]; }
  const vinkVan = (rd, deel, id) => rd && rd.vinkjes && rd.vinkjes[deel] && rd.vinkjes[deel][id] ? rd.vinkjes[deel][id].s : '';
  function telling(rd, delen){
    const t = {ok: 0, afw: 0, open: 0, totaal: 0};
    for (const p of delen){ for (const it of items(p, false)){ t.totaal++; const s = vinkVan(rd, p.id, it.id); if (s === 'ok') t.ok++; else if (s === 'afw') t.afw++; else t.open++; } }
    return t;
  }
  const ontrDelen = () => DATA.parts.filter(p => !p.calOnly);

  function zetVink(id, s){
    const rd = ronde(), d = deelId(); rd.vinkjes[d] = rd.vinkjes[d] || {};
    if (!s || vinkVan(rd, d, id) === s) delete rd.vinkjes[d][id]; else rd.vinkjes[d][id] = {s, t: nu()};
    if (!Object.keys(rd.vinkjes[d]).length) delete rd.vinkjes[d];
    opgeslagen();
  }

  /* ---------- op de kaart ---------- */
  function laag(){
    if (!aan) return '';
    const p = P(), k = kpx(), rd = huidig(), d = deelId(); let h = '<g id="RG" style="pointer-events:none">';
    for (const it of items(p)){
      const s = vinkVan(rd, d, it.id), x = it.x + 17 * k, y = it.y - 17 * k, r = 9.5 * k;
      if (keuze === it.id) h += `<circle cx="${it.x}" cy="${it.y}" r="${30 * k}" fill="rgba(30,102,245,.08)" stroke="#1e66f5" stroke-width="${3 * k}"/>`;
      h += `<g class="rg-b" data-rg="${esc(it.id)}" data-s="${s || 'open'}"><circle cx="${x}" cy="${y}" r="${r}" fill="${s === 'ok' ? '#1f8a4c' : s === 'afw' ? '#c62828' : '#fff'}" stroke="${s ? '#fff' : '#7b858f'}" stroke-width="${2 * k}"/>`;
      if (s === 'ok') h += `<path d="M${x - 4.5 * k} ${y}l${3 * k} ${3.2 * k} ${6 * k} -${6.5 * k}" fill="none" stroke="#fff" stroke-width="${2.4 * k}" stroke-linecap="round" stroke-linejoin="round"/>`;
      if (s === 'afw') h += `<path d="M${x} ${y - 5 * k}v${6 * k}M${x} ${y + 4.2 * k}v${0.4 * k}" stroke="#fff" stroke-width="${2.6 * k}" stroke-linecap="round"/>`;
      h += '</g>';
    }
    punten().filter(q => q.deel === d).forEach(q => {
      const n = punten().indexOf(q) + 1, [x, y] = spot(q, k), kl = q.af ? '#7b858f' : '#d97706';
      h += `<g class="rg-pin" data-pin="${esc(q.id)}" data-af="${q.af ? 1 : 0}"><path d="M${x} ${y}c${-3 * k} ${-7 * k} ${-11 * k} ${-11 * k} ${-11 * k} ${-20 * k}a${11 * k} ${11 * k} 0 1 1 ${22 * k} 0c0 ${9 * k} ${-8 * k} ${13 * k} ${-11 * k} ${20 * k}z" fill="${kl}" stroke="#fff" stroke-width="${2 * k}"/>`
        + `<text x="${x}" y="${y - 16.5 * k}" text-anchor="middle" font-size="${11 * k}" font-weight="700" fill="#fff" font-family="Arial,sans-serif">${n}</text></g>`;
    });
    return h + '</g>';
  }
  // een bevinding bij een onderdeel staat links boven het symbool (rechts boven staat het vinkje), een losse bevinding precies op de plek
  const spot = (q, k) => q.item ? [q.x - 17 * k, q.y - 8 * k] : [q.x, q.y];
  function teken(){
    const R = cv.querySelector('#R'); if (!R) return;
    const oud = R.querySelector('#RG'); if (oud) oud.remove();
    if (aan) R.insertAdjacentHTML('beforeend', laag());
    plaatsBalk();
    if (aan && laatsteDeel !== deelId()){ laatsteDeel = deelId(); keuze = null; paneel(); }
  }
  // wat ligt er onder de vinger (in kaartpixels, met een ruime marge voor een vinger)
  function raak(q){
    const k = kpx(), p = P(), d = deelId();
    let best = null, bd = Infinity;
    for (const pt of punten()){ if (pt.deel !== d) continue; const [sx, sy] = spot(pt, k), a = Math.hypot(q[0] - sx, q[1] - (sy - 20 * k)); if (a < 20 * k && a < bd){ best = {pin: pt}; bd = a; } }
    if (best) return best;
    const sz = Math.max(24 * k, ((DATA.settings && DATA.settings.iconSize) || 56) * 0.6);
    for (const it of items(p)){
      let a;
      if (it.soort === 'route'){ a = Infinity; for (let i = 1; i < it.pts.length; i++) a = Math.min(a, lijn(q, it.pts[i - 1], it.pts[i])); if (a > 16 * k) continue; a += 8 * k; }   // een symbool op de route gaat voor
      else { a = Math.hypot(q[0] - it.x, q[1] - it.y); if (a > sz) continue; }
      if (a < bd){ best = {item: it}; bd = a; }
    }
    return best;
  }
  function lijn(q, A, B){ const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy || 1, f = Math.max(0, Math.min(1, ((q[0] - A[0]) * dx + (q[1] - A[1]) * dy) / L2)); return Math.hypot(q[0] - A[0] - f * dx, q[1] - A[1] - f * dy); }

  // tikken (niet slepen of knijpen): kiezen, of een notitie neerzetten
  let neer = null; const vingers = new Set();
  cv.addEventListener('pointerdown', ev => { vingers.add(ev.pointerId); neer = aan && vingers.size === 1 ? {x: ev.clientX, y: ev.clientY, t: performance.now(), id: ev.pointerId} : null; });
  cv.addEventListener('pointercancel', ev => { vingers.delete(ev.pointerId); neer = null; });
  cv.addEventListener('pointerup', ev => {
    vingers.delete(ev.pointerId); const n = neer; neer = null;
    if (!aan || !n || n.id !== ev.pointerId || Math.hypot(ev.clientX - n.x, ev.clientY - n.y) > 8 || performance.now() - n.t > 900) return;
    const q = toMapF(ev);
    if (plaatsen){ plaatsen = false; paneel(); notitie({x: Math.round(q[0]), y: Math.round(q[1])}); return; }
    const r = raak(q);
    if (r && r.pin){ keuze = null; teken(); notitie({punt: r.pin}); return; }
    keuze = r && r.item ? r.item.id : null; teken(); paneel(true);
  });

  /* ---------- het balkje bij het gekozen onderdeel ---------- */
  let balk = null;
  function plaatsBalk(){
    const it = aan && keuze ? items(P()).find(x => x.id === keuze) : null;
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
    const it = items(P()).find(x => x.id === id); if (!it) return;
    if (wat === 'sluit'){ keuze = null; teken(); paneel(); return; }
    if (wat === 'ok'){ zetVink(id, 'ok'); }
    if (wat === 'afw'){ const was = vinkVan(huidig(), deelId(), id) === 'afw'; zetVink(id, 'afw');
      if (!was){ teken(); paneel(); const bestaand = punten().find(q => q.item === id && q.deel === deelId() && !q.af); notitie(bestaand ? {punt: bestaand} : {x: it.x, y: it.y, item: id}); return; } }
    if (wat === 'notitie'){ const bestaand = punten().find(q => q.item === id && q.deel === deelId() && !q.af); notitie(bestaand ? {punt: bestaand} : {x: it.x, y: it.y, item: id}); return; }
    teken(); paneel();
  }

  /* ---------- notitie (bevinding op een plek, met foto's) ---------- */
  let dlg = null, bezig = null;
  function notitie(o){
    if (!dlg){ dlg = document.createElement('dialog'); dlg.id = 'dlgRondgang'; dlg.className = 'rg-dlg';
      dlg.innerHTML = `<form method="dialog" class="dlg-b"><h3 id="rgdKop">Bevinding</h3><p class="muted" id="rgdWaar"></p>
        <label class="rg-l" for="rgdTekst">Wat zie je?</label><textarea id="rgdTekst" rows="4" placeholder="bijv. blusser hangt achter de deur, nooduitgang geblokkeerd door pallets"></textarea>
        <div class="rg-fotos" id="rgdFotos"></div>
        <label class="btn rg-foto"><input type="file" id="rgdFile" accept="image/*" multiple hidden>Foto toevoegen</label>
        <p class="muted rg-klein">Fotografeer geen personen. Foto's blijven in deze browser (en in een reservekopie); ze gaan nergens heen.</p>
        <label class="check"><input type="checkbox" id="rgdAf"> <span>Afgehandeld</span></label>
        <div class="row rg-knoppen"><button type="button" class="btn rg-weg" id="rgdWeg">Verwijderen</button><span class="rg-ruimte"></span><button type="button" class="btn" id="rgdNee">Annuleren</button><button type="submit" class="btn primary" id="rgdJa">Bewaren</button></div></form>`;
      document.body.appendChild(dlg);
      dlg.querySelector('#rgdNee').onclick = () => dlg.close();
      dlg.querySelector('#rgdFile').onchange = async ev => { const fs = [...ev.target.files]; ev.target.value = '';
        for (const f of fs){ if (bezig.fotos.length >= MAX_FOTOS){ melding = `Hooguit ${MAX_FOTOS} foto's per bevinding.`; break; } try { bezig.fotos.push(await verklein(f)); } catch(e){ melding = 'Deze foto kon niet worden gelezen.'; } }
        fotos(); };
      dlg.querySelector('#rgdFotos').onclick = ev => { const b = ev.target.closest('[data-fw]'); if (!b) return; bezig.fotos.splice(+b.dataset.fw, 1); fotos(); };
      dlg.querySelector('#rgdWeg').onclick = () => { const r = schrijf(), i = r.punten.findIndex(q => q.id === bezig.id); if (i >= 0){ r.punten.splice(i, 1); r.weg.push(bezig.id); opgeslagen(); } dlg.close(); teken(); paneel(); };
      dlg.querySelector('form').onsubmit = ev => { ev.preventDefault(); bewaarNotitie(); dlg.close(); };
    }
    const q = o.punt;
    bezig = q ? {id: q.id, nieuw: false, fotos: (q.fotos || []).slice()} : {id: nid('rp'), nieuw: true, fotos: [], x: o.x, y: o.y, item: o.item};
    const it = (q ? q.item : o.item) && items(P()).find(x => x.id === (q ? q.item : o.item));
    dlg.querySelector('#rgdKop').textContent = q ? 'Bevinding ' + (punten().indexOf(q) + 1) : 'Nieuwe bevinding';
    dlg.querySelector('#rgdWaar').textContent = (it ? it.naam + ' · ' : 'Op de kaart · ') + (DATA.parts[cur] ? DATA.parts[cur].name : '') + (q ? ' · ' + dag(q.t) + ' ' + tijd(q.t) : '');
    dlg.querySelector('#rgdTekst').value = q ? q.tekst || '' : '';
    dlg.querySelector('#rgdAf').checked = !!(q && q.af);
    dlg.querySelector('#rgdWeg').hidden = !q;
    fotos(); dlg.showModal();
    if (!q) dlg.querySelector('#rgdTekst').focus();
  }
  function fotos(){ dlg.querySelector('#rgdFotos').innerHTML = bezig.fotos.map((f, i) => `<span class="rg-ft"><img src="${f}" alt="Foto ${i + 1}"><button type="button" data-fw="${i}" aria-label="Foto ${i + 1} weghalen" title="Weghalen">×</button></span>`).join(''); }
  function bewaarNotitie(){
    const tekst = dlg.querySelector('#rgdTekst').value.trim(), af = dlg.querySelector('#rgdAf').checked, r = schrijf();
    let q = r.punten.find(x => x.id === bezig.id);
    if (!q){ if (!tekst && !bezig.fotos.length) return;   // niets ingevuld: geen lege bevinding
      q = {id: bezig.id, ronde: ronde().id, deel: deelId(), x: bezig.x, y: bezig.y, t: nu()}; if (bezig.item) q.item = bezig.item; r.punten.push(q); }
    q.tekst = tekst; if (bezig.fotos.length) q.fotos = bezig.fotos.slice(); else delete q.fotos;
    if (af && !q.af) q.af = nu(); if (!af) delete q.af;
    q.w = nu(); opgeslagen(); teken(); paneel();
  }
  // verkleinen en opnieuw opslaan als JPEG: kleiner, en zonder EXIF (geen GPS-plek, toestel of tijdstip in het bestand)
  function verklein(f){
    return new Promise((res, rej) => {
      const url = URL.createObjectURL(f), img = new Image();
      img.onload = () => { try { const s = Math.min(1, MAX_FOTO / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * s)); c.height = Math.max(1, Math.round(img.naturalHeight * s));
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url); res(c.toDataURL('image/jpeg', 0.72)); } catch(e){ URL.revokeObjectURL(url); rej(e); } };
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
    const p = P(), d = deelId(), rd = huidig(), lijst = items(p), t = telling(rd, ontrDelen()), td = telling(rd, [DATA.parts[cur]].filter(Boolean));
    const af = rondes().filter(x => x.eind).slice().reverse();
    const open = punten().filter(q => !q.af);
    const groepen = {}; for (const it of lijst) (groepen[it.groep] = groepen[it.groep] || []).push(it);
    let h = `<div class="rg-kop"><button type="button" class="rg-greep" data-rga="klein" aria-label="Paneel kleiner of groter" title="Kleiner / groter"></button>
      <div class="rg-titel"><b>Rondgang</b><small>${rd ? 'Bezig sinds ' + dag(rd.start) + ', ' + tijd(rd.start) : 'Vink het eerste onderdeel af om te beginnen'}</small></div>
      <button type="button" class="btn rg-x" data-rga="stop" title="Rondgang sluiten (het afvinken blijft bewaard)" aria-label="Rondgang sluiten">×</button></div>
      <div class="rg-tel" id="rgTel"><span class="rg-balkje"><i style="width:${t.totaal ? (t.ok / t.totaal * 100).toFixed(1) : 0}%" class="ok"></i><i style="width:${t.totaal ? (t.afw / t.totaal * 100).toFixed(1) : 0}%" class="afw"></i></span>
      <span><b>${t.ok + t.afw}</b> van ${t.totaal} gecontroleerd${t.afw ? ` · <b class="rg-rood">${t.afw} afwijking${t.afw === 1 ? '' : 'en'}</b>` : ''}${ontrDelen().length > 1 ? ` <small>(${esc(DATA.parts[cur] ? DATA.parts[cur].name : '')}: ${td.ok + td.afw} van ${td.totaal})</small>` : ''}</span></div>
      <div class="rg-acties"><button type="button" class="btn${plaatsen ? ' on' : ''}" data-rga="plaats" aria-pressed="${plaatsen}">${plaatsen ? 'Tik op de kaart…' : '+ Bevinding op de kaart'}</button>
      ${rd ? '<button type="button" class="btn primary" data-rga="afronden">Afronden</button>' : ''}</div>
      ${melding ? `<p class="note warn rg-melding">${esc(melding)}</p>` : ''}`;
    melding = '';
    h += '<div class="rg-lijst">';
    if (!lijst.length) h += '<p class="muted">Op dit gebouwdeel staat nog niets om te controleren.</p>';
    for (const g of VOLG){ const l = groepen[g]; if (!l) continue;
      h += `<h4>${esc(g)}</h4><ul>` + l.map(it => { const s = vinkVan(rd, d, it.id), np = punten().filter(q => q.item === it.id && q.deel === d && !q.af).length;
        return `<li class="rg-it${keuze === it.id ? ' gekozen' : ''}" data-rgi="${esc(it.id)}" data-s="${s || 'open'}"><button type="button" class="rg-nm" data-rga="kies">${it.soort === 'sym' ? `<span class="rg-ic">${iconSVG(it.t)}</span>` : `<span class="rg-ic rg-${it.soort}"></span>`}<span>${esc(it.naam)}${np ? ` <b class="rg-rood" title="Open bevinding">●</b>` : ''}</span></button>`
          + `<span class="rg-vk"><button type="button" class="rg-ok${s === 'ok' ? ' on' : ''}" data-rga="ok" aria-pressed="${s === 'ok'}" title="In orde" aria-label="${esc(it.naam)}: in orde">✓</button><button type="button" class="rg-afw${s === 'afw' ? ' on' : ''}" data-rga="afw" aria-pressed="${s === 'afw'}" title="Afwijking" aria-label="${esc(it.naam)}: afwijking">!</button></span></li>`; }).join('') + '</ul>';
    }
    h += '</div>';
    h += `<h4>Open punten <small>(${open.length})</small></h4>`;
    h += open.length ? '<ul class="rg-punten">' + open.map(q => { const dl = DATA.parts.find(x => x.id === q.deel), n = punten().indexOf(q) + 1;
      return `<li><button type="button" data-rgp="${esc(q.id)}"><span class="rg-nr">${n}</span><span>${esc(q.tekst || (q.fotos ? 'Foto' : '(zonder tekst)'))}<small>${esc(dl ? dl.name : '?')} · ${dag(q.t)}${q.fotos ? ' · ' + q.fotos.length + ' foto' + (q.fotos.length === 1 ? '' : "'s") : ''}</small></span></button></li>`; }).join('') + '</ul>' : '<p class="muted">Geen open punten.</p>';
    if (af.length){
      h += '<h4>Eerdere rondgangen</h4><ul class="rg-eerder">' + af.slice(0, 12).map(x => { const tt = telling(x, ontrDelen());
        return `<li><span><b>${dag(x.eind)}</b>${x.door ? ' · ' + esc(x.door) : ''}<small>${tt.ok} in orde · ${tt.afw} afwijking${tt.afw === 1 ? '' : 'en'} · ${tt.open} niet gecontroleerd</small></span><button type="button" class="btn" data-rgv="${esc(x.id)}">Verslag</button></li>`; }).join('') + '</ul>';
    }
    if (rd) h += `<p class="rg-voet"><button type="button" class="btn" data-rgv="${esc(rd.id)}">Verslag tot nu toe</button></p>`;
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
      dlgA.innerHTML = `<form method="dialog" class="dlg-b"><h3>Rondgang afronden</h3><p id="rgaSam"></p>
        <label class="rg-l" for="rgaDoor">Gelopen door</label><input type="text" id="rgaDoor" autocomplete="name" placeholder="Naam">
        <div class="row rg-knoppen"><span class="rg-ruimte"></span><button type="button" class="btn" id="rgaNee">Nog niet</button><button type="submit" class="btn primary">Afronden</button></div></form>`;
      document.body.appendChild(dlgA); dlgA.querySelector('#rgaNee').onclick = () => dlgA.close();
      dlgA.querySelector('form').onsubmit = ev => { ev.preventDefault(); const h = huidig(); if (h){ const door = dlgA.querySelector('#rgaDoor').value.trim();
        h.eind = nu(); h.plan = planNu(); if (door) h.door = door; try { localStorage.setItem('opg-rondgang-door', door); } catch(e){}
        opgeslagen(); melding = ''; } dlgA.close(); keuze = null; teken(); paneel(); }; }
    const t = telling(rd, ontrDelen()), open = punten().filter(q => !q.af).length;
    dlgA.querySelector('#rgaSam').textContent = `${t.ok} in orde, ${t.afw} met een afwijking, ${t.open} niet gecontroleerd. ${open} open punt${open === 1 ? '' : 'en'}.` + (t.open ? ' Wat niet is gecontroleerd, staat zo in het verslag.' : '');
    let door = rd.door || ''; if (!door) try { door = localStorage.getItem('opg-rondgang-door') || ''; } catch(e){}
    dlgA.querySelector('#rgaDoor').value = door; dlgA.showModal();
  }

  /* ---------- verslag (afdrukken of als PDF bewaren) ---------- */
  function verslagHTML(id){
    const rd = rondes().find(x => x.id === id); if (!rd) return '';
    const S = DATA.settings || {}, pl = rd.plan || {}, delen = ontrDelen(), t = telling(rd, delen);
    const bedrijf = String(S.bedrijf || '').trim() || 'Plattegrond';
    const status = pl.status === 'vastgesteld' ? `Vastgesteld${pl.versie ? ', versie ' + pl.versie : ''}${pl.datum ? ' (' + Revisie.dag(pl.datum) + ')' : ''}` : `Concept${pl.versie ? ', versie ' + pl.versie : ''}`;
    const st = s => s === 'ok' ? '<td class="ok">In orde</td>' : s === 'afw' ? '<td class="afw">Afwijking</td>' : '<td class="open">Niet gecontroleerd</td>';
    let h = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>Rondgang ${esc(bedrijf)} ${esc((rd.eind || rd.start).slice(0, 10))}</title><style>
      @font-face{font-family:Nunito;font-weight:200 1000;src:url(${location.origin}${location.pathname.replace(/[^/]*$/, '')}fonts/nunito-latin-wght-normal.woff2) format("woff2")}
      body{font:13px/1.4 Nunito,Arial,Helvetica,sans-serif;color:#1d2329;margin:24px}h1{font-size:20px;margin:0 0 4px;color:#0E5A3C}h2{font-size:15px;margin:22px 0 6px;color:#0E5A3C}
      table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #dde2e7;padding:4px 6px;text-align:left;vertical-align:top}th{font-size:11.5px;color:#4a545e}
      td.ok{color:#1f8a4c;font-weight:700}td.afw{color:#c62828;font-weight:700}td.open{color:#7b858f}.meta{width:auto}.meta td{border:0;padding:1px 16px 1px 0}.foto{max-width:220px;max-height:165px;margin:4px 6px 0 0;border:1px solid #dde2e7}
      .klein{color:#7b858f;font-size:11.5px}@media print{body{margin:12mm}h2{break-after:avoid}tr{break-inside:avoid}}</style></head><body>
      <h1>Rondgang ${esc(bedrijf)}</h1><table class="meta"><tr><td>Begonnen</td><td>${dag(rd.start)}, ${tijd(rd.start)}</td></tr>
      <tr><td>Afgerond</td><td>${rd.eind ? dag(rd.eind) + ', ' + tijd(rd.eind) : 'nog niet afgerond'}</td></tr><tr><td>Gelopen door</td><td>${esc(rd.door || '—')}</td></tr>
      <tr><td>Plattegrond</td><td>${esc(status)}</td></tr><tr><td>Resultaat</td><td>${t.ok} in orde · ${t.afw} afwijking${t.afw === 1 ? '' : 'en'} · ${t.open} niet gecontroleerd</td></tr></table>`;
    for (const p of delen){ const l = items(p, false); if (!l.length) continue;
      h += `<h2>${esc(p.name || 'Gebouwdeel')}</h2><table><tr><th>Onderdeel</th><th>Soort</th><th>Resultaat</th><th>Wanneer</th></tr>` + l.map(it => { const v = rd.vinkjes && rd.vinkjes[p.id] && rd.vinkjes[p.id][it.id];
        return `<tr><td>${esc(it.naam)}</td><td>${esc(it.groep)}</td>${st(v && v.s)}<td class="klein">${v ? tijd(v.t) : ''}</td></tr>`; }).join('') + '</table>'; }
    const ps = punten().filter(q => q.ronde === rd.id || (!q.af || q.af >= rd.start) && q.t <= (rd.eind || '9999'));
    h += `<h2>Bevindingen</h2>` + (ps.length ? '<table><tr><th>Nr</th><th>Waar</th><th>Bevinding</th><th>Status</th></tr>' + ps.map(q => { const p = DATA.parts.find(x => x.id === q.deel), it = p && q.item && items(p, false).find(x => x.id === q.item);
      return `<tr><td>${punten().indexOf(q) + 1}</td><td>${esc(p ? p.name : '?')}${it ? '<br><span class="klein">' + esc(it.naam) + '</span>' : ''}</td><td>${esc(q.tekst || '')}${(q.fotos || []).map(f => `<br><img class="foto" src="${f}" alt="">`).join('')}</td><td>${q.af ? 'Afgehandeld ' + dag(q.af) : 'Open'}<br><span class="klein">gemeld ${dag(q.t)}</span></td></tr>`; }).join('') + '</table>' : '<p>Geen bevindingen.</p>');
    h += `<p class="klein" style="margin-top:24px">Gemaakt met Spirix Plattegrond. Dit verslag hoort bij de plattegrond zoals hierboven vermeld; afvinken verandert de plattegrond niet.</p></body></html>`;
    return h;
  }
  function verslag(id){
    const html = verslagHTML(id); if (!html) return;
    const w = window.open('', '_blank'); if (!w){ melding = 'Het verslag kon niet worden geopend: sta pop-ups toe voor deze pagina.'; paneel(); return; }
    w.document.open(); w.document.write(html); w.document.close(); setTimeout(() => { try { w.focus(); w.print(); } catch(e){} }, 300);
  }

  /* ---------- aan en uit ---------- */
  function start(){
    if (aan) return; aan = true; plaatsen = false; keuze = null; laatsteDeel = deelId();
    vorigeVM = VIEWMODE; if (!VIEWMODE) setViewMode(true, true); sel = []; drag = null;
    try { if (typeof WERKRUIMTE !== 'undefined'){ WERKRUIMTE.zet('links', false); WERKRUIMTE.zet('rechts', false); } } catch(e){}   // eslint-disable-line no-undef
    document.body.classList.add('rondgang'); knop.setAttribute('aria-pressed', 'true');
    paneel(); requestAnimationFrame(() => { try { fit(); } catch(e){} render(); });
  }
  function stop(){
    if (!aan) return; aan = false; plaatsen = false; keuze = null;
    document.body.classList.remove('rondgang'); knop.setAttribute('aria-pressed', 'false'); paneel(); teken();
    if (vorigeVM === false && VIEWMODE) setViewMode(false, true); vorigeVM = null;
    requestAnimationFrame(() => { try { fit(); } catch(e){} render(); });
  }
  // Bewerken aangezet tijdens de rondgang: rondgang dicht
  new MutationObserver(() => { if (aan && !document.body.classList.contains('viewmode')){ vorigeVM = null; stop(); } }).observe(document.body, {attributes: true, attributeFilter: ['class']});
  document.addEventListener('keydown', ev => {
    if (!aan || ev.key !== 'Escape' || document.querySelector('dialog[open]')) return;
    const t = ev.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (plaatsen || keuze){ plaatsen = false; keuze = null; teken(); paneel(); }
  });

  // de knop bovenaan
  const knop = document.createElement('button'); knop.type = 'button'; knop.className = 'btn rg-knop'; knop.id = 'bRondgang'; knop.setAttribute('aria-pressed', 'false');
  knop.title = 'Rondgang op locatie: blusmiddelen, uitgangen, ophanglocaties en vluchtroutes afvinken'; knop.setAttribute('aria-label', 'Rondgang');
  knop.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="4" width="14" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 4h6v3H9z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.5 13.5l2.3 2.3 4.7-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="bt">Rondgang</span>';
  knop.onclick = () => { if (aan) stop(); else start(); };
  { const vm = document.querySelector('.top .vmode'); if (vm) vm.insertAdjacentElement('beforebegin', knop); }

  // na elke tekening van de kaart: de vinkjes en spelden erop
  try { const rc = renderCanvas; renderCanvas = function(){ const r = rc.apply(this, arguments); try { teken(); } catch(e){} return r; }; } catch(e){}   // eslint-disable-line no-global-assign

  /* Twee tabbladen, "Mijn versie bewaren": de rondgang van het andere tabblad gaat niet verloren (laden.js roept dit aan).
     Rondes en punten samen; per vinkje en per punt geldt de laatste wijziging; wat hier of daar is verwijderd, blijft weg. */
  function samenvoegen(ander){
    const z = ander && ander.data && ander.data.rondgang; if (!z || typeof z !== 'object') return;
    const r = schrijf(), weg = new Set([...(r.weg || []), ...(Array.isArray(z.weg) ? z.weg : [])]); r.weg = [...weg];
    for (const o of Array.isArray(z.rondes) ? z.rondes : []){ const m = r.rondes.find(x => x.id === o.id);
      if (!m){ r.rondes.push(JSON.parse(JSON.stringify(o))); continue; }
      if (o.eind && !m.eind){ m.eind = o.eind; if (o.door) m.door = o.door; if (o.plan) m.plan = o.plan; }
      for (const [d, v] of Object.entries(o.vinkjes || {})){ m.vinkjes = m.vinkjes || {}; m.vinkjes[d] = m.vinkjes[d] || {};
        for (const [id, x] of Object.entries(v)) if (!m.vinkjes[d][id] || (x.t || '') > (m.vinkjes[d][id].t || '')) m.vinkjes[d][id] = x; } }
    for (const o of Array.isArray(z.punten) ? z.punten : []){ const i = r.punten.findIndex(x => x.id === o.id);
      if (i < 0) r.punten.push(JSON.parse(JSON.stringify(o))); else if ((o.w || o.t || '') > (r.punten[i].w || r.punten[i].t || '')) r.punten[i] = JSON.parse(JSON.stringify(o)); }
    r.punten = r.punten.filter(q => !weg.has(q.id));
    // hooguit één rondgang tegelijk bezig: de oudste open houden
    const open = r.rondes.filter(x => !x.eind).sort((a, b) => (a.start < b.start ? -1 : 1));
    for (const x of open.slice(1)){ const m = open[0]; for (const [d, v] of Object.entries(x.vinkjes || {})){ m.vinkjes[d] = m.vinkjes[d] || {}; for (const [id, y] of Object.entries(v)) if (!m.vinkjes[d][id] || (y.t || '') > (m.vinkjes[d][id].t || '')) m.vinkjes[d][id] = y; }
      for (const q of r.punten) if (q.ronde === x.id) q.ronde = m.id; r.rondes.splice(r.rondes.indexOf(x), 1); }
    if (aan){ teken(); paneel(); }
  }

  return {start, stop, get aan(){ return aan; }, items, telling, verslagHTML, samenvoegen, actie, zetVink,
    get keuze(){ return keuze; }, set keuze(v){ keuze = v; teken(); paneel(); }, _verklein: verklein};
})();
