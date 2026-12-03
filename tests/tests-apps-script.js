/*
 * AK Cup — tests du serveur apps-script/Code.gs.
 * Code.gs est exécuté dans Node avec une imitation des services Google
 * (SpreadsheetApp, CacheService, LockService, PropertiesService, ContentService,
 * Utilities, DriveApp, ScriptApp). Aucune connexion à Google n'est nécessaire.
 */
'use strict';

var fs = require('fs');
var path = require('path');
var vm = require('vm');
var crypto = require('crypto');
var sync = require('./sync-code-gs.js');

/* ------------------------- Imitation de Google ------------------------- */

function creerGoogle() {
  var g = { formulesEcrites: [], verrouTenu: false, verrouOccupe: false, copiesDrive: [], horloge: Date.now() };

  function Feuille(nom) {
    this.nom = nom;
    this.cellules = []; // tableau de lignes
    this.maxRows = 1000;
    this.maxCols = 26;
    this.formats = {};
  }
  Feuille.prototype.getName = function () { return this.nom; };
  Feuille.prototype.getMaxRows = function () { return this.maxRows; };
  Feuille.prototype.getMaxColumns = function () { return this.maxCols; };
  Feuille.prototype.insertRowsAfter = function (apres, n) { this.maxRows += n; };
  Feuille.prototype.insertColumnsAfter = function (apres, n) { this.maxCols += n; };
  Feuille.prototype.setFrozenRows = function () {};
  Feuille.prototype.getLastRow = function () {
    for (var r = this.cellules.length - 1; r >= 0; r--) {
      if ((this.cellules[r] || []).some(function (v) { return v !== '' && v !== undefined; })) return r + 1;
    }
    return 0;
  };
  Feuille.prototype.getLastColumn = function () {
    var max = 0;
    this.cellules.forEach(function (l) {
      (l || []).forEach(function (v, c) { if (v !== '' && v !== undefined) max = Math.max(max, c + 1); });
    });
    return max;
  };
  Feuille.prototype.getRange = function (r, c, nr, nc) {
    nr = nr || 1; nc = nc || 1;
    if (r < 1 || c < 1 || r + nr - 1 > this.maxRows || c + nc - 1 > this.maxCols) {
      throw new Error('Les coordonnées de la plage sont en dehors des dimensions de la feuille.');
    }
    var f = this;
    return {
      getValues: function () {
        var out = [];
        for (var i = 0; i < nr; i++) {
          var l = [];
          for (var j = 0; j < nc; j++) {
            var v = (f.cellules[r - 1 + i] || [])[c - 1 + j];
            l.push(v === undefined ? '' : v);
          }
          out.push(l);
        }
        return out;
      },
      setValues: function (vals) {
        if (!g.verrouTenu && f.nom !== '__install') g.ecrituresHorsVerrou = (g.ecrituresHorsVerrou || 0) + 1;
        if (vals.length !== nr || vals.some(function (l) { return l.length !== nc; })) throw new Error('Dimensions incorrectes');
        for (var i = 0; i < nr; i++) {
          f.cellules[r - 1 + i] = f.cellules[r - 1 + i] || [];
          for (var j = 0; j < nc; j++) {
            var v = vals[i][j];
            if (typeof v === 'string' && /^[=+\-@]/.test(v)) g.formulesEcrites.push(f.nom + '!' + v);
            f.cellules[r - 1 + i][c - 1 + j] = v;
          }
        }
        return this;
      },
      clearContent: function () {
        for (var i = 0; i < nr; i++) for (var j = 0; j < nc; j++) {
          if (f.cellules[r - 1 + i]) f.cellules[r - 1 + i][c - 1 + j] = '';
        }
        return this;
      },
      setNumberFormat: function (fmt) { f.formats[r + ':' + c + ':' + nr + ':' + nc] = fmt; return this; },
      setFontWeight: function () { return this; }
    };
  };

  var classeur = {
    feuilles: [new Feuille('Feuille 1')],
    getId: function () { return 'classeur-test'; },
    getSheetByName: function (n) { return this.feuilles.filter(function (f) { return f.nom === n; })[0] || null; },
    insertSheet: function (n) { var f = new Feuille(n); this.feuilles.push(f); return f; },
    getSheets: function () { return this.feuilles.slice(); },
    deleteSheet: function (f) { this.feuilles = this.feuilles.filter(function (x) { return x !== f; }); }
  };
  g.classeur = classeur;

  var props = {};
  var cache = {};
  function cacheGet(k) {
    var e = cache[k];
    if (!e) return null;
    if (e.fin < g.horloge) { delete cache[k]; return null; }
    return e.v;
  }
  var declencheurs = [];
  var dossiers = [];

  function iterateur(t) {
    var i = 0;
    return { hasNext: function () { return i < t.length; }, next: function () { return t[i++]; } };
  }

  g.globals = {
    SpreadsheetApp: {
      getActiveSpreadsheet: function () { return classeur; },
      openById: function (id) { if (id !== classeur.getId()) throw new Error('Classeur inconnu'); return classeur; }
    },
    PropertiesService: {
      getScriptProperties: function () {
        return {
          getProperty: function (k) { return props.hasOwnProperty(k) ? props[k] : null; },
          setProperty: function (k, v) { props[k] = String(v); }
        };
      }
    },
    CacheService: {
      getScriptCache: function () {
        return {
          get: cacheGet,
          put: function (k, v, ttl) {
            if (String(v).length > 100000) throw new Error('Valeur trop grande pour le cache');
            cache[k] = { v: String(v), fin: g.horloge + (ttl || 600) * 1000 };
          },
          getAll: function (cles) { var o = {}; cles.forEach(function (k) { var v = cacheGet(k); if (v !== null) o[k] = v; }); return o; },
          putAll: function (obj, ttl) { Object.keys(obj).forEach(function (k) { cache[k] = { v: String(obj[k]), fin: g.horloge + (ttl || 600) * 1000 }; }); },
          remove: function (k) { delete cache[k]; }
        };
      }
    },
    LockService: {
      getScriptLock: function () {
        return {
          waitLock: function () { if (g.verrouOccupe) throw new Error('Délai dépassé'); g.verrouTenu = true; },
          releaseLock: function () { g.verrouTenu = false; }
        };
      }
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: function (s) {
        return { contenu: s, setMimeType: function (m) { this.mime = m; return this; }, getContent: function () { return this.contenu; } };
      }
    },
    Utilities: {
      getUuid: function () { return crypto.randomUUID(); },
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: function (alg, s) {
        return Array.prototype.map.call(crypto.createHash('sha256').update(String(s), 'utf8').digest(), function (b) { return b > 127 ? b - 256 : b; });
      },
      formatDate: function (d) { return d.toISOString().slice(0, 16).replace('T', ' ').replace(':', '-'); }
    },
    Session: { getScriptTimeZone: function () { return 'Africa/Lome'; } },
    ScriptApp: {
      WeekDay: { SUNDAY: 'SUNDAY' },
      getProjectTriggers: function () { return declencheurs.slice(); },
      deleteTrigger: function (t) { declencheurs = declencheurs.filter(function (x) { return x !== t; }); },
      newTrigger: function (fn) {
        var t = { getHandlerFunction: function () { return fn; } };
        var b = {
          timeBased: function () { return b; }, onWeekDay: function () { return b; }, atHour: function () { return b; },
          create: function () { declencheurs.push(t); return t; }
        };
        return b;
      }
    },
    DriveApp: {
      getFoldersByName: function (n) { return iterateur(dossiers.filter(function (d) { return d.nom === n; })); },
      createFolder: function (n) {
        var d = { nom: n, fichiers: [], getFiles: function () { return iterateur(this.fichiers.filter(function (f) { return !f.corbeille; })); } };
        dossiers.push(d);
        return d;
      },
      getFileById: function () {
        return {
          makeCopy: function (nom, dossier) {
            var date = new Date(g.horloge + dossier.fichiers.length);
            var f = { nom: nom, corbeille: false, getDateCreated: function () { return date; }, setTrashed: function (v) { this.corbeille = v; } };
            dossier.fichiers.push(f);
            g.copiesDrive.push(nom);
            return f;
          }
        };
      }
    },
    Logger: { log: function () {} },
    console: { log: function () {}, error: function () {} }
  };
  g.props = props;
  g.declencheurs = function () { return declencheurs; };
  g.dossiers = dossiers;
  return g;
}

