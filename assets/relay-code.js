/* Relay — numéro unique à 10 chiffres + messagerie serveur (v1.3.73, staging).
 *
 * UN SEUL NUMÉRO À RETENIR : chaque compte Relay possède un numéro à
 * 10 chiffres (1000000000-9999999999), unique et persistant, attribué par
 * le serveur fame-server (table user_codes, endpoints /api/relay/me/code
 * et /api/relay/lookup). Ce numéro est affiché sur la carte client
 * (#relay-creator-card, « Fiche client ») avec un bouton copier, et dans
 * #mon-compte. Pour contacter quelqu'un, on tape ce seul numéro — pas
 * d'identifiant supplémentaire, pas de recherche compliquée.
 *
 * Ce fichier ajoute :
 * - affichage du numéro dans #mon-compte (+ bouton copier),
 * - recherche par numéro dans #sec-inbox, ouverture du fil,
 * - messagerie serveur : GET /api/relay/threads (mes conversations),
 *   GET /api/relay/messages?with=<numéro> (lecture, déchiffrement serveur),
 *   POST /api/relay/messages (envoi, chiffré AES-256-GCM côté serveur).
 *   Le compositeur s'active seulement quand un fil serveur est ouvert ;
 *   sinon il reste un brouillon local désactivé (rien n'est simulé).
 * - fils locaux (localStorage, clé relay-threads-v1, gardés dans ce
 *   navigateur seulement) en repli quand on n'est pas connecté.
 * FR + EN : data-fr/data-en dans le HTML, t() ici pour les textes
 * générés en JavaScript.
 */
