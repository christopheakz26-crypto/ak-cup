/*
 * AK Cup — communication avec l'API Google Apps Script.
 * Sans URL configurée, bascule sur le mode démonstration (js/demo.js).
 */
(function () {
  'use strict';

  var AK = window.AK = window.AK || {};
  var conf = window.AKCUP_CONFIG || {};
  var URL_API = String(conf.API_URL || '').trim();

  AK.modeDemo = !URL_API;

  function hasard(n) {
    var t = new Uint8Array(n), s = '';
    (window.crypto || window.msCrypto).getRandomValues(t);
    for (var i = 0; i < n; i++) s += 'abcdefghijklmnopqrstuvwxyz0123456789'.charAt(t[i] % 36);
    return s;
  }

  /** Identifiant anonyme du navigateur (sert seulement à limiter les créations abusives). */
  AK.appareil = (function () {
    try {
      var id = localStorage.getItem('akcup_appareil');
      if (!id) { id = hasard(20); localStorage.setItem('akcup_appareil', id); }
      return id;
    } catch (e) { return hasard(20); }
  })();

  function erreur(code, message, details) {
    var e = new Error(message);
    e.code = code;
    e.details = details || null;
    return e;
  }

  function appel(url, options, delai) {
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var minuteur = null;
    if (ctrl) {
      options.signal = ctrl.signal;
      minuteur = setTimeout(function () { ctrl.abort(); }, delai);
    }
    return fetch(url, options).then(function (rep) {
      if (minuteur) clearTimeout(minuteur);
      if (!rep.ok) throw erreur('HTTP', 'Le serveur a répondu par une erreur (' + rep.status + '). Réessaie dans un instant.');
      return rep.text();
    }, function (e) {
      if (minuteur) clearTimeout(minuteur);
      if (e && e.name === 'AbortError') throw erreur('DELAI', 'Le serveur met trop de temps à répondre. Vérifie ta connexion puis réessaie.');
      throw erreur('RESEAU', 'Connexion au serveur impossible. Vérifie ta connexion internet puis réessaie.');
    }).then(function (texte) {
      try { return JSON.parse(texte); } catch (e) {
        throw erreur('REPONSE', 'Réponse du serveur illisible. Vérifie l’URL de l’API dans js/config.js et le déploiement Apps Script (accès : « Tout le monde »).');
      }
    });
  }

  /* Identifiants de requête : une même opération relancée après une coupure réseau
     garde son identifiant, pour que le serveur ne l'exécute pas deux fois. */
  var enAttente = {};
  function cleOperation(action, params) { return action + '|' + JSON.stringify(params); }

  AK.api = {
    url: URL_API,

    donnees: function () {
      if (AK.modeDemo) return AK.demo.donnees();
      var url = URL_API + (URL_API.indexOf('?') < 0 ? '?' : '&') + 'action=donnees&_=' + Date.now();
      return appel(url, { method: 'GET', cache: 'no-store' }, 30000).then(function (json) {
        if (!json.ok) throw erreur(json.code || 'ERREUR', json.message || 'Erreur du serveur.');
        try { localStorage.setItem('akcup_copie', JSON.stringify({ le: Date.now(), data: json.data })); } catch (e) { /* plein */ }
        return json.data;
      }).catch(function (e) {
        var copie = null;
        try { copie = JSON.parse(localStorage.getItem('akcup_copie') || 'null'); } catch (x) { copie = null; }
        if (copie && copie.data) {
          copie.data._horsLigne = copie.le;
          copie.data._erreur = e.message;
          return copie.data;
        }
        throw e;
      });
    },

    envoyer: function (action, params) {
      params = Object.assign({}, params || {}, { appareil: AK.appareil });
      if (AK.modeDemo) {
        return new Promise(function (ok, ko) {
          setTimeout(function () {
            try {
              var r = AK.demo.executer(action, params);
              if (r.ok) ok(r.data); else ko(erreur(r.code, r.message, r.details));
            } catch (e) { ko(erreur('ERREUR', 'Erreur inattendue : ' + e.message)); }
          }, 150);
        });
      }
      var cle = cleOperation(action, params);
      var rid = enAttente[cle] || hasard(24);
      enAttente[cle] = rid;
      return appel(URL_API, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, params: params, rid: rid })
      }, 45000).then(function (json) {
        delete enAttente[cle];
        if (!json.ok) throw erreur(json.code || 'ERREUR', json.message || 'Erreur du serveur.', json.details);
        return json.data;
      }, function (e) {
        // Coupure : on garde l'identifiant pour un nouvel essai identique.
        throw e;
      });
    }
  };
})();
