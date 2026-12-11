/* relay-access-gate.js — Connexion obligatoire SANS SKIP sur Relay (Steve, 2026-12-07).
 * Adapté de omega-access-gate-v1.1.js (OMEGA AI, commits 9a6f619 / ad6b4d6 / befd45d),
 * adapté à Relay : verrouille TOUTE l'application (boîte de réception, labo ALPHA,
 * notes, connecteurs, navigation), pas seulement le chat.
 *
 * BOÎTE COMPACTE STYLE ZETA (Steve, 2026-12-07 — maquette « Bunkers OS Zeta
 * Secure Login ») : fond noir, bordure fine couleur accent, COINS COUPÉS en
 * biseau (clip-path, aucun coin arrondi), modale 340 px max, en-tête court
 * (bouclier Fame Software rouge + logo Relay + RELAY + « Connexion requise »), champs sombres
 * avec icônes (personne / cadenas + œil), double PIN côte à côte,
 * case « Rester connecté », gros bouton pleine largeur, inscription repliée
 * par défaut sous « Créer un compte », petits liens de pied de boîte et
 * ligne de sécurité en bas. Même structure sur les 7 applications, seule
 * la couleur change. Relay : sarcelle #0c6b5a (accent) ; #2dd4bf pour les
 * petits textes d'accent sur fond noir (lisibilité). Le rouge de la
 * maquette Zeta est l'accent de Zeta, pas celui de Relay.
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
 *    La case « Rester connecté » ne change RIEN à cette règle : cochée
 *    (défaut), elle garde la reprise de session d'1 h (boîte « Se
 *    reconnecter ») ; décochée, aucune reprise n'est gardée — à la
 *    prochaine ouverture, déconnexion et formulaire complet. Elle ne
 *    prolonge jamais la session au-delà d'1 h sans utilisation.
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
 * ALIGNEMENT MODÈLE XCHANGE (2026-12-09, staging) : la section #fame-pin
 * suit désormais la spec modèle §2 (ligne produit, œil mot de passe,
 * « Rester connecté », bascule « Créer un compte », panneau d'inscription
 * replié par défaut) et la modale suit la spec §3 (slogan sous le nom,
 * bouton de déconnexion, pied sécurisé). L'œil et la bascule sont CÂBLÉS
 * ICI (comme dans xchange-access-gate.js), pas dans fame-pin.js.
 * Comportement d'entrée INCHANGÉ : connexion obligatoire, ouverture
 * automatique, aucun bouton « Passer », FAME_PIN_NO_AUTO_OPEN=true.
 * Correctif d'injection : mountPinSection() injecte la section via
 * RelayGate.injectSection() + initPin() si elle n'existe pas encore —
 * sinon un visiteur frais voyait une modale vide (bogue préexistant,
 * vérifié en test DOM 2026-12-09).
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
 *   La décoration de la boîte (icônes personne/cadenas, PIN côte à côte,
 *   avance auto des cases v1/v2 non câblées par fame-pin.js v1.1.1) ne
 *   touche qu'au DOM / CSS du gate, jamais à la logique de fame-pin.js.
 *   L'œil mot de passe et la bascule « Créer un compte » viennent du
 *   gabarit de la section (relay-gate.js) ; le gate ne fait que les câbler
 *   et les positionner (modèle XchanGe, 2026-12-09).
 *   Correctif lock() : la section est montée dans la boîte AVANT la
 *   désactivation des contrôles hors boîte, sinon le formulaire de
 *   connexion lui-même était désactivé (bug présent dans l'ancien gate).
 */
