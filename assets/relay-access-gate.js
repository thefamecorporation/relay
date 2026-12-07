/* relay-access-gate.js — Connexion obligatoire SANS SKIP sur Relay (Steve, 2026-12-07).
 * Adapté de omega-access-gate-v1.1.js (OMEGA AI, commits 9a6f619 / ad6b4d6 / befd45d),
 * adapté à Relay : verrouille TOUTE l'application (boîte de réception, labo ALPHA,
 * notes, connecteurs, navigation), pas seulement le chat.
 *
 * Règles appliquées :
 * 1. CONNEXION OBLIGATOIRE : la boîte de connexion s'ouvre AUTOMATIQUEMENT à
 *    l'ouverture quand l'utilisateur n'est pas connecté / compte non vérifié.
 *    L'accès est bloqué sans compte actif VÉRIFIÉ CÔTÉ SERVEUR
 *    (GET /api/pin/status avec X-Login-Session). Si le serveur ne répond pas,
 *    l'accès reste bloqué : aucune connexion n'est inventée.
 * 2. Options présentes : création de compte, connexion, double PIN (panneaux
 *    FamePin dans la section montée dans la boîte), reconnexion MANUELLE quand
 *    la session expire (aucune reconnexion automatique silencieuse).
 * 3. PLUS DE SKIP : aucun bouton « Passer », « Skip », « Continuer sans
 *    connexion » ou « Plus tard » dans cette boîte. La boîte de connexion
 *    propre à FamePin (qui contient un bouton « Passer ») est masquée et
 *    désactivée tant que le verrou est actif (CSS + désactivation des
 *    contrôles hors boîte) : elle ne peut ni se voir ni se cliquer.
 *    Fermer la boîte la rouvre avec « Connexion requise ».
 * 4. DÉCONNEXION AUTOMATIQUE APRÈS 1 H SANS UTILISATION (Steve, 2026-12-07) :
 *    tant qu'il y a utilisation (clic, touche, envoi, navigation), la session
 *    reste active sans limite ; après 1 heure SANS activité, déconnexion
 *    automatique et boîte de reconnexion manuelle à la prochaine ouverture /
 *    activité. Horodatage de dernière activité seulement (jamais un jeton).
 * 5. UNE SEULE CONNEXION PAR COMPTE (Steve, 2026-12-07) : un compte ne peut
 *    être connecté qu'une seule fois à la fois sur Relay. Si le même compte
 *    essaie de se connecter une deuxième fois (autre onglet, autre appareil,
 *    autre navigateur), la deuxième connexion est REFUSÉE avec le message
 *    « Ce compte est déjà connecté sur cette application » (option choisie :
 *    refuser la deuxième, plus sûre que déconnecter la première — un
 *    identifiant volé ne peut pas éjecter le titulaire). Vérification dans
 *    CE NAVIGATEUR via un verrou localStorage + battement de cœur ; la
 *    garantie entre appareils / navigateurs exige un registre de sessions
 *    côté serveur (travail backend, Kit1).
 *
 * 6. BOÎTE MANUELLE (Steve, 2026-12-07) : la boîte peut s'ouvrir à
 *    l'ouverture, mais la CONNEXION elle-même ne se fait JAMAIS sans
 *    clic de l'utilisateur : même avec une session locale valable, le
 *    gate n'appelle pas /api/pin/status pour déverrouiller tout seul —
 *    il affiche la boîte « Reconnectez-vous » et attend le clic sur
 *    « Se reconnecter » (ou la connexion via le formulaire). Pas de
 *    connexion automatique silencieuse, pas de reprise silencieuse.
 *    Mot de passe oublié : aucune route d'oubli de mot de passe
 *    n'existe côté serveur — seule la réinitialisation des PIN par
 *    l'administrateur existe (bouton « PIN oubliés ? » de la section,
 *    présent dans la boîte). Fermer la boîte la rouvre avec
 *    « Connexion requise » ; l'accès reste bloqué tant qu'on n'est
 *    pas connecté.
 * 7. COULEUR (Steve, 2026-12-07) : la boîte est IDENTIQUE sur les
 *    6 applications — même mise en page, mêmes options, aucun skip,
 *    même comportement — seule la couleur change, selon la couleur
 *    propre de chaque application. Relay : sarcelle (teal) #0c6b5a
 *    (boutons principaux, bordure de la boîte, texte de statut).
 *    Rien d'autre ne change : ni texte, ni option, ni taille.
 *    La section FamePin montée dans la boîte garde son habillage
 *    partagé (identique sur les 6 applications) ; seule la coque du
 *    gate porte la couleur de Relay.
 *
 * LIMITES HONNÊTES (à lire avant de croire que tout est verrouillé) :
 * - Sessions serveur 15 min, jetons en sessionStorage (voir assets/fame-pin.js) :
 *   fermer l'onglet efface le jeton, donc la reconnexion complète reste
 *   nécessaire après une fermeture d'onglet tant que le serveur n'offre pas
 *   de session d'1 h / de rafraîchissement. Le « sans limite tant qu'il y a
 *   utilisation » est plafonné en pratique par ces 15 min côté serveur :
 *   le gate garde la session active côté client tant qu'il y a de
 *   l'activité, mais le serveur rejettera le jeton après 15 min et la
 *   boîte de reconnexion réapparaîtra. Travail backend restant (Kit1) :
 *   rafraîchissement de session / expiration glissante (ou sessions d'1 h),
 *   sinon la règle « sans limite » ne peut pas être tenue.
 * - Verrouillage CÔTÉ CLIENT seulement : un utilisateur déterminé qui
 *   retire ce script (ou désactive JavaScript) voit la page statique.
 *   Le serveur doit AUSSI refuser les appels /api/omega/* et toute
 *   donnée Relay sans session (travail backend, Kit1).
 * - Unicité de session : garantie dans ce navigateur seulement (verrou
 *   localStorage). Entre appareils / navigateurs, seul un registre
 *   serveur (KV : compte + application -> jeton actif, refus 409 à la
 *   2e connexion) peut garantir « une seule connexion par compte ».
 * - Aucun identifiant ni PIN n'est lu, stocké ou envoyé ici : la connexion
 *   et les PIN passent par FamePin (assets/fame-pin.js), déjà en place.
 *   Ce fichier ne fait que vérifier la session et verrouiller l'interface.
 */
