/* ===========================================================
   THÈME côté serveur : charge theme/*.js (require STATIQUES : Vercel n'embarque
   que les fichiers requis explicitement) et expose des raccourcis.
   =========================================================== */
const THEME = require('../theme/theme.js');
const CONTENT = require('../theme/content.js');
const AI = require('../theme/ai.js');
// Dictionnaires de traduction du moteur (require STATIQUES, voir plus haut). Français = langue source.
const DICTS = { en: require('../js/lang/en.js') };
const W = require('../js/theme-words.js')(THEME, DICTS[String(THEME.locale || 'fr').toLowerCase()] || null);

const t = W.t;
const L = W.L;          // L('texte du moteur', [valeurs]) → traduit dans la langue du thème
const brand = THEME.brand || {};
const SITE_URL = 'https://' + String(brand.domain || 'localhost').replace(/^https?:\/\//, '').replace(/\/+$/, '');

// Personnages jouables : id → { name, party, axis, img, gender, exclusive }
const ROSTER = {};
(CONTENT.characters || []).forEach(c => {
  ROSTER[c.id] = { name: c.name, party: c.party || '', axis: Number(c.axisStart) || 0, img: c.img || null, gender: c.gender || null, exclusive: !!c.exclusive, color: c.color || null };
});
const CANDIDATE_IDS = Object.keys(ROSTER).filter(id => !ROSTER[id].exclusive);
const EXCLUSIVE_IDS = new Set(Object.keys(ROSTER).filter(id => ROSTER[id].exclusive));
// Portrait d'un personnage (pour les notifications / partages) : id → nom de fichier de base
const CAND_IMG = {};
Object.keys(ROSTER).forEach(id => { if (ROSTER[id].img) CAND_IMG[id] = ROSTER[id].img; });
const PORTRAITS_DIR = 'theme/assets/portraits/';

// Offres et produits in-app (ids identiques dans App Store Connect et Google Play)
const MON = THEME.monetization || {};
const IAP_PREFIX = String(MON.iapPrefix || brand.appId || 'com.example.game');
const TIERS = {};
Object.entries(MON.tiers || {}).forEach(([k, v]) => { TIERS[k] = { level: v.level, amount: v.cents, label: v.label }; });
const IAP_PRODUCTS = {};
Object.keys(TIERS).forEach(k => { IAP_PRODUCTS[IAP_PREFIX + '.' + k] = k; });
const PACKS = Array.isArray(MON.packs) ? MON.packs : [];

module.exports = { THEME, CONTENT, AI, t, L, W, brand, SITE_URL, ROSTER, CANDIDATE_IDS, EXCLUSIVE_IDS, CAND_IMG, PORTRAITS_DIR, TIERS, IAP_PREFIX, IAP_PRODUCTS, PACKS };
