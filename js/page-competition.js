/*
 * AK Cup — page d'une compétition : classement, matchs, phases finales, tirages,
 * historique, et outils de l'organisateur (avec son code).
 */
(function () {
  'use strict';
  var L = window.AKLogic, h = AK.h;
  var id = AK.param('id');
  var etat = { db: null, comp: null, code: '', role: '' };

  var LIBELLES_TIRAGE = {
    calendrier: 'Calendrier',
    poules: 'Poules',
    ordre: 'Ordre des matchs',
    equipe: 'Choix de l’équipe',
    departage: 'Départage (double absence)'
  };
  var LIBELLES_HISTO = {
    creation: 'Création', tirage: 'Tirage au sort', annulation_tirage: 'Tirage annulé', correction: 'Correction',
    forfait: 'Forfait', effacement: 'Résultat effacé', report: 'Jour sans cours', abandon: 'Abandon',
    finales: 'Phases finales lancées', fin: 'Compétition terminée', validation: 'Validée par l’admin',
    invalidation: 'Validation retirée', modification: 'Modifiée par l’admin', nouveau_code: 'Nouveau code organisateur'
  };

  AK.demarrer(function (db) {
    etat.db = db;
    etat.comp = db.parComp[id] || null;
    if (!etat.comp) { introuvable(); return; }
    var codeComp = AK.codes.lire(id), codeAdmin = AK.codes.admin();
    if (codeComp) { etat.code = codeComp; etat.role = 'organisateur'; }
    else if (codeAdmin) { etat.code = codeAdmin; etat.role = 'admin'; }
    rendre();
  });

  function introuvable() {
    AK.remplir(AK.$('#contenu'), [
      h('h1', null, 'Compétition introuvable'),
      h('p', null, 'Elle a peut-être été supprimée, ou le lien est incomplet.'),
      h('div', { class: 'actions' }, [h('a', { class: 'btn', href: 'championnats.html' }, 'Championnats'), h('a', { class: 'btn secondaire', href: 'tournois.html' }, 'Tournois')])
    ]);
  }

  function recharger(apres) {
    return AK.charger().then(function (db) {
      etat.db = db;
      etat.comp = db.parComp[id] || null;
      if (!etat.comp) { introuvable(); return; }
      rendre();
      if (apres) apres();
    });
  }

  function seDeconnecter() {
    if (etat.role === 'admin') AK.codes.ecrireAdmin('');
    AK.codes.oublier(id);
    etat.code = ''; etat.role = '';
  }

  /** Envoie une action d'organisateur, recharge, puis lance éventuellement une animation. */
  function envoyer(action, params, bouton, zoneMsg, succes) {
    var p = Object.assign({ comp: id, code: etat.code }, params);
    return AK.action(bouton, function () {
      return AK.envoyerAvecConfirmation(action, p).then(function (data) {
        return recharger(succes ? function () { succes(data); } : null);
      }).catch(function (e) {
        if (e.annule) return;
        var cible = (zoneMsg && zoneMsg.isConnected) ? zoneMsg : AK.$('#messages');
        if (e.code === 'CODE_INVALIDE' || e.code === 'BLOQUE') {
          seDeconnecter();
          rendre();
          AK.afficherErreur(AK.$('#messages'), e, 'Code refusé');
          return;
        }
        if (e.code === 'MATCHS_NON_JOUES' && Array.isArray(e.details)) {
          var lignes = e.details.map(function (mid) {
            var m = etat.db.matchs.filter(function (x) { return x.id === mid; })[0];
            return m ? '- ' + (m.jour ? L.NOMS_JOURS[m.jour] + ' : ' : '') + AK.nom(etat.db, m.j1) + ' contre ' + AK.nom(etat.db, m.j2) : '';
          }).filter(Boolean);
          e = new Error(e.message + '\n' + lignes.join('\n'));
        }
        AK.afficherErreur(cible, e);
      });
    }, 'Envoi…');
  }

  /* ---------------------------------------------------------------- */

  function rendre() {
    var db = etat.db, c = etat.comp;
    var ms = AK.matchsDe(db, c.id);
    var groupe = ms.filter(function (m) { return !L.estElim(m); });
    var elim = ms.filter(function (m) { return L.estElim(m); });
    var org = !!etat.role;
    var optsMatch = { organisateur: org, surAction: actionMatch };
    document.title = c.nom + ' · AK Cup';

    var meta = [AK.periode(c), c.joueurs.length + ' joueurs'];
    if (c.type === 'championnat') meta.push('matchs de 3 minutes');
    else meta.push('durée estimée ' + L.formaterDuree(L.dureeTournoiMinutes(c.joueurs.length)) + ' (5 min par match, ' + L.nbMatchsTournoi(c.joueurs.length) + ' matchs)');

    var blocs = [
      h('p', { class: 'sur-titre' }, AK.typeLibelle(c)),
      h('h1', null, c.nom),
      h('div', { class: 'actions', style: 'margin:.2rem 0' }, AK.etiquettesComp(c)),
      h('p', { class: 'meta' }, meta.join(' · '))
    ];
    if (c.statut !== 'validee') {
      blocs.push(AK.bandeau('info', 'En attente de validation', 'Cette compétition est visible de tous. Ses résultats compteront dans les statistiques officielles une fois validée par l’administrateur.'));
    }
    if (c.type === 'tournoi' && c.joueurs.length > L.REGLES.tournoi.conseille) {
      blocs.push(AK.bandeau('info', 'Plus de 12 joueurs', 'Au-delà de 12 joueurs, une seule console devient longue : prévois une deuxième console ou plus de temps.'));
    }
    blocs.push(AK.blocChampion(db, c));
    blocs.push(blocOrganisateur());
    blocs.push(h('div', { id: 'messages', 'aria-live': 'polite' }));
    blocs.push(h('div', { id: 'anim' }));
    if (org) blocs.push(outilsOrganisateur(ms));

    if (elim.length || c.phase === 'finales' || c.phase === 'terminee') {
      blocs.push(h('h2', null, 'Phases finales'));
      blocs.push(AK.arbre(db, c, optsMatch));
    }

    if (c.phase === 'inscription') {
      blocs.push(h('h2', null, 'Joueurs'));
      blocs.push(h('ul', { class: 'joueurs-liste' }, c.joueurs.map(function (j) { return h('li', null, AK.lienJoueur(db, j)); })));
      blocs.push(h('p', { class: 'vide' }, c.type === 'championnat'
        ? 'Le calendrier sera tiré au sort par l’organisateur. Le classement apparaîtra ensuite.'
        : 'Les poules seront tirées au sort par l’organisateur. Les classements apparaîtront ensuite.'));
    } else if (c.type === 'championnat') {
      blocs.push(h('h2', null, 'Classement'));
      blocs.push(AK.tableClassement(db, L.classement(c.joueurs, groupe, c.lots), { qualifies: 4, comp: c }));
      blocs.push(h('p', { class: 'discret' }, 'Victoire 3 points, nul 1, défaite 0. Départage : différence de buts, buts marqués, confrontation directe, puis tirage au sort enregistré.'));
    } else if (c.poules) {
      blocs.push(h('h2', null, 'Classements des poules'));
      ['A', 'B'].forEach(function (g) {
        blocs.push(h('h3', null, 'Poule ' + g));
        blocs.push(AK.tableClassement(db, L.classement(c.poules[g], groupe.filter(function (m) { return m.etape === g; }), c.lots),
          { qualifies: 2, comp: c, texteQualifies: 'Qualifiés pour les demi-finales' }));
      });
    }

    if (groupe.length) blocs.push(sectionMatchs(groupe, optsMatch));
    blocs.push(sectionTirages(ms, org));
    blocs.push(sectionHistorique());

    AK.remplir(AK.$('#contenu'), blocs);
  }

  /* --------------------------- Organisateur --------------------------- */

  function blocOrganisateur() {
    var c = etat.comp;
    if (etat.role) {
      return h('div', { class: 'organisateur-bloc actif' }, [
        h('strong', null, etat.role === 'admin' ? 'Mode administrateur actif' : 'Mode organisateur actif'),
        h('p', { class: 'aide' }, 'Tu peux faire les tirages, saisir et corriger les scores. Chaque modification est gardée dans l’historique.'),
        h('div', { class: 'actions' }, h('button', {
          type: 'button', class: 'secondaire petit',
          onclick: function () { seDeconnecter(); rendre(); }
        }, 'Quitter ce mode'))
      ]);
    }
    var champ = h('input', { type: 'text', id: 'code-org', name: 'code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'XXXX-XXXX', required: true });
    var memo = h('input', { type: 'checkbox', id: 'code-memo' });
    var msg = h('div');
    var bouton = h('button', { type: 'submit' }, 'Valider');
    var demo = AK.modeDemo && AK.demo.codeOrganisateur(c.id);
    var form = h('form', { novalidate: true }, [
      h('label', { for: 'code-org' }, 'Code organisateur'),
      champ,
      h('label', { class: 'case', for: 'code-memo' }, [memo, 'Se souvenir sur cet appareil']),
      demo ? h('p', { class: 'aide' }, 'Mode démonstration : le code de cette compétition est ' + demo + '.') : null,
      msg,
      h('div', { class: 'actions' }, bouton)
    ]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var code = champ.value.trim();
      if (!code) { AK.remplir(msg, AK.bandeau('erreur', null, 'Saisis le code reçu à la création.')); return; }
      AK.action(bouton, function () {
        return AK.api.envoyer('verifierCode', { comp: c.id, code: code }).then(function (r) {
          if (r.role === 'admin') { AK.codes.ecrireAdmin(code); etat.role = 'admin'; }
          else { AK.codes.ecrire(c.id, code, memo.checked); etat.role = 'organisateur'; }
          etat.code = code;
          rendre();
        }).catch(function (e) { AK.afficherErreur(msg, e, 'Code refusé'); });
      }, 'Vérification…');
    });
    return h('details', { class: 'organisateur-bloc' }, [h('summary', null, 'Je suis l’organisateur'), form]);
  }

  function outilsOrganisateur(ms) {
    var c = etat.comp, db = etat.db;
    var msg = h('div');
    var elements = [h('h2', null, 'Organisation')];
    var actions = [];
    var unMatchJoue = ms.some(function (m) { return m.statut === 'termine'; });
    var ordreTire = db.tirages.some(function (t) { return t.comp === c.id && t.type === 'ordre' && !t.annule_le; });

    function bouton(texte, fn, secondaire) {
      var b = h('button', { type: 'button', class: secondaire ? 'secondaire' : null }, texte);
      b.addEventListener('click', function () { fn(b); });
      actions.push(b);
      return b;
    }

    if (c.phase === 'inscription') {
      var typeTirage = c.type === 'championnat' ? 'calendrier' : 'poules';
      bouton(c.type === 'championnat' ? 'Tirer au sort le calendrier' : 'Tirer au sort les poules', function (b) {
        if (!window.confirm('Lancer le tirage ? Le résultat sera enregistré et ne pourra pas être relancé (annulation possible avant le premier match, visible de tous).')) return;
        envoyer('tirage', { type: typeTirage }, b, msg, animerTirage);
      });
    }
    if (c.phase === 'en_cours') {
      if (!unMatchJoue && !ordreTire) {
        bouton('Tirer au sort l’ordre des matchs', function (b) {
          if (!window.confirm('Tirer au sort l’ordre des matchs ? Le résultat sera enregistré et ne pourra pas être relancé.')) return;
          envoyer('tirage', { type: 'ordre' }, b, msg, animerTirage);
        }, true);
      }
      bouton('Lancer les phases finales', function (b) {
        if (!window.confirm('Lancer les demi-finales ? Tous les matchs doivent être joués ou déclarés forfait.')) return;
        envoyer('lancerFinales', {}, b, msg);
      });
    }
    elements.push(h('div', { class: 'actions' }, actions));

    if (c.type === 'championnat' && c.phase === 'en_cours') {
      var jours = [1, 2, 3, 4].filter(function (d) {
        return ms.some(function (m) { return m.etape === 'J' && m.jour === d && m.statut === 'a_jouer' && !m.reporte; });
      });
      if (jours.length) {
        var sel = h('select', { id: 'jour-report' }, jours.map(function (d) {
          return h('option', { value: d }, L.NOMS_JOURS[d] + ' ' + AK.dateCourte(L.ajouterJours(c.date_debut, d - 1)));
        }));
        var bReport = h('button', { type: 'button', class: 'secondaire' }, 'Reporter les matchs de ce jour');
        bReport.addEventListener('click', function () {
          if (!window.confirm('Jour sans cours : reporter les matchs non joués de ce jour ? Ils resteront à jouer avant les phases finales.')) return;
          envoyer('reporterJour', { jour: Number(sel.value) }, bReport, msg);
        });
        elements.push(h('h3', null, 'Jour sans cours'));
        elements.push(h('div', { class: 'ligne-champs' }, [h('div', { class: 'select-cadre' }, [h('label', { for: 'jour-report', class: 'sr-only' }, 'Jour'), sel]), h('div', { class: 'etroit' }, bReport)]));
      }
    }

    if (c.phase === 'en_cours' || c.phase === 'finales') {
      var restants = c.joueurs.filter(function (j) { return c.abandons.indexOf(j) < 0; });
      var selJ = h('select', { id: 'joueur-abandon' }, [h('option', { value: '' }, 'Choisir un joueur')].concat(restants.map(function (j) {
        return h('option', { value: j }, AK.nom(db, j));
      })));
      var bAb = h('button', { type: 'button', class: 'secondaire' }, 'Déclarer l’abandon');
      bAb.addEventListener('click', function () {
        if (!selJ.value) { AK.remplir(msg, AK.bandeau('erreur', null, 'Choisis le joueur qui abandonne.')); return; }
        if (!window.confirm('Abandon de ' + AK.nom(db, selJ.value) + ' : ses matchs restants seront perdus 3-0, ses matchs joués sont conservés. Continuer ?')) return;
        envoyer('abandon', { joueur: selJ.value }, bAb, msg);
      });
      elements.push(h('h3', null, 'Abandon'));
      elements.push(h('div', { class: 'ligne-champs' }, [h('div', { class: 'select-cadre' }, [h('label', { for: 'joueur-abandon', class: 'sr-only' }, 'Joueur'), selJ]), h('div', { class: 'etroit' }, bAb)]));
    }
    if (c.phase === 'terminee') {
      elements.push(h('p', null, 'Compétition terminée. Les scores restent corrigeables ; si une correction change les phases finales, une confirmation est demandée.'));
    }
    elements.push(msg);
    return h('section', { class: 'organisateur-bloc actif', 'aria-label': 'Outils de l’organisateur' }, elements);
  }

  function actionMatch(type, m, bouton, donnees, zoneMsg) {
    if (type === 'score') envoyer('score', Object.assign({ match: m.id }, donnees), bouton, zoneMsg);
    else if (type === 'forfait') envoyer('forfait', { match: m.id, absent: donnees.absent }, bouton, zoneMsg);
    else if (type === 'effacer') envoyer('effacer', { match: m.id }, bouton, zoneMsg);
    else if (type === 'tirageEquipe') envoyer('tirageEquipe', { match: m.id }, bouton, zoneMsg, animerTirage);
  }

  /* ----------------------------- Tirages ----------------------------- */

  function lignesTirage(t) {
    var db = etat.db, r = t.resultat || {}, nom = function (j) { return AK.nom(db, j); };
    var c = etat.comp;
    if (t.type === 'calendrier') {
      var l = (r.jours || []).map(function (paires, i) {
        return L.NOMS_JOURS[i + 1] + ' ' + AK.dateCourte(L.ajouterJours(c.date_debut, i)) + ' : ' +
          paires.map(function (p) { return nom(p[0]) + ' - ' + nom(p[1]); }).join(' · ');
      });
      if (r.departage) l.push('Ordre de départage en cas d’égalité parfaite : ' + r.departage.map(nom).join(', '));
      return l;
    }
    if (t.type === 'poules') {
      var lp = ['A', 'B'].map(function (g) { return 'Poule ' + g + ' : ' + ((r.poules || {})[g] || []).map(nom).join(', '); });
      if (r.departage) lp.push('Ordre de départage en cas d’égalité parfaite : ' + r.departage.map(nom).join(', '));
      return lp;
    }
    if (t.type === 'ordre') {
      var parJour = {};
      (r.liste || []).forEach(function (x) { (parJour[x[0]] = parJour[x[0]] || []).push(x[1] + '. ' + nom(x[2]) + ' - ' + nom(x[3])); });
      return Object.keys(parJour).map(function (j) { return (Number(j) ? L.NOMS_JOURS[j] + ' : ' : 'Ordre de passage : ') + parJour[j].join(' · '); });
    }
    if (t.type === 'equipe') return [nom(r.premier) + ' choisit son équipe en premier (' + nom(r.j1) + ' contre ' + nom(r.j2) + ')'];
    if (t.type === 'departage') return [nom(r.gagnant) + ' qualifié(e) par tirage au sort (' + nom(r.j1) + ' contre ' + nom(r.j2) + ', double absence)'];
    return [];
  }

  function animerTirage(data) {
    if (!data || !data.tirage) return;
    var t = data.tirage;
    AK.animerTirage(AK.$('#anim'), 'Tirage au sort : ' + (LIBELLES_TIRAGE[t.type] || t.type), lignesTirage(t),
      'Résultat enregistré le ' + AK.horodatage(t.cree_le) + '. Il n’est pas relançable.');
  }

  function sectionTirages(ms, org) {
    var c = etat.comp, db = etat.db;
    var tirages = db.tirages.filter(function (t) { return t.comp === c.id; })
      .sort(function (a, b) { return a.cree_le < b.cree_le ? 1 : -1; });
    var unMatchJoue = ms.some(function (m) { return m.statut === 'termine'; });
    var contenu = [h('h2', null, 'Tirages au sort')];
    if (!tirages.length) {
      contenu.push(h('p', { class: 'vide' }, 'Aucun tirage pour le moment.'));
      return h('section', null, contenu);
    }
    contenu.push(h('ul', { class: 'liste-simple' }, tirages.map(function (t) {
      var annulable = !t.annule_le && t.type !== 'departage';
      if (annulable && t.type === 'equipe') {
        var m = ms.filter(function (x) { return x.id === t.cible; })[0];
        annulable = !!m && m.statut !== 'termine';
      } else if (annulable) annulable = !unMatchJoue;
      var bouton = null, msg = h('div');
      if (org && annulable) {
        bouton = h('button', { type: 'button', class: 'secondaire petit' }, 'Annuler ce tirage');
        bouton.addEventListener('click', function () {
          if (!window.confirm('Annuler ce tirage ? L’annulation restera visible de tous.' +
            (t.type === 'calendrier' || t.type === 'poules' ? ' Les matchs tirés seront supprimés.' : ''))) return;
          envoyer('annulerTirage', { tirage: t.id }, bouton, msg);
        });
      }
      return h('li', null, [
        h('div', { class: 'ligne-titre' }, [
          h('strong', { class: t.annule_le ? 'annule' : null }, LIBELLES_TIRAGE[t.type] || t.type),
          h('span', { class: 'discret' }, AK.horodatage(t.cree_le)),
          t.annule_le ? h('span', { class: 'etiquette noire' }, 'Annulé le ' + AK.horodatage(t.annule_le)) : null
        ]),
        h('ul', { class: 'discret', style: 'margin:.3rem 0 0;padding-left:1.1rem' }, lignesTirage(t).map(function (l) {
          return h('li', { class: t.annule_le ? 'annule' : null }, l);
        })),
        bouton ? h('div', { class: 'actions' }, bouton) : null,
        msg
      ]);
    })));
    return h('section', null, contenu);
  }

  /* ----------------------------- Matchs ----------------------------- */

  function sectionMatchs(groupe, optsMatch) {
    var c = etat.comp, db = etat.db;
    var contenu = [h('h2', null, 'Matchs')];
    if (c.type === 'championnat') {
      [1, 2, 3, 4].forEach(function (d) {
        var duJour = groupe.filter(function (m) { return m.jour === d; }).sort(function (a, b) { return a.ordre - b.ordre; });
        if (!duJour.length) return;
        var date = L.ajouterJours(c.date_debut, d - 1);
        var joues = duJour.filter(function (m) { return m.statut === 'termine'; }).length;
        var reporte = c.jours_reportes.some(function (r) { return r.jour === d; });
        contenu.push(h('section', { class: 'journee' }, [
          h('h3', null, [
            h('span', null, L.NOMS_JOURS[d] + ' ' + AK.dateCourte(date)),
            h('span', { class: 'discret' }, [joues + '/' + duJour.length + ' joués', reporte ? ' · jour sans cours' : '', date === AK.aujourdhui() ? ' · aujourd’hui' : ''])
          ]),
          h('div', { class: 'matchs' }, duJour.map(function (m) {
            return AK.carteMatch(db, m, Object.assign({ contexte: 'Match n° ' + m.ordre }, optsMatch));
          }))
        ]));
      });
    } else {
      var liste = groupe.slice().sort(function (a, b) { return a.ordre - b.ordre; });
      var joues2 = liste.filter(function (m) { return m.statut === 'termine'; }).length;
      contenu.push(h('p', { class: 'discret' }, 'Ordre de passage sur la console · ' + joues2 + '/' + liste.length + ' joués'));
      contenu.push(h('div', { class: 'matchs' }, liste.map(function (m) {
        return AK.carteMatch(db, m, Object.assign({ contexte: 'N° ' + m.ordre + ' · Poule ' + m.etape }, optsMatch));
      })));
    }
    return h('section', null, contenu);
  }

  /* --------------------------- Historique --------------------------- */

  function formaterEtat(x) {
    var db = etat.db;
    if (!x || x.statut !== 'termine') return 'à jouer';
    if (x.forfait === 'deux') return 'double absence';
    if (x.forfait) return 'forfait de ' + AK.nom(db, x[x.forfait]);
    var s = x.s1 + '-' + x.s2;
    if (x.tab1 !== null && x.tab1 !== undefined) s += ' (tirs au but ' + x.tab1 + '-' + x.tab2 + ')';
    return s;
  }

  function decrire(e) {
    var db = etat.db, d = e.detail || {};
    var nom = function (j) { return AK.nom(db, j); };
    if (e.action === 'correction' || e.action === 'forfait' || e.action === 'effacement') {
      var av = d.avant || {}, ap = d.apres || { statut: 'a_jouer' };
      var t = nom(av.j1) + ' contre ' + nom(av.j2) + ' : ' + formaterEtat(av) + ' → ' + formaterEtat(ap);
      if (d.consequences && d.consequences.length) t += '. Conséquences : ' + d.consequences.join(' ; ');
      return t;
    }
    if (e.action === 'report') return L.NOMS_JOURS[d.jour] + ' : ' + d.matchs + ' match(s) reporté(s)';
    if (e.action === 'abandon') return nom(d.joueur) + ' : ' + d.matchsPerdus + ' match(s) restant(s) perdu(s) 3-0';
    if (e.action === 'tirage' || e.action === 'annulation_tirage') return LIBELLES_TIRAGE[d.type] || '';
    if (e.action === 'fin' && d.podium) return 'Champion : ' + nom(d.podium.premier);
    if (e.action === 'creation') return d.joueurs + ' joueurs';
    return '';
  }

  function sectionHistorique() {
    var c = etat.comp;
    var entrees = etat.db.historique.filter(function (e) { return e.comp === c.id && e.action !== 'score'; })
      .sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 80);
    var contenu = [h('h2', null, 'Historique')];
    contenu.push(h('p', { class: 'discret' }, 'Corrections, forfaits, reports, abandons et tirages. Les scores saisis normalement n’y figurent pas.'));
    if (!entrees.length) contenu.push(h('p', { class: 'vide' }, 'Rien à signaler.'));
    else contenu.push(h('ul', { class: 'liste-simple' }, entrees.map(function (e) {
      return h('li', null, [
        h('div', { class: 'ligne-titre' }, [
          h('strong', null, LIBELLES_HISTO[e.action] || e.action),
          h('span', { class: 'discret' }, AK.horodatage(e.date) + (e.par ? ' · ' + e.par : ''))
        ]),
        decrire(e) ? h('div', { class: 'discret' }, decrire(e)) : null
      ]);
    })));
    return h('section', null, contenu);
  }
})();
