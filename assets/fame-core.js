/* fame-core.js — Relay : chargeur de la porte d'accès obligatoire.
 *
 * Ce fichier était vide ; il sert désormais de chargeur pour
 * assets/relay-access-gate.js (connexion obligatoire SANS SKIP, Steve
 * 2026-12-07). Pourquoi un chargeur plutôt qu'une balise <script> dans
 * index.html : index.html charge déjà ce fichier (defer) et réécrire
 * ses 80 Ko pour une seule balise risquerait de casser la page ; le
 * chargeur évite ce risque. Nettoyage futur possible : ajouter
 * <script src="assets/relay-access-gate.js" defer></script> dans
 * index.html et retirer ce chargeur — le comportement sera identique.
 *
 * Le gate ne s'installe qu'une seule fois ; le script injecté est du
 * même domaine (CSP script-src 'self' respectée), sans secret.
 */
(function () {
  "use strict";
  if (document.querySelector('script[src$="relay-access-gate.js"]')) return;
  var s = document.createElement("script");
  s.src = "assets/relay-access-gate.js";
  s.defer = true;
  (document.head || document.documentElement).appendChild(s);
})();
