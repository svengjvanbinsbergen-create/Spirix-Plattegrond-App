"use strict";
/* Spirix Plattegrond · een bestaande plattegrond inlezen (foto, scan, PDF, DXF of leeg) in vijf stappen.
   Resultaat: een nieuw gebouwdeel met de opgeschoonde plattegrond als onderlegger en de herkende muren als voorstel. */
const Inlezen = (() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const LANG = 3200;   // lange zijde van een gebouwdeel in kaartpixels (de bewerktool rekent symboolmaten hierop)
  const STAPPEN = ['bestand', 'recht', 'schoon', 'schaal', 'muren'];
  let W = null, klaarCb = null;

  /* ---------- weergave van het beeld ---------- */
  const cv = () => $('#wCanvas');
  let T = {s: 1, ox: 0, oy: 0};
  function huidigBeeld(){ return W.stap === 'recht' ? W.bron : W.stap === 'bestand' ? W.bron : W.stap === 'schoon' ? (W.schoon || W.recht) : (W.schoon || W.recht); }
  function teken(){
    const c = cv(), box = $('#wBeeld'), dpr = window.devicePixelRatio || 1;
    const bw = box.clientWidth, bh = box.clientHeight; c.width = bw*dpr; c.height = bh*dpr; c.style.width = bw + 'px'; c.style.height = bh + 'px';
    const ctx = c.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, bw, bh);
    const im = W && huidigBeeld();
    if (!im){ ctx.fillStyle = '#8a8f98'; ctx.font = '600 16px Nunito, sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Sleep een foto, scan, PDF of DXF hierheen', bw/2, bh/2 - 8); ctx.font = '14px Nunito, sans-serif'; ctx.fillText('of kies links een bestand', bw/2, bh/2 + 16); return; }
    const m = 28, s = Math.min((bw - 2*m)/im.width, (bh - 2*m)/im.height); T = {s, ox: (bw - im.width*s)/2, oy: (bh - im.height*s)/2};
    ctx.fillStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.18)'; ctx.shadowBlur = 14; ctx.fillRect(T.ox, T.oy, im.width*s, im.height*s); ctx.shadowBlur = 0;
    ctx.imageSmoothingQuality = 'high';
    if (W.stap === 'muren' && W.graaf && W.murenAan) ctx.globalAlpha = 0.45;
    ctx.drawImage(im, T.ox, T.oy, im.width*s, im.height*s); ctx.globalAlpha = 1;
    const P = (x, y) => [T.ox + x*s, T.oy + y*s];
    if (W.stap === 'recht'){
      const h = W.hoeken; ctx.fillStyle = 'rgba(14,90,60,.10)'; ctx.strokeStyle = '#0E5A3C'; ctx.lineWidth = 2.5; ctx.beginPath();
      h.forEach((q, i) => { const [x, y] = P(q[0], q[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fill(); ctx.stroke();
      h.forEach((q, i) => { const [x, y] = P(q[0], q[1]); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 11, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#0E5A3C'; ctx.font = '700 11px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i+1), x, y + 0.5); });
    }
    if (W.stap === 'schaal'){
      const pts = W.schaalPts;
      ctx.strokeStyle = '#B93D0A'; ctx.fillStyle = '#B93D0A'; ctx.lineWidth = 3;
      if (pts.length === 2){ const [a, b] = pts.map(q => P(q[0], q[1])); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); }
      pts.forEach(q => { const [x, y] = P(q[0], q[1]); ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); });
    }
    if (W.stap === 'muren' && W.graaf && W.murenAan){
      const g = W.graaf, N = new Map(g.nodes.map(n => [n.id, n]));
      ctx.strokeStyle = 'rgba(91,70,160,.9)'; ctx.lineCap = 'square';
      for (const z of g.segs){ const A = N.get(z.a), B = N.get(z.b); const [ax, ay] = P(A.x, A.y), [bx, by] = P(B.x, B.y);
        ctx.lineWidth = Math.max(2, z.t*s); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
      ctx.strokeStyle = '#B93D0A'; ctx.lineWidth = 2;
      for (const o of g.openings){ const z = g.segs.find(q => q.id === o.seg); if (!z) continue; const A = N.get(z.a), B = N.get(z.b);
        const [x, y] = P(A.x + (B.x-A.x)*o.pos, A.y + (B.y-A.y)*o.pos); ctx.beginPath(); ctx.arc(x, y, Math.max(4, o.w*s/2), 0, 7); ctx.stroke(); }
    }
  }
  function naarBeeld(ev){ const r = cv().getBoundingClientRect(); return [(ev.clientX - r.left - T.ox)/T.s, (ev.clientY - r.top - T.oy)/T.s]; }

  let sleep = -1;
  function bindCanvas(){
    const c = cv();
    c.onpointerdown = ev => {
      if (!W) return;
      const q = naarBeeld(ev);
      if (W.stap === 'recht'){ let best = -1, bd = 22/T.s; W.hoeken.forEach((h, i) => { const d = Math.hypot(h[0]-q[0], h[1]-q[1]); if (d < bd){ bd = d; best = i; } });
        if (best >= 0){ sleep = best; c.setPointerCapture(ev.pointerId); } }
      else if (W.stap === 'schaal'){ const im = huidigBeeld(); q[0] = Math.max(0, Math.min(im.width, q[0])); q[1] = Math.max(0, Math.min(im.height, q[1]));
        if (W.schaalPts.length >= 2) W.schaalPts = []; W.schaalPts.push(q); teken(); paneel(); }
    };
    c.onpointermove = ev => { if (sleep < 0) return; const q = naarBeeld(ev), im = W.bron; W.hoeken[sleep] = [Math.max(0, Math.min(im.width, q[0])), Math.max(0, Math.min(im.height, q[1]))]; teken(); };
    c.onpointerup = () => { sleep = -1; };
    const box = $('#wBeeld');
    box.ondragover = ev => { ev.preventDefault(); box.classList.add('drop'); };
    box.ondragleave = () => box.classList.remove('drop');
    box.ondrop = ev => { ev.preventDefault(); box.classList.remove('drop'); if (W && W.stap === 'bestand' && ev.dataTransfer.files[0]) laadBestand(ev.dataTransfer.files[0]); };
    window.addEventListener('resize', () => { if (W && !$('#wiz').hidden) teken(); });
  }

  /* ---------- bestanden laden ---------- */
  function bezig(aan, tekst){ const b = $('#wBezig'); b.hidden = !aan; if (tekst) b.textContent = tekst; }
  async function canvasUitBeeld(file){
    const url = URL.createObjectURL(file);
    try { const im = new Image(); im.src = url; await im.decode();
      const f = Math.min(1, 4200 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
      c.width = Math.round(im.naturalWidth*f); c.height = Math.round(im.naturalHeight*f);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(im, 0, 0, c.width, c.height); return c; }
    finally { URL.revokeObjectURL(url); }
  }
  let pdfjs = null;
  async function pdfLaden(file){
    if (!pdfjs){ pdfjs = await import(new URL('vendor/pdfjs/pdf.min.mjs', location.href).href);
      pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdfjs/pdf.worker.min.mjs', location.href).href; }
    const doc = await pdfjs.getDocument({data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false}).promise;
    return doc;
  }
  async function pdfPagina(doc, nr){
    const pg = await doc.getPage(nr), v0 = pg.getViewport({scale: 1}), sc = 4200 / Math.max(v0.width, v0.height), v = pg.getViewport({scale: sc});
    const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await pg.render({canvasContext: ctx, viewport: v}).promise; return c;
  }
  async function laadBestand(file){
    const naam = (file.name || '').toLowerCase();
    W.fout = ''; W.pdf = null; W.mPerPx = null; W.soort = '';
    try {
      if (naam.endsWith('.dwg')){ W.fout = 'Een DWG-bestand kan de browser niet lezen. Sla de tekening in je tekenprogramma op als DXF of PDF en kies dat bestand.'; paneel(); return; }
      bezig(true, 'Bestand lezen…');
      if (naam.endsWith('.dxf')){
        const r = Dxf.teken(await file.text(), 4000);
        W.bron = r.canvas; W.mPerPx = r.mPerPx; W.soort = 'dxf'; W.dxfInfo = r;
      } else if (naam.endsWith('.pdf') || file.type === 'application/pdf'){
        const doc = await pdfLaden(file); W.pdf = doc; W.pdfNr = 1; W.bron = await pdfPagina(doc, 1); W.soort = 'pdf';
      } else if ((file.type || '').startsWith('image/') || /\.(jpe?g|png|webp|gif|bmp|heic)$/.test(naam)){
        W.bron = await canvasUitBeeld(file); W.soort = 'beeld';
      } else { W.fout = 'Dit bestandstype ken ik niet. Kies een foto (JPG, PNG), een PDF of een DXF.'; }
    } catch(e){ console.warn(e); W.fout = naam.endsWith('.heic') ? 'Deze foto (HEIC) kan je browser niet openen. Kies op je iPhone bij het delen "Meest compatibel", of maak een schermafbeelding.' : 'Het bestand kon niet worden gelezen: ' + (e.message || e); }
    bezig(false);
    if (W.bron){ resetHoeken(); W.bestandNaam = file.name; }
    paneel(); teken();
  }
  function leeg(bm, dm){
    bm = Math.max(2, Math.min(2000, bm)); dm = Math.max(2, Math.min(2000, dm));
    const f = LANG / Math.max(bm, dm), c = document.createElement('canvas'); c.width = Math.round(bm*f); c.height = Math.round(dm*f);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    W.bron = c; W.mPerPx = 1/f; W.soort = 'leeg'; W.fout = ''; resetHoeken();
  }
  function resetHoeken(){ const b = W.bron; W.hoeken = [[0, 0], [b.width, 0], [b.width, b.height], [0, b.height]]; }
  const isHeel = () => { const b = W.bron, h = W.hoeken; return h.every((q, i) => Math.hypot(q[0] - [0, b.width, b.width, 0][i], q[1] - [0, 0, b.height, b.height][i]) < 2); };

  /* ---------- paneel per stap ---------- */
  function stappenBalk(){
    const i = STAPPEN.indexOf(W.stap);
    $('#wStappen').querySelectorAll('li').forEach((li, k) => { li.className = k < i ? 'klaar' : k === i ? 'nu' : ''; });
    $('#wVerder').textContent = W.stap === 'muren' ? 'Klaar: naar de tekentafel' : 'Verder';
    $('#wVerder').disabled = W.stap === 'bestand' && !W.bron;
  }
  function paneel(){
    const p = $('#wPaneel'); let h = '';
    if (W.stap === 'bestand'){
      h = `<h2>1. Je plattegrond</h2>
        <label class="veld"><span>Naam van dit gebouwdeel</span><input id="iNaam" value="${esc(W.naam)}" maxlength="60" placeholder="bijv. Hal 1, Kantoor begane grond"></label>
        <div class="kies">
          <label class="btn groot"><input type="file" id="iFoto" accept="image/*" capture="environment" hidden>📷 Foto maken</label>
          <label class="btn groot"><input type="file" id="iBestand" accept="image/*,.pdf,.dxf,.dwg,application/pdf" hidden>Bestand kiezen</label>
        </div>
        <p class="s">Werkt met een foto van de plattegrond aan de muur, een scan (JPG, PNG, PDF) of een tekening van de architect (PDF of DXF). Een DXF levert meteen de juiste maten.</p>
        ${W.fout ? `<p class="melding fout">${esc(W.fout)}</p>` : ''}
        ${W.bron ? `<p class="melding goed">✓ ${esc(W.bestandNaam || (W.soort === 'leeg' ? 'Lege plattegrond' : 'Geladen'))}${W.soort === 'dxf' ? ` · ${W.dxfInfo.lijnen} lijnen${W.dxfInfo.eenheidBekend ? ', maat uit de tekening' : ', maat geschat'}` : ''}</p>` : ''}
        ${W.pdf && W.pdf.numPages > 1 ? `<label class="veld"><span>Pagina van de PDF</span><select id="iPagina">${Array.from({length: W.pdf.numPages}, (_, k) => `<option value="${k+1}" ${k+1 === W.pdfNr ? 'selected' : ''}>Pagina ${k+1}</option>`).join('')}</select></label>` : ''}
        <details class="leegblok"${W.soort === 'leeg' ? ' open' : ''}><summary>Geen plattegrond? Begin leeg</summary>
          <div class="rij"><label class="veld"><span>Breedte (m)</span><input id="iBm" type="number" min="2" max="2000" value="40"></label><label class="veld"><span>Diepte (m)</span><input id="iDm" type="number" min="2" max="2000" value="25"></label></div>
          <button class="btn" id="iLeeg" type="button">Lege plattegrond maken</button></details>`;
    }
    else if (W.stap === 'recht'){
      h = `<h2>2. Rechtzetten</h2>
        <p>Sleep de vier bolletjes naar de hoeken van de plattegrond (1 = linksboven, dan met de klok mee). De app trekt hem recht, ook als de foto scheef is genomen.</p>
        <p class="s">Is het al een rechte scan of PDF? Laat de bolletjes in de hoeken staan, of zet ze strak om de tekening om de randen weg te snijden.</p>
        <div class="rij"><button class="btn" id="iHeel" type="button">Hele afbeelding</button></div>
        <div class="rij"><button class="btn" id="iLinks" type="button" title="Linksom draaien">↺ Draaien</button><button class="btn" id="iRechts" type="button" title="Rechtsom draaien">↻ Draaien</button></div>`;
    }
    else if (W.stap === 'schoon'){
      h = `<h2>3. Opschonen</h2>
        <p>Maakt de achtergrond wit en de lijnen scherp, ook bij een schaduw op de foto of een vergeelde kopie.</p>
        <label class="veld"><span>Achtergrond wit maken</span><input type="range" id="iLicht" min="0" max="100" value="${W.opt.licht}"></label>
        <label class="vink"><input type="checkbox" id="iZw" ${W.opt.zw ? 'checked' : ''}> Alleen zwart en wit</label>
        <label class="vink"><input type="checkbox" id="iKleur" ${W.opt.kleur ? 'checked' : ''} ${W.opt.zw ? 'disabled' : ''}> Kleuren bewaren (bijv. groene vluchtroutes van de oude plattegrond)</label>
        <label class="vink"><input type="checkbox" id="iUit" ${W.opt.uit ? 'checked' : ''}> Niet opschonen, origineel houden</label>`;
    }
    else if (W.stap === 'schaal'){
      const im = huidigBeeld(), pts = W.schaalPts, L = pts.length === 2 ? Math.hypot(pts[1][0]-pts[0][0], pts[1][1]-pts[0][1]) : 0;
      const huidig = W.mPerPx ? `Nu: 1 meter = ${(1/W.mPerPx).toFixed(1).replace('.', ',')} pixels${W.soort === 'dxf' && W.dxfInfo.eenheidBekend ? ' (uit de DXF)' : ''}.` : 'Nog geen schaal. De app schat de maten tot je er een opgeeft.';
      h = `<h2>4. Schaal</h2>
        <p>Klik op het begin en het eind van een muur (of maatlijn) waarvan je de lengte weet, en vul de lengte in. Dan kloppen alle maten.</p>
        <p class="s">${huidig}</p>
        ${pts.length === 2 ? `<label class="veld"><span>Lengte van deze lijn (meter)</span><input id="iMeter" inputmode="decimal" placeholder="bijv. 12,5" value="${W.schaalM || ''}" aria-describedby="iMeterFout"></label>
          <p class="melding fout" id="iMeterFout" role="alert" hidden></p>
          <div class="rij"><button class="btn primary" id="iSchaal" type="button">Schaal instellen</button><button class="btn" id="iOpnieuw" type="button">Opnieuw klikken</button></div>`
          : `<p class="melding">${pts.length ? 'Klik nu op het eindpunt.' : 'Klik op het beginpunt.'}</p>`}
        <p class="s">Weet je geen maat? Klik op Verder; je kunt de schaal later in de tekentafel instellen door een muur een lengte te geven.</p>`;
      void im; void L;
    }
    else if (W.stap === 'muren'){
      const g = W.graaf;
      h = `<h2>5. Muren overnemen</h2>
        <p>De app heeft de muren gezocht. In paars zie je het voorstel, oranje rondjes zijn mogelijke deuropeningen. In de tekentafel klik je weg wat niet klopt en teken je aan wat mist.</p>
        <label class="vink"><input type="checkbox" id="iMurenAan" ${W.murenAan ? 'checked' : ''}> Muren overnemen</label>
        <div ${W.murenAan ? '' : 'hidden'}>
          <label class="veld"><span>Gevoeligheid</span><input type="range" id="iGev" min="0" max="100" value="${W.opt.gev}"></label>
          <div class="s schaalregel"><span>alleen duidelijke muren</span><span>alles wat erop lijkt</span></div>
          <label class="vink"><input type="checkbox" id="iDubbel" ${W.opt.dubbel ? 'checked' : ''}> Muren getekend als twee dunne lijnen herkennen</label>
          <label class="vink"><input type="checkbox" id="iDeuren" ${W.opt.deuren ? 'checked' : ''}> Deuropeningen overnemen</label>
          ${g ? `<p class="melding goed">${g.segs.length} muurstukken${W.opt.deuren ? ` en ${g.openings.length} deuropeningen` : ''} gevonden.</p>` : ''}
        </div>
        <p class="s">${W.murenAan ? '' : 'Je krijgt de plattegrond als onderlegger en trekt de muren zelf over.'}</p>`;
    }
    p.innerHTML = h; stappenBalk(); bindPaneel();
  }
  function bindPaneel(){
    const on = (id, ev, fn) => { const el = $('#' + id); if (el) el[ev] = fn; };
    on('iNaam', 'oninput', e => { W.naam = e.target.value; });
    on('iFoto', 'onchange', e => e.target.files[0] && laadBestand(e.target.files[0]));
    on('iBestand', 'onchange', e => e.target.files[0] && laadBestand(e.target.files[0]));
    on('iPagina', 'onchange', async e => { bezig(true, 'Pagina laden…'); W.pdfNr = +e.target.value; W.bron = await pdfPagina(W.pdf, W.pdfNr); resetHoeken(); bezig(false); teken(); });
    on('iLeeg', 'onclick', () => { leeg(parseFloat($('#iBm').value) || 40, parseFloat($('#iDm').value) || 25); W.bestandNaam = `Lege plattegrond van ${$('#iBm').value} × ${$('#iDm').value} m`; paneel(); teken(); });
    on('iHeel', 'onclick', () => { resetHoeken(); teken(); });
    on('iLinks', 'onclick', () => { W.bron = Herkennen.draai90(W.bron, false); resetHoeken(); teken(); });
    on('iRechts', 'onclick', () => { W.bron = Herkennen.draai90(W.bron, true); resetHoeken(); teken(); });
    let tm = null; const opnieuwSchoon = () => { clearTimeout(tm); tm = setTimeout(() => { maakSchoon(); teken(); }, 120); };
    on('iLicht', 'oninput', e => { W.opt.licht = +e.target.value; opnieuwSchoon(); });
    on('iZw', 'onchange', e => { W.opt.zw = e.target.checked; maakSchoon(); paneel(); teken(); });
    on('iKleur', 'onchange', e => { W.opt.kleur = e.target.checked; maakSchoon(); teken(); });
    on('iUit', 'onchange', e => { W.opt.uit = e.target.checked; maakSchoon(); teken(); });
    on('iOpnieuw', 'onclick', () => { W.schaalPts = []; paneel(); teken(); });
    on('iSchaal', 'onclick', () => { if (schaalUitVeld() === 'fout') return; paneel(); teken(); });
    on('iMeter', 'oninput', () => { const f = $('#iMeterFout'); if (f) f.hidden = true; });
    on('iMurenAan', 'onchange', e => { W.murenAan = e.target.checked; if (W.murenAan && !W.graaf) zoekMuren(); paneel(); teken(); });
    on('iGev', 'oninput', e => { W.opt.gev = +e.target.value; clearTimeout(tm); tm = setTimeout(() => { zoekMuren(); paneel(); teken(); }, 150); });
    on('iDubbel', 'onchange', e => { W.opt.dubbel = e.target.checked; zoekMuren(); paneel(); teken(); });
    on('iDeuren', 'onchange', e => { W.opt.deuren = e.target.checked; zoekMuren(); paneel(); teken(); });
  }
  /* de ingevulde lengte toepassen (ook als je meteen op Verder klikt): 'leeg' als er niets is ingevuld, 'fout' bij een onbruikbare waarde */
  function schaalUitVeld(){
    const veld = $('#iMeter'); if (!veld || W.schaalPts.length !== 2) return 'leeg';
    const t = String(veld.value).trim(); if (!t) return 'leeg';
    const m = parseFloat(t.replace(',', '.')), [a, b] = W.schaalPts, L = Math.hypot(b[0]-a[0], b[1]-a[1]);
    if (!(m > 0) || L < 5){
      const f = $('#iMeterFout');
      f.textContent = L < 5 ? 'De twee punten liggen te dicht bij elkaar. Klik op "Opnieuw klikken" en kies twee punten verder uit elkaar.'
        : `"${t}" is geen lengte. Vul de lengte in meter in, bijvoorbeeld 12,5. Weet je hem niet? Maak het vak leeg en klik op Verder.`;
      f.hidden = false; veld.focus(); veld.select(); return 'fout';
    }
    W.mPerPx = m / L; W.schaalM = String(m).replace('.', ','); W.schaalPts = []; return 'ok';
  }
  function maakSchoon(){ W.schoon = W.opt.uit ? null : Herkennen.opschonen(W.recht, W.opt.licht, W.opt.zw, W.opt.kleur); }
  function zoekMuren(){
    const im = W.schoon || W.recht, kort = Math.min(im.width, im.height);
    const o = {gevoeligheid: W.opt.gev, dubbel: W.opt.dubbel};
    // met een bekende schaal: deuren tussen 0,6 en 2,4 m (in analysepixels)
    if (W.mPerPx){ const f = Math.min(1, 2000 / Math.max(im.width, im.height)); o.deurMin = Math.round(0.6 / W.mPerPx * f); o.deurMax = Math.round(2.4 / W.mPerPx * f); }
    void kort;
    W.graaf = Herkennen.muren(im, o);
    if (!W.opt.deuren) W.graaf.openings = [];
  }

  /* ---------- verder / terug ---------- */
  async function verder(){
    const i = STAPPEN.indexOf(W.stap);
    if (W.stap === 'bestand'){ if (!W.bron) return; W.naam = (W.naam || '').trim() || 'Gebouwdeel';
      if (W.soort === 'dxf' || W.soort === 'leeg'){ W.recht = W.bron; W.schoon = null; W.schaalPts = []; W.stap = W.soort === 'leeg' ? 'klaar' : 'schaal'; if (W.stap === 'klaar') return afronden(); }
      else W.stap = 'recht'; }
    else if (W.stap === 'recht'){
      bezig(true, 'Rechtzetten…'); await pauze();
      try { W.recht = isHeel() ? W.bron : Herkennen.rechtzetten(W.bron, W.hoeken); } catch(e){ bezig(false); alert('Rechtzetten lukte niet: zet de vier bolletjes op vier verschillende hoeken.'); return; }
      bezig(true, 'Opschonen…'); await pauze(); maakSchoon(); bezig(false); W.stap = 'schoon'; }
    else if (W.stap === 'schoon'){ W.schaalPts = []; W.stap = 'schaal'; }
    else if (W.stap === 'schaal'){
      if (schaalUitVeld() === 'fout') return;
      bezig(true, 'Muren zoeken…'); await pauze(); if (W.murenAan) zoekMuren(); bezig(false); W.stap = 'muren'; }
    else if (W.stap === 'muren'){ return afronden(); }
    void i; paneel(); teken();
  }
  function terug(){
    const vorige = {recht: 'bestand', schoon: 'recht', schaal: W.soort === 'dxf' ? 'bestand' : 'schoon', muren: 'schaal'}[W.stap];
    if (!vorige){ sluit(); return; }
    W.stap = vorige; paneel(); teken();
  }
  const pauze = () => new Promise(r => setTimeout(r, 30));

  function afronden(){
    bezig(true, 'Gebouwdeel maken…');
    setTimeout(() => {
      const im = W.schoon || W.recht, f = LANG / Math.max(im.width, im.height);
      const w = Math.round(im.width*f), h = Math.round(im.height*f);
      const naar = (bron, kwal) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(bron, 0, 0, w, h);
        return kwal ? c.toDataURL('image/jpeg', kwal) : c.toDataURL('image/png'); };
      const lijnwerk = W.soort === 'dxf' || W.soort === 'leeg' || (W.schoon && (W.opt.zw || !W.opt.kleur));
      const underlay = naar(im, lijnwerk ? 0 : 0.88);
      const ref = W.recht && W.recht !== im ? naar(W.recht, 0.85) : underlay;
      // de onderlegger is dekkend (wit, JPEG of PNG): vluchtroutes en zones komen erbovenop (ulAlpha alleen voor echt doorzichtige onderleggers)
      const deel = nieuwDeel({name: W.naam || 'Gebouwdeel', w, h, underlay, ref, ulAlpha: false});
      if (W.mPerPx) deel.scale = Math.round(W.mPerPx / f * 1e5) / 1e5;
      if (W.murenAan && W.graaf && W.graaf.segs.length){
        const g = W.graaf, r = v => Math.round(v*f*10)/10;
        deel.walls = {nodes: g.nodes.map(n => ({id: n.id, x: r(n.x), y: r(n.y)})), segs: g.segs.map(s => ({id: s.id, a: s.a, b: s.b, t: Math.max(2, r(s.t))}))};
        deel.openings = (g.openings || []).map(o => ({id: o.id, seg: o.seg, t: 'deur', pos: o.pos, w: r(o.w), flip: false, mirror: false}));
      }
      bezig(false);
      const cb = klaarCb; sluit(true); if (cb) cb(deel);
    }, 30);
  }

  /* ---------- openen / sluiten ---------- */
  function open(projNaam, deelNaam, cb, bestand){
    klaarCb = cb;
    W = {stap: 'bestand', naam: deelNaam || '', bron: null, recht: null, schoon: null, hoeken: null, schaalPts: [], mPerPx: null, graaf: null, murenAan: true,
      opt: {licht: 50, zw: false, kleur: true, uit: false, gev: 50, dubbel: true, deuren: true}};
    $('#wProj').textContent = projNaam || '';
    $('#start').hidden = true; $('.kop').hidden = true; $('#wiz').hidden = false;
    paneel(); requestAnimationFrame(teken);
    if (bestand) laadBestand(bestand);
  }
  function sluit(klaar){ $('#wiz').hidden = true; $('#start').hidden = false; $('.kop').hidden = false; const cb = klaarCb; klaarCb = null; W = null; if (!klaar && cb) cb(null); }

  function init(){ bindCanvas(); $('#wVerder').onclick = verder; $('#wTerug').onclick = terug; }
  return {open, init};
})();
