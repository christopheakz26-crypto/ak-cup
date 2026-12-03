/*
 * AK Cup — configuration du site.
 *
 * API_URL : colle ici l'URL de l'application web Google Apps Script
 *           (elle ressemble à https://script.google.com/macros/s/XXXXXXXX/exec).
 *           Cette URL n'est pas un secret : elle permet seulement d'appeler l'API,
 *           qui vérifie elle-même les codes organisateur et administrateur.
 *
 * Laisse API_URL vide pour le mode démonstration : le site fonctionne alors
 * entièrement dans le navigateur, avec des données d'exemple qui ne sont
 * partagées avec personne.
 */
window.AKCUP_CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbwLuJLTfiAf43kwnusTct_kKxJXEXiM3vqmsYK8JrVy3TDYpfCm-5kFTLtBKUeWCQr3/exec',

  // Nom affiché pour le championnat mis en avant sur l'accueil.
  NOM_CLASSE: 'la classe'
};
