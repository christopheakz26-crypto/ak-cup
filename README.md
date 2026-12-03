# AK Cup

AK Cup est le site des championnats et tournois de jeux vidéo de l’école (FC27 en priorité). Le championnat de la classe est mis en avant sur l’accueil.

- HTML, CSS et JavaScript purs, sans framework ni dépendance.
- Hébergement : GitHub Pages.
- Base de données : un classeur Google Sheets privé, utilisé au travers d’une API Google Apps Script.
- Interface en français, pensée d’abord pour mobile.
- Aucun mot de passe ni secret dans les fichiers.

Sans configuration, le site démarre en **mode démonstration**. Il affiche alors des données d’exemple, stockées seulement dans le navigateur. Tu peux donc l’essayer immédiatement, en local ou sur GitHub Pages.

---

## Sommaire

1. [Contenu du dossier](#1-contenu-du-dossier)
2. [Installer Google Sheets et Apps Script](#2-installer-google-sheets-et-apps-script)
3. [Configurer le site](#3-configurer-le-site)
4. [Mettre en ligne sur GitHub Pages](#4-mettre-en-ligne-sur-github-pages)
5. [Utilisation](#5-utilisation)
6. [Règles appliquées](#6-règles-appliquées)
7. [Sécurité et fiabilité](#7-sécurité-et-fiabilité)
8. [Tests](#8-tests)
9. [Modifier le site](#9-modifier-le-site)
10. [Dépannage](#10-dépannage)

---

## 1. Contenu du dossier

```
ak-cup/
├── index.html            Accueil : championnat de la classe, matchs du jour, derniers champions
├── championnats.html     Liste des championnats
├── tournois.html         Liste des tournois
├── palmares.html         Champions semaine par semaine, records officiels
├── profils.html          Profils (liste et fiche joueur avec ?j=…)
├── competition.html      Page d’une compétition (?id=…) + outils de l’organisateur
├── creer.html            Création d’un championnat ou d’un tournoi
├── admin.html            Administration
├── favicon.svg
├── css/style.css         Toute la mise en forme (3 couleurs, aucun arrondi, ombre ni dégradé)
├── js/
│   ├── config.js         ← URL de l’API à renseigner
│   ├── logic.js          Toutes les règles (calendrier, classement, forfaits, finales, stats)
│   ├── api.js            Appels à l’API (et bascule en mode démo)
│   ├── demo.js           Mode démonstration (données d’exemple dans le navigateur)
│   ├── ui.js             Composants d’affichage communs
│   └── page-*.js         Un script par page
├── apps-script/
│   ├── Code.gs           Serveur complet (contient une copie de js/logic.js)
│   └── appsscript.json   Manifeste (fuseau horaire Africa/Lome, accès web)
├── tests/
│   ├── run-tests.js      Lance tous les tests : node tests/run-tests.js
│   ├── tests-logique.js  Tests des règles
│   ├── tests-apps-script.js  Tests du serveur avec une imitation de Google
│   ├── sync-code-gs.js   Recopie js/logic.js dans Code.gs
│   └── tests.html        Tests de la logique dans le navigateur
└── README.md
```

---

## 2. Installer Google Sheets et Apps Script

Compte environ 10 minutes. Utilise le compte Google qui doit posséder les données, par exemple un compte de la classe.

### 2.1 Créer le classeur

1. Va sur <https://sheets.google.com> et crée un **classeur vide**.
2. Nomme-le, par exemple : `AK Cup - base`.
3. Laisse-le **privé** et ne le partage avec personne. Le site n’y accède qu’à travers le script.

### 2.2 Coller le script

1. Dans le classeur, ouvre **Extensions → Apps Script**.
2. Dans l’éditeur, supprime le contenu de `Code.gs`.
3. Ouvre le fichier `apps-script/Code.gs` du projet, copie **tout** son contenu et colle-le dans l’éditeur.
4. Clique sur **Enregistrer** (icône disquette).

Le fichier `appsscript.json` est facultatif. Pour l’utiliser, ouvre **Paramètres du projet** (roue dentée), coche « Afficher le fichier manifeste appsscript.json », puis remplace son contenu par celui du projet. Il règle le fuseau horaire sur Lomé et l’accès web. Si tu ne l’utilises pas, choisis simplement le fuseau horaire dans les paramètres du projet.

### 2.3 Définir le code administrateur

1. Ouvre **Paramètres du projet** (roue dentée, à gauche).
2. En bas de la page, dans **Propriétés du script**, clique sur **Ajouter une propriété du script**.
3. Remplis les deux champs :
   - Propriété : `ADMIN_CODE`
   - Valeur : un code d’au moins **8 caractères**, difficile à deviner, par exemple `Kodo-Cup-7391!`.
4. Clique sur **Enregistrer les propriétés du script**.

Ce code n’est écrit dans aucun fichier du site. Pour le changer, il suffit de modifier la propriété, sans redéployer.

### 2.4 Lancer l’installation (création automatique des feuilles)

1. Reviens dans l’éditeur. En haut, choisis la fonction **`installer`** dans la liste, puis clique sur **Exécuter**.
2. Google demande des autorisations. Choisis ton compte, puis **Paramètres avancés → Accéder au projet (non sécurisé)**, puis **Autoriser**. Ce message apparaît pour tout script personnel.
3. La fonction effectue les opérations suivantes :
   - elle crée les feuilles `Joueurs`, `Competitions`, `Matchs`, `Tirages` et `Historique` avec leurs en-têtes, au format texte, ce qui empêche toute formule ;
   - elle génère un « poivre » secret, utilisé pour hacher les codes, et le range dans les propriétés du script ;
   - elle programme la **sauvegarde hebdomadaire**, chaque dimanche vers 20 h, dans le dossier Drive « AK Cup - sauvegardes ». Les 12 dernières copies sont gardées.
4. Le journal d’exécution affiche l’état de l’installation. Toutes les lignes doivent indiquer « OK » ou « programmée ».

Tu peux relancer `installer()` sans risque, les données sont conservées. `verifierInstallation()` affiche l’état sans rien modifier.

### 2.5 Déployer l’API

1. Clique sur **Déployer → Nouveau déploiement**.
2. Clique sur la roue dentée à côté de « Sélectionner le type », puis sur **Application Web**.
3. Remplis le formulaire :
   - Description : `AK Cup API`
   - Exécuter en tant que : **Moi**
   - Qui peut accéder : **Tout le monde**. Ce réglage est indispensable pour que le site puisse appeler l’API. Les données ne sont pas exposées pour autant : seule l’API publique est accessible, et elle ne renvoie jamais les codes.
4. Clique sur **Déployer**, puis copie l’**URL de l’application Web**. Elle se termine par `/exec`.

Pour vérifier le déploiement, ouvre cette URL dans un navigateur en ajoutant `?action=ping` à la fin. Tu dois voir `{"ok":true,"data":{"version":"1.0.0"}}`.

**Après chaque modification du script**, va dans **Déployer → Gérer les déploiements**, clique sur le crayon, choisis **Version : Nouvelle version**, puis clique sur **Déployer**. L’URL ne change pas.

---

## 3. Configurer le site

Ouvre `js/config.js` et colle l’URL copiée à l’étape précédente :

```js
window.AKCUP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/XXXXXXXXXXXX/exec',
  NOM_CLASSE: 'la classe'
};
```

- `API_URL` : l’URL de l’API. Ce n’est pas un secret, elle donne seulement accès à l’API publique.
- `NOM_CLASSE` : le texte affiché dans « Championnat de … ». Tu peux mettre `la 3e A`, par exemple.

Si `API_URL` reste vide, le site fonctionne en mode démonstration.

---

## 4. Mettre en ligne sur GitHub Pages

1. Crée un compte sur <https://github.com> si tu n’en as pas.
2. Clique sur **New repository**, nomme-le par exemple `ak-cup`, choisis **Public**, puis clique sur **Create repository**. GitHub Pages gratuit exige un dépôt public. Aucun secret n’est dans les fichiers.
3. Sur la page du dépôt, clique sur **uploading an existing file**, puis glisse **le contenu** du dossier `ak-cup/` : `index.html` doit se retrouver à la racine du dépôt. Valide avec **Commit changes**.
4. Va dans **Settings → Pages**. Dans « Build and deployment », choisis la source **Deploy from a branch**, la branche **main** et le dossier **/ (root)**, puis clique sur **Save**.
5. Après une minute environ, le site est en ligne à l’adresse `https://<ton-pseudo>.github.io/ak-cup/`.

Pour mettre à jour le site, renvoie les fichiers modifiés de la même manière, avec **Add file → Upload files**.

Avec Git, la méthode équivalente est la suivante :

```bash
cd ak-cup
git init && git add . && git commit -m "AK Cup"
git branch -M main
git remote add origin https://github.com/<ton-pseudo>/ak-cup.git
git push -u origin main
```

Tu peux aussi tester en local, sans rien installer d’autre que Python : lance `python3 -m http.server 8000` dans le dossier, puis ouvre <http://localhost:8000>.

---

## 5. Utilisation

### Rôles

| Rôle | Ce qu’il peut faire |
|---|---|
| Visiteur | Tout consulter : classements, matchs, tirages, historique, palmarès, profils. |
| Organisateur | Créer une compétition, puis, avec le **code organisateur** reçu à la création : faire les tirages, saisir et corriger les scores, déclarer forfaits, abandons et jours sans cours, lancer les phases finales. |
| Administrateur | Tout ce que fait un organisateur, sur toutes les compétitions. En plus : créer et gérer le championnat de la classe, valider ou supprimer les compétitions, modifier les profils, générer un nouveau code organisateur, lancer une sauvegarde. |

### Déroulé d’un championnat de la classe

1. Va sur **Administration** et connecte-toi avec le code admin, puis clique sur **Créer le championnat de la classe**. Choisis le lundi de la semaine et 6 à 9 joueurs.
2. Sur la page du championnat, l’organisateur ou l’admin clique sur **Tirer au sort le calendrier**. Le tirage est animé, enregistré et non relançable.
3. Facultatif : **Tirer au sort l’ordre des matchs**, et pour chaque match, **Tirer qui choisit son équipe**.
4. Du lundi au jeudi, saisis les scores (**Saisir le score**). Les matchs du jour apparaissent sur l’accueil.
5. Si un jour n’a pas cours, utilise **Jour sans cours** : les matchs de ce jour sont reportés et restent à jouer.
6. Le vendredi, clique sur **Lancer les phases finales**. Le site refuse tant qu’un match n’est ni joué ni déclaré forfait, et il affiche la liste des matchs concernés.
7. Saisis les demi-finales, puis la finale et le match pour la 3e place, qui sont créés automatiquement. Le champion et le podium sont enregistrés et apparaissent dans le palmarès.

### Compétitions créées par les élèves

N’importe qui peut créer une compétition depuis **Créer une compétition**. Elle est visible de tous mais marquée « Non validé » tant que l’admin ne l’a pas validée. Une fois validée, elle compte dans les statistiques officielles.

**Le code organisateur n’est affiché qu’une seule fois.** Si l’organisateur le perd, l’admin en génère un nouveau depuis la page Administration, avec le bouton « Nouveau code organisateur ».

---

## 6. Règles appliquées

Toutes les règles sont écrites une seule fois, dans `js/logic.js`, et le serveur les applique avec ce même code.

**Championnat** (6 à 9 joueurs, matchs de 3 minutes)
- Du lundi au jeudi, chacun affronte tous les autres une fois. Il y a des matchs chaque jour, avec au maximum 2 matchs par joueur et par jour. À 9 joueurs, chacun joue exactement 2 matchs par jour. Les jours les plus chargés passent en premier, et le jeudi plus léger laisse de la place pour les matchs reportés.
- L’ordre des matchs évite, autant que possible, qu’un joueur enchaîne deux matchs.
- Une victoire rapporte 3 points, un nul 1 et une défaite 0.
- Départage, dans cet ordre : différence de buts, buts marqués, confrontation directe (points puis différence entre les ex æquo), puis tirage au sort. Ce tirage est fait et enregistré au moment du tirage du calendrier, et il est visible dans la liste des tirages.
- Le vendredi : demi-finales 1er contre 4e et 2e contre 3e, puis match pour la 3e place et finale.

**Tournoi** (8 à 16 joueurs, 12 maximum conseillés sur une console)
- La durée estimée est affichée, à raison de 5 minutes par match. Par exemple : 8 joueurs = 1 h 20, 11 joueurs = 2 h 25, 16 joueurs = 5 h 00.
- Deux poules équilibrées :
  - en taille, avec un écart d’au plus 1 joueur ;
  - en niveau : les joueurs sont rangés par points officiels par match, puis répartis deux par deux, un dans chaque poule, le hasard décidant à l’intérieur de chaque paire.
- Chacun affronte toute sa poule, avec les mêmes points et le même départage qu’en championnat.
- Demi-finales 1er A contre 2e B et 1er B contre 2e A, puis 3e place et finale, présentées en arbre.

**Tirages au sort** (calendrier, ordre des matchs, poules, choix de l’équipe en premier)
- L’animation est sobre. Le résultat est enregistré avec sa date et ne peut pas être relancé.
- L’annulation n’est possible qu’**avant le premier match**. L’annulation reste visible de tous, barrée avec sa date. Le tirage du choix d’équipe s’annule tant que son match n’est pas joué.

**Cas particuliers**
- Égalité en phase finale : prolongation, puis tirs au but. Le score saisi est celui après prolongation. Les tirs au but ne comptent pas dans les buts.
- Match de poule ou de championnat non joué avant les phases finales : forfait 3-0 contre l’absent. En cas de double absence, chacun reçoit 0 point (compté comme une défaite, sans but).
- Abandon : tous les matchs restants du joueur sont perdus 3-0. Ses matchs déjà joués sont conservés.
- Absence en phase finale : l’adversaire passe. En cas de double absence, un tirage au sort désigne le qualifié ; ce tirage est enregistré et ne peut pas être annulé.
- Les buts de forfait comptent au **classement** mais pas dans les **records** ni dans les statistiques de profil. Les forfaits y sont comptés à part.
- Jour sans cours : les matchs de ce jour sont marqués « reportés » et restent jouables jusqu’aux phases finales.
- Les scores sont corrigeables, et chaque correction est gardée dans l’historique avec l’avant et l’après. Tout est recalculé. Si une correction change les phases finales (qualifiés, finalistes, podium), le site affiche les conséquences et **demande une confirmation**. Les matchs touchés sont alors remis à jouer avec les bons joueurs.

**Profils et palmarès**
- Chaque profil a un pseudo unique, sans tenir compte des majuscules, des accents et des séparateurs. Il comporte aussi une classe, une photo (lien https) et une équipe favorite. Seul l’admin modifie les profils.
- Toutes les statistiques sont calculées automatiquement à partir des matchs : matchs, victoires, nuls, défaites, buts, titres, podiums, historique et face-à-face.
- Les **statistiques officielles** (championnat de la classe et compétitions validées) sont séparées des autres, avec des onglets « Officiel », « Autres compétitions » et « Tout ».

---

## 7. Sécurité et fiabilité

- **Aucun secret dans les fichiers.** Le code admin (`ADMIN_CODE`) et le poivre (`POIVRE`) sont dans les propriétés du script.
- **Codes vérifiés côté serveur**, jamais dans le navigateur.
  - Les codes organisateur sont stockés **hachés** (SHA-256, avec un sel par compétition et le poivre du serveur). Le code en clair n’est jamais écrit.
  - La comparaison des codes se fait en temps constant.
  - Après **8 codes faux en 15 minutes**, la compétition est bloquée pour 15 minutes, de même que l’administration. L’admin passe toujours pour une compétition bloquée.
- **Verrou** : toute écriture passe par `LockService`, ce qui empêche deux modifications simultanées de s’écraser.
- **Double clic bloqué** à deux endroits :
  - dans le navigateur, le bouton est désactivé pendant l’envoi ;
  - sur le serveur, chaque requête porte un identifiant unique, et une requête rejouée renvoie la même réponse sans rien refaire. Un nouvel essai après une coupure réseau garde le même identifiant.
- **Validation côté Apps Script** de chaque champ : types, longueurs, dates, scores entiers de 0 à 99, nombres de joueurs.
- **Injection de formules** :
  - les feuilles sont au format texte ;
  - les textes saisis perdent les caractères `= + - @` en tête ;
  - toute cellule qui commencerait quand même par l’un de ces caractères est préfixée d’une apostrophe.
- **Injection de code (XSS)** :
  - les chevrons, guillemets, accents graves, accolades et barres obliques inverses sont retirés des textes ;
  - le site n’insère jamais de données avec `innerHTML` ;
  - les photos ne sont acceptées qu’en `https://`.
- **Limitation des créations** :
  - 3 par navigateur et par heure ;
  - 6 toutes origines confondues en 10 minutes ;
  - 30 en 6 heures ;
  - en plus, un champ piège invisible arrête les robots.
- **Chargement visible** et **erreurs claires** en français. La **saisie est conservée** si l’envoi échoue, même après un rechargement de la page. Si le serveur est injoignable, la dernière copie des données est affichée avec un avertissement.
- **Sauvegarde hebdomadaire** automatique dans Google Drive. Un bouton permet aussi une sauvegarde immédiate depuis la page Administration, ainsi que le téléchargement des données en JSON.
- **Une action qui échoue ne modifie jamais la base** : le moteur travaille sur une copie et n’enregistre qu’en cas de succès.

---

## 8. Tests

Ces tests demandent Node.js 18 ou plus récent, sans aucune dépendance à installer :

```bash
node tests/run-tests.js
```

**Logique** (46 tests) :
- calendriers à 6, 7, 8 et 9 joueurs sur 200 tirages chacun : chaque rencontre une seule fois, du lundi au jeudi, des matchs chaque jour, au maximum 2 par joueur et par jour ;
- championnats complets à 6, 7 et 9 joueurs, tournois complets à 8, 11 et 16 joueurs ;
- départages (différence de buts, buts marqués, confrontation directe, tirage), forfaits, double absence, abandons, jours sans cours ;
- prolongation et tirs au but, absences en phase finale ;
- corrections avec et sans effet sur les phases finales ;
- tirages non relançables et annulations, codes, droits d’accès, injection de formules.

**Serveur** (13 tests) : `Code.gs` est exécuté avec une imitation de Google Sheets, Cache, Lock, Drive et des autres services. Ces tests vérifient :
- l’installation des feuilles ;
- l’absence de code en clair et de formule ;
- le cycle complet d’un tournoi par l’API ;
- la protection contre le double clic ;
- la limitation des créations et le blocage après des codes faux ;
- le message « serveur occupé » ;
- la sauvegarde et la relecture après un déplacement de colonnes ;
- que `Code.gs` contient exactement `js/logic.js`.

Les tests de la logique se lancent aussi dans un navigateur : ouvre `tests/tests.html`, en local ou sur GitHub Pages.

---

## 9. Modifier le site

- **Règles du jeu** : modifie `js/logic.js`, puis lance `node tests/sync-code-gs.js` pour recopier la logique dans `apps-script/Code.gs`. Lance ensuite `node tests/run-tests.js`, recolle `Code.gs` dans l’éditeur Apps Script et crée une **nouvelle version** du déploiement.
- **Couleurs** : elles sont définies dans les variables en tête de `css/style.css` (`--creme`, `--noir`, `--orange`).
- **Limites** (créations, blocage, nombre de sauvegardes gardées) : objet `AK_LIMITES` dans la partie serveur de `Code.gs`.
- **Données** : les feuilles peuvent être lues directement dans Google Sheets. Évite de les modifier à la main pendant que le site est utilisé. Si tu le fais, garde les en-têtes de la première ligne : les colonnes sont lues d’après leur nom, pas leur position.

---

## 10. Dépannage

| Symptôme | Solution |
|---|---|
| Le bandeau « Mode démonstration » s’affiche | `API_URL` est vide dans `js/config.js`. |
| « Réponse du serveur illisible » | L’URL n’est pas celle qui se termine par `/exec`, ou le déploiement n’est pas en accès « Tout le monde ». |
| « Serveur non installé » | Lance `installer()` dans l’éditeur Apps Script. |
| « Code administrateur incorrect » alors que le code est bon | Vérifie que la propriété s’appelle exactement `ADMIN_CODE` et fait au moins 8 caractères, ou attends 15 minutes après 8 essais faux. |
| Une modification du script n’a pas d’effet | Crée une **nouvelle version** dans « Gérer les déploiements ». |
| « Trop de compétitions créées récemment » | Limite anti-abus : attends ou demande à l’admin, dont les créations ne sont pas limitées. |
| « Données hors ligne » | Le serveur est injoignable. La dernière copie est affichée ; recharge plus tard. |
| Restaurer une sauvegarde | Dans Drive, dossier « AK Cup - sauvegardes » : ouvre la copie, puis recopie les feuilles voulues dans le classeur principal, ou rattache le script à la copie. |

En mode démonstration, la page Administration accepte comme code admin le premier code saisi (8 caractères minimum). Le code organisateur de chaque compétition d’exemple est affiché sur sa page. Le bouton « Réinitialiser la démonstration » recrée les données d’exemple.
