/*
 * AK Cup — création d'un championnat ou d'un tournoi.
 * La saisie est conservée dans la session si l'envoi échoue (ou si la page est rechargée).
 */
(function () {
  'use strict';
  var L = window.AKLogic, h = AK.h;
  var CLE_SAISIE = 'akcup_saisie_creer';

  AK.demarrer(function (db) {
    var codeAdmin = AK.codes.admin();
    var form, lignes, champType, champNom, champDate, caseClasse, caseMemo, compteur, infoDuree, msg, bouton, piege;
    var dateModifiee = false;

    function typeChoisi() {
      var r = AK.$('input[name="type"]:checked', form);
      return r ? r.value : 'championnat';
    }

    function dateParDefaut(type) {
      var auj = AK.aujourdhui(), j = L.jourSemaine(auj);
      if (type === 'championnat') return j === 1 ? auj : L.ajouterJours(L.lundiDe(auj), 7);
      var vendredi = L.ajouterJours(L.lundiDe(auj), 4);
      return vendredi >= auj ? vendredi : L.ajouterJours(vendredi, 7);
    }

    function ligneJoueur(pseudo, classe) {
      var n = lignes.children.length + 1;
      var champP = h('input', { type: 'text', class: 'pseudo', list: 'liste-profils', maxlength: 20, autocomplete: 'off', 'aria-label': 'Pseudo du joueur ' + n, placeholder: 'Pseudo', value: pseudo || '' });
      var champC = h('input', { type: 'text', class: 'classe', maxlength: 20, autocomplete: 'off', 'aria-label': 'Classe du joueur ' + n, placeholder: 'Classe', value: classe || '' });
      var retirer = h('button', { type: 'button', class: 'secondaire', 'aria-label': 'Retirer ce joueur' }, 'Retirer');
      var ligne = h('div', { class: 'ligne-joueur' }, [champP, champC, retirer]);
      retirer.addEventListener('click', function () { ligne.remove(); majCompteur(); sauver(); });
      champP.addEventListener('input', function () {
        var existant = trouverProfil(champP.value);
        champC.disabled = !!existant;
        champC.placeholder = existant ? (existant.classe || 'Profil existant') : 'Classe';
        if (existant) champC.value = '';
        majCompteur();
      });
      return ligne;
    }

    function trouverProfil(pseudo) {
      var n = L.normaliserPseudo(pseudo);
      if (!n) return null;
      return db.joueurs.filter(function (j) { return L.normaliserPseudo(j.pseudo) === n; })[0] || null;
    }

    function saisie() {
      return {
        type: typeChoisi(),
        nom: champNom.value,
        date: champDate.value,
        dateModifiee: dateModifiee,
        classe: caseClasse ? caseClasse.checked : false,
        joueurs: AK.$$('.ligne-joueur', lignes).map(function (l) {
          return { pseudo: AK.$('.pseudo', l).value, classe: AK.$('.classe', l).value };
        })
      };
    }
    function sauver() { try { sessionStorage.setItem(CLE_SAISIE, JSON.stringify(saisie())); } catch (e) { /* rien */ } }
    function effacerSauvegarde() { try { sessionStorage.removeItem(CLE_SAISIE); } catch (e) { /* rien */ } }

    function joueursRemplis() {
      return AK.$$('.ligne-joueur', lignes).map(function (l) {
        return { pseudo: AK.$('.pseudo', l).value.trim(), classe: AK.$('.classe', l).value.trim() };
      }).filter(function (j) { return j.pseudo; });
    }

    function majCompteur() {
      var type = typeChoisi(), R = L.REGLES[type], n = joueursRemplis().length;
      compteur.textContent = n + ' joueur' + (n > 1 ? 's' : '') + ' (de ' + R.min + ' à ' + R.max + ')';
      compteur.classList.toggle('hors', n < R.min || n > R.max);
      if (type === 'tournoi') {
        var nn = Math.max(n, R.min);
        infoDuree.textContent = 'Durée estimée pour ' + nn + ' joueurs : ' + L.formaterDuree(L.dureeTournoiMinutes(nn)) +
          ' (' + L.nbMatchsTournoi(nn) + ' matchs de 5 min sur une console).' +
          (n > R.conseille ? ' Au-delà de 12 joueurs, prévois une deuxième console.' : '');
      } else {
        infoDuree.textContent = 'Chacun affronte tous les autres du lundi au jeudi (2 matchs maximum par jour), puis demi-finales, 3e place et finale le vendredi. Matchs de 3 minutes.';
      }
    }

    function majType() {
      var type = typeChoisi();
      AK.$('#label-date').textContent = type === 'championnat' ? 'Lundi de la semaine du championnat' : 'Date du tournoi';
      AK.$('#aide-date').textContent = type === 'championnat' ? 'Le championnat doit commencer un lundi.' : 'Par exemple un vendredi soir.';
      if (!dateModifiee) champDate.value = dateParDefaut(type);
      if (caseClasse) {
        caseClasse.disabled = type !== 'championnat';
        if (type !== 'championnat') caseClasse.checked = false;
      }
      var R = L.REGLES[type];
      while (lignes.children.length < R.min) lignes.appendChild(ligneJoueur());
      majCompteur();
    }

    /* ------------------------------ Formulaire ------------------------------ */

    champNom = h('input', { type: 'text', id: 'nom', maxlength: 60, required: true, autocomplete: 'off', placeholder: 'Ex. : Championnat de la semaine' });
    champDate = h('input', { type: 'date', id: 'date', required: true });
    champDate.addEventListener('input', function () { dateModifiee = true; });
    lignes = h('div', { id: 'lignes-joueurs' });
    compteur = h('p', { class: 'compteur', 'aria-live': 'polite' });
    infoDuree = h('p', { class: 'aide' });
    msg = h('div', { 'aria-live': 'polite' });
    bouton = h('button', { type: 'submit' }, 'Créer la compétition');
    piege = h('input', { type: 'text', name: 'site_web', class: 'piege', tabindex: '-1', autocomplete: 'off', 'aria-hidden': 'true' });
    caseMemo = h('input', { type: 'checkbox', id: 'memo' });
    if (codeAdmin) caseClasse = h('input', { type: 'checkbox', id: 'classe' });

    var datalist = h('datalist', { id: 'liste-profils' }, db.joueurs.slice().sort(function (a, b) {
      return a.pseudo.localeCompare(b.pseudo, 'fr');
    }).map(function (j) { return h('option', { value: j.pseudo }); }));

    var ajouter = h('button', { type: 'button', class: 'secondaire' }, 'Ajouter un joueur');
    ajouter.addEventListener('click', function () {
      if (lignes.children.length >= L.REGLES[typeChoisi()].max) {
        AK.remplir(msg, AK.bandeau('erreur', null, 'Maximum ' + L.REGLES[typeChoisi()].max + ' joueurs.'));
        return;
      }
      var l = ligneJoueur();
      lignes.appendChild(l);
      AK.$('.pseudo', l).focus();
      majCompteur();
    });

    form = h('form', { id: 'form-creer', novalidate: true }, [
      h('fieldset', null, [
        h('legend', null, 'Type'),
        h('div', { class: 'choix' }, [
          h('label', null, [h('input', { type: 'radio', name: 'type', value: 'championnat', checked: true }), 'Championnat']),
          h('label', null, [h('input', { type: 'radio', name: 'type', value: 'tournoi' }), 'Tournoi'])
        ])
      ]),
      h('label', { for: 'nom' }, 'Nom'),
      champNom,
      h('label', { for: 'date', id: 'label-date' }, 'Date'),
      champDate,
      h('p', { class: 'aide', id: 'aide-date' }),
      caseClasse ? h('label', { class: 'case', for: 'classe' }, [caseClasse, 'Championnat de la classe (mis en avant sur l’accueil, officiel)']) : null,
      h('fieldset', null, [
        h('legend', null, 'Joueurs'),
        h('p', { class: 'aide' }, 'Écris le pseudo : un profil existant est proposé automatiquement. Pour un nouveau joueur, indique aussi sa classe (facultatif).'),
        lignes,
        h('div', { class: 'actions' }, ajouter),
        compteur,
        infoDuree
      ]),
      datalist,
      piege,
      h('label', { class: 'case', for: 'memo' }, [caseMemo, 'Se souvenir du code organisateur sur cet appareil']),
      msg,
      h('div', { class: 'actions' }, bouton)
    ]);

    AK.$$('input[name="type"]', form).forEach(function (r) { r.addEventListener('change', majType); });
    form.addEventListener('input', sauver);
    form.addEventListener('change', sauver);

    // Valeurs initiales : saisie conservée, sinon paramètres de l'adresse.
    var restaure = null;
    try { restaure = JSON.parse(sessionStorage.getItem(CLE_SAISIE) || 'null'); } catch (e) { restaure = null; }
    var typeInitial = (restaure && restaure.type) || (AK.param('type') === 'tournoi' ? 'tournoi' : 'championnat');
    AK.$('input[name="type"][value="' + typeInitial + '"]', form).checked = true;
    if (restaure) {
      champNom.value = restaure.nom || '';
      if (restaure.date) { champDate.value = restaure.date; dateModifiee = !!restaure.dateModifiee; }
      (restaure.joueurs || []).forEach(function (j) { lignes.appendChild(ligneJoueur(j.pseudo, j.classe)); });
      if (caseClasse) caseClasse.checked = !!restaure.classe;
    } else if (caseClasse && AK.param('classe') === '1') {
      caseClasse.checked = true;
      champNom.value = 'Championnat de la classe';
    }

    var zoneResultat = h('div', { id: 'resultat' });
    AK.remplir(AK.$('#contenu'), [
      h('h1', null, 'Créer une compétition'),
      h('p', { class: 'chapeau' }, 'Tu recevras un code organisateur : garde-le, il sert à faire les tirages et à saisir les résultats. Les compétitions créées par les élèves sont visibles de tous ; l’administrateur les valide pour qu’elles comptent dans les statistiques officielles.'),
      restaure ? AK.bandeau('info', 'Saisie retrouvée', 'Ta saisie précédente a été conservée.', h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'secondaire petit', onclick: function () { effacerSauvegarde(); window.location.reload(); } }, 'Repartir de zéro'))) : null,
      zoneResultat,
      form
    ]);
    majType();
    if (AK.$('.ligne-joueur .pseudo', lignes)) AK.$$('.ligne-joueur .pseudo', lignes).forEach(function (c) { c.dispatchEvent(new Event('input')); });

    /* ------------------------------ Envoi ------------------------------ */

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      sauver();
      var type = typeChoisi(), R = L.REGLES[type];
      var erreurs = [];
      var nom = L.nettoyerTexte(champNom.value, 60);
      if (nom.length < 3) erreurs.push('Le nom doit contenir au moins 3 caractères.');
      if (!L.dateValide(champDate.value)) erreurs.push('Choisis une date.');
      else if (type === 'championnat' && L.jourSemaine(champDate.value) !== 1) erreurs.push('Un championnat commence un lundi.');
      var remplis = joueursRemplis();
      if (remplis.length < R.min || remplis.length > R.max) erreurs.push('Il faut entre ' + R.min + ' et ' + R.max + ' joueurs (' + remplis.length + ' saisi(s)).');
      var vus = {};
      var joueurs = remplis.map(function (j) {
        var norm = L.normaliserPseudo(j.pseudo);
        if (vus[norm]) erreurs.push('« ' + j.pseudo + ' » est inscrit deux fois.');
        vus[norm] = true;
        var existant = trouverProfil(j.pseudo);
        if (existant) return { id: existant.id };
        if (!L.pseudoValide(L.nettoyerTexte(j.pseudo, 20))) erreurs.push('Pseudo invalide : « ' + j.pseudo + ' » (2 à 20 caractères : lettres, chiffres, espace, point, tirets).');
        return { pseudo: j.pseudo, classe: j.classe };
      });
      if (erreurs.length) { AK.remplir(msg, AK.bandeau('erreur', 'À corriger', erreurs.join('\n'))); return; }

      var params = { type: type, nom: nom, date: champDate.value, joueurs: joueurs, site_web: piege.value };
      if (caseClasse && caseClasse.checked) { params.classe = true; params.code = codeAdmin; }
      else if (codeAdmin) params.code = codeAdmin;

      AK.action(bouton, function () {
        return AK.api.envoyer('creerCompetition', params).then(function (r) {
          effacerSauvegarde();
          AK.codes.ecrire(r.comp.id, r.code, caseMemo.checked);
          afficherSucces(r);
        }).catch(function (e) {
          AK.afficherErreur(msg, e, 'La compétition n’a pas été créée');
          var note = h('p', { class: 'aide' }, 'Ta saisie est conservée : corrige si besoin puis réessaie.');
          msg.appendChild(note);
        });
      }, 'Création…');
    });

    function afficherSucces(r) {
      form.remove();
      var copier = h('button', { type: 'button', class: 'secondaire' }, 'Copier le code');
      copier.addEventListener('click', function () {
        var fait = function () { copier.textContent = 'Code copié'; };
        if (navigator.clipboard) navigator.clipboard.writeText(r.code).then(fait, function () { window.prompt('Copie ce code :', r.code); });
        else window.prompt('Copie ce code :', r.code);
      });
      AK.remplir(zoneResultat, [
        AK.bandeau('succes', 'Compétition créée', r.comp.nom + (r.nouveauxJoueurs.length ? ' · ' + r.nouveauxJoueurs.length + ' nouveau(x) profil(s) créé(s)' : '')),
        h('h2', null, 'Ton code organisateur'),
        h('div', { class: 'code-affiche', id: 'code-organisateur' }, r.code),
        h('p', null, [h('strong', null, 'Note-le maintenant : il ne sera plus jamais affiché. '), 'Le serveur n’en garde qu’une empreinte illisible (hachée) : en cas de perte, seul l’administrateur peut en générer un nouveau.']),
        h('div', { class: 'actions' }, [
          copier,
          h('a', { class: 'btn', href: 'competition.html?id=' + encodeURIComponent(r.comp.id) }, 'Aller à la compétition et faire le tirage')
        ])
      ]);
      zoneResultat.scrollIntoView({ block: 'start' });
    }
  });
})();
