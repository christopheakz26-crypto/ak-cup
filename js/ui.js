/*
 * AK Cup — outils d'affichage communs à toutes les pages.
 * Tout le contenu venant des données est inséré avec textContent (jamais innerHTML) :
 * aucun code ne peut être injecté par un nom ou un pseudo.
 */
(function () {
  'use strict';

  var AK = window.AK = window.AK || {};
  var L = window.AKLogic;

  /* ----------------------------- DOM ----------------------------- */

  AK.$ = function (sel, racine) { return (racine || document).querySelector(sel); };
  AK.$$ = function (sel, racine) { return Array.prototype.slice.call((racine || document).querySelectorAll(sel)); };

  function ajouter(el, enfants) {
    if (enfants === null || enfants === undefined || enfants === false) return;
    if (!Array.isArray(enfants)) enfants = [enfants];
    enfants.forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) { ajouter(el, c); return; }
      el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
    });
  }

  /** Crée un élément : AK.h('a', {href: '…', class: '…', onclick: fn}, ['texte', autreElement]) */
  AK.h = function (tag, attrs, enfants) {
    var el = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (v === null || v === undefined || v === false) return;
        if (k === 'class') el.className = v;
        else if (k.indexOf('on') === 0 && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else el.setAttribute(k, v === true ? '' : String(v));
      });
    }
    ajouter(el, enfants);
    return el;
  };
  AK.vider = function (el) { while (el && el.firstChild) el.removeChild(el.firstChild); return el; };
  AK.remplir = function (el, enfants) { AK.vider(el); ajouter(el, enfants); return el; };

  AK.param = function (nom) {
    var m = new RegExp('[?&]' + nom + '=([^&#]*)').exec(window.location.search);
    return m ? decodeURIComponent(m[1].replace(/\+/g, ' ')) : '';
  };

  /* ---------------------------- Dates ---------------------------- */

  var JOURS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
  var JOURS_COURTS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MOIS_COURTS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  function decouper(iso) { var p = String(iso).split('-'); return { a: +p[0], m: +p[1], j: +p[2] }; }

  AK.aujourdhui = function () { return L.isoDepuisDate(new Date()); };
  AK.dateLongue = function (iso) {
    if (!L.dateValide(iso)) return '';
    var d = decouper(iso);
    return JOURS[L.jourSemaine(iso)] + ' ' + (d.j === 1 ? '1er' : d.j) + ' ' + MOIS[d.m - 1] + ' ' + d.a;
  };
  AK.dateCourte = function (iso) {
    if (!L.dateValide(iso)) return '';
    var d = decouper(iso);
    return JOURS_COURTS[L.jourSemaine(iso)] + ' ' + d.j + ' ' + MOIS_COURTS[d.m - 1];
  };
  AK.dateSansJour = function (iso) {
    if (!L.dateValide(iso)) return '';
    var d = decouper(iso);
    return (d.j === 1 ? '1er' : d.j) + ' ' + MOIS[d.m - 1] + ' ' + d.a;
  };
  AK.horodatage = function (isoTemps) {
    var d = new Date(isoTemps);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours(), mn = d.getMinutes();
    return AK.dateCourte(L.isoDepuisDate(d)) + ' à ' + h + ' h ' + (mn < 10 ? '0' : '') + mn;
  };
  AK.semaine = function (comp) {
    var lundi = L.lundiDe(comp.date_debut);
    return 'Semaine du ' + AK.dateSansJour(lundi);
  };
  AK.periode = function (comp) {
    if (comp.type === 'championnat') {
      return 'Du ' + AK.dateCourte(comp.date_debut) + ' au ' + AK.dateCourte(L.ajouterJours(comp.date_debut, 4));
    }
    return AK.dateLongue(comp.date_debut);
  };

  /* ---------------------------- Données ---------------------------- */

  /** Ajoute des index pratiques sur les données reçues. */
  AK.indexer = function (db) {
    db.joueurs = db.joueurs || [];
    db.competitions = db.competitions || [];
    db.matchs = db.matchs || [];
    db.tirages = db.tirages || [];
    db.historique = db.historique || [];
    db.parJoueur = {};
    db.parComp = {};
    db.joueurs.forEach(function (j) { db.parJoueur[j.id] = j; });
    db.competitions.forEach(function (c) { db.parComp[c.id] = c; });
    return db;
  };
  AK.nom = function (db, id) {
    if (!id) return 'À déterminer';
    var j = db.parJoueur[id];
    return j ? j.pseudo : 'Joueur supprimé';
  };
  AK.lienJoueur = function (db, id) {
    if (!id || !db.parJoueur[id]) return AK.h('span', null, AK.nom(db, id));
    return AK.h('a', { href: 'profils.html?j=' + encodeURIComponent(id) }, db.parJoueur[id].pseudo);
  };
  AK.lienComp = function (c, texte) {
    return AK.h('a', { href: 'competition.html?id=' + encodeURIComponent(c.id) }, texte || c.nom);
  };
  AK.matchsDe = function (db, compId) {
    return db.matchs.filter(function (m) { return m.comp === compId; });
  };
  AK.typeLibelle = function (c) {
    if (c.classe) return 'Championnat de ' + ((window.AKCUP_CONFIG || {}).NOM_CLASSE || 'la classe');
    return c.type === 'championnat' ? 'Championnat' : 'Tournoi';
  };
  /** Championnats de la classe d'abord, puis les plus récents. */
  AK.trierComps = function (comps) {
    return comps.slice().sort(function (a, b) {
      if (!!a.classe !== !!b.classe) return a.classe ? -1 : 1;
      return a.date_debut < b.date_debut ? 1 : a.date_debut > b.date_debut ? -1 : 0;
    });
  };
  AK.championnatClasse = function (db) {
    var classes = db.competitions.filter(function (c) { return c.classe; })
      .sort(function (a, b) { return a.date_debut < b.date_debut ? 1 : -1; });
    var auj = AK.aujourdhui();
    var enCours = classes.filter(function (c) { return c.date_debut <= auj && c.phase !== 'terminee'; })[0];
    return enCours || classes.filter(function (c) { return c.date_debut <= auj; })[0] || classes[0] || null;
  };

  AK.avatar = function (j, petit) {
    var cls = 'avatar' + (petit ? ' petit' : '');
    if (j && j.photo && L.urlPhotoValide(j.photo)) {
      return AK.h('img', { class: cls, src: j.photo, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' });
    }
    var initiale = j ? L.sansAccents(j.pseudo).replace(/[^a-z0-9]/g, '').charAt(0) || '?' : '?';
    return AK.h('span', { class: cls, 'aria-hidden': 'true' }, initiale);
  };

  /* ------------------------- Messages, chargement ------------------------- */

  AK.chargement = function (actif, texte) {
    var el = AK.$('#chargement');
    if (!el) {
      el = AK.h('div', { id: 'chargement', class: 'chargement', role: 'status', 'aria-live': 'polite', hidden: true });
      document.body.appendChild(el);
    }
    el.textContent = texte || 'Chargement…';
    el.hidden = !actif;
  };

  /** Bandeau : type = 'erreur' | 'succes' | 'info' */
  AK.bandeau = function (type, titre, texte, enfants) {
    return AK.h('div', { class: 'bandeau ' + type, role: type === 'erreur' ? 'alert' : 'status' }, [
      titre ? AK.h('strong', null, titre) : null,
      texte ? AK.h('pre', null, texte) : null,
      enfants || null
    ]);
  };
  AK.afficherErreur = function (zone, err, titre) {
    if (!zone) return;
    AK.remplir(zone, AK.bandeau('erreur', titre || 'Erreur', (err && err.message) || String(err)));
    zone.scrollIntoView({ block: 'nearest' });
  };

  /**
   * Exécute une action déclenchée par un bouton en bloquant les doubles clics.
   * fn doit renvoyer une promesse.
   */
  AK.action = function (bouton, fn, texteAttente) {
    if (bouton && (bouton.disabled || bouton.getAttribute('aria-busy') === 'true')) return Promise.resolve();
    var texte = bouton ? bouton.textContent : '';
    if (bouton) {
      bouton.disabled = true;
      bouton.setAttribute('aria-busy', 'true');
      bouton.textContent = texteAttente || 'Envoi…';
    }
    AK.chargement(true, texteAttente || 'Envoi…');
    return Promise.resolve().then(fn).then(function (r) {
      return r;
    }).finally(function () {
      AK.chargement(false);
      if (bouton && bouton.isConnected) {
        bouton.disabled = false;
        bouton.removeAttribute('aria-busy');
        bouton.textContent = texte;
      }
    });
  };

  /** Envoie une action ; si le serveur demande une confirmation, la demande puis renvoie. */
  AK.envoyerAvecConfirmation = function (action, params) {
    return AK.api.envoyer(action, params).catch(function (e) {
      if (e.code === 'CONFIRMATION' && window.confirm(e.message)) {
        return AK.api.envoyer(action, Object.assign({}, params, { confirmer: true }));
      }
      if (e.code === 'CONFIRMATION') { e.annule = true; e.message = 'Modification annulée.'; }
      throw e;
    });
  };

  /* --------------------------- Codes mémorisés --------------------------- */

  function stocker(memoriser) { return memoriser ? window.localStorage : window.sessionStorage; }
  AK.codes = {
    lire: function (compId) {
      try { return sessionStorage.getItem('akcup_code_' + compId) || localStorage.getItem('akcup_code_' + compId) || ''; }
      catch (e) { return ''; }
    },
    ecrire: function (compId, code, memoriser) {
      try { AK.codes.oublier(compId); stocker(memoriser).setItem('akcup_code_' + compId, code); } catch (e) { /* rien */ }
    },
    oublier: function (compId) {
      try { sessionStorage.removeItem('akcup_code_' + compId); localStorage.removeItem('akcup_code_' + compId); } catch (e) { /* rien */ }
    },
    admin: function () {
      try { return sessionStorage.getItem('akcup_admin') || ''; } catch (e) { return ''; }
    },
    ecrireAdmin: function (code) {
      try { if (code) sessionStorage.setItem('akcup_admin', code); else sessionStorage.removeItem('akcup_admin'); } catch (e) { /* rien */ }
    }
  };

  /* --------------------- Saisie conservée en cas d'échec --------------------- */

  AK.memoriserFormulaire = function (form, cle) {
    var k = 'akcup_saisie_' + cle;
    function champs() {
      return AK.$$('input, select, textarea', form).filter(function (c) {
        return c.name && c.type !== 'password' && c.type !== 'submit' && c.type !== 'button' && !c.classList.contains('piege');
      });
    }
    function sauver() {
      var o = {};
      champs().forEach(function (c) {
        if (c.type === 'checkbox') o[c.name] = c.checked;
        else if (c.type === 'radio') { if (c.checked) o[c.name] = c.value; }
        else o[c.name] = c.value;
      });
      try { sessionStorage.setItem(k, JSON.stringify(o)); } catch (e) { /* rien */ }
    }
    form.addEventListener('input', sauver);
    form.addEventListener('change', sauver);
    return {
      restaurer: function () {
        var o = null;
        try { o = JSON.parse(sessionStorage.getItem(k) || 'null'); } catch (e) { o = null; }
        if (!o) return null;
        champs().forEach(function (c) {
          if (!o.hasOwnProperty(c.name)) return;
          if (c.type === 'checkbox') c.checked = !!o[c.name];
          else if (c.type === 'radio') c.checked = o[c.name] === c.value;
          else c.value = o[c.name];
        });
        return o;
      },
      sauver: sauver,
      effacer: function () { try { sessionStorage.removeItem(k); } catch (e) { /* rien */ } }
    };
  };

  /* ------------------------------ Page ------------------------------ */

  function marquerMenu() {
    var page = document.body.getAttribute('data-page');
    AK.$$('.menu a').forEach(function (a) {
      if (a.getAttribute('data-page') === page) a.setAttribute('aria-current', 'page');
    });
  }

  function bandeauDemo() {
    if (!AK.modeDemo || AK.$('#bandeau-demo')) return;
    var b = AK.h('div', { id: 'bandeau-demo', class: 'bandeau info' }, [
      AK.h('strong', null, 'Mode démonstration'),
      'Les données sont des exemples, stockées seulement dans ce navigateur. Pour la vraie base partagée, renseigne l’URL de l’API dans js/config.js (voir le README).'
    ]);
    var zone = AK.$('#bandeaux') || AK.$('main');
    if (zone) zone.insertBefore(b, zone.firstChild);
  }

  function bandeauHorsLigne(db) {
    if (!db._horsLigne || AK.$('#bandeau-hors-ligne')) return;
    var zone = AK.$('#bandeaux') || AK.$('main');
    zone.insertBefore(AK.h('div', { id: 'bandeau-hors-ligne', class: 'bandeau erreur' }, [
      AK.h('strong', null, 'Données hors ligne'),
      (db._erreur || 'Serveur injoignable.') + ' Affichage de la dernière copie (' + AK.horodatage(new Date(db._horsLigne).toISOString()) + ').'
    ]), zone.firstChild);
  }

  AK.charger = function () {
    AK.chargement(true, 'Chargement…');
    return AK.api.donnees().then(function (db) {
      AK.indexer(db);
      bandeauHorsLigne(db);
      return db;
    }).finally(function () { AK.chargement(false); });
  };

  /** Point d'entrée des pages : charge les données puis appelle rendu(db). */
  AK.demarrer = function (rendu) {
    marquerMenu();
    bandeauDemo();
    var zone = AK.$('#contenu');
    function essayer() {
      AK.charger().then(function (db) {
        rendu(db);
      }).catch(function (e) {
        AK.remplir(zone, AK.bandeau('erreur', 'Impossible de charger les données', e.message, AK.h('div', { class: 'actions' },
          AK.h('button', { type: 'button', onclick: function () { essayer(); } }, 'Réessayer'))));
      });
    }
    essayer();
  };

  /* -------------------------- Composants -------------------------- */

  AK.etiquettesComp = function (c) {
    var t = [];
    if (c.classe) t.push(AK.h('span', { class: 'etiquette forte' }, 'Classe'));
    if (c.statut !== 'validee') t.push(AK.h('span', { class: 'etiquette' }, 'Non validé'));
    t.push(AK.h('span', { class: 'etiquette' + (c.phase === 'terminee' ? ' noire' : '') }, L.NOMS_PHASES[c.phase] || c.phase));
    return t;
  };

  /** Carte cliquable résumant une compétition. */
  AK.carteComp = function (db, c) {
    var champion = c.podium && c.podium.premier;
    return AK.h('a', { class: 'carte carte-lien' + (c.classe ? ' forte' : ''), href: 'competition.html?id=' + encodeURIComponent(c.id) }, [
      AK.h('div', { class: 'actions', style: 'margin:0 0 .4rem' }, AK.etiquettesComp(c)),
      AK.h('h3', null, c.nom),
      AK.h('p', { class: 'meta' }, AK.typeLibelle(c) + ' · ' + AK.periode(c) + ' · ' + c.joueurs.length + ' joueurs'),
      champion ? AK.h('p', { class: 'meta' }, [AK.h('strong', null, 'Champion : '), AK.nom(db, champion)]) : null
    ]);
  };

  /**
   * Tableau de classement. lignes = résultat de AKLogic.classement.
   * opts.qualifies : nombre de qualifiés à surligner ; opts.comp pour les abandons.
   */
  AK.tableClassement = function (db, lignes, opts) {
    opts = opts || {};
    var abandons = (opts.comp && opts.comp.abandons) || [];
    var tete = AK.h('tr', null, [
      AK.h('th', { scope: 'col' }, AK.h('abbr', { title: 'Rang' }, '#')),
      AK.h('th', { scope: 'col' }, 'Joueur'),
      AK.h('th', { scope: 'col', class: 'n' }, AK.h('abbr', { title: 'Points' }, 'Pts')),
      AK.h('th', { scope: 'col', class: 'n' }, AK.h('abbr', { title: 'Matchs joués' }, 'J')),
      AK.h('th', { scope: 'col', class: 'n colonne-optionnelle' }, AK.h('abbr', { title: 'Victoires' }, 'V')),
      AK.h('th', { scope: 'col', class: 'n colonne-optionnelle' }, AK.h('abbr', { title: 'Nuls' }, 'N')),
      AK.h('th', { scope: 'col', class: 'n colonne-optionnelle' }, AK.h('abbr', { title: 'Défaites' }, 'D')),
      AK.h('th', { scope: 'col', class: 'n colonne-optionnelle' }, AK.h('abbr', { title: 'Buts marqués' }, 'BP')),
      AK.h('th', { scope: 'col', class: 'n colonne-optionnelle' }, AK.h('abbr', { title: 'Buts encaissés' }, 'BC')),
      AK.h('th', { scope: 'col', class: 'n' }, AK.h('abbr', { title: 'Différence de buts' }, 'Diff'))
    ]);
    var corps = lignes.map(function (r, i) {
      var j = db.parJoueur[r.joueur];
      var notes = [];
      if (abandons.indexOf(r.joueur) >= 0) notes.push(AK.h('span', { class: 'etiquette' }, 'Abandon'));
      if (r.departage === 'tirage') notes.push(AK.h('span', { class: 'etiquette', title: 'Égalité parfaite départagée par le tirage au sort enregistré' }, 'Tirage'));
      if (r.departage === 'confrontation') notes.push(AK.h('span', { class: 'etiquette', title: 'Départagé par la confrontation directe' }, 'Conf. dir.'));
      return AK.h('tr', { class: i < (opts.qualifies || 0) ? 'qualifie' : null }, [
        AK.h('td', { class: 'rang' }, r.rang),
        AK.h('td', null, AK.h('span', { class: 'joueur-cellule' }, [AK.avatar(j, true), AK.lienJoueur(db, r.joueur), notes])),
        AK.h('td', { class: 'n' }, AK.h('strong', null, r.Pts)),
        AK.h('td', { class: 'n' }, r.J),
        AK.h('td', { class: 'n colonne-optionnelle' }, r.V),
        AK.h('td', { class: 'n colonne-optionnelle' }, r.N),
        AK.h('td', { class: 'n colonne-optionnelle' }, r.D),
        AK.h('td', { class: 'n colonne-optionnelle' }, r.BP),
        AK.h('td', { class: 'n colonne-optionnelle' }, r.BC),
        AK.h('td', { class: 'n' }, (r.DB > 0 ? '+' : '') + r.DB)
      ]);
    });
    var res = [AK.h('div', { class: 'tableau-cadre' }, AK.h('table', null, [AK.h('thead', null, tete), AK.h('tbody', null, corps)]))];
    if (opts.qualifies) {
      res.push(AK.h('p', { class: 'legende' }, [AK.h('span', { class: 'carre' }), opts.texteQualifies || 'Qualifié pour les demi-finales']));
    }
    return res;
  };

  /** Texte du score d'un match (ou null s'il n'est pas joué). */
  AK.texteScore = function (m) {
    if (m.statut !== 'termine') return null;
    if (L.estElim(m) && m.forfait) return 'Forfait';
    return m.s1 + ' - ' + m.s2;
  };

  /**
   * Carte d'un match.
   * opts.organisateur : affiche les outils ; opts.surAction(type, match, bouton, donnees)
   * opts.contexte : texte affiché en petit (compétition, date…)
   */
  AK.carteMatch = function (db, m, opts) {
    opts = opts || {};
    var gagnant = L.gagnantMatch(m);
    var score = AK.texteScore(m);
    var infos = [];
    if (opts.contexte) infos.push(AK.h('span', null, opts.contexte));
    if (m.forfait === 'deux') infos.push(AK.h('span', { class: 'etiquette' }, L.estElim(m) ? 'Double absence : tirage' : 'Double absence : 0 point'));
    else if (m.forfait) infos.push(AK.h('span', { class: 'etiquette' }, 'Forfait de ' + AK.nom(db, m[m.forfait])));
    if (m.prolongation) infos.push(AK.h('span', { class: 'etiquette' }, 'Prolongation'));
    if (m.tab1 !== null && m.tab1 !== undefined && m.tab2 !== null && m.tab2 !== undefined) {
      infos.push(AK.h('span', { class: 'etiquette' }, 'Tirs au but ' + m.tab1 + ' - ' + m.tab2));
    }
    if (m.reporte) infos.push(AK.h('span', { class: 'etiquette' + (m.statut === 'a_jouer' ? ' forte' : '') }, m.statut === 'a_jouer' ? 'Reporté' : 'Était reporté'));
    if (m.premier && m[m.premier]) infos.push(AK.h('span', null, AK.nom(db, m[m.premier]) + ' choisit son équipe en premier'));
    if (L.estElim(m) && gagnant && m.statut === 'termine') infos.push(AK.h('span', null, ({ DF: 'Qualifié : ', F: 'Champion : ', PF: '3e place : ' })[m.etape] + AK.nom(db, gagnant)));

    var carte = AK.h('div', { class: 'match', id: 'match-' + m.id }, [
      AK.h('div', { class: 'match-ligne' }, [
        AK.h('span', { class: 'joueur' + (gagnant && gagnant === m.j1 ? ' gagne' : '') }, AK.lienJoueur(db, m.j1)),
        AK.h('span', { class: 'score' + (score ? '' : ' vide') }, score || 'à jouer'),
        AK.h('span', { class: 'joueur droite' + (gagnant && gagnant === m.j2 ? ' gagne' : '') }, AK.lienJoueur(db, m.j2))
      ]),
      infos.length ? AK.h('div', { class: 'match-info' }, infos) : null
    ]);
    if (opts.organisateur && m.j1 && m.j2) carte.appendChild(outilsMatch(db, m, opts));
    return carte;
  };

  function outilsMatch(db, m, opts) {
    var zoneForm = AK.h('div');
    var boutons = [];
    function bouton(texte, fn, secondaire) {
      var b = AK.h('button', { type: 'button', class: 'petit' + (secondaire ? ' secondaire' : '') }, texte);
      b.addEventListener('click', function () { fn(b); });
      boutons.push(b);
    }
    bouton(m.statut === 'termine' ? 'Corriger' : 'Saisir le score', function () {
      AK.remplir(zoneForm, formulaireScore(db, m, opts));
      var champ = AK.$('input', zoneForm);
      if (champ) champ.focus();
    });
    bouton('Forfait / absence', function () { AK.remplir(zoneForm, formulaireForfait(db, m, opts)); }, true);
    if (m.statut === 'a_jouer' && !m.premier) {
      bouton('Tirer qui choisit son équipe', function (b) { opts.surAction('tirageEquipe', m, b, {}); }, true);
    }
    if (m.statut === 'termine') {
      bouton('Effacer le résultat', function (b) {
        if (window.confirm('Effacer le résultat de ce match ? Il redeviendra « à jouer » (la modification est gardée dans l’historique).')) {
          opts.surAction('effacer', m, b, {});
        }
      }, true);
    }
    return AK.h('div', null, [AK.h('div', { class: 'match-outils' }, boutons), zoneForm]);
  }

  function formulaireScore(db, m, opts) {
    var elim = L.estElim(m);
    var s1 = AK.h('input', { type: 'number', name: 's1', min: 0, max: 99, step: 1, inputmode: 'numeric', required: true, value: m.s1 !== null && m.s1 !== undefined && !m.forfait ? m.s1 : '' });
    var s2 = AK.h('input', { type: 'number', name: 's2', min: 0, max: 99, step: 1, inputmode: 'numeric', required: true, value: m.s2 !== null && m.s2 !== undefined && !m.forfait ? m.s2 : '' });
    var idBase = 'f-' + m.id;
    s1.id = idBase + '-s1'; s2.id = idBase + '-s2';
    var prolong = AK.h('input', { type: 'checkbox', name: 'prolongation', id: idBase + '-p', checked: !!m.prolongation });
    var t1 = AK.h('input', { type: 'number', name: 'tab1', min: 0, max: 99, step: 1, inputmode: 'numeric', id: idBase + '-t1', value: m.tab1 !== null && m.tab1 !== undefined ? m.tab1 : '' });
    var t2 = AK.h('input', { type: 'number', name: 'tab2', min: 0, max: 99, step: 1, inputmode: 'numeric', id: idBase + '-t2', value: m.tab2 !== null && m.tab2 !== undefined ? m.tab2 : '' });
    var blocTab = AK.h('div', { hidden: true }, [
      AK.h('p', { class: 'aide' }, 'Égalité après prolongation : indique les tirs au but (ils ne comptent pas dans les buts).'),
      AK.h('div', { class: 'scores' }, [
        AK.h('div', null, [AK.h('label', { for: t1.id }, 'Tirs au but ' + AK.nom(db, m.j1)), t1]),
        AK.h('span', { class: 'tiret' }, '-'),
        AK.h('div', null, [AK.h('label', { for: t2.id }, 'Tirs au but ' + AK.nom(db, m.j2)), t2])
      ])
    ]);
    function majTab() {
      var egalite = elim && s1.value !== '' && s1.value === s2.value;
      blocTab.hidden = !egalite;
      t1.required = egalite; t2.required = egalite;
      if (egalite) prolong.checked = true;
    }
    s1.addEventListener('input', majTab);
    s2.addEventListener('input', majTab);
    var msg = AK.h('div');
    var envoyer = AK.h('button', { type: 'submit' }, 'Enregistrer');
    var form = AK.h('form', { class: 'match-form', novalidate: true }, [
      AK.h('div', { class: 'scores' }, [
        AK.h('div', null, [AK.h('label', { for: s1.id }, AK.nom(db, m.j1)), s1]),
        AK.h('span', { class: 'tiret' }, '-'),
        AK.h('div', null, [AK.h('label', { for: s2.id }, AK.nom(db, m.j2)), s2])
      ]),
      elim ? AK.h('label', { class: 'case', for: prolong.id }, [prolong, 'Prolongation jouée (score final après prolongation)']) : null,
      elim ? blocTab : null,
      msg,
      AK.h('div', { class: 'actions' }, [envoyer, AK.h('button', { type: 'button', class: 'secondaire', onclick: function () { AK.vider(form.parentNode); } }, 'Fermer')])
    ]);
    majTab();
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      function entier(v) { return v === '' ? NaN : Number(v); }
      var d = { s1: entier(s1.value), s2: entier(s2.value), prolongation: prolong.checked };
      var ok = [d.s1, d.s2].every(function (n) { return Number.isInteger(n) && n >= 0 && n <= 99; });
      if (!ok) { AK.remplir(msg, AK.bandeau('erreur', null, 'Indique deux scores entiers entre 0 et 99.')); return; }
      if (elim && d.s1 === d.s2) {
        d.tab1 = entier(t1.value); d.tab2 = entier(t2.value);
        if (!Number.isInteger(d.tab1) || !Number.isInteger(d.tab2) || d.tab1 === d.tab2) {
          AK.remplir(msg, AK.bandeau('erreur', null, 'Égalité : indique des tirs au but qui désignent un vainqueur.'));
          return;
        }
      }
      AK.vider(msg);
      opts.surAction('score', m, envoyer, d, msg);
    });
    return form;
  }

  function formulaireForfait(db, m, opts) {
    var nom = 'absent-' + m.id;
    var elim = L.estElim(m);
    function choix(valeur, texte) {
      return AK.h('label', null, [AK.h('input', { type: 'radio', name: nom, value: valeur, required: true }), texte]);
    }
    var msg = AK.h('div');
    var envoyer = AK.h('button', { type: 'submit' }, 'Valider le forfait');
    var form = AK.h('form', { class: 'match-form' }, [
      AK.h('p', { class: 'aide' }, elim
        ? 'Phase finale : l’adversaire de l’absent passe. Si les deux sont absents, un tirage au sort désigne le qualifié.'
        : 'Forfait : 3-0 pour le présent (buts comptés au classement, pas dans les records). Double absence : 0 point chacun.'),
      AK.h('div', { class: 'choix' }, [
        choix('j1', AK.nom(db, m.j1) + ' absent'),
        choix('j2', AK.nom(db, m.j2) + ' absent'),
        choix('deux', 'Les deux absents')
      ]),
      msg,
      AK.h('div', { class: 'actions' }, [envoyer, AK.h('button', { type: 'button', class: 'secondaire', onclick: function () { AK.vider(form.parentNode); } }, 'Fermer')])
    ]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var coche = AK.$('input[name="' + nom + '"]:checked', form);
      if (!coche) { AK.remplir(msg, AK.bandeau('erreur', null, 'Indique qui est absent.')); return; }
      opts.surAction('forfait', m, envoyer, { absent: coche.value }, msg);
    });
    return form;
  }

  /** Arbre des phases finales (demi-finales, finale, 3e place). */
  AK.arbre = function (db, comp, opts) {
    var ms = AK.matchsDe(db, comp.id);
    function trouve(etape, num) { return ms.filter(function (m) { return m.etape === etape && m.num === num; })[0]; }
    function bloc(titre, m) {
      return AK.h('div', null, [
        AK.h('h3', null, titre),
        m ? AK.carteMatch(db, m, opts) : AK.h('div', { class: 'match' }, AK.h('p', { class: 'discret', style: 'margin:0' }, 'En attente des demi-finales'))
      ]);
    }
    var etiquette = comp.type === 'championnat'
      ? ['Demi-finale 1 · 1er contre 4e', 'Demi-finale 2 · 2e contre 3e']
      : ['Demi-finale 1 · 1er A contre 2e B', 'Demi-finale 2 · 1er B contre 2e A'];
    return AK.h('div', { class: 'arbre' }, [
      AK.h('div', { class: 'colonne-demis' }, [bloc(etiquette[0], trouve('DF', 1)), bloc(etiquette[1], trouve('DF', 2))]),
      AK.h('div', { class: 'colonne-finale' }, [
        bloc('Finale', trouve('F', 1)),
        AK.h('div', { style: 'height:1rem' }),
        bloc('Match pour la 3e place', trouve('PF', 1))
      ])
    ]);
  };

  /** Bloc « champion » d'une compétition terminée. */
  AK.blocChampion = function (db, comp) {
    if (!comp.podium) return null;
    var p = comp.podium;
    return AK.h('div', { class: 'champion-bloc' }, [
      AK.h('div', { class: 'titre' }, 'Champion · ' + comp.nom),
      AK.h('div', { class: 'nom' }, AK.lienJoueur(db, p.premier)),
      AK.h('p', { style: 'margin:.4rem 0 0' }, [
        '2e ', AK.lienJoueur(db, p.deuxieme), ' · 3e ', AK.lienJoueur(db, p.troisieme), ' · 4e ', AK.lienJoueur(db, p.quatrieme)
      ])
    ]);
  };

  /** Animation sobre : les lignes apparaissent l'une après l'autre. */
  AK.animerTirage = function (zone, titre, lignes, fin) {
    var liste = AK.h('ol');
    var bloc = AK.h('div', { class: 'tirage-anim', role: 'status', 'aria-live': 'polite' }, [
      AK.h('strong', null, titre), liste,
      fin ? AK.h('p', { class: 'discret', style: 'margin:.6rem 0 0' }, fin) : null
    ]);
    AK.remplir(zone, bloc);
    var reduit = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var items = lignes.map(function (t) { var li = AK.h('li', null, t); liste.appendChild(li); return li; });
    bloc.scrollIntoView({ block: 'nearest' });
    items.forEach(function (li, i) {
      if (reduit) li.classList.add('visible');
      else setTimeout(function () { li.classList.add('visible'); }, 140 * i + 50);
    });
  };

  AK.telecharger = function (nomFichier, contenu) {
    var blob = new Blob([contenu], { type: 'application/json' });
    var a = AK.h('a', { href: URL.createObjectURL(blob), download: nomFichier });
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
})();
