/*
 * AK Cup — Google Apps Script
 *
 * Fichier unique à coller dans l'éditeur Apps Script du classeur
 * (Extensions > Apps Script > Code.gs).
 *
 * Partie 1 : logique partagée, copie exacte de js/logic.js
 *            (régénérée par : node tests/sync-code-gs.js).
 * Partie 2 : serveur (lecture/écriture des feuilles, codes, verrou,
 *            limites, cache, sauvegarde).
 *
 * Aucun secret ici : le code admin est dans les propriétés du script.
 */

// ===== DÉBUT DE LA LOGIQUE PARTAGÉE (copie exacte de js/logic.js, ne pas modifier ici) =====
/*
 * AK Cup — logique partagée
 *
 * Ce fichier fonctionne tel quel :
 *   - dans le navigateur (variable globale AKLogic) ;
 *   - dans Node.js (tests : require('../js/logic.js')) ;
 *   - dans Google Apps Script (il est recopié en tête de apps-script/Code.gs).
 *
 * Il ne contient aucun secret. Toute règle du jeu (calendrier, classement,
 * départage, forfaits, phases finales, statistiques) est écrite ici une seule fois.
 */
var AKLogic = (function () {
  'use strict';

  var L = {};
  L.VERSION = '1.0.0';

  /* ------------------------------------------------------------------ */
  /* Règles                                                              */
  /* ------------------------------------------------------------------ */

  L.REGLES = {
    championnat: { min: 6, max: 9, jours: 4, minutesParMatch: 3 },
    tournoi: { min: 8, max: 16, conseille: 12, minutesParMatch: 5 },
    points: { victoire: 3, nul: 1, defaite: 0 },
    butsForfait: 3,
    scoreMax: 99
  };

  L.ETAPES_ELIM = ['DF', 'PF', 'F'];
  L.NOMS_ETAPES = {
    J: 'Journée',
    A: 'Poule A',
    B: 'Poule B',
    DF: 'Demi-finale',
    PF: 'Match pour la 3e place',
    F: 'Finale'
  };
  L.NOMS_JOURS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];
  L.NOMS_PHASES = {
    inscription: 'Tirage à faire',
    en_cours: 'En cours',
    finales: 'Phases finales',
    terminee: 'Terminé'
  };
  var ORDRE_ELIM = { DF: 0, PF: 2, F: 3 };

  /* ------------------------------------------------------------------ */
  /* Schéma des feuilles Google Sheets                                   */
  /* Types : s = texte, n = nombre, b = oui/non, j = JSON                */
  /* ------------------------------------------------------------------ */

  L.SCHEMA = {
    joueurs: [
      ['id', 's'], ['pseudo', 's'], ['classe', 's'], ['photo', 's'], ['equipe', 's'],
      ['cree_le', 's'], ['maj_le', 's']
    ],
    competitions: [
      ['id', 's'], ['type', 's'], ['nom', 's'], ['classe', 'b'], ['statut', 's'], ['phase', 's'],
      ['date_debut', 's'], ['joueurs', 'j'], ['poules', 'j'], ['lots', 'j'], ['abandons', 'j'],
      ['jours_reportes', 'j'], ['podium', 'j'], ['code_hash', 's'], ['code_sel', 's'],
      ['cree_le', 's'], ['maj_le', 's']
    ],
    matchs: [
      ['id', 's'], ['comp', 's'], ['etape', 's'], ['num', 'n'], ['jour', 'n'], ['date', 's'],
      ['ordre', 'n'], ['j1', 's'], ['j2', 's'], ['s1', 'n'], ['s2', 'n'], ['tab1', 'n'], ['tab2', 'n'],
      ['prolongation', 'b'], ['forfait', 's'], ['gagnant', 's'], ['reporte', 'b'], ['premier', 's'],
      ['statut', 's'], ['joue_le', 's'], ['maj_le', 's']
    ],
    tirages: [
      ['id', 's'], ['comp', 's'], ['type', 's'], ['cible', 's'], ['resultat', 'j'],
      ['cree_le', 's'], ['annule_le', 's']
    ],
    historique: [
      ['id', 's'], ['date', 's'], ['comp', 's'], ['match', 's'], ['action', 's'], ['detail', 'j'], ['par', 's']
    ]
  };
  L.TABLES = ['joueurs', 'competitions', 'matchs', 'tirages', 'historique'];
  L.CHAMPS_PRIVES = { competitions: ['code_hash', 'code_sel'] };

  L.colonnes = function (table) {
    return L.SCHEMA[table].map(function (c) { return c[0]; });
  };
  L.typeColonne = function (table, col) {
    var def = L.SCHEMA[table].filter(function (c) { return c[0] === col; })[0];
    return def ? def[1] : 's';
  };

  /** Valeur JS -> texte de cellule (jamais interprété comme formule). */
  L.versCellule = function (v, type) {
    var s;
    if (type === 'b') s = v ? 'oui' : '';
    else if (type === 'n') s = (v === null || v === undefined || v === '' || isNaN(Number(v))) ? '' : String(Number(v));
    else if (type === 'j') s = (v === null || v === undefined) ? '' : JSON.stringify(v);
    else s = (v === null || v === undefined) ? '' : String(v);
    if (/^[=+\-@\t\r\n]/.test(s)) s = "'" + s;
    return s;
  };

  /** Texte de cellule -> valeur JS. */
  L.depuisCellule = function (v, type) {
    if (v instanceof Date) v = L.isoDepuisDate(v);
    var s = (v === null || v === undefined) ? '' : String(v);
    if (s.charAt(0) === "'") s = s.slice(1);
    if (type === 'b') return s === 'oui' || s === 'TRUE' || s === 'true' || s === 'VRAI';
    if (type === 'n') {
      if (s.trim() === '') return null;
      var n = Number(s);
      return isNaN(n) ? null : n;
    }
    if (type === 'j') {
      if (s.trim() === '') return null;
      try { return JSON.parse(s); } catch (e) { return null; }
    }
    return s;
  };

  L.objetDepuisLigne = function (table, entetes, ligne) {
    var o = {};
    L.SCHEMA[table].forEach(function (def) {
      var i = entetes.indexOf(def[0]);
      o[def[0]] = L.depuisCellule(i >= 0 ? ligne[i] : '', def[1]);
    });
    return L.normaliserLigne(table, o);
  };

  L.ligneDepuisObjet = function (table, o) {
    return L.SCHEMA[table].map(function (def) { return L.versCellule(o[def[0]], def[1]); });
  };

  /** Valeurs par défaut pour qu'aucune ligne incomplète ne casse les calculs. */
  L.normaliserLigne = function (table, o) {
    if (table === 'competitions') {
      if (!Array.isArray(o.joueurs)) o.joueurs = [];
      if (!Array.isArray(o.abandons)) o.abandons = [];
      if (!Array.isArray(o.jours_reportes)) o.jours_reportes = [];
      if (!o.phase) o.phase = 'inscription';
      if (!o.statut) o.statut = 'en_attente';
    }
    if (table === 'matchs') {
      if (!o.statut) o.statut = 'a_jouer';
      o.forfait = o.forfait || '';
      o.gagnant = o.gagnant || '';
      o.premier = o.premier || '';
    }
    return o;
  };

  L.normaliserDb = function (db) {
    db = db || {};
    var res = {};
    L.TABLES.forEach(function (t) {
      res[t] = Array.isArray(db[t]) ? db[t].map(function (o) { return L.normaliserLigne(t, o); }) : [];
    });
    return res;
  };

  /* ------------------------------------------------------------------ */
  /* Textes, validation, protection contre l'injection                   */
  /* ------------------------------------------------------------------ */

  /** Nettoie un texte libre : pas de caractères de contrôle, pas de < >, pas de formule. */
  L.nettoyerTexte = function (v, max) {
    var s = (v === null || v === undefined) ? '' : String(v);
    s = s.replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u2028\u2029\uFEFF]/g, ' ');
    s = s.replace(/[<>"`\\{}]/g, '');
    s = s.replace(/\s+/g, ' ').trim();
    s = s.replace(/^[=+\-@'\s]+/, '');
    if (max && s.length > max) s = s.slice(0, max).trim();
    return s;
  };

  var ACCENTS = [
    [/[àáâãäåā]/g, 'a'], [/[çć]/g, 'c'], [/[èéêëē]/g, 'e'], [/[ìíîïī]/g, 'i'], [/ñ/g, 'n'],
    [/[òóôõöøō]/g, 'o'], [/[ùúûüū]/g, 'u'], [/[ýÿ]/g, 'y'], [/œ/g, 'oe'], [/æ/g, 'ae'], [/ß/g, 'ss']
  ];
  L.sansAccents = function (s) {
    s = String(s || '').toLowerCase();
    ACCENTS.forEach(function (r) { s = s.replace(r[0], r[1]); });
    return s;
  };
  /** Forme utilisée pour vérifier qu'un pseudo est unique (casse, accents et séparateurs ignorés). */
  L.normaliserPseudo = function (s) {
    return L.sansAccents(s).replace(/[^a-z0-9]/g, '');
  };
  L.pseudoValide = function (s) {
    return /^[A-Za-z0-9À-ÖØ-öø-ÿ][A-Za-z0-9À-ÖØ-öø-ÿ _.\-]{1,19}$/.test(String(s || '')) &&
      L.normaliserPseudo(s).length >= 2;
  };
  L.urlPhotoValide = function (s) {
    s = String(s || '');
    return s === '' || (s.length <= 300 && /^https:\/\/[A-Za-z0-9.\-]+(:\d+)?(\/[^\s"'<>\\`]*)?$/.test(s));
  };

  /* ------------------------------------------------------------------ */
  /* Dates (format AAAA-MM-JJ, calculées en UTC pour éviter les décalages) */
  /* ------------------------------------------------------------------ */

  function deuxChiffres(n) { return (n < 10 ? '0' : '') + n; }
  L.isoDepuisDate = function (d) {
    return d.getFullYear() + '-' + deuxChiffres(d.getMonth() + 1) + '-' + deuxChiffres(d.getDate());
  };
  function dateUTC(iso) {
    var p = String(iso).split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }
  L.dateValide = function (iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return false;
    var d = dateUTC(iso);
    return d.getUTCFullYear() + '-' + deuxChiffres(d.getUTCMonth() + 1) + '-' + deuxChiffres(d.getUTCDate()) === iso;
  };
  L.ajouterJours = function (iso, n) {
    var d = dateUTC(iso);
    d.setUTCDate(d.getUTCDate() + n);
    return d.getUTCFullYear() + '-' + deuxChiffres(d.getUTCMonth() + 1) + '-' + deuxChiffres(d.getUTCDate());
  };
  /** 0 = dimanche, 1 = lundi… */
  L.jourSemaine = function (iso) { return dateUTC(iso).getUTCDay(); };
  L.lundiDe = function (iso) {
    var j = L.jourSemaine(iso);
    return L.ajouterJours(iso, j === 0 ? -6 : 1 - j);
  };

  /* ------------------------------------------------------------------ */
  /* SHA-256 (pur JavaScript, identique partout)                         */
  /* ------------------------------------------------------------------ */

  var K256 = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function utf8(str) {
    var out = [];
    for (var i = 0; i < str.length; i++) {
      var c = str.charCodeAt(i);
      if (c < 0x80) out.push(c);
      else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
      else if (c >= 0xd800 && c < 0xdc00 && i + 1 < str.length) {
        var c2 = str.charCodeAt(++i);
        var cp = 0x10000 + ((c - 0xd800) << 10) + (c2 - 0xdc00);
        out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
      } else out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    return out;
  }
  function ror(x, n) { return (x >>> n) | (x << (32 - n)); }
  L.sha256 = function (str) {
    var b = utf8(String(str));
    var len = b.length;
    b.push(0x80);
    while (b.length % 64 !== 56) b.push(0);
    var hi = Math.floor(len / 0x20000000), lo = (len * 8) >>> 0;
    b.push((hi >>> 24) & 255, (hi >>> 16) & 255, (hi >>> 8) & 255, hi & 255,
      (lo >>> 24) & 255, (lo >>> 16) & 255, (lo >>> 8) & 255, lo & 255);
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Array(64);
    for (var i = 0; i < b.length; i += 64) {
      var t;
      for (t = 0; t < 16; t++) w[t] = ((b[i + 4 * t] << 24) | (b[i + 4 * t + 1] << 16) | (b[i + 4 * t + 2] << 8) | b[i + 4 * t + 3]) >>> 0;
      for (t = 16; t < 64; t++) {
        var x = w[t - 15], y = w[t - 2];
        var s0 = ror(x, 7) ^ ror(x, 18) ^ (x >>> 3);
        var s1 = ror(y, 17) ^ ror(y, 19) ^ (y >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      var a = H[0], bb = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = ror(e, 6) ^ ror(e, 11) ^ ror(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + K256[t] + w[t]) >>> 0;
        var S0 = ror(a, 2) ^ ror(a, 13) ^ ror(a, 22);
        var mj = (a & bb) ^ (a & c) ^ (bb & c);
        var t2 = (S0 + mj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = bb; bb = a; a = (t1 + t2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + bb) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(function (v) { return ('00000000' + v.toString(16)).slice(-8); }).join('');
  };

  /** Comparaison en temps constant (évite de deviner un code caractère par caractère). */
  L.egaliteSure = function (a, b) {
    a = String(a); b = String(b);
    if (a.length !== b.length) return false;
    var r = 0;
    for (var i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
    return r === 0;
  };

  /* ------------------------------------------------------------------ */
  /* Codes organisateur                                                  */
  /* ------------------------------------------------------------------ */

  var ALPHA_CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  L.genererCode = function (octets) {
    var s = '';
    for (var i = 0; i < 8; i++) {
      s += ALPHA_CODE.charAt(octets[i] % ALPHA_CODE.length);
      if (i === 3) s += '-';
    }
    return s;
  };
  L.normaliserCode = function (c) { return String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
  L.hacherCode = function (code, sel, poivre) {
    return L.sha256('akcup|' + (poivre || '') + '|' + sel + '|' + L.normaliserCode(code));
  };

  /* ------------------------------------------------------------------ */
  /* Hasard                                                              */
  /* ------------------------------------------------------------------ */

  L.melanger = function (t, rand) {
    for (var i = t.length - 1; i > 0; i--) {
      var j = Math.floor(rand() * (i + 1));
      var x = t[i]; t[i] = t[j]; t[j] = x;
    }
    return t;
  };
  /** Générateur déterministe (démo et tests). */
  L.aleaGraine = function (graine) {
    var a = graine >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* ------------------------------------------------------------------ */
  /* Calendriers                                                         */
  /* ------------------------------------------------------------------ */

  /**
   * Toutes-rondes par la méthode du cercle.
   * Retourne une liste de rondes ; une ronde = liste de paires [a, b] d'indices 0..n-1.
   * n impair : dans la ronde r, i et j s'affrontent si i + j ≡ 2r (mod n) ; le joueur r est exempt.
   * n pair : même principe sur n-1 joueurs, l'exempt de la ronde affronte le joueur n-1.
   */
  L.rondesToutesRondes = function (n) {
    var rondes = [], r, i, j;
    if (n < 2) return rondes;
    if (n % 2 === 1) {
      for (r = 0; r < n; r++) {
        var ronde = [];
        for (i = 0; i < n; i++) {
          j = ((2 * r - i) % n + n) % n;
          if (i < j) ronde.push([i, j]);
        }
        rondes.push(ronde);
      }
    } else {
      var m = n - 1;
      for (r = 0; r < m; r++) {
        var ronde2 = [[r, m]];
        for (i = 0; i < m; i++) {
          j = ((2 * r - i) % m + m) % m;
          if (i < j) ronde2.push([i, j]);
        }
        rondes.push(ronde2);
      }
    }
    return rondes;
  };

  /**
   * Répartit toutes les rencontres de n joueurs sur nbJours jours,
   * au plus 2 matchs par joueur et par jour, au moins un match chaque jour.
   * Retourne une liste de jours ; un jour = liste de paires d'indices.
   */
  L.repartirJours = function (n, nbJours) {
    var rondes = L.rondesToutesRondes(n);
    var R = rondes.length, jours = [], k;
    if (R >= nbJours && R <= 2 * nbJours) {
      // Une ronde = au plus 1 match par joueur, donc 2 rondes par jour = au plus 2 matchs.
      var doubles = R - nbJours, idx = 0;
      for (k = 0; k < nbJours; k++) {
        var jour = rondes[idx++].slice();
        if (k < doubles) jour = jour.concat(rondes[idx++]);
        jours.push(jour);
      }
      return jours;
    }
    if (n % 2 === 1 && (n - 1) / 2 === nbJours) {
      // n impair (9 joueurs sur 4 jours) : on associe les rondes a et n-a, et on ajoute le match (a, n-a)
      // de la ronde 0. Chacun joue alors exactement 2 matchs par jour.
      for (var a = 1; a <= (n - 1) / 2; a++) {
        jours.push(rondes[a].concat(rondes[n - a]).concat([[a, n - a]]));
      }
      return jours;
    }
    throw new Error('Impossible de répartir ' + n + ' joueurs sur ' + nbJours + ' jours.');
  };

  /**
   * Ordonne des matchs ({j1, j2, ...}) pour éviter qu'un joueur enchaîne deux matchs,
   * en faisant passer en priorité ceux qui attendent depuis le plus longtemps.
   * Retourne les mêmes objets, dans le nouvel ordre.
   */
  L.ordonnerMatchs = function (matchs, rand) {
    var restant = L.melanger(matchs.slice(), rand);
    var res = [], dernier = {};
    while (restant.length) {
      var pos = res.length, meilleur = 0, meilleurScore = -Infinity;
      for (var i = 0; i < restant.length; i++) {
        var m = restant[i];
        var la = dernier.hasOwnProperty(m.j1) ? dernier[m.j1] : -1000;
        var lb = dernier.hasOwnProperty(m.j2) ? dernier[m.j2] : -1000;
        var repos = Math.min(pos - la, pos - lb);
        var score = Math.min(repos, 1000) * 1000 + Math.min(pos - la + pos - lb, 2000) / 10;
        if (score > meilleurScore) { meilleurScore = score; meilleur = i; }
      }
      var choisi = restant.splice(meilleur, 1)[0];
      dernier[choisi.j1] = pos;
      dernier[choisi.j2] = pos;
      res.push(choisi);
    }
    return res;
  };

  L.compterEnchainements = function (matchs) {
    var n = 0;
    for (var i = 1; i < matchs.length; i++) {
      var a = matchs[i - 1], b = matchs[i];
      if (a.j1 === b.j1 || a.j1 === b.j2 || a.j2 === b.j1 || a.j2 === b.j2) n++;
    }
    return n;
  };

  /** Calendrier d'un championnat : [{jour 1..4, ordre, j1, j2}]. Les jours les plus chargés d'abord. */
  L.genererCalendrier = function (joueurs, rand) {
    var n = joueurs.length, R = L.REGLES.championnat;
    if (n < R.min || n > R.max) throw new Error('Un championnat se joue entre ' + R.min + ' et ' + R.max + ' joueurs.');
    var place = L.melanger(joueurs.slice(), rand);
    var jours = L.repartirJours(n, R.jours);
    jours.sort(function (a, b) { return b.length - a.length; });
    var res = [];
    jours.forEach(function (paires, k) {
      var ms = paires.map(function (p) {
        var x = { j1: place[p[0]], j2: place[p[1]] };
        if (rand() < 0.5) x = { j1: x.j2, j2: x.j1 };
        return x;
      });
      L.ordonnerMatchs(ms, rand).forEach(function (m, i) {
        res.push({ jour: k + 1, ordre: i + 1, j1: m.j1, j2: m.j2 });
      });
    });
    return res;
  };

  /**
   * Deux poules équilibrées (écart de taille au plus 1).
   * niveau(id) optionnel : les joueurs sont rangés par niveau puis répartis par paires
   * (un de chaque paire dans chaque poule), le hasard décidant à l'intérieur de chaque paire.
   */
  L.repartirPoules = function (joueurs, rand, niveau) {
    var liste = L.melanger(joueurs.slice(), rand);
    if (niveau) {
      var rang = {};
      liste.forEach(function (id, i) { rang[id] = i; });
      liste.sort(function (a, b) { return (niveau(b) - niveau(a)) || (rang[a] - rang[b]); });
    }
    var A = [], B = [];
    for (var i = 0; i < liste.length; i += 2) {
      var pot = liste.slice(i, i + 2);
      if (pot.length === 2) {
        if (rand() < 0.5) pot.reverse();
        A.push(pot[0]); B.push(pot[1]);
      } else {
        (rand() < 0.5 ? A : B).push(pot[0]);
      }
    }
    return { A: A, B: B };
  };

  /** Matchs de poules d'un tournoi, dans un ordre de passage sur une seule console. */
  L.genererMatchsPoules = function (poules, rand) {
    var tous = [];
    ['A', 'B'].forEach(function (g) {
      var ids = poules[g] || [];
      L.rondesToutesRondes(ids.length).forEach(function (ronde) {
        ronde.forEach(function (p) {
          var x = { etape: g, j1: ids[p[0]], j2: ids[p[1]] };
          if (rand() < 0.5) x = { etape: g, j1: x.j2, j2: x.j1 };
          tous.push(x);
        });
      });
    });
    return L.ordonnerMatchs(tous, rand);
  };

  L.nbMatchsTournoi = function (n) {
    var a = Math.ceil(n / 2), b = Math.floor(n / 2);
    return a * (a - 1) / 2 + b * (b - 1) / 2 + 4;
  };
  L.dureeTournoiMinutes = function (n) {
    return L.nbMatchsTournoi(n) * L.REGLES.tournoi.minutesParMatch;
  };
  L.formaterDuree = function (minutes) {
    var h = Math.floor(minutes / 60), m = minutes % 60;
    if (!h) return m + ' min';
    return h + ' h ' + (m < 10 ? '0' : '') + m;
  };

  /* ------------------------------------------------------------------ */
  /* Classements et départage                                            */
  /* ------------------------------------------------------------------ */

  L.estElim = function (m) { return L.ETAPES_ELIM.indexOf(m.etape) >= 0; };

  function ligneVide(id) {
    return { joueur: id, J: 0, V: 0, N: 0, D: 0, BP: 0, BC: 0, DB: 0, Pts: 0, F: 0, departage: '' };
  }

  /** Ajoute un match terminé à deux lignes de classement. */
  function compter(a, b, m) {
    a.J++; b.J++;
    if (m.forfait === 'deux') { a.D++; b.D++; a.F++; b.F++; return; }
    if (m.forfait === 'j1') a.F++;
    if (m.forfait === 'j2') b.F++;
    var s1 = m.s1 || 0, s2 = m.s2 || 0;
    a.BP += s1; a.BC += s2; b.BP += s2; b.BC += s1;
    if (s1 > s2) { a.V++; b.D++; a.Pts += 3; }
    else if (s1 < s2) { b.V++; a.D++; b.Pts += 3; }
    else { a.N++; b.N++; a.Pts += 1; b.Pts += 1; }
  }

  /**
   * Classement d'un groupe de joueurs à partir de matchs de championnat ou de poule.
   * Départage : points, différence de buts, buts marqués, confrontation directe, tirage (lots).
   * Les buts de forfait (3-0) comptent ici.
   */
  L.classement = function (joueurs, matchs, lots) {
    var lig = {};
    joueurs.forEach(function (id) { lig[id] = ligneVide(id); });
    matchs.forEach(function (m) {
      if (m.statut !== 'termine' || L.estElim(m)) return;
      var a = lig[m.j1], b = lig[m.j2];
      if (a && b) compter(a, b, m);
    });
    var rows = joueurs.map(function (id) { var r = lig[id]; r.DB = r.BP - r.BC; return r; });
    function lot(id) {
      return lots && lots[id] !== undefined && lots[id] !== null ? lots[id] : 1000 + joueurs.indexOf(id);
    }
    rows.sort(function (x, y) { return y.Pts - x.Pts || y.DB - x.DB || y.BP - x.BP; });
    var res = [], i = 0;
    while (i < rows.length) {
      var j = i + 1;
      while (j < rows.length && rows[j].Pts === rows[i].Pts && rows[j].DB === rows[i].DB && rows[j].BP === rows[i].BP) j++;
      var groupe = rows.slice(i, j);
      if (groupe.length > 1) {
        var ids = groupe.map(function (r) { return r.joueur; });
        var mini = {};
        ids.forEach(function (id) { mini[id] = ligneVide(id); });
        matchs.forEach(function (m) {
          if (m.statut !== 'termine' || L.estElim(m)) return;
          if (mini[m.j1] && mini[m.j2]) compter(mini[m.j1], mini[m.j2], m);
        });
        groupe.forEach(function (r) {
          var mm = mini[r.joueur];
          r.cdPts = mm.Pts; r.cdDB = mm.BP - mm.BC;
        });
        groupe.sort(function (x, y) { return y.cdPts - x.cdPts || y.cdDB - x.cdDB || lot(x.joueur) - lot(y.joueur); });
        for (var k = 0; k < groupe.length; k++) {
          var avant = groupe[k - 1], apres = groupe[k + 1], r = groupe[k];
          var egalTirage = function (o) { return o && o.cdPts === r.cdPts && o.cdDB === r.cdDB; };
          r.departage = (egalTirage(avant) || egalTirage(apres)) ? 'tirage' : 'confrontation';
        }
      }
      res = res.concat(groupe);
      i = j;
    }
    res.forEach(function (r, k) { r.rang = k + 1; });
    return res;
  };

  /* ------------------------------------------------------------------ */
  /* Phases finales                                                      */
  /* ------------------------------------------------------------------ */

  /** Vainqueur calculé d'après le score (forfait, score, puis tirs au but). */
  L.calculerGagnant = function (m) {
    if (m.statut !== 'termine') return '';
    if (m.forfait === 'j1') return m.j2;
    if (m.forfait === 'j2') return m.j1;
    if (m.forfait === 'deux') return m.gagnant || '';
    if (m.s1 > m.s2) return m.j1;
    if (m.s2 > m.s1) return m.j2;
    if (m.tab1 !== null && m.tab2 !== null && m.tab1 !== undefined && m.tab2 !== undefined && m.tab1 !== m.tab2) {
      return m.tab1 > m.tab2 ? m.j1 : m.j2;
    }
    return '';
  };
  L.gagnantMatch = function (m) {
    if (!m || m.statut !== 'termine') return '';
    return m.gagnant || L.calculerGagnant(m);
  };
  L.perdantMatch = function (m) {
    var g = L.gagnantMatch(m);
    if (!g) return '';
    return g === m.j1 ? m.j2 : m.j1;
  };

  /** Demi-finales attendues : championnat 1er-4e et 2e-3e ; tournoi 1er A - 2e B et 1er B - 2e A. */
  L.demiFinalesAttendues = function (comp, matchs) {
    var lots = comp.lots || {};
    if (comp.type === 'championnat') {
      var cl = L.classement(comp.joueurs, matchs.filter(function (m) { return m.etape === 'J'; }), lots);
      if (cl.length < 4) return [];
      return [
        { num: 1, j1: cl[0].joueur, j2: cl[3].joueur },
        { num: 2, j1: cl[1].joueur, j2: cl[2].joueur }
      ];
    }
    if (!comp.poules) return [];
    var a = L.classement(comp.poules.A, matchs.filter(function (m) { return m.etape === 'A'; }), lots);
    var b = L.classement(comp.poules.B, matchs.filter(function (m) { return m.etape === 'B'; }), lots);
    if (a.length < 2 || b.length < 2) return [];
    return [
      { num: 1, j1: a[0].joueur, j2: b[1].joueur },
      { num: 2, j1: b[0].joueur, j2: a[1].joueur }
    ];
  };

  /* ------------------------------------------------------------------ */
  /* Statistiques, profils, palmarès                                     */
  /* ------------------------------------------------------------------ */

  /** Officiel = championnat de la classe ou compétition validée par l'admin. */
  L.estOfficielle = function (c) { return !!c && (c.statut === 'validee' || c.classe === true); };

  function compsFiltrees(db, filtre) {
    var res = {};
    db.competitions.forEach(function (c) {
      var off = L.estOfficielle(c);
      if (filtre === 'tout' || (filtre === 'officiel' && off) || (filtre === 'autre' && !off)) res[c.id] = c;
    });
    return res;
  }

  /**
   * Statistiques d'un joueur. filtre : 'officiel' | 'autre' | 'tout'.
   * Les forfaits ne comptent ni dans les matchs joués ni dans les buts (records),
   * ils sont comptés à part.
   */
  L.statsJoueur = function (db, id, filtre) {
    filtre = filtre || 'officiel';
    var comps = compsFiltrees(db, filtre);
    var s = {
      J: 0, V: 0, N: 0, D: 0, BP: 0, BC: 0, Pts: 0,
      forfaitsGagnes: 0, forfaitsPerdus: 0,
      titres: 0, podiums: 0, competitions: 0,
      historique: [], faceAFace: {}, palmares: []
    };
    db.competitions.forEach(function (c) {
      if (!comps[c.id]) return;
      if (c.joueurs.indexOf(id) >= 0) s.competitions++;
      if (c.podium) {
        var place = c.podium.premier === id ? 1 : c.podium.deuxieme === id ? 2 : c.podium.troisieme === id ? 3 : 0;
        if (place) {
          s.podiums++;
          if (place === 1) s.titres++;
          s.palmares.push({ comp: c.id, place: place });
        }
      }
    });
    db.matchs.forEach(function (m) {
      if (!comps[m.comp] || m.statut !== 'termine') return;
      if (m.j1 !== id && m.j2 !== id) return;
      var moi1 = m.j1 === id, adv = moi1 ? m.j2 : m.j1;
      var ff = s.faceAFace[adv] || (s.faceAFace[adv] = { J: 0, V: 0, N: 0, D: 0, BP: 0, BC: 0, F: 0 });
      s.historique.push(m);
      if (m.forfait) {
        var perdu = m.forfait === 'deux' || (m.forfait === 'j1' && moi1) || (m.forfait === 'j2' && !moi1);
        if (perdu) s.forfaitsPerdus++; else s.forfaitsGagnes++;
        ff.F++;
        return;
      }
      var bp = moi1 ? m.s1 : m.s2, bc = moi1 ? m.s2 : m.s1;
      var issue = bp > bc ? 'V' : bp < bc ? 'D' : 'N';
      if (issue === 'N' && L.estElim(m) && m.gagnant) issue = m.gagnant === id ? 'V' : 'D';
      s.J++; s[issue]++; s.BP += bp; s.BC += bc;
      ff.J++; ff[issue]++; ff.BP += bp; ff.BC += bc;
    });
    s.Pts = s.V * 3 + s.N;
    s.historique.sort(function (a, b) {
      var da = (a.date || '') + (a.joue_le || ''), dbb = (b.date || '') + (b.joue_le || '');
      return da < dbb ? 1 : da > dbb ? -1 : 0;
    });
    return s;
  };

  /** Records officiels (forfaits exclus). */
  L.records = function (db) {
    var comps = compsFiltrees(db, 'officiel');
    var joueurs = db.joueurs.map(function (j) {
      var s = L.statsJoueur(db, j.id, 'officiel');
      return { joueur: j.id, J: s.J, V: s.V, N: s.N, D: s.D, BP: s.BP, BC: s.BC, Pts: s.Pts, titres: s.titres, podiums: s.podiums };
    }).filter(function (r) { return r.J > 0 || r.podiums > 0; });
    var buteurs = joueurs.slice().sort(function (a, b) { return b.BP - a.BP || a.J - b.J; }).slice(0, 10);
    var titres = joueurs.filter(function (r) { return r.podiums > 0; })
      .sort(function (a, b) { return b.titres - a.titres || b.podiums - a.podiums; }).slice(0, 10);
    var victoires = joueurs.slice().sort(function (a, b) { return b.V - a.V || b.Pts - a.Pts; }).slice(0, 10);
    var largeVictoire = null, plusDeButs = null;
    db.matchs.forEach(function (m) {
      if (!comps[m.comp] || m.statut !== 'termine' || m.forfait) return;
      var ecart = Math.abs(m.s1 - m.s2), total = m.s1 + m.s2;
      if (ecart > 0 && (!largeVictoire || ecart > largeVictoire.ecart)) largeVictoire = { match: m, ecart: ecart };
      if (!plusDeButs || total > plusDeButs.total) plusDeButs = { match: m, total: total };
    });
    return { buteurs: buteurs, titres: titres, victoires: victoires, largeVictoire: largeVictoire, plusDeButs: plusDeButs };
  };

  /** Compétitions terminées, de la plus récente à la plus ancienne. */
  L.palmares = function (db) {
    return db.competitions.filter(function (c) { return c.phase === 'terminee' && c.podium; })
      .sort(function (a, b) { return a.date_debut < b.date_debut ? 1 : a.date_debut > b.date_debut ? -1 : 0; });
  };

  /** Données sans les champs secrets (hachés quand même). */
  L.vuePublique = function (db) {
    db = L.normaliserDb(db);
    var res = {};
    L.TABLES.forEach(function (t) {
      var prives = L.CHAMPS_PRIVES[t] || [];
      res[t] = db[t].map(function (o) {
        var c = {};
        Object.keys(o).forEach(function (k) { if (prives.indexOf(k) < 0) c[k] = o[k]; });
        return c;
      });
    });
    if (res.historique.length > 1500) res.historique = res.historique.slice(-1500);
    res.version = L.VERSION;
    return res;
  };

  /* ------------------------------------------------------------------ */
  /* Moteur d'actions (utilisé par Apps Script, par le mode démo et les tests) */
  /*                                                                     */
  /* ctx = {                                                             */
  /*   now: '2026-12-07T10:00:00.000Z',                                  */
  /*   rand: function () -> [0,1[,                                       */
  /*   aleaSur: function (n) -> tableau de n octets aléatoires sûrs,     */
  /*   poivre: texte secret du serveur,                                  */
  /*   estCodeAdmin: function (code) -> booléen                          */
  /* }                                                                   */
  /* ------------------------------------------------------------------ */

  function ErreurAK(code, message, details) {
    var e = new Error(message);
    e.akErreur = true;
    e.code = code;
    e.details = details || null;
    return e;
  }
  function echec(code, message, details) { throw ErreurAK(code, message, details); }

  function cloner(o) { return JSON.parse(JSON.stringify(o)); }

  var ALPHA36 = '0123456789abcdefghijklmnopqrstuvwxyz';
  function nouvelId(ctx, prefixe) {
    var t = Date.parse(ctx.now) || 0;
    ctx._seq = (ctx._seq || 0) + 1;
    var s = '';
    for (var i = 0; i < 4; i++) s += ALPHA36.charAt(Math.floor(ctx.rand() * 36));
    return prefixe + t.toString(36) + ctx._seq.toString(36) + s;
  }

  function compOuErreur(db, id) {
    var c = db.competitions.filter(function (x) { return x.id === String(id || ''); })[0];
    if (!c) echec('INTROUVABLE', 'Compétition introuvable (elle a peut-être été supprimée).');
    return c;
  }
  function matchsDe(db, compId) { return db.matchs.filter(function (m) { return m.comp === compId; }); }
  function matchOuErreur(db, comp, id) {
    var m = db.matchs.filter(function (x) { return x.id === String(id || '') && x.comp === comp.id; })[0];
    if (!m) echec('INTROUVABLE', 'Match introuvable.');
    return m;
  }
  function trouverElim(db, comp, etape, num) {
    return db.matchs.filter(function (m) { return m.comp === comp.id && m.etape === etape && m.num === num; })[0] || null;
  }
  function joueurOuErreur(db, id) {
    var j = db.joueurs.filter(function (x) { return x.id === String(id || ''); })[0];
    if (!j) echec('INTROUVABLE', 'Joueur introuvable.');
    return j;
  }

  function journal(db, ctx, comp, match, action, detail, par) {
    db.historique.push({
      id: nouvelId(ctx, 'h'), date: ctx.now, comp: comp || '', match: match || '',
      action: action, detail: detail === undefined ? null : detail, par: par || ''
    });
  }

  function codeOrganisateurValide(comp, code, ctx) {
    if (!comp.code_hash || !comp.code_sel || !code) return false;
    return L.egaliteSure(L.hacherCode(code, comp.code_sel, ctx.poivre), comp.code_hash);
  }
  function estAdmin(p, ctx) { return !!(p.code && ctx.estCodeAdmin && ctx.estCodeAdmin(String(p.code))); }

  function organisateur(db, p, ctx) {
    var comp = compOuErreur(db, p.comp);
    if (estAdmin(p, ctx)) return { comp: comp, role: 'admin' };
    if (codeOrganisateurValide(comp, p.code, ctx)) return { comp: comp, role: 'organisateur' };
    echec('CODE_INVALIDE', 'Code organisateur incorrect.');
  }
  function exigerAdmin(p, ctx) {
    if (!estAdmin(p, ctx)) echec('CODE_INVALIDE', 'Code administrateur incorrect.');
  }

  function nouveauCode(comp, ctx) {
    var oct = ctx.aleaSur(16);
    var code = L.genererCode(oct.slice(0, 8));
    comp.code_sel = oct.slice(8).map(function (o) { return ('0' + (o & 255).toString(16)).slice(-2); }).join('');
    comp.code_hash = L.hacherCode(code, comp.code_sel, ctx.poivre);
    return code;
  }

  function nouveauMatch(ctx, comp, o) {
    return {
      id: nouvelId(ctx, 'm'), comp: comp.id, etape: o.etape, num: o.num || null, jour: o.jour || 0,
      date: o.date || '', ordre: o.ordre || 0, j1: o.j1 || '', j2: o.j2 || '',
      s1: null, s2: null, tab1: null, tab2: null, prolongation: false, forfait: '', gagnant: '',
      reporte: false, premier: '', statut: 'a_jouer', joue_le: '', maj_le: ctx.now
    };
  }
  function nouveauTirage(ctx, comp, type, cible, resultat) {
    return { id: nouvelId(ctx, 't'), comp: comp.id, type: type, cible: cible || '', resultat: resultat, cree_le: ctx.now, annule_le: '' };
  }

  function instantane(m) {
    return {
      j1: m.j1, j2: m.j2, s1: m.s1, s2: m.s2, tab1: m.tab1, tab2: m.tab2,
      prolongation: m.prolongation, forfait: m.forfait, gagnant: m.gagnant, statut: m.statut
    };
  }
  function reinitialiserMatch(m) {
    m.s1 = null; m.s2 = null; m.tab1 = null; m.tab2 = null; m.prolongation = false;
    m.forfait = ''; m.gagnant = ''; m.statut = 'a_jouer'; m.joue_le = '';
  }
  function annulerTirageEquipe(db, m, ctx) {
    m.premier = '';
    db.tirages.forEach(function (t) {
      if (t.type === 'equipe' && t.cible === m.id && !t.annule_le) t.annule_le = ctx.now;
    });
  }

  function entierScore(v, quoi) {
    var n = Number(v);
    if (v === '' || v === null || v === undefined || !isFinite(n) || Math.floor(n) !== n || n < 0 || n > L.REGLES.scoreMax) {
      echec('INVALIDE', (quoi || 'Score') + ' invalide : nombre entier entre 0 et ' + L.REGLES.scoreMax + '.');
    }
    return n;
  }

  function appliquerForfait(db, comp, m, absent, ctx) {
    m.forfait = absent;
    m.statut = 'termine';
    m.tab1 = null; m.tab2 = null; m.prolongation = false;
    if (!m.joue_le) m.joue_le = ctx.now;
    m.maj_le = ctx.now;
    if (L.estElim(m)) {
      m.s1 = null; m.s2 = null;
      if (absent === 'deux') {
        var g = ctx.rand() < 0.5 ? m.j1 : m.j2;
        m.gagnant = g;
        db.tirages.push(nouveauTirage(ctx, comp, 'departage', m.id, {
          match: m.id, j1: m.j1, j2: m.j2, gagnant: g, raison: 'Double absence en phase finale'
        }));
      } else {
        m.gagnant = absent === 'j1' ? m.j2 : m.j1;
      }
    } else {
      var b = L.REGLES.butsForfait;
      m.gagnant = '';
      if (absent === 'j1') { m.s1 = 0; m.s2 = b; }
      else if (absent === 'j2') { m.s1 = b; m.s2 = 0; }
      else { m.s1 = 0; m.s2 = 0; }
    }
  }

  function nomEtape(etape, num) {
    return L.NOMS_ETAPES[etape] + (etape === 'DF' ? ' ' + num : '');
  }

  /** Place ou met à jour les matchs d'élimination attendus. Retourne true si quelque chose a changé. */
  function imposer(db, comp, ctx, etape, attendus, conflits) {
    var change = false;
    attendus.forEach(function (a) {
      var m = trouverElim(db, comp, etape, a.num);
      if (!m) {
        var champ = comp.type === 'championnat';
        db.matchs.push(nouveauMatch(ctx, comp, {
          etape: etape, num: a.num, jour: champ ? 5 : 0,
          date: champ ? L.ajouterJours(comp.date_debut, 4) : comp.date_debut,
          ordre: ORDRE_ELIM[etape] + a.num, j1: a.j1, j2: a.j2
        }));
        change = true;
        return;
      }
      if (m.j1 === a.j1 && m.j2 === a.j2) return;
      conflits.push(nomEtape(etape, a.num) + (m.statut === 'termine'
        ? ' : les joueurs changent, le résultat déjà saisi sera effacé'
        : ' : les joueurs changent'));
      reinitialiserMatch(m);
      annulerTirageEquipe(db, m, ctx);
      m.j1 = a.j1; m.j2 = a.j2; m.maj_le = ctx.now;
      change = true;
    });
    return change;
  }

  function retirerElim(db, comp, ctx, etapes, conflits) {
    var aRetirer = db.matchs.filter(function (m) { return m.comp === comp.id && etapes.indexOf(m.etape) >= 0; });
    if (!aRetirer.length) return false;
    aRetirer.forEach(function (m) {
      conflits.push(nomEtape(m.etape, m.num) + (m.statut === 'termine'
        ? ' : supprimé(e), le résultat déjà saisi sera effacé'
        : ' : supprimé(e) en attendant les demi-finales'));
      annulerTirageEquipe(db, m, ctx);
    });
    var ids = aRetirer.map(function (m) { return m.id; });
    db.matchs = db.matchs.filter(function (m) { return ids.indexOf(m.id) < 0; });
    return true;
  }

  function forfaitsAbandons(db, comp, ctx) {
    var ab = comp.abandons || [];
    if (!ab.length) return false;
    var change = false;
    matchsDe(db, comp.id).forEach(function (m) {
      if (m.statut !== 'a_jouer' || !m.j1 || !m.j2) return;
      var a1 = ab.indexOf(m.j1) >= 0, a2 = ab.indexOf(m.j2) >= 0;
      if (!a1 && !a2) return;
      appliquerForfait(db, comp, m, a1 && a2 ? 'deux' : (a1 ? 'j1' : 'j2'), ctx);
      change = true;
    });
    return change;
  }

  /**
   * Met les phases finales en accord avec les résultats.
   * Retourne la liste des changements touchant des matchs d'élimination déjà existants
   * (ils demandent une confirmation).
   */
  function synchroniserFinales(db, comp, ctx) {
    var conflits = [];
    if (comp.phase !== 'finales' && comp.phase !== 'terminee') return conflits;
    for (var tour = 0; tour < 6; tour++) {
      var change = false;
      var ms = matchsDe(db, comp.id).filter(function (m) { return !L.estElim(m); });
      change = imposer(db, comp, ctx, 'DF', L.demiFinalesAttendues(comp, ms), conflits) || change;
      var d1 = trouverElim(db, comp, 'DF', 1), d2 = trouverElim(db, comp, 'DF', 2);
      var g1 = L.gagnantMatch(d1), g2 = L.gagnantMatch(d2);
      if (g1 && g2) {
        change = imposer(db, comp, ctx, 'F', [{ num: 1, j1: g1, j2: g2 }], conflits) || change;
        change = imposer(db, comp, ctx, 'PF', [{ num: 1, j1: L.perdantMatch(d1), j2: L.perdantMatch(d2) }], conflits) || change;
      } else {
        change = retirerElim(db, comp, ctx, ['F', 'PF'], conflits) || change;
      }
      change = forfaitsAbandons(db, comp, ctx) || change;
      if (!change) break;
    }
    var f = trouverElim(db, comp, 'F', 1), pf = trouverElim(db, comp, 'PF', 1);
    var gf = L.gagnantMatch(f), gpf = L.gagnantMatch(pf);
    if (gf && gpf) {
      comp.podium = { premier: gf, deuxieme: L.perdantMatch(f), troisieme: gpf, quatrieme: L.perdantMatch(pf) };
      if (comp.phase !== 'terminee') {
        comp.phase = 'terminee';
        journal(db, ctx, comp.id, '', 'fin', { podium: comp.podium }, 'systeme');
      }
    } else {
      comp.podium = null;
      comp.phase = 'finales';
    }
    return conflits;
  }

  function apresModification(db, comp, p, ctx) {
    comp.maj_le = ctx.now;
    var conflits = synchroniserFinales(db, comp, ctx);
    if (conflits.length && !p.confirmer) {
      echec('CONFIRMATION', 'Cette modification change les phases finales :\n- ' + conflits.join('\n- ') +
        '\n\nConfirmer la modification ?', conflits);
    }
    return conflits;
  }

  function niveauOfficiel(db) {
    var cache = {};
    return function (id) {
      if (!cache.hasOwnProperty(id)) {
        var s = L.statsJoueur(db, id, 'officiel');
        cache[id] = s.J >= 3 ? s.Pts / s.J : 1.35;
      }
      return cache[id];
    };
  }

  function tirerLots(ids, rand) {
    var ordre = L.melanger(ids.slice(), rand), lots = {};
    ordre.forEach(function (id, i) { lots[id] = i + 1; });
    return { lots: lots, ordre: ordre };
  }

  function publicComp(c) {
    var o = {};
    Object.keys(c).forEach(function (k) { if (L.CHAMPS_PRIVES.competitions.indexOf(k) < 0) o[k] = c[k]; });
    return o;
  }

  function validerProfil(db, p, idExistant) {
    var pseudo = L.nettoyerTexte(p.pseudo, 20);
    if (!L.pseudoValide(pseudo)) echec('INVALIDE', 'Pseudo invalide : 2 à 20 caractères (lettres, chiffres, espace, point, tiret, tiret bas).');
    var norm = L.normaliserPseudo(pseudo);
    var doublon = db.joueurs.filter(function (x) { return x.id !== idExistant && L.normaliserPseudo(x.pseudo) === norm; })[0];
    if (doublon) echec('DOUBLON', 'Le pseudo « ' + doublon.pseudo + ' » existe déjà.');
    var photo = String(p.photo || '').trim();
    if (!L.urlPhotoValide(photo)) echec('INVALIDE', 'Lien de photo invalide : il doit commencer par https:// (300 caractères maximum).');
    return {
      pseudo: pseudo,
      classe: L.nettoyerTexte(p.classe, 20),
      photo: photo,
      equipe: L.nettoyerTexte(p.equipe, 40)
    };
  }

  var ACTIONS = {};

  ACTIONS.donnees = function (db) { return L.vuePublique(db); };

  ACTIONS.verifierCode = function (db, p, ctx) {
    if (estAdmin(p, ctx)) return { role: 'admin' };
    if (p.comp) {
      var c = compOuErreur(db, p.comp);
      if (codeOrganisateurValide(c, p.code, ctx)) return { role: 'organisateur' };
      echec('CODE_INVALIDE', 'Code organisateur incorrect.');
    }
    echec('CODE_INVALIDE', 'Code administrateur incorrect.');
  };

  ACTIONS.creerCompetition = function (db, p, ctx) {
    var admin = estAdmin(p, ctx);
    var type = p.type;
    if (type !== 'championnat' && type !== 'tournoi') echec('INVALIDE', 'Type de compétition inconnu.');
    var nom = L.nettoyerTexte(p.nom, 60);
    if (nom.length < 3) echec('INVALIDE', 'Le nom doit contenir au moins 3 caractères.');
    var classe = p.classe === true;
    if (classe && !admin) echec('CODE_INVALIDE', 'Seul l’administrateur peut créer le championnat de la classe.');
    if (classe && type !== 'championnat') echec('INVALIDE', 'Le championnat de la classe doit être un championnat.');
    var date = String(p.date || '');
    if (!L.dateValide(date)) echec('INVALIDE', 'Date invalide.');
    if (type === 'championnat' && L.jourSemaine(date) !== 1) echec('INVALIDE', 'Un championnat commence un lundi (du lundi au jeudi, finales le vendredi).');
    var R = L.REGLES[type];
    var entrees = Array.isArray(p.joueurs) ? p.joueurs : [];
    if (entrees.length < R.min || entrees.length > R.max) {
      echec('INVALIDE', 'Il faut entre ' + R.min + ' et ' + R.max + ' joueurs (' + entrees.length + ' indiqué(s)).');
    }
    var ids = [], nouveaux = [];
    entrees.forEach(function (e) {
      e = e || {};
      var j = null;
      if (e.id) {
        j = db.joueurs.filter(function (x) { return x.id === String(e.id); })[0];
        if (!j) echec('INVALIDE', 'Un des joueurs choisis n’existe plus. Recharge la page.');
      } else {
        var pseudo = L.nettoyerTexte(e.pseudo, 20);
        if (!L.pseudoValide(pseudo)) {
          echec('INVALIDE', 'Pseudo invalide : « ' + pseudo + ' ». 2 à 20 caractères (lettres, chiffres, espace, point, tiret, tiret bas).');
        }
        var norm = L.normaliserPseudo(pseudo);
        j = db.joueurs.filter(function (x) { return L.normaliserPseudo(x.pseudo) === norm; })[0];
        if (!j) {
          j = { id: nouvelId(ctx, 'j'), pseudo: pseudo, classe: L.nettoyerTexte(e.classe, 20), photo: '', equipe: '', cree_le: ctx.now, maj_le: ctx.now };
          db.joueurs.push(j);
          nouveaux.push(j.id);
        }
      }
      if (ids.indexOf(j.id) >= 0) echec('INVALIDE', 'Le joueur « ' + j.pseudo + ' » est inscrit deux fois.');
      ids.push(j.id);
    });
    var comp = {
      id: nouvelId(ctx, 'c'), type: type, nom: nom, classe: classe,
      statut: admin ? 'validee' : 'en_attente', phase: 'inscription',
      date_debut: date, joueurs: ids, poules: null, lots: null, abandons: [], jours_reportes: [],
      podium: null, code_hash: '', code_sel: '', cree_le: ctx.now, maj_le: ctx.now
    };
    var code = nouveauCode(comp, ctx);
    db.competitions.push(comp);
    journal(db, ctx, comp.id, '', 'creation', { nom: nom, type: type, joueurs: ids.length, nouveauxProfils: nouveaux.length }, admin ? 'admin' : 'organisateur');
    return { comp: publicComp(comp), code: code, nouveauxJoueurs: nouveaux };
  };

  ACTIONS.tirage = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp, type = p.type;
    var actifs = db.tirages.filter(function (t) { return t.comp === comp.id && !t.annule_le; });
    var ms = matchsDe(db, comp.id);
    var t, crees;

    if (type === 'calendrier' || type === 'poules') {
      if (type === 'calendrier' && comp.type !== 'championnat') echec('INVALIDE', 'Ce tirage concerne les championnats.');
      if (type === 'poules' && comp.type !== 'tournoi') echec('INVALIDE', 'Ce tirage concerne les tournois.');
      if (actifs.some(function (x) { return x.type === type; }) || ms.length) {
        echec('DEJA_TIRE', 'Le tirage a déjà été fait : il n’est pas relançable. Il peut seulement être annulé avant le premier match.');
      }
      var tl = tirerLots(comp.joueurs, ctx.rand);
      if (type === 'calendrier') {
        crees = L.genererCalendrier(comp.joueurs, ctx.rand).map(function (x) {
          return nouveauMatch(ctx, comp, { etape: 'J', jour: x.jour, date: L.ajouterJours(comp.date_debut, x.jour - 1), ordre: x.ordre, j1: x.j1, j2: x.j2 });
        });
        t = nouveauTirage(ctx, comp, 'calendrier', '', {
          jours: [1, 2, 3, 4].map(function (d) {
            return crees.filter(function (m) { return m.jour === d; }).map(function (m) { return [m.j1, m.j2]; });
          }),
          departage: tl.ordre
        });
      } else {
        var poules = L.repartirPoules(comp.joueurs, ctx.rand, niveauOfficiel(db));
        comp.poules = poules;
        crees = L.genererMatchsPoules(poules, ctx.rand).map(function (x, i) {
          return nouveauMatch(ctx, comp, { etape: x.etape, jour: 0, date: comp.date_debut, ordre: i + 1, j1: x.j1, j2: x.j2 });
        });
        t = nouveauTirage(ctx, comp, 'poules', '', {
          poules: poules,
          ordre: crees.map(function (m) { return [m.etape, m.j1, m.j2]; }),
          departage: tl.ordre
        });
      }
      crees.forEach(function (m) { db.matchs.push(m); });
      comp.lots = tl.lots;
      comp.phase = 'en_cours';
      comp.maj_le = ctx.now;
      db.tirages.push(t);
      journal(db, ctx, comp.id, '', 'tirage', { type: type, tirage: t.id, matchs: crees.length }, a.role);
      return { tirage: t };
    }

    if (type === 'ordre') {
      var groupe = ms.filter(function (m) { return !L.estElim(m); });
      if (!groupe.length) echec('INVALIDE', 'Fais d’abord le tirage ' + (comp.type === 'championnat' ? 'du calendrier.' : 'des poules.'));
      if (ms.some(function (m) { return m.statut === 'termine'; })) echec('TROP_TARD', 'Un match a déjà été joué : l’ordre ne peut plus être tiré.');
      if (actifs.some(function (x) { return x.type === 'ordre'; })) echec('DEJA_TIRE', 'L’ordre des matchs a déjà été tiré : il n’est pas relançable.');
      var avant = {}, apres = {};
      groupe.forEach(function (m) { avant[m.id] = m.ordre; });
      var paquets = comp.type === 'championnat' ? [1, 2, 3, 4].map(function (d) {
        return groupe.filter(function (m) { return m.jour === d; });
      }) : [groupe];
      var liste = [];
      paquets.forEach(function (paquet) {
        L.ordonnerMatchs(paquet, ctx.rand).forEach(function (m, i) {
          m.ordre = i + 1; m.maj_le = ctx.now; apres[m.id] = m.ordre;
          liste.push([m.jour, m.ordre, m.j1, m.j2]);
        });
      });
      t = nouveauTirage(ctx, comp, 'ordre', '', { avant: avant, apres: apres, liste: liste });
      db.tirages.push(t);
      journal(db, ctx, comp.id, '', 'tirage', { type: 'ordre', tirage: t.id }, a.role);
      return { tirage: t };
    }
    echec('INVALIDE', 'Type de tirage inconnu.');
  };

  ACTIONS.tirageEquipe = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp, m = matchOuErreur(db, comp, p.match);
    if (!m.j1 || !m.j2) echec('INVALIDE', 'Les joueurs de ce match ne sont pas encore connus.');
    if (m.statut === 'termine') echec('TROP_TARD', 'Ce match a déjà été joué.');
    if (m.premier) echec('DEJA_TIRE', 'Le choix d’équipe a déjà été tiré pour ce match : il n’est pas relançable.');
    m.premier = ctx.rand() < 0.5 ? 'j1' : 'j2';
    m.maj_le = ctx.now;
    var t = nouveauTirage(ctx, comp, 'equipe', m.id, { match: m.id, j1: m.j1, j2: m.j2, premier: m[m.premier] });
    db.tirages.push(t);
    journal(db, ctx, comp.id, m.id, 'tirage', { type: 'equipe', tirage: t.id }, a.role);
    return { tirage: t, match: m };
  };

  ACTIONS.annulerTirage = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp;
    var t = db.tirages.filter(function (x) { return x.id === String(p.tirage || '') && x.comp === comp.id; })[0];
    if (!t) echec('INTROUVABLE', 'Tirage introuvable.');
    if (t.annule_le) echec('DEJA_ANNULE', 'Ce tirage est déjà annulé.');
    if (t.type === 'departage') echec('NON_ANNULABLE', 'Ce tirage de départage ne peut pas être annulé.');
    var ms = matchsDe(db, comp.id);
    if (t.type === 'equipe') {
      var m = ms.filter(function (x) { return x.id === t.cible; })[0];
      if (m && m.statut === 'termine') echec('TROP_TARD', 'Annulation impossible : ce match a déjà été joué.');
      if (m) m.premier = '';
    } else {
      if (ms.some(function (x) { return x.statut === 'termine'; })) {
        echec('TROP_TARD', 'Annulation impossible : le premier match a déjà été joué.');
      }
      if (t.type === 'calendrier' || t.type === 'poules') {
        db.matchs = db.matchs.filter(function (x) { return x.comp !== comp.id; });
        db.tirages.forEach(function (x) { if (x.comp === comp.id && !x.annule_le && x.id !== t.id) x.annule_le = ctx.now; });
        comp.poules = null; comp.lots = null; comp.phase = 'inscription'; comp.jours_reportes = [];
      } else if (t.type === 'ordre') {
        var avant = (t.resultat && t.resultat.avant) || {};
        ms.forEach(function (x) { if (avant.hasOwnProperty(x.id)) { x.ordre = avant[x.id]; x.maj_le = ctx.now; } });
      }
    }
    t.annule_le = ctx.now;
    comp.maj_le = ctx.now;
    journal(db, ctx, comp.id, t.cible || '', 'annulation_tirage', { type: t.type, tirage: t.id }, a.role);
    return { tirage: t };
  };

  ACTIONS.score = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp, m = matchOuErreur(db, comp, p.match);
    if (!m.j1 || !m.j2) echec('INVALIDE', 'Les joueurs de ce match ne sont pas encore connus.');
    var s1 = entierScore(p.s1), s2 = entierScore(p.s2);
    var elim = L.estElim(m), tab1 = null, tab2 = null, prolongation = false;
    if (elim) {
      prolongation = !!p.prolongation;
      if (s1 === s2) {
        tab1 = entierScore(p.tab1, 'Tirs au but');
        tab2 = entierScore(p.tab2, 'Tirs au but');
        if (tab1 === tab2) echec('INVALIDE', 'Égalité en phase finale : les tirs au but doivent désigner un vainqueur.');
        prolongation = true;
      }
    }
    var avant = instantane(m);
    m.s1 = s1; m.s2 = s2; m.tab1 = tab1; m.tab2 = tab2; m.prolongation = prolongation;
    m.forfait = ''; m.statut = 'termine'; m.gagnant = '';
    if (!m.joue_le) m.joue_le = ctx.now;
    m.maj_le = ctx.now;
    if (elim) m.gagnant = L.calculerGagnant(m);
    var conflits = apresModification(db, comp, p, ctx);
    journal(db, ctx, comp.id, m.id, avant.statut === 'termine' ? 'correction' : 'score',
      { avant: avant, apres: instantane(m), consequences: conflits }, a.role);
    return { match: m, consequences: conflits };
  };

  ACTIONS.forfait = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp, m = matchOuErreur(db, comp, p.match);
    var absent = p.absent;
    if (['j1', 'j2', 'deux'].indexOf(absent) < 0) echec('INVALIDE', 'Indique qui est absent.');
    if (!m.j1 || !m.j2) echec('INVALIDE', 'Les joueurs de ce match ne sont pas encore connus.');
    var avant = instantane(m);
    appliquerForfait(db, comp, m, absent, ctx);
    var conflits = apresModification(db, comp, p, ctx);
    journal(db, ctx, comp.id, m.id, avant.statut === 'termine' ? 'correction' : 'forfait',
      { avant: avant, apres: instantane(m), consequences: conflits }, a.role);
    return { match: m, consequences: conflits };
  };

  ACTIONS.effacer = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp, m = matchOuErreur(db, comp, p.match);
    if (m.statut !== 'termine') echec('INVALIDE', 'Ce match n’a pas encore de résultat.');
    var avant = instantane(m);
    reinitialiserMatch(m);
    m.maj_le = ctx.now;
    var conflits = apresModification(db, comp, p, ctx);
    journal(db, ctx, comp.id, m.id, 'effacement', { avant: avant, consequences: conflits }, a.role);
    return { match: m, consequences: conflits };
  };

  ACTIONS.reporterJour = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp;
    if (comp.type !== 'championnat') echec('INVALIDE', 'Le report de journée concerne les championnats.');
    var jour = Number(p.jour);
    if ([1, 2, 3, 4].indexOf(jour) < 0) echec('INVALIDE', 'Jour invalide.');
    var cibles = matchsDe(db, comp.id).filter(function (m) {
      return m.etape === 'J' && m.jour === jour && m.statut === 'a_jouer' && !m.reporte;
    });
    if (!cibles.length) echec('INVALIDE', 'Aucun match à reporter ce jour-là.');
    cibles.forEach(function (m) { m.reporte = true; m.maj_le = ctx.now; });
    comp.jours_reportes.push({ jour: jour, date: L.ajouterJours(comp.date_debut, jour - 1), le: ctx.now });
    comp.maj_le = ctx.now;
    journal(db, ctx, comp.id, '', 'report', { jour: jour, matchs: cibles.length }, a.role);
    return { reportes: cibles.length };
  };

  ACTIONS.abandon = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp, id = String(p.joueur || '');
    if (comp.joueurs.indexOf(id) < 0) echec('INVALIDE', 'Ce joueur ne participe pas à cette compétition.');
    if (comp.abandons.indexOf(id) >= 0) echec('INVALIDE', 'Ce joueur a déjà abandonné.');
    if (comp.phase === 'inscription') echec('INVALIDE', 'Avant le tirage, recrée plutôt la compétition sans ce joueur.');
    if (comp.phase === 'terminee') echec('INVALIDE', 'La compétition est terminée.');
    comp.abandons.push(id);
    var n = 0;
    matchsDe(db, comp.id).forEach(function (m) {
      if (m.statut !== 'a_jouer' || (m.j1 !== id && m.j2 !== id) || !m.j1 || !m.j2) return;
      var a1 = comp.abandons.indexOf(m.j1) >= 0, a2 = comp.abandons.indexOf(m.j2) >= 0;
      appliquerForfait(db, comp, m, a1 && a2 ? 'deux' : (a1 ? 'j1' : 'j2'), ctx);
      n++;
    });
    var conflits = apresModification(db, comp, p, ctx);
    journal(db, ctx, comp.id, '', 'abandon', { joueur: id, matchsPerdus: n, consequences: conflits }, a.role);
    return { matchsPerdus: n };
  };

  ACTIONS.lancerFinales = function (db, p, ctx) {
    var a = organisateur(db, p, ctx), comp = a.comp;
    if (comp.phase !== 'en_cours') echec('INVALIDE', 'Les phases finales ne peuvent pas être lancées maintenant.');
    var groupe = matchsDe(db, comp.id).filter(function (m) { return !L.estElim(m); });
    if (!groupe.length) echec('INVALIDE', 'Aucun match n’a été tiré.');
    var nonJoues = groupe.filter(function (m) { return m.statut !== 'termine'; });
    if (nonJoues.length) {
      echec('MATCHS_NON_JOUES', nonJoues.length + ' match(s) non joué(s). Avant les phases finales, déclare pour chacun le forfait de l’absent (3-0) ou la double absence (0 point chacun).',
        nonJoues.map(function (m) { return m.id; }));
    }
    comp.phase = 'finales';
    synchroniserFinales(db, comp, ctx);
    comp.maj_le = ctx.now;
    journal(db, ctx, comp.id, '', 'finales', null, a.role);
    return { comp: publicComp(comp) };
  };

  /* --- Administration --- */

  ACTIONS.valider = function (db, p, ctx) {
    exigerAdmin(p, ctx);
    var c = compOuErreur(db, p.comp);
    c.statut = p.valide === false ? 'en_attente' : 'validee';
    c.maj_le = ctx.now;
    journal(db, ctx, c.id, '', p.valide === false ? 'invalidation' : 'validation', null, 'admin');
    return { comp: publicComp(c) };
  };

  ACTIONS.modifierCompetition = function (db, p, ctx) {
    exigerAdmin(p, ctx);
    var c = compOuErreur(db, p.comp);
    if (p.nom !== undefined) {
      var nom = L.nettoyerTexte(p.nom, 60);
      if (nom.length < 3) echec('INVALIDE', 'Le nom doit contenir au moins 3 caractères.');
      c.nom = nom;
    }
    if (p.classe !== undefined) {
      if (p.classe === true && c.type !== 'championnat') echec('INVALIDE', 'Le championnat de la classe doit être un championnat.');
      c.classe = p.classe === true;
      if (c.classe) c.statut = 'validee';
    }
    c.maj_le = ctx.now;
    journal(db, ctx, c.id, '', 'modification', { nom: c.nom, classe: c.classe }, 'admin');
    return { comp: publicComp(c) };
  };

  ACTIONS.supprimer = function (db, p, ctx) {
    exigerAdmin(p, ctx);
    var c = compOuErreur(db, p.comp);
    db.competitions = db.competitions.filter(function (x) { return x.id !== c.id; });
    db.matchs = db.matchs.filter(function (x) { return x.comp !== c.id; });
    db.tirages = db.tirages.filter(function (x) { return x.comp !== c.id; });
    journal(db, ctx, c.id, '', 'suppression', { nom: c.nom, type: c.type }, 'admin');
    return { supprime: c.id };
  };

  ACTIONS.reinitialiserCode = function (db, p, ctx) {
    exigerAdmin(p, ctx);
    var c = compOuErreur(db, p.comp);
    var code = nouveauCode(c, ctx);
    c.maj_le = ctx.now;
    journal(db, ctx, c.id, '', 'nouveau_code', null, 'admin');
    return { code: code };
  };

  ACTIONS.creerProfil = function (db, p, ctx) {
    exigerAdmin(p, ctx);
    var v = validerProfil(db, p, null);
    var j = { id: nouvelId(ctx, 'j'), pseudo: v.pseudo, classe: v.classe, photo: v.photo, equipe: v.equipe, cree_le: ctx.now, maj_le: ctx.now };
    db.joueurs.push(j);
    journal(db, ctx, '', '', 'profil_cree', { joueur: j.id, pseudo: j.pseudo }, 'admin');
    return { joueur: j };
  };

  ACTIONS.modifierProfil = function (db, p, ctx) {
    exigerAdmin(p, ctx);
    var j = joueurOuErreur(db, p.joueur);
    var avant = { pseudo: j.pseudo, classe: j.classe, photo: j.photo, equipe: j.equipe };
    var v = validerProfil(db, p, j.id);
    j.pseudo = v.pseudo; j.classe = v.classe; j.photo = v.photo; j.equipe = v.equipe; j.maj_le = ctx.now;
    journal(db, ctx, '', '', 'profil_modifie', { joueur: j.id, avant: avant, apres: v }, 'admin');
    return { joueur: j };
  };

  ACTIONS.supprimerProfil = function (db, p, ctx) {
    exigerAdmin(p, ctx);
    var j = joueurOuErreur(db, p.joueur);
    if (db.competitions.some(function (c) { return c.joueurs.indexOf(j.id) >= 0; })) {
      echec('INVALIDE', 'Ce joueur participe à une compétition : son profil ne peut pas être supprimé.');
    }
    db.joueurs = db.joueurs.filter(function (x) { return x.id !== j.id; });
    journal(db, ctx, '', '', 'profil_supprime', { joueur: j.id, pseudo: j.pseudo }, 'admin');
    return { supprime: j.id };
  };

  L.ACTIONS_ADMIN = ['valider', 'modifierCompetition', 'supprimer', 'reinitialiserCode', 'creerProfil', 'modifierProfil', 'supprimerProfil'];
  L.ACTIONS = Object.keys(ACTIONS);

  /**
   * Exécute une action sur une copie de la base.
   * Retourne { ok: true, data, db, changements: [tables modifiées] }
   *       ou { ok: false, code, message, details }.
   */
  L.executer = function (action, params, dbEntree, ctx) {
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) {
      return { ok: false, code: 'ACTION_INCONNUE', message: 'Action inconnue.' };
    }
    var base = L.normaliserDb(dbEntree);
    var db = cloner(base);
    try {
      var data = ACTIONS[action](db, params || {}, ctx);
      var changements = L.TABLES.filter(function (t) { return JSON.stringify(db[t]) !== JSON.stringify(base[t]); });
      return { ok: true, data: data === undefined ? null : data, db: db, changements: changements };
    } catch (e) {
      if (e && e.akErreur) return { ok: false, code: e.code, message: e.message, details: e.details };
      throw e;
    }
  };

  return L;
})();

if (typeof module !== 'undefined' && module.exports) module.exports = AKLogic;
// ===== FIN DE LA LOGIQUE PARTAGÉE =====

/* ==================================================================== */
/* AK Cup — serveur (Google Apps Script)                                 */
/*                                                                      */
/* Fonctions à lancer à la main depuis l'éditeur :                       */
/*   installer()               crée les feuilles, le poivre secret       */
/*                             et la sauvegarde hebdomadaire             */
/*   sauvegardeHebdomadaire()  copie le classeur dans Google Drive       */
/*   verifierInstallation()    affiche l'état de la configuration        */
/*                                                                      */
/* Propriété du script à définir (Paramètres du projet > Propriétés) :   */
/*   ADMIN_CODE   code administrateur, 8 caractères minimum              */
/* ==================================================================== */

var AK_FEUILLES = {
  joueurs: 'Joueurs',
  competitions: 'Competitions',
  matchs: 'Matchs',
  tirages: 'Tirages',
  historique: 'Historique'
};

var AK_LIMITES = {
  creations10min: 6,        // créations de compétitions, tout le monde confondu
  creations6h: 30,
  creationsAppareilHeure: 3, // par navigateur
  echecsCode: 8,            // codes faux avant blocage
  blocageSecondes: 900,     // 15 minutes
  cacheDonneesSecondes: 60,
  sauvegardesGardees: 12
};

var AK_DOSSIER_SAUVEGARDES = 'AK Cup - sauvegardes';

/* ---------------------------- Installation --------------------------- */

function installer() {
  var props = PropertiesService.getScriptProperties();
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss && props.getProperty('SPREADSHEET_ID')) ss = SpreadsheetApp.openById(props.getProperty('SPREADSHEET_ID'));
  if (!ss) throw new Error('Ouvre ce script depuis le classeur Google Sheets (Extensions > Apps Script), puis relance installer().');
  props.setProperty('SPREADSHEET_ID', ss.getId());
  if (!props.getProperty('POIVRE')) props.setProperty('POIVRE', Utilities.getUuid() + Utilities.getUuid());

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    Object.keys(AK_FEUILLES).forEach(function (table) { preparerFeuille_(ss, table); });
  } finally {
    lock.releaseLock();
  }

  // Supprime la feuille vide créée par défaut ("Feuille 1" / "Sheet1").
  ss.getSheets().forEach(function (sh) {
    var nom = sh.getName();
    var notre = Object.keys(AK_FEUILLES).some(function (t) { return AK_FEUILLES[t] === nom; });
    if (!notre && /^(Feuille ?1|Sheet ?1|Feuille 1)$/i.test(nom) && sh.getLastRow() === 0 && ss.getSheets().length > 1) {
      ss.deleteSheet(sh);
    }
  });

  installerDeclencheurs_();
  viderCacheDonnees_();
  return verifierInstallation();
}

function verifierInstallation() {
  var props = PropertiesService.getScriptProperties();
  var admin = props.getProperty('ADMIN_CODE') || '';
  var lignes = [
    'AK Cup ' + AKLogic.VERSION,
    'Classeur : ' + (props.getProperty('SPREADSHEET_ID') ? 'OK' : 'NON INSTALLÉ (lance installer)'),
    'Poivre secret : ' + (props.getProperty('POIVRE') ? 'OK' : 'MANQUANT (lance installer)'),
    'Code admin : ' + (admin.length >= 8 ? 'OK' : 'À DÉFINIR (propriété ADMIN_CODE, 8 caractères minimum)'),
    'Sauvegarde hebdomadaire : ' + (ScriptApp.getProjectTriggers().some(function (t) {
      return t.getHandlerFunction() === 'sauvegardeHebdomadaire';
    }) ? 'programmée' : 'non programmée')
  ];
  var texte = lignes.join('\n');
  Logger.log(texte);
  return texte;
}

function installerDeclencheurs_() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sauvegardeHebdomadaire') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sauvegardeHebdomadaire').timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(20).create();
}

