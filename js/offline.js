"use strict";
/* Spirix Plattegrond · de app bewaren voor gebruik zonder internet (zie sw.js). Projecten staan al in de browser.
   Bereik: de map van de app. Staat de app in een map ("/app/"), dan ook het adres zonder slash ("/app") als de server dat
   toestaat (Service-Worker-Allowed, zie _headers); dat vragen we eerst na, zodat de browser geen fout hoeft te melden. Staat
   de server het niet toe, dan halen we "/app" meteen één keer op: de doorverwijzing naar "/app/" blijft dan in de browser
   bewaard, zodat "/app" ook zonder verbinding opent. Zonder verbinding doen we niets: wat al geïnstalleerd is, werkt gewoon. */
(async () => {
  try {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:' || !navigator.onLine) return;
    const map = new URL('./', location.href).pathname, zonder = map.replace(/\/$/, '');
    let wijd = false;
    if (zonder){
      const h = await fetch('sw.js', {method: 'HEAD', cache: 'no-store'}).then(r => r.headers.get('Service-Worker-Allowed')).catch(() => null);
      wijd = !!h && zonder.startsWith(new URL(h, location.href).pathname.replace(/\/$/, ''));
    }
    await navigator.serviceWorker.register('sw.js', wijd ? {scope: zonder} : undefined).catch(() => {});
    if (zonder && !wijd) fetch(zonder, {credentials: 'same-origin'}).catch(() => {});
  } catch(e){}
})();
