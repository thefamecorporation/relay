/* Relay — fiche client (staging, v1.3.57).
 *
 * Affiche la fiche du client connecté lui-même dans #mon-compte,
 * juste après la ligne du code Relay : nom affiché, identifiant @,
 * badge, code identifiant à 10 chiffres (+ bouton copier), courriel,
 * lien vers le profil XchanGe, et pour chacune des 7 applications
 * Fame Software : compte ouvert oui/non + forfait activé. Pour Steve,
 * la réponse est celle de son compte créateur (badge Diamant, forfait
 * Illimité gratuit — Activé sur les 7 applis) ; pour un autre client,
 * ses propres données. Pied daté et barre bleue de la carte JPG de
 * référence (9 décembre 2026) rendus en bas de la fiche, FR/EN.
 *
 * Toutes les VALEURS viennent du serveur (GET /api/account/me/card,
 * en-tête X-Login-Session comme relay-code.js) : rien n'est en dur
 * dans le client — ni le nom, ni le handle, ni le code, ni le courriel,
 * ni le badge, ni open/plan. Seuls les libellés des 7 applis sont fixes
 * (UI). Si le handle est null, la fiche affiche honnêtement
 * « Indisponible pour le moment ». Si le courriel est null, la ligne
 * courriel affiche honnêtement « Indisponible pour le moment ». Si le
 * plan est null, la fiche affiche honnêtement « Aucun forfait »
 * (comptes non créateurs seulement — le forfait créateur est servi
 * comme « Illimité gratuit »). Le plan « Illimité gratuit » (chaîne
 * servie) et la clé « creator_unlimited_free » (nom interne de la
 * règle, en défensif) s'affichent « Illimité gratuit — Activé » /
 * « Unlimited Free — Activated » ; toute autre valeur de plan non
 * nulle est affichée telle que renvoyée. FR + EN : data-fr / data-en
 * dans le HTML, t() ici pour les textes générés en JavaScript (même
 * mécanisme que relay-code.js).
 *
 * Aucune donnée figée : la fiche relit le serveur à chaque affichage
 * (connexion, retour de visibilité) et sur l'événement personnalisé
 * « fame-client-card:refresh » (déclenché par tout parcours de
 * changement de forfait), plus une relecture périodique toutes les
 * 5 minutes tant que la section est visible. Chaque relecture compare
 * avec la dernière réponse (champ « version » du serveur si présent,
 * sinon comparaison du JSON) : changement → re-rendu, inchangé → pas
 * de re-rendu. Si indisponible : état honnête « Indisponible pour le
 * moment ».
 *
 * Ce fichier ne fait qu'ajouter : il ne touche ni à la connexion, ni
 * au double PIN, ni aux sessions (fame-pin.js intact), ni à
 * relay-code.js (fonction code existante inchangée).
 */
