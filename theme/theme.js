/* ===========================================================
   THÈME — CONFIGURATION (marque, couleurs, vocabulaire, monétisation, options)
   Ce fichier est lu par le navigateur (window.THEME) ET par le serveur (require).
   Tout ce qui change d'un jeu à l'autre est ici ou dans theme/content.js,
   theme/ai.js et theme/assets/. Le reste du dépôt (le « moteur ») ne bouge pas.
   Voir THEME.md pour la marche à suivre complète.
   =========================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.THEME = factory();
})(this, function () {
  'use strict';
  return {
    /* ---------- LANGUE ----------
       'fr' (défaut) ou 'en'. Le moteur est écrit en français ; les autres langues passent
       par js/lang/<locale>.js. Les textes du thème (words, content, ai) s'écrivent
       directement dans la langue choisie. */
    locale: 'en',

    /* ---------- MARQUE ---------- */
    brand: {
      name: 'Big Head Football',             // nom affiché du jeu (écran d'accueil, titres, partages)
      wordmark: ['BIG HEAD', 'FOOTBALL'],    // logo texte en 2 morceaux (accueil desktop)
      tagline: 'From Friday nights to the Championship',
      description: 'The football career game: start in high school, shine in college, survive the draft, go pro and win the Championship. Trash talk, throw-off duels and big-headed parody stars.',
      seoTitle: 'Big Head Football · the football career game',   // <title> et aperçus de partage
      keywords: 'football game, football career game, football manager, parody football game, free mobile game, trash talk game',
      inviteTitle: 'Join me in Big Head Football!',  // aperçu du lien d'invitation (/get)
      domain: 'bigheadfootball.com',         // domaine de prod, sans https:// (À CONFIRMER)
      appId: 'com.penguinstudio.bigheadfootball',   // bundle iOS / applicationId Android (npm run theme:apply)
      appName: 'Big Head FB',                // nom sous l'icône du téléphone (≤ 12 caractères conseillé)
      appStoreId: '',                        // id numérique App Store, vide = pas encore publié
      playStoreLive: false,                  // true une fois l'appli publiée sur Google Play
      instagram: '',                         // URL du compte Instagram (bonus « rejoins-nous »), vide = masqué
      tiktok: '',
      supportEmail: 'contact@penguinstudio.fr',
      appleTeamId: '',                       // équipe Apple Developer, vide = inchangé dans le projet iOS
      themeColor: '#0a1220',
      newsName: 'HTN',                       // Hot Take Network : chaîne parodique du bandeau d'actu
      newsTag: 'LIVE',
    },

    /* ---------- ÉDITEUR (mentions légales, CGU, confidentialité) ---------- */
    publisher: {
      legalName: 'Mathéo Allabert, entrepreneur individuel',
      tradeName: 'Penguin Studio',
      siren: '990 658 908',
      director: 'Mathéo Allabert',
      email: 'contact@penguinstudio.fr',
    },

    /* ---------- COULEURS (variables CSS surchargées au chargement) ----------
       Violet (--purple*) = réservé aux offres Premium / Premium+. */
    colors: {
      '--bg': '#0a1220',
      '--bg-soft': '#122035',
      '--bg-card': '#16263f',
      '--bg-elev': '#1e3150',
      '--accent': '#ff6a2b',      // orange ballon
      '--accent-soft': '#ff9566',
      '--blue': '#4fa3ff',
      '--yellow': '#ffd23f',
      '--hl': '#2fae6b',          // vert pelouse
      '--hl-soft': '#8fdcb0',
      '--splash-bg': '#0a1220',   // fond de l'écran de chargement (= couleur de theme/assets/splash.png)
    },

    /* ---------- DÉCOR DE L'ACCUEIL (js/hq.js) ----------
       Couleurs des drapeaux / fanions (3 bandes verticales) et du 2e drapeau (fond + étoiles). */
    hq: {
      flag: ['#b22234', '#ffffff', '#3c3b6e'],
      flag2: ['#3c3b6e', '#ffffff'],
    },

    /* ---------- VOCABULAIRE ----------
       Remplace les jetons {{clé}} de l'interface, des notifications et des prompts IA.
       Forme : 'mot' (masculin, pluriel en +s) ou { s: singulier, p: pluriel, g: 'm'|'f', v: élision }.
       Exemples d'usage dans le moteur : {{ton:candidat}}, {{la:campagne}}, {{Electeurs}}, {{de:bulletins}}. */
    words: {
      marque: { s: 'Big Head Football' },              // nom du jeu dans les phrases
      candidat: { s: 'star', p: 'stars' },              // le joueur de foot que l'on incarne (et ses rivaux)
      electeur: { s: 'fan', p: 'fans' },                // les points de score
      bulletin: { s: 'football', p: 'footballs' },      // la monnaie du jeu (packs achetables)
      campagne: { s: 'career', p: 'careers' },          // une partie complète (lycée → Championship)
      election: { s: 'Championship', p: 'Championships' },   // l'épreuve finale (T-0)
      president: { s: 'Champion', p: 'Champions' },     // le titre gagné
      elysee: { s: 'Championship stadium', p: 'Championship stadiums' },   // le lieu visé
      parti: { s: 'team', p: 'teams' },                 // l'équipe d'un personnage (champ « party »)
      clan: { s: 'club', p: 'clubs' },                  // équipes de joueurs en ligne
      monument: { s: 'trophy', p: 'trophies' },         // objets à collectionner sur la frise
      qg: { s: 'locker room', p: 'locker rooms' },      // quartier général (fond de l'accueil)
      pays: { s: 'League', p: 'Leagues' },              // le territoire du jeu
      sondage: { s: 'power ranking', p: 'power rankings' },
      debat: { s: 'duel', p: 'duels' },
      rival: { s: 'rival', p: 'rivals' },
      programme: { s: 'playbook', p: 'playbooks' },
      ligne: { s: 'style', p: 'styles' },               // « ta ligne » = l'identité du personnage
      gauche: { s: 'old school', p: 'old school' },     // pôle négatif de l'axe
      droite: { s: 'showtime', p: 'showtime' },         // pôle positif de l'axe
      axe: { s: 'old school–showtime scale', p: 'scales' },
      jour: { s: 'T-' },                                // préfixe du compte à rebours
    },

    /* ---------- AXE (positionnement du personnage, de -100 à +100) ---------- */
    axis: {
      left:  { label: 'Old School', emoji: '🧱', color: '#4fa3ff' },
      right: { label: 'Showtime', emoji: '🎬', color: '#ffb54f' },
    },

    /* ---------- ICÔNES ----------
       coin : emoji de la monnaie (words.bulletin). Le moteur écrit 🗳️ partout ; il est
       remplacé à l'affichage par cette valeur. */
    icons: {
      coin: '🏈',
    },

    /* ---------- SCORE & ÉPOQUE ---------- */
    game: {
      startDay: 300,             // 1re case de la frise complète (J-300)
      winPopularity: 75,         // % de popularité requis à la case finale pour gagner
      presentYear: 2026,
      eventYear: 2027,           // année de l'épreuve finale (utilisée dans les prompts)
      timezone: 'America/New_York',  // fuseau du jeu (journées, semaines, notifications)
    },

    /* ---------- MONÉTISATION ----------
       Offres à vie (cumulatives) + packs de monnaie. Les ids de produits doivent exister
       à l'identique dans App Store Connect (non-consommables / consommables) et Google Play. */
    monetization: {
      currency: 'USD',                       // devise ISO 4217 des prix
      tiers: {
        basique:     { level: 1, cents: 499,  label: 'Basic',    ref: 4.99 },
        premium:     { level: 2, cents: 999,  label: 'Premium',  ref: 9.99 },
        premiumplus: { level: 3, cents: 1499, label: 'Premium+', ref: 14.99 },
      },
      iapPrefix: 'com.penguinstudio.bigheadfootball',     // → <prefix>.basique, <prefix>.premium, <prefix>.ballots100…
      packs: [
        { key: 'ballots100',  amount: 100,  cents: 99,  energy: 10 },
        { key: 'ballots500',  amount: 500,  cents: 299, energy: 30, wasCents: 495 },
        { key: 'ballots1000', amount: 1000, cents: 499, energy: 50, wasCents: 990 },
      ],
      // AdMob : ids de l'appli (« ~ ») et des blocs d'annonces (« / »). Vides = ids de TEST de Google (aucun revenu).
      // publisherId (« pub-… ») → fichier app-ads.txt du site (npm run theme:apply).
      admob: {
        publisherId: '',
        ios:     { appId: '', interstitial: '', rewarded: '', banner: '' },
        android: { appId: '', interstitial: '', rewarded: '', banner: '' },
      },
    },

    /* ---------- FONCTIONNALITÉS (true / false) ---------- */
    features: {
      multiplayer: false,    // duels en ligne + clubs : réactivé en phase 5 (duel de lancer)
      map: false,            // carte : réactivée en phase 6 (carte des 50 États)
      quiz: true,            // test « quel personnage est fait pour toi ? » (content.quiz)
      chiffrage: false,      // jeu du jour « Combien ça coûte ? » (page /chiffrage)
      story: true,           // séquences entre deux cases (content.story)
      newsTicker: true,      // bandeau d'actu parodique sur la page de campagne
      customCandidate: true, // création de son propre personnage
      unfiltered: false,     // mode « sans filtre » des débats (Moon AI)
    },

    /* ---------- NOTIFICATIONS PUSH ----------
       Bannières 2:1 (theme/assets/notif/<type>.jpg) à joindre aux notifications.
       Types possibles : dethrone, weekly, debate, chat, announce, personal. Vide = aucune image. */
    pushBanners: [],

    /* ---------- IA ----------
       Fournisseur : Moon AI (variables MOONAI_* du .env), OpenAI en secours.
       Les consignes d'écriture sont dans theme/ai.js. */
    ai: {
      newsFeeds: [            // flux RSS d'actualité (sujets du jour, bandeau HTN)
        'https://www.espn.com/espn/rss/nfl/news',
        'https://www.espn.com/espn/rss/ncf/news',
        'https://www.cbssports.com/rss/headlines/nfl/',
        'https://profootballtalk.nbcsports.com/feed/',
        'https://sports.yahoo.com/nfl/rss/',
      ],
    },
  };
});
