/* Liens interdits dans tout ce que les joueurs écrivent et que d'autres joueurs lisent
   (noms et chat des partis, pseudo, propositions de La Place, débats multijoueur, nom du
   candidat). Évite les liens d'arnaque, de pub ou vers des réseaux privés, et le partage
   d'adresses e-mail. Le texte n'est jamais rendu cliquable côté jeu : ceci bloque aussi
   les adresses qu'on recopierait à la main. */
const TLD = 'com|fr|net|org|io|gg|app|me|ly|co|be|ch|ca|eu|xyz|link|site|online|info|tv|shop|store|club|live|ru|uk|de|it|es|to|cc|biz|pro|top|vip|fun|gl|tk|ml|ga|cf|sh|so|ai|dev|page|zip|bio|lol|wtf|re|us|in|cn|gay|sex|porn|cam|chat|social|games|win|bet|casino|money';
const SRC = String.raw`(?:https?:\/\/|www\.)\S+|\b[a-z0-9][a-z0-9-]*(?:\.[a-z0-9-]+)*\.(?:${TLD})\b(?:\/\S*)?`;
const LINK_TEST = new RegExp(SRC, 'i');
const LINK_ALL = new RegExp(SRC, 'gi');
const norm = (t) => String(t == null ? '' : t).normalize('NFKC');

// Traduit dans la langue du thème (chargé à la demande : pas de dépendance au démarrage).
let LINK_ERROR = 'Les liens et adresses de sites ne sont pas autorisés.';
try { LINK_ERROR = require('./theme').L("Les liens et adresses de sites ne sont pas autorisés."); } catch (_) {}
const hasLink = (t) => LINK_TEST.test(norm(t));
const stripLinks = (t) => norm(t).replace(LINK_ALL, '').replace(/\s{2,}/g, ' ').trim();

module.exports = { hasLink, stripLinks, LINK_ERROR };