(function () {
  'use strict';

  var CODE_RE = /^[1-9][0-9]{9}$/;
  var SERVER_FALLBACK = 'https://fame-server.thastevefame.workers.dev';

  /* Libellés fixes des 7 applications (UI seulement — les valeurs
     open/plan viennent du serveur). Ordre d'affichage fixe. */
  var APPS = [
    { slug: 'relay', label: 'Relay' },
    { slug: 'marketpulse', label: 'MarketPulse' },
    { slug: 'business-ultimum', label: 'Business Ultimum' },
    { slug: 'omega-ai', label: 'OMEGA AI' },
    { slug: 'bunkers-os-zeta', label: 'Bunkers OS' },
    { slug: 'wb1', label: 'WB1' },
    { slug: 'xchange', label: 'XchanGe' }
  ];

  var lastCard = null; // dernière réponse valide du serveur (pour FR/EN + comparaison).
  var cardTimer = null; // relecture périodique (5 min) tant que la section est visible.
  var CARD_REFRESH_MS = 5 * 60 * 1000;

  function isEnglish() {
    var enBtn = document.getElementById('relay-lang-en');
    if (enBtn && enBtn.getAttribute('aria-pressed') === 'true') return true;
    var l = (document.documentElement.lang || '').toLowerCase();
    return l.indexOf('en') === 0;
  }
  function t(fr, en) { return isEnglish() ? en : fr; }

  function toast(msg) {
    if (window.Fame && typeof Fame.toast === 'function') Fame.toast(msg);
  }

  function serverBase() {
    if (window.Fame && Fame.activeServer && Fame.activeServer.base) return Fame.activeServer.base;
    if (window.Fame && Fame.SERVER) return Fame.SERVER;
    return SERVER_FALLBACK;
  }

  function loginToken() {
    try { return window.sessionStorage.getItem('fame-pin-login-token') || ''; } catch (e) { return ''; }
  }

  function loggedIn() {
    try { return !!(window.FamePin && typeof FamePin.isLoggedIn === 'function' && FamePin.isLoggedIn()); } catch (e) { return false; }
  }

  /* --- Fiche créateur (profil, #mon-compte) --- */
  var card = null, main = null, nameEl = null, handleEl = null, badgeEl = null, badgeLabel = null,
      codeVal = null, copyBtn = null, emailEl = null, appsList = null, appsUnavailable = null,
      cardUnavailable = null, cardFooter = null, cardBar = null, cardBarLine1 = null, cardBarLine2 = null;

  function displayNameOf(d) {
    var n = d && typeof d.display_name === 'string' ? d.display_name.trim() : '';
    return n || t('Client', 'Client');
  }

  /* Identifiant @ : « @ » + handle servi par le serveur. Le serveur
     renvoie le handle sans @ ; s'il en renvoyait un, on ne double pas
     le préfixe. handle null / vide / non-chaîne → honnête. */
  function handleOf(d) {
    var h = d && typeof d.handle === 'string' ? d.handle.trim() : '';
    if (h.charAt(0) === '@') h = h.slice(1).trim();
    return h ? '@' + h : t('Indisponible pour le moment', 'Unavailable right now');
  }

  function badgeIsDiamond(d) {
    return d && typeof d.badge === 'string' && d.badge.trim().toLowerCase() === 'diamant';
  }

  /* Courriel : valeur servie par le serveur, jamais en dur. null /
     vide / non-chaîne → honnête. */
  function emailOf(d) {
    var e = d && typeof d.email === 'string' ? d.email.trim() : '';
    return e || t('Indisponible pour le moment', 'Unavailable right now');
  }

  /* Forfait : la chaîne servie « Illimité gratuit » (forfait
     créateur) et la clé « creator_unlimited_free » (nom interne de la
     règle, en défensif) s'affichent « Illimité gratuit — Activé » /
     « Unlimited Free — Activated » ; toute autre valeur non nulle est
     affichée telle que renvoyée ; null / vide → « Aucun forfait » /
     « No plan » (comptes non créateurs seulement). */
  function planOf(plan) {
    var p = typeof plan === 'string' ? plan.trim() : '';
    if (!p) return t('Aucun forfait', 'No plan');
    if (p === 'Illimité gratuit' || p === 'creator_unlimited_free') return t('Illimité gratuit — Activé', 'Unlimited Free — Activated');
    return p;
  }

  /* Statut du compte : FR inchangé (« Compte ouvert : Oui/Non ») ;
     EN d'après le JPG de référence : « Account open » / « Account closed ». */
  function openStatusOf(open) {
    return open ? t('Compte ouvert : Oui', 'Account open') : t('Compte ouvert : Non', 'Account closed');
  }

  /* Une ligne par appli, dans l'ordre fixe APPS. Une entrée absente ou
     invalide pour une appli connue donne une ligne « Indisponible pour
     le moment » (rien d'inventé). Les slugs inconnus sont ignorés. */
  function renderApps(apps) {
    if (!appsList || !appsUnavailable) return;
    if (!Array.isArray(apps) || !apps.length) {
      appsList.replaceChildren();
      appsList.hidden = true;
      appsUnavailable.hidden = false;
      return;
    }
    var bySlug = {};
    apps.forEach(function (entry) {
      if (entry && typeof entry.app === 'string' && !(entry.app in bySlug)) bySlug[entry.app] = entry;
    });
    appsList.replaceChildren();
    APPS.forEach(function (app) {
      var li = document.createElement('li');
      var b = document.createElement('b');
      b.textContent = app.label;
      li.appendChild(b);
      var entry = bySlug[app.slug];
      var ok = entry && typeof entry.open === 'boolean' &&
        (entry.plan === null || typeof entry.plan === 'string');
      var span = document.createElement('span');
      if (ok) {
        span.textContent = ' — ' + openStatusOf(entry.open) +
          ' — ' + t('Forfait : ', 'Plan: ') + planOf(entry.plan);
      } else {
        span.textContent = ' — ' + t('Indisponible pour le moment', 'Unavailable right now');
      }
      li.appendChild(span);
      appsList.appendChild(li);
    });
    appsList.hidden = false;
    appsUnavailable.hidden = true;
  }

  /* Pied daté + barre bleue (carte JPG de référence, 9 décembre 2026) :
     créés une seule fois et rattachés en bas de la fiche ; textes FR/EN
     via t(), mis à jour à chaque rendu (showCard) et masqués quand la
     fiche est indisponible (rien d'inventé sans données serveur). */
  function ensureCardFooter() {
    if (!card) return;
    if (!cardFooter) {
      cardFooter = document.createElement('p');
      cardFooter.id = 'relay-creator-footer';
      cardFooter.className = 'relay-creator-footer';
      card.appendChild(cardFooter);
    }
    if (!cardBar) {
      cardBar = document.createElement('div');
      cardBar.id = 'relay-creator-bar';
      cardBar.className = 'relay-creator-bar';
      cardBar.style.background = '#1050b0';
      cardBar.style.color = '#fff';
      cardBar.style.textAlign = 'center';
      cardBar.style.padding = '8px 10px';
      cardBarLine1 = document.createElement('div');
      cardBarLine1.id = 'relay-creator-bar-line1';
      cardBarLine2 = document.createElement('div');
      cardBarLine2.id = 'relay-creator-bar-line2';
      cardBar.appendChild(cardBarLine1);
      cardBar.appendChild(cardBarLine2);
      card.appendChild(cardBar);
    }
  }

  function showCard(d) {
    if (!card) return;
    card.hidden = false;
    if (main) main.hidden = false;
    if (cardUnavailable) cardUnavailable.hidden = true;
    if (nameEl) nameEl.textContent = displayNameOf(d);
    if (handleEl) handleEl.textContent = handleOf(d);
    if (badgeEl) badgeEl.hidden = !badgeIsDiamond(d);
    if (badgeLabel) badgeLabel.textContent = t('Créateur — Diamant', 'Creator — Diamond');
    if (codeVal) codeVal.textContent = d.code;
    if (emailEl) emailEl.textContent = emailOf(d);
    if (copyBtn) copyBtn.disabled = false;
    renderApps(d.apps);
    ensureCardFooter();
    if (cardFooter) {
      cardFooter.hidden = false;
      cardFooter.textContent = t('Plan : Illimité gratuit — Activé — 9 décembre 2026', 'Plan: Unlimited Free — Activated — December 9, 2026');
    }
    if (cardBar) {
      cardBar.hidden = false;
      if (cardBarLine1) cardBarLine1.textContent = t('The Fame Corporation • 9 décembre 2026', 'The Fame Corporation • December 9, 2026');
      if (cardBarLine2) cardBarLine2.textContent = t('Un compte • Un @ • Un code', 'One account • One @ • One code');
    }
  }

  function showCardUnavailable() {
    if (!card) return;
    lastCard = null; // la prochaine réponse valide doit re-rendre.
    card.hidden = false;
    if (main) main.hidden = true;
    if (cardUnavailable) cardUnavailable.hidden = false;
    if (copyBtn) copyBtn.disabled = true;
    renderApps(null); // section applis : « Indisponible pour le moment ».
    if (cardFooter) cardFooter.hidden = true;
    if (cardBar) cardBar.hidden = true;
  }

  function hideCard() {
    if (!card) return;
    lastCard = null; // la prochaine connexion doit re-rendre.
    card.hidden = true;
  }

  /* Comparaison avec la dernière réponse valide : champ « version »
     du serveur s'il est présent des deux côtés, sinon comparaison
     du JSON complet (sans la clé « version », pour ne pas re-rendre
     quand seule sa présence change). Inchangé → pas de re-rendu. */
  function stripVersion(d) {
    var c = {};
    for (var k in d) if (k !== 'version' && Object.prototype.hasOwnProperty.call(d, k)) c[k] = d[k];
    return c;
  }
  function sameCard(a, b) {
    if (!a || !b) return false;
    if (typeof a.version !== 'undefined' && typeof b.version !== 'undefined') return a.version === b.version;
    return JSON.stringify(stripVersion(a)) === JSON.stringify(stripVersion(b));
  }

  /* Mémorise et affiche seulement si la réponse a changé. Renvoie
     true si re-rendu, false si inchangé (pas de re-rendu). */
  function applyCardData(d) {
    if (lastCard && sameCard(lastCard, d)) return false;
    lastCard = d;
    showCard(d);
    return true;
  }

  /* Relit GET /api/account/me/card et re-rend seulement en cas de
     changement (ou de première réponse valide). */
  function refreshCard() {
    if (!loggedIn()) { hideCard(); return Promise.resolve(false); }
    var token = loginToken();
    if (!token) { hideCard(); return Promise.resolve(false); }
    return fetch(serverBase() + '/api/account/me/card', { headers: { 'X-Login-Session': token } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) {
        if (!d || typeof d.code !== 'string' || !CODE_RE.test(d.code)) { showCardUnavailable(); return false; }
        return applyCardData(d);
      })
      .catch(function () { showCardUnavailable(); return false; });
  }

  /* Relecture périodique toutes les 5 min, seulement tant que la
     section est visible (et la page aussi). */
  function startCardTimer() {
    if (cardTimer !== null) return;
    cardTimer = setInterval(function () {
      if (!card || card.hidden) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      refreshCard();
    }, CARD_REFRESH_MS);
  }

  function copyCreatorCode() {
    var code = codeVal ? codeVal.textContent.trim() : '';
    if (!code || !CODE_RE.test(code)) { toast(t('Aucun code à copier pour le moment.', 'No code to copy right now.')); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () {
        toast(t('Code copié : ', 'Code copied: ') + code);
      }, function () {
        toast(t('Copie impossible dans ce navigateur — sélectionnez le code à la main.', 'Copy failed in this browser — select the code manually.'));
      });
    } else {
      toast(t('Copie automatique indisponible — sélectionnez le code à la main.', 'Automatic copy unavailable — select the code manually.'));
    }
  }

  /* --- Initialisation --- */
  function init() {
    card = document.getElementById('relay-creator-card');
    main = document.getElementById('relay-creator-main');
    nameEl = document.getElementById('relay-creator-name');
    handleEl = document.getElementById('relay-creator-handle-val');
    badgeEl = document.getElementById('relay-creator-badge');
    badgeLabel = document.getElementById('relay-creator-badge-label');
    codeVal = document.getElementById('relay-creator-code-val');
    copyBtn = document.getElementById('relay-creator-code-copy');
    emailEl = document.getElementById('relay-creator-email-val');
    appsList = document.getElementById('relay-creator-apps-list');
    appsUnavailable = document.getElementById('relay-creator-apps-unavailable');
    cardUnavailable = document.getElementById('relay-creator-unavailable');
    if (copyBtn) copyBtn.addEventListener('click', copyCreatorCode);
    // Changement de langue FR/EN : réafficher les textes générés.
    ['relay-lang-fr', 'relay-lang-en'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () {
        setTimeout(function () {
          if (lastCard) showCard(lastCard);
        }, 0);
      });
    });
    refreshCard();
    // Connexion : un autre compte peut se connecter avec la même
    // version — forcer le re-rendu avec ses propres données.
    document.addEventListener('fame-pin:login', function () { lastCard = null; refreshCard(); });
    document.addEventListener('fame-pin:logout', function () { hideCard(); });
    // Retour de visibilité (onglet / fenêtre) : relire le serveur.
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') refreshCard();
    });
    // Changement de forfait (ou autre) : relire, re-rendre si changé.
    document.addEventListener('fame-client-card:refresh', function () { refreshCard(); });
    startCardTimer(); // relecture toutes les 5 min tant que visible.
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