(function () {
  "use strict";
  var SERVER = "https://fame-server.thastevefame.workers.dev";
  var APP = "relay";
  var ACCENT = "#0c6b5a"; // sarcelle Relay (bouton Connect, cases)
  var ACCENT_BRIGHT = "#2dd4bf"; // sarcelle claire : petits textes sur fond noir
  /* Contour boîte connexion (style Zeta, adapté Relay) : bleu lumineux.
     #4589ee = #1050b0 (bleu clair du logo Relay) éclairci x1,6 en lightness
     HSL (37,6 % -> 60,2 %), teinte 216° et saturation 83,3 % conservées ;
     #1050b0 brut trop sombre sur fond noir pour une bordure lumineuse. */
  var FRAME = "#4589ee";
  var FRAME_RGB = "69,137,238";
  /* Bouton principal « Se connecter » : bleu de l'appli (Steve 19:10).
     #1050b0 = bleu clair du logo Relay (valeur mission) ; contraste
     blanc sur #1050b0 ~7,5:1, supérieur au bleu lumineux du cadre. */
  var BTN = "#1050b0";
  /* Rouge du bouclier + « Fame Software » en haut de la boîte (Steve 19:32,
     comme l'image de référence Bunkers). #cb424c = rouge le plus fréquent
     mesuré dans la zone du texte « Fame Software » de l'image de référence
     ~/workspace/user/files/6739_61_mtb5.jpg. */
  var RED = "#cb424c";
  /* Appli OMEGA AI (lien réel, même origine que les 7 applis). */
  var OMEGA_URL = "https://thefamecorporation.github.io/omega-ai";
  /* Appareil de confiance de Steve (owner) — voir assets/fame-trusted-device.js. */
  function trusted() { return window.FameTrustedDevice || null; }
  var SESSION_KEEP_MS = 3600000; // 1 heure après le dernier travail
  var LS_LAST_ACTIVITY = "relay-last-activity"; // horodatage (ms) — jamais un jeton
  var LS_HAD_SESSION = "relay-had-session"; // "1" si une session a déjà été ouverte ici
  var LS_STAY = "relay-stay-signed-in"; // "1" = garder la reprise (défaut) ; "0" = pas de reprise
  var LS_LAST_EMAIL = "relay-last-email"; // courriel seul (jamais un jeton) : pré-remplissage du champ Courriel quand il est connu
  var LOCK_KEY = "relay-session-lock-v1"; // verrou une-seule-connexion (ce navigateur)
  var LOCK_HEARTBEAT_MS = 30000;
  var LOCK_STALE_MS = 90000; // verrou sans battement depuis 90 s = onglet mort, reprenable
  var SKIP_KEY = "fame-login-skipped-v1"; // état « Passer » de FamePin : effacé, jamais utilisé
  var ACTIVITY_THROTTLE_MS = 30000;
  var TAB_ID = "tab-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 10);
  var lastActivityWrite = 0;
  var locked = true, verifiedOnce = false, overlay = null, pinSection = null, pinPlaceholder = null;

  /* Phase 0.1 (2026-12-08) — sondage PIN allege : plus de minuteur fixe
     a 60 s vers le Worker (GET /api/pin/status). Onglet visible : la
     verification serveur part sur activite seulement (au plus 1x / 5 min).
     Onglet masque : 1 verification / 5 min. Trafic Worker divise par 5.
     Le battement du verrou local (localStorage, 0 requete Worker) garde
     son rythme : il ne depend pas du sondage. */
  var VERIFY_IDLE_MS = 5 * 60 * 1000;       // 5 min : onglet inactif
  var VERIFY_ACTIVE_MIN_MS = 5 * 60 * 1000; // 5 min : delai minimal entre 2 verifications sur activite
  var lastServerVerifyAt = 0;               // horodatage de la derniere verification serveur

  function periodicServerCheck() {
    if (!verifiedOnce) return;
    if (locked && (reconnectMode || conflictMode || confirmMode)) return; // boîte manuelle : on attend le clic
    if (!locked && sessionKeptExpired()) { autoLogout(); return; }
    if (window.FameTrustedDevice) FameTrustedDevice.maybeRefresh(); // appareil de confiance : rafraîchissement anticipé (404 tant que le backend ne l'offre pas)
    lastServerVerifyAt = Date.now();
    verify(false);
  }

  function serverCheckOnActivity() {
    if (document.hidden || !verifiedOnce) return;
    var now = Date.now();
    if (now - lastServerVerifyAt < VERIFY_ACTIVE_MIN_MS) return;
    periodicServerCheck();
  }
  var reconnectMode = false, conflictMode = false, confirmMode = false;
  var currentEmail = "";
  var conflictEmail = "";
  var idleAt = 0; // horodatage de la déconnexion auto après 1 h sans utilisation
  var STR = {
    fr: {
      title: "Connexion requise",
      notLoggedIn: "Vous n'êtes pas connecté. Connectez-vous ou créez un compte ci-dessous.",
      sessionInvalid: "Votre session n'est plus valable côté serveur. Reconnectez-vous.",
      serverDown: "Vérification impossible : le serveur ne répond pas. Accès bloqué — réessayez dans un instant, aucune connexion n'est accordée sans vérification.",
      closeBlocked: "Connexion requise : Relay est réservé aux comptes inscrits et actifs.",
      close: "Fermer", retry: "Revérifier ma connexion",
      reconnectTitle: "Session expirée",
      sessionExpired: "Votre session a expiré après 1 heure sans activité (ou n'est plus valable côté serveur). Reconnectez-vous ci-dessous.",
      idleExpired: "Déconnexion automatique après 1 heure sans utilisation. Reconnectez-vous pour reprendre.",
      reconnect: "Se reconnecter",
      confirmTitle: "Reconnectez-vous",
      confirmStatus: "Cliquez sur « Se reconnecter » pour confirmer votre session.",
      conflictTitle: "Compte déjà connecté",
      alreadyConnected: "Ce compte est déjà connecté sur cette application. Fermez l'autre session, puis cliquez sur « Revérifier ma connexion ».",
      staySignedIn: "Rester connecté",
      forgotPassword: "Mot de passe oublié",
      forgotPin: "PIN oublié",
      reconnectLink: "Se reconnecter",
      logout: "Se déconnecter",
      optionSignup: "Inscription", optionPassword: "Mot de passe",
      optionPin: "PIN", optionMyPins: "Mes PIN",
      optionFingerprint: "Empreinte", optionBeta: "Bêta",
      optionVip: "VIP", optionOmega: "OMEGA AI",
      fingerprintUnavailable: "L'empreinte n'est pas disponible sur ce site pour le moment : connectez-vous avec votre courriel et votre mot de passe.",
      vipSoon: "VIP bientôt disponible — aucun compte VIP n'existe encore côté serveur. Les comptes VIP sont créés par Steve (administrateur) ; revenez quand l'accès VIP sera ouvert.",
      slogan: "Tous vos messages, au même endroit",
      sloganReconnect: "Relay is the 🔑",
      helpBtn: "Besoin d'aide ? OMEGA AI",
      helpTitle: "Aide — OMEGA AI",
      helpIntro: "OMEGA AI vous guide pour la connexion à Relay.",
      helpClose: "Fermer",
      helpT1Title: "Connexion",
      helpT1Body: "<ol><li>Saisissez votre courriel (pré-rempli s'il est connu).</li><li>Saisissez votre mot de passe (l'œil affiche/masque).</li><li>Cliquez « Se connecter ».</li><li>Si vos deux PIN sont définis, vérifiez votre PIN 1 puis votre PIN 2 (4 chiffres chacun).</li></ol>",
      helpT2Title: "Créer un compte",
      helpT2Body: "<ol><li>Cliquez « Créer un compte ».</li><li>Saisissez votre courriel, un mot de passe (8 caractères minimum) et sa confirmation.</li><li>Cliquez « Créer mon compte ».</li><li>Connectez-vous, puis définissez vos deux PIN (4 chiffres chacun, différents l'un de l'autre).</li></ol><p>Un seul compte pour les 7 applications Fame Software.</p>",
      helpT3Title: "Mot de passe oublié",
      helpT3Body: "<p>Aucune réinitialisation de mot de passe en ligne — contactez l'administrateur (Steve).</p>",
      helpT4Title: "PIN oublié",
      helpT4Body: "<p>PIN oubliés : seul l'administrateur (Steve) peut les réinitialiser — contactez-le.</p><p>Dans la boîte, le bouton « PIN oubliés ? » ouvre le panneau de réinitialisation.</p>",
      helpT5Title: "Double PIN",
      helpT5Body: "<ol><li>Chaque PIN : exactement 4 chiffres.</li><li>PIN 1 et PIN 2 doivent être différents.</li><li>Saisissez chaque PIN deux fois (confirmation) pour les définir.</li><li>Pour vérifier : saisissez votre PIN 1 puis votre PIN 2.</li></ol><p>Après 5 échecs, le compte est verrouillé 5 minutes (7 échecs : 15 minutes ; 10 et plus : 60 minutes).</p>",
      helpOmegaLink: "Ouvrir OMEGA AI",
      forgotPasswordNote: "Aucune réinitialisation de mot de passe en ligne — contactez l'administrateur (Steve).",
      pinForgotNote: "PIN oubliés : seul l'administrateur (Steve) peut les réinitialiser — contactez-le.",
      showPassword: "Afficher le mot de passe",
      hidePassword: "Masquer le mot de passe"
    },
    en: {
      title: "Login required",
      notLoggedIn: "You are not signed in. Sign in or create an account below.",
      sessionInvalid: "Your session is no longer valid on the server. Please sign in again.",
      serverDown: "Verification impossible: the server is not answering. Access blocked — try again in a moment; no access is granted without verification.",
      closeBlocked: "Sign-in required: Relay is for registered, active accounts only.",
      close: "Close", retry: "Check my sign-in again",
      reconnectTitle: "Session expired",
      sessionExpired: "Your session expired after 1 hour without activity (or is no longer valid on the server). Please sign in below.",
      idleExpired: "Automatic sign-out after 1 hour without use. Please sign in again to resume.",
      reconnect: "Reconnect",
      confirmTitle: "Reconnect",
      confirmStatus: "Click “Reconnect” to confirm your session.",
      conflictTitle: "Account already signed in",
      alreadyConnected: "This account is already signed in on this application. Close the other session, then click “Check my sign-in again”.",
      staySignedIn: "Stay signed in",
      forgotPassword: "Forgot password",
      forgotPin: "Forgot PIN",
      reconnectLink: "Reconnect",
      logout: "Log out",
      optionSignup: "Sign up", optionPassword: "Password",
      optionPin: "PIN", optionMyPins: "My PINs",
      optionFingerprint: "Fingerprint", optionBeta: "Beta",
      optionVip: "VIP", optionOmega: "OMEGA AI",
      fingerprintUnavailable: "Fingerprint is not available on this site yet: please sign in with your email and password.",
      vipSoon: "VIP coming soon — no VIP account exists on the server yet. VIP accounts are created by Steve (administrator); come back when VIP access opens.",
      slogan: "All your messages, in one place",
      sloganReconnect: "Relay is the 🔑",
      helpBtn: "Need help? OMEGA AI",
      helpTitle: "Help — OMEGA AI",
      helpIntro: "OMEGA AI guides you through signing in to Relay.",
      helpClose: "Close",
      helpT1Title: "Sign in",
      helpT1Body: "<ol><li>Enter your email (prefilled when known).</li><li>Enter your password (the eye shows/hides it).</li><li>Click “Sign in”.</li><li>If your two PINs are set, verify your PIN 1 then your PIN 2 (4 digits each).</li></ol>",
      helpT2Title: "Create an account",
      helpT2Body: "<ol><li>Click “Create an account”.</li><li>Enter your email, a password (at least 8 characters) and its confirmation.</li><li>Click “Create my account”.</li><li>Sign in, then set your two PINs (4 digits each, different from each other).</li></ol><p>One account for all 7 Fame Software apps.</p>",
      helpT3Title: "Forgot password",
      helpT3Body: "<p>No online password reset — contact the administrator (Steve).</p>",
      helpT4Title: "Forgot PIN",
      helpT4Body: "<p>Forgot PINs: only the administrator (Steve) can reset them — contact him.</p><p>In the box, the “Forgot PINs?” button opens the reset panel.</p>",
      helpT5Title: "Double PIN",
      helpT5Body: "<ol><li>Each PIN is exactly 4 digits.</li><li>PIN 1 and PIN 2 must be different.</li><li>Enter each PIN twice (confirmation) to set them.</li><li>To verify: enter your PIN 1 then your PIN 2.</li></ol><p>After 5 failures, the account is locked for 5 minutes (7 failures: 15 minutes; 10 or more: 60 minutes).</p>",
      helpOmegaLink: "Open OMEGA AI",
      forgotPasswordNote: "No online password reset — contact the administrator (Steve).",
      pinForgotNote: "Forgot PINs: only the administrator (Steve) can reset them — contact him.",
      showPassword: "Show password",
      hidePassword: "Hide password"
    }
  };
  function lang() { return (document.documentElement.lang || "fr").slice(0, 2) === "en" ? "en" : "fr"; }
  function t(k) { return STR[lang()][k] || STR.fr[k]; }
  function $(id) { return document.getElementById(id); }
  function pinApi() { return window.FamePin || null; }

  /* Icônes de la boîte compacte (SVG inline, currentColor). */
  var SHIELD_SVG = '<svg viewBox="0 0 40 48" width="34" height="41" aria-hidden="true" focusable="false"><path d="M20 2 L36 8 V24 C36 36 28 44 20 46 C12 44 4 36 4 24 V8 Z" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><text x="20" y="31" text-anchor="middle" font-size="21" font-weight="700" fill="currentColor" font-family="system-ui,sans-serif">F</text></svg>';
  var PERSON_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 3.5-6.5 8-6.5s8 2.5 8 6.5"/></g></svg>';
  var LOCK_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></g></svg>';
  var EYE_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></g></svg>';
  var EYE_OFF_SVG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/><line x1="4" y1="4" x2="20" y2="20"/></g></svg>';


  var OPT_ICON = function (paths) { return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' + paths + "</g></svg>"; };
  var ICON_SIGNUP = OPT_ICON('<circle cx="10" cy="8" r="3.6"/><path d="M3.5 20c.6-3.4 3.2-5.2 6.5-5.2 1.5 0 2.9.4 4 1.1"/><path d="M18.5 14v6M15.5 17h6"/>');
  var ICON_KEY = OPT_ICON('<circle cx="8" cy="15.5" r="4.5"/><path d="M11.2 12.3 20 3.5M16.5 7l3 3M13.8 9.7l2.4 2.4"/>');
  var ICON_PIN = OPT_ICON('<path d="M12 21s-6.5-5.4-6.5-10.4A6.5 6.5 0 0 1 12 4a6.5 6.5 0 0 1 6.5 6.6C18.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>');
  var ICON_SHIELD = OPT_ICON('<path d="M12 3l7 2.6v5.2c0 4.8-2.9 8-7 9.7-4.1-1.7-7-4.9-7-9.7V5.6z"/><path d="M9 11.8l2.1 2.1 4-4.2"/>');
  var ICON_FINGER = OPT_ICON('<path d="M6.5 6.8A8 8 0 0 1 19.7 12c0 2.4-.3 4.7-.9 6.8"/><path d="M4.6 10.2A8 8 0 0 1 12 4"/><path d="M8.2 9.4A5.4 5.4 0 0 1 17.4 12c0 3-.4 5.9-1.2 8.4"/><path d="M6.8 13.2c.1 2.5-.3 4.9-1.2 7"/><path d="M11 11.2A2.8 2.8 0 0 1 14.8 12c0 3.2-.3 6.2-1 8.8"/><path d="M9.4 14.6c0 2-.2 4-.8 5.9"/>');
  var ICON_BETA = OPT_ICON('<path d="M10 3.5h4M11 3.5v5.2L5.8 18a2 2 0 0 0 1.8 3h8.8a2 2 0 0 0 1.8-3L13 8.7V3.5"/><path d="M8 15h8"/>');
  var ICON_VIP = OPT_ICON('<path d="M4 17.5 3 7l5.5 4L12 5.5 15.5 11 21 7l-1 10.5z"/><path d="M5 20.5h14"/>');
  var ICON_OMEGA = OPT_ICON('<rect x="5" y="9" width="14" height="10" rx="2.5"/><path d="M12 9V5.5M12 5.5h.01"/><circle cx="9.3" cy="14" r=".6" fill="currentColor"/><circle cx="14.7" cy="14" r=".6" fill="currentColor"/><path d="M9.5 17h5"/>');
  function optionBtn(id, icon, labelId, extra) {
    return '<button type="button" class="relay-login-option" id="' + id + '"' + (extra || "") +
      '><span class="relay-login-option-ico">' + icon +
      '</span><span id="' + labelId + '"></span></button>';
  }

  /* Horodatage de dernière activité : on ne stocke que des horodatages /
     un marqueur, jamais un jeton, un mot de passe ou un PIN. */
  function lsGet(k) { try { return window.localStorage.getItem(k) || ""; } catch (e) { return ""; } }
  function lsSet(k, v) { try { window.localStorage.setItem(k, v); } catch (e) {} }
  function lsDel(k) { try { window.localStorage.removeItem(k); } catch (e) {} }
  function hadSession() { return lsGet(LS_HAD_SESSION) === "1"; }
  function markHadSession() { if (!staySignedIn()) return; lsSet(LS_HAD_SESSION, "1"); }
  function clearSessionMarkers() { lsDel(LS_HAD_SESSION); lsDel(LS_LAST_ACTIVITY); }
  /* Courriel pré-rempli (modèle XchanGe, Steve 19:10) : le courriel du
     compte quand il est connu — session en cours (FamePin.getEmail) sinon
     dernier courriel mémorisé. Ne remplit que si le champ est vide :
     ne jamais écraser ce que l'utilisateur a tapé. */
  function knownEmail() {
    var em = "";
    try { em = (pinApi() && pinApi().getEmail && pinApi().getEmail()) || ""; } catch (e) {}
    return em || lsGet(LS_LAST_EMAIL);
  }
  function rememberEmail(email) {
    email = String(email || "").trim().toLowerCase();
    if (email && email.indexOf("@") > 0) lsSet(LS_LAST_EMAIL, email);
  }
  function prefillEmail() {
    var input = $("fame-pin-email");
    if (!input || input.value) return;
    var em = knownEmail();
    if (em) input.value = em;
  }
  /* « Rester connecté » : ne garde que la reprise de session d'1 h, jamais
     plus. Décochée, aucune reprise n'est gardée (formulaire complet à la
     prochaine ouverture) ; la déconnexion auto après 1 h sans utilisation
     reste active dans les deux cas (voir sessionKeptExpired / autoLogout). */
  function staySignedIn() { return lsGet(LS_STAY) !== "0"; }
  function onStayChange() {
    var cb = $("relay-gate-stay");
    var stay = !!(cb && cb.checked);
    lsSet(LS_STAY, stay ? "1" : "0");
    if (stay) markHadSession();
    else clearSessionMarkers();
    var secStay = $("fame-pin-stay-signed-in");
    if (secStay) secStay.checked = stay;
  }
  function readLastActivity() { var n = parseInt(lsGet(LS_LAST_ACTIVITY), 10); return isNaN(n) ? 0 : n; }
  function touchActivity(force) {
    if (locked) return;
    var now = Date.now();
    if (!force && now - lastActivityWrite < ACTIVITY_THROTTLE_MS) return;
    lastActivityWrite = now;
    lsSet(LS_LAST_ACTIVITY, String(now));
  }
  function sessionKeptExpired() {
    if (window.FameTrustedDevice && FameTrustedDevice.isOwnerTrusted()) return false; // appareil de confiance de Steve : pas de déconnexion après 1 h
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
      "#relay-access-gate-overlay{position:fixed;inset:0;background:rgba(0,0,0,1);z-index:9995;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding:24px 16px;box-sizing:border-box;overflow-y:auto}" +
      "#relay-access-gate-overlay[hidden]{display:none!important}" +
      /* Bouton OMEGA AI SOUS la boîte (Steve 19:35/19:39) : statique, centré,
         jamais dans la boîte, jamais flottant bas-gauche. L'overlay est en
         colonne pour empiler boîte, bouton puis panneau d'aide. */
      "#relay-access-gate-overlay .relay-gate-help-btn{display:block;width:100%;max-width:340px;margin:12px 0 0;min-height:46px;padding:12px;border:0;background:" + BTN + ";color:#fff;font:inherit;font-weight:700;font-size:1rem;cursor:pointer;box-sizing:border-box;clip-path:polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px);filter:drop-shadow(0 0 10px rgba(" + FRAME_RGB + ",.35))}" +
      "#relay-access-gate-overlay .relay-gate-help-btn:hover{background:" + FRAME + "}" +
      "#relay-access-gate-overlay .relay-gate-help-panel{display:block;width:100%;max-width:340px;margin:10px 0 0;padding:14px 16px;box-sizing:border-box;background:#050505;color:#f2f2f2;text-align:left;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;clip-path:polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px);filter:drop-shadow(0 0 10px rgba(" + FRAME_RGB + ",.30))}" +
      "#relay-access-gate-overlay .relay-gate-help-panel[hidden]{display:none!important}" +
      "#relay-access-gate-overlay .relay-gate-help-panel h3{margin:0 0 6px;text-align:center;font-size:.95rem;font-weight:700;color:" + FRAME + "}" +
      "#relay-access-gate-overlay .relay-gate-help-panel h4{margin:12px 0 4px;font-size:.85rem;font-weight:700;color:" + FRAME + "}" +
      "#relay-access-gate-overlay .relay-gate-help-panel p{margin:4px 0;font-size:.85rem;color:#ccc}" +
      "#relay-access-gate-overlay .relay-gate-help-panel ol{margin:4px 0;padding-left:20px;font-size:.85rem;color:#ccc}" +
      "#relay-access-gate-overlay .relay-gate-help-panel li{margin:2px 0}" +
      "#relay-access-gate-overlay .relay-gate-help-panel a{color:" + FRAME + "}" +
      "#relay-access-gate-overlay .relay-gate-help-panel .relay-gate-ghostbtn{display:block;width:100%;margin-top:12px}" +
      /* Décoration du gate hors boîte : masquée sur la page elle-même
         (la section y retourne au déverrouillage) ; visible dans la boîte. */
      "#fame-pin .relay-gate-ico,#fame-pin .relay-gate-eye{display:none}" +
      "#relay-access-gate-overlay #fame-pin .relay-gate-ico,#relay-access-gate-overlay #fame-pin .relay-gate-eye{display:flex}" +
      /* Boîte compacte style Zeta : coins coupés 12 px, bordure bleue
         lumineuse 2 px. Le clip-path rogne les bordures : le cadre est donc
         le fond de .relay-gate-modal lui-même (couleur bordure), l'intérieur
         .relay-gate-frame-inner étant le même polygone réduit de 2 px. */
      "#relay-access-gate-overlay .relay-gate-modal{background:" + FRAME + ";color:#f2f2f2;border:0;border-radius:0;max-width:340px;width:100%;padding:2px;box-sizing:border-box;font-family:system-ui,-apple-system,'Segoe UI',sans-serif;clip-path:polygon(12px 0,100% 0,100% calc(100% - 12px),calc(100% - 12px) 100%,0 100%,0 12px);filter:drop-shadow(0 0 14px rgba(" + FRAME_RGB + ",.45)) drop-shadow(0 0 34px rgba(" + FRAME_RGB + ",.22))}" +
      "#relay-access-gate-overlay .relay-gate-frame-inner{background:#050505;color:#f2f2f2;padding:14px 16px;box-sizing:border-box;clip-path:polygon(10px 0,100% 0,100% calc(100% - 10px),calc(100% - 10px) 100%,0 100%,0 10px)}" +
      "#relay-access-gate-overlay .relay-gate-brand{display:flex;align-items:center;justify-content:center}" +
      "#relay-access-gate-overlay .relay-gate-logo{display:block;width:72px;height:72px;object-fit:contain}" +
      "#relay-access-gate-overlay .relay-gate-shield{display:flex;align-items:center;justify-content:center;gap:10px;color:" + RED + "}" +
      "#relay-access-gate-overlay .relay-gate-shield span{font-size:1.05rem;font-weight:700;letter-spacing:.02em}" +
      "#relay-access-gate-overlay .relay-gate-app{margin:10px 0 2px;text-align:center;font-size:1.3rem;font-weight:800;letter-spacing:.14em;color:#fff}" +
      "#relay-access-gate-overlay .relay-gate-slogan{text-align:center;color:" + ACCENT_BRIGHT + ";font-weight:700;font-size:.85rem;margin:2px 0 8px}" +
      "#relay-access-gate-overlay .relay-gate-modal h3{margin:0 0 8px;text-align:center;font-size:.95rem;font-weight:600;color:" + ACCENT_BRIGHT + "}" +
      "#relay-access-gate-overlay .relay-gate-status{color:#bbb;font-size:.85rem;margin:0 0 10px;min-height:1.2em;text-align:center}" +
      "#relay-access-gate-overlay .relay-gate-status.error{color:#ff8a7a}" +
      "#relay-access-gate-overlay .relay-gate-stay{display:flex;align-items:center;gap:8px;margin:12px 0 0;font-size:.85rem;color:#ccc;cursor:pointer}" +
      "#relay-access-gate-overlay .relay-gate-stay input{accent-color:" + ACCENT + ";width:16px;height:16px;margin:0;cursor:pointer;flex:none}" +
      "#relay-access-gate-overlay .relay-gate-actions{display:flex;gap:8px;margin-top:12px}" +
      "#relay-access-gate-overlay .relay-gate-ghostbtn{flex:1;min-height:38px;padding:8px 10px;border:1px solid #444;border-radius:2px;background:transparent;color:#ddd;font:inherit;font-size:.85rem;font-weight:600;cursor:pointer}" +
      "#relay-access-gate-overlay .relay-gate-ghostbtn:hover{border-color:" + ACCENT_BRIGHT + ";color:#fff}" +
      "#relay-access-gate-overlay .relay-gate-links{display:flex;justify-content:center;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap;color:#666}" +
      "#relay-access-gate-overlay .relay-gate-link{background:none;border:0;padding:2px 0;color:#999;font:inherit;font-size:.8rem;cursor:pointer;text-decoration:underline;text-underline-offset:2px}" +
      "#relay-access-gate-overlay .relay-gate-link:hover{color:" + ACCENT_BRIGHT + "}" +
      "#relay-access-gate-overlay .relay-gate-secure{margin:10px 0 0;text-align:center;font-size:.72rem;color:#777}" +
      "#relay-access-gate-overlay .relay-gate-logout{display:block;width:100%;min-height:28px;margin:0;background:transparent;color:#bbb;border:0;font:inherit;font-size:.75rem;cursor:pointer;text-decoration:underline;text-underline-offset:2px}" +
      "#relay-access-gate-overlay .relay-gate-logout:hover{color:#fff}" +
      /* Champs sombres avec icônes (la section FamePin montée dans la boîte). */
      "#relay-access-gate-overlay #fame-pin{display:block!important;position:static!important;margin:0!important;max-width:none!important;width:100%!important;background:transparent!important;border:0!important;border-radius:0!important;padding:0!important;color:#f2f2f2!important}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-title,#relay-access-gate-overlay #fame-pin .fame-pin-lede{display:none!important}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-panel{margin:12px 0 0!important;padding:12px 0 0!important;border:0!important;border-top:1px solid #262626!important;background:transparent!important}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-panel:first-child{margin-top:0!important;padding-top:0!important;border-top:0!important}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-subtitle{display:none!important}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-label{display:block;font-size:.82rem;font-weight:600;color:#bdbdbd;margin:0 0 4px}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-input{display:block;width:100%;max-width:none!important;padding:10px 12px;margin-bottom:10px;border:1px solid #333;border-radius:2px;background:#141414;color:#fff;font:inherit;font-size:.95rem;box-sizing:border-box}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-input:focus{outline:none;border-color:" + ACCENT_BRIGHT + "}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-input::placeholder{color:#777}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-note{font-size:.8rem;color:#999;margin:8px 0 0}" +
      /* Éléments du gabarit modèle (§2) dans la modale : ligne produit
         visible ; « Rester connecté » de la section masqué (le gate a sa
         propre case sous le slot) ; œil du gabarit positionné comme celui
         du gate ; séparateur et bascule « Créer un compte » sobres. */
      "#relay-access-gate-overlay #fame-pin .fame-pin-product{font-size:.78rem;color:#999;margin:0 0 4px;text-align:center}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-stay{display:none}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-field{position:relative}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-field .fame-pin-input{margin-bottom:0}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-eye{position:absolute;right:6px;top:50%;transform:translateY(-50%);background:none;border:0;color:#999;cursor:pointer;padding:6px;line-height:0}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-eye:hover{color:#fff}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-eye[aria-pressed=\"true\"]{color:" + ACCENT_BRIGHT + "}" +
      "#relay-access-gate-overlay #fame-pin .fame-login-sep{border-top:1px solid #262626;margin:14px 0 12px}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-btn-ghost{display:block;width:100%;background:transparent;color:#bbb;min-height:30px;padding:4px 10px;font-size:.8rem;border-color:transparent;text-decoration:underline;text-underline-offset:2px}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-status{font-size:.85rem;color:#bbb;margin:10px 0 0}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-status.error{color:#ff8a7a}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-server-note{background:#1a0d0d;border:1px solid #5a2323;color:#f0b0a8}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-btn{appearance:none;border-radius:2px;font:inherit;cursor:pointer}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-btn-primary{display:block;width:100%;min-height:46px;padding:12px;border:0;background:" + BTN + ";color:#fff;font-weight:700;font-size:1rem}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-btn-primary:disabled{opacity:.55;cursor:wait}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-btn:not(.fame-pin-btn-primary){background:transparent;border:1px solid #444;color:#ddd;padding:8px 12px;font-size:.85rem}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-btn:not(.fame-pin-btn-primary):hover{border-color:" + ACCENT_BRIGHT + ";color:#fff}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-group{display:flex;gap:6px;margin-bottom:10px}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-box{width:30px;height:38px;text-align:center;font-size:1.05rem;padding:6px 0;border:1px solid #333;border-radius:2px;background:#141414;color:#fff;font:inherit}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-box:focus{outline:none;border-color:" + ACCENT_BRIGHT + "}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-group-label{font-size:.82rem;font-weight:600;color:#bdbdbd;margin:10px 0 4px}" +
      "#relay-access-gate-overlay #fame-pin .fame-pin-keypad{display:none!important}" +
      "#relay-access-gate-overlay #fame-pin #fame-pin-open-modal-btn{display:none!important}" +
      "#relay-access-gate-overlay #fame-pin #fame-pin-create-account{display:none}" +
      "#relay-access-gate-overlay.relay-gate-signup-open #fame-pin #fame-pin-create-account{display:block}" +
      "#relay-access-gate-overlay .relay-gate-field{position:relative;margin-bottom:10px}" +
      "#relay-access-gate-overlay .relay-gate-field .fame-pin-input{margin-bottom:0;padding-left:36px}" +
      "#relay-access-gate-overlay .relay-gate-field-eye .fame-pin-input{padding-right:40px}" +
      "#relay-access-gate-overlay .relay-gate-ico{position:absolute;left:10px;top:50%;transform:translateY(-50%);color:" + FRAME + ";display:flex;pointer-events:none}" +
      "#relay-access-gate-overlay .relay-gate-eye{position:absolute;right:4px;top:50%;transform:translateY(-50%);background:transparent;border:0;color:#aaa;padding:6px;cursor:pointer;display:flex}" +
      "#relay-access-gate-overlay .relay-gate-eye:hover{color:#fff}" +
      "#relay-access-gate-overlay .relay-gate-pin-row{display:flex;gap:12px}" +
      "#relay-access-gate-overlay .relay-gate-pin-col{flex:1;min-width:0}" +
      "#relay-access-gate-overlay .relay-gate-pin-col .fame-pin-group-label{white-space:normal}" +
      "body.relay-locked .wrap{pointer-events:none;opacity:.55}" +
      /* Correctif PIN-delai (2026-12-09) : la modale PIN n'est plus masquee
         quand le gate est verrouille - c'est elle que elevate() ouvre pour
         l'etape PIN - et elle passe au-dessus de l'overlay (9996, comme BU)
         pour etre visible. Seule la boite de connexion unifiee
         (#fame-login-modal-overlay) reste masquee. */
      "body.relay-locked #fame-login-modal-overlay{display:none!important}" +
      "#fame-pin-modal-overlay{z-index:9996!important}" +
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
      '<div class="relay-gate-frame-inner">' +
      '<div class="relay-gate-shield">' + SHIELD_SVG + "<span>Relay</span></div>" +
      '<p class="relay-gate-app">RELAY</p>' +
      '<h3 id="relay-gate-title"></h3>' +
      '<p class="relay-gate-status" id="relay-gate-status" role="status" aria-live="polite"></p>' +
      '<div id="relay-gate-pin-slot"></div>' +
      '<label class="relay-gate-stay"><input type="checkbox" id="relay-gate-stay" checked> <span id="relay-gate-stay-label"></span></label>' +
      '<div class="relay-login-options">' +
      optionBtn("relay-gate-opt-signup", ICON_SIGNUP, "relay-gate-opt-signup-label") +
      optionBtn("relay-gate-opt-fingerprint", ICON_FINGER, "relay-gate-opt-fingerprint-label") +
      optionBtn("relay-gate-forgot-pw", ICON_KEY, "relay-gate-forgot-pw-label") +
      optionBtn("relay-gate-opt-beta", ICON_BETA, "relay-gate-opt-beta-label") +
      optionBtn("relay-gate-forgot-pin", ICON_PIN, "relay-gate-forgot-pin-label") +
      optionBtn("relay-gate-opt-vip", ICON_VIP, "relay-gate-opt-vip-label") +
      optionBtn("relay-gate-opt-mypins", ICON_SHIELD, "relay-gate-opt-mypins-label") +
      optionBtn("relay-gate-help-btn", ICON_OMEGA, "relay-gate-help-btn-label", ' aria-expanded="false" aria-controls="relay-gate-help-panel"') +
      "</div>" +
      '<div class="relay-login-extra">' +
      '<button type="button" id="relay-gate-retry"></button>' +
      '<button type="button" id="relay-gate-reconnect-link"></button>' +
      '<button type="button" id="relay-gate-logout"></button>' +
      '<button type="button" id="relay-gate-close"></button>' +
      "</div>" +
      '<div class="relay-gate-help-panel" id="relay-gate-help-panel" hidden>' +
      '<h3 id="relay-gate-help-title"></h3>' +
      '<p id="relay-gate-help-intro"></p>' +
      '<h4 id="relay-gate-help-t1-title"></h4><div id="relay-gate-help-t1-body"></div>' +
      '<h4 id="relay-gate-help-t2-title"></h4><div id="relay-gate-help-t2-body"></div>' +
      '<h4 id="relay-gate-help-t3-title"></h4><div id="relay-gate-help-t3-body"></div>' +
      '<h4 id="relay-gate-help-t4-title"></h4><div id="relay-gate-help-t4-body"></div>' +
      '<h4 id="relay-gate-help-t5-title"></h4><div id="relay-gate-help-t5-body"></div>' +
      '<p><a id="relay-gate-help-omega" href="' + OMEGA_URL + '" target="_blank" rel="noopener"></a></p>' +
      '<button type="button" class="relay-gate-ghostbtn" id="relay-gate-help-close"></button>' +
      "</div>" +
      '<p class="relay-gate-secure">Encrypted Session • Quantum TLS 1.4 • Do not share your access credentials</p>' +
      "</div>" +
      "</div>";
    document.body.appendChild(overlay);
    overlay.querySelector("#relay-gate-retry").addEventListener("click", function () { verify(true); });
    overlay.querySelector("#relay-gate-close").addEventListener("click", function () {
      if (locked) { setStatus(t("closeBlocked"), true); setTimeout(function () { if (locked) openLogin(); }, 600); }
      else hideOverlay();
    });
    overlay.addEventListener("click", function (ev) { if (ev.target === overlay && locked) setStatus(t("closeBlocked"), true); });
    overlay.querySelector("#relay-gate-stay").addEventListener("change", onStayChange);
    overlay.querySelector("#relay-gate-forgot-pw").addEventListener("click", function () { setStatus(t("forgotPasswordNote"), true); });
    overlay.querySelector("#relay-gate-forgot-pin").addEventListener("click", function () {
      var verifyPanel = $("fame-pin-verify");
      var forgotBtn = $("fame-pin-forgot-btn");
      if (verifyPanel && !verifyPanel.hidden && forgotBtn) { forgotBtn.click(); return; }
      setStatus(t("pinForgotNote"), true);
    });
    overlay.querySelector("#relay-gate-reconnect-link").addEventListener("click", function () { verify(true); });
    overlay.querySelector("#relay-gate-logout").addEventListener("click", function () {
      var pin = pinApi();
      if (pin && typeof pin.logout === "function") { try { pin.logout(); } catch (e) {} }
    });
    overlay.querySelector("#relay-gate-opt-signup").addEventListener("click", function () {
      var toggle = $("fame-pin-create-toggle");
      if (toggle) toggle.click();
    });
    overlay.querySelector("#relay-gate-opt-mypins").addEventListener("click", function () {
      var pin = pinApi();
      if (pin && typeof pin.openPinBox === "function") pin.openPinBox();
    });
    overlay.querySelector("#relay-gate-opt-fingerprint").addEventListener("click", function () {
      if (window.FameWebAuthn && typeof window.FameWebAuthn.login === "function" && $("fame-webauthn")) {
        try {
          var r = window.FameWebAuthn.login();
          if (r && typeof r.catch === "function") r.catch(function () { setStatus(t("fingerprintUnavailable"), true); });
        } catch (e) { setStatus(t("fingerprintUnavailable"), true); }
      } else setStatus(t("fingerprintUnavailable"), true);
    });
    overlay.querySelector("#relay-gate-opt-beta").addEventListener("click", function () {
      window.open("https://thefamecorporation.github.io/famesoftware#beta-relay", "_blank", "noopener");
    });
    overlay.querySelector("#relay-gate-opt-vip").addEventListener("click", function () { setStatus(t("vipSoon"), true); });
    /* Option OMEGA AI dans le cadre : ouvre/ferme le panneau d'aide intégré
       (sous le bouton, dans l'overlay — jamais dans la boîte, jamais
       flottant). Le bouton est dans l'overlay : les clics dessus ne sont ni
       interceptés (onClickCapture) ni désactivés (setControlsDisabled). */
    var helpBtn = overlay.querySelector("#relay-gate-help-btn");
    var helpPanel = overlay.querySelector("#relay-gate-help-panel");
    var helpClose = overlay.querySelector("#relay-gate-help-close");
    function setHelp(open) {
      if (!helpBtn || !helpPanel) return;
      helpPanel.hidden = !open;
      helpBtn.setAttribute("aria-expanded", open ? "true" : "false");
    }
    if (helpBtn) helpBtn.addEventListener("click", function () { setHelp(helpPanel.hidden); });
    if (helpClose) helpClose.addEventListener("click", function () { setHelp(false); });
    return overlay;
  }

  function setStatus(msg, isError) {
    var el = $("relay-gate-status");
    if (el) { el.textContent = msg || ""; el.className = "relay-gate-status" + (isError ? " error" : ""); }
  }
  /* Textes du panneau d'aide OMEGA AI (bouton sous la boîte). Contenus
     rédigés depuis les vrais flux (fame-pin.js + gate) : aucune étape
     inventée, lien réel vers l'appli OMEGA AI. */
  function applyHelpLabels() {
    var b = $("relay-gate-help-btn-label"); if (b) b.textContent = t("optionOmega");
    var h = $("relay-gate-help-title"); if (h) h.textContent = t("helpTitle");
    var intro = $("relay-gate-help-intro"); if (intro) intro.textContent = t("helpIntro");
    var c = $("relay-gate-help-close"); if (c) c.textContent = t("helpClose");
    var link = $("relay-gate-help-omega"); if (link) link.textContent = t("helpOmegaLink");
    for (var i = 1; i <= 5; i++) {
      var tt = $("relay-gate-help-t" + i + "-title");
      if (tt) tt.textContent = t("helpT" + i + "Title");
      var bb = $("relay-gate-help-t" + i + "-body");
      if (bb) bb.innerHTML = t("helpT" + i + "Body");
    }
  }
  function applyLabels(mode) {
    var o = buildOverlay();
    applyHelpLabels();
    reconnectMode = (mode === "reconnect");
    conflictMode = (mode === "conflict");
    confirmMode = (mode === "confirm");
    if (reconnectMode) {
      o.querySelector("#relay-gate-title").textContent = t("reconnectTitle");
      o.querySelector("#relay-gate-retry").textContent = t("reconnect");
    } else if (confirmMode) {
      o.querySelector("#relay-gate-title").textContent = t("confirmTitle");
      o.querySelector("#relay-gate-retry").textContent = t("reconnect");
    } else if (conflictMode) {
      o.querySelector("#relay-gate-title").textContent = t("conflictTitle");
      o.querySelector("#relay-gate-retry").textContent = t("retry");
    } else {
      o.querySelector("#relay-gate-title").textContent = t("title");
      o.querySelector("#relay-gate-retry").textContent = t("retry");
    }
    o.querySelector("#relay-gate-close").textContent = t("close");
    var slogan = o.querySelector("#relay-gate-slogan");
    /* État « Session expirée » : accroche « Relay is the 🔑 » (BETA/Steve
       19:31) au lieu du slogan normal ; les autres modes gardent le slogan. */
    if (slogan) slogan.textContent = reconnectMode ? t("sloganReconnect") : t("slogan");
    var logoutBtn = o.querySelector("#relay-gate-logout");
    if (logoutBtn) logoutBtn.textContent = t("logout");
    var stay = $("relay-gate-stay");
    if (stay) stay.checked = staySignedIn();
    /* La case « Rester connecté » de la section suit la même valeur (elle
       est masquée dans la modale, visible dans la page une fois déverrouillé). */
    var secStay = $("fame-pin-stay-signed-in");
    if (secStay) secStay.checked = staySignedIn();
    var stayLabel = $("relay-gate-stay-label");
    if (stayLabel) stayLabel.textContent = t("staySignedIn");
    var fpw = $("relay-gate-forgot-pw-label"); if (fpw) fpw.textContent = t("optionPassword");
    var fpin = $("relay-gate-forgot-pin-label"); if (fpin) fpin.textContent = t("optionPin");
    var rl = $("relay-gate-reconnect-link"); if (rl) rl.textContent = t("reconnectLink");
    var optLabels = [["relay-gate-opt-signup-label", "optionSignup"],
      ["relay-gate-opt-fingerprint-label", "optionFingerprint"],
      ["relay-gate-opt-beta-label", "optionBeta"],
      ["relay-gate-opt-vip-label", "optionVip"],
      ["relay-gate-opt-mypins-label", "optionMyPins"]];
    for (var oi = 0; oi < optLabels.length; oi++) {
      var ol = $(optLabels[oi][0]); if (ol) ol.textContent = t(optLabels[oi][1]);
    }
  }

  /* ---------- décoration compacte de la section FamePin (gate seul) ----------
     Icônes personne/cadenas sur courriel / mot de passe, PIN 1 + PIN 2 côte
     à côte, avance auto des cases v1/v2 (non câblées par fame-pin.js
     v1.1.1). L'œil mot de passe et la bascule « Créer un compte » viennent
     du gabarit (relay-gate.js, modèle §2) : le gate les câble seulement
     (wireTemplateLoginControls). Ne touche ni aux identifiants des champs,
     ni aux gestionnaires de fame-pin.js. */
  /* Enrobe un champ d'une icône (personne / cadenas). Si le champ est déjà
     dans un .fame-pin-field du gabarit (mot de passe + œil modèle §2), c'est
     le bloc entier qui est enrobé : l'œil du gabarit est conservé (aucun
     deuxième œil créé) et le bloc prend la classe relay-gate-field-eye pour
     la marge à droite. */
  function wrapFieldWithIcon(input, iconSvg, withEye) {
    if (!input || !input.parentNode) return;
    var field = input.parentNode;
    var host = (field.classList && field.classList.contains("fame-pin-field")) ? field : input;
    if (host.parentNode && host.parentNode.classList && host.parentNode.classList.contains("relay-gate-field")) return;
    var hasTemplateEye = !!(host.querySelector && host.querySelector(".fame-pin-eye"));
    var wrap = document.createElement("div");
    wrap.className = "relay-gate-field" + ((withEye || hasTemplateEye) ? " relay-gate-field-eye" : "");
    host.parentNode.insertBefore(wrap, host);
    wrap.appendChild(host);
    var ico = document.createElement("span");
    ico.className = "relay-gate-ico";
    ico.setAttribute("aria-hidden", "true");
    ico.innerHTML = iconSvg;
    wrap.insertBefore(ico, wrap.firstChild);
    if (withEye && !hasTemplateEye) {
      var eye = document.createElement("button");
      eye.type = "button";
      eye.className = "relay-gate-eye";
      eye.setAttribute("aria-label", t("showPassword"));
      eye.innerHTML = EYE_SVG;
      eye.addEventListener("click", function () {
        var show = input.type === "password";
        input.type = show ? "text" : "password";
        eye.innerHTML = show ? EYE_OFF_SVG : EYE_SVG;
        eye.setAttribute("aria-label", t(show ? "hidePassword" : "showPassword"));
      });
      wrap.appendChild(eye);
    }
  }
  function pairPinGroups(container) {
    if (!container || container.getAttribute("data-relay-paired")) return;
    var groups = container.querySelectorAll(".fame-pin-group");
    if (!groups.length) return;
    container.setAttribute("data-relay-paired", "1");
    var cols = [];
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      var label = g.previousElementSibling;
      var isLabel = !!(label && label.classList && label.classList.contains("fame-pin-group-label"));
      var col = document.createElement("div");
      col.className = "relay-gate-pin-col";
      g.parentNode.insertBefore(col, isLabel ? label : g);
      if (isLabel) col.appendChild(label);
      col.appendChild(g);
      cols.push(col);
    }
    for (var j = 0; j < cols.length; j += 2) {
      var row = document.createElement("div");
      row.className = "relay-gate-pin-row";
      cols[j].parentNode.insertBefore(row, cols[j]);
      row.appendChild(cols[j]);
      if (cols[j + 1]) row.appendChild(cols[j + 1]);
    }
  }
  function wirePinGroupAdvance(name) {
    var group = document.querySelector('[data-fame-pin-group="' + name + '"]');
    if (!group || group.getAttribute("data-relay-wired")) return;
    group.setAttribute("data-relay-wired", "1");
    var inputs = group.querySelectorAll("input.fame-pin-box");
    for (var i = 0; i < inputs.length; i++) {
      (function (inp, idx) {
        inp.addEventListener("input", function () {
          var v = inp.value.replace(/\D/g, "");
          inp.value = v.slice(-1);
          if (v && idx + 1 < inputs.length) inputs[idx + 1].focus();
        });
        inp.addEventListener("keydown", function (ev) {
          if (ev.key === "Backspace" && !inp.value && idx > 0) { ev.preventDefault(); inputs[idx - 1].focus(); inputs[idx - 1].value = ""; }
          if (ev.key === "ArrowLeft" && idx > 0) inputs[idx - 1].focus();
          if (ev.key === "ArrowRight" && idx + 1 < inputs.length) inputs[idx + 1].focus();
        });
      })(inputs[i], i);
    }
  }
  /* ---------- câblage des contrôles du gabarit modèle (§2) ----------
     Comme dans xchange-access-gate.js : l'œil mot de passe et la bascule
     « Créer un compte » sont câblés ICI (fame-pin.js ne les connaît pas).
     Une seule fois par élément (data-relay-wired) : la section survit aux
     montages/démontages, les gestionnaires aussi. */
  function wireTemplateLoginControls() {
    var eye = $("fame-pin-password-eye");
    var pw = $("fame-pin-password");
    if (eye && pw && !eye.getAttribute("data-relay-wired")) {
      eye.setAttribute("data-relay-wired", "1");
      eye.addEventListener("click", function () {
        var show = pw.type === "password";
        pw.type = show ? "text" : "password";
        eye.innerHTML = show ? EYE_OFF_SVG : EYE_SVG;
        eye.setAttribute("aria-pressed", show ? "true" : "false");
        eye.setAttribute("aria-label", t(show ? "hidePassword" : "showPassword"));
        try { pw.focus(); } catch (e) {}
      });
    }
    var toggle = $("fame-pin-create-toggle");
    var createPanel = $("fame-pin-create-account");
    if (toggle && createPanel && !toggle.getAttribute("data-relay-wired")) {
      toggle.setAttribute("data-relay-wired", "1");
      toggle.addEventListener("click", function () {
        var open = createPanel.hidden;
        createPanel.hidden = !open;
        toggle.setAttribute("aria-expanded", open ? "true" : "false");
        if (overlay) overlay.classList.toggle("relay-gate-signup-open", open);
        if (open) { var em = $("fame-pin-email-new"); if (em) em.focus(); }
      });
    }
    /* « Rester connecté » de la section : écrit la même clé que la case du
       gate ; le gestionnaire de la section (relay-gate.js) fait déjà cela,
       on ne fait que synchroniser l'état affiché ici. */
    if (overlay && createPanel) overlay.classList.toggle("relay-gate-signup-open", !createPanel.hidden);
  }
  function decoratePinSection() {
    if (!pinSection) return;
    wrapFieldWithIcon($("fame-pin-email"), PERSON_SVG, false);
    wrapFieldWithIcon($("fame-pin-password"), LOCK_SVG, false); // œil du gabarit, pas d'œil du gate
    wrapFieldWithIcon($("fame-pin-email-new"), PERSON_SVG, false);
    wrapFieldWithIcon($("fame-pin-password-new"), LOCK_SVG, false);
    wrapFieldWithIcon($("fame-pin-password-confirm"), LOCK_SVG, false);
    wrapFieldWithIcon($("fame-pin-reset-email"), PERSON_SVG, false);
    wireTemplateLoginControls();
    pairPinGroups($("fame-pin-verify"));
    pairPinGroups($("fame-pin-create")); // couvre aussi cur1/cur2 (bloc « PIN actuels »)
    wirePinGroupAdvance("v1");
    wirePinGroupAdvance("v2");
    prefillEmail();
  }

  function mountPinSection() {
    /* Visiteur frais : la section n'existe pas encore (relay-gate.js ne
       l'injecte qu'au clic ou sur session active). On l'injecte ici via
       l'injecteur Relay, puis on l'initialise — sinon la modale du gate
       s'ouvre vide, sans formulaire de connexion. */
    if (!$("fame-pin") && window.RelayGate && typeof window.RelayGate.injectSection === "function") {
      try { window.RelayGate.injectSection(); } catch (e) {}
      if (typeof window.RelayGate.initPin === "function") {
        try { window.RelayGate.initPin(); } catch (e) {}
      }
    }
    pinSection = $("fame-pin");
    if (!pinSection) return;
    if (!pinPlaceholder) {
      pinPlaceholder = document.createComment("relay-gate: fame-pin placeholder");
      pinSection.parentNode.insertBefore(pinPlaceholder, pinSection);
    }
    var slot = $("relay-gate-pin-slot");
    if (slot && pinSection.parentNode !== slot) slot.appendChild(pinSection);
    decoratePinSection();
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
      /* Correctif PIN-delai (2026-12-09) : la modale de verification des
         2 PIN (#fame-pin-modal-overlay, enfant direct de body) et son
         bouton flottant (#fame-pin-modal-open) ne sont JAMAIS desactives :
         sinon l'etape PIN s'ouvre avec des cases mortes - Steve ne peut
         pas taper ses 8 chiffres (fenetre effective 0 s, puis 2 s avec
         la boucle de re-desactivation). La modale n'a aucun minuteur :
         elle attend que la saisie soit terminee. */
      if (el.closest && el.closest("#fame-pin-modal-overlay")) continue;
      if (el.id === "fame-pin-modal-open") continue;
      if (disabled) { if (!el.disabled) { el.dataset.relayGateDisabled = "1"; el.disabled = true; } }
      else if (el.dataset.relayGateDisabled === "1") { delete el.dataset.relayGateDisabled; el.disabled = false; }
    }
  }

  function lock(reason) {
    locked = true;
    document.body.classList.add("relay-locked");
    buildOverlay();
    /* La section est montée AVANT de désactiver les contrôles hors boîte :
       sinon setControlsDisabled désactive aussi le formulaire de connexion
       lui-même (il n'est pas encore dans la boîte à ce moment-là) et plus
       personne ne peut taper son courriel ni cliquer « Se connecter ».
       C'était le cas avant ce correctif (vérifié en test DOM : courriel
       et bouton désactivés après lock()). */
    mountPinSection();
    setControlsDisabled(true);
    if (reason === "session-expired") {
      applyLabels("reconnect");
      setStatus(t("sessionExpired"), true);
    } else if (reason === "idle-expired") {
      applyLabels("reconnect");
      setStatus(t("idleExpired"), true);
    } else if (reason === "confirm") {
      applyLabels("confirm");
      setStatus(t("confirmStatus"), false);
    } else if (reason === "already-connected") {
      applyLabels("conflict");
      setStatus(t("alreadyConnected"), true);
    } else if (reason === "pin-required") {
      /* Double PIN créateur (Steve 22:26) : la boîte reste ouverte sur
         l'étape PIN, avec le message créateur (pas "pas connecté"). */
      applyLabels("login");
      setStatus(creatorMsg(), true);
    } else {
      applyLabels("login");
      setStatus(reason === "session-invalid" ? t("sessionInvalid") : reason === "server-down" ? t("serverDown") : "", true);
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

    /* Double PIN obligatoire — compte créateur (Steve, 2026-12-09 22:26) : après
     courriel + mot de passe, le compte créateur n'ouvre l'appli que si le
     double PIN est vérifié (FamePin.isElevated ; l'empreinte WebAuthn, là où
     câblée, élève aussi la session). Détection via GET /api/account/me/card
     derrière la session (badge "diamant", même test que les fiches
     *-creator.js) — jamais d'identifiant en dur (ni courriel, ni code, ni @).
     Sans contournement : appareil de confiance et session mémorisée passent
     par verify(), donc par ce même contrôle. Comptes non créateurs :
     comportement inchangé. Contrôle appliqué seulement à l'ouverture (gate
     verrouillé) : une fois l'appli ouverte, les re-vérifications périodiques
     ne redemandent pas le PIN. Aucun changement serveur, aucun changement à
     fame-pin.js. */
  var creatorCardCache = { email: "", token: "", card: null };
  var creatorPinPending = null;
  function creatorIsDiamond(d) { return !!(d && typeof d.badge === "string" && d.badge.trim().toLowerCase() === "diamant"); }
  function creatorMsg() {
    var en = (document.documentElement.lang || "fr").slice(0, 2) === "en";
    return en ? "Creator account: double PIN required to open Relay. If your PINs are not set yet, set them below, then verify them."
      : "Compte créateur : double PIN obligatoire pour ouvrir Relay. Si vos PIN ne sont pas encore définis, définissez-les ci-dessous, puis vérifiez-les.";
  }
  function creatorHeaders(pin) { try { return (pin.authHeaders && pin.authHeaders()) || {}; } catch (e) { return {}; } }
  function creatorCard(pin, email) {
    var h = creatorHeaders(pin), tok = h["X-Login-Session"] || "";
    if (creatorCardCache.card && creatorCardCache.email === email && creatorCardCache.token === tok) return Promise.resolve(creatorCardCache.card);
    return fetch(SERVER + "/api/account/me/card", { headers: h })
      .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); })
      .then(function (res) {
        if (res.status === 401 || res.status === 404) return "invalid";
        if (!res.ok || !res.data) return "down";
        creatorCardCache = { email: email, token: tok, card: res.data };
        return res.data;
      })
      .catch(function () { return "down"; });
  }
  function creatorFocusPin() {
    try {
      var ov = document.getElementById("fame-pin-modal-overlay");
      if (ov && !ov.hidden && ov.getClientRects().length > 0) return; /* modale visible : le focus y est déjà */
      var box = document.querySelector('[data-fame-pin-group="v1"] input.fame-pin-box');
      if (box) box.focus();
    } catch (e) {}
  }
  /* Renvoie "open" | "need-pin" | "invalid" | "down". */
  function creatorPinGate(pin, email) {
    if (creatorPinPending) return creatorPinPending;
    var p = creatorCard(pin, email).then(function (card) {
      if (card === "invalid" || card === "down") return card;
      if (!creatorIsDiamond(card)) return "open"; /* non créateur : inchangé */
      if (pin.isElevated && pin.isElevated()) return "open";
      if (!pin.elevate) { lock("pin-required"); setStatus(creatorMsg(), true); return "need-pin"; }
      lock("pin-required");
      setStatus(creatorMsg(), true);
      var pr;
      try { pr = pin.elevate("connexion créateur"); } catch (e) { return "need-pin"; }
      setTimeout(creatorFocusPin, 120);
      return Promise.resolve(pr).then(function (ok) {
        try { if (pin.closePinBox) pin.closePinBox(); } catch (e) {}
        return ok ? "open" : "need-pin";
      }).catch(function () {
        try { if (pin.closePinBox) pin.closePinBox(); } catch (e) {}
        return "need-pin";
      });
    });
    creatorPinPending = p;
    p.then(function () { creatorPinPending = null; }, function () { creatorPinPending = null; });
    return p;
  }

