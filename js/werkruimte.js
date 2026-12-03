"use strict";
/* Spirix Plattegrond · de tekentafel op een tablet en een telefoon
   Op een breed scherm staan gereedschap (links) en eigenschappen (rechts) vast naast de kaart. Tot 900 px breed, en tot 1100 px
   op een aanraakscherm (tablet staand en liggend, telefoon), krijgt de kaart de hele breedte en schuiven de panelen erover, zoals in Figma en Excalidraw
   op een tablet: "Gereedschap" en "Eigenschappen" bovenaan. Kies je een gereedschap of symbool, dan gaat het paneel dicht
   en tik je op de kaart. Op een telefoon (tot 600 px) komen de eigenschappen als blad van onderen, zodat de kaart erboven
   zichtbaar blijft. Esc (buiten een tekstveld) of tikken op de kaart sluit het paneel. Draait na js/editor.js. */
/* global $, sel, renderProps, VIEWMODE */
const WERKRUIMTE = (() => {
  const SMAL = '(max-width: 900px), (max-width: 1100px) and (pointer: coarse)', mq = window.matchMedia ? window.matchMedia(SMAL) : {matches: false, addEventListener(){}};
  const smal = () => mq.matches, body = document.body;
  const IC = {
    links: '<rect x="3" y="3" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="3" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="3" y="14" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/><rect x="14" y="14" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="2"/>',
    rechts: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="16" cy="6" r="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="10" cy="12" r="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="18" r="2" fill="none" stroke="currentColor" stroke-width="2"/>'
  };
  const groep = document.createElement('div'); groep.className = 'wr-knoppen'; groep.setAttribute('role', 'group'); groep.setAttribute('aria-label', 'Panelen');
  const knop = (id, tekst, ic) => `<button type="button" class="btn wr-knop" id="${id}" aria-expanded="false" title="${tekst}"><svg viewBox="0 0 24 24" aria-hidden="true">${ic}</svg><span class="wr-t">${tekst}</span><b class="wr-tel" hidden></b></button>`;
  groep.innerHTML = knop('wrLinks', 'Gereedschap', IC.links) + knop('wrRechts', 'Eigenschappen', IC.rechts);
  const na = document.getElementById('statusKnop') || document.querySelector('.top .brand'); if (na) na.insertAdjacentElement('afterend', groep);
  const kL = groep.querySelector('#wrLinks'), kR = groep.querySelector('#wrRechts');
  const links = document.querySelector('.side.left'), rechts = document.querySelector('.side.right');

  function zet(kant, aan){
    const k = kant === 'links' ? kL : kR, cls = 'toon-' + kant;
    aan = !!aan && smal() && !VIEWMODE;
    body.classList.toggle(cls, aan); k.setAttribute('aria-expanded', String(aan));
    // de andere kant dicht als er geen plaats is voor allebei (telefoon en tablet staand)
    if (aan && window.innerWidth < 900) zet(kant === 'links' ? 'rechts' : 'links', false);
    if (kant === 'rechts') try { blad(); } catch(e){}
  }
  const open = kant => body.classList.contains('toon-' + kant);
  kL.onclick = () => zet('links', !open('links'));
  kR.onclick = () => zet('rechts', !open('rechts'));

  // een gereedschap, onderdeel of symbool gekozen: paneel dicht, dan op de kaart tikken
  if (links) links.addEventListener('click', ev => {
    if (!smal() || !open('links')) return;
    if (ev.target.closest('button.tool[data-t], button.qi[data-q], button.pi')) setTimeout(() => zet('links', false), 0);
  });
  // op de kaart tikken sluit het gereedschap (de tik zelf doet wat het gekozen gereedschap doet)
  const stage = document.getElementById('stage');
  if (stage) stage.addEventListener('pointerdown', () => { if (smal() && open('links')) zet('links', false); }, true);
  document.addEventListener('keydown', ev => {
    if (ev.key !== 'Escape' || !smal() || !(open('links') || open('rechts'))) return;
    const t = ev.target; if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if (document.querySelector('dialog[open]')) return;
    zet('links', false); zet('rechts', false);
  });
  // breder geworden (tablet gedraaid, venster groter): panelen staan weer vast, dus geen "open" meer
  mq.addEventListener && mq.addEventListener('change', () => { if (!smal()){ zet('links', false); zet('rechts', false); } tel(); });
  // hoeveel er geselecteerd is, op de knop Eigenschappen
  function tel(){
    const n = Array.isArray(sel) ? sel.length : 0, b = kR.querySelector('.wr-tel');
    b.hidden = !n; b.textContent = n > 99 ? '99+' : String(n);
    kR.title = n ? `Eigenschappen (${n} geselecteerd)` : 'Eigenschappen';
  }
  try { const rp = renderProps; renderProps = function(){ const r = rp.apply(this, arguments); try { tel(); } catch(e){} return r; }; } catch(e){}   // eslint-disable-line no-global-assign
  // het schermtoetsenbord schuift over het paneel Eigenschappen heen (iOS verkleint alleen de zichtbare viewport). Dan het paneel
  // (telefoon: het onderblad, niet hoger dan wat zichtbaar is) boven het toetsenbord houden, en het veld waarin je typt in beeld schuiven.
  const telefoon = window.matchMedia ? window.matchMedia('(max-width: 600px)') : {matches: false};
  function blad(vv){
    vv = vv || window.visualViewport; if (!rechts) return;
    if (!smal() || !open('rechts') || !vv){ rechts.style.bottom = ''; rechts.style.maxHeight = ''; return; }
    // (op een tablet het paneel van rechts: dat houdt onderaan op boven het toetsenbord)
    const main = rechts.parentElement.getBoundingClientRect(), onder = Math.max(0, main.bottom - (vv.offsetTop + vv.height));
    rechts.style.bottom = onder + 'px';
    rechts.style.maxHeight = telefoon.matches ? Math.max(140, vv.offsetTop + vv.height - onder - Math.max(main.top, vv.offsetTop) - 40) + 'px' : '';
    const f = document.activeElement;
    if (f && rechts.contains(f) && /^(INPUT|TEXTAREA|SELECT)$/.test(f.tagName)){ const r = f.getBoundingClientRect(), b = rechts.getBoundingClientRect();
      if (r.bottom > b.bottom - 8 || r.top < b.top + 8) rechts.scrollTop += r.top - b.top - Math.max(8, (b.height - r.height) / 3); }
  }
  if (window.visualViewport){ window.visualViewport.addEventListener('resize', () => blad()); window.visualViewport.addEventListener('scroll', () => blad()); }
  if (rechts) rechts.addEventListener('focusin', () => setTimeout(() => blad(), 0));
  // aanraken: een muurknooppunt alleen kiezen als de vinger er echt op tikt (hooguit KNOOP_PX van het midden). Een vinger is breed en
  // de browser kan een tik naar een greep in de buurt trekken; zeker vlak na het tekenen van een muur koos een tik 23 px ernaast het
  // nieuwe knooppunt. Verder weg: de tik gaat naar wat eronder ligt (de muur, een symbool of de lege kaart).
  const KNOOP_PX = 12, doorgegeven = new WeakSet();
  document.addEventListener('pointerdown', ev => {
    if (ev.pointerType !== 'touch' || doorgegeven.has(ev)) return;
    const c = ev.target && ev.target.closest ? ev.target.closest('circle[data-node]') : null; if (!c) return;
    const m = c.getScreenCTM && c.getScreenCTM(); if (!m) return;
    const q = c.ownerSVGElement.createSVGPoint(); q.x = +c.getAttribute('cx'); q.y = +c.getAttribute('cy'); const mid = q.matrixTransform(m);
    const straal = (+c.getAttribute('r') || 0) * Math.hypot(m.a, m.b);   // een gekozen knooppunt heeft een grotere greep: die blijft heel
    if (Math.hypot(ev.clientX - mid.x, ev.clientY - mid.y) <= Math.max(KNOOP_PX, straal + 3)) return;
    ev.stopImmediatePropagation(); ev.preventDefault();
    const knopen = [...c.ownerSVGElement.querySelectorAll('circle[data-node]')], oud = knopen.map(k => k.style.pointerEvents);
    knopen.forEach(k => { k.style.pointerEvents = 'none'; });
    const onder = document.elementFromPoint(ev.clientX, ev.clientY);
    knopen.forEach((k, i) => { k.style.pointerEvents = oud[i]; });
    if (!onder) return;
    const kopie = new PointerEvent('pointerdown', {bubbles: true, cancelable: true, composed: true, pointerId: ev.pointerId, pointerType: 'touch', isPrimary: ev.isPrimary,
      clientX: ev.clientX, clientY: ev.clientY, screenX: ev.screenX, screenY: ev.screenY, button: ev.button, buttons: ev.buttons, width: ev.width, height: ev.height, pressure: ev.pressure,
      shiftKey: ev.shiftKey, ctrlKey: ev.ctrlKey, altKey: ev.altKey, metaKey: ev.metaKey});
    doorgegeven.add(kopie); onder.dispatchEvent(kopie);
  }, true);
  // Bekijken: geen panelen
  new MutationObserver(() => { if (VIEWMODE){ zet('links', false); zet('rechts', false); } }).observe(body, {attributes: true, attributeFilter: ['class']});
  tel();
  return {zet, open, smal, blad};
})();