(function () {
  "use strict";
  var SERVER = "https://fame-server.thastevefame.workers.dev";
  var APP = "relay";
  var SESSION_KEEP_MS = 3600000; // 1 heure après le dernier travail
  var LS_LAST_ACTIVITY = "relay-last-activity"; // horodatage (ms) — jamais un jeton
  var LS_HAD_SESSION = "relay-had-session"; // "1" si une session a déjà été ouverte ici
  var LOCK_KEY = "relay-session-lock-v1"; // verrou une-seule-connexion (ce navigateur)
  var LOCK_HEARTBEAT_MS = 30000;
  var LOCK_STALE_MS = 90000; // verrou sans battement depuis 90 s = onglet mort, reprenable
  var SKIP_KEY = "fame-login-skipped-v1"; // état « Passer » de FamePin : effacé, jamais utilisé
  var ACTIVITY_THROTTLE_MS = 30000;
  var TAB_ID = "tab-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  var lastActivityWrite = 0;
  var locked = true, verifiedOnce = false, overlay = null, pinSection = null, pinPlaceholder = null;
  var reconnectMode = false, conflictMode = false, confirmMode = false;
  var currentEmail = "";
  var conflictEmail = "";
  var idleAt = 0; // horodatage de la déconnexion auto après 1 h sans utilisation
  var STR = {
    fr: {
      title: "Connexion requise — Relay",
      lede: "Relay est réservé aux comptes inscrits. Connectez-vous ou créez un compte pour utiliser votre boîte de réception, le labo ALPHA et vos notes. Une seule connexion par compte ; déconnexion automatique après 1 heure sans utilisation.",
      notLoggedIn: "Vous n'êtes pas connecté. Connectez-vous ou créez un compte ci-dessous.",
      sessionInvalid: "Votre session n'est plus valable côté serveur. Reconnectez-vous.",
      serverDown: "Vérification impossible : le serveur ne répond pas. Accès bloqué — réessayez dans un instant, aucune connexion n'est accordée sans vérification.",
      closeBlocked: "Connexion requise : Relay est réservé aux comptes inscrits et actifs.",
      close: "Fermer", retry: "Revérifier ma connexion",
      reconnectTitle: "Session expirée — Reconnectez-vous",
      reconnectLede: "Votre session Relay est gardée 1 heure après votre dernier travail. Ce délai est dépassé, ou la session n'est plus valable côté serveur : reconnectez-vous ci-dessous pour reprendre. Aucune reconnexion automatique n'est faite.",
      sessionExpired: "Votre session a expiré après 1 heure sans activité (ou n'est plus valable côté serveur). Reconnectez-vous ci-dessous.",
      idleExpired: "Déconnexion automatique après 1 heure sans utilisation. Reconnectez-vous pour reprendre.",
      reconnect: "Se reconnecter",
      confirmTitle: "Reconnectez-vous — Relay",
      confirmLede: "Vous avez une session Relay sur cet appareil. Cliquez sur « Se reconnecter » pour confirmer votre connexion : aucune connexion automatique n'est faite, c'est vous qui cliquez.",
      confirmStatus: "Cliquez sur « Se reconnecter » pour confirmer votre session.",
      conflictTitle: "Compte déjà connecté — Relay",
      conflictLede: "Ce compte est déjà connecté sur Relay (autre onglet, autre appareil ou autre navigateur). Une seule connexion par compte est autorisée sur cette application.",
      alreadyConnected: "Ce compte est déjà connecté sur cette application. Fermez l'autre session, puis cliquez sur « Revérifier ma connexion »."
    },
    en: {
      title: "Sign-in required — Relay",
      lede: "Relay is for registered accounts only. Sign in or create an account to use your inbox, the ALPHA lab and your notes. One sign-in per account; automatic sign-out after 1 hour without use.",
      notLoggedIn: "You are not signed in. Sign in or create an account below.",
      sessionInvalid: "Your session is no longer valid on the server. Please sign in again.",
      serverDown: "Verification impossible: the server is not answering. Access blocked — try again in a moment; no access is granted without verification.",
      closeBlocked: "Sign-in required: Relay is for registered, active accounts only.",
      close: "Close", retry: "Check my sign-in again",
      reconnectTitle: "Session expired — Reconnect",
      reconnectLede: "Your Relay session is kept for 1 hour after your last work. That time is over, or the session is no longer valid on the server: sign in below to resume. No automatic reconnection is attempted.",
      sessionExpired: "Your session expired after 1 hour without activity (or is no longer valid on the server). Please sign in below.",
      idleExpired: "Automatic sign-out after 1 hour without use. Please sign in again to resume.",
      reconnect: "Reconnect",
      confirmTitle: "Reconnect — Relay",
      confirmLede: "You have a Relay session on this device. Click “Reconnect” to confirm your sign-in: no automatic sign-in happens, you click.",
      confirmStatus: "Click “Reconnect” to confirm your session.",
      conflictTitle: "Account already signed in — Relay",
      conflictLede: "This account is already signed in to Relay (another tab, device or browser). Only one sign-in per account is allowed on this application.",
      alreadyConnected: "This account is already signed in on this application. Close the other session, then click “Check my sign-in again”."
    }
  };
  function lang() { return (document.documentElement.lang || "fr").slice(0, 2) === "en" ? "en" : "fr"; }
  function t(k) { return STR[lang()][k] || STR.fr[k]; }
  function $(id) { return document.getElementById(id); }
  function pinApi() { return window.FamePin || null; }

  /* Horodatage de dernière activité : on ne stocke que des horodatages /
     un marqueur, jamais un jeton, un mot de passe ou un PIN. */
  function lsGet(k) { try { return window.localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  function hadSession() { return lsGet(LS_HAD_SESSION) === "1"; }
  function markHadSession() { lsSet(LS_HAD_SESSION, "1"); }
  function clearSessionMarkers() { lsDel(LS_HAD_SESSION); lsDel(LS_LAST_ACTIVITY); }
  function readLastActivity() { var n = parseInt(lsGet(LS_LAST_ACTIVITY), 10); return isNaN(n) ? 0 : n; }
  function touchActivity(force) {
    if (locked) return;
    var now = Date.now();
    if (!force && now - lastActivityWrite < ACTIVITY_THROTTLE_MS) return;
    lastActivityWrite = now;
    lsSet(LS_LAST_ACTIVITY, String(now));
  }

  /* ---- appareil de confiance owner (FameOwnerDevice, Steve 2026-12-07) ----
     Sur l'appareil de confiance enregistre (hash SHA-256 seulement, jamais
     un identifiant en clair — IMEI / numero de serie illisibles par un
     navigateur web), la session owner ne subit plus la deconnexion auto
     1 h ni le refus « 2e connexion ». Les autres utilisateurs gardent
     les regles inchangees. Le role reste decide par le serveur. */
  var ownerTrustedSession = false; // role owner verifie + appareil de confiance, cette session
  function ownerDeviceTrusted() {
    try { return !!(window.FameOwnerDevice && window.FameOwnerDevice.isOwnerDevice()); } catch (e) { return false; }
  }
  /* Appelee par verify() quand le serveur a confirme le role : enregistre
     l'appareil a la 1re connexion owner, puis met a jour le statut. */
  function refreshOwnerTrust(role) {
    try {
      var od = window.FameOwnerDevice;
      if (!od) { ownerTrustedSession = false; return; }
      od.setOwnerSession(role === "owner");
      if (role === "owner") od.maybeEnroll();
      ownerTrustedSession = (role === "owner" && od.isTrustedDevice());
    } catch (e) { ownerTrustedSession = false; }
  }

  function sessionKeptExpired() {
    /* Appareil de confiance owner : jamais de deconnexion auto 1 h. */
    if (ownerDeviceTrusted()) return false;
    var last = readLastActivity();
    return last > 0 && (Date.now() - last) > SESSION_KEEP_MS;
  }
  function idleHoldFresh() { return idleAt > 0 && (Date.now() - idleAt) < 30000; }

  /* ---------- une seule connexion par compte (ce navigateur) ----------
     Verrou localStorage {email, app, tab, hb} + battement de cœur.
     La 2e connexion est REFUSÉE (on ne déconnecte pas la 1re). */
  function normEmail(e) { return String(e || "").trim().toLowerCase(); }
  function readLock() {
    try { var raw = window.localStorage.getItem(LOCK_KEY); return raw ? JSON.parse(raw) : null; }
    catch (e) { return null; }
  }
  function writeLock(l) { try { window.localStorage.setItem(LOCK_KEY, JSON.stringify(l)); } catch (e) {} }
  function otherTabHolds(email) {
    var l = readLock();
    return !!(l && l.app === APP && l.email === normEmail(email) && l.tab !== TAB_ID &&
      (Date.now() - (l.hb || 0)) < LOCK_STALE_MS);
  }
  function acquireLock(email) {
    email = normEmail(email);
    if (!email) return false;
    if (otherTabHolds(email)) return false;
    writeLock({ email: email, app: APP, tab: TAB_ID, hb: Date.now() });
    currentEmail = email;
    return true;
  }
  function releaseLock() {
    var l = readLock();
    if (l && l.tab === TAB_ID) { try { window.localStorage.removeItem(LOCK_KEY); } catch (e) {} }
  }
  function heartbeatLock() {
    if (locked || !currentEmail) return;
    var l = readLock();
    if (l && l.tab === TAB_ID && l.app === APP) { l.hb = Date.now(); writeLock(l); return; }
    // Verrou perdu ou effacé : on le reprend si personne d'autre ne l'a pris.
    if (!acquireLock(currentEmail)) yieldToOtherTab(currentEmail);
  }
  function yieldToOtherTab(email) {
    conflictEmail = normEmail(email);
    var pin = pinApi();
    if (pin && typeof pin.logout === "function") { try { pin.logout(); } catch (e) {} }
    lock("already-connected");
  }

  function injectStyle() {
    if ($("relay-access-gate-style")) return;
    var s = document.createElement("style");
    s.id = "relay-access-gate-style";
    s.textContent =
      "#relay-access-gate-overlay{position:fixed;inset:0;background:rgba(0,0,0,.88);z-index:9995;display:flex;align-items:flex-start;justify-content:center;padding:24px 16px;box-sizing:border-box;overflow-y:auto}" +
      "#relay-access-gate-overlay[hidden]{display:none!important}" +
      "#relay-access-gate-overlay .relay-gate-modal{background:#fff;color:#111;border:1px solid #0c6b5a;border-radius:16px;max-width:420px;width:100%;padding:20px;box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',sans-serif}" +
      "#relay-access-gate-overlay .relay-gate-modal h3{margin:0 0 8px;font-size:1.1rem}" +
      "#relay-access-gate-overlay .relay-gate-lede{color:#444;font-size:.92rem;margin:0 0 12px}" +
      "#relay-access-gate-overlay .relay-gate-status{color:#0c6b5a;font-size:.92rem;margin:0 0 12px;min-height:1.2em}" +
      "#relay-access-gate-overlay .relay-gate-status.error{color:#b3261e}" +
      "#relay-access-gate-overlay .fame-login-bigbtn{border-color:#0c6b5a}" +
      "#relay-access-gate-overlay .fame-login-bigbtn-primary{background:#0c6b5a;border-color:#0c6b5a;color:#fff}" +
      "#relay-access-gate-overlay #fame-pin{display:block!important;position:static!important;margin:0!important;max-width:none!important;width:100%!important}" +
      "#relay-access-gate-overlay #fame-pin-open-modal-btn{display:none!important}" +
      "body.relay-locked .wrap{pointer-events:none}" +
      "body.relay-locked #fame-login-modal-overlay,body.relay-locked #fame-pin-modal-overlay,body.relay-locked #fame-pin-modal-open{display:none!important}" +
      "body.relay-locked #relay-access-gate-overlay{pointer-events:auto}";
    document.head.appendChild(s);
  }

  function buildOverlay() {
    if (overlay) return overlay;
    injectStyle();
    overlay = document.createElement("div");
    overlay.id = "relay-access-gate-overlay";
    overlay.hidden = true;
    overlay.innerHTML =
      '<div class="relay-gate-modal" role="dialog" aria-modal="true" aria-labelledby="relay-gate-title">' +
      '<h3 id="relay-gate-title"></h3><p class="relay-gate-lede"></p>' +
      '<p class="relay-gate-status" id="relay-gate-status" role="status" aria-live="polite"></p>' +
      '<div id="relay-gate-pin-slot"></div>' +
      '<div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">' +
      '<button type="button" class="fame-login-bigbtn fame-login-bigbtn-primary" id="relay-gate-retry"></button>' +
      '<button type="button" class="fame-login-bigbtn" id="relay-gate-close"></button>' +
      "</div></div>";
    document.body.appendChild(overlay);
    overlay.querySelector("#relay-gate-retry").addEventListener("click", function () { verify(true); });
    overlay.querySelector("#relay-gate-close").addEventListener("click", function () {
      if (locked) { setStatus(t("closeBlocked"), true); setTimeout(function () { if (locked) openLogin(); }, 600); }
      else hideOverlay();
    });
    overlay.addEventListener("click", function (ev) { if (ev.target === overlay && locked) setStatus(t("closeBlocked"), true); });
    return overlay;
  }

  function setStatus(msg, isError) {
    var el = $("relay-gate-status");
    if (el) { el.textContent = msg || ""; el.className = "relay-gate-status" + (isError ? " error" : ""); }
  }
  function applyLabels(mode) {
    var o = buildOverlay();
    reconnectMode = (mode === "reconnect");
    conflictMode = (mode === "conflict");
    confirmMode = (mode === "confirm");
    if (reconnectMode) {
      o.querySelector("#relay-gate-title").textContent = t("reconnectTitle");
      o.querySelector(".relay-gate-lede").textContent = t("reconnectLede");
      o.querySelector("#relay-gate-retry").textContent = t("reconnect");
    } else if (confirmMode) {
      o.querySelector("#relay-gate-title").textContent = t("confirmTitle");
      o.querySelector(".relay-gate-lede").textContent = t("confirmLede");
      o.querySelector("#relay-gate-retry").textContent = t("reconnect");
    } else if (conflictMode) {
      o.querySelector("#relay-gate-title").textContent = t("conflictTitle");
      o.querySelector(".relay-gate-lede").textContent = t("conflictLede");
      o.querySelector("#relay-gate-retry").textContent = t("retry");
    } else {
      o.querySelector("#relay-gate-title").textContent = t("title");
      o.querySelector(".relay-gate-lede").textContent = t("lede");
      o.querySelector("#relay-gate-retry").textContent = t("retry");
    }
    o.querySelector("#relay-gate-close").textContent = t("close");
  }

  function mountPinSection() {
    pinSection = $("fame-pin");
    if (!pinSection) return;
    if (!pinPlaceholder) {
      pinPlaceholder = document.createComment("relay-gate: fame-pin placeholder");
      pinSection.parentNode.insertBefore(pinPlaceholder, pinSection);
    }
    var slot = $("relay-gate-pin-slot");
    if (slot && pinSection.parentNode !== slot) slot.appendChild(pinSection);
  }
  function unmountPinSection() {
    if (pinSection && pinPlaceholder && pinPlaceholder.parentNode) pinPlaceholder.parentNode.insertBefore(pinSection, pinPlaceholder);
  }

  function openLogin() {
    buildOverlay(); applyLabels(confirmMode ? "confirm" : reconnectMode ? "reconnect" : conflictMode ? "conflict" : "login"); mountPinSection();
    overlay.hidden = false;
    var email = $("fame-pin-email") || $("fame-pin-email-new");
    if (email) setTimeout(function () { try { email.focus(); } catch (e) {} }, 100);
  }
  function hideOverlay() { if (overlay) overlay.hidden = true; }

  /* Verrouille TOUTE l'application : chaque contrôle hors boîte est
     désactivé (restauré au déverrouillage) ; les clics et envois hors
     boîte sont interceptés en phase de capture (voir start). */
  function setControlsDisabled(disabled) {
    var els = document.querySelectorAll("input,textarea,select,button");
    for (var i = 0; i < els.length; i++) {
      var el = els[i];
      if (overlay && overlay.contains(el)) continue;
      if (disabled) { if (!el.disabled) { el.dataset.relayGateDisabled = "1"; el.disabled = true; } }
      else if (el.dataset.relayGateDisabled === "1") { delete el.dataset.relayGateDisabled; el.disabled = false; }
    }
  }

  function lock(reason) {
    locked = true;
    document.body.classList.add("relay-locked");
    setControlsDisabled(true);
    buildOverlay();
    if (reason === "session-expired") {
      applyLabels("reconnect"); mountPinSection();
      setStatus(t("sessionExpired"), true);
    } else if (reason === "idle-expired") {
      applyLabels("reconnect"); mountPinSection();
      setStatus(t("idleExpired"), true);
    } else if (reason === "confirm") {
      applyLabels("confirm"); mountPinSection();
      setStatus(t("confirmStatus"), false);
    } else if (reason === "already-connected") {
      applyLabels("conflict"); mountPinSection();
      setStatus(t("alreadyConnected"), true);
    } else {
      applyLabels("login"); mountPinSection();
      setStatus(t(reason === "session-invalid" ? "sessionInvalid" : reason === "server-down" ? "serverDown" : "notLoggedIn"), true);
    }
    overlay.hidden = false;
  }
  function unlock() {
    locked = false;
    document.body.classList.remove("relay-locked");
    setControlsDisabled(false);
    hideOverlay();
    unmountPinSection();
    markHadSession();
    touchActivity(true);
  }

  function lockForLoggedOut() {
    if (conflictEmail && otherTabHolds(conflictEmail)) { lock("already-connected"); return; }
    if (idleHoldFresh()) { lock("idle-expired"); return; }
    lock(hadSession() ? "session-expired" : "not-logged-in");
  }

  function verify(openIfLocked) {
    var pin = pinApi();
    if (!pin || !pin.isLoggedIn) return Promise.resolve("pending");
    if (!pin.isLoggedIn()) { lockForLoggedOut(); return Promise.resolve("need-login"); }
    var email = (pin.getEmail && pin.getEmail()) || "";
    var headers = (pin.authHeaders && pin.authHeaders()) || {};
    return fetch(SERVER + "/api/pin/status?email=" + encodeURIComponent(email), { headers: headers })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .then(function (res) {
        verifiedOnce = true;
        if (res.ok && res.data && typeof res.data.role === "string") {
          refreshOwnerTrust(res.data.role);
          // Une seule connexion par compte : la 2e est REFUSÉE (sauf appareil de confiance owner).
          if (!ownerTrustedSession && !acquireLock(email)) {
            conflictEmail = normEmail(email);
            var p2 = pinApi();
            if (p2 && typeof p2.logout === "function") { try { p2.logout(); } catch (e) {} }
            lock("already-connected");
            return "already-connected";
          }
          currentEmail = normEmail(email);
          unlock();
          return "open";
        }
        if (res.status === 401 || res.status === 404) {
          if (conflictEmail && otherTabHolds(conflictEmail)) { lock("already-connected"); return "already-connected"; }
          lock(hadSession() ? "session-expired" : "session-invalid");
          return "session-invalid";
        }
        lock("server-down"); return "server-down";
      })
      .catch(function () { verifiedOnce = true; lock("server-down"); return "server-down"; });
  }

  /* Déconnexion AUTOMATIQUE après 1 h sans utilisation : on déconnecte
     vraiment (jetons effacés), on libère le verrou une-seule-connexion,
     et la boîte de RECONNEXION MANUELLE réapparaît. Aucune reconnexion
     automatique silencieuse n'est tentée ensuite. */
  function autoLogout() {
    idleAt = Date.now();
    releaseLock();
    var pin = pinApi();
    if (pin && typeof pin.logout === "function") { try { pin.logout(); } catch (e) {} }
    lock("idle-expired");
  }

  /* Ouverture : reprise dans l'heure sans clic, boite de reconnexion
     MANUELLE sinon (session connue mais plus active / delai d'1 h depasse),
     boite de connexion automatique pour un visiteur jamais connecte.
     En mode reconnexion, AUCUNE verification automatique n'est tentee :
     seul le clic sur « Se reconnecter » / « Revérifier » relance la verification. */
  function resumeOrReconnect() {
    var pin = pinApi();
    if (!pin || !pin.isLoggedIn) return;
    if (pin.isLoggedIn()) {
      currentEmail = (pin.getEmail && pin.getEmail()) || "";
      if (sessionKeptExpired()) { autoLogout(); return; }
      // Boîte MANUELLE : aucune vérification / déverrouillage automatique —
      // l'utilisateur clique sur « Se reconnecter ».
      lock("confirm");
    } else if (hadSession()) {
      lock("session-expired");
    } else {
      verify(true);
    }
  }

  function onClickCapture(ev) {
    if (!locked) return;
    if (overlay && overlay.contains(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
    setStatus(t("closeBlocked"), true);
    openLogin();
  }
  function onSubmitCapture(ev) {
    if (!locked) return;
    if (overlay && overlay.contains(ev.target)) return;
    ev.preventDefault();
    ev.stopPropagation();
    openLogin();
  }

  function start() {
    // Aucun état « Passer » ne survit : le drapeau de skip FamePin est effacé.
    try { window.sessionStorage.removeItem(SKIP_KEY); } catch (e) {}
    buildOverlay(); applyLabels("login");
    document.addEventListener("click", onClickCapture, true);
    document.addEventListener("submit", onSubmitCapture, true);
    var tries = 0;
    var timer = setInterval(function () {
      tries++;
      if (pinApi() && pinApi().isLoggedIn) {
        clearInterval(timer);
        resumeOrReconnect();
      } else if (tries > 40) { clearInterval(timer); lock("server-down"); }
    }, 500);
    document.addEventListener("fame-pin:login", function () { setTimeout(function () { verify(true); }, 300); });
    document.addEventListener("fame-pin:logout", function () {
      // Déconnexion manuelle : on repart de zéro. Déconnexion auto 1 h :
      // on garde le marqueur « avait une session » pour afficher la boîte
      // de reconnexion manuelle (idleAt frais).
      if (!idleHoldFresh()) clearSessionMarkers();
      releaseLock();
      currentEmail = "";
      setTimeout(function () { verify(true); }, 400);
    });
    document.addEventListener("visibilitychange", function () {
      if (document.hidden || !verifiedOnce) return;
      if (locked && (reconnectMode || conflictMode || confirmMode)) return; // boîte manuelle : on attend le clic
      if (!locked && sessionKeptExpired()) { autoLogout(); return; }
      verify(false);
    });
    setInterval(function () {
      if (!verifiedOnce) return;
      if (locked && (reconnectMode || conflictMode || confirmMode)) return; // boîte manuelle : on attend le clic
      if (!locked && sessionKeptExpired()) { autoLogout(); return; }
      verify(false);
    }, 60000);
    // Battement de cœur du verrou une-seule-connexion + reprise si cédé.
    setInterval(heartbeatLock, LOCK_HEARTBEAT_MS);
    // Les contrôles créés après le verrouillage (listes rendues en JS…)
    // sont désactivés eux aussi tant que le verrou est actif.
    setInterval(function () { if (locked) setControlsDisabled(true); }, 2000);
    document.addEventListener("pointerdown", function () { touchActivity(false); });
    document.addEventListener("keydown", function () { touchActivity(false); });
    document.addEventListener("submit", function () { touchActivity(true); });
    window.addEventListener("pagehide", releaseLock);
    window.addEventListener("beforeunload", releaseLock);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
