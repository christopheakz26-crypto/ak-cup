/* AK Cup — page d'accueil : championnat de la classe, matchs du jour, derniers champions. */
(function () {
  'use strict';
  var L = window.AKLogic, h = AK.h;

  function contexteMatch(m) {
    if (L.estElim(m)) return L.NOMS_ETAPES[m.etape] + (m.etape === 'DF' ? ' ' + m.num : '');
    if (m.etape === 'A' || m.etape === 'B') return 'Poule ' + m.etape + ' · passage n° ' + m.ordre;
    return 'Match n° ' + m.ordre;
  }

  AK.demarrer(function (db) {
    var zone = AK.$('#contenu');
    var auj = AK.aujourdhui();
    var c = AK.championnatClasse(db);
    var blocs = [];

    blocs.push(h('h1', null, 'AK Cup'));
    blocs.push(h('p', { class: 'chapeau' }, 'Championnats et tournois de jeux vidéo de l’école (FC27 en tête). Le championnat de la classe d’abord.'));

    /* --- À la une : championnat de la classe --- */
    if (c) {
      var ms = AK.matchsDe(db, c.id);
      var groupe = ms.filter(function (m) { return !L.estElim(m); });
      var contenuUne = [
        h('span', { class: 'etiquette forte' }, AK.typeLibelle(c)),
        h('h2', { id: 'titre-une' }, c.nom),
        h('p', { class: 'meta' }, AK.semaine(c) + ' · ' + (L.NOMS_PHASES[c.phase] || '') + ' · matchs de 3 minutes')
      ];
      if (c.podium) contenuUne.push(AK.blocChampion(db, c));
      if (c.phase === 'inscription') {
        contenuUne.push(h('p', null, 'Le tirage du calendrier n’a pas encore eu lieu.'));
      } else {
        contenuUne.push(h('h3', null, 'Classement'));
        contenuUne.push(AK.tableClassement(db, L.classement(c.joueurs, groupe, c.lots), { qualifies: 4, comp: c }));
      }
      contenuUne.push(h('div', { class: 'actions' }, h('a', { class: 'btn', href: 'competition.html?id=' + encodeURIComponent(c.id) }, 'Voir le championnat')));
      blocs.push(h('section', { class: 'une', 'aria-labelledby': 'titre-une' }, contenuUne));
    } else {
      blocs.push(h('div', { class: 'vide' }, 'Aucun championnat de la classe pour le moment. L’administrateur le crée depuis la page Administration.'));
    }

    /* --- Matchs du jour --- */
    blocs.push(h('h2', null, 'Matchs du jour'));
    blocs.push(h('p', { class: 'discret' }, AK.dateLongue(auj)));
    var duJour = db.matchs.filter(function (m) { return m.date === auj && db.parComp[m.comp] && m.j1 && m.j2; });
    var aRattraper = db.matchs.filter(function (m) {
      var comp = db.parComp[m.comp];
      return comp && m.reporte && m.statut === 'a_jouer' && m.date !== auj && comp.phase === 'en_cours';
    });
    var parComp = {};
    duJour.concat(aRattraper).forEach(function (m) { (parComp[m.comp] = parComp[m.comp] || []).push(m); });
    var comps = AK.trierComps(Object.keys(parComp).map(function (id) { return db.parComp[id]; }));
    if (!comps.length) {
      blocs.push(h('p', { class: 'vide' }, 'Aucun match prévu aujourd’hui.'));
    }
    comps.forEach(function (comp) {
      var liste = parComp[comp.id].sort(function (a, b) {
        return (a.date === auj ? 0 : 1) - (b.date === auj ? 0 : 1) || (a.ordre - b.ordre);
      });
      blocs.push(h('h3', null, [AK.lienComp(comp), ' ', comp.classe ? h('span', { class: 'etiquette forte' }, 'Classe') : null]));
      blocs.push(h('div', { class: 'matchs' }, liste.map(function (m) {
        var ctx = contexteMatch(m) + (m.date !== auj ? ' · reporté du ' + AK.dateCourte(m.date) : '');
        return AK.carteMatch(db, m, { contexte: ctx });
      })));
    });

    /* --- Derniers champions --- */
    var palmares = L.palmares(db).slice(0, 4);
    if (palmares.length) {
      blocs.push(h('h2', null, 'Derniers champions'));
      blocs.push(h('div', { class: 'tableau-cadre' }, h('table', null, [
        h('thead', null, h('tr', null, [h('th', null, 'Compétition'), h('th', null, 'Champion'), h('th', { class: 'colonne-optionnelle' }, 'Finaliste')])),
        h('tbody', null, palmares.map(function (p) {
          return h('tr', null, [
            h('td', null, [AK.lienComp(p), h('div', { class: 'discret' }, AK.semaine(p))]),
            h('td', { class: 'champion-cellule' }, AK.lienJoueur(db, p.podium.premier)),
            h('td', { class: 'colonne-optionnelle' }, AK.lienJoueur(db, p.podium.deuxieme))
          ]);
        }))
      ])));
      blocs.push(h('p', null, h('a', { href: 'palmares.html' }, 'Tout le palmarès')));
    }

    blocs.push(h('h2', null, 'Organiser'));
    blocs.push(h('p', null, 'Chacun peut créer un championnat (6 à 9 joueurs, du lundi au jeudi, finales le vendredi) ou un tournoi (8 à 16 joueurs, deux poules puis élimination directe). Tu recevras un code organisateur pour saisir les résultats.'));
    blocs.push(h('div', { class: 'actions' }, [
      h('a', { class: 'btn', href: 'creer.html?type=championnat' }, 'Créer un championnat'),
      h('a', { class: 'btn secondaire', href: 'creer.html?type=tournoi' }, 'Créer un tournoi')
    ]));

    AK.remplir(zone, blocs);
  });
})();