function verify(openIfLocked) {
    var pin = pinApi();
    if (!pin || !pin.isLoggedIn) return Promise.resolve("pending");
    if (!pin.isLoggedIn()) { lockForLoggedOut(); return Promise.resolve("need-login"); }
    var email = (pin.getEmail && pin.getEmail()) || "";
    var headers = (pin.authHeaders && pin.authHeaders()) || {};
    /* Cache client v1.0.0 (fame-cache.js, 8 déc. 2026) : le statut PIN est
       mis en cache 10 min et les appels simultanés sont dédupliqués — le
       gate et FamePin partagent la même vérification au lieu d'en faire
       deux. Les vérifications manuelles (openIfLocked) forcent une
       lecture fraîche ; les vérifications périodiques utilisent le cache.
       Sans fame-cache.js, repli sur l'appel direct (comportement d'avant). */
    var pinStatusPromise = (window.FameCache && FameCache.getPinStatus)
      ? FameCache.getPinStatus(email, headers, openIfLocked)
      : fetch(SERVER + "/api/pin/status?email=" + encodeURIComponent(email), { headers: headers })
          .then(function (r) { return r.json().catch(function () { return null; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; }); });
    return pinStatusPromise
      .then(function (res) {
        verifiedOnce = true;
        if (res.ok && res.data && typeof res.data.role === "string") {
          // Une seule connexion par compte : la 2e est REFUSÉE.
          if (!acquireLock(email)) {
            conflictEmail = normEmail(email);
            var p2 = pinApi();
            if (p2 && typeof p2.logout === "function") { try { p2.logout(); } catch (e) {} }
            lock("already-connected");
            return "already-connected";
          }
          currentEmail = normEmail(email);
          rememberEmail(currentEmail);
          var td = trusted(); if (td) td.noteVerified(email, res.data.role);
          /* Double PIN créateur (Steve 22:26) : à l'ouverture seulement
             (locked) — une fois l'appli ouverte, les re-vérifications
             périodiques ne redemandent pas le PIN. */
          if (!locked) { unlock(); return "open"; }
          return creatorPinGate(pin, email).then(function (st) {
            if (st === "open") { unlock(); return "open"; }
            if (st === "invalid") { lock("session-invalid"); return "session-invalid"; }
            if (st === "down") { lock("server-down"); return "server-down"; }
            return "need-pin"; /* créateur, PIN non vérifié : la boîte reste ouverte sur l'étape PIN */
          });
        }
        if (res.status === 401 || res.status === 404) {
          var td = trusted(); if (td) { td.clearMirror(); td.noteLocked(); }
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
      // Appareil de confiance de Steve : vérification automatique à l'ouverture, sans boîte manuelle.
      var td = trusted();
      if (td && td.isTrustedDevice()) { verify(true); return; }
      // « Rester connecté » décoché : pas de reprise — déconnexion et
      // formulaire complet à la prochaine ouverture (le gestionnaire
      // fame-pin:logout relance verify() qui affiche la boîte complète).
      // L'appareil de confiance de Steve n'est jamais concerné (ci-dessus).
      if (!staySignedIn()) {
        try { if (typeof pin.logout === "function") pin.logout(); } catch (e) {}
        return;
      }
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
    if (ev.target.closest && ev.target.closest("#fame-pin-modal-overlay")) return; // clics dans la modale PIN : jamais interceptes (sinon « Verifier mes PIN » ne repond pas)
    if (ev.target.id === "fame-pin-modal-open") return;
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
    var td = trusted(); if (td) td.init({ app: APP }); // appareil de confiance : enregistrement + restauration du miroir de session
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
    document.addEventListener("fame-pin:verified", function () { setTimeout(function () { verify(true); }, 300); });
    document.addEventListener("fame-pin:pins-set", function () { setTimeout(function () { verify(true); }, 300); });
    document.addEventListener("fame-pin:logout", function () { creatorCardCache = { email: "", token: "", card: null }; });
    document.addEventListener("fame-pin:login", function () {
      /* Comme XchanGe : le mot de passe est remasqué après connexion. */
      var eye = $("fame-pin-password-eye"), pw = $("fame-pin-password");
      if (pw) pw.type = "password";
      if (eye) { eye.innerHTML = EYE_SVG; eye.setAttribute("aria-pressed", "false"); eye.setAttribute("aria-label", t("showPassword")); }
      try { rememberEmail(pinApi() && pinApi().getEmail && pinApi().getEmail()); } catch (e) {}
      setTimeout(function () { verify(true); }, 300);
    });
    document.addEventListener("fame-pin:logout", function () {
      var td = trusted();
      if (td && td.handleLogoutEvent()) { setTimeout(function () { verify(true); }, 400); return; } // appareil de confiance : la déconnexion est annulée, on revérifie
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
      lastServerVerifyAt = Date.now(); verify(false);
    });
        /* Phase 0.1 (2026-12-08) — sondage PIN allege : le minuteur fixe
       a 60 s est remplace. Onglet visible : la verification serveur
       part sur activite seulement (serverCheckOnActivity, au plus
       1x / 5 min). Onglet masque : 1 verification / 5 min. */
    setInterval(function () {
      if (!document.hidden) return; // onglet visible : l'activite pilote la verification
      periodicServerCheck();
    }, VERIFY_IDLE_MS);
    // Battement de cœur du verrou une-seule-connexion + reprise si cédé.
    setInterval(heartbeatLock, LOCK_HEARTBEAT_MS);
    // Les contrôles créés après le verrouillage (listes rendues en JS…)
    // sont désactivés eux aussi tant que le verrou est actif.
    setInterval(function () { if (locked) setControlsDisabled(true); }, 2000);
    document.addEventListener("pointerdown", function () { touchActivity(false); serverCheckOnActivity(); });
    document.addEventListener("keydown", function () { touchActivity(false); serverCheckOnActivity(); });
    document.addEventListener("submit", function () { touchActivity(true); serverCheckOnActivity(); });
    window.addEventListener("pagehide", releaseLock);
    window.addEventListener("beforeunload", releaseLock);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