function classeur_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Classeur introuvable : lance installer() une première fois.');
  return ss;
}

function preparerFeuille_(ss, table) {
  var sh = ss.getSheetByName(AK_FEUILLES[table]);
  var lignes = [];
  if (sh) lignes = lireTable_(sh, table);
  else sh = ss.insertSheet(AK_FEUILLES[table]);
  ecrireTable_(sh, table, lignes);
  var n = AKLogic.colonnes(table).length;
  sh.getRange(1, 1, 1, n).setFontWeight('bold');
  sh.setFrozenRows(1);
}

/* ------------------------- Lecture / écriture ------------------------ */

function lireTable_(sh, table) {
  var lastRow = sh.getLastRow(), lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return [];
  var valeurs = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var entetes = valeurs[0].map(function (v) { return String(v).trim(); });
  var res = [];
  for (var i = 1; i < valeurs.length; i++) {
    var ligne = valeurs[i];
    if (!ligne.some(function (v) { return v !== '' && v !== null; })) continue;
    var o = AKLogic.objetDepuisLigne(table, entetes, ligne);
    if (o.id) res.push(o);
  }
  return res;
}

/** Réécrit toute la table (entêtes dans l'ordre du schéma). Format texte : aucune formule possible. */
function ecrireTable_(sh, table, objets) {
  var cols = AKLogic.colonnes(table);
  var donnees = [cols].concat(objets.map(function (o) { return AKLogic.ligneDepuisObjet(table, o); }));
  var besoin = donnees.length;
  if (sh.getMaxRows() < besoin + 1) sh.insertRowsAfter(sh.getMaxRows(), besoin + 50 - sh.getMaxRows());
  if (sh.getMaxColumns() < cols.length) sh.insertColumnsAfter(sh.getMaxColumns(), cols.length - sh.getMaxColumns());
  var plage = sh.getRange(1, 1, besoin, cols.length);
  plage.setNumberFormat('@');
  plage.setValues(donnees);
  var dernier = sh.getLastRow(), largeur = Math.max(sh.getLastColumn(), cols.length);
  if (dernier > besoin) sh.getRange(besoin + 1, 1, dernier - besoin, largeur).clearContent();
  if (sh.getLastColumn() > cols.length) sh.getRange(1, cols.length + 1, besoin, sh.getLastColumn() - cols.length).clearContent();
}

