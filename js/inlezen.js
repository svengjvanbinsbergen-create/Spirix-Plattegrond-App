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
      // ongeldige vierhoek (gekruist of hol): rood, en Verder legt uit wat er mis is
      const h = W.hoeken, goed = bol(h), kl = goed ? '#0E5A3C' : '#C62828';
      ctx.fillStyle = goed ? 'rgba(14,90,60,.10)' : 'rgba(198,40,40,.10)'; ctx.strokeStyle = kl; ctx.lineWidth = 2.5; ctx.beginPath();
      h.forEach((q, i) => { const [x, y] = P(q[0], q[1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.fill(); ctx.stroke();
      // grepen midden op elke rand: verschuift die hele rand (twee hoeken tegelijk), zoals CamScanner
      h.forEach((q, i) => { const r = h[(i + 1) % 4], [x, y] = P((q[0] + r[0])/2, (q[1] + r[1])/2), a = Math.atan2(r[1] - q[1], r[0] - q[0]);
        ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-13, -5, 26, 10, 5) : ctx.rect(-13, -5, 26, 10); ctx.fill(); ctx.stroke(); ctx.restore(); });
      h.forEach((q, i) => { const [x, y] = P(q[0], q[1]), nu = W.actief === i; ctx.fillStyle = nu ? kl : '#fff'; ctx.beginPath(); ctx.arc(x, y, nu ? 13 : 11, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = nu ? '#fff' : kl; ctx.font = '700 11px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i+1), x, y + 0.5); });
    }
    if (W.stap === 'schaal'){
      const pts = W.schaalPts;
      ctx.strokeStyle = '#B93D0A'; ctx.fillStyle = '#B93D0A'; ctx.lineWidth = 3;
      if (pts.length === 2){ const [a, b] = pts.map(q => P(q[0], q[1])); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
        // maatstreepjes haaks op de lijn, zoals een maatlijn
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L * 9, ny = (b[0] - a[0]) / L * 9; ctx.lineWidth = 2;
        for (const e of [a, b]){ ctx.beginPath(); ctx.moveTo(e[0] - nx, e[1] - ny); ctx.lineTo(e[0] + nx, e[1] + ny); ctx.stroke(); }
        if (W.mPerPx){ const m = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) * W.mPerPx, t = '≈ ' + m.toFixed(m < 10 ? 2 : 1).replace('.', ',') + ' m';
          ctx.font = '700 13px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; const tw = ctx.measureText(t).width + 14, mx = (a[0] + b[0])/2 + nx * 2.4, my = (a[1] + b[1])/2 + ny * 2.4;
          ctx.fillStyle = '#B93D0A'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(mx - tw/2, my - 11, tw, 22, 11) : ctx.rect(mx - tw/2, my - 11, tw, 22); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillText(t, mx, my + 0.5); } }
      pts.forEach((q, i) => { const [x, y] = P(q[0], q[1]); ctx.fillStyle = '#fff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, W.actief === i ? 9 : 7, 0, 7); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#B93D0A'; ctx.beginPath(); ctx.arc(x, y, 3, 0, 7); ctx.fill(); });
    }
    if (W.loep && (W.stap === 'recht' || W.stap === 'schaal')) vergrootglas(ctx, im, W.loep[0], W.loep[1], bw, bh);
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
  /* vergrootglas bij het slepen van een hoek of schaalpunt (zoals CamScanner en Adobe Scan): boven je vinger, met een
     kruisje op het exacte punt en de randen van de vierhoek of de maatlijn erin, zodat je precies op de hoek van de tekening zet */
  const LOEP = 66;
  function vergrootglas(ctx, im, px, py, bw, bh){
    const sx = T.ox + px*T.s, sy = T.oy + py*T.s, r = LOEP, k = Math.min(8, Math.max(T.s * 4, 0.5));
    let cx, cy;
    if (W.vinger){
      // vinger: aan de andere kant van het midden van het beeld (daar zit je hand niet), zoals CamScanner
      cx = sx < bw/2 ? bw - r - 12 : r + 12; cy = sy < bh/2 ? bh - r - 12 : r + 12;
    } else {
      cx = Math.max(r + 6, Math.min(bw - r - 6, sx)); cy = sy - r - 44;
      if (cy < r + 6) cy = sy + r + 44;   // te dicht bij de bovenkant: eronder
      if (cy > bh - r - 6){ cy = Math.max(r + 6, sy); cx = sx > bw/2 ? sx - r - 44 : sx + r + 44; }   // geen ruimte boven of onder: ernaast
    }
    W.loepScherm = [cx, cy];
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.closePath(); ctx.fillStyle = '#E9E4DC'; ctx.fill(); ctx.clip();
    ctx.translate(cx, cy); ctx.scale(k, k); ctx.translate(-px, -py);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, im.width, im.height); ctx.imageSmoothingEnabled = k < 2; ctx.drawImage(im, 0, 0);
    ctx.lineWidth = 2 / k; ctx.strokeStyle = W.stap === 'recht' ? (bol(W.hoeken) ? '#0E5A3C' : '#C62828') : '#B93D0A'; ctx.beginPath();
    const l = W.stap === 'recht' ? W.hoeken : W.schaalPts; l.forEach((q, i) => i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1])); if (W.stap === 'recht') ctx.closePath(); ctx.stroke();
    ctx.restore();
    // kruisje (wit met donker, zichtbaar op elke achtergrond) en een rand om het glas
    ctx.save(); ctx.lineCap = 'round';
    for (const [kl, d] of [['rgba(255,255,255,.95)', 4], ['#1f2328', 1.6]]){ ctx.strokeStyle = kl; ctx.lineWidth = d; ctx.beginPath();
      ctx.moveTo(cx - 14, cy); ctx.lineTo(cx - 4, cy); ctx.moveTo(cx + 4, cy); ctx.lineTo(cx + 14, cy); ctx.moveTo(cx, cy - 14); ctx.lineTo(cx, cy - 4); ctx.moveTo(cx, cy + 4); ctx.lineTo(cx, cy + 14); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.lineWidth = 5; ctx.strokeStyle = '#fff'; ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 10; ctx.stroke();
    ctx.shadowBlur = 0; ctx.lineWidth = 2; ctx.strokeStyle = W.stap === 'recht' ? '#0E5A3C' : '#B93D0A'; ctx.stroke(); ctx.restore();
  }
  // bolle vierhoek (niet gekruist, niet hol): anders kan hij niet rechtgezet worden
  function bol(h){ let teken0 = 0; for (let i = 0; i < 4; i++){ const a = h[i], b = h[(i + 1) % 4], c = h[(i + 2) % 4], z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    if (Math.abs(z) < 1e-6) return false; const t = Math.sign(z); if (teken0 && t !== teken0) return false; teken0 = t; } return true; }
  function naarBeeld(ev){ const r = cv().getBoundingClientRect(); return [(ev.clientX - r.left - T.ox)/T.s, (ev.clientY - r.top - T.oy)/T.s]; }

  /* slepen: een hoek, een rand (twee hoeken) of een schaalpunt. Het punt springt niet naar je vinger: het schuift mee vanaf waar
     je het pakte. Met een vinger is het grijpgebied groter. Schaalpunten: klik zet een punt (en je kunt meteen doorslepen),
     een bestaand punt pak je op om het bij te stellen; de lijn kleeft recht (horizontaal of verticaal) binnen 2°, met Shift altijd. */
  let sleep = null, loepTimer = null;
  const binnen = q => { const im = huidigBeeld(); return [Math.max(0, Math.min(im.width, q[0])), Math.max(0, Math.min(im.height, q[1]))]; };
  function rechtLijn(a, b, altijd){
    const dx = b[0] - a[0], dy = b[1] - a[1], hoek = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI) % 90, d = Math.min(hoek, 90 - hoek);
    if (!altijd && d > 2) return b;
    return Math.abs(dx) >= Math.abs(dy) ? [b[0], a[1]] : [a[0], b[1]];
  }
  function bindCanvas(){
    const c = cv();
    c.tabIndex = 0; c.setAttribute('role', 'application');
    c.setAttribute('aria-label', 'Plattegrond. Rechtzetten: toets 1 tot 4 kiest een hoek, pijltjes verschuiven hem (Shift = 10 keer zo ver). Schaal: pijltjes verschuiven het gekozen punt.');
    c.onpointerdown = ev => {
      if (!W || !huidigBeeld()) return;
      const q = naarBeeld(ev), straal = (ev.pointerType === 'touch' ? 34 : 22) / T.s; W.vinger = ev.pointerType === 'touch';
      const dichtst = l => { let best = -1, bd = straal; l.forEach((h, i) => { const d = Math.hypot(h[0]-q[0], h[1]-q[1]); if (d < bd){ bd = d; best = i; } }); return best; };
      if (W.stap === 'recht'){
        const h = W.hoeken, i = dichtst(h), m = dichtst(h.map((a, j) => { const b = h[(j + 1) % 4]; return [(a[0] + b[0])/2, (a[1] + b[1])/2]; }));
        if (i >= 0){ sleep = {soort: 'hoek', i, q0: q, p0: h[i].slice()}; W.actief = i; W.loep = h[i].slice(); }
        else if (m >= 0){ sleep = {soort: 'rand', i: m, q0: q, p0: [h[m].slice(), h[(m + 1) % 4].slice()]}; W.actief = null; const a = h[m], b = h[(m + 1) % 4]; W.loep = [(a[0] + b[0])/2, (a[1] + b[1])/2]; }
        else return;
      } else if (W.stap === 'schaal'){
        const i = dichtst(W.schaalPts);
        if (i >= 0) sleep = {soort: 'schaal', i, q0: q, p0: W.schaalPts[i].slice()};
        else { if (W.schaalPts.length >= 2) W.schaalPts = []; let p = binnen(q); if (W.schaalPts.length === 1) p = binnen(rechtLijn(W.schaalPts[0], p, ev.shiftKey)); W.schaalPts.push(p); sleep = {soort: 'schaal', i: W.schaalPts.length - 1, q0: q, p0: p.slice(), nieuw: true}; }
        W.actief = sleep.i; W.loep = W.schaalPts[sleep.i].slice();
      } else return;
      ev.preventDefault(); try { c.setPointerCapture(ev.pointerId); } catch(e){} c.focus({preventScroll: true}); teken();
    };
    c.onpointermove = ev => {
      if (!sleep) return;
      const q = naarBeeld(ev), dx = q[0] - sleep.q0[0], dy = q[1] - sleep.q0[1];
      if (sleep.soort === 'hoek'){ W.hoeken[sleep.i] = binnen([sleep.p0[0] + dx, sleep.p0[1] + dy]); W.loep = W.hoeken[sleep.i].slice(); }
      else if (sleep.soort === 'rand'){
        // de hele rand schuift mee, maar blijft binnen het beeld
        const im = huidigBeeld(), [a, b] = sleep.p0;
        const ddx = Math.max(-Math.min(a[0], b[0]), Math.min(im.width - Math.max(a[0], b[0]), dx)), ddy = Math.max(-Math.min(a[1], b[1]), Math.min(im.height - Math.max(a[1], b[1]), dy));
        W.hoeken[sleep.i] = [a[0] + ddx, a[1] + ddy]; W.hoeken[(sleep.i + 1) % 4] = [b[0] + ddx, b[1] + ddy];
        W.loep = [(a[0] + b[0])/2 + ddx, (a[1] + b[1])/2 + ddy];
      } else {
        let p = binnen([sleep.p0[0] + dx, sleep.p0[1] + dy]); const pts = W.schaalPts;
        if (pts.length === 2) p = binnen(rechtLijn(pts[1 - sleep.i], p, ev.shiftKey));
        pts[sleep.i] = p; W.loep = p.slice();
      }
      teken();
    };
    c.onpointerup = c.onpointercancel = () => {
      if (!sleep) return; const s0 = sleep; sleep = null; W.loep = null; W.loepScherm = null; teken();
      if (s0.nieuw) paneel();   // een nieuw schaalpunt: het paneel vraagt nu om het eindpunt of de lengte
      if (W.stap === 'recht' && W.fout && bol(W.hoeken)){ W.fout = ''; paneel(); }   // weer een goede vierhoek: melding weg
    };
    // toetsenbord: 1–4 kiest een hoek, pijltjes verschuiven het gekozen punt (1 schermpixel, Shift 10); het glas toont waar
    c.onkeydown = ev => {
      if (!W || ev.ctrlKey || ev.metaKey || ev.altKey) return;
      W.vinger = false;
      if (W.stap === 'recht' && /^[1-4]$/.test(ev.key)){ ev.preventDefault(); W.actief = +ev.key - 1; W.loep = W.hoeken[W.actief].slice(); teken(); loepStraks(); return; }
      const d = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]}[ev.key]; if (!d) return;
      const l = W.stap === 'recht' ? W.hoeken : W.stap === 'schaal' ? W.schaalPts : null; if (!l || !l.length) return;
      if (W.actief == null || !l[W.actief]) W.actief = W.stap === 'recht' ? 0 : l.length - 1;
      ev.preventDefault(); const st = (ev.shiftKey ? 10 : 1) / T.s, p = l[W.actief];
      l[W.actief] = binnen([p[0] + d[0]*st, p[1] + d[1]*st]); W.loep = l[W.actief].slice(); teken(); loepStraks();
    };
    c.onblur = () => { if (W && !sleep){ W.loep = null; teken(); } };
    const loepStraks = () => { clearTimeout(loepTimer); loepTimer = setTimeout(() => { if (W && !sleep){ W.loep = null; teken(); } }, 1200); };
    const box = $('#wBeeld');
    box.ondragover = ev => { ev.preventDefault(); box.classList.add('drop'); };
    box.ondragleave = () => box.classList.remove('drop');
    box.ondrop = ev => { ev.preventDefault(); box.classList.remove('drop'); if (W && W.stap === 'bestand' && ev.dataTransfer.files[0]) laadBestand(ev.dataTransfer.files[0]); };
    window.addEventListener('resize', () => { if (W && !$('#wiz').hidden) teken(); });
  }

  /* ---------- bestanden laden ---------- */
  function bezigKort(tekst){ bezig(true, tekst); setTimeout(() => bezig(false), 2600); }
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
    W.kwaliteit = null;
    if (W.bron){ resetHoeken(); W.bestandNaam = file.name; if (W.soort === 'beeld'){ zoekPapier(); try { W.kwaliteit = fotoKwaliteit(W.bron); } catch(e){ console.warn(e); } } }
    paneel(); teken();
  }
  function leeg(bm, dm){
    bm = Math.max(2, Math.min(2000, bm)); dm = Math.max(2, Math.min(2000, dm));
    const f = LANG / Math.max(bm, dm), c = document.createElement('canvas'); c.width = Math.round(bm*f); c.height = Math.round(dm*f);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    W.bron = c; W.mPerPx = 1/f; W.soort = 'leeg'; W.fout = ''; resetHoeken();
  }
  /* een foto: te donker of onscherp? Gemeten op een verkleinde grijze versie: helderheid (gemiddelde en de lichtste delen, het papier)
     en scherpte (hoe steil de randen van de lijnen zijn: de sterkste 1% van de Laplace-waarden, gedeeld door het contrast). Alleen een
     waarschuwing met tips; doorgaan mag altijd. -> {donker, onscherp, licht, scherpte} */
  function fotoKwaliteit(bron){
    const f = Math.min(1, 800 / Math.max(bron.width, bron.height)), w = Math.max(8, Math.round(bron.width * f)), h = Math.max(8, Math.round(bron.height * f));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const ctx = c.getContext('2d', {willReadFrequently: true});
    ctx.drawImage(bron, 0, 0, w, h); const d = ctx.getImageData(0, 0, w, h).data, g = new Float32Array(w * h);
    for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
    const hist = new Uint32Array(256); let som = 0; for (const v of g){ hist[Math.min(255, v | 0)]++; som += v; }
    const pct = q => { let n = 0; const doel = q * g.length; for (let i = 0; i < 256; i++){ n += hist[i]; if (n >= doel) return i; } return 255; };
    const p5 = pct(0.05), p95 = pct(0.95), contrast = Math.max(1, p95 - p5);
    const lap = []; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++){ const i = y * w + x; lap.push(Math.abs(4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w])); }
    lap.sort((a, b) => b - a); const top = lap.slice(0, Math.max(1, Math.round(lap.length * 0.01)));
    const scherpte = top.reduce((a, b) => a + b, 0) / top.length / contrast;
    const licht = som / g.length;
    return {licht: Math.round(licht), papier: p95, scherpte: Math.round(scherpte * 100) / 100, donker: p95 < 120 || (licht < 80 && p95 < 160), onscherp: contrast > 25 && scherpte < KWAL_SCHERP};
  }
  const KWAL_SCHERP = 0.45;   // geijkt: scherp ±1,3; licht zacht (0,5 px) ±0,65 nog goed; 1 px wazig ±0,36 en meer: waarschuwen
  // een foto: de hoeken van het papier alvast zoeken (zoals CamScanner); lukt dat niet, dan de hoeken van het beeld
  function zoekPapier(){ W.gevonden = false; try { const h = Herkennen.papier(W.bron); if (h && bol(h)){ W.hoeken = h; W.gevonden = true; } } catch(e){ console.warn(e); } }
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
        ${W.kwaliteit && (W.kwaliteit.donker || W.kwaliteit.onscherp) ? `<div class="melding let" role="status"><b>⚠ ${W.kwaliteit.donker && W.kwaliteit.onscherp ? 'De foto is donker en onscherp' : W.kwaliteit.donker ? 'De foto is erg donker' : 'De foto lijkt onscherp'}.</b> Lijnen en tekst komen dan slecht over. Maak hem liever opnieuw:
          <ul>${W.kwaliteit.donker ? '<li>meer licht: lamp aan of bij het raam; geen flits (die geeft een vlek op het glas of papier)</li>' : ''}${W.kwaliteit.onscherp ? '<li>houd de telefoon stil (ellebogen tegen je lichaam) en tik op de plattegrond om scherp te stellen</li>' : ''}<li>recht ervoor, zodat de hele plattegrond in beeld is</li></ul>
          <span class="s">Doorgaan met deze foto kan ook.</span></div>` : ''}
        ${W.pdf && W.pdf.numPages > 1 ? `<label class="veld"><span>Pagina van de PDF</span><select id="iPagina">${Array.from({length: W.pdf.numPages}, (_, k) => `<option value="${k+1}" ${k+1 === W.pdfNr ? 'selected' : ''}>Pagina ${k+1}</option>`).join('')}</select></label>` : ''}
        <details class="leegblok"${W.soort === 'leeg' ? ' open' : ''}><summary>Geen plattegrond? Begin leeg</summary>
          <div class="rij"><label class="veld"><span>Breedte (m)</span><input id="iBm" type="number" min="2" max="2000" value="40"></label><label class="veld"><span>Diepte (m)</span><input id="iDm" type="number" min="2" max="2000" value="25"></label></div>
          <button class="btn" id="iLeeg" type="button">Lege plattegrond maken</button></details>`;
    }
    else if (W.stap === 'recht'){
      // kort, met de knoppen bovenaan (ook op een telefoon zonder scrollen); de rest van de uitleg klapt open
      h = `<h2>2. Rechtzetten</h2>
        <p>${W.gevonden ? 'De hoeken van het papier zijn gezocht. Kloppen ze niet? Sleep de bolletjes naar de hoeken van de plattegrond.' : 'Sleep de vier bolletjes naar de hoeken van de plattegrond (1 = linksboven, met de klok mee).'}</p>
        ${W.fout ? `<p class="melding fout" role="alert">${esc(W.fout)}</p>` : ''}
        <div class="rij"><button class="btn" id="iHeel" type="button">Hele afbeelding</button>${W.soort === 'beeld' ? '<button class="btn" id="iZoek" type="button">Hoeken zoeken</button>' : ''}<button class="btn" id="iLinks" type="button" title="Linksom draaien" aria-label="Linksom draaien">↺</button><button class="btn" id="iRechts" type="button" title="Rechtsom draaien" aria-label="Rechtsom draaien">↻</button></div>
        <details class="uitleg"${innerWidth > 820 ? ' open' : ''}><summary>Uitleg</summary>
          <p class="s">De app trekt de plattegrond recht, ook als de foto scheef is genomen. Is het al een rechte scan of PDF? Laat de bolletjes in de hoeken staan, of zet ze strak om de tekening om de randen weg te snijden.</p>
          <p class="s">Tijdens het slepen toont een vergrootglas het punt precies. Met de streepjes midden op een rand schuif je die hele rand. Toetsenbord: klik op de plattegrond, dan 1–4 en de pijltjes.</p></details>`;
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
        <details class="uitleg"${innerWidth > 820 ? ' open' : ''}><summary>Uitleg</summary><p class="s">Een punt kun je daarna verslepen; het vergrootglas toont waar het precies staat. De lijn kleeft recht als hij bijna horizontaal of verticaal is (met Shift altijd).</p></details>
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
    on('iHeel', 'onclick', () => { resetHoeken(); W.gevonden = false; W.fout = ''; paneel(); teken(); });
    on('iZoek', 'onclick', () => { zoekPapier(); W.fout = ''; paneel(); teken(); if (!W.gevonden) bezigKort('Geen duidelijk vel papier gevonden: sleep de bolletjes zelf.'); });
    on('iLinks', 'onclick', () => { W.bron = Herkennen.draai90(W.bron, false); resetHoeken(); zoekPapier(); paneel(); teken(); });
    on('iRechts', 'onclick', () => { W.bron = Herkennen.draai90(W.bron, true); resetHoeken(); zoekPapier(); paneel(); teken(); });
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
      if (!bol(W.hoeken)){ W.fout = 'De vier bolletjes maken geen goede vierhoek (de lijnen kruisen of de vorm is hol). Zet ze op de vier hoeken, met de klok mee: 1 = linksboven.'; paneel(); return; }
      W.fout = '';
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
  // voor de tests: wat er nu staat (alleen lezen)
  const toestand = () => W && JSON.parse(JSON.stringify({stap: W.stap, hoeken: W.hoeken, schaalPts: W.schaalPts, loep: W.loep, loepScherm: W.loepScherm, actief: W.actief, fout: W.fout, T}));
  return {open, init, toestand, fotoKwaliteit};
})();
