"use strict";
/* Spirix Plattegrond · wat is er veranderd sinds de vorige vaststelling? Bij opnieuw vaststellen hoef je niet het hele plan na te
   lopen: het statusvenster zegt per gebouwdeel wat er anders is (Revisie.verschil, op basis van revisie.inhoud die bij elke
   vaststelling wordt bewaard), en "Op de kaart" laat het zien: nieuwe, aangepaste en verschoven onderdelen oranje omcirkeld,
   wat weg is als een gestreept kruisje. Verandert niets aan het plan.
   Draait na editor.js en status.js. */
/* global DATA, P, cur:writable, sel:writable, render, renderCanvas:writable, renderTabs, Revisie, ICONS, SZ, RW, esc */
const WIJZIGINGEN = (() => {
  const $ = s => document.querySelector(s);
  // smal werkvlak (telefoon): de balk vast onderin het zichtbare deel van het scherm, over de volle breedte
  function plaats(b){
    const st = document.getElementById('stage'), vv = window.visualViewport, smal = !st || st.getBoundingClientRect().width < 420;
    if (!smal){ b.classList.remove('rv-smal'); Object.assign(b.style, {left: '', width: '', top: '', bottom: ''}); return; }
    b.classList.add('rv-smal'); const w = vv ? vv.width : innerWidth;
    Object.assign(b.style, {left: ((vv ? vv.offsetLeft : 0) + 8) + 'px', width: (w - 16) + 'px', top: 'auto', bottom: Math.max(8, innerHeight - (vv ? vv.offsetTop + vv.height : innerHeight) + 8) + 'px'});
  }
  const KLEUR = '#d97706';
  let aan = false;

  const naamVan = t => t === 'loc' ? 'Ophanglocatie' : (ICONS[t] && ICONS[t].n) || t;
  // null: er is geen vorige vaststelling met een samenvatting; anders {versie, delen, algemeen, leeg}
  function lijst(){
    const S = DATA.settings, oud = Revisie._inhoudVan(S); if (!oud) return null;
    const v = Revisie.verschil(oud, DATA, naamVan), r = Revisie.van(S);
    return Object.assign(v, {versie: r.status === 'vastgesteld' ? r.versie : r.laatste, leeg: !v.delen.length && !v.algemeen.length});
  }
  // voor het statusvenster
  function html(){
    const S = DATA.settings, r = Revisie.van(S), l = lijst();
    if (!l){ return r.laatste ? `<div class="wz"><b>Wat is er veranderd?</b><p class="muted">Niet bekend: versie ${esc(r.laatste)} is vastgesteld vóór deze functie. Vanaf de volgende vaststelling zie je hier wat er sindsdien veranderde.</p></div>` : ''; }
    if (r.status === 'vastgesteld' && l.leeg) return '';
    if (l.leeg) return `<div class="wz"><b>Sinds versie ${esc(l.versie)}</b><p class="muted">Geen wijziging gevonden die hier apart wordt genoemd. Het plan is concept omdat er toch iets aan de inhoud veranderde; loop het na voordat je opnieuw vaststelt.</p></div>`;
    const n = l.delen.reduce((n, d) => n + d.regels.length, 0) + l.algemeen.length;
    return `<div class="wz"><div class="wz-h"><b>Sinds versie ${esc(l.versie)} veranderd</b>${l.delen.some(d => d.i >= 0 && (d.ids.length || d.weg.length)) ? '<button class="btn" type="button" id="wzKaart">Op de kaart</button>' : ''}</div>
      <ul class="wz-l">${l.delen.map(d => `<li><b>${esc(d.naam)}</b><ul>${d.regels.map(x => `<li>${esc(x)}</li>`).join('')}</ul></li>`).join('')}${l.algemeen.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
      <p class="muted" style="margin:4px 0 0">${n === 1 ? '1 wijziging' : n + ' wijzigingen'}. Loop ze na voordat je opnieuw vaststelt.</p></div>`;
  }

  /* ---------- op de kaart ---------- */
  function teken(){
    const L = document.querySelector('#cv #L'); if (!L) return;
    const oud = L.querySelector('#wzLaag'); if (oud) oud.remove();
    if (!aan) return;
    const l = lijst(), d = l && l.delen.find(x => x.i === cur); if (!d) return;
    const p = P(), r = SZ() * 0.85, sw = Math.max(3, SZ() / 12); let h = '';
    for (const id of d.ids){
      const s = (p.symbols || []).find(x => x.id === id) || (p.locations || []).find(x => x.id === id);
      if (s){ h += `<circle cx="${s.x}" cy="${s.y}" r="${r}" fill="none" stroke="#fff" stroke-width="${sw * 2.2}"/><circle cx="${s.x}" cy="${s.y}" r="${r}" fill="none" stroke="${KLEUR}" stroke-width="${sw}"/>`; continue; }
      const rt = (p.routes || []).find(x => x.id === id);
      if (rt){ const pts = rt.pts.map(q => q.join(',')).join(' '), w = RW() + sw * 4;
        h += `<polyline points="${pts}" fill="none" stroke="${KLEUR}" stroke-opacity=".45" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`; }
    }
    for (const w of d.weg){ const k = r * 0.6;
      h += `<g><circle cx="${w.x}" cy="${w.y}" r="${r}" fill="#fff" fill-opacity=".7" stroke="${KLEUR}" stroke-width="${sw}" stroke-dasharray="${sw * 2} ${sw * 1.5}"/>
        <path d="M${w.x - k} ${w.y - k}L${w.x + k} ${w.y + k}M${w.x + k} ${w.y - k}L${w.x - k} ${w.y + k}" stroke="${KLEUR}" stroke-width="${sw}"/><title>Weg: ${esc(naamVan(w.t))}</title></g>`; }
    L.insertAdjacentHTML('beforeend', `<g id="wzLaag" style="pointer-events:none">${h}</g>`);
  }
  function balk(){
    let b = $('#wzBalk'); const l = aan && lijst();
    if (!l){ if (b) b.remove(); return; }
    if (!b){ b = document.createElement('div'); b.id = 'wzBalk'; b.className = 'rv-balk wz-balk'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', 'Wijzigingen sinds de vorige vaststelling'); ($('#stage') || document.body).appendChild(b); }
    const d = l.delen.find(x => x.i === cur), andere = l.delen.filter(x => x.i >= 0 && x.i !== cur);
    b.innerHTML = `<span><b>Sinds versie ${esc(l.versie)}</b> · ${d ? esc(d.regels.join(' ')) : 'op dit gebouwdeel niets veranderd.'}${andere.length ? ` <span class="muted">Ook veranderd: ${andere.map(x => `<a href="#" data-wzi="${x.i}">${esc(x.naam)}</a>`).join(', ')}.</span>` : ''}</span>
      <span class="rv-kn"><button class="btn primary" type="button" data-wz="klaar">Klaar</button></span>`;
    b.querySelector('[data-wz=klaar]').onclick = uit;
    b.querySelectorAll('[data-wzi]').forEach(a => a.onclick = ev => { ev.preventDefault(); naar(+a.dataset.wzi); });
    plaats(b);
  }
  function naar(i){ const t = document.querySelector(`#tabs .tab[data-i="${i}"]`); if (t) t.click(); else { cur = i; sel = []; try { renderTabs(); } catch(e){} render(); } balk(); }
  function toon(){
    const l = lijst(); if (!l || l.leeg) return false;
    aan = true; const d = l.delen.find(x => x.i === cur) || l.delen.find(x => x.i >= 0);
    if (d && d.i !== cur) naar(d.i); else { render(); balk(); }
    return true;
  }
  function uit(){ aan = false; teken(); balk(); }

  (function init(){
    const rc = renderCanvas; renderCanvas = function(){ const r = rc.apply(this, arguments); try { teken(); if (aan) balk(); } catch(e){} return r; };   // eslint-disable-line no-global-assign
    document.addEventListener('keydown', ev => {
      if (!aan || ev.key !== 'Escape' || /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) || document.querySelector('dialog[open]')) return;
      ev.preventDefault(); ev.stopImmediatePropagation(); uit();
    }, true);
  })();
  return {lijst, html, toon, uit, get aan(){ return aan; }};
})();