function lireTout_() {
  var ss = classeur_();
  var db = {};
  Object.keys(AK_FEUILLES).forEach(function (table) {
    var sh = ss.getSheetByName(AK_FEUILLES[table]);
    if (!sh) throw new Error('Feuille « ' + AK_FEUILLES[table] + ' » absente : lance installer().');
    db[table] = lireTable_(sh, table);
  });
  return db;
}

function enregistrer_(db, tables) {
  var ss = classeur_();
  tables.forEach(function (table) {
    ecrireTable_(ss.getSheetByName(AK_FEUILLES[table]), table, db[table]);
  });
}

/* --------------------------- Cache public ---------------------------- */

function lireCacheDonnees_() {
  var cache = CacheService.getScriptCache();
  var n = Number(cache.get('donnees_n') || 0);
  if (!n) return null;
  var cles = [];
  for (var i = 0; i < n; i++) cles.push('donnees_' + i);
  var morceaux = cache.getAll(cles);
  var s = '';
  for (var k = 0; k < cles.length; k++) {
    if (morceaux[cles[k]] === undefined || morceaux[cles[k]] === null) return null;
    s += morceaux[cles[k]];
  }
  return s;
}

function ecrireCacheDonnees_(s) {
  var obj = {}, n = 0;
  for (var i = 0; i < s.length; i += 90000) obj['donnees_' + (n++)] = s.slice(i, i + 90000);
  if (n > 50) return;
  obj.donnees_n = String(n);
  try { CacheService.getScriptCache().putAll(obj, AK_LIMITES.cacheDonneesSecondes); } catch (e) { /* cache facultatif */ }
}

