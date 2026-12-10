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
    locale: 'fr',

    /* ---------- MARQUE ---------- */
    brand: {
      name: 'Valmont',                       // nom affiché du jeu (écran d'accueil, titres, partages)
      wordmark: ['VAL', 'MONT'],             // logo texte en 2 morceaux (accueil desktop)
      tagline: 'Deviens la star de Valmont',
      description: 'Le jeu où tu choisis ton personnage, affrontes tes rivaux en face-à-face, gagnes des fans et vises la Grande Finale.',
      seoTitle: 'Valmont · le jeu de la star de demain',   // <title> et aperçus de partage
      keywords: 'jeu de simulation, jeu de duel, jeu humoristique, jeu mobile, jeu gratuit',
      inviteTitle: 'Rejoins-moi à Valmont !',  // aperçu du lien d'invitation (/get)
      domain: 'valmont.example.com',         // domaine de prod, sans https://
      appId: 'com.example.valmont',          // bundle iOS / applicationId Android (npm run theme:apply)
      appName: 'Valmont',                    // nom sous l'icône du téléphone
      appStoreId: '',                        // id numérique App Store (ex. '6767925062'), vide = pas encore publié
      playStoreLive: false,                  // true une fois l'appli publiée sur Google Play
      instagram: '',                         // URL du compte Instagram (bonus « rejoins-nous »), vide = masqué
      tiktok: '',
      supportEmail: 'contact@penguinstudio.fr',
      appleTeamId: '',                       // équipe Apple Developer (ex. 'AB12CD34EF'), vide = inchangé dans le projet iOS
      themeColor: '#0b1024',
      newsName: 'BFN',                       // logo de la chaîne d'info parodique du bandeau d'actu (1er morceau)…
      newsTag: 'TV',                         // …et 2e morceau, plus petit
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
      '--bg': '#0b1024',
      '--bg-soft': '#141a35',
      '--bg-card': '#181f3e',
      '--bg-elev': '#20284c',
      '--accent': '#ff6b81',
      '--accent-soft': '#ff90a3',
      '--blue': '#6aa8ff',
      '--yellow': '#ffd54f',
      '--hl': '#5b7fd6',
      '--hl-soft': '#9fb6ea',
      '--splash-bg': '#0b1024',   // fond de l'écran de chargement (= couleur de theme/assets/splash.png)
    },

    /* ---------- DÉCOR DE L'ACCUEIL (js/hq.js) ----------
       Couleurs des drapeaux / fanions (3 bandes verticales) et du 2e drapeau (fond + étoiles). */
    hq: {
      flag: ['#ffd54f', '#ff6b81', '#5b7fd6'],
      flag2: ['#20284c', '#ffd54f'],
    },

    /* ---------- VOCABULAIRE ----------
       Remplace les jetons {{clé}} de l'interface, des notifications et des prompts IA.
       Forme : 'mot' (masculin, pluriel en +s) ou { s: singulier, p: pluriel, g: 'm'|'f', v: élision }.
       Exemples d'usage dans le moteur : {{ton:candidat}}, {{la:campagne}}, {{Electeurs}}, {{de:bulletins}}. */
    words: {
      marque: { s: 'Valmont', g: 'm' },                  // nom du jeu dans les phrases
      candidat: { s: 'candidat', p: 'candidats', g: 'm' },   // le personnage que l'on joue (et ses rivaux)
      electeur: { s: 'fan', p: 'fans', g: 'm' },          // les points de score
      bulletin: { s: 'jeton', p: 'jetons', g: 'm' },       // la monnaie du jeu (packs achetables)
      campagne: { s: 'saison', p: 'saisons', g: 'f' },     // une partie complète
      election: { s: 'Grande Finale', p: 'Grandes Finales', g: 'f', v: false },   // l'épreuve finale (J-0)
      president: { s: 'star de Valmont', p: 'stars de Valmont', g: 'f' },        // le titre gagné
      elysee: { s: 'grande scène', p: 'grandes scènes', g: 'f' },               // le lieu visé
      parti: { s: 'troupe', p: 'troupes', g: 'f' },        // groupe d'un personnage (champ « party »)
      clan: { s: 'clan', p: 'clans', g: 'm' },             // équipes de joueurs (mode multijoueur)
      monument: { s: 'trophée', p: 'trophées', g: 'm' },   // objets à collectionner sur la frise
      qg: { s: 'loge', p: 'loges', g: 'f' },               // quartier général (fond de l'accueil)
      pays: { s: 'Valmont', g: 'm', v: false },            // le territoire du jeu
      sondage: { s: 'baromètre', p: 'baromètres', g: 'm' },
      debat: { s: 'duel', p: 'duels', g: 'm' },
      rival: { s: 'rival', p: 'rivaux', g: 'm' },
      programme: { s: 'répertoire', p: 'répertoires', g: 'm' },
      ligne: { s: 'style', p: 'styles', g: 'm' },          // « ta ligne » = l'identité du personnage
      gauche: { s: 'classique', p: 'classiques', g: 'm' }, // pôle négatif de l'axe
      droite: { s: 'audacieux', p: 'audacieux', g: 'm', v: true },   // pôle positif de l'axe
      axe: { s: 'axe classique-audacieux', p: 'axes', g: 'm' },
      jour: { s: 'J-', g: 'm' },                           // préfixe du compte à rebours
    },

    /* ---------- AXE (positionnement du personnage, de -100 à +100) ---------- */
    axis: {
      left:  { label: 'Classique', emoji: '🎻', color: '#6aa8ff' },
      right: { label: 'Audacieux', emoji: '🚀', color: '#ffb54f' },
    },

    /* ---------- ICÔNES ----------
       coin : emoji de la monnaie (words.bulletin). Le moteur écrit 🗳️ partout ; il est
       remplacé à l'affichage par cette valeur. */
    icons: {
      coin: '🗳️',
    },

    /* ---------- SCORE & ÉPOQUE ---------- */
    game: {
      startDay: 300,             // 1re case de la frise complète (J-300)
      winPopularity: 75,         // % de popularité requis à la case finale pour gagner
      presentYear: 2026,
      eventYear: 2027,           // année de l'épreuve finale (utilisée dans les prompts)
      timezone: 'Europe/Paris',  // fuseau du jeu (journées, semaines, notifications). Ex. 'America/New_York'
    },

    /* ---------- MONÉTISATION ----------
       Offres à vie (cumulatives) + packs de monnaie. Les ids de produits doivent exister
       à l'identique dans App Store Connect (non-consommables / consommables) et Google Play. */
    monetization: {
      currency: 'EUR',                       // devise ISO 4217 des prix (« EUR », « USD »)
      tiers: {
        basique:     { level: 1, cents: 499, label: 'Basique',  refEur: 4.99 },
        premium:     { level: 2, cents: 599, label: 'Premium',  refEur: 9.99 },
        premiumplus: { level: 3, cents: 999, label: 'Premium+', refEur: 12.99 },
      },
      iapPrefix: 'com.example.valmont',     // → <prefix>.basique, <prefix>.premium, <prefix>.ballots100…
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
      multiplayer: true,     // débats en ligne entre joueurs + clans
      map: true,             // carte des départements (classement par territoire)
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
      newsFeeds: [],          // flux RSS d'actualité (sujets du jour), vide = aucun
    },
  };
});
