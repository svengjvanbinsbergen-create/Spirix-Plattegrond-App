"use strict";
/* Spirix Plattegrond · de app bewaren voor gebruik zonder internet (zie sw.js). Projecten staan al in de browser.
   Bereik: precies de map van de app ("/" of "/app/"), dus nooit een ander pad dat toevallig zo begint ("/apple").
   Staat de app in een map, dan halen we het adres zonder slash ("/app") meteen één keer op: de doorverwijzing naar "/app/"
   blijft dan in de browser bewaard, zodat "/app" ook zonder verbinding opent. Zonder verbinding doen we niets: wat al
   geïnstalleerd is, werkt gewoon. */
(() => {
  try {
    if (!('serviceWorker' in navigator) || location.protocol === 'file:' || !navigator.onLine) return;
    const zonder = new URL('./', location.href).pathname.replace(/\/$/, '');
    navigator.serviceWorker.register('sw.js').catch(() => {});
    if (zonder) fetch(zonder, {credentials: 'same-origin'}).catch(() => {});
  } catch(e){}
})();
