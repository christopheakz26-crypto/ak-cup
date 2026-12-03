/* AK Cup — listes des championnats (championnats.html) et des tournois (tournois.html). */
(function () {
  'use strict';
  var h = AK.h;
  var type = document.body.getAttribute('data-type');
  var pluriel = type === 'championnat' ? 'Championnats' : 'Tournois';

  AK.demarrer(function (db) {
    var zone = AK.$('#contenu');
    var comps = AK.trierComps(db.competitions.filter(function (c) { return c.type === type; }));
    var groupes = [
      { titre: 'En cours', liste: comps.filter(function (c) { return c.phase === 'en_cours' || c.phase === 'finales'; }) },
      { titre: 'Tirage à faire', liste: comps.filter(function (c) { return c.phase === 'inscription'; }) },
      { titre: 'Terminés', liste: comps.filter(function (c) { return c.phase === 'terminee'; }) }
    ];
    var blocs = [
      h('h1', null, pluriel),
      h('p', { class: 'chapeau' }, type === 'championnat'
        ? '6 à 9 joueurs, matchs de 3 minutes. Du lundi au jeudi, chacun affronte tous les autres une fois (2 matchs maximum par jour). Vendredi : demi-finales (1er contre 4e, 2e contre 3e), match pour la 3e place et finale.'
        : '8 à 16 joueurs (12 maximum conseillés sur une console). Deux poules équilibrées, chacun affronte toute sa poule, puis demi-finales croisées (1er A contre 2e B, 1er B contre 2e A), 3e place et finale.'),
      h('div', { class: 'actions' }, h('a', { class: 'btn', href: 'creer.html?type=' + type }, type === 'championnat' ? 'Créer un championnat' : 'Créer un tournoi'))
    ];
    if (!comps.length) blocs.push(h('p', { class: 'vide' }, 'Aucun ' + (type === 'championnat' ? 'championnat' : 'tournoi') + ' pour le moment.'));
    groupes.forEach(function (g) {
      if (!g.liste.length) return;
      blocs.push(h('h2', null, g.titre + ' (' + g.liste.length + ')'));
      blocs.push(h('div', { class: 'liste-cartes' }, g.liste.map(function (c) { return AK.carteComp(db, c); })));
    });
    blocs.push(h('p', { class: 'discret', style: 'margin-top:2rem' },
      'Les compétitions « Non validé » sont visibles de tous mais ne comptent pas dans les statistiques officielles tant que l’administrateur ne les a pas validées.'));
    AK.remplir(zone, blocs);
  });
})();
