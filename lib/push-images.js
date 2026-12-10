/* Images des notifications push (portrait du personnage, logo, bannières).
   Les images doivent être publiques en HTTPS : APNs (via l'extension iOS) et FCM
   les téléchargent eux-mêmes. Correspondance id → portrait tirée de theme/content.js. */
const TH = require('./theme');
const BASE = (process.env.PUBLIC_BASE_URL || TH.SITE_URL).replace(/\/$/, '');
const CAND_IMG = TH.CAND_IMG;
const abs = (p) => BASE + '/' + String(p).replace(/^\/+/, '');
// Portrait d'un personnage du jeu (null si inconnu)
const candImage = (id) => (id && CAND_IMG[id]) ? abs(TH.PORTRAITS_DIR + CAND_IMG[id] + '0.png') : null;
const logoImage = () => abs('theme/assets/logo.png');
// Bannière 2:1 de la notification : theme/assets/notif/<type>.jpg, seulement pour les types
// listés dans theme.js → pushBanners (sinon pas d'image : la notification reste simple).
const BANNERS = Array.isArray(TH.THEME.pushBanners) ? TH.THEME.pushBanners : [];
const banner = (type) => BANNERS.includes(type) ? abs('theme/assets/notif/' + type + '.jpg') : null;
module.exports = { candImage, logoImage, banner, abs, BASE, CAND_IMG };