function viderCacheDonnees_() {
  try { CacheService.getScriptCache().remove('donnees_n'); } catch (e) { /* rien */ }
}

function donneesPubliquesTexte_() {
  var s = lireCacheDonnees_();
  if (s) return s;
  s = JSON.stringify(AKLogic.vuePublique(lireTout_()));
  ecrireCacheDonnees_(s);
  return s;
}

/* ------------------------------ API web ------------------------------ */

function sortieTexte_(texte) {
  return ContentService.createTextOutput(texte).setMimeType(ContentService.MimeType.JSON);
}
function sortie_(obj) { return sortieTexte_(JSON.stringify(obj)); }

function erreurInterne_(err) {
  console.error(err && err.stack ? err.stack : err);
  return {
    ok: false,
    code: 'ERREUR_SERVEUR',
    message: 'Erreur du serveur. Réessaie dans un instant ; si le problème continue, préviens l’administrateur.'
  };
}

function doGet(e) {
  var p = (e && e.parameter) || {};
  try {
    var action = p.action || 'donnees';
    if (action === 'donnees') return sortieTexte_('{"ok":true,"data":' + donneesPubliquesTexte_() + '}');
    if (action === 'ping') return sortie_({ ok: true, data: { version: AKLogic.VERSION } });
    return sortie_({ ok: false, code: 'ACTION_INCONNUE', message: 'Action inconnue.' });
  } catch (err) {
    return sortie_(erreurInterne_(err));
  }
}

