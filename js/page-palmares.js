/* AK Cup — palmarès : champions semaine par semaine, autres compétitions, records officiels. */
(function () {
  'use strict';
  var L = window.AKLogic, h = AK.h;

  function tablePodiums(db, comps, avecNom) {
    return h('div', { class: 'tableau-cadre' }, h('table', null, [
      h('thead', null, h('tr', null, [
        h('th', null, avecNom ? 'Compétition' : 'Semaine'),
        h('th', null, 'Champion'),
        h('th', null, '2e'),
        h('th', { class: 'colonne-optionnelle' }, '3e')
      ])),
      h('tbody', null, comps.map(function (c) {
        return h('tr', null, [
          h('td', null, avecNom ? [AK.lienComp(c), h('div', { class: 'discret' }, AK.typeLibelle(c) + ' · ' + AK.semaine(c))] : AK.lienComp(c, AK.semaine(c))),
          h('td', { class: 'champion-cellule' }, AK.lienJoueur(db, c.podium.premier)),
          h('td', null, AK.lienJoueur(db, c.podium.deuxieme)),
          h('td', { class: 'colonne-optionnelle' }, AK.lienJoueur(db, c.podium.troisieme))
        ]);
      }))
    ]));
  }

  function tableJoueurs(db, lignes, colonnes) {
    return h('div', { class: 'tableau-cadre' }, h('table', null, [
      h('thead', null, h('tr', null, [h('th', null, '#'), h('th', null, 'Joueur')].concat(colonnes.map(function (c) {
        return h('th', { class: 'n' }, c[0]);
      })))),
      h('tbody', null, lignes.map(function (r, i) {
        return h('tr', { class: i === 0 ? 'qualifie' : null }, [h('td', { class: 'rang' }, i + 1), h('td', null, AK.lienJoueur(db, r.joueur))].concat(colonnes.map(function (c) {
          return h('td', { class: 'n' }, c[1](r));
        })));
      }))
    ]));
  }

  function decrireMatch(db, m) {
    var c = db.parComp[m.comp];
    return [AK.lienJoueur(db, m.j1), ' ' + m.s1 + ' - ' + m.s2 + ' ', AK.lienJoueur(db, m.j2),
      h('div', { class: 'discret' }, (c ? c.nom + ' · ' : '') + AK.dateCourte(m.date))];
  }

  AK.demarrer(function (db) {
    var termines = L.palmares(db);
    var classe = termines.filter(function (c) { return c.classe; });
    var officielles = termines.filter(function (c) { return !c.classe && L.estOfficielle(c); });
    var autres = termines.filter(function (c) { return !L.estOfficielle(c); });
    var rec = L.records(db);
    var blocs = [
      h('h1', null, 'Palmarès'),
      h('p', { class: 'chapeau' }, 'Champions et podiums conservés chaque semaine. Les records officiels comptent le championnat de la classe et les compétitions validées par l’administrateur ; les forfaits n’y entrent pas.')
    ];

    blocs.push(h('h2', null, 'Championnat de ' + ((window.AKCUP_CONFIG || {}).NOM_CLASSE || 'la classe')));
    blocs.push(classe.length ? tablePodiums(db, classe, false) : h('p', { class: 'vide' }, 'Aucun championnat de la classe terminé pour le moment.'));

    blocs.push(h('h2', null, 'Autres compétitions officielles'));
    blocs.push(officielles.length ? tablePodiums(db, officielles, true) : h('p', { class: 'vide' }, 'Aucune pour le moment.'));

    blocs.push(h('h2', null, 'Records officiels'));
    if (!rec.titres.length && !rec.buteurs.length) {
      blocs.push(h('p', { class: 'vide' }, 'Les records apparaîtront après les premiers matchs officiels.'));
    } else {
      var grille = h('div', { class: 'grille deux' });
      if (rec.titres.length) grille.appendChild(h('div', null, [h('h3', null, 'Titres'), tableJoueurs(db, rec.titres, [['Titres', function (r) { return r.titres; }], ['Podiums', function (r) { return r.podiums; }]])]));
      if (rec.buteurs.length) grille.appendChild(h('div', null, [h('h3', null, 'Buteurs'), tableJoueurs(db, rec.buteurs.slice(0, 5), [['Buts', function (r) { return r.BP; }], ['Matchs', function (r) { return r.J; }]])]));
      if (rec.victoires.length) grille.appendChild(h('div', null, [h('h3', null, 'Victoires'), tableJoueurs(db, rec.victoires.slice(0, 5), [['V', function (r) { return r.V; }], ['Matchs', function (r) { return r.J; }]])]));
      var exploits = [];
      if (rec.largeVictoire) exploits.push(h('div', { class: 'carte' }, [h('h3', null, 'Plus large victoire'), h('p', { style: 'margin:0' }, decrireMatch(db, rec.largeVictoire.match))]));
      if (rec.plusDeButs) exploits.push(h('div', { class: 'carte', style: 'margin-top:.75rem' }, [h('h3', null, 'Match le plus prolifique'), h('p', { style: 'margin:0' }, decrireMatch(db, rec.plusDeButs.match))]));
      if (exploits.length) grille.appendChild(h('div', null, exploits));
      blocs.push(grille);
    }

    if (autres.length) {
      blocs.push(h('h2', null, 'Compétitions non officielles'));
      blocs.push(h('p', { class: 'discret' }, 'Terminées mais pas (encore) validées par l’administrateur.'));
      blocs.push(tablePodiums(db, autres, true));
    }
    AK.remplir(AK.$('#contenu'), blocs);
  });
})();
