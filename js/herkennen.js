"use strict";
/* Spirix Plattegrond · beeldbewerking voor het inlezen van een plattegrond
   - rechtzetten (perspectief) van een foto
   - opschonen (grijs, achtergrond wit)
   - muren herkennen: rechte, horizontale en verticale muren, als dikke lijn of als twee dunne evenwijdige lijnen
   Alles gebeurt in de browser; er gaat geen beeld naar een server. */
const Herkennen = (() => {

  /* ---------- perspectief ---------- */
  // homografie die de vier punten src (x,y) op dst afbeeldt; 8 onbekenden, Gauss-eliminatie
  function homografie(src, dst){
    const A = [], b = [];
    for (let i = 0; i < 4; i++){
      const [x, y] = src[i], [u, v] = dst[i];
      A.push([x, y, 1, 0, 0, 0, -u*x, -u*y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v*x, -v*y]); b.push(v);
    }
    const n = 8;
    for (let c = 0; c < n; c++){
      let p = c; for (let r = c+1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      const d = A[c][c]; if (Math.abs(d) < 1e-12) throw new Error('punten liggen op één lijn');
      for (let r = 0; r < n; r++){ if (r === c) continue; const f = A[r][c] / d; if (!f) continue;
        for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    const h = b.map((v, i) => v / A[i][i]);
    return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
  }
  const afstand = (a, b) => Math.hypot(a[0]-b[0], a[1]-b[1]);

  // canvas rechtzetten: hoeken in volgorde linksboven, rechtsboven, rechtsonder, linksonder
  function rechtzetten(bron, hoeken, maxZijde = 3200){
    const [lb, rb, ro, lo] = hoeken;
    let W = Math.max(afstand(lb, rb), afstand(lo, ro)), H = Math.max(afstand(lb, lo), afstand(rb, ro));
    const f = Math.min(1, maxZijde / Math.max(W, H)); W = Math.max(10, Math.round(W*f)); H = Math.max(10, Math.round(H*f));
    const M = homografie([[0,0],[W,0],[W,H],[0,H]], hoeken);   // doel -> bron
    const sw = bron.width, sh = bron.height;
    const si = bron.getContext('2d').getImageData(0, 0, sw, sh).data;
    const uit = document.createElement('canvas'); uit.width = W; uit.height = H;
    const ctx = uit.getContext('2d'), img = ctx.createImageData(W, H), o = img.data;
    for (let y = 0; y < H; y++){
      for (let x = 0; x < W; x++){
        const den = M[6]*x + M[7]*y + 1, sx = (M[0]*x + M[1]*y + M[2]) / den, sy = (M[3]*x + M[4]*y + M[5]) / den;
        const k = (y*W + x) * 4;
        if (sx < 0 || sy < 0 || sx >= sw-1 || sy >= sh-1){ o[k]=o[k+1]=o[k+2]=255; o[k+3]=255; continue; }
        const x0 = sx|0, y0 = sy|0, fx = sx-x0, fy = sy-y0, i00 = (y0*sw+x0)*4, i10 = i00+4, i01 = i00+sw*4, i11 = i01+4;
        for (let c = 0; c < 3; c++){
          o[k+c] = (si[i00+c]*(1-fx) + si[i10+c]*fx)*(1-fy) + (si[i01+c]*(1-fx) + si[i11+c]*fx)*fy;
        }
        o[k+3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    return uit;
  }

  /* ---------- opschonen ---------- */
  function grijs(d, n){ const g = new Uint8ClampedArray(n); for (let i = 0, k = 0; i < n; i++, k += 4) g[i] = (d[k]*0.299 + d[k+1]*0.587 + d[k+2]*0.114) | 0; return g; }
  function otsu(g){
    const hist = new Array(256).fill(0); for (let i = 0; i < g.length; i++) hist[g[i]]++;
    const tot = g.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i*hist[i];
    let sB = 0, wB = 0, best = 0, t = 128;
    for (let i = 0; i < 256; i++){ wB += hist[i]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sB += i*hist[i];
      const mB = sB/wB, mF = (sum-sB)/wF, v = wB*wF*(mB-mF)*(mB-mF); if (v > best){ best = v; t = i; } }
    return t;
  }
  // achtergrond wit maken (vergeelde scan, schaduw van een foto) en eventueel zwart-wit
  // licht: 0..100 (hoe agressief lichte tinten wit worden), zw: alleen zwart en wit
  function opschonen(bron, licht = 50, zw = false, kleurHouden = false){
    const W = bron.width, H = bron.height, c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.drawImage(bron, 0, 0);
    const img = ctx.getImageData(0, 0, W, H), d = img.data, n = W*H;
    // achtergrond per blok schatten (helder percentiel), zodat een schaduw aan één kant niet alles grijs maakt
    const g = grijs(d, n), B = 48, bw = Math.ceil(W/B), bh = Math.ceil(H/B), bg = new Float32Array(bw*bh);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++){
      const h = new Uint32Array(256); let m = 0;
      for (let y = by*B; y < Math.min(H, (by+1)*B); y += 2) for (let x = bx*B; x < Math.min(W, (bx+1)*B); x += 2){ h[g[y*W+x]]++; m++; }
      let acc = 0, v = 255; for (let i = 255; i >= 0; i--){ acc += h[i]; if (acc >= m*0.3){ v = i; break; } }
      bg[by*bw+bx] = Math.max(v, 60);
    }
    const t = otsu(g), drempel = 0.55 + (licht/100)*0.4;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
      const i = y*W + x, k = i*4;
      // bilineair de achtergrond van de blokken
      const gx = Math.min(bw-1, Math.max(0, x/B - 0.5)), gy = Math.min(bh-1, Math.max(0, y/B - 0.5)), x0 = gx|0, y0 = gy|0, x1 = Math.min(bw-1, x0+1), y1 = Math.min(bh-1, y0+1), fx = gx-x0, fy = gy-y0;
      const b = (bg[y0*bw+x0]*(1-fx) + bg[y0*bw+x1]*fx)*(1-fy) + (bg[y1*bw+x0]*(1-fx) + bg[y1*bw+x1]*fx)*fy;
      const r = Math.min(1, g[i] / b);   // 1 = zo licht als de achtergrond
      let v;
      if (zw) v = (g[i] <= t && r < drempel + 0.1) || r < drempel - 0.1 ? 0 : 255;
      else v = r >= drempel ? 255 : Math.round(255 * Math.pow(r / drempel, 1.6));
      if (kleurHouden && !zw && v < 255){ const f = v / Math.max(1, g[i]); d[k] = Math.min(255, d[k]*f); d[k+1] = Math.min(255, d[k+1]*f); d[k+2] = Math.min(255, d[k+2]*f); }
      else { d[k] = d[k+1] = d[k+2] = v; }
    }
    ctx.putImageData(img, 0, 0);
    return c;
  }

  function draai90(bron, rechtsom = true){
    const c = document.createElement('canvas'); c.width = bron.height; c.height = bron.width;
    const ctx = c.getContext('2d'); ctx.translate(c.width/2, c.height/2); ctx.rotate((rechtsom ? 90 : -90) * Math.PI/180);
    ctx.drawImage(bron, -bron.width/2, -bron.height/2); return c;
  }

  /* ---------- muren herkennen ----------
     opties: dikte {min,max} in analysepixels, minLengte, dubbel (twee dunne lijnen = muur), deurBreedte {min,max} (analysepixels)
     resultaat in de coördinaten van het bronbeeld: {nodes, segs, openings} in het formaat van de bewerktool */
  function muren(bron, opt = {}){
    const maxZ = opt.analyse || 2000, f = Math.min(1, maxZ / Math.max(bron.width, bron.height));
    const W = Math.round(bron.width*f), H = Math.round(bron.height*f);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H); ctx.drawImage(bron, 0, 0, W, H);
    const px = ctx.getImageData(0, 0, W, H).data, g = grijs(px, W*H), t = Math.min(otsu(g), 200), donker = new Uint8Array(W*H);
    // muren zijn zwart of grijs: gekleurde dingen (symbolen, groene vluchtroutes, blauwe labels) tellen niet mee
    for (let i = 0, k = 0; i < g.length; i++, k += 4){ const mx = Math.max(px[k], px[k+1], px[k+2]), mn = Math.min(px[k], px[k+1], px[k+2]);
      donker[i] = g[i] <= t && (mx - mn < 70 || mx < 70) ? 1 : 0; }
    const kort = Math.min(W, H);
    const gev = (opt.gevoeligheid ?? 50) / 100;   // 0 = alleen duidelijke muren, 1 = alles wat erop lijkt
    const minL = opt.minLengte || Math.max(14, Math.round(kort * (0.05 - 0.035*gev)));
    const tMin = opt.dikteMin || Math.max(3, Math.round(kort * 0.0022)), tMax = opt.dikteMax || Math.max(tMin + 4, Math.round(kort * 0.03));
    const dubbel = opt.dubbel !== false;

    const H_ = banden(donker, W, H, minL, false), V_ = banden(donker, W, H, minL, true);
    const pick = (lijst, vert) => {
      const dik = [], dun = [];
      for (const b of lijst){ if (b.t >= tMin && b.t <= tMax) dik.push(b); else if (b.t < tMin) dun.push(b); }
      if (dubbel) dik.push(...paren(dun, Math.max(tMin+1, Math.round(kort*0.003)), Math.max(tMax, Math.round(kort*0.025)), donker, W, vert));
      return dik;
    };
    let hor = pick(H_, false), ver = pick(V_, true);
    // stukken op één lijn samenvoegen; korte gaten = deuropening
    const deurMin = opt.deurMin || Math.round(kort*0.012), deurMax = opt.deurMax || Math.round(kort*0.06);
    const deurenH = [], deurenV = [];
    hor = samenvoegen(hor, deurMin, deurMax, deurenH); ver = samenvoegen(ver, deurMin, deurMax, deurenV);
    // muurtjes die korter zijn dan hun dikte x 2 weg (meestal tekst of arcering)
    hor = hor.filter(b => b.b - b.a >= Math.max(minL*0.8, b.t*2.2)); ver = ver.filter(b => b.b - b.a >= Math.max(minL*0.8, b.t*2.2));
    aansluiten(hor, ver);
    const graaf = losseWeg(bouwGraaf(hor, ver, deurenH, deurenV), minL);
    // terug naar de maat van het bronbeeld
    const s = 1 / f, r = v => Math.round(v * s * 10) / 10;
    graaf.nodes.forEach(n => { n.x = r(n.x); n.y = r(n.y); });
    graaf.segs.forEach(z => { z.t = Math.max(1, r(z.t)); });
    graaf.openings.forEach(o => { o.w = r(o.w); });
    graaf.info = {analyse: [W, H], drempel: t, minLengte: minL, dikte: [tMin, tMax]};
    return graaf;
  }

  // runs van donkere pixels (lengte >= minL) per rij, samengevoegd tot banden over opeenvolgende rijen
  function banden(m, W, H, minL, vert){
    const N = vert ? W : H, L = vert ? H : W, at = vert ? (i, j) => m[j*W + i] : (i, j) => m[i*W + j];
    const klaar = []; let actief = [];
    for (let i = 0; i < N; i++){
      const runs = []; let s = -1;
      for (let j = 0; j <= L; j++){ const v = j < L ? at(i, j) : 0; if (v && s < 0) s = j; else if (!v && s >= 0){ if (j - s >= minL) runs.push([s, j-1]); s = -1; } }
      const volgend = [], gebruikt = new Set();
      for (const [a, b] of runs){
        let best = null, bo = 0;
        for (const band of actief){ if (gebruikt.has(band)) continue;
          const o = Math.min(b, band.lb) - Math.max(a, band.la); const kort = Math.min(b-a, band.lb-band.la);
          if (o > 0.6*kort && o > bo){ best = band; bo = o; } }
        if (best){ gebruikt.add(best); best.t++; best.som += i; best.as.push(a); best.bs.push(b); best.la = a; best.lb = b; volgend.push(best); }
        else volgend.push({t:1, som:i, as:[a], bs:[b], la:a, lb:b, start:i});
      }
      for (const band of actief) if (!gebruikt.has(band)) klaar.push(band);
      actief = volgend;
    }
    klaar.push(...actief);
    return klaar.map(b => ({pos: b.som / b.t, a: mediaan(b.as), b: mediaan(b.bs), t: b.t, p0: b.start, vert}));
  }
  const mediaan = l => { const s = [...l].sort((x, y) => x - y); return s[s.length >> 1]; };

  // twee dunne evenwijdige lijnen met een muurdikte ertussen = één muur
  function paren(dun, gMin, gMax, m, W, vert){
    const uit = [], weg = new Set();
    dun.sort((x, y) => x.pos - y.pos);
    for (let i = 0; i < dun.length; i++){ const A = dun[i]; if (weg.has(A)) continue;
      let best = null, bs = 0;
      for (let j = i+1; j < dun.length; j++){ const B = dun[j]; const d = B.pos - A.pos; if (d > gMax) break; if (d < gMin || weg.has(B)) continue;
        const o = Math.min(A.b, B.b) - Math.max(A.a, B.a), kort = Math.min(A.b-A.a, B.b-B.a); if (o < 0.7*kort) continue;
        const sc = o / (1 + d*0.02); if (sc > bs){ bs = sc; best = B; } }
      if (best){ weg.add(A); weg.add(best);
        uit.push({pos: (A.pos + best.pos)/2, a: Math.max(A.a, best.a), b: Math.min(A.b, best.b), t: best.pos - A.pos + Math.max(A.t, best.t), vert, dubbel: true}); }
    }
    return uit;
  }

  function samenvoegen(lijst, deurMin, deurMax, deuren){
    lijst.sort((x, y) => x.pos - y.pos || x.a - y.a);
    // groepen op (bijna) dezelfde lijn
    const groepen = [];
    for (const b of lijst){ const g = groepen.find(G => Math.abs(G.pos - b.pos) <= Math.max(2, Math.max(G.t, b.t)*0.6)); if (g){ g.items.push(b); g.pos = (g.pos*g.n + b.pos)/(g.n+1); g.n++; g.t = Math.max(g.t, b.t); } else groepen.push({pos:b.pos, t:b.t, n:1, items:[b]}); }
    const uit = [];
    for (const G of groepen){
      const it = G.items.sort((x, y) => x.a - y.a); let cur = null;
      for (const b of it){
        if (!cur){ cur = Object.assign({}, b, {pos: G.pos, gaten: []}); continue; }
        const gat = b.a - cur.b;
        if (gat <= Math.max(3, cur.t*1.2)){ cur.b = Math.max(cur.b, b.b); cur.t = Math.max(cur.t, b.t); }
        else if (gat >= deurMin && gat <= deurMax){ cur.gaten.push([cur.b, b.a]); cur.b = Math.max(cur.b, b.b); cur.t = Math.max(cur.t, b.t); }
        else { uit.push(cur); cur = Object.assign({}, b, {pos: G.pos, gaten: []}); }
      }
      if (cur) uit.push(cur);
    }
    // gaten aan het eind van een muur zijn geen deur
    for (const w of uit) for (const [a, b] of w.gaten) deuren.push({w, a, b});
    return uit;
  }

  // uiteinden van muren vastmaken aan de muur waar ze tegenaan lopen (hoeken en T-aansluitingen)
  function aansluiten(hor, ver){
    const tol = w => Math.max(4, w.t * 1.5);
    for (let ronde = 0; ronde < 2; ronde++){
      for (const [A, B] of [[hor, ver], [ver, hor]]){
        for (const w of A){
          for (const kant of ['a', 'b']){
            const e = w[kant]; let best = null, bd = Infinity;
            for (const v of B){
              const d = Math.abs(v.pos - e); if (d > tol(w) + v.t) continue;
              if (w.pos < v.a - tol(v) - w.t || w.pos > v.b + tol(v) + w.t) continue;
              if (d < bd){ bd = d; best = v; }
            }
            if (best){ w[kant] = best.pos; if (w.pos < best.a) best.a = w.pos; if (w.pos > best.b) best.b = w.pos; }
          }
        }
      }
    }
  }

  function bouwGraaf(hor, ver, deurenH, deurenV){
    const nodes = [], segs = [], openings = []; let nId = 0, sId = 0, oId = 0;
    const knoop = (x, y) => { for (const n of nodes) if (Math.abs(n.x - x) < 2.5 && Math.abs(n.y - y) < 2.5) return n; const n = {id: 'n' + (++nId), x, y}; nodes.push(n); return n; };
    const alle = [...hor.map(w => ({w, vert:false})), ...ver.map(w => ({w, vert:true}))];
    // punten op elke muur: eigen uiteinden + aansluitingen van andere muren
    for (const {w, vert} of alle){
      const pts = new Set([w.a, w.b]);
      for (const {w: o, vert: ov} of alle){ if (ov === vert) continue;
        for (const e of [o.a, o.b]) if (Math.abs(e - w.pos) < 1 && o.pos > w.a + 1 && o.pos < w.b - 1) pts.add(o.pos);
        // kruisingen (plus-vorm)
        if (o.pos > w.a + 1 && o.pos < w.b - 1 && w.pos > o.a + 1 && w.pos < o.b - 1) pts.add(o.pos);
      }
      const lijst = [...pts].sort((x, y) => x - y);
      const P = v => vert ? knoop(w.pos, v) : knoop(v, w.pos);
      for (let i = 0; i < lijst.length - 1; i++){
        const a = lijst[i], b = lijst[i+1]; if (b - a < 1) continue;
        const s = {id: 'w' + (++sId), a: P(a).id, b: P(b).id, t: Math.round(w.t*10)/10};
        segs.push(s);
        // deuropeningen die op dit stuk vallen
        for (const d of (vert ? deurenV : deurenH)) if (d.w === w && d.a >= a - 1 && d.b <= b + 1){
          const mid = (d.a + d.b)/2; openings.push({id: 'o' + (++oId), seg: s.id, t: 'deur', pos: Math.round((mid - a)/(b - a)*1000)/1000, w: d.b - d.a, flip: false, mirror: false, voorstel: true});
        }
      }
    }
    return {nodes, segs, openings};
  }

  // kleine losse groepjes (letters van een titel, een kompasroos, een symbool) weghalen
  function losseWeg(g, minL){
    const N = new Map(g.nodes.map(n => [n.id, n])), buur = new Map(g.nodes.map(n => [n.id, []]));
    for (const s of g.segs){ buur.get(s.a).push(s); buur.get(s.b).push(s); }
    const groep = new Map(); let gi = 0;
    for (const n of g.nodes){ if (groep.has(n.id)) continue; gi++; const stapel = [n.id]; groep.set(n.id, gi);
      while (stapel.length){ const id = stapel.pop(); for (const s of buur.get(id)){ const o = s.a === id ? s.b : s.a; if (!groep.has(o)){ groep.set(o, gi); stapel.push(o); } } } }
    const info = new Map();
    for (const s of g.segs){ const k = groep.get(s.a), A = N.get(s.a), B = N.get(s.b); let I = info.get(k); if (!I){ I = {L:0, x0:1e9, y0:1e9, x1:-1e9, y1:-1e9}; info.set(k, I); }
      I.L += Math.hypot(B.x-A.x, B.y-A.y); I.x0 = Math.min(I.x0, A.x, B.x); I.x1 = Math.max(I.x1, A.x, B.x); I.y0 = Math.min(I.y0, A.y, B.y); I.y1 = Math.max(I.y1, A.y, B.y); }
    const weg = new Set(); for (const [k, I] of info) if (I.L < minL*5 && Math.max(I.x1-I.x0, I.y1-I.y0) < minL*3.2) weg.add(k);
    const segs = g.segs.filter(s => !weg.has(groep.get(s.a))), ids = new Set(segs.map(s => s.id)), used = new Set(segs.flatMap(s => [s.a, s.b]));
    return {nodes: g.nodes.filter(n => used.has(n.id)), segs, openings: g.openings.filter(o => ids.has(o.seg))};
  }

  /* ---------- de hoeken van het papier vinden (voor een foto) ----------
     Verkleind beeld, drempel (Otsu): het papier is het lichte deel. Alle grote lichte vlakken samen (de lijnen van de tekening
     knippen het papier soms in stukken), en daarvan de uiterste punten links-boven, rechts-boven, rechts-onder en links-onder.
     Geeft null als het niet overtuigt (geen duidelijk papier, of het papier vult al het hele beeld, zoals bij een scan). */
  function papier(bron){
    const f = Math.min(1, 320 / Math.max(bron.width, bron.height)), w = Math.max(8, Math.round(bron.width * f)), h = Math.max(8, Math.round(bron.height * f));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', {willReadFrequently: true}); x.drawImage(bron, 0, 0, w, h);
    const n = w * h, g = grijs(x.getImageData(0, 0, w, h).data, n), t = otsu(g), licht = new Uint8Array(n);
    let aantalLicht = 0; for (let i = 0; i < n; i++) if (g[i] > t){ licht[i] = 1; aantalLicht++; }
    if (aantalLicht < n * 0.15 || aantalLicht > n * 0.92) return null;
    // vlakken (4-buren); alleen vlakken van minstens 1% tellen
    const lab = new Int32Array(n), stapel = new Int32Array(n), groot = []; let nr = 0;
    for (let i = 0; i < n; i++){ if (!licht[i] || lab[i]) continue; nr++; let sp = 0, cnt = 0; stapel[sp++] = i; lab[i] = nr;
      while (sp){ const k = stapel[--sp]; cnt++; const kx = k % w;
        for (const m of [kx > 0 ? k - 1 : -1, kx < w - 1 ? k + 1 : -1, k - w, k + w]) if (m >= 0 && m < n && licht[m] && !lab[m]){ lab[m] = nr; stapel[sp++] = m; } }
      if (cnt >= n * 0.01) groot.push(nr); }
    if (!groot.length) return null;
    const mag = new Uint8Array(nr + 1); groot.forEach(k => { mag[k] = 1; });
    let tl = [0, 0, Infinity], tr = [0, 0, -Infinity], br = [0, 0, -Infinity], bl = [0, 0, Infinity], opp = 0;
    for (let i = 0; i < n; i++){ if (!mag[lab[i]]) continue; opp++; const px = i % w, py = (i / w) | 0;
      if (px + py < tl[2]) tl = [px, py, px + py]; if (px - py > tr[2]) tr = [px, py, px - py];
      if (px + py > br[2]) br = [px, py, px + py]; if (px - py < bl[2]) bl = [px, py, px - py]; }
    // het vlak moet het grootste deel van de gevonden vierhoek vullen (anders is het geen vel papier)
    const q = [tl, tr, br, bl], vlak = Math.abs(q.reduce((a, p, i) => { const r = q[(i + 1) % 4]; return a + p[0] * r[1] - r[0] * p[1]; }, 0)) / 2;
    if (vlak < n * 0.15 || opp < vlak * 0.8) return null;
    const terug = 1 / f, rand = (v, m) => Math.max(0, Math.min(m, v));
    // een halve pixel naar buiten (de rand van het verkleinde beeld)
    const uit = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    return q.map((p, i) => [rand((p[0] + 0.5 + uit[i][0]) * terug, bron.width), rand((p[1] + 0.5 + uit[i][1]) * terug, bron.height)]);
  }

  return {homografie, rechtzetten, opschonen, draai90, muren, otsu, papier};
})();
