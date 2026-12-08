/* fame-privacy-lockdown.js — Relay v1.0.0 (2026-12-08)
 *
 * VERROUILLAGE VIE PRIVÉE + CHIFFREMENT DE BOUT EN BOUT — ordre de Steve.
 *
 * RÈGLE DE PORTÉE (appliquée ici, côté client, et exigée côté serveur) :
 * - BLOQUÉ : courriel, mot de passe / PIN, téléphone / appareil,
 *   localisation, date de naissance, contenu des messages / données
 *   d'autrui, informations de paiement, export de données personnelles
 *   d'autrui. AUCUN accès administrateur ni créateur aux données
 *   personnelles d'autrui — même le compte créateur de Steve. Le rôle
 *   « owner » ne contourne rien.
 * - RESTE VISIBLE : nom public / identifiant public et contenu que
 *   l'utilisateur a lui-même rendu public, le cas échéant.
 * - RESTE POSSIBLE : chacun voit et modifie SES propres informations
 *   personnelles ; statistiques agrégées anonymes sans identification.
 *
 * CHIFFREMENT (toutes les données compilées des utilisateurs — profils,
 * messages, statistiques, historiques) :
 * - Bout en bout : AES-256-GCM + échange de clés ECDH P-384. Les clés
 *   privées ne quittent jamais l'appareil : générées et gardées
 *   non-extractibles (IndexedDB, clé « identity-ecdh-p384 »), jamais
 *   envoyées au serveur, jamais en clair.
 * - Au repos : les données compilées stockées localement sont chiffrées
 *   AES-256-GCM avec une clé d'appareil non-extractible
 *   (« local-data-key-vN ») ; rien en clair dans localStorage /
 *   sessionStorage. Rotation de clé : re-chiffrement des données,
 *   ancienne clé détruite.
 * - En transit : aucun envoi de données compilées en clair. postEncrypted
 *   refuse d'envoyer sans la clé publique du serveur (ou du pair) :
 *   échec fermé (fail-closed), tentative journalisée.
 *
 * CE QUE LE CLIENT SEUL NE PEUT PAS GARANTIR (limites honnêtes) :
 * - Le serveur doit appliquer les mêmes refus (spec serveur :
 *   docs/SPEC-serveur-vie-privee.md, section Relay — travail Kit1).
 *   Un serveur qui renverrait les données d'autrui en clair contournerait
 *   ce module : la protection réelle exige l'application serveur.
 * - Les métadonnées (qui parle à qui, quand, volume) ne sont pas cachées
 *   par le chiffrement de bout en bout ; seul le contenu est chiffré.
 * - L'authenticité des clés publiques des pairs / du serveur dépend
 *   d'un annuaire de clés vérifié côté serveur (sinon attaque
 *   homme-du-milieu possible). Le module vérifie l'empreinte affichée,
 *   il ne peut pas certifier l'annuaire seul.
 * - WebCrypto exige un contexte sécurisé (HTTPS) ; sans subtle crypto,
 *   toute écriture / tout envoi de données compilées est REFUSÉ.
 * - Clé d'appareil perdue (appareil effacé, IndexedDB purgé) = données
 *   locales chiffrées irrécupérables. Aucune copie de secours des clés
 *   privées n'existe — par conception.
 * - Une clé non-extractible reste utilisable par tout script de la même
 *   origine : une faille XSS sur l'origine contournerait le chiffrement.
 *   La CSP de la page limite ce risque, elle ne l'élimine pas.
 *
 * Journalisation : les tentatives refusées sont journalisées EN LOCAL
 * (horodatage + action, SANS contenu privé) et jamais envoyées.
 * Révocation : revoke() efface les copies locales de données personnelles
 * d'autrui ; la déconnexion (fame-pin:logout) révoque automatiquement.
 */
