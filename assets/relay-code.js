/* Relay — code identifiant numéroté (v1.3.56, staging).
 *
 * Chaque compte Relay possède un code à 10 chiffres (1000000000-9999999999),
 * unique et persistant, attribué par le serveur fame-server
 * (table relay_user_codes, endpoints /api/relay/me/code et
 * /api/relay/lookup). Le code sert à se retrouver entre utilisateurs,
 * comme un numéro de téléphone : il n'expose ni courriel ni mot de
 * passe. Il s'ajoute EN PLUS des options existantes (contacts,
 * canaux) : rien n'est remplacé.
 *
 * Ce fichier ne fait qu'ajouter : affichage du code dans #mon-compte
 * (+ bouton copier), recherche par code dans #sec-inbox, ouverture
 * d'un fil local (localStorage, clé relay-threads-v1, gardé dans ce
 * navigateur seulement — aucun envoi simulé, compositeur toujours
 * bloqué tant qu'aucun compte de messagerie n'est connecté).
 * FR + EN : data-fr/data-en dans le HTML, t() ici pour les textes
 * générés en JavaScript.
 */
(function () {
  'use strict';

  var THREADS_KEY = 'relay-threads-v1';
  var CODE_RE = /^[1-9][0-9]{9}$/;
  var SERVER_FALLBACK = 'https://fame-server.thastevefame.workers.dev';

  var lastLookup = null; // { relay_code, display_name } — dernier résultat affiché.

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

  function displayNameOf(person) {
    var n = person && typeof person.display_name === 'string' ? person.display_name.trim() : '';
    return n || t('Utilisateur Relay', 'Relay user');
  }

  /* --- Mon code (profil, #mon-compte) --- */
  var codeLine = null, codeVal = null, copyBtn = null;

  function showMyCode(code) {
    if (!codeLine) return;
    codeLine.hidden = false;
    if (codeVal) codeVal.textContent = code;
    if (copyBtn) copyBtn.disabled = false;
  }
  function showMyCodeUnavailable() {
    if (!codeLine) return;
    codeLine.hidden = false;
    if (codeVal) codeVal.textContent = t('Indisponible pour le moment', 'Unavailable right now');
    if (copyBtn) copyBtn.disabled = true;
  }
  function hideMyCode() {
    if (!codeLine) return;
    codeLine.hidden = true;
  }

  function refreshMyCode() {
    if (!loggedIn()) { hideMyCode(); return; }
    var token = loginToken();
    if (!token) { hideMyCode(); return; }
    fetch(serverBase() + '/api/relay/me/code', { headers: { 'X-Login-Session': token } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) {
        if (d && typeof d.relay_code === 'string' && CODE_RE.test(d.relay_code)) showMyCode(d.relay_code);
        else showMyCodeUnavailable();
      })
      .catch(function () { showMyCodeUnavailable(); });
  }

  function copyMyCode() {
    var code = codeVal ? codeVal.textContent.trim() : '';
    if (!code || !CODE_RE.test(code)) { toast(t('Aucun code à copier pour le moment.', 'No code to copy right now.')); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () {
        toast(t('Code Relay copié : ', 'Relay code copied: ') + code);
      }, function () {
        toast(t('Copie impossible dans ce navigateur — sélectionnez le code à la main.', 'Copy failed in this browser — select the code manually.'));
      });
    } else {
      toast(t('Copie automatique indisponible — sélectionnez le code à la main.', 'Automatic copy unavailable — select the code manually.'));
    }
  }

  /* --- Fils locaux (cet appareil seulement) --- */
  function loadThreads() {
    try {
      var raw = localStorage.getItem(THREADS_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function saveThreads(list) {
    try { localStorage.setItem(THREADS_KEY, JSON.stringify(list)); } catch (e) { /* stockage local indisponible */ }
  }
  function upsertThread(person) {
    var list = loadThreads();
    var found = null;
    list.forEach(function (th) { if (th.relay_code === person.relay_code) found = th; });
    if (found) {
      found.display_name = person.display_name || found.display_name || null;
      found.updated_at = new Date().toISOString();
    } else {
      list.unshift({ relay_code: person.relay_code, display_name: person.display_name || null, created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    }
    saveThreads(list);
    return list;
  }

  function renderThreads() {
    var convList = document.getElementById('conv-list');
    if (!convList) return;
    var list = loadThreads();
    Array.prototype.forEach.call(convList.querySelectorAll('[data-relay-thread]'), function (el) { el.remove(); });
    var empty = convList.querySelector('.empty');
    if (!list.length) { if (empty) empty.style.display = ''; return; }
    if (empty) empty.style.display = 'none';
    list.forEach(function (th) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'relay-thread-row';
      row.setAttribute('data-relay-thread', th.relay_code);
      var name = document.createElement('b');
      name.textContent = displayNameOf(th);
      var code = document.createElement('span');
      code.textContent = t('Code Relay ', 'Relay code ') + th.relay_code;
      row.appendChild(name);
      row.appendChild(code);
      row.addEventListener('click', function () { openThread(th); });
      convList.appendChild(row);
    });
  }

  function openThread(person) {
    var name = displayNameOf(person);
    var chatName = document.getElementById('chat-name');
    var chatSub = document.getElementById('chat-sub');
    var chatAvatar = document.getElementById('chat-avatar');
    var messages = document.getElementById('messages');
    if (chatName) chatName.textContent = name;
    if (chatSub) chatSub.textContent = t('Code Relay ', 'Relay code ') + person.relay_code + ' — ' + t('fil gardé dans ce navigateur seulement', 'thread kept in this browser only');
    if (chatAvatar) chatAvatar.textContent = name.charAt(0).toUpperCase();
    if (messages) {
      messages.replaceChildren();
      var empty = document.createElement('div');
      empty.className = 'empty';
      var strong = document.createElement('strong');
      strong.textContent = t('Aucun message pour le moment', 'No messages yet');
      var p = document.createElement('p');
      p.textContent = t('Ce fil est vide : aucun message réel n\'a été échangé. La messagerie Relay entre utilisateurs arrivera avec le serveur Relay sécurisé — pour l\'instant, copiez le code et retrouvez-vous dans le service de votre choix.', 'This thread is empty: no real messages have been exchanged. Relay messaging between users will come with the secure Relay server — for now, copy the code and meet in the service of your choice.');
      empty.appendChild(strong);
      empty.appendChild(p);
      messages.appendChild(empty);
    }
    var chat = document.getElementById('chat');
    if (chat && chat.scrollIntoView) chat.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* --- Recherche par code --- */
  function renderResult(person) {
    var box = document.getElementById('relay-code-result');
    if (!box) return;
    box.replaceChildren();
    var card = document.createElement('div');
    card.className = 'relay-code-result-card';
    var name = document.createElement('b');
    name.textContent = displayNameOf(person);
    var code = document.createElement('span');
    code.textContent = t('Code Relay ', 'Relay code ') + person.relay_code;
    var note = document.createElement('span');
    note.className = 'saved-at';
    note.textContent = t('Seul le nom affiché et le code sont visibles — ni courriel, ni téléphone.', 'Only the display name and code are shown — no email, no phone number.');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn primary';
    btn.textContent = t('Démarrer une conversation', 'Start a conversation');
    btn.addEventListener('click', function () {
      upsertThread(person);
      renderThreads();
      openThread(person);
      toast(t('Conversation ouverte avec ', 'Conversation opened with ') + displayNameOf(person));
    });
    card.appendChild(name);
    card.appendChild(code);
    card.appendChild(note);
    card.appendChild(btn);
    box.appendChild(card);
  }

  function renderResultError(msg) {
    var box = document.getElementById('relay-code-result');
    if (!box) return;
    box.replaceChildren();
    var p = document.createElement('p');
    p.className = 'relay-code-error';
    p.textContent = msg;
    box.appendChild(p);
  }

  function doLookup() {
    var input = document.getElementById('relay-code-input');
    if (!input) return;
    var code = input.value.replace(/\D/g, '').slice(0, 10);
    input.value = code;
    if (!CODE_RE.test(code)) {
      renderResultError(t('Code invalide — entrez 10 chiffres, de 1000000000 à 9999999999.', 'Invalid code — enter 10 digits, from 1000000000 to 9999999999.'));
      return;
    }
    if (!loggedIn()) {
      renderResultError(t('Connectez-vous pour rechercher un code Relay.', 'Sign in to search for a Relay code.'));
      return;
    }
    var token = loginToken();
    if (!token) {
      renderResultError(t('Session introuvable — reconnectez-vous.', 'Session not found — please sign in again.'));
      return;
    }
    renderResultError(t('Recherche en cours…', 'Searching…'));
    fetch(serverBase() + '/api/relay/lookup?code=' + encodeURIComponent(code), { headers: { 'X-Login-Session': token } })
      .then(function (r) {
        if (r.status === 400) throw { kind: 'bad' };
        if (r.status === 401) throw { kind: 'auth' };
        if (r.status === 404) throw { kind: 'notfound' };
        if (!r.ok) throw { kind: 'http' };
        return r.json();
      })
      .then(function (d) {
        if (!d || typeof d.relay_code !== 'string') throw { kind: 'http' };
        lastLookup = { relay_code: d.relay_code, display_name: (typeof d.display_name === 'string' ? d.display_name : null) };
        renderResult(lastLookup);
      })
      .catch(function (err) {
        var kind = err && err.kind;
        if (kind === 'bad') renderResultError(t('Code invalide — entrez 10 chiffres, de 1000000000 à 9999999999.', 'Invalid code — enter 10 digits, from 1000000000 to 9999999999.'));
        else if (kind === 'auth') renderResultError(t('Session expirée — reconnectez-vous pour rechercher.', 'Session expired — please sign in again to search.'));
        else if (kind === 'notfound') renderResultError(t('Aucun utilisateur Relay avec le code ', 'No Relay user with code ') + code + '.');
        else renderResultError(t('Serveur injoignable — réessayez plus tard.', 'Server unreachable — please try again later.'));
      });
  }

  /* --- Initialisation --- */
  function init() {
    codeLine = document.getElementById('mon-compte-code');
    codeVal = document.getElementById('mon-compte-code-val');
    copyBtn = document.getElementById('mon-compte-code-copy');
    if (copyBtn) copyBtn.addEventListener('click', copyMyCode);
    var searchBtn = document.getElementById('relay-code-search');
    if (searchBtn) searchBtn.addEventListener('click', doLookup);
    var input = document.getElementById('relay-code-input');
    if (input) input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); doLookup(); } });
    // Changement de langue FR/EN : réafficher les textes générés.
    ['relay-lang-fr', 'relay-lang-en'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () {
        setTimeout(function () {
          if (lastLookup) renderResult(lastLookup);
          renderThreads();
        }, 0);
      });
    });
    renderThreads();
    refreshMyCode();
    document.addEventListener('fame-pin:login', refreshMyCode);
    document.addEventListener('fame-pin:logout', function () { hideMyCode(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
