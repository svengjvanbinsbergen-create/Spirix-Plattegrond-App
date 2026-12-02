"use strict";
/* Spirix Plattegrond · startscherm: projecten, nieuw project, bestand openen */
(() => {
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const datum = iso => { try { const d = new Date(iso); return d.toLocaleDateString('nl-NL', {day: 'numeric', month: 'long', year: 'numeric'}) + ', ' + d.toLocaleTimeString('nl-NL', {hour: '2-digit', minute: '2-digit'}); } catch(e){ return ''; } };

  function vraag(tekst, ja, nee){
    const d = $('#dlgMelding'); $('#mTekst').textContent = tekst; $('#mJa').textContent = ja; $('#mNee').textContent = nee || 'Annuleren'; $('#mNee').hidden = nee === null;
    return new Promise(res => { $('#mJa').onclick = () => { d.close(); res(true); }; $('#mNee').onclick = () => { d.close(); res(false); }; d.oncancel = () => res(false); d.showModal(); });
  }

  /* ---------- projectenlijst: zoeken, sorteren, status, naam wijzigen, dupliceren, verwijderen (met ongedaan maken) ----------
     Zoals een bestandsbrowser (Figma, Google Drive): elke kaart heeft Openen en een menu "Meer". Alles wat je hier doet kan
     ongedaan worden gemaakt (knop in de melding of Ctrl+Z). Ongedaan maken zet het project precies terug, maar alleen als het
     intussen niet in een ander tabblad is gewijzigd. */
  const KANAAL = 'spirix-plattegrond', SORT = 'opg-start-sorteer';
  const meld = m => { try { const k = new BroadcastChannel(KANAAL); k.postMessage(m); k.close(); } catch(e){} };
  const kopie = r => JSON.parse(JSON.stringify(r));
  const plat = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const naamVan = r => r.naam || 'Zonder naam';
  const revisie = r => { const v = r && r.data && r.data.settings && r.data.settings.revisie; return v && v.status === 'vastgesteld' ? v : {status: 'concept'}; };
  const dag = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('nl-NL', {day: 'numeric', month: 'long', year: 'numeric'}); } catch(e){ return d; } };
  const vandaag = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function statusHTML(r){
    const v = revisie(r);
    if (v.status !== 'vastgesteld') return '<span class="badge b-verbeter">Concept</span>';
    return `<span class="badge b-goed">Vastgesteld</span> <span class="s">versie ${esc(v.versie || 1)}${v.datum ? ' · ' + esc(dag(v.datum)) : ''}</span>`;
  }
  let alle = [];
  let sorteer = 'recent'; try { sorteer = localStorage.getItem(SORT) === 'naam' ? 'naam' : 'recent'; } catch(e){}
  $('#sorteer').value = sorteer;

  function kaartHTML(r){
    const parts = (r.data && r.data.parts || []).filter(p => !p.calOnly), locs = parts.reduce((n, p) => n + (p.locations || []).length, 0);
    const href = `bewerken.html?p=${encodeURIComponent(r.id)}`;
    const voorbeeld = parts[0] && parts[0].underlay ? `<img src="${parts[0].underlay}" alt="" loading="lazy">` : '<div class="geenbeeld">Nog geen plattegrond</div>';
    const adres = (r.adres || '').trim();
    return `<article class="proj card" data-id="${esc(r.id)}" tabindex="-1" aria-label="${esc(naamVan(r))}">
      <a class="pbeeld" href="${href}" tabindex="-1" aria-hidden="true">${voorbeeld}</a>
      <div class="pinfo">
        <div class="ptitel"><h3><a href="${href}" class="pnaam">${esc(naamVan(r))}</a></h3>
          <button class="meer" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Meer acties voor ${esc(naamVan(r))}" title="Meer acties"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg></button></div>
        <p class="pstatus">${statusHTML(r)}</p>
        ${adres ? `<p class="s">${esc(adres)}</p>` : ''}
        <p class="s">${parts.length} gebouwde${parts.length === 1 ? 'el' : 'len'} · ${locs} ophanglocatie${locs === 1 ? '' : 's'} · gewijzigd ${esc(datum(r.gewijzigd))}</p></div>
      <div class="pacties"><a class="btn primary" href="${href}">Openen</a><button class="btn" data-a="status" type="button">Status</button></div></article>`;
  }

  async function lijst(focusId){
    alle = await Opslag.alle();
    $('#lijst').innerHTML = alle.map(kaartHTML).join('');
    toon();
    if (focusId){ const k = kaart(focusId); if (k){ k.classList.add('nieuw'); k.scrollIntoView({block: 'nearest'}); k.focus({preventScroll: true}); setTimeout(() => k.classList.remove('nieuw'), 1600); } }
  }
  const kaart = id => [...$('#lijst').children].find(k => k.dataset.id === id);
  // zoeken en sorteren zonder de kaarten opnieuw te maken (de voorbeelden zijn grote afbeeldingen)
  function toon(){
    const n = alle.length, q = plat($('#zoek').value.trim());
    $('#lijstKop').hidden = !n; $('#leeg').hidden = !!n; $('#sneltoets').hidden = !n;
    $('#sleepvak').classList.toggle('compact', n > 0);
    const volgorde = alle.slice();
    if (sorteer === 'naam') volgorde.sort((a, b) => naamVan(a).localeCompare(naamVan(b), 'nl', {numeric: true, sensitivity: 'base'}));
    let zicht = 0;
    for (const r of volgorde){
      const k = kaart(r.id); if (!k) continue;
      const tekst = plat([r.naam, r.adres, ...((r.data && r.data.parts) || []).map(p => p.name)].join(' '));
      const ja = !q || q.split(/\s+/).every(w => tekst.includes(w));
      k.hidden = !ja; if (ja) zicht++;
      $('#lijst').appendChild(k);
    }
    $('#aantal').textContent = q ? `${zicht} van ${n}` : String(n);
    $('#geenTreffers').hidden = !(n && q && !zicht);
    if (n && q && !zicht) $('#geenTekst').textContent = `Geen projecten gevonden voor "${$('#zoek').value.trim()}". Zoeken gaat op naam, adres en gebouwdeel.`;
  }
  $('#zoek').addEventListener('input', toon);
  $('#zoek').addEventListener('keydown', e => { if (e.key === 'Escape' && $('#zoek').value){ e.preventDefault(); $('#zoek').value = ''; toon(); } });
  $('#bWis').onclick = () => { $('#zoek').value = ''; toon(); $('#zoek').focus(); };
  $('#sorteer').onchange = e => { sorteer = e.target.value; try { localStorage.setItem(SORT, sorteer); } catch(x){} toon(); };

  /* ---------- ongedaan maken ---------- */
  const historie = [];   // [{tekst, paren: [[voor|null, na|null], ...]}]
  let toastT = null;
  function toast(tekst, metTerug){
    const el = $('#startToast');
    el.innerHTML = `<span>${esc(tekst)}</span>` + (metTerug ? '<button type="button" class="tbtn" id="tTerug">Ongedaan maken</button>' : '') + '<button type="button" class="tsluit" aria-label="Melding sluiten" title="Sluiten">✕</button>';
    el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, metTerug ? 10000 : 5000);
    el.querySelector('.tsluit').onclick = () => { el.hidden = true; };
    if (metTerug) $('#tTerug').onclick = () => ongedaan();
  }
  function stap(tekst, paren){ historie.push({tekst, paren}); if (historie.length > 30) historie.shift(); toast(tekst, true); }
  async function ongedaan(){
    const h = historie.pop(); if (!h){ toast('Er is niets meer ongedaan te maken.'); return; }
    // alleen als niemand het project intussen veranderde (ander tabblad, tekentafel)
    for (const [voor, na] of h.paren){
      const nu = await Opslag.lees((na || voor).id);
      if (na ? !nu || Opslag.stempel(nu) !== Opslag.stempel(na) : !!nu){ toast(`Ongedaan maken kan niet meer: "${naamVan(nu || na)}" is intussen gewijzigd.`); lijst(); return; }
    }
    for (const [voor, na] of h.paren){
      if (!voor){ await Opslag.verwijder(na.id); meld({id: na.id, weg: true}); }
      else { await Opslag.terugzetten(kopie(voor)); meld({id: voor.id, stempel: Opslag.stempel(voor), terug: true}); }
    }
    const v = h.paren[0][0]; await lijst(v && v.id);
    toast(`Ongedaan gemaakt: ${h.tekst.charAt(0).toLowerCase() + h.tekst.slice(1)}`);
  }

  /* ---------- acties ---------- */
  async function hernoemen(id){
    const k = kaart(id), r = await Opslag.lees(id); if (!k || !r) return;
    const h3 = k.querySelector('h3'), oud = naamVan(r);
    h3.innerHTML = `<input class="hernoem" maxlength="80" aria-label="Nieuwe naam voor ${esc(oud)}" value="${esc(r.naam || '')}">`;
    const inp = h3.querySelector('input'); inp.focus(); inp.select();
    let klaar = false;
    const af = async bewaar => {
      if (klaar) return; klaar = true;
      const nieuw = inp.value.trim().replace(/\s+/g, ' ');
      if (!bewaar || !nieuw || nieuw === r.naam){ await lijst(); const kk = kaart(id); if (kk) kk.querySelector('.meer').focus(); if (bewaar && !nieuw) toast('Een project heeft een naam nodig; de oude naam blijft.'); return; }
      const voor = kopie(await Opslag.lees(id) || r), na = kopie(voor);
      // de naam staat ook op de plattegronden (bedrijf); de tekentafel leidt de projectnaam daar ook van af
      na.naam = nieuw; na.data.settings = na.data.settings || {}; na.data.settings.bedrijf = nieuw;
      await Opslag.bewaar(na); meld({id, stempel: Opslag.stempel(na)});
      stap(`Naam gewijzigd in "${nieuw}"`, [[voor, kopie(na)]]);
      await lijst(); const kk = kaart(id); if (kk) kk.querySelector('.meer').focus();
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); af(true); } else if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); af(false); } });
    inp.addEventListener('blur', () => af(true));
  }
  async function dupliceren(id){
    const r = await Opslag.lees(id); if (!r) return;
    const n = kopie(r); n.id = Opslag.nieuwId(); n.naam = `${naamVan(r)} (kopie)`; n.gemaakt = new Date().toISOString(); delete n.stempel;
    n.data.settings = n.data.settings || {}; n.data.settings.bedrijf = n.naam; n.data.settings.revisie = {status: 'concept'};   // een kopie begint als concept
    await Opslag.bewaar(n);
    stap(`"${naamVan(r)}" gedupliceerd`, [[null, kopie(n)]]);
    await lijst(n.id);
  }
  async function verwijderen(id){
    const r = await Opslag.lees(id); if (!r) return;
    const volgende = (() => { const ks = [...$('#lijst').children].filter(k => !k.hidden), i = ks.findIndex(k => k.dataset.id === id); const k = ks[i + 1] || ks[i - 1]; return k && k.dataset.id; })();
    await Opslag.verwijder(id); meld({id, weg: true});   // open tekentafels laten weten dat het project weg is
    stap(`"${naamVan(r)}" verwijderd`, [[kopie(r), null]]);
    await lijst(); const k = volgende && kaart(volgende); if (k) k.querySelector('.meer').focus(); else if (!alle.length) $('#bNieuw').focus();
  }
  function statusKiezen(id){
    Opslag.lees(id).then(r => { if (!r) return;
      const v = revisie(r), d = $('#dlgStatus');
      $('#stNaam').textContent = naamVan(r);
      d.querySelector(`input[value="${v.status}"]`).checked = true;
      $('#stDatum').value = v.datum || vandaag(); $('#stVersie').value = v.status === 'vastgesteld' ? v.versie || 1 : ((r.data.settings && r.data.settings.revisie && r.data.settings.revisie.versie) || 0) + 1;
      const bij = () => { const vast = d.querySelector('input[value="vastgesteld"]').checked; $('#stVast').classList.toggle('uit', !vast); $('#stDatum').disabled = $('#stVersie').disabled = !vast; };
      d.querySelectorAll('input[name=stStatus]').forEach(x => x.onchange = bij); bij();
      $('#fStatus').onsubmit = async ev => {
        ev.preventDefault();
        const vast = d.querySelector('input[value="vastgesteld"]').checked, versie = Math.max(1, Math.round(+$('#stVersie').value || 1)), datumV = $('#stDatum').value || vandaag();
        const voor = kopie(await Opslag.lees(id) || r), na = kopie(voor), oud = (na.data.settings && na.data.settings.revisie) || {};
        na.data.settings = na.data.settings || {};
        // het versienummer blijft bewaard bij terug naar concept, zodat de volgende vaststelling verder telt
        na.data.settings.revisie = vast ? {status: 'vastgesteld', datum: datumV, versie} : Object.assign({status: 'concept'}, oud.versie ? {versie: oud.versie} : {});
        d.close();
        if (JSON.stringify(na.data.settings.revisie) === JSON.stringify(oud)) return;
        await Opslag.bewaar(na); meld({id, stempel: Opslag.stempel(na)});
        stap(vast ? `"${naamVan(r)}" vastgesteld: versie ${versie}, ${dag(datumV)}` : `"${naamVan(r)}" terug naar concept`, [[voor, kopie(na)]]);
        await lijst(); const k = kaart(id); if (k) k.querySelector('[data-a="status"]').focus();
      };
      d.showModal(); (d.querySelector('input[name=stStatus]:checked') || d.querySelector('input')).focus();
    });
  }
  function reservekopie(r){
    const blob = new Blob([JSON.stringify({app: 'spirix-plattegrond-project', versie: 1, gemaakt: new Date().toISOString(), project: r})], {type: 'application/json'});
    const el = document.createElement('a'); el.href = URL.createObjectURL(blob); el.download = `plattegrond-${(r.naam || 'project').replace(/[^\w-]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 4000);
  }
  async function actie(id, a){
    if (a === 'naam') return hernoemen(id);
    if (a === 'dup') return dupliceren(id);
    if (a === 'weg') return verwijderen(id);
    if (a === 'status') return statusKiezen(id);
    const r = await Opslag.lees(id); if (!r) return;
    if (a === 'deel') return gebouwdeelToevoegen(r);
    if (a === 'kopie') return reservekopie(r);
  }

  /* ---------- menu "Meer" (ook met rechts klikken op een kaart) ---------- */
  let menu = null;
  function sluitMenu(terug){ if (!menu) return; const m = menu; menu = null; m.el.remove(); m.knop.setAttribute('aria-expanded', 'false'); if (terug) m.knop.focus(); }
  function openMenu(knop, x, y){
    sluitMenu(); const id = knop.closest('.proj').dataset.id;
    const el = document.createElement('div'); el.className = 'pmenu'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Acties');
    el.innerHTML = [['naam', 'Naam wijzigen', 'F2'], ['dup', 'Dupliceren'], ['status', 'Status: concept of vastgesteld…'], ['deel', '+ Gebouwdeel toevoegen'], ['kopie', 'Reservekopie downloaden (.json)'], null, ['weg', 'Verwijderen', 'Delete']]
      .map(i => i ? `<button type="button" role="menuitem" tabindex="-1" data-a="${i[0]}"${i[0] === 'weg' ? ' class="gevaar"' : ''}><span>${i[1]}</span>${i[2] ? `<kbd>${i[2]}</kbd>` : ''}</button>` : '<hr>').join('');
    document.body.appendChild(el);
    const q = knop.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
    const L = x != null ? x : q.right - w, T = y != null ? y : q.bottom + 6;
    el.style.left = Math.max(8, Math.min(innerWidth - w - 8, L)) + 'px'; el.style.top = Math.max(8, T + h > innerHeight - 8 ? (y != null ? y - h : q.top - h - 6) : T) + 'px';
    knop.setAttribute('aria-expanded', 'true'); menu = {el, knop};
    const items = [...el.querySelectorAll('[role=menuitem]')]; items[0].focus();
    el.addEventListener('keydown', e => {
      const i = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown'){ e.preventDefault(); items[(i + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp'){ e.preventDefault(); items[(i - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Home'){ e.preventDefault(); items[0].focus(); } else if (e.key === 'End'){ e.preventDefault(); items[items.length - 1].focus(); }
      else if (e.key === 'Escape' || e.key === 'Tab'){ e.preventDefault(); sluitMenu(true); }
    });
    el.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; sluitMenu(false); actie(id, b.dataset.a); });
  }
  document.addEventListener('pointerdown', e => { if (menu && !menu.el.contains(e.target) && !menu.knop.contains(e.target)) sluitMenu(false); }, true);
  window.addEventListener('resize', () => sluitMenu(false));
  $('#lijst').addEventListener('click', e => {
    const m = e.target.closest('.meer'); if (m){ if (menu && menu.knop === m) sluitMenu(true); else openMenu(m); return; }
    const b = e.target.closest('[data-a]'); if (b) actie(b.closest('.proj').dataset.id, b.dataset.a);
  });
  $('#lijst').addEventListener('contextmenu', e => { const k = e.target.closest('.proj'); if (!k || e.target.closest('input')) return; e.preventDefault(); openMenu(k.querySelector('.meer'), e.clientX, e.clientY); });
  $('#lijst').addEventListener('dblclick', e => { const h = e.target.closest('h3'); if (h && !h.querySelector('input')){ e.preventDefault(); actie(h.closest('.proj').dataset.id, 'naam'); } });

  // sneltoetsen: / zoeken, F2 naam, Delete verwijderen, Ctrl+Z ongedaan maken; nooit in een tekstveld of venster
  document.addEventListener('keydown', e => {
    if ($('#start').hidden || !$('#wiz').hidden || document.querySelector('dialog[open]')) return;
    const veld = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
    if (veld) return;
    const k = document.activeElement && document.activeElement.closest && document.activeElement.closest('.proj');
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z'){ if (menu) sluitMenu(false); e.preventDefault(); ongedaan(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/' && !$('#lijstKop').hidden){ e.preventDefault(); $('#zoek').focus(); $('#zoek').select(); return; }
    if (!k || menu) return;
    if (e.key === 'F2'){ e.preventDefault(); actie(k.dataset.id, 'naam'); }
    else if (e.key === 'Delete' || e.key === 'Backspace'){ e.preventDefault(); actie(k.dataset.id, 'weg'); }
  });

  function gebouwdeelToevoegen(r, bestand){
    const n = (r.data.parts || []).filter(p => !p.calOnly).length;
    Inlezen.open(r.naam, n ? '' : 'Begane grond', async deel => {
      if (!deel){ lijst(); return; }
      const vers = await Opslag.lees(r.id) || r;   // opnieuw lezen: misschien is er intussen in een ander tabblad gewerkt
      vers.data.parts = vers.data.parts || [];
      // gebouwdelen vóór het brandweeroverzicht zetten
      const i = vers.data.parts.findIndex(p => p.calOnly); if (i >= 0) vers.data.parts.splice(i, 0, deel); else vers.data.parts.push(deel);
      await Opslag.bewaar(vers);
      location.href = `bewerken.html?p=${encodeURIComponent(r.id)}&d=${encodeURIComponent(deel.id)}`;
    }, bestand);
  }

  // nieuw project; met een bestand gaat dat meteen het inlezen in
  let wachtBestand = null;
  const nieuw = (bestand) => {
    wachtBestand = bestand || null; $('#fNieuw').reset();
    $('#nKnop').textContent = bestand ? `Verder met ${bestand.name}` : 'Verder: plattegrond inlezen';
    $('#dlgNieuw').showModal(); $('#nNaam').focus();
  };
  $('#bNieuw').onclick = () => nieuw(); $('#bNieuw2').onclick = () => nieuw(); $('#bNieuw3').onclick = () => nieuw();
  document.querySelectorAll('[data-sluit]').forEach(b => b.onclick = () => b.closest('dialog').close());
  $('#fNieuw').onsubmit = async ev => {
    ev.preventDefault(); const naam = $('#nNaam').value.trim(); if (!naam) return;
    const rec = {id: Opslag.nieuwId(), naam, adres: $('#nAdres').value.trim(), gemaakt: new Date().toISOString(), data: leegProjectData(naam, $('#nAdres').value.trim())};
    await Opslag.bewaar(rec); Opslag.vastzetten(); $('#dlgNieuw').close(); lijst(); gebouwdeelToevoegen(rec, wachtBestand); wachtBestand = null;
  };

  // een bestand: een plattegrond (PNG, JPG, PDF, DXF) start een nieuw project, een reservekopie of oud HTML-bestand wordt een project
  async function bestandGekozen(f){
    if (!f) return;
    const naam = (f.name || '').toLowerCase();
    if (/\.(json|html?)$/.test(naam)){
      let o; try { o = leesPlattegrondBestand(await f.text()); } catch(err){ await vraag('In dit bestand staan geen plattegronden. Kies een plattegrond (PNG, JPG, PDF of DXF), een reservekopie (.json) of een opgeslagen plattegrondbestand (.html).', 'Oké', null); return; }
      const d = o.data, pn = o.naam || (d.settings && d.settings.bedrijf) || f.name.replace(/\.(html?|json)$/i, '').replace(/[_-]+/g, ' ');
      d.settings = d.settings || {}; if (!d.settings.bedrijf) d.settings.bedrijf = pn;
      await Opslag.bewaar({id: Opslag.nieuwId(), naam: pn, adres: o.adres || '', gemaakt: new Date().toISOString(), data: d}); Opslag.vastzetten(); lijst(); return;
    }
    if (/\.(png|jpe?g|webp|gif|bmp|heic|pdf|dxf|dwg)$/.test(naam) || /^image\//.test(f.type) || f.type === 'application/pdf'){ nieuw(f); return; }
    await vraag('Dit bestandstype ken ik niet. Kies een foto of scan (PNG of JPG), een PDF of een DXF-tekening.', 'Oké', null);
  }
  const kies = () => $('#fImport').click();
  $('#bImporteer').onclick = kies; $('#bKies').onclick = e => { e.stopPropagation(); kies(); };
  $('#bFoto').onclick = e => { e.stopPropagation(); $('#fFoto').click(); };
  $('#bNieuw2').addEventListener('click', e => e.stopPropagation());
  $('#fImport').onchange = e => { const f = e.target.files[0]; e.target.value = ''; bestandGekozen(f); };
  $('#fFoto').onchange = e => { const f = e.target.files[0]; e.target.value = ''; bestandGekozen(f); };
  const vak = $('#sleepvak');
  vak.onclick = kies; vak.onkeydown = e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); kies(); } };
  // slepen werkt overal op het startscherm, het vak licht op
  let diepte = 0;
  const actief = () => !$('#start').hidden && !document.querySelector('dialog[open]');
  window.addEventListener('dragenter', e => { if (!actief() || !e.dataTransfer || ![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); diepte++; vak.classList.add('drop'); });
  window.addEventListener('dragover', e => { if (!actief()) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
  window.addEventListener('dragleave', () => { if (--diepte <= 0){ diepte = 0; vak.classList.remove('drop'); } });
  window.addEventListener('drop', e => { if (!actief()) return; e.preventDefault(); diepte = 0; vak.classList.remove('drop'); bestandGekozen(e.dataTransfer.files[0]); });

  Inlezen.init();
  lijst().then(async () => {
    // vanuit de tekentafel: ?p=<id>&toevoegen=1 opent meteen het inlezen
    const q = new URLSearchParams(location.search), id = q.get('p');
    if (id && q.get('toevoegen')){ const r = await Opslag.lees(id); history.replaceState(null, '', location.pathname); if (r) gebouwdeelToevoegen(r); }
  });
})();
