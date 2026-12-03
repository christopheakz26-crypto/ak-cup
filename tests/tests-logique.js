/*
 * AK Cup — tests de la logique (calendriers, poules, classements, départages,
 * forfaits, abandons, phases finales, corrections, tirages, codes, sécurité).
 *
 * Fonctionne dans Node (node tests/run-tests.js) et dans le navigateur (tests/tests.html).
 */
(function (racine) {
  'use strict';

  function lancerTests(L, journaliser) {
    var log = journaliser || function () {};
    var resultats = { reussis: 0, echecs: 0, details: [] };

    function test(nom, fn) {
      try {
        fn();
        resultats.reussis++;
        resultats.details.push({ nom: nom, ok: true });
        log('  ok   ' + nom);
      } catch (e) {
        resultats.echecs++;
        resultats.details.push({ nom: nom, ok: false, erreur: String(e && e.stack || e) });
        log('  ÉCHEC ' + nom + '\n       ' + (e && e.message));
      }
    }
    function vrai(c, msg) { if (!c) throw new Error(msg || 'assertion fausse'); }
    function egal(a, b, msg) {
      var sa = JSON.stringify(a), sb = JSON.stringify(b);
      if (sa !== sb) throw new Error((msg || 'valeurs différentes') + ' : obtenu ' + sa + ', attendu ' + sb);
    }

    /* ---------- Banc d'essai : base en mémoire + moteur ---------- */

    var LUNDI = '2026-12-07';
    var ADMIN = 'ADMIN-TEST-2026';

    function banc(graine) {
      var rand = L.aleaGraine(graine || 1);
      var octets = L.aleaGraine((graine || 1) * 7919 + 13);
      var t0 = Date.UTC(2026, 11, 7, 8, 0, 0);
      var b = { db: L.normaliserDb({}), minute: 0 };
      b.ctx = function () {
        b.minute++;
        return {
          now: new Date(t0 + b.minute * 60000).toISOString(),
          rand: rand,
          aleaSur: function (n) { var t = []; for (var i = 0; i < n; i++) t.push(Math.floor(octets() * 256)); return t; },
          poivre: 'poivre-de-test',
          estCodeAdmin: function (c) { return c === ADMIN; }
        };
      };
      b.run = function (action, params) {
        var r = L.executer(action, params, b.db, b.ctx());
        if (r.ok) b.db = r.db;
        return r;
      };
      b.ok = function (action, params) {
        var r = b.run(action, params);
        if (!r.ok) throw new Error(action + ' a échoué : ' + r.code + ' — ' + r.message);
        return r.data;
      };
      b.ko = function (action, params, code) {
        var avant = JSON.stringify(b.db);
        var r = b.run(action, params);
        if (r.ok) throw new Error(action + ' aurait dû échouer (' + code + ')');
        if (code && r.code !== code) throw new Error(action + ' : code ' + r.code + ' au lieu de ' + code + ' (' + r.message + ')');
        if (JSON.stringify(b.db) !== avant) throw new Error(action + ' : la base a changé malgré l’échec');
        return r;
      };
      b.comp = function (id) { return b.db.competitions.filter(function (c) { return c.id === id; })[0]; };
      b.matchs = function (id) { return b.db.matchs.filter(function (m) { return m.comp === id; }); };
      b.elim = function (id, etape, num) {
        return b.db.matchs.filter(function (m) { return m.comp === id && m.etape === etape && (num === undefined || m.num === num); })[0];
      };
      return b;
    }

    function creer(b, type, n, extra) {
      var joueurs = [];
      for (var i = 1; i <= n; i++) joueurs.push({ pseudo: 'Joueur ' + type.charAt(0) + n + '-' + i, classe: '3e A' });
      var p = { type: type, nom: (type === 'championnat' ? 'Championnat ' : 'Tournoi ') + n, date: LUNDI, joueurs: joueurs };
      if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
      return b.ok('creerCompetition', p);
    }

    function jouerGroupe(b, compId, code, rand) {
      b.matchs(compId).filter(function (m) { return !L.estElim(m) && m.statut === 'a_jouer'; })
        .forEach(function (m) {
          b.ok('score', { comp: compId, code: code, match: m.id, s1: Math.floor(rand() * 5), s2: Math.floor(rand() * 5) });
        });
    }

    function jouerFinales(b, compId, code, rand) {
      for (var tour = 0; tour < 4; tour++) {
        b.matchs(compId).filter(function (m) { return L.estElim(m) && m.statut === 'a_jouer'; }).forEach(function (m) {
          var s1 = Math.floor(rand() * 4), s2 = Math.floor(rand() * 4);
          var p = { comp: compId, code: code, match: m.id, s1: s1, s2: s2 };
          if (s1 === s2) { p.tab1 = 5; p.tab2 = 4; }
          b.ok('score', p);
        });
      }
    }

    function verifierCalendrier(cal, joueurs) {
      var n = joueurs.length;
      egal(cal.length, n * (n - 1) / 2, 'nombre de matchs');
      var vus = {};
      cal.forEach(function (m) {
        vrai(m.j1 !== m.j2, 'un joueur contre lui-même');
        var k = [m.j1, m.j2].sort().join('|');
        vrai(!vus[k], 'rencontre en double ' + k);
        vus[k] = true;
      });
      for (var d = 1; d <= 4; d++) {
        var jour = cal.filter(function (m) { return m.jour === d; });
        vrai(jour.length > 0, 'aucun match le jour ' + d);
        var parJoueur = {};
        jour.forEach(function (m) {
          parJoueur[m.j1] = (parJoueur[m.j1] || 0) + 1;
          parJoueur[m.j2] = (parJoueur[m.j2] || 0) + 1;
        });
        Object.keys(parJoueur).forEach(function (id) { vrai(parJoueur[id] <= 2, 'plus de 2 matchs pour ' + id + ' le jour ' + d); });
      }
      vrai(cal.every(function (m) { return m.jour >= 1 && m.jour <= 4; }), 'jour hors lundi-jeudi');
    }

    /* ================================================================ */
    log('Sécurité et outils');

    test('SHA-256 : vecteurs de référence', function () {
      egal(L.sha256(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
      egal(L.sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
      egal(L.sha256('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq'),
        '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1');
      egal(L.sha256('é'), '4a99557e4033c3539de2eb65472017cad5f9557f7a0625a09f1c3f6e2ba69c4c');
      var long = new Array(1001).join('a');
      egal(L.sha256(long).length, 64);
    });

    test('Textes : formules et balises neutralisées', function () {
      vrai(L.nettoyerTexte('=HYPERLINK("http://x")', 60).charAt(0) !== '=', 'formule non neutralisée');
      vrai(L.nettoyerTexte('+1+1', 60).charAt(0) !== '+');
      vrai(L.nettoyerTexte('@SUM(A1)', 60).charAt(0) !== '@');
      vrai(L.nettoyerTexte('-2+3', 60).charAt(0) !== '-');
      vrai(L.nettoyerTexte('<script>alert(1)</script>', 60).indexOf('<') < 0, 'balise non retirée');
      egal(L.nettoyerTexte('  Coupe   d\'hiver  ', 60), 'Coupe d\'hiver');
      egal(L.versCellule('=1+1', 's'), "'=1+1");
      egal(L.depuisCellule("'=1+1", 's'), '=1+1');
      egal(L.depuisCellule(L.versCellule({ a: [1, 2] }, 'j'), 'j'), { a: [1, 2] });
      egal(L.depuisCellule(L.versCellule(true, 'b'), 'b'), true);
      egal(L.depuisCellule(L.versCellule(null, 'n'), 'n'), null);
      egal(L.depuisCellule(L.versCellule(0, 'n'), 'n'), 0);
    });

    test('Pseudos : validité et unicité sans casse ni accents', function () {
      vrai(L.pseudoValide('Zizou_10'));
      vrai(L.pseudoValide('Éloïse'));
      vrai(!L.pseudoValide('a'));
      vrai(!L.pseudoValide('<script>'));
      vrai(!L.pseudoValide('=cmd'));
      egal(L.normaliserPseudo('Éloïse K.'), L.normaliserPseudo('eloise-k'));
      vrai(L.urlPhotoValide('https://exemple.org/photo.jpg'));
      vrai(L.urlPhotoValide(''));
      vrai(!L.urlPhotoValide('javascript:alert(1)'));
      vrai(!L.urlPhotoValide('http://exemple.org/a.jpg'));
      vrai(!L.urlPhotoValide('https://x.org/a.jpg" onerror="alert(1)'));
    });

    test('Dates : lundis, ajouts de jours', function () {
      egal(L.jourSemaine(LUNDI), 1);
      egal(L.ajouterJours(LUNDI, 4), '2026-12-11');
      egal(L.ajouterJours('2026-12-28', 7), '2027-01-04');
      egal(L.lundiDe('2026-12-10'), LUNDI);
      egal(L.lundiDe('2026-12-13'), LUNDI);
      vrai(!L.dateValide('2026-02-30'));
    });

    /* ================================================================ */
    log('Calendriers de championnat');

    test('Toutes-rondes : chaque rencontre une fois, un match par joueur et par ronde (4 à 16)', function () {
      for (var n = 4; n <= 16; n++) {
        var rondes = L.rondesToutesRondes(n), vus = {}, total = 0;
        rondes.forEach(function (r) {
          var dans = {};
          r.forEach(function (p) {
            vrai(!dans[p[0]] && !dans[p[1]], 'joueur deux fois dans une ronde (n=' + n + ')');
            dans[p[0]] = dans[p[1]] = true;
            var k = p.join('-');
            vrai(!vus[k], 'rencontre double (n=' + n + ')');
            vus[k] = true;
            total++;
          });
        });
        egal(total, n * (n - 1) / 2, 'total n=' + n);
      }
    });

    [6, 7, 8, 9].forEach(function (n) {
      test('Calendrier ' + n + ' joueurs : lundi-jeudi, tous les jours, 2 matchs max par jour (200 tirages)', function () {
        var ids = [];
        for (var i = 0; i < n; i++) ids.push('p' + i);
        for (var g = 1; g <= 200; g++) verifierCalendrier(L.genererCalendrier(ids, L.aleaGraine(g)), ids);
      });
    });

    test('9 joueurs : exactement 2 matchs par joueur chaque jour', function () {
      var ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'];
      var cal = L.genererCalendrier(ids, L.aleaGraine(5));
      for (var d = 1; d <= 4; d++) {
        var cpt = {};
        cal.filter(function (m) { return m.jour === d; }).forEach(function (m) { cpt[m.j1] = (cpt[m.j1] || 0) + 1; cpt[m.j2] = (cpt[m.j2] || 0) + 1; });
        ids.forEach(function (id) { egal(cpt[id], 2, 'jour ' + d + ' ' + id); });
      }
    });

    test('Ordre des matchs : presque jamais deux matchs d’affilée pour un joueur', function () {
      var total = 0, jours = 0;
      [6, 7, 8, 9].forEach(function (n) {
        var ids = [];
        for (var i = 0; i < n; i++) ids.push('p' + i);
        for (var g = 1; g <= 50; g++) {
          var cal = L.genererCalendrier(ids, L.aleaGraine(g));
          for (var d = 1; d <= 4; d++) {
            var jour = cal.filter(function (m) { return m.jour === d; }).sort(function (a, b) { return a.ordre - b.ordre; });
            total += L.compterEnchainements(jour);
            jours++;
          }
        }
      });
      vrai(total / jours < 0.35, 'trop d’enchaînements : ' + (total / jours).toFixed(2) + ' par jour');
    });

    test('Championnat refusé hors 6 à 9 joueurs', function () {
      var b = banc(3);
      b.ko('creerCompetition', { type: 'championnat', nom: 'Trop petit', date: LUNDI, joueurs: [{ pseudo: 'aa' }, { pseudo: 'bb' }, { pseudo: 'cc' }, { pseudo: 'dd' }, { pseudo: 'ee' }] }, 'INVALIDE');
      var dix = [];
      for (var i = 0; i < 10; i++) dix.push({ pseudo: 'Dix ' + i });
      b.ko('creerCompetition', { type: 'championnat', nom: 'Trop grand', date: LUNDI, joueurs: dix }, 'INVALIDE');
      var six = dix.slice(0, 6);
      b.ko('creerCompetition', { type: 'championnat', nom: 'Mardi', date: '2026-12-08', joueurs: six }, 'INVALIDE');
    });

    /* ================================================================ */
    log('Championnats complets');

    [6, 7, 9].forEach(function (n) {
      test('Championnat de ' + n + ' joueurs : tirage, matchs, demi-finales 1-4 et 2-3, finale, podium', function () {
        var b = banc(100 + n), rand = L.aleaGraine(n);
        var r = creer(b, 'championnat', n), id = r.comp.id, code = r.code;
        egal(b.comp(id).statut, 'en_attente');
        b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
        egal(b.matchs(id).length, n * (n - 1) / 2);
        verifierCalendrier(b.matchs(id), b.comp(id).joueurs);
        vrai(b.matchs(id).every(function (m) { return m.date === L.ajouterJours(LUNDI, m.jour - 1); }), 'dates des journées');
        jouerGroupe(b, id, code, rand);
        b.ok('lancerFinales', { comp: id, code: code });
        var cl = L.classement(b.comp(id).joueurs, b.matchs(id), b.comp(id).lots);
        var d1 = b.elim(id, 'DF', 1), d2 = b.elim(id, 'DF', 2);
        egal([d1.j1, d1.j2], [cl[0].joueur, cl[3].joueur], 'demi 1 = 1er contre 4e');
        egal([d2.j1, d2.j2], [cl[1].joueur, cl[2].joueur], 'demi 2 = 2e contre 3e');
        egal(d1.date, '2026-12-11', 'demi-finales le vendredi');
        jouerFinales(b, id, code, rand);
        var c = b.comp(id);
        egal(c.phase, 'terminee');
        vrai(c.podium && c.podium.premier && c.podium.deuxieme && c.podium.troisieme && c.podium.quatrieme, 'podium complet');
        var f = b.elim(id, 'F', 1), pf = b.elim(id, 'PF', 1);
        egal(c.podium.premier, L.gagnantMatch(f));
        egal(c.podium.troisieme, L.gagnantMatch(pf));
        // Cohérence des statistiques : autant de victoires que de défaites.
        var V = 0, D = 0, BP = 0, BC = 0;
        c.joueurs.forEach(function (j) {
          var s = L.statsJoueur(b.db, j, 'tout');
          V += s.V; D += s.D; BP += s.BP; BC += s.BC;
        });
        egal(V, D, 'victoires = défaites');
        egal(BP, BC, 'buts pour = buts contre');
      });
    });

    /* ================================================================ */
    log('Tournois');

    [8, 11, 16].forEach(function (n) {
      test('Tournoi de ' + n + ' joueurs : poules équilibrées, demi-finales croisées, arbre complet', function () {
        var b = banc(200 + n), rand = L.aleaGraine(n * 3);
        var r = creer(b, 'tournoi', n), id = r.comp.id, code = r.code;
        b.ok('tirage', { comp: id, code: code, type: 'poules' });
        var c = b.comp(id);
        vrai(Math.abs(c.poules.A.length - c.poules.B.length) <= 1, 'tailles de poules');
        egal(c.poules.A.length + c.poules.B.length, n);
        var ms = b.matchs(id);
        egal(ms.length, L.nbMatchsTournoi(n) - 4, 'matchs de poule');
        ['A', 'B'].forEach(function (g) {
          var ids = c.poules[g], vus = {};
          ms.filter(function (m) { return m.etape === g; }).forEach(function (m) {
            vrai(ids.indexOf(m.j1) >= 0 && ids.indexOf(m.j2) >= 0, 'match hors poule');
            vus[[m.j1, m.j2].sort().join('|')] = true;
          });
          egal(Object.keys(vus).length, ids.length * (ids.length - 1) / 2, 'toute la poule ' + g);
        });
        jouerGroupe(b, id, code, rand);
        b.ok('lancerFinales', { comp: id, code: code });
        c = b.comp(id);
        var A = L.classement(c.poules.A, b.matchs(id).filter(function (m) { return m.etape === 'A'; }), c.lots);
        var B = L.classement(c.poules.B, b.matchs(id).filter(function (m) { return m.etape === 'B'; }), c.lots);
        var d1 = b.elim(id, 'DF', 1), d2 = b.elim(id, 'DF', 2);
        egal([d1.j1, d1.j2], [A[0].joueur, B[1].joueur], '1er A - 2e B');
        egal([d2.j1, d2.j2], [B[0].joueur, A[1].joueur], '1er B - 2e A');
        jouerFinales(b, id, code, rand);
        egal(b.comp(id).phase, 'terminee');
      });
    });

    test('Durée estimée des tournois (5 min par match)', function () {
      egal(L.nbMatchsTournoi(8), 16);
      egal(L.dureeTournoiMinutes(8), 80);
      egal(L.nbMatchsTournoi(11), 29);
      egal(L.dureeTournoiMinutes(11), 145);
      egal(L.nbMatchsTournoi(12), 34);
      egal(L.nbMatchsTournoi(16), 60);
      egal(L.formaterDuree(300), '5 h 00');
      egal(L.formaterDuree(145), '2 h 25');
    });

    test('Tournoi refusé hors 8 à 16 joueurs', function () {
      var b = banc(9);
      var j = [];
      for (var i = 0; i < 17; i++) j.push({ pseudo: 'T' + i + 'x' });
      b.ko('creerCompetition', { type: 'tournoi', nom: 'Trop', date: LUNDI, joueurs: j }, 'INVALIDE');
      b.ko('creerCompetition', { type: 'tournoi', nom: 'Peu', date: LUNDI, joueurs: j.slice(0, 7) }, 'INVALIDE');
    });

    test('Poules : niveaux répartis (les deux meilleurs séparés)', function () {
      var ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
      var niveau = { a: 3, b: 2.9, c: 2, d: 1.9, e: 1, f: 0.9, g: 0.5, h: 0.4 };
      for (var g = 1; g <= 30; g++) {
        var p = L.repartirPoules(ids, L.aleaGraine(g), function (id) { return niveau[id]; });
        vrai((p.A.indexOf('a') >= 0) !== (p.A.indexOf('b') >= 0), 'a et b dans la même poule');
      }
    });

    /* ================================================================ */
    log('Classements et départage');

    function m(j1, j2, s1, s2, extra) {
      var o = { etape: 'J', j1: j1, j2: j2, s1: s1, s2: s2, statut: 'termine', forfait: '' };
      if (extra) Object.keys(extra).forEach(function (k) { o[k] = extra[k]; });
      return o;
    }
    function ordre(cl) { return cl.map(function (r) { return r.joueur; }); }

    test('Points : victoire 3, nul 1, défaite 0', function () {
      var cl = L.classement(['a', 'b', 'c'], [m('a', 'b', 2, 0), m('b', 'c', 1, 1), m('c', 'a', 0, 0)]);
      var p = {};
      cl.forEach(function (r) { p[r.joueur] = r.Pts; });
      egal([p.a, p.b, p.c], [4, 1, 2]);
      egal(ordre(cl), ['a', 'c', 'b']);
    });

    test('Départage par différence de buts', function () {
      var cl = L.classement(['a', 'b', 'c', 'd'], [m('a', 'c', 5, 0), m('b', 'd', 1, 0), m('a', 'b', 0, 1), m('c', 'd', 0, 0)]);
      // a : 3 pts, +4 ; b : 6 pts ; c : 1 pt ; d : 1 pt
      egal(ordre(cl).slice(0, 2), ['b', 'a']);
      var cl2 = L.classement(['a', 'b', 'x', 'y'], [m('a', 'x', 4, 0), m('b', 'y', 1, 0)]);
      egal(ordre(cl2).slice(0, 2), ['a', 'b'], 'même points, meilleure différence');
    });

    test('Départage par buts marqués', function () {
      var cl = L.classement(['a', 'b', 'x', 'y'], [m('a', 'x', 3, 2), m('b', 'y', 1, 0)]);
      egal(ordre(cl).slice(0, 2), ['a', 'b']);
    });

    test('Départage par confrontation directe', function () {
      // a et b : 3 pts, différence 0, 1 but chacun ; a a battu b. Le tirage favoriserait b.
      var cl = L.classement(['a', 'b', 'c', 'd'], [m('a', 'b', 1, 0), m('b', 'c', 1, 0), m('d', 'a', 1, 0)], { a: 2, b: 1, c: 3, d: 4 });
      egal(ordre(cl), ['d', 'a', 'b', 'c']);
      egal(cl[1].departage, 'confrontation');
      // Égalité parfaite, confrontations comprises (aller-retour 2-1 / 0-1) : tirage.
      var cl3 = L.classement(['a', 'b'], [m('a', 'b', 2, 1), m('b', 'a', 1, 0)], { a: 2, b: 1 });
      egal(ordre(cl3), ['b', 'a']);
      egal(cl3[0].departage, 'tirage');
      // Égalité à trois en cycle 1-0 : confrontations égales, le tirage décide.
      var cl4 = L.classement(['a', 'b', 'c'], [m('a', 'b', 1, 0), m('b', 'c', 1, 0), m('c', 'a', 1, 0)], { a: 3, b: 1, c: 2 });
      egal(ordre(cl4), ['b', 'c', 'a']);
    });

    test('Départage par tirage (lots enregistrés)', function () {
      var cl = L.classement(['a', 'b', 'c', 'd'], [m('a', 'c', 1, 0), m('b', 'd', 1, 0)], { a: 2, b: 1, c: 3, d: 4 });
      egal(ordre(cl).slice(0, 2), ['b', 'a']);
      egal(cl[0].departage, 'tirage');
      var cl2 = L.classement(['a', 'b', 'c', 'd'], [m('a', 'c', 1, 0), m('b', 'd', 1, 0)], { a: 1, b: 2, c: 3, d: 4 });
      egal(ordre(cl2).slice(0, 2), ['a', 'b']);
    });

    /* ================================================================ */
    log('Forfaits, abandons, reports');

    test('Forfait : 3-0 au classement, exclu des records ; double absence : 0 point chacun', function () {
      var b = banc(31);
      var r = creer(b, 'championnat', 6), id = r.comp.id, code = r.code;
      b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
      var ms = b.matchs(id).sort(function (x, y) { return x.jour - y.jour || x.ordre - y.ordre; });
      var m1 = ms[0], m2 = ms.filter(function (x) { return x.j1 !== m1.j1 && x.j2 !== m1.j1 && x.j1 !== m1.j2 && x.j2 !== m1.j2; })[0];
      b.ok('forfait', { comp: id, code: code, match: m1.id, absent: 'j1' });
      b.ok('forfait', { comp: id, code: code, match: m2.id, absent: 'deux' });
      var cl = L.classement(b.comp(id).joueurs, b.matchs(id), b.comp(id).lots);
      var lig = {};
      cl.forEach(function (x) { lig[x.joueur] = x; });
      egal([lig[m1.j2].Pts, lig[m1.j2].BP, lig[m1.j2].BC], [3, 3, 0], 'vainqueur par forfait');
      egal([lig[m1.j1].Pts, lig[m1.j1].BP, lig[m1.j1].BC, lig[m1.j1].D], [0, 0, 3, 1], 'absent');
      egal([lig[m2.j1].Pts, lig[m2.j2].Pts, lig[m2.j1].D, lig[m2.j2].D], [0, 0, 1, 1], 'double absence');
      var s = L.statsJoueur(b.db, m1.j2, 'tout');
      egal([s.J, s.BP, s.forfaitsGagnes], [0, 0, 1], 'les buts de forfait ne comptent pas dans les records');
      var rec = L.records(b.db);
      vrai(!rec.largeVictoire, 'pas de record sur un forfait (compétition non validée de toute façon)');
    });

    test('Abandon : matchs restants perdus 3-0, matchs joués conservés', function () {
      var b = banc(32);
      var r = creer(b, 'championnat', 7), id = r.comp.id, code = r.code;
      b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
      var quitteur = b.comp(id).joueurs[0];
      var sesMatchs = b.matchs(id).filter(function (x) { return x.j1 === quitteur || x.j2 === quitteur; });
      var joue = sesMatchs[0];
      b.ok('score', { comp: id, code: code, match: joue.id, s1: joue.j1 === quitteur ? 2 : 0, s2: joue.j1 === quitteur ? 0 : 2 });
      var res = b.ok('abandon', { comp: id, code: code, joueur: quitteur });
      egal(res.matchsPerdus, sesMatchs.length - 1);
      b.matchs(id).forEach(function (x) {
        if (x.id === joue.id) { egal([x.forfait, x.statut], ['', 'termine'], 'match joué conservé'); return; }
        if (x.j1 === quitteur || x.j2 === quitteur) {
          egal(x.statut, 'termine');
          egal(x.forfait, x.j1 === quitteur ? 'j1' : 'j2');
          egal(x.j1 === quitteur ? [x.s1, x.s2] : [x.s2, x.s1], [0, 3]);
        }
      });
      var cl = L.classement(b.comp(id).joueurs, b.matchs(id), b.comp(id).lots);
      var q = cl.filter(function (x) { return x.joueur === quitteur; })[0];
      egal([q.J, q.V, q.D, q.Pts], [6, 1, 5, 3]);
    });

    test('Deux abandons : tous les matchs restants des deux joueurs sont réglés', function () {
      var b = banc(33);
      var r = creer(b, 'championnat', 6), id = r.comp.id, code = r.code;
      b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
      var j = b.comp(id).joueurs;
      b.ok('abandon', { comp: id, code: code, joueur: j[0] });
      b.ok('abandon', { comp: id, code: code, joueur: j[1] });
      var commun = b.matchs(id).filter(function (x) { return (x.j1 === j[0] && x.j2 === j[1]) || (x.j1 === j[1] && x.j2 === j[0]); })[0];
      // Leur match commun a été perdu par j[0] lors de son abandon (forfait simple, déjà réglé).
      egal(commun.statut, 'termine');
      egal(commun.forfait, commun.j1 === j[0] ? 'j1' : 'j2');
      vrai(b.matchs(id).filter(function (x) { return [x.j1, x.j2].indexOf(j[1]) >= 0; }).every(function (x) { return x.statut === 'termine'; }));
    });

    test('Jour sans cours : matchs du jour reportés, toujours jouables', function () {
      var b = banc(34);
      var r = creer(b, 'championnat', 8), id = r.comp.id, code = r.code;
      b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
      var res = b.ok('reporterJour', { comp: id, code: code, jour: 2 });
      var mardi = b.matchs(id).filter(function (x) { return x.jour === 2; });
      egal(res.reportes, mardi.length);
      vrai(mardi.every(function (x) { return x.reporte && x.statut === 'a_jouer'; }));
      b.ok('score', { comp: id, code: code, match: mardi[0].id, s1: 1, s2: 0 });
      b.ko('reporterJour', { comp: id, code: code, jour: 2 }, 'INVALIDE');
    });

    test('Phases finales refusées tant qu’un match n’est pas réglé', function () {
      var b = banc(35), rand = L.aleaGraine(35);
      var r = creer(b, 'championnat', 6), id = r.comp.id, code = r.code;
      b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
      var ms = b.matchs(id);
      ms.slice(0, ms.length - 2).forEach(function (x) { b.ok('score', { comp: id, code: code, match: x.id, s1: 1, s2: 0 }); });
      var ko = b.ko('lancerFinales', { comp: id, code: code }, 'MATCHS_NON_JOUES');
      egal(ko.details.length, 2);
      b.ok('forfait', { comp: id, code: code, match: ko.details[0], absent: 'j2' });
      b.ok('forfait', { comp: id, code: code, match: ko.details[1], absent: 'deux' });
      b.ok('lancerFinales', { comp: id, code: code });
      vrai(b.elim(id, 'DF', 1) && b.elim(id, 'DF', 2), 'demi-finales créées');
      jouerFinales(b, id, code, rand);
      egal(b.comp(id).phase, 'terminee');
    });

    /* ================================================================ */
    log('Élimination directe');

    function versFinales(graine, n) {
      var b = banc(graine), rand = L.aleaGraine(graine);
      var r = creer(b, 'championnat', n || 6), id = r.comp.id, code = r.code;
      b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
      jouerGroupe(b, id, code, rand);
      b.ok('lancerFinales', { comp: id, code: code });
      return { b: b, id: id, code: code };
    }

    test('Égalité : prolongation puis tirs au but obligatoires, hors statistiques de buts', function () {
      var t = versFinales(41), b = t.b, d1 = b.elim(t.id, 'DF', 1);
      b.ko('score', { comp: t.id, code: t.code, match: d1.id, s1: 2, s2: 2 }, 'INVALIDE');
      b.ko('score', { comp: t.id, code: t.code, match: d1.id, s1: 2, s2: 2, tab1: 4, tab2: 4 }, 'INVALIDE');
      var avant = L.statsJoueur(b.db, d1.j1, 'tout');
      b.ok('score', { comp: t.id, code: t.code, match: d1.id, s1: 2, s2: 2, tab1: 3, tab2: 5 });
      d1 = b.elim(t.id, 'DF', 1);
      egal(d1.gagnant, d1.j2);
      egal(d1.prolongation, true);
      var apres = L.statsJoueur(b.db, d1.j1, 'tout');
      egal(apres.BP - avant.BP, 2, 'seuls les 2 buts du match comptent (pas les tirs au but)');
      egal(apres.D - avant.D, 1, 'défaite aux tirs au but');
    });

    test('Absence en élimination : l’adversaire passe ; double absence : tirage enregistré', function () {
      var t = versFinales(42), b = t.b;
      var d1 = b.elim(t.id, 'DF', 1), d2 = b.elim(t.id, 'DF', 2);
      b.ok('forfait', { comp: t.id, code: t.code, match: d1.id, absent: 'j1' });
      egal(b.elim(t.id, 'DF', 1).gagnant, d1.j2);
      b.ok('forfait', { comp: t.id, code: t.code, match: d2.id, absent: 'deux' });
      var g2 = b.elim(t.id, 'DF', 2).gagnant;
      vrai(g2 === d2.j1 || g2 === d2.j2, 'vainqueur tiré au sort');
      var tir = b.db.tirages.filter(function (x) { return x.type === 'departage' && x.cible === d2.id; });
      egal(tir.length, 1, 'tirage de départage enregistré');
      var f = b.elim(t.id, 'F', 1);
      egal([f.j1, f.j2], [d1.j2, g2]);
      b.ko('annulerTirage', { comp: t.id, code: t.code, tirage: tir[0].id }, 'NON_ANNULABLE');
    });

    test('Abandon d’un qualifié : son adversaire passe automatiquement', function () {
      var t = versFinales(43), b = t.b, d1 = b.elim(t.id, 'DF', 1);
      b.ok('abandon', { comp: t.id, code: t.code, joueur: d1.j1 });
      var d = b.elim(t.id, 'DF', 1);
      egal([d.forfait, d.gagnant], ['j1', d1.j2]);
    });

    /* ================================================================ */
    log('Corrections de scores');

    test('Correction sans effet sur les phases finales : pas de confirmation, historique gardé', function () {
      var b = banc(51);
      var r = creer(b, 'championnat', 6), id = r.comp.id, code = r.code;
      b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
      var x = b.matchs(id)[0];
      b.ok('score', { comp: id, code: code, match: x.id, s1: 1, s2: 0 });
      b.ok('score', { comp: id, code: code, match: x.id, s1: 0, s2: 2 });
      var h = b.db.historique.filter(function (e) { return e.match === x.id && e.action === 'correction'; });
      egal(h.length, 1);
      egal([h[0].detail.avant.s1, h[0].detail.avant.s2, h[0].detail.apres.s1, h[0].detail.apres.s2], [1, 0, 0, 2]);
    });

    test('Correction qui change les qualifiés : confirmation demandée, puis demi-finales recalculées', function () {
      var t = versFinales(52, 6), b = t.b, c = b.comp(t.id);
      var cl = L.classement(c.joueurs, b.matchs(t.id), c.lots);
      var cinquieme = cl[4].joueur;
      // Le 5e gagne largement tous ses matchs : il doit entrer dans le dernier carré.
      var ses = b.matchs(t.id).filter(function (x) { return !L.estElim(x) && (x.j1 === cinquieme || x.j2 === cinquieme); });
      var x0 = ses[0];
      var p = { comp: t.id, code: t.code, match: x0.id, s1: x0.j1 === cinquieme ? 9 : 0, s2: x0.j1 === cinquieme ? 0 : 9 };
      var essais = 0, ko;
      // On corrige ses matchs un par un jusqu'à ce que les demi-finales changent.
      for (var i = 0; i < ses.length; i++) {
        var xi = ses[i];
        var pi = { comp: t.id, code: t.code, match: xi.id, s1: xi.j1 === cinquieme ? 9 : 0, s2: xi.j1 === cinquieme ? 0 : 9 };
        var res = b.run('score', pi);
        essais++;
        if (!res.ok) { ko = res; p = pi; break; }
      }
      vrai(ko, 'une confirmation aurait dû être demandée');
      egal(ko.code, 'CONFIRMATION');
      vrai(ko.details.length >= 1);
      var dfAvant = JSON.stringify([b.elim(t.id, 'DF', 1), b.elim(t.id, 'DF', 2)]);
      p.confirmer = true;
      b.ok('score', p);
      var dfApres = [b.elim(t.id, 'DF', 1), b.elim(t.id, 'DF', 2)];
      vrai(JSON.stringify(dfApres) !== dfAvant, 'demi-finales mises à jour');
      vrai(dfApres.some(function (d) { return d.j1 === cinquieme || d.j2 === cinquieme; }), 'le joueur corrigé est qualifié');
      var cl2 = L.classement(c.joueurs, b.matchs(t.id), b.comp(t.id).lots);
      egal([dfApres[0].j1, dfApres[0].j2, dfApres[1].j1, dfApres[1].j2], [cl2[0].joueur, cl2[3].joueur, cl2[1].joueur, cl2[2].joueur]);
      vrai(b.db.historique.some(function (e) { return e.action === 'correction' && e.detail.consequences.length; }), 'conséquences dans l’historique');
    });

    test('Correction d’une demi-finale après la finale : confirmation, finale effacée et réaffectée', function () {
      var t = versFinales(53), b = t.b, rand = L.aleaGraine(53);
      jouerFinales(b, t.id, t.code, rand);
      egal(b.comp(t.id).phase, 'terminee');
      var d1 = b.elim(t.id, 'DF', 1);
      var inverse = { comp: t.id, code: t.code, match: d1.id, s1: d1.gagnant === d1.j1 ? 0 : 5, s2: d1.gagnant === d1.j1 ? 5 : 0 };
      var ko = b.ko('score', inverse, 'CONFIRMATION');
      vrai(/Finale/.test(ko.message));
      inverse.confirmer = true;
      b.ok('score', inverse);
      var f = b.elim(t.id, 'F', 1), pf = b.elim(t.id, 'PF', 1);
      egal(f.statut, 'a_jouer', 'finale à rejouer');
      egal(pf.statut, 'a_jouer', 'petite finale à rejouer');
      vrai(f.j1 === b.elim(t.id, 'DF', 1).gagnant, 'nouveau finaliste');
      egal(b.comp(t.id).phase, 'finales');
      egal(b.comp(t.id).podium, null);
    });

    test('Effacer un résultat de demi-finale retire la finale (avec confirmation)', function () {
      var t = versFinales(54), b = t.b, rand = L.aleaGraine(54);
      jouerFinales(b, t.id, t.code, rand);
      var d2 = b.elim(t.id, 'DF', 2);
      b.ko('effacer', { comp: t.id, code: t.code, match: d2.id }, 'CONFIRMATION');
      b.ok('effacer', { comp: t.id, code: t.code, match: d2.id, confirmer: true });
      vrai(!b.elim(t.id, 'F', 1) && !b.elim(t.id, 'PF', 1), 'finale et 3e place retirées');
    });

    /* ================================================================ */
    log('Tirages au sort');

    test('Tirages non relançables, annulation avant le premier match seulement, visible', function () {
      var b = banc(61);
      var r = creer(b, 'championnat', 8), id = r.comp.id, code = r.code;
      var t1 = b.ok('tirage', { comp: id, code: code, type: 'calendrier' }).tirage;
      b.ko('tirage', { comp: id, code: code, type: 'calendrier' }, 'DEJA_TIRE');
      var to = b.ok('tirage', { comp: id, code: code, type: 'ordre' }).tirage;
      b.ko('tirage', { comp: id, code: code, type: 'ordre' }, 'DEJA_TIRE');
      b.ok('annulerTirage', { comp: id, code: code, tirage: to.id });
      var ordres = b.matchs(id).map(function (x) { return x.ordre; });
      vrai(ordres.every(function (o) { return o > 0; }));
      b.ok('annulerTirage', { comp: id, code: code, tirage: t1.id });
      egal(b.matchs(id).length, 0, 'matchs retirés');
      egal(b.comp(id).phase, 'inscription');
      var annules = b.db.tirages.filter(function (x) { return x.comp === id && x.annule_le; });
      egal(annules.length, 2, 'les tirages annulés restent visibles');
      b.ok('tirage', { comp: id, code: code, type: 'calendrier' });
      var x = b.matchs(id)[0];
      b.ok('score', { comp: id, code: code, match: x.id, s1: 0, s2: 0 });
      var actif = b.db.tirages.filter(function (y) { return y.comp === id && y.type === 'calendrier' && !y.annule_le; })[0];
      b.ko('annulerTirage', { comp: id, code: code, tirage: actif.id }, 'TROP_TARD');
      b.ko('tirage', { comp: id, code: code, type: 'ordre' }, 'TROP_TARD');
    });

    test('Choix de l’équipe en premier : un tirage par match, non relançable', function () {
      var b = banc(62);
      var r = creer(b, 'tournoi', 8), id = r.comp.id, code = r.code;
      b.ok('tirage', { comp: id, code: code, type: 'poules' });
      var x = b.matchs(id)[0];
      var res = b.ok('tirageEquipe', { comp: id, code: code, match: x.id });
      vrai(res.match.premier === 'j1' || res.match.premier === 'j2');
      b.ko('tirageEquipe', { comp: id, code: code, match: x.id }, 'DEJA_TIRE');
      b.ok('annulerTirage', { comp: id, code: code, tirage: res.tirage.id });
      egal(b.matchs(id)[0].premier, '');
      b.ok('tirageEquipe', { comp: id, code: code, match: x.id });
      b.ok('score', { comp: id, code: code, match: x.id, s1: 1, s2: 2 });
      var actif = b.db.tirages.filter(function (y) { return y.type === 'equipe' && !y.annule_le; })[0];
      b.ko('annulerTirage', { comp: id, code: code, tirage: actif.id }, 'TROP_TARD');
    });

    /* ================================================================ */
    log('Accès et codes');

    test('Code organisateur : haché, vérifié, réinitialisable par l’admin', function () {
      var b = banc(71);
      var r = creer(b, 'championnat', 6), id = r.comp.id, code = r.code;
      vrai(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(code), 'format du code');
      var brut = JSON.stringify(b.db);
      vrai(brut.indexOf(code) < 0 && brut.indexOf(code.replace('-', '')) < 0, 'le code n’est jamais stocké en clair');
      vrai(!('code_hash' in r.comp), 'pas de hachage renvoyé');
      b.ko('tirage', { comp: id, code: 'FAUX-CODE', type: 'calendrier' }, 'CODE_INVALIDE');
      egal(b.ok('verifierCode', { comp: id, code: code.toLowerCase() }).role, 'organisateur');
      egal(b.ok('verifierCode', { comp: id, code: ADMIN }).role, 'admin');
      b.ko('reinitialiserCode', { comp: id, code: code }, 'CODE_INVALIDE');
      var nouveau = b.ok('reinitialiserCode', { comp: id, code: ADMIN }).code;
      b.ko('verifierCode', { comp: id, code: code }, 'CODE_INVALIDE');
      egal(b.ok('verifierCode', { comp: id, code: nouveau }).role, 'organisateur');
      var pub = L.vuePublique(b.db);
      vrai(JSON.stringify(pub).indexOf('code_hash') < 0 && JSON.stringify(pub).indexOf('code_sel') < 0, 'vue publique sans secret');
    });

    test('Championnat de la classe : admin seulement, validé d’office, officiel', function () {
      var b = banc(72);
      var j = [];
      for (var i = 0; i < 8; i++) j.push({ pseudo: 'Classe ' + i });
      b.ko('creerCompetition', { type: 'championnat', nom: 'Classe', date: LUNDI, joueurs: j, classe: true }, 'CODE_INVALIDE');
      var r = b.ok('creerCompetition', { type: 'championnat', nom: 'Classe', date: LUNDI, joueurs: j, classe: true, code: ADMIN });
      var c = b.comp(r.comp.id);
      egal([c.classe, c.statut], [true, 'validee']);
      vrai(L.estOfficielle(c));
    });

    test('Admin : valider, supprimer, modifier un profil (pseudo unique)', function () {
      var b = banc(73);
      var r = creer(b, 'tournoi', 8), id = r.comp.id;
      var r2 = creer(b, 'championnat', 6);
      b.ko('valider', { comp: id, code: r.code }, 'CODE_INVALIDE');
      b.ok('valider', { comp: id, code: ADMIN });
      egal(b.comp(id).statut, 'validee');
      var j0 = b.db.joueurs[0], j1 = b.db.joueurs[1];
      b.ko('modifierProfil', { joueur: j0.id, code: ADMIN, pseudo: j1.pseudo.toUpperCase() }, 'DOUBLON');
      b.ko('modifierProfil', { joueur: j0.id, code: ADMIN, pseudo: 'Nouveau', photo: 'javascript:alert(1)' }, 'INVALIDE');
      b.ok('modifierProfil', { joueur: j0.id, code: ADMIN, pseudo: 'Nouveau', classe: '=3e B', photo: 'https://exemple.org/a.png', equipe: 'Real Madrid' });
      var j = b.db.joueurs.filter(function (x) { return x.id === j0.id; })[0];
      egal([j.pseudo, j.classe, j.equipe], ['Nouveau', '3e B', 'Real Madrid']);
      b.ok('supprimer', { comp: r2.comp.id, code: ADMIN });
      vrai(!b.comp(r2.comp.id) && b.matchs(r2.comp.id).length === 0);
      vrai(b.db.historique.some(function (e) { return e.action === 'suppression'; }), 'suppression tracée');
    });

    test('Profils : un pseudo existant est réutilisé à la création (pas de doublon)', function () {
      var b = banc(74);
      creer(b, 'championnat', 6);
      var nb = b.db.joueurs.length;
      var j = b.db.joueurs.slice(0, 5).map(function (x) { return { pseudo: x.pseudo.toUpperCase() }; });
      j.push({ pseudo: 'Tout Nouveau' });
      var r = b.ok('creerCompetition', { type: 'championnat', nom: 'Deuxième', date: '2026-12-14', joueurs: j });
      egal(b.db.joueurs.length, nb + 1);
      egal(r.nouveauxJoueurs.length, 1);
      b.ko('creerCompetition', { type: 'championnat', nom: 'Doublon', date: '2026-12-14', joueurs: j.slice(0, 5).concat([j[0]]) }, 'INVALIDE');
    });

    test('Statistiques officielles séparées des autres', function () {
      var b = banc(75), rand = L.aleaGraine(75);
      var r = creer(b, 'championnat', 6), id = r.comp.id;
      b.ok('tirage', { comp: id, code: r.code, type: 'calendrier' });
      jouerGroupe(b, id, r.code, rand);
      var j = b.comp(id).joueurs[0];
      egal(L.statsJoueur(b.db, j, 'officiel').J, 0, 'non validé : pas officiel');
      egal(L.statsJoueur(b.db, j, 'autre').J, 5);
      b.ok('valider', { comp: id, code: ADMIN });
      egal(L.statsJoueur(b.db, j, 'officiel').J, 5);
      egal(L.statsJoueur(b.db, j, 'autre').J, 0);
      var rec = L.records(b.db);
      vrai(rec.buteurs.length > 0 && rec.largeVictoire, 'records calculés');
    });

    test('Moteur : une erreur ne modifie jamais la base', function () {
      var b = banc(76);
      var r = creer(b, 'championnat', 6);
      b.ko('score', { comp: r.comp.id, code: r.code, match: 'inexistant', s1: 1, s2: 0 }, 'INTROUVABLE');
      b.ok('tirage', { comp: r.comp.id, code: r.code, type: 'calendrier' });
      var x = b.matchs(r.comp.id)[0];
      b.ko('score', { comp: r.comp.id, code: r.code, match: x.id, s1: -1, s2: 0 }, 'INVALIDE');
      b.ko('score', { comp: r.comp.id, code: r.code, match: x.id, s1: 1.5, s2: 0 }, 'INVALIDE');
      b.ko('score', { comp: r.comp.id, code: r.code, match: x.id, s1: '=1+1', s2: 0 }, 'INVALIDE');
      b.ko('inconnue', {}, 'ACTION_INCONNUE');
    });

    return resultats;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = lancerTests;
  else racine.lancerTestsAK = lancerTests;
})(this);
