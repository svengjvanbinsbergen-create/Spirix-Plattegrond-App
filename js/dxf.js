"use strict";
/* Spirix Plattegrond · DXF-tekening (uit AutoCAD, Revit, ArchiCAD e.d.) inlezen en als beeld tekenen.
   Ondersteunt LINE, LWPOLYLINE, POLYLINE, ARC, CIRCLE en INSERT (blokken). De eenheid ($INSUNITS) geeft meteen de schaal.
   DWG kan de browser niet lezen: dan eerst in het tekenprogramma opslaan als DXF of PDF. */
const Dxf = (() => {
  function paren(txt){
    const r = txt.split(/\r?\n/), out = [];
    for (let i = 0; i + 1 < r.length; i += 2) out.push([parseInt(r[i].trim(), 10), r[i+1].trim()]);
    return out;
  }
  function lees(txt){
    const p = paren(txt); let i = 0, units = 0;
    const blocks = {}, entities = [];
    let sectie = null, blok = null;
    const leesEntiteit = () => {
      const type = p[i][1]; const e = {type, codes: []}; i++;
      while (i < p.length && p[i][0] !== 0){ e.codes.push(p[i]); i++; }
      return e;
    };
    while (i < p.length){
      const [c, v] = p[i];
      if (c === 0 && v === 'SECTION'){ sectie = p[i+1] && p[i+1][1]; i += 2; continue; }
      if (c === 0 && v === 'ENDSEC'){ sectie = null; i++; continue; }
      if (sectie === 'HEADER'){ if (c === 9 && v === '$INSUNITS'){ units = parseInt(p[i+1][1], 10) || 0; i += 2; continue; } i++; continue; }
      if (sectie === 'BLOCKS'){
        if (c === 0 && v === 'BLOCK'){ const e = leesEntiteit(); blok = {naam: val(e, 2), bx: num(e, 10), by: num(e, 20), items: []}; blocks[blok.naam] = blok; continue; }
        if (c === 0 && v === 'ENDBLK'){ blok = null; leesEntiteit(); continue; }
        if (c === 0 && blok){ blok.items.push(leesEntiteit()); continue; }
        i++; continue;
      }
      if (sectie === 'ENTITIES'){ if (c === 0) { entities.push(leesEntiteit()); continue; } i++; continue; }
      i++;
    }
    return {units, blocks, entities};
  }
  const val = (e, c) => { const x = e.codes.find(q => q[0] === c); return x ? x[1] : ''; };
  const num = (e, c, d = 0) => { const x = e.codes.find(q => q[0] === c); return x ? parseFloat(x[1]) : d; };
  const alle = (e, c) => e.codes.filter(q => q[0] === c).map(q => parseFloat(q[1]));

  // alles platslaan tot lijnstukken in tekeningcoördinaten
  function lijnen(d){
    const out = [];
    const T = (m, x, y) => [m[0]*x + m[2]*y + m[4], m[1]*x + m[3]*y + m[5]];
    const mul = (a, b) => [a[0]*b[0]+a[2]*b[1], a[1]*b[0]+a[3]*b[1], a[0]*b[2]+a[2]*b[3], a[1]*b[2]+a[3]*b[3], a[0]*b[4]+a[2]*b[5]+a[4], a[1]*b[4]+a[3]*b[5]+a[5]];
    function boog(m, cx, cy, r, a0, a1){
      if (a1 < a0) a1 += 360; const n = Math.max(6, Math.ceil((a1 - a0)/10)); let prev = null;
      for (let k = 0; k <= n; k++){ const a = (a0 + (a1-a0)*k/n) * Math.PI/180, q = T(m, cx + r*Math.cos(a), cy + r*Math.sin(a)); if (prev) out.push([prev, q]); prev = q; }
    }
    function doe(lijst, m, diepte){
      let poly = null;
      for (const e of lijst){
        if (e.type === 'LINE') out.push([T(m, num(e,10), num(e,20)), T(m, num(e,11), num(e,21))]);
        else if (e.type === 'LWPOLYLINE'){ const xs = alle(e, 10), ys = alle(e, 20), dicht = (num(e, 70) & 1) === 1;
          for (let k = 0; k + 1 < xs.length; k++) out.push([T(m, xs[k], ys[k]), T(m, xs[k+1], ys[k+1])]);
          if (dicht && xs.length > 2) out.push([T(m, xs[xs.length-1], ys[ys.length-1]), T(m, xs[0], ys[0])]); }
        else if (e.type === 'POLYLINE'){ poly = {pts: [], dicht: (num(e, 70) & 1) === 1}; }
        else if (e.type === 'VERTEX' && poly) poly.pts.push(T(m, num(e,10), num(e,20)));
        else if (e.type === 'SEQEND' && poly){ for (let k = 0; k + 1 < poly.pts.length; k++) out.push([poly.pts[k], poly.pts[k+1]]); if (poly.dicht && poly.pts.length > 2) out.push([poly.pts[poly.pts.length-1], poly.pts[0]]); poly = null; }
        else if (e.type === 'ARC') boog(m, num(e,10), num(e,20), num(e,40), num(e,50), num(e,51));
        else if (e.type === 'CIRCLE') boog(m, num(e,10), num(e,20), num(e,40), 0, 360);
        else if (e.type === 'INSERT' && diepte < 6){ const b = d.blocks[val(e, 2)]; if (!b) continue;
          const sx = num(e, 41, 1), sy = num(e, 42, 1), a = num(e, 50) * Math.PI/180, c = Math.cos(a), s = Math.sin(a);
          const local = [c*sx, s*sx, -s*sy, c*sy, num(e,10), num(e,20)], base = [1, 0, 0, 1, -b.bx, -b.by];
          doe(b.items, mul(m, mul(local, base)), diepte + 1); }
      }
    }
    doe(d.entities, [1, 0, 0, 1, 0, 0], 0);
    return out;
  }

  const METER = {1: 0.0254, 2: 0.3048, 4: 0.001, 5: 0.01, 6: 1, 14: 0.1};
  // tekenen op een canvas met de lange zijde = lang (pixels); geeft {canvas, mPerPx}
  function teken(txt, lang = 3200){
    const d = lees(txt), L = lijnen(d).filter(s => s.every(q => isFinite(q[0]) && isFinite(q[1])));
    if (!L.length) throw new Error('Geen lijnen gevonden in deze DXF.');
    // uitschieters (losse punten ver weg) negeren: 1e-99e percentiel
    const xs = L.flatMap(s => [s[0][0], s[1][0]]).sort((a, b) => a - b), ys = L.flatMap(s => [s[0][1], s[1][1]]).sort((a, b) => a - b);
    const q = (l, f) => l[Math.min(l.length-1, Math.max(0, Math.round(f*(l.length-1))))];
    const x0 = q(xs, 0.001), x1 = q(xs, 0.999), y0 = q(ys, 0.001), y1 = q(ys, 0.999);
    const bw = Math.max(1e-9, x1 - x0), bh = Math.max(1e-9, y1 - y0), marge = 0.03;
    const f = lang / (Math.max(bw, bh) * (1 + 2*marge));
    const W = Math.round(bw*f*(1+2*marge)), H = Math.round(bh*f*(1+2*marge)), ox = bw*marge*f, oy = bh*marge*f;
    const c = document.createElement('canvas'); c.width = Math.max(W, 10); c.height = Math.max(H, 10);
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(1.5, lang/1600); ctx.lineCap = 'round'; ctx.beginPath();
    for (const [a, b] of L){ ctx.moveTo(ox + (a[0]-x0)*f, oy + (y1-a[1])*f); ctx.lineTo(ox + (b[0]-x0)*f, oy + (y1-b[1])*f); }   // y omdraaien: in CAD loopt y omhoog
    ctx.stroke();
    let eenheid = METER[d.units];
    if (!eenheid){ const m = Math.max(bw, bh); eenheid = m > 2000 ? 0.001 : m > 200 ? 0.01 : 1; }   // geen eenheid opgegeven: gok uit de maat van het gebouw
    return {canvas: c, mPerPx: eenheid / f, lijnen: L.length, eenheidBekend: !!METER[d.units]};
  }
  return {lees, lijnen, teken};
})();
