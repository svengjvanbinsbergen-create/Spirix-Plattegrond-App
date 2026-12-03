
"use strict";
/* =====================================================================
   Spirix Plattegrond – tekentafel (gebaseerd op het prototype Ontruimingsplattegronden)
   js/laden.js zet het project in <script id="plan-data"> en bewaart via Bewaren (IndexedDB).
   ===================================================================== */
// HOST = deze pagina draait als artefact in Claude: opslaan gaat dan naar de online opslag van het artefact (per gebouwdeel)
const HOST = false;   // geen Claude-artefact: bewaren gaat via js/laden.js
const TEMPLATE = '';
const $ = s => document.querySelector(s);
// Bekijken-modus: niets aanklikbaar, slepen verschuift alleen de kaart (keuze onthouden per browser, standaard aan)
let VIEWMODE = (()=>{ try { return localStorage.getItem('opg-bekijken')!=='0'; } catch(e){ return true; } })();
document.body.classList.toggle('viewmode', VIEWMODE);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = p => p + Math.random().toString(36).slice(2, 9);
const clone = o => JSON.parse(JSON.stringify(o));

/* ---------------- symbolen (ISO 7010-stijl, zelf getekend) ---------------- */
const CG = '#138F4A', CR = '#F0352A', CY = '#FFE100', CN = '#12318F';
const sq = c => `<rect width="100" height="100" rx="5" fill="${c}"/>`;
const plus = `<path d="M73 5h9v9h9v9h-9v9h-9v-9h-9v-9h9z" fill="#fff"/>`;
const flame = `<path d="M79 90c-10 0-16-7-15-16 1-7 6-11 8-18 2 5 1 9 4 11 1-7 4-12 9-17-1 8 7 13 7 22 0 10-6 18-13 18z" fill="#fff"/>`;
const ext = `<rect x="22" y="32" width="26" height="56" rx="8" fill="#fff"/><rect x="29" y="21" width="12" height="13" fill="#fff"/><path d="M41 25c14-4 22 2 20 14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M25 21h22" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`;
const hand = (x,y) => `<rect x="${x-6}" y="${y}" width="11" height="28" rx="5" fill="#fff"/><rect x="${x-16}" y="${y+20}" width="34" height="34" rx="9" fill="#fff"/>`;
const T = (t,x,y,s,c,w=700) => `<text x="${x}" y="${y}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="${w}" font-size="${s}" fill="${c}">${t}</text>`;
const valve = (col,letter) => `<rect x="3" y="3" width="94" height="94" fill="#fff" stroke="#8a8a8a" stroke-width="3"/><path d="M6 54h10M84 54h10" stroke="#111" stroke-width="3"/><path d="M16 34l34 20-34 20zM84 34L50 54l34 20z" fill="${col}" stroke="#111" stroke-width="2.5" stroke-linejoin="round"/>${T(letter,50,28,20,'#111')}`;
const switchbox = inner => `<rect x="3" y="3" width="94" height="94" fill="#fff" stroke="#8a8a8a" stroke-width="3"/><path d="M22 24v38" stroke="#111" stroke-width="7"/><path d="M13 31h18" stroke="#111" stroke-width="6"/><circle cx="22" cy="74" r="9" fill="none" stroke="#111" stroke-width="5"/>${inner}`;
const warn = txt => `<path d="M50 7L95 88H5z" fill="${CY}" stroke="#111" stroke-width="6" stroke-linejoin="round"/><rect x="45.5" y="30" width="9" height="27" rx="3" fill="#111"/><circle cx="50" cy="64" r="5" fill="#111"/>${T(txt,50,83,txt.length>3?9.5:12,'#111')}`;
const corner = `<path d="M8 8h22l-7 7 13 13-8 8-13-13-7 7z" fill="#fff"/>`;

const ICONS = {
  nooduitgang:{n:'Nooduitgang', g:'Vluchten', wide:1},
  uitgang:{n:'Uitgang', g:'Vluchten', s: sq(CG)+`<path d="M24 46v38h52V46" fill="none" stroke="#fff" stroke-width="8" stroke-linejoin="round"/><path d="M50 72V27" stroke="#fff" stroke-width="9"/><path d="M33 35l17-23 17 23z" fill="#fff"/>`},
  verzamelplaats:{n:'Verzamelplaats', g:'Vluchten', s: sq(CG)+corner+`<g transform="rotate(90 50 50)">${corner}</g><g transform="rotate(180 50 50)">${corner}</g><g transform="rotate(270 50 50)">${corner}</g><g fill="#fff"><circle cx="37" cy="42" r="6"/><circle cx="63" cy="42" r="6"/><circle cx="50" cy="37" r="6.5"/><path d="M30 51h14v22H30zM56 51h14v22H56zM43 46h14v27H43z"/></g>`},
  noodontgrendeling:{n:'Noodontgrendeling deur', g:'Vluchten', s: sq(CG)+`<rect x="24" y="9" width="42" height="33" rx="3" fill="none" stroke="#fff" stroke-width="6"/><circle cx="45" cy="25" r="7" fill="#fff"/>`+hand(46,36)},
  brandblusser:{n:'Brandblusser', g:'Brand', s: sq(CR)+ext+flame},
  co2:{n:'CO2-blusser', g:'Brand', s: sq(CR)+`<g transform="translate(16,1) scale(.62)">${ext}${flame}</g><rect x="3" y="62" width="94" height="35" fill="#fff" stroke="#111" stroke-width="3"/>`+T('CO2',50,91,29,'#111')},
  slanghaspel:{n:'Brandslanghaspel', g:'Brand', s: sq(CR)+`<circle cx="37" cy="47" r="23" fill="none" stroke="#fff" stroke-width="7"/><circle cx="37" cy="47" r="8" fill="#fff"/><path d="M37 70h20l7-9" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`+flame},
  blusdeken:{n:'Blusdeken', g:'Brand', s: sq(CR)+`<circle cx="31" cy="19" r="9" fill="#fff"/><path d="M15 33h32l8 55H22z" fill="#fff"/><path d="M15 33l-6 24M47 33l12 18" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`+flame},
  brandmelder:{n:'Brandmelder (handmelder)', g:'Brand', s: sq(CR)+`<rect x="12" y="9" width="42" height="33" rx="3" fill="none" stroke="#fff" stroke-width="6"/><circle cx="33" cy="25" r="7" fill="#fff"/>`+hand(34,36)+flame},
  brandweerkluis:{n:'Brandweersleutelkluis', g:'Brand', s:`<rect x="4" y="4" width="92" height="92" fill="#fff" stroke="${CR}" stroke-width="8"/>`+T('B',50,73,62,'#111')},
  ehbo:{n:'EHBO-koffer', g:'EHBO', s: sq(CG)+`<path d="M38 16h24v22h22v24H62v22H38V62H16V38h22z" fill="#fff"/>`},
  aed:{n:'AED', g:'EHBO', s: sq(CG)+`<path d="M44 86C17 67 8 53 12 39c4-14 22-18 32-6 10-12 28-8 32 6 4 14-6 29-32 47z" fill="#fff"/><path d="M49 35L37 57h10l-6 18 18-26H49l8-14z" fill="${CG}"/>`+plus},
  oogdouche:{n:'Oogdouche', g:'EHBO', s: sq(CG)+`<path d="M12 40c10-14 22-20 32-20s22 6 32 20c-10 14-22 20-32 20s-22-6-32-20z" fill="none" stroke="#fff" stroke-width="6"/><circle cx="44" cy="40" r="9" fill="#fff"/><path d="M30 67l-6 18M44 67v20M58 67l6 18" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`+plus},
  douche:{n:'Nooddouche', g:'EHBO', s: sq(CG)+`<path d="M19 13h36v8H19z" fill="#fff"/><path d="M26 28l-3 8M37 28v9M48 28l3 8" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="37" cy="47" r="7" fill="#fff"/><path d="M29 57h16v18h-3v16h-4V77h-2v14h-4V75h-3z" fill="#fff"/>`+plus},
  brancard:{n:'Brancard', g:'EHBO', s: sq(CG)+`<circle cx="23" cy="50" r="7" fill="#fff"/><rect x="32" y="45" width="44" height="11" rx="5" fill="#fff"/><path d="M10 63h80" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M22 63v11M78 63v11" stroke="#fff" stroke-width="5"/>`+plus},
  afsluiter_gas:{n:'Afsluiter gas', g:'Afsluiters & schakelaars', s: valve(CY,'G')},
  afsluiter_water:{n:'Afsluiter water', g:'Afsluiters & schakelaars', s: valve(CN,'W')},
  elektra:{n:'Elektra hoofdschakelaar', g:'Afsluiters & schakelaars', s: switchbox(`<rect x="40" y="13" width="48" height="48" fill="${CY}" stroke="#111" stroke-width="2.5"/><path d="M68 19L56 39h9l-7 18 16-24h-9l7-14z" fill="#111"/>`)},
  neon:{n:'Neon noodschakelaar', g:'Afsluiters & schakelaars', s: switchbox(`<rect x="40" y="13" width="48" height="48" fill="${CR}" stroke="#111" stroke-width="2.5"/>`+T('Ne',64,47,26,'#fff'))},
  cv:{n:'CV noodschakelaar', g:'Afsluiters & schakelaars', s: switchbox(`<rect x="40" y="13" width="48" height="48" fill="${CR}" stroke="#111" stroke-width="2.5"/>`+T('CV',64,47,25,'#fff'))},
  gas:{n:'Gas (gasflessen)', g:'Gevaar', s: warn('GAS')},
  zuurstof:{n:'Zuurstof', g:'Gevaar', s: warn('ZUURSTOF')},
  bhv_knop:{n:'BHV-alarmknop', g:'Overig', s:`<rect x="3" y="3" width="94" height="94" rx="7" fill="#fff" stroke="#E57A00" stroke-width="6"/><circle cx="50" cy="41" r="23" fill="#E57A00"/><circle cx="50" cy="41" r="13" fill="#fff" opacity=".35"/>`+T('BHV',50,87,22,'#111')},
  // ---- brandweer (alleen in de calamiteitenversie); getekend in de stijl van NEN 1414 ----
  bw_ingang:{n:'Brandweeringang (hoofdtoegang)', g:'Brandweer', s: sq(CR)+`<path d="M54 15h29v70H54" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round"/><path d="M11 50h29" stroke="#fff" stroke-width="10"/><path d="M35 33l20 17-20 17z" fill="#fff"/>`},
  bw_neven:{n:'Neveningang brandweer', g:'Brandweer', s:`<rect x="4" y="4" width="92" height="92" rx="5" fill="#fff" stroke="${CR}" stroke-width="7"/><path d="M54 18h26v64H54" fill="none" stroke="${CR}" stroke-width="7" stroke-linejoin="round"/><path d="M14 50h26" stroke="${CR}" stroke-width="9"/><path d="M35 35l18 15-18 15z" fill="${CR}"/>`},
  bw_bmc:{n:'Brandmeldcentrale (BMC)', g:'Brandweer', s: sq(CR)+`<rect x="12" y="17" width="76" height="52" rx="4" fill="#fff"/>`+T('BMC',50,53,27,CR)+`<path d="M26 81h48" stroke="#fff" stroke-width="7" stroke-linecap="round"/>`},
  bw_bp:{n:'Brandweerpaneel / nevenpaneel', g:'Brandweer', s: sq(CR)+`<rect x="12" y="17" width="76" height="52" rx="4" fill="#fff"/>`+T('BP',50,56,34,CR)+`<path d="M26 81h48" stroke="#fff" stroke-width="7" stroke-linecap="round"/>`},
  bw_oai:{n:'Ontruimingsalarm-paneel (OAI)', g:'Brandweer', s: sq(CR)+`<rect x="12" y="17" width="76" height="52" rx="4" fill="#fff"/>`+T('OAI',50,53,27,CR)+`<path d="M26 81h48" stroke="#fff" stroke-width="7" stroke-linecap="round"/>`},
  bw_rwa:{n:'Bediening rook- en warmteafvoer (RWA)', g:'Brandweer', s: sq(CR)+`<rect x="12" y="17" width="76" height="52" rx="4" fill="#fff"/>`+T('RWA',50,53,26,CR)+`<path d="M34 92V80M50 92V76M66 92V80" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`},
  bw_bws_v:{n:'Brandweerschakelaar ventilatie', g:'Brandweer', s: sq(CR)+`<rect x="12" y="12" width="76" height="76" rx="6" fill="#fff"/>`+T('BWS',50,37,19,CR)+`<g transform="translate(50 63) scale(1.45)"><circle r="5" fill="#111"/><path d="M0-5C-4-17 6-21 8-13 9-9 4-6 0-5M5 2.5C17-1 21 8 14 11 10 12 7 7 5 2.5M-5 2.5C-13 12-21 6-17 0-15-3-9-2-5 2.5" fill="#111"/></g>`},
  bw_bws_l:{n:'Brandweerschakelaar buitenverlichting', g:'Brandweer', s: sq(CR)+`<rect x="12" y="12" width="76" height="76" rx="6" fill="#fff"/>`+T('BWS',50,37,19,CR)+`<path d="M50 48a11 11 0 0 1 7 19.5V73H43v-5.5A11 11 0 0 1 50 48z" fill="#111"/><path d="M44 77h12M45 81h10" stroke="#111" stroke-width="3"/>`},
  bw_kluis:{n:'Sleutelkluis brandweer', g:'Brandweer', s: sq(CR)+`<circle cx="31" cy="50" r="15" fill="none" stroke="#fff" stroke-width="8"/><path d="M46 50h40M74 50v16M85 50v12" stroke="#fff" stroke-width="8"/>`},
  bw_bk:{n:'Brandkraan (ondergronds)', g:'Brandweer', s: sq(CR)+`<circle cx="50" cy="50" r="33" fill="#fff"/>`+T('BK',50,62,32,CR)},
  bw_bkb:{n:'Brandkraan (bovengronds)', g:'Brandweer', s: sq(CR)+`<path d="M37 31a13 13 0 0126 0z" fill="#fff"/><rect x="34" y="30" width="32" height="50" rx="3" fill="#fff"/><rect x="20" y="44" width="60" height="13" rx="3" fill="#fff"/><rect x="27" y="80" width="46" height="9" fill="#fff"/><circle cx="50" cy="50.5" r="6" fill="${CR}"/>`},
  bw_put:{n:'Geboorde put', g:'Brandweer', s: sq('#1F6FB8')+`<circle cx="50" cy="50" r="33" fill="none" stroke="#fff" stroke-width="7"/>`+T('GP',50,61,30,'#fff')},
  bw_water:{n:'Open water (bluswater)', g:'Brandweer', s: sq('#1F6FB8')+`<path d="M12 32q9.5-10 19 0t19 0 19 0 19 0M12 52q9.5-10 19 0t19 0 19 0 19 0M12 72q9.5-10 19 0t19 0 19 0 19 0" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>`},
  bw_dbl:{n:'Droge blusleiding (vulpunt)', g:'Brandweer', s: sq(CR)+`<circle cx="31" cy="35" r="14" fill="none" stroke="#fff" stroke-width="7"/><circle cx="69" cy="35" r="14" fill="none" stroke="#fff" stroke-width="7"/>`+T('DBL',50,85,28,'#fff')},
  bw_spr:{n:'Sprinkler-/blusinstallatie', g:'Brandweer', s: sq(CR)+`<path d="M50 9v19" stroke="#fff" stroke-width="9"/><path d="M28 30h44l-9 13H37z" fill="#fff"/><path d="M33 53l-8 13M50 53v15M67 53l8 13" stroke="#fff" stroke-width="6" stroke-linecap="round"/>`+T('SPR',50,93,19,'#fff')},
  bw_ts:{n:'Opstelplaats tankautospuit', g:'Brandweer', s:`<rect x="4" y="4" width="92" height="92" fill="#fff" stroke="${CR}" stroke-width="8" stroke-dasharray="15 7"/>`+T('TS',50,66,44,CR)},
  bw_al:{n:'Opstelplaats autoladder / hoogwerker', g:'Brandweer', s:`<rect x="4" y="4" width="92" height="92" fill="#fff" stroke="${CR}" stroke-width="8" stroke-dasharray="15 7"/>`+T('AL/HW',50,59,25,CR)},
  bw_pv:{n:'Zonnepanelen (PV)', g:'Brandweer', s:`<rect x="3" y="3" width="94" height="94" rx="5" fill="#fff" stroke="#111" stroke-width="4"/><path d="M12 80l14-38h62L74 80z" fill="${CN}"/><path d="M47 42l-9 38M68 42l-6 38M19 61h62" stroke="#fff" stroke-width="3"/><circle cx="25" cy="22" r="9" fill="${CY}" stroke="#111" stroke-width="2.5"/>`+T('PV',70,31,22,'#111')},
  bw_pvsch:{n:'Hoofdschakelaar zonnepanelen (DC)', g:'Brandweer', s: switchbox(`<rect x="40" y="13" width="48" height="48" fill="${CY}" stroke="#111" stroke-width="2.5"/>`+T('PV',64,46,24,'#111'))},
  bw_risico:{n:'Bijzonder risico', g:'Brandweer', s:`<path d="M50 6L96 90H4z" fill="${CY}" stroke="#111" stroke-width="6" stroke-linejoin="round"/><rect x="45" y="32" width="10" height="33" rx="3" fill="#111"/><circle cx="50" cy="76" r="6" fill="#111"/>`},
  bw_gevstof:{n:'Opslag gevaarlijke stoffen', g:'Brandweer', s:`<rect x="4" y="15" width="92" height="70" rx="3" fill="#F28C00" stroke="#111" stroke-width="5"/><path d="M4 50h92" stroke="#111" stroke-width="4"/>`+T('GEVI',50,41,21,'#111')+T('UN',50,76,21,'#111')},
  bw_gasfles:{n:'Gasflessen', g:'Brandweer', s: sq(CY)+`<path d="M33 31V18M67 31V18M26 16h14M60 16h14" stroke="#111" stroke-width="5"/><g fill="#fff" stroke="#111" stroke-width="4.5"><rect x="21" y="29" width="24" height="60" rx="10"/><rect x="55" y="29" width="24" height="60" rx="10"/></g>`},
  bw_gastank:{n:'Gastank (bovengronds)', g:'Brandweer', s: sq(CY)+`<path d="M50 34V20M41 19h18M27 66v16M73 66v16" stroke="#111" stroke-width="6"/><rect x="9" y="33" width="82" height="35" rx="17.5" fill="#fff" stroke="#111" stroke-width="5"/>`+T('GAS',50,58,19,'#111')},
  bw_verfkast:{n:'Verfkast (gele kast)', g:'Brandweer', s: sq(CY)+`<rect x="21" y="10" width="58" height="80" fill="#fff" stroke="#111" stroke-width="5"/><path d="M50 52v38M43 60v10M57 60v10" stroke="#111" stroke-width="4"/><path d="M50 15c-7 7-12 12-12 19 0 7 5 11 12 11s12-4 12-11c0-5-3-8-5-10 0 4-2 7-5 7 1-6 0-11-2-16z" fill="${CR}" stroke="#111" stroke-width="2"/>`},
  bw_accu:{n:'Acculaadplaats', g:'Brandweer', s:`<rect x="3" y="3" width="94" height="94" rx="5" fill="#fff" stroke="#111" stroke-width="4"/><path d="M29 29v-9h12v9M59 29v-9h12v9" fill="#111"/><rect x="16" y="29" width="68" height="54" rx="5" fill="none" stroke="#111" stroke-width="6"/><path d="M55 36L40 58h11l-5 18 17-24H52l7-16z" fill="${CY}" stroke="#111" stroke-width="2.5" stroke-linejoin="round"/>`},
};
// calamiteitenversie (brandweer): palet, en welke symbolen opslag zijn (met stof, hoeveelheid en ADR, en een nummer op de kaart)
const CAL_PAL = [
  ['Toegang', ['bw_ingang','bw_neven','bw_kluis','verzamelplaats']],
  ['Melding en bediening', ['bw_bmc','bw_bp','bw_oai','bw_rwa','bw_bws_v','bw_bws_l']],
  ['Bluswater en opstellen', ['bw_bk','bw_bkb','bw_put','bw_water','bw_dbl','bw_spr','bw_ts','bw_al']],
  ['Afsluiters en energie', ['afsluiter_gas','afsluiter_water','elektra','cv','neon','bw_pv','bw_pvsch']],
  ["Gevaarlijke stoffen en risico's", ['bw_gevstof','bw_gasfles','bw_gastank','bw_verfkast','bw_accu','bw_risico']],
];
const CAL_TYPES = CAL_PAL.flatMap(g=>g[1]);
const STORE = new Set(['bw_gevstof','bw_gasfles','bw_gastank','bw_verfkast','bw_accu','bw_risico']);
const STORE_PH = {bw_risico:'bijv. testbak: 5 m diep water, verdrinkingsgevaar', bw_gevstof:'bijv. thinner, ontvetter, zuur', bw_gasfles:'bijv. acetyleen, zuurstof, argon', bw_gastank:'bijv. propaan', bw_verfkast:'bijv. verf, thinner, spuitbussen', bw_accu:"bijv. lithium-ion heftruckaccu's"};
// overnemen uit de ontruimingsplattegrond: welk symbool wordt welk brandweersymbool
const CAL_FROM = {afsluiter_gas:'afsluiter_gas', afsluiter_water:'afsluiter_water', elektra:'elektra', cv:'cv', neon:'neon', brandweerkluis:'bw_kluis', verzamelplaats:'verzamelplaats', gas:'bw_gasfles', zuurstof:'bw_gasfles'};
const MAN = `<g fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="M52 34L44 60"/><path d="M50 38l14 8 10-6"/><path d="M50 38l-12 6-8-6"/><path d="M44 60l14 10-2 18"/><path d="M44 60l-8 16-14 4"/></g><circle cx="57" cy="20" r="9" fill="#fff"/><rect x="70" y="10" width="22" height="80" fill="none" stroke="#fff" stroke-width="5"/>`;
const ARROW = `<path d="M-34 0H18" stroke="#fff" stroke-width="13"/><path d="M6-25L38 0 6 25z" fill="#fff"/>`;
const GROUPS = ['Vluchten','Brand','EHBO','Afsluiters & schakelaars','Gevaar','Overig'];
const ORDER = Object.keys(ICONS);
const DIRS = [[315,'↖'],[270,'↑'],[225,'↗'],[0,'→'],[null,''],[180,'←'],[45,'↘'],[90,'↓'],[135,'↙']];
// screen-y down: 0=→, 90=↓, 180=←, 270=↑
const DIRMAP = {0:'→',45:'↘',90:'↓',135:'↙',180:'←',225:'↖',270:'↑',315:'↗'};

// selectie van een symbool: dunne lijn precies op de rand (geen marge), zodat je kunt uitlijnen op wat er al staat
const SELRECT = (x,y,w,h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#1e66f5" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>`;
function exitInner(pd){
  pd = ((pd % 360) + 360) % 360;
  const left = Math.cos(pd*Math.PI/180) < -0.2;
  const man = left ? `<g transform="scale(-1,1)"><use href="#ic-man" x="-100" y="-50" width="100" height="100"/></g>` : `<use href="#ic-man" x="-100" y="-50" width="100" height="100"/>`;
  return `<rect x="-100" y="-50" width="200" height="100" rx="5" fill="${CG}"/>${left?'':''}${man}<g transform="translate(${left?-50:50},0) rotate(${pd})">${ARROW}</g>`;
}
function iconSVG(t, extra=''){ // small standalone icon for UI
  if (t==='nooduitgang') return `<svg viewBox="-100 -50 200 100" class="wide" ${extra}>${exitInner(0)}</svg>`;
  return `<svg viewBox="0 0 100 100" ${extra}><use href="#ic-${t}"/></svg>`;
}
function routeLegendSVG(cls=''){
  return `<svg viewBox="0 0 120 40" class="wide ${cls}"><rect x="0" y="6" width="120" height="28" fill="#C5EACC"/>${routeGlyph(60,20,0,1)}</svg>`;
}
function atexLegendSVG(){
  return `<svg viewBox="0 0 100 100"><rect x="8" y="8" width="84" height="84" fill="url(#atexPat)" stroke="#C77DEB" stroke-width="4"/></svg>`;
}
function routeGlyph(x,y,ang,sc){
  const a = `<path d="M-15-2.5h15v-8l15 10.5-15 10.5v-8h-15z" fill="${CG}"/>`;
  return `<g transform="translate(${x},${y}) rotate(${ang}) scale(${sc})"><g transform="translate(-34,0)">${a}</g><rect x="-6" y="-3" width="12" height="6" fill="${CG}"/><g transform="translate(34,0)">${a}</g></g>`;
}
function buildDefs(){
  let h = `<symbol id="ic-man" viewBox="0 0 100 100">${MAN}</symbol>`;
  for (const k of ORDER) if (ICONS[k].s) h += `<symbol id="ic-${k}" viewBox="0 0 100 100">${ICONS[k].s}</symbol>`;
  h += `<pattern id="objHatch" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="#f1f3f5"/><path d="M0 0V12" stroke="#b9c2cb" stroke-width="2.4"/></pattern><pattern id="objHatchS" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="4" fill="#f1f3f5"/><path d="M0 0V4" stroke="#a9b3bd" stroke-width="1"/></pattern>`;
  h += `<pattern id="atexPat" width="22" height="22" patternUnits="userSpaceOnUse"><rect width="22" height="22" fill="#F4E4FC"/><path d="M0 0L22 22M22 0L0 22" stroke="#C77DEB" stroke-width="3"/></pattern>`;
  // vormen uit de oude tekening (machines, trappen, kolommen, ...): één keer gedefinieerd, objecten verwijzen ernaar
  for (const [id,S] of Object.entries(DATA.shapes||{})) h += `<symbol id="shp-${id}" viewBox="0 0 ${S.w} ${S.h}" preserveAspectRatio="none" overflow="visible">${S.layers.map(l=>`<path d="${l.d}" fill="${l.c==='#111'?'currentColor':l.c}" fill-rule="evenodd"/>`).join('')}</symbol>`;
  $('#icondefs').innerHTML = h;
}

/* ---------------- data ---------------- */
let DATA = JSON.parse(document.getElementById('plan-data').textContent);
const DEFAULT_TEXTS = {
  ongeval: "Druk op de dichtstbijzijnde BHV-alarmknop.\nAlle BHV'ers op locatie krijgen direct een melding in de BHV-app.\n\nOf roep de\n- dichtstbijzijnde chef\n- dichtstbijzijnde BHV-er\n\nBel 112\n(direct bij ongeval buiten bedrijfstijd)\n\nVermeld bij 112:\n- WIE: uw naam en afdeling/bedrijf.\n- WAT: wat er is gebeurd.\n- WELKE: welke hulp je nodig hebt. (ambulance, brandweer, politie, ed.)\n- HOEVEEL: hoeveel slachtoffers\n- WAAR: adres/locatie/ingang\n- VRAGEN: beantwoord zo goed mogelijk de vragen van de centralist\n\nVraag hulp van andere collega's. Blijf bij het slachtoffer tot de BHV-er of de ambulance aanwezig is en volg hun instructies op.",
  brand: "Druk op de dichtstbijzijnde BHV-alarmknop.\nAlle BHV'ers op locatie krijgen direct een melding in de BHV-app.\n\nOf roep de\n- dichtstbijzijnde chef\n- dichtstbijzijnde BHV-er\n\nBel 112\n(direct bij brand buiten bedrijfstijd)\n\nVermeld bij 112:\n- WIE: uw naam en afdeling/bedrijf.\n- WAT: wat er is gebeurd.\n- WELKE: welke hulp je nodig hebt. (ambulance, brandweer, politie, ed.)\n- HOEVEEL: hoeveel slachtoffers\n- WAAR: adres/locatie/ingang\n- VRAGEN: beantwoord zo goed mogelijk de vragen van de centralist\n\nDe BHV-er blust beginnend brandje met aanwezige blusmiddelen.\n\nHandel volgens de ontruimingsprocedure.",
  ontruiming: "- Zet machines en apparaten uit;\n- Zet pc's uit en apparaten uit;\n- Stel goederen veilig;\n- Sluit gasflessen e.d. af;\n- Neem persoonlijke bezittingen mee;\n- Sluit ramen, deuren en kasten.\n\n- Verlaat het gebouw via de veiligste route;\n- Volg de gegeven instructies;\n- Help eventueel collega's.\n\n- Verzamel u op de aangegeven verzamelplaatsen;\n- Meld u bij de afdelingschef of vervangende afdelingschef op de verzamelplaats.\n\nWacht op nadere instructies van de EHBO/BHV'ers, of op die van de hulpverleners."
};
DATA.settings = Object.assign({iconSize:56, routeWidth:40, greyPrint:true, address:'', vastgesteld:'', texts:clone(DEFAULT_TEXTS)}, DATA.settings||{});
DATA.savedAt = DATA.savedAt || 'origineel';
const BEDRIJF = () => String(DATA.settings.bedrijf || '').trim();
const DEFAULT_BRW = "Meldpunt brandweer: [bijv. hoofdingang kantoor, bij de BMC]\nContactpersoon ter plaatse: ploegleider BHV, herkenbaar aan [hesje]\nTelefoon bedrijf / receptie: [nummer]\n\nBedrijfstijden: [ma t/m vr 07.00 – 17.00 uur]\nAanwezig overdag: ca. [aantal] personen · 's avonds/weekend: ca. [aantal]\nBuiten bedrijfstijd: [sleutelhouders / alarmopvolging, telefoon]\n\n- Bijzondere risico's (o.a. testbak met 5 m water, spuitinrichting, acetyleen) staan in de tabel en op de plattegrond.\n- Het overzicht van gevaarlijke stoffen staat per gebouwdeel in de opslagtabel op dit blad.\n- Hoofdafsluiters gas, water en elektra: zie symbolen op de plattegrond.";
const brwText = () => (DATA.settings.texts && DATA.settings.texts.brw != null) ? DATA.settings.texts.brw : DEFAULT_BRW;
calInit();

let cur = 0;                    // index gebouwdeel
let tool = 'select';            // select | route | atex | wis | text | loc | place:<type>
let sel = [];                   // geselecteerde ids
let view = {};                  // per deel: viewBox
let showRef = false, refOp = 0.5;
let draft = null;               // route in aanbouw
let fileHandle = null, dirty = false;
let undoStack = [], redoStack = [];
let printSel = null, paper = 'A3';
/* ---- twee versies van dezelfde plattegronden ----
   'ontr' = ontruimingsplattegronden (ophangen); 'cal' = calamiteitenplattegronden voor de brandweer.
   Muren, deuren, machines en vlakken zijn gedeeld. De brandweerversie heeft eigen symbolen en teksten
   (calSymbols, calLabels); vluchtroutes en ophanglocaties staan er niet op. Een gebouwdeel met calOnly
   (het terreinoverzicht) bestaat alleen in de brandweerversie. */
let MODE = 'ontr';
const CALMAP = {symbols:'calSymbols', labels:'calLabels', routes:'calLines', areas:'calAreas'}, CALNONE = {locations:1};   // routes = compartimentgrenzen in de brandweerversie
const _calPx = new WeakMap();
function calView(p){ let x=_calPx.get(p); if (!x){ x=new Proxy(p, {
    get(t,k){ if (k==='__raw') return t; if (CALMAP[k]) return t.compose ? mergedArr(t, CALMAP[k]) : (t[CALMAP[k]] || (t[CALMAP[k]]=[])); if (CALNONE[k]) return []; return t[k]; },
    set(t,k,v){ if (CALMAP[k]){ if (t.compose) setMerged(t, CALMAP[k], v); else t[CALMAP[k]]=v; } else if (!CALNONE[k]) t[k]=v; return true; } }); _calPx.set(p,x); } return x; }
/* ---- overzicht: de brandweerlagen van de gebouwdelen zijn hier rechtstreeks te bewerken ----
   Een item van een gebouwdeel staat op het overzicht als 'spiegel' van dezelfde gegevens, omgerekend naar de
   plek en schaal op het overzicht. Verslepen of aanpassen op het overzicht verandert dus het gebouwdeel zelf, en
   iets nieuws dat binnen een gebouwdeel valt, wordt ook in dat gebouwdeel bewaard (en staat dan op beide bladen). */
const _mp = new WeakMap(), MAPS = {w:1, h:1, size:1};
function mapPt(c, q){ return [r1(c.x+q[0]*c.s), r1(c.y+q[1]*c.s)]; }
function unmapPt(c, q){ return [r1((q[0]-c.x)/c.s), r1((q[1]-c.y)/c.s)]; }
function mapItem(e, c, part){ const m=_mp.get(e); if (m && m.c===c) return m.px;
  const px = new Proxy(e, {
    get(t,k){ if (k==='__sub') return part; if (k==='__item') return t;
      if (k==='x' && typeof t.x==='number') return r1(c.x+t.x*c.s); if (k==='y' && typeof t.y==='number') return r1(c.y+t.y*c.s);
      if (MAPS[k] && typeof t[k]==='number') return r1(t[k]*c.s);
      if (k==='pts' && Array.isArray(t.pts)) return new Proxy(t.pts, { get(a,i){ if (typeof i==='string' && /^\d+$/.test(i)) return a[i] ? mapPt(c,a[i]) : a[i]; return Reflect.get(a,i); },
        set(a,i,v){ if (typeof i==='string' && /^\d+$/.test(i) && Array.isArray(v)) a[i]=unmapPt(c,v); else a[i]=v; return true; } });
      return t[k]; },
    set(t,k,v){ if (k==='x') t.x=r1((v-c.x)/c.s); else if (k==='y') t.y=r1((v-c.y)/c.s); else if (MAPS[k] && typeof v==='number') t[k]=r1(v/c.s); else if (k==='pts' && Array.isArray(v)) t.pts=v.map(q=>unmapPt(c,q)); else t[k]=v; return true; } });
  _mp.set(e, {c, px}); return px; }
function composeBoxes(R){ return (R.compose||[]).map(c=>{ const q=DATA.parts.find(z=>z.id===c.id), N=q && q.walls && q.walls.nodes; if (!N || !N.length) return null;
  const xs=N.map(n=>n.x), ys=N.map(n=>n.y); return {c, q, x0:c.x+Math.min(...xs)*c.s, x1:c.x+Math.max(...xs)*c.s, y0:c.y+Math.min(...ys)*c.s, y1:c.y+Math.max(...ys)*c.s}; }).filter(Boolean); }
function composeAt(R, x, y){ let best=null; for (const b of composeBoxes(R)) if (x>=b.x0 && x<=b.x1 && y>=b.y0 && y<=b.y1){ const A=(b.x1-b.x0)*(b.y1-b.y0); if (!best || A<best.A) best=Object.assign({A}, b); } return best; }
function itemPos(e){ if (Array.isArray(e.pts) && e.pts.length) return e.pts[0]; if (typeof e.w==='number') return [e.x+e.w/2, e.y+e.h/2]; return [e.x, e.y]; }
function calList(R, key){ const out=[...(R[key]||[])]; for (const c of (R.compose||[])){ const q=DATA.parts.find(z=>z.id===c.id); if (q) for (const e of (q[key]||[])) out.push(mapItem(e, c, q)); } return out; }
function mergedArr(R, key){ const list=calList(R, key);
  return new Proxy(list, { get(a,k){ if (k==='push') return (...items)=>{ for (const it of items){ const raw=JSON.parse(JSON.stringify(it)), [x,y]=itemPos(raw), hit=composeAt(R,x,y);
        if (hit){ const c=hit.c; if (typeof raw.x==='number'){ raw.x=r1((raw.x-c.x)/c.s); raw.y=r1((raw.y-c.y)/c.s); } for (const kk of ['w','h','size']) if (typeof raw[kk]==='number') raw[kk]=r1(raw[kk]/c.s);
          if (Array.isArray(raw.pts)) raw.pts=raw.pts.map(q=>unmapPt(c,q)); if (!Array.isArray(hit.q[key])) hit.q[key]=[]; hit.q[key].push(raw); a.push(mapItem(raw, c, hit.q)); }
        else { if (!Array.isArray(R[key])) R[key]=[]; R[key].push(raw); a.push(raw); } } return a.length; }; return Reflect.get(a,k); } }); }
function setMerged(R, key, v){ const keep=new Set(v.map(e=>e.id)); R[key]=v.filter(e=>!e.__sub).map(e=>e.__item||e);
  for (const c of (R.compose||[])){ const q=DATA.parts.find(z=>z.id===c.id); if (q && Array.isArray(q[key])) q[key]=q[key].filter(e=>keep.has(e.id)); } }
function composeNumbers(R){ const m=storeNumbers(R.calSymbols||[]); for (const c of (R.compose||[])){ const q=DATA.parts.find(z=>z.id===c.id); if (q) for (const [k,v] of storeNumbers(q.calSymbols||[])) m.set(k,v); } return m; }
function calNumbers(){ const R0=DATA.parts[cur]; return R0.compose ? composeNumbers(R0) : storeNumbers(R0.calSymbols||[]); }
const P = () => MODE==='cal' ? calView(DATA.parts[cur]) : DATA.parts[cur];
const partVisible = p => MODE==='cal' || !p.calOnly;
// bouwkundig bewerken (muren, deuren, machines, wis-/atex-vlakken en kaders): nooit in de brandweerversie
const bkOn = () => MODE!=='cal';
const BK_TOOLS = ['wis','inzet','atex','gum'];
let WALL_MIN_PRINT = 0;   // minimale muurdikte op de afdruk; alleen in het overzicht, zodat dunne kantoormuren zichtbaar blijven
// eenmalig per gebouwdeel: alle muren gelijk trekken (de herkende tekening gaf wisselende diktes):
// binnenwanden 18 cm, de buitenrand 30 cm. Daarna blijft wat je zelf instelt staan (wallsNorm).
function normalizeWalls(p){ const tb=wallTOf(p,'binnen'), tu=wallTOf(p,'buiten'), outer=new Set(p.walls.segs.filter(s=>!isLine(s) && isOuterWall(p,s)).map(s=>s.id));
  for (const s of p.walls.segs){ if (isLine(s)) continue; s.t = outer.has(s.id) ? tu : tb; } p.wallsNorm=1; }
function fixWallDefaults(){ for (const p of DATA.parts){ if (!p.walls || !p.walls.segs) continue; const tb=wallTOf(p,'binnen'), tu=wallTOf(p,'buiten');
  if (!p.wallsNorm && p.walls.segs.length){ normalizeWalls(p); continue; }
  for (const s of p.walls.segs){ if (s.k || /^w\d+$/.test(s.id)) continue; if (s.t===6 && tb!==6) s.t=tb; else if (s.t===12 && tu!==12) s.t=tu; } } }
function calInit(){ for (const p of DATA.parts){ if (!Array.isArray(p.calSymbols)) p.calSymbols=[]; if (!Array.isArray(p.calLabels)) p.calLabels=[]; if (!Array.isArray(p.calLines)) p.calLines=[]; if (!Array.isArray(p.calAreas)) p.calAreas=[]; } }
const SZ = () => DATA.settings.iconSize;

/* ---------------- undo / dirty / concept ---------------- */
const EDITABLE = ['symbols','routes','areas','labels','locations','north','rev','checked','name','walls','openings','objects','scale','routeWidth','ulAlpha','calSymbols','calLabels','calLines','calAreas','compose','wallsNorm','legendExtra','w','h'];
const OPTIONAL = ['walls','openings','objects','scale','routeWidth','ulAlpha','calSymbols','calLabels','calLines','calAreas','compose','wallsNorm','legendExtra'];   // mogen ontbreken (oudere bestanden)
const UL = {};   // onderlegger-versies per deel: [{src, url}], index 0 = zoals geladen
function ulInit(p){ if (!UL[p.id]) UL[p.id]=[{src:p.underlay, url:p.underlayUrl||null}]; }
function snapshot(){ return JSON.stringify({v:2, s:DATA.settings, p:DATA.parts.map(p => Object.fromEntries(EDITABLE.map(k=>[k,p[k]]))), u:DATA.parts.map(p=>p._ulv||0)}); }
function restore(str){ const o = JSON.parse(str); DATA.settings = o.s; o.p.forEach((q,i)=>{ const p=DATA.parts[i]; if(!p) return; if (o.v>=2) for (const k of OPTIONAL) if (!(k in q)) delete p[k]; Object.assign(p, q);
    const v=(o.u||[])[i]||0; if ((p._ulv||0)!==v && UL[p.id] && UL[p.id][v]){ const U=UL[p.id][v]; p._ulv=v; p.underlay=U.src; if (U.url) p.underlayUrl=U.url; else delete p.underlayUrl; } });  calInit(); }
function pushUndo(){ undoStack.push(snapshot()); if (undoStack.length>150) undoStack.shift(); redoStack = []; markDirty(); }
function keepSel(){ sel=sel.filter(id=>findEl(id)[1]); }   // selectie houden voor wat na ongedaan maken nog bestaat
function undo(){ if(!undoStack.length) return; const voor=snapshot(); redoStack.push(voor); restore(undoStack.pop()); keepSel(); markDirty(); render(); if (typeof NAV!=='undefined') NAV.naHerstel(voor, 'Ongedaan gemaakt'); }
function redo(){ if(!redoStack.length) return; const voor=snapshot(); undoStack.push(voor); restore(redoStack.pop()); keepSel(); markDirty(); render(); if (typeof NAV!=='undefined') NAV.naHerstel(voor, 'Opnieuw gedaan'); }
const DKEY = 'ontruimingsplattegronden-concept:' + location.pathname;
let draftTimer = null;
function markDirty(){
  dirty = true; updateSaveState(); Bewaren.straks();
}
function updateSaveState(){
  const el = $('#saveState');
  el.textContent = Bewaren.fout ? '⚠ Niet bewaard' : dirty ? '● Bewaren…' : 'Bewaard';
  el.title = Bewaren.fout ? 'Bewaren in deze browser lukte niet. Download een reservekopie via Instellingen.' : 'Alles wordt automatisch bewaard in deze browser.';
  el.classList.toggle('dirty', dirty || !!Bewaren.fout);
  document.title = (BEDRIJF() ? BEDRIJF() + ' · ' : '') + 'Spirix Plattegrond';
  $('#bUndo').disabled = !undoStack.length; $('#bRedo').disabled = !redoStack.length;
}
function checkDraft(){}

/* ---------------- online opslag (artefact in Claude) ----------------
   plan/<deel-id> = de bewerkbare velden van een gebouwdeel; plan/_settings = teksten en instellingen.
   Bij laden: wat online staat gaat voor op wat in de pagina zit. Bij wijzigen: na een korte pauze bewaren. */
const CLOUD = { db:null, assets:null, downloads:null, state: HOST ? 'laden' : 'n.v.t.', timer:null, busy:false, again:false, F:{}, exists:{}, queue:[], unsub:[] };
// per onderdeel bewaren (muren, symbolen, routes, ...): werken twee mensen in hetzelfde deel aan verschillende dingen, dan blijven beide wijzigingen staan
const CLOUD_KEYS = () => [...EDITABLE, 'legendExtra', 'w', 'h', 'underlayUrl'];
const DOC_SETTINGS = '_settings';
function docFields(id){ if (id===DOC_SETTINGS) return {settings: DATA.settings}; const p=DATA.parts.find(q=>q.id===id), o={}; for (const k of CLOUD_KEYS()) o[k] = p[k]===undefined ? null : p[k]; return o; }
function docIds(){ return [...DATA.parts.map(p=>p.id), DOC_SETTINGS]; }
const FIELD_NL = {calAreas:'zones', calLines:'compartimentgrenzen', calSymbols:'brandweersymbolen', calLabels:'brandweerteksten', symbols:'symbolen', routes:'vluchtroutes', areas:'vlakken', labels:'teksten', locations:'ophanglocaties', walls:'muren', openings:'deuren en ramen', objects:'machines en inrichting', settings:'teksten en instellingen', underlayUrl:'de onderlegger', name:'de naam', rev:'de revisiedatum', north:'het noorden', scale:'de schaal'};
// een veld van de opslag op het gebouwdeel zetten
function applyField(id, k, v){
  if (id===DOC_SETTINGS){ if (k==='settings' && v) DATA.settings=Object.assign(DATA.settings, clone(v)); return; }
  const p=DATA.parts.find(q=>q.id===id); if (!p) return;
  if (v===null || v===undefined){ if (k==='underlayUrl'){ if (p.underlayUrl){ delete p.underlayUrl; if (UL[p.id]) p.underlay=UL[p.id][0].src; } }
    else if (OPTIONAL.includes(k) || k==='legendExtra' || k==='scale') delete p[k]; else p[k]=null; return; }
  p[k]=clone(v); if (k==='underlayUrl') p.underlay=v;
}
async function cloudInit(){
  updateSaveState();
  let db=null; try { db = await window.claude.use('db'); } catch(e){}
  try { CLOUD.downloads = await window.claude.use('downloads'); } catch(e){}
  try { CLOUD.assets = await window.claude.use('assets'); } catch(e){}
  if (!db){ CLOUD.state='uit'; updateSaveState(); flashWarn('Wijzigingen worden hier niet online bewaard. Gebruik "Download bestand" om ze te bewaren.'); return; }
  CLOUD.db=db; DATA.parts.forEach(ulInit);
  const slow=setTimeout(()=>{ if (CLOUD.state==='laden') $('#saveState').textContent='Laden duurt lang…'; }, 10000);
  try {
    const ids=docIds(), snaps=await Promise.all(ids.map(id=>db.doc('plan/'+id).get()));
    clearTimeout(slow); let n=0;
    ids.forEach((id,i)=>{ const d=snaps[i]; CLOUD.exists[id]=!!(d && d.exists); if (CLOUD.exists[id]){ const o=d.data(); if (o.walls && !o.wallsNorm){ const q=DATA.parts.find(z=>z.id===id); if (q) delete q.wallsNorm; } for (const k of Object.keys(o)) applyField(id, k, o[k]); n++; }
      const cur=docFields(id); CLOUD.F[id]={}; for (const k of Object.keys(cur)) CLOUD.F[id][k]=JSON.stringify(cur[k]); });
    calInit(); fixWallDefaults(); CLOUD.state='ok'; dirty=false; undoStack=[]; redoStack=[];
    if (n){ sel=[]; renderTabs(); fit(); render(); renderCompass(); }
    updateSaveState();
    // live: wijzigingen van collega's binnenhalen
    for (const id of ids) CLOUD.unsub.push(db.doc('plan/'+id).onSnapshot(snap=>remoteSnap(id, snap), e=>console.warn('live bijwerken gestopt', e)));
    setInterval(()=>{ if (!drag && CLOUD.queue.length) applyRemote(); }, 400);
  } catch(e){ clearTimeout(slow); console.warn('online opslag laden mislukt', e); CLOUD.state='fout'; CLOUD.db=null; updateSaveState(); flashWarn('De opgeslagen versie kon niet worden geladen. Je ziet de basisversie; wijzigingen worden nu niet bewaard. Herlaad de pagina om het opnieuw te proberen.'); }
}
function remoteSnap(id, snap){ if (!snap || !snap.exists || snap.metadata.hasPendingWrites) return; CLOUD.exists[id]=true; CLOUD.queue.push([id, snap.data()]); if (!drag) applyRemote(); }
function applyRemote(){
  const q=CLOUD.queue; CLOUD.queue=[]; let changed=false; const clash=new Set(), got=new Set();
  for (const [id, o] of q){ const F=CLOUD.F[id]||(CLOUD.F[id]={}), cur=docFields(id);
    for (const k of Object.keys(o)){ const r=JSON.stringify(o[k]); if (r===F[k]) continue;   // niets nieuws (of onze eigen wijziging)
      const mine = k in cur && JSON.stringify(cur[k])!==F[k];
      if (mine && JSON.stringify(cur[k])!==r){ clash.add(FIELD_NL[k]||k); F[k]=r; continue; }   // allebei aan hetzelfde onderdeel gewerkt: jouw versie wint bij bewaren
      applyField(id, k, o[k]); F[k]=r; changed=true; got.add(FIELD_NL[k]||k); } }
  if (changed){ keepSel(); render(); renderTabs(); if (!clash.size) flash(`Bijgewerkt door een collega: ${[...got].join(', ')}.`); }
  if (clash.size) flashWarn(`Een collega werkte tegelijk aan ${[...clash].join(', ')}. Jouw versie wordt bewaard; kijk even of het klopt.`);
  if (clash.size) cloudSoon();
}
function cloudSoon(){ if (!CLOUD.db || CLOUD.state==='laden') return; clearTimeout(CLOUD.timer); CLOUD.timer=setTimeout(cloudSave, 1200); }
async function cloudSave(){
  if (!CLOUD.db) return false; if (CLOUD.busy){ CLOUD.again=true; return false; }
  CLOUD.busy=true; clearTimeout(CLOUD.timer); let ok=true;
  try {
    for (const id of docIds()){ const cur=docFields(id), F=CLOUD.F[id]||(CLOUD.F[id]={}), ch={}, prev={};
      for (const k of Object.keys(cur)){ const js=JSON.stringify(cur[k]); if (js!==F[k]){ ch[k]=JSON.parse(js); prev[k]=F[k]; } }
      if (!Object.keys(ch).length) continue;
      for (const k of Object.keys(ch)) F[k]=JSON.stringify(ch[k]);
      try { if (CLOUD.exists[id]) await CLOUD.db.doc('plan/'+id).update(ch); else { await CLOUD.db.doc('plan/'+id).set(JSON.parse(JSON.stringify(cur))); CLOUD.exists[id]=true; } }
      catch(e){ for (const k of Object.keys(prev)) F[k]=prev[k]; if (e && e.code==='invalid_argument' && CLOUD.exists[id]){ await CLOUD.db.doc('plan/'+id).set(JSON.parse(JSON.stringify(cur))); for (const k of Object.keys(cur)) F[k]=JSON.stringify(cur[k]); } else throw e; } }
    CLOUD.state='ok'; dirty=false; try{localStorage.removeItem(DKEY);}catch(e){}
  } catch(e){ ok=false; console.warn('bewaren mislukt', e); CLOUD.state='fout';
    flashWarn(e && e.code==='quota_exceeded' ? 'Bewaren lukt niet: de opslag van deze pagina is vol.' : e && (e.code==='revoked' || e.code==='not_granted') ? 'Je kunt deze pagina alleen bekijken; wijzigingen worden niet bewaard. Download het bestand om ze te houden.' : 'Bewaren is even niet gelukt; ik probeer het bij de volgende wijziging opnieuw.'); }
  CLOUD.busy=false; updateSaveState();
  if (CLOUD.again){ CLOUD.again=false; cloudSoon(); }
  return ok;
}
// een bestand aan de gebruiker geven: in Claude via de download-bevestiging, los via een gewone download
async function giveFile(name, data, type){
  if (HOST){ if (!CLOUD.downloads){ flashWarn('Downloaden kan in deze weergave niet.'); return false; }
    try { const r = await CLOUD.downloads.save({filename:name, data:new Blob([data],{type})}); return r && r.status==='saved' ? 'saved' : 'delivered'; }
    catch(e){ if (e && e.code!=='cancelled' && e.code!=='declined') flashWarn('Downloaden is niet gelukt.'); return false; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data],{type})); a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 4000); return 'saved';
}
// zelfstandig HTML-bestand (voor SharePoint, offline gebruik en afdrukken): online plaatjes worden er weer in gezet
async function downloadHTML(){ Bewaren.reservekopie(); }
async function askChoice(msg, yes, no){ const d=$('#dlgAsk'); $('#askMsg').textContent=msg; $('#askYes').textContent=yes; $('#askNo').textContent=no;
  return new Promise(res=>{ $('#askYes').onclick=()=>{ d.close(); res(true); }; $('#askNo').onclick=()=>{ d.close(); res(false); }; d.oncancel=()=>res(false); d.showModal(); }); }

/* ---------------- opslaan in zichzelf ---------------- */
function buildHTML(){
  DATA.savedAt = new Date().toISOString();
  const json = JSON.stringify(DATA).replace(/</g,'\\u003c');
  const open = '<script id="plan-data" type="application/json">';
  const i = TEMPLATE.indexOf(open); const j = TEMPLATE.indexOf('</' + 'script>', i);
  return TEMPLATE.slice(0, i + open.length) + json + TEMPLATE.slice(j);
}
async function save(){ const ok = await Bewaren.nu(); flash(ok ? 'Bewaard in deze browser. Wijzigingen worden ook automatisch bewaard.' : 'Bewaren lukte niet. Download een reservekopie via Instellingen.'); }
let flashT=null;
// muren, deuren en ramen bewerken: standaard uit (op slot), zodat de bouwkunde niet per ongeluk verschuift; keuze wordt per pc onthouden
let wallEdit = (()=>{ try { return localStorage.getItem('opg-muren-bewerken')==='1'; } catch(e){ return false; } })();
function isBk(id){ const k=findEl(id)[0]; return k==='segs' || k==='nodes' || k==='openings'; }
function setWallEdit(on, auto){ on=!!on; if (on===wallEdit) return; wallEdit=on;
  try { localStorage.setItem('opg-muren-bewerken', on?'1':'0'); } catch(e){}
  if (!on){ if (tool==='wall' || tool.startsWith('open:')) setTool('select'); sel=sel.filter(id=>!isBk(id)); whov=null; }
  cv.classList.toggle('wlock', !on); renderWallLock(); render();
  flash(on ? (auto ? 'Muren en deuren bewerken staat nu aan (zet hem uit met de schakelaar links).' : 'Muren en deuren bewerken staat aan.') : 'Muren en deuren staan op slot: ze verschuiven niet meer per ongeluk.'); }
function renderWallLock(){ const el=$('#wlRow'); if (!el) return;
  el.innerHTML=`<label for="wlSw"><b>Muren en deuren bewerken</b><small>${wallEdit?'aan · muren, deuren en ramen zijn te verslepen':'uit · bouwkunde staat op slot'}</small></label><button type="button" class="sw" id="wlSw" role="switch" aria-checked="${wallEdit}" title="Muren, deuren en ramen bewerken aan/uit"></button>`;
  $('#wlSw').onclick=()=>setWallEdit(!wallEdit);
  const q=$('#quick'); if (q) q.classList.toggle('locked', !wallEdit); }
function flash(msg){ const h=$('#hint'); h.innerHTML=`<b style="color:var(--green)">✓ ${esc(msg)}</b>`; syncChips(); clearTimeout(flashT); flashT=setTimeout(()=>updateHint(),2600); }

/* ---------------- tekenen van een plattegrond (editor én print) ---------------- */
function RW(p){ return (p||P()).routeWidth || DATA.settings.routeWidth; }
// vluchtroutes: lichtgroene baan met pijlen in de looprichting (noArrow = baan zonder pijlen, zoals korte verbindingsstukjes)
function routesSVG(p, ed, dim){
  const rw=RW(p); let h='';
  for (const r of p.routes){
    if (r.pts.length<2) continue;
    const pts = r.pts.map(q=>q.join(',')).join(' ');
    const isSel = ed && sel.includes(r.id);
    h += `<g data-id="${r.id}">`;
    if (isSel) h += `<polyline points="${pts}" fill="none" stroke="#1e66f5" stroke-width="${rw+12}" stroke-linejoin="round" stroke-linecap="square" opacity=".35"/>`;
    h += `<polyline points="${pts}" fill="none" stroke="#C5EACC" stroke-width="${rw}" stroke-linejoin="round" stroke-linecap="square"/>`;
    if (!r.noArrow) for (let i=0;i<r.pts.length-1;i++){
      const [x1,y1]=r.pts[i],[x2,y2]=r.pts[i+1]; const L=Math.hypot(x2-x1,y2-y1); if (L<rw*2.2) continue;
      const ang=Math.atan2(y2-y1,x2-x1)*180/Math.PI; const step=rw*10.5;
      const n = Math.max(1, Math.floor(L/step)); for (let k=0;k<n;k++){ const f=(k+.5)/n; h += routeGlyph(x1+(x2-x1)*f, y1+(y2-y1)*f, ang, rw/40); }
    }
    if (ed) h += `<polyline points="${pts}" fill="none" stroke="transparent" stroke-width="${rw+10}"/>`;
    h += `</g>`;
  }
  return h ? `<g class="rl"${dim}>${h}</g>` : '';   // één groep: overlappende banen blijven even licht
}
function areasSVG(p, ed, only){ let h='';
  for (const a of p.areas){ if (a.t==='inzet' || a.t==='zone' || (only && a.t!==only)) continue;
    const isSel = ed && sel.includes(a.id);
    if (a.t==='wis') h += `<rect data-id="${a.id}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="#fff" ${ed?`stroke="${isSel?'#1e66f5':'#9aa5b1'}" stroke-width="${isSel?6:3}" stroke-dasharray="14 10"`:''}/>`;
    else h += `<rect data-id="${a.id}" x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="url(#atexPat)" ${isSel?'stroke="#1e66f5" stroke-width="6"':a.edge===false?'':'stroke="#C77DEB" stroke-width="4"'} opacity=".9"/>`; }
  return h; }
// kader met kop, bijv. een verdieping die naast de begane grond is getekend ("1e verdieping, boven ...")
function inzetSVG(p, ed, th){ let h='';
  for (const a of p.areas){ if (a.t!=='inzet') continue; const isSel = ed && sel.includes(a.id); let fs=Math.max(36, Math.min(90, a.w*0.085)); const t1=String(a.title||'1E VERDIEPING').toUpperCase(), t2=String(a.sub||'');
    let w1=t1.length*fs*0.66+fs*1.2, w2=t2 ? t2.length*fs*0.42+fs*1.2 : 0;
    const need=Math.max(w1,w2); if (need>a.w){ fs*=a.w/need; w1*=a.w/need; w2*=a.w/need; }   // nooit breder dan het kader: dan kleinere letters
    const bw=Math.min(a.w, Math.max(w1,w2)), bh=fs*1.5+(t2?fs*0.95:0);
    // kop: linksboven het kader zoals het hangt (draait mee met de afdruk, tekst blijft rechtop)
    const ci=(((Math.round(-th/90)%4)+4)%4), onder=a.pos==='onder', corner=[[a.x,a.y],[a.x+a.w,a.y],[a.x+a.w,a.y+a.h],[a.x,a.y+a.h]][onder ? (ci+3)%4 : ci], dy=onder ? bh : 0;
    h += `<g data-id="${a.id}"><rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="${ed?'transparent':'none'}" stroke="${isSel?'#1e66f5':'#2b3035'}" stroke-width="${isSel?8:5}" stroke-dasharray="26 12"/>
      <g transform="translate(${r1(corner[0])},${r1(corner[1])}) rotate(${-th})"><rect x="0" y="${r1(-bh+dy)}" width="${r1(bw)}" height="${r1(bh)}" fill="#2b3035"/>
      <text x="${r1(fs*0.6)}" y="${r1(-bh+dy+fs*1.12)}" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${r1(fs)}" fill="#fff">${esc(t1)}</text>
      ${t2?`<text x="${r1(fs*0.6)}" y="${r1(-bh+dy+fs*1.12+fs*0.92)}" font-family="Arial,Helvetica,sans-serif" font-size="${r1(fs*0.68)}" fill="#fff">${esc(t2)}</text>`:''}</g></g>`; }
  return h; }
// zones (brandweerversie): gekleurde vlakken per soort risico of functie
const ZONES = {
  gevstof:{n:'Opslag gevaarlijke stoffen', c:'#F28C00'},
  brandbaar:{n:'Brandbare vloeistoffen / spuiterij', c:'#E3342F'},
  gas:{n:'Gasflessen / gasopslag', c:'#E6B800'},
  explosie:{n:'Explosiegevaar (ATEX)', c:'#9B51E0'},
  elektra:{n:'Elektrische ruimte / hoogspanning', c:'#1F5FBF'},
  accu:{n:'Acculaden / lithium', c:'#0F9D9A'},
  water:{n:'Water / verdrinkingsgevaar', c:'#38A9E0'},
  brandweer:{n:'Opstel- en aanrijzone brandweer', c:'#2E9E44'},
  verboden:{n:'Niet betreden / instortingsgevaar', c:'#3A3F45'},
  overig:{n:'Overige zone', c:'#8A8F98'},
};
const ZONE_ORDER = Object.keys(ZONES);
let zoneT = 'gevstof';
const zoneOf = a => ZONES[a.z] || ZONES.overig;
function zonesSVG(list, ed, mul){ let h=''; const k=ed ? kpx() : 0;
  for (const a of list){ if (a.t!=='zone') continue; const Z=zoneOf(a), isSel=ed && sel.includes(a.id), sw=Math.max(5*mul, ed ? 2*k : 0), fs=Math.min(Math.max(28*mul, Math.min(a.w, a.h)*0.12), a.label ? a.w*0.9/(String(a.label).length*0.62) : 1e9);
    h += `<g data-id="${a.id}"${a.rot?` transform="rotate(${r1(a.rot)} ${r1(a.x+a.w/2)} ${r1(a.y+a.h/2)})"`:''}><rect x="${a.x}" y="${a.y}" width="${a.w}" height="${a.h}" fill="${Z.c}" fill-opacity=".22" stroke="${isSel?'#1e66f5':Z.c}" stroke-width="${r1(isSel?sw*1.8:sw)}"${a.z==='verboden'?` stroke-dasharray="${r1(sw*4)} ${r1(sw*2)}"`:''}/>`
      + (a.label ? `<text x="${r1(a.x+a.w/2)}" y="${r1(a.y+a.h/2+fs*0.35)}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${r1(fs)}" fill="${Z.c}" stroke="#fff" stroke-width="${r1(fs*0.18)}" paint-order="stroke">${esc(a.label)}</text>` : '') + `</g>`; }
  return h; }
// zone uitlijnen op een muur: klik een muur, de zone neemt de hoek van die muur over (dichtstbijzijnde kwartslag, zodat hij niet omklapt)
let zAlign = null;   // id van de zone die wacht op een muurklik
function wallNear(q){ const R0=DATA.parts[cur], k=kpx(), tol=30*k; let best=null;
  const test=(w, pq, sc, c)=>{ if (!w || !w.segs || !w.segs.length) return; const s=nearestSeg(w, pq[0], pq[1], tol/sc); if (!s) return; const N=nmap(w), A=N.get(s.a), B=N.get(s.b), d=distSeg(pq, A, B)*sc;
    if (!best || d<best.d){ const mp=v=>c ? mapPt(c,[v.x,v.y]) : [v.x,v.y]; best={d, A:mp(A), B:mp(B)}; } };
  test(R0.walls, q, 1, null);
  for (const c of (R0.compose||[])){ const sp=DATA.parts.find(z=>z.id===c.id); if (sp) test(sp.walls, unmapPt(c, q), c.s, c); }
  return best; }
function startZAlign(a){ zAlign=a.id; cv.classList.add('draw'); $('#hint').innerHTML=`<span>Klik op de <b>muur</b> waar de zone langs moet liggen; de zone draait mee.</span><span><kbd>Esc</kbd> stoppen</span>`; syncChips(); }
function stopZAlign(){ zAlign=null; cv.classList.remove('draw'); const g=cv.querySelector('#ZA'); if (g) g.innerHTML=''; updateHint(); }
function zAlignClick(ev){ const q=toMapF(ev), w=wallNear(q), [,a]=findEl(zAlign);
  if (!a){ stopZAlign(); return; }
  if (!w){ flashWarn('Daar ligt geen muur. Klik precies op een muur, of druk Esc.'); return; }
  const base=Math.atan2(w.B[1]-w.A[1], w.B[0]-w.A[0])*180/Math.PI, cur0=a.rot||0;
  let bestR=0, bd=1e9; for (let i=0;i<4;i++){ const r=((base+i*90)%360+360)%360, d=Math.abs(((r-cur0+540)%360)-180); if (d<bd){ bd=d; bestR=r; } }
  pushUndo(); setZoneRot(a, bestR); stopZAlign(); sel=[a.id]; render(); flash(`Zone uitgelijnd op de muur (${r1(a.rot||0).toString().replace('.',',')}°).`); }
function zAlignHover(ev){ const g=cv.querySelector('#ZA'); if (!g) return; const w=wallNear(toMapF(ev)), k=kpx();
  g.innerHTML = w ? `<line x1="${r1(w.A[0])}" y1="${r1(w.A[1])}" x2="${r1(w.B[0])}" y2="${r1(w.B[1])}" stroke="#1e66f5" stroke-width="${r1(6*k)}" stroke-linecap="round" opacity=".75"/>` : ''; }
function syncZoneRot(a){ const v=r1(a.rot||0), r=$('#pZoneR'), n=$('#pZoneRn'); if (r && document.activeElement!==r) r.value=v; if (n && document.activeElement!==n) n.value=v; }
// punt q draaien om het midden van zone a (a.rot graden, met de klok mee)
function zRot(a, q, inv){ const t=(inv?-1:1)*(a.rot||0)*Math.PI/180, cx=a.x+a.w/2, cy=a.y+a.h/2, dx=q[0]-cx, dy=q[1]-cy; return [cx+dx*Math.cos(t)-dy*Math.sin(t), cy+dx*Math.sin(t)+dy*Math.cos(t)]; }
function setZoneRot(a, deg){ a.rot = Math.round((((deg%360)+360)%360)*10)/10; if (!a.rot) delete a.rot; }
function zoneSwatch(z){ const Z=ZONES[z]||ZONES.overig; return `<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2" fill="${Z.c}" fill-opacity=".25" stroke="${Z.c}" stroke-width="2.4"${z==='verboden'?' stroke-dasharray="4 2"':''}/></svg>`; }
// brandcompartimentgrens (brandweerversie): rode streep-stippellijn
const CCOL = '#C8102E';
function compSVG(lines, ed, mul){ let h=''; const k=ed ? kpx() : 0, sw=Math.max(9*mul, ed ? 3.2*k : 0);
  for (const r of lines){ if (r.pts.length<2) continue; const pts=r.pts.map(q=>q.join(',')).join(' '), isSel=ed && sel.includes(r.id);
    h += `<g data-id="${r.id}">${isSel?`<polyline points="${pts}" fill="none" stroke="#1e66f5" stroke-width="${r1(sw+12*Math.max(k,mul))}" stroke-linejoin="round" opacity=".35"/>`:''}<polyline points="${pts}" fill="none" stroke="#fff" stroke-width="${r1(sw*1.8)}" stroke-linejoin="round" opacity=".85"/><polyline points="${pts}" fill="none" stroke="${CCOL}" stroke-width="${r1(sw)}" stroke-linejoin="round" stroke-dasharray="${r1(sw*5)} ${r1(sw*1.6)} ${r1(sw*1.2)} ${r1(sw*1.6)}"/>${ed?`<polyline points="${pts}" fill="none" stroke="transparent" stroke-width="${r1(Math.max(sw*3, 16*k))}"/>`:''}</g>`; }
  return h; }
function compLegendSVG(){ return `<svg viewBox="0 0 46 20" class="wide"><path d="M2 10H44" stroke="#fff" stroke-width="7"/><path d="M2 10H44" stroke="${CCOL}" stroke-width="3.6" stroke-dasharray="14 4 3 4"/></svg>`; }
// opslag (brandweer): nummer per gebouwdeel, in de volgorde van plaatsen; korte tekst onder het symbool
function storeNumbers(syms){ const m=new Map(); let i=0; for (const e of syms) if (STORE.has(e.t)) m.set(e.id, ++i); return m; }
function storeTag(e){ if (!STORE.has(e.t)) return ''; const a=String(e.stof||'').trim(), b=String(e.qty||'').trim(); return a&&b ? `${a} · ${b}` : a||b; }
/* Is de onderlegger echt doorzichtig? (ulAlpha zegt alleen dat het zo bedoeld is.) Een dekkende onderlegger, zoals de JPEG of
   witte PNG uit het inlezen, zou vluchtroutes en Atex-zones afdekken; die komen er dan altijd bovenop. Zolang het beeld nog niet
   bekeken is, geldt: dekkend. Zo staat alles wat voor de veiligheid getekend is altijd op het blad en in de PDF. */
const UL_DOOR = new Map();
let ulT = null;
function ulDoorzichtig(p){
  if (!p.ulAlpha) return false;
  const src = p.underlay || '';
  if (!src) return true;
  if (/^data:image\/jpe?g/i.test(src)) return false;
  const v = UL_DOOR.get(src);
  if (v !== undefined) return v === true;
  UL_DOOR.set(src, 'bezig');
  ulMeet(src).then(d => { UL_DOOR.set(src, d); if (d){ clearTimeout(ulT); ulT = setTimeout(() => { try { renderCanvas(); if (!$('#printView').hidden) renderPrint(); } catch(e){} }, 0); } }, () => UL_DOOR.set(src, false));
  return false;
}
// veel doorzichtige pixels en nauwelijks dekkend wit; een gegumd gat in een dekkende scan telt dus niet als doorzichtig
async function ulMeet(src){
  const im = new Image(); im.src = src; await im.decode();
  const f = Math.min(1, 400 / Math.max(im.naturalWidth, im.naturalHeight, 1)), w = Math.max(1, Math.round(im.naturalWidth*f)), h = Math.max(1, Math.round(im.naturalHeight*f));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', {willReadFrequently: true}); g.drawImage(im, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, n = w*h; let door = 0, wit = 0;
  for (let i = 0; i < d.length; i += 4){ if (d[i+3] < 128) door++; else if (d[i+3] > 200 && d[i] > 225 && d[i+1] > 225 && d[i+2] > 225) wit++; }
  return door > n*0.05 && wit < n*0.2;
}
function partInner(p, th, opt){
  const ed = !!opt.edit, cal = !!opt.cal, R = p.__raw || p;
  const s = SZ()*(p.symScale||1)*(cal?1.2:1)*(opt.symMul||1), rw = RW(p);   // brandweerversie: symbolen iets groter   // cal: brandweerversie (eigen symbolen en teksten, geen vluchtroutes)
  // rustiger beeld tijdens bouwkundig bewerken zonder selectie: vluchtroutes en symbolen iets vager, muren springen eruit
  const dim = ed && !sel.length && !draft && (tool==='select' || tool==='wall' || tool.startsWith('open:') || tool.startsWith('obj:')) ? ' opacity=".6"' : '';
  // doorzichtige onderlegger: vluchtroutes liggen eronder, zodat lijnen van de tekening erover lopen (zoals op het origineel)
  const AB = cal ? R : p, ae = cal ? false : ed;   // wis-, atex- en kadervlakken horen bij de bouwkunde: in de brandweerversie alleen tonen
  const ULA = ulDoorzichtig(p);
  let h = ULA ? (opt.sub ? '' : `<rect x="0" y="0" width="${p.w}" height="${p.h}" fill="#fff"/>`) + areasSVG(AB, ae, 'atex') + (cal ? '' : routesSVG(p, ed, dim)) : '';
  if (!opt.sub) h += `<image class="ul" href="${p.underlay}" x="0" y="0" width="${p.w}" height="${p.h}" preserveAspectRatio="none"${ed && underFaded() ? ' opacity=".38"' : ''}/>`;
  // overzicht: de echte plattegronden van de gebouwdelen (met hun brandweersymbolen), elk op zijn plek en schaal; niet aan te klikken
  if (R.compose && !opt.sub) for (const c of R.compose){ const q=DATA.parts.find(z=>z.id===c.id); if (!q) continue; const prev=WALL_MIN_PRINT; WALL_MIN_PRINT=7/c.s;
    h += `<g transform="translate(${c.x},${c.y}) scale(${c.s})" style="pointer-events:none">${partInner(q, th, {cal:true, sub:true, symMul:(p.symScale||1)/c.s/(q.symScale||1)})}</g>`; WALL_MIN_PRINT=prev; }
  if (ed && showRef) h += `<image href="${p.ref}" x="0" y="0" width="${p.w}" height="${p.h}" opacity="${refOp}" preserveAspectRatio="none" style="pointer-events:none"/>`;
  // vlakken (bij een doorzichtige onderlegger liggen Atex-zones al onder de vluchtroutes, zoals op het origineel)
  h += areasSVG(AB, ae, ULA ? 'wis' : null);
  // machines, stellingen, werkbanken, kasten, tafels, opslag (onder de muren)
  h += objectsSVG(p, th, ed);
  // muren
  h += wallsSVG(p, ed);
  // deuren en ramen
  h += openingsSVG(p, ed);
  if (!ULA && !cal) h += routesSVG(p, ed, dim);
  h += inzetSVG(AB, ae, th);
  const CL = key => R.compose ? calList(R, key) : (R[key]||[]);   // overzicht: eigen items + die van de gebouwdelen
  if (cal && !opt.sub) h += zonesSVG(CL('calAreas'), ed, 1);
  if (cal && !opt.sub) h += compSVG(CL('calLines'), ed, 1);
  // brandweerversie: namen uit de ontruimingsplattegrond grijs erbij (niet te selecteren; losse cijfers zijn locatienummers en blijven weg)
  if (cal && DATA.settings.calBaseLabels!==false) for (const l of R.labels){ if (/^\s*\d+\s*$/.test(l.text)) continue; const fs=l.size/0.72;
    h += `<text transform="translate(${l.x},${l.y}) rotate(${-th})" y="${r1(fs*.36)}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="${l.bold?700:400}" font-size="${r1(fs)}" fill="#6b757e" style="pointer-events:none">${esc(l.text)}</text>`; }
  // teksten
  for (const l of (cal ? (opt.sub ? [] : CL('calLabels')) : p.labels)){
    const fs = l.size/0.72; const isSel = ed && sel.includes(l.id);
    const w = Math.max(fs*0.6*String(l.text).length*(l.bold?1.05:0.95), fs*.8);
    h += `<g data-id="${l.id}" transform="translate(${l.x},${l.y}) rotate(${-th})">`;
    if (l.bg) h += `<rect x="${-w/2-8}" y="${-fs*.55}" width="${w+16}" height="${fs*1.1}" fill="${l.bg}"/>`;
    if (isSel) h += `<rect x="${-w/2-12}" y="${-fs*.62}" width="${w+24}" height="${fs*1.24}" fill="none" stroke="#1e66f5" stroke-width="4" stroke-dasharray="10 6"/>`;
    h += `<text x="0" y="${fs*.36}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="${l.bold?700:400}" font-size="${fs}" fill="#000">${esc(l.text)}</text>`;
    if (ed) h += `<rect x="${-w/2-8}" y="${-fs*.55}" width="${w+16}" height="${fs*1.1}" fill="transparent"/>`;
    h += `</g>`;
  }
  // symbolen
  const syms = cal ? (opt.sub ? [] : CL('calSymbols')) : p.symbols, nrs = cal ? (R.compose ? composeNumbers(R) : storeNumbers(syms)) : null;
  for (const e of syms){
    const isSel = ed && sel.includes(e.id);
    if (cal){ const no=nrs.get(e.id), tag=storeTag(e);
      h += `<g data-id="${e.id}" transform="translate(${e.x},${e.y}) rotate(${-th})"><use href="#ic-${e.t}" x="${-s/2}" y="${-s/2}" width="${s}" height="${s}"/>${isSel?SELRECT(-s/2,-s/2,s,s):''}`
        + (tag ? `<text y="${r1(s/2+s*0.5)}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${r1(s*0.46)}" fill="#111" stroke="#fff" stroke-width="${r1(s*0.12)}" paint-order="stroke">${esc(tag)}</text>` : '')
        + (no ? `<circle cx="${r1(s/2)}" cy="${r1(-s/2)}" r="${r1(s*0.27)}" fill="#111" stroke="#fff" stroke-width="${r1(s*0.05)}"/><text x="${r1(s/2)}" y="${r1(-s/2+s*0.12)}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${r1(s*0.33)}" fill="#fff">${no}</text>` : '') + `</g>`;
      continue; }
    if (e.t==='nooduitgang'){
      h += `<g data-id="${e.id}"${dim} transform="translate(${e.x},${e.y}) rotate(${-th}) scale(${s/100})">${exitInner((e.dir||0)+th)}${isSel?SELRECT(-100,-50,200,100):''}</g>`;
    } else {
      const rot = e.t==='uitgang' ? (e.rot||0) : -th;
      h += `<g data-id="${e.id}"${dim} transform="translate(${e.x},${e.y}) rotate(${rot})"><use href="#ic-${e.t}" x="${-s/2}" y="${-s/2}" width="${s}" height="${s}"/>${isSel?SELRECT(-s/2,-s/2,s,s):''}</g>`;
    }
  }
  // ophanglocaties
  if (!cal) for (const o of p.locations){
    if (!ed && (!opt.loc || opt.loc.id!==o.id)) continue;
    h += ubzhSVG(o, th, ed, ed && sel.includes(o.id));
  }
  return h;
}
function ubzhSVG(o, th, ed, isSel){
  // tweetalig: twee regels, "You are here" eronder (iets kleiner, schuin), zodat het label even breed blijft en alles erin past
  const fs = SZ()*(ed?0.62:0.95), en = !ed && DATA.settings.engels, txt = ed ? o.name : 'U bevindt zich hier';
  const w = fs*0.56*txt.length + fs*1.4, hh = fs*(en ? 2.85 : 1.75);
  const pos = o.lab || 'onder'; const off = SZ()*2.2;
  // positie label t.o.v. punt (in paginarichting)
  let bx, by;
  if (pos==='onder'){ bx=-w/2; by=off; } else if (pos==='boven'){ bx=-w/2; by=-off-hh; } else if (pos==='links'){ bx=-off-w; by=-hh/2; } else { bx=off; by=-hh/2; }
  const cx = bx+w/2, cy = by+hh/2;
  // aanwijzer: driehoek van label naar punt
  const ang = Math.atan2(-cy,-cx), pw = fs*0.55;
  const ex = (pos==='onder'||pos==='boven') ? cx : (pos==='links'? bx+w : bx), ey = (pos==='onder')? by : (pos==='boven'? by+hh : cy);
  const nx = Math.cos(ang+Math.PI/2)*pw, ny = Math.sin(ang+Math.PI/2)*pw;
  return `<g data-id="${o.id}" transform="translate(${o.x},${o.y}) rotate(${-th})">
    <path d="M0 0L${ex+nx} ${ey+ny}L${ex-nx} ${ey-ny}Z" fill="#2B3990"/>
    <rect x="${bx}" y="${by}" width="${w}" height="${hh}" fill="#2B3990" ${isSel?'stroke="#1e66f5" stroke-width="8"':''}/>
    ${en ? `<text x="${cx}" y="${cy-fs*0.2}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fs}" fill="#fff">${esc(txt)}</text><text x="${cx}" y="${cy+fs*0.95}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fs*0.82}" font-style="italic" fill="#fff">You are here</text>` : `<text x="${cx}" y="${cy+fs*0.36}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="${fs}" fill="#fff">${esc(txt)}</text>`}
    ${ed?`<circle r="${SZ()*0.22}" fill="#2B3990" stroke="#fff" stroke-width="4"/>`:''}</g>`;
}
function rotBox(w,h,th){ return (th%180===0) ? [0,0,w,h] : [w/2-h/2, h/2-w/2, h, w]; }

/* ---------------- editor ---------------- */
const cv = $('#cv');
// weergave draaien (0/90/180/270°, met de klok mee): alleen het beeld in de editor, de tekening zelf verandert niet
const vrot = {};
function VR(){ return vrot[P().id]||0; }
// kompas: kijkrichting (graden vanaf noord, met de klok mee) ↔ draaiing van de kaart; noorden = hoek van de noordpijl op de tekening
const KOMPAS = [[0,'Noord','N'],[90,'Oost','O'],[180,'Zuid','Z'],[270,'West','W']];
function rotForFacing(p, B){ return ((Math.round(-(B + (p.north||0))/90)*90)%360+360)%360; }
function facingForRot(p, th){ const B=(((-th - (p.north||0))%360)+360)%360; return KOMPAS[Math.round(B/90)%4]; }
function rotPt(p, x, y, th){ const a=th*Math.PI/180, c=Math.cos(a), s=Math.sin(a), cx=p.w/2, cy=p.h/2; return [cx+(x-cx)*c-(y-cy)*s, cy+(x-cx)*s+(y-cy)*c]; }
function fit(){
  const p=P(), r=cv.getBoundingClientRect(); const pad=60, [bx,by,bw,bh]=rotBox(p.w,p.h,VR());
  const sc = Math.min((r.width||1000)/(bw+pad*2), (r.height||700)/(bh+pad*2));
  const vw=(r.width||1000)/sc, vh=(r.height||700)/sc;
  view[p.id] = {x:bx+bw/2-vw/2, y:by+bh/2-vh/2, w:vw, h:vh};
  applyView();
}
// draai de weergave; het punt in het midden van het scherm blijft in het midden
function setViewRot(th, quiet){ const p=P(); th=((th%360)+360)%360; const old=VR(); if (th===old){ renderCompass(); return; }
  const v=view[p.id]; if (v){ const mo=[v.x+v.w/2, v.y+v.h/2], m=rotPt(p, mo[0], mo[1], -old), n=rotPt(p, m[0], m[1], th); v.x=n[0]-v.w/2; v.y=n[1]-v.h/2; }
  vrot[p.id]=th; applyView(); render(); renderCompass();
  if (!quiet) flash(`Weergave: ${facingForRot(p, th)[1].toLowerCase()} boven. De tekening zelf verandert niet; symbolen en teksten blijven rechtop.`); }
function renderCompass(){ const el=$('#compass'); if (!el) return; const p=P(), f=facingForRot(p, VR());
  el.innerHTML=`<button class="btn" id="cRotL" title="Weergave 90° linksom draaien">⟲</button><button class="cmp" id="cMenu" title="Welke kant is boven? Klik om te kiezen">${northSVG((p.north||0)+VR())}<span>${f[1]} boven</span></button><button class="btn" id="cRotR" title="Weergave 90° rechtsom draaien">⟳</button>
    <div class="cpop" id="cPop" hidden><b>Bovenkant van het scherm</b>${KOMPAS.map(([B,n])=>{ const th=rotForFacing(p,B); return `<button data-vf="${th}" class="${th===VR()?'on':''}">${n}</button>`; }).join('')}<small>Alleen de weergave draait. Per ophanglocatie stel je in welke kant boven komt op de afdruk.</small></div>`;
  $('#cRotL').onclick=()=>setViewRot(VR()-90); $('#cRotR').onclick=()=>setViewRot(VR()+90);
  $('#cMenu').onclick=ev=>{ ev.stopPropagation(); $('#cPop').hidden=!$('#cPop').hidden; };
  el.querySelectorAll('[data-vf]').forEach(b=>b.onclick=()=>{ $('#cPop').hidden=true; setViewRot(+b.dataset.vf); }); }
document.addEventListener('pointerdown', ev=>{ const pp=$('#cPop'); if (pp && !pp.hidden && !ev.target.closest('#compass')) pp.hidden=true; });
function applyView(){ const v=view[P().id]; cv.setAttribute('viewBox',`${v.x} ${v.y} ${v.w} ${v.h}`); wallOnView(); if (typeof NAV!=='undefined') NAV.toonZoom(); }
function mapCTM(){ const g=cv.querySelector('#R'); return (g||cv).getScreenCTM(); }
function toMap(ev){ const pt=cv.createSVGPoint(); pt.x=ev.clientX; pt.y=ev.clientY; const q=pt.matrixTransform(mapCTM().inverse()); return [Math.round(q.x), Math.round(q.y)]; }
function toView(ev){ const pt=cv.createSVGPoint(); pt.x=ev.clientX; pt.y=ev.clientY; const q=pt.matrixTransform(cv.getScreenCTM().inverse()); return [q.x, q.y]; }
function renderCanvas(){
  const p=P(), bk=bkOn(); document.body.classList.toggle('nobk', !bk); cv.classList.toggle('wlock', !wallEdit || !bk);
  const th=VR();
  let h = `<g id="R" transform="rotate(${th} ${p.w/2} ${p.h/2})"><rect x="-5000" y="-5000" width="${p.w+10000}" height="${p.h+10000}" fill="#e9edf0" data-bg="1"/>`;
  h += `<rect x="0" y="0" width="${p.w}" height="${p.h}" fill="#fff" style="filter:drop-shadow(0 4px 14px rgba(0,0,0,.12))"/>`;
  h += `<g id="L">${partInner(p,th,{edit:true, cal:MODE==='cal'})}</g>`;
  h += `<g id="H">${handlesSVG()}</g><g id="ZA" style="pointer-events:none"></g>`;
  h += `<g id="WO">${wallOverlaySVG()}</g>`;
  if (draft && draft.pts.length) {
    const rw=RW(); const pts=draft.pts.concat(draft.hover?[draft.hover]:[]).map(q=>q.join(',')).join(' ');
    const dc = MODE==='cal' ? CCOL : CG;
    if (MODE!=='cal') h += `<polyline points="${pts}" fill="none" stroke="#7fcf98" stroke-width="${rw}" stroke-linejoin="round" opacity=".8"/>`;
    h += `<polyline points="${pts}" fill="none" stroke="${dc}" stroke-width="${MODE==='cal'?9:4}" stroke-dasharray="${MODE==='cal'?'45 14 10 14':'12 8'}"/>`;
    for (const q of draft.pts) h += `<circle cx="${q[0]}" cy="${q[1]}" r="9" fill="#fff" stroke="${dc}" stroke-width="4"/>`;
  }
  if (rectDraft) h += `<rect x="${Math.min(rectDraft.x0,rectDraft.x1)}" y="${Math.min(rectDraft.y0,rectDraft.y1)}" width="${Math.abs(rectDraft.x1-rectDraft.x0)}" height="${Math.abs(rectDraft.y1-rectDraft.y0)}" fill="${rectDraft.t==='wis'?'#fff':rectDraft.t==='zone'?ZONES[rectDraft.z].c:'url(#atexPat)'}"${rectDraft.t==='zone'?' fill-opacity=".25"':''} stroke="#1e66f5" stroke-width="4" stroke-dasharray="12 8"/>`;
  h += `</g>`; cv.innerHTML = h;
  placeWallToolbar();
}
function handlesSVG(){
  if (sel.length!==1) return '';
  const p=P(), id=sel[0]; let h='';
  const r = p.routes.find(x=>x.id===id);
  if (r) r.pts.forEach((q,i)=>{ h += `<circle data-h="v" data-i="${i}" cx="${q[0]}" cy="${q[1]}" r="13" fill="#fff" stroke="#1e66f5" stroke-width="5" style="cursor:move"/>`; });
  const a = p.areas.find(x=>x.id===id);
  if (a && a.t==='zone'){ const k=kpx(), c=[a.x+a.w/2, a.y+a.h/2], R_=q=>zRot(a, q), br=R_([a.x+a.w, a.y+a.h]), tc=R_([c[0], a.y]), rh=R_([c[0], a.y-26*k]);
    h += `<line x1="${r1(tc[0])}" y1="${r1(tc[1])}" x2="${r1(rh[0])}" y2="${r1(rh[1])}" stroke="#1e66f5" stroke-width="${r1(2*k)}"/>`
      + `<rect data-h="zrs" x="${r1(br[0]-7*k)}" y="${r1(br[1]-7*k)}" width="${r1(14*k)}" height="${r1(14*k)}" fill="#fff" stroke="#1e66f5" stroke-width="${r1(2.5*k)}" transform="rotate(${r1(a.rot||0)} ${r1(br[0])} ${r1(br[1])})" style="cursor:nwse-resize"/>`
      + `<circle data-h="zrot" cx="${r1(rh[0])}" cy="${r1(rh[1])}" r="${r1(7*k)}" fill="#fff" stroke="#1e66f5" stroke-width="${r1(2.5*k)}" style="cursor:grab"><title>Sleep om te draaien (Shift = per 15°)</title></circle>`; }
  else if (a) h += `<rect data-h="rs" x="${a.x+a.w-14}" y="${a.y+a.h-14}" width="28" height="28" fill="#fff" stroke="#1e66f5" stroke-width="5" style="cursor:nwse-resize"/>`;
  return h;
}
function findEl(id){ const p=P(); for (const k of ['symbols','routes','areas','labels','locations']){ const e=p[k].find(x=>x.id===id); if(e) return [k,e]; }
  if (p.walls){ let e=p.walls.segs.find(x=>x.id===id); if(e) return ['segs',e]; e=p.walls.nodes.find(x=>x.id===id); if(e) return ['nodes',e]; }
  if (Array.isArray(p.openings)){ const e=p.openings.find(x=>x.id===id); if(e) return ['openings',e]; }
  if (Array.isArray(p.objects)){ const e=p.objects.find(x=>x.id===id); if(e) return ['objects',e]; }
  return [null,null]; }

/* ---------------- interactie ---------------- */
let drag = null, rectDraft = null, spaceDown = false, textUndo = null;
let altPick = null;   // Alt+klik: het onderdeel eronder kiezen
cv.addEventListener('pointerdown', ev => {
  if (ev.button===2) return;
  altPick = (tool==='select' && ev.altKey && ev.button===0) ? {cx:ev.clientX, cy:ev.clientY, prev:sel.slice(), moved:false} : null;
  cv.setPointerCapture(ev.pointerId);
  if (VIEWMODE){ altPick=null; drag={k:'pan', sx:ev.clientX, sy:ev.clientY, v:{...view[P().id]}}; cv.classList.add('pan'); return; }
  const m = toMap(ev);
  if (ev.button===1 || spaceDown || tool==='hand'){ drag={k:'pan', sx:ev.clientX, sy:ev.clientY, v:{...view[P().id]}}; cv.classList.add('pan'); return; }
  if (zAlign){ zAlignClick(ev); return; }
  if (tool==='wall'){ wallToolDown(ev); return; }
  if (tool.startsWith('open:')){ placeOpening(tool.slice(5), toMapF(ev)); return; }
  if (tool.startsWith('obj:')){ placeObj(tool.slice(4), toMapF(ev), ev.altKey); return; }
  if (tool.startsWith('place:')){ pushUndo(); const t=tool.slice(6); const e={id:uid('s'),t,x:m[0],y:m[1]}; if(t==='nooduitgang') e.dir=0; P().symbols.push(e); sel=[e.id]; render(); return; }
  if (tool==='route'){
    if(!draft) draft={pts:[]};
    let q=m; if(ev.shiftKey && draft.pts.length) q=snap(draft.pts[draft.pts.length-1],m);
    const last=draft.pts[draft.pts.length-1], now=performance.now();
    // dubbelklik zelf herkennen (het SVG wordt tussen de klikken opnieuw opgebouwd)
    if (last && now-(draft.t||0)<450 && Math.hypot(ev.clientX-draft.cx, ev.clientY-draft.cy)<8){ finishRoute(); return; }
    draft.t=now; draft.cx=ev.clientX; draft.cy=ev.clientY;
    draft.pts.push(q); renderCanvas(); updateHint(); return; }
  if (tool==='atex' || tool==='wis' || tool==='inzet' || tool==='gum'){ rectDraft={t:tool,x0:m[0],y0:m[1],x1:m[0],y1:m[1]}; drag={k:'rect'}; return; }
  if (tool.startsWith('zone:')){ rectDraft={t:'zone',z:tool.slice(5),x0:m[0],y0:m[1],x1:m[0],y1:m[1]}; drag={k:'rect'}; return; }
  if (tool==='text'){ pushUndo(); const l={id:uid('l'),text:'Tekst',x:m[0],y:m[1],size:Math.round(SZ()*0.75),bold:true}; P().labels.push(l); textUndo=l.id; /* eerste keer typen hoort bij dezelfde stap */ sel=[l.id]; setTool('select'); render(); setTimeout(()=>{const i=$('#pText'); if(i){i.focus(); i.select();}},30); return; }
  if (tool==='loc'){ pushUndo(); const o={id:uid('o'),name:`${P().name} – locatie ${P().locations.length+1}`,x:m[0],y:m[1],rot:0,lab:'onder'}; P().locations.push(o); sel=[o.id]; setTool('select'); render(); return; }
  // selecteren
  const hEl = ev.target.closest('[data-h]');
  if (hEl){ const [k,e]=findEl(sel[0]); drag={k:hEl.dataset.h, i:+hEl.dataset.i, e, start:m, moved:false}; return; }
  if (objGripDown(ev)) return;
  // tekstlabel of ophanglocatie-label óp een muur: binnen de getekende muur wint de muur (Alt+klik kiest het label)
  if (!ev.altKey && ev.target.tagName!=='circle'){ const g0=ev.target.closest('[data-id]'), k0=g0 && findEl(g0.dataset.id)[0];
    if ((k0==='locations' || k0==='labels') && P().walls){ const q=toMapF(ev), w=P().walls, s=nearestSeg(w,q[0],q[1],60*kpx()), N=nmap(w);
      if (s && distSeg(q, N.get(s.a), N.get(s.b)) <= tEff(s.t)/2){ const el=cv.querySelector(`[data-wall="${s.id}"]`);
        if (el && wallSelectDown({target:el, clientX:ev.clientX, clientY:ev.clientY, shiftKey:ev.shiftKey, altKey:false})) return; } } }
  { const ou=bkOn() && objUnder(ev); if (ou && objSelectDown(ev, ou.id)) return; }   // object onder een muur-grijpzone: buiten de getekende muur wint het object
  if (wallSelectDown(ev)) return;
  if (objSelectDown(ev)) return;
  let g = ev.target.closest('[data-id]');
  if (g && !bkOn() && !['symbols','labels','routes','areas'].includes(findEl(g.dataset.id)[0])) g=null;   // brandweerversie: vlakken en kaders horen bij de bouwkunde
  if (g){
    const id=g.dataset.id;
    if (ev.shiftKey){ sel = sel.includes(id) ? sel.filter(x=>x!==id) : sel.concat(id); render(); return; }
    if (!sel.includes(id)) sel=[id];
    drag={k:'move', start:m, last:m, moved:false};
    render(); return;
  }
  let onWall=false; if (!wallEdit && bkOn() && tool==='select' && P().walls){ const q=toMapF(ev), w=P().walls, s0=nearestSeg(w,q[0],q[1],40*kpx()), N=nmap(w); onWall=!!(s0 && distSeg(q, N.get(s0.a), N.get(s0.b)) <= tEff(s0.t)/2+3*kpx()); }
  // slepen op een lege plek = selectiekader, zoals in Figma en tldraw (ook met een vinger op een tablet); met Shift komt het bij de selectie.
  // Schuiven: gereedschap Schuiven (H), spatie, middelste muisknop of twee vingers.
  if (tool==='select'){ const q=toMapF(ev); if (!ev.shiftKey && sel.length){ sel=[]; render(); }
    drag={k:'box', x0:q[0], y0:q[1], x1:q[0], y1:q[1], base:ev.shiftKey ? sel.slice() : [], onWall, sx:ev.clientX, sy:ev.clientY}; return; }
  sel=[]; render();
  drag={k:'pan', sx:ev.clientX, sy:ev.clientY, v:{...view[P().id]}, onWall}; cv.classList.add('pan');
});
cv.addEventListener('pointermove', ev => {
  if (altPick && Math.hypot(ev.clientX-altPick.cx, ev.clientY-altPick.cy)>4) altPick.moved=true;
  if (draft && tool==='route'){ let m=toMap(ev); if(ev.shiftKey && draft.pts.length) m=snap(draft.pts[draft.pts.length-1],m); draft.hover=m; renderCanvas(); }
  if (tool==='wall' && (!drag || drag.k==='wdraw')) wallToolMove(ev);
  if (zAlign && !drag){ zAlignHover(ev); return; }
  if (tool==='select' && !drag) selHover(ev);
  if (tool.startsWith('obj:') && !drag){ objGhost=ghostObj(tool.slice(4), toMapF(ev), ev.altKey); renderWallOverlay(); }
  if (tool.startsWith('open:') && !drag){ openGhost=ghostFor(tool.slice(5), toMapF(ev)); renderWallOverlay(); }
  if (!drag) return;
  if (drag.k==='pan'){ const v=view[P().id], r=cv.getBoundingClientRect(), sc=drag.v.w/r.width; v.x=drag.v.x-(ev.clientX-drag.sx)*sc; v.y=drag.v.y-(ev.clientY-drag.sy)*sc; applyView(); return; }
  if (WALL_DRAGS.includes(drag.k)){ wallDragMove(ev); return; }
  if (OBJ_DRAGS.includes(drag.k)){ objDragMove(ev); return; }
  if (drag.k==='box'){ const q=toMapF(ev); drag.x1=q[0]; drag.y1=q[1]; renderWallOverlay(); return; }
  const m = toMap(ev);
  if (drag.k==='rect'){ rectDraft.x1=m[0]; rectDraft.y1=m[1]; renderCanvas(); return; }
  if (!drag.moved){ if (Math.hypot(m[0]-drag.start[0], m[1]-drag.start[1]) < 3) return; pushUndo(); drag.moved=true; }
  if (drag.k==='move'){
    const dx=m[0]-drag.last[0], dy=m[1]-drag.last[1]; drag.last=m;
    moveWallSel(dx,dy);
    for (const id of sel){ const [k,e]=findEl(id); if(!e || k==='segs' || k==='nodes' || k==='openings') continue;
      if (k==='routes') e.pts=e.pts.map(q=>[q[0]+dx,q[1]+dy]); else { e.x+=dx; e.y+=dy; } }
    renderCanvas(); return;
  }
  if (drag.k==='v'){ let q=m; if(ev.shiftKey){ const nb=drag.e.pts[drag.i-1]||drag.e.pts[drag.i+1]; if(nb) q=snap(nb,m);} drag.e.pts[drag.i]=q; renderCanvas(); return; }
  if (drag.k==='zrot'){ const a=drag.e, c=[a.x+a.w/2, a.y+a.h/2], q=toMapF(ev); let d=Math.atan2(q[1]-c[1], q[0]-c[0])*180/Math.PI+90;
    if (ev.shiftKey) d=Math.round(d/15)*15; else { const n=Math.round(d/90)*90; if (Math.abs(d-n)<3) d=n; }   // haakt licht in op recht
    setZoneRot(a, d); renderCanvas(); syncZoneRot(a); return; }
  if (drag.k==='zrs'){ const a=drag.e, q=toMapF(ev); if (!drag.tl) drag.tl=zRot(a, [a.x, a.y]);   // linksboven (in de draaiing) blijft staan
    const t=(a.rot||0)*Math.PI/180, dx=q[0]-drag.tl[0], dy=q[1]-drag.tl[1], lx=dx*Math.cos(t)+dy*Math.sin(t), ly=-dx*Math.sin(t)+dy*Math.cos(t);
    const w=Math.max(20,lx), hh=Math.max(20,ly), cx=drag.tl[0]+(w/2)*Math.cos(t)-(hh/2)*Math.sin(t), cy=drag.tl[1]+(w/2)*Math.sin(t)+(hh/2)*Math.cos(t);
    a.w=r1(w); a.h=r1(hh); a.x=r1(cx-w/2); a.y=r1(cy-hh/2); renderCanvas(); return; }
  if (drag.k==='rs'){ drag.e.w=Math.max(20,m[0]-drag.e.x); drag.e.h=Math.max(20,m[1]-drag.e.y); renderCanvas(); return; }
});
cv.addEventListener('pointerup', ev => {
  cv.classList.remove('pan');
  if (drag && WALL_DRAGS.includes(drag.k)){ const d=drag; drag=null; wallDragUp(ev, d); return; }
  if (drag && OBJ_DRAGS.includes(drag.k)){ const d=drag; drag=null; objDragUp(ev, d); return; }
  if (drag && drag.k==='box'){ const d=drag; drag=null; boxSelect(d);
    if (d.onWall && Math.hypot(ev.clientX-d.sx, ev.clientY-d.sy)<4) flashWarn('De muren staan op slot. Zet links "Muren en deuren bewerken" aan om ze te verschuiven.');
    else if (typeof NAV!=='undefined') NAV.naKader(d, ev); return; }
  if (drag && drag.k==='rect' && rectDraft){
    const x=Math.min(rectDraft.x0,rectDraft.x1), y=Math.min(rectDraft.y0,rectDraft.y1), w=Math.abs(rectDraft.x1-rectDraft.x0), h=Math.abs(rectDraft.y1-rectDraft.y0);
    if (rectDraft.t==='gum'){ if (w>3 && h>3) gumRect(x,y,w,h); else flashWarn('Sleep een rechthoek over het stukje dat weg moet.'); }
    else if (w>10 && h>10){ pushUndo(); const a={id:uid('a'),t:rectDraft.t,x,y,w,h}; if (a.t==='inzet'){ a.title='1e verdieping'; a.sub=''; } if (a.t==='zone'){ a.z=rectDraft.z; setTool('select'); } P().areas.push(a); sel=[a.id]; if (a.t==='inzet') setTool('select'); }
    rectDraft=null; render();
  } else if (drag && drag.moved) render();
  else if (drag && drag.k==='pan' && drag.onWall && Math.hypot(ev.clientX-drag.sx, ev.clientY-drag.sy)<4) flashWarn('De muren staan op slot. Zet links "Muren en deuren bewerken" aan om ze te verschuiven.');
  drag=null;
});
cv.addEventListener('pointerup', ()=>{ const ap=altPick; altPick=null; if (ap && !ap.moved) cyclePick(ap); });
function itemsAt(cx, cy){ const ids=[];
  for (const el of document.elementsFromPoint(cx, cy)){ if (!cv.contains(el) || el.closest('#WO')) continue; const t=el.closest('[data-id],[data-wall],[data-node],[data-open],[data-obj]'); if (!t) continue;
    const id=t.dataset.id||t.dataset.wall||t.dataset.node||t.dataset.open||t.dataset.obj, k=id && findEl(id)[0]; if (id && !ids.includes(id) && k && (bkOn() || k==='symbols' || k==='labels' || k==='routes' || k==='areas')) ids.push(id); }
  return ids; }
function cyclePick(ap){ const ids=itemsAt(ap.cx, ap.cy); if (ids.length<2) return;
  const i=ids.indexOf(ap.prev.length===1 ? ap.prev[0] : null), pick = i<0 ? ids[1] : ids[(i+1)%ids.length];
  drag=null; wfx=null; sel=[pick]; render(); flash(`Onderdeel eronder gekozen (${ids.indexOf(pick)+1} van ${ids.length}). Nog een keer Alt+klik = het volgende.`); }
cv.addEventListener('dblclick', ev => {
  if (VIEWMODE) return;
  if (tool==='route' && draft){ finishRoute(); return; }
  if (tool==='wall'){ if (wdraft) finishWall(); return; }
  const hEl = ev.target.closest('[data-h="v"]');
  if (hEl){ const [k,e]=findEl(sel[0]); if (e && e.pts.length>2){ pushUndo(); e.pts.splice(+hEl.dataset.i,1); render(); } }
});
// wiel, knijpen, zoomen en het zoompercentage: js/navigatie.js (zoomBy staat daar ook)
function snap(a,b){ const dx=b[0]-a[0], dy=b[1]-a[1]; const L=Math.hypot(dx,dy); const ang=Math.round(Math.atan2(dy,dx)/(Math.PI/4))*(Math.PI/4); return [Math.round(a[0]+Math.cos(ang)*L), Math.round(a[1]+Math.sin(ang)*L)]; }
function finishRoute(){
  if (draft && draft.pts.length>=2){
    // dubbelklik voegt 2x hetzelfde punt toe: opruimen
    const pts = draft.pts.filter((q,i,a)=>i===0 || Math.hypot(q[0]-a[i-1][0], q[1]-a[i-1][1])>6);
    if (pts.length>=2){ pushUndo(); const r={id:uid('r'),pts}; P().routes.push(r); sel=[r.id]; }
  }
  draft=null; render();
}
// slepen vanuit palet
cv.addEventListener('dragover', ev => { ev.preventDefault(); ev.dataTransfer.dropEffect='copy'; if (dragOpenType){ openGhost=ghostFor(dragOpenType, toMapF(ev)); renderWallOverlay(); } if (dragObjType){ objGhost=ghostObj(dragObjType, toMapF(ev), ev.altKey); renderWallOverlay(); } });
cv.addEventListener('dragleave', ev => { if (dragOpenType && openGhost && !cv.contains(ev.relatedTarget)){ openGhost=null; renderWallOverlay(); } if (dragObjType && objGhost && !cv.contains(ev.relatedTarget)){ objGhost=null; renderWallOverlay(); } });
cv.addEventListener('drop', ev => { ev.preventDefault(); if (VIEWMODE) return; const t=ev.dataTransfer.getData('text/plain'); if (t.startsWith('open:')){ dragOpenType=null; if (!wallEdit) setWallEdit(true, true); placeOpening(t.slice(5), toMapF(ev)); return; } if (t.startsWith('obj:')){ dragObjType=null; placeObj(t.slice(4), toMapF(ev), ev.altKey); return; } if(!ICONS[t]) return; const m=toMap(ev); pushUndo(); const e={id:uid('s'),t,x:m[0],y:m[1]}; if(t==='nooduitgang') e.dir=0; P().symbols.push(e); sel=[e.id]; render(); });

document.addEventListener('keydown', ev => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if ((ev.ctrlKey||ev.metaKey) && ev.key.toLowerCase()==='s'){ ev.preventDefault(); if (!VIEWMODE) save(); return; }
  if (typing) return;
  if ((ev.ctrlKey||ev.metaKey) && !ev.altKey && ev.key.toLowerCase()==='a'){ ev.preventDefault();
    if ($('#home').hidden && $('#printView').hidden && !VIEWMODE && !document.querySelector('dialog[open]')) selectAll(); return; }
  if (!$('#home').hidden) return;
  if (!$('#printView').hidden) { if (ev.key==='Escape') closePrint(); return; }
  if (VIEWMODE) return;
  if ((ev.ctrlKey||ev.metaKey) && ev.key.toLowerCase()==='z'){ ev.preventDefault(); ev.shiftKey?redo():undo(); return; }
  if ((ev.ctrlKey||ev.metaKey) && ev.key.toLowerCase()==='y'){ ev.preventDefault(); redo(); return; }
  if ((ev.ctrlKey||ev.metaKey) && ev.key.toLowerCase()==='d'){ ev.preventDefault(); duplicate(); return; }
  if (ev.key===' ' && !(typeof NAV!=='undefined' && NAV.knopFocus())){ spaceDown=true; ev.preventDefault(); return; }
  if (ev.key==='Alt'){ ev.preventDefault(); }
  if (ev.key==='Escape' && drag && drag.moved && drag.k!=='pan' && undoStack.length){   // slepen afbreken: terug naar hoe het was
    const d=drag; drag=null; restore(undoStack.pop()); wfx=null; openGhost=null; objFx=null; objGhost=null; cv.classList.remove('wdrag'); if (d.k==='move'||d.k==='v'||d.k==='rs') {} updateSaveState(); render(); flash('Slepen afgebroken.'); return; }
  if (ev.key==='Escape' && drag && drag.k==='box'){ drag=null; renderWallOverlay(); return; }
  if (ev.key==='Escape' && drag && drag.k==='rect'){ drag=null; rectDraft=null; render(); return; }
  if (ev.key==='Escape' && zAlign){ stopZAlign(); return; }
  if (ev.key==='Escape'){ if (tool==='wall' && wdraft){ wdraft=null; render(); return; } if(draft){draft=null;} setTool('select'); sel=[]; render(); return; }
  if (ev.key==='Enter' && draft){ finishRoute(); return; }
  if (ev.key==='Enter' && wdraft){ finishWall(); return; }
  if ((ev.key==='Delete'||ev.key==='Backspace') && sel.length){ ev.preventDefault(); delSel(); return; }
  if (ev.key.startsWith('Arrow') && sel.length){ ev.preventDefault(); const d=ev.shiftKey?20:4; const dx={ArrowLeft:-d,ArrowRight:d}[ev.key]||0, dy={ArrowUp:-d,ArrowDown:d}[ev.key]||0;
    const before=snapshot(); moveWallSel(dx,dy); for(const id of sel){const [k,e]=findEl(id); if(k==='openings'){ nudgeOpening(P(),e,dx,dy); continue; } if(k==='segs'||k==='nodes') continue; if(k==='routes') e.pts=e.pts.map(q=>[q[0]+dx,q[1]+dy]); else if(e){e.x+=dx;e.y+=dy;}}
    if (snapshot()!==before){ undoStack.push(before); if (undoStack.length>150) undoStack.shift(); redoStack=[]; markDirty(); }   // geen lege stappen in Ongedaan maken
    render(); return; }
  if (ev.key==='v'||ev.key==='V') setTool('select');
  if ((ev.key==='r'||ev.key==='R') && MODE!=='cal') setTool('route');
  if ((ev.key==='m'||ev.key==='M') && bkOn()) setTool('wall');
});
document.addEventListener('keyup', ev => { if (ev.key===' ') spaceDown=false; });
function delSel(){
  if (!sel.length) return; pushUndo(); const p=P();
  const kinds=sel.map(id=>findEl(id)[0]); const cnt=k=>kinds.filter(x=>x===k).length;
  for (const k of ['symbols','routes','areas','labels','locations']) p[k]=p[k].filter(x=>!sel.includes(x.id));
  if (Array.isArray(p.openings)) p.openings=p.openings.filter(o=>!sel.includes(o.id));
  const xs=Array.isArray(p.objects) ? p.objects.filter(o=>sel.includes(o.id)) : [];
  if (xs.length) p.objects=p.objects.filter(o=>!sel.includes(o.id));
  const msg=deleteWallItems(p, sel); sel=[]; render();
  const nw=cnt('segs'), no=cnt('openings'), nx=cnt('objects'), other=kinds.length-nw-no-nx-cnt('nodes');
  const parts=[]; if (nw) parts.push(nw===1?'muur':`${nw} muren`); if (no) parts.push(no===1?'deur/raam':`${no} deuren/ramen`); if (nx) parts.push(nx===1?objName(xs[0]).toLowerCase():`${nx} machines/inrichting`); if (other) parts.push(other===1?'1 onderdeel':`${other} onderdelen`);
  flash(msg || (parts.length ? `Verwijderd: ${parts.join(', ')}. Ctrl+Z zet het terug.` : 'Verwijderd. Ctrl+Z zet het terug.'));
}
function duplicate(){ if(!sel.length) return; const p=P();
  if (sel.length===1 && findEl(sel[0])[0]==='objects'){ const before=snapshot(), c=dupObject(p, findEl(sel[0])[1]);
    const forced=!!c._forced; delete c._forced;
    undoStack.push(before); if (undoStack.length>150) undoStack.shift(); redoStack=[]; markDirty(); sel=[c.id]; render();
    objFlash(c, forced ? 'Kopie gezet. Er staat een muur of object in de weg: sleep hem naar de goede plek.' : 'Kopie ernaast gezet. Nog een? Ctrl+D (of Dupliceren) zet de volgende ernaast.'); return; }
  const items=sel.map(id=>findEl(id)).filter(([k,e])=>e && k!=='nodes');
  if (!items.length) return;
  pushUndo(); const nw=[];
  // muren: kopie 40 px verschoven, met eigen hoekpunten
  const segs=items.filter(x=>x[0]==='segs').map(x=>x[1]);
  if (segs.length){ const w=p.walls, N=nmap(w), map={};
    for (const s of segs) for (const id of [s.a,s.b]) if (!map[id]){ const n=N.get(id), c={id:uid('n'),x:n.x+40,y:n.y+40}; w.nodes.push(c); map[id]=c.id; }
    for (const s of segs){ const c={id:uid('w'),a:map[s.a],b:map[s.b],t:s.t}; if (s.k) c.k=s.k; w.segs.push(c); nw.push(c.id); } }
  let forced=false; for (const [k,e] of items) if (k==='openings'){ const c=dupOpening(p,e); if (c){ if (c._forced){ forced=true; delete c._forced; } nw.push(c.id); } }
  for(const id of sel){ const [k,e]=findEl(id); if(!e || k==='segs' || k==='nodes' || k==='openings') continue; const c=clone(e); c.id=uid(k[0]); if(k==='routes') c.pts=c.pts.map(q=>[q[0]+40,q[1]+40]); else {c.x+=40;c.y+=40;} if(k==='locations') c.name+=' (kopie)'; if (k==='objects') c.label=nextLabel(c.label); p[k].push(c); nw.push(c.id);} sel=nw; render();
  if (forced) flashWarn('Kopie gezet, maar op deze muur was geen vrije plek: schuif hem zelf naar de goede plek.'); }

/* ---------------- UI: tabs, gereedschap, palet ---------------- */
const TOOL_TIP = {select:'Selecteren (V): klik of sleep een kader', hand:'Schuiven (H): sleep om de kaart te verschuiven. Kan ook met spatie ingedrukt of de middelste muisknop'};
const TOOLS = [
  ['select','Selecteren','<path d="M5 3l14 8-6 2-2 6z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'],
  ['hand','Schuiven','<path d="M8 13V6a1.5 1.5 0 013 0v5m0-1V4.5a1.5 1.5 0 013 0V11m0-1V6.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-.8a6 6 0 01-4.7-2.3L4.2 15.6a1.5 1.5 0 012.3-1.9L8 15.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'],
  ['route','Vluchtroute','<path d="M3 18h7V8h11" fill="none" stroke="#7fcf98" stroke-width="5"/><path d="M15 5l4 3-4 3" fill="none" stroke="currentColor" stroke-width="2"/>'],
  ['loc','Ophang&shy;locatie','<path d="M12 21s-6-6-6-11a6 6 0 0112 0c0 5-6 11-6 11z" fill="#2B3990"/><circle cx="12" cy="10" r="2.3" fill="#fff"/>'],
  ['text','Tekst','<path d="M5 6h14M12 6v13" fill="none" stroke="currentColor" stroke-width="2.4"/>'],
  ['gum','Gum','<path d="M14.5 4.5l5 5-8.5 8.5H6l-2.5-2.5z" fill="#f4b6c2" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9.5 9.5l5 5M11 18h9" stroke="currentColor" stroke-width="1.8"/>'],
  ['wis','Wisvlak','<rect x="4" y="6" width="16" height="12" fill="#fff" stroke="currentColor" stroke-width="2" stroke-dasharray="3 2"/>'],
  ['inzet','Kader / verdieping','<rect x="3" y="7" width="18" height="13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2"/><rect x="3" y="3" width="11" height="4" fill="currentColor"/>'],
  ['atex','Atex-zone','<rect x="4" y="5" width="16" height="14" fill="#F4E4FC" stroke="#C77DEB" stroke-width="2"/><path d="M4 5l16 14M20 5L4 19" stroke="#C77DEB" stroke-width="1.5"/>'],
];
// Bouwkundig (zoals het Build-paneel van Floorplanner); andere onderdelen voegen hier deuren/ramen/machines toe
const TOOLS_BUILD = [
  ['wall','Muur','<path d="M4 20V5h15" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="miter"/><circle cx="4" cy="20" r="2.2" fill="#1e66f5"/><circle cx="19" cy="5" r="2.2" fill="#1e66f5"/>'],
];
function renderTabs(){
  $('#tabs').innerHTML = (MODE==='cal' ? calParts() : DATA.parts.filter(partVisible)).map(p=>{ const i=DATA.parts.indexOf(p); return `<button class="tab ${i===cur?'on':''}${p.calOnly?' terr':''}" data-i="${i}">${esc(p.name)}${p.checked && MODE!=='cal'?'<span class="chk" title="Gecontroleerd">✓</span>':''}</button>`; }).join('') + (MODE==='cal' ? '' : `<button class="tab plus" id="tabPlus" title="Nog een gebouwdeel of verdieping inlezen">+ Gebouwdeel</button>`);
  { const t=$('#tabPlus'); if (t) t.onclick=()=>Bewaren.gebouwdeelToevoegen(); }
  $('#tabs').querySelectorAll('.tab').forEach(b=>b.onclick=()=>{ if (wdraft && wdraft.pts.length>=2) finishWall(true); cur=+b.dataset.i; sel=[]; draft=null; wdraft=null; whover=null; openGhost=null; objGhost=null; xhov=null; if (!bkOn() && (BK_TOOLS.includes(tool) || tool==='wall' || tool.startsWith('open:') || tool.startsWith('obj:'))) tool='select'; renderTools(); renderTabs(); if(!view[P().id]) fit(); else applyView(); render(); renderCompass(); renderLib(); });
}
function renderTools(){
  const btn = ([k,n,ic])=>`<button class="tool ${tool===k && !(k==='wall' && wallK)?'on':''}" data-t="${k}"${TOOL_TIP[k]?` title="${TOOL_TIP[k]}"`:''}><svg viewBox="0 0 24 24">${ic}</svg>${n}</button>`;
  $('#tools').innerHTML = TOOLS.filter(t=>MODE!=='cal' || (t[0]!=='loc' && (bkOn() || !BK_TOOLS.includes(t[0])))).map(t=>MODE==='cal' && t[0]==='route' ? ['route','Compartiment&shy;grens',`<path d="M3 18h7V7h11" fill="none" stroke="${CCOL}" stroke-width="2.6" stroke-dasharray="6 2 1.5 2"/>`] : t).map(btn).join('');
  $('#tools2').innerHTML = TOOLS_BUILD.map(btn).join('')+`<button class="tool ${tool==='wall' && wallK==='scheiding'?'on':''}" data-tsch="scheiding" title="Scheidingswand tekenen (gaas- of systeemwand in de fabriek)"><svg viewBox="0 0 24 24"><path d="M4 20V5h15" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="3.2 2.2"/><circle cx="4" cy="20" r="2.2" fill="#1e66f5"/><circle cx="19" cy="5" r="2.2" fill="#1e66f5"/></svg>Scheidingswand</button><button class="tool ${tool==='wall' && wallK==='doek'?'on':''}" data-tsch="doek" title="Scheidingsdoek tekenen (zwaar doek of gordijn, bijv. rond een ATEX-zone)"><svg viewBox="0 0 24 24"><path d="M3 12q2.25 -5 4.5 0t4.5 0t4.5 0t4.5 0" fill="none" stroke="#6a2c91" stroke-width="2.2"/><circle cx="3" cy="12" r="2" fill="#1e66f5"/><circle cx="21" cy="12" r="2" fill="#1e66f5"/></svg>Doek</button><button class="tool ${tool==='wall' && wallK && wallK!=='scheiding' && wallK!=='doek'?'on':''}" data-tsch="lijn" title="Lijn, stippellijn, hekwerk of leuning tekenen (kies de soort hieronder)"><svg viewBox="0 0 24 24"><path d="M3 19L21 5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M3 12h7" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.4 2"/><circle cx="3" cy="19" r="2" fill="#1e66f5"/><circle cx="21" cy="5" r="2" fill="#1e66f5"/></svg>Lijn</button>`;
  document.querySelectorAll('#tools .tool, #tools2 .tool[data-t]').forEach(b=>b.onclick=()=>{ if (b.dataset.t==='wall' && wallK){ wallK=''; wallKind='binnen'; if (tool==='wall'){ renderTools(); return; } } setTool(tool===b.dataset.t && b.dataset.t!=='select' ? 'select' : b.dataset.t); });
  document.querySelectorAll('#tools2 [data-tsch]').forEach(ts=>ts.onclick=()=>{ const want=ts.dataset.tsch, solo=['scheiding','doek'], isOn = tool==='wall' && (solo.includes(want) ? wallK===want : wallK && !solo.includes(wallK));
    if (isOn){ setTool('select'); return; } wallK = solo.includes(want) ? want : (wallK && !solo.includes(wallK) ? wallK : 'lijn'); if (tool==='wall'){ renderTools(); renderWallOverlay(); } else setTool('wall'); });
  renderBuildOpts(); renderOpenCat(); renderObjCat(); renderQuick();
}
function palGroups(){ return MODE==='cal' ? CAL_PAL : GROUPS.map(g=>[g, ORDER.filter(k=>ICONS[k].g===g)]); }
function renderPalette(){
  const q = $('#q').value.trim().toLowerCase();
  let h='';
  for (const [g, gk] of palGroups()){
    const ks = gk.filter(k=>!q || ICONS[k].n.toLowerCase().includes(q) || k.includes(q));
    if (!ks.length) continue;
    h += `<div class="pgroup"><h4>${g}</h4><div class="pal">` + ks.map(k=>`<button class="pi ${ICONS[k].wide?'wide':''} ${tool==='place:'+k?'on':''}" draggable="true" data-k="${k}" title="${esc(ICONS[k].n)}">${iconSVG(k)}<span>${esc(ICONS[k].n)}</span></button>`).join('') + `</div></div>`;
  }
  if (MODE==='cal'){ const zs=ZONE_ORDER.filter(z=>!q || ZONES[z].n.toLowerCase().includes(q) || 'zone'.includes(q));
    if (zs.length) h = `<div class="pgroup"><h4>Zones <span class="muted" style="font-weight:400;text-transform:none;letter-spacing:0">· sleep een rechthoek</span></h4><div class="pal">` + zs.map(z=>`<button class="pi zb ${tool==='zone:'+z?'on':''}" data-zone="${z}" title="Zone tekenen: ${esc(ZONES[z].n)}">${zoneSwatch(z)}<span>${esc(ZONES[z].n)}</span></button>`).join('') + `</div></div>` + h; }
  $('#palette').innerHTML = h || '<p class="muted">Geen symbool gevonden.</p>';
  $('#palette').querySelectorAll('[data-zone]').forEach(b=>b.onclick=()=>setTool(tool==='zone:'+b.dataset.zone ? 'select' : 'zone:'+b.dataset.zone));
  $('#palette').querySelectorAll('.pi[data-k]').forEach(b=>{
    b.onclick=()=>setTool(tool==='place:'+b.dataset.k ? 'select' : 'place:'+b.dataset.k);
    b.ondragstart=ev=>{ ev.dataTransfer.setData('text/plain', b.dataset.k); ev.dataTransfer.effectAllowed='copy'; };
  });
}
function setTool(t){
  if ((t==='wall' || t.startsWith('open:')) && !wallEdit) setWallEdit(true, true);
  if (tool==='wall' && t!=='wall' && wdraft && wdraft.pts.length>=2) finishWall(true);   // half getekende muur niet weggooien
  if (t!=='route') draft=null;
  if (!t.startsWith('open:')) openGhost=null;
  if (!t.startsWith('obj:')) objGhost=null;
  if (t!=='wall'){ wdraft=null; whover=null; } else if (tool!=='wall') sel=[];
  if (t==='wall' || t.startsWith('open:') || t.startsWith('obj:')){ const b=$('#buildSec'); if (b && !b.open) b.open=true; }
  tool=t; if (typeof NAV!=='undefined') setTimeout(NAV.balk, 0); cv.classList.toggle('hand', t==='hand'); cv.classList.toggle('place', t.startsWith('place:') || t.startsWith('open:') || t.startsWith('obj:')); cv.classList.toggle('draw', ['route','atex','wis','inzet','text','loc','wall'].includes(t) || t.startsWith('zone:'));
  renderTools(); renderPalette(); updateHint(); renderCanvas(); renderProps(); renderChips();
}
function updateHint(){
  let h='';
  if (tool.startsWith('place:')) h=`<span>Klik op de kaart om een <b>${esc(ICONS[tool.slice(6)].n)}</b> te plaatsen. Blijft actief voor meer.</span><span><kbd>Esc</kbd> stoppen</span>`;
  else if (tool==='route' && MODE==='cal') h = draft&&draft.pts.length ? `<span>Klik het volgende punt langs de brandwerende scheiding. <b>Dubbelklik</b> of <kbd>Enter</kbd> = klaar.</span><span><kbd>Shift</kbd> rechte lijn · <kbd>Esc</kbd> annuleren</span>` : `<span>Klik het <b>beginpunt</b> van de compartimentgrens (brandwerende scheiding), daarna punt voor punt.</span>`;
  else if (tool==='route') h = draft&&draft.pts.length ? `<span>Klik het volgende punt in de looprichting. <b>Dubbelklik</b> of <kbd>Enter</kbd> = klaar.</span><span><kbd>Shift</kbd> rechte lijn · <kbd>Esc</kbd> annuleren</span>` : `<span>Klik het <b>beginpunt</b> van de vluchtroute (binnen), daarna punt voor punt richting uitgang.</span>`;
  else if (tool.startsWith('zone:')) h=`<span>Sleep een rechthoek voor de zone <b>${esc((ZONES[tool.slice(5)]||ZONES.overig).n)}</b>. Daarna kun je rechts de soort en een naam aanpassen.</span><span><kbd>Esc</kbd> stoppen</span>`;
  else if (tool==='atex') h=`<span>Sleep een rechthoek voor de <b>Atex-zone</b>.</span>`;
  else if (tool==='gum') h=`<span>Sleep een rechthoek over een stukje van een <b>tekening</b> (deur, trap, machine) om alleen dát stukje weg te gummen. De rest van de tekening blijft staan.</span><span><kbd>Ctrl+Z</kbd> = terug</span>`;
  else if (tool==='wis') h=`<span>Sleep een rechthoek om iets op de onderlegger <b>wit af te dekken</b>.</span>`;
  else if (tool==='inzet') h=`<span>Sleep een rechthoek om een <b>kader</b> te maken, bijv. rond een verdieping die naast de begane grond is getekend. De kop vul je daarna rechts in.</span>`;
  else if (tool==='hand') h=`<span><b>Schuiven</b>: sleep om de kaart te verschuiven.</span><span><kbd>V</kbd> of <kbd>Esc</kbd> = terug naar selecteren · <kbd>Ctrl</kbd>+scrollen = zoomen</span>`;
  else if (tool==='text') h=`<span>Klik waar de <b>tekst</b> moet komen.</span>`;
  else if (tool==='loc') h=`<span>Klik op de plek waar de plattegrond <b>komt te hangen</b>.</span>`;
  else if (tool.startsWith('open:')) h = `<span>Klik op een <b>muur</b> om de ${esc(OPEN_T[tool.slice(5)].n.toLowerCase())} te plaatsen; hij klikt vast in de dichtstbijzijnde muur.</span><span>Slepen uit de lijst kan ook · <kbd>Esc</kbd> stoppen</span>`;
  else if (tool==='wall') h = wdraft ? `<span>Klik de volgende hoek. <b>Dubbelklik</b> of <kbd>Enter</kbd> = klaar. Klik op het beginpunt om de ruimte te sluiten.</span><span><kbd>Esc</kbd> annuleren · <kbd>Alt</kbd> niet uitlijnen</span>`
                                  : `<span>Klik het <b>beginpunt</b> van de muur, daarna elke hoek. Of <b>sleep</b> van begin naar eind voor één muur.</span><span>Lijnt vanzelf uit op andere muren · <kbd>Esc</kbd> stoppen</span>`;
  else if (tool.startsWith('obj:')) h = `<span>Klik op de kaart om een <b>${esc(OBJ_T[tool.slice(4)].n.toLowerCase())}</b> te plaatsen; hij lijnt uit op muren en andere objecten.</span><span>Slepen uit de lijst kan ook · <kbd>Alt</kbd> niet uitlijnen · <kbd>Esc</kbd> stoppen</span>`;
  else if (sel.length===1 && findEl(sel[0])[0]==='objects') h = `<span><b>${esc(objName(findEl(sel[0])[1]))}</b> geselecteerd · slepen = verplaatsen (lijnt uit op muren en andere objecten)</span><span>Hoekjes = maat · bolletje boven = draaien · <kbd>Shift</kbd>+klik = meer selecteren · <kbd>Alt</kbd> niet uitlijnen</span>`;
  else if (sel.length===1 && findEl(sel[0])[0]==='openings') h = `<span><b>${esc(OPEN_T[findEl(sel[0])[1].t].n)}</b> geselecteerd · slepen = langs de muur of naar een andere muur schuiven</span><span>Bolletjes = breedte · <kbd>Ctrl</kbd>+<kbd>D</kbd> dupliceren · <kbd>Delete</kbd> verwijderen</span>`;
  else if (sel.length===1 && findEl(sel[0])[0]==='segs') h = `<span><b>Muur</b> geselecteerd · slepen om te verplaatsen, aangesloten muren rekken mee</span><span><kbd>Delete</kbd> verwijderen · dubbelklik = splitsen · <kbd>Alt</kbd>+klik = wat eronder ligt</span>`;
  else if (sel.length===1 && findEl(sel[0])[0]==='nodes') h = `<span><b>Hoekpunt</b> geselecteerd · slepen om de hoek te verplaatsen</span><span>Loslaten op een ander hoekpunt of muur = vastmaken · <kbd>Delete</kbd> ${nodeActions(P().walls, sel[0])[0][1].toLowerCase()}</span>`;
  else h = sel.length ? `<span><b>${sel.length}</b> geselecteerd · slepen om te verplaatsen</span><span><kbd>Delete</kbd> verwijderen · <kbd>Ctrl</kbd>+<kbd>C</kbd> kopiëren · <kbd>Ctrl</kbd>+<kbd>D</kbd> dupliceren · <kbd>Shift</kbd>+klik = meer selecteren · <kbd>Alt</kbd>+klik = wat eronder ligt</span>` : `<span>Klik = selecteren, slepen = verplaatsen. Lege plek slepen = selectiekader.</span><span><kbd>Spatie</kbd>+slepen = schuiven · <kbd>Shift</kbd>+slepen = erbij · <kbd>Alt</kbd>+klik = wat eronder ligt</span>`;
  $('#hint').innerHTML = h + `<span class="r">${esc(P().name)}</span>`; syncChips();
}

/* ---------------- eigenschappenpaneel ---------------- */
// inklapbare sectie (rustig beginscherm); open/dicht wordt per kijker onthouden
function fold(key, title, body, def=false){ let open=def; try{ const v=localStorage.getItem('opg-fold-'+key); if (v!==null) open=v==='1'; }catch(e){}
  return `<details class="sec fold" data-fold="${key}" ${open?'open':''}><summary><h3>${title}</h3></summary>${body}</details>`; }
/* ---- korte tips op de kaart (zoals Floorplanner); verdwijnen na eerste gebruik ---- */
const TIPS = [['wall','Sleep een muur om een ruimte groter of kleiner te maken'], ['door','Klik een deur om de draairichting of breedte te veranderen'], ['obj','Sleep een machine of stelling uit Bouwkundig op de kaart']];
function tipsDone(){ try { return JSON.parse(localStorage.getItem('opg-tips')||'{}')||{}; } catch(e){ return {}; } }
function dismissTip(k){ const d=tipsDone(); if (d[k]) return; d[k]=1; try{ localStorage.setItem('opg-tips', JSON.stringify(d)); }catch(e){} renderChips(); }
function syncChips(){ const c=$('#chips'), h=$('#hint'); if (c && h) c.style.bottom=(h.offsetHeight+8)+'px'; }   // tips altijd boven de statusbalk
function renderChips(){ const el=$('#chips'); if (!el) return; const d=tipsDone();
  const list = tool==='select' && MODE!=='cal' ? TIPS.filter(([k])=>!d[k]).slice(0,1) : [];   // hooguit één tip tegelijk
  el.innerHTML = list.map(([k,txt])=>`<div class="chip" data-tipk="${k}"><svg viewBox="0 0 24 24"><path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg><span>${esc(txt)}</span><button data-tip="${k}" title="Tip verbergen">✕</button></div>`).join('');
  el.querySelectorAll('[data-tip]').forEach(b=>b.onclick=()=>dismissTip(b.dataset.tip)); syncChips(); }
function renderProps(){
  const p=P(), el=$('#props');
  if (sel.length===1){
    const [k,e] = findEl(sel[0]);
    if (k==='symbols') return el.innerHTML = propSymbol(e), bindProps();
    if (k==='routes' && MODE==='cal') return el.innerHTML = `<div class="sec"><div class="selhead">${compLegendSVG()}<div><b>Brandcompartimentgrens</b><small>${e.pts.length} punten · alleen op de brandweerplattegrond</small></div></div>
      <div class="field"><label>Opmerking (bijv. brandwerendheid)</label><input type="text" id="pNote" value="${esc(e.note||'')}" placeholder="bijv. 60 minuten brandwerend"></div>
      <p class="note">Sleep de punten om de lijn aan te passen. <b>Dubbelklik</b> op een punt verwijdert het.</p>
      <div class="row" style="margin-top:10px"><button class="btn" data-a="dup">Dupliceren</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>`, bindProps();
    if (k==='routes') return el.innerHTML = `<div class="sec"><div class="selhead">${routeLegendSVG()}<div><b>Vluchtroute</b><small>${e.pts.length} punten</small></div></div>
      <p class="note">Sleep de punten om de route aan te passen. <b>Dubbelklik</b> op een punt verwijdert het. De pijlen lopen in de tekenrichting.</p>
      <label class="check" style="margin-top:8px"><input type="checkbox" id="pArrows" ${e.noArrow?'':'checked'}> Pijlen tonen</label>
      <div class="row" style="margin-top:10px"><button class="btn" data-a="rev">⇄ Richting omdraaien</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>`, bindProps();
    if (k==='areas' && e.t==='zone') return el.innerHTML = `<div class="sec"><div class="selhead">${zoneSwatch(e.z)}<div><b>Zone</b><small>${esc(zoneOf(e).n)} · alleen op de brandweerplattegrond</small></div></div>
      <div class="field"><label>Soort zone</label><div class="zlist">${ZONE_ORDER.map(z=>`<button data-zt="${z}" class="${(e.z||'overig')===z?'on':''}">${zoneSwatch(z)}<span>${esc(ZONES[z].n)}</span></button>`).join('')}</div></div>
      <div class="field"><label>Naam op de kaart (optioneel)</label><input type="text" id="pZoneL" value="${esc(e.label||'')}" placeholder="bijv. Spuitcabine, Trafo, Opslag chemicaliën"></div>
      <div class="field"><label>Draaiing</label><div class="row" style="align-items:center;gap:6px"><button class="btn icon" data-zr="-15" title="15° linksom">⟲</button><input type="range" id="pZoneR" min="0" max="359" step="1" value="${r1(e.rot||0)}" style="flex:1"><button class="btn icon" data-zr="15" title="15° rechtsom">⟳</button><input type="number" id="pZoneRn" min="0" max="359" step="0.5" value="${r1(e.rot||0)}" style="width:52px;min-width:0"><span>°</span></div>
      <span class="muted">Of sleep het bolletje boven de zone (<kbd>Shift</kbd> = per 15°).</span>
      <button class="btn" id="bZAlign" style="margin-top:8px;width:100%">↗ Uitlijnen op muur…</button></div>
      <p class="note">Sleep om te verplaatsen, sleep het hoekje om de grootte aan te passen. De kleur staat in de legenda op de afdruk.</p>
      <div class="row" style="margin-top:10px"><button class="btn" data-a="dup">Dupliceren</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>`, bindProps();
    if (k==='areas' && e.t==='inzet') return el.innerHTML = `<div class="sec"><div class="selhead"><svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" fill="none" stroke="#2b3035" stroke-width="1.8" stroke-dasharray="3 2"/><rect x="3" y="3" width="11" height="4" fill="#2b3035"/></svg><div><b>Kader</b><small>Bijv. een verdieping die op dezelfde plattegrond staat</small></div></div>
      <div class="field"><label>Kop (komt op de afdruk)</label><input type="text" id="pInzT" value="${esc(e.title||'')}" placeholder="bijv. 1e verdieping"></div>
      <div class="field"><label>Toelichting (optioneel)</label><input type="text" id="pInzS" value="${esc(e.sub||'')}" placeholder="bijv. boven de kantoortjes bij locatie 4"></div>
      <div class="field"><label>Kop staat</label><div class="seg"><button data-inzp="boven" class="${e.pos!=='onder'?'on':''}">boven het kader</button><button data-inzp="onder" class="${e.pos==='onder'?'on':''}">onder het kader</button></div></div>
      <p class="note">Sleep om te verplaatsen, sleep het hoekje rechtsonder om de grootte aan te passen. Het kader verplaatst alleen zichzelf, niet wat erin staat.</p>
      <div class="row" style="margin-top:10px"><button class="btn danger" data-a="del">Verwijderen</button></div></div>`, bindProps();
    if (k==='areas') return el.innerHTML = `<div class="sec"><div class="selhead">${e.t==='wis'?'<svg viewBox="0 0 100 100"><rect x="8" y="18" width="84" height="64" fill="#fff" stroke="#9aa5b1" stroke-width="4" stroke-dasharray="10 6"/></svg>':atexLegendSVG()}<div><b>${e.t==='wis'?'Wisvlak':'Atex-zone'}</b><small>${e.t==='wis'?'Dekt de onderlegger af':'Komt in de legenda'}</small></div></div>
      <p class="note">Sleep om te verplaatsen, sleep het hoekje rechtsonder om de grootte aan te passen.</p>
      <div class="row" style="margin-top:10px"><button class="btn danger" data-a="del">Verwijderen</button></div></div>${e.t==='wis'?wisReplaceHTML():''}`, bindProps();
    if (k==='labels') return el.innerHTML = `<div class="sec"><div class="selhead"><svg viewBox="0 0 24 24"><path d="M5 6h14M12 6v13" fill="none" stroke="#333" stroke-width="2.4"/></svg><div><b>Tekst</b><small>Blijft rechtop bij draaien</small></div></div>
      <div class="field"><label>Tekst</label><input type="text" id="pText" value="${esc(e.text)}"></div>
      <div class="row"><div class="field" style="width:110px"><label>Grootte</label><input type="number" id="pSize" min="10" max="300" value="${e.size}"></div>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="pBold" ${e.bold?'checked':''}> Vet</label>
      <label class="check" style="margin-top:12px"><input type="checkbox" id="pBg" ${e.bg?'checked':''}> Grijs vlak</label></div>
      <div class="row"><button class="btn danger" data-a="del">Verwijderen</button></div></div>`, bindProps();
    if (k==='locations') return el.innerHTML = propLoc(e), bindProps();
    if (k==='segs') return el.innerHTML = propWall(e), bindProps(), bindWallProps(e);
    if (k==='nodes') return el.innerHTML = propNode(e), bindProps(), bindWallProps(e);
    if (k==='openings') return el.innerHTML = propOpening(e), bindProps(), bindOpenProps(e);
    if (k==='objects') return el.innerHTML = propObject(e), bindProps(), bindObjProps(e);
  }
  if (sel.length>1){
    const items = sel.map(id=>findEl(id)).filter(x=>x[1]); const syms = items.filter(x=>x[0]==='symbols');
    el.innerHTML = `<div class="sec"><h3>Selectie</h3><p><b>${sel.length}</b> onderdelen geselecteerd.</p>
      ${syms.length===items.length ? `<div class="field"><label>Alle omzetten naar</label><select id="pTypeAll"><option value="">— kies —</option>${palGroups().flatMap(g=>g[1]).map(t=>`<option value="${t}">${esc(ICONS[t].n)}</option>`).join('')}</select></div>`:''}
      <div class="row"><button class="btn" data-a="dup">Dupliceren</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>`;
    return bindProps();
  }
  // niets geselecteerd: overzicht van het gebouwdeel
  if (MODE==='cal'){ el.innerHTML = calOverviewHTML(p); bindProps(); bindCalOverview(p); el.querySelectorAll('details[data-fold]').forEach(d=>d.addEventListener('toggle',()=>{ try{ localStorage.setItem('opg-fold-'+d.dataset.fold, d.open?'1':'0'); }catch(e){} })); return; }
  const counts = {}; p.symbols.forEach(s=>counts[s.t]=(counts[s.t]||0)+1);
  el.innerHTML = `
  <div class="sec">
    <h3>Gebouwdeel</h3>
    <div class="field"><label>Naam (komt op de plattegrond)</label><input type="text" id="pName" value="${esc(p.name)}"></div>
    <div class="row"><div class="field" style="flex:1"><label>Revisiedatum</label><input type="text" id="pRev" value="${esc(p.rev||'')}" placeholder="dd-mm-jjjj"></div>
    <div class="field" style="width:92px"><label>Noorden (°)</label><input type="number" id="pNorth" value="${p.north||0}" step="5"></div></div>
    <label class="check"><input type="checkbox" id="pChecked" ${p.checked?'checked':''}> <span>Gecontroleerd tijdens rondgang${p.checked?`<br><span class="muted">op ${esc(p.checked)}</span>`:''}</span></label>
    <button class="btn danger" id="pDelPart" style="margin-top:8px">Gebouwdeel verwijderen…</button>
  </div>
  ${(typeof RONDGANG!=='undefined' && RONDGANG.deelStatus(p)) || (p.checked?'':`<div class="sec" style="padding:8px 14px"><p class="note warn" style="margin:0;padding:5px 9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="De symbolen zijn automatisch overgenomen uit de oude plattegrond. Zet Toon oude plattegrond aan om te vergelijken, en loop daarna een rondgang om te controleren of alles nog klopt."><b>Nog niet gecontroleerd</b> tijdens een rondgang</p></div>`)}
  ${wallOverviewHTML(p)}
  ${objOverviewHTML(p)}
  ${fold('locs', `Ophanglocaties (${p.locations.length})`, `
    <div class="locs">${p.locations.map((o,i)=>`<div class="loc"><span class="pin">${i+1}</span><div class="nm" data-loc="${o.id}">${esc(o.name)}<small>Draaiing ${o.rot||0}°</small></div><button class="btn icon" data-print="${o.id}" title="Afdrukvoorbeeld">🖨</button></div>`).join('') || '<p class="muted">Nog geen. Kies het gereedschap "Ophanglocatie".</p>'}</div>`)}
  <div class="sec">
    <h3>Controle</h3>
    <label class="check"><input type="checkbox" id="pRef" ${showRef?'checked':''}> Toon oude plattegrond eroverheen</label>
    ${showRef?`<div class="field" style="margin-top:8px"><label>Doorzichtigheid</label><input type="range" id="pRefOp" min="0.1" max="1" step="0.05" value="${refOp}"></div>`:''}
  </div>
  ${fold('inv', `Inventaris (${p.symbols.length})`, `
    <div class="inv">${ORDER.filter(t=>counts[t]).map(t=>`<button data-selt="${t}" title="Alles van dit type selecteren">${iconSVG(t)}<span>${esc(ICONS[t].n)}</span><span class="n">${counts[t]}</span></button>`).join('') || '<p class="muted">Nog geen symbolen.</p>'}</div>
    <p class="muted" style="margin-bottom:0">Klik een regel om alle symbolen van dat type te selecteren.</p>`)}
  ${fold('under', 'Onderlegger', `
    <p class="muted" style="margin-top:0">Nieuwe bouwkundige tekening? Vervang de onderlegger; symbolen blijven staan.</p>
    <label class="btn" style="display:inline-flex">Onderlegger vervangen…<input type="file" id="pUnder" accept="image/*" hidden></label>`)}`;
  bindProps();
  el.querySelectorAll('details[data-fold]').forEach(d=>d.addEventListener('toggle',()=>{ try{ localStorage.setItem('opg-fold-'+d.dataset.fold, d.open?'1':'0'); }catch(e){} }));
}
/* ---- brandweerversie: overzichtspaneel, overnemen, afdruk ---- */
function calTakeList(){ const R=DATA.parts[cur], s=SZ(), add=[];
  for (const e of (R.symbols||[])){ const t=CAL_FROM[e.t]; if (!t) continue;
    if ([...R.calSymbols, ...add].some(c=>c.t===t && Math.hypot(c.x-e.x, c.y-e.y) < s*0.8)) continue;
    const c={id:uid('s'), t, x:e.x, y:e.y}; if (e.note) c.note=e.note; if (e.t==='zuurstof') c.stof='Zuurstof'; add.push(c); }
  return add; }
function calTakeOver(){ const add=calTakeList(); if (!add.length){ flash('Niets nieuws om over te nemen: alles staat er al.'); return; }
  pushUndo(); DATA.parts[cur].calSymbols.push(...add); sel=add.map(c=>c.id); render();
  flash(`${add.length} symbolen overgenomen uit de ontruimingsplattegrond. Ze zijn geselecteerd: kijk even of ze kloppen.`); }
function calOverviewHTML(p){ const R=p.__raw||p, syms=R.compose ? calList(R,'calSymbols') : (R.calSymbols||[]), rows=syms.filter(e=>STORE.has(e.t)), take=R.calOnly ? [] : calTakeList(), nm=calNumbers();
  const counts={}; syms.forEach(e=>counts[e.t]=(counts[e.t]||0)+1);
  return `<div class="sec calnote"><b>Brandweerversie</b><p>Wat je hier plaatst staat alleen op de calamiteitenplattegronden voor de brandweer, niet op de ontruimingsplattegronden. Muren, deuren en machines komen uit de ontruimingsplattegronden en staan hier vast. Aanpassen doe je daar (huisje linksboven).</p></div>
  <div class="sec"><h3>${R.calOnly?'Overzicht':'Gebouwdeel'}</h3>
    <div class="field"><label>Naam (komt op de plattegrond)</label><input type="text" id="pName" value="${esc(p.name)}"></div>
    <div class="row"><div class="field" style="flex:1"><label>Revisiedatum</label><input type="text" id="pRev" value="${esc(p.rev||'')}" placeholder="dd-mm-jjjj"></div>
    <div class="field" style="width:92px"><label>Noorden (°)</label><input type="number" id="pNorth" value="${p.north||0}" step="5"></div></div>
    ${R.calOnly?`<p class="note" style="margin:4px 0 0">De echte plattegronden van ${esc((R.compose||[]).map(c=>(DATA.parts.find(z=>z.id===c.id)||{}).name).filter(Boolean).join(', '))}, met hun brandweersymbolen. Wat je hier binnen een gebouwdeel plaatst of aanpast, komt ook in dat gebouwdeel terecht (en andersom). Wat buiten de gebouwen staat (brandkranen, opstelplaatsen, de brandweeringang) staat alleen op het overzicht.</p>`:''}
  </div>

  <div class="sec"><h3>Gevaarlijke stoffen en risico's (${rows.length})</h3>
    ${rows.length ? `<div class="slist">${rows.map((e,i)=>`<button data-cstore="${e.id}" title="Selecteren en ernaartoe${e.__sub?` (${esc(e.__sub.name)})`:''}"><i>${nm.get(e.id)||i+1}</i>${iconSVG(e.t)}<span>${esc(e.stof||ICONS[e.t].n)}${e.qty?`<small>${esc(e.qty)}</small>`:''}</span></button>`).join('')}</div>` : `<p class="muted" style="margin:0">Nog niets. Kies links onder <b>Gevaarlijke stoffen en risico's</b> bijv. Verfkast of Gasflessen en klik op de kaart. Vul daarna in wat er staat en hoeveel.</p>`}
  </div>
  ${take.length ? `<div class="sec"><h3>Overnemen</h3><p class="muted" style="margin:0 0 8px">Op de ontruimingsplattegrond van ${esc(p.name)} staan ${take.length} symbolen die de brandweer ook wil zien (afsluiters, sleutelkluis, verzamelplaats, gasflessen).</p><button class="btn" id="bTake">${take.length} symbolen overnemen</button></div>` : ''}
  ${fold('calinv', `Alle brandweersymbolen (${syms.length})`, `<div class="inv">${CAL_TYPES.filter(t=>counts[t]).map(t=>`<button data-selt="${t}" title="Alles van dit type selecteren">${iconSVG(t)}<span>${esc(ICONS[t].n)}</span><span class="n">${counts[t]}</span></button>`).join('') || '<p class="muted">Nog geen symbolen.</p>'}</div>`, true)}
  <div class="sec"><h3>Weergave</h3>
    <label class="check"><input type="checkbox" id="pBaseLbl" ${DATA.settings.calBaseLabels!==false?'checked':''}> Namen uit de ontruimingsplattegrond grijs tonen (ook op de afdruk)</label>
    <label class="check" style="margin-top:6px"><input type="checkbox" id="pRef" ${showRef?'checked':''}> Toon oude plattegrond eroverheen</label>
    ${showRef?`<div class="field" style="margin-top:8px"><label>Doorzichtigheid</label><input type="range" id="pRefOp" min="0.1" max="1" step="0.05" value="${refOp}"></div>`:''}
    <button class="btn" id="bCalPrint" style="margin-top:10px">Afdrukvoorbeeld brandweerplattegrond</button>
  </div>
`; }
function bindCalOverview(p){ const el=$('#props');
  el.querySelectorAll('[data-cstore]').forEach(b=>b.onclick=()=>{ sel=[b.dataset.cstore]; const [,o]=findEl(sel[0]); if (o){ const v=view[p.id], c=rotPt(p,o.x,o.y,VR()); v.x=c[0]-v.w/2; v.y=c[1]-v.h/2; applyView(); } render(); });
  const t=$('#bTake'); if (t) t.onclick=calTakeOver;
  const b=$('#pBaseLbl'); if (b) b.onchange=ev=>{ pushUndo(); DATA.settings.calBaseLabels=ev.target.checked; renderCanvas(); };
  const pr=$('#bCalPrint'); if (pr) pr.onclick=()=>openPrint('cal:'+p.id);
  el.querySelectorAll('[data-cmv]').forEach(b=>b.onclick=()=>{ const [i,dx,dy]=b.dataset.cmv.split(',').map(Number), R=p.__raw||p, c=R.compose[i], st=0.5/(R.scale||0.05); pushUndo(); c.x=r1(c.x+dx*st); c.y=r1(c.y+dy*st); renderCanvas(); }); }
function propSymbol(e){
  const ic = ICONS[e.t];
  let h = `<div class="sec"><div class="selhead">${iconSVG(e.t)}<div><b>${esc(ic.n)}</b><small>${esc(ic.g)}</small></div></div>
    <div class="field"><label>Type (klopt het niet? kies het juiste)</label><select id="pType">${palGroups().map(([g,ks])=>`<optgroup label="${g}">${ks.map(t=>`<option value="${t}" ${t===e.t?'selected':''}>${esc(ICONS[t].n)}</option>`).join('')}</optgroup>`).join('')}</select></div>`;
  if (MODE==='cal' && STORE.has(e.t)){ const no=calNumbers().get(e.id)+(e.__sub?` (${esc(e.__sub.name)})`:'');
    const rk = e.t==='bw_risico';
    h += `<p class="note" style="margin:0 0 8px">Staat als <b>nr. ${no}</b> in de tabel op de afdruk. Wat je hier invult staat ook klein onder het symbool.</p>
    <div class="field"><label>${rk?'Wat is het risico?':'Wat ligt hier opgeslagen?'}</label><input type="text" id="pStof" value="${esc(e.stof||'')}" placeholder="${esc(STORE_PH[e.t]||'')}"></div>
    <div class="row"><div class="field" style="flex:1"><label>${rk?'Omvang (optioneel)':'Hoeveelheid (max.)'}</label><input type="text" id="pQty" value="${esc(e.qty||'')}" placeholder="${rk?'bijv. 8 × 6 m':'bijv. 200 L, 6 flessen'}"></div>
    ${rk?'':`<div class="field" style="flex:1"><label>ADR-klasse / UN-nr.</label><input type="text" id="pAdr" value="${esc(e.adr||'')}" placeholder="bijv. 3 / UN1263"></div>`}</div>`; }
  if (e.t==='nooduitgang') h += `<div class="field"><label>Richting pijl</label><div class="dirgrid">${DIRS.map(([d,s])=>d===null?'<button class="c"></button>':`<button data-dir="${d}" class="${(e.dir||0)===d?'on':''}">${s}</button>`).join('')}</div></div>`;
  if (e.t==='uitgang') h += `<div class="field"><label>Richting</label><div class="seg">${[[270,'↑ boven'],[0,'→ rechts'],[90,'↓ onder'],[180,'← links']].map(([r,s])=>`<button data-rot="${(r+90)%360}" class="${(e.rot||0)===((r+90)%360)?'on':''}">${s}</button>`).join('')}</div></div>`;
  h += `<div class="field"><label>${MODE==='cal'?'Opmerking (komt in de tabel op de afdruk)':'Opmerking (voor de inventaris)'}</label><input type="text" id="pNote" value="${esc(e.note||'')}" placeholder="${MODE==='cal'?'bijv. kast op slot, sleutel bij receptie':'bijv. naast serverruimte, 6 kg schuim'}"></div>
    <div class="row"><button class="btn" data-a="dup">Dupliceren</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>`;
  return h;
}
function locFacingHTML(o){ const p=P(), th=o.rot||0, f=facingForRot(p, th);
  const b=(B)=>{ const k=KOMPAS.find(z=>z[0]===B), r=rotForFacing(p,B); return `<button data-lface="${B}" class="${r===th?'on':''}" title="Je kijkt naar het ${k[1].toLowerCase()}: ${k[1].toLowerCase()} komt boven op de plattegrond">${k[1]}</button>`; };
  return `<div class="field"><label>Als je voor deze plattegrond staat, kijk je naar het …</label>
    <div class="kompas"><span></span>${b(0)}<span></span>${b(270)}<span class="mid">${northSVG((p.north||0)+th)}</span>${b(90)}<span></span>${b(180)}<span></span></div>
    <span class="muted">Nu: <b>${f[1].toLowerCase()}</b> boven (kaart ${th}° gedraaid). Wat voor je ligt, staat op de afdruk boven; symbolen en teksten blijven rechtop. ${VR()===th?'Het werkveld laat hem nu zo zien.':`<a href="#" data-lview="${th}">Bekijk zoals hij hangt</a>`}</span></div>`; }
function propLoc(o){
  return `<div class="sec"><div class="selhead"><svg viewBox="0 0 24 24"><path d="M12 21s-6-6-6-11a6 6 0 0112 0c0 5-6 11-6 11z" fill="#2B3990"/><circle cx="12" cy="10" r="2.3" fill="#fff"/></svg><div><b>Ophanglocatie</b><small>"U bevindt zich hier"</small></div></div>
    <div class="field"><label>Naam (waar hangt hij?)</label><input type="text" id="pLocName" value="${esc(o.name)}"></div>
    ${locFacingHTML(o)}
    <div class="field"><label>Label staat</label><div class="seg">${['boven','onder','links','rechts'].map(r=>`<button data-lab="${r}" class="${(o.lab||'onder')===r?'on':''}">${r}</button>`).join('')}</div></div>
    <div class="row"><button class="btn primary" data-print="${o.id}">Afdrukvoorbeeld</button><button class="btn" data-a="dup">Dupliceren</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>`;
}
function bindProps(){
  const el=$('#props'), p=P();
  const [k,e] = sel.length===1 ? findEl(sel[0]) : [null,null];
  const on = (q,ev,fn)=>{ const x=el.querySelector(q); if(x) x.addEventListener(ev,fn); };
  el.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{ const a=b.dataset.a; if(a==='del') delSel(); if(a==='dup') duplicate(); if(a==='rev'){ pushUndo(); e.pts.reverse(); render(); } });
  on('#pType','change',ev=>{ pushUndo(); e.t=ev.target.value; if(e.t==='nooduitgang' && e.dir==null) e.dir=0; render(); });
  on('#pTypeAll','change',ev=>{ if(!ev.target.value) return; pushUndo(); sel.forEach(id=>{const [,x]=findEl(id); x.t=ev.target.value; if(x.t==='nooduitgang'&&x.dir==null) x.dir=0;}); render(); });
  el.querySelectorAll('[data-dir]').forEach(b=>b.onclick=()=>{ pushUndo(); e.dir=+b.dataset.dir; render(); });
  el.querySelectorAll('[data-rot]').forEach(b=>b.onclick=()=>{ pushUndo(); e.rot=+b.dataset.rot; render(); });
  on('#pNote','change',ev=>{ pushUndo(); e.note=ev.target.value; });
  el.querySelectorAll('[data-zt]').forEach(b=>b.onclick=()=>{ pushUndo(); e.z=b.dataset.zt; render(); });
  on('#bZAlign','click',()=>startZAlign(e));
  el.querySelectorAll('[data-zr]').forEach(b=>b.onclick=()=>{ pushUndo(); setZoneRot(e, (e.rot||0)+(+b.dataset.zr)); renderCanvas(); syncZoneRot(e); });
  on('#pZoneR','input',ev=>{ if (textUndo!==e.id+'r'){ pushUndo(); textUndo=e.id+'r'; } setZoneRot(e, +ev.target.value); renderCanvas(); syncZoneRot(e); markDirty(); }); on('#pZoneR','change',()=>{ textUndo=null; });
  on('#pZoneRn','change',ev=>{ pushUndo(); setZoneRot(e, +ev.target.value||0); renderCanvas(); syncZoneRot(e); });
  on('#pZoneL','input',ev=>{ if (textUndo!==e.id+'z'){ pushUndo(); textUndo=e.id+'z'; } e.label=ev.target.value; renderCanvas(); markDirty(); }); on('#pZoneL','change',()=>{ textUndo=null; });
  for (const [id,f] of [['#pStof','stof'],['#pQty','qty'],['#pAdr','adr']]){ on(id,'input',ev=>{ if (textUndo!==e.id+f){ pushUndo(); textUndo=e.id+f; } e[f]=ev.target.value; renderCanvas(); markDirty(); }); on(id,'change',()=>{ textUndo=null; }); }
  on('#pInzT','input',ev=>{ if (textUndo!==e.id){ pushUndo(); textUndo=e.id; } e.title=ev.target.value; renderCanvas(); markDirty(); });
  on('#pInzS','input',ev=>{ if (textUndo!==e.id+'s'){ pushUndo(); textUndo=e.id+'s'; } e.sub=ev.target.value; renderCanvas(); markDirty(); });
  on('#pInzT','change',()=>{ textUndo=null; });
  el.querySelectorAll('[data-inzp]').forEach(b=>b.onclick=()=>{ pushUndo(); e.pos=b.dataset.inzp; render(); }); on('#pInzS','change',()=>{ textUndo=null; });
  on('#pArrows','change',ev=>{ pushUndo(); if (ev.target.checked) delete e.noArrow; else e.noArrow=true; renderCanvas(); });
  // tekst
  on('#pText','input',ev=>{ if (textUndo!==e.id){ pushUndo(); textUndo=e.id; } e.text=ev.target.value; renderCanvas(); markDirty(); });
  on('#pText','change',()=>{ textUndo=null; });
  on('#pSize','change',ev=>{ pushUndo(); e.size=+ev.target.value||e.size; renderCanvas(); });
  on('#pBold','change',ev=>{ pushUndo(); e.bold=ev.target.checked; renderCanvas(); });
  on('#pBg','change',ev=>{ pushUndo(); if(ev.target.checked) e.bg='#c0c0c0'; else delete e.bg; renderCanvas(); });
  // locatie
  on('#pLocName','change',ev=>{ pushUndo(); e.name=ev.target.value; render(); });
  el.querySelectorAll('[data-lface]').forEach(b=>b.onclick=()=>{ const r=rotForFacing(p, +b.dataset.lface); if ((e.rot||0)!==r){ pushUndo(); e.rot=r; } setViewRot(r, true); render();
    flash(`${e.name}: je kijkt naar het ${facingForRot(p,r)[1].toLowerCase()}. Het werkveld en de afdruk staan nu zo; symbolen draaien mee en blijven rechtop.`); });
  el.querySelectorAll('[data-lview]').forEach(b=>b.onclick=ev=>{ ev.preventDefault(); setViewRot(+b.dataset.lview); });
  el.querySelectorAll('[data-lab]').forEach(b=>b.onclick=()=>{ pushUndo(); e.lab=b.dataset.lab; render(); });
  el.querySelectorAll('[data-print]').forEach(b=>b.onclick=()=>openPrint('loc:'+b.dataset.print));
  el.querySelectorAll('[data-loc]').forEach(b=>b.onclick=()=>{ sel=[b.dataset.loc]; const [,o]=findEl(sel[0]); const v=view[p.id], c=rotPt(p,o.x,o.y,VR()); v.x=c[0]-v.w/2; v.y=c[1]-v.h/2; applyView(); render(); });
  // deel
  on('#pName','change',ev=>{ pushUndo(); p.name=ev.target.value; renderTabs(); updateHint(); });
  on('#pRev','change',ev=>{ pushUndo(); p.rev=ev.target.value; });
  on('#pDelPart','click',()=>delPart(p));
  on('#pNorth','change',ev=>{ pushUndo(); p.north=+ev.target.value||0; });
  on('#pChecked','change',ev=>{ pushUndo(); p.checked = ev.target.checked ? new Date().toLocaleDateString('nl-NL') : null; renderTabs(); renderProps(); });
  on('#pRef','change',ev=>{ showRef=ev.target.checked; render(); });
  on('#pFade','change',ev=>{ fadeUnder=ev.target.checked; try{ localStorage.setItem('opg-onderlegger-vager', fadeUnder?'1':'0'); }catch(e){} renderCanvas(); });
  on('#pRefOp','input',ev=>{ refOp=+ev.target.value; renderCanvas(); });
  el.querySelectorAll('[data-wrep]').forEach(b=>b.onclick=()=>replaceWisWith(e, b.dataset.wrep));
  { const we=el.querySelector('[data-a="wiserase"]'); if (we) we.onclick=ev=>{ ev.stopPropagation(); wisErase(e); }; }
  el.querySelectorAll('[data-selx]').forEach(b=>b.onclick=()=>{ sel=(p.objects||[]).filter(o=>o.t===b.dataset.selx).map(o=>o.id); render(); });
  el.querySelectorAll('[data-selt]').forEach(b=>b.onclick=()=>{ sel=p.symbols.filter(s=>s.t===b.dataset.selt).map(s=>s.id); render(); });
  on('#pUnder','change',ev=>{
    const f=ev.target.files[0]; if(!f) return; const rd=new FileReader();
    rd.onload=()=>{ const img=new Image(); img.onload=async ()=>{
      const keep = (img.naturalWidth===p.w && img.naturalHeight===p.h) ? false : await askChoice(`De nieuwe onderlegger is ${img.naturalWidth}×${img.naturalHeight} px (de oude: ${p.w}×${p.h}). Moeten symbolen, muren en routes meeschalen naar het nieuwe formaat?`, 'Meeschalen', 'Op dezelfde plek laten');
      let url=null; if (HOST && CLOUD.assets){ try { url=(await CLOUD.assets.upload(f)).url; } catch(e){ flashWarn('De onderlegger kon niet online worden bewaard.'); return; } } else if (HOST){ flashWarn('Een nieuwe onderlegger kan in deze weergave niet worden bewaard.'); return; }
      pushUndo(); const sx=img.naturalWidth/p.w, sy=img.naturalHeight/p.h;
      if (keep){ if (p.walls){ for(const n of p.walls.nodes){ n.x=Math.round(n.x*sx); n.y=Math.round(n.y*sy); } if (p.scale) p.scale/=Math.sqrt(sx*sy); }
        for(const s of [...p.symbols,...p.labels,...p.locations]){s.x=Math.round(s.x*sx); s.y=Math.round(s.y*sy);} for(const a of p.areas){a.x*=sx;a.y*=sy;a.w*=sx;a.h*=sy;} for(const o of (p.objects||[])){o.x=r1(o.x*sx);o.y=r1(o.y*sy);o.w=r1(o.w*sx);o.h=r1(o.h*sy);} for(const r of p.routes) r.pts=r.pts.map(q=>[Math.round(q[0]*sx),Math.round(q[1]*sy)]); }
      ulInit(p); UL[p.id].push({src:url||rd.result, url}); p._ulv=UL[p.id].length-1;
      p.underlay=url||rd.result; p.ref=url||rd.result; delete p.ulAlpha; if (url) p.underlayUrl=url; else delete p.underlayUrl; p.w=img.naturalWidth; p.h=img.naturalHeight; markDirty(); fit(); render(); };
      img.src=rd.result; };
    rd.readAsDataURL(f);
  });
}
function render(){ renderCanvas(); renderProps(); updateHint(); updateSaveState(); if (typeof NAV!=='undefined') NAV.balk(); }

/* =====================================================================
   MUREN – tekenen, selecteren, verslepen.  Datamodel per gebouwdeel:
   part.walls = {nodes:[{id,x,y}], segs:[{id,a,b,t}]}  (muren delen hoekpunten)
   part.scale = meter per kaartpixel (optioneel, via "Schaal instellen")
   ===================================================================== */
const WALL_T = {binnen:6, buiten:12, scheiding:3, doek:3, lijn:3};
// lijnsoorten: bewerken als een muur (slepen, hoekpunten, splitsen), maar getekend als lijn
//  scheidingswand = gaas/systeemwand in de fabriek; stippellijn = vloermarkering/zone; lijn, hekwerk, leuning
const LINE_K = {
  scheiding:{n:'Scheidingswand', d:'Gaas- of systeemwand: gestippelde lijn op de afdruk. Deuren en poorten kun je er gewoon in zetten.', c:'#3a4148', sw:4, dash:[16,8], leg:true, keep:true},
  doek:     {n:'Scheidingsdoek', d:'Zwaar doek of gordijn als afscheiding, bijv. rond een ATEX-zone (geen muur): golflijn op de afdruk.', c:'#6a2c91', sw:2.6, wave:true, leg:true, keep:true},
  stippel:  {n:'Stippellijn',    d:'Vloermarkering of grens van een zone (geen muur).', c:'#2b3035', sw:2.4, dash:[8,6]},
  lijn:     {n:'Lijn',           d:'Losse lijn, bijv. een afscheiding, rail of rand.', c:'#4d555c', sw:2.6},
  hekwerk:  {n:'Hekwerk',        d:'Hek of afzetting: lijn met dwarsstreepjes.', c:'#2b3035', sw:2.4, tick:true, leg:true},
  leuning:  {n:'Leuning',        d:'Leuning of railing: dubbele lijn.', c:'#2b3035', sw:7, inner:true, leg:true},
};
const LINE_ORDER = ['scheiding','doek','stippel','lijn','hekwerk','leuning'];
const isLine = s => !!(s && LINE_K[s.k]);
const isSch = isLine;
function lineD(w, kind){ const N=nmap(w); let d=''; for (const s of w.segs){ if (s.k!==kind) continue; const A=N.get(s.a), B=N.get(s.b); if (A&&B) d+=`M${r1(A.x)} ${r1(A.y)}L${r1(B.x)} ${r1(B.y)}`; } return d; }
// golflijn (doek): per stuk halve golven van ~7 px met boogjes
function waveD(w, kind, f){ const N=nmap(w), wl=14*f, amp=3.2*f; let d='';
  for (const s of w.segs){ if (s.k!==kind) continue; const A=N.get(s.a), B=N.get(s.b); if (!A||!B) continue; const L=Math.hypot(B.x-A.x,B.y-A.y); if (L<0.5) continue;
    const n=Math.max(2, Math.round(L/(wl/2))), ux=(B.x-A.x)/L, uy=(B.y-A.y)/L, nx=-uy, ny=ux, st=L/n; d+=`M${r1(A.x)} ${r1(A.y)}`;
    for (let i=0;i<n;i++){ const m=(i+0.5)*st, e=(i+1)*st, sg=i%2?-1:1; d+=`Q${r1(A.x+ux*m+nx*amp*2*sg)} ${r1(A.y+uy*m+ny*amp*2*sg)} ${r1(A.x+ux*e)} ${r1(A.y+uy*e)}`; } }
  return d; }
function lineStyle(kind, ed, k){ const L=LINE_K[kind], f=ed ? Math.max(1, 2.6*k/L.sw*1.1) : 1, sw=r1(L.sw*Math.max(1,f)); return {L, sw, f}; }
// alle lijnsoorten van een deel als paden (ed = editor: minimaal ~2,6 schermpixels)
function linesInner(w, ed){ if (!w || !w.segs.some(isLine)) return ''; const k=ed ? kpx() : 1; let h='';
  for (const kind of LINE_ORDER){ const d=lineD(w, kind); if (!d) continue; const {L, sw, f}=lineStyle(kind, ed, k), c=ed ? (kind==='scheiding'?'#4a5866':kind==='doek'?L.c:(fadeUnder?'#9aa2a9':L.c)) : (!L.keep && DATA.settings.greyPrint!==false ? '#9aa2a9' : L.c);   // grijs in het werkveld en (instelling) op de afdruk
    if (L.wave) h+=`<path d="${waveD(w, kind, Math.max(1,f))}" fill="none" stroke="${c}" stroke-width="${sw}" stroke-linejoin="round"/>`;
    else if (L.inner) h+=`<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}"/><path d="${d}" fill="none" stroke="#fff" stroke-width="${r1(sw*0.45)}"/>`;
    else if (L.tick) h+=`<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${r1(sw*4)}" stroke-dasharray="${r1(sw*0.7)} ${r1(14*Math.max(1,f))}"/>`;
    else h+=`<path d="${d}" fill="none" stroke="${c}" stroke-width="${sw}"${L.dash?` stroke-dasharray="${L.dash.map(v=>r1(v*Math.max(1,f))).join(' ')}"`:''}/>`; }
  return h; }
const WALL_DRAGS = ['wall','node','wdraw','open','ogrip'];
const WALL_MIN_PX = 2.5, WALL_ED_FILL = '#26313f';
let fadeUnder = true; try { fadeUnder = localStorage.getItem('opg-onderlegger-vager')!=='0'; } catch(e){}
function underFaded(){ return fadeUnder && (tool==='select' || tool==='wall' || tool.startsWith('open:') || tool.startsWith('obj:')); }
function tEff(t){ return Math.max(t||WALL_T.binnen, WALL_MIN_PX*kpx()); }
const PX_M_GUESS = 0.03;     // ≈ 3 cm per kaartpixel: alleen als schatting zolang er geen schaal is
// dikte van muren in echte meters, omgerekend per gebouwdeel (elk deel heeft een eigen schaal)
const WALL_M = {binnen:0.18, buiten:0.30};
function wallTOf(p, kind){ return r1(WALL_M[kind]/mpx(p)); }
let wallKind = 'binnen';     // soort nieuwe muur
function curWallT(){ return wallK ? WALL_T.lijn : wallTOf(P(), wallKind); }
let wallK = '';              // soort nieuwe muur: '' = muur, anders een lijnsoort (LINE_K)
let wdraft = null;           // muur in aanbouw: {pts:[{x,y,node?,seg?,di?}], t, cx, cy}
let whover = null;           // gesnapt punt onder de muis (Muur-gereedschap)
let wfx = null;              // tijdelijk tijdens slepen: {guides, rings, labels, hl}
const IC_SPLIT = '<svg viewBox="0 0 24 24"><path d="M2 12h7.5M14.5 12H22" stroke="currentColor" stroke-width="3.2"/><path d="M12 3v18" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.2 2"/></svg>';
const IC_DEL = '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const WALL_ICON = '<svg viewBox="0 0 24 24"><rect x="3" y="9.5" width="18" height="5" fill="#1e66f5"/><circle cx="3" cy="12" r="2.3" fill="#fff" stroke="#1e66f5" stroke-width="1.3"/><circle cx="21" cy="12" r="2.3" fill="#fff" stroke="#1e66f5" stroke-width="1.3"/></svg>';

function ensureW(p){ p=p||P(); if(!p.walls) p.walls={nodes:[],segs:[]}; p.walls.nodes=p.walls.nodes||[]; p.walls.segs=p.walls.segs||[]; return p.walls; }
function nmap(w){ const m=new Map(); for(const n of w.nodes) m.set(n.id,n); return m; }
function kpx(){ const v=view[P().id]; const r=cv.clientWidth||1000; return v ? v.w/r : 1; }   // kaartpixels per schermpixel
function segL(N,s){ const A=N.get(s.a),B=N.get(s.b); return A&&B ? Math.hypot(B.x-A.x,B.y-A.y) : 0; }
// uitlijnen alleen als het écht dichtbij is: ≤ 6 schermpixels én ≤ 10 cm in het echt (op standaardzoom anders veel te grijpgraag)
function snapThr(k, p){ return Math.min(6*k, 0.10/mpx(p||P())); }
function fmtM(px,p){ p=p||P(); if (p.scale) return (px*p.scale).toFixed(2).replace('.',',')+' m'; return '≈ '+(px*guessMpx(p)).toFixed(2).replace('.',',')+' m'; }
function parseNum(t){ const v=parseFloat(String(t||'').replace(',','.').replace(/[^\d.]/g,'')); return isFinite(v)?v:NaN; }
function toMapF(ev){ const pt=cv.createSVGPoint(); pt.x=ev.clientX; pt.y=ev.clientY; const q=pt.matrixTransform(mapCTM().inverse()); return [q.x,q.y]; }
function incident(w,id){ return w.segs.filter(s=>s.a===id||s.b===id); }
function other(s,id){ return s.a===id ? s.b : s.a; }
const r1 = v => Math.round(v*10)/10;

/* ---- geometrie: elke muur een veelhoek met nette verstek-hoeken op gedeelde hoekpunten ---- */
function wallGeom(w, minT=0){
  const N=nmap(w), inc=new Map(), seg={}, nodes=[], C={};
  const add=(id,e)=>{ if(!inc.has(id)) inc.set(id,[]); inc.get(id).push(e); };
  for (const s of w.segs){ const A=N.get(s.a), B=N.get(s.b); if(!A||!B||s.a===s.b) continue; if (Math.hypot(B.x-A.x,B.y-A.y)<0.5) continue;
    const h=Math.max(s.t||WALL_T.binnen, minT)/2;
    const L=Math.hypot(B.x-A.x,B.y-A.y);
    add(s.a,{s,end:'a',ang:Math.atan2(B.y-A.y,B.x-A.x),h,L}); add(s.b,{s,end:'b',ang:Math.atan2(A.y-B.y,A.x-B.x),h,L}); }
  for (const [nid,list] of inc){
    const n=N.get(nid); list.sort((p,q)=>p.ang-q.ang); const k=list.length;
    const side=(e,sg)=>[n.x - Math.sin(e.ang)*e.h*sg, n.y + Math.cos(e.ang)*e.h*sg];   // sg=+1 links, -1 rechts (t.o.v. richting weg van het hoekpunt)
    // vrij uiteinde: vierkante kop (loopt t/2 door voorbij het hoekpunt, zoals de muurherkenning het aanlevert)
    const cap=(e,sg)=>{ const q=side(e,sg); return k===1 ? [q[0]-Math.cos(e.ang)*e.h, q[1]-Math.sin(e.ang)*e.h] : q; };
    for (const e of list) C[e.s.id+e.end]={L:cap(e,1),R:cap(e,-1)};
    if (k<2) continue;
    const poly=[];
    for (let i=0;i<k;i++){
      const e1=list[i], e2=list[(i+1)%k];
      const p1=side(e1,1), d1=[Math.cos(e1.ang),Math.sin(e1.ang)], p2=side(e2,-1), d2=[Math.cos(e2.ang),Math.sin(e2.ang)];
      const cr=d1[0]*d2[1]-d1[1]*d2[0]; let P1=p1, P2=p2;
      if (Math.abs(cr)>0.02){
        const t=((p2[0]-p1[0])*d2[1]-(p2[1]-p1[1])*d2[0])/cr; const X=[p1[0]+t*d1[0], p1[1]+t*d1[1]];
        // verstek alleen als de punt niet voorbij het andere eind van een (korte) muur steekt
        const a1=(X[0]-n.x)*d1[0]+(X[1]-n.y)*d1[1], a2=(X[0]-n.x)*d2[0]+(X[1]-n.y)*d2[1];
        if (Math.hypot(X[0]-n.x,X[1]-n.y) <= 4*Math.max(e1.h,e2.h) && a1<=e1.L*0.5 && a2<=e2.L*0.5){ P1=X; P2=X; }
      }
      C[e1.s.id+e1.end].L=P1; C[e2.s.id+e2.end].R=P2;
      poly.push(P1); if (P2!==P1) poly.push(P2);
    }
    if (poly.length>2) nodes.push(poly);
  }
  const X=(a,b,c,d)=>{ const o=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]); return o(a,b,c)*o(a,b,d)<0 && o(c,d,a)*o(c,d,b)<0; };
  for (const s of w.segs){ const ca=C[s.id+'a'], cb=C[s.id+'b']; if(!ca||!cb) continue; let q=[ca.R, cb.L, cb.R, ca.L];
    if (X(q[0],q[1],q[2],q[3]) || X(q[1],q[2],q[3],q[0])){   // heel korte muur met twee verstekken: gewone rechthoek
      const A=N.get(s.a), B=N.get(s.b), L=Math.hypot(B.x-A.x,B.y-A.y), h=Math.max(s.t||WALL_T.binnen,minT)/2, nx=-(B.y-A.y)/L*h, ny=(B.x-A.x)/L*h;
      q=[[A.x-nx,A.y-ny],[B.x-nx,B.y-ny],[B.x+nx,B.y+ny],[A.x+nx,A.y+ny]]; }
    seg[s.id]=q; }
  return {seg, nodes};
}
function polyD(pts){ let a=0; for(let i=0;i<pts.length;i++){ const p=pts[i],q=pts[(i+1)%pts.length]; a+=p[0]*q[1]-q[0]*p[1]; } if(a<0) pts=pts.slice().reverse(); return 'M'+pts.map(p=>r1(p[0])+' '+r1(p[1])).join('L')+'Z'; }

/* ---- tekenen (editor én afdruk) ---- */
function wallsSVG(p, ed){
  const has = p.walls && p.walls.segs && p.walls.segs.length;
  if (!ed) return has ? `<g class="wl">${wallsInner(p,false)}</g>` : '';
  return `<g class="wl">${has?wallsInner(p,true):''}</g>`;
}
function wallPathD(w, minT=0){ if (w.segs.some(isSch)) w={nodes:w.nodes, segs:w.segs.filter(z=>!isSch(z))}; const g=wallGeom(w, minT); let d=''; for (const s of w.segs) if (g.seg[s.id]) d+=polyD(g.seg[s.id]); for (const q of g.nodes) d+=polyD(q); return d; }
function nodeCap(w,N,id){ let m=Infinity; for (const s of w.segs) if (s.a===id||s.b===id) m=Math.min(m, segL(N,s)); return isFinite(m) ? m*0.42 : 0; }
function nodeR(cap,k){ return Math.max(1.5, Math.min(12*k, cap)); }   // tot 12 schermpx, maar nooit over het midden van een korte muur: de muur zelf gaat voor
function wallsInner(p, ed){
  const w=p.walls; if (!w || !w.segs) return '';
  if (!ed){ const lk=linesInner(w,false), schP = mk => lk ? `<g class="wsch"${mk}>${lk}</g>` : '';
    if (!(p.openings||[]).length) return `<path class="wfill" d="${wallPathD(w, WALL_MIN_PRINT)}" fill="#000"/>`+schP(''); const [id,m]=wallMask(p,false); return `${m}<path class="wfill" d="${wallPathD(w, WALL_MIN_PRINT)}" fill="#000" mask="url(#${id})"/>`+schP(` mask="url(#${id})"`); }
  const N=nmap(w), k=kpx();
  // in de editor: minimaal ~4,5 schermpixels dik en donker leisteen, zodat muren als grijpbaar opvallen (afdruk blijft zwart en echt)
  const [mid, mk]=wallMask(p, true);
  let h=`${mk}<path class="wfill" d="${wallPathD(w, WALL_MIN_PX*k)}" fill="${WALL_ED_FILL}" mask="url(#${mid})"/><g class="wsch" mask="url(#${mid})">${linesInner(w,true)}</g>`;
  for (const s of w.segs){ const A=N.get(s.a),B=N.get(s.b); if(!A||!B) continue;
    const t=s.t||WALL_T.binnen, ax=Math.abs(B.x-A.x), ay=Math.abs(B.y-A.y);
    const sw90=VR()%180!==0, cur = ax>=ay*2.4 ? (sw90?'ew-resize':'ns-resize') : ay>=ax*2.4 ? (sw90?'ns-resize':'ew-resize') : 'move';
    h+=`<line class="wh" data-wall="${s.id}" data-t="${t}" x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="transparent" stroke-width="${Math.max(t,14*k)}" style="cursor:${cur}"/>`; }
  for (const n of w.nodes){ const cap=nodeCap(w,N,n.id); h+=`<circle class="wn" data-node="${n.id}" data-cap="${r1(cap)}" cx="${n.x}" cy="${n.y}" r="${r1(nodeR(cap,k))}" fill="transparent" style="cursor:move"/>`; }
  return h;
}
function lenLabel(a,b,p,k,strong,txt,side=1){
  const L=Math.hypot(b.x-a.x,b.y-a.y); if (L<2) return '';
  txt = txt || fmtM(L,p); const fs=12*k, tw=txt.length*fs*0.6+12*k, th=fs*1.65;
  const nx=-(b.y-a.y)/L*side, ny=(b.x-a.x)/L*side, off=curWallT()/2+19*k;
  const x=(a.x+b.x)/2+nx*off, y=(a.y+b.y)/2+ny*off;
  return `<g transform="translate(${r1(x)},${r1(y)}) rotate(${-VR()})"><rect x="${-tw/2}" y="${-th/2}" width="${tw}" height="${th}" rx="${4*k}" fill="${strong?'#1e66f5':'#fff'}" stroke="#1e66f5" stroke-width="${k}"/><text y="${fs*0.36}" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="${fs}" font-weight="600" fill="${strong?'#fff':'#1d2329'}">${esc(txt)}</text></g>`;
}
function snapMark(q,k){
  if (q.node || q.di!=null) return `<circle cx="${q.x}" cy="${q.y}" r="${9*k}" fill="none" stroke="#e5337a" stroke-width="${2.2*k}"/>`;
  if (q.seg) return `<rect x="${q.x-6*k}" y="${q.y-6*k}" width="${12*k}" height="${12*k}" fill="none" stroke="#e5337a" stroke-width="${2.2*k}" transform="rotate(45 ${q.x} ${q.y})"/>`;
  return `<circle cx="${q.x}" cy="${q.y}" r="${3.5*k}" fill="#1e66f5"/>`;
}
function wallOverlaySVG(){
  const p=P(), k=kpx(), w=p.walls, N=w?nmap(w):new Map(), fx=wfx||{};
  let h='<g pointer-events="none">';
  const band=(s,col,op,extra=0)=>{ const A=N.get(s.a),B=N.get(s.b); if(!A||!B) return ''; return `<line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="${col}" stroke-opacity="${op}" stroke-width="${r1(Math.max((s.t||WALL_T.binnen)+2*k, 7*k)+extra)}" stroke-linecap="round"/>`; };
  const dot=(n,r)=>n?`<circle cx="${n.x}" cy="${n.y}" r="${r1(r*k)}" fill="#fff" stroke="#1e66f5" stroke-width="${r1(2.2*k)}"/>`:'';
  if (w && tool==='select'){
    // markering boven symbolen en vluchtroutes, altijd minstens ~7 schermpixels breed
    for (const id of (fx.hl||[])){ const s=w.segs.find(z=>z.id===id); if (s) h+=band(s,'#1e66f5',.4); }
    if (whov && !drag && !sel.includes(whov)){
      const s=w.segs.find(z=>z.id===whov);
      if (s) h+=band(s,'#1e66f5',.45,2*k)+dot(N.get(s.a),5.5)+dot(N.get(s.b),5.5);
      else { const n=N.get(whov); if (n){ h+=dot(n,7); for (const z of incident(w,n.id)) h+=band(z,'#1e66f5',.18); } }
    }
    for (const id of sel){ const s=w.segs.find(z=>z.id===id); if (s) h+=band(s,'#1e66f5',.92); else if (N.has(id)) for (const z of incident(w,id)) h+=band(z,'#1e66f5',.55); }
  }
  const G=(fx.guides||[]).concat(tool==='wall'&&whover&&whover.guides||[]);
  for (const g of G) h+=`<line x1="${r1(g[0])}" y1="${r1(g[1])}" x2="${r1(g[2])}" y2="${r1(g[3])}" stroke="#e5337a" stroke-width="${1.5*k}" stroke-dasharray="${7*k} ${5*k}"/>`;
  if (tool==='wall'){
    const pts = wdraft ? wdraft.pts.concat(whover?[whover]:[]) : [];
    if (pts.length>=2){
      const pl=pts.map(q=>r1(q.x)+','+r1(q.y)).join(' ');
      h+=`<polyline points="${pl}" fill="none" stroke="#000" stroke-opacity=".8" ${wallK && LINE_K[wallK] && LINE_K[wallK].dash ? `stroke-dasharray="${LINE_K[wallK].dash.map(v=>r1(v*Math.max(1,2*k))).join(' ')}"`:''} stroke-width="${Math.max(curWallT(),3*k)}" stroke-linejoin="miter" stroke-linecap="square"/>`;
      h+=`<polyline points="${pl}" fill="none" stroke="#1e66f5" stroke-width="${1.5*k}"/>`;
      h+=lenLabel(pts[pts.length-2],pts[pts.length-1],p,k,true);   // alleen het stuk waar je nu mee bezig bent
    }
    for (const q of (wdraft?wdraft.pts:[])) h+=`<circle cx="${q.x}" cy="${q.y}" r="${4.5*k}" fill="#fff" stroke="#1e66f5" stroke-width="${2*k}"/>`;
    if (whover) h+=snapMark(whover,k);
  }
  for (const r of (fx.rings||[])) h+=`<circle cx="${r[0]}" cy="${r[1]}" r="${9*k}" fill="none" stroke="#e5337a" stroke-width="${2.2*k}"/>`;
  for (const L of (fx.labels||[])) h+=lenLabel(L[0],L[1],p,k,L[2],L[3]);
  const [oh, ogrips] = openOverlaySVG(p, k); h+=oh;
  const [xh, xgrips] = objOverlaySVG(p, k); h+=xh;
  // vaste maat bij de geselecteerde muur (geschat zolang er geen schaal is)
  if (w && tool==='select' && sel.length===1 && !(drag && drag.moved)){ const s=w.segs.find(z=>z.id===sel[0]); if (s){ const A=N.get(s.a),B=N.get(s.b); if (A&&B){ const dx=B.x-A.x, dy=B.y-A.y, side = Math.abs(dx)>=Math.abs(dy) ? (dx>0?1:-1) : (dy>0?1:-1); h+=lenLabel(A,B,p,k,true,null,side); } } }
  h+='</g>';
  // grepen van de selectie (sleepbaar)
  if (tool==='select' && sel.length===1 && w){
    const [kk,e]=findEl(sel[0]);
    if (kk==='segs') for (const id of [e.a,e.b]){ const n=N.get(id); if(n) h+=`<circle data-node="${n.id}" cx="${n.x}" cy="${n.y}" r="${7*k}" fill="#fff" stroke="#1e66f5" stroke-width="${2.6*k}" style="cursor:move"/>`; }
    if (kk==='nodes') h+=`<circle data-node="${e.id}" cx="${e.x}" cy="${e.y}" r="${11*k}" fill="#1e66f5" fill-opacity=".92" stroke="#fff" stroke-width="${3*k}" style="cursor:move"/>`;
  }
  return h+ogrips+xgrips;
}
let whov = null;   // id van muur/hoekpunt onder de muis (Selecteren)
function wallHover(ev){
  const t=ev.target.closest && ev.target.closest('[data-wall],[data-node],[data-open]');
  const id = t ? (t.dataset.wall || t.dataset.node || t.dataset.open) : null;
  if (id!==whov){ whov=id; renderWallOverlay(); }
}
function renderWallOverlay(){ const o=cv.querySelector('#WO'); if(o) o.innerHTML=wallOverlaySVG(); }
function renderWallLayer(){   // tijdens slepen: alleen de muurvorm bijwerken (snel, ook met honderden muren)
  const f=cv.querySelector('#L .wfill');
  const sc=cv.querySelector('#L .wsch'); if (sc) sc.innerHTML=linesInner(P().walls, true);
  if (f) f.setAttribute('d', wallPathD(P().walls, WALL_MIN_PX*kpx())); else { const g=cv.querySelector('#L g.wl'); if(g) g.innerHTML=wallsInner(P(),true); }
  if (Array.isArray(P().openings) && P().openings.length) renderOpenLayer();
  renderWallOverlay();
}
let lastK = 0;
function wallOnView(){
  const k=kpx();
  if (Math.abs(k-lastK)>1e-9){ lastK=k;
    cv.querySelectorAll('.wh').forEach(l=>l.setAttribute('stroke-width', Math.max(+l.dataset.t, 14*k)));
    cv.querySelectorAll('.wn').forEach(c=>c.setAttribute('r', r1(nodeR(+c.dataset.cap,k))));
    const f=cv.querySelector('#L .wfill'); if (f && P().walls) f.setAttribute('d', wallPathD(P().walls, WALL_MIN_PX*k));
    const sc=cv.querySelector('#L .wsch'); if (sc) sc.innerHTML=linesInner(P().walls, true);
    renderOpenLayer();
    renderObjLayer(); }
  renderWallOverlay(); placeWallToolbar();
}

/* ---- uitlijnen (snappen) ---- */
// q = [x,y]; o = {anchors:[{x,y}], exN:Set, exS:Set, extra:[{x,y,di}], free}
function snapPt(q, o){
  const p=P(), w=p.walls||{nodes:[],segs:[]}, k=kpx(), thr=10*k, res={x:q[0], y:q[1], guides:[]};
  if (o.free) return res;
  const exN=o.exN||new Set(), exS=o.exS||new Set();
  // 1. op een hoekpunt
  let best=null, bd=thr*1.2;
  for (const n of w.nodes){ if (exN.has(n.id)) continue; const d=Math.hypot(n.x-q[0],n.y-q[1]); if(d<bd){ bd=d; best={x:n.x,y:n.y,node:n.id}; } }
  for (const e of (o.extra||[])){ const d=Math.hypot(e.x-q[0],e.y-q[1]); if(d<bd){ bd=d; best={x:e.x,y:e.y,di:e.di,node:null}; } }
  if (best) return Object.assign(res,best);
  // 2. op een muur (T-aansluiting), zo mogelijk haaks op het vorige punt
  const N=nmap(w); let bs=null; bd=thr;
  for (const s of w.segs){ if (exS.has(s.id) || exN.has(s.a) || exN.has(s.b)) continue;
    const A=N.get(s.a),B=N.get(s.b); if(!A||!B) continue; const dx=B.x-A.x, dy=B.y-A.y, L2=dx*dx+dy*dy; if(L2<1) continue;
    const f=((q[0]-A.x)*dx+(q[1]-A.y)*dy)/L2; if (f<=0.01||f>=0.99) continue;
    const px=A.x+f*dx, py=A.y+f*dy, d=Math.hypot(q[0]-px,q[1]-py);
    if (d<bd){ bd=d; bs={s,A,dx,dy,L2,px,py}; } }
  if (bs){
    let x=bs.px, y=bs.py;
    for (const a of (o.anchors||[])){ const f=((a.x-bs.A.x)*bs.dx+(a.y-bs.A.y)*bs.dy)/bs.L2; const fx_=bs.A.x+f*bs.dx, fy_=bs.A.y+f*bs.dy;
      if (f>0.01 && f<0.99 && Math.hypot(fx_-x,fy_-y)<thr){ x=fx_; y=fy_; res.guides.push([a.x,a.y,x,y]); break; } }
    return Object.assign(res,{x,y,seg:bs.s.id});
  }
  // 3. haaks / uitlijnen met andere hoekpunten (x en y apart)
  const cx=[], cy=[];
  for (const a of (o.anchors||[])){ cx.push([a.x,a,1]); cy.push([a.y,a,1]); }
  for (const n of w.nodes){ if (exN.has(n.id)) continue; cx.push([n.x,n,0]); cy.push([n.y,n,0]); }
  for (const e of (o.extra||[])){ cx.push([e.x,e,0]); cy.push([e.y,e,0]); }
  const athr=snapThr(k,p);
  const pick=(arr,v)=>{ let b=null, d0=athr; for (const c of arr){ const d=Math.abs(c[0]-v)-(c[2]?0.01:0); if (d<d0){ d0=d; b=c; } } return b; };
  const sx=pick(cx,q[0]), sy=pick(cy,q[1]);
  if (sx) res.x=sx[0]; if (sy) res.y=sy[0];
  if (sx) res.guides.push([sx[0], sx[1].y, sx[0], res.y]);
  if (sy) res.guides.push([sy[1].x, sy[0], res.x, sy[0]]);
  if (!sx && !sy) for (const a of (o.anchors||[])){ const dx=q[0]-a.x, dy=q[1]-a.y;   // 45°
    for (const s of [1,-1]){ const t=(dx+s*dy)/2, px=a.x+t, py=a.y+s*t; if (Math.hypot(px-q[0],py-q[1])<thr){ res.x=px; res.y=py; res.guides.push([a.x,a.y,px,py]); return res; } } }
  return res;
}

/* ---- bewerkingen op het muurnetwerk ---- */
function nearestSeg(w,x,y,tol){ const N=nmap(w); let b=null, bd=tol;
  for (const s of w.segs){ const A=N.get(s.a),B=N.get(s.b); if(!A||!B) continue; const dx=B.x-A.x, dy=B.y-A.y, L2=dx*dx+dy*dy; if(L2<1) continue;
    const f=Math.min(1,Math.max(0,((x-A.x)*dx+(y-A.y)*dy)/L2)); const d=Math.hypot(x-A.x-f*dx, y-A.y-f*dy); if (d<bd){ bd=d; b=s; } }
  return b; }
function splitAt(p, sid, x, y){
  const w=p.walls, N=nmap(w), s=w.segs.find(z=>z.id===sid); if(!s) return null;
  const A=N.get(s.a), B=N.get(s.b); const dx=B.x-A.x, dy=B.y-A.y, L2=dx*dx+dy*dy||1;
  const f=Math.min(0.98,Math.max(0.02,((x-A.x)*dx+(y-A.y)*dy)/L2));
  const n={id:uid('n'), x:r1(A.x+f*dx), y:r1(A.y+f*dy)}; w.nodes.push(n);
  const s2={id:uid('w'), a:n.id, b:s.b, t:s.t}; if (s.k) s2.k=s.k; s.b=n.id; w.segs.splice(w.segs.indexOf(s)+1, 0, s2);
  // deuren/ramen op deze muur meenemen naar de juiste helft
  if (Array.isArray(p.openings)){ const L=Math.sqrt(L2), L1=f*L, Lb=L-L1;
    for (const o of p.openings) if (o.seg===sid){ const c=o.pos*L, hw=(o.w||0)/2;
      // naar de helft waar het grootste deel van de opening ligt; schuif zo nodig zodat hij er helemaal in past
      if (c>L1){ o.seg=s2.id; let cc=c-L1; if (Lb>2*hw) cc=Math.min(Lb-hw, Math.max(hw, cc)); o.pos=cc/Lb; }
      else { let cc=c; if (L1>2*hw) cc=Math.min(L1-hw, Math.max(hw, cc)); o.pos=cc/L1; } } }
  return n.id;
}
function dropOpenings(p, ids){ if (Array.isArray(p.openings) && ids.size) p.openings=p.openings.filter(o=>!ids.has(o.seg)); }
function pruneNodes(w){ const used=new Set(); for(const s of w.segs){ used.add(s.a); used.add(s.b); } w.nodes=w.nodes.filter(n=>used.has(n.id)); }
function mergeNode(p, from, to){
  const w=p.walls; if (!w || from===to) return;
  for (const s of w.segs){ if(s.a===from) s.a=to; if(s.b===from) s.b=to; }
  const seen=new Set(), drop=new Set();
  for (const s of w.segs){ const key=s.a<s.b ? s.a+'|'+s.b : s.b+'|'+s.a; if (s.a===s.b || seen.has(key)) drop.add(s.id); else seen.add(key); }
  w.segs=w.segs.filter(s=>!drop.has(s.id)); dropOpenings(p, drop);
  w.nodes=w.nodes.filter(n=>n.id!==from);
}
// twee muren die in hoekpunt nid samenkomen samenvoegen tot één muur (deuren/ramen schuiven mee)
function mergeThrough(p, nid, s1, s2){
  const w=p.walls, o1=other(s1,nid), o2=other(s2,nid), N=nmap(w);
  if (o1===o2 || w.segs.some(s=>(s.a===o1&&s.b===o2)||(s.a===o2&&s.b===o1))) return false;
  const pts = Array.isArray(p.openings) ? p.openings.filter(o=>o.seg===s1.id||o.seg===s2.id).map(o=>{ const s=o.seg===s1.id?s1:s2, A=N.get(s.a), B=N.get(s.b); return [o, A.x+(B.x-A.x)*o.pos, A.y+(B.y-A.y)*o.pos]; }) : [];
  s1.a=o1; s1.b=o2; s1.t=Math.max(s1.t||0, s2.t||0); w.segs=w.segs.filter(z=>z!==s2);
  const A=N.get(o1), B=N.get(o2), dx=B.x-A.x, dy=B.y-A.y, L2=dx*dx+dy*dy||1;
  for (const [o,x,y] of pts){ o.seg=s1.id; o.pos=Math.min(1,Math.max(0,((x-A.x)*dx+(y-A.y)*dy)/L2)); }
  return true;
}
// standaard bij een hoekpunt: weghalen/losmaken, muren blijven waar mogelijk staan
function releaseNode(p, nid){
  const w=p.walls, N=nmap(w), n=N.get(nid); if (!n) return 'none';
  let inc=incident(w,nid);
  if (inc.length===0){ w.nodes=w.nodes.filter(x=>x!==n); return 'none'; }
  if (inc.length===1){ w.segs=w.segs.filter(z=>z!==inc[0]); dropOpenings(p,new Set([inc[0].id])); pruneNodes(w); return 'deleted'; }
  if (inc.length===2){ if (mergeThrough(p,nid,inc[0],inc[1])){ pruneNodes(w); return 'merged'; } }
  // 3 of meer: rechte doorgaande muren samenvoegen, de rest loskoppelen
  const dir=s=>{ const o=N.get(other(s,nid)); return Math.atan2(o.y-n.y,o.x-n.x); };
  let again=true;
  while (again){ again=false; inc=incident(w,nid);
    for (let i=0;i<inc.length && !again;i++) for (let j=i+1;j<inc.length && !again;j++){
      let d=Math.abs(dir(inc[i])-dir(inc[j])); d=Math.abs(d-Math.PI);
      if (d<0.05 && mergeThrough(p,nid,inc[i],inc[j])) again=true; } }
  inc=incident(w,nid);
  inc.slice(1).forEach(s=>{ const c={id:uid('n'),x:n.x,y:n.y}; w.nodes.push(c); if (s.a===nid) s.a=c.id; else s.b=c.id; });
  pruneNodes(w); return 'released';
}
function removeNodeWalls(p, nid){
  const w=p.walls, ids=new Set(incident(w,nid).map(s=>s.id));
  w.segs=w.segs.filter(s=>!ids.has(s.id)); dropOpenings(p, ids); pruneNodes(w); return ids.size;
}
function deleteWallItems(p, ids){
  const w=p.walls; if (!w) return;
  const segIds=new Set(ids.filter(id=>w.segs.some(s=>s.id===id)));
  if (segIds.size){ w.segs=w.segs.filter(s=>!segIds.has(s.id)); dropOpenings(p, segIds); }
  let res=null;
  for (const nid of ids.filter(id=>w.nodes.some(n=>n.id===id))) res=releaseNode(p, nid);
  pruneNodes(w);
  if (res==='released') return 'Hoekpunt losgemaakt: de muren blijven staan, maar zitten hier niet meer aan elkaar vast. Ctrl+Z zet het terug.';
  if (res==='merged') return 'Hoek weggehaald: de twee muren zijn nu één rechte muur. Ctrl+Z zet het terug.';
  if (res==='deleted') return 'Muur verwijderd. Ctrl+Z zet het terug.';
  return '';
}
function nodeActions(w, id){   // [standaard, tweede] knoppen voor een hoekpunt
  const c=incident(w,id).length;
  if (c<=1) return [['del','Muur verwijderen','Deze muur verwijderen (Delete)'], null];
  if (c===2) return [['del','Hoek weghalen','De twee muren worden één rechte muur (Delete)'], ['delwalls','2 muren verwijderen','Beide muren verwijderen']];
  return [['del','Losmaken','De muren blijven staan, maar zitten hier niet meer aan elkaar vast (Delete)'], ['delwalls',`${c} muren verwijderen`,`Alle ${c} muren die hier samenkomen verwijderen`]];
}
function delNodeWalls(id){ const p=P(); pushUndo(); const n=removeNodeWalls(p,id); sel=[]; render(); flash(`${n} ${n===1?'muur':'muren'} verwijderd.`); }
function commitWall(p, pts, t){
  const w=ensureW(p), res=[], ids=[];
  for (const q of pts){
    let id=null;
    if (q.di!=null && res[q.di]) id=res[q.di];
    else if (q.node && w.nodes.some(n=>n.id===q.node)) id=q.node;
    else if (q.seg){ const s=nearestSeg(w,q.x,q.y,2); if (s) id=splitAt(p,s.id,q.x,q.y); }
    if (!id){ const n={id:uid('n'),x:q.x,y:q.y}; w.nodes.push(n); id=n.id; }
    res.push(id);
  }
  for (let i=0;i<res.length-1;i++){ const a=res[i], b=res[i+1]; if (a===b) continue;
    if (w.segs.some(s=>(s.a===a&&s.b===b)||(s.a===b&&s.b===a))) continue;
    const s={id:uid('w'),a,b,t}; if (wallK) s.k=wallK; w.segs.push(s); ids.push(s.id); }
  return ids;
}
// rechte doorlopende muur: loopt door T-aansluitingen heen (automatisch gesplitste buitenmuren bewegen als geheel)
function wallRun(w, sid){
  const N=nmap(w), run=new Set([sid]), s0=w.segs.find(x=>x.id===sid), A=N.get(s0.a), B=N.get(s0.b);
  const L=Math.hypot(B.x-A.x,B.y-A.y)||1, u=[(B.x-A.x)/L,(B.y-A.y)/L];
  const col=z=>{ const P1=N.get(z.a),P2=N.get(z.b); if(!P1||!P2) return false; const l=Math.hypot(P2.x-P1.x,P2.y-P1.y)||1;
    if (Math.abs((P2.x-P1.x)/l*u[1]-(P2.y-P1.y)/l*u[0])>0.03) return false;
    return Math.abs((P1.x-A.x)*-u[1]+(P1.y-A.y)*u[0])<1.5; };
  const opSeg=new Set((P().openings||[]).map(o=>o.seg));
  const dir=(z,nid)=>{ const X=N.get(nid), Y=N.get(other(z,nid)); if(!X||!Y) return null; const l=Math.hypot(Y.x-X.x,Y.y-X.y)||1; return [(Y.x-X.x)/l,(Y.y-X.y)/l]; };
  const stack=[s0.a,s0.b];
  while (stack.length){ const nid=stack.pop(), inc=incident(w,nid);
    // twee stukken van dezelfde rechte muur (bijv. na het omzetten, of met een deur ertussen): hoort bij de muur die je sleept
    if (inc.length===2){ const a=inc.find(z=>run.has(z.id)), b=inc.find(z=>!run.has(z.id)); if (!a||!b) continue;
      const da=dir(a,nid), db=dir(b,nid); if (!da||!db) continue; const tol=(opSeg.has(a.id)||opSeg.has(b.id)) ? 0.105 : 0.035;   // ≈ 2°, met een deur ≈ 6°
      if (da[0]*db[0]+da[1]*db[1] < -0.9 && Math.abs(da[0]*db[1]-da[1]*db[0])<=tol){ run.add(b.id); stack.push(other(b,nid)); }
      continue; }
    if (inc.length===3){
      const inRun=inc.filter(z=>run.has(z.id)), cont=inc.filter(z=>!run.has(z.id)&&col(z));
      if (inRun.length===1 && cont.length===1){ const stem=inc.find(z=>z!==inRun[0]&&z!==cont[0]); if (stem && !col(stem)){ run.add(cont[0].id); stack.push(other(cont[0],nid)); continue; } } }
    // knoop met 3 of meer muren (bijv. kruising of korte aanzetjes): rechtdoor gaat mee als precies één muur in het verlengde ligt
    if (inc.length>=3){ const inRun=inc.filter(z=>run.has(z.id)); if (inRun.length!==1) continue; const da=dir(inRun[0],nid); if (!da) continue;
      const cont=inc.filter(z=>{ if (run.has(z.id)) return false; const db=dir(z,nid); return db && da[0]*db[0]+da[1]*db[1] < -0.9 && Math.abs(da[0]*db[1]-da[1]*db[0])<=0.035; });
      if (cont.length===1){ run.add(cont[0].id); stack.push(other(cont[0],nid)); } } }
  return run;
}
function moveWallSel(dx,dy){
  const w=P().walls; if(!w) return; const ids=new Set();
  for (const id of sel){ const s=w.segs.find(x=>x.id===id); if (s){ ids.add(s.a); ids.add(s.b); } else if (w.nodes.some(n=>n.id===id)) ids.add(id); }
  for (const n of w.nodes) if (ids.has(n.id)){ n.x=r1(n.x+dx); n.y=r1(n.y+dy); }
}
function splitMid(s){ const p=P(), N=nmap(p.walls), A=N.get(s.a), B=N.get(s.b); if(!A||!B) return; pushUndo(); const nid=splitAt(p,s.id,(A.x+B.x)/2,(A.y+B.y)/2); if(nid) sel=[nid]; render(); flash('Muur gesplitst. Sleep het nieuwe hoekpunt om een knik te maken.'); }
let scaleAsk = null;   // {sid, txt, pct}: bevestiging in de werkbalk als de schaal veel verandert
function setScaleFrom(s, txt, force){
  const v=parseNum(txt), p=P(), L=segL(nmap(p.walls),s);
  if (!(v>0) || L<1){ flash('Vul de echte lengte in meter in, bijv. 4,50.'); return; }
  const ns=v/L, curS=p.scale||guessMpx(p), pct=Math.round((ns/curS-1)*100);
  if (!force && Math.abs(ns/curS-1)>0.25){ scaleAsk={sid:s.id, txt, pct}; $('#wtb').dataset.key=''; render(); return; }
  scaleAsk=null;
  pushUndo(); p.scale=v/L; render(); flash(`Schaal ingesteld: deze muur is ${v.toFixed(2).replace('.',',')} m. Alle maten staan nu in meters.`);
}
/* ---- deuren/ramen blijven op hun plek als muren meebewegen ----
   capOpenings legt vóór een bewerking de muurstand vast; fixOpenings zet daarna elke opening terug:
   beweegt één uiteinde van de muur, dan blijft de afstand tot het vaste uiteinde gelijk; bewegen beide, dan blijft de
   plek langs de muur gelijk. Geeft de openingen terug die er niet meer in passen (muur te kort). */
function capOpenings(p){
  if (!Array.isArray(p.openings) || !p.walls) return [];
  const N=nmap(p.walls), out=[];
  for (const o of p.openings){ const s=p.walls.segs.find(z=>z.id===o.seg); if (!s) continue; const A=N.get(s.a), B=N.get(s.b); if (!A||!B) continue;
    const L=Math.hypot(B.x-A.x,B.y-A.y); if (L<1) continue;
    out.push({o, s, A0:[A.x,A.y], B0:[B.x,B.y], L0:L, pos0:o.pos}); }
  return out;
}
function fixOpenings(p, cap){
  const N=nmap(p.walls), bad=new Set(), use={};
  for (const r of cap){ const s=r.s, A=N.get(s.a), B=N.get(s.b); if (!A||!B) continue;
    const ma=Math.hypot(A.x-r.A0[0],A.y-r.A0[1])>0.01, mb=Math.hypot(B.x-r.B0[0],B.y-r.B0[1])>0.01;
    if (!ma && !mb){ r.o.pos=r.pos0; continue; }
    const L=Math.hypot(B.x-A.x,B.y-A.y)||1, u=[(B.x-A.x)/L,(B.y-A.y)/L], o=r.o, hw=o.w/2, m=2, c0=r.pos0*r.L0;
    let c;
    if (ma && mb){ const n=[-u[1],u[0]], dn=((A.x-r.A0[0])*n[0]+(A.y-r.A0[1])*n[1]+(B.x-r.B0[0])*n[0]+(B.y-r.B0[1])*n[1])/2;
      const C=[r.A0[0]+(r.B0[0]-r.A0[0])*r.pos0+n[0]*dn, r.A0[1]+(r.B0[1]-r.A0[1])*r.pos0+n[1]*dn]; c=(C[0]-A.x)*u[0]+(C[1]-A.y)*u[1]; }
    else c = mb ? c0 : L-(r.L0-c0);                     // afstand tot het vaste uiteinde houden
    if (L < o.w+2*m) bad.add(o);
    c = L < o.w+2*m ? L/2 : Math.min(L-hw-m, Math.max(hw+m, c));
    o.pos=c/L; use[s.id]=(use[s.id]||0)+o.w+2*m;
    if (use[s.id] > L+0.5) bad.add(o); }
  return [...bad];
}
function wallShiftApply(d, dd){   // muur dd haaks verschuiven; aangesloten muren schuiven in hun eigen richting mee
  for (const it of d.nodes){ let ox, oy;
    if (it.slide){ const f=dd/(it.slide[0]*d.n[0]+it.slide[1]*d.n[1]); ox=it.slide[0]*f; oy=it.slide[1]*f; } else { ox=d.n[0]*dd; oy=d.n[1]*dd; }
    it.n.x=r1(it.x0+ox); it.n.y=r1(it.y0+oy); }
}
let wGrow = 'hi';   // welke kant groeit bij een nieuwe lengte: 'lo' = links/boven, 'hi' = rechts/onder
function segEnds(s, N){ const A=N.get(s.a), B=N.get(s.b), horiz=Math.abs(B.x-A.x)>=Math.abs(B.y-A.y); const aLo = horiz ? A.x<=B.x : A.y<=B.y; return {horiz, lo:aLo?'a':'b', hi:aLo?'b':'a'}; }
function applyLen(s, txt){
  const p=P(); if (!p.walls) return; const v=parseNum(txt);
  if (!(v>0)){ render(); return; }
  if (!p.scale){ setScaleFrom(s, txt); return; }
  const w=p.walls, N=nmap(w), L=segL(N,s); if (L<1) return;
  const target=v/p.scale, delta=target-L; if (Math.abs(delta)*p.scale<0.005){ render(); return; }
  pushUndo(); const cap=capOpenings(p);
  const end=segEnds(s,N)[wGrow], X=N.get(s[end]), O=N.get(end==='a'?s.b:s.a), uX=[(X.x-O.x)/L,(X.y-O.y)/L];
  // aangesloten muur aan die kant: die schuift evenwijdig mee (zoals bij slepen), zodat haakse hoeken haaks blijven
  const others=incident(w,X.id).filter(z=>z!==s).filter(z=>{ const o=N.get(other(z,X.id)), l=Math.hypot(o.x-X.x,o.y-X.y)||1; return Math.abs((o.x-X.x)/l*uX[1]-(o.y-X.y)/l*uX[0])>0.17; });
  let done=false;
  if (others.length){ const d={id:others[0].id}; prepWallDrag(d); const it=d.nodes.find(q=>q.n===X), dn=uX[0]*d.n[0]+uX[1]*d.n[1];
    if (it && !d.free && !d.refuse && Math.abs(dn)>0.97){ wallShiftApply(d, delta/dn); done=true; } }
  if (!done){ X.x=r1(O.x+uX[0]*target); X.y=r1(O.y+uX[1]*target); }
  if (fixOpenings(p, cap).length){ undo(); redoStack.pop(); updateSaveState(); flashWarn('Zo kort past de deur of het raam in deze (of een aangesloten) muur niet meer. Maak de opening eerst smaller.'); return; }
  render();
}

/* ---- Muur-gereedschap ---- */
function wallSnapOpts(ev){ const pts=wdraft?wdraft.pts:[]; return {anchors:pts.length?[pts[pts.length-1]]:[], extra:pts.map((q,i)=>({x:q.x,y:q.y,di:i})), free:ev.altKey}; }
function wallToolMove(ev){
  whover = snapPt(toMapF(ev), wallSnapOpts(ev));
  if (drag && drag.k==='wdraw' && !drag.moved && Math.hypot(ev.clientX-drag.sx, ev.clientY-drag.sy)>6) drag.moved=true;
  renderWallOverlay();
}
function wallToolDown(ev){
  const now=performance.now(), s=snapPt(toMapF(ev), wallSnapOpts(ev));
  if (wdraft && now-wdraft.t<450 && Math.hypot(ev.clientX-wdraft.cx, ev.clientY-wdraft.cy)<8){ finishWall(); return; }   // dubbelklik
  const pt={x:r1(s.x), y:r1(s.y), node:s.node||null, seg:s.seg||null, di:s.di};
  if (!wdraft){ wdraft={pts:[pt]}; drag={k:'wdraw', sx:ev.clientX, sy:ev.clientY, moved:false}; }
  else if (s.di===0 && wdraft.pts.length>=2){ wdraft.pts.push(pt); finishWall(); return; }   // terug op het beginpunt: ruimte gesloten
  else if (s.di!==wdraft.pts.length-1) wdraft.pts.push(pt);
  wdraft.t=now; wdraft.cx=ev.clientX; wdraft.cy=ev.clientY; whover=s;
  renderWallOverlay(); updateHint();
}
function finishWall(keepTool){
  const d=wdraft; wdraft=null; whover=null; let ids=[];
  if (d){ const pts=d.pts.filter((q,i,a)=>i===0 || Math.hypot(q.x-a[i-1].x,q.y-a[i-1].y)>2);
    if (pts.length>=2){ pushUndo(); ids=commitWall(P(), pts, curWallT()); } }
  if (ids.length && keepTool){ setTimeout(()=>flash(`Muur afgerond (${ids.length===1?'1 muur':ids.length+' muren'}); de getekende punten zijn bewaard.`),0); return; }
  if (ids.length){   // klaar: terug naar Selecteren, nieuwe muur geselecteerd (met maat en werkbalk)
    setTool('select'); sel=[ids[ids.length-1]]; render();
    flash(`${ids.length===1?'Muur':ids.length+' muren'} getekend. Nog een muur? Kies weer Muur (of toets M).`);
  } else render();
}

/* ---- selecteren en slepen (gereedschap Selecteren) ---- */
function wallSelectDown(ev){
  if (!wallEdit || !bkOn()) return false;
  const og=ev.target.closest('[data-ogrip]'), wo=ev.target.closest('[data-open]');
  if (og && sel.length===1){ drag={k:'ogrip', id:sel[0], side:og.dataset.ogrip, sx:ev.clientX, sy:ev.clientY, moved:false, q0:toMapF(ev)}; return true; }
  if (wo){ const id=wo.dataset.open, p=P(), o=(p.openings||[]).find(z=>z.id===id); if (!o) return true;
    if (ev.shiftKey){ sel = sel.includes(id) ? sel.filter(x=>x!==id) : sel.concat(id); render(); return true; }
    const g=openGeo(p,o), q=toMapF(ev);
    dismissTip('door'); sel=[id]; drag={k:'open', id, sx:ev.clientX, sy:ev.clientY, moved:false, w0:o.w, off: g ? [g.cx-q[0], g.cy-q[1]] : [0,0]};
    render(); return true; }
  const wn=ev.target.closest('[data-node]'), ws=ev.target.closest('[data-wall]');
  if (!wn && !ws) return false;
  const p=P(); if (!p.walls) return false;
  const q=toMapF(ev), id=(wn||ws).dataset[wn?'node':'wall'];
  if (ev.shiftKey){ sel = sel.includes(id) ? sel.filter(x=>x!==id) : sel.concat(id); render(); return true; }
  if (sel.length>1 && sel.includes(id)){ const m=toMap(ev); drag={k:'move', start:m, last:m, moved:false}; return true; }
  if (wn){
    const n=p.walls.nodes.find(x=>x.id===id); if(!n) return true;
    sel=[id]; drag={k:'node', id, start:q, sx:ev.clientX, sy:ev.clientY, orig:{x:n.x,y:n.y}, moved:false};
    render(); return true;
  }
  // tweede klik kort na een klik op dezelfde muur: splitsen, maar pas bij loslaten en alleen zonder bewegen
  const dbl = !!(lastWallUp && lastWallUp.id===id && performance.now()-lastWallUp.t<450 && Math.hypot(ev.clientX-lastWallUp.cx, ev.clientY-lastWallUp.cy)<6);
  sel=[id]; drag={k:'wall', id, start:q, sx:ev.clientX, sy:ev.clientY, moved:false, dbl};
  render(); return true;
}
let lastWallUp = null;
// dubbelklik-splitsen wordt in wallDragUp herkend (het SVG wordt tussen de klikken vervangen, dus geen native dblclick)
// hoofdrichtingen van dit deel (horizontaal/verticaal en bijv. een scheve hal): hoeken (mod 90°) met ≥ 5 % van alle muurlengte
const _dirFam = new WeakMap();
function straightFams(p){ const W=p.walls; if (!W) return [0]; const key=W.segs.length+'|'+W.nodes.length, c=_dirFam.get(W); if (c && c.key===key) return c.f;
  const N=nmap(W), bins=new Array(90).fill(0); let tot=0;
  for (const s of W.segs){ const A=N.get(s.a), B=N.get(s.b); if (!A||!B) continue; const L=Math.hypot(B.x-A.x,B.y-A.y); const a=((Math.atan2(B.y-A.y,B.x-A.x)*180/Math.PI)%90+90)%90; bins[Math.round(a)%90]+=L; tot+=L; }
  const f=[0]; for (let i=0;i<90;i++){ const v=bins[i]+bins[(i+89)%90]+bins[(i+1)%90]; if (v>=0.05*tot && bins[i]>=bins[(i+89)%90] && bins[i]>=bins[(i+1)%90] && !f.some(x=>Math.min(Math.abs(x-i),90-Math.abs(x-i))<3)) f.push(i); }
  _dirFam.set(W,{key,f}); return f; }
function isStraightDir(p, v){ const a=((Math.atan2(v[1],v[0])*180/Math.PI)%90+90)%90; return straightFams(p).some(x=>Math.min(Math.abs(a-x),90-Math.abs(a-x))<2); }
// muur dd verschuiven, maar niet verder dan tot een deur/raam er nog in past, een aangesloten muur te kort wordt of scheef komt te staan
function shiftWithDoors(d, dd){
  const p=P(), N0=()=>nmap(p.walls);
  const ok=v=>{ wallShiftApply(d, v); if (fixOpenings(p, d.cap).length) return false; const N=N0();
    for (const r of (d.str0||[])){ const A=N.get(r.z.a), B=N.get(r.z.b), v2=[B.x-A.x,B.y-A.y], L2=Math.hypot(...v2), L0=Math.hypot(...r.v);
      if (r.tiny) continue;                                                           // mini-dwarsmuurtje (paar cm): mag omklappen, wordt de knik
      if (L2<3 || (v2[0]*r.v[0]+v2[1]*r.v[1])<=0) return false;                     // muur zou verdwijnen of omklappen
      if (r.straight && !isStraightDir(p, v2) && L0>=3) return false; }               // rechte muur zou scheef komen
    return true; };
  d.blocked=false;
  if (d.refuse){ ok(0); d.blocked=true; return 0; }
  if (!ok(dd) && ok(0)){ let lo=0, hi=dd; for (let i=0;i<16;i++){ const mid=(lo+hi)/2; if (ok(mid)) lo=mid; else hi=mid; } dd=lo; ok(dd); d.blocked=true; }
  else ok(dd);
  return dd;
}
// slepen: standaard beweegt alleen het geselecteerde stuk; ligt de muur ernaast in het verlengde, dan komt er een knik (kort dwarsmuurtje)
let wallWhole = (()=>{ try { return localStorage.getItem('opg-hele-muur')==='1'; } catch(e){ return false; } })();
function colNeighbors(w, s, nid, u, N){ return incident(w,nid).filter(z=>{ if (z===s) return false; const X=N.get(nid), Y=N.get(other(z,nid)); if (!X||!Y) return false; const l=Math.hypot(Y.x-X.x,Y.y-X.y)||1; return Math.abs((Y.x-X.x)/l*u[1]-(Y.y-X.y)/l*u[0])<0.035; }); }
function prepWallDrag(d){
  const w=P().walls; let N=nmap(w); const s=w.segs.find(x=>x.id===d.id), A=N.get(s.a), B=N.get(s.b), L=Math.hypot(B.x-A.x,B.y-A.y)||1;
  d.u=[(B.x-A.x)/L,(B.y-A.y)/L]; d.n=[-d.u[1],d.u[0]]; d.A0={x:A.x,y:A.y}; d.B0={x:B.x,y:B.y}; d.jogs=[];
  if (wallWhole || wallRun(w,s.id).size===1) d.run=wallRun(w,s.id);
  else { d.run=new Set([s.id]);
    for (const end of ['a','b']){ const nid=s[end]; if (!colNeighbors(w,s,nid,d.u,N).length) continue;
      const X=N.get(nid), nn={id:uid('n'), x:X.x, y:X.y}; w.nodes.push(nn); s[end]=nn.id;
      const c={id:uid('w'), a:nid, b:nn.id, t:s.t, _jog:true}; if (s.k) c.k=s.k; w.segs.push(c); d.jogs.push(c.id); }
    N=nmap(w); }
  const rn=new Set(); for (const z of w.segs) if (d.run.has(z.id)){ rn.add(z.a); rn.add(z.b); }
  d.free=[...rn].every(id=>incident(w,id).every(z=>d.run.has(z.id)));   // los stuk muur: vrij verplaatsen
  // Wat schuift mee? Alles wordt evenwijdig verschoven (haaks op de muur). Een aangesloten muur die haaks staat rekt gewoon mee.
  // Een aangesloten muur die recht staat (horizontaal/verticaal of op een hoofdrichting van dit deel) maar niet haaks, en elk
  // verbindingsstukje korter dan ≈ 20 cm, schuift als geheel mee — anders zou er een schuine muur ontstaan. Zo ver als nodig.
  const p_=P(), ppm=1/mpx(p_), tiny=0.2*ppm, dirOf=(z,id)=>{ const n=N.get(id), o=N.get(other(z,id)); const l=Math.hypot(o.x-n.x,o.y-n.y)||1; return [(o.x-n.x)/l,(o.y-n.y)/l,l]; };
  const rigid=new Set(), movers=new Set(rn), queue=[...rn]; d.refuse=false;
  if (!d.free) while (queue.length){ const id=queue.pop();
    for (const z of incident(w,id)){ if (d.run.has(z.id) || rigid.has(z.id) || z._jog) continue; const o=other(z,id); if (movers.has(o)){ rigid.add(z.id); continue; }
      const v=dirOf(z,id), parN=Math.abs(v[0]*d.u[0]+v[1]*d.u[1])<0.035;
      const freeEnd=incident(w,o).length===1 && v[2]<1*ppm;   // kort aanzetje met een los uiteinde (bijv. een dagkant): schuift mee
      // in de stand 'alleen dit stuk' rekt een piepklein dwarsmuurtje gewoon mee (wordt de knik); anders schuift de hele muur erachter mee
      if ((v[2]<tiny && !(!wallWhole && parN)) || freeEnd || (!parN && isStraightDir(p_, v))){ rigid.add(z.id); movers.add(o); queue.push(o); }
      if (movers.size-rn.size>150){ d.refuse=true; queue.length=0; break; } } }
  d.rigid=rigid; d.exN=movers;
  d.nodes=[...movers].map(id=>{ const n=N.get(id); return {n, x0:n.x, y0:n.y, slide:null}; });
  d.stretch=w.segs.filter(z=>!d.run.has(z.id)&&!rigid.has(z.id)&&(movers.has(z.a)||movers.has(z.b)));
  d.str0=d.stretch.filter(z=>!z._jog).map(z=>{ const A=N.get(z.a), B=N.get(z.b), L=Math.hypot(B.x-A.x,B.y-A.y); return {z, v:[B.x-A.x,B.y-A.y], straight:isStraightDir(p_, [B.x-A.x,B.y-A.y]), tiny:L<tiny}; });
  d.cap=capOpenings(P());
}
function wallDragMove(ev){
  const d=drag; if (d.k==='wdraw') return;
  if (!d.moved){ if (Math.hypot(ev.clientX-d.sx, ev.clientY-d.sy)<4) return; pushUndo(); d.moved=true; whov=null; cv.classList.add('wdrag'); $('#wtb').hidden=true; if (d.k==='wall') prepWallDrag(d); dragHintKey=''; dragHint(); dismissTip('wall'); }
  const q=toMapF(ev), p=P(), w=p.walls, N=nmap(w), k=kpx(), thr=10*k;
  if (d.k==='open'||d.k==='ogrip'){ openDragStep(d, q); return; }
  if (d.k==='node'){
    const n=N.get(d.id), inc=incident(w,d.id), anchors=inc.map(s=>N.get(other(s,d.id))).filter(Boolean);
    const s=snapPt([d.orig.x+q[0]-d.start[0], d.orig.y+q[1]-d.start[1]], {anchors, exN:new Set([d.id]), free:ev.altKey});
    if (!d.cap) d.cap=capOpenings(p);
    n.x=r1(s.x); n.y=r1(s.y); d.snap=s;
    if (fixOpenings(p, d.cap).length){ if (d.lastOK){ n.x=d.lastOK.x; n.y=d.lastOK.y; } fixOpenings(p, d.cap); d.blocked=true; } else { d.lastOK={x:n.x,y:n.y}; d.blocked=false; }
    blockedHint(d.blocked);
    wfx={guides:s.guides, rings:(s.node||s.seg)?[[s.x,s.y]]:[], labels:anchors.slice(0,3).map(a=>[a,n,anchors.length===1]), hl:s.seg?[s.seg]:[]};
  } else {
    const dx=q[0]-d.start[0], dy=q[1]-d.start[1], guides=[], rings=[]; d.snapEnd=null;
    if (d.free){
      let mx=dx, my=dy;
      if (!ev.altKey){
        const tries=[d.A0,d.B0].map((P0,i)=>{ const s=snapPt([P0.x+dx,P0.y+dy],{exN:d.exN}); return {s,i,cx:s.x-(P0.x+dx),cy:s.y-(P0.y+dy)}; }).filter(t=>t.cx||t.cy||t.s.node||t.s.seg);
        if (tries.length){ tries.sort((a,b)=>Math.hypot(a.cx,a.cy)-Math.hypot(b.cx,b.cy)); const t=tries[0]; mx+=t.cx; my+=t.cy; guides.push(...t.s.guides);
          if (t.s.node||t.s.seg){ rings.push([t.s.x,t.s.y]); d.snapEnd={end:t.i, s:t.s}; } }
      }
      for (const it of d.nodes){ it.n.x=r1(it.x0+mx); it.n.y=r1(it.y0+my); }
      fixOpenings(p, d.cap);
    } else {
      let dd=dx*d.n[0]+dy*d.n[1];
      d.aligned=false;
      if (!ev.altKey){ let best=null, bd=snapThr(k,p);
        const step=0.10/mpx(p); dd=Math.round(dd/step)*step;   // verschuiving in stappen van 10 cm
        if (!d.lineOnly){ d.lineOnly=new Set(); const has=new Map(); for (const z of w.segs) for (const id of [z.a,z.b]){ const v=has.get(id)||0; has.set(id, v|(isLine(z)?1:2)); } for (const [id,v] of has) if (v===1) d.lineOnly.add(id); }   // lijnen en stippellijnen: geen uitlijnpunten voor muren
        for (const n of w.nodes){ if (d.exN.has(n.id) || d.lineOnly.has(n.id)) continue; const dm=(n.x-d.A0.x)*d.n[0]+(n.y-d.A0.y)*d.n[1]; const e=Math.abs(dm-dd); if (e<bd){ bd=e; best={dm,n}; } }
        if (best){ d.aligned=true; dd=best.dm; const ax=d.A0.x+d.n[0]*dd, ay=d.A0.y+d.n[1]*dd, L=Math.hypot(d.B0.x-d.A0.x,d.B0.y-d.A0.y);
          const tn=(best.n.x-ax)*d.u[0]+(best.n.y-ay)*d.u[1], t0=Math.min(0,tn)-20*k, t1=Math.max(L,tn)+20*k;
          guides.push([ax+d.u[0]*t0, ay+d.u[1]*t0, ax+d.u[0]*t1, ay+d.u[1]*t1]); rings.push([best.n.x,best.n.y]); } }
      dd=shiftWithDoors(d, dd); if (d.blocked) blockedHint(true, d.refuse); else dragHint(d.aligned);
      // verschuiving tonen
      const m0={x:d.A0.x+(d.B0.x-d.A0.x)*0.22, y:d.A0.y+(d.B0.y-d.A0.y)*0.22}, m1={x:m0.x+d.n[0]*dd, y:m0.y+d.n[1]*dd};
      if (Math.abs(dd)>1){ guides.push([m0.x,m0.y,m1.x,m1.y]); }
      d.shift=[m0,m1];
    }
    // één maat: hoe ver de muur verschoven is (de rest zou de kaart vol zetten)
    const labels=[];
    if (d.shift){ const dist=Math.hypot(d.shift[1].x-d.shift[0].x,d.shift[1].y-d.shift[0].y); if (dist>1) labels.push([d.shift[0],d.shift[1],true,'↕ '+fmtM(dist,p)]); }
    wfx={guides, rings, labels, hl:[...d.run].filter(id=>id!==d.id)};
  }
  renderWallLayer();
}
let dragHintKey='';
function dragHint(aligned){ const key=aligned?'a':'s'; if (dragHintKey===key && /Alt/.test($('#hint').textContent)) return; dragHintKey=key;   // Alt-tip vooraan: blijft zichtbaar op één regel
  $('#hint').innerHTML = aligned ? `<span><kbd>Alt</kbd> ingedrukt = vrij slepen</span><span><b style="color:#e5337a">Uitgelijnd</b> op een andere muur (roze lijn)</span><span class="r">${esc(P().name)}</span>`
    : `<span><kbd>Alt</kbd> ingedrukt = vrij slepen · <kbd>Esc</kbd> = terug</span><span>Lijnt uit op muren, stappen van 10 cm</span><span class="r">${esc(P().name)}</span>`; }
function blockedHint(on, refuse){ if (on) $('#hint').innerHTML=`<b style="color:var(--warn)">⚠ ${refuse ? 'Zit aan te veel muren vast: sleep een kortere muur of een hoekpunt.' : 'Verder kan niet: een deur past dan niet of een aangesloten muur wordt te kort/scheef.'}</b><span><kbd>Alt</kbd> = niet uitlijnen</span><span class="r">${esc(P().name)}</span>`; }
function wallDragUp(ev, d){
  cv.classList.remove('wdrag');
  if (d.blocked) setTimeout(()=>flashWarn(d.refuse ? 'Deze muur kan niet recht verschoven worden zonder andere muren scheef te zetten.' : 'De muur is gestopt: verder past een deur niet meer, of wordt een aangesloten muur te kort of scheef.'),0);
  if (d.k==='open'||d.k==='ogrip'){ render(); return; }
  if (d.k==='wdraw'){
    if (d.moved && wdraft && wdraft.pts.length===1 && whover){ const s=whover; wdraft.pts.push({x:r1(s.x),y:r1(s.y),node:s.node||null,seg:s.seg||null,di:s.di}); finishWall(); }
    return;
  }
  if (d.k==='wall' && !d.moved){
    if (d.dbl){ lastWallUp=null; const p=P(), q=toMapF(ev); pushUndo(); const nid=splitAt(p, d.id, q[0], q[1]); if (nid) sel=[nid]; render(); flash('Muur gesplitst. Sleep het nieuwe hoekpunt om een knik te maken.'); return; }
    lastWallUp={id:d.id, t:performance.now(), cx:ev.clientX, cy:ev.clientY};
  } else lastWallUp=null;
  if (d.moved){
    const p=P(), w=p.walls;
    if (d.k==='wall' && d.jogs && d.jogs.length){ const N=nmap(w);   // knikjes van 0 lang weer opruimen, de rest houden
      for (const id of d.jogs){ const c=w.segs.find(z=>z.id===id); if (!c) continue; delete c._jog; const A=N.get(c.a), B=N.get(c.b);
        if (A && B && Math.hypot(B.x-A.x,B.y-A.y)<1){ w.segs=w.segs.filter(z=>z!==c); mergeNode(p, c.b, c.a); } } }
    if (d.k==='wall'){ const N=nmap(w);   // een knik die weer recht is getrokken: het muurtje van 0 lang verdwijnt
      for (const c of w.segs.slice()){ const A=N.get(c.a), B=N.get(c.b); if (A && B && c.a!==c.b && Math.hypot(B.x-A.x,B.y-A.y)<1 && w.segs.includes(c)){ w.segs=w.segs.filter(z=>z!==c); mergeNode(p, c.b, c.a); } } }
    if (d.k==='node' && d.snap){
      if (d.snap.node){ mergeNode(p,d.id,d.snap.node); sel=[d.snap.node]; }
      else if (d.snap.seg){ const n=w.nodes.find(x=>x.id===d.id), nid=splitAt(p,d.snap.seg,n.x,n.y); if (nid){ mergeNode(p,d.id,nid); sel=[nid]; } }
    }
    if (d.k==='wall' && d.free && d.snapEnd){   // los stuk muur vastgeklikt aan een hoekpunt of muur
      const s=w.segs.find(x=>x.id===d.id), end=d.snapEnd.end===0?s.a:s.b, t=d.snapEnd.s;
      if (t.node) mergeNode(p,end,t.node);
      else if (t.seg){ const n=w.nodes.find(x=>x.id===end), nid=splitAt(p,t.seg,n.x,n.y); if (nid) mergeNode(p,end,nid); }
    }
  }
  wfx=null; render();
}

/* ---- zwevende werkbalk naast de geselecteerde muur / hoek ---- */
function placeWallToolbar(){
  const tb=$('#wtb'); if (!tb) return;
  const p=P(), one=(tool==='select' && sel.length===1 && !(drag && drag.moved)) ? findEl(sel[0]) : [null,null];
  const kind=one[0];
  if (kind==='objects'){ placeObjToolbar(tb, one[1], p); return; }
  if (!['segs','nodes','openings'].includes(kind) || !p.walls){ scaleAsk=null; tb.hidden=true; tb.dataset.key=''; return; }
  const w=p.walls, N=nmap(w), e=one[1];
  const og = kind==='openings' ? openGeo(p,e,N) : null; if (kind==='openings' && !og){ tb.hidden=true; return; }
  if (kind!=='segs' || !scaleAsk || scaleAsk.sid!==e.id) scaleAsk=null;
  const key=(scaleAsk?'ask'+scaleAsk.pct:'')+kind+e.id+'|'+(p.scale||0)+'|'+wGrow+'|'+(kind==='segs' ? r1(segL(N,e)) : kind==='nodes' ? incident(w,e.id).length : [r1(e.w),e.t,e.flip,e.mirror,e.seg].join());
  const editing = document.activeElement && document.activeElement.tagName==='INPUT' && tb.contains(document.activeElement);
  if (tb.dataset.key!==key && !editing){ tb.innerHTML = kind==='segs' ? (scaleAsk ? wtbScaleAskHTML(scaleAsk) : wtbSegHTML(e,p,N)) : kind==='nodes' ? wtbNodeHTML(e,w) : wtbOpenHTML(e,p); tb.dataset.key=key; bindWtb(e); }
  tb.hidden=false;
  if (kind==='openings'){ placeOpenToolbar(tb, e, p, N, og); return; }
  const ctm=mapCTM(), sr=$('#stage').getBoundingClientRect(), k=kpx();
  const sp=(x,y)=>{ const pt=cv.createSVGPoint(); pt.x=x; pt.y=y; const r=pt.matrixTransform(ctm); return [r.x-sr.left, r.y-sr.top]; };
  const bw=tb.offsetWidth, bh=tb.offsetHeight; let left, top;
  if (kind==='segs' || kind==='openings'){
    const s = kind==='segs' ? e : og.s, A=N.get(s.a), B=N.get(s.b), a=sp(A.x,A.y), b=sp(B.x,B.y);
    const m = kind==='segs' ? [(a[0]+b[0])/2,(a[1]+b[1])/2] : sp(og.cx, og.cy);
    let half=(s.t||WALL_T.binnen)/2/k + (kind==='openings' ? 6 : 0);
    if (kind==='openings' && e.t!=='raam'){   // werkbalk aan de kant waar de deur níet draait
      const sd=e.flip?1:-1, nScr=[og.n[0]*sd, og.n[1]*sd];
      if (Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1])){ left=m[0]-bw/2; top = nScr[1]<0 ? m[1]-half-34-bh : m[1]+half+34; }
      else { top=m[1]-bh/2; left = nScr[0]<0 ? m[0]-half-34-bw : m[0]+half+34; }
    } else if (Math.abs(b[0]-a[0])>=Math.abs(b[1]-a[1])){ left=m[0]-bw/2; top=m[1]-half-18-bh; if (top<8) top=m[1]+half+18; }
    else { left=m[0]+half+18; top=m[1]-bh/2; if (left+bw>sr.width-60) left=m[0]-half-18-bw; }
  } else { const m=sp(e.x,e.y); left=m[0]-bw/2; top=m[1]-bh-24; if (top<8) top=m[1]+24; }
  tb.style.left=Math.round(Math.min(Math.max(8,left), sr.width-bw-60))+'px';
  tb.style.top=Math.round(Math.min(Math.max(8,top), sr.height-bh-40))+'px';
}
function lenVal(L,p){ return p.scale ? (L*p.scale).toFixed(2).replace('.',',') : (L*guessMpx(p)).toFixed(2).replace('.',','); }
function wtbScaleAskHTML(a){ return `<div class="tl" style="white-space:normal;max-width:330px"><b>Alle maten veranderen ${a.pct>0?'+':''}${a.pct}%</b><span>Klopt ${esc(String(a.txt).trim())} m voor de hele muur? Het aangeklikte stuk kan maar een deel van de muur zijn.</span></div>
    <button data-sc="ok" title="Schaal instellen met deze lengte"><svg viewBox="0 0 24 24"><path d="M4 12l5 5 11-11" fill="none" stroke="currentColor" stroke-width="2.4"/></svg><span>Ja, instellen</span></button>
    <button data-sc="no" class="del" title="Niets veranderen">${IC_DEL.replace('M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6','M6 6l12 12M18 6L6 18')}<span>Annuleren</span></button>`; }
function wtbSegHTML(s,p,N){
  const L=segL(N,s);
  const E=segEnds(s,N), lo=E.horiz?'links':'boven', hi=E.horiz?'rechts':'onder';
  const gb=(k,ic,t)=>`<button class="grow ${wGrow===k?'on':''}" data-grow="${k}" title="${t}">${ic}</button>`;
  return `<div class="len"><div>${p.scale?gb('lo','⇤',`Nieuwe lengte: ${lo} verlengen/inkorten`):''}<input id="wtbLen" inputmode="decimal" autocomplete="off" class="${p.scale?'':'est'}" value="${lenVal(L,p)}" title="${p.scale?'Typ een nieuwe lengte en druk op Enter':'Geschatte lengte ('+cmTxt(p)+'). Weet je de echte lengte? Typ die en druk op Enter: dan wordt de schaal ingesteld en kloppen alle maten.'}"><span>m</span>${p.scale?gb('hi','⇥',`Nieuwe lengte: ${hi} verlengen/inkorten`):''}</div><small class="${p.scale?'':'est'}">${p.scale?`lengte · groeit naar ${wGrow==='lo'?lo:hi}`:'≈ geschat · typ echte maat'}</small></div>
    ${incident(p.walls, s.a).length+incident(p.walls, s.b).length>2 ? `<button data-w="whole" class="${wallWhole?'on':''}" title="${wallWhole?'Slepen verschuift nu de hele rechte muur. Klik: alleen dit stuk.':'Slepen verschuift nu alleen dit stuk (met een knik). Klik: de hele rechte muur.'}"><svg viewBox="0 0 24 24"><path d="M2 12h20" stroke="currentColor" stroke-width="${wallWhole?3.4:1.4}"/><path d="M8 12h8" stroke="currentColor" stroke-width="3.4"/><path d="M12 3v5M10 6l2 2 2-2" fill="none" stroke="currentColor" stroke-width="1.6"/></svg><span>Slepen: ${wallWhole?'hele muur':'dit stuk'}</span><small class="cap">klik → ${wallWhole?'dit stuk':'hele muur'}</small></button>` : ''}
    <button data-w="split" title="Muur in tweeën splitsen (of dubbelklik op de muur)">${IC_SPLIT}<span>Splitsen</span></button>
    <button data-w="del" class="del" title="Muur verwijderen (Delete)">${IC_DEL}<span>Verwijderen</span></button>`;
}
function nodeCount(c){ return c===1 ? '1 muur eindigt hier' : `${c} muren komen hier samen`; }
function wtbNodeHTML(n,w){
  const c=incident(w,n.id).length, [a1,a2]=nodeActions(w,n.id);
  return `<div class="tl"><b>Hoekpunt</b><span>${c} ${c===1?'muur':'muren'}</span></div>
    <button data-w="${a1[0]}" class="${a2?'':'del'}" title="${esc(a1[2])}">${a2?'<svg viewBox="0 0 24 24"><path d="M3 12h6M15 12h6" stroke="currentColor" stroke-width="3"/><path d="M10 8l-2 4 2 4M14 8l2 4-2 4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>':IC_DEL}<span>${a1[1]}</span></button>
    ${a2?`<span class="sec2"><button data-w="${a2[0]}" class="del" title="${esc(a2[2])}">${IC_DEL}<span>${a2[1]}</span></button></span>`:''}`;
}
function bindWtb(e){
  const tb=$('#wtb');
  tb.querySelectorAll('[data-w]').forEach(b=>b.onclick=()=>{ const a=b.dataset.w; if (a==='del') delSel(); if (a==='delwalls') delNodeWalls(e.id); if (a==='split') splitMid(e); if (a==='dup') duplicate(); if (a==='oflip'||a==='omirror') flipOpening(e, a==='oflip'?'flip':'mirror');
    if (a==='whole'){ wallWhole=!wallWhole; try { localStorage.setItem('opg-hele-muur', wallWhole?'1':'0'); } catch(e_){} tb.dataset.key=''; placeWallToolbar(); flash(wallWhole ? 'Slepen verschuift nu de hele rechte muur.' : 'Slepen verschuift nu alleen het stuk dat je selecteert; de rest van de muur blijft staan.'); } });
  tb.querySelectorAll('[data-sc]').forEach(b=>b.onclick=()=>{ const a=scaleAsk; scaleAsk=null; tb.dataset.key=''; if (b.dataset.sc==='ok' && a) setScaleFrom(e, a.txt, true); else { render(); flash('Schaal niet veranderd.'); } });
  tb.querySelectorAll('[data-grow]').forEach(b=>b.onclick=()=>{ wGrow=b.dataset.grow; tb.dataset.key=''; placeWallToolbar(); });
  const ot=tb.querySelector('#wtbOT'); if (ot) ot.onchange=()=>{ tb.dataset.key=''; setOpenType(e, ot.value); };
  const ow=tb.querySelector('#wtbOW');
  if (ow){ const v0=ow.value; ow.onfocus=()=>ow.select();
    ow.onkeydown=ev=>{ if (ev.key==='Enter'){ ev.preventDefault(); ev.stopPropagation(); ow.blur(); } else if (ev.key==='Escape'){ ev.stopPropagation(); ow.value=v0; ow.blur(); } };
    ow.onchange=()=>{ tb.dataset.key=''; setOpenWidth(e, ow.value); }; ow.onblur=()=>setTimeout(placeWallToolbar,0); }
  const inp=tb.querySelector('#wtbLen');
  if (inp){ const v0=inp.value;
    inp.onfocus=()=>inp.select();
    inp.onkeydown=ev=>{ if (ev.key==='Enter'){ ev.preventDefault(); ev.stopPropagation(); inp.blur(); } else if (ev.key==='Escape'){ ev.stopPropagation(); inp.value=v0; inp.blur(); } };
    inp.onchange=()=>{ tb.dataset.key=''; applyLen(e, inp.value); };
    inp.onblur=()=>{ setTimeout(placeWallToolbar,0); }; }
}

/* ---- eigenschappenpaneel ---- */
function scaleTxt(p){ return `1 kaartpixel = ${(p.scale*100).toFixed(1).replace('.',',')} cm`; }
function wallOverviewHTML(p){
  const n=p.walls&&p.walls.segs ? p.walls.segs.length : 0;
  return fold('walls', `Muren (${n})`, `
    <p class="muted" style="margin:0 0 6px">${n && !wallEdit ? 'De muren staan op slot. Zet links <b>Muren en deuren bewerken</b> aan om ze te verschuiven.' : n ? 'Klik een muur voor lengte, splitsen en verwijderen, of sleep hem meteen naar een nieuwe plek.' : 'Nog geen bewerkbare muren. Kies links <b>Muur</b> om er een te tekenen.'}</p>
    <label class="check" style="margin:0 0 8px"><input type="checkbox" id="pFade" ${fadeUnder?'checked':''}> Tekening grijs tijdens bewerken (machines, lijnen en stippellijnen; muren vallen beter op). Grijs afdrukken stel je in bij Instellingen.</label>
    <p class="muted" style="margin:0">Maten: ${p.scale ? scaleTxt(p) : `<b>geschat</b> (${cmTxt(p)}). Typ bij één muur de echte lengte om de schaal vast te leggen.`}</p>`);
}
// buitenmuur = ligt op de buitenrand van het gebouw: vanaf de muur haaks naar één kant (op 3 plekken) kom je geen andere muur meer tegen
function isOuterWall(p, s){ const w=p.walls, N=nmap(w), A=N.get(s.a), B=N.get(s.b); if (!A||!B) return false; const L=Math.hypot(B.x-A.x,B.y-A.y)||1, n=[-(B.y-A.y)/L,(B.x-A.x)/L], far=Math.hypot(p.w,p.h)*2;
  const cross=(a,b,c,d)=>{ const o=(p_,q,r)=>(q[0]-p_[0])*(r[1]-p_[1])-(q[1]-p_[1])*(r[0]-p_[0]); return o(a,b,c)*o(a,b,d)<0 && o(c,d,a)*o(c,d,b)<0; };
  for (const sg of [1,-1]){ let free=true;
    for (const f of [0.25,0.5,0.75]){ const st=[A.x+(B.x-A.x)*f+n[0]*sg*((s.t||WALL_T.binnen)/2+2), A.y+(B.y-A.y)*f+n[1]*sg*((s.t||WALL_T.binnen)/2+2)], en=[st[0]+n[0]*sg*far, st[1]+n[1]*sg*far];
      if (w.segs.some(z=>{ if (z===s) return false; const P1=N.get(z.a), P2=N.get(z.b); return P1&&P2 && cross(st,en,[P1.x,P1.y],[P2.x,P2.y]); })){ free=false; break; } }
    if (free) return true; }
  return false; }
function propWall(s){
  const p=P(), L=segL(nmap(p.walls),s), t=s.t||WALL_T.binnen, tb=wallTOf(p,'binnen'), tu=wallTOf(p,'buiten'), near=(a,b)=>Math.abs(a-b)<=Math.max(1,b*0.15);
  const sch=isLine(s), kind = sch ? LINE_K[s.k].n : isOuterWall(p, s) ? 'Buitenmuur' : (t>=(tb+tu)/2 ? 'Binnenwand (dik)' : 'Binnenwand');
  const cm = Math.round(t*mpx(p)*100);
  return `<div class="sec"><div class="selhead">${WALL_ICON}<div><b>${sch?LINE_K[s.k].n:'Muur'}</b><small>${kind} · ${fmtM(L,p)}</small></div></div>
    <p class="note">Sleep de muur om hem te verplaatsen; aangesloten muren rekken mee. Sleep een hoekpunt (bolletje) om een hoek te verplaatsen. Dubbelklik op de muur om hem te splitsen.</p>
    <div class="field" style="margin-top:10px"><label>Soort</label><div class="seg" style="flex-wrap:wrap"><button data-wt="${tb}" data-wk="" class="${!sch&&near(t,tb)?'on':''}">Binnenwand</button><button data-wt="${tu}" data-wk="" class="${!sch&&near(t,tu)?'on':''}">Buitenmuur (dik)</button>${LINE_ORDER.map(kk=>`<button data-wt="${WALL_T.lijn}" data-wk="${kk}" class="${s.k===kk?'on':''}">${LINE_K[kk].n}</button>`).join('')}</div>
      ${sch ? `<span class="muted">${LINE_K[s.k].d}</span>` : `<div class="row" style="align-items:center;gap:6px;margin-top:6px"><label for="pWallCm" style="margin:0">Dikte</label><input type="number" id="pWallCm" min="3" max="100" step="1" value="${cm}" style="width:70px"><span>cm${p.scale?'':' (geschat)'}${sel.length>1?` · geldt voor alle ${sel.length} geselecteerde muren`:''}</span></div>`}</div>
    <div class="row"><button class="btn" data-a="wsplit">Splitsen</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>
  <div class="sec"><h3>Lengte en schaal</h3>
    ${p.scale ? `<p class="muted" style="margin-top:0">Schaal: ${scaleTxt(p)}. Een andere lengte typ je in het veld bij de muur.</p><button class="btn" data-a="wrescale">Schaal opnieuw instellen</button>`
              : `<p class="note" style="margin:0">Maten zijn nu <b>geschat</b>. Weet je hoe lang deze muur echt is (gemeten of van de bouwtekening)? Typ die lengte in het veld bij de muur en druk op Enter; daarna kloppen alle maten van ${esc(p.name)}.</p>`}
  </div>`;
}
function propNode(n){
  const w=P().walls, c=incident(w,n.id).length, [a1,a2]=nodeActions(w,n.id);
  return `<div class="sec"><div class="selhead"><svg viewBox="0 0 24 24"><path d="M5 20V6h15" fill="none" stroke="#333" stroke-width="3.4"/><circle cx="5" cy="6" r="3.8" fill="#1e66f5" stroke="#fff" stroke-width="1.4"/></svg><div><b>Hoekpunt</b><small>${nodeCount(c)}</small></div></div>
    <p class="note">Sleep de blauwe bol om de hoek te verplaatsen; de muren rekken mee. Laat los op een ander hoekpunt of op een muur om ze aan elkaar vast te maken.</p>
    <div class="row" style="margin-top:10px"><button class="btn ${a2?'':'danger'}" data-a="del" title="${esc(a1[2])}">${a1[1]}</button>${a2?`<button class="btn danger" data-a="delwalls" title="${esc(a2[2])}">${a2[1]}</button>`:''}</div></div>`;
}
function bindWallProps(e){
  const el=$('#props'), p=P();
  el.querySelectorAll('[data-wt]').forEach(b=>b.onclick=()=>{ pushUndo(); for (const id of (sel.length>1?sel:[e.id])){ const [kk,z]=findEl(id); if (kk!=='segs') continue; z.t=+b.dataset.wt; if (b.dataset.wk) z.k=b.dataset.wk; else delete z.k; } render(); });
  const sp=el.querySelector('[data-a="wsplit"]'); if (sp) sp.onclick=()=>splitMid(e);
  const wc=el.querySelector('#pWallCm'); if (wc) wc.onchange=()=>{ const v=+wc.value; if (!(v>0)) return; pushUndo(); const t=r1(v/100/mpx(p)); for (const id of (sel.length>1?sel:[e.id])){ const [kk,z]=findEl(id); if (kk==='segs' && !isLine(z)) z.t=t; } render(); };
  const dw=el.querySelector('[data-a="delwalls"]'); if (dw) dw.onclick=()=>delNodeWalls(e.id);
  const rs=el.querySelector('[data-a="wrescale"]'); if (rs) rs.onclick=()=>{ pushUndo(); delete p.scale; render(); const i=$('#wtbLen'); if (i){ i.focus(); i.select(); } flash('Typ de echte lengte van deze muur in het veld bij de muur en druk op Enter.'); };
}
function renderBuildOpts(){
  const el=$('#buildOpts'); if (!el) return;
  const on=k=>!wallK && wallKind===k ? 'on' : '';   // muren; lijnsoorten hieronder
  el.innerHTML = tool==='wall' ? `<div class="wopts"><span>Soort nieuwe muur</span><div class="seg" style="flex-wrap:wrap"><button data-nwkind="binnen" class="${on('binnen')}">Binnenwand <small>${Math.round(WALL_M.binnen*100)} cm</small></button><button data-nwkind="buiten" class="${on('buiten')}">Buitenmuur <small>${Math.round(WALL_M.buiten*100)} cm</small></button>${LINE_ORDER.map(kk=>`<button data-nwk="${kk}" class="${wallK===kk?'on':''}">${LINE_K[kk].n}</button>`).join('')}</div></div>` : '';
  el.querySelectorAll('[data-nwkind]').forEach(b=>b.onclick=()=>{ wallKind=b.dataset.nwkind; wallK=''; renderBuildOpts(); renderWallOverlay(); renderTools(); });
  el.querySelectorAll('[data-nwk]').forEach(b=>b.onclick=()=>{ wallK=b.dataset.nwk; renderBuildOpts(); renderWallOverlay(); renderTools(); });
}
cv.addEventListener('pointerleave', ()=>{ if (drag) return; if ((tool==='wall' && whover) || whov || xhov || (objGhost && tool.startsWith('obj:'))){ whover=null; whov=null; xhov=null; if (tool.startsWith('obj:')) objGhost=null; renderWallOverlay(); } });

/* =====================================================================
   DEUREN EN RAMEN – part.openings = [{id, seg, t, pos (0..1 midden langs seg a→b), w, flip (draaikant), mirror (scharnierkant)}]
   ===================================================================== */
const OPEN_T = { deur:{n:'Deur', m:0.9}, dubbele_deur:{n:'Dubbele deur', m:1.6}, schuifdeur:{n:'Schuifdeur', m:1.2}, roldeur:{n:'Roldeur', m:4.0}, roldeur_deur:{n:'Roldeur met loopdeur', m:4.0}, raam:{n:'Raam', m:1.2} };
const OPEN_ORDER = ['deur','dubbele_deur','schuifdeur','roldeur','roldeur_deur','raam'];
const isRol = t => t==='roldeur' || t==='roldeur_deur';
// roldeur: rolkast aan de binnenkant (diepte ≈ 12% van de breedte, minstens anderhalve muurdikte)
function rolDepth(o, T){ return Math.max(T*1.5, o.w*0.12); }
function loopW(o){ return Math.min(o.w*0.4, Math.max(o.w*0.22, 0.95/mpx())); }   // ≈ 0,95 m, maar past altijd in het luik
const OPEN_IC = {
  deur:'<path d="M2 22H12M30 22H44" stroke="currentColor" stroke-width="3.4"/><path d="M12 22V4" stroke="currentColor" stroke-width="2"/><path d="M12 4A18 18 0 0 1 30 22" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  dubbele_deur:'<path d="M1 22H8M38 22H45" stroke="currentColor" stroke-width="3.4"/><path d="M8 22V7M38 22V7" stroke="currentColor" stroke-width="2"/><path d="M8 7A15 15 0 0 1 23 22M38 7A15 15 0 0 0 23 22" fill="none" stroke="currentColor" stroke-width="1.2"/>',
  schuifdeur:'<path d="M2 22H12M34 22H44" stroke="currentColor" stroke-width="3.4"/><rect x="12" y="19" width="13" height="3" fill="currentColor"/><rect x="21" y="22" width="13" height="3" fill="currentColor"/><path d="M16 13H30M26 9.5L30 13L26 16.5" fill="none" stroke="currentColor" stroke-width="1.6"/>',
  roldeur:'<path d="M1 14H6M40 14H45" stroke="currentColor" stroke-width="3.4"/><path d="M6 14H40" stroke="currentColor" stroke-width="1.6"/><rect x="6" y="16.5" width="34" height="6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.6 1.8"/>',
  roldeur_deur:'<path d="M1 14H6M40 14H45" stroke="currentColor" stroke-width="3.4"/><path d="M6 14H40" stroke="currentColor" stroke-width="1.6"/><rect x="6" y="16.5" width="34" height="6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.6 1.8"/><path d="M9 14V4" stroke="currentColor" stroke-width="1.8"/><path d="M9 4A10 10 0 0 1 19 14" fill="none" stroke="currentColor" stroke-width="1.1"/>',
  raam:'<path d="M2 22H12M34 22H44" stroke="currentColor" stroke-width="3.4"/><path d="M12 20.3H34M12 23.7H34" stroke="currentColor" stroke-width="1.2"/><path d="M12 20V24M34 20V24" stroke="currentColor" stroke-width="1.6"/>',
};
const IC_DUP = '<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 5H6a2 2 0 00-2 2v9" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const IC_FLIP = '<svg viewBox="0 0 24 24"><path d="M3 12h18" stroke="currentColor" stroke-width="2.6"/><path d="M8 3v6M5.5 6.5L8 9l2.5-2.5M16 21v-6M13.5 17.5L16 15l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>';
const IC_MIRROR = '<svg viewBox="0 0 24 24"><path d="M12 3v18" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2 2"/><path d="M9 7L4 12l5 5M15 7l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
let openGhost = null;    // voorbeeld tijdens plaatsen: {o, ok}
let dragOpenType = null; // type dat uit de catalogus wordt gesleept
function openIcon(t, cls=''){ return `<svg viewBox="0 0 46 26" class="wide ${cls}">${OPEN_IC[t]}</svg>`; }
function pxPerM(p){ return 1/mpx(p); }
function openGeo(p, o, N){
  const w=p.walls; if (!w) return null; const s=w.segs.find(z=>z.id===o.seg); if (!s) return null; N=N||nmap(w);
  const A=N.get(s.a), B=N.get(s.b); if (!A||!B) return null; const L=Math.hypot(B.x-A.x,B.y-A.y); if (L<1) return null;
  const u=[(B.x-A.x)/L,(B.y-A.y)/L];
  return {s,A,B,L,u,n:[-u[1],u[0]], cx:A.x+u[0]*o.pos*L, cy:A.y+u[1]*o.pos*L, ang:Math.atan2(u[1],u[0])*180/Math.PI};
}
// tekening in lokale coördinaten: x langs de muur, y = draaikant (positief = links van a→b)
// de muur zelf wordt uitgespaard met een masker (wallsInner), zodat de onderlegger (bijv. een groene vluchtroute) in de deuropening zichtbaar blijft
function openingGlyph(o, T, sw, col, hit, ghost){
  const hw=o.w/2, ht=T/2, c=col, sx=o.mirror?-1:1, sy=o.flip?-1:1;
  let h = ghost ? `<rect x="${r1(-hw)}" y="${r1(-ht-0.8)}" width="${r1(o.w)}" height="${r1(T+1.6)}" fill="#fff" fill-opacity=".6"/>` : '';
  h+=`<path d="M${r1(-hw)} ${r1(-ht)}V${r1(ht)}M${r1(hw)} ${r1(-ht)}V${r1(ht)}" stroke="${c}" stroke-width="${sw}"/>`;
  let g='', hy0=-ht-4*sw, hy1=ht+4*sw;
  if (o.t==='raam'){ g=`<path d="M${r1(-hw)} ${r1(-ht*0.42)}H${r1(hw)}M${r1(-hw)} ${r1(ht*0.42)}H${r1(hw)}" stroke="${c}" stroke-width="${r1(sw*0.75)}"/>`; }
  else if (o.t==='schuifdeur'){ const pt=Math.max(T*0.32, sw*1.4), ay=ht+pt*2.2, ah=Math.max(pt*1.2,3);
    g=`<rect x="${r1(-hw)}" y="${r1(-pt)}" width="${r1(o.w*0.58)}" height="${r1(pt)}" fill="${c}"/><rect x="${r1(hw-o.w*0.58)}" y="0" width="${r1(o.w*0.58)}" height="${r1(pt)}" fill="${c}"/>`
     +`<path d="M${r1(-hw*0.5)} ${r1(ay)}H${r1(hw*0.5)}M${r1(hw*0.5-ah)} ${r1(ay-ah)}L${r1(hw*0.5)} ${r1(ay)}L${r1(hw*0.5-ah)} ${r1(ay+ah)}" fill="none" stroke="${c}" stroke-width="${r1(sw*0.8)}"/>`; hy1=ay+ah+2; }
  else if (isRol(o.t)){ const D=rolDepth(o,T), dl=r1(Math.max(sw*2.6,3)), dg=r1(Math.max(sw*1.8,2));
    g=`<path d="M${r1(-hw)} 0H${r1(hw)}" stroke="${c}" stroke-width="${r1(sw*1.3)}"/>`
     +`<rect x="${r1(-hw)}" y="${r1(ht)}" width="${r1(o.w)}" height="${r1(D)}" fill="none" stroke="${c}" stroke-width="${r1(sw*0.7)}" stroke-dasharray="${dl} ${dg}"/>`; hy1=ht+D;
    if (o.t==='roldeur_deur'){ const dw=loopW(o), x0=-hw+o.w*0.08;   // loopdeur in het rolluik, draait naar de kant zonder rolkast
      g+=`<path d="M${r1(x0)} 0V${r1(-dw)}" stroke="${c}" stroke-width="${r1(sw*1.5)}"/><path d="M${r1(x0)} ${r1(-dw)}A${r1(dw)} ${r1(dw)} 0 0 1 ${r1(x0+dw)} 0" fill="none" stroke="${c}" stroke-width="${r1(sw*0.85)}"/>`; hy0=Math.min(hy0,-dw-2); } }
  else if (o.t==='dubbele_deur'){
    g=`<path d="M${r1(-hw)} ${r1(ht)}V${r1(ht+hw)}M${r1(hw)} ${r1(ht)}V${r1(ht+hw)}" stroke="${c}" stroke-width="${r1(sw*1.5)}"/>`
     +`<path d="M${r1(-hw)} ${r1(ht+hw)}A${r1(hw)} ${r1(hw)} 0 0 0 0 ${r1(ht)}M${r1(hw)} ${r1(ht+hw)}A${r1(hw)} ${r1(hw)} 0 0 1 0 ${r1(ht)}" fill="none" stroke="${c}" stroke-width="${r1(sw*0.85)}"/>`; hy1=ht+hw; }
  else { // deur: scharnier bij x=-hw
    g=`<path d="M${r1(-hw)} ${r1(ht)}V${r1(ht+o.w)}" stroke="${c}" stroke-width="${r1(sw*1.5)}"/><path d="M${r1(-hw)} ${r1(ht+o.w)}A${r1(o.w)} ${r1(o.w)} 0 0 0 ${r1(hw)} ${r1(ht)}" fill="none" stroke="${c}" stroke-width="${r1(sw*0.85)}"/>`; hy1=ht+o.w; }
  if (hit) g+=`<rect x="${r1(-hw)}" y="${r1(hy0)}" width="${r1(o.w)}" height="${r1(hy1-hy0)}" fill="transparent"/>`;
  return h+`<g transform="scale(${sx},${sy})">${g}</g>`;
}
function openingAt(p, o, N, ed, col, attrs='', ghost=false){
  const g=openGeo(p,o,N); if (!g) return '';
  const T = ed ? tEff(g.s.t) : (g.s.t||WALL_T.binnen), sw = r1(Math.max(1.4, (g.s.t||WALL_T.binnen)*0.22, ed ? 1.6*kpx() : 0));
  return `<g ${attrs} transform="translate(${r1(g.cx)},${r1(g.cy)}) rotate(${r1(g.ang)})">${openingGlyph(o, T, sw, col, /data-open/.test(attrs), ghost)}</g>`;
}
// zwarte vlakken in het muurmasker: daar wordt de muur weggelaten
function openMaskRects(p, ed){
  if (!Array.isArray(p.openings) || !p.walls) return ''; const N=nmap(p.walls); let h='';
  for (const o of p.openings){ const g=openGeo(p,o,N); if (!g) continue; const T=(ed ? tEff(g.s.t) : (g.s.t||WALL_T.binnen))+4;
    h+=`<rect transform="translate(${r1(g.cx)},${r1(g.cy)}) rotate(${r1(g.ang)})" x="${r1(-o.w/2)}" y="${r1(-T/2)}" width="${r1(o.w)}" height="${r1(T)}" fill="#000"/>`; }
  return h;
}
function wallMask(p, ed){ const id = ed ? 'wm-ed' : 'wm-'+String(p.id).replace(/[^\w-]/g,'');
  return [id, `<mask id="${id}" maskUnits="userSpaceOnUse" x="-20000" y="-20000" width="60000" height="60000"><rect x="-20000" y="-20000" width="60000" height="60000" fill="#fff"/><g class="wmr">${openMaskRects(p, ed)}</g></mask>`]; }
function openingsSVG(p, ed){
  const has = Array.isArray(p.openings) && p.openings.length && p.walls;
  if (!ed) return has ? `<g class="ol">${openingsInner(p,false)}</g>` : '';
  return `<g class="ol">${has?openingsInner(p,true):''}</g>`;
}
function openingsInner(p, ed){
  if (!Array.isArray(p.openings) || !p.walls) return '';
  const N=nmap(p.walls); let h='';
  for (const o of p.openings){ const isSel = ed && sel.includes(o.id);
    h += openingAt(p, o, N, ed, isSel ? '#1e66f5' : (ed ? WALL_ED_FILL : '#000'), ed ? `data-open="${o.id}" style="cursor:move"` : ''); }
  return h;
}
function renderOpenLayer(){ const g=cv.querySelector('#L g.ol'); if (g) g.innerHTML=openingsInner(P(), true); const m=cv.querySelector('#wm-ed .wmr'); if (m) m.innerHTML=openMaskRects(P(), true); }
// maatlijnen van de opening tot de uiteinden van de muur (gegevens: ook gebruikt om de werkbalk er niet overheen te zetten)
function openDimsData(p, o, N, k){
  const g=openGeo(p,o,N); if (!g) return [];
  const c=o.pos*g.L, hw=o.w/2, sd=o.flip?1:-1, off=tEff(g.s.t)/2+15*k, out=[];
  const at=t=>({x:g.A.x+g.u[0]*t+g.n[0]*sd*off, y:g.A.y+g.u[1]*t+g.n[1]*sd*off});
  for (const [t0,t1] of [[0,c-hw],[c+hw,g.L]]){ if (t1-t0<1) continue; const P1=at(t0), P2=at(t1);
    const txt=fmtM(t1-t0,p), fs=11.5*k, tw=txt.length*fs*0.6+10*k, th=fs*1.55;
    out.push({P1,P2,txt,fs,tw,th,mx:(P1.x+P2.x)/2,my:(P1.y+P2.y)/2,g}); }
  return out;
}
function openDims(p, o, N, k){
  let h='';
  for (const d of openDimsData(p,o,N,k)){ const {P1,P2,g}=d, tk=5*k;
    h+=`<path d="M${r1(P1.x)} ${r1(P1.y)}L${r1(P2.x)} ${r1(P2.y)}M${r1(P1.x-g.n[0]*tk)} ${r1(P1.y-g.n[1]*tk)}L${r1(P1.x+g.n[0]*tk)} ${r1(P1.y+g.n[1]*tk)}M${r1(P2.x-g.n[0]*tk)} ${r1(P2.y-g.n[1]*tk)}L${r1(P2.x+g.n[0]*tk)} ${r1(P2.y+g.n[1]*tk)}" stroke="#e5337a" stroke-width="${r1(1.3*k)}" fill="none"/>`;
    h+=`<g transform="translate(${r1(d.mx)},${r1(d.my)})"><rect x="${-d.tw/2}" y="${-d.th/2}" width="${d.tw}" height="${d.th}" rx="${3*k}" fill="#fff" stroke="#e5337a" stroke-width="${k}"/><text y="${d.fs*0.36}" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="${d.fs}" font-weight="600" fill="#9d1d4f">${esc(d.txt)}</text></g>`; }
  return h;
}
function errPill(x, y, txt, k){ const fs=12*k, tw=txt.length*fs*0.58+14*k, th=fs*1.7;
  return `<g transform="translate(${r1(x)},${r1(y-26*k)})"><rect x="${r1(-tw/2)}" y="${r1(-th/2)}" width="${r1(tw)}" height="${r1(th)}" rx="${r1(4*k)}" fill="#c62828"/><text y="${r1(fs*0.36)}" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="${r1(fs)}" font-weight="600" fill="#fff">${esc(txt)}</text></g>`; }
// tijdelijke kopie van het deel met de overbruggende muur (voor het voorbeeld in een bestaand deurgat)
function withBridge(p, g){ return Object.assign({}, p, {walls:{nodes:p.walls.nodes, segs:p.walls.segs.concat([{id:'__gap', a:g.A.id, b:g.B.id, t:g.t}])}}); }
function openOverlaySVG(p, k){
  const w=p.walls; if (!w) return ['',''];
  const N=nmap(w); let h='', grips='';
  if (openGhost && openGhost.err){ const s=w.segs.find(z=>z.id===openGhost.seg);
    if (s){ const A=N.get(s.a), B=N.get(s.b); if (A&&B) h+=`<line x1="${A.x}" y1="${A.y}" x2="${B.x}" y2="${B.y}" stroke="#c62828" stroke-opacity=".45" stroke-width="${r1(Math.max((s.t||WALL_T.binnen)+4*k, 9*k))}" stroke-linecap="round"/>`; }
    h+=errPill(openGhost.x, openGhost.y, openGhost.short||'Past hier niet', k); }
  else if (openGhost && openGhost.bridge){ const g=openGhost.bridge, p2=withBridge(p,g), N2=nmap(p2.walls);
    h+=`<line x1="${g.A.x}" y1="${g.A.y}" x2="${g.B.x}" y2="${g.B.y}" stroke="${WALL_ED_FILL}" stroke-opacity=".35" stroke-width="${r1(tEff(g.t))}"/>`;
    h+=openingAt(p2, openGhost.o, N2, true, '#1e66f5', '', true)+openDims(p2, openGhost.o, N2, k);
    for (const n of [g.A,g.B]) h+=`<circle cx="${n.x}" cy="${n.y}" r="${r1(9*k)}" fill="none" stroke="#e5337a" stroke-width="${r1(2.2*k)}"/>`; }
  else if (openGhost && openGhost.replace){ const g=openGeo(p,openGhost.o,N); h+=openingAt(p, openGhost.o, N, true, '#1e66f5'); if (g) h+=pill(g.cx, g.cy-30*k, `Vervangen door ${OPEN_T[openGhost.o.t].n.toLowerCase()}`, k, true); }
  else if (openGhost && openGhost.o){ h+=openingAt(p, openGhost.o, N, true, '#1e66f5', '', true); h+=openDims(p, openGhost.o, N, k); }
  if (tool==='select' && Array.isArray(p.openings)){
    const one = sel.length===1 ? p.openings.find(o=>o.id===sel[0]) : null;
    if (whov && !drag && !sel.includes(whov)){ const o=p.openings.find(z=>z.id===whov); if (o){ const g=openGeo(p,o,N); if (g){ const hw=o.w/2, a=[g.cx-g.u[0]*hw,g.cy-g.u[1]*hw], b=[g.cx+g.u[0]*hw,g.cy+g.u[1]*hw];
      h+=`<line x1="${r1(a[0])}" y1="${r1(a[1])}" x2="${r1(b[0])}" y2="${r1(b[1])}" stroke="#1e66f5" stroke-opacity=".4" stroke-width="${r1(Math.max(tEff(g.s.t)+4*k, 9*k))}"/>`; } } }
    // geselecteerde opening(en) ook in de bovenste laag: nooit verstopt onder teksten, symbolen of ophanglocaties
    for (const id of sel){ const o=p.openings.find(z=>z.id===id); if (o) h+=openingAt(p, o, N, true, '#1e66f5', 'class="osel"'); }
    if (one){ const g=openGeo(p,one,N); if (g){
      h+=openDims(p, one, N, k);
      const hw=one.w/2;
      for (const [side,sg] of [['a',-1],['b',1]]){ const off=hw+8*k, x=g.cx+g.u[0]*off*sg, y=g.cy+g.u[1]*off*sg;   // altijd zichtbaar, net buiten de stijlen
        grips+=`<circle data-ogrip="${side}" cx="${r1(x)}" cy="${r1(y)}" r="${r1(5.5*k)}" fill="#fff" stroke="#1e66f5" stroke-width="${r1(2.6*k)}" style="cursor:${Math.abs(g.u[0])>Math.abs(g.u[1])?'ew-resize':'ns-resize'}"/>`; } } }
  }
  return [h, grips];
}

/* ---- bestaande deurgaten: twee vrije muureinden recht tegenover elkaar ---- */
const DOOR_GAP = {min:40, max:160};
function doorGaps(p, maxL){
  const W=p.walls; if (!W || !W.segs.length) return [];
  const N=nmap(W), inc=new Map(); for (const s of W.segs){ for (const id of [s.a,s.b]){ if (!inc.has(id)) inc.set(id,[]); inc.get(id).push(s); } }
  const ends=[];   // muureinde = de muur loopt daar niet rechtdoor verder (vrij einde, hoek of T met de dagkant)
  for (const s of W.segs) if (!isLine(s)) for (const [id,o] of [[s.a,s.b],[s.b,s.a]]){ const n=N.get(id), m=N.get(o); if (!n||!m) continue; const L=Math.hypot(n.x-m.x,n.y-m.y); if (L<1) continue;
    const out=[(n.x-m.x)/L,(n.y-m.y)/L];
    if (inc.get(id).some(z=>{ if (z===s) return false; const y=N.get(other(z,id)); if (!y) return false; const l=Math.hypot(y.x-n.x,y.y-n.y)||1; return ((y.x-n.x)*out[0]+(y.y-n.y)*out[1])/l>0.95; })) continue;
    ends.push({n, s, out, t:s.t||WALL_T.binnen}); }
  const cand=[];
  for (let i=0;i<ends.length;i++) for (let j=i+1;j<ends.length;j++){ const e1=ends[i], e2=ends[j]; if (e1.s===e2.s) continue;
    const dx=e2.n.x-e1.n.x, dy=e2.n.y-e1.n.y, L=Math.hypot(dx,dy); if (L<DOOR_GAP.min || L>(maxL||DOOR_GAP.max)) continue;
    const u=[dx/L,dy/L]; if (e1.out[0]*u[0]+e1.out[1]*u[1]<0.985 || -(e2.out[0]*u[0]+e2.out[1]*u[1])<0.985) continue;
    if (Math.abs(dx*e1.out[1]-dy*e1.out[0])>0.6*Math.max(e1.t,e2.t)+2) continue;
    if (W.segs.some(z=>(z.a===e1.n.id&&z.b===e2.n.id)||(z.a===e2.n.id&&z.b===e1.n.id))) continue;
    cand.push({A:e1.n, B:e2.n, L, u, t:Math.max(e1.t,e2.t)}); }
  cand.sort((a,b)=>a.L-b.L); const used=new Set(), out=[];
  for (const c of cand){ if (used.has(c.A.id)||used.has(c.B.id)) continue; used.add(c.A.id); used.add(c.B.id); out.push(c); }
  return out;
}
// gebruikelijke deurbreedte van dit deel: echte 0,9 m als de schaal bekend is, anders zoals de bestaande deuren/deurgaten
function typicalDoorPx(p){ return 0.9/mpx(p); }
// schatting van de schaal per gebouwdeel, zolang er geen echte lengte is ingevuld:
// uit de deuren die de muurherkenning vond (≈ 0,9 m), anders uit de deurgaten in de muren (≈ 0,95 m), anders ≈ 3 cm per pixel
const _scaleGuess = new WeakMap();
function guessMpx(p){
  const W=p.walls; if (!W || !W.segs) return PX_M_GUESS;
  const key=W.segs.length+'|'+W.nodes.length+'|'+(p.openings||[]).length, c=_scaleGuess.get(W); if (c && c.key===key) return c.v;
  const q=(a,f)=>a[Math.min(a.length-1, Math.floor(a.length*f))], q3=a=>a[Math.floor(a.length/3)];
  // enkele deuren (vooral uit de muurherkenning): de bovenste groep (75e percentiel) is de gewone deur van ≈ 0,95 m; smallere zijn kastdeuren/toiletten
  const ext=(p.openings||[]).filter(o=>o.t==='deur').map(o=>o.w).filter(v=>v>=15 && v<=160).sort((a,b)=>a-b);
  let v=PX_M_GUESS;
  if (ext.length>=6) v=0.95/q(ext,0.75);
  else { const gs=doorGaps(p).map(g=>g.L).filter(L=>L<=120).sort((a,b)=>a-b); if (gs.length>=3) v=0.95/q3(gs); }   // onderste derde: gangen en dubbele deuren tellen niet mee
  if (ext.length>=6 && v!==PX_M_GUESS){ const lo=q(ext,0.1); if (lo*v<0.52) v=0.52/lo; }   // geen echte deur smaller dan ≈ 0,5 m (dan klopt de schatting niet)
  const ts=W.segs.filter(s=>!isLine(s)).map(s=>s.t||WALL_T.binnen).sort((a,b)=>a-b), tm=ts.length ? ts[Math.floor(ts.length/2)] : 0;
  if (tm && (tm*v<0.05 || tm*v>0.4) && v!==PX_M_GUESS){ const gs=doorGaps(p).map(g=>g.L).filter(L=>L<=120).sort((a,b)=>a-b); v = gs.length>=3 ? 0.95/q3(gs) : PX_M_GUESS; }   // onwaarschijnlijke muurdikte: terug naar de deurgaten
  v=Math.min(0.15, Math.max(0.008, v)); _scaleGuess.set(W,{key,v}); return v;
}
function mpx(p){ p=p||P(); return p.scale || guessMpx(p); }
function cmTxt(p){ const g=guessMpx(p); return `≈ ${(g*100).toFixed(1).replace('.',',')} cm per kaartpixel${g===PX_M_GUESS?'':', afgeleid van de deuren op de tekening'}`; }
// standaardbreedte: zoals de deuren in de buurt (binnen ≈ 10 m), anders de gebruikelijke deur van dit deel
function openDefW(t, p, q){ p=p||P(); let base=typicalDoorPx(p);
  if (q && Array.isArray(p.openings) && p.walls){ const R=10/mpx(p), N=nmap(p.walls);
    const near=p.openings.filter(o=>o.t==='deur').map(o=>{ const g=openGeo(p,o,N); return g ? [Math.hypot(g.cx-q[0],g.cy-q[1]), o.w] : null; }).filter(x=>x && x[0]<R && x[1]*mpx(p)>=0.6 && x[1]*mpx(p)<=1.3).sort((a,b)=>a[0]-b[0]).slice(0,3).map(x=>x[1]).sort((a,b)=>a-b);
    if (near.length) base=near[Math.floor(near.length/2)]; }
  return r1(base*OPEN_T[t].m/0.9); }
// bestaande opening onder de muis (om het type te vervangen)
function openingAtPoint(p, q){ if (!p.walls || !Array.isArray(p.openings)) return null; const N=nmap(p.walls), k=kpx();
  for (const o of p.openings){ const g=openGeo(p,o,N); if (!g) continue; const a=(q[0]-g.cx)*g.u[0]+(q[1]-g.cy)*g.u[1], n=(q[0]-g.cx)*g.n[0]+(q[1]-g.cy)*g.n[1];
    if (Math.abs(a)<=o.w/2 && Math.abs(n)<=Math.max(tEff(g.s.t), 14*k)) return o; }
  return null; }
// ander type: gat-breedte houden als de opening het hele muurstuk vult, anders de standaardbreedte van het nieuwe type (binnen de vrije ruimte)
// één regel voor type wisselen (werkbalk, paneel én slepen op een opening): vulde de opening een deurgat (het hele
// muurstuk), dan blijft die breedte; anders de standaardbreedte van het nieuwe type, binnen de vrije ruimte
function retypeGeom(p, o, t){ const g=openGeo(p,o); if (!g || o.w >= g.L-2) return {w:o.w, pos:o.pos};
  const {spans}=freeSpans(p, g.s, o.id), c=o.pos*g.L, sp=spans.find(([a,b])=>a<=c+0.5 && b>=c-0.5) || [0,g.L];
  const w=r1(Math.min(openDefW(t,p,[g.cx,g.cy]), sp[1]-sp[0])); return {w, pos:Math.min(sp[1]-w/2, Math.max(sp[0]+w/2, c))/g.L}; }
// draaivlak van een deur (rechthoek waar het blad doorheen zwaait); botst het met dat van een andere deur?
function swingPoly(p, o, N){ const g=openGeo(p,o,N); if (!g) return null; const hw=o.w/2, sy=o.flip?-1:1, dep = o.t==='deur' ? o.w : o.t==='dubbele_deur' ? hw : 0; if (!dep) return null;
  const T=(g.s.t||WALL_T.binnen)/2; return [[-hw,T],[hw,T],[hw,T+dep],[-hw,T+dep]].map(([x,y])=>[g.cx+g.u[0]*x+g.n[0]*y*sy, g.cy+g.u[1]*x+g.n[1]*y*sy]); }
function polysOverlap(A, B){ for (const P_ of [A,B]) for (let i=0;i<P_.length;i++){ const a=P_[i], b=P_[(i+1)%P_.length], ax=-(b[1]-a[1]), ay=b[0]-a[0];
    const pr=Q=>Q.map(q=>q[0]*ax+q[1]*ay), pa=pr(A), pb=pr(B); if (Math.max(...pa)<=Math.min(...pb)+0.5 || Math.max(...pb)<=Math.min(...pa)+0.5) return false; } return true; }
function swingClash(p, o){ if (!p.walls) return null; const N=nmap(p.walls), me=swingPoly(p,o,N); if (!me) return null;
  for (const z of (p.openings||[])){ if (z===o || z.id===o.id) continue; const sp=swingPoly(p,z,N); if (sp && polysOverlap(me, sp)) return z; } return null; }
function setOpenType(o, t, quiet){ if (!OPEN_T[t] || o.t===t) return; const p=P(), r=retypeGeom(p,o,t); pushUndo(); o.t=t; if (t==='raam'){ o.flip=false; o.mirror=false; } if (t==='roldeur') o.mirror=false;
  o.w=r.w; o.pos=r.pos; if (!quiet){ render(); if (swingClash(p,o)) flashWarn(`Let op: de ${OPEN_T[t].n.toLowerCase()} draait in de draaicirkel van een deur ernaast. Maak hem smaller of verschuif hem.`); } }
// vrije stukken van een muur (zonder andere openingen en weg van aansluitende muren)
function freeSpans(p, s, exId, N){
  N=N||nmap(p.walls); const A=N.get(s.a), B=N.get(s.b), L=Math.hypot(B.x-A.x,B.y-A.y);
  const ux=(B.x-A.x)/(L||1), uy=(B.y-A.y)/(L||1);
  const endM=id=>{ let m=0; for (const z of p.walls.segs) if (z!==s && (z.a===id||z.b===id)){ const X=N.get(id), Y=N.get(other(z,id)); if (!X||!Y) continue; const l=Math.hypot(Y.x-X.x,Y.y-X.y)||1; if (Math.abs(((Y.x-X.x)*uy-(Y.y-X.y)*ux)/l)<0.05) continue;   // rechtdoorlopende muur: geen obstakel
    m=Math.max(m,(z.t||WALL_T.binnen)/2+2); } return m||1; };
  let spans=[[endM(s.a), L-endM(s.b)]];
  for (const o of (p.openings||[])){ if (o.seg!==s.id || o.id===exId) continue; const c=o.pos*L, a=c-o.w/2-2, b=c+o.w/2+2;
    spans=spans.flatMap(([x,y])=> (b<=x||a>=y) ? [[x,y]] : [[x,Math.min(y,a)],[Math.max(x,b),y]]).filter(([x,y])=>y-x>0.5); }
  return {spans, L};
}
// dichtstbijzijnde muur (of bestaand deurgat) voor een opening; schuift naar een vrije plek, krimpt nooit stilletjes
function snapOpening(q, w0, opt={}){
  const p=P(), W=p.walls; if (!W || !W.segs.length) return null;
  const N=nmap(W), k=kpx(), thr=45*k; let best=null, bd=thr;
  for (const s of W.segs){ const A=N.get(s.a),B=N.get(s.b); if(!A||!B) continue; const dx=B.x-A.x, dy=B.y-A.y, L=Math.hypot(dx,dy); if (L<4) continue;
    const f=((q[0]-A.x)*dx+(q[1]-A.y)*dy)/(L*L), fc=Math.min(1,Math.max(0,f)), d=Math.hypot(q[0]-A.x-fc*dx, q[1]-A.y-fc*dy);
    if (d<bd){ bd=d; best={s,A,dx,dy,L,f,d}; } }
  if (opt.gaps){ let bg=null, gd=thr;
    for (const g of doorGaps(p, opt.gapMax)){ const f=Math.min(1,Math.max(0,((q[0]-g.A.x)*g.u[0]+(q[1]-g.A.y)*g.u[1])/g.L)), d=Math.hypot(q[0]-g.A.x-g.u[0]*f*g.L, q[1]-g.A.y-g.u[1]*f*g.L); if (d<gd){ gd=d; bg=g; } }
    if (bg && (!best || gd<=best.d+6*k)){ const side=((q[0]-bg.A.x)*bg.u[1]-(q[1]-bg.A.y)*bg.u[0])<=0; return {gap:bg, seg:'__gap', pos:0.5, w:bg.L, side}; } }
  if (!best) return null;
  const {s,A,L}=best, side=((q[0]-A.x)*-best.dy+(q[1]-A.y)*best.dx)>=0, hw=w0/2;
  const {spans}=freeSpans(p, s, opt.ex, N);
  let c0=Math.min(L, Math.max(0, best.f*L)), bc=null;
  for (const [a,b] of spans){ if (b-a<w0) continue; const c=Math.min(b-hw, Math.max(a+hw, c0)); if (bc===null || Math.abs(c-c0)<Math.abs(bc-c0)) bc=c; }
  // te kort voor de standaardmaat (bijv. een roldeur van 4 m op een stuk muur van 3 m): dan vult hij precies het vrije stuk
  if (bc===null && opt.fit){ let bs=null; for (const [a,b] of spans){ if (b-a<opt.fit) continue; const dd=c0<a ? a-c0 : c0>b ? c0-b : 0; if (!bs || dd<bs.dd) bs={a,b,dd}; }
    if (bs){ const L2=bs.b-bs.a, w=L2-0.5; return {seg:s.id, pos:(bs.a+bs.b)/2/L, w:r1(w), side, fitted:true}; } }
  if (bc===null){ const room=spans.reduce((m,[a,b])=>Math.max(m,b-a),0);
    return {err:`Te weinig ruimte op deze muur: ${fmtM(w0,p)} nodig, ${fmtM(Math.max(0,room),p)} vrij. Kies een langer stuk muur, of maak de opening daarna smaller.`, short:'Te weinig ruimte', seg:s.id, x:q[0], y:q[1]}; }
  if (Math.abs(bc-L/2)<7*k && spans.some(([a,b])=>a<=L/2-hw && b>=L/2+hw)) bc=L/2;   // midden van de muur
  return {seg:s.id, pos:bc/L, w:w0, side, slid:Math.abs(bc-c0)>hw*0.6};
}
function fitMinFor(t){ return t==='deur' || t==='raam' ? 0 : (isRol(t) ? 1.5 : 0.9)/mpx(); }   // kleinste breedte waarop hij zich aan een kort stuk muur aanpast
function gapMaxFor(t){ return isRol(t) ? Math.max(DOOR_GAP.max, 7/mpx()) : undefined; }
function newOpening(t, sn){ return {id:uid('d'), seg:sn.seg, t, pos:sn.pos, w:r1(sn.w), flip:t==='raam'?false:!sn.side, mirror:false}; }
function ghostFor(t, q){ const ex=openingAtPoint(P(), q); if (ex && ex.t!==t) return {o:Object.assign({}, ex, {t}, retypeGeom(P(),ex,t)), replace:ex.id};
  const sn=snapOpening(q, openDefW(t,P(),q), {gaps:true, gapMax:gapMaxFor(t), fit:fitMinFor(t)}); if (!sn) return null; if (sn.err) return sn; return sn.gap ? {o:newOpening(t,sn), bridge:sn.gap} : {o:newOpening(t,sn)}; }
function placeOpening(t, q){
  { const ex=openingAtPoint(P(), q); if (ex && ex.t!==t){ const was=OPEN_T[ex.t].n, w0=ex.w; openGhost=null; setOpenType(ex, t, true);
      setTool('select'); sel=[ex.id]; render(); if (swingClash(P(),ex)) flashWarn(`${was} vervangen door ${OPEN_T[t].n.toLowerCase()}, maar hij draait in de draaicirkel van een deur ernaast. Maak hem smaller of verschuif hem.`); else flash(`${was} vervangen door ${OPEN_T[t].n.toLowerCase()} (zelfde plek${Math.abs(ex.w-w0)<0.5?' en breedte':', breedte '+fmtM(ex.w)}). Ctrl+Z zet het terug.`); return true; } }
  const sn=snapOpening(q, openDefW(t,P(),q), {gaps:true, gapMax:gapMaxFor(t), fit:fitMinFor(t)});
  if (!sn){ flash(P().walls && P().walls.segs.length ? 'Zet de '+OPEN_T[t].n.toLowerCase()+' op een muur (dichterbij een muur loslaten of klikken).' : 'Er zijn hier nog geen muren. Teken eerst een muur.'); return false; }
  if (sn.err){ openGhost=null; renderWallOverlay(); flashWarn(sn.err); return false; }
  pushUndo(); const p=P(); if (!Array.isArray(p.openings)) p.openings=[];
  if (sn.gap){ const s={id:uid('w'), a:sn.gap.A.id, b:sn.gap.B.id, t:sn.gap.t}; ensureW(p).segs.push(s); sn.seg=s.id; }
  const o=newOpening(t,sn); p.openings.push(o); openGhost=null;
  setTool('select'); sel=[o.id]; render();
  flash(sn.gap ? `${OPEN_T[t].n} in het bestaande deurgat gezet: de muur is gesloten en de breedte past precies (${fmtM(o.w,p)}).`
     : sn.fitted ? `${OPEN_T[t].n} past precies op dit stuk muur: ${fmtM(o.w,p)} breed (standaard is ${String(OPEN_T[t].m).replace('.',',')} m). Breedte aanpassen kan in de werkbalk.`
     : sn.slid ? `${OPEN_T[t].n} geplaatst op de dichtstbijzijnde vrije plek (er zat al een opening of muuraansluiting).`
     : isRol(t) ? `${OPEN_T[t].n} geplaatst (${fmtM(o.w,p)} breed). Sleep om te verschuiven; breedte en kant van de rolkast in de werkbalk.`
     : `${OPEN_T[t].n} geplaatst. Sleep om te verschuiven; draairichting, scharnier en breedte in de werkbalk.`);
  return true;
}
function dupOpening(p, o){
  const g=openGeo(p,o); if (!g) return null; const c=clone(o); c.id=uid('d');
  const {spans}=freeSpans(p, g.s, null), want=o.pos*g.L+o.w+Math.max(8,o.w*0.3), want2=o.pos*g.L-o.w-Math.max(8,o.w*0.3), hw=o.w/2;
  let bc=null; for (const t0 of [want, want2]){ for (const [a,b] of spans){ if (b-a<o.w) continue; const cc=Math.min(b-hw,Math.max(a+hw,t0)); if (Math.abs(cc-o.pos*g.L)<o.w) continue; if (bc===null || Math.abs(cc-t0)<Math.abs(bc-t0)) bc=cc; } if (bc!==null) break; }
  if (bc===null){ const cl=t=>Math.min(g.L-hw, Math.max(hw, t)); bc=cl(want); if (Math.abs(bc-o.pos*g.L)<1) bc=cl(want2); if (Math.abs(bc-o.pos*g.L)<1) bc=cl(o.pos*g.L+hw); c._forced=true; }   // geen vrije plek: toch zetten, zelf goed schuiven
  c.pos=bc/g.L; p.openings.push(c); return c;
}
function flipOpening(o, which){ pushUndo(); o[which]=!o[which]; render(); }
function setOpenFlag(o, which, v){ if (!!o[which]===v) return; pushUndo(); o[which]=v; render(); }
// "90", "90 cm", "900 mm" → 0,90 m; "0,9" / "0.9" / "1,2 m" → meter
function parseWidthM(txt){ const s=String(txt||'').toLowerCase(); let v=parseNum(s); if (!(v>0)) return NaN;
  if (/mm/.test(s)) v/=1000; else if (/cm/.test(s) || (!/\bm\b|m$/.test(s.trim()) && v>10)) v/=100; return v; }
function setOpenWidth(o, txt){
  const p=P(), v=parseWidthM(txt), g=openGeo(p,o); if (!(v>0) || !g){ render(); flash('Vul de breedte in, bijv. 0,9 (meter) of 90 cm.'); return; }
  const {spans}=freeSpans(p, g.s, o.id), c=o.pos*g.L, sp=spans.find(([a,b])=>a<=c+0.5 && b>=c-0.5) || [0,g.L];
  let w=v*pxPerM(p), msg=''; const maxW=sp[1]-sp[0];
  if (w>maxW){ w=maxW; msg=`Breedte begrensd tot ${fmtM(w,p)}: meer ruimte is er niet op dit stuk muur.`; }
  if (w<8){ w=8; msg='Breedte op de kleinste maat gezet.'; }
  if (Math.abs(w-o.w)<0.5){ render(); if (msg) flash(msg); return; }
  pushUndo(); o.w=r1(w); const cc=Math.min(sp[1]-w/2, Math.max(sp[0]+w/2, c)); o.pos=cc/g.L; render(); if (msg) flash(msg);
}
// pijltjestoetsen: opening langs de eigen muur schuiven (dwars op de muur = niets)
function nudgeOpening(p, o, dx, dy){
  const g=openGeo(p,o); if (!g) return; const along=dx*g.u[0]+dy*g.u[1]; if (Math.abs(along)<0.5) return;
  const {spans}=freeSpans(p, g.s, o.id), c=o.pos*g.L, sp=spans.find(([a,b])=>a<=c+0.5 && b>=c-0.5); if (!sp || sp[1]-sp[0]<o.w-0.5) return;
  const cc=Math.min(sp[1]-o.w/2, Math.max(sp[0]+o.w/2, c+along)); if (Math.abs(cc-c)>0.01) o.pos=cc/g.L;
}
function openDragStep(d, q){
  const p=P(), o=p.openings.find(z=>z.id===d.id); if (!o) return;
  if (d.k==='open'){
    const sn=snapOpening([q[0]+d.off[0], q[1]+d.off[1]], d.w0, {ex:o.id});
    if (sn && !sn.err && !sn.gap){ o.seg=sn.seg; o.pos=sn.pos; o.w=sn.w; }
  } else {   // breedte-greep: andere kant blijft staan, niet over buren of aansluitingen heen
    const g=openGeo(p,o); if (!g) return;
    const {spans}=freeSpans(p, g.s, o.id), c=o.pos*g.L, sp=spans.find(([a,b])=>a<=c+0.5 && b>=c-0.5) || [0,g.L];
    const proj=v=>(v[0]-g.A.x)*g.u[0]+(v[1]-g.A.y)*g.u[1];
    if (d.goff==null) d.goff = d.q0 ? proj(d.q0)-(d.side==='a' ? c-o.w/2 : c+o.w/2) : 0;   // greep zit naast de stijl: die afstand niet meetellen
    const t=Math.min(sp[1], Math.max(sp[0], proj(q)-d.goff));
    const fixed = d.side==='a' ? o.pos*g.L+o.w/2 : o.pos*g.L-o.w/2;
    let a=Math.min(t,fixed), b=Math.max(t,fixed); if (b-a<8){ if (d.side==='a') a=b-8; else b=a+8; }
    o.w=r1(b-a); o.pos=(a+b)/2/g.L;
  }
  renderOpenLayer(); renderWallOverlay();
}
/* ---- woorden voor draairichting en scharnier, zoals je het op het scherm ziet ---- */
const dirWord = v => Math.abs(v[0])>=Math.abs(v[1]) ? (v[0]<0?'links':'rechts') : (v[1]<0?'boven':'onder');
function openSides(o, g){
  const sy=o.flip?-1:1, sx=o.mirror?-1:1;
  return {swing:dirWord([g.n[0]*sy,g.n[1]*sy]), swingOther:dirWord([-g.n[0]*sy,-g.n[1]*sy]),
          hinge:dirWord([-g.u[0]*sx,-g.u[1]*sx]), hingeOther:dirWord([g.u[0]*sx,g.u[1]*sx]),
          slide:dirWord([g.u[0]*sx,g.u[1]*sx]), slideOther:dirWord([-g.u[0]*sx,-g.u[1]*sx])};
}
// klein deursymbool in de huidige stand (zelfde richting als op de kaart); emph = 'swing' of 'hinge'
function doorMini(o, g, emph){
  const sx=o.mirror?-1:1, sy=o.flip?-1:1;
  return `<svg viewBox="0 0 24 24"><g transform="translate(12,12) rotate(${r1(g.ang)}) scale(${sx},${sy}) translate(0,-6)"><path d="M-12 0H-7M7 0H12" stroke="currentColor" stroke-width="3"/><path d="M-7 0V13" stroke="currentColor" stroke-width="1.8"/><path d="M-7 13A13 13 0 0 0 6 0" fill="none" stroke="currentColor" stroke-width="${emph==='swing'?2:1.1}" ${emph==='swing'?'stroke-dasharray="2.4 1.6"':''}/>${emph==='hinge'?'<circle cx="-7" cy="0" r="3" fill="currentColor"/>':''}</g></svg>`;
}
function wtbOpenHTML(o,p){
  const ow=(o.w/pxPerM(p)).toFixed(2).replace('.',','), g=openGeo(p,o), S=g?openSides(o,g):null;
  const B=(w,ic,lab,cap,tip)=>`<button data-w="${w}" title="${esc(tip)}">${ic}<span>${lab}</span><small class="cap">${cap}</small></button>`;
  let btns='';
  if (S && (o.t==='deur' || o.t==='dubbele_deur')) btns+=B('oflip', doorMini(o,g,'swing'), 'Draairichting omkeren', `nu: naar ${S.swing} ↔`, `De deur draait nu naar ${S.swing}. Klik: naar ${S.swingOther}.`);
  if (S && o.t==='deur') btns+=B('omirror', doorMini(o,g,'hinge'), 'Scharnier wisselen', `nu: ${S.hinge} ↔`, `Het scharnier zit nu ${S.hinge}. Klik: ${S.hingeOther}.`);
  if (S && isRol(o.t)) btns+=B('oflip', IC_FLIP, 'Rolkast andere kant', `nu: ${S.swing}`, `De rolkast zit nu aan de kant ${S.swing}. Klik: ${S.swingOther}.`);
  if (S && o.t==='roldeur_deur') btns+=B('omirror', IC_MIRROR, 'Loopdeur andere kant', `nu: ${S.hinge} ↔`, `De loopdeur zit nu ${S.hinge} in het luik. Klik: ${S.hingeOther}.`);
  if (S && o.t==='schuifdeur') btns+=B('oflip', IC_FLIP, 'Andere kant muur', `nu: ${S.swing}`, 'De schuifdeur aan de andere kant van de muur zetten.')+B('omirror', IC_MIRROR, 'Schuifrichting omkeren', `nu: naar ${S.slide} ↔`, `De deur schuift nu naar ${S.slide}. Klik: naar ${S.slideOther}.`);
  return `<div class="len"><div><select id="wtbOT" title="Soort opening (zelfde plek)">${OPEN_ORDER.map(k=>`<option value="${k}" ${k===o.t?'selected':''}>${esc(OPEN_T[k].n)}</option>`).join('')}</select></div><small>soort</small></div>
    <div class="len"><div><input id="wtbOW" class="ow ${p.scale?'':'est'}" inputmode="decimal" autocomplete="off" value="${ow}" title="Breedte in meter (0,9) of centimeter (90 cm); Enter = toepassen"><span>m</span></div><small class="${p.scale?'':'est'}">${p.scale?'breedte':'≈ breedte (geschat)'}</small></div>
    ${btns}
    <button data-w="dup" title="Dupliceren (Ctrl+D)">${IC_DUP}<span>Dupliceren</span></button>
    <button data-w="del" class="del" title="Verwijderen (Delete)">${IC_DEL}<span>Verwijderen</span></button>`;
}
function propOpening(o){
  const p=P(), g=openGeo(p,o), door=o.t!=='raam';
  const seg2=(lab,which,opts)=>`<div class="field"><label>${lab}</label><div class="seg">${opts.map(([v,txt])=>`<button data-oset="${which}:${v?1:0}" class="${!!o[which]===v?'on':''}">${esc(txt)}</button>`).join('')}</div></div>`;
  let ctl='';
  if (g && door){ const A=openSides(Object.assign({},o,{flip:false}),g), B=openSides(Object.assign({},o,{flip:true}),g), M0=openSides(Object.assign({},o,{mirror:false}),g), M1=openSides(Object.assign({},o,{mirror:true}),g);
    if (o.t==='schuifdeur') ctl=seg2('Rails aan de kant','flip',[[false,A.swing],[true,B.swing]])+seg2('Schuift naar','mirror',[[false,M0.slide],[true,M1.slide]]);
    else if (isRol(o.t)){ ctl=seg2('Rolkast aan de kant','flip',[[false,A.swing],[true,B.swing]]); if (o.t==='roldeur_deur') ctl+=seg2('Loopdeur zit','mirror',[[false,M0.hinge],[true,M1.hinge]]); }
    else { ctl=seg2('Draait naar','flip',[[false,A.swing],[true,B.swing]]); if (o.t==='deur') ctl+=seg2('Scharnier','mirror',[[false,M0.hinge],[true,M1.hinge]]); } }
  return `<div class="sec"><div class="selhead">${openIcon(o.t)}<div><b>${esc(OPEN_T[o.t].n)}</b><small>${fmtM(o.w,p)} breed${g?` · in muur van ${fmtM(g.L,p)}`:''}</small></div></div>
    <p class="note">Sleep om de ${door?'deur':'opening'} langs de muur te schuiven, of naar een andere muur. Sleep de witte bolletjes naast de opening om hem breder of smaller te maken, of typ de breedte in de werkbalk (0,9 of 90 cm). Pijltjestoetsen schuiven hem langs de muur.</p>
    <div class="field" style="margin-top:10px"><label>Soort</label><div class="seg" style="flex-wrap:wrap">${OPEN_ORDER.map(t=>`<button data-ot2="${t}" class="${o.t===t?'on':''}">${OPEN_T[t].n}</button>`).join('')}</div></div>
    ${ctl}
    <div class="row" style="margin-top:6px"><button class="btn" data-a="dup">Dupliceren</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>`;
}
function bindOpenProps(o){
  const el=$('#props');
  el.querySelectorAll('[data-ot2]').forEach(b=>b.onclick=()=>setOpenType(o, b.dataset.ot2));
  el.querySelectorAll('[data-oset]').forEach(b=>b.onclick=()=>{ const [w,v]=b.dataset.oset.split(':'); setOpenFlag(o, w, v==='1'); });
}
/* ---- werkbalk zo plaatsen dat hij het geselecteerde onderdeel en de maten nooit bedekt ---- */
function tbPlace(tb, cands, avoid){
  const sr=$('#stage').getBoundingClientRect(), bw=tb.offsetWidth, bh=tb.offsetHeight; let best=null;
  for (const [l,t] of cands){ const L=Math.min(Math.max(8,l), sr.width-bw-60), T=Math.min(Math.max(8,t), sr.height-bh-40); let ov=0;
    for (const a of avoid){ ov+=Math.max(0,Math.min(L+bw,a[2])-Math.max(L,a[0]))*Math.max(0,Math.min(T+bh,a[3])-Math.max(T,a[1])); }
    if (!best || ov<best.ov-0.5) best={L,T,ov}; if (ov<=0) break; }
  tb.style.left=Math.round(best.L)+'px'; tb.style.top=Math.round(best.T)+'px'; return best.ov;
}
function scrRect(pts, pad=0){ const xs=pts.map(q=>q[0]), ys=pts.map(q=>q[1]); return [Math.min(...xs)-pad, Math.min(...ys)-pad, Math.max(...xs)+pad, Math.max(...ys)+pad]; }
function toScr(){ const ctm=mapCTM(), sr=$('#stage').getBoundingClientRect(); return (x,y)=>{ const pt=cv.createSVGPoint(); pt.x=x; pt.y=y; const r=pt.matrixTransform(ctm); return [r.x-sr.left, r.y-sr.top]; }; }
function placeOpenToolbar(tb, o, p, N, g){
  const k=kpx(), sp=toScr(), bw=tb.offsetWidth, bh=tb.offsetHeight, hw=o.w/2, T=tEff(g.s.t)/2;
  const deep = o.t==='deur' ? o.w : o.t==='dubbele_deur' ? hw : o.t==='schuifdeur' ? T*2.5+6*k : isRol(o.t) ? rolDepth(o,T*2)+4*k : 0, sy=o.flip?-1:1;
  const loc=(x,y)=>[g.cx+g.u[0]*x+g.n[0]*y, g.cy+g.u[1]*x+g.n[1]*y];
  const body=[[-hw-14*k,-(T+6*k)*sy],[hw+14*k,-(T+6*k)*sy],[hw+14*k,(T+deep+4*k)*sy],[-hw-14*k,(T+deep+4*k)*sy]].map(([x,y])=>sp(...loc(x,y)));
  const avoid=[scrRect(body,6)];
  for (const d of openDimsData(p,o,N,k)){ const c=sp(d.mx,d.my), w2=d.tw/k/2+4, h2=d.th/k/2+4; avoid.push([c[0]-w2,c[1]-h2,c[0]+w2,c[1]+h2]); }
  const U=[Math.min(...avoid.map(a=>a[0])), Math.min(...avoid.map(a=>a[1])), Math.max(...avoid.map(a=>a[2])), Math.max(...avoid.map(a=>a[3]))];
  const m=sp(g.cx,g.cy), ns=[g.n[0]*-sy, g.n[1]*-sy];   // kant waar de deur níet draait
  const horiz=Math.abs(g.u[0])>=Math.abs(g.u[1]), gap=10;
  const above=[m[0]-bw/2, U[1]-gap-bh], below=[m[0]-bw/2, U[3]+gap], left=[U[0]-gap-bw, m[1]-bh/2], right=[U[2]+gap, m[1]-bh/2];
  const cands = horiz ? (ns[1]<0 ? [above,below,right,left] : [below,above,right,left]) : (ns[0]<0 ? [left,right,above,below] : [right,left,above,below]);
  tbPlace(tb, cands, avoid);
}
// snelle strook: de zes meest gebruikte bouwonderdelen, zonder Bouwkundig open te klappen (slepen of klikken, net als in de lijsten)
const QUICK = [['wall','Muur'],['open:deur','Deur'],['open:roldeur','Roldeur'],['open:raam','Raam'],['obj:machine','Machine'],['obj:stelling','Stelling']];
function renderQuick(){ const el=$('#quick'); if (!el) return;
  const ic=k=> k==='wall' ? `<svg viewBox="0 0 24 24"><path d="M4 20V5h15" fill="none" stroke="currentColor" stroke-width="3.4"/><circle cx="4" cy="20" r="2" fill="#1e66f5"/><circle cx="19" cy="5" r="2" fill="#1e66f5"/></svg>`
    : k.startsWith('open:') ? openIcon(k.slice(5)) : objIcon(k.slice(4));
  el.classList.toggle('locked', !wallEdit);
  el.innerHTML = QUICK.map(([k,n])=>`<button class="qi ${tool===k?'on':''} ${k==='wall'||k.startsWith('open:')?'bk':''}" data-q="${k}" ${k==='wall'?'':'draggable="true"'} title="${k==='wall'?'Muur tekenen (M)':'Sleep naar de kaart, of klik en klik op de kaart'}">${ic(k)}<span>${n}</span></button>`).join('');
  el.querySelectorAll('[data-q]').forEach(b=>{ const k=b.dataset.q;
    b.onclick=()=>setTool(tool===k ? 'select' : k);
    if (k==='wall') return;
    b.ondragstart=ev=>{ if (k.startsWith('open:')) dragOpenType=k.slice(5); else dragObjType=k.slice(4); ev.dataTransfer.setData('text/plain', k); ev.dataTransfer.effectAllowed='copy'; };
    b.ondragend=()=>{ dragOpenType=null; dragObjType=null; if (openGhost||objGhost){ openGhost=null; objGhost=null; renderWallOverlay(); } }; }); }
function renderOpenCat(){
  const el=$('#openCat'); if (!el) return;
  el.innerHTML = `<h4 style="margin:12px 0 6px;font-size:12px;color:var(--ink-2);font-weight:600">Deuren en ramen</h4><div class="pal">`+
    OPEN_ORDER.map(t=>`<button class="pi wide ${tool==='open:'+t?'on':''}" draggable="true" data-ot="${t}" title="Sleep naar een muur, of klik en klik daarna op een muur">${openIcon(t)}<span>${OPEN_T[t].n}</span></button>`).join('')+
    `</div><p class="muted" style="margin:8px 0 0">Sleep naar een muur, of klik en klik op de muur.</p>`;
  el.querySelectorAll('[data-ot]').forEach(b=>{
    b.onclick=()=>setTool(tool==='open:'+b.dataset.ot ? 'select' : 'open:'+b.dataset.ot);
    b.ondragstart=ev=>{ dragOpenType=b.dataset.ot; ev.dataTransfer.setData('text/plain','open:'+b.dataset.ot); ev.dataTransfer.effectAllowed='copy'; };
    b.ondragend=()=>{ dragOpenType=null; if (openGhost){ openGhost=null; renderWallOverlay(); } };
  });
}

/* =====================================================================
   MACHINES EN INRICHTING – part.objects = [{id, t, x, y, w, h, rot, label}]
   x,y = middelpunt (kaartpixels), w = breedte langs de eigen x-as, h = diepte, rot = graden (met de klok mee)
   Getekend onder de muren; het label staat midden in het object en blijft leesbaar als de kaart draait.
   ===================================================================== */
const OBJ_T = {
  machine: {n:'Machine',            w:3.0, h:2.0, c:'#2f3b47', f:'#e3e9ef', d:'Bijv. zaag, kantbank, draaibank'},
  stelling:{n:'Stelling',           w:5.4, h:1.1, c:'#8a5a0b', f:'#fbf0d6', d:'Palletstelling, vakken van 2,7 m'},
  werkbank:{n:'Werkbank',           w:2.0, h:0.8, c:'#6e5233', f:'#efe4d2', d:'Met werkblad-rand'},
  kast:    {n:'Kast',               w:1.0, h:0.5, c:'#4f5b66', f:'#edf0f3', d:'Archief-, gereedschaps- of gevarenstoffenkast'},
  tafel:   {n:'Tafel',              w:1.6, h:0.8, c:'#4f5b66', f:'#ffffff', d:'Vergader- of kantinetafel met stoelen'},
  bureau:  {n:'Bureau',             w:1.6, h:0.8, c:'#3f4a55', f:'#ffffff', d:'Werkplek met 2 beeldschermen en bureaustoel (stoel aan de voorkant)'},
  plantenbak:{n:'Plantenbak',       w:1.2, h:0.4, c:'#3d6b35', f:'#e7f1e1', d:'Rechthoekige plantenbak'},
  trap:    {n:'Trap',               w:3.0, h:1.1, c:'#2b3035', f:'#ffffff', d:'Trap met treden; de pijl wijst naar boven (draai hem om als het andersom is)'},
  tekening:{n:'Uit de tekening',    w:1.0, h:1.0, c:'#111', f:'none', d:'Onderdeel uit de oude tekening (machine, trap, kolom, ...)'},
  opslag:  {n:'Opslag / container', w:6.0, h:2.4, c:'#5b6670', f:'url(#objHatch)', d:'Container of opslagvak'},
};
const OBJ_ORDER = ['machine','stelling','werkbank','kast','tafel','bureau','plantenbak','trap','opslag'];
const OBJ_ICON_WH = {machine:[34,21], stelling:[42,11], werkbank:[38,14], kast:[26,13], tafel:[30,12], bureau:[30,11], plantenbak:[38,10], trap:[38,12], opslag:[40,18]};
const OBJ_DRAGS = ['xmove','xsize','xrot'];
const IC_ROT = '<svg viewBox="0 0 24 24"><path d="M19 12a7 7 0 1 1-2.05-4.95" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M18.5 3v5h-5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>';
let objGhost = null;     // voorbeeld tijdens plaatsen: {o, guides}
let objFx = null;        // tijdens slepen: {guides, pills}
let dragObjType = null;  // type dat uit de catalogus wordt gesleept
let xhov = null;         // object onder de muis
let lastObjUp = null, xLabelUndo = null;
const objName = o => (o && o.label && o.label.trim()) || (OBJ_T[o && o.t] || OBJ_T.machine).n;
const objT = o => OBJ_T[o.t] || OBJ_T.machine;
function objRotV(o, x, y){ const a=(o.rot||0)*Math.PI/180, c=Math.cos(a), s=Math.sin(a); return [x*c-y*s, x*s+y*c]; }
function objAABB(o){ const a=(o.rot||0)*Math.PI/180, c=Math.abs(Math.cos(a)), s=Math.abs(Math.sin(a)); const hw=(o.w*c+o.h*s)/2, hh=(o.w*s+o.h*c)/2; return {x0:o.x-hw, x1:o.x+hw, y0:o.y-hh, y1:o.y+hh}; }
function objCorners(o){ return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sy])=>{ const v=objRotV(o, sx*o.w/2, sy*o.h/2); return [o.x+v[0], o.y+v[1]]; }); }

/* ---- gum: stukjes van een tekening wegpoetsen (bijv. een getekende deur, zodat er een echte deur in kan) ----
   De vorm zelf blijft ongemoeid; per object bewaren we de weggegumde rechthoeken (o.cuts) als fractie van de
   breedte/hoogte, zodat ze meeschalen en meedraaien. Ongedaan maken kan met Ctrl+Z of in de eigenschappen. */
function gumMask(o){ const id='gm-'+o.id, w=o.w, h=o.h, pad=Math.max(w,h);
  return [`<mask id="${id}" maskUnits="userSpaceOnUse" x="${r1(-w/2-pad)}" y="${r1(-h/2-pad)}" width="${r1(w+2*pad)}" height="${r1(h+2*pad)}"><rect x="${r1(-w/2-pad)}" y="${r1(-h/2-pad)}" width="${r1(w+2*pad)}" height="${r1(h+2*pad)}" fill="#fff"/>`
    + o.cuts.map(c=>`<rect x="${r1(c[0]*w)}" y="${r1(c[1]*h)}" width="${r1((c[2]-c[0])*w)}" height="${r1((c[3]-c[1])*h)}" fill="#000"/>`).join('') + `</mask>`, ` mask="url(#${id})"`]; }
function gumRect(x, y, w, h){ const p=P(); let n=0, first=true;
  for (const o of (p.objects||[])){ if (o.t!=='tekening') continue;
    const t=-(o.rot||0)*Math.PI/180, loc=[[x,y],[x+w,y],[x,y+h],[x+w,y+h]].map(([qx,qy])=>{ const dx=qx-o.x, dy=qy-o.y; return [dx*Math.cos(t)-dy*Math.sin(t), dx*Math.sin(t)+dy*Math.cos(t)]; });
    let x0=Math.min(...loc.map(q=>q[0])), x1=Math.max(...loc.map(q=>q[0])), y0=Math.min(...loc.map(q=>q[1])), y1=Math.max(...loc.map(q=>q[1]));
    x0=Math.max(x0,-o.w/2); x1=Math.min(x1,o.w/2); y0=Math.max(y0,-o.h/2); y1=Math.min(y1,o.h/2); if (x1-x0<1 || y1-y0<1) continue;
    if (first){ pushUndo(); first=false; }
    (o.cuts=o.cuts||[]).push([+(x0/o.w).toFixed(4), +(y0/o.h).toFixed(4), +(x1/o.w).toFixed(4), +(y1/o.h).toFixed(4)]); n++; }
  if (!n){ flashWarn('Daar ligt geen tekening om te gummen. Muren, deuren en symbolen haal je weg door ze aan te klikken en op Delete te drukken.'); return; }
  render(); flash(n===1 ? 'Weggegumd. Nog meer? Sleep nog een rechthoek. Ctrl+Z zet het terug.' : `Weggegumd in ${n} tekeningen. Ctrl+Z zet het terug.`); }
/* ---- tekening (lokale coördinaten, middelpunt = 0,0) ---- */
let libShape = null;   // gekozen vorm uit "Uit de tekening" (bij plaatsen)
function shapeIcon(id, cls=''){ const S=(DATA.shapes||{})[id]; if (!S) return ''; const sc=Math.min(40/S.w, 22/S.h); return `<svg viewBox="0 0 46 26" class="wide ${cls}"><use href="#shp-${id}" x="${r1(23-S.w*sc/2)}" y="${r1(13-S.h*sc/2)}" width="${r1(S.w*sc)}" height="${r1(S.h*sc)}" style="color:#1d2329"/></svg>`; }
function objBody(p, o, k, isSel, ic){
  if (o.t==='tekening'){ const w=o.w, h=o.h, cuts=(o.cuts||[]).length ? gumMask(o) : ['',''];
    return cuts[0] + `<g${cuts[1]}><use href="#shp-${o.shape}" x="${r1(-w/2)}" y="${r1(-h/2)}" width="${r1(w)}" height="${r1(h)}" style="color:${isSel?'#1e66f5':(k ? (fadeUnder ? '#8a9299' : '#111') : (DATA.settings.greyPrint!==false ? '#8a9299' : '#111'))}"${(k ? fadeUnder : DATA.settings.greyPrint!==false) && !isSel ? ' opacity=".85"' : ''}/></g>${ic?'':`<rect x="${r1(-w/2)}" y="${r1(-h/2)}" width="${r1(w)}" height="${r1(h)}" fill="${Math.max(w,h)<=160?'transparent':'none'}"${isSel?` stroke="#1e66f5" stroke-width="${r1(Math.max(1,1.2*k))}" stroke-dasharray="${r1(4*k)} ${r1(3*k)}"`:''}/>`}`; }
  const T=objT(o), w=o.w, h=o.h, x0=-w/2, y0=-h/2, ppm=p ? 1/mpx(p) : 1/PX_M_GUESS;
  const sw = ic ? 1.3 : r1(Math.max(2.2, 1.3*k)), thin = ic ? 0.8 : r1(Math.max(1, 0.75*k));
  const col = isSel ? '#1e66f5' : T.c;
  const R=(x,y,W,H,a)=>`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(W)}" height="${r1(H)}" ${a}/>`;
  const L=w>=h, along=L?w:h, across=L?h:w;
  const P=(u,v)=> L ? [u,v] : [v,u];                         // (langs, dwars) → (x,y)
  const ln=(u1,v1,u2,v2,sw2,op='')=>{ const a=P(u1,v1), b=P(u2,v2); return `<path d="M${r1(a[0])} ${r1(a[1])}L${r1(b[0])} ${r1(b[1])}" stroke="${col}" stroke-width="${sw2}" ${op}/>`; };
  const ua=-along/2, va=-across/2;
  let s='';
  if (o.t==='stelling'){
    s+=R(x0,y0,w,h,`fill="${T.f}" stroke="${col}" stroke-width="${sw}"`);
    const n = ic ? 3 : Math.max(1, Math.round(along/(2.7*ppm))), bay=along/n;
    for (let i=0;i<n;i++){ const u1=ua+i*bay, u2=u1+bay;
      s+=ln(u1,va,u2,-va,thin,'stroke-opacity=".6"')+ln(u1,-va,u2,va,thin,'stroke-opacity=".6"');
      if (i) s+=ln(u1,va,u1,-va,thin*1.4); }
    if (!ic && across>1.8*ppm) s+=ln(ua,0,-ua,0,thin*1.4);   // dubbelzijdige stelling
  } else if (o.t==='werkbank'){
    s+=R(x0,y0,w,h,`fill="${T.f}" stroke="${col}" stroke-width="${sw}"`);
    s+=ln(ua,va+across*0.28,-ua,va+across*0.28,thin);
  } else if (o.t==='kast'){
    s+=R(x0,y0,w,h,`fill="${T.f}" stroke="${col}" stroke-width="${sw}"`);
    s+=`<path d="M${r1(x0)} ${r1(y0)}L${r1(-x0)} ${r1(-y0)}" stroke="${col}" stroke-width="${thin}"/>`;
  } else if (o.t==='tafel'){
    const n = ic ? 2 : Math.max(1, Math.floor(along/(0.65*ppm))), cw = ic ? along/n*0.5 : Math.min(0.45*ppm, along/n*0.72), cd = ic ? 3 : 0.36*ppm, gap = ic ? 1 : 0.07*ppm;
    for (const sg of [-1,1]) for (let i=0;i<n;i++){ const uc=ua+(i+0.5)*along/n, vc=sg*(across/2+gap+cd/2), a=P(uc-cw/2, vc-cd/2), b=P(cw,cd);
      s+=`<rect x="${r1(a[0])}" y="${r1(a[1])}" width="${r1(b[0])}" height="${r1(b[1])}" rx="${r1(Math.min(cw,cd)*0.3)}" fill="#fff" stroke="${col}" stroke-width="${thin}"/>`; }
    s+=R(x0,y0,w,h,`rx="${r1(Math.min(w,h)*0.12)}" fill="${T.f}" stroke="${col}" stroke-width="${sw}"`);
  } else if (o.t==='bureau'){
    // vaste oriëntatie: achterkant (schermen) = -y, voorkant (stoel) = +y; draaien met de draaigreep
    const m = ic ? w/1.6 : ppm, mw=Math.min(0.56*m, w*0.44), md=Math.max(ic?1.4:0.05*m, h*0.07), my=y0+h*0.2, ma=12;
    s+=R(x0,y0,w,h,`rx="${r1(Math.min(w,h)*0.05)}" fill="${T.f}" stroke="${col}" stroke-width="${sw}"`);
    for (const sg of [-1,1]){ const cx=sg*mw*0.52;
      s+=`<g transform="translate(${r1(cx)},${r1(my)}) rotate(${sg*ma})"><rect x="${r1(-mw/2)}" y="${r1(-md/2)}" width="${r1(mw)}" height="${r1(md)}" rx="${r1(md*0.25)}" fill="${col}"/>`
        +`<rect x="${r1(-mw*0.1)}" y="${r1(md/2)}" width="${r1(mw*0.2)}" height="${r1(md*0.9)}" rx="${r1(md*0.2)}" fill="${col}" fill-opacity=".35"/></g>`; }
    if (!ic) s+=R(-Math.min(0.45*m,w*0.3), y0+h*0.58, Math.min(0.9*m,w*0.6), Math.max(0.15*m,h*0.16), `rx="${r1(0.02*m)}" fill="none" stroke="${col}" stroke-width="${thin}"`);   // toetsenbord
    const cr = ic ? 3.3 : Math.min(0.28*m, w*0.3), cy=-y0+cr*0.62;   // stoel: zitting half onder het blad, rugleuning buiten
    s+=`<circle cx="0" cy="${r1(cy)}" r="${r1(cr)}" fill="#fff" stroke="${col}" stroke-width="${thin*1.3}"/>`
      +`<path d="M${r1(-cr*0.85)} ${r1(cy+cr*0.78)}Q0 ${r1(cy+cr*1.35)} ${r1(cr*0.85)} ${r1(cy+cr*0.78)}" fill="none" stroke="${col}" stroke-width="${r1((ic?1.6:thin*2.6))}" stroke-linecap="round"/>`;
  } else if (o.t==='trap'){
    // treden dwars op de lange kant, pijl langs de looprichting naar boven (lokaal +langs)
    s+=R(x0,y0,w,h,`fill="${T.f}" stroke="${col}" stroke-width="${sw}"`);
    const tread = ic ? along/8 : Math.max(0.27*ppm, along/30), n=Math.max(2, Math.floor(along/tread));
    for (let i=1;i<n;i++){ const u=ua+i*along/n; s+=ln(u,va,u,-va,thin); }
    const ah=Math.min(across*0.3, along*0.12), a1=P(ua+along*0.08,0), a2=P(-ua-along*0.06,0), b1=P(-ua-along*0.06-ah,-ah*0.8), b2=P(-ua-along*0.06-ah,ah*0.8);
    s+=`<path d="M${r1(a1[0])} ${r1(a1[1])}L${r1(a2[0])} ${r1(a2[1])}M${r1(b1[0])} ${r1(b1[1])}L${r1(a2[0])} ${r1(a2[1])}L${r1(b2[0])} ${r1(b2[1])}" fill="none" stroke="${col}" stroke-width="${r1(thin*1.8)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    s+=`<circle cx="${r1(a1[0])}" cy="${r1(a1[1])}" r="${r1(Math.max(thin*1.6, ah*0.25))}" fill="${col}"/>`;
  } else if (o.t==='plantenbak'){
    const rim=Math.min(w,h)*0.16;
    s+=R(x0,y0,w,h,`fill="${T.f}" stroke="${col}" stroke-width="${sw}"`)+R(x0+rim,y0+rim,w-2*rim,h-2*rim,`fill="#c9dcbf" stroke="${col}" stroke-width="${thin}"`);
    const r=(across-2*rim)*0.42, n=Math.max(1, Math.floor((along-2*rim)/(r*2.6)));
    for (let i=0;i<n;i++){ const u=ua+rim+(i+0.5)*(along-2*rim)/n, c=P(u,0); s+=`<circle cx="${r1(c[0])}" cy="${r1(c[1])}" r="${r1(r)}" fill="#7fae6b" stroke="${col}" stroke-width="${thin}"/>`; }
  } else if (o.t==='opslag'){
    s+=R(x0,y0,w,h,`fill="url(#${ic?'objHatchS':'objHatch'})" stroke="${col}" stroke-width="${sw}" stroke-dasharray="${r1(sw*4)} ${r1(sw*2.4)}"`);
  } else {   // machine: dubbele omtrek
    s+=R(x0,y0,w,h,`fill="${T.f}" stroke="${col}" stroke-width="${r1(sw*1.2)}"`);
    const ins=Math.min(Math.min(w,h)*0.14, 14);
    if (Math.min(w,h)>ins*3) s+=R(x0+ins,y0+ins,w-2*ins,h-2*ins,`fill="none" stroke="${col}" stroke-width="${thin}"`);
  }
  return s;
}
// label: rechtop op de afgedrukte pagina als het past, anders langs de lange kant (nooit op z'n kop),
// en past het nergens leesbaar in, dan net naast het object met een kort aanwijslijntje. Minimaal ≈ 2,7 mm op papier.
function mmPerPx(p, th){
  const [, , w0, h0]=rotBox(p.w,p.h,th||0), vw=w0+180, vh=h0+180;
  return vh/vw>0.95 ? Math.min(143/vw, 300/vh) : Math.min(281/vw, 222/vh);   // zelfde opmaak als pageHTML (staand of liggend)
}
function labelMinFs(p, th){ return 2.7/mmPerPx(p, th); }
function objLabel(p, o, th, ed){
  const txt=String(o.label||'').trim(); if (!txt) return '';
  const n=txt.length, fmin=labelMinFs(p,th), cap=fmin*1.35, rot=o.rot||0;
  const fit=(al,ac)=>Math.min(ac/0.8, al*0.92/(0.6*n));
  const norm=a=>(((a%360)+360)%360);
  let pick=null;
  // a. rechtop op de pagina (alleen als het object recht op de pagina staat)
  const rel=norm(rot+th)%180;
  if (rel<0.5 || rel>179.5 || Math.abs(rel-90)<0.5){ const al = Math.abs(rel-90)<0.5 ? o.h : o.w, ac = Math.abs(rel-90)<0.5 ? o.w : o.h, f=fit(al,ac); if (f>=fmin*0.93) pick={a:-th, fs:Math.min(f,cap)}; }   // rechtop mag tot ≈ 2,5 mm
  // b. langs de lange kant, leesbaar
  if (!pick){ let a = o.w>=o.h ? rot : rot+90; const f=fit(Math.max(o.w,o.h), Math.min(o.w,o.h)); if (f>=fmin){ const s=norm(a+th); if (s>=90 && s<270) a+=180; pick={a, fs:Math.min(f,cap)}; } }
  const T=(x,y,a,fs)=>`<g transform="translate(${r1(x)},${r1(y)}) rotate(${r1(a)})" pointer-events="none"><text y="${r1(fs*0.35)}" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-weight="700" font-size="${r1(fs)}" fill="${ed?'#1d2329':'#000'}" stroke="#fff" stroke-width="${r1(fs*0.2)}" stroke-linejoin="round" paint-order="stroke">${esc(txt)}</text></g>`;
  if (pick) return T(o.x, o.y, pick.a, pick.fs);
  // c. naast het object, onder (in paginarichting)
  const fs=fmin, tr=th*Math.PI/180, d=[Math.sin(tr), Math.cos(tr)], ar=rot*Math.PI/180;
  const ext=Math.abs(o.w/2*(Math.cos(ar)*d[0]+Math.sin(ar)*d[1]))+Math.abs(o.h/2*(-Math.sin(ar)*d[0]+Math.cos(ar)*d[1]));
  const g0=ext, g1=ext+fs*0.45, cc=ext+fs*0.45+fs*0.55;
  return `<path d="M${r1(o.x+d[0]*g0)} ${r1(o.y+d[1]*g0)}L${r1(o.x+d[0]*g1)} ${r1(o.y+d[1]*g1)}" stroke="${ed?'#1d2329':'#000'}" stroke-width="${r1(Math.max(1.2, fs*0.07))}" pointer-events="none"/>`+T(o.x+d[0]*cc, o.y+d[1]*cc, -th, fs);
}
function objectsSVG(p, th, ed){
  const has = Array.isArray(p.objects) && p.objects.length;
  if (!ed) return has ? `<g class="xl">${objectsInner(p,th,false)}</g>` : '';
  return `<g class="xl">${has?objectsInner(p,th,true):''}</g>`;
}
function objectsInner(p, th, ed){
  if (!Array.isArray(p.objects)) return '';
  const k = ed ? kpx() : 0; let h='';
  for (const o of p.objects){ const isSel = ed && sel.includes(o.id);
    const wn = ed ? objWarn(p,o) : '';
    h += `<g ${ed?`data-obj="${o.id}" style="cursor:move"`:`class="obj"`}><g transform="translate(${r1(o.x)},${r1(o.y)}) rotate(${o.rot||0})">${objBody(p,o,k,isSel)}</g>${objLabel(p,o,th,ed)}${wn?warnBadge(o,k,wn):''}</g>`; }
  return h;
}
function renderObjLayer(){ const g=cv.querySelector('#L g.xl'); if (g) g.innerHTML=objectsInner(P(),VR(),true); }
function objIcon(t, cls=''){ if (!OBJ_ICON_WH[t]) return shapeIcon(libShape, cls); const [w,h]=OBJ_ICON_WH[t]; return `<svg viewBox="0 0 46 26" class="wide ${cls}"><g transform="translate(23,13)">${objBody(null,{t,w,h,rot:0},0,false,true)}</g></svg>`; }

/* ---- uitlijnen op muren en andere objecten ---- */
function objSnapLines(p, ex){
  const xs=[], ys=[];
  if (p.walls && p.walls.segs){ const N=nmap(p.walls);
    for (const s of p.walls.segs){ const A=N.get(s.a), B=N.get(s.b); if (!A||!B) continue; const t=(s.t||WALL_T.binnen)/2;
      if (Math.abs(B.x-A.x)<1.5 && Math.abs(B.y-A.y)>4){ const x=(A.x+B.x)/2, a0=Math.min(A.y,B.y), a1=Math.max(A.y,B.y); xs.push({v:x-t,a0,a1,w:1},{v:x+t,a0,a1,w:1}); }
      else if (Math.abs(B.y-A.y)<1.5 && Math.abs(B.x-A.x)>4){ const y=(A.y+B.y)/2, a0=Math.min(A.x,B.x), a1=Math.max(A.x,B.x); ys.push({v:y-t,a0,a1,w:1},{v:y+t,a0,a1,w:1}); } } }
  for (const o of (p.objects||[])){ if (ex && ex.has(o.id)) continue; const b=objAABB(o);
    xs.push({v:b.x0,a0:b.y0,a1:b.y1},{v:b.x1,a0:b.y0,a1:b.y1},{v:(b.x0+b.x1)/2,a0:b.y0,a1:b.y1,c:1});
    ys.push({v:b.y0,a0:b.x0,a1:b.x1},{v:b.y1,a0:b.x0,a1:b.x1},{v:(b.y0+b.y1)/2,a0:b.x0,a1:b.x1,c:1}); }
  return {xs, ys};
}
// beste lijn voor een van de waarden (randen of midden); lo..hi = bereik loodrecht erop
function snapAxis(vals, lines, lo, hi, k){
  const thr=Math.min(8*k, 0.25/mpx()), M=80*k; let best=null, bd=thr;
  for (const L of lines){ if (L.w && (L.a1<lo-M || L.a0>hi+M)) continue;
    for (const v of vals){ if (!!v.c !== !!L.c) continue; const d=Math.abs(L.v-v.v); if (d<bd){ bd=d; best={line:L, val:v, d:L.v-v.v}; } } }
  return best;
}
function guideFor(L, lo, hi, k, vert){
  let g0, g1;
  if (L.w){ g0=Math.min(lo, Math.max(L.a0, lo-60*k)); g1=Math.max(hi, Math.min(L.a1, hi+60*k)); } else { g0=Math.min(lo,L.a0); g1=Math.max(hi,L.a1); }
  g0-=10*k; g1+=10*k;
  return vert ? [L.v,g0,L.v,g1] : [g0,L.v,g1,L.v];
}
function snapAxisAll(vals, lines, lo, hi, k){
  const thr=Math.min(8*k, 0.25/mpx()), M=80*k, out=[];
  for (const L of lines){ if (L.w && (L.a1<lo-M || L.a0>hi+M)) continue;
    for (const v of vals){ if (!!v.c !== !!L.c) continue; const d=Math.abs(L.v-v.v); if (d<thr) out.push({line:L, val:v, d:L.v-v.v, e:d}); } }
  return out.sort((a,b)=>a.e-b.e).slice(0,4);
}
// uitlijnen: de dichtstbijzijnde lijn, maar liever een die het object niet in een muur schuift (bijv. bij een verspringing:
// het vlak waar het echt tegenaan staat, niet het verder liggende)
function objSnapMove(o, lines, k){
  const b=objAABB(o), cx=(b.x0+b.x1)/2, cy=(b.y0+b.y1)/2, p=P();
  const XS=[...snapAxisAll([{v:b.x0},{v:b.x1},{v:cx,c:1}], lines.xs, b.y0, b.y1, k), null], YS=[...snapAxisAll([{v:b.y0},{v:b.y1},{v:cy,c:1}], lines.ys, b.x0, b.x1, k), null];
  const combos=[]; for (const a of XS) for (const c of YS) combos.push([a,c, (a?0:1)+(c?0:1), (a?a.e:0)+(c?c.e:0)]);
  combos.sort((m,n)=>m[2]-n[2] || m[3]-n[3]);
  let pick=combos[0];
  if (p.walls && combos.length>1){ for (const cb of combos){ const t={...o, x:o.x+(cb[0]?cb[0].d:0), y:o.y+(cb[1]?cb[1].d:0)}; if (!objWallHits(p,t).length){ pick=cb; break; } } }
  const sx=pick[0], sy=pick[1];
  const dx=sx?sx.d:0, dy=sy?sy.d:0, guides=[];
  if (sx) guides.push(guideFor(sx.line, b.y0+dy, b.y1+dy, k, true));
  if (sy) guides.push(guideFor(sy.line, b.x0+dx, b.x1+dx, k, false));
  return {dx, dy, guides};
}

/* ---- plaatsen ---- */
function ghostObj(t, q, alt){
  const T=OBJ_T[t], ppm=pxPerM(), S=t==='tekening' ? (DATA.shapes||{})[libShape] : null;
  const o={id:'ghost', t, x:q[0], y:q[1], w:r1(S ? S.w : T.w*ppm), h:r1(S ? S.h : T.h*ppm), rot:0, label:''}; if (S) o.shape=libShape;
  let guides=[];
  if (S && !alt){ const s_=objSnapMove(o, objSnapLines(P()), kpx()); o.x+=s_.dx; o.y+=s_.dy; guides=s_.guides; alt=true; }   // vorm uit de tekening: wel uitlijnen, niet vanzelf draaien
  if (!alt){ const p=P(), lines=objSnapLines(p), wr = o.w!==o.h ? wallRotNear(q, Math.max(1.2*ppm, 30*kpx())) : null;
    // lange zijde langs de muur ernaast; past dat niet zonder door een muur te gaan, dan de andere stand
    const rots = wr!==null ? [wr, (wr+90)%180] : (o.w!==o.h ? [0,90] : [0]); let best=null;
    // nooit buiten de tekening of aan de andere kant van een muur dan waar je loslaat
    const okPos=c=>{ const b=objAABB(c); return b.x0>=-2 && b.y0>=-2 && b.x1<=p.w+2 && b.y1<=p.h+2 && !pathCrossesWall(p, q, [c.x,c.y]); };
    for (const r of rots){ const t0={...o, rot:r, x:q[0], y:q[1]}, s=objSnapMove(t0, lines, kpx()); t0.x+=s.dx; t0.y+=s.dy; const hits=objWallHits(p,t0).length+(okPos(t0)?0:100);
      if (!best || hits<best.hits){ best={o:t0, g:s.guides, hits}; } if (!hits) break; }
    if (best.hits) for (const r of rots) for (const sg of [0,1,-1]){ const t1=pushOut(p, {...o, rot:r, x:q[0], y:q[1]}, sg); if (!okPos(t1)) continue; const h=objWallHits(p,t1).length;   // beide standen, beide kanten van de muur
      if (h<best.hits){ best={o:t1, g:[], hits:h}; if (!h) break; } }
    Object.assign(o, {rot:best.o.rot, x:best.o.x, y:best.o.y}); guides=best.g; }
  o.x=r1(o.x); o.y=r1(o.y);
  return {o, guides};
}
function wallRotNear(q, R){ const p=P(), w=p.walls; if (!w) return null; const N=nmap(w); let best=null, bd=R;
  for (const s of w.segs){ const A=N.get(s.a), B=N.get(s.b); if (!A||!B) continue; const L=Math.hypot(B.x-A.x,B.y-A.y); if (L<1/mpx(p)) continue; if (!isStraightDir(p,[B.x-A.x,B.y-A.y])) continue;
    const d=distSeg(q,A,B); if (d<bd){ bd=d; best=s; } }
  if (!best) return null; const A=N.get(best.a), B=N.get(best.b); let a=Math.atan2(B.y-A.y,B.x-A.x)*180/Math.PI; a=((a%180)+180)%180; if (Math.abs(a-180)<2) a=0;
  return Math.abs(a-Math.round(a))<0.05 ? Math.round(a) : r1(a); }
function placeObj(t, q, alt){
  if (!OBJ_T[t] || (t==='tekening' && !(DATA.shapes||{})[libShape])) return;
  const g=ghostObj(t, q, alt); pushUndo(); const p=P(); if (!Array.isArray(p.objects)) p.objects=[];
  const o=g.o; o.id=uid('x'); p.objects.push(o); objGhost=null; dismissTip('obj');
  setTool('select'); sel=[o.id]; render();
  objFlash(o, t==='tekening' ? 'Geplaatst. Sleep om te verplaatsen, sleep de hoekjes voor de maat; draaien en dupliceren in de werkbalk.' : `${OBJ_T[t].n} geplaatst. Sleep om te verplaatsen, sleep de hoekjes voor de maat; naam en draaien in de werkbalk.`);
}
function nextLabel(s){
  s=String(s||''); let m=s.match(/^(.*?)(\d+)$/); if (m) return m[1]+(+m[2]+1);
  m=s.match(/^(.*\s|)([A-Y])$/); if (m) return m[1]+String.fromCharCode(m[2].charCodeAt(0)+1);
  return s;
}
// kopie direct ernaast langs de lange kant (stellingen en kasten sluiten aan, de rest met een looppad van 0,5 m)
function dupObject(p, o){
  const long=o.w>=o.h, gap=(o.t==='stelling'||o.t==='kast') ? 0 : 0.5*pxPerM(p);
  for (const sg of [1,-1]){   // eerst ernaast in de rij, anders aan de andere kant
    const c=clone(o); c.id=uid('x'); const v=objRotV(o, long ? sg*(o.w+gap) : 0, long ? 0 : sg*(o.h+gap)); c.x=r1(o.x+v[0]); c.y=r1(o.y+v[1]); c.label=nextLabel(o.label);
    if (objWallHits(p,c, true).length) continue;   // de rij stopt bij elke muur door de kopie heen (muren langs de zijde waar hij tegenaan staat tellen niet)
    { const b=objAABB(c); if (b.x0<-2 || b.y0<-2 || b.x1>p.w+2 || b.y1>p.h+2) continue; }   // niet buiten de tekening
    if (pathCrossesWall(p, [o.x,o.y], [c.x,c.y])) continue;   // ook niet als het origineel zelf al over een muur staat
    const bc=objAABB(c); if ((p.objects||[]).some(z=>{ const b=objAABB(z), ix=Math.min(b.x1,bc.x1)-Math.max(b.x0,bc.x0), iy=Math.min(b.y1,bc.y1)-Math.max(b.y0,bc.y0); return ix>2 && iy>2; })) continue;   // niet op een ander object
    p.objects.push(c); return c; }
  // geen vrije plek: toch dupliceren, gewoon ernaast (of iets verschoven als dat buiten de tekening valt) — de gebruiker sleept hem zelf goed
  for (const sg of [1,-1]){ const c=clone(o); c.id=uid('x'); const v=objRotV(o, long ? sg*(o.w+gap) : 0, long ? 0 : sg*(o.h+gap)); c.x=r1(o.x+v[0]); c.y=r1(o.y+v[1]); c.label=nextLabel(o.label);
    const b=objAABB(c); if (b.x0<-2 || b.y0<-2 || b.x1>p.w+2 || b.y1>p.h+2) continue; c._forced=true; p.objects.push(c); return c; }
  const c=clone(o); c.id=uid('x'); c.x=r1(o.x+20); c.y=r1(o.y+20); c.label=nextLabel(o.label); c._forced=true; p.objects.push(c); return c;
}
function pathCrossesWall(p, a, b){ if (!p.walls) return false; const N=nmap(p.walls), o=(p_,q,r)=>(q[0]-p_[0])*(r[1]-p_[1])-(q[1]-p_[1])*(r[0]-p_[0]);
  return p.walls.segs.some(s=>{ const A=N.get(s.a), B=N.get(s.b); if (!A||!B) return false; const c=[A.x,A.y], d=[B.x,B.y]; return o(a,b,c)*o(a,b,d)<0 && o(c,d,a)*o(c,d,b)<0; }); }
function wisReplaceHTML(){
  return `<div class="sec"><h3>Echt verwijderen</h3><p class="muted" style="margin:0 0 8px">Gum alles weg wat binnen dit vlak ligt: symbolen, teksten, vluchtroutes${wallEdit?', muren, deuren':''} en machines. De lijnen op de onderlegger worden hier definitief wit, en het wisvlak zelf verdwijnt. Ophanglocaties blijven staan.${wallEdit?'':' Muren staan op slot en blijven staan (zet "Muren en deuren bewerken" aan om ze mee te gummen).'}</p>
    <button class="btn danger" data-a="wiserase">Alles hierbinnen echt verwijderen</button></div><div class="sec"><h3>Oude machine of stelling hier?</h3><p class="muted" style="margin:0 0 8px">Het wisvlak dekt de oude lijnen op de onderlegger af. Zet er met één klik een nieuw object op, precies op deze plek:</p>
    <div class="pal">${['machine','stelling','werkbank','kast','opslag'].map(t=>`<button class="pi wide" data-wrep="${t}">${objIcon(t)}<span>Vervangen door ${esc(OBJ_T[t].n.toLowerCase())}</span></button>`).join('')}</div></div>`;
}
// ---- gum: alles binnen een rechthoek echt weghalen (muren en routes worden op de rand afgeknipt) ----
function clipT(ax,ay,bx,by,r){ let t0=0,t1=1; const dx=bx-ax, dy=by-ay;
  for (const [pp,q] of [[-dx,ax-r.x],[dx,r.x+r.w-ax],[-dy,ay-r.y],[dy,r.y+r.h-ay]]){ if (Math.abs(pp)<1e-9){ if (q<0) return null; continue; } const t=q/pp; if (pp<0){ if (t>t1) return null; if (t>t0) t0=t; } else { if (t<t0) return null; if (t<t1) t1=t; } }
  return t1-t0>1e-6 ? [t0,t1] : null; }
function eraseRect(p, r, walls){
  const inn=(x,y)=>x>=r.x && x<=r.x+r.w && y>=r.y && y<=r.y+r.h, n={sym:0,lab:0,obj:0,route:0,wall:0,open:0,area:0};
  const keep=(arr,f,key)=>{ const b=arr.length, out=arr.filter(e=>!f(e)); n[key]+=b-out.length; return out; };
  p.symbols=keep(p.symbols, e=>inn(e.x,e.y), 'sym'); p.labels=keep(p.labels, e=>inn(e.x,e.y), 'lab');
  if (p.objects) p.objects=keep(p.objects, o=>inn(o.x,o.y), 'obj');
  p.areas=keep(p.areas, a=>a.t!=='wis' && inn(a.x,a.y) && inn(a.x+a.w,a.y+a.h), 'area');
  // vluchtroutes: de stukken buiten het vlak blijven over
  const routes=[];
  for (const rt of p.routes){ const pieces=[]; let cur=[];
    for (let i=0;i<rt.pts.length-1;i++){ const [ax,ay]=rt.pts[i], [bx,by]=rt.pts[i+1], c=clipT(ax,ay,bx,by,r), at=t=>[r1(ax+(bx-ax)*t), r1(ay+(by-ay)*t)];
      if (!c){ if (!cur.length) cur.push(rt.pts[i]); cur.push(rt.pts[i+1]); continue; }
      if (c[0]>1e-6){ if (!cur.length) cur.push(rt.pts[i]); cur.push(at(c[0])); }
      if (cur.length>=2) pieces.push(cur); cur=[];
      if (c[1]<1-1e-6) cur=[at(c[1]), rt.pts[i+1]]; }
    if (cur.length>=2) pieces.push(cur);
    const good=pieces.filter(q=>q.reduce((L,pt,i)=>i?L+Math.hypot(pt[0]-q[i-1][0],pt[1]-q[i-1][1]):0,0)>8);
    if (good.length!==1 || good[0].length!==rt.pts.length || good[0].some((pt,i)=>pt[0]!==rt.pts[i][0]||pt[1]!==rt.pts[i][1])) n.route++;
    good.forEach((q,i)=>routes.push(Object.assign(clone(rt), {id: i? uid('r') : rt.id, pts:q}))); }
  p.routes=routes;
  if (walls && p.walls){ const W=p.walls, N=nmap(W), ops=p.openings||[], segs=[];
    for (const sg of W.segs){ const A=N.get(sg.a), B=N.get(sg.b); if (!A||!B){ segs.push(sg); continue; } const c=clipT(A.x,A.y,B.x,B.y,r);
      if (!c){ segs.push(sg); continue; } n.wall++;
      const mk=t=>{ const q={id:uid('n'), x:r1(A.x+(B.x-A.x)*t), y:r1(A.y+(B.y-A.y)*t)}; W.nodes.push(q); return q.id; };
      let s1=null, s2=null;
      if (c[0]>1e-3){ s1=Object.assign(clone(sg), {b:mk(c[0])}); segs.push(s1); }
      if (c[1]<1-1e-3){ s2=Object.assign(clone(sg), {id: s1 ? uid('w') : sg.id, a:mk(c[1])}); segs.push(s2); }
      for (const o of ops){ if (o.seg!==sg.id) continue; const t=o.pos;
        if (t>=c[0] && t<=c[1]){ o._del=true; n.open++; }
        else if (t<c[0] && s1){ o.seg=s1.id; o.pos=t/c[0]; }
        else if (t>c[1] && s2){ o.seg=s2.id; o.pos=(t-c[1])/(1-c[1]); }
        else { o._del=true; n.open++; } } }
    W.segs=segs; if (p.openings) p.openings=p.openings.filter(o=>!o._del);
    const used=new Set(); W.segs.forEach(z=>{ used.add(z.a); used.add(z.b); }); W.nodes=W.nodes.filter(q=>used.has(q.id)); }
  return n;
}
// onderlegger: rechthoek definitief wit maken (nieuwe versie; Ctrl+Z zet de vorige terug)
async function bakeWhite(p, r){
  ulInit(p); const img=new Image(); img.src=p.underlay; await img.decode();
  const door = !!p.ulAlpha && !/^data:image\/jpe?g/i.test(p.underlay||'') && await ulMeet(p.underlay).catch(()=>false);
  const c=document.createElement('canvas'); c.width=p.w; c.height=p.h; const g=c.getContext('2d'); g.drawImage(img,0,0,p.w,p.h); if (door) g.clearRect(r.x,r.y,r.w,r.h); else { g.fillStyle='#fff'; g.fillRect(r.x,r.y,r.w,r.h); }
  const blob=await new Promise(res=>c.toBlob(res,'image/png'));
  let url=null; if (HOST){ if (!CLOUD.assets) throw new Error('geen opslag voor plaatjes'); url=(await CLOUD.assets.upload(blob)).url; }
  const src = url || await new Promise(res=>{ const fr=new FileReader(); fr.onload=()=>res(fr.result); fr.readAsDataURL(blob); });
  UL[p.id].push({src, url}); return UL[p.id].length-1;
}
let wisBusy=false;
async function wisErase(a){
  const p=P(), r={x:a.x,y:a.y,w:a.w,h:a.h}; if (wisBusy) return; wisBusy=true;
  const btn=$('[data-a="wiserase"]'); if (btn){ btn.disabled=true; btn.textContent='Bezig met gummen…'; } $('#hint').innerHTML='<b>Bezig met gummen…</b>';
  let v=null; try { v=await bakeWhite(p, r); } catch(e){ console.warn(e); } wisBusy=false;
  pushUndo();
  const n=eraseRect(p, r, wallEdit);
  if (v!=null){ p.areas=p.areas.filter(z=>z.id!==a.id); const U=UL[p.id][v]; p._ulv=v; p.underlay=U.src; if (U.url) p.underlayUrl=U.url; else delete p.underlayUrl; }
  sel=[]; markDirty(); render();
  const parts=[]; const pl=(k,a1,an)=>{ if (n[k]) parts.push(n[k]===1?a1:`${n[k]} ${an}`); };
  pl('sym','1 symbool','symbolen'); pl('lab','1 tekst','teksten'); pl('route','1 vluchtroute ingekort','vluchtroutes ingekort'); pl('wall','1 muur afgeknipt','muren afgeknipt'); pl('open','1 deur/raam','deuren/ramen'); pl('obj','1 machine/object','machines/objecten'); pl('area','1 vlak','vlakken');
  const what = parts.length ? 'Verwijderd: '+parts.join(', ')+'.' : 'Er lag niets bewerkbaars binnen het vlak.';
  if (v!=null) flash(`${what} De onderlegger is hier wit gemaakt. Ctrl+Z zet alles terug.`);
  else flashWarn(`${what} De onderlegger kon niet worden aangepast, daarom blijft het wisvlak staan.`);
}
function replaceWisWith(a, t){
  if (!a || !OBJ_T[t]) return; pushUndo(); const p=P(); if (!Array.isArray(p.objects)) p.objects=[];
  const ins=Math.min(6, 0.05*Math.min(a.w,a.h));
  const o={id:uid('x'), t, x:r1(a.x+a.w/2), y:r1(a.y+a.h/2), w:r1(a.w-2*ins), h:r1(a.h-2*ins), rot:0, label:''};
  p.objects.push(o); if (tool!=='select') setTool('select'); sel=[o.id]; render(); objFlash(o, `${OBJ_T[t].n} op het wisvlak gezet. Het wisvlak blijft eronder en dekt de oude lijnen af.`);
}

/* ---- selecteren, slepen, maat, draaien ---- */
function objHover(ev){
  const t=ev.target.closest && ev.target.closest('[data-obj],[data-xgrip]');
  const id = t ? (t.dataset.obj || t.dataset.for) : null;
  if (id!==xhov){ xhov=id; renderWallOverlay(); }
}
function objGripDown(ev){
  if (!bkOn()) return false;
  const gr=ev.target.closest('[data-xgrip]'), rh=ev.target.closest('[data-xrot]'); if (!gr && !rh) return false;
  const id=(gr||rh).dataset.for, o=(P().objects||[]).find(z=>z.id===id); if (!o) return false;
  if (ev.shiftKey) return objSelectDown(ev, id);   // Shift+klik op een greep = selectie aanvullen, niet vervormen
  if (objDblHit(ev, id)) return true;   // tweede klik van een dubbelklik op een dun object valt vaak op een greep: dan toch naam bewerken
  sel=[id];
  if (gr){ const [gx,gy]=gr.dataset.xgrip.split(',').map(Number); drag={k:'xsize', id, gx, gy, o0:clone(o), sx:ev.clientX, sy:ev.clientY, moved:false, lines:objSnapLines(P(), new Set([id]))}; }
  else drag={k:'xrot', id, o0:clone(o), sx:ev.clientX, sy:ev.clientY, moved:false};
  render(); return true;
}
function objSelectDown(ev, force){
  if (!bkOn()) return false;
  const t=force ? null : ev.target.closest('[data-obj]'); if (!t && !force) return false;
  const id=force || t.dataset.obj, o=(P().objects||[]).find(z=>z.id===id); if (!o) return false;
  if (ev.shiftKey){ sel = sel.includes(id) ? sel.filter(x=>x!==id) : sel.concat(id); render(); return true; }
  if (sel.length>1 && sel.includes(id)){ const m=toMap(ev); drag={k:'move', start:m, last:m, moved:false}; return true; }
  if (objDblHit(ev, id)) return true;
  sel=[id]; drag={k:'xmove', id, start:toMapF(ev), sx:ev.clientX, sy:ev.clientY, c0:{x:o.x,y:o.y}, moved:false, lines:objSnapLines(P(), new Set([id]))};
  render(); return true;
}
function objDblHit(ev, id){
  if (!(lastObjUp && lastObjUp.id===id && performance.now()-lastObjUp.t<450 && Math.hypot(ev.clientX-lastObjUp.cx, ev.clientY-lastObjUp.cy)<8)) return false;
  ev.preventDefault(); lastObjUp=null; sel=[id]; drag=null; render(); setTimeout(()=>{ const i=$('#wtbXName'); if (i){ i.focus(); i.select(); } },0); return true;
}
function objResize(d, q, alt, k){
  const o0=d.o0, a=(o0.rot||0)*Math.PI/180, c=Math.cos(a), s=Math.sin(a), MIN=6;
  let lx=(q[0]-o0.x)*c+(q[1]-o0.y)*s, ly=-(q[0]-o0.x)*s+(q[1]-o0.y)*c;
  let w=o0.w, h=o0.h, cxl=0, cyl=0;
  const solve=()=>{ w=o0.w; h=o0.h; cxl=0; cyl=0;
    if (d.gx){ const f=-d.gx*o0.w/2; w=Math.max(MIN, d.gx*(lx-f)); cxl=f+d.gx*w/2; }
    if (d.gy){ const f=-d.gy*o0.h/2; h=Math.max(MIN, d.gy*(ly-f)); cyl=f+d.gy*h/2; } };
  const cur=()=>({x:o0.x+cxl*c-cyl*s, y:o0.y+cxl*s+cyl*c, w, h, rot:o0.rot});
  solve(); const guides=[];
  if (!alt && (o0.rot||0)%90===0){
    for (const ax of ['gx','gy']){ if (!d[ax]) continue;
      const b=objAABB(cur()), dir = ax==='gx' ? [d.gx*c, d.gx*s] : [-d.gy*s, d.gy*c];
      const vert=Math.abs(dir[0])>0.5, side=Math.sign(vert?dir[0]:dir[1]);
      const val = vert ? (side>0?b.x1:b.x0) : (side>0?b.y1:b.y0);
      const sn = snapAxis([{v:val}], vert?d.lines.xs:d.lines.ys, vert?b.y0:b.x0, vert?b.y1:b.x1, k);
      if (sn){ const e=sn.d*side; if (ax==='gx') lx+=d.gx*e; else ly+=d.gy*e; solve(); const b2=objAABB(cur()); guides.push(guideFor(sn.line, vert?b2.y0:b2.x0, vert?b2.y1:b2.x1, k, vert)); } } }
  const o=(P().objects||[]).find(z=>z.id===d.id); const r=cur(); o.x=r1(r.x); o.y=r1(r.y); o.w=r1(w); o.h=r1(h);
  return {guides, dims:true};
}
function objDragMove(ev){
  const d=drag;
  if (!d.moved){ if (Math.hypot(ev.clientX-d.sx, ev.clientY-d.sy)<4) return; pushUndo(); d.moved=true; xhov=null; $('#wtb').hidden=true; dragHintKey=''; dragHint(); }
  const q=toMapF(ev), o=(P().objects||[]).find(z=>z.id===d.id), k=kpx(); if (!o) return;
  if (d.k==='xmove'){
    o.x=d.c0.x+q[0]-d.start[0]; o.y=d.c0.y+q[1]-d.start[1]; let guides=[];
    if (!ev.altKey){ const s=objSnapMove(o, d.lines, k); o.x+=s.dx; o.y+=s.dy; guides=s.guides; }
    o.x=r1(o.x); o.y=r1(o.y); objFx={guides};
  } else if (d.k==='xsize') objFx=objResize(d, q, ev.altKey, k);
  else { const a=Math.atan2(q[1]-o.y, q[0]-o.x)*180/Math.PI+90; let r = ev.altKey ? Math.round(a) : Math.round(a/15)*15; o.rot=((r%360)+360)%360; objFx={guides:[], angle:true}; }
  renderObjLayer(); renderWallOverlay(); syncObjProps(o);
}
function objDragUp(ev, d){
  objFx=null; if (d.moved){ const o_=(P().objects||[]).find(z=>z.id===d.id); if (o_) delete o_.imp; }
  if (d.k==='xmove' && !d.moved){
    const dbl = lastObjUp && lastObjUp.id===d.id && performance.now()-lastObjUp.t<450;
    lastObjUp = dbl ? null : {id:d.id, t:performance.now(), cx:ev.clientX, cy:ev.clientY};
    render(); if (dbl){ const i=$('#wtbXName'); if (i){ i.focus(); i.select(); } } return;
  }
  lastObjUp = d.moved ? null : {id:d.id, t:performance.now(), cx:ev.clientX, cy:ev.clientY};   // klik op een greep telt ook als eerste klik van een dubbelklik
  render();
  if (d.moved){ const o=(P().objects||[]).find(z=>z.id===d.id); const w=o && objWarn(P(),o); if (w) flashWarn(w); }
}
function setObjSize(o, wTxt, hTxt){
  const p=P(), ppm=pxPerM(p), w=parseNum(wTxt), h=parseNum(hTxt);
  const nw = w>0 ? r1(Math.max(6, w*ppm)) : o.w, nh = h>0 ? r1(Math.max(6, h*ppm)) : o.h;
  if (Math.abs(nw-o.w)<0.05 && Math.abs(nh-o.h)<0.05){ render(); return; }
  pushUndo(); o.w=nw; o.h=nh; delete o.imp; render(); const wn=objWarn(P(),o); if (wn) flashWarn(wn);
}
// object over een muur heen: haaks op die muur verschuiven tot het er aan de kant van zijn middelpunt tegenaan staat
// haaks van de geraakte muur(en) af schuiven, naar de kant van het middelpunt (of naar kant sg0 als die is opgegeven)
function pushOut(p, o, sg0){ if (!p.walls) return o; const N=nmap(p.walls);
  for (let it=0; it<3; it++){ const ids=objWallHits(p,o); if (!ids.length) break; const s=p.walls.segs.find(z=>z.id===ids[0]), A=N.get(s.a), B=N.get(s.b), L=Math.hypot(B.x-A.x,B.y-A.y)||1;
    const nw=[-(B.y-A.y)/L,(B.x-A.x)/L], a=(o.rot||0)*Math.PI/180, u=[Math.cos(a),Math.sin(a)], v=[-Math.sin(a),Math.cos(a)];
    const e=Math.abs(o.w/2*(u[0]*nw[0]+u[1]*nw[1]))+Math.abs(o.h/2*(v[0]*nw[0]+v[1]*nw[1])), cur=(o.x-A.x)*nw[0]+(o.y-A.y)*nw[1], sg=it===0&&sg0 ? sg0 : (cur>=0?1:-1), tgt=sg*((s.t||WALL_T.binnen)/2+e);
    o.x=r1(o.x+nw[0]*(tgt-cur)); o.y=r1(o.y+nw[1]*(tgt-cur)); }
  return o; }
function snapInside(o){ const p=P(); if (!p.walls) return; pushUndo(); pushOut(p, o);
  render(); const w=objWarn(p,o); if (w) flashWarn(w); else flash(`${objName(o)} staat nu binnen, tegen de muur aan.`); }
function rotObj90(o){ pushUndo(); o.rot=((o.rot||0)+90)%360; delete o.imp; render(); const w=objWarn(P(),o); if (w) flashWarn(w); }
function setObjLabel(o, v, src){
  if (xLabelUndo!==o.id){ pushUndo(); xLabelUndo=o.id; }
  o.label=v; renderObjLayer(); markDirty();
  for (const id of ['#wtbXName','#pObjName']){ const i=$(id); if (i && i!==src) i.value=v; }
  const hd=$('#props .selhead b'); if (hd) hd.textContent=objName(o);
}

/* ---- overlay: omtrek, grepen, maten, hulplijnen ---- */
function pill(x, y, txt, k, strong){
  const fs=12*k, tw=txt.length*fs*0.6+12*k, th=fs*1.65;
  return `<g transform="translate(${r1(x)},${r1(y)}) rotate(${-VR()})"><rect x="${r1(-tw/2)}" y="${r1(-th/2)}" width="${r1(tw)}" height="${r1(th)}" rx="${r1(4*k)}" fill="${strong?'#1e66f5':'#fff'}" stroke="#1e66f5" stroke-width="${r1(k)}"/><text y="${r1(fs*0.36)}" text-anchor="middle" font-family="Segoe UI,Arial,sans-serif" font-size="${r1(fs)}" font-weight="600" fill="${strong?'#fff':'#1d2329'}">${esc(txt)}</text></g>`;
}
function objDimPills(p, o, k, strong){
  const a=(o.rot||0)*Math.PI/180, ac=Math.abs(Math.cos(a)), as=Math.abs(Math.sin(a)), fs=12*k, th=fs*1.65;
  const tW=fmtM(o.w,p), tH=fmtM(o.h,p), wW=tW.length*fs*0.6+12*k, wH=tH.length*fs*0.6+12*k;
  const offW=o.h/2+10*k+(th/2)*ac+(wW/2)*as, offH=o.w/2+10*k+(wH/2)*ac+(th/2)*as;
  const v1=objRotV(o,0,offW), v2=objRotV(o,offH,0);
  return pill(o.x+v1[0], o.y+v1[1], tW, k, strong) + pill(o.x+v2[0], o.y+v2[1], tH, k, strong);
}
function objOutline(o, col, op, sw){ return `<rect x="${r1(-o.w/2)}" y="${r1(-o.h/2)}" width="${r1(o.w)}" height="${r1(o.h)}" transform="translate(${r1(o.x)},${r1(o.y)}) rotate(${o.rot||0})" fill="none" stroke="${col}" stroke-opacity="${op}" stroke-width="${r1(sw)}"/>`; }
const GRIP_CUR = ['ew-resize','nwse-resize','ns-resize','nesw-resize'];
function objGrips(o, k, withRot){
  let g=''; const small=Math.min(o.w,o.h)/k<26, gs=9*k;
  for (const gx of [-1,0,1]) for (const gy of [-1,0,1]){ if (!gx && !gy) continue;
    const edge=!gx||!gy, eL=(gx ? o.h : o.w)/k, tiny=edge && eL<16;
    let lx=gx*o.w/2, ly=gy*o.h/2;
    if (tiny){ lx+=gx*8*k; ly+=gy*8*k; }                 // korte kant (bijv. kop van een stelling): greep naar buiten, altijd te pakken
    if (small && !edge){ lx+=gx*7*k; ly+=gy*7*k; }
    const v=objRotV(o,lx,ly), x=o.x+v[0], y=o.y+v[1], dv=objRotV(o,gx,gy);
    const ang=((Math.atan2(dv[1],dv[0])*180/Math.PI)%180+180)%180, cur=GRIP_CUR[Math.round(ang/45)%4];
    const gl=(tiny ? 9 : Math.min(14, Math.max(9, eL*0.42)))*k, W = edge ? (gx ? 6*k : gl) : gs, H = edge ? (gx ? gl : 6*k) : gs;
    g+=`<rect data-xgrip="${gx},${gy}" data-for="${o.id}" x="${r1(x-W/2)}" y="${r1(y-H/2)}" width="${r1(W)}" height="${r1(H)}" rx="${r1(edge?3*k:1.5*k)}" transform="rotate(${o.rot||0} ${r1(x)} ${r1(y)})" fill="#fff" stroke="#1e66f5" stroke-width="${r1(2.2*k)}" style="cursor:${cur}"/>`; }
  if (withRot){ const t0=objRotV(o,0,-o.h/2), t1=objRotV(o,0,-o.h/2-24*k), hx=o.x+t1[0], hy=o.y+t1[1];
    g+=`<path d="M${r1(o.x+t0[0])} ${r1(o.y+t0[1])}L${r1(hx)} ${r1(hy)}" stroke="#1e66f5" stroke-width="${r1(1.5*k)}" pointer-events="none"/>`;
    g+=`<g data-xrot="1" data-for="${o.id}" style="cursor:grab"><circle cx="${r1(hx)}" cy="${r1(hy)}" r="${r1(8*k)}" fill="#fff" stroke="#1e66f5" stroke-width="${r1(2.2*k)}"/><g transform="translate(${r1(hx-6*k)},${r1(hy-6*k)}) scale(${r1(k/2)})" color="#1e66f5">${IC_ROT.replace('<svg viewBox="0 0 24 24">','').replace('</svg>','')}</g></g>`; }
  return g;
}
function objOverlaySVG(p, k){
  let h='', g='';
  if (drag && drag.k==='box'){ const x=Math.min(drag.x0,drag.x1), y=Math.min(drag.y0,drag.y1); h+=`<rect x="${r1(x)}" y="${r1(y)}" width="${r1(Math.abs(drag.x1-drag.x0))}" height="${r1(Math.abs(drag.y1-drag.y0))}" fill="#1e66f5" fill-opacity=".08" stroke="#1e66f5" stroke-width="${r1(1.5*k)}" stroke-dasharray="${r1(6*k)} ${r1(4*k)}"/>`; }
  const G=[...(objGhost?objGhost.guides:[]), ...(objFx?objFx.guides:[])];
  for (const q of G) h+=`<line x1="${r1(q[0])}" y1="${r1(q[1])}" x2="${r1(q[2])}" y2="${r1(q[3])}" stroke="#e5337a" stroke-width="${r1(2*k)}" stroke-dasharray="${r1(7*k)} ${r1(4*k)}"/>`;
  if (objGhost && objGhost.o){ const o=objGhost.o; h+=`<g opacity=".8" transform="translate(${r1(o.x)},${r1(o.y)})">${objBody(p,o,k,true)}</g>`+objDimPills(p,o,k,false); }
  if (tool!=='select' || !Array.isArray(p.objects)) return [h,g];
  const one = sel.length===1 ? p.objects.find(o=>o.id===sel[0]) : null;
  const hov = xhov && !drag && !sel.includes(xhov) ? p.objects.find(o=>o.id===xhov) : null;
  if (hov){ h+=objOutline(hov,'#1e66f5',.45,4*k); g+=objGrips(hov,k,false); }
  for (const id of sel){ const o=p.objects.find(z=>z.id===id); if (o && o!==one) h+=objOutline(o,'#1e66f5',.3,6*k); }
  if (one){
    const dk = drag && drag.moved ? drag.k : null;
    h+=objOutline(one,'#1e66f5',.22,7*k);
    if (dk!=='xmove' && dk!=='move') h+=objDimPills(p, one, k, dk==='xsize');
    if (dk==='xrot'){ const t1=objRotV(one,0,-one.h/2-46*k); h+=pill(one.x+t1[0], one.y+t1[1], `${one.rot||0}°`, k, true); }
    if (dk!=='move') g+=objGrips(one, k, dk!=='xmove');
  }
  return [h,g];
}

/* ---- zwevende werkbalk ---- */
function placeObjToolbar(tb, o, p){
  const key='objects'+o.id+'|'+(p.scale||0)+'|'+[r1(o.w),r1(o.h),o.rot||0,o.t,objWallHits(p,o).length?1:0].join();
  const editing = document.activeElement && document.activeElement.tagName==='INPUT' && tb.contains(document.activeElement);
  if (tb.dataset.key!==key && !editing){ tb.innerHTML=wtbObjHTML(o,p); tb.dataset.key=key; bindObjWtb(o); }
  tb.hidden=false;
  const sp=toScr(), k=kpx(), bw=tb.offsetWidth, bh=tb.offsetHeight;
  // object + maatlabels + draaigreep vrijhouden
  const ext=Object.assign({}, o, {w:o.w+2*Math.max(70*k, o.w*0.1), h:o.h+2*34*k});
  const U=scrRect(objCorners(ext).map(([x,y])=>sp(x,y)), 4), m=sp(o.x,o.y), gap=8;
  tbPlace(tb, [[m[0]-bw/2, U[1]-gap-bh], [m[0]-bw/2, U[3]+gap], [U[2]+gap, m[1]-bh/2], [U[0]-gap-bw, m[1]-bh/2]], [U]);
}
function objM(px,p){ return (px/pxPerM(p)).toFixed(2).replace('.',','); }
function wtbObjHTML(o,p){
  const est=!p.scale;
  return `<div class="tl"><b>${esc(objT(o).n)}</b><span>${o.rot||0}°</span></div>
    <div class="len"><div><input id="wtbXName" class="nm" autocomplete="off" placeholder="Naam op de kaart…" value="${esc(o.label||'')}" title="Naam; staat midden in het object op de plattegrond"></div><small>naam (mag leeg)</small></div>
    <div class="len"><div><input id="wtbXW" class="ow ${est?'est':''}" inputmode="decimal" autocomplete="off" value="${objM(o.w,p)}" title="Breedte in meter; Enter = toepassen"><span class="x">×</span><input id="wtbXH" class="ow ${est?'est':''}" inputmode="decimal" autocomplete="off" value="${objM(o.h,p)}" title="Diepte in meter; Enter = toepassen"><span>m</span></div><small class="${est?'est':''}">${est?'≈ geschat · ':''}breedte × diepte</small></div>
    ${objWallHits(p,o).length?`<button data-x="inside" class="del" title="Staat over een muur heen: haaks verschuiven tot hij binnen tegen de muur staat"><svg viewBox="0 0 24 24"><path d="M3 4v16" stroke="currentColor" stroke-width="3"/><rect x="8" y="7" width="12" height="10" fill="none" stroke="currentColor" stroke-width="2"/><path d="M14 12H7M10 9l-3 3 3 3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg><span>Binnen de muur</span></button>`:''}
    <button data-x="rot" title="Een kwartslag draaien (90°)">${IC_ROT}<span>Draaien 90°</span></button>
    <button data-x="dup" title="Dupliceren: kopie ernaast (Ctrl+D)">${IC_DUP}<span>Dupliceren</span></button>
    <button data-x="del" class="del" title="Verwijderen (Delete)">${IC_DEL}<span>Verwijderen</span></button>`;
}
function bindObjWtb(o){
  const tb=$('#wtb');
  tb.querySelectorAll('[data-x]').forEach(b=>b.onclick=()=>{ const a=b.dataset.x; if (a==='rot') rotObj90(o); if (a==='inside') snapInside(o); if (a==='dup') duplicate(); if (a==='del') delSel(); });
  const nm=tb.querySelector('#wtbXName');
  if (nm){ const v0=nm.value;
    nm.oninput=()=>setObjLabel(o, nm.value, nm);
    nm.onkeydown=ev=>{ if (ev.key==='Enter'){ ev.preventDefault(); ev.stopPropagation(); nm.blur(); } else if (ev.key==='Escape'){ ev.stopPropagation(); nm.value=v0; setObjLabel(o, v0, nm); nm.blur(); } };
    nm.onblur=()=>{ xLabelUndo=null; tb.dataset.key=''; setTimeout(()=>{ renderProps(); placeWallToolbar(); },0); }; }
  for (const id of ['#wtbXW','#wtbXH']){ const i=tb.querySelector(id); if (!i) continue; const v0=i.value;
    i.onfocus=()=>i.select();
    i.onkeydown=ev=>{ if (ev.key==='Enter'){ ev.preventDefault(); ev.stopPropagation(); i.blur(); } else if (ev.key==='Escape'){ ev.stopPropagation(); i.value=v0; i.blur(); } };
    i.onchange=()=>{ tb.dataset.key=''; setObjSize(o, id==='#wtbXW'?i.value:'', id==='#wtbXH'?i.value:''); };
    i.onblur=()=>setTimeout(placeWallToolbar,0); }
}


/* ---- muren gaan niet voor objecten binnen het object; selectiekader; waarschuwingen ---- */
function objAt(p, q){ const xs=p.objects||[];
  for (let i=xs.length-1;i>=0;i--){ const o=xs[i], a=(o.rot||0)*Math.PI/180, c=Math.cos(a), s=Math.sin(a), dx=q[0]-o.x, dy=q[1]-o.y;
    if (Math.abs(dx*c+dy*s)<=o.w/2 && Math.abs(-dx*s+dy*c)<=o.h/2) return o; }
  return null; }
function distSeg(q, A, B){ const dx=B.x-A.x, dy=B.y-A.y, L2=dx*dx+dy*dy||1, f=Math.min(1,Math.max(0,((q[0]-A.x)*dx+(q[1]-A.y)*dy)/L2)); return Math.hypot(q[0]-A.x-f*dx, q[1]-A.y-f*dy); }
// klik/hover valt op de grijpzone van een muur of hoekpunt, maar ligt binnen een object en buiten de getekende muur → het object
function objUnder(ev){
  if (tool!=='select') return null;
  const t=ev.target.closest && ev.target.closest('[data-wall],[data-node]'); if (!t) return null;
  const p=P(); if (!Array.isArray(p.objects) || !p.objects.length || !p.walls) return null;
  const q=toMapF(ev), o=objAt(p,q); if (!o) return null;
  const N=nmap(p.walls), segs = t.dataset.wall ? p.walls.segs.filter(s=>s.id===t.dataset.wall) : incident(p.walls, t.dataset.node);
  for (const s of segs){ const A=N.get(s.a), B=N.get(s.b); if (A && B && distSeg(q,A,B) <= tEff(s.t)/2) return null; }
  return o;
}
function selHover(ev){
  if (!bkOn()){ cv.classList.remove('objhov'); if (whov || xhov){ whov=null; xhov=null; renderWallOverlay(); } return; }
  const ou=objUnder(ev); cv.classList.toggle('objhov', !!ou);
  if (ou){ if (whov || xhov!==ou.id){ whov=null; xhov=ou.id; renderWallOverlay(); } return; }
  wallHover(ev); objHover(ev);
}
// Ctrl+A: alles wat je op dit gebouwdeel kunt bewerken (muren en deuren alleen als muren bewerken aan staat), zoals het selectiekader
function selectAll(){
  if (tool!=='select') setTool('select');
  const p=P(), ids=[];
  for (const k of ['symbols','routes','labels','locations','areas']) for (const e of p[k]) ids.push(e.id);
  if (bkOn()) for (const o of (p.objects||[])) ids.push(o.id);
  if (p.walls && wallEdit && bkOn()){ for (const s of p.walls.segs) ids.push(s.id); for (const o of (p.openings||[])) ids.push(o.id); }
  sel=[...new Set(ids)]; render();
  flash(sel.length ? `${sel.length} geselecteerd. Sleep er één om alles samen te verplaatsen; Delete verwijdert ze; Esc heft de selectie op.` : 'Er staat nog niets op dit gebouwdeel om te selecteren.');
}
function boxSelect(d){
  const x0=Math.min(d.x0,d.x1), x1=Math.max(d.x0,d.x1), y0=Math.min(d.y0,d.y1), y1=Math.max(d.y0,d.y1);
  if ((x1-x0)/kpx()<4 && (y1-y0)/kpx()<4){ renderWallOverlay(); return; }
  const inn=(x,y)=>x>=x0 && x<=x1 && y>=y0 && y<=y1, p=P(), ids=[];
  for (const k of ['symbols','labels','locations']) for (const e of p[k]) if (inn(e.x,e.y)) ids.push(e.id);
  const cx=(x0+x1)/2, cy=(y0+y1)/2, hx=(x1-x0)/2, hy=(y1-y0)/2, raakt=(a,b)=>segHitsRect(a[0]-cx, a[1]-cy, b[0]-cx, b[1]-cy, hx, hy);
  for (const r of p.routes) if (r.pts.length && (r.pts.some(q=>inn(q[0],q[1])) || r.pts.some((q,i)=>i>0 && raakt(r.pts[i-1], q)))) ids.push(r.id);
  for (const a of p.areas) if (inn(a.x,a.y) && inn(a.x+a.w,a.y+a.h)) ids.push(a.id);   // brandweerversie: dit zijn de zones
  if (bkOn()) for (const o of (p.objects||[])){ const c=objCorners(o), L=toLocal(o)(cx, cy);
    if (c.some(q=>inn(q[0],q[1])) || c.some((q,i)=>raakt(c[(i+3)%4], q)) || (Math.abs(L[0])<=o.w/2 && Math.abs(L[1])<=o.h/2)) ids.push(o.id); }
  if (p.walls && wallEdit && bkOn()){ const N=nmap(p.walls); for (const s of p.walls.segs){ const A=N.get(s.a), B=N.get(s.b); if (A && B && raakt([A.x,A.y],[B.x,B.y])) ids.push(s.id); }
    for (const o of (p.openings||[])){ const g=openGeo(p,o,N); if (g && inn(g.cx,g.cy)) ids.push(o.id); } }
  sel=[...new Set(d.base.concat(ids))]; render();
  if (ids.length) flash(`${sel.length} geselecteerd. Sleep er één om alles samen te verplaatsen; Delete verwijdert ze.`);
}
// lijnstuk (lokaal) snijdt rechthoek [-hx,hx]×[-hy,hy]? (Liang–Barsky)
function segHitsRect(ax,ay,bx,by,hx,hy){ let t0=0,t1=1; const dx=bx-ax, dy=by-ay;
  for (const [pp,qq] of [[-dx,ax+hx],[dx,hx-ax],[-dy,ay+hy],[dy,hy-ay]]){ if (pp===0){ if (qq<0) return false; } else { const r=qq/pp; if (pp<0){ if (r>t1) return false; if (r>t0) t0=r; } else { if (r<t0) return false; if (r<t1) t1=r; } } }
  return true; }
function toLocal(o){ const a=(o.rot||0)*Math.PI/180, c=Math.cos(a), s=Math.sin(a); return (x,y)=>[(x-o.x)*c+(y-o.y)*s, -(x-o.x)*s+(y-o.y)*c]; }
// muren die door het object lopen; faceOK = muren langs de lange zijde waar het object al tegenaan staat
// (binnen ≈ 15 cm, bijv. een kleine verspringing in de muur) tellen niet mee
function objWallHits(p, o, faceOK){ if (!p.walls) return []; const N=nmap(p.walls), L=toLocal(o), out=[], long=o.w>=o.h, tol=0.15/mpx(p);
  for (const s of p.walls.segs){ if (s.k==='stippel' || s.k==='lijn') continue;   // vloermarkering en losse lijnen houden niets tegen
    const A=N.get(s.a), B=N.get(s.b); if (!A||!B) continue; const e=Math.max(0,(s.t||WALL_T.binnen)/2-1), a=L(A.x,A.y), b=L(B.x,B.y);
    const hx=o.w/2+e, hy=o.h/2+e; if (!segHitsRect(a[0],a[1],b[0],b[1],hx,hy)) continue;
    if (faceOK){ const k=long?1:0, half=(long?o.h:o.w)/2, lim=half-tol-(s.t||WALL_T.binnen)/2;
      // stuk muur binnen het object (geknipt): ligt het helemaal in de strook langs één lange zijde?
      const cl=clipSeg(a,b,hx,hy); if (cl && ((cl[0][k]>=lim && cl[1][k]>=lim) || (cl[0][k]<=-lim && cl[1][k]<=-lim))) continue; }
    out.push(s.id); }
  return out; }
function clipSeg(a, b, hx, hy){ let t0=0,t1=1; const dx=b[0]-a[0], dy=b[1]-a[1];
  for (const [pp,qq] of [[-dx,a[0]+hx],[dx,hx-a[0]],[-dy,a[1]+hy],[dy,hy-a[1]]]){ if (pp===0){ if (qq<0) return null; } else { const r=qq/pp; if (pp<0){ if (r>t1) return null; if (r>t0) t0=r; } else { if (r<t0) return null; if (r<t1) t1=r; } } }
  return [[a[0]+dx*t0, a[1]+dy*t0],[a[0]+dx*t1, a[1]+dy*t1]]; }
// waarschuwingen bij objecten: aan/uit per gebruiker (Instellingen), of per object negeren (o.noWarn)
let objWarnOn = (()=>{ try{ return localStorage.getItem('opg-obj-waarschuwing')!=='0'; }catch(e){ return true; } })();
function objWarn(p, o, force){
  if (!force && (!objWarnOn || o.noWarn)) return '';
  if (o.imp) return '';   // stond al zo op de oude tekening
  const L=toLocal(o), rw=RW(p)*0.4;
  const onRoute=o.t!=='trap' && p.routes.some(r=>r.pts.some((q,i)=>{   // een trap mag op een vluchtroute liggen (hij hoort erbij)
    if (!i) return false; const a=L(...r.pts[i-1]), b=L(...q); return segHitsRect(a[0],a[1],b[0],b[1],o.w/2+rw,o.h/2+rw); }));
  const syms=p.symbols.filter(s=>{ const q=L(s.x,s.y); return Math.abs(q[0])<o.w/2 && Math.abs(q[1])<o.h/2; }).length;
  const nm=objName(o);
  if (objWallHits(p,o).length) return `Let op: ${nm} staat over een muur heen. Kies “Binnen de muur” in de werkbalk om hem tegen de muur aan te zetten.`;
  if (onRoute && syms) return `Let op: ${nm} staat op een vluchtroute en onder ${syms===1?'een symbool':syms+' symbolen'}. Klopt dat?`;
  if (onRoute) return `Let op: ${nm} staat op een vluchtroute. Houd de vluchtroute vrij of verleg de route.`;
  if (syms) return `Let op: ${nm} staat onder ${syms===1?'een symbool':syms+' symbolen'}. Hangt het symbool echt op die plek?`;
  return '';
}
function warnBadge(o, k, msg){ const c=objCorners(o), x=Math.max(...c.map(q=>q[0])), y=Math.min(...c.map(q=>q[1])), s=r1(16*k);
  return `<g transform="translate(${r1(x)},${r1(y)}) scale(${r1(k)})"><title>${esc(msg)}</title><path d="M0-11L10 7H-10Z" fill="#f59e0b" stroke="#fff" stroke-width="2" stroke-linejoin="round"/><path d="M0-4V1.5" stroke="#1d2329" stroke-width="2.2" stroke-linecap="round"/><circle cx="0" cy="4.6" r="1.3" fill="#1d2329"/></g>`; }
function flashWarn(msg){ const h=$('#hint'); h.innerHTML=`<b style="color:var(--warn)">⚠ ${esc(msg)}</b>`; syncChips(); clearTimeout(flashT); flashT=setTimeout(()=>updateHint(),4500); }
function objFlash(o, msg){ const w=objWarn(P(),o); if (w) flashWarn(w); else flash(msg); }
// rechterpaneel meteen bijwerken tijdens slepen
function syncObjProps(o){ if (!o || sel[0]!==o.id) return; const p=P(), set=(id,v)=>{ const i=$(id); if (i && document.activeElement!==i) i.value=v; };
  set('#pObjW', objM(o.w,p)); set('#pObjH', objM(o.h,p)); set('#pObjR', o.rot||0);
  const sm=$('#props .selhead small'); if (sm) sm.textContent=`${objT(o).n} · ${fmtM(o.w,p)} × ${fmtM(o.h,p)}`; }
/* ---- panelen ---- */
function propObject(o){
  const p=P(), est=!p.scale;
  const tek=o.t==='tekening', wr=o.imp ? '' : objWarn(p,o,true);
  return `<div class="sec"><div class="selhead">${tek?shapeIcon(o.shape):objIcon(o.t)}<div><b>${esc(objName(o))}</b><small>${esc(objT(o).n)} · ${fmtM(o.w,p)} × ${fmtM(o.h,p)}</small></div></div>
    ${wr ? `<div class="note" style="margin:0 0 10px">${o.noWarn||!objWarnOn?'':'⚠ '+esc(wr)}<label class="check" style="margin-top:${o.noWarn||!objWarnOn?0:6}px"><input type="checkbox" id="pNoWarn" ${o.noWarn?'checked':''}> Geen waarschuwing voor ${esc(objName(o))}${objWarnOn?'':' (waarschuwingen staan bij Instellingen uit)'}</label></div>` : ''}
    <div class="field"><label>Naam (staat op de plattegrond)</label><input type="text" id="pObjName" value="${esc(o.label||'')}" placeholder="${tek?'bijv. Zaagmachine (mag leeg)':'bijv. Kantbank, Stelling A'}"></div>
    ${tek?`<p class="muted" style="margin:0 0 8px">Overgenomen uit de oude tekening. Je kunt hem verplaatsen, draaien, groter of kleiner maken, dupliceren of verwijderen. Dezelfde vorm plaats je opnieuw via Bouwkundig → Uit de tekening.</p>
      <p class="note" style="margin:0 0 8px">Wil je er maar een stukje van weg, zoals een getekende deur? Kies links <b>Gum</b> en sleep een rechthoek over dat stukje.</p>
      ${(o.cuts||[]).length?`<button class="btn" id="bUncut" style="margin:0 0 10px">Gummen terugdraaien (${o.cuts.length} ${o.cuts.length===1?'stukje':'stukjes'})</button>`:''}`:''}
    <div class="field"${tek?' hidden':''}><label>Soort</label><div class="seg" style="flex-wrap:wrap">${OBJ_ORDER.map(t=>`<button data-xt="${t}" class="${o.t===t?'on':''}">${esc(OBJ_T[t].n)}</button>`).join('')}</div></div>
    <div class="row"><div class="field" style="width:84px"><label>Breedte (m)</label><input type="text" id="pObjW" inputmode="decimal" value="${objM(o.w,p)}"></div>
      <div class="field" style="width:84px"><label>Diepte (m)</label><input type="text" id="pObjH" inputmode="decimal" value="${objM(o.h,p)}"></div>
      <div class="field" style="width:78px"><label>Draaiing (°)</label><input type="number" id="pObjR" step="15" value="${o.rot||0}"></div></div>
    ${est?'<p class="muted" style="margin:-4px 0 8px">Maten zijn geschat ('+cmTxt(p)+') tot je bij een muur de echte lengte invult.</p>':''}
    <p class="note">Sleep om te verplaatsen; hij lijnt uit op muren en andere objecten (<kbd>Alt</kbd> = niet uitlijnen). Sleep een hoekje of zijkant voor de maat, het bolletje erboven om te draaien (stappen van 15°). Pijltjestoetsen schuiven.</p>
    <div class="row" style="margin-top:10px"><button class="btn" data-a="xrot">⟳ Draaien 90°</button><button class="btn" data-a="dup">Dupliceren</button><button class="btn danger" data-a="del">Verwijderen</button></div></div>`;
}
function bindObjProps(o){
  const el=$('#props');
  el.querySelectorAll('[data-xt]').forEach(b=>b.onclick=()=>{ pushUndo(); o.t=b.dataset.xt; render(); });
  const r=el.querySelector('[data-a="xrot"]'); if (r) r.onclick=()=>rotObj90(o);
  const nw=el.querySelector('#pNoWarn'); if (nw) nw.onchange=()=>{ pushUndo(); if (nw.checked) o.noWarn=true; else delete o.noWarn; render(); };
  const uc=el.querySelector('#bUncut'); if (uc) uc.onclick=()=>{ pushUndo(); delete o.cuts; render(); flash('De hele tekening staat er weer.'); };
  const nm=el.querySelector('#pObjName'); if (nm){ nm.oninput=()=>setObjLabel(o, nm.value, nm); nm.onchange=()=>{ xLabelUndo=null; $('#wtb').dataset.key=''; placeWallToolbar(); }; }
  const w=el.querySelector('#pObjW'), h=el.querySelector('#pObjH'), ro=el.querySelector('#pObjR');
  if (w) w.onchange=()=>setObjSize(o, w.value, '');
  if (h) h.onchange=()=>setObjSize(o, '', h.value);
  if (ro) ro.onchange=()=>{ const v=parseFloat(ro.value); if (!isFinite(v)) return; pushUndo(); o.rot=((Math.round(v)%360)+360)%360; render(); };
}
function objOverviewHTML(p){
  const xs=p.objects||[]; if (!xs.length) return '';
  const c={}; xs.forEach(o=>c[o.t]=(c[o.t]||0)+1);
  return fold('objs', `Machines en inrichting (${xs.length})`, `<div class="inv">${OBJ_ORDER.filter(t=>c[t]).map(t=>`<button data-selx="${t}" title="Alles van dit soort selecteren">${objIcon(t)}<span>${esc(OBJ_T[t].n)}</span><span class="n">${c[t]}</span></button>`).join('')}</div>`);
}
function renderObjCat(){
  const el=$('#objCat'); if (!el) return;
  el.innerHTML = `<h4 style="margin:12px 0 6px;font-size:12px;color:var(--ink-2);font-weight:600">Machines en inrichting</h4><div class="pal">`+
    OBJ_ORDER.map(t=>`<button class="pi wide ${tool==='obj:'+t?'on':''}" draggable="true" data-xk="${t}" title="${esc(OBJ_T[t].d)}. Sleep naar de kaart, of klik en klik daarna op de kaart.">${objIcon(t)}<span>${esc(OBJ_T[t].n)}</span></button>`).join('')+
    `</div><p class="muted" style="margin:8px 0 0">Sleep naar de kaart, of klik en klik op de kaart. Staat er nog een oude machine op de onderlegger? Dek hem af met <b>Wisvlak</b> en kies daarna <b>Vervangen door</b>.</p>`;
  el.querySelectorAll('[data-xk]').forEach(b=>{
    b.onclick=()=>setTool(tool==='obj:'+b.dataset.xk ? 'select' : 'obj:'+b.dataset.xk);
    b.ondragstart=ev=>{ dragObjType=b.dataset.xk; ev.dataTransfer.setData('text/plain','obj:'+b.dataset.xk); ev.dataTransfer.effectAllowed='copy'; };
    b.ondragend=()=>{ dragObjType=null; if (objGhost){ objGhost=null; renderWallOverlay(); } };
  });
  renderLib();
}
// bibliotheek: alle vormen uit de oude tekeningen, eerst die van dit gebouwdeel, de meest gebruikte voorop
let libAll = false;
function renderLib(){
  const el=$('#libCat'); if (!el) return; const sh=DATA.shapes||{}, pid=P().id;
  // alleen echte figuren (geen piepkleine tekentjes); standaard die van dit gebouwdeel
  const ids=Object.keys(sh).filter(id=>Math.max(sh[id].w,sh[id].h)>=20 && (libAll || sh[id].part===pid)).sort((a,b)=>(sh[b].n-sh[a].n) || (sh[b].w*sh[b].h-sh[a].w*sh[a].h));
  if (!Object.keys(sh).length){ el.innerHTML=''; return; }
  const show = ids;
  el.innerHTML = `<h4 style="margin:14px 0 6px;font-size:12px;color:var(--ink-2);font-weight:600">Uit de tekening <span class="muted" style="font-weight:400">(${ids.length} ${libAll?'in totaal':'in '+esc(P().name)})</span></h4>
    <div class="lib">${show.map(id=>{ const S=sh[id], sc=Math.min(34/S.w, 26/S.h, 1.4); return `<button class="${tool==='obj:tekening'&&libShape===id?'on':''}" draggable="true" data-lib="${id}" title="Sleep naar de kaart, of klik en klik op de kaart${S.n>1?` · ${S.n}× in de tekening`:''}"><svg viewBox="0 0 40 30"><use href="#shp-${id}" x="${r1(20-S.w*sc/2)}" y="${r1(15-S.h*sc/2)}" width="${r1(S.w*sc)}" height="${r1(S.h*sc)}" style="color:#1d2329"/></svg>${S.n>1?`<i>${S.n}</i>`:''}</button>`; }).join('')}</div>
    <button class="btn" id="libMore" style="margin-top:6px;width:100%">${libAll?`Alleen ${esc(P().name)}`:'Vormen van alle gebouwdelen tonen'}</button>
    <p class="muted" style="margin:6px 0 0">Machines, trappen, kolommen en andere tekeningen van de oude plattegronden. Sleep er een naar de kaart om hem nog eens te plaatsen.</p>`;
  el.querySelectorAll('[data-lib]').forEach(b=>{ const id=b.dataset.lib;
    b.onclick=()=>{ if (tool==='obj:tekening' && libShape===id){ setTool('select'); return; } libShape=id; setTool('obj:tekening'); };
    b.ondragstart=ev=>{ libShape=id; dragObjType='tekening'; ev.dataTransfer.setData('text/plain','obj:tekening'); ev.dataTransfer.effectAllowed='copy'; };
    b.ondragend=()=>{ dragObjType=null; if (objGhost){ objGhost=null; renderWallOverlay(); } }; });
  const m=$('#libMore'); if (m) m.onclick=()=>{ libAll=!libAll; renderLib(); };
}

/* ---------------- afdrukken ---------------- */
function textHTML(t){
  const lines = String(t||'').split('\n'); let h='', ul=false, para=[];
  const flushP=()=>{ if(para.length){ h+=`<p>${para.map(esc).join('<br>')}</p>`; para=[]; } };
  for (const ln of lines){
    const m = ln.match(/^\s*[-•]\s+(.*)$/);
    if (m){ flushP(); if(!ul){h+='<ul>'; ul=true;} h+=`<li>${esc(m[1])}</li>`; continue; }
    if (ul){ h+='</ul>'; ul=false; }
    if (!ln.trim()) { flushP(); continue; }
    para.push(ln);
  }
  flushP(); if (ul) h+='</ul>';
  return h;
}
function northSVG(a){ return `<svg viewBox="-50 -50 100 100" class="nrd"><circle r="44" fill="#fff" stroke="#222" stroke-width="3"/><circle r="36" fill="none" stroke="#222" stroke-width="1.2"/><g transform="rotate(${a})"><path d="M0-40L9 0H-9z" fill="#222"/><path d="M0 40L9 0H-9z" fill="#fff" stroke="#222" stroke-width="2"/><text y="-22" text-anchor="middle" font-family="Arial" font-weight="700" font-size="0" fill="#fff">N</text></g><g transform="rotate(${a}) translate(0,-47) rotate(${-a})"><circle r="9" fill="#fff"/><text y="5" text-anchor="middle" font-family="Arial" font-weight="700" font-size="14" fill="#222">N</text></g></svg>`; }
function rotImgSVG(href,w,h,th){ const [x,y,vw,vh]=rotBox(w,h,th); return `<svg viewBox="${x} ${y} ${vw} ${vh}" preserveAspectRatio="xMinYMid meet"><g transform="rotate(${th} ${w/2} ${h/2})"><image href="${href}" width="${w}" height="${h}"/></g></svg>`; }
function legendHTML(p){
  const types = ORDER.filter(t=>p.symbols.some(s=>s.t===t));
  const en = t => typeof legEn === 'function' ? legEn(t) : '';
  let h = types.map(t=>`<div>${iconSVG(t)}<span>${esc(ICONS[t].n)}${en(t)}</span></div>`).join('');
  h += `<div>${routeLegendSVG()}<span>Vluchtrichting${en('route')}</span></div>`;
  for (const kk of LINE_ORDER) if (LINE_K[kk].leg && p.walls && p.walls.segs.some(z=>z.k===kk)) h += `<div><svg viewBox="0 0 46 20">${linesInner({nodes:[{id:'a',x:2,y:10},{id:'b',x:44,y:10}], segs:[{id:'s',a:'a',b:'b',k:kk}]}, false).replace(/stroke-width="([\d.]+)"/g,(m,v)=>`stroke-width="${r1(v*0.55)}"`)}</svg><span>${LINE_K[kk].n}</span></div>`;
  if ((p.legendExtra||[]).includes('atex') || p.areas.some(a=>a.t==='atex')) h += `<div>${atexLegendSVG()}<span>Atex-zone</span></div>`;
  return h;
}
function calParts(){ return DATA.parts.filter(p=>p.calOnly).concat(DATA.parts.filter(p=>!p.calOnly)); }
function storeRows(p){ return (p.calSymbols||[]).filter(e=>STORE.has(e.t)).map((e,i)=>({no:i+1, e, p})); }
function calLegendHTML(p){ const subs=(p.compose||[]).map(c=>DATA.parts.find(z=>z.id===c.id)).filter(Boolean), all=[p,...subs], syms=all.flatMap(q=>q.calSymbols||[]);
  let h = CAL_TYPES.filter(t=>syms.some(s=>s.t===t)).map(t=>`<div>${iconSVG(t)}<span>${esc(ICONS[t].n)}</span></div>`).join('');
  for (const kk of LINE_ORDER) if (LINE_K[kk].leg && all.some(q=>q.walls && q.walls.segs.some(z=>z.k===kk))) h += `<div><svg viewBox="0 0 46 20">${linesInner({nodes:[{id:'a',x:2,y:10},{id:'b',x:44,y:10}], segs:[{id:'s',a:'a',b:'b',k:kk}]}, false).replace(/stroke-width="([\d.]+)"/g,(m,v)=>`stroke-width="${r1(v*0.55)}"`)}</svg><span>${LINE_K[kk].n}</span></div>`;
  if (all.some(q=>(q.legendExtra||[]).includes('atex') || q.areas.some(a=>a.t==='atex'))) h += `<div>${atexLegendSVG()}<span>Atex-zone (explosiegevaar)</span></div>`;
  for (const z of ZONE_ORDER) if (all.some(q=>(q.calAreas||[]).some(a=>a.t==='zone' && (a.z||'overig')===z))) h += `<div>${zoneSwatch(z)}<span>${esc(ZONES[z].n)}</span></div>`;
  if (all.some(q=>(q.calLines||[]).length)) h += `<div>${compLegendSVG()}<span>Brandcompartimentgrens</span></div>`;
  if (syms.some(e=>STORE.has(e.t))) h += `<div><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10" fill="#111"/><text x="12" y="16.5" text-anchor="middle" font-family="Arial" font-weight="700" font-size="13" fill="#fff">1</text></svg><span>Nummer in de opslagtabel</span></div>`;
  return h; }
function calTableHTML(rows, withPart){
  if (!rows.length) return `<p class="none">Geen gevaarlijke stoffen of bijzondere risico's ingevoerd${withPart?'':' voor dit gebouwdeel'}.</p>`;
  let h='', last=null;
  for (const r of rows){
    if (withPart && r.p!==last){ h += `<tr class="grp"><td colspan="5">${esc(r.p.name)}</td></tr>`; last=r.p; }
    const sub=[r.e.stof?ICONS[r.e.t].n:'', r.e.note||''].filter(Boolean).join(' · ');
    h += `<tr><td class="n"><span>${r.no}</span></td><td class="i">${iconSVG(r.e.t)}</td><td><b>${esc(r.e.stof||ICONS[r.e.t].n)}</b>${sub?`<br><small>${esc(sub)}</small>`:''}</td><td>${esc(r.e.qty||'–')}</td><td>${esc(r.e.adr||'–')}</td></tr>`; }
  return `<table class="stab"><thead><tr><th>Nr.</th><th></th><th>Wat</th><th>Hoeveelheid</th><th>ADR / UN</th></tr></thead><tbody>${h}</tbody></table>`; }
// brandweerplattegrond: A3 liggend; links de kaart, rechts legenda, opslagtabel en informatie
function calPageHTML(p){
  let [x,y,vw,vh] = rotBox(p.w,p.h,0); const mg=60; x-=mg; y-=mg; vw+=2*mg; vh+=2*mg;
  const map = `<svg viewBox="${x} ${y} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet">${partInner(p, 0, {cal:true})}</svg>`;
  const S = DATA.settings, rows = p.calOnly ? [...storeRows(p), ...DATA.parts.filter(q=>!q.calOnly).flatMap(storeRows)] : storeRows(p), leg = calLegendHTML(p);
  const tblH = `<h4>${p.calOnly?"GEVAARLIJKE STOFFEN EN RISICO'S – ALLE DELEN":"GEVAARLIJKE STOFFEN EN RISICO'S"}</h4><div class="t tbl${rows.length>10?' small':''}">${calTableHTML(rows, p.calOnly)}</div>`;
  const infoH = `<h4>INFORMATIE VOOR DE BRANDWEER</h4><div class="t info">${textHTML(brwText())}</div>`;
  const foot = `<div class="pg-foot">${esc(S.address)}</div><div class="pg-rev"><span>Calamiteitenplattegrond – versie voor de brandweer${S.vastgesteld?` · Vastgesteld: ${esc(S.vastgesteld)}`:''}</span><span>Revisie ${esc(p.rev||'')}</span></div>`;
  // heel breed (overzicht van de hele begane grond): kaart over de volle breedte, legenda/tabel/informatie eronder
  if (p.w/p.h > 2.2) return `<div class="page cal wide"><div class="pg-head">BRANDWEERPLATTEGROND <span>· ${esc(p.name.toUpperCase())}</span></div>
    <div class="cal-top"><div class="pg-map">${map}</div>${northSVG(p.north||0)}</div>
    <div class="cal-bot"><div><h4>LEGENDA</h4><div class="cal-leg">${leg}</div></div><div>${tblH}</div><div>${infoH}</div></div>${foot}</div>`;
  return `<div class="page cal"><div class="pg-head">BRANDWEERPLATTEGROND <span>· ${esc(p.name.toUpperCase())}</span></div>
    <div class="cal-body"><div class="cal-left"><div class="cal-sub"><div class="mini">${p.mini?rotImgSVG(p.mini,p.miniW,p.miniH,0):''}</div><span></span>${northSVG(p.north||0)}</div><div class="pg-map">${map}</div></div>
    <div class="cal-right">${leg?`<h4>LEGENDA</h4><div class="cal-leg">${leg}</div>`:''}
      <h4>${p.calOnly?"GEVAARLIJKE STOFFEN EN RISICO'S – ALLE DELEN":"GEVAARLIJKE STOFFEN EN RISICO'S"}</h4><div class="t tbl${rows.length>10?' small':''}">${calTableHTML(rows, p.calOnly)}</div>
      <h4>INFORMATIE VOOR DE BRANDWEER</h4><div class="t info">${textHTML(brwText())}</div></div></div>
    <div class="pg-foot">${esc(S.address)}</div><div class="pg-rev"><span>Calamiteitenplattegrond – versie voor de brandweer${S.vastgesteld?` · Vastgesteld: ${esc(S.vastgesteld)}`:''}</span><span>Revisie ${esc(p.rev||'')}</span></div></div>`;
}
function pageHTML(p, o){
  if (!o) return calPageHTML(p);
  const th = o.rot||0; let [x,y,vw,vh] = rotBox(p.w,p.h,th); const mg=90; x-=mg; y-=mg; vw+=2*mg; vh+=2*mg;
  const map = `<svg viewBox="${x} ${y} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet"><g transform="rotate(${th} ${p.w/2} ${p.h/2})">${partInner(p, th, {loc:o})}</g></svg>`;
  const S = DATA.settings, tx = S.texts;
  const sub = `<div class="pg-sub"><div class="mini">${p.mini?rotImgSVG(p.mini,p.miniW,p.miniH,th):''}</div><div class="ttl">${esc(p.name.toUpperCase())}</div>${northSVG((p.north||0)+th)}</div>`;
  const rev = `<div class="pg-rev"><span>${esc(o.name)}${S.vastgesteld?` · Vastgesteld: ${esc(S.vastgesteld)}`:''}</span><span>Revisie ${esc(p.rev||'')}</span></div>`;
  const tall = vh/vw > 0.95;
  const miniV = tall && th%180!==0 && p.mini ? `<div class="mini-v">${rotImgSVG(p.mini,p.miniW,p.miniH,th)}</div>` : '';   // gedraaid kaartje is hoog en smal: in de legendakolom
  const subT = miniV ? sub.replace(/<div class="mini">[\s\S]*?<\/svg><\/div>/, '<div class="mini"></div>') : sub;
  if (!tall) return `<div class="page"><div class="pg-head">ONTRUIMINGSPLATTEGROND</div>${sub}<div class="pg-map">${map}</div><div class="pg-leg">${legendHTML(p)}</div>
    <div class="pg-txt"><div><h4>WAT TE DOEN<br>BIJ EEN ONGEVAL</h4><div class="t">${textHTML(tx.ongeval)}</div></div><div><h4>WAT TE DOEN<br>BIJ BRAND</h4><div class="t">${textHTML(tx.brand)}</div></div><div><h4>WAT TE DOEN<br>BIJ ONTRUIMING</h4><div class="t">${textHTML(tx.ontruiming)}</div></div></div>
    <div class="pg-foot">${esc(S.address)}</div>${rev}</div>`;
  return `<div class="page tall"><div class="pg-head">ONTRUIMINGSPLATTEGROND</div><div class="pg-body">
    <div class="pg-left"><h4>WAT TE DOEN<br>BIJ EEN ONGEVAL</h4><div class="t">${textHTML(tx.ongeval)}</div><h4>WAT TE DOEN<br>BIJ BRAND</h4><div class="t">${textHTML(tx.brand)}</div></div>
    <div class="pg-right">${subT}<div class="pg-mapwrap"><div class="pg-map">${map}</div><div class="pg-leg">${miniV}${legendHTML(p)}</div></div>
    <div class="pg-ontr"><h4>WAT TE DOEN BIJ ONTRUIMING</h4><div class="t">${textHTML(tx.ontruiming)}</div></div></div>
    </div><div class="pg-foot">${esc(S.address)}</div>${rev}</div>`;
}
function pagesFor(what){
  const out=[];
  if (what.startsWith('cal:')){ const id=what.slice(4); return calParts().filter(p=>id==='all' || p.id===id).map(p=>[p,null]); }
  if (what.startsWith('loc:')){ const id=what.slice(4); DATA.parts.forEach(p=>p.locations.forEach(o=>{ if(o.id===id) out.push([p,o]); })); }
  else if (what==='part') P().locations.forEach(o=>out.push([P(),o]));
  else DATA.parts.forEach(p=>p.locations.forEach(o=>out.push([p,o])));
  return out;
}
function openPrint(what){
  if (MODE==='cal'){ const vis=calParts(); printSel = what && what.startsWith('cal:') ? what : 'cal:'+P().id;
    $('#pvWhat').innerHTML = [['cal:all', `Alles (${vis.length} brandweerplattegrond${vis.length===1?'':'en'})`], ...vis.map(p=>['cal:'+p.id, p.name])].map(([v,n])=>`<option value="${v}" ${v===printSel?'selected':''}>${esc(n)}</option>`).join('');
    $('#printView').hidden=false; renderPrint(); return; }
  printSel = what || (sel.length===1 && findEl(sel[0])[0]==='locations' ? 'loc:'+sel[0] : (P().locations[0] ? 'loc:'+P().locations[0].id : 'part'));
  const opts = [];
  DATA.parts.forEach(p=>p.locations.forEach(o=>opts.push([`loc:${o.id}`, `${o.name}`])));
  opts.unshift(['part', `Alle locaties van ${P().name} (${P().locations.length})`]);
  { const n=DATA.parts.reduce((n,p)=>n+p.locations.length,0); opts.unshift(['all', `Alles (${n} plattegrond${n===1?'':'en'})`]); }
  $('#pvWhat').innerHTML = opts.map(([v,n])=>`<option value="${v}" ${v===printSel?'selected':''}>${esc(n)}</option>`).join('');
  $('#printView').hidden=false; renderPrint();
}
function renderPrint(){
  const list = pagesFor(printSel);
  const html = list.map(([p,o])=>pageHTML(p,o)).join('');
  $('#printRoot').innerHTML = html; $('#printRoot').className = paper==='A4'?'a4':'';
  const land = printSel && printSel.startsWith('cal:'), PW = land ? 420 : 297, PH = land ? 297 : 420;   // brandweerplattegronden: liggend
  $('#pageStyle').textContent = `@page{size:${paper} ${land?'landscape':'portrait'};margin:0}`;
  $('#pvCount').textContent = `${list.length} pagina${list.length===1?'':"'s"}`;
  // voorbeeld: geschaald
  const box = $('#pvPages'); const avail = Math.min(box.clientWidth-48, 900);
  const pxPerMm = 96/25.4; const sc = Math.min(1, (land ? Math.min(box.clientWidth-48, 1250) : avail)/(PW*pxPerMm));
  box.innerHTML = list.map(([p,o])=>`<div class="pv-wrap" style="width:${PW*pxPerMm*sc}px;height:${PH*pxPerMm*sc}px"><div style="transform:scale(${sc});transform-origin:0 0">${pageHTML(p,o)}</div></div>`).join('') || '<p style="color:#fff">Geen ophanglocaties om af te drukken.</p>';
}
function closePrint(){ $('#printView').hidden=true; $('#pvPages').innerHTML=''; }
$('#pvBack').onclick = closePrint;
$('#pvWhat').onchange = ev => { printSel = ev.target.value; renderPrint(); };
$('#pvPaper').querySelectorAll('button').forEach(b=>b.onclick=()=>{ paper=b.dataset.p; $('#pvPaper').querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b)); renderPrint(); });
$('#pvGo').onclick = () => { window.print(); return;
  askChoice('Afdrukken kan niet binnen Claude. Download het bestand, open het in Edge of Chrome en kies daar Afdrukken (of Opslaan als PDF).', 'Download bestand', 'Annuleren').then(y=>{ if (y) downloadHTML(); }); };

/* ---------------- instellingen / hulp / csv ---------------- */
function openSettings(){
  const S=DATA.settings; $('#tOngeval').value=S.texts.ongeval; $('#tBrand').value=S.texts.brand; $('#tOntruiming').value=S.texts.ontruiming;
  $('#tBrw').value=brwText(); $('#tAdres').value=S.address; $('#bCsv').textContent = MODE==='cal' ? 'Brandweersymbolen en opslag exporteren (CSV)' : 'Inventaris exporteren (CSV)'; $('#tVast').value=S.vastgesteld||''; $('#tSize').value=S.iconSize; $('#tRoute').value=S.routeWidth; $('#tGrey').checked=S.greyPrint!==false; $('#tObjWarn').checked=objWarnOn;
  $('#dlgSettings').showModal();
}
['tOngeval','tBrand','tOntruiming'].forEach(id=>$('#'+id).addEventListener('change',ev=>{ pushUndo(); DATA.settings.texts[{tOngeval:'ongeval',tBrand:'brand',tOntruiming:'ontruiming'}[id]]=ev.target.value; }));
$('#tBrw').addEventListener('change',ev=>{ pushUndo(); DATA.settings.texts.brw=ev.target.value; });
$('#tAdres').addEventListener('change',ev=>{ pushUndo(); DATA.settings.address=ev.target.value; });
$('#tVast').addEventListener('change',ev=>{ pushUndo(); DATA.settings.vastgesteld=ev.target.value; });
$('#tSize').addEventListener('change',ev=>{ pushUndo(); DATA.settings.iconSize=Math.min(120,Math.max(30,+ev.target.value||56)); renderCanvas(); });
$('#tObjWarn').addEventListener('change',ev=>{ objWarnOn=ev.target.checked; try{ localStorage.setItem('opg-obj-waarschuwing', objWarnOn?'1':'0'); }catch(e){} renderCanvas(); render(); });
$('#tGrey').addEventListener('change',ev=>{ pushUndo(); DATA.settings.greyPrint=ev.target.checked; renderCanvas(); });
$('#tRoute').addEventListener('change',ev=>{ pushUndo(); const old=DATA.settings.routeWidth||40, nw=Math.min(120,Math.max(16,+ev.target.value||40)); DATA.settings.routeWidth=nw;
  for (const p of DATA.parts) if (p.routeWidth) p.routeWidth=Math.round(p.routeWidth*nw/old); renderCanvas(); });   // gebouwdelen met een eigen breedte schalen mee
$('#bCsv').onclick = () => {
  if (MODE==='cal'){ const rows=[['Gebouwdeel','Nr. opslag','Type','Wat','Hoeveelheid','ADR / UN','Opmerking']];
    calParts().forEach(p=>{ const nrs=storeNumbers(p.calSymbols||[]); (p.calSymbols||[]).forEach(e=>rows.push([p.name, nrs.get(e.id)||'', ICONS[e.t].n, e.stof||'', e.qty||'', e.adr||'', e.note||''])); });
    giveFile('brandweer-symbolen-en-opslag.csv', '\ufeff'+rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(';')).join('\r\n'), 'text/csv'); return; }
  const rows=[['Gebouwdeel','Type','ID','Opmerking','X','Y']];
  DATA.parts.filter(p=>!p.calOnly).forEach(p=>p.symbols.forEach(s=>rows.push([p.name,ICONS[s.t].n,s.id,s.note||'',s.x,s.y])));
  const csv='﻿'+rows.map(r=>r.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(';')).join('\r\n');
  giveFile('inventaris-veiligheidsmiddelen.csv', csv, 'text/csv');
};
/* ---------------- losse kopie <-> gedeelde versie ----------------
   De losse HTML (offline, SharePoint, voorbeeldvenster) bewaart alleen in de eigen browser. Met "meenemen" gaat het werk naar de gedeelde online versie. */
const SHARED_URL = 'https://claude.ai/artifact/7zxXoRvvLu639LfPavb2SQ';
const IMP_KEYS = [...EDITABLE.filter(k=>k!=='wallsNorm'), 'legendExtra'];
const IMP_NL = Object.assign({}, FIELD_NL, {checked:'gecontroleerd door', compose:'indeling overzicht', routeWidth:'breedte vluchtroute', ulAlpha:'doorzichtigheid onderlegger', legendExtra:'extra legenda'});
const IMP_OFF = ['scale','compose'];   // online vaak nieuwer ingemeten: standaard niet overnemen
function exportText(){ return JSON.stringify({app:'ontruimingsplattegronden', v:3, savedAt:new Date().toISOString(), settings:DATA.settings,
  parts:DATA.parts.map(p=>{ const o={id:p.id, name:p.name}; for (const k of [...EDITABLE,'legendExtra']) if (p[k]!==undefined) o[k]=p[k]; return o; })}); }
function showOffBanner(){}
function openExport(){ $('#exText').value=exportText(); $('#exMsg').textContent=''; $('#dlgSettings').open && $('#dlgSettings').close(); $('#dlgExport').showModal(); }

$('#exDl').onclick = async () => { const d=new Date(), nm=`plattegronden-wijzigingen-${d.toISOString().slice(0,10)}.json`;
  const r=await giveFile(nm, $('#exText').value, 'application/json'); $('#exMsg').textContent = r ? `Gedownload als ${nm}.` : 'Downloaden lukte niet; gebruik Kopieer tekst.'; };
$('#exCopy').onclick = async () => { const t=$('#exText'); let ok=false;
  try { await navigator.clipboard.writeText(t.value); ok=true; } catch(e){ try { t.focus(); t.select(); ok=document.execCommand('copy'); } catch(e2){} }
  $('#exMsg').textContent = ok ? 'Gekopieerd. Plak het in de gedeelde versie.' : 'Kopiëren lukte niet automatisch: klik in het tekstvak, Ctrl+A en Ctrl+C.'; };

// ---- overnemen (in de gedeelde versie) ----
let IMP = null;
function parseImport(txt){
  txt = String(txt||'').trim(); if (!txt) throw new Error('leeg');
  let o;
  const tag='<script id="plan-data" type="application/json">', i=txt.indexOf(tag);
  if (i>=0){ const j=txt.indexOf('</'+'script>', i); o=JSON.parse(txt.slice(i+tag.length, j)); }
  else o=JSON.parse(txt);
  if (o && Array.isArray(o.parts)) return {settings:o.settings||null, parts:o.parts, savedAt:o.savedAt};
  if (o && o.v && Array.isArray(o.p)) return {settings:o.s||null, parts:o.p.map((q,n)=>Object.assign({id:(DATA.parts[n]||{}).id}, q))};   // concept-formaat
  throw new Error('geen plattegronddata');
}
function isEmpty(v){ return v==null || (Array.isArray(v) && !v.length) || (typeof v==='object' && !Array.isArray(v) && !Object.keys(v).length); }
function same(a,b){ return JSON.stringify(a===undefined?null:a)===JSON.stringify(b===undefined?null:b); }
function openImport(){ IMP=null; $('#imStep1').hidden=false; $('#imStep2').hidden=true; $('#imApply').hidden=true; $('#imText').value=''; $('#imFile').value='';
  $('#dlgSettings').open && $('#dlgSettings').close(); $('#dlgImport').showModal(); }

function readImport(txt){
  let d; try { d=parseImport(txt); } catch(e){ flashWarn('Dit bestand bevat geen plattegronden. Kies het opgeslagen .html-bestand of het .json-bestand met wijzigingen.'); return; }
  const rows=[], miss=[];
  for (const q of d.parts){ const p=DATA.parts.find(z=>z.id===q.id) || DATA.parts.find(z=>q.name && z.name===q.name);
    if (!p){ miss.push(q.name||q.id||'?'); continue; }
    const diff=IMP_KEYS.filter(k=>k in q && !same(q[k], p[k]));
    rows.push({p, q, diff}); }
  if (d.settings) delete d.settings.revisie;   // de status nooit overnemen
  const zonderStatus = s => { const o = Object.assign({}, s); delete o.revisie; return o; };
  const setDiff = d.settings && !same(d.settings, zonderStatus(DATA.settings));
  IMP={d, rows, setDiff};
  const nDiff=rows.filter(r=>r.diff.length).length;
  $('#imIntro').innerHTML = (nDiff||setDiff) ? `In de losse kopie zijn <b>${nDiff}</b> gebouwdeel${nDiff===1?'':'en'} anders dan hier${setDiff?', en de teksten/instellingen':''}. Vink aan wat je wilt overnemen.`
    : 'De losse kopie is gelijk aan wat hier staat. Er is niets over te nemen.';
  let h='';
  if (setDiff) h+=`<div class="imp"><label><input type="checkbox" data-set checked> Teksten en instellingen</label></div>`;
  rows.forEach((r,n)=>{ if (!r.diff.length){ h+=`<div class="imp"><label><input type="checkbox" disabled> ${esc(r.p.name)} <span class="same">— gelijk</span></label></div>`; return; }
    h+=`<div class="imp"><label><input type="checkbox" data-part="${n}" checked> ${esc(r.p.name)}</label><div class="flds">`+
      r.diff.map(k=>{ const leeg=isEmpty(r.q[k]) && !isEmpty(r.p[k]), off=IMP_OFF.includes(k)||leeg;
        const tip = leeg ? 'In de kopie is dit leeg, online niet. Alleen aanvinken als je het in de kopie bewust hebt leeggemaakt.' : off ? 'Online is dit mogelijk al nieuwer ingesteld (bijv. ingemeten schaal). Alleen aanvinken als je het in de kopie bewust hebt veranderd.' : '';
        return `<label${tip?` title="${tip}"`:''}><input type="checkbox" data-part="${n}" data-k="${k}"${off?'':' checked'}> ${esc(IMP_NL[k]||k)}${leeg?' <span class="same">(leeg in kopie)</span>':''}</label>`; }).join('')+`</div></div>`; });
  if (miss.length) h+=`<p class="muted">Niet gevonden en overgeslagen: ${esc(miss.join(', '))}.</p>`;
  $('#imList').innerHTML=h;
  $('#imList').querySelectorAll('input[data-part]:not([data-k])').forEach(c=>c.onchange=()=>$('#imList').querySelectorAll(`input[data-part="${c.dataset.part}"][data-k]`).forEach(x=>x.checked=c.checked));
  $('#imStep1').hidden=true; $('#imStep2').hidden=false; $('#imApply').hidden=!(nDiff||setDiff);
}
$('#imFile').onchange = async e => { const f=e.target.files[0]; if (!f) return; try { readImport(await f.text()); } catch(err){ flashWarn('Het bestand kon niet worden gelezen.'); } };
$('#imRead').onclick = () => readImport($('#imText').value);
$('#imApply').onclick = () => {
  if (!IMP) return; const L=$('#imList'), sets=L.querySelector('input[data-set]'), picks=[...L.querySelectorAll('input[data-k]:checked')];
  if (!picks.length && !(sets && sets.checked)){ flashWarn('Niets aangevinkt.'); return; }
  pushUndo(); const done=new Set();
  if (sets && sets.checked){ const ns=clone(IMP.d.settings); delete ns.revisie; DATA.settings=Object.assign(DATA.settings, ns); }
  for (const c of picks){ const r=IMP.rows[+c.dataset.part], k=c.dataset.k, p=r.p, v=r.q[k];
    if (v===null || v===undefined){ if (OPTIONAL.includes(k) || k==='legendExtra') delete p[k]; else p[k]=null; } else p[k]=clone(v);
    if (k==='walls'){ if (r.q.wallsNorm) p.wallsNorm=r.q.wallsNorm; else delete p.wallsNorm; }
    done.add(p.name); }
  calInit(); fixWallDefaults(); keepSel(); renderTabs(); render(); renderCompass(); markDirty();
  $('#dlgImport').close(); IMP=null;
  flash(`Overgenomen${done.size?': '+[...done].join(', '):''}${sets&&sets.checked?(done.size?' + teksten':': teksten en instellingen'):''}. Wordt nu online bewaard.`);
};
document.querySelectorAll('dialog [data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('#bSettings').onclick = openSettings;
$('#bHelp').onclick = () => $('#dlgHelp').showModal();
$('#bSave').onclick = save;
function setViewMode(on, quiet){
  VIEWMODE = !!on; try{ localStorage.setItem('opg-bekijken', VIEWMODE?'1':'0'); }catch(e){}
  document.body.classList.toggle('viewmode', VIEWMODE);
  $('#vmView').classList.toggle('on', VIEWMODE); $('#vmEdit').classList.toggle('on', !VIEWMODE);
  $('#vmView').setAttribute('aria-pressed', VIEWMODE); $('#vmEdit').setAttribute('aria-pressed', !VIEWMODE);
  if (quiet) return;
  if (VIEWMODE){ setTool('select'); sel=[]; drag=null; rectDraft=null; }
  requestAnimationFrame(()=>{ fit(); render(); });
  flash(VIEWMODE ? 'Bekijken: je kunt niets per ongeluk aanpassen. Sleep om de kaart te verschuiven.' : 'Bewerken staat aan.');
}
$('#vmView').onclick = ()=>{ if (!VIEWMODE) setViewMode(true); };
$('#vmEdit').onclick = ()=>{ if (VIEWMODE) setViewMode(false); };
setViewMode(VIEWMODE, true);
$('#bDownload').onclick = () => downloadHTML();
$('#bPrint').onclick = () => openPrint();
$('#bUndo').onclick = undo; $('#bRedo').onclick = redo;
$('#zIn').onclick = () => zoomBy(1/1.3); $('#zOut').onclick = () => zoomBy(1.3); $('#zFit').onclick = fit;
$('#q').addEventListener('input', renderPalette);
window.addEventListener('beforeunload', ev => { if (dirty){ ev.preventDefault(); ev.returnValue=''; } });
window.addEventListener('resize', () => { if(!$('#printView').hidden) renderPrint(); });

async function delPart(p){
  const n=DATA.parts.filter(q=>!q.calOnly).length; if (n<=1){ flashWarn('Dit is het enige gebouwdeel. Lees eerst een ander gebouwdeel in, of verwijder het hele project op het startscherm.'); return; }
  if (!await askChoice(`"${p.name}" verwijderen, met alle muren, symbolen, vluchtroutes en ophanglocaties? Ongedaan maken (Ctrl+Z) kan niet bij verwijderen.`, 'Verwijderen', 'Annuleren')) return;
  DATA.parts.splice(DATA.parts.indexOf(p),1); for (const q of DATA.parts) if (q.compose) q.compose=q.compose.filter(c=>c.id!==p.id);
  undoStack=[]; redoStack=[]; cur=Math.max(0, DATA.parts.findIndex(partVisible)); sel=[]; markDirty(); renderTabs(); fit(); render(); renderCompass(); flash('Gebouwdeel verwijderd.');
}
/* ---------------- startscherm en versie kiezen ---------------- */
function renderHome(){
  { const b=$('#homeBedrijf'); if (b) b.textContent=BEDRIJF(); }
  const parts=DATA.parts.filter(p=>!p.calOnly), locs=parts.reduce((n,p)=>n+p.locations.length,0);
  const cs=DATA.parts.reduce((n,p)=>n+(p.calSymbols||[]).length,0), st=DATA.parts.reduce((n,p)=>n+storeRows(p).length,0);
  $('#hcIcO').innerHTML=iconSVG('nooduitgang')+iconSVG('brandblusser')+iconSVG('ehbo');
  $('#hcIcC').innerHTML=iconSVG('bw_bmc')+iconSVG('bw_gevstof')+iconSVG('bw_bk')+iconSVG('afsluiter_gas');
  $('#hcO').textContent=`${parts.length} gebouwdelen · ${locs} ophanglocaties`;
  $('#hcC').textContent=`${calParts().length} plattegronden, waaronder een overzicht van de begane grond · ${cs ? `${cs} symbolen, ${st} opslagplekken` : 'nog leeg'}`;
}
function showHome(){ if (wdraft && wdraft.pts.length>=2) finishWall(true); if (!$('#printView').hidden) closePrint(); renderHome(); $('#home').hidden=false; const b=$('#home').querySelector(`.hcard[data-mode="${MODE}"]`); if (b) b.focus(); }
let naInlezenBezig = false;
function naInlezen(){
  const p=P(), n=(p.walls && p.walls.segs || []).length;
  if (!wallEdit){ wallEdit=true; cv.classList.remove('wlock'); renderWallLock(); }   // niet in localStorage: alleen deze keer
  if (tool!=='select') setTool('select'); sel=[]; render();
  let b=$('#inleesBanner');
  if (!b){ b=document.createElement('div'); b.className='banner info'; b.id='inleesBanner'; b.setAttribute('role','status'); $('#offBanner').after(b); }
  b.innerHTML=`<span class="bn-t">${n ? `${n} ${n===1?'muur':'muren'} herkend. Klik een verkeerde muur aan en druk op Delete.` : 'Er zijn geen muren herkend. Teken ze met het gereedschap Muur.'}</span><button type="button" class="btn" id="inleesWeg" aria-label="Melding sluiten" title="Sluiten">✕</button>`;
  b.hidden=false; $('#inleesWeg').onclick=()=>{ b.hidden=true; };
}
function setMode(m){
  MODE = m==='cal' ? 'cal' : 'ontr'; document.body.classList.toggle('calmode', MODE==='cal'); try{ localStorage.setItem('opg-versie', MODE); }catch(e){}
  if (!partVisible(DATA.parts[cur])) cur=Math.max(0, DATA.parts.findIndex(partVisible));
  sel=[]; draft=null; wdraft=null; whover=null; openGhost=null; objGhost=null; xhov=null; tool='select'; $('#q').value='';
  $('.bname').innerHTML = MODE==='cal' ? `Calamiteitenplattegronden<small>Brandweer · ${esc(BEDRIJF())}</small>` : `Ontruimingsplattegronden<small>${esc(BEDRIJF())}</small>`;
  $('#home').hidden=true; renderTabs(); if (!view[P().id]) fit(); else applyView(); setTool('select'); renderCompass(); renderLib(); render();
  flash(MODE==='cal' ? 'Brandweerversie: wat je nu plaatst staat alleen op de calamiteitenplattegronden.' : 'Ontruimingsplattegronden.');
  if (!naInlezenBezig) try { if (!localStorage.getItem('opg-help-gezien')) { $('#dlgHelp').showModal(); localStorage.setItem('opg-help-gezien','1'); } } catch(e){}   // niet over de kaart direct na het inlezen
}
$('#bHome').onclick = showHome; $('#bHome').onkeydown = ev=>{ if (ev.key==='Enter' || ev.key===' '){ ev.preventDefault(); showHome(); } };
$('#home').querySelectorAll('.hcard').forEach(b=>b.onclick=()=>setMode(b.dataset.mode));

function standTerug(){
  const s = Bewaren.stand && Bewaren.stand(); if (!s || s.home) return false;
  const i = DATA.parts.findIndex(q=>q.id===s.deel); if (i<0) return false;
  cur = i; setMode(s.mode==='cal' ? 'cal' : 'ontr');
  const id = P().id; if (s.vr) vrot[id] = s.vr;
  if (s.view && s.view.w>0 && s.view.h>0) view[id] = s.view;
  if (Array.isArray(s.sel)) sel = s.sel.filter(x=>findEl(x)[1]);
  if (s.tool==='hand') setTool('hand');
  applyView(); render(); renderCompass();
  flash('Bijgewerkt met de versie die in een ander tabblad is bewaard. Je zit nog op dezelfde plek.');
  return true;
}
/* ---------------- start ---------------- */
{ const b=$('#buildSec'); try { b.open = localStorage.getItem('opg-fold-build')==='1'; } catch(e){} b.querySelector('summary').addEventListener('click',()=>setTimeout(()=>{ try{ localStorage.setItem('opg-fold-build', b.open?'1':'0'); }catch(e){} },0)); }   // alleen een klik van de gebruiker wordt onthouden   // standaard ingeklapt: symbolen staan direct in beeld
cv.classList.toggle("wlock", !wallEdit); renderWallLock(); renderCompass();
if (!partVisible(DATA.parts[cur])) cur=Math.max(0, DATA.parts.findIndex(partVisible));
fixWallDefaults();
buildDefs(); renderTabs(); renderTools(); renderPalette(); fit(); render(); renderChips(); if (HOST){ document.body.classList.add('host'); cloudInit(); } else { checkDraft(); showOffBanner(); }
{ const hm=(location.hash||'').slice(1), d=new URLSearchParams(location.search).get('d'), di=d ? DATA.parts.findIndex(q=>q.id===d) : -1;
  if (di>=0){ cur=di; if (VIEWMODE) setViewMode(false, true); naInlezenBezig=true; setMode('ontr'); naInlezenBezig=false; history.replaceState(null,'',location.pathname+'?p='+encodeURIComponent(Bewaren.id)); naInlezen(); }
  else if (hm==='ontr' || hm==='cal') setMode(hm); else if (!standTerug()) showHome(); }   // eerst kiezen: ontruimings- of brandweerplattegronden (#ontr / #cal in de link slaat dit over)
