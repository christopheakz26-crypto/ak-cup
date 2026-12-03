#!/usr/bin/env node
/*
 * Recopie js/logic.js dans apps-script/Code.gs (entre les deux repères).
 * À lancer après toute modification de js/logic.js :
 *   node tests/sync-code-gs.js
 * puis recoller Code.gs dans l'éditeur Apps Script et redéployer.
 */
'use strict';
var fs = require('fs');
var path = require('path');

var DEBUT = '// ===== DÉBUT DE LA LOGIQUE PARTAGÉE (copie exacte de js/logic.js, ne pas modifier ici) =====';
var FIN = '// ===== FIN DE LA LOGIQUE PARTAGÉE =====';

function extraireLogique(codeGs) {
  var i = codeGs.indexOf(DEBUT), j = codeGs.indexOf(FIN);
  if (i < 0 || j < 0 || j < i) return null;
  return codeGs.slice(i + DEBUT.length + 1, j);
}

function synchroniser(racine) {
  var logique = fs.readFileSync(path.join(racine, 'js', 'logic.js'), 'utf8');
  if (logique.charAt(logique.length - 1) !== '\n') logique += '\n';
  var fichier = path.join(racine, 'apps-script', 'Code.gs');
  var code = fs.readFileSync(fichier, 'utf8');
  var i = code.indexOf(DEBUT), j = code.indexOf(FIN);
  if (i < 0 || j < 0) throw new Error('Repères introuvables dans Code.gs');
  var nouveau = code.slice(0, i + DEBUT.length) + '\n' + logique + code.slice(j);
  if (nouveau !== code) fs.writeFileSync(fichier, nouveau, 'utf8');
  return nouveau !== code;
}

module.exports = { extraireLogique: extraireLogique, synchroniser: synchroniser, DEBUT: DEBUT, FIN: FIN };

if (require.main === module) {
  var change = synchroniser(path.join(__dirname, '..'));
  console.log(change ? 'Code.gs mis à jour avec js/logic.js.' : 'Code.gs était déjà à jour.');
}
