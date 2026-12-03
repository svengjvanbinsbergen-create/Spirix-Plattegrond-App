"use strict";
/* Spirix Plattegrond · de app bewaren voor gebruik zonder internet (zie sw.js). Projecten staan al in de browser. */
(() => { try { if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js').catch(() => {}); } catch(e){} })();
