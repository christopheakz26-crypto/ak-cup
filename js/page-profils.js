/* AK Cup — liste des profils et fiche d'un joueur (statistiques, palmarès, historique, face-à-face). */
(function () {
  'use strict';
  var L = window.AKLogic, h = AK.h;

  AK.demarrer(function (db) {
    var id = AK.param('j');
    if (id) fiche(db, id); else liste(db);
  });

  function liste(db) {
    var recherche = h('input', { type: 'search', id: 'recherche', placeholder: 'Pseudo, classe ou équipe', autocomplete: 'off' });
    var corps = h('tbody');
    var lignes = db.joueurs.map(function (j) {
      var s = L.statsJoueur(db, j.id, 'officiel');
      return { j: j, s: s, texte: L.sansAccents(j.pseudo + ' ' + j.classe + ' ' + j.equipe) };
    }).sort(function (a, b) { return b.s.titres - a.s.titres || b.s.Pts - a.s.Pts || a.j.pseudo.localeCompare(b.j.pseudo, 'fr'); });

    function filtrer() {
      var q = L.sansAccents(recherche.value.trim());
      var vis = lignes.filter(function (l) { return !q || l.texte.indexOf(q) >= 0; });
      AK.remplir(corps, vis.length ? vis.map(function (l) {
        return h('tr', null, [
          h('td', null, h('span', { class: 'joueur-cellule' }, [AK.avatar(l.j, true), AK.lienJoueur(db, l.j.id)])),
          h('td', null, l.j.classe || ''),
          h('td', { class: 'colonne-optionnelle' }, l.j.equipe || ''),
          h('td', { class: 'n' }, l.s.titres),
          h('td', { class: 'n' }, l.s.J)
        ]);
      }) : h('tr', null, h('td', { colspan: 5 }, 'Aucun profil trouvé.')));
    }
    recherche.addEventListener('input', filtrer);
    filtrer();
    AK.remplir(AK.$('#contenu'), [
      h('h1', null, 'Profils'),
      h('p', { class: 'chapeau' }, 'Les profils sont créés en inscrivant un joueur à une compétition. L’administrateur peut ajouter une photo, la classe et l’équipe favorite.'),
      h('div', { class: 'recherche' }, [h('label', { for: 'recherche' }, 'Rechercher'), recherche]),
      h('div', { class: 'tableau-cadre' }, h('table', null, [
        h('thead', null, h('tr', null, [
          h('th', null, 'Joueur'), h('th', null, 'Classe'), h('th', { class: 'colonne-optionnelle' }, 'Équipe favorite'),
          h('th', { class: 'n' }, h('abbr', { title: 'Titres officiels' }, 'Titres')),
          h('th', { class: 'n' }, h('abbr', { title: 'Matchs officiels joués' }, 'Matchs'))
        ])),
        corps
      ]))
    ]);
  }

  function fiche(db, id) {
    var j = db.parJoueur[id];
    if (!j) {
      AK.remplir(AK.$('#contenu'), [h('h1', null, 'Profil introuvable'), h('p', null, h('a', { href: 'profils.html' }, 'Tous les profils'))]);
      return;
    }
    document.title = j.pseudo + ' · AK Cup';
    var zone = h('div');
    var onglets = h('div', { class: 'onglets', role: 'tablist' });
    var choix = [['officiel', 'Officiel'], ['autre', 'Autres compétitions'], ['tout', 'Tout']];
    var actuel = 'officiel';
    choix.forEach(function (c) {
      var b = h('button', { type: 'button', role: 'tab', 'aria-selected': c[0] === actuel ? 'true' : 'false' }, c[1]);
      b.addEventListener('click', function () {
        actuel = c[0];
        AK.$$('button', onglets).forEach(function (x) { x.setAttribute('aria-selected', x === b ? 'true' : 'false'); });
        AK.remplir(zone, stats(db, j, actuel));
      });
      onglets.appendChild(b);
    });
    AK.remplir(zone, stats(db, j, actuel));
    var details = [j.classe ? 'Classe ' + j.classe : null, j.equipe ? 'Équipe favorite : ' + j.equipe : null].filter(Boolean).join(' · ');
    AK.remplir(AK.$('#contenu'), [
      h('p', { class: 'sur-titre' }, h('a', { href: 'profils.html' }, 'Profils')),
      h('div', { class: 'profil-tete' }, [AK.avatar(j), h('div', null, [h('h1', null, j.pseudo), details ? h('p', { class: 'meta' }, details) : null])]),
      onglets,
      zone
    ]);
  }

  function stats(db, j, filtre) {
    var s = L.statsJoueur(db, j.id, filtre);
    var blocs = [];
    blocs.push(h('div', { class: 'chiffres' }, [
      ['Matchs', s.J], ['Victoires', s.V], ['Nuls', s.N], ['Défaites', s.D], ['Buts marqués', s.BP], ['Buts encaissés', s.BC],
      ['Titres', s.titres, true], ['Podiums', s.podiums], ['Compétitions', s.competitions],
      ['Points', s.Pts], ['Forfaits gagnés', s.forfaitsGagnes], ['Forfaits perdus', s.forfaitsPerdus]
    ].map(function (x) { return h('div', { class: x[2] && x[1] > 0 ? 'fort' : null }, [h('b', null, x[1]), h('span', null, x[0])]); })));
    blocs.push(h('p', { class: 'discret' }, filtre === 'officiel'
      ? 'Statistiques officielles : championnat de la classe et compétitions validées. Les forfaits ne comptent ni dans les matchs ni dans les buts.'
      : 'Les forfaits ne comptent ni dans les matchs ni dans les buts. Une élimination aux tirs au but compte comme une défaite.'));

    if (s.palmares.length) {
      blocs.push(h('h2', null, 'Palmarès'));
      blocs.push(h('ul', { class: 'liste-simple' }, s.palmares.map(function (p) {
        var c = db.parComp[p.comp];
        return h('li', null, h('div', { class: 'ligne-titre' }, [
          h('span', { class: 'etiquette' + (p.place === 1 ? ' forte' : '') }, p.place === 1 ? 'Champion' : p.place + 'e'),
          AK.lienComp(c), h('span', { class: 'discret' }, AK.semaine(c))
        ]));
      })));
    }

    var adversaires = Object.keys(s.faceAFace).sort(function (a, b) { return s.faceAFace[b].J - s.faceAFace[a].J; });
    blocs.push(h('h2', null, 'Face-à-face'));
    if (!adversaires.length) blocs.push(h('p', { class: 'vide' }, 'Aucun match.'));
    else blocs.push(h('div', { class: 'tableau-cadre' }, h('table', null, [
      h('thead', null, h('tr', null, [h('th', null, 'Adversaire'), h('th', { class: 'n' }, 'J'), h('th', { class: 'n' }, 'V'), h('th', { class: 'n' }, 'N'), h('th', { class: 'n' }, 'D'), h('th', { class: 'n colonne-optionnelle' }, 'Buts'), h('th', { class: 'n colonne-optionnelle' }, 'Forfaits')])),
      h('tbody', null, adversaires.map(function (a) {
        var f = s.faceAFace[a];
        return h('tr', null, [h('td', null, AK.lienJoueur(db, a)), h('td', { class: 'n' }, f.J), h('td', { class: 'n' }, f.V), h('td', { class: 'n' }, f.N), h('td', { class: 'n' }, f.D),
          h('td', { class: 'n colonne-optionnelle' }, f.BP + '-' + f.BC), h('td', { class: 'n colonne-optionnelle' }, f.F)]);
      }))
    ])));

    blocs.push(h('h2', null, 'Historique'));
    if (!s.historique.length) blocs.push(h('p', { class: 'vide' }, 'Aucun match.'));
    else blocs.push(h('div', { class: 'tableau-cadre' }, h('table', null, [
      h('thead', null, h('tr', null, [h('th', null, 'Date'), h('th', null, 'Adversaire'), h('th', null, 'Score'), h('th', { class: 'colonne-optionnelle' }, 'Compétition')])),
      h('tbody', null, s.historique.slice(0, 100).map(function (m) {
        var moi1 = m.j1 === j.id, adv = moi1 ? m.j2 : m.j1, c = db.parComp[m.comp];
        var score;
        if (m.forfait) score = m.forfait === 'deux' ? 'Double absence' : ((m.forfait === 'j1') === moi1 ? 'Forfait (absent)' : 'Gagné par forfait');
        else score = (moi1 ? m.s1 + '-' + m.s2 : m.s2 + '-' + m.s1) + (m.tab1 !== null && m.tab1 !== undefined ? ' (tab ' + (moi1 ? m.tab1 + '-' + m.tab2 : m.tab2 + '-' + m.tab1) + ')' : '');
        var etape = L.estElim(m) ? ' · ' + L.NOMS_ETAPES[m.etape] : '';
        return h('tr', null, [
          h('td', null, AK.dateCourte(m.date)),
          h('td', null, AK.lienJoueur(db, adv)),
          h('td', null, score),
          h('td', { class: 'colonne-optionnelle' }, c ? [AK.lienComp(c), etape] : '')
        ]);
      }))
    ])));
    return blocs;
  }
})();
