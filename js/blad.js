"use strict";
/* Spirix Plattegrond · het afdrukblad: indeling, teksten, legenda en kleuren helemaal zelf te kiezen.
   Een blad is een lijst blokken met een plek en maat in millimeters op A3 (A4 wordt verkleind).
   DATA.settings.blad = {ontr: sjabloon, cal: sjabloon}. Draait na js/editor.js en gebruikt diens functies. */
/* global DATA, MODE, P, partInner, rotBox, legendHTML, calLegendHTML, textHTML, northSVG, rotImgSVG, esc, storeRows, calTableHTML, brwText,
   calParts, pushUndo, markDirty, printSel:writable, paper, pagesFor, flash, renderPrint:writable, pageHTML:writable, DEFAULT_TEXTS, clone, uid,
   snapshot, undo, redo, undoStack, redoStack */

const BLAD = (() => {
  const $ = s => document.querySelector(s);
  const ISO_GROEN = '#138F4A', BW_ROOD = '#C8102E';

  /* ---------- sjablonen (startindelingen) ---------- */
  const regel = (o) => Object.assign({type: 'regel', vet: true, uitlijning: 'midden', grootte: 7}, o);
  const tekst = (bron, kop, o) => Object.assign({type: 'tekst', bron, kop, grootte: 3.95, kopGrootte: 6.6, kolommen: 1, kopTonen: true}, o);
  const met = l => l.map(b => Object.assign({id: uid('b')}, b));
  const VOORBEELDEN = {
    onder: {naam: 'Kaart boven, teksten onder', staand: true, maak: () => met([
      regel({x: 0, y: 0, w: 297, h: 24, tekst: 'ONTRUIMINGSPLATTEGROND', grootte: 18, achtergrond: 'hoofd', kleur: '#ffffff'}),
      {type: 'mini', x: 8, y: 27, w: 90, h: 31},
      regel({x: 100, y: 27, w: 97, h: 31, tekst: '{deel}', grootte: 9, hoofdletters: true}),
      {type: 'noord', x: 266, y: 31, w: 22, h: 22},
      {type: 'kaart', x: 6, y: 60, w: 285, h: 232},
      {type: 'legenda', x: 10, y: 294, w: 277, h: 27, kolommen: 5, grootte: 3.5},
      tekst('ongeval', 'WAT TE DOEN\nBIJ EEN ONGEVAL', {x: 0, y: 322, w: 99, h: 74, rechts: true}),
      tekst('brand', 'WAT TE DOEN\nBIJ BRAND', {x: 99, y: 322, w: 99, h: 74, rechts: true}),
      tekst('ontruiming', 'WAT TE DOEN\nBIJ ONTRUIMING', {x: 198, y: 322, w: 99, h: 74}),
      regel({x: 0, y: 397, w: 297, h: 11, tekst: '{adres}', grootte: 7, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 409, w: 180, h: 9, tekst: '{locatie}{vastgesteld}', grootte: 3.4, vet: false, uitlijning: 'links'}),
      regel({x: 190, y: 409, w: 99, h: 9, tekst: 'Revisie {revisie}', grootte: 3.4, vet: false, uitlijning: 'rechts'})
    ])},
    links: {naam: 'Teksten links, kaart rechts', staand: true, maak: () => met([
      regel({x: 0, y: 0, w: 297, h: 24, tekst: 'ONTRUIMINGSPLATTEGROND', grootte: 18, achtergrond: 'hoofd', kleur: '#ffffff'}),
      tekst('ongeval', 'WAT TE DOEN\nBIJ EEN ONGEVAL', {x: 0, y: 29, w: 95, h: 180, grootte: 4.5, kopGrootte: 7.4}),
      tekst('brand', 'WAT TE DOEN\nBIJ BRAND', {x: 0, y: 211, w: 95, h: 185, grootte: 4.5, kopGrootte: 7.4}),
      {type: 'mini', x: 100, y: 28, w: 66, h: 26},
      regel({x: 168, y: 28, w: 98, h: 26, tekst: '{deel}', grootte: 7.4, hoofdletters: true}),
      {type: 'noord', x: 270, y: 30, w: 21, h: 21},
      {type: 'kaart', x: 99, y: 56, w: 146, h: 262},
      {type: 'legenda', x: 246, y: 60, w: 48, h: 255, kolommen: 1, grootte: 3.2},
      tekst('ontruiming', 'WAT TE DOEN BIJ ONTRUIMING', {x: 99, y: 320, w: 198, h: 76, grootte: 4.5, kopGrootte: 7.4, kolommen: 2}),
      regel({x: 0, y: 397, w: 297, h: 11, tekst: '{adres}', grootte: 7, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 409, w: 180, h: 9, tekst: '{locatie}{vastgesteld}', grootte: 3.4, vet: false, uitlijning: 'links'}),
      regel({x: 190, y: 409, w: 99, h: 9, tekst: 'Revisie {revisie}', grootte: 3.4, vet: false, uitlijning: 'rechts'})
    ])},
    liggend: {naam: 'Liggend: kaart links, teksten rechts', staand: false, maak: () => met([
      regel({x: 0, y: 0, w: 420, h: 18, tekst: 'ONTRUIMINGSPLATTEGROND · {deel}', grootte: 11, achtergrond: 'hoofd', kleur: '#ffffff', hoofdletters: true}),
      {type: 'kaart', x: 5, y: 22, w: 290, h: 220},
      {type: 'noord', x: 272, y: 24, w: 20, h: 20},
      {type: 'legenda', x: 8, y: 244, w: 284, h: 30, kolommen: 4, grootte: 3.3},
      tekst('ongeval', 'BIJ EEN ONGEVAL', {x: 300, y: 22, w: 120, h: 82, grootte: 3.5, kopGrootte: 5.2}),
      tekst('brand', 'BIJ BRAND', {x: 300, y: 106, w: 120, h: 82, grootte: 3.5, kopGrootte: 5.2}),
      tekst('ontruiming', 'BIJ ONTRUIMING', {x: 300, y: 190, w: 120, h: 84, grootte: 3.5, kopGrootte: 5.2}),
      regel({x: 0, y: 276, w: 420, h: 10, tekst: '{adres}', grootte: 6, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 287, w: 250, h: 8, tekst: '{locatie}{vastgesteld}', grootte: 3.3, vet: false, uitlijning: 'links'}),
      regel({x: 262, y: 287, w: 150, h: 8, tekst: 'Revisie {revisie}', grootte: 3.3, vet: false, uitlijning: 'rechts'})
    ])},
    brandweer: {naam: 'Brandweer: liggend met tabel', staand: false, cal: true, maak: () => met([
      regel({x: 0, y: 0, w: 420, h: 17, tekst: 'BRANDWEERPLATTEGROND · {deel}', grootte: 11, achtergrond: 'hoofd', kleur: '#ffffff', hoofdletters: true}),
      {type: 'mini', x: 6, y: 20, w: 80, h: 24},
      {type: 'noord', x: 270, y: 21, w: 20, h: 20},
      {type: 'kaart', x: 4, y: 44, w: 292, h: 230},
      regel({x: 302, y: 20, w: 114, h: 8, tekst: 'LEGENDA', grootte: 4.6, uitlijning: 'links'}),
      {type: 'legenda', x: 302, y: 29, w: 114, h: 76, kolommen: 2, grootte: 3},
      regel({x: 302, y: 107, w: 114, h: 8, tekst: "GEVAARLIJKE STOFFEN EN RISICO'S", grootte: 4.6, uitlijning: 'links'}),
      {type: 'tabel', x: 302, y: 116, w: 114, h: 82},
      tekst('brw', 'INFORMATIE VOOR DE BRANDWEER', {x: 302, y: 200, w: 114, h: 74, grootte: 3.2, kopGrootte: 4.4}),
      regel({x: 0, y: 276, w: 420, h: 10, tekst: '{adres}', grootte: 5.6, achtergrond: 'hoofd', kleur: '#ffffff'}),
      regel({x: 8, y: 287, w: 260, h: 8, tekst: 'Calamiteitenplattegrond – versie voor de brandweer{vastgesteld}', grootte: 3.3, vet: false, uitlijning: 'links'}),
      regel({x: 270, y: 287, w: 142, h: 8, tekst: 'Revisie {revisie}', grootte: 3.3, vet: false, uitlijning: 'rechts'})
    ])}
  };
  function nieuwSjabloon(soort, cal){
    const V = VOORBEELDEN[soort] || VOORBEELDEN.onder;
    return {v: 1, voorbeeld: soort, staand: V.staand, hoofdkleur: cal ? BW_ROOD : ISO_GROEN, lettertype: 'Arial', blokken: V.maak()};
  }
  function sjabloon(cal){
    const S = DATA.settings; S.blad = S.blad || {};
    const k = cal ? 'cal' : 'ontr';
    if (!S.blad[k] || !Array.isArray(S.blad[k].blokken)) S.blad[k] = nieuwSjabloon(cal ? 'brandweer' : 'onder', cal);
    return S.blad[k];
  }
  const maat = T => T.staand ? [297, 420] : [420, 297];

  /* ---------- een blad tekenen ---------- */
  const FONTS = {Arial: 'Arial,Helvetica,sans-serif', Verdana: 'Verdana,Geneva,sans-serif', Nunito: 'Nunito,Arial,sans-serif', Georgia: 'Georgia,serif'};
  function kleurVan(T, c){ return c === 'hoofd' ? T.hoofdkleur : c || ''; }
  function vul(t, p, o, cal){
    const S = DATA.settings;
    return String(t || '').replace(/\{(\w+)\}/g, (m, k) => ({
      deel: p.name || '', locatie: o ? o.name || '' : (cal ? '' : ''), adres: S.address || '', bedrijf: S.bedrijf || '', revisie: p.rev || '',
      vastgesteld: S.vastgesteld ? ` · Vastgesteld: ${S.vastgesteld}` : '', datum: new Date().toLocaleDateString('nl-NL')
    }[k] ?? m));
  }
  function tekstVan(b){
    const S = DATA.settings; S.texts = S.texts || clone(DEFAULT_TEXTS);
    if (b.bron === 'eigen') return b.eigen || '';
    if (b.bron === 'brw') return brwText();
    return S.texts[b.bron] != null ? S.texts[b.bron] : (DEFAULT_TEXTS[b.bron] || '');
  }
  function blokInhoud(T, b, p, o, cal, th){
    const k = kleurVan(T, 'hoofd');
    switch (b.type){
      case 'kaart': {
        let [x, y, vw, vh] = rotBox(p.w, p.h, th); const mg = cal ? 60 : 90; x -= mg; y -= mg; vw += 2*mg; vh += 2*mg;
        return `<svg viewBox="${x} ${y} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" class="bk-kaart"><g transform="rotate(${th} ${p.w/2} ${p.h/2})">${partInner(p, th, cal ? {cal: true} : {loc: o})}</g></svg>`; }
      case 'mini': return p.mini ? rotImgSVG(p.mini, p.miniW, p.miniH, th) : (BLAD.bewerken ? '<div class="bk-leeg">Overzichtskaartje<br><small>alleen als het gebouwdeel er een heeft</small></div>' : '');
      case 'noord': return northSVG((p.north || 0) + th);
      case 'legenda': {
        const h = cal ? calLegendHTML(p) : legendHTML(p);
        return `<div class="bk-leg" style="grid-template-columns:repeat(${Math.max(1, b.kolommen || 1)},1fr);font-size:${b.grootte || 3.5}mm">${h}</div>`; }
      case 'tekst': {
        const kop = b.kopTonen !== false && b.kop ? `<h4 style="background:${esc(kleurVan(T, b.kopKleur || 'hoofd'))};color:${esc(b.kopTekstKleur || '#fff')};font-size:${b.kopGrootte || 6.6}mm">${esc(b.kop).replace(/\n/g, '<br>')}</h4>` : '';
        return `${kop}<div class="t" style="font-size:${b.grootte || 4}mm;columns:${Math.max(1, b.kolommen || 1)}">${textHTML(tekstVan(b))}</div>`; }
      case 'regel': {
        let t = vul(b.tekst, p, o, cal); if (b.hoofdletters) t = t.toUpperCase();
        return `<div class="bk-regel" style="font-size:${b.grootte || 6}mm;font-weight:${b.vet ? 700 : 400};text-align:${{links: 'left', rechts: 'right'}[b.uitlijning] || 'center'};justify-content:${{links: 'flex-start', rechts: 'flex-end'}[b.uitlijning] || 'center'};color:${esc(b.kleur || '#111')}">${esc(t)}</div>`; }
      case 'logo': return b.beeld ? `<img src="${esc(b.beeld)}" alt="">` : (BLAD.bewerken ? '<div class="bk-leeg">Logo of afbeelding<br><small>kies rechts een bestand</small></div>' : '');
      case 'tabel': {
        const rows = p.calOnly ? [...storeRows(p), ...DATA.parts.filter(q => !q.calOnly).flatMap(storeRows)] : storeRows(p);
        return `<div class="t tbl${rows.length > 10 ? ' small' : ''}" style="font-size:${b.grootte || 3.2}mm">${calTableHTML(rows, p.calOnly)}</div>`; }
    }
    return '';
  }
  function bladHTML(p, o, cal, sel){
    const T = sjabloon(cal), [W, H] = maat(T), th = cal ? 0 : (o && o.rot) || 0;
    const blokken = T.blokken.map(b => {
      const bg = kleurVan(T, b.achtergrond);
      const st = `left:${b.x}mm;top:${b.y}mm;width:${b.w}mm;height:${b.h}mm;${bg ? `background:${esc(bg)};` : ''}${b.rand ? `box-shadow:inset 0 0 0 ${b.randDikte || 0.5}mm ${esc(kleurVan(T, b.rand))};` : ''}${b.rechts ? `border-right:.5mm solid ${esc(T.hoofdkleur)};` : ''}`;
      return `<div class="bb bb-${b.type}${sel === b.id ? ' sel' : ''}" data-b="${esc(b.id)}" style="${st}">${blokInhoud(T, b, p, o, cal, th)}</div>`;
    }).join('');
    return `<div class="page blad${cal ? ' cal' : ''}" style="width:${W}mm;height:${H}mm;font-family:${FONTS[T.lettertype] || FONTS.Arial}">${blokken}</div>`;
  }

  /* ---------- afdrukken: de editor gebruikt voortaan deze bladen ---------- */
  pageHTML = function(p, o){ return bladHTML(p, o, !o); };
  renderPrint = function(){
    const list = pagesFor(printSel), cal = !!(printSel && printSel.startsWith('cal:')), T = sjabloon(cal), [PW, PH] = maat(T);
    $('#printRoot').innerHTML = list.map(([p, o]) => pageHTML(p, o)).join(''); $('#printRoot').className = paper === 'A4' ? 'a4' : '';
    $('#pageStyle').textContent = `@page{size:${paper} ${T.staand ? 'portrait' : 'landscape'};margin:0}`;
    $('#pvCount').textContent = `${list.length} pagina${list.length === 1 ? '' : "'s"}`;
    if (BLAD.bewerken){ teken(); return; }
    const box = $('#pvPages'), pxPerMm = 96/25.4, sc = Math.min(1, Math.min(box.clientWidth - 48, PW > PH ? 1250 : 900) / (PW*pxPerMm));
    box.innerHTML = list.map(([p, o]) => `<div class="pv-wrap" style="width:${PW*pxPerMm*sc}px;height:${PH*pxPerMm*sc}px"><div style="transform:scale(${sc});transform-origin:0 0">${pageHTML(p, o)}</div></div>`).join('') || '<p style="color:#fff">Geen ophanglocaties om af te drukken. Plaats eerst een ophanglocatie op de kaart (gereedschap "Ophanglocatie").</p>';
  };

  /* ---------- indeling bewerken ---------- */
  let sel = null, sleep = null, sc = 1;
  const B = {bewerken: false};
  // korte melding in het afdrukscherm (de meldregel van de tekentafel ligt eronder en is dan niet te zien)
  let meldT = null;
  function melding(tekst){
    let el = document.getElementById('bwMelding');
    if (!el){ el = document.createElement('div'); el.id = 'bwMelding'; el.className = 'bw-melding'; el.setAttribute('role', 'status'); $('#printView').appendChild(el); }
    el.textContent = tekst; el.hidden = false; clearTimeout(meldT); meldT = setTimeout(() => { el.hidden = true; }, 2600);
  }
  /* Indelingsstappen staan in dezelfde geschiedenis als de tekentafel (zodat alles in één volgorde blijft), maar zijn gemerkt.
     Ctrl+Z in de indeling maakt alleen gemerkte stappen ongedaan; daaronder ligt tekenwerk, en dat blijft dan staan. */
  const INDELING = new Set();   // snapshots in undoStack/redoStack die bij een indelingsstap horen
  function merk(snap){ INDELING.add(snap);
    if (INDELING.size > 60) for (const x of INDELING) if (!undoStack.includes(x) && !redoStack.includes(x)) INDELING.delete(x); }
  // een stap in Ongedaan maken alleen als er echt iets veranderde (voor = snapshot() van vóór de wijziging)
  function stapAls(voor){
    if (snapshot() === voor) return false;
    undoStack.push(voor); if (undoStack.length > 150) undoStack.shift(); redoStack.length = 0; merk(voor); markDirty(); return true;
  }
  function huidig(){ const list = pagesFor(printSel); return list[0] || null; }
  function isCal(){ return !!(printSel && printSel.startsWith('cal:')); }
  function teken(){
    const box = $('#pvPages'), h = huidig();
    if (!h){ box.innerHTML = '<p style="color:#fff;padding:20px">Er is nog geen ophanglocatie. Plaats er eerst een op de kaart; dan kun je hier de indeling van het blad maken.</p>'; paneel(); return; }
    const [p, o] = h, T = sjabloon(isCal()), [W, H] = maat(T), pxPerMm = 96/25.4;
    sc = Math.min((box.clientWidth - 40) / (W*pxPerMm), (box.clientHeight - 40) / (H*pxPerMm));
    box.innerHTML = `<div class="pv-wrap bw" style="width:${W*pxPerMm*sc}px;height:${H*pxPerMm*sc}px"><div class="bw-in" style="transform:scale(${sc});transform-origin:0 0">${bladHTML(p, o, isCal(), sel)}</div></div>`;
    box.querySelectorAll('.bb').forEach(el => {
      el.insertAdjacentHTML('beforeend', '<i class="bg-grip" data-g="se"></i><i class="bg-grip" data-g="e"></i><i class="bg-grip" data-g="s"></i>');
      el.onpointerdown = ev => start(ev, el.dataset.b, ev.target.dataset.g || 'move');
    });
    box.querySelector('.bw').onpointerdown = ev => { if (ev.target.closest('.bb')) return; sel = null; teken(); };
    paneel();
  }
  function blok(id){ return sjabloon(isCal()).blokken.find(b => b.id === id); }
  function start(ev, id, g){
    ev.preventDefault(); ev.stopPropagation();
    const b = blok(id); if (!b) return;
    if (sel !== id){ sel = id; teken(); }
    const voor = snapshot();   // pas bij loslaten een stap in Ongedaan maken, en alleen als het blok echt verschoof
    sleep = {id, g, x0: ev.clientX, y0: ev.clientY, b0: {x: b.x, y: b.y, w: b.w, h: b.h}};
    const mv = e => beweeg(e), up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); sleep = null; stapAls(voor); teken(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }
  function beweeg(ev){
    if (!sleep) return;
    const b = blok(sleep.id), T = sjabloon(isCal()), [W, H] = maat(T), mm = 25.4/96/sc;
    const dx = (ev.clientX - sleep.x0) * mm, dy = (ev.clientY - sleep.y0) * mm, b0 = sleep.b0;
    const r = v => ev.shiftKey ? Math.round(v*10)/10 : Math.round(v);
    // uitlijnen op randen van het blad en van andere blokken
    const lijnenX = [0, W, W/2], lijnenY = [0, H, H/2];
    for (const q of T.blokken) if (q.id !== b.id){ lijnenX.push(q.x, q.x + q.w); lijnenY.push(q.y, q.y + q.h); }
    const kleef = (v, lijnen) => { if (ev.altKey) return v; let best = v, bd = 2; for (const l of lijnen){ const d = Math.abs(l - v); if (d < bd){ bd = d; best = l; } } return best; };
    if (sleep.g === 'move'){
      let x = b0.x + dx, y = b0.y + dy;
      const kx = kleef(x, lijnenX), kx2 = kleef(x + b0.w, lijnenX) - b0.w; x = Math.abs(kx - x) <= Math.abs(kx2 - x) ? kx : kx2;
      const ky = kleef(y, lijnenY), ky2 = kleef(y + b0.h, lijnenY) - b0.h; y = Math.abs(ky - y) <= Math.abs(ky2 - y) ? ky : ky2;
      b.x = r(Math.max(-5, Math.min(W - 5, x))); b.y = r(Math.max(-5, Math.min(H - 5, y)));
    } else {
      if (sleep.g.includes('e')) b.w = r(Math.max(5, kleef(b0.x + b0.w + dx, lijnenX) - b0.x));
      if (sleep.g.includes('s')) b.h = r(Math.max(4, kleef(b0.y + b0.h + dy, lijnenY) - b0.y));
    }
    const el = document.querySelector(`.bb[data-b="${b.id}"]`);
    if (el){ el.style.left = b.x + 'mm'; el.style.top = b.y + 'mm'; el.style.width = b.w + 'mm'; el.style.height = b.h + 'mm'; }
    const info = $('#bwPos'); if (info) info.textContent = `${b.x} , ${b.y} mm · ${b.w} × ${b.h} mm`;
  }

  const NAMEN = {kaart: 'Plattegrond', mini: 'Overzichtskaartje', noord: 'Noordpijl', legenda: 'Legenda', tekst: 'Tekstvak', regel: 'Tekstregel', logo: 'Logo of afbeelding', tabel: 'Tabel gevaarlijke stoffen'};
  const BRONNEN = {ongeval: 'Wat te doen bij een ongeval', brand: 'Wat te doen bij brand', ontruiming: 'Wat te doen bij ontruiming', brw: 'Informatie voor de brandweer', eigen: 'Eigen tekst (alleen dit vak)'};
  function paneel(){
    const el = $('#bwPaneel'); if (!el) return;
    const cal = isCal(), T = sjabloon(cal), b = sel && blok(sel);
    const kleurVeld = (id, v, lbl) => `<label class="bw-f"><span>${lbl}</span><input type="color" id="${id}" value="${esc(v)}"></label>`;
    let h = `<div class="bw-sec"><h3>Blad ${cal ? '· brandweer' : '· ontruiming'}</h3>
      <label class="bw-f"><span>Begin met een indeling</span><select id="bwVoorbeeld"><option value="">Kies…</option>${Object.entries(VOORBEELDEN).filter(([, v]) => !!v.cal === cal || !v.cal).map(([k, v]) => `<option value="${k}">${esc(v.naam)}</option>`).join('')}</select></label>
      <div class="bw-rij"><div class="seg" id="bwStand"><button data-s="1" class="${T.staand ? 'on' : ''}">Staand</button><button data-s="0" class="${T.staand ? '' : 'on'}">Liggend</button></div></div>
      <div class="bw-rij">${kleurVeld('bwKleur', T.hoofdkleur, 'Hoofdkleur')}
      <label class="bw-f"><span>Lettertype</span><select id="bwFont">${Object.keys(FONTS).map(f => `<option ${f === T.lettertype ? 'selected' : ''}>${f}</option>`).join('')}</select></label></div>
      <p class="muted">Groen is de kleur voor vluchten (NEN-ISO 7010), rood voor brand. Kies je een andere kleur, houd het dan goed leesbaar.</p>
      <label class="bw-f"><span>Blok toevoegen</span><select id="bwNieuw"><option value="">Kies…</option>${Object.entries(NAMEN).filter(([k]) => k !== 'tabel' || cal).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>`;
    if (b){
      h += `<div class="bw-sec"><h3>${esc(NAMEN[b.type] || b.type)}</h3><p class="muted" id="bwPos">${b.x} , ${b.y} mm · ${b.w} × ${b.h} mm</p>`;
      if (b.type === 'regel') h += `<label class="bw-f"><span>Tekst</span><input id="bwTekst" value="${esc(b.tekst || '')}"></label>
        <p class="muted">Vult zichzelf in: {deel} {locatie} {adres} {bedrijf} {revisie} {vastgesteld} {datum}</p>
        <div class="bw-rij"><label class="bw-f"><span>Grootte (mm)</span><input type="number" id="bwGrootte" min="1.5" max="40" step="0.1" value="${b.grootte || 6}"></label>
        <label class="bw-f"><span>Uitlijning</span><select id="bwUit">${['links', 'midden', 'rechts'].map(u => `<option ${u === (b.uitlijning || 'midden') ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
        <label class="check"><input type="checkbox" id="bwVet" ${b.vet ? 'checked' : ''}> Vet</label>
        <label class="check"><input type="checkbox" id="bwHoofd" ${b.hoofdletters ? 'checked' : ''}> HOOFDLETTERS</label>
        ${kleurVeld('bwTekstKleur', b.kleur || '#111111', 'Tekstkleur')}`;
      if (b.type === 'tekst') h += `<label class="bw-f"><span>Kop</span><textarea id="bwKop" rows="2">${esc(b.kop || '')}</textarea></label>
        <label class="check"><input type="checkbox" id="bwKopTonen" ${b.kopTonen !== false ? 'checked' : ''}> Kop tonen</label>
        <label class="bw-f"><span>Welke tekst</span><select id="bwBron">${Object.entries(BRONNEN).filter(([k]) => k !== 'brw' || cal || b.bron === 'brw').map(([k, v]) => `<option value="${k}" ${k === b.bron ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="bw-f"><span>${b.bron === 'eigen' ? 'Tekst' : 'Tekst (staat op álle plattegronden)'}</span><textarea id="bwInhoud" rows="9">${esc(tekstVan(b))}</textarea></label>
        <p class="muted">Begin een regel met - voor een opsommingsteken. Een lege regel geeft witruimte.</p>
        <div class="bw-rij"><label class="bw-f"><span>Tekst (mm)</span><input type="number" id="bwGrootte" min="2" max="12" step="0.05" value="${b.grootte || 4}"></label>
        <label class="bw-f"><span>Kop (mm)</span><input type="number" id="bwKopGrootte" min="2" max="20" step="0.1" value="${b.kopGrootte || 6.6}"></label>
        <label class="bw-f"><span>Kolommen</span><input type="number" id="bwKol" min="1" max="4" value="${b.kolommen || 1}"></label></div>
        ${kleurVeld('bwKopKleur', kleurVan(T, b.kopKleur || 'hoofd'), 'Kleur van de kop')}
        <label class="check"><input type="checkbox" id="bwLijn" ${b.rechts ? 'checked' : ''}> Lijn rechts</label>`;
      if (b.type === 'legenda') h += `<div class="bw-rij"><label class="bw-f"><span>Kolommen</span><input type="number" id="bwKol" min="1" max="8" value="${b.kolommen || 1}"></label>
        <label class="bw-f"><span>Grootte (mm)</span><input type="number" id="bwGrootte" min="2" max="8" step="0.1" value="${b.grootte || 3.5}"></label></div>
        <p class="muted">De legenda toont vanzelf alleen de symbolen die op het gebouwdeel staan.</p>`;
      if (b.type === 'tabel') h += `<label class="bw-f"><span>Grootte (mm)</span><input type="number" id="bwGrootte" min="2" max="6" step="0.1" value="${b.grootte || 3.2}"></label>`;
      if (b.type === 'logo') h += `<label class="btn"><input type="file" id="bwBeeld" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden>Afbeelding kiezen</label>`;
      if (b.type !== 'tekst') h += `<div class="bw-rij">${kleurVeld('bwAchter', kleurVan(T, b.achtergrond) || '#ffffff', 'Achtergrond')}<label class="check" style="align-self:end"><input type="checkbox" id="bwGeenAchter" ${b.achtergrond ? '' : 'checked'}> Geen</label></div>`;
      h += `<label class="check"><input type="checkbox" id="bwRand" ${b.rand ? 'checked' : ''}> Rand eromheen</label>
        <div class="bw-rij"><button class="btn" id="bwVoor">Naar voren</button><button class="btn" id="bwAchterNaar">Naar achteren</button></div>
        <div class="bw-rij"><button class="btn" id="bwDup">Dupliceren</button><button class="btn danger" id="bwWeg">Verwijderen</button></div></div>`;
    } else h += `<div class="bw-sec"><p class="muted" style="margin:0">Klik een blok op het blad om het aan te passen. Sleep om te verplaatsen, sleep de hoek rechtsonder voor de maat. Blokken lijnen vanzelf uit (Alt = niet uitlijnen, Shift = op 0,1 mm).</p></div>`;
    el.innerHTML = h; bindPaneel(T, b);
  }
  function bindPaneel(T, b){
    const on = (id, ev, fn) => { const x = document.getElementById(id); if (x) x[ev] = fn; };
    const wijzig = (fn, opnieuw = true) => { const voor = snapshot(); fn(); stapAls(voor); if (opnieuw) teken(); else { const h = huidig(); if (h){ const el = document.querySelector('.bw-in'); if (el){ el.innerHTML = bladHTML(h[0], h[1], isCal(), sel); teken(); } } } };
    on('bwVoorbeeld', 'onchange', e => { const k = e.target.value; if (!k) return; wijzig(() => { const cal = isCal(), oud = sjabloon(cal), n = nieuwSjabloon(k, cal); n.hoofdkleur = oud.hoofdkleur; n.lettertype = oud.lettertype; DATA.settings.blad[cal ? 'cal' : 'ontr'] = n; sel = null; }); melding('Nieuwe indeling. Ongedaan maken kan met Ctrl+Z.'); });
    document.querySelectorAll('#bwStand button').forEach(x => x.onclick = () => wijzig(() => {
      const st = x.dataset.s === '1'; if (st === T.staand) return;
      // blokken meeschalen naar de nieuwe verhouding
      const [W, H] = maat(T); T.staand = st; const [W2, H2] = maat(T), fx = W2/W, fy = H2/H;
      for (const q of T.blokken){ q.x = Math.round(q.x*fx); q.w = Math.round(q.w*fx); q.y = Math.round(q.y*fy); q.h = Math.round(q.h*fy); } }));
    on('bwKleur', 'onchange', e => wijzig(() => { T.hoofdkleur = e.target.value; }));
    on('bwFont', 'onchange', e => wijzig(() => { T.lettertype = e.target.value; }));
    on('bwNieuw', 'onchange', e => { const t = e.target.value; if (!t) return; wijzig(() => {
      const [W, H] = maat(T), n = {id: uid('b'), type: t, x: Math.round(W/2 - 40), y: Math.round(H/2 - 20), w: 80, h: 40};
      if (t === 'tekst') Object.assign(n, {bron: 'eigen', kop: 'NIEUWE TEKST', eigen: 'Typ hier je tekst.', grootte: 4, kopGrootte: 6, kolommen: 1, kopTonen: true, h: 60});
      if (t === 'regel') Object.assign(n, {tekst: 'Nieuwe tekstregel', grootte: 6, vet: true, uitlijning: 'midden', h: 12});
      if (t === 'legenda') Object.assign(n, {kolommen: 2, grootte: 3.5});
      if (t === 'noord') Object.assign(n, {w: 20, h: 20});
      if (t === 'kaart') Object.assign(n, {w: 150, h: 110});
      T.blokken.push(n); sel = n.id; }); });
    if (!b) return;
    const num = (v, d) => { const x = parseFloat(String(v).replace(',', '.')); return isFinite(x) ? x : d; };
    on('bwTekst', 'onchange', e => wijzig(() => { b.tekst = e.target.value; }));
    on('bwGrootte', 'onchange', e => wijzig(() => { b.grootte = num(e.target.value, b.grootte); }));
    on('bwKopGrootte', 'onchange', e => wijzig(() => { b.kopGrootte = num(e.target.value, b.kopGrootte); }));
    on('bwKol', 'onchange', e => wijzig(() => { b.kolommen = Math.max(1, Math.round(num(e.target.value, 1))); }));
    on('bwUit', 'onchange', e => wijzig(() => { b.uitlijning = e.target.value; }));
    on('bwVet', 'onchange', e => wijzig(() => { b.vet = e.target.checked; }));
    on('bwHoofd', 'onchange', e => wijzig(() => { b.hoofdletters = e.target.checked; }));
    on('bwTekstKleur', 'onchange', e => wijzig(() => { b.kleur = e.target.value; }));
    on('bwKop', 'onchange', e => wijzig(() => { b.kop = e.target.value; }));
    on('bwKopTonen', 'onchange', e => wijzig(() => { b.kopTonen = e.target.checked; }));
    on('bwBron', 'onchange', e => wijzig(() => { if (e.target.value === 'eigen' && b.bron !== 'eigen') b.eigen = tekstVan(b); b.bron = e.target.value; }));
    on('bwInhoud', 'onchange', e => wijzig(() => { if (b.bron === 'eigen') b.eigen = e.target.value; else if (b.bron === 'brw') DATA.settings.texts.brw = e.target.value; else DATA.settings.texts[b.bron] = e.target.value; }));
    on('bwKopKleur', 'onchange', e => wijzig(() => { b.kopKleur = e.target.value.toLowerCase() === T.hoofdkleur.toLowerCase() ? 'hoofd' : e.target.value; }));
    on('bwLijn', 'onchange', e => wijzig(() => { b.rechts = e.target.checked; }));
    on('bwAchter', 'onchange', e => wijzig(() => { b.achtergrond = e.target.value.toLowerCase() === T.hoofdkleur.toLowerCase() ? 'hoofd' : e.target.value; }));
    on('bwGeenAchter', 'onchange', e => wijzig(() => { if (e.target.checked) delete b.achtergrond; else b.achtergrond = 'hoofd'; }));
    on('bwRand', 'onchange', e => wijzig(() => { if (e.target.checked) b.rand = 'hoofd'; else delete b.rand; }));
    on('bwVoor', 'onclick', () => wijzig(() => { const l = T.blokken, i = l.indexOf(b); l.splice(i, 1); l.push(b); }));
    on('bwAchterNaar', 'onclick', () => wijzig(() => { const l = T.blokken, i = l.indexOf(b); l.splice(i, 1); l.unshift(b); }));
    on('bwDup', 'onclick', () => wijzig(() => { const n = Object.assign(clone(b), {id: uid('b'), x: b.x + 5, y: b.y + 5}); T.blokken.push(n); sel = n.id; }));
    on('bwWeg', 'onclick', () => wijzig(() => { T.blokken.splice(T.blokken.indexOf(b), 1); sel = null; }));
    on('bwBeeld', 'onchange', async e => { const f = e.target.files[0]; if (!f) return;
      const url = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(f); });
      let beeld = url;
      if (!/svg/.test(f.type)){ const im = new Image(); im.src = url; await im.decode(); const s = Math.min(1, 1200 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width*s); c.height = Math.round(im.height*s); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); beeld = c.toDataURL('image/png'); }
      wijzig(() => { b.beeld = beeld; }); });
  }

  function aanUit(aan){
    B.bewerken = !!aan; document.getElementById('printView').classList.toggle('bw-aan', B.bewerken);
    $('#bwKnop').classList.toggle('on', B.bewerken); $('#bwKnop').textContent = B.bewerken ? 'Klaar met indeling' : 'Indeling aanpassen';
    sel = null; renderPrint();
  }
  // knop en paneel in het afdrukscherm
  (function init(){
    const top = document.querySelector('.pv-top'), go = $('#pvGo');
    go.insertAdjacentHTML('beforebegin', '<button class="btn" id="bwKnop">Indeling aanpassen</button>');
    $('#bwKnop').onclick = () => aanUit(!B.bewerken);
    $('#printView').insertAdjacentHTML('beforeend', '<aside id="bwPaneel" class="bw-paneel"></aside>');
    $('#pvBack').addEventListener('click', () => { if (B.bewerken) aanUit(false); });
    document.addEventListener('keydown', ev => {
      if (!B.bewerken || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
      // Ongedaan maken / opnieuw voor de indeling (de tekentafel zelf luistert niet zolang het afdrukscherm open is)
      const ctrl = ev.ctrlKey || ev.metaKey, k = ev.key.toLowerCase();
      if (ctrl && (k === 'z' || k === 'y')){
        ev.preventDefault(); ev.stopImmediatePropagation();
        const terug = k === 'z' && !ev.shiftKey, stapel = terug ? undoStack : redoStack;
        if (!stapel.length || !INDELING.has(stapel[stapel.length - 1])){ melding(terug ? 'Er is niets meer ongedaan te maken in de indeling.' : 'Er is niets opnieuw te doen in de indeling.'); return; }
        if (terug){ undo(); merk(redoStack[redoStack.length - 1]); } else { redo(); merk(undoStack[undoStack.length - 1]); }
        if (sel && !blok(sel)) sel = null;
        teken(); return;
      }
      if (!sel) return;
      const b = blok(sel); if (!b) return;
      const st = ev.shiftKey ? 10 : 1, d = {ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st]}[ev.key];
      if (d){ ev.preventDefault(); ev.stopImmediatePropagation(); pushUndo(); b.x += d[0]; b.y += d[1]; markDirty(); teken(); }
      else if (ev.key === 'Delete' || ev.key === 'Backspace'){ ev.preventDefault(); ev.stopImmediatePropagation(); pushUndo(); const T = sjabloon(isCal()); T.blokken.splice(T.blokken.indexOf(b), 1); sel = null; markDirty(); teken(); }
      else if (ev.key === 'Escape'){ sel = null; teken(); }
    }, true);
    void top;
  })();
  B.sjabloon = sjabloon; B.bladHTML = bladHTML;
  return B;
})();
