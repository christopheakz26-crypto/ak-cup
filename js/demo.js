/*
 * AK Cup — mode démonstration.
 * Utilisé seulement quand js/config.js ne contient pas d'URL d'API.
 * Les données sont stockées dans ce navigateur (localStorage) et ne sont partagées avec personne.
 * Le même moteur que le serveur (AKLogic.executer) applique toutes les règles.
 */
(function () {
  'use strict';

  var AK = window.AK = window.AK || {};
  var L = window.AKLogic;
  var CLE_DB = 'akcup_demo_db';
  var CLE_ADMIN = 'akcup_demo_admin';
  var CLE_CODES = 'akcup_demo_codes';
  var memoire = null; // si localStorage est indisponible

  function lire(cle) { try { return localStorage.getItem(cle); } catch (e) { return null; } }
  function ecrire(cle, v) { try { localStorage.setItem(cle, v); } catch (e) { /* stockage plein ou bloqué */ } }

  function aleaSur(n) {
    var t = new Uint8Array(n);
    window.crypto.getRandomValues(t);
    return Array.prototype.slice.call(t);
  }

  function contexte(adminToujours, rand) {
    return {
      now: new Date().toISOString(),
      rand: rand || Math.random,
      aleaSur: aleaSur,
      poivre: 'demo',
      estCodeAdmin: function (code) {
        if (adminToujours) return true;
        var a = lire(CLE_ADMIN);
        return !!a && String(code) === a;
      }
    };
  }

  function charger() {
    if (memoire) return memoire;
    var brut = lire(CLE_DB);
    if (brut) {
      try { return JSON.parse(brut); } catch (e) { /* données abîmées : on recrée */ }
    }
    var db = semer();
    sauver(db);
    return db;
  }
  function sauver(db) {
    try { localStorage.setItem(CLE_DB, JSON.stringify(db)); memoire = null; } catch (e) { memoire = db; }
  }

  /* ------------------------ Données d'exemple ------------------------ */

  var PSEUDOS = ['Falcon', 'Tiki Taka', 'Rocket', 'Mamba', 'Kaizen', 'Nova', 'Atlas', 'Viper',
    'Bolt', 'Orion', 'Panther', 'Zénith', 'Blaze', 'Sniper'];
  var EQUIPES = ['Real Madrid', 'FC Barcelone', 'Paris SG', 'Liverpool', 'Bayern Munich', 'Manchester City', 'Inter Milan', 'Arsenal'];

  function semer() {
    var rand = L.aleaGraine(2026);
    var ctx = contexte(true, rand);
    var db = L.normaliserDb({});
    var codes = {};
    function run(action, p) {
      var r = L.executer(action, p, db, ctx);
      if (!r.ok) throw new Error(action + ' : ' + r.message);
      db = r.db;
      return r.data;
    }
    function score(compId, code, m) {
      var s1 = Math.floor(rand() * 5), s2 = Math.floor(rand() * 5);
      var p = { comp: compId, code: code, match: m.id, s1: s1, s2: s2 };
      if (L.estElim(m) && s1 === s2) { p.tab1 = 5; p.tab2 = 3; p.prolongation = true; }
      run('score', p);
    }
    function matchs(compId, filtre) {
      return db.matchs.filter(function (m) { return m.comp === compId && filtre(m); })
        .sort(function (a, b) { return (a.jour - b.jour) || (a.ordre - b.ordre); });
    }
    function finales(compId, code, jusquAuBout) {
      run('lancerFinales', { comp: compId, code: code });
      matchs(compId, function (m) { return m.etape === 'DF'; }).forEach(function (m) { score(compId, code, m); });
      if (jusquAuBout) matchs(compId, function (m) { return m.statut === 'a_jouer'; }).forEach(function (m) { score(compId, code, m); });
    }

    var aujourdhui = L.isoDepuisDate(new Date());
    var lundi = L.lundiDe(aujourdhui);
    var lundiPrecedent = L.ajouterJours(lundi, -7);
    var tous = PSEUDOS.map(function (p) { return { pseudo: p, classe: '3e A' }; });

    // 1. Championnat de la classe de la semaine dernière (terminé).
    var c1 = run('creerCompetition', { type: 'championnat', nom: 'Championnat de la classe', date: lundiPrecedent, joueurs: tous.slice(0, 8), classe: true, code: 'demo' });
    codes[c1.comp.id] = c1.code;
    run('tirage', { comp: c1.comp.id, code: c1.code, type: 'calendrier' });
    matchs(c1.comp.id, function (m) { return m.etape === 'J'; }).forEach(function (m) { score(c1.comp.id, c1.code, m); });
    finales(c1.comp.id, c1.code, true);

    // Profils enrichis par l'admin.
    db.joueurs.slice(0, 8).forEach(function (j, i) { j.equipe = EQUIPES[i]; });

    // 2. Tournoi du vendredi soir de la semaine dernière (validé, terminé).
    var t1 = run('creerCompetition', {
      type: 'tournoi', nom: 'Tournoi du vendredi soir', date: L.ajouterJours(lundiPrecedent, 4),
      joueurs: tous.slice(0, 10).map(function (j) { return { pseudo: j.pseudo }; })
    });
    codes[t1.comp.id] = t1.code;
    run('valider', { comp: t1.comp.id, code: 'demo' });
    run('tirage', { comp: t1.comp.id, code: t1.code, type: 'poules' });
    matchs(t1.comp.id, function (m) { return !L.estElim(m); }).forEach(function (m) { score(t1.comp.id, t1.code, m); });
    finales(t1.comp.id, t1.code, true);

    // 3. Championnat de la classe de cette semaine (en cours).
    var c2 = run('creerCompetition', { type: 'championnat', nom: 'Championnat de la classe', date: lundi, joueurs: tous.slice(0, 8), classe: true, code: 'demo' });
    codes[c2.comp.id] = c2.code;
    run('tirage', { comp: c2.comp.id, code: c2.code, type: 'calendrier' });
    var jourSemaine = L.jourSemaine(aujourdhui);
    var jourCourant = jourSemaine === 0 ? 7 : jourSemaine; // 1 = lundi … 7 = dimanche
    matchs(c2.comp.id, function (m) { return m.etape === 'J'; }).forEach(function (m, i) {
      if (m.jour < jourCourant || (m.jour === jourCourant && i % 2 === 0)) score(c2.comp.id, c2.code, m);
    });
    if (jourCourant >= 5) {
      matchs(c2.comp.id, function (m) { return m.statut === 'a_jouer'; }).forEach(function (m) { score(c2.comp.id, c2.code, m); });
      finales(c2.comp.id, c2.code, jourCourant >= 6);
    }

    // 4. Un tournoi proposé par un élève, en attente de validation.
    var t2 = run('creerCompetition', {
      type: 'tournoi', nom: 'Tournoi des 3e B', date: L.ajouterJours(lundi, 4),
      joueurs: tous.slice(4, 14).map(function (j) { return { pseudo: j.pseudo }; })
    });
    codes[t2.comp.id] = t2.code;

    ecrire(CLE_CODES, JSON.stringify(codes));
    return db;
  }

  AK.demo = {
    donnees: function () {
      return new Promise(function (ok) { setTimeout(function () { ok(L.vuePublique(charger())); }, 120); });
    },

    executer: function (action, params) {
      if (action === 'verifierCode' && !params.comp && !lire(CLE_ADMIN)) {
        if (String(params.code || '').length < 8) {
          return { ok: false, code: 'CODE_INVALIDE', message: 'Mode démonstration : choisis un code administrateur de 8 caractères minimum.' };
        }
        ecrire(CLE_ADMIN, String(params.code));
      }
      if (action === 'sauvegarder') {
        return { ok: true, data: { nom: 'Mode démonstration : pas de sauvegarde Google Drive. Utilise « Télécharger les données ».' } };
      }
      var r = L.executer(action, params, charger(), contexte(false));
      if (r.ok) sauver(r.db);
      return r;
    },

    codeAdminDefini: function () { return !!lire(CLE_ADMIN); },

    codeOrganisateur: function (compId) {
      try { return (JSON.parse(lire(CLE_CODES) || '{}'))[compId] || ''; } catch (e) { return ''; }
    },

    reinitialiser: function () {
      try {
        localStorage.removeItem(CLE_DB);
        localStorage.removeItem(CLE_ADMIN);
        localStorage.removeItem(CLE_CODES);
      } catch (e) { /* rien */ }
      memoire = null;
    }
  };
})();
