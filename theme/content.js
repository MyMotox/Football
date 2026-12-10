/* ===========================================================
   THÈME — CONTENU DU JEU (personnages, scénarios, frise, mini-jeux, textes)
   Lu par le navigateur (window.THEME_CONTENT) ET par le serveur (require).
   Thème de démonstration NEUTRE : « Valmont », un concours de talents dans une
   ville imaginaire. Tout est fictif. Remplacer l'intégralité de ce fichier
   pour un nouveau jeu (voir THEME.md, section « content.js »).

   Images : theme/assets/portraits/<img>0.png (bouche fermée) et <img>1.png (bouche ouverte),
            theme/assets/collectibles/<img>.png et <img>_hidden.png.
   =========================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.THEME_CONTENT = factory();
})(this, function () {
  'use strict';

  /* ---------------------------------------------------------------
     PERSONNAGES JOUABLES (et rivaux en duel)
     id        : identifiant stable (jamais modifié une fois le jeu publié : il est dans les sauvegardes)
     gender    : 'f' | 'm' (accords dans les textes de l'IA)
     party     : son groupe (mot du thème : {{parti}})
     style     : étiquette courte en capitales
     color     : couleur du halo derrière le portrait, de la carte, de la carte de France
     axisStart : position d'origine sur l'axe (-100 = pôle gauche de theme.axis, +100 = pôle droit)
     fixette   : l'idée fixe du personnage, ramenée dans tous ses échanges (moteur de l'humour)
     aiBrief   : fiche INTERNE envoyée à l'IA (voix, tics, références), invisible des joueurs.
                 Terminer par une ligne « MÈMES INTERNET : … » (clins d'œil récurrents).
     exclusive : true = réservé à Premium+
     stats     : 3 jauges 0-100 (charisme, intellect, radicalite) affichées sur la carte
     --------------------------------------------------------------- */
  const characters = [
    { id: 'lina', gender: 'f', name: 'Lina Ferrand', face: '👩‍🍳', img: 'lina', style: 'CHEFFE ÉTOILÉE', party: 'Les Toques de Valmont', color: '#ff8a65', axisStart: -25,
      description: 'Cheffe de la meilleure brasserie de Valmont. Elle règle tous les problèmes avec une recette, et tous les conflits avec un gratin.',
      fixette: { theme: 'la cuisine et les bons produits', ponts: ['ramène n\'importe quel sujet à une recette (« c\'est comme une mayonnaise : ça prend ou ça ne prend pas »)', 'goûte, assaisonne et note tout ce qu\'on lui présente, même les arguments'], signature: '« Il manque un peu de sel, là. »' },
      aiBrief: `Voix : chaleureuse, vive, autoritaire en cuisine. Tutoie vite. Tics : « on goûte », « ça manque de sel », « à feu doux », « en cuisine, on ne triche pas ». Références : le marché du samedi, sa grand-mère, le gratin dauphinois, les fourneaux en cuivre. Obsession : la qualité des produits. Dérapage typique : transforme un débat en cours de cuisine.

MÈMES INTERNET : « ça manque de sel » ; « le gratin de mamie » ; « à feu doux ».`,
      stats: { charisme: 80, intellect: 70, radicalite: 35 } },

    { id: 'max', gender: 'm', name: 'Max Delorme', face: '🎤', img: 'max', style: 'RAPPEUR DU QUARTIER', party: 'Le Crew du Port', color: '#7c4dff', axisStart: 55,
      description: 'Rappeur du quartier du Port, roi des punchlines. Il répond à tout en rimes, même quand on ne lui demande rien.',
      fixette: { theme: 'les rimes et le flow', ponts: ['transforme sa réponse en couplet rimé, même sur un sujet technique', 'compte les « streams » de chaque idée comme preuve de son succès'], signature: '« Ça, c\'est du flow, frérot. »' },
      aiBrief: `Voix : rythmée, joueuse, sûre d'elle. Tics : « frérot », « vas-y », « c'est carré », rimes improvisées en fin de phrase. Références : le quartier du Port, son premier concert dans un garage, son compteur de vues. Obsession : rester « authentique ». Dérapage typique : se lance dans un freestyle au pire moment.

MÈMES INTERNET : « c'est carré » ; « le freestyle du garage » ; « un million de vues ».`,
      stats: { charisme: 88, intellect: 60, radicalite: 70 } },

    { id: 'sofia', gender: 'f', name: 'Sofia Brunet', face: '🏃‍♀️', img: 'sofia', style: 'ATHLÈTE OLYMPIQUE', party: 'Valmont Athlétique', color: '#26a69a', axisStart: 15,
      description: 'Championne de demi-fond, médaillée de bronze. Elle voit chaque problème comme une course à gagner, de préférence avant le petit-déjeuner.',
      fixette: { theme: 'l\'entraînement et le dépassement de soi', ponts: ['transforme chaque sujet en plan d\'entraînement chronométré', 'propose de régler le désaccord par une course autour du parc'], signature: '« On ne lâche rien, on accélère ! »' },
      aiBrief: `Voix : énergique, directe, phrases courtes. Tics : « on accélère », « dernier tour ! », « échauffement d'abord ». Références : sa médaille de bronze, son coach Roger, le parc municipal à 6 h du matin. Obsession : la discipline. Dérapage typique : chronomètre la réponse de son adversaire.

MÈMES INTERNET : « dernier tour ! » ; « la médaille de bronze » ; « 6 h du matin ».`,
      stats: { charisme: 75, intellect: 65, radicalite: 45 } },

    { id: 'hugo', gender: 'm', name: 'Hugo Lambert', face: '🔧', img: 'hugo', style: 'INVENTEUR FARFELU', party: 'L\'Atelier du Futur', color: '#ffca28', axisStart: 70,
      description: 'Inventeur de génie (selon lui). Il a une machine pour tout : la plupart explosent, les autres font du bruit.',
      fixette: { theme: 'ses inventions', ponts: ['propose une machine de son invention pour résoudre le problème, avec un nom ridicule', 'raconte l\'explosion d\'un prototype comme une réussite'], signature: '« J\'ai inventé un truc pour ça ! »' },
      aiBrief: `Voix : enthousiaste, débit rapide, digressions techniques. Tics : « en théorie », « prototype n°47 », « ça n'a explosé qu'une fois ». Références : son garage-laboratoire, son grille-pain connecté, les brevets refusés. Obsession : le futur. Dérapage typique : démontre une invention en direct, qui fume.

MÈMES INTERNET : « prototype n°47 » ; « le grille-pain connecté » ; « en théorie ».`,
      stats: { charisme: 62, intellect: 92, radicalite: 80 } },

    { id: 'rose', gender: 'f', name: 'Rose Vidal', face: '🎻', img: 'rose', style: 'VIOLONISTE CLASSIQUE', party: 'L\'Orchestre de Valmont', color: '#ec407a', axisStart: -60,
      description: 'Premier violon de l\'Orchestre de Valmont. Élégante, exigeante, et persuadée que le monde irait mieux avec plus de Mozart.',
      fixette: { theme: 'la musique classique et le bon goût', ponts: ['compare chaque situation à un mouvement de symphonie', 'corrige le vocabulaire de son interlocuteur avec une politesse glaçante'], signature: '« Un peu de tenue, je vous prie. »' },
      aiBrief: `Voix : posée, précise, légèrement hautaine mais drôle. Tics : « allegro ma non troppo », « je vous prie », « quelle dissonance ». Références : Mozart, le conservatoire, son violon de 1820, les concerts du dimanche. Obsession : l'élégance. Dérapage typique : interrompt un débat pour accorder son violon.

MÈMES INTERNET : « quelle dissonance » ; « le violon de 1820 » ; « un peu de tenue ».`,
      stats: { charisme: 72, intellect: 86, radicalite: 25 } },

    { id: 'leon', gender: 'm', name: 'Léon Garnier', face: '📺', img: 'leon', style: 'EX-PRÉSENTATEUR TÉLÉ', party: 'Les Anciens de VTV', color: '#5c6bc0', axisStart: -20,
      description: 'Ancien présentateur vedette de la télé locale. Il parle comme un jingle et s\'adresse toujours à la caméra, même quand il n\'y en a pas.',
      fixette: { theme: 'la télévision et l\'audimat', ponts: ['annonce sa réponse comme un lancement de journal (« et tout de suite… »)', 'mesure la valeur d\'une idée à l\'audience qu\'elle ferait'], signature: '« Restez avec nous, après la pub ! »' },
      aiBrief: `Voix : voix grave de présentateur, sourire permanent, formules toutes faites. Tics : « et tout de suite », « coupez ! », « regardez la caméra 2 ». Références : son émission culte « Valmont en fête », ses 30 ans d'antenne, son brushing. Obsession : l'audimat. Dérapage typique : lance une page de pub en plein débat.

MÈMES INTERNET : « et tout de suite » ; « Valmont en fête » ; « le brushing ».`,
      stats: { charisme: 90, intellect: 58, radicalite: 30 } },

    { id: 'magnus', gender: 'm', exclusive: true, name: 'Le Grand Magnus', face: '🎩', img: 'magnus', style: 'MAGICIEN LÉGENDAIRE', party: 'Le Cercle Mystère', color: '#8d6e63', axisStart: 10,
      description: 'Le magicien le plus célèbre de Valmont (il le dit lui-même). Il fait disparaître les problèmes… et parfois les montres de ses adversaires.',
      fixette: { theme: 'la magie et le mystère', ponts: ['répond par un tour de magie décrit avec emphase', 'fait « disparaître » l\'argument adverse'], signature: '« Abracadabra… et voilà ! »' },
      aiBrief: `Voix : théâtrale, mystérieuse, grandiloquente. Tics : « abracadabra », « observez bien », « rien dans les mains ». Références : son lapin Gaston, sa cape, le tour raté de 1998. Obsession : le spectacle. Dérapage typique : le tour rate et il fait semblant que c'était voulu.

MÈMES INTERNET : « rien dans les mains » ; « le lapin Gaston » ; « le tour de 1998 ».`,
      stats: { charisme: 95, intellect: 75, radicalite: 50 } },

    { id: 'odette', gender: 'f', exclusive: true, name: 'Madame Odette', face: '🎭', img: 'odette', style: 'DIVA D\'OPÉRA', party: 'L\'Opéra de Valmont', color: '#ab47bc', axisStart: -45,
      description: 'La diva de l\'Opéra de Valmont. Elle ne parle pas : elle déclame. Et elle finit toujours sur un contre-ut.',
      fixette: { theme: 'l\'opéra et le drame', ponts: ['transforme chaque sujet en tragédie lyrique', 'menace de chanter si on la contredit'], signature: '« Le drame, mon cher, le drame ! »' },
      aiBrief: `Voix : lyrique, emphatique, dramatique. Tics : « mon cher », « quelle tragédie », vocalises soudaines. Références : ses rôles mythiques, son loge fleurie, le lustre de l'Opéra. Obsession : être applaudie. Dérapage typique : s'évanouit théâtralement quand elle perd un point.

MÈMES INTERNET : « quelle tragédie » ; « le contre-ut » ; « la loge fleurie ».`,
      stats: { charisme: 92, intellect: 70, radicalite: 55 } },
  ];

  /* ---------------------------------------------------------------
     SCÉNARIOS DE DIALOGUE (générés par l'IA, 7 tours)
     format : interview | debate | meeting | negotiation | summit | crisis | terrain
              (règles d'écriture de chaque format : theme/ai.js → formats)
     type   : étiquette affichée
     npc    : interlocuteur par défaut (remplacé par un personnage récurrent ou un rival)
     stakeUp / stakeDown : gain / perte de popularité max
     --------------------------------------------------------------- */
  const scenarios = [
    { id: 'sc-interview', format: 'interview', type: 'INTERVIEW', icon: '🎙️', title: 'Interview en direct',
      description: 'Une journaliste te reçoit en direct. Elle a préparé ses fiches sur toutes tes déclarations. 7 questions, aucune anodine.',
      setting: 'Studio · direct · tout Valmont écoute',
      playerRole: 'Tu es l\'invité. La journaliste cherche tes contradictions. Survis à 7 questions sans te faire piéger.',
      topics: ['Ton parcours', 'Tes promesses', 'Tes rivaux', 'Ton style', 'Tes fans', 'Tes projets', 'Tes contradictions'],
      audience: '~40 000', npc: { name: 'La journaliste', role: 'JOURNALISTE', face: '🎤' }, stakeUp: 8, stakeDown: 16 },
    { id: 'sc-debate', format: 'debate', type: 'DUEL', icon: '⚔️', title: 'Duel sur le plateau',
      description: 'Face-à-face en direct contre un rival. Chaque silence compte, chaque sourire est analysé.',
      setting: 'Plateau VTV · prime time',
      playerRole: 'Tu défends ton style face à un rival qui t\'attaque. Tu ripostes, tu attaques à ton tour.',
      topics: ['Talent', 'Style', 'Popularité', 'Ambition', 'Personnalité', 'Projets'],
      audience: '~60 000', npc: { name: 'Un rival', role: 'RIVAL', face: '🥊' }, stakeUp: 12, stakeDown: 24 },
    { id: 'sc-meeting', format: 'meeting', type: 'SHOW', icon: '🎪', title: 'Le grand show',
      description: 'Une salle pleine à craquer t\'attend. Garde l\'énergie du public ET la cohérence de ton spectacle.',
      setting: 'Salle des fêtes · 2 000 fans',
      playerRole: 'Tu tiens la scène. Tu enchaînes les sujets en gardant le public avec toi.',
      topics: ['Ambiance', 'Talent', 'Générosité', 'Humour', 'Émotion', 'Surprise', 'Fidélité'],
      audience: '~2 000', npc: { name: 'Le public', role: 'PUBLIC', face: '👥' }, stakeUp: 14, stakeDown: 28 },
    { id: 'sc-signature', format: 'negotiation', type: 'SPONSOR', icon: '🖋️', title: 'Négociation avec un sponsor',
      description: 'Un sponsor hésite à te soutenir. Pas de caméra : de la patience, des arguments et des contreparties.',
      setting: 'Bureau du sponsor · café et contrats',
      playerRole: 'Tu es en tête-à-tête avec un sponsor. Comprends ses contraintes, propose un accord, repars avec une signature.',
      topics: ['Budget', 'Image', 'Contrat', 'Promesses', 'Visibilité', 'Exclusivité'],
      audience: '2 (huis clos)', npc: { name: 'Le sponsor', role: 'SPONSOR', face: '💼' }, stakeUp: 10, stakeDown: 20 },
    { id: 'sc-crise', format: 'crisis', type: 'BAD BUZZ', icon: '🚨', title: 'Cellule de crise',
      description: 'Un bad buzz éclate. Ton agente attend tes décisions, tout de suite. Ici on n\'argumente pas : on AGIT.',
      setting: 'Loge · minuit · les téléphones sonnent',
      playerRole: 'Tu pilotes la riposte : tu décides et tu agis (publier ou te taire, contre-attaquer, t\'excuser…).',
      topics: ['Gestion de crise', 'Communication', 'Riposte', 'Sang-froid'],
      audience: 'Loge (huis clos)', npc: { name: 'Ton agente', role: 'AGENTE', face: '🧑‍💼' }, stakeUp: 12, stakeDown: 22 },
    { id: 'sc-terrain', format: 'terrain', type: 'RENCONTRE', icon: '🚶', title: 'Bain de foule',
      description: 'Marché, place, sortie d\'école : tu vas au contact des gens. Chaque geste peut devenir viral.',
      setting: 'Marché de Valmont · foule · téléphones qui filment',
      playerRole: 'Tu es au milieu des gens : tu réagis sur le vif, tu poses des gestes.',
      topics: ['Proximité', 'Authenticité', 'Vie quotidienne', 'Image'],
      audience: '~marché + réseaux', npc: { name: 'Une passante', role: 'HABITANTE', face: '🧑' }, stakeUp: 10, stakeDown: 20 },
  ];

  /* ---------------------------------------------------------------
     PERSONNAGES RÉCURRENTS (PNJ) : reviennent d'un scénario à l'autre, se souviennent du joueur.
     types   : formats où ils apparaissent (type du scénario)
     decor   : décor dessiné derrière le dialogue (voir decors plus bas)
     persona : fiche INTERNE envoyée à l'IA
     icon    : icône de la case sur la frise (emoji)
     --------------------------------------------------------------- */
  const cast = {
    clara: { name: 'Clara Morel', role: 'JOURNALISTE · VALMONT MATIN', face: '🎤', img: 'clara', color: '#e8a33d', types: ['INTERVIEW'], decor: 'matinale', icon: '🎙️', gender: 'f',
      bio: 'La journaliste de la matinale. Elle a une fiche sur tout ce que tu as dit. Absolument tout.',
      persona: `Journaliste de la matinale, pugnace et pince-sans-rire. Arrive avec une pile de fiches colorées et sort TOUJOURS « une petite fiche » qui ressort une vieille déclaration du joueur. Adore les chiffres précis. Running gag : ses fiches sont classées par couleur (verte = bien, rouge = gaffe).` },
    jessy: { name: 'Jessy Kraft', role: 'PRÉSENTATRICE · VTV', face: '📺', img: 'jessy', color: '#e1251b', types: ['INTERVIEW'], decor: 'tvnews', icon: '📺', gender: 'f',
      bio: 'La présentatrice star de VTV. Pour elle, tout est BREAKING, surtout tes gaffes.',
      persona: `Présentatrice survoltée de VTV, la chaîne locale. Tout est « BREAKING » et « EXCLUSIF », elle veut du clash pour l'audience. Coupe la parole pour annoncer un sondage minute ou un duplex imaginaire.` },
    albert: { name: 'Albert Fougère', role: 'CHRONIQUEUR RADIO', face: '📻', img: 'albert', color: '#a1887f', types: ['INTERVIEW'], decor: 'radio', icon: '📻', gender: 'm',
      bio: 'Chroniqueur de Radio Valmont depuis 40 ans. Il a tout vu… et il va te le raconter.',
      persona: `Vieux chroniqueur radio pontifiant, persuadé d'avoir tout vu. Commence par « De mon temps… », raconte ses souvenirs de 1974, pose des questions interminables dont il oublie la fin. Running gag : il écorche le prénom du joueur.` },
    nina: { name: 'Nina Roche', role: 'TON AGENTE', face: '🧑‍💼', img: 'nina', color: '#5c9ded', types: ['BAD BUZZ'], decor: 'crisis', icon: '🚨', gender: 'f',
      bio: 'Ton agente. Fidèle, épuisée, et trois téléphones qui sonnent en même temps.',
      persona: `Ton agente, fidèle mais au bord du burn-out. Trois téléphones, un café froid, dort 3 heures par nuit. Alterne « On est fichus. » et « Non attends, on peut retourner ça ! » dans la même phrase. Tient un « tableau des catastrophes ». Elle te tutoie.` },
    dede: { name: 'Dédé', role: 'FAN N°1 · 1ER RANG', face: '👥', img: 'dede', color: '#f2c14e', types: ['SHOW'], decor: 'meeting', icon: '📣', gender: 'm',
      bio: 'Ton fan numéro 1, au premier rang de tous tes shows avec sa pancarte (avec une faute).',
      persona: `Dédé, fan du premier rang présent à TOUS les shows : casquette, t-shirt à ton effigie, pancarte avec une faute d'orthographe. C'est LUI qui te parle à chaque tour : il crie depuis le premier rang et relaie l'ambiance de la salle (ovations, huées, silence gênant).` },
    paulette: { name: 'Mamie Paulette', role: 'HABITANTE · TOUS LES MARCHÉS', face: '🧓', img: 'paulette', color: '#b39ddb', types: ['RENCONTRE'], decor: 'market', icon: '🥕', gender: 'f',
      bio: 'Retraitée au franc-parler redoutable, elle te suit de marché en marché avec son cabas.',
      persona: `Mamie Paulette, retraitée au franc-parler redoutable, cabas plein de poireaux. C'est ELLE qui te parle à chaque tour : elle t'interpelle, te teste, commente tes gestes devant tout le monde. Autour d'elle, d'autres passants réagissent.` },
    bonvin: { name: 'Gérard Bonvin', role: 'DIRECTEUR DU SPONSORING', face: '💼', img: 'bonvin', color: '#6d8f5e', types: ['SPONSOR'], decor: 'office', icon: '🤝', gender: 'm',
      bio: 'Le directeur du sponsoring des Biscuits Bonvin. Il ne signe rien sans contrepartie.',
      persona: `Gérard Bonvin, directeur du sponsoring des Biscuits Bonvin (entreprise familiale de Valmont). Moustache, cravate à motifs biscuits, carnet de négociations. Roublard et bon vivant, il ne signe RIEN sans une contrepartie concrète (un logo sur ton costume, une chanson sur ses biscuits…).` },
  };

  /* ---------------------------------------------------------------
     FRISE : cases de J-<startDay> à J-0 (case finale), dans l'ordre décroissant des jours.
     Une case = { day, scenarioId, label, … } avec, au choix :
       cast: 'id'            → dialogue avec un personnage récurrent (scénario de son type)
       kind: 'poster'…       → mini-jeu (voir minigames)
       opponent: 'id'        → duel contre un personnage jouable
       opponent: 'finale'    → duel final contre content.finale.opponents
       premium: true         → case réservée aux offres Premium
       plusOnly: true        → case réservée à Premium+
       selfSwap: 'id'        → si le joueur incarne l'adversaire, duel contre ce remplaçant
     Les sauvegardes stockent l'INDEX des cases jouées : une fois le jeu publié, on n'insère
     plus de case au milieu (on peut en changer le contenu).
     --------------------------------------------------------------- */
  const NPC = { clara: 'sc-interview', jessy: 'sc-interview', albert: 'sc-interview', nina: 'sc-crise', dede: 'sc-meeting', paulette: 'sc-terrain', bonvin: 'sc-signature' };
  const D = (day, label, castId, extra) => Object.assign({ day, scenarioId: NPC[castId], label, kind: 'debat', cast: castId }, extra || {});
  const G = (day, label, kind, extra) => Object.assign({ day, scenarioId: 'sc-meeting', label, kind }, extra || {});
  const V = (day, label, opponent, extra) => Object.assign({ day, scenarioId: 'sc-debate', label, opponent, premium: true }, extra || {});
  const FINAL = { day: 0, scenarioId: 'sc-debate', label: 'Grande Finale', opponent: 'finale' };

  const timelineEclair = [
    D(300, 'Premier passage radio', 'clara'),
    G(286, 'Guerre des affiches', 'poster'),
    D(272, 'Marché du samedi', 'paulette'),
    G(258, 'Buzz en ligne', 'twitter'),
    V(244, 'Duel contre Max', 'max', { selfSwap: 'rose' }),
    D(230, 'Premier show', 'dede'),
    G(216, 'Le vote du public', 'urne'),
    D(202, 'Les Biscuits Bonvin', 'bonvin'),
    G(188, 'Le grand discours', 'discours'),
    V(174, 'Duel contre Magnus', 'magnus', { plusOnly: true, premium: false }),
    D(160, 'Édition spéciale VTV', 'jessy'),
    G(146, 'La pancarte', 'manif'),
    D(132, 'Bad buzz', 'nina'),
    G(118, 'Le budget du spectacle', 'budget'),
    V(104, 'Duel contre Rose', 'rose', { selfSwap: 'max' }),
    G(90, 'L\'esquive', 'oeufs'),
    D(76, 'Chronique du matin', 'albert'),
    G(56, 'Polémique en ligne', 'twitter'),
    D(28, 'Show de la dernière chance', 'dede', { premium: true }),
    FINAL,
  ];

  const timelineComplete = [
    D(300, 'Premier passage radio', 'clara'),
    G(293, 'Guerre des affiches', 'poster'),
    D(286, 'Marché du samedi', 'paulette'),
    G(279, 'Buzz en ligne', 'twitter'),
    D(272, 'Premier show', 'dede'),
    V(265, 'Duel contre Max', 'max', { selfSwap: 'rose' }),
    G(258, 'Le vote du public', 'urne'),
    D(251, 'Les Biscuits Bonvin', 'bonvin'),
    G(244, 'Le grand discours', 'discours'),
    D(237, 'Édition spéciale VTV', 'jessy'),
    V(230, 'Duel contre Magnus', 'magnus', { plusOnly: true, premium: false }),
    G(223, 'La pancarte', 'manif'),
    D(216, 'Bad buzz', 'nina'),
    G(209, 'Le budget du spectacle', 'budget'),
    D(202, 'Chronique du matin', 'albert'),
    V(195, 'Duel contre Sofia', 'sofia', { selfSwap: 'hugo' }),
    G(188, 'L\'esquive', 'oeufs'),
    D(181, 'Fête du quartier', 'paulette'),
    G(174, 'Nuit du collage', 'poster'),
    D(167, 'Show au théâtre', 'dede'),
    V(160, 'Duel contre Odette', 'odette', { plusOnly: true, premium: false }),
    G(153, 'Polémique en ligne', 'twitter'),
    D(146, 'Nouveau sponsor', 'bonvin'),
    G(139, 'Discours au gala', 'discours'),
    D(132, 'Interview piège', 'clara', { premium: true }),
    G(125, 'Grande parade', 'manif'),
    D(118, 'Fuite dans la presse', 'nina'),
    V(111, 'Duel contre Léon', 'leon', { selfSwap: 'lina' }),
    G(104, 'Le vote du public', 'urne'),
    D(97, 'Plateau VTV', 'jessy'),
    G(90, 'Le budget de la tournée', 'budget'),
    D(83, 'Radio Valmont', 'albert'),
    V(76, 'Duel contre Hugo', 'hugo', { selfSwap: 'sofia' }),
    G(69, 'L\'esquive', 'oeufs'),
    D(62, 'Marché de Noël', 'paulette'),
    G(55, 'Le dernier buzz', 'twitter'),
    V(42, 'Duel contre Rose', 'rose', { selfSwap: 'max' }),
    D(28, 'Show de la dernière chance', 'dede', { premium: true }),
    D(14, 'La dernière interview', 'clara'),
    FINAL,
  ];

  /* Case finale (J-0) : duel contre le 1er de cette liste qui n'est pas le joueur. */
  const finale = {
    title: 'La Grande Finale',
    setting: 'Grande scène · direct · tout Valmont regarde',
    opponents: ['max', 'rose', 'lina'],
  };

  /* ---------------------------------------------------------------
     OBJETS À COLLECTIONNER sur la frise (répartis régulièrement ; le DERNIER = le plus prestigieux).
     Mode éclair : les `eclairCount` premiers… sauf le dernier, toujours présent.
     --------------------------------------------------------------- */
  const collectibles = {
    eclairCount: 5,
    items: [
      { img: 'micro', name: 'Le Micro d\'argent', anecdote: 'Le Micro d\'argent récompense chaque année la plus belle voix de Valmont. Il a été fondu à partir des clés de la ville, perdues puis retrouvées en 1952.' },
      { img: 'masque', name: 'Le Masque du théâtre', anecdote: 'Ce masque ornait la façade du vieux théâtre de Valmont. Il a survécu à deux incendies et à une pièce de six heures.' },
      { img: 'note', name: 'La Note d\'or', anecdote: 'La Note d\'or est remise au musicien qui a fait danser toute la place du marché. La dernière gagnante jouait de l\'accordéon… sur un vélo.' },
      { img: 'etoile', name: 'L\'Étoile du port', anecdote: 'Les pêcheurs de Valmont accrochaient une étoile au mât du bateau gagnant de la régate. La tradition est restée, les bateaux un peu moins.' },
      { img: 'plume', name: 'La Plume du poète', anecdote: 'La Plume récompense le plus beau discours de l\'année. Elle aurait appartenu au fondateur de la ville, qui écrivait surtout des listes de courses.' },
      { img: 'medaille', name: 'La Médaille du courage', anecdote: 'Remise à ceux qui montent sur scène malgré le trac. Le premier récipiendaire avait oublié son texte… et improvisé deux heures.' },
      { img: 'couronne', name: 'La Couronne de Valmont', anecdote: 'La Couronne de Valmont ne se gagne qu\'une fois par génération. Elle attend, au sommet de la grande scène, la prochaine star de la ville.' },
    ],
  };

  /* ---------------------------------------------------------------
     MINI-JEUX : textes des cases et du briefing.
     kind : poster (affiches à trier) · discours (phrases à choisir) · twitter (réseau social)
            manif (pancarte) · budget (mesures chiffrées) · urne (vote discret) · oeufs (esquive)
     --------------------------------------------------------------- */
  const minigames = {
    poster: { emoji: '📰', label: 'La guerre des affiches', kicker: 'AFFICHAGE', title: 'La guerre des affiches',
      setting: 'Murs de la ville · 30 secondes chrono',
      description: 'Les affiches défilent. Arrache celles de tes rivaux et garde les tiennes. Plus tu vises juste, plus tu gagnes de fans.',
      playerRole: 'Chef de la bande',
      tuto: [
        { cls: 'enemy', gesture: 'rip', label: 'Rival → arrache (glisse en diagonale)' },
        { cls: 'own', gesture: 'keep', label: 'La tienne → garde (glisse à droite)' },
      ],
      slogans: ['Le talent, c\'est maintenant', 'Ensemble sur scène', 'Valmont en grand', 'Osons le spectacle', 'L\'avenir est à nous', 'La star, c\'est vous', 'Demain commence ce soir', 'Enfin du show', 'Plus fort, plus haut', 'Le public d\'abord'],
      // Titres de fin selon le score (du meilleur au pire : > 25, > 10, ≥ 0, > -15, le reste)
      results: [
        ['Razzia d\'affichage !', 'Ta bande a ratissé la ville : les affiches rivales ont disparu, les tiennes sont partout.'],
        ['Murs conquis', 'Belle bataille de l\'affichage : ta tête est sur tous les murs du quartier.'],
        ['Affichage en demi-teinte', 'Match nul sur les murs : autant de tes affiches arrachées que de rivales décollées.'],
        ['Affiches à la peine', 'Ta bande a manqué de précision : quelques-unes de tes affiches sont tombées.'],
        ['Débâcle sur les murs', 'Catastrophe : tu as arraché tes propres affiches ! La ville est tapissée de tes rivaux.'],
      ],
    },
    discours: { ai: true, emoji: '🎤', label: 'Le grand discours', kicker: 'SCÈNE', title: 'Le grand discours',
      setting: 'Grande salle · 10 lignes',
      description: 'Compose ton discours ligne par ligne : à chaque tour, choisis parmi 3 phrases. Vise juste (intro, arguments, final) pour enflammer la salle.',
      playerRole: 'Au micro', tutoKind: 'discours',
      results: [
        ['Discours triomphal !', 'La salle est debout. Ton discours passera en boucle partout.'],
        ['Discours convaincant', 'Un propos clair et bien construit : le public a suivi jusqu\'au bout.'],
        ['Discours sans relief', 'Correct mais tiède : quelques applaudissements polis, rien de mémorable.'],
        ['Discours qui patine', 'Le fil s\'est perdu et la salle a décroché avant la fin.'],
        ['Discours sifflé', 'Passage à vide : la salle a hué et les tomates ont volé.'],
      ] },
    twitter: { ai: true, emoji: '🐦', label: 'ClashApp', kicker: 'RÉSEAUX', title: 'ClashApp',
      setting: 'Réseau social · 5 posts',
      description: 'Des rivaux te clashent sur le réseau. Réponds du tac au tac en 140 caractères : plus ta répartie est drôle, plus tu gagnes de fans.',
      playerRole: 'Community manager d\'un soir', tutoKind: 'twitter',
      results: [
        ['Tu as fait le buzz !', 'Tes répliques tournent en boucle : tout le réseau est de ton côté.'],
        ['Clashs remportés', 'Répondu du tac au tac : tes vannes ont fait mouche.'],
        ['Échanges mitigés', 'Quelques bons mots, quelques ratés : match nul sur le fil.'],
        ['Mauvaise soirée en ligne', 'Tes réponses sont tombées à plat, tes {{rivals}} ont marqué des points.'],
        ['Ratio complet', 'Bad buzz total : tu t\'es fait démonter dans les commentaires.'],
      ],
      fallbackPosts: [
        '{name} promet la lune et livre un ticket de bus. #ToutÇaPourÇa',
        'Le grand projet de {name} ? On attend toujours la page 2.',
        'Le seul truc que {name} sait gérer, c\'est son temps de parole.',
        'Grand show, petites idées : du {name} tout craché.',
        '{name} parle de rigueur mais arrive en retard à ses propres shows.',
      ] },
    manif: { ai: true, emoji: '📢', label: 'La pancarte', kicker: 'DANS LA RUE', title: 'La pancarte',
      setting: 'Défilé · 5 causes · 60 s par pancarte',
      description: 'Cinq causes du moment : choisis ton camp (pour ou contre), écris ton slogan sur ta pancarte et colle jusqu\'à 2 autocollants.',
      playerRole: 'En tête du cortège', tutoKind: 'manif',
      results: [
        ['La rue est à toi !', 'Tes slogans ont été repris par des cortèges entiers : on ne parle que de tes pancartes.'],
        ['Cortèges gagnés', 'Des pancartes qui font mouche : la foule a scandé tes slogans avec toi.'],
        ['Défilé en demi-teinte', 'Quelques slogans repris, d\'autres oubliés au premier carrefour.'],
        ['Cortège clairsemé', 'Tes pancartes n\'ont pas convaincu : la foule a changé de trottoir.'],
        ['Pluie de tomates', 'Slogans hors-sujet, foule hostile : tu as fini le défilé sous les huées.'],
      ],
      stickers: ['✊', '📢', '🔥', '🎵', '🥖', '🎪', '👵', '🌍', '😡', '❤️', '⭐', '💀'],
      fallbackCauses: ['la fermeture du cinéma', 'la nouvelle piste cyclable', 'le prix du ticket de bus', 'la fête de la musique sur deux jours', 'les pigeons de la place', 'le couvre-feu des terrasses', 'le parking de la gare', 'la cantine bio', 'le nouveau rond-point', 'les concerts en plein air'] },
    budget: { ai: true, emoji: '💶', label: 'Le Budget', kicker: 'TRÉSORERIE', title: 'Le budget du spectacle',
      setting: 'Bureau de la production · 5 épisodes',
      description: 'Ta production est dans le rouge. À chaque épisode, trouve les économies (ou les recettes) pour boucler le budget du spectacle.',
      playerRole: 'Producteur d\'un jour', tutoKind: 'budget',
      // Textes de l'interface du mini-jeu (jauge : part de 5,9 % → objectif sous 3 %).
      texts: {
        gauge: '📉 Dette du spectacle', unitPct: '% du budget', goal: 'Objectif : passer sous <b>3 %</b>', unit: 'k€',
        loading: 'La production prépare les dossiers…', loadingSub: 'La comptable chiffre chaque mesure',
        collected: 'Économies réunies', found: 'trouvés', debt: 'Dette', debtFinal: 'Dette finale', start: 'départ 5,9 %',
        winDefault: 'Les comptes tiennent', sanction: 'La banque sanctionne', failDefault: 'La dette dérape', onLine: 'tes {{electeurs}} apprécient ton style 👍',
        tiers: [
          ['Objectif atteint !', 'Dette sous 3 % : la banque applaudit, les sponsors t\'adorent.'],
          ['Presque !', 'La dette recule nettement, sans franchir la barre des 3 %.'],
          ['Équilibre fragile', 'La dette baisse à peine : la comptable reste sceptique.'],
          ['Dérapage budgétaire', 'La dette ne baisse pas : ta crédibilité en prend un coup.'],
        ],
      },
      // Épisodes de secours (si l'IA ne répond pas). lean : gauche / droite = pôles de theme.axis.
      fallback: [
        { icon: '🧾', kicker: 'PRODUCTION · ESQUISSE', title: 'La page blanche du budget', target: 18,
          text: 'Sans économie, la dette du spectacle dérive à 5,9 % du budget. Trouvez 18 k€ pour poser la première pierre.',
          measures: [
            { label: 'Garder les costumes de l\'an dernier', md: 7, lean: 'gauche', pop: -2 },
            { label: 'Vendre des places en réalité virtuelle', md: 8, lean: 'droite', pop: -3 },
            { label: 'Réduire les effets pyrotechniques', md: 6, lean: 'gauche', pop: -3 },
            { label: 'Un sponsor géant sur le rideau', md: 9, lean: 'droite', pop: -4 },
            { label: 'Revendre les confettis usagés', md: 0.3, lean: 'absurde', pop: 1 } ],
          headlines: ['La production cherche 18 k€ sous les fauteuils', 'Les calculatrices chauffent en coulisses', 'Le café de la loge est déjà budgété'],
          win: 'Première esquisse bouclée : la production respire', fail: 'Esquisse ratée : la banque fronce les sourcils' },
        { icon: '🏦', kicker: 'BANQUE · ALERTE', title: 'La banque s\'inquiète', target: 17,
          text: 'Le banquier de Valmont exige un plan crédible. Il vous faut 17 k€ d\'économies documentées.',
          measures: [
            { label: 'Supprimer la limousine de tournée', md: 6, lean: 'gauche', pop: -1 },
            { label: 'Billet « VIP backstage » à prix fort', md: 8, lean: 'droite', pop: -4 },
            { label: 'Répétitions dans le garage de mamie', md: 5, lean: 'gauche', pop: -2 },
            { label: 'Concert surprise sur un toit, payant', md: 7, lean: 'droite', pop: -3 },
            { label: 'Facturer les selfies avec le lapin', md: 0.2, lean: 'absurde', pop: 1 } ],
          headlines: ['Le banquier sort le stylo rouge', 'Le budget relu… deux fois', 'Plan d\'économies : « peut mieux faire »'],
          win: 'La banque salue un plan « enfin crédible »', fail: 'La banque hausse le ton' },
        { icon: '💼', kicker: 'SPONSORS · NÉGO', title: 'Les sponsors négocient', target: 19,
          text: 'Les sponsors veulent plus de visibilité pour le même prix. Rassurez-les : trouvez 19 k€.',
          measures: [
            { label: 'Logo discret sur le programme papier', md: 7, lean: 'gauche', pop: -1 },
            { label: 'Placement produit pendant le show', md: 8, lean: 'droite', pop: -3 },
            { label: 'Moins de dates, plus de qualité', md: 6, lean: 'gauche', pop: -3 },
            { label: 'Rebaptiser le spectacle du nom du sponsor', md: 5, lean: 'droite', pop: -4 },
            { label: 'Payer en biscuits Bonvin', md: 0.4, lean: 'absurde', pop: 1 } ],
          headlines: ['Les sponsors comptent leurs logos', 'Négociation tendue en coulisses', 'Le biscuit Bonvin fait monter les enchères'],
          win: 'Les sponsors signent pour la saison', fail: 'Les sponsors claquent la porte' },
        { icon: '🎭', kicker: 'TROUPE · GRÈVE', title: 'La troupe menace de faire grève', target: 18,
          text: 'La troupe refuse de jouer si le budget n\'est pas bouclé. Trouvez 18 k€ pour sauver la première.',
          measures: [
            { label: 'Reprendre le répertoire classique', md: 8, lean: 'gauche', pop: -2 },
            { label: 'Tout miser sur une création choc', md: 9, lean: 'droite', pop: -4 },
            { label: 'Partager la salle avec l\'orchestre', md: 5, lean: 'neutre', pop: -1 },
            { label: 'Spectacle diffusé en direct payant', md: 6, lean: 'droite', pop: -2 },
            { label: 'Vendre les fauteuils à l\'unité', md: 0.3, lean: 'absurde', pop: 1 } ],
          headlines: ['La troupe brandit le préavis de grève', 'Le metteur en scène recompte les figurants', 'Ambiance tendue en loge'],
          win: 'La troupe remonte sur scène', fail: 'Rideau : la première est annulée' },
        { icon: '🌧️', kicker: 'IMPRÉVU · TEMPÊTE', title: 'Le décor s\'effondre', target: 18,
          text: 'Une tempête a couché le décor. Trouvez 18 k€ sans renoncer au spectacle.',
          measures: [
            { label: 'Rafistoler l\'ancien décor', md: 7, lean: 'gauche', pop: -2 },
            { label: 'Décor en hologrammes sponsorisé', md: 8, lean: 'droite', pop: -3 },
            { label: 'Appel aux bénévoles du quartier', md: 5, lean: 'gauche', pop: -1 },
            { label: 'Show en plein air avec billetterie', md: 6, lean: 'droite', pop: -3 },
            { label: 'Vendre la tempête en NFT', md: 0.3, lean: 'absurde', pop: 1 } ],
          headlines: ['La tempête emporte le décor', 'Urgence : les k€ ne poussent pas sur les arbres', 'Le spectacle encaisse le choc'],
          win: 'Le décor est reconstruit à temps', fail: 'L\'imprévu fait déraper la dette' },
      ],
      // Titres de fin selon le score (du meilleur au pire)
      results: [
        ['Budget en or !', 'Dette maîtrisée, {{electeurs}} ménagés : la production te voit déjà en tournée mondiale.'],
        ['Comptes tenus', 'Un budget sérieux et fidèle à ton style : ta crédibilité grimpe.'],
        ['Budget passable', 'Les comptes tiennent à peu près, mais personne n\'a été vraiment convaincu.'],
        ['Budget bancal', 'Des mesures impopulaires et une dette qui résiste : l\'addition est salée.'],
        ['Faillite artistique', 'Banque en panique, {{electeurs}} en colère : ce budget restera dans les annales.'],
      ] },
    urne: { emoji: '🗳️', label: 'Le vote du public', kicker: 'VOTE DU PUBLIC', title: 'Le vote du public',
      setting: 'Hall du théâtre · une urne · deux bénévoles bavards',
      description: 'Glisse des bulletins dans l\'urne quand les bénévoles ont le dos tourné… mais attention à ne pas te faire prendre !',
      playerRole: 'Fan très motivé', tutoKind: 'urne',
      // Décor et ligne de mémoire (vue par l'IA). {n} = nombre de bulletins glissés.
      texts: { banner: 'VOTE DU PUBLIC', poster1: 'GRANDE<br>FINALE<br><i>vote ouvert</i>', poster2: '🎟️<br>BILLET<br>OBLIGATOIRE',
        memoCaught: 'Vote du public : pris la main dans le sac par le bénévole', memoOk: 'Vote du public : {n} {{bulletins}} glissés en douce' },
      // Titres de fin : [pris sur le fait, urne bien remplie, quelques-uns, presque rien]
      results: [
        ['Pris la main dans le sac !', 'Le bénévole a tout vu : vote annulé, et une photo de toi qui tourne déjà sur les réseaux.'],
        ['Urne bien remplie…', 'Personne n\'a rien vu. Les résultats promettent d\'être… surprenants.'],
        ['Discret mais efficace', 'Quelques bulletins glissés en douce pendant que le bénévole racontait sa vie.'],
        ['Trop prudent', 'Tu n\'as presque rien glissé : le bénévole t\'a trop impressionné.'],
      ],
      chat: [['asse', '…et là, ma belle-sœur me dit…'], ['other', 'Non ?! Elle a osé ?'], ['asse', 'Vous avez vu le match hier ?'], ['other', 'Mon petit-fils fait du théâtre !'], ['asse', 'Il fait chaud dans ce hall.'], ['other', 'Et ce café, une horreur !'], ['asse', 'J\'ai repeint la cuisine en bleu.'], ['other', 'Mon chat a mangé une plante.'], ['asse', 'Vous restez pour les résultats ?'], ['other', 'Ma fille veut être influenceuse…']] },
    oeufs: { emoji: '🥚', label: 'L\'esquive', kicker: 'SHOW CHAHUTÉ', title: 'L\'esquive',
      setting: 'Scène en plein air · 20 lancers',
      description: 'Le public n\'est pas content : œufs, farine et tomates volent vers toi ! Une cible montre où chaque projectile va tomber : ne sois pas dessus au mauvais moment.',
      playerRole: 'Sur scène', tutoKind: 'oeufs',
      // Écran géant du décor + ligne de mémoire. {n} esquivés sur {total}.
      texts: { screen: 'GRAND SHOW', screenSub: 'VALMONT · {{ELECTION}}', memo: 'Show chahuté : {n} projectiles esquivés sur {total} (œufs, farine, tomates)' },
      // Selon le nombre de projectiles esquivés (≥ 18, ≥ 13, ≥ 9, ≥ 5, le reste)
      results: [
        ['Insaisissable !', 'Pas une tache sur le costume : la vidéo de tes esquives fait le tour des réseaux.'],
        ['Réflexes de champion', 'Quelques taches, mais tu as gardé le sourire : la foule a fini par t\'applaudir.'],
        ['Show agité', 'Une moitié esquivée, une moitié reçue : tu repars un peu farineux.'],
        ['Bain de foule raté', 'Œufs, tomates, farine… les photos de ton costume font la une.'],
        ['Omelette géante', 'Tu as tout pris : de la tête aux pieds, tu ressembles à une crêpe. Les réseaux adorent.'],
      ] },
  };

  /* Bio courte affichée au briefing quand l'interlocuteur n'est pas un personnage récurrent (clé = type). */
  const briefBio = {
    'SPONSOR': 'Un sponsor roublard : il ne signe rien sans contrepartie.',
    'DUEL': 'Un rival coriace, prêt à tout pour te faire trébucher en direct.',
    'BAD BUZZ': 'Le bad buzz éclate : il faut décider, et vite.',
    'RENCONTRE': 'Des passants, des commerçants, des téléphones : tout peut devenir viral.',
    'SHOW': 'Des milliers de fans, et chaque mot compte.',
    'INTERVIEW': 'Une journaliste qui a préparé ses fiches.',
  };

  /* Sujets proposés quand le joueur choisit lui-même le thème d'un échange. */
  const suggestedTopics = [
    'Le prix de la baguette', 'Les pigeons de la place', 'La semaine de 4 jours', 'Les trottinettes', 'Le télétravail',
    'Les écrans avant 3 ans', 'La cantine bio', 'Le Wi-Fi gratuit partout', 'Les influenceurs', 'Le karaoké obligatoire',
    'La fête de la musique', 'Le rond-point du centre', 'Les chats du quartier', 'La météo du week-end', 'Le retour des vinyles',
  ];

  /* Noms de famille pour les interlocuteurs génériques (négociation…). */
  // Textes du décor de l'accueil (pixel art, js/hq.js) : affiches du garage [l1, l2, l3, l4],
  // enseigne du bureau, écran de la grande soirée (avant-dernière étape).
  const hq = { poster: ['2027', 'GO', 'MOI', '!'], office: 'LOGE', night: 'GRANDE SOIRÉE', results: 'VOTES', live: 'DIRECT', estimate: 'TENDANCE' };

  // Noms que seuls les clans certifiés (validés à la main) peuvent porter : vraies équipes,
  // marques ou organisations du thème (minuscules, sans accents). Vide = aucun.
  const reservedClanNames = [];

  // Interlocuteurs des négociations (format negotiation) : « <localNamesTitle> <nom> ».
  const localNamesTitle = 'Maison';
  const localNames = ['Lemercier', 'Vasseur', 'Deschamps', 'Marchand', 'Fontaine', 'Girard', 'Moreau', 'Chevalier', 'Renard', 'Perrin'];

  /* ---------------------------------------------------------------
     DÉCORS des dialogues (textes peints dans les décors CSS du moteur)
     --------------------------------------------------------------- */
  const decors = {
    debate: { led: 'DUEL', sub: 'VALMONT · EN DIRECT' },
    matinale: { logo: 'VALMONT MATIN', ticker: 'VALMONT MATIN · 7H32 · LE GRAND ENTRETIEN · MÉTÉO : GRAND SOLEIL SUR LA SAISON · ' },
    tvnews: { breaking: 'ALERTE INFO', channel: 'VTV', ticker: 'BREAKING · DÉCLARATION EXPLOSIVE EN PLATEAU · EXCLUSIF · SONDAGE MINUTE · ' },
    radio: { freq: 'RADIO VALMONT 98.3' },
    crisis: { board: 'TABLEAU DES CATASTROPHES' },
    meeting: { banner: 'TOUS ENSEMBLE !' },
    market: { crates: '🥕🥬🍅🧅🥔🍎🥕🍐🥬🍅', price: 'POIREAUX<br>2,40 €' },
    office: { frame: '🍪', label: 'BONVIN' },
    summit: { home: 'fr' },
  };

  /* ---------------------------------------------------------------
     QUIZ « quel personnage est fait pour toi ? » : affirmations + position de chaque personnage
     (-2 pas du tout d'accord … +2 tout à fait d'accord), dans l'ordre des questions.
     --------------------------------------------------------------- */
  const quiz = {
    title: 'Quel {{candidat}} est fait pour toi ?',
    questions: [
      { e: '🍽️', t: 'Un bon repas règle la plupart des problèmes.' },
      { e: '🎶', t: 'La musique devrait être partout, tout le temps.' },
      { e: '🏃', t: 'Se lever à 6 h pour faire du sport, c\'est le bonheur.' },
      { e: '🔧', t: 'Toute idée mérite un prototype, même si ça explose.' },
      { e: '🎻', t: 'Les traditions, c\'est sacré.' },
      { e: '📺', t: 'Passer à la télé, c\'est réussir.' },
      { e: '🎩', t: 'Un peu de mystère rend la vie plus belle.' },
      { e: '🎭', t: 'Dans la vie, il faut du drame.' },
    ],
    positions: {
      lina:   [ 2,  0,  0, -1,  1,  0,  0,  0],
      max:    [ 0,  2,  0,  1, -2,  1,  0,  1],
      sofia:  [ 0,  0,  2,  0,  0,  0, -1, -1],
      hugo:   [-1,  0, -1,  2, -2,  0,  1,  0],
      rose:   [ 0,  1,  0, -2,  2, -1,  0,  1],
      leon:   [ 1,  0, -1, -1,  1,  2,  0,  1],
      magnus: [ 0,  0, -1,  1,  0,  1,  2,  1],
      odette: [ 1,  1, -2, -1,  1,  1,  1,  2],
    },
  };

  /* ---------------------------------------------------------------
     MODE HISTOIRE : séquences entre deux cases (textes écrits à la main, sans IA).
     Variables : {p} prénom · {P} PRÉNOM · {el} fans gagnés · {kind} ce qui vient d'être joué
                 {next} case suivante · {j} jours avant · {NAME} NOM · {OPP} ADVERSAIRE
     --------------------------------------------------------------- */
  const story = {
    kindText: {
      debat: 'ce duel', interview: 'l\'interview', crise: 'la cellule de crise', terrain: 'le marché',
      meeting: 'le show', signature: 'la négociation', poster: 'la guerre des affiches', twitter: 'ClashApp',
      discours: 'ton discours', budget: 'le budget', manif: 'la pancarte', urne: 'le vote du public', oeufs: 'l\'esquive',
    },
    npcLines: {
      nina: {
        good: ['{p} ! {el} fans de plus ! Je… je crois que je vais pleurer. De joie, pour une fois. 😭', 'J\'ai effacé une ligne du tableau des catastrophes. UNE LIGNE, {p}. Continue.'],
        bad: ['On est fichus. … Non attends, on peut retourner ça. Je crois.', 'Après {kind}, j\'ai ajouté une ligne au tableau des catastrophes. Il me faut un deuxième tableau.'],
        tease: ['{p}, j\'ai un truc à te montrer. Ne panique pas. RDV à « {next} ».', 'Prochaine étape : « {next} ». Ramène du café. Beaucoup de café. ☕'],
        next: 'Prochaine étape : « {next} ». J\'ai imprimé 400 fiches. Tu n\'en liras aucune.',
        yes: 'Voilà ! C\'est ça, l\'énergie qu\'il nous faut ! 💪',
        no: 'Négatif. On a une saison à gagner. Café, et on y va. ☕',
      },
      clara: {
        good: ['Pas mal, {p}. Je l\'ai noté sur une petite fiche. Verte, pour une fois. 🟩', 'Bravo. Mais j\'ai encore 312 fiches sur toi. On en reparle très bientôt. 🗂️'],
        bad: ['Oh, {p}… j\'ai dû sortir une nouvelle fiche. Rouge. Très rouge. 🟥', 'Je ne dirai rien. Je l\'écrirai. C\'est pire. ✍️'],
        tease: ['On se retrouve à « {next} », {p}. J\'ai préparé une petite fiche. Enfin… plusieurs.'],
        next: 'Prochain rendez-vous : « {next} ». J\'y serai. Avec mes fiches.',
        yes: 'Parfait. Je le note. Sur la fiche jaune, celle de l\'optimisme.',
        no: 'Je note aussi. Sur une fiche rouge. 🟥',
      },
      jessy: {
        good: ['BREAKING : {p} cartonne ! On passe en édition spéciale ! 📺', 'EXCLUSIF : aucune gaffe de {p} aujourd\'hui. Les téléspectateurs sont sous le choc.'],
        bad: ['BREAKING : {p} rate {kind} ! On passe les images en boucle ! 🔴', 'On tient le titre du journal, merci {p}. Vraiment, merci. 😈'],
        tease: ['Rendez-vous à « {next} », {p}. Projecteurs… et je ne te lâcherai pas. 🔦'],
        next: 'Prochaine étape : « {next} ». En direct, évidemment. 🔴',
        yes: 'Ça, c\'est une punchline ! On la passe en boucle ! 📺',
        no: 'Trop tard, c\'était en direct. 🔴',
      },
      albert: {
        good: ['De mon temps, on appelait ça un beau coup. C\'était en 1974, d\'ailleurs…', 'En 40 ans de radio, j\'ai vu mieux. Mais rarement. Bon, c\'était bien.'],
        bad: ['De mon temps, une soirée pareille, on la passait sous silence. Hélas, il y a internet.', 'J\'ai connu des fiascos. Celui-ci entre dans mon top 10.'],
        tease: ['On se voit à « {next} ». J\'ai prévu une question. Elle dure onze minutes. 📻'],
        next: 'Ensuite : « {next} ». De mon temps, on s\'y préparait un mois entier.',
        yes: 'Belle énergie. Ça me rappelle 1974.',
        no: 'De mon temps, on ne se plaignait pas. On se plaignait en silence.',
      },
      dede: {
        good: ['ON A GAGNÉ ! … On a gagné quoi ? Peu importe, ON A GAGNÉ ! 📣', 'J\'ai refait ma pancarte : « ALLLEZ {P} ! » Avec trois L, comme ça on la voit de loin !'],
        bad: ['C\'est pas grave ! Moi je reste au premier rang. Même s\'il pleut des tomates. 🍅', 'J\'ai quand même crié « BRAVO ». Avec un peu de retard. Comme d\'hab.'],
        tease: ['Je serai au premier rang à « {next} » ! Nouvelle pancarte : une seule faute, promis !'],
        next: 'Prochaine étape : « {next} ». Je ramène la corne de brume ! 📯',
        yes: 'OUAIIIS ! 📣',
        no: 'Moi je t\'aime quand même ! Et ma pancarte aussi !',
      },
      paulette: {
        good: ['Pas mal, mon petit. Tu as gagné plus de fans que moi de poireaux ce matin. 🥬', 'Mon petit, c\'était bien. Ne prends pas la grosse tête, ça coûte cher en chapeaux.'],
        bad: ['Mon petit… même mon poireau aurait mieux fait. Et il est fané, mon poireau. 🥬', 'Je t\'avais prévenu au marché. Personne n\'écoute jamais Paulette.'],
        tease: ['Je t\'attends à « {next} », mon petit. Et je me souviens de TOUT ce que tu m\'as promis. 👜'],
        next: 'Ensuite, c\'est « {next} ». Mets une écharpe, il fait frais.',
        yes: 'C\'est bien, mon petit. Tiens, prends un poireau, ça donne des forces. 🥬',
        no: 'Mon petit, à mon âge on ne se plaint plus. On râle. Nuance.',
      },
      bonvin: {
        good: ['Joli coup, {p} ! Ça mérite un paquet de biscuits. Format familial. 🍪', 'Bravo ! C\'est noté dans mon carnet, page « gens qui me doivent un service ».'],
        bad: ['Aïe. Mon conseil d\'administration a vu ça. Il demande des biscuits pour se consoler.', 'Je ne dis rien… mais ma cravate s\'est mise de travers toute seule.'],
        tease: ['On négocie à « {next} », {p}. J\'apporte mon carnet. Il fait 300 pages.'],
        next: 'Ensuite : « {next} ». Je préviens la comptabilité.',
        yes: 'Voilà qui mérite un biscuit ! 🍪',
        no: 'Ne t\'en fais pas. Rien qu\'un biscuit ne puisse réparer.',
      },
    },
    chips: {
      good: ['Merci ! 😎', 'Je peux dormir un peu ? 😴'],
      bad: ['Je vais me rattraper 💪', 'C\'était pas ma faute 😅'],
      tease: ['J\'arrive ! 💪', 'Encore toi ?! 😅'],
    },
    rota: ['nina', 'dede', 'paulette', 'jessy', 'nina', 'albert', 'clara', 'bonvin'],
    extras: {
      ado: { name: 'Lucas', role: 'FAN · 15 ANS', face: '📱', color: '#22d3ee' },
      chien: { name: 'Biscotte', role: 'CHIEN DU QUARTIER', face: '🐶', color: '#d9a066' },
    },
    encounters: [
      { who: 'dede', text: 'Dédé court vers toi, essoufflé : « J\'ai fait 200 flyers ! … Bon, ton nom a deux fautes. On les distribue quand même ? »',
        choices: [{ label: 'On distribue ! 📄', pop: 2, reply: 'Les gens les gardent comme objets de collection ! 🤩' }, { label: 'On les recycle ♻️', pop: 1, reply: 'Bon… j\'en referai 200. Ce soir. Sans faute. Peut-être.' }] },
      { who: 'paulette', text: 'Mamie Paulette t\'arrête devant la boulangerie : « Mon petit, tu me portes mon cabas jusqu\'à l\'arrêt de bus ? »',
        choices: [{ label: 'Bien sûr ! 👜', pop: 2, reply: 'Tu vois, quand tu veux. Je le raconterai à tout le marché.' }, { label: 'Je suis en retard… ⏱️', pop: -1, reply: 'En retard ? Je le note dans mon carnet. Page rouge.' }] },
      { who: 'ado', text: '« Wesh, c\'est toi dans le jeu ?! Un selfie pour mon compte ? »',
        choices: [{ label: 'Selfie grimace 🤪', pop: 2, reply: '« TROP BIEN ! Déjà 3 000 vues ! »' }, { label: 'Selfie très sérieux 🧐', pop: 1, reply: '« Mouais… on dirait une photo de passeport. »' }] },
      { who: 'chien', text: 'Un chien te suit depuis dix minutes. Il a l\'air de vouloir rejoindre ton équipe. 🐶',
        choices: [{ label: 'Il devient mascotte ! 🐾', pop: 2, reply: 'Les photos avec Biscotte font un carton !' }, { label: 'Je le ramène chez lui 🏠', pop: 1, reply: 'Sa maîtresse est ravie. Elle parle de toi à tout l\'immeuble.' }] },
      { who: 'nina', text: 'Nina t\'appelle : « Une influenceuse veut un live avec toi. 2 millions d\'abonnés. Mais c\'est un live cuisine. »',
        choices: [{ label: 'Je cuisine en live 🍳', pop: 2, reply: 'Ta crêpe est ratée, mais le live explose ! 🔥' }, { label: 'Pas le temps ⏱️', pop: 0, reply: '« Dommage. Elle a invité ton rival. Il a raté une omelette. »' }] },
    ],
    papers: ['LE VALMONTAIS', 'LA GAZETTE DES COULISSES', 'L\'ÉCHO DE LA SCÈNE', 'VALMONT MATIN'],
    headlines: {
      debat: { good: ['{NAME} DOMINE {OPP} EN DIRECT', 'DUEL : {OPP} K.-O. FACE À {NAME}'], bad: ['{OPP} MET {NAME} EN DIFFICULTÉ', 'SOIRÉE COMPLIQUÉE POUR {NAME}'] },
      interview: { good: ['L\'INTERVIEW QUI FAIT DÉCOLLER {NAME}'], bad: ['PIÈGE EN DIRECT POUR {NAME}'] },
      crise: { good: ['BAD BUZZ ÉVITÉ : LE SANG-FROID DE {NAME}'], bad: ['LA LOGE DE {NAME} EN PLEINE TEMPÊTE'] },
      terrain: { good: ['BAIN DE FOULE RÉUSSI POUR {NAME}'], bad: ['MARCHÉ HOULEUX POUR {NAME}'] },
      meeting: { good: ['LA SALLE SCANDE LE NOM DE {NAME}'], bad: ['SHOW EN DEMI-TEINTE POUR {NAME}'] },
      signature: { good: ['LES BISCUITS BONVIN MISENT SUR {NAME}'], bad: ['LES SPONSORS BOUDENT {NAME}'] },
      poster: { good: ['{NAME} REMPORTE LA GUERRE DES AFFICHES'], bad: ['AFFICHES ARRACHÉES : {NAME} À LA PEINE'] },
      twitter: { good: ['{NAME} FAIT LE BUZZ SUR CLASHAPP'], bad: ['BAD BUZZ POUR {NAME} SUR CLASHAPP'] },
      discours: { good: ['UN DISCOURS QUI FAIT DATE POUR {NAME}'], bad: ['DISCOURS SIFFLÉ POUR {NAME}'] },
      budget: { good: ['LE BUDGET DE {NAME} TOMBE JUSTE'], bad: ['LE BUDGET DE {NAME} DANS LE ROUGE'] },
      manif: { good: ['LA RUE REPREND LES SLOGANS DE {NAME}'], bad: ['PANCARTE RATÉE POUR {NAME}'] },
      urne: { good: ['VOTE DU PUBLIC : {NAME} AU SOMMET'], bad: ['{NAME} PRIS LA MAIN DANS L\'URNE'] },
      oeufs: { good: ['{NAME} ESQUIVE TOUT, MÊME LES ŒUFS'], bad: ['{NAME} FINIT EN OMELETTE'] },
    },
  };

  return {
    characters, scenarios, cast, finale, collectibles, minigames, briefBio, suggestedTopics, localNames, localNamesTitle, hq, reservedClanNames, decors, quiz, story,
    timelines: { complete: timelineComplete, eclair: timelineEclair },
  };
});
