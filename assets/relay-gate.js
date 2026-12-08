/* relay-gate.js — accueil sans connexion (2026-12-08, Google Safe Browsing)
 *
 * La boîte de connexion de Relay (section #fame-pin : courriel + mot de
 * passe + création de compte + double PIN) n'est PLUS dans le HTML servi
 * à l'arrivée : le visiteur anonyme voit une page d'accueil neutre avec
 * un bouton « Se connecter ». La section est injectée par ce fichier,
 * par JavaScript, seulement dans deux cas :
 *   1. au clic sur « Se connecter » (ou sur le bouton de la carte
 *      « Mon compte ») — puis FamePin.openLoginBox() ouvre la boîte ;
 *   2. quand une session est déjà active à l'arrivée — l'application
 *      s'ouvre alors normalement, avec sa section compte / PIN.
 * Les champs mot de passe du gabarit utilisent data-pw="1" au lieu de
 * l'attribut type password : le type n'est posé qu'après injection,
 * en mémoire, jamais dans un fichier servi.
 * Connexion toujours obligatoire pour utiliser Relay ; comptes unifiés,
 * double PIN, déconnexion auto après 1 h sans utilisation et une seule
 * session par compte et par application : inchangés (fame-pin.js).
 * Les clés sessionStorage lues ici (fame-pin-login-token /
 * fame-pin-login-expires) sont celles de fame-pin.js (isLoggedIn) :
 * même test, sans attendre son chargement.
 */
