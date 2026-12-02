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

  async function lijst(){
    const alle = await Opslag.alle();
    $('#kopLijst').hidden = !alle.length; $('#sleepvak').classList.toggle('compact', alle.length > 0);
    $('#lijst').innerHTML = alle.map(r => {
      const parts = (r.data && r.data.parts || []).filter(p => !p.calOnly), locs = parts.reduce((n, p) => n + (p.locations || []).length, 0);
      const voorbeeld = parts[0] && parts[0].underlay ? `<img src="${parts[0].underlay}" alt="">` : '<div class="geenbeeld">Nog geen plattegrond</div>';
      return `<article class="proj card" data-id="${esc(r.id)}">
        <a class="pbeeld" href="bewerken.html?p=${encodeURIComponent(r.id)}">${voorbeeld}</a>
        <div class="pinfo"><h3><a href="bewerken.html?p=${encodeURIComponent(r.id)}">${esc(r.naam || 'Zonder naam')}</a></h3>
          <p class="s">${parts.length} gebouwde${parts.length === 1 ? 'el' : 'len'} · ${locs} ophanglocatie${locs === 1 ? '' : 's'}</p>
          <p class="s">Gewijzigd ${esc(datum(r.gewijzigd))}</p></div>
        <div class="pacties">
          <a class="btn primary" href="bewerken.html?p=${encodeURIComponent(r.id)}">Openen</a>
          <button class="btn" data-a="deel" type="button">+ Gebouwdeel</button>
          <button class="btn" data-a="kopie" type="button" title="Reservekopie downloaden (.json)">Reservekopie</button>
          <button class="btn gevaar" data-a="weg" type="button">Verwijderen</button>
        </div></article>`;
    }).join('');
    $('#lijst').querySelectorAll('.proj [data-a]').forEach(b => b.onclick = () => actie(b.closest('.proj').dataset.id, b.dataset.a));
  }

  async function actie(id, a){
    const r = await Opslag.lees(id); if (!r) return;
    if (a === 'deel') return gebouwdeelToevoegen(r);
    if (a === 'kopie'){
      const blob = new Blob([JSON.stringify({app: 'spirix-plattegrond-project', versie: 1, gemaakt: new Date().toISOString(), project: r})], {type: 'application/json'});
      const el = document.createElement('a'); el.href = URL.createObjectURL(blob); el.download = `plattegrond-${(r.naam || 'project').replace(/[^\w-]+/g, '-').toLowerCase()}-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 4000); return;
    }
    if (a === 'weg'){ if (await vraag(`"${r.naam}" en alle plattegronden erin verwijderen? Dit kan niet ongedaan worden gemaakt. Download eventueel eerst een reservekopie.`, 'Verwijderen', 'Annuleren')){ await Opslag.verwijder(id);
        try { const k = new BroadcastChannel('spirix-plattegrond'); k.postMessage({id, weg: true}); k.close(); } catch(e){}   // open tekentafels laten weten dat het project weg is
        lijst(); } }
  }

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
  $('#bNieuw').onclick = () => nieuw(); $('#bNieuw2').onclick = () => nieuw();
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
