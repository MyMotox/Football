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
      wordmark: ['BIG HEAD', 'FOOTBALL'],
      sideLogo: true,                        // ordinateur : logo + nom (blanc, contour noir) de chaque côté du cadre    // logo texte en 2 morceaux (accueil desktop)
      tagline: 'From Friday nights to the Championship',
      description: 'The football career game: start in high school, shine in college, survive the draft, go pro and win the Championship. Trash talk, throw-off duels and big-headed parody stars.',
      seoTitle: 'Big Head Football · the football career game',   // <title> et aperçus de partage
      keywords: 'football game, football career game, football manager, parody football game, free mobile game, trash talk game',
      inviteTitle: 'Join me in Big Head Football!',  // aperçu du lien d'invitation (/get)
      domain: 'bhfootball.vercel.app',         // domaine de prod, sans https://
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
      newsTag: 'TV',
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
    // Musique de fond plus discrète : 40 % du réglage du joueur.
    audio: { music: 0.4 },

    features: {
      multiplayer: true,     // duels de lancer en ligne (theme/duel.js) + clubs
      map: true,             // carte des 50 États (theme/map.js → GAME_MAP)
      quiz: true,            // test « quel personnage est fait pour toi ? » (content.quiz)
      chiffrage: false,      // jeu du jour « Combien ça coûte ? » (page /chiffrage)
      story: true,           // séquences entre deux cases (content.story)
      newsTicker: true,      // bandeau d'actu parodique sur la page de campagne
      customCandidate: true, // création de son propre personnage
      unfiltered: true,      // mode « sans filtre » (dialogues, appels, Trash Talk) : Mistral (MISTRAL_API_KEY)
      calls: true,           // cases « Coup de fil » de la frise (appel vidéo, OpenAI Realtime)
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

    /* ---------- Code du jeu ----------
       Duel de lancer : remplace les face-à-face (frise, finale) et l'onglet Duels du Multijoueur.
       theme/duel-core.js = règles partagées avec le serveur (theme/server/index.js). */
    code: {
      scripts: ['theme/duel-core.js', 'theme/duel.js', 'theme/map.js'],
      styles: ['theme/duel.css', 'theme/map.css'],
    },

    /* ---------- Textes du moteur remplacés ----------
       Clé = texte source exact du moteur (français, tel qu'il est passé à L()) ; valeur = texte du jeu.
       Prioritaire sur js/lang/en.js. Sert surtout aux mini-jeux, dont le moteur parle d'élections. */
    texts: {
      // Card Rip
      "Votez pour moi": "Big Head Energy",
      "<div class=\"mgp-tag mgp-tag-own\">TON AFFICHE</div>": "<div class=\"mgp-tag mgp-tag-own\">YOUR CARD</div>",
      "✓ COLLÉE": "✓ SAVED",
      "<div class=\"mgp-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quitter\">‹</button><div class=\"mgp-time\">⏱️ <span class=\"mgp-time-num\">30</span>s</div><div class=\"mgp-timer\"><i class=\"mgp-timer-fill\"></i></div><div class=\"mgp-score\">👤 <span class=\"mgp-score-num\">0</span></div></div><div class=\"mgp-stage\">{0}</div><div class=\"mgp-hint\"><span>↖️↗️ Arrache les adversaires</span><span>➡️ Garde les tiens</span></div><div class=\"mgp-countdown\" hidden><span class=\"mgp-cd-num\"></span><span class=\"mgp-cd-sub\">Prêt…</span></div>": "<div class=\"mgp-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quit\">‹</button><div class=\"mgp-time\">⏱️ <span class=\"mgp-time-num\">30</span>s</div><div class=\"mgp-timer\"><i class=\"mgp-timer-fill\"></i></div><div class=\"mgp-score\">👤 <span class=\"mgp-score-num\">0</span></div></div><div class=\"mgp-stage\">{0}</div><div class=\"mgp-hint\"><span>↖️↗️ Rip your rivals' cards</span><span>➡️ Keep yours</span></div><div class=\"mgp-countdown\" hidden><span class=\"mgp-cd-num\"></span><span class=\"mgp-cd-sub\">Ready…</span></div>",
      // Halftime Speech (lignes de secours, sans IA)
      "Chers amis, ce soir nous écrivons une nouvelle page de notre histoire.": "Listen up! Thirty minutes. That's all that stands between us and history.",
      "Bonsoir à toutes et à tous, merci d'être venus si nombreux ce soir.": "Okay guys… good first half. Well, okay first half. Let's keep going.",
      "On m'a dit qu'il y aurait un buffet, alors faisons vite !": "Honestly? I'd rather be at the buffet. Let's make this quick.",
      "Alors le jour J, levez-vous, venez nombreux, et rendons à cette ville sa fierté !": "So we go out there, we hit harder, and we take this game back. TOGETHER!",
      "Voilà, en gros, c'est à peu près tout ce que je voulais dire.": "So yeah… that's about it. Go… play football, I guess.",
      "Et si je perds, promis, je pars vivre à l'étranger !": "And if we lose, hey, at least the hot dogs were good!",
      "Car notre projet, c'est le talent récompensé et un public qui vibre à chaque instant.": "They blitz every down: one quick pass and we're gone. We've got this!",
      "Il faut, comment dire, faire des choses, plein de choses, vous voyez l'idée.": "We need to, like, run the plays better. All the plays. You get the idea.",
      "Je propose des billets gratuits ET des cachets doublés, c'est mathématique !": "New plan: trick play on every single down. It's simple math!",
      "La salle applaudit… ou lance des tomates": "The locker room roars… or throws towels",
      // Hot Take Desk
      "le prix du pain": "the overtime rules",
      "<div class=\"mgm-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quitter\">‹</button><div class=\"mgm-brand\">✊ La manif</div><div class=\"mgm-round\">Tour <span class=\"mgm-round-num\">1</span>/{0}</div><div class=\"mgm-score\">👤 <span class=\"mgm-score-num\">0</span></div></div><div class=\"mgm-stage\" id=\"mgm-stage\"></div>": "<div class=\"mgm-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quit\">‹</button><div class=\"mgm-brand\">🔥 Hot Take Desk</div><div class=\"mgm-round\">Round <span class=\"mgm-round-num\">1</span>/{0}</div><div class=\"mgm-score\">👤 <span class=\"mgm-score-num\">0</span></div></div><div class=\"mgm-stage\" id=\"mgm-stage\"></div>",
      "<div class=\"mgm-loading\"><div class=\"mgm-loading-ico\">📣</div>Les syndicats préparent le cortège…</div>": "<div class=\"mgm-loading\"><div class=\"mgm-loading-ico\">📣</div>The producers are picking today's hot takes…</div>",
      "<div class=\"mgm-cause\"><div class=\"mgm-cause-kicker\">📣 Appel à manifester</div><div class=\"mgm-cause-text\">«&nbsp;{0}&nbsp;»</div><div class=\"mgm-cause-q\">Tu défiles pour ou contre&nbsp;?</div><div class=\"mgm-sides\"><button type=\"button\" class=\"mgm-side pour\" data-side=\"pour\"><span>✊</span>POUR</button><button type=\"button\" class=\"mgm-side contre\" data-side=\"contre\"><span>✋</span>CONTRE</button></div></div>": "<div class=\"mgm-cause\"><div class=\"mgm-cause-kicker\">🔥 Today's hot take</div><div class=\"mgm-cause-text\">“&nbsp;{0}&nbsp;”</div><div class=\"mgm-cause-q\">Are you for or against?</div><div class=\"mgm-sides\"><button type=\"button\" class=\"mgm-side pour\" data-side=\"pour\"><span>✊</span>FOR</button><button type=\"button\" class=\"mgm-side contre\" data-side=\"contre\"><span>✋</span>AGAINST</button></div></div>",
      "\" placeholder=\"Écris ton slogan…\" autocomplete=\"off\" autocorrect=\"off\" spellcheck=\"false\"></textarea>": "\" placeholder=\"Write your take…\" autocomplete=\"off\" autocorrect=\"off\" spellcheck=\"false\"></textarea>",
      "<div class=\"mgm-palette-label\">Autocollants <small>(2 max · glisse-les sur le carton)</small></div>": "<div class=\"mgm-palette-label\">Stickers <small>(2 max · drag them onto the card)</small></div>",
      "</span><button type=\"button\" class=\"mgm-send\" id=\"mgm-send\">Brandir ! 📢</button></div>": "</span><button type=\"button\" class=\"mgm-send\" id=\"mgm-send\">On air! 🎙️</button></div>",
      "Un panneau vide ?!": "A blank card?!",
      "Brandir un carton vierge, c'est audacieux… mais personne n'a compris.": "Holding up a blank card on live TV is bold… but nobody got it.",
      "On lâche rien !": "Facts!",
      "Le cortège reprend ton slogan en chœur.": "The studio crowd chants your take.",
      "Tous ensemble !": "Say it louder!",
      "Hors sujet !": "Cold take!",
      "Dégage !": "Change the channel!",
      " manifestants selon les organisateurs · ": " viewers according to HTN · ",
      " selon la police</div>": " according to the ratings people</div>",
      "Manif suivante →": "Next take →",
      "Écris ton slogan sur la pancarte": "Write your take on the desk card",
      // Under the Cap
      "BUDGET BOUCLÉ": "UNDER THE CAP",
      "<div class=\"mgb-res-kicker\">BILAN DU BUDGET</div>": "<div class=\"mgb-res-kicker\">CAP REPORT</div>",
      "Valider le budget ✓": "Lock in the moves ✓",
      "<div class=\"mgb-g-sub\">Objectif : passer sous <b>3 %</b></div>": "<div class=\"mgb-g-sub\">Goal: less than <b>3%</b> over the cap</div>",
      "On te demande de trouver des économies": "You're over the cap: find savings",
      "Coche des mesures pour les trouver": "Check off moves to find them",
      "Termine avec une dette sous 3 %": "Finish less than 3% over the cap",
      // Air Pressure
      "<div class=\"mgu-table\"><div class=\"mgu-sheet\"></div><div class=\"mgu-pen\"></div><span class=\"mgu-tag\">ASSESSEUR</span></div>": "<div class=\"mgu-table\"><div class=\"mgu-sheet\"></div><div class=\"mgu-pen\"></div><span class=\"mgu-tag\">REF</span></div>",
      "<button class=\"mgu-env\" id=\"mgu-env\" type=\"button\" aria-label=\"Glisser {{le:bulletin}} dans l'urne\">": "<button class=\"mgu-env\" id=\"mgu-env\" type=\"button\" aria-label=\"Let some air out of {{the:bulletin}}\">",
      "<span class=\"mgu-env-k\">{{ELECTIONS}} ANTICIPÉES</span><span class=\"mgu-env-name\" id=\"mgu-env-name\"></span><span class=\"mgu-env-flag\"></span>": "<span class=\"mgu-env-k\">OFFICIAL GAME BALL</span><span class=\"mgu-env-name\" id=\"mgu-env-name\"></span><span class=\"mgu-env-flag\"></span>",
      "<div class=\"mgu-hint\">👆 Tape {{le:bulletin}} à toute vitesse… mais jamais quand il regarde !</div>": "<div class=\"mgu-hint\">👆 Tap {{the:bulletin}} to let the air out… but never while he's looking!</div>",
      "A voté !": "Pssst…",
      "MONSIEUR ! Qu'est-ce que vous faites ?!": "HEY! What are you doing with that needle?!",
      "<div class=\"mgu-end-s\">L'assesseur t'a vu glisser {0}. Urne annulée, gains perdus.</div>": "<div class=\"mgu-end-s\">The ref saw you deflate {0}. Game balls confiscated, winnings lost.</div>",
      "<div class=\"mgu-end-ico\">🗳️</div><div class=\"mgu-end-t\">Dépouillement</div>": "<div class=\"mgu-end-ico\">🏈</div><div class=\"mgu-end-t\">Ball check</div>",
      "<div class=\"mgu-end-s\">{0} glissé{1} sans te faire voir.</div>": "<div class=\"mgu-end-s\">{0} deflated without getting caught.</div>",
      "Tape {{le:bulletin}} pour le glisser dans l'urne": "Tap {{the:bulletin}} to let the air out",
      // Pocket Escape
      "Écarte-toi !": "Sidestep!",
      "Pas mal esquivé": "Nice footwork",
      "Omelette géante": "Total pancake",
      "<div class=\"mgu-end-s\"><b>{0}</b> esquive{1} sur {2} lancers.</div>": "<div class=\"mgu-end-s\"><b>{0}</b> dodge{1} out of {2} rushers.</div>",
      // Écran de résultat
      "L'opinion vous suit": "The fans are with you",
      "L'opinion s'éloigne": "The fans are drifting away",
      // Carte des 50 États
      "<b>La carte de France</b> 🇫🇷<br>C'est là que tu dépenses {{tes:bulletins}}. Touche « Carte » !": "<b>The Fan Map</b> 🇺🇸<br>This is where you spend {{your:bulletins}}. Tap “Map”!",
      "<b>Touche un département</b> pour y voter 🗳️ : il prend la couleur {{du:candidat}} en tête. La carte est partagée par tous les joueurs !": "<b>Tap a state</b> to rally fans for your team 🏈: it takes the color of the team with the most support. The map is shared by all players!",
      "<b>Chaque lundi, la carte repart à zéro</b> ⏳<br>{{Le:candidat}} qui gagne le plus de départements remporte la semaine. Indique ton département 🏠 : on te préviendra si {{ton:candidat}} s'y fait détrôner.": "<b>Every Monday, the map resets</b> ⏳<br>The team holding the most states wins the week, and every fan who rallied for it gets bonus {{bulletins}}.",
      "🗺️ : chaque {{bulletin}} donne une voix à {{un:candidat}} dans un département.": "🗺️: each {{bulletin}} rallies fans for your team in a state.",
      "couleur {{du:candidat}} en tête": "color of the team with the most support",
      ". Fais gagner ton favori !": ". Help your team win!",
      "{{Les:bulletins}} servent à <strong>voter sur la carte de France</strong> 🗺️ et à <strong>colorer les départements</strong> pour faire <strong>gagner {{ton:candidat}} favori</strong>&nbsp;!": "{{Bulletins}} are used to <strong>rally fans on the map</strong> 🗺️ and <strong>paint the states</strong> in <strong>your team’s colors</strong>!",
      "<span>🗺️</span><span><strong>Ton département</strong> : sois prévenu·e si {{ton:candidat}} s'y fait détrôner.</span>": "<span>🏈</span><span><strong>Duels</strong>: get notified when someone takes on your challenge.</span>",
      "<span>🎤</span><span><strong>{{Debats}} multijoueur programmés</strong> : sois prévenu·e juste avant que ça commence.</span>": "",
      "<strong>Map</strong>: the home region you <em>optionally</em> pick and the {{candidat}} you support there": "<strong>Fan Map</strong>: the team you support and the footballs you send to each state",
      "Notify you when your pick loses first place in your region and show weekly results. Never visible to other players; you can leave it blank": "Color the states and show the weekly results. Only team and state totals are shown to other players",
      "<strong>Carte de France</strong> : le département d'origine que vous indiquez <em>facultativement</em> et {{le:candidat}} que vous y soutenez": "<strong>Carte des fans</strong> : l'équipe que vous soutenez et les footballs que vous envoyez dans chaque État",
      "Vous prévenir si votre {{candidat}} perd la première place dans votre département et afficher son résultat de la semaine. Jamais visible par les autres joueurs ; vous pouvez ne rien indiquer": "Colorer les États et afficher les résultats de la semaine. Seuls les totaux par équipe et par État sont visibles par les autres joueurs",
      "Les votes de": "The footballs of",
    },
  };
});