(function () {
  "use strict";

  var VERSION = "1.0.0";
  var APP = "relay";

  /* ------------------------------------------------------------------ */
  /* Portée : champs privés vs publics                                   */
  /* ------------------------------------------------------------------ */

  var PRIVATE_FIELDS = [
    "email", "password", "pin", "phone", "device", "location",
    "birthdate", "messages", "messageContent", "payment", "contacts",
    "history", "profile", "stats"
  ];
  var PUBLIC_FIELDS = ["displayName", "username", "publicContent"];

  /* Préfixes des copies locales de données personnelles D'AUTRUI.
     Les copies propres à l'utilisateur utilisent le préfixe
     « relay-own- » (jamais effacées par revoke) ; les copies chiffrées
     propres utilisent « relay-own-enc- ». */
  var OTHER_DATA_PREFIXES = [
    "relay-contact-", "relay-message-", "relay-profile-",
    "relay-history-", "relay-stats-", "relay-cache-",
    "fame-contact-", "fame-message-", "fame-profile-"
  ];
  var OWN_PREFIX = "relay-own-";
  var OWN_ENC_PREFIX = "relay-own-enc-";

  var DENIED_LOG_KEY = "fame-privacy-denied-log-v1";
  var DENIED_LOG_MAX = 200;

  /* ------------------------------------------------------------------ */
  /* Petits utilitaires (sans dépendance DOM)                            */
  /* ------------------------------------------------------------------ */

  function normId(id) {
    return String(id == null ? "" : id).trim().toLowerCase();
  }

  function isPrivateField(field) {
    return PRIVATE_FIELDS.indexOf(String(field)) !== -1;
  }

  function isPublicField(field) {
    return PUBLIC_FIELDS.indexOf(String(field)) !== -1;
  }

  function b64encode(bytes) {
    var bin = "";
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    if (typeof btoa === "function") return btoa(bin);
    if (typeof Buffer !== "undefined") return Buffer.from(bin, "binary").toString("base64");
    throw new Error("FamePrivacy: pas d'encodeur base64");
  }

  function b64decode(b64) {
    var bin;
    if (typeof atob === "function") bin = atob(b64);
    else if (typeof Buffer !== "undefined") bin = Buffer.from(b64, "base64").toString("binary");
    else throw new Error("FamePrivacy: pas de décodeur base64");
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function utf8encode(str) {
    if (typeof TextEncoder !== "undefined") return new TextEncoder().encode(str);
    if (typeof Buffer !== "undefined") return new Uint8Array(Buffer.from(str, "utf8"));
    throw new Error("FamePrivacy: pas d'encodeur UTF-8");
  }

  function utf8decode(bytes) {
    if (typeof TextDecoder !== "undefined") return new TextDecoder().decode(bytes);
    if (typeof Buffer !== "undefined") return Buffer.from(bytes).toString("utf8");
    throw new Error("FamePrivacy: pas de décodeur UTF-8");
  }

  function randomBytes(n) {
    var out = new Uint8Array(n);
    var c = (typeof window !== "undefined" && window.crypto) ||
      (typeof globalThis !== "undefined" && globalThis.crypto) || null;
    if (c && c.getRandomValues) { c.getRandomValues(out); return out; }
    if (typeof require === "function") {
      try { var rb = require("node:crypto").randomBytes(n); out.set(rb); return out; } catch (e) { /* suite */ }
    }
    throw new Error("FamePrivacy: pas de source aléatoire sûre");
  }

  /* ------------------------------------------------------------------ */
  /* Identité : le compte connecté seulement                             */
  /* ------------------------------------------------------------------ */

  function getOwnId() {
    try {
      if (typeof window !== "undefined" && window.FamePin && FamePin.getEmail) {
        var e = FamePin.getEmail();
        if (e) return normId(e);
      }
    } catch (err) { /* suite : repli sessionStorage */ }
    try {
      if (typeof sessionStorage !== "undefined") {
        var s = sessionStorage.getItem("fame-pin-login-email") || "";
        if (s) return normId(s);
      }
    } catch (err) { /* non connecté */ }
    return "";
  }

  function isOwn(ownerId) {
    var own = getOwnId();
    return !!own && !!ownerId && normId(ownerId) === own;
  }

  /* Accès : un champ privé n'est lisible que par son propriétaire.
     Le rôle (owner / créateur / admin) ne change rien : aucun contournement.
     Un champ public reste visible. Un propriétaire inconnu = refus. */
  function canAccess(ownerId, field) {
    if (isPublicField(field)) return true;
    if (!ownerId) return false;
    if (!isPrivateField(field)) return isOwn(ownerId);
    return isOwn(ownerId);
  }

  /* ------------------------------------------------------------------ */
  /* Masquage                                                            */
  /* ------------------------------------------------------------------ */

  function maskEmail(email) {
    var s = String(email == null ? "" : email);
    var at = s.indexOf("@");
    if (at <= 0) return s ? s.charAt(0) + "***" : "";
    return s.charAt(0) + "***@" + s.slice(at + 1);
  }

  function maskPhone(phone) {
    var s = String(phone == null ? "" : phone).replace(/\D/g, "");
    if (!s) return "";
    return "*** *** **" + s.slice(-2);
  }

  function maskValue(value, field) {
    var s = String(value == null ? "" : value);
    if (!s) return "";
    if (field === "email") return maskEmail(s);
    if (field === "phone" || field === "device") return maskPhone(s);
    if (field === "password" || field === "pin" || field === "payment") return "••••••••";
    if (field === "messages" || field === "messageContent") return "[contenu privé masqué]";
    return s.charAt(0) + "***";
  }

  /* Copie d'un enregistrement avec les champs privés d'autrui masqués.
     Les champs publics et les champs propres restent intacts. */
  function maskRecord(record, ownerId) {
    if (!record || typeof record !== "object") return record;
    if (isOwn(ownerId)) return record;
    var out = {};
    var keys = Object.keys(record);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (isPrivateField(k)) out[k] = maskValue(record[k], k);
      else out[k] = record[k];
    }
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* Journal local des tentatives refusées (sans contenu privé)          */
  /* ------------------------------------------------------------------ */

  function readDeniedLog() {
    try {
      if (typeof localStorage === "undefined") return [];
      var raw = localStorage.getItem(DENIED_LOG_KEY);
      if (!raw) return [];
      var arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }

  function logDenied(action, targetKind) {
    var entry = {
      ts: new Date().toISOString(),
      app: APP,
      action: String(action),
      target: targetKind || "other" /* "other" | "creator" | "unknown" — jamais de contenu */
    };
    try {
      if (typeof localStorage === "undefined") return entry;
      var log = readDeniedLog();
      log.push(entry);
      if (log.length > DENIED_LOG_MAX) log = log.slice(log.length - DENIED_LOG_MAX);
      localStorage.setItem(DENIED_LOG_KEY, JSON.stringify(log));
    } catch (e) { /* journal indisponible : le refus a quand même lieu */ }
    return entry;
  }

  function getDeniedLog() { return readDeniedLog(); }

  function clearDeniedLog() {
    try { if (typeof localStorage !== "undefined") localStorage.removeItem(DENIED_LOG_KEY); } catch (e) {}
  }

  /* ------------------------------------------------------------------ */
  /* Garde d'export : refus d'exporter les données personnelles d'autrui */
  /* ------------------------------------------------------------------ */

  function guardExport(ownerId, kind) {
    var field = kind || "messages";
    if (canAccess(ownerId, field)) return true;
    var target = isOwn(ownerId) ? "other" : (ownerId ? "other" : "unknown");
    logDenied("export:" + field, target);
    throw new Error("FamePrivacy: export refusé — données personnelles d'autrui (" + field + ")");
  }

  /* Export des SES propres données : chiffré avant toute sortie.
     Refusé si le chiffrement est indisponible (rien en clair). */
  function exportOwn(data) {
    var own = getOwnId();
    if (!own) {
      logDenied("export:own", "unknown");
      return Promise.reject(new Error("FamePrivacy: export refusé — aucun compte connecté"));
    }
    return FamePrivacyCrypto.sealCompiledData(data).then(function (envelope) {
      return JSON.stringify(envelope);
    });
  }

  /* ------------------------------------------------------------------ */
  /* Balayage du DOM : aucun affichage de données personnelles d'autrui  */
  /* ------------------------------------------------------------------ */

  /* Conventions DOM (pour les futurs rendus de Relay) :
     - [data-owner="courriel…"] : propriétaire de la donnée affichée.
     - [data-fame-private="email|phone|messages|…"] : champ privé.
     - data-fame-private="strict" : contenu effacé, pas seulement masqué.
     Sans data-owner, le contenu privé est traité comme celui d'autrui
     (refus par défaut). Les champs propres restent affichés tels quels. */
  var MASKED_PLACEHOLDER = "[contenu privé masqué]";

  function sweepElement(el) {
    if (!el || !el.getAttribute) return;
    var owner = el.getAttribute("data-owner");
    var field = el.getAttribute("data-fame-private");
    if (!field && owner == null) return;
    field = field || "messages";
    if (canAccess(owner, field)) return; /* propre ou public : on laisse */
    logDenied("display:" + field, owner ? "other" : "unknown");
    if (field === "strict" || field === "messages" || field === "messageContent") {
      el.textContent = MASKED_PLACEHOLDER;
    } else if (el.textContent) {
      el.textContent = maskValue(el.textContent, field);
    }
    el.setAttribute("data-fame-privacy-masked", "1");
    if (el.setAttribute) el.setAttribute("aria-label", MASKED_PLACEHOLDER);
  }

  function sweep(root) {
    try {
      var doc = root || (typeof document !== "undefined" ? document : null);
      if (!doc || !doc.querySelectorAll) return 0;
      var els = doc.querySelectorAll("[data-owner], [data-fame-private]");
      var n = 0;
      for (var i = 0; i < els.length; i++) { sweepElement(els[i]); n++; }
      return n;
    } catch (e) { return 0; }
  }

  var observer = null;
  var sweepScheduled = false;

  function scheduleSweep() {
    if (sweepScheduled) return;
    sweepScheduled = true;
    var run = function () { sweepScheduled = false; sweep(); };
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(run);
    else setTimeout(run, 0);
  }

  function startObserver() {
    try {
      if (typeof document === "undefined" || !document.body) return;
      if (typeof MutationObserver === "undefined") return;
      if (observer) return;
      observer = new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          if (mutations[i].addedNodes && mutations[i].addedNodes.length) { scheduleSweep(); return; }
        }
      });
      observer.observe(document.body, { childList: true, subtree: true });
    } catch (e) { /* sans observateur : sweep() reste appelable manuellement */ }
  }

  /* ------------------------------------------------------------------ */
  /* Révocation : efface les copies locales de données d'autrui          */
  /* ------------------------------------------------------------------ */

  function storageKeys(storage) {
    var keys = [];
    try {
      if (!storage) return keys;
      if (typeof storage.length === "number" && storage.key) {
        for (var i = 0; i < storage.length; i++) {
          var k = storage.key(i);
          if (k) keys.push(k);
        }
      } else if (storage._keys) { keys = storage._keys(); }
    } catch (e) { /* lecture impossible : rien effacé ici */ }
    return keys;
  }

  function isOtherDataKey(key) {
    if (!key) return false;
    if (key.indexOf(OWN_PREFIX) === 0) return false; /* données propres : gardées */
    if (key === DENIED_LOG_KEY) return false; /* journal des refus : gardé */
    for (var i = 0; i < OTHER_DATA_PREFIXES.length; i++) {
      if (key.indexOf(OTHER_DATA_PREFIXES[i]) === 0) return true;
    }
    return false;
  }

  function revoke() {
    var removed = 0;
    var stores = [];
    try { if (typeof localStorage !== "undefined") stores.push(localStorage); } catch (e) {}
    try { if (typeof sessionStorage !== "undefined") stores.push(sessionStorage); } catch (e) {}
    for (var s = 0; s < stores.length; s++) {
      var keys = storageKeys(stores[s]);
      for (var i = 0; i < keys.length; i++) {
        if (isOtherDataKey(keys[i])) {
          try { stores[s].removeItem(keys[i]); removed++; } catch (e) {}
        }
      }
    }
    try {
      if (typeof document !== "undefined" && document.dispatchEvent) {
        document.dispatchEvent(new CustomEvent("fame-privacy:revoked", { detail: { removed: removed } }));
      }
    } catch (e) {}
    return removed;
  }

  /* ------------------------------------------------------------------ */
  /* Chiffrement de bout en bout — FamePrivacyCrypto                     */
  /* ------------------------------------------------------------------ */

  var IDB_NAME = "fame-privacy-keys-v1";
  var IDB_STORE = "keys";
  var IDENTITY_KEY_ID = "identity-ecdh-p384";
  var LOCAL_KEY_PREFIX = "local-data-key-v";
  var KEY_INFO = "fame-privacy-e2ee-v1";

  var memoryKeys = {}; /* repli si IndexedDB indisponible (session seulement) */
  var memoryOnlyKeys = false;

  function subtleCrypto() {
    var c = null;
    if (typeof window !== "undefined" && window.crypto) c = window.crypto;
    else if (typeof globalThis !== "undefined" && globalThis.crypto) c = globalThis.crypto;
    else if (typeof crypto !== "undefined") c = crypto;
    if (!c || !c.subtle) return null;
    return c.subtle;
  }

  function cryptoAvailable() {
    if (typeof window !== "undefined" && window.isSecureContext === false) return false;
    return !!subtleCrypto();
  }

  function idb() {
    if (typeof indexedDB !== "undefined") return indexedDB;
    if (typeof window !== "undefined" && window.indexedDB) return window.indexedDB;
    return null;
  }

  /* IndexedDB minimal (promesses) : clés non-extractibles persistées. */
  function idbOpen() {
    return new Promise(function (resolve, reject) {
      var factory = idb();
      if (!factory) { reject(new Error("FamePrivacyCrypto: IndexedDB indisponible")); return; }
      var req;
      try { req = factory.open(IDB_NAME, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        try {
          var db = req.result;
          if (db.objectStoreNames && !db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
        } catch (e) { /* magasin déjà là */ }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error("FamePrivacyCrypto: ouverture IndexedDB refusée")); };
    });
  }

  function idbPut(keyId, value) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx, store, req;
        try {
          tx = db.transaction(IDB_STORE, "readwrite");
          store = tx.objectStore(IDB_STORE);
          req = store.put(value, keyId);
        } catch (e) { reject(e); return; }
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error || new Error("FamePrivacyCrypto: écriture clé refusée")); };
      });
    });
  }

  function idbGet(keyId) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx, store, req;
        try {
          tx = db.transaction(IDB_STORE, "readonly");
          store = tx.objectStore(IDB_STORE);
          req = store.get(keyId);
        } catch (e) { reject(e); return; }
        req.onsuccess = function () { resolve(req.result === undefined ? null : req.result); };
        req.onerror = function () { reject(req.error || new Error("FamePrivacyCrypto: lecture clé refusée")); };
      });
    });
  }

  function idbDelete(keyId) {
    return idbOpen().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx, store, req;
        try {
          tx = db.transaction(IDB_STORE, "readwrite");
          store = tx.objectStore(IDB_STORE);
          req = store.delete(keyId);
        } catch (e) { reject(e); return; }
        req.onsuccess = function () { resolve(true); };
        req.onerror = function () { reject(req.error || new Error("FamePrivacyCrypto: suppression clé refusée")); };
      });
    });
  }

  function requireSubtle() {
    var s = subtleCrypto();
    if (!s) throw new Error("FamePrivacyCrypto: WebCrypto indisponible (contexte non sécurisé ?) — écriture / envoi refusé");
    return s;
  }

  function localKeyVersion() {
    try {
      if (typeof localStorage !== "undefined") {
        var v = Number(localStorage.getItem("fame-privacy-local-key-version") || 1);
        return v >= 1 ? v : 1;
      }
    } catch (e) {}
    return 1;
  }

  function setLocalKeyVersion(v) {
    try { if (typeof localStorage !== "undefined") localStorage.setItem("fame-privacy-local-key-version", String(v)); } catch (e) {}
  }

  /* Paire d'identité ECDH P-384 : privée NON extractible, jamais envoyée.
     Stockée en IndexedDB ; repli mémoire de session si IndexedDB absent. */
  function getOrCreateIdentityKeypair() {
    var subtle = requireSubtle();
    return idbGet(IDENTITY_KEY_ID).then(function (stored) {
      if (stored && stored.privateKey && stored.publicKey) {
        return { privateKey: stored.privateKey, publicKey: stored.publicKey, stored: "indexeddb" };
      }
      return subtle.generateKey(
        { name: "ECDH", namedCurve: "P-384" },
        false, /* privée NON extractible */
        ["deriveKey", "deriveBits"]
      ).then(function (kp) {
        return idbPut(IDENTITY_KEY_ID, { privateKey: kp.privateKey, publicKey: kp.publicKey }).then(function () {
          return { privateKey: kp.privateKey, publicKey: kp.publicKey, stored: "indexeddb" };
        }).catch(function () {
          memoryKeys[IDENTITY_KEY_ID] = kp;
          memoryOnlyKeys = true;
          return { privateKey: kp.privateKey, publicKey: kp.publicKey, stored: "memory-only" };
        });
      });
    }).catch(function () {
      if (memoryKeys[IDENTITY_KEY_ID]) {
        var kp = memoryKeys[IDENTITY_KEY_ID];
        return { privateKey: kp.privateKey, publicKey: kp.publicKey, stored: "memory-only" };
      }
      return subtle.generateKey({ name: "ECDH", namedCurve: "P-384" }, false, ["deriveKey", "deriveBits"])
        .then(function (kp2) {
          memoryKeys[IDENTITY_KEY_ID] = kp2;
          memoryOnlyKeys = true;
          return { privateKey: kp2.privateKey, publicKey: kp2.publicKey, stored: "memory-only" };
        });
    });
  }

  function getIdentityPublicKey() {
    var subtle = requireSubtle();
    return getOrCreateIdentityKeypair().then(function (kp) {
      return subtle.exportKey("jwk", kp.publicKey);
    });
  }

  /* Empreinte d'une clé publique (SHA-256 de sa JWK canonique) :
     à comparer à voix haute / par un second canal avant d'accepter
     une clé de pair. */
  function publicKeyFingerprint(publicJwk) {
    var subtle = requireSubtle();
    var canon = JSON.stringify(publicJwk);
    return subtle.digest("SHA-256", utf8encode(canon)).then(function (hash) {
      var bytes = new Uint8Array(hash);
      var hex = "";
      for (var i = 0; i < bytes.length; i++) hex += ("0" + bytes[i].toString(16)).slice(-2);
      return hex;
    });
  }

  function importPeerPublicKey(publicJwk) {
    var subtle = requireSubtle();
    return subtle.importKey("jwk", publicJwk, { name: "ECDH", namedCurve: "P-384" }, true, []);
  }

  /* Clé de session AES-256-GCM dérivée d'un secret partagé ECDH :
     HKDF-SHA-384, info fixe, sel aléatoire (inclus dans l'enveloppe). */
  function deriveSessionKey(privateKey, peerPublicKey, salt) {
    var subtle = requireSubtle();
    return subtle.deriveBits(
      { name: "ECDH", public: peerPublicKey },
      privateKey,
      384
    ).then(function (sharedBits) {
      return subtle.importKey("raw", sharedBits, { name: "HKDF" }, false, ["deriveKey"]);
    }).then(function (hkdfKey) {
      return subtle.deriveKey(
        { name: "HKDF", hash: "SHA-384", salt: salt, info: utf8encode(KEY_INFO) },
        hkdfKey,
        { name: "AES-GCM", length: 256 },
        false, /* clé de session non extractible */
        ["encrypt", "decrypt"]
      );
    });
  }

  function aesEncrypt(key, plaintext) {
    var subtle = requireSubtle();
    var iv = randomBytes(12);
    return subtle.encrypt(
      { name: "AES-GCM", iv: iv },
      key,
      utf8encode(plaintext)
    ).then(function (ct) {
      return { iv: b64encode(iv), ct: b64encode(new Uint8Array(ct)) };
    });
  }

  function aesDecrypt(key, ivB64, ctB64) {
    var subtle = requireSubtle();
    return subtle.decrypt(
      { name: "AES-GCM", iv: b64decode(ivB64) },
      key,
      b64decode(ctB64)
    ).then(function (pt) { return utf8decode(new Uint8Array(pt)); });
  }

  /* Chiffrement de bout en bout vers un pair : clé éphémère ECDH P-384,
     enveloppe auto-suffisante (clé publique éphémère incluse). */
  function encryptForPeer(peerPublicJwk, plaintext) {
    var subtle = requireSubtle();
    var eph;
    return subtle.generateKey({ name: "ECDH", namedCurve: "P-384" }, false, ["deriveKey", "deriveBits"])
      .then(function (kp) { eph = kp; return importPeerPublicKey(peerPublicJwk); })
      .then(function (peerKey) {
        var salt = randomBytes(16);
        return deriveSessionKey(eph.privateKey, peerKey, salt).then(function (sessionKey) {
          return aesEncrypt(sessionKey, plaintext).then(function (enc) {
            return subtle.exportKey("jwk", eph.publicKey).then(function (ephPub) {
              return {
                v: 1, alg: "AES-256-GCM", kex: "ECDH-P-384+HKDF-SHA-384",
                ephPub: ephPub, salt: b64encode(salt),
                iv: enc.iv, ct: enc.ct
              };
            });
          });
        });
      });
  }

  function decryptFromPeer(envelope) {
    if (!envelope || envelope.alg !== "AES-256-GCM" || !envelope.ephPub || !envelope.salt || !envelope.iv || !envelope.ct) {
      return Promise.reject(new Error("FamePrivacyCrypto: enveloppe invalide"));
    }
    return getOrCreateIdentityKeypair().then(function (kp) {
      return importPeerPublicKey(envelope.ephPub).then(function (ephPub) {
        return deriveSessionKey(kp.privateKey, ephPub, b64decode(envelope.salt)).then(function (sessionKey) {
          return aesDecrypt(sessionKey, envelope.iv, envelope.ct);
        });
      });
    });
  }

  /* Clé d'appareil (données au repos) : AES-256-GCM, non extractible,
     persistée en IndexedDB, versionnée pour la rotation. */
  function getOrCreateLocalKey() {
    var subtle = requireSubtle();
    var keyId = LOCAL_KEY_PREFIX + localKeyVersion();
    return idbGet(keyId).then(function (stored) {
      if (stored) return { key: stored, version: localKeyVersion(), stored: "indexeddb" };
      return subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
        .then(function (k) {
          return idbPut(keyId, k).then(function () {
            return { key: k, version: localKeyVersion(), stored: "indexeddb" };
          }).catch(function () {
            memoryKeys[keyId] = k;
            memoryOnlyKeys = true;
            return { key: k, version: localKeyVersion(), stored: "memory-only" };
          });
        });
    }).catch(function () {
      var mem = memoryKeys[keyId];
      if (mem) return { key: mem, version: localKeyVersion(), stored: "memory-only" };
      return subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
        .then(function (k2) {
          memoryKeys[keyId] = k2;
          memoryOnlyKeys = true;
          return { key: k2, version: localKeyVersion(), stored: "memory-only" };
        });
    });
  }

  /* Scelle des données compilées (profils, messages, statistiques,
     historiques) : JSON -> AES-256-GCM (clé d'appareil). */
  function sealCompiledData(data) {
    return getOrCreateLocalKey().then(function (lk) {
      return aesEncrypt(lk.key, JSON.stringify(data)).then(function (enc) {
        return { v: 1, alg: "AES-256-GCM", scope: "local", keyVersion: lk.version, iv: enc.iv, ct: enc.ct };
      });
    });
  }

  function unsealCompiledData(envelope) {
    if (!envelope || envelope.alg !== "AES-256-GCM" || envelope.scope !== "local" || !envelope.iv || !envelope.ct) {
      return Promise.reject(new Error("FamePrivacyCrypto: enveloppe locale invalide"));
    }
    var keyId = LOCAL_KEY_PREFIX + (envelope.keyVersion || 1);
    var load = idbGet(keyId).catch(function () { return memoryKeys[keyId] || null; });
    return load.then(function (key) {
      if (!key && memoryKeys[keyId]) key = memoryKeys[keyId];
      if (!key) return Promise.reject(new Error("FamePrivacyCrypto: clé d'appareil v" + (envelope.keyVersion || 1) + " introuvable — données irrécupérables (clé perdue)"));
      return aesDecrypt(key, envelope.iv, envelope.ct).then(function (pt) { return JSON.parse(pt); });
    });
  }

  /* Écriture locale chiffrée : RIEN en clair dans localStorage. */
  function storeLocalEncrypted(storageKey, data) {
    return sealCompiledData(data).then(function (envelope) {
      try {
        if (typeof localStorage === "undefined") throw new Error("FamePrivacyCrypto: localStorage indisponible");
        localStorage.setItem(storageKey, JSON.stringify(envelope));
      } catch (e) { throw new Error("FamePrivacyCrypto: écriture locale refusée — " + (e && e.message ? e.message : e)); }
      return true;
    });
  }

  function readLocalEncrypted(storageKey) {
    var raw = null;
    try { if (typeof localStorage !== "undefined") raw = localStorage.getItem(storageKey); } catch (e) {}
    if (!raw) return Promise.resolve(null);
    var envelope;
    try { envelope = JSON.parse(raw); } catch (e) {
      return Promise.reject(new Error("FamePrivacyCrypto: copie locale illisible (pas une enveloppe chiffrée) — refusée"));
    }
    return unsealCompiledData(envelope);
  }

  /* Rotation de la clé d'appareil : nouvelle clé, re-chiffrement de
     toutes les copies propres chiffrées, ancienne clé détruite. */
  function rotateLocalKey() {
    var subtle = requireSubtle();
    var oldVersion = localKeyVersion();
    var newVersion = oldVersion + 1;
    var newKeyId = LOCAL_KEY_PREFIX + newVersion;
    var oldKeyId = LOCAL_KEY_PREFIX + oldVersion;
    var rotated = 0;
    return subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"])
      .then(function (newKey) {
        var save = idbPut(newKeyId, newKey).catch(function () {
          memoryKeys[newKeyId] = newKey;
          memoryOnlyKeys = true;
        });
        return save.then(function () { return newKey; });
      })
      .then(function (newKey) {
        /* Re-chiffre chaque copie propre avec la nouvelle clé. */
        var jobs = [];
        try {
          if (typeof localStorage !== "undefined") {
            for (var i = 0; i < localStorage.length; i++) {
              var k = localStorage.key(i);
              if (k && k.indexOf(OWN_ENC_PREFIX) === 0) jobs.push(k);
            }
          }
        } catch (e) { /* aucune copie à tourner */ }
        var chain = Promise.resolve();
        jobs.forEach(function (storageKey) {
          chain = chain.then(function () {
            return readLocalEncrypted(storageKey).then(function (data) {
              if (data === null) return;
              return aesEncrypt(newKey, JSON.stringify(data)).then(function (enc) {
                var env = { v: 1, alg: "AES-256-GCM", scope: "local", keyVersion: newVersion, iv: enc.iv, ct: enc.ct };
                try { localStorage.setItem(storageKey, JSON.stringify(env)); rotated++; } catch (e) {}
              });
            }).catch(function () { /* copie illisible : laissée telle quelle, jamais déchiffrée en clair */ });
          });
        });
        return chain.then(function () { return newKey; });
      })
      .then(function () {
        setLocalKeyVersion(newVersion);
        var del = idbDelete(oldKeyId).catch(function () {});
        if (memoryKeys[oldKeyId]) delete memoryKeys[oldKeyId];
        return del.then(function () {
          return { rotated: rotated, oldVersion: oldVersion, newVersion: newVersion };
        });
      });
  }

  /* Envoi chiffré : RIEN en clair en transit. Exige la clé publique du
     destinataire (serveur ou pair) : sans elle, envoi REFUSÉ. */
  function postEncrypted(url, data, recipientPublicJwk) {
    if (!recipientPublicJwk) {
      logDenied("send:encrypted", "unknown");
      return Promise.reject(new Error("FamePrivacyCrypto: envoi refusé — clé publique du destinataire absente (rien en clair en transit)"));
    }
    if (typeof fetch === "undefined") {
      return Promise.reject(new Error("FamePrivacyCrypto: fetch indisponible — envoi refusé"));
    }
    return encryptForPeer(recipientPublicJwk, JSON.stringify(data)).then(function (envelope) {
      return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ encrypted: envelope })
      });
    });
  }

  var FamePrivacyCrypto = {
    version: VERSION,
    isAvailable: cryptoAvailable,
    memoryOnlyKeys: function () { return memoryOnlyKeys; },
    getIdentityPublicKey: getIdentityPublicKey,
    publicKeyFingerprint: publicKeyFingerprint,
    encryptForPeer: encryptForPeer,
    decryptFromPeer: decryptFromPeer,
    sealCompiledData: sealCompiledData,
    unsealCompiledData: unsealCompiledData,
    storeLocalEncrypted: storeLocalEncrypted,
    readLocalEncrypted: readLocalEncrypted,
    rotateLocalKey: rotateLocalKey,
    postEncrypted: postEncrypted
  };

  /* ------------------------------------------------------------------ */
  /* API publique + branchement                                          */
  /* ------------------------------------------------------------------ */

  var FamePrivacyLockdown = {
    version: VERSION,
    app: APP,
    PRIVATE_FIELDS: PRIVATE_FIELDS.slice(),
    PUBLIC_FIELDS: PUBLIC_FIELDS.slice(),
    SCOPE: "BLOQUÉ (même pour le compte créateur de Steve) : courriel, mot de passe / PIN, téléphone / appareil, localisation, date de naissance, contenu des messages / données d'autrui, informations de paiement, export de données personnelles d'autrui. RESTE VISIBLE : nom public / identifiant public et contenu rendu public par l'utilisateur. RESTE POSSIBLE : chacun voit et modifie SES propres informations ; statistiques agrégées anonymes.",
    getOwnId: getOwnId,
    isOwn: isOwn,
    canAccess: canAccess,
    isPrivateField: isPrivateField,
    maskEmail: maskEmail,
    maskPhone: maskPhone,
    maskValue: maskValue,
    maskRecord: maskRecord,
    guardExport: guardExport,
    exportOwn: exportOwn,
    sweep: sweep,
    logDenied: logDenied,
    getDeniedLog: getDeniedLog,
    clearDeniedLog: clearDeniedLog,
    revoke: revoke,
    crypto: FamePrivacyCrypto
  };

  if (typeof window !== "undefined") {
    window.FamePrivacyLockdown = FamePrivacyLockdown;
    window.FamePrivacyCrypto = FamePrivacyCrypto;
  }
  if (typeof globalThis !== "undefined") {
    globalThis.FamePrivacyLockdown = FamePrivacyLockdown;
    globalThis.FamePrivacyCrypto = FamePrivacyCrypto;
  }

  /* Branchement : balayage au chargement, observateur des ajouts DOM,
     re-balayage à la connexion, révocation à la déconnexion. */
  function init() {
    try { sweep(); } catch (e) {}
    try { startObserver(); } catch (e) {}
    try {
      if (typeof document !== "undefined" && document.addEventListener) {
        document.addEventListener("fame-pin:login", function () { sweep(); });
        document.addEventListener("fame-pin:logout", function () { revoke(); sweep(); });
      }
    } catch (e) {}
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
    else init();
  }

})();