/* ------------------------------- Tests -------------------------------- */

function lancerTestsServeur(racine, journaliser) {
  var log = journaliser || function () {};
  var res = { reussis: 0, echecs: 0 };
  function test(nom, fn) {
    try { fn(); res.reussis++; log('  ok   ' + nom); }
    catch (e) { res.echecs++; log('  ÉCHEC ' + nom + '\n       ' + (e && e.stack || e)); }
  }
  function vrai(c, msg) { if (!c) throw new Error(msg || 'assertion fausse'); }
  function egal(a, b, msg) {
    if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error((msg || '') + ' obtenu ' + JSON.stringify(a) + ', attendu ' + JSON.stringify(b));
  }

  var codeGs = fs.readFileSync(path.join(racine, 'apps-script', 'Code.gs'), 'utf8');
  var logique = fs.readFileSync(path.join(racine, 'js', 'logic.js'), 'utf8');

  test('Code.gs contient exactement js/logic.js', function () {
    var extrait = sync.extraireLogique(codeGs);
    vrai(extrait !== null, 'repères absents');
    egal(extrait.trim() === logique.trim(), true, 'lance : node tests/sync-code-gs.js —');
  });

  function demarrer() {
    var g = creerGoogle();
    var ctx = vm.createContext(Object.assign({}, g.globals));
    vm.runInContext(codeGs, ctx, { filename: 'Code.gs' });
    g.ctx = ctx;
    g.post = function (action, params, rid) {
      var sortie = ctx.doPost({ postData: { contents: JSON.stringify({ action: action, params: params || {}, rid: rid || crypto.randomUUID() }) } });
      return JSON.parse(sortie.getContent());
    };
    g.get = function (action) {
      return JSON.parse(ctx.doGet({ parameter: { action: action || 'donnees' } }).getContent());
    };
    return g;
  }

  var ADMIN = 'Admin-Secret-2026';
  function joueurs(n, prefixe) {
    var t = [];
    for (var i = 1; i <= n; i++) t.push({ pseudo: (prefixe || 'Serveur') + ' ' + i, classe: '3e A' });
    return t;
  }

  test('installer() crée les 5 feuilles, le poivre et une seule sauvegarde programmée', function () {
    var g = demarrer();
    var texte = g.ctx.installer();
    var noms = g.classeur.feuilles.map(function (f) { return f.nom; });
    egal(noms.sort(), ['Competitions', 'Historique', 'Joueurs', 'Matchs', 'Tirages']);
    vrai(g.props.POIVRE && g.props.POIVRE.length > 30, 'poivre');
    vrai(/À DÉFINIR/.test(texte), 'signale le code admin manquant');
    g.ctx.installer();
    egal(g.declencheurs().length, 1, 'pas de déclencheur en double');
    egal(g.classeur.getSheetByName('Matchs').getRange(1, 1, 1, 3).getValues()[0], ['id', 'comp', 'etape']);
  });

  test('Création, lecture publique sans secret, code jamais stocké en clair', function () {
    var g = demarrer();
    g.ctx.installer();
    var r = g.post('creerCompetition', { type: 'championnat', nom: 'Coupe du lundi', date: '2026-12-07', joueurs: joueurs(6), appareil: 'nav1' });
    vrai(r.ok, JSON.stringify(r));
    var code = r.data.code;
    var feuille = JSON.stringify(g.classeur.getSheetByName('Competitions').cellules);
    vrai(feuille.indexOf(code) < 0 && feuille.indexOf(code.replace('-', '')) < 0, 'code en clair dans la feuille');
    vrai(feuille.indexOf('code_hash') >= 0);
    var d = g.get();
    vrai(d.ok);
    egal(d.data.competitions.length, 1);
    egal(d.data.joueurs.length, 6);
    vrai(JSON.stringify(d).indexOf('code_hash') < 0 && JSON.stringify(d).indexOf('code_sel') < 0, 'secret publié');
  });

  test('Formules neutralisées dans les feuilles', function () {
    var g = demarrer();
    g.ctx.installer();
    var r = g.post('creerCompetition', { type: 'championnat', nom: '=IMPORTXML("http://x";"//a")', date: '2026-12-07', joueurs: joueurs(6, 'Form') });
    vrai(r.ok, JSON.stringify(r));
    var r2 = g.post('creerCompetition', { type: 'championnat', nom: 'Ok', date: '2026-12-07', joueurs: [{ pseudo: '=cmd|calc' }].concat(joueurs(5, 'F2')) });
    egal(r2.ok, false);
    egal(g.formulesEcrites, [], 'aucune valeur commençant par = + - @ écrite');
  });

  test('Partie complète par l’API : types conservés après relecture des feuilles', function () {
    var g = demarrer();
    g.ctx.installer();
    g.props.ADMIN_CODE = ADMIN;
    var r = g.post('creerCompetition', { type: 'tournoi', nom: 'Tournoi du vendredi', date: '2026-12-11', joueurs: joueurs(8, 'Api'), code: ADMIN });
    vrai(r.ok, JSON.stringify(r));
    var id = r.data.comp.id, code = r.data.code;
    egal(r.data.comp.statut, 'validee', 'créé par l’admin : validé');
    vrai(g.post('tirage', { comp: id, code: code, type: 'poules' }).ok);
    var d = g.get().data;
    var ms = d.matchs.filter(function (m) { return m.comp === id; });
    egal(ms.length, 12);
    ms.forEach(function (m, i) {
      var x = g.post('score', { comp: id, code: code, match: m.id, s1: i % 4, s2: (i + 1) % 3 });
      vrai(x.ok, JSON.stringify(x));
    });
    vrai(g.post('lancerFinales', { comp: id, code: code }).ok);
    for (var tour = 0; tour < 3; tour++) {
      g.get().data.matchs.filter(function (m) { return m.comp === id && m.statut === 'a_jouer'; }).forEach(function (m) {
        var x = g.post('score', { comp: id, code: code, match: m.id, s1: 1, s2: 1, tab1: 4, tab2: 2, prolongation: true });
        vrai(x.ok, JSON.stringify(x));
      });
    }
    d = g.get().data;
    var c = d.competitions.filter(function (x) { return x.id === id; })[0];
    egal(c.phase, 'terminee');
    vrai(c.podium && c.podium.premier, 'podium');
    var f = d.matchs.filter(function (m) { return m.comp === id && m.etape === 'F'; })[0];
    egal([typeof f.s1, f.prolongation, f.tab1, f.num], ['number', true, 4, 1]);
    vrai(Array.isArray(c.joueurs) && c.poules && c.poules.A.length === 4, 'JSON relu');
    egal(g.ecrituresHorsVerrou || 0, 0, 'toutes les écritures sous verrou');
  });

  test('Double clic : même identifiant de requête = une seule création', function () {
    var g = demarrer();
    g.ctx.installer();
    var p = { type: 'championnat', nom: 'Double clic', date: '2026-12-07', joueurs: joueurs(6, 'Dc') };
    var a = g.post('creerCompetition', p, 'rid-unique-1');
    var b = g.post('creerCompetition', p, 'rid-unique-1');
    egal(a, b);
    egal(g.get().data.competitions.length, 1);
  });

  test('Limitation des créations abusives', function () {
    var g = demarrer();
    g.ctx.installer();
    var ok = 0, refus = null;
    for (var i = 0; i < 5; i++) {
      var r = g.post('creerCompetition', { type: 'championnat', nom: 'Spam ' + i, date: '2026-12-07', joueurs: joueurs(6, 'Sp' + i), appareil: 'meme-navigateur' });
      if (r.ok) ok++; else refus = r;
    }
    egal(ok, 3);
    egal(refus.code, 'LIMITE');
    var autres = 0;
    for (var k = 0; k < 6; k++) {
      var r2 = g.post('creerCompetition', { type: 'championnat', nom: 'Autre ' + k, date: '2026-12-07', joueurs: joueurs(6, 'Au' + k), appareil: 'nav-' + k });
      if (r2.ok) autres++;
    }
    egal(autres, 3, 'limite globale de 6 en 10 minutes');
    g.horloge += 11 * 60 * 1000;
    vrai(g.post('creerCompetition', { type: 'championnat', nom: 'Plus tard', date: '2026-12-07', joueurs: joueurs(6, 'Pt'), appareil: 'x' }).ok, 'fenêtre écoulée');
  });

  test('Codes faux : blocage après 8 essais, l’admin passe toujours', function () {
    var g = demarrer();
    g.ctx.installer();
    g.props.ADMIN_CODE = ADMIN;
    var r = g.post('creerCompetition', { type: 'championnat', nom: 'Verrou', date: '2026-12-07', joueurs: joueurs(6, 'Vr') });
    var id = r.data.comp.id, code = r.data.code;
    for (var i = 0; i < 8; i++) egal(g.post('verifierCode', { comp: id, code: 'ZZZZ-ZZZZ' }).code, 'CODE_INVALIDE');
    egal(g.post('verifierCode', { comp: id, code: code }).code, 'BLOQUE');
    egal(g.post('verifierCode', { comp: id, code: ADMIN }).data.role, 'admin');
    g.horloge += 16 * 60 * 1000;
    egal(g.post('verifierCode', { comp: id, code: code }).data.role, 'organisateur');
  });

  test('Code admin : absent ou trop court = administration désactivée', function () {
    var g = demarrer();
    g.ctx.installer();
    egal(g.post('verifierCode', { code: 'nimportequoi' }).code, 'CODE_INVALIDE');
    g.props.ADMIN_CODE = 'court';
    egal(g.post('verifierCode', { code: 'court' }).code, 'CODE_INVALIDE');
    g.props.ADMIN_CODE = ADMIN;
    egal(g.post('verifierCode', { code: ADMIN }).data.role, 'admin');
  });

  test('Serveur occupé : message clair, rien d’écrit', function () {
    var g = demarrer();
    g.ctx.installer();
    g.verrouOccupe = true;
    var r = g.post('creerCompetition', { type: 'championnat', nom: 'Occupé', date: '2026-12-07', joueurs: joueurs(6, 'Oc') });
    egal(r.code, 'OCCUPE');
    g.verrouOccupe = false;
    egal(g.get().data.competitions.length, 0);
  });

  test('Requêtes invalides et piège anti-robot', function () {
    var g = demarrer();
    g.ctx.installer();
    egal(JSON.parse(g.ctx.doPost({ postData: { contents: 'pas du json' } }).getContent()).code, 'REQUETE');
    egal(g.post('inconnue', {}).code, 'ACTION_INCONNUE');
    egal(g.post('creerCompetition', { site_web: 'http://spam', type: 'championnat' }).code, 'REFUSE');
    egal(g.get('autre').code, 'ACTION_INCONNUE');
  });

  test('Sauvegarde : copie dans Drive, 12 gardées au maximum', function () {
    var g = demarrer();
    g.ctx.installer();
    g.props.ADMIN_CODE = ADMIN;
    egal(g.post('sauvegarder', { code: 'faux' }).code, 'CODE_INVALIDE');
    for (var i = 0; i < 14; i++) { g.horloge += 1000; g.ctx.sauvegardeHebdomadaire(); }
    var r = g.post('sauvegarder', { code: ADMIN });
    vrai(r.ok, JSON.stringify(r));
    egal(g.copiesDrive.length, 15);
    var actives = g.dossiers[0].fichiers.filter(function (f) { return !f.corbeille; });
    egal(actives.length, 12);
  });

  test('Relecture après modification manuelle des colonnes dans la feuille', function () {
    var g = demarrer();
    g.ctx.installer();
    var r = g.post('creerCompetition', { type: 'championnat', nom: 'Colonnes', date: '2026-12-07', joueurs: joueurs(6, 'Col') });
    var sh = g.classeur.getSheetByName('Joueurs');
    // Quelqu'un inverse deux colonnes à la main : la lecture se fait par nom d'entête.
    sh.cellules.forEach(function (l) { var x = l[1]; l[1] = l[2]; l[2] = x; });
    var d = g.get('donnees');
    g.ctx.installer();
    var d2 = g.get('donnees');
    egal(d2.data.joueurs.map(function (j) { return j.pseudo; }).sort(), joueurs(6, 'Col').map(function (j) { return j.pseudo; }).sort());
    vrai(r.ok && d.ok);
  });

  return res;
}

module.exports = lancerTestsServeur;
