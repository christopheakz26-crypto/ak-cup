/*
 * AK Cup — administration : validation et suppression des compétitions,
 * championnat de la classe, profils, nouveaux codes, sauvegarde.
 * Le code admin est vérifié par le serveur ; il est gardé seulement pour la session du navigateur.
 */
(function () {
  'use strict';
  var L = window.AKLogic, h = AK.h;
  var etat = { db: null, filtreProfils: '' };

  AK.demarrer(function (db) {
    etat.db = db;
    if (AK.codes.admin()) rendre(); else connexion();
  });

  function code() { return AK.codes.admin(); }

  function recharger() {
    return AK.charger().then(function (db) { etat.db = db; rendre(); });
  }

  /** Action admin : envoie, recharge, affiche le message dans zoneMsg. */
  function envoyer(action, params, bouton, zoneMsg, succes) {
    return AK.action(bouton, function () {
      return AK.api.envoyer(action, Object.assign({ code: code() }, params)).then(function (data) {
        return recharger().then(function () { if (succes) succes(data); });
      }).catch(function (e) {
        if (e.code === 'CODE_INVALIDE' || e.code === 'BLOQUE') {
          AK.codes.ecrireAdmin('');
          connexion(e);
          return;
        }
        AK.afficherErreur((zoneMsg && zoneMsg.isConnected) ? zoneMsg : AK.$('#admin-msg'), e);
      });
    });
  }

  function connexion(erreur) {
    var champ = h('input', { type: 'password', id: 'code-admin', autocomplete: 'current-password', required: true });
    var msg = h('div');
    if (erreur) AK.remplir(msg, AK.bandeau('erreur', 'Session terminée', erreur.message));
    var bouton = h('button', { type: 'submit' }, 'Se connecter');
    var form = h('form', { novalidate: true }, [
      h('label', { for: 'code-admin' }, 'Code administrateur'),
      champ,
      AK.modeDemo ? h('p', { class: 'aide' }, AK.demo.codeAdminDefini()
        ? 'Mode démonstration : saisis le code administrateur de démonstration que tu as choisi.'
        : 'Mode démonstration : le premier code saisi (8 caractères minimum) devient le code administrateur de démonstration.')
        : h('p', { class: 'aide' }, 'Le code est défini dans les propriétés du script Apps Script (ADMIN_CODE). Il n’est conservé que pendant la session de ce navigateur.'),
      msg,
      h('div', { class: 'actions' }, bouton)
    ]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var c = champ.value;
      if (!c) return;
      AK.action(bouton, function () {
        return AK.api.envoyer('verifierCode', { code: c }).then(function (r) {
          if (r.role !== 'admin') throw new Error('Ce code n’est pas le code administrateur.');
          AK.codes.ecrireAdmin(c);
          rendre();
        }).catch(function (e) { AK.afficherErreur(msg, e, 'Connexion refusée'); });
      }, 'Vérification…');
    });
    AK.remplir(AK.$('#contenu'), [h('h1', null, 'Administration'), form]);
    champ.focus();
  }

  function rendre() {
    var db = etat.db;
    var attente = AK.trierComps(db.competitions.filter(function (c) { return c.statut !== 'validee'; }));
    var toutes = AK.trierComps(db.competitions);
    var deconnexion = h('button', { type: 'button', class: 'secondaire' }, 'Se déconnecter');
    deconnexion.addEventListener('click', function () { AK.codes.ecrireAdmin(''); connexion(); });

    var blocs = [
      h('h1', null, 'Administration'),
      h('div', { class: 'actions' }, [
        h('a', { class: 'btn', href: 'creer.html?type=championnat&classe=1' }, 'Créer le championnat de la classe'),
        deconnexion
      ]),
      h('div', { id: 'admin-msg', 'aria-live': 'polite' })
    ];

    /* --- À valider --- */
    blocs.push(h('h2', null, 'À valider (' + attente.length + ')'));
    if (!attente.length) blocs.push(h('p', { class: 'vide' }, 'Rien à valider.'));
    else blocs.push(h('ul', { class: 'liste-simple' }, attente.map(function (c) { return ligneComp(c, true); })));

    /* --- Toutes les compétitions --- */
    blocs.push(h('h2', null, 'Toutes les compétitions (' + toutes.length + ')'));
    blocs.push(h('p', { class: 'discret' }, 'En mode administrateur, tu peux aussi agir sur chaque compétition comme son organisateur (tirages, scores, corrections) depuis sa page.'));
    if (!toutes.length) blocs.push(h('p', { class: 'vide' }, 'Aucune compétition.'));
    else blocs.push(h('ul', { class: 'liste-simple' }, toutes.map(function (c) { return ligneComp(c, false); })));

    /* --- Profils --- */
    blocs.push(h('h2', null, 'Profils (' + db.joueurs.length + ')'));
    blocs.push(sectionProfils());

    /* --- Sauvegarde --- */
    blocs.push(h('h2', null, 'Sauvegarde'));
    var msgSauv = h('div');
    var bSauv = h('button', { type: 'button' }, 'Sauvegarder maintenant dans Google Drive');
    bSauv.addEventListener('click', function () {
      envoyer('sauvegarder', {}, bSauv, msgSauv, function (r) {
        AK.remplir(AK.$('#msg-sauvegarde'), AK.bandeau('succes', 'Sauvegarde', r.nom + (r.dossier ? ' (dossier « ' + r.dossier + ' »)' : '')));
      });
    });
    var bTel = h('button', { type: 'button', class: 'secondaire' }, 'Télécharger les données (JSON)');
    bTel.addEventListener('click', function () {
      var copie = {};
      L.TABLES.forEach(function (t) { copie[t] = db[t]; });
      AK.telecharger('ak-cup-donnees-' + AK.aujourdhui() + '.json', JSON.stringify(copie, null, 2));
    });
    var actionsSauv = [bSauv, bTel];
    if (AK.modeDemo) {
      var bRaz = h('button', { type: 'button', class: 'secondaire' }, 'Réinitialiser la démonstration');
      bRaz.addEventListener('click', function () {
        if (!window.confirm('Effacer toutes les données de démonstration de ce navigateur et recréer les exemples ?')) return;
        AK.demo.reinitialiser();
        AK.codes.ecrireAdmin('');
        window.location.reload();
      });
      actionsSauv.push(bRaz);
    }
    blocs.push(h('p', null, 'Une copie complète du classeur est faite automatiquement chaque dimanche soir dans le dossier Google Drive « AK Cup - sauvegardes » (les 12 dernières sont gardées).'));
    blocs.push(h('div', { class: 'actions' }, actionsSauv));
    blocs.push(h('div', { id: 'msg-sauvegarde' }, msgSauv));

    AK.remplir(AK.$('#contenu'), blocs);
  }

  function ligneComp(c, compacte) {
    var db = etat.db, msg = h('div'), boutons = [];
    function bouton(texte, fn, secondaire) {
      var b = h('button', { type: 'button', class: 'petit' + (secondaire ? ' secondaire' : '') }, texte);
      b.addEventListener('click', function () { fn(b); });
      boutons.push(b);
    }
    if (c.statut !== 'validee') bouton('Valider', function (b) { envoyer('valider', { comp: c.id, valide: true }, b, msg); });
    else if (!c.classe) bouton('Retirer la validation', function (b) { envoyer('valider', { comp: c.id, valide: false }, b, msg); }, true);
    if (!compacte && c.type === 'championnat') {
      bouton(c.classe ? 'Ne plus mettre en avant (classe)' : 'Marquer championnat de la classe', function (b) {
        envoyer('modifierCompetition', { comp: c.id, classe: !c.classe }, b, msg);
      }, true);
    }
    if (!compacte) {
      bouton('Nouveau code organisateur', function (b) {
        if (!window.confirm('Générer un nouveau code pour « ' + c.nom + ' » ? L’ancien ne fonctionnera plus.')) return;
        envoyer('reinitialiserCode', { comp: c.id }, b, msg, function (r) {
          var zone = AK.$('#admin-msg');
          AK.remplir(zone, AK.bandeau('succes', 'Nouveau code pour « ' + c.nom + ' »', null, [
            h('div', { class: 'code-affiche' }, r.code),
            h('p', { style: 'margin:.3rem 0 0' }, 'Transmets-le à l’organisateur : il ne sera plus affiché.')
          ]));
          zone.scrollIntoView({ block: 'nearest' });
        });
      }, true);
    }
    bouton('Supprimer', function (b) {
      var nbMatchs = AK.matchsDe(db, c.id).length;
      if (!window.confirm('Supprimer définitivement « ' + c.nom + ' » et ses ' + nbMatchs + ' matchs ? (La sauvegarde hebdomadaire permet de récupérer en cas d’erreur.)')) return;
      envoyer('supprimer', { comp: c.id }, b, msg);
    }, true);
    return h('li', null, [
      h('div', { class: 'ligne-titre' }, [AK.lienComp(c), AK.etiquettesComp(c)]),
      h('div', { class: 'discret' }, AK.typeLibelle(c) + ' · ' + AK.periode(c) + ' · ' + c.joueurs.length + ' joueurs · créé le ' + AK.horodatage(c.cree_le)),
      h('div', { class: 'actions' }, boutons),
      msg
    ]);
  }

  function formulaireProfil(j, fermer) {
    var db = etat.db;
    var idb = 'p-' + (j ? j.id : 'nouveau');
    function champ(nom, libelle, type, valeur, aide, max) {
      var input = h('input', { type: type, id: idb + '-' + nom, name: nom, maxlength: max, value: valeur || '', autocomplete: 'off' });
      return { input: input, el: h('div', null, [h('label', { for: input.id }, libelle), input, aide ? h('p', { class: 'aide' }, aide) : null]) };
    }
    var pseudo = champ('pseudo', 'Pseudo', 'text', j && j.pseudo, 'Unique, 2 à 20 caractères.', 20);
    var classe = champ('classe', 'Classe', 'text', j && j.classe, null, 20);
    var photo = champ('photo', 'Photo (lien https)', 'url', j && j.photo, 'Lien direct vers une image, commençant par https://', 300);
    var equipe = champ('equipe', 'Équipe favorite', 'text', j && j.equipe, null, 40);
    var msg = h('div');
    var envoi = h('button', { type: 'submit' }, j ? 'Enregistrer' : 'Créer le profil');
    var form = h('form', { class: 'carte', novalidate: true }, [
      h('div', { class: 'grille deux' }, [pseudo.el, classe.el, photo.el, equipe.el]),
      msg,
      h('div', { class: 'actions' }, [envoi, fermer ? h('button', { type: 'button', class: 'secondaire', onclick: fermer }, 'Fermer') : null])
    ]);
    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var p = { pseudo: pseudo.input.value, classe: classe.input.value, photo: photo.input.value.trim(), equipe: equipe.input.value };
      if (!L.pseudoValide(L.nettoyerTexte(p.pseudo, 20))) { AK.remplir(msg, AK.bandeau('erreur', null, 'Pseudo invalide (2 à 20 caractères : lettres, chiffres, espace, point, tirets).')); return; }
      if (!L.urlPhotoValide(p.photo)) { AK.remplir(msg, AK.bandeau('erreur', null, 'Le lien de la photo doit commencer par https://')); return; }
      if (j) p.joueur = j.id;
      envoyer(j ? 'modifierProfil' : 'creerProfil', p, envoi, msg, function () {
        AK.remplir(AK.$('#admin-msg'), AK.bandeau('succes', null, 'Profil ' + (j ? 'enregistré' : 'créé') + ' : ' + L.nettoyerTexte(p.pseudo, 20)));
      });
    });
    return form;
  }

  function sectionProfils() {
    var db = etat.db;
    var recherche = h('input', { type: 'search', id: 'admin-recherche', placeholder: 'Rechercher un pseudo', autocomplete: 'off', value: etat.filtreProfils });
    var liste = h('ul', { class: 'liste-simple' });
    var zoneNouveau = h('div');
    var bNouveau = h('button', { type: 'button', class: 'secondaire' }, 'Créer un profil');
    bNouveau.addEventListener('click', function () {
      AK.remplir(zoneNouveau, formulaireProfil(null, function () { AK.vider(zoneNouveau); }));
    });
    var engages = {};
    db.competitions.forEach(function (c) { c.joueurs.forEach(function (j) { engages[j] = true; }); });

    function dessiner() {
      var q = L.sansAccents(recherche.value.trim());
      etat.filtreProfils = recherche.value;
      var js = db.joueurs.filter(function (j) { return !q || L.sansAccents(j.pseudo + ' ' + j.classe).indexOf(q) >= 0; })
        .sort(function (a, b) { return a.pseudo.localeCompare(b.pseudo, 'fr'); });
      AK.remplir(liste, js.length ? js.map(function (j) {
        var zone = h('div'), msg = h('div');
        var bMod = h('button', { type: 'button', class: 'petit secondaire' }, 'Modifier');
        bMod.addEventListener('click', function () { AK.remplir(zone, formulaireProfil(j, function () { AK.vider(zone); })); });
        var actions = [bMod];
        if (!engages[j.id]) {
          var bSup = h('button', { type: 'button', class: 'petit secondaire' }, 'Supprimer');
          bSup.addEventListener('click', function () {
            if (!window.confirm('Supprimer le profil « ' + j.pseudo + ' » ?')) return;
            envoyer('supprimerProfil', { joueur: j.id }, bSup, msg);
          });
          actions.push(bSup);
        }
        return h('li', null, [
          h('div', { class: 'ligne-titre' }, [h('span', { class: 'joueur-cellule' }, [AK.avatar(j, true), AK.lienJoueur(db, j.id)]),
            h('span', { class: 'discret' }, [j.classe, j.equipe].filter(Boolean).join(' · '))]),
          h('div', { class: 'actions' }, actions),
          msg, zone
        ]);
      }) : h('li', null, 'Aucun profil.'));
    }
    recherche.addEventListener('input', dessiner);
    dessiner();
    return h('div', null, [
      h('div', { class: 'actions' }, bNouveau),
      zoneNouveau,
      h('div', { class: 'recherche' }, [h('label', { for: 'admin-recherche' }, 'Rechercher'), recherche]),
      liste
    ]);
  }
})();
