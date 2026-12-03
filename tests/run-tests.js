#!/usr/bin/env node
/*
 * AK Cup — lance tous les tests :
 *   node tests/run-tests.js
 *
 * 1. Logique (js/logic.js) : calendriers, poules, classements, forfaits, corrections…
 * 2. Serveur (apps-script/Code.gs) exécuté avec une imitation de Google Apps Script.
 * 3. Vérifie que la logique recopiée dans Code.gs est identique à js/logic.js.
 */
'use strict';

var path = require('path');
var fs = require('fs');
var racine = path.join(__dirname, '..');

var L = require(path.join(racine, 'js', 'logic.js'));
var lancerTestsLogique = require('./tests-logique.js');
var lancerTestsServeur = require('./tests-apps-script.js');

console.log('AK Cup — tests\n');
var r1 = lancerTestsLogique(L, console.log);
console.log('\nServeur Apps Script (simulation)');
var r2 = lancerTestsServeur(racine, console.log);

var reussis = r1.reussis + r2.reussis, echecs = r1.echecs + r2.echecs;
console.log('\n' + reussis + ' test(s) réussi(s), ' + echecs + ' échec(s).');
process.exit(echecs ? 1 : 0);