function doPost(e) {
  var req;
  try {
    req = JSON.parse((e && e.postData && e.postData.contents) || '');
  } catch (x) {
    return sortie_({ ok: false, code: 'REQUETE', message: 'Requête illisible.' });
  }
  if (!req || typeof req !== 'object') return sortie_({ ok: false, code: 'REQUETE', message: 'Requête illisible.' });
  var action = String(req.action || '');
  var params = (req.params && typeof req.params === 'object') ? req.params : {};
  var rid = String(req.rid || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
  if (!/^[A-Za-z]{2,40}$/.test(action)) return sortie_({ ok: false, code: 'REQUETE', message: 'Action invalide.' });

  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(25000);
  } catch (x) {
    return sortie_({ ok: false, code: 'OCCUPE', message: 'Le serveur est occupé. Réessaie dans quelques secondes.' });
  }
  try {
    var cache = CacheService.getScriptCache();
    if (rid) {
      var deja = cache.get('rid_' + rid);
      if (deja) return sortieTexte_(deja);
    }
    var res = traiter_(action, params);
    var texte = JSON.stringify(res);
    if (rid && texte.length < 90000) cache.put('rid_' + rid, texte, 600);
    return sortieTexte_(texte);
  } catch (err) {
    return sortie_(erreurInterne_(err));
  } finally {
    lock.releaseLock();
  }
}