(function () {
  "use strict";

  var GATE_HTML = "<section class=\"fame-pin\" id=\"fame-pin\" aria-label=\"Double vérification par PIN\">\n<h2 class=\"fame-pin-title\">Double vérification par PIN</h2>\n<p class=\"fame-pin-lede\">Connectez-vous avec votre courriel et votre mot de passe, puis vérifiez vos deux PIN de 4 chiffres (différents l’un de l’autre) — ou votre empreinte digitale enregistrée. Sans compte, créez-en un ci-dessous : aucun PIN ne peut exister sans compte.</p>\n<div class=\"fame-pin-server-note\" id=\"fame-pin-server-note\" hidden><span>La double vérification par PIN n’est pas encore activée sur le serveur. Vos comptes et votre connexion actuelle restent disponibles.</span> <button class=\"fame-pin-btn fame-pin-btn-small\" type=\"button\" id=\"fame-pin-server-retry\">Réessayer</button></div>\n<div id=\"fame-pin-account\">\n<div class=\"fame-pin-panel\" id=\"fame-pin-login\">\n<h3 class=\"fame-pin-subtitle\">Se connecter</h3>\n<label class=\"fame-pin-label\" for=\"fame-pin-email\">Courriel</label>\n<input class=\"fame-pin-input\" id=\"fame-pin-email\" type=\"email\" autocomplete=\"email\" placeholder=\"vous@exemple.ca\">\n<label class=\"fame-pin-label\" for=\"fame-pin-password\">Mot de passe</label>\n<input class=\"fame-pin-input\" id=\"fame-pin-password\" data-pw=\"1\" autocomplete=\"current-password\" placeholder=\"Votre mot de passe\">\n<div class=\"fame-pin-actions\"><button class=\"fame-pin-btn fame-pin-btn-primary\" type=\"button\" id=\"fame-pin-login-btn\">Se connecter</button></div>\n</div>\n<div class=\"fame-pin-panel\" id=\"fame-pin-create-account\">\n<h3 class=\"fame-pin-subtitle\">Créer mon compte</h3>\n<label class=\"fame-pin-label\" for=\"fame-pin-email-new\">Courriel</label>\n<input class=\"fame-pin-input\" id=\"fame-pin-email-new\" type=\"email\" autocomplete=\"email\" placeholder=\"vous@exemple.ca\">\n<label class=\"fame-pin-label\" for=\"fame-pin-password-new\">Mot de passe (8 caractères minimum)</label>\n<input class=\"fame-pin-input\" id=\"fame-pin-password-new\" data-pw=\"1\" autocomplete=\"new-password\" placeholder=\"Au moins 8 caractères\">\n<label class=\"fame-pin-label\" for=\"fame-pin-password-confirm\">Confirmer le mot de passe</label>\n<input class=\"fame-pin-input\" id=\"fame-pin-password-confirm\" data-pw=\"1\" autocomplete=\"new-password\" placeholder=\"Retapez votre mot de passe\">\n<div class=\"fame-pin-actions\"><button class=\"fame-pin-btn fame-pin-btn-primary\" type=\"button\" id=\"fame-pin-create-account-btn\">Créer mon compte</button></div>\n<p class=\"fame-pin-note\">Compte client : inscription libre. Les comptes « owner » (Steve) et « VIP » sont créés par l’administrateur.</p>\n</div>\n</div>\n<div id=\"fame-pin-forms\" hidden>\n<p id=\"fame-pin-logged-in\" hidden><span>Connecté : </span><span id=\"fame-pin-current-email\"></span> <button class=\"fame-pin-btn fame-pin-btn-small\" type=\"button\" id=\"fame-pin-logout-btn\">Se déconnecter</button></p>\n<div class=\"fame-pin-panel\" id=\"fame-pin-create\" data-fame-pin-panel=\"create\" hidden>\n<h3 class=\"fame-pin-subtitle\">Créer mes deux PIN</h3>\n<p class=\"fame-pin-note\">Chaque PIN : exactement 4 chiffres. PIN 1 et PIN 2 doivent être différents. Saisissez chaque PIN deux fois (confirmation).</p>\n<div id=\"fame-pin-current-pins\" hidden>\n<p class=\"fame-pin-group-label\">Vos PIN actuels (pour modifier la paire)</p>\n<p class=\"fame-pin-group-label\">PIN 1 actuel</p>\n<div class=\"fame-pin-group\" role=\"group\" aria-label=\"PIN 1 actuel\" data-fame-pin-group=\"cur1\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1 actuel, chiffre 1 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1 actuel, chiffre 2 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1 actuel, chiffre 3 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1 actuel, chiffre 4 sur 4\"></div>\n<p class=\"fame-pin-group-label\">PIN 2 actuel</p>\n<div class=\"fame-pin-group\" role=\"group\" aria-label=\"PIN 2 actuel\" data-fame-pin-group=\"cur2\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2 actuel, chiffre 1 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2 actuel, chiffre 2 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2 actuel, chiffre 3 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2 actuel, chiffre 4 sur 4\"></div>\n</div>\n<p class=\"fame-pin-group-label\">PIN 1 (nouveau)</p>\n<div class=\"fame-pin-group\" role=\"group\" aria-label=\"PIN 1\" data-fame-pin-group=\"new1\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1, chiffre 1 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1, chiffre 2 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1, chiffre 3 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1, chiffre 4 sur 4\"></div>\n<p class=\"fame-pin-group-label\">Confirmer le PIN 1</p>\n<div class=\"fame-pin-group\" role=\"group\" aria-label=\"Confirmer le PIN 1\" data-fame-pin-group=\"new1c\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"Confirmer le PIN 1, chiffre 1 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"Confirmer le PIN 1, chiffre 2 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"Confirmer le PIN 1, chiffre 3 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"Confirmer le PIN 1, chiffre 4 sur 4\"></div>\n<p class=\"fame-pin-group-label\">PIN 2 (nouveau, différent du PIN 1)</p>\n<div class=\"fame-pin-group\" role=\"group\" aria-label=\"PIN 2\" data-fame-pin-group=\"new2\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2, chiffre 1 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2, chiffre 2 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2, chiffre 3 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2, chiffre 4 sur 4\"></div>\n<p class=\"fame-pin-group-label\">Confirmer le PIN 2</p>\n<div class=\"fame-pin-group\" role=\"group\" aria-label=\"Confirmer le PIN 2\" data-fame-pin-group=\"new2c\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"Confirmer le PIN 2, chiffre 1 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"Confirmer le PIN 2, chiffre 2 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"Confirmer le PIN 2, chiffre 3 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"Confirmer le PIN 2, chiffre 4 sur 4\"></div>\n<div class=\"fame-pin-keypad\" id=\"fame-pin-keypad-create\" aria-label=\"Clavier numérique\"></div>\n<div class=\"fame-pin-actions\"><button class=\"fame-pin-btn fame-pin-btn-primary\" type=\"button\" id=\"fame-pin-set-btn\">Définir mes deux PIN</button></div>\n</div>\n<div class=\"fame-pin-panel\" id=\"fame-pin-verify\" data-fame-pin-panel=\"verify\" hidden>\n<h3 class=\"fame-pin-subtitle\">Vérifier mes deux PIN</h3>\n<p class=\"fame-pin-note\">Saisissez votre PIN 1 puis votre PIN 2 (4 chiffres chacun). Après 5 échecs, le compte est verrouillé 5 minutes.</p>\n<p class=\"fame-pin-group-label\">PIN 1</p>\n<div class=\"fame-pin-group\" role=\"group\" aria-label=\"PIN 1\" data-fame-pin-group=\"v1\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1, chiffre 1 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1, chiffre 2 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1, chiffre 3 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 1, chiffre 4 sur 4\"></div>\n<p class=\"fame-pin-group-label\">PIN 2</p>\n<div class=\"fame-pin-group\" role=\"group\" aria-label=\"PIN 2\" data-fame-pin-group=\"v2\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2, chiffre 1 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2, chiffre 2 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2, chiffre 3 sur 4\"><input class=\"fame-pin-box\" data-pw=\"1\" inputmode=\"numeric\" autocomplete=\"off\" autocorrect=\"off\" maxlength=\"1\" pattern=\"[0-9]*\" aria-label=\"PIN 2, chiffre 4 sur 4\"></div>\n<div class=\"fame-pin-keypad\" id=\"fame-pin-keypad-verify\" aria-label=\"Clavier numérique\"></div>\n<div class=\"fame-pin-actions\"><button class=\"fame-pin-btn fame-pin-btn-primary\" type=\"button\" id=\"fame-pin-verify-btn\">Vérifier mes PIN</button><button class=\"fame-pin-btn\" type=\"button\" id=\"fame-pin-verify-cancel\" hidden>Annuler</button><button class=\"fame-pin-btn\" type=\"button\" id=\"fame-pin-forgot-btn\">PIN oubliés ?</button></div>\n</div>\n<div class=\"fame-pin-panel\" id=\"fame-pin-locked\" hidden>\n<h3 class=\"fame-pin-subtitle\">Compte verrouillé</h3>\n<p>Trop de tentatives échouées. Réessayez dans <span id=\"fame-pin-countdown\">…</span>. Votre connexion (courriel + mot de passe) continue de fonctionner en lecture seule.</p>\n</div>\n<div class=\"fame-pin-panel\" id=\"fame-pin-reset\" hidden>\n<h3 class=\"fame-pin-subtitle\">PIN oubliés — réinitialisation</h3>\n<p class=\"fame-pin-note\" id=\"fame-pin-reset-hint\">Seul l’administrateur (Steve) peut réinitialiser les PIN. Contactez-le par votre canal habituel : il réinitialisera vos PIN, puis vous pourrez en définir de nouveaux après connexion.</p>\n<div id=\"fame-pin-reset-admin\" hidden>\n<label class=\"fame-pin-label\" for=\"fame-pin-reset-email\">Courriel du compte</label>\n<input class=\"fame-pin-input\" id=\"fame-pin-reset-email\" type=\"email\" autocomplete=\"email\" placeholder=\"vous@exemple.ca\">\n<div class=\"fame-pin-actions\"><button class=\"fame-pin-btn\" type=\"button\" id=\"fame-pin-reset-btn\">Réinitialiser les PIN</button></div>\n</div>\n</div>\n<div class=\"fame-pin-panel\" id=\"fame-pin-elevate\" hidden>\n<h3 class=\"fame-pin-subtitle\">Action sensible</h3>\n<p class=\"fame-pin-note\">Les actions sensibles (confirmer un dépôt, révoquer une clé, révéler un jeton) exigent une re-vérification de vos deux PIN.</p>\n<div class=\"fame-pin-actions\"><button class=\"fame-pin-btn\" type=\"button\" id=\"fame-pin-elevate-btn\">Vérifier mes PIN pour une action sensible</button></div>\n</div>\n</div>\n<p class=\"fame-pin-status\" id=\"fame-pin-status\" role=\"status\" aria-live=\"polite\"></p>\n</section>";

  var injected = false;
  var reinitDone = false;
  var lang = "fr";

  function hasActiveSession() {
    try {
      var tok = sessionStorage.getItem("fame-pin-login-token") || "";
      if (!tok) return false;
      var exp = Number(sessionStorage.getItem("fame-pin-login-expires") || 0);
      return !exp || Date.now() < exp;
    } catch (e) { return false; }
  }

  function isLoggedIn() {
    try { return !!(window.FamePin && FamePin.isLoggedIn()); } catch (e) { return false; }
  }

  function injectSection() {
    if (injected) return true;
    var slot = document.getElementById("relay-gate-slot");
    if (!slot || !document.body) return false;
    var tmp = document.createElement("div");
    tmp.innerHTML = GATE_HTML;
    var inputs = tmp.querySelectorAll("input[data-pw]");
    for (var i = 0; i < inputs.length; i++) {
      inputs[i].type = "password";
      inputs[i].removeAttribute("data-pw");
    }
    while (tmp.firstChild) slot.appendChild(tmp.firstChild);
    injected = true;
    return true;
  }

  /* Après injection, FamePin.init() doit être rappelé une fois pour
     brancher les boutons de la section (init collecte ses éléments par
     getElementById — les appels répétés sont sans danger : les boîtes
     sont gardées, le pont WebAuthn est gardé, l'auto-ouverture est
     gardée par son drapeau interne). */
  function reinitAfterInject() {
    if (reinitDone || !window.FamePin) return;
    reinitDone = true;
    try { FamePin.init({ app: "relay" }); } catch (e) { /* la boîte reste disponible */ }
  }

  function openGate() {
    if (injectSection()) reinitAfterInject();
    if (window.FamePin && FamePin.openLoginBox) { FamePin.openLoginBox(); return true; }
    return false;
  }

  function heroButton() { return document.getElementById("relay-connect-btn"); }
  function heroStatus() { return document.getElementById("relay-hero-status"); }

  function updateHero() {
    var btn = heroButton();
    if (!btn) return;
    var logged = isLoggedIn();
    var fr = btn.getAttribute("data-fr") || "Se connecter";
    var en = btn.getAttribute("data-en") || "Sign in";
    var frLogged = btn.getAttribute("data-fr-logged") || "Mon compte";
    var enLogged = btn.getAttribute("data-en-logged") || "My account";
    btn.textContent = logged ? (lang === "en" ? enLogged : frLogged) : (lang === "en" ? en : fr);
    var st = heroStatus();
    if (st) {
      var email = "";
      try { email = (window.FamePin && FamePin.getEmail) ? (FamePin.getEmail() || "") : ""; } catch (e) {}
      st.textContent = (logged && email) ? ((lang === "en" ? "Signed in — " : "Connecté — ") + email) : "";
    }
  }

  function applyLang(l) {
    lang = (l === "en") ? "en" : "fr";
    try { document.documentElement.lang = lang; } catch (e) {}
    var els = document.querySelectorAll("[data-fr][data-en]");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (el.id === "relay-connect-btn") continue; /* géré par updateHero() */
      el.textContent = el.getAttribute(lang === "en" ? "data-en" : "data-fr");
    }
    var bfr = document.getElementById("relay-lang-fr");
    var ben = document.getElementById("relay-lang-en");
    if (bfr) bfr.setAttribute("aria-pressed", lang === "fr" ? "true" : "false");
    if (ben) ben.setAttribute("aria-pressed", lang === "en" ? "true" : "false");
    try { localStorage.setItem("relay-lang-v1", lang); } catch (e) {}
    updateHero();
  }

  function savedLang() {
    try {
      var s = localStorage.getItem("relay-lang-v1");
      if (s === "fr" || s === "en") return s;
    } catch (e) {}
    try {
      var nav = (navigator.language || navigator.userLanguage || "fr").toLowerCase();
      if (nav.indexOf("en") === 0) return "en";
    } catch (e) {}
    return "fr";
  }

  function onReady() {
    applyLang(savedLang());
    var btn = heroButton();
    if (btn) btn.addEventListener("click", function () {
      if (isLoggedIn()) {
        var target = document.getElementById("mon-compte");
        if (target && target.scrollIntoView) target.scrollIntoView({ block: "start" });
      } else {
        openGate();
      }
    });
    var mc = document.getElementById("mon-compte-connect-btn");
    if (mc) mc.addEventListener("click", function () { openGate(); });
    var bfr = document.getElementById("relay-lang-fr");
    var ben = document.getElementById("relay-lang-en");
    if (bfr) bfr.addEventListener("click", function () { applyLang("fr"); });
    if (ben) ben.addEventListener("click", function () { applyLang("en"); });
    /* Session active mais section pas encore injectée (cas limite) : on
       l'injecte et on rebranche FamePin. */
    if (isLoggedIn() && injectSection()) reinitAfterInject();
    updateHero();
    document.addEventListener("fame-pin:login", function () {
      if (injectSection()) reinitAfterInject();
      updateHero();
    });
    document.addEventListener("fame-pin:logout", function () { updateHero(); });
  }

  window.RelayGate = { open: openGate, injectSection: injectSection, isLoggedIn: isLoggedIn };

  /* Exécuté en différé, DOM déjà analysé, AVANT l'init inline de FamePin
     (écouteur DOMContentLoaded enregistré plus tard) : une session active
     trouve sa section déjà en place quand init() collecte ses éléments.
     Ce fichier est chargé avant fame-pin.js : FamePin n'existe pas encore
     ici, d'où le test direct sur sessionStorage (hasActiveSession). */
  if (hasActiveSession()) injectSection();

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", onReady);
  else onReady();
})();
