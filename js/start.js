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

  /* ---------- projectenlijst: zoeken, sorteren, raster of lijst, status, naam wijzigen, dupliceren, prullenbak ----------
     Zoals een bestandsbrowser (Figma, Google Drive). Verwijderen zet een project in de prullenbak (blijft bewaard, ook na
     herladen; na 30 dagen definitief weg). Daar zet je het terug, of verwijder je het definitief (met een vraag vooraf).
     Naam, status, dupliceren en verwijderen zijn ook direct ongedaan te maken (melding of Ctrl+Z), maar nooit over werk heen
     dat intussen in een ander tabblad is gedaan. Andere tabbladen (startscherm of tekentafel) melden wat ze bewaren;
     deze lijst ververst dan vanzelf. */
  const KANAAL = 'spirix-plattegrond', SORT = 'opg-start-sorteer', WEERGAVE = 'opg-start-weergave', GROEP = 'opg-start-groep', DICHT = 'opg-start-dicht', DAGEN = 30;
  const PAGINA = Math.random().toString(36).slice(2);   // eigen berichten niet als "ander tabblad" behandelen
  const meld = m => { try { const k = new BroadcastChannel(KANAAL); k.postMessage(Object.assign({van: 'start', bron: PAGINA}, m)); k.close(); } catch(e){} };
  const kopie = r => JSON.parse(JSON.stringify(r));
  const plat = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const naamVan = r => (r && r.naam) || 'Zonder naam';
  const inst = r => (r && r.data && r.data.settings) || {};
  const ICON = {
    kopie: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    terug: '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 14 4 9l5-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 9h10a6 6 0 0 1 0 12h-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    meer: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg>'
  };
  function statusHTML(r){
    const v = Revisie.van(inst(r)), door = String(inst(r).vastgesteld || '').trim();
    if (v.status !== 'vastgesteld') return `<span class="badge b-verbeter">Concept</span>${v.versie ? ` <span class="s">versie ${esc(v.versie)} in bewerking</span>` : ''}`;
    return `<span class="badge b-goed"${v.oud ? ` title="${esc(Revisie.overgenomenUitleg(inst(r)))}"` : ''}>Vastgesteld${v.oud ? ' (overgenomen)' : ''}</span> <span class="s">versie ${esc(v.versie)}${v.datum ? ' · ' + esc(Revisie.dag(v.datum)) : ''}${door ? ' · ' + esc(door) : ''}</span>`;
  }
  let alle = [], bak = [], inBak = false;
  let sorteer = 'recent'; try { const v = localStorage.getItem(SORT); sorteer = v === 'naam' || v === 'status' ? v : 'recent'; } catch(e){}
  // groeperen per klant (de bedrijfsnaam op de plattegronden), zoals Linear en Notion: kopjes die je dichtklapt (blijft bewaard)
  let groep = 'geen', dicht = new Set(); try { groep = localStorage.getItem(GROEP) === 'klant' ? 'klant' : 'geen'; dicht = new Set(JSON.parse(localStorage.getItem(DICHT) || '[]')); } catch(e){}
  // de klant: de bedrijfsnaam op de plattegronden (zonder bedrijfsnaam: "Zonder klant", niet de projectnaam).
  // Hoofdletters, accenten en spaties tellen niet mee voor wie bij wie hoort; het kopje toont de meest gebruikte schrijfwijze.
  const klantVan = r => String(inst(r).bedrijf || '').replace(/\s+/g, ' ').trim();
  const ZONDER = 'Zonder klant';
  let weergave = 'raster'; try { weergave = localStorage.getItem(WEERGAVE) === 'lijst' ? 'lijst' : 'raster'; } catch(e){}
  $('#sorteer').value = sorteer; $('#groep').value = groep;
  const dagenOver = r => Math.max(0, DAGEN - Math.floor((Date.now() - new Date(r.prullenbak).getTime()) / 864e5));

  function kaartHTML(r){
    const parts = (r.data && r.data.parts || []).filter(p => !p.calOnly), locs = parts.reduce((n, p) => n + (p.locations || []).length, 0);
    const href = `bewerken.html?p=${encodeURIComponent(r.id)}`, weg = !!r.prullenbak;
    // de onderlegger pas laden als de kaart (bijna) in beeld komt: met honderd projecten blijft de lijst snel
    const voorbeeld = parts[0] && parts[0].underlay ? (beelden.set(r.id, parts[0].underlay), `<img data-beeld="${esc(r.id)}" alt="">`) : '<div class="geenbeeld">Nog geen plattegrond</div>';
    const adres = (r.adres || '').trim(), info = `${parts.length} gebouwde${parts.length === 1 ? 'el' : 'len'} · ${locs} ophanglocatie${locs === 1 ? '' : 's'}`;
    const titel = weg ? `<span class="pnaam">${esc(naamVan(r))}</span>` : `<a href="${href}" class="pnaam">${esc(naamVan(r))}</a>`;
    const acties = weg
      ? `<button class="btn" data-a="herstel" type="button">${ICON.terug}Terugzetten</button><button class="btn gevaar" data-a="definitief" type="button">Definitief verwijderen</button>`
      : `<a class="btn primary" href="${href}">Openen</a><button class="btn" data-a="status" type="button">Status</button><button class="btn" data-a="kopie" type="button" title="Reservekopie downloaden (.json)">${ICON.kopie}<span class="bt">Reservekopie</span></button>`;
    return `<article class="proj card${weg ? ' inbak' : ''}" data-id="${esc(r.id)}" tabindex="0" aria-label="${esc(naamVan(r))}${weg ? ' (in de prullenbak)' : ''}">
      ${weg ? `<div class="pbeeld">${voorbeeld}</div>` : `<a class="pbeeld" href="${href}" tabindex="-1" aria-hidden="true">${voorbeeld}</a>`}
      <div class="pinfo">
        <div class="ptitel"><h3>${titel}</h3>${weg ? '' : `<button class="meer" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Meer acties voor ${esc(naamVan(r))}" title="Meer acties">${ICON.meer}</button>`}</div>
        <p class="pstatus">${weg ? `<span class="badge b-laat">In de prullenbak</span> <span class="s">nog ${dagenOver(r)} dag${dagenOver(r) === 1 ? '' : 'en'}, daarna definitief weg</span>` : statusHTML(r)}</p>
        ${adres ? `<p class="s padres">${esc(adres)}</p>` : ''}
        <p class="s pmeta">${info} · ${weg ? 'verwijderd ' + esc(datum(r.prullenbak)) : 'gewijzigd ' + esc(datum(r.gewijzigd))}</p></div>
      <div class="pacties">${acties}</div></article>`;
  }

  const beelden = new Map();
  const kijker = 'IntersectionObserver' in window ? new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) laadBeeld(e.target); }), {rootMargin: '600px 0px'}) : null;
  function laadBeeld(img){ if (kijker) kijker.unobserve(img); const u = beelden.get(img.dataset.beeld); if (u && !img.src) img.src = u; }

  let bezigNaam = false, nogVerversen = false, wezenGedaan = false;
  async function lijst(focusId){
    if (bezigNaam){ nogVerversen = true; return; }   // niet midden in het wijzigen van een naam de kaarten vervangen
    const nu = await Opslag.alle();
    // na 30 dagen in de prullenbak: definitief weg
    for (const r of nu.filter(r => r.prullenbak && dagenOver(r) <= 0)){ await Opslag.verwijder(r.id); meld({id: r.id, weg: true, definitief: true}); }
    if (!wezenGedaan){ wezenGedaan = true; try { Fotos.wezen(new Set(nu.map(r => r.id))).catch(() => {}); } catch(e){} }
    alle = nu.filter(r => !r.prullenbak); bak = nu.filter(r => r.prullenbak && dagenOver(r) > 0).sort((a, b) => b.prullenbak.localeCompare(a.prullenbak));
    if (inBak && !bak.length) inBak = false;
    const actief = document.activeElement, terugFocus = !focusId && actief && actief.closest && actief.closest('.proj') ? [actief.closest('.proj').dataset.id, actief.classList.contains('proj') ? null : actief.dataset.a || (actief.classList.contains('meer') ? 'meer' : null)] : null;
    beelden.clear(); if (kijker) kijker.disconnect();
    $('#lijst').innerHTML = (inBak ? bak : alle).map(kaartHTML).join('');
    $('#lijst').querySelectorAll('img[data-beeld]').forEach(i => kijker ? kijker.observe(i) : laadBeeld(i));
    toon();
    if (focusId){ const k = kaart(focusId); if (k){ k.classList.add('nieuw'); k.scrollIntoView({block: 'nearest'}); k.focus({preventScroll: true}); setTimeout(() => k.classList.remove('nieuw'), 1600); } }
    else if (terugFocus){ const k = kaart(terugFocus[0]); if (k){ const el = terugFocus[1] === 'meer' ? k.querySelector('.meer') : terugFocus[1] ? k.querySelector(`[data-a="${terugFocus[1]}"]`) : null; (el || k).focus({preventScroll: true}); } }
  }
  const kaart = id => [...$('#lijst').children].find(k => k.classList.contains('proj') && k.dataset.id === id);
  // zoeken en sorteren zonder de kaarten opnieuw te maken (de voorbeelden zijn grote afbeeldingen)
  function toon(){
    const lijstNu = inBak ? bak : alle, n = lijstNu.length, q = plat($('#zoek').value.trim());
    $('#lijstKop').hidden = !alle.length && !bak.length; $('#leeg').hidden = !!alle.length || inBak; $('#sneltoets').hidden = !n || inBak;
    $('#sleepvak').hidden = inBak; $('#sleepvak').classList.toggle('compact', alle.length > 0);
    $('#lijst').classList.toggle('alslijst', weergave === 'lijst');
    document.querySelectorAll('#weergave button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.w === weergave)));
    $('#kopTekst').textContent = inBak ? 'Prullenbak' : 'Projecten';
    $('#bBak').hidden = inBak || !bak.length; $('#bBak').textContent = `Prullenbak (${bak.length})`;
    $('#bakKop').hidden = !inBak; $('#bTerugLijst').hidden = !inBak;
    const volgorde = lijstNu.slice(), abc = (a, b) => a.localeCompare(b, 'nl', {numeric: true, sensitivity: 'base'});
    if (sorteer === 'naam') volgorde.sort((a, b) => abc(naamVan(a), naamVan(b)));
    if (sorteer === 'status'){ const c = r => Revisie.van(inst(r)).status === 'vastgesteld' ? 1 : 0; volgorde.sort((a, b) => c(a) - c(b)); }   // stabiel: verder laatst gewijzigd
    const L = $('#lijst'); L.querySelectorAll('.groep').forEach(g => g.remove());
    const past = r => { const tekst = plat([r.naam, r.adres, inst(r).bedrijf, ...((r.data && r.data.parts) || []).map(p => p.name)].join(' ')); return !q || q.split(/\s+/).every(w => tekst.includes(w)); };
    let zicht = 0;
    const groepen = new Map();
    if (groep === 'klant' && !inBak){
      for (const r of volgorde){ const naam = klantVan(r), key = naam ? plat(naam) : '';
        if (!groepen.has(key)) groepen.set(key, {naam: naam || ZONDER, l: [], tel: new Map()}); const g = groepen.get(key); g.l.push(r);
        if (naam) g.tel.set(naam, (g.tel.get(naam) || 0) + 1); }
      // meest gebruikte schrijfwijze
      // bij gelijk aantal: de schrijfwijze met de meeste hoofdletters aan het begin van een woord ("Bakkerij De Vries")
      const hoofd = n => (n.match(/(^|\s)\p{Lu}/gu) || []).length;
      for (const g of groepen.values()){ let best = 0, bh = -1; for (const [n, c] of g.tel){ const h = hoofd(n); if (c > best || (c === best && h > bh)){ best = c; bh = h; g.naam = n; } } }
      // volgorde van de klanten: A–Z, of (laatst gewijzigd) de klant met het laatst gewijzigde project bovenaan; "Zonder klant" onderaan
      const gl = [...groepen.entries()]; if (sorteer !== 'recent') gl.sort((a, b) => abc(a[1].naam, b[1].naam));
      gl.sort((a, b) => (a[0] === '') - (b[0] === ''));
      for (const [key, g] of gl){
        const treffers = g.l.filter(past), open = !!q || !dicht.has(key), concept = g.l.filter(r => Revisie.van(inst(r)).status !== 'vastgesteld').length;
        const kop = document.createElement('div'); kop.className = 'groep'; kop.dataset.k = key; kop.hidden = !treffers.length;
        kop.innerHTML = `<button type="button" class="gknop" aria-expanded="${open}"${q ? ' disabled' : ''} title="${q ? 'Tijdens zoeken staan alle klanten open' : open ? 'Dichtklappen (pijltje links)' : 'Openklappen (pijltje rechts)'}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m9 6 6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="gnaam${key ? '' : ' zonder'}"${key ? '' : ' title="Projecten zonder bedrijfsnaam (vul die in de tekentafel in bij Instellingen)"'}>${esc(g.naam)}</span><span class="gaantal">${q ? `${treffers.length} van ${g.l.length}` : g.l.length} project${(q ? g.l.length : g.l.length) === 1 ? '' : 'en'}</span>${concept ? `<span class="gconcept">${concept} concept</span>` : ''}</button>`;
        L.appendChild(kop);
        for (const r of g.l){ const k = kaart(r.id); if (!k) continue; const ja = treffers.includes(r); k.hidden = !ja || !open; if (ja) zicht++; L.appendChild(k); }
      }
    } else for (const r of volgorde){
      const k = kaart(r.id); if (!k) continue;
      const ja = past(r); k.hidden = !ja; if (ja) zicht++;
      L.appendChild(k);
    }
    L.classList.toggle('gegroepeerd', groepen.size > 0);
    $('#aantal').textContent = (q ? `${zicht} van ${n}` : String(n)) + (groepen.size ? (k => ` · ${k} klant${k === 1 ? '' : 'en'}`)([...groepen.keys()].filter(Boolean).length) : '');
    $('#geenTreffers').hidden = !(n && q && !zicht);
    if (n && q && !zicht) $('#geenTekst').textContent = `Geen projecten gevonden voor "${$('#zoek').value.trim()}"${inBak ? ' in de prullenbak' : ''}. Zoeken gaat op naam, adres, bedrijf en gebouwdeel.`;
  }
  $('#zoek').addEventListener('input', toon);
  $('#zoek').addEventListener('keydown', e => { if (e.key === 'Escape' && $('#zoek').value){ e.preventDefault(); $('#zoek').value = ''; toon(); } });
  $('#bWis').onclick = () => { $('#zoek').value = ''; toon(); $('#zoek').focus(); };
  $('#sorteer').onchange = e => { sorteer = e.target.value; try { localStorage.setItem(SORT, sorteer); } catch(x){} toon(); };
  $('#groep').onchange = e => { groep = e.target.value; try { localStorage.setItem(GROEP, groep); } catch(x){} toon(); };
  function klap(kop, open){
    const key = kop.dataset.k; if (open === (!dicht.has(key))) return;
    if (open) dicht.delete(key); else dicht.add(key);
    try { localStorage.setItem(DICHT, JSON.stringify([...dicht])); } catch(x){}
    toon(); const b = $('#lijst').querySelector(`.groep[data-k="${CSS.escape(key)}"] .gknop`); if (b) b.focus();
  }
  $('#lijst').addEventListener('click', e => { const b = e.target.closest('.gknop'); if (b) klap(b.parentNode, b.getAttribute('aria-expanded') !== 'true'); });
  // pijltje omlaag in het zoekveld: naar de eerste treffer (zoals Linear)
  $('#zoek').addEventListener('keydown', e => { if (e.key === 'ArrowDown'){ const x = items()[0]; if (x){ e.preventDefault(); x.focus(); x.scrollIntoView({block: 'nearest'}); } } });
  document.querySelectorAll('#weergave button').forEach(b => b.onclick = () => { weergave = b.dataset.w; try { localStorage.setItem(WEERGAVE, weergave); } catch(x){} toon(); });
  const naarBak = aan => { inBak = aan; $('#zoek').value = ''; lijst().then(() => { const k = $('#lijst .proj'); if (aan && k) k.focus(); else if (!aan) $('#bBak').hidden ? $('#zoek').focus() : $('#bBak').focus(); }); };
  $('#bBak').onclick = () => naarBak(true);
  $('#bTerugLijst').onclick = () => naarBak(false);
  $('#bLeegmaken').onclick = async () => {
    if (!bak.length) return;
    if (!await vraag(`Alle ${bak.length} project${bak.length === 1 ? '' : 'en'} in de prullenbak definitief verwijderen (${bak.slice(0, 3).map(r => '"' + naamVan(r) + '"').join(', ')}${bak.length > 3 ? ' en meer' : ''})? Dit kan niet ongedaan worden gemaakt.`, 'Definitief verwijderen', 'Annuleren')) return;
    for (const r of bak){ await Opslag.verwijder(r.id); meld({id: r.id, weg: true, definitief: true}); }
    toast('De prullenbak is leeg.'); naarBak(false);
  };

  /* ---------- ongedaan maken ---------- */
  const historie = [];   // [{tekst, paren: [[voor|null, na|null], ...]}]
  let toastT = null;
  function toast(tekst, metTerug){
    const el = $('#startToast');
    el.innerHTML = `<span>${esc(tekst)}</span>` + (metTerug ? `<button type="button" class="tbtn" id="tTerug">${esc(metTerug === true ? 'Ongedaan maken' : metTerug)}</button>` : '') + '<button type="button" class="tsluit" aria-label="Melding sluiten" title="Sluiten">✕</button>';
    el.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { el.hidden = true; }, metTerug ? 10000 : 6000);
    el.querySelector('.tsluit').onclick = () => { el.hidden = true; };
    if (metTerug) $('#tTerug').onclick = () => { el.hidden = true; ongedaan(); };
  }
  // hetzelfde project als na de actie? (inhoud via de stempel, plus de metagegevens)
  const zelfde = (a, b) => !!a && !!b && Opslag.stempel(a) === Opslag.stempel(b) && a.naam === b.naam && (a.prullenbak || '') === (b.prullenbak || '') && JSON.stringify(inst(a).revisie || null) === JSON.stringify(inst(b).revisie || null);
  function stap(tekst, paren, knop){ historie.push({tekst, paren}); if (historie.length > 30) historie.shift(); toast(tekst, knop || true); }
  async function ongedaan(){
    const h = historie.pop(); if (!h){ toast('Er is niets meer ongedaan te maken.'); return; }
    for (const [voor, na] of h.paren){
      const nu = await Opslag.lees((na || voor).id);
      if (na ? !zelfde(nu, na) : !!nu){ toast(`Ongedaan maken kan niet meer: "${naamVan(nu || na || voor)}" is intussen ${nu ? 'gewijzigd' : 'verwijderd'}.`); lijst(); return; }
    }
    for (const [voor, na] of h.paren){
      if (!voor){ await Opslag.verwijder(na.id); meld({id: na.id, weg: true, definitief: true}); continue; }
      const terug = kopie(voor), nu = await Opslag.lees(voor.id);
      // de laatst vastgestelde versie gaat nooit omlaag: een ongedaan gemaakte vaststelling blijft meetellen (versie N is uitgegeven)
      if (terug.data && terug.data.settings && nu){ const r0 = JSON.stringify(terug.data.settings.revisie || null); Revisie.hoogste(terug.data.settings, inst(nu).revisie);
        if (JSON.stringify(terug.data.settings.revisie || null) !== r0) terug.stempel = Opslag.nieuwId(); }
      await Opslag.terugzetten(terug); meld(voor.prullenbak ? {id: voor.id, weg: true} : {id: voor.id, stempel: Opslag.stempel(terug), terug: true});
      h.paren[0][0] = h.paren[0][0] === voor ? terug : h.paren[0][0];
    }
    const v = h.paren[0][0]; if (v) inBak = !!v.prullenbak && inBak; await lijst(v && !v.prullenbak ? v.id : null);
    // zeg wat er ongedaan is gemaakt én hoe het nu is (bij een status: "… is weer Vastgesteld · versie 3")
    const na = h.paren[0][1], nu = v && na && JSON.stringify(inst(v).revisie || null) !== JSON.stringify(inst(na).revisie || null) ? ` "${naamVan(v)}" is nu ${Revisie.label(inst(v))}.` : '';
    toast(`Ongedaan gemaakt: ${h.tekst.charAt(0).toLowerCase() + h.tekst.slice(1)}.${nu}`);
  }

  /* ---------- acties ---------- */
  // lees het project opnieuw; is het intussen weg (ander tabblad), zeg dat en ververs
  async function vers(id){
    const r = await Opslag.lees(id);
    if (!r || (r.prullenbak && !inBak) || (!r.prullenbak && inBak)){
      const oud = [...alle, ...bak].find(x => x.id === id);
      toast(!r ? `"${naamVan(oud)}" is intussen definitief verwijderd, in een ander tabblad.` : r.prullenbak ? `"${naamVan(r)}" is intussen naar de prullenbak verplaatst, in een ander tabblad.` : `"${naamVan(r)}" is intussen teruggezet, in een ander tabblad.`);
      lijst(); return null;
    }
    return r;
  }
  async function hernoemen(id){
    const k = kaart(id), r = await vers(id); if (!k || !r) return;
    const h3 = k.querySelector('h3'), oud = naamVan(r);
    h3.innerHTML = `<input class="hernoem" maxlength="80" aria-label="Nieuwe projectnaam voor ${esc(oud)}" value="${esc(r.naam || '')}">`;
    const inp = h3.querySelector('input'); inp.focus(); inp.select(); bezigNaam = true;
    let klaar = false;
    const af = async bewaar => {
      if (klaar) return; klaar = true; bezigNaam = false;
      const nieuw = inp.value.trim().replace(/\s+/g, ' ');
      const terugNaarKaart = async () => { await lijst(); const kk = kaart(id); if (kk) (kk.querySelector('.meer') || kk).focus(); };
      if (!bewaar || !nieuw || nieuw === r.naam){ await terugNaarKaart(); if (bewaar && !nieuw) toast('Een project heeft een naam nodig; de oude naam blijft.'); return; }
      const voor = await vers(id); if (!voor){ nogVerversen = false; return; }
      // alleen de projectnaam; de bedrijfsnaam op de plattegronden blijft (die wijzig je in de tekentafel, Instellingen).
      // De stempel blijft gelijk: de inhoud is niet veranderd, een open tekentafel hoeft niet te herladen (en houdt de naam bij bewaren)
      const na = kopie(voor); na.naam = nieuw; na.schema = 2;
      // zonder bedrijfsnaam staat de projectnaam op de plattegronden: een vastgesteld plan wordt dan concept (nieuwe stempel,
      // zodat een open tekentafel de status overneemt)
      const anders = na.data && Revisie.controleer(na.data, nieuw); if (anders) na.stempel = Opslag.nieuwId();
      await Opslag.terugzetten(na); meld(anders ? {id, naam: nieuw, stempel: na.stempel} : {id, naam: nieuw});
      stap(`Naam gewijzigd in "${nieuw}"` + (anders ? `. Die naam staat op de plattegronden (er is geen bedrijfsnaam ingevuld), dus het plan is nu ${Revisie.label(inst(na))}` : ''), [[voor, kopie(na)]]);
      nogVerversen = false; await terugNaarKaart();
    };
    inp.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); af(true); } else if (e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); af(false); } });
    inp.addEventListener('blur', () => af(true));
  }
  async function dupliceren(id){
    const r = await vers(id); if (!r) return;
    const n = kopie(r); n.id = Opslag.nieuwId(); n.naam = `${naamVan(r)} (kopie)`; n.gemaakt = new Date().toISOString(); n.schema = 2; delete n.stempel; delete n.prullenbak;
    // een kopie is een nieuw plan: concept, zonder "vastgesteld door" en zonder revisiedata en controles van het origineel
    const st = n.data.settings = n.data.settings || {}; st.revisie = {status: 'concept', t: new Date().toISOString()}; st.vastgesteld = '';
    for (const p of n.data.parts || []){ p.rev = ''; p.checked = null; }
    delete n.data.rondgang;   // rondgangen, bevindingen en foto's horen bij het origineel
    await Opslag.bewaar(n); meld({id: n.id, stempel: Opslag.stempel(n)});
    stap(`"${naamVan(r)}" gedupliceerd`, [[null, kopie(n)]]);
    $('#zoek').value = ''; await lijst(n.id);
  }
  async function verwijderen(id){
    const r = await vers(id); if (!r) return;
    const volgende = (() => { const ks = [...$('#lijst').children].filter(k => !k.hidden), i = ks.findIndex(k => k.dataset.id === id); const k = ks[i + 1] || ks[i - 1]; return k && k.dataset.id; })();
    const na = kopie(r); na.prullenbak = new Date().toISOString();
    await Opslag.terugzetten(na); meld({id, weg: true});   // open tekentafels laten weten dat het project weg is
    stap(`"${naamVan(r)}" staat in de prullenbak`, [[kopie(r), kopie(na)]]);
    await lijst(); const k = volgende && kaart(volgende); if (k) k.focus(); else if (!alle.length) $('#bNieuw').focus(); else if (!$('#bBak').hidden) $('#bBak').focus();
  }
  async function herstellen(id){
    const r = await vers(id); if (!r) return;
    const na = kopie(r); delete na.prullenbak;
    await Opslag.terugzetten(na); meld({id, stempel: Opslag.stempel(na), terug: true});
    stap(`"${naamVan(r)}" is teruggezet`, [[kopie(r), kopie(na)]]);
    await lijst(); const k = $('#lijst .proj'); if (k) k.focus(); else $('#zoek').focus();
  }
  async function definitief(id){
    const r = await vers(id); if (!r) return;
    if (!await vraag(`"${naamVan(r)}" definitief verwijderen? Alle plattegronden van dit project zijn dan weg. Dit kan niet ongedaan worden gemaakt.`, 'Definitief verwijderen', 'Annuleren')){ const k = kaart(id); if (k) k.querySelector('[data-a="definitief"]').focus(); return; }
    await Opslag.verwijder(id); meld({id, weg: true, definitief: true});
    toast(`"${naamVan(r)}" is definitief verwijderd.`);
    await lijst(); const k = $('#lijst .proj'); if (k) k.focus(); else $('#bTerugLijst').hidden ? $('#zoek').focus() : $('#bTerugLijst').focus();
  }
  // status van het plan: concept of vastgesteld, met datum, versie en door wie (dezelfde gegevens als in de tekentafel en op het blad)
  async function statusKiezen(id, terugNaar){
    const r = await vers(id); if (!r) return;
    const s = inst(r), v = Revisie.van(s), d = $('#dlgStatus'), min = Revisie.minimum(s);
    $('#stNaam').textContent = naamVan(r);
    d.querySelector(`input[value="${v.status}"]`).checked = true;
    // een vastgesteld plan toont wat er is vastgesteld (ook zonder datum); een concept stelt vandaag en de volgende versie voor
    $('#stDatum').value = v.status === 'vastgesteld' ? v.datum || '' : Revisie.vandaag(); $('#stVersie').value = Revisie.volgende(s); $('#stDoor').value = s.vastgesteld || '';
    $('#stHint').textContent = (v.laatste ? `Laatst vastgestelde versie: ${v.laatste}. Opnieuw vaststellen kan met versie ${min} of hoger. ` : '') + 'De datum van vaststellen staat onderaan op elk blad ("Vastgesteld op …"); de revisiedatum per gebouwdeel blijft.';
    $('#stVersie').setCustomValidity('');
    $('#stVersie').oninput = () => $('#stVersie').setCustomValidity('');
    const bij = () => { const vast = d.querySelector('input[value="vastgesteld"]').checked; $('#stVast').classList.toggle('uit', !vast); $('#stDatum').disabled = $('#stVersie').disabled = $('#stDoor').disabled = !vast; };
    d.querySelectorAll('input[name=stStatus]').forEach(x => x.onchange = bij); bij();
    const focusTerug = () => { const k = kaart(id); const el = k && (terugNaar === 'meer' ? k.querySelector('.meer') : k.querySelector('[data-a="status"]')); (el || k || $('#zoek')).focus(); };
    d.onclose = () => { d.onclose = null; setTimeout(focusTerug, 0); };
    $('#fStatus').onsubmit = async ev => {
      ev.preventDefault();
      const vast = d.querySelector('input[value="vastgesteld"]').checked;
      const voor = await vers(id); if (!voor){ d.close(); return; }
      const na = kopie(voor), uit = Revisie.kies(na.data, {vast, datum: $('#stDatum').value, versie: $('#stVersie').value, door: $('#stDoor').value, naam: voor.naam});
      // versies gaan nooit terug: het venster blijft open en zegt welke versie wel kan
      if (uit.fout){ const x = $('#stVersie'); x.setCustomValidity(uit.fout); x.reportValidity(); x.focus(); x.select(); return; }
      d.onclose = null; d.close();
      if (!uit.gewijzigd){ focusTerug(); return; }
      // nieuwe stempel: een open tekentafel laadt de status (of neemt hem over bij bewaren, want hij is nieuwer)
      await Opslag.bewaar(na); meld({id, stempel: Opslag.stempel(na)});
      const nv = uit.status;
      stap(`Status van "${naamVan(r)}": ` + (vast ? `vastgesteld, versie ${nv.versie}, ${Revisie.dag(nv.datum)}` : `concept${nv.versie ? ', versie ' + nv.versie : ''}`), [[voor, kopie(na)]]);
      await lijst(); focusTerug();
    };
    d.showModal(); (d.querySelector('input[name=stStatus]:checked') || d.querySelector('input')).focus();
  }
  // met de foto's van de rondgangen (die staan in een aparte opslag; zie Fotos in opslag.js)
  async function reservekopie(r){
    let fotos = {}; try { fotos = await Fotos.alsData(r.id); } catch(e){}
    const blob = new Blob([JSON.stringify(Object.assign({app: 'spirix-plattegrond-project', versie: 1, gemaakt: new Date().toISOString(), project: r}, Object.keys(fotos).length ? {fotos} : {}))], {type: 'application/json'});
    const el = document.createElement('a'); el.href = URL.createObjectURL(blob); el.download = `plattegrond-${(r.naam || 'project').replace(/[^\w-]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 4000);
  }
  async function actie(id, a, van){
    if (a === 'naam') return hernoemen(id);
    if (a === 'dup') return dupliceren(id);
    if (a === 'weg') return verwijderen(id);
    if (a === 'herstel') return herstellen(id);
    if (a === 'definitief') return definitief(id);
    if (a === 'status') return statusKiezen(id, van);
    const r = await vers(id); if (!r) return;
    if (a === 'deel') return gebouwdeelToevoegen(r);
    if (a === 'kopie'){ reservekopie(r); toast(`Reservekopie van "${naamVan(r)}" gedownload.`); }
  }

  /* ---------- menu "Meer" (ook met rechts klikken op een kaart) ---------- */
  let menu = null;
  function sluitMenu(terug){ if (!menu) return; const m = menu; menu = null; m.el.remove(); m.knop.setAttribute('aria-expanded', 'false'); if (terug) m.knop.focus(); }
  function openMenu(knop, x, y){
    sluitMenu(); const id = knop.closest('.proj').dataset.id;
    const el = document.createElement('div'); el.className = 'pmenu'; el.setAttribute('role', 'menu'); el.setAttribute('aria-label', 'Acties');
    el.innerHTML = [['naam', 'Naam wijzigen', 'F2'], ['dup', 'Dupliceren'], ['status', 'Status: concept of vastgesteld…'], ['deel', '+ Gebouwdeel toevoegen'], ['kopie', 'Reservekopie downloaden (.json)'], null, ['weg', 'Naar de prullenbak', 'Delete']]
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
    el.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; sluitMenu(false); actie(id, b.dataset.a, 'meer'); });
  }
  document.addEventListener('pointerdown', e => { if (menu && !menu.el.contains(e.target) && !menu.knop.contains(e.target)) sluitMenu(false); }, true);
  window.addEventListener('resize', () => sluitMenu(false));
  $('#lijst').addEventListener('click', e => {
    const m = e.target.closest('.meer'); if (m){ if (menu && menu.knop === m) sluitMenu(true); else openMenu(m); return; }
    const b = e.target.closest('[data-a]'); if (b){ actie(b.closest('.proj').dataset.id, b.dataset.a); return; }
    // een klik op een lege plek van de kaart kiest de kaart (dan werken F2 en Delete)
    const k = e.target.closest('.proj'); if (k && !e.target.closest('a, button, input')) k.focus();
  });
  $('#lijst').addEventListener('contextmenu', e => { const k = e.target.closest('.proj'); if (!k || e.target.closest('input') || !k.querySelector('.meer')) return; e.preventDefault(); k.focus(); openMenu(k.querySelector('.meer'), e.clientX, e.clientY); });
  $('#lijst').addEventListener('dblclick', e => { const h = e.target.closest('h3'); if (h && !h.querySelector('input') && h.closest('.proj').querySelector('.meer')){ e.preventDefault(); actie(h.closest('.proj').dataset.id, 'naam'); } });

  /* sneltoetsen: / zoeken, Ctrl+Z ongedaan maken; F2 en Delete alleen als de kaart zelf gekozen is (focusrand om de hele kaart),
     nooit als de focus op een knop of link in de kaart staat, en nooit in een tekstveld of venster. Pijltjes gaan naar de volgende kaart. */
  document.addEventListener('keydown', e => {
    if ($('#start').hidden || !$('#wiz').hidden || document.querySelector('dialog[open]')) return;
    if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    const a = document.activeElement, k = a && a.classList && a.classList.contains('proj') ? a : null;
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'z'){ if (menu) sluitMenu(false); e.preventDefault(); ongedaan(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/' && !$('#lijstKop').hidden){ e.preventDefault(); $('#zoek').focus(); $('#zoek').select(); return; }
    const kop = a && a.classList && a.classList.contains('gknop') && !menu ? a : null;
    if ((!k && !kop) || menu) return;
    if (/^(Arrow(Right|Down|Left|Up)|Home|End|PageUp|PageDown)$/.test(e.key)){
      // een klantkopje: links dichtklappen, rechts openklappen (zoals een boom)
      if (kop && !kop.disabled && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && (kop.getAttribute('aria-expanded') === 'true') === (e.key === 'ArrowLeft')){ e.preventDefault(); klap(kop.parentNode, e.key === 'ArrowRight'); return; }
      const n = volgende(k || kop, e.key);
      if (n){ e.preventDefault(); n.focus(); n.scrollIntoView({block: 'nearest'}); } return; }
    if (!k) return;
    if (e.key === 'Enter'){ e.preventDefault(); const l = k.querySelector('a.pnaam'); if (l) l.click(); return; }
    if (inBak){ if (e.key === 'Delete'){ e.preventDefault(); actie(k.dataset.id, 'definitief'); } return; }
    if (e.key === 'F2'){ e.preventDefault(); actie(k.dataset.id, 'naam'); }
    else if (e.key === 'Delete' || e.key === 'Backspace'){ e.preventDefault(); actie(k.dataset.id, 'weg'); }
  });

  // wat met pijltjes te kiezen is: zichtbare kaarten en klantkopjes, in volgorde op het scherm
  const items = () => [...$('#lijst').querySelectorAll('.proj, .gknop:not(:disabled)')].filter(x => x.offsetParent !== null);
  function volgende(nu, toets){
    const l = items(), i = l.indexOf(nu); if (!l.length) return null;
    if (toets === 'Home') return l[0]; if (toets === 'End') return l[l.length - 1];
    if (toets === 'ArrowRight') return l[i + 1]; if (toets === 'ArrowLeft') return l[i - 1];
    // vanaf een klantkopje: omlaag het eerste project eronder, omhoog het laatste van de klant erboven
    if (nu.classList.contains('gknop') && (toets === 'ArrowDown' || toets === 'ArrowUp')) return l[i + (toets === 'ArrowDown' ? 1 : -1)];
    // omhoog en omlaag: de dichtstbijzijnde in de rij erboven of eronder (ook over een klantkopje heen); PageUp/Down: een scherm verder
    const r = nu.getBoundingClientRect(), cx = (r.left + r.right) / 2, neer = toets === 'ArrowDown' || toets === 'PageDown';
    const ver = toets.startsWith('Page') ? Math.max(200, innerHeight - 160) : 0;
    let best = null, bs = Infinity;
    for (const x of l){ if (x === nu) continue; const q = x.getBoundingClientRect();
      if (neer ? q.top < r.bottom - 2 : q.bottom > r.top + 2) continue;
      const dy = Math.abs((neer ? q.top - r.bottom : r.top - q.bottom) - ver), dx = Math.max(0, q.left - cx, cx - q.right);
      const sc = Math.round(dy / 8) * 100000 + dx; if (sc < bs){ bs = sc; best = x; } }
    return best || (toets.startsWith('Page') ? (neer ? l[l.length - 1] : l[0]) : null);
  }

  // andere tabbladen: een ander startscherm of een tekentafel bewaarde, verwijderde of zette iets terug: lijst verversen
  let ververs = null;
  const straksVerversen = () => { clearTimeout(ververs); ververs = setTimeout(() => lijst(), 120); };
  try { const k = new BroadcastChannel(KANAAL); k.onmessage = ev => { if (!ev.data || ev.data.bron !== PAGINA) straksVerversen(); }; } catch(e){}
  document.addEventListener('visibilitychange', () => { if (!document.hidden) straksVerversen(); });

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
    const rec = {id: Opslag.nieuwId(), schema: 2, naam, adres: $('#nAdres').value.trim(), gemaakt: new Date().toISOString(), data: leegProjectData(naam, $('#nAdres').value.trim())};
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
      // de projectnaam uit de reservekopie blijft (schema 2: niet opnieuw vervangen door de bedrijfsnaam); een plan zonder status
      // (uit de vorige versie) krijgt die uit wat het had
      Revisie.migreer(d);
      // dezelfde reservekopie nog eens terugzetten: herkenbaar als "(hersteld)", zodat je de twee uit elkaar houdt
      const namen = new Set((await Opslag.alle()).map(x => x.naam)); let naamN = pn;
      for (let i = 1; namen.has(naamN); i++) naamN = `${pn} (hersteld${i > 1 ? ' ' + i : ''})`;
      const nid = Opslag.nieuwId();
      // welke foto's noemt het project (bevindingen en vastgelegde verslagen), en welke staan er in de reservekopie?
      const rg = d.rondgang && typeof d.rondgang === 'object' ? d.rondgang : null, nodig = new Set();
      if (rg){ for (const q of Array.isArray(rg.punten) ? rg.punten : []) for (const f of Array.isArray(q.fotos) ? q.fotos : []) if (Fotos.geldig(f)) nodig.add(f);
        for (const r of Array.isArray(rg.rondes) ? rg.rondes : []) for (const q of (r && r.verslag && Array.isArray(r.verslag.punten)) ? r.verslag.punten : []) for (const f of Array.isArray(q.fotos) ? q.fotos : []) if (Fotos.geldig(f)) nodig.add(f); }
      let teruggezet = 0, fotoFout = false;
      if (o.fotos) try { teruggezet = await Fotos.uitData(nid, o.fotos); } catch(e){ fotoFout = true; console.warn('foto\'s uit de reservekopie niet teruggezet', e); }
      const map = o.fotos && typeof o.fotos === 'object' ? o.fotos : {};
      const mist = fotoFout ? nodig.size : [...nodig].filter(f => !Fotos.isData(map[f])).length;
      await Opslag.bewaar({id: nid, naam: naamN, adres: o.adres || '', gemaakt: new Date().toISOString(), schema: 2, data: d}); Opslag.vastzetten(); lijst();
      if (mist) await vraag(`Teruggezet als "${naamN}", maar ${mist === 1 ? 'één foto van de rondgang ontbreekt' : mist + ' foto\'s van de rondgang ontbreken'} in deze reservekopie${fotoFout ? ' (of konden niet worden bewaard: is de opslag van deze browser vol?)' : ''}. De bevindingen en verslagen staan er wel in; in het verslag staat op die plek "Foto niet in deze browser". Heb je een andere reservekopie met de foto's, zet die dan terug.`, 'Oké', null);
      return;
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
    // een project uit de prullenbak openen (bijv. een oude link): naar de prullenbak, daar kun je het terugzetten
    const pb = q.get('prullenbak');
    if (pb){ history.replaceState(null, '', location.pathname); const r = await Opslag.lees(pb);
      if (r && r.prullenbak){ inBak = true; await lijst(pb); toast(`"${naamVan(r)}" staat in de prullenbak. Zet het terug om het te openen.`); }
      else toast('Dit project bestaat niet meer.'); }
  });
})();