/* --------------------------- Traitement ------------------------------ */

function compteur_(cache, cle, fenetre) {
  var brut = cache.get(cle), maintenant = Date.now(), o = null;
  try { o = brut ? JSON.parse(brut) : null; } catch (e) { o = null; }
  if (!o || maintenant - o.debut > fenetre * 1000) o = { n: 0, debut: maintenant };
  return o;
}
function incrementer_(cache, cle, fenetre) {
  var o = compteur_(cache, cle, fenetre);
  o.n++;
  cache.put(cle, JSON.stringify(o), fenetre);
  return o.n;
}

function limiteCreation_(cache, appareil) {
  var cleApp = appareil ? 'rl_app_' + String(appareil).replace(/[^A-Za-z0-9]/g, '').slice(0, 40) : '';
  if (compteur_(cache, 'rl_10m', 600).n >= AK_LIMITES.creations10min ||
      compteur_(cache, 'rl_6h', 21600).n >= AK_LIMITES.creations6h ||
      (cleApp && compteur_(cache, cleApp, 3600).n >= AK_LIMITES.creationsAppareilHeure)) {
    return { ok: false, code: 'LIMITE', message: 'Trop de compétitions créées récemment. Réessaie plus tard ou demande à l’administrateur.' };
  }
  return null;
}
function compterCreation_(cache, appareil) {
  incrementer_(cache, 'rl_10m', 600);
  incrementer_(cache, 'rl_6h', 21600);
  if (appareil) incrementer_(cache, 'rl_app_' + String(appareil).replace(/[^A-Za-z0-9]/g, '').slice(0, 40), 3600);
}

