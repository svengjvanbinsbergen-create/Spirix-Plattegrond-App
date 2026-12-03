# Spirix Plattegrond

Ontruimingsplattegronden en calamiteitenplattegronden voor de brandweer maken en bijhouden. Een app van Spirix.

- **Inlezen:** foto, scan (JPG/PNG/PDF) of DXF-tekening. Rechtzetten (perspectief), opschonen, schaal instellen, muren en deuropeningen automatisch herkennen als voorstel. Alles in de browser; er gaat geen beeld naar een server.
- **Tekentafel:** muren, deuren, machines, symbolen (NEN-ISO 7010-stijl), vluchtroutes, ophanglocaties met "U bevindt zich hier", zones, en een aparte brandweerversie (NEN 1414-stijl).
- **Afdrukblad:** vrije indeling in millimeters op A3 (A4 verkleind): blokken voor kaart, legenda, tekstvakken, tekstregels met {deel} {locatie} {adres} {revisie}, logo, noordpijl, overzichtskaartje en de tabel gevaarlijke stoffen. Kleur en lettertype per blad.
- **Opslag:** IndexedDB in de browser, per project. Reservekopie als .json. Later Supabase per bedrijf (zelfde basis als app.spirix.nl).

## Bestanden

| Pad | Wat |
| --- | --- |
| `index.html`, `js/start.js` | Startscherm: projecten zoeken en sorteren (ook op status), groeperen per klant (kopjes dichtklappen), helemaal met het toetsenbord, snel met 100+ projecten (voorbeelden laden pas als ze in beeld komen), kaarten of lijst, status (concept / vastgesteld met datum, versie en door wie), projectnaam wijzigen, dupliceren, reservekopie, prullenbak (30 dagen; terugzetten of definitief verwijderen); ververst vanzelf als een ander tabblad iets bewaart |
| `js/inlezen.js`, `js/herkennen.js`, `js/dxf.js` | Plattegrond inlezen (vergrootglas bij hoek- en schaalpunten, randen verschuiven, schaalpunten verslepen) en muren herkennen |
| `bewerken.html`, `js/laden.js` | Tekentafel laden en automatisch bewaren |
| `js/editor.js` | De tekentafel (gemaakt uit het prototype met `tools/maak_editor.py`; niet met de hand wijzigen) |
| `tools/editor_reparaties.py` | Reparaties bovenop het prototype; `maak_editor.py` past ze als laatste toe (los: `python3 tools/editor_reparaties.py js/editor.js`) |
| `js/navigatie.js` | Navigeren, selecteren en kopiëren/plakken op de tekentafel (zoals Figma en tldraw); draait na `editor.js` |
| `js/blad.js`, `css/blad.css` | Afdrukblad met vrije indeling: slimme hulplijnen en maten, grepen op alle hoeken en zijkanten, pijltjestoetsen (ook zoomen op het blad) |
| `js/plancheck.js` | Plancheck vóór afdrukken (NEN-ISO 23601): nooduitgang, vluchtroutes vanaf elke "U bevindt zich hier" en naar een uitgang, niet door een muur (loopafstand langs de route per ophanglocatie), blusmiddel, melder, verzamelplaats, legenda, noordpijl, revisiedatum, en hoe groot symbolen en tekst op papier komen |
| `js/routevoorstel.js` | Vluchtroute voorstellen: kortste route van "U bevindt zich hier" naar de dichtstbijzijnde nooduitgang, om de muren heen en door deuren (niet door ramen); eerst als gestreept voorstel, Overnemen is één stap in Ongedaan maken. |
| `js/wijzigingen.js` | Wat is er veranderd sinds de vorige vaststelling: per gebouwdeel in het statusvenster (op basis van `revisie.inhoud`, de samenvatting die bij elke vaststelling wordt bewaard) en "Op de kaart" (nieuw, aangepast en verschoven omcirkeld, weg als kruisje). |
| `js/werkruimte.js` | De tekentafel op een tablet en telefoon: tot 900 px (en tot 1100 px op een aanraakscherm) de kaart de hele breedte, met de panelen Gereedschap en Eigenschappen die erover schuiven; op een telefoon de eigenschappen als blad van onderen |
| `js/rondgang.js` | Rondgang op locatie: per gebouwdeel blusmiddelen, uitgangen, ophanglocaties en vluchtroutes afvinken (In orde / Afwijking), bevindingen met foto op een plek op de kaart, open punten, afronden (datum, door wie, welke versie van het plan) en een verslag om af te drukken. Staat in `DATA.rondgang`: buiten de vingerafdruk en buiten Ongedaan maken, dus afvinken maakt een vastgesteld plan nooit concept. Afronden legt een momentopname vast (met de SHA-256 van elke foto) en een SHA-256-controlegetal; dat getal laat een onbedoelde wijziging zien, bewijs is de PDF of afdruk; het verslag van een afgeronde rondgang komt alleen daaruit, latere wijzigingen staan apart onder "Na het afronden". Foto's verkleind (1280 px, JPEG, zonder EXIF) en als Blob in een aparte browserdatabase (`Fotos` in `js/opslag.js`); het project bevat alleen het id, de reservekopie bevat de foto's. Centrale opslag: zie het ontwerp in `verbeterloop/ontwerp-fotoopslag.md` |
| `sw.js`, `js/offline.js` | Werken zonder internet: alle kernbestanden in één keer in een kast per versie (VERSIE = vingerafdruk van de bestanden). De pagina's vragen hun scripts en stijlen op met `?v=<VERSIE>`: die komen uit de kast van precies die versie, of van het netwerk, nooit uit een andere versie. Pagina's: eerst het netwerk, na 3 s (verzoek afgebroken) of zonder verbinding de bewaarde kopie. `/app` zonder slash werkt ook. De projecten staan al in de browser |
| `tools/sw_versie.py` | Zet de VERSIE in `sw.js` en achter de scripts en stijlen in `index.html` en `bewerken.html` (ook bij elke publicatie). Na het wijzigen van een kernbestand: `python3 tools/sw_versie.py`; `--controle` faalt als hij niet klopt |
| `tools/publiceren/` | Alleen voor de publicatie: wrangler op een vaste versie uit een lockfile (`npm ci --ignore-scripts`) |
| `js/opslag.js` | Opslag (IndexedDB), migratie (projectnaam los van de bedrijfsnaam), en `Revisie`: de status van het plan (één bron voor startscherm, tekentafel en blad) |
| `js/status.js` | Status van het plan in de tekentafel: label bovenaan, venster, en een wijziging aan een vastgesteld plan maakt het weer concept (volgende versie) |
| `tests/navigatie.test.js` | Playwright-test voor zoomen, schuiven, selecteren en kopiëren/plakken: `node tests/navigatie.test.js` |
| `tests/start.test.js`, `tests/klanten.test.js`, `tests/inlezen.test.js`, `tests/plancheck.test.js`, `tests/status.test.js`, `tests/indeling.test.js` | Playwright-tests voor het startscherm (met prullenbak en twee tabbladen; 150 projecten van 40 klanten), het inlezen (vergrootglas bij hoek- en schaalpunten), de status van het plan, en "Indeling aanpassen" op het afdrukblad: `node tests/<naam>.test.js` |
| `tests/tablet.test.js`, `tests/vluchtweg.test.js` | De tekentafel op tablet en telefoon; een vluchtroute door een muur en de loopafstand langs de vluchtroute: `node tests/<naam>.test.js` |
| `tests/rondgang.test.js` | De rondgang: afvinken op bureaublad en telefoon, bevindingen met foto, afronden, verslag, twee tabbladen, zonder internet; een vastgesteld plan blijft vastgesteld en staat na de rondgang precies zo in de opslag: `node tests/rondgang.test.js` |
| `tests/vaststelling.test.js` | Vastgesteld = vastgelegde inhoud: gebouwdeel toevoegen, onderlegger vervangen, overnemen uit een bestand en twee tabbladen maken een vastgesteld plan concept; de laatste versie gaat nooit omlaag: `node tests/vaststelling.test.js` |
| `tests/upgrade.test.js` | Overgang van de vorige versie: maakt projecten met de oude code (uit git, commit f9ffc3f) en opent ze met deze versie op dezelfde origin; elk blad moet precies dezelfde tekstregels afdrukken: `node tests/upgrade.test.js` |
| `vendor/pdfjs` | pdf.js 4.10.38 (Apache 2.0) om PDF's te lezen |