(function () {
  'use strict';

  var THREADS_KEY = 'relay-threads-v1';
  var CODE_RE = /^[1-9][0-9]{9}$/;
  var SERVER_FALLBACK = 'https://fame-server.thastevefame.workers.dev';
  var POLL_MS = 20000;
  var MAX_TEXT = 2000;

  var lastLookup = null; // { relay_code, display_name } — dernier résultat affiché.
  var serverThread = null; // { relay_code, display_name } — fil serveur ouvert.
  var pollTimer = null;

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

  function timeOf(iso) {
    try {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return '';
      return d.toLocaleTimeString(isEnglish() ? 'en-CA' : 'fr-CA', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  /* --- Mon numéro (profil, #mon-compte) --- */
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
    if (!code || !CODE_RE.test(code)) { toast(t('Aucun numéro à copier pour le moment.', 'No number to copy right now.')); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () {
        toast(t('Numéro Relay copié : ', 'Relay number copied: ') + code);
      }, function () {
        toast(t('Copie impossible dans ce navigateur — sélectionnez le numéro à la main.', 'Copy failed in this browser — select the number manually.'));
      });
    } else {
      toast(t('Copie automatique indisponible — sélectionnez le numéro à la main.', 'Automatic copy unavailable — select the number manually.'));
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

  function threadRow(person, server) {
    var row = document.createElement('button');
    row.type = 'button';
    row.className = 'relay-thread-row';
    if (server) row.setAttribute('data-server-thread', person.relay_code);
    else row.setAttribute('data-relay-thread', person.relay_code);
    var name = document.createElement('b');
    name.textContent = displayNameOf(person);
    var code = document.createElement('span');
    code.textContent = t('Numéro Relay ', 'Relay number ') + person.relay_code;
    row.appendChild(name);
    row.appendChild(code);
    if (server && typeof person.unread === 'number' && person.unread > 0) {
      var badge = document.createElement('span');
      badge.className = 'relay-unread';
      badge.textContent = String(person.unread);
      row.appendChild(badge);
    }
    if (server && typeof person.last_message === 'string' && person.last_message) {
      var preview = document.createElement('span');
      preview.className = 'relay-preview';
      preview.textContent = person.last_message;
      row.appendChild(preview);
    }
    return row;
  }

  function renderThreads() {
    var convList = document.getElementById('conv-list');
    if (!convList) return;
    var list = loadThreads();
    Array.prototype.forEach.call(convList.querySelectorAll('[data-relay-thread]'), function (el) { el.remove(); });
    var empty = convList.querySelector('.empty');
    var hasServer = convList.querySelectorAll('[data-server-thread]').length > 0;
    if (!list.length && !hasServer) { if (empty) empty.style.display = ''; return; }
    if (empty) empty.style.display = 'none';
    list.forEach(function (th) {
      var row = threadRow(th, false);
      row.addEventListener('click', function () { openThread(th); });
      convList.appendChild(row);
    });
  }

  function openThread(person) {
    closeServerThread();
    var name = displayNameOf(person);
    var chatName = document.getElementById('chat-name');
    var chatSub = document.getElementById('chat-sub');
    var chatAvatar = document.getElementById('chat-avatar');
    var messages = document.getElementById('messages');
    if (chatName) chatName.textContent = name;
    if (chatSub) chatSub.textContent = t('Numéro Relay ', 'Relay number ') + person.relay_code + ' — ' + t('fil gardé dans ce navigateur seulement', 'thread kept in this browser only');
    if (chatAvatar) chatAvatar.textContent = name.charAt(0).toUpperCase();
    if (messages) {
      messages.replaceChildren();
      var empty = document.createElement('div');
      empty.className = 'empty';
      var strong = document.createElement('strong');
      strong.textContent = t('Aucun message pour le moment', 'No messages yet');
      var p = document.createElement('p');
      p.textContent = t('Ce fil est vide : aucun message réel n\'a été échangé. La messagerie Relay entre utilisateurs arrivera avec le serveur Relay sécurisé — pour l\'instant, copiez le numéro et retrouvez-vous dans le service de votre choix.', 'This thread is empty: no real messages have been exchanged. Relay messaging between users will come with the secure Relay server — for now, copy the number and meet in the service of your choice.');
      empty.appendChild(strong);
      empty.appendChild(p);
      messages.appendChild(empty);
    }
    var chat = document.getElementById('chat');
    if (chat && chat.scrollIntoView) chat.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /* --- Messagerie serveur (fil réel, chiffré) --- */
  var composerForm = null, composerInput = null, composerSend = null, composerNote = null, composerPlaceholder = '';

  function setComposerEnabled(enabled) {
    if (!composerForm) return;
    if (composerSend) {
      composerSend.disabled = !enabled;
      composerSend.title = enabled ? t('Envoyer', 'Send') : t('Envoi réel désactivé : aucun compte de messagerie n\'est connecté', 'Real sending disabled: no messaging account is connected');
    }
    if (composerInput) {
      composerInput.placeholder = enabled ? t('Écrivez un message…', 'Write a message…') : composerPlaceholder;
    }
    if (composerNote) composerNote.style.display = enabled ? 'none' : '';
  }

  function stopPolling() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  }

  function closeServerThread() {
    stopPolling();
    serverThread = null;
    setComposerEnabled(false);
  }

  function renderServerMessages(person, messages) {
    var box = document.getElementById('messages');
    if (!box) return;
    var atBottom = true;
    try { atBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 80; } catch (e) { /* ignore */ }
    box.replaceChildren();
    if (!messages || !messages.length) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      var strong = document.createElement('strong');
      strong.textContent = t('Aucun message pour le moment', 'No messages yet');
      var p = document.createElement('p');
      p.textContent = t('Démarrez la conversation — écrivez votre premier message ci-dessous.', 'Start the conversation — write your first message below.');
      empty.appendChild(strong);
      empty.appendChild(p);
      box.appendChild(empty);
      return;
    }
    messages.forEach(function (m) {
      var div = document.createElement('div');
      div.className = 'relay-msg ' + (m.mine ? 'mine' : 'theirs');
      var text = document.createElement('span');
      text.textContent = (typeof m.text === 'string' && m.text) ? m.text : t('(message illisible)', '(unreadable message)');
      var time = document.createElement('time');
      time.textContent = timeOf(m.created_at);
      div.appendChild(text);
      div.appendChild(time);
      box.appendChild(div);
    });
    if (atBottom) { try { box.scrollTop = box.scrollHeight; } catch (e) { /* ignore */ } }
  }

  function renderServerError(msg) {
    var box = document.getElementById('messages');
    if (!box) return;
    box.replaceChildren();
    var p = document.createElement('p');
    p.className = 'relay-code-error';
    p.textContent = msg;
    box.appendChild(p);
  }

  function loadServerMessages(person, silent) {
    var token = loginToken();
    if (!token) return Promise.resolve(false);
    return fetch(serverBase() + '/api/relay/messages?with=' + encodeURIComponent(person.relay_code) + '&limit=50', { headers: { 'X-Login-Session': token } })
      .then(function (r) {
        if (r.status === 401) throw { kind: 'auth' };
        if (!r.ok) throw { kind: 'http' };
        return r.json();
      })
      .then(function (d) {
        if (!d || !Array.isArray(d.messages)) throw { kind: 'http' };
        renderServerMessages(person, d.messages);
        return true;
      })
      .catch(function (err) {
        if (!silent) {
          if (err && err.kind === 'auth') renderServerError(t('Session expirée — reconnectez-vous pour lire ce fil.', 'Session expired — please sign in again to read this thread.'));
          else renderServerError(t('Serveur injoignable — réessayez plus tard.', 'Server unreachable — please try again later.'));
        }
        return false;
      });
  }

  function startPolling() {
    stopPolling();
    pollTimer = setInterval(function () {
      if (!serverThread) { stopPolling(); return; }
      if (document.visibilityState && document.visibilityState !== 'visible') return;
      if (!loggedIn()) { closeServerThread(); return; }
      loadServerMessages(serverThread, true);
    }, POLL_MS);
  }

  function openServerThread(person) {
    serverThread = { relay_code: person.relay_code, display_name: person.display_name || null };
    var name = displayNameOf(person);
    var chatName = document.getElementById('chat-name');
    var chatSub = document.getElementById('chat-sub');
    var chatAvatar = document.getElementById('chat-avatar');
    var messages = document.getElementById('messages');
    if (chatName) chatName.textContent = name;
    if (chatSub) chatSub.textContent = t('Numéro Relay ', 'Relay number ') + person.relay_code + ' — ' + t('fil serveur chiffré', 'encrypted server thread');
    if (chatAvatar) chatAvatar.textContent = name.charAt(0).toUpperCase();
    if (messages) {
      messages.replaceChildren();
      var loading = document.createElement('div');
      loading.className = 'empty';
      var strong = document.createElement('strong');
      strong.textContent = t('Chargement des messages…', 'Loading messages…');
      loading.appendChild(strong);
      messages.appendChild(loading);
    }
    setComposerEnabled(true);
    loadServerMessages(serverThread, false).then(function (ok) {
      if (ok) startPolling();
      else setComposerEnabled(false);
    });
    var chat = document.getElementById('chat');
    if (chat && chat.scrollIntoView) chat.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function refreshServerThreads() {
    var convList = document.getElementById('conv-list');
    if (!convList) return;
    if (!loggedIn()) {
      Array.prototype.forEach.call(convList.querySelectorAll('[data-server-thread]'), function (el) { el.remove(); });
      renderThreads();
      return;
    }
    var token = loginToken();
    if (!token) return;
    fetch(serverBase() + '/api/relay/threads', { headers: { 'X-Login-Session': token } })
      .then(function (r) { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then(function (d) {
        Array.prototype.forEach.call(convList.querySelectorAll('[data-server-thread]'), function (el) { el.remove(); });
        var list = (d && Array.isArray(d.threads)) ? d.threads : [];
        var empty = convList.querySelector('.empty');
        if (list.length) {
          if (empty) empty.style.display = 'none';
          // Les fils serveur en premier, avant les fils locaux.
          var firstLocal = convList.querySelector('[data-relay-thread]');
          list.forEach(function (th) {
            var row = threadRow(th, true);
            row.addEventListener('click', function () { openServerThread(th); });
            if (firstLocal) convList.insertBefore(row, firstLocal);
            else convList.appendChild(row);
          });
        } else {
          renderThreads();
        }
      })
      .catch(function () { renderThreads(); });
  }

  function sendServerMessage(e) {
    if (e && e.preventDefault) e.preventDefault();
    if (!serverThread) return;
    var text = composerInput ? composerInput.value.trim() : '';
    if (!text) return;
    if (text.length > MAX_TEXT) {
      toast(t('Message trop long (2000 caractères maximum).', 'Message too long (2000 characters maximum).'));
      return;
    }
    var token = loginToken();
    if (!token) {
      toast(t('Session introuvable — reconnectez-vous.', 'Session not found — please sign in again.'));
      return;
    }
    if (composerSend) composerSend.disabled = true;
    fetch(serverBase() + '/api/relay/messages', {
      method: 'POST',
      headers: { 'X-Login-Session': token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ to_code: serverThread.relay_code, text: text }),
    })
      .then(function (r) {
        if (r.status === 401) throw { kind: 'auth' };
        if (r.status === 404) throw { kind: 'notfound' };
        if (r.status === 503) throw { kind: 'unavailable' };
        if (!r.ok) throw { kind: 'http' };
        return r.json();
      })
      .then(function () {
        if (composerInput) composerInput.value = '';
        return loadServerMessages(serverThread, true);
      })
      .then(function () { refreshServerThreads(); })
      .catch(function (err) {
        var kind = err && err.kind;
        if (kind === 'auth') toast(t('Session expirée — reconnectez-vous pour envoyer.', 'Session expired — please sign in again to send.'));
        else if (kind === 'notfound') toast(t('Ce numéro n’existe plus.', 'This number no longer exists.'));
        else if (kind === 'unavailable') toast(t('Messagerie indisponible pour le moment — réessayez plus tard.', 'Messaging unavailable right now — please try again later.'));
        else toast(t('Envoi impossible — réessayez plus tard.', 'Could not send — please try again later.'));
      })
      .finally(function () {
        if (composerSend && serverThread) composerSend.disabled = false;
      });
  }

  /* --- Recherche par numéro --- */
  function renderResult(person) {
    var box = document.getElementById('relay-code-result');
    if (!box) return;
    box.replaceChildren();
    var card = document.createElement('div');
    card.className = 'relay-code-result-card';
    var name = document.createElement('b');
    name.textContent = displayNameOf(person);
    var code = document.createElement('span');
    code.textContent = t('Numéro Relay ', 'Relay number ') + person.relay_code;
    var note = document.createElement('span');
    note.className = 'saved-at';
    note.textContent = t('Seul le nom affiché et le numéro sont visibles — ni courriel, ni téléphone.', 'Only the display name and number are shown — no email, no phone number.');
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn primary';
    btn.textContent = t('Démarrer une conversation', 'Start a conversation');
    btn.addEventListener('click', function () {
      upsertThread(person);
      renderThreads();
      openServerThread(person);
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
      renderResultError(t('Numéro invalide — entrez 10 chiffres, de 1000000000 à 9999999999.', 'Invalid number — enter 10 digits, from 1000000000 to 9999999999.'));
      return;
    }
    if (!loggedIn()) {
      renderResultError(t('Connectez-vous pour rechercher un numéro Relay.', 'Sign in to search for a Relay number.'));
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
        if (kind === 'bad') renderResultError(t('Numéro invalide — entrez 10 chiffres, de 1000000000 à 9999999999.', 'Invalid number — enter 10 digits, from 1000000000 to 9999999999.'));
        else if (kind === 'auth') renderResultError(t('Session expirée — reconnectez-vous pour rechercher.', 'Session expired — please sign in again to search.'));
        else if (kind === 'notfound') renderResultError(t('Aucun utilisateur Relay avec le numéro ', 'No Relay user with number ') + code + '.');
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
    // Compositeur : brouillon local par défaut, envoi serveur quand un fil
    // serveur est ouvert.
    composerForm = document.getElementById('composer');
    composerInput = document.getElementById('input');
    composerNote = composerForm ? composerForm.querySelector('.saved-at') : null;
    composerSend = composerForm ? composerForm.querySelector('button[type="submit"]') : null;
    if (composerInput) composerPlaceholder = composerInput.placeholder || '';
    if (composerForm) composerForm.addEventListener('submit', sendServerMessage);
    // Changement de langue FR/EN : réafficher les textes générés.
    ['relay-lang-fr', 'relay-lang-en'].forEach(function (id) {
      var b = document.getElementById(id);
      if (b) b.addEventListener('click', function () {
        setTimeout(function () {
          if (lastLookup) renderResult(lastLookup);
          renderThreads();
          refreshServerThreads();
        }, 0);
      });
    });
    renderThreads();
    refreshMyCode();
    refreshServerThreads();
    document.addEventListener('fame-pin:login', function () { refreshMyCode(); refreshServerThreads(); });
    document.addEventListener('fame-pin:logout', function () { hideMyCode(); closeServerThread(); renderThreads(); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