function estBloque_(cache, cle) {
  return compteur_(cache, 'echec_' + cle, AK_LIMITES.blocageSecondes).n >= AK_LIMITES.echecsCode;
}

function aleaSur_(n) {
  var out = [];
  while (out.length < n) {
    var d = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,
      Utilities.getUuid() + '|' + Date.now() + '|' + Math.random());
    for (var i = 0; i < d.length && out.length < n; i++) out.push(d[i] & 255);
  }
  return out;
}

function traiter_(action, params) {
  if (params.site_web) return { ok: false, code: 'REFUSE', message: 'Requête refusée.' };
  var cache = CacheService.getScriptCache();
  var props = PropertiesService.getScriptProperties();
  var codeAdmin = props.getProperty('ADMIN_CODE') || '';
  var adminBloque = estBloque_(cache, 'admin');
  var ctx = {
    now: new Date().toISOString(),
    rand: Math.random,
    aleaSur: aleaSur_,
    poivre: props.getProperty('POIVRE') || '',
    estCodeAdmin: function (code) {
      if (adminBloque || codeAdmin.length < 8 || !code) return false;
      return AKLogic.egaliteSure(AKLogic.sha256('admin|' + code), AKLogic.sha256('admin|' + codeAdmin));
    }
  };
  if (!ctx.poivre) return { ok: false, code: 'NON_INSTALLE', message: 'Serveur non installé : lance installer() dans Apps Script.' };

  var actionAdmin = AKLogic.ACTIONS_ADMIN.indexOf(action) >= 0 || action === 'sauvegarder' ||
    (action === 'verifierCode' && !params.comp) || (action === 'creerCompetition' && params.classe === true);
  var cleEchec = actionAdmin ? 'admin' : (params.comp ? 'c_' + String(params.comp).slice(0, 40) : '');
  var codeEstAdmin = ctx.estCodeAdmin(params.code);

  if (cleEchec === 'admin' && adminBloque) {
    return { ok: false, code: 'BLOQUE', message: 'Trop de codes administrateur incorrects. Réessaie dans 15 minutes.' };
  }
  if (cleEchec && cleEchec !== 'admin' && !codeEstAdmin && estBloque_(cache, cleEchec)) {
    return { ok: false, code: 'BLOQUE', message: 'Trop de codes incorrects pour cette compétition. Réessaie dans 15 minutes.' };
  }

  if (action === 'sauvegarder') {
    if (!codeEstAdmin) {
      incrementer_(cache, 'echec_admin', AK_LIMITES.blocageSecondes);
      return { ok: false, code: 'CODE_INVALIDE', message: 'Code administrateur incorrect.' };
    }
    return { ok: true, data: sauvegardeHebdomadaire() };
  }

  var creationPublique = action === 'creerCompetition' && !codeEstAdmin;
  if (creationPublique) {
    var limite = limiteCreation_(cache, params.appareil);
    if (limite) return limite;
  }

  var res = AKLogic.executer(action, params, lireTout_(), ctx);
  if (!res.ok) {
    if (res.code === 'CODE_INVALIDE' && cleEchec) incrementer_(cache, 'echec_' + cleEchec, AK_LIMITES.blocageSecondes);
    return { ok: false, code: res.code, message: res.message, details: res.details || null };
  }
  if (res.changements.length) {
    enregistrer_(res.db, res.changements);
    viderCacheDonnees_();
  }
  if (creationPublique) compterCreation_(cache, params.appareil);
  return { ok: true, data: res.data };
}

/* ---------------------------- Sauvegarde ----------------------------- */

function sauvegardeHebdomadaire() {
  var ss = classeur_();
  var dossiers = DriveApp.getFoldersByName(AK_DOSSIER_SAUVEGARDES);
  var dossier = dossiers.hasNext() ? dossiers.next() : DriveApp.createFolder(AK_DOSSIER_SAUVEGARDES);
  var nom = 'AK Cup sauvegarde ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH-mm');
  DriveApp.getFileById(ss.getId()).makeCopy(nom, dossier);
  var fichiers = [], it = dossier.getFiles();
  while (it.hasNext()) fichiers.push(it.next());
  fichiers.sort(function (a, b) { return b.getDateCreated().getTime() - a.getDateCreated().getTime(); });
  fichiers.slice(AK_LIMITES.sauvegardesGardees).forEach(function (f) { f.setTrashed(true); });
  return { nom: nom, dossier: AK_DOSSIER_SAUVEGARDES, gardees: Math.min(fichiers.length, AK_LIMITES.sauvegardesGardees) };
}