Het oude losse HTML-bestand van het prototype open je via **Bestand openen** op het startscherm.

## Online zetten

Push naar `main` publiceert via GitHub Actions op Cloudflare Pages (project `spirix-plattegrond`). Nodig in Settings › Environments › `productie`: `CLOUDFLARE_API_TOKEN` en `CLOUDFLARE_ACCOUNT_ID`. Daarna in Cloudflare het eigen domein `plattegrond.spirix.nl` koppelen en bij TransIP een CNAME `plattegrond` naar `spirix-plattegrond.pages.dev.` zetten.

Lokaal testen: `python3 -m http.server` in deze map en open http://localhost:8000.

## Status van een plan en terug naar een oudere versie van de app

Vaststellen legt een vingerafdruk vast van alles wat op de bladen komt (`Revisie.hash` in `js/opslag.js`). Het plan heet alleen
vastgesteld zolang de inhoud die vingerafdruk heeft; elke andere inhoud wordt concept met het volgende versienummer, en de laatst
vastgestelde versie gaat nooit omlaag. Bewaren (`Opslag.bewaar`/`bewaarAls`) controleert dat altijd.

Terug naar de vorige versie van de app (zonder status en prullenbak) kan, maar die kent deze gegevens niet: projecten in de
prullenbak staan daar gewoon weer in de lijst, de status (concept/vastgesteld, versie, datum) wordt genegeerd en het blad toont
weer " · Vastgesteld: <door>" als "vastgesteld door" is ingevuld. Er gaat niets verloren: wie daarna weer deze versie opent,
heeft de status terug (gewijzigde inhoud wordt dan concept).
