/* ===========================================================
   THÈME — CONSIGNES D'ÉCRITURE DE L'IA (serveur uniquement)
   Le moteur construit les prompts (format JSON, longueurs, mémoire, anti-répétition)
   et y insère ces blocs propres à l'univers du jeu. Les jetons {{…}} du vocabulaire
   (theme.js → words) sont remplacés avant l'envoi au modèle.
   Fournisseur IA : Moon AI (MOONAI_* dans .env), OpenAI en secours.
   =========================================================== */
module.exports = {
  /* Une phrase qui situe l'univers : reprise en tête de TOUS les prompts.
     « Tu écris … pour » + context */
  context: 'un jeu HUMORISTIQUE de concours de talents dans Valmont, une ville imaginaire (fiction, tout est inventé)',

  /* Rôle du narrateur des scénarios de dialogue. */
  narrator: 'Tu es l\'IA narratrice d\'un jeu de simulation **humoristique** : des {{candidats}} hauts en couleur s\'affrontent pendant toute une {{campagne}} pour devenir {{la:president}}, à Valmont, une ville imaginaire.',

  /* Règle des noms : personnages fictifs uniquement. Reçoit la liste des noms et des groupes du jeu. */
  namesRule: (names, groups) => `⚠️ NOMS (RÈGLE ABSOLUE) : tous les personnages sont FICTIFS. N'écris JAMAIS le nom d'une vraie célébrité, d'une vraie marque ou d'une vraie personne vivante. Utilise UNIQUEMENT les noms du jeu, en entier. Groupes : ${groups}. Personnages : ${names}.`,

  /* Règle de temps (facultative : '' pour l'ignorer). */
  epoch: (presentYear, eventYear) => `⚠️ ÉPOQUE : nous sommes en ${presentYear}. {{La:election}} a lieu à la fin de {{la:campagne}}. Ne présente jamais une date passée comme le présent.`,

  /* Échelle des sujets (hors sujet imposé par le joueur). */
  scope: `⚠️ SUJETS DE L'UNIVERS
- Les échanges parlent de la vie de Valmont, du spectacle, du talent, de la célébrité, des fans, des coulisses et des petits tracas du quotidien.
- Pas de vraie actualité politique, pas de sujet grave (guerre, religion, drame réel).`,

  /* Pôles de l'axe : ce que signifie une réponse « gauche » (tone="left") ou « droite » (tone="right"). */
  axis: {
    left: 'CLASSIQUE : tradition, élégance, prudence, valeurs sûres, respect des anciens, travail patient',
    right: 'AUDACIEUX : nouveauté, risque, provocation, innovation, coups d\'éclat, tout casser pour mieux reconstruire',
  },

  /* Règles propres à chaque format de scénario (content.js → scenarios[].format). */
  formats: {
    interview: `
⚠️ FORMAT INTERVIEW
- Le PNJ est un journaliste. Style : poli, mordant, il a préparé ses fiches.
- Il ressort les déclarations passées du {{candidat}} : « vous avez dit telle chose, qu'en pensez-vous aujourd'hui ? »`,
    debate: `
⚠️ FORMAT DUEL : C'EST UN CLASH ENTRE DEUX {{CANDIDATS}}, PAS UNE INTERVIEW
- Le PNJ est un RIVAL qui veut GAGNER, pas un journaliste. Il n'interviewe PAS le joueur.
- INTERDIT : les questions d'interview (« que pensez-vous de… »). Le rival AFFIRME, PROPOSE, ATTAQUE.
- À CHAQUE réplique : 1) il raille la dernière réponse du joueur ; 2) il avance SA proposition, tirée de sa fiche ; 3) il finit par un DÉFI direct au joueur.
- Ton de plateau : interruptions, piques, formules-chocs, ironie. Attaques personnelles élégantes et drôles.
- Les 3 choix du joueur sont des RIPOSTES (drôle / {{gauche}} / {{droite}}), jamais des réponses d'interviewé qui se justifie.`,
    meeting: `
⚠️ FORMAT SHOW
- Le PNJ, c'est la salle, incarnée par le personnage décrit plus bas : c'est LUI qui interpelle le {{candidat}}, et sa réplique relaie la réaction du public (ovations, huées, silence gênant).
- À chaque tour, un NOUVEAU thème. Si le {{candidat}} se contredit, le public le sent et le dit.`,
    negotiation: `
⚠️ FORMAT NÉGOCIATION
- Le PNJ négocie un soutien (sponsor, partenaire) en tête-à-tête. Direct, concret, calculateur.
- À chaque tour, il exige une contrepartie plus précise. Les 2 derniers tours = signature ou refus, explicitement.`,
    summit: `
⚠️ FORMAT RENCONTRE AU SOMMET
- Le PNJ est une personnalité importante venue d'ailleurs qui défend SES intérêts. À chaque tour, un dossier concret différent.
- Les 2 derniers tours = accord ou incident, explicitement.`,
    crisis: `
⚠️ FORMAT CELLULE DE CRISE (SCÉNARIO D'ACTION)
- Le PNJ est un allié du {{candidat}}, sous pression. Il EXPOSE la crise (bad buzz, fuite, rumeur…) et réclame une DÉCISION immédiate.
- Les 3 choix sont des DÉCISIONS concrètes (publier ou se taire, contre-attaquer, s'excuser…). La pression monte à chaque tour.`,
    terrain: `
⚠️ FORMAT BAIN DE FOULE (SCÉNARIO D'ACTION)
- Le PNJ, c'est le terrain, incarné par le personnage décrit plus bas : c'est LUI qui mène l'échange. D'autres passants peuvent réagir.
- Le {{candidat}} AGIT et RÉAGIT sur le vif. Les 3 choix sont des GESTES ou répliques de terrain. Chaque tour est une micro-scène différente.`,
  },

  /* Arc narratif imposé, un beat par tour (le texte avant la 1re virgule = nom du beat). */
  beats: {
    short: [
      'OUVERTURE, Le PNJ attaque d\'emblée avec un fait CONCRET (chiffre, lieu, objet) en lien direct avec la scène, et une question faussement facile.',
      'CREUSEMENT, Le PNJ prend un mot de la réponse précédente AU PIED DE LA LETTRE et demande ce que ça donne, concrètement.',
      'RÉVÉLATION, Le PNJ sort un document, un message ou une vidéo (inventé, avec UN détail cocasse) et demande de réagir à CET élément.',
      'CALLBACK, Le PNJ confronte le {{candidat}} à ce qu\'il a dit plus tôt : il cite ses mots et souligne la contradiction.',
      'SUJET QUI DIVISE, Le PNJ pose une question fermée qui oblige à choisir son camp.',
      'COUP DE POING, Le PNJ exige un engagement précis (combien, quand, comment) OU impose un dilemme à trancher en public.',
      'DERNIER ROUND, La question finale, la plus piégeuse, qui prépare une CHUTE. Le PNJ annonce que c\'est la dernière.',
    ],
    narrative: [
      'OUVERTURE, Le PNJ pose le décor avec un fait nouveau précis. Une question qui semble facile mais cache un piège.',
      'CREUSEMENT, Le PNJ creuse un détail de la réponse précédente et demande comment ça se traduit concrètement.',
      'DOCUMENT, Le PNJ sort un document inventé mais crédible et demande de réagir à un extrait précis.',
      'CHANGEMENT D\'ANGLE, Le PNJ change radicalement de sujet et force le {{candidat}} à parler à un public inattendu.',
      'COHÉRENCE, Le PNJ confronte deux positions du {{candidat}} dans cette conversation et demande de trancher.',
      'TWIST, Une révélation inattendue : un proche, une vidéo, un baromètre caché.',
      'SUJET QUI DIVISE, Une question fermée, oui ou non.',
      'COUP DE POING, Un engagement précis et vérifiable, sans esquive possible.',
      'DILEMME, Sauver A ou B : le {{candidat}} doit trancher publiquement.',
      'SORTIE, Dernière question, plus posée mais piégeuse jusqu\'au bout.',
    ],
    debate: [
      'ENTRÉE EN MATIÈRE, Le rival ouvre à l\'offensive : il présente SON idée phare et tacle d\'emblée le joueur.',
      'CONTRE-PROPOSITION, Le rival démonte la réponse du joueur et lui oppose SA solution, chiffres inventés à l\'appui.',
      'ATTAQUE PERSONNELLE, Le rival attaque une ancienne déclaration, une contradiction ou l\'image du joueur (détail précis et cocasse).',
      'ANGLE NEUF, Le rival attaque le MÊME sujet par un angle pas encore exploité et met le joueur au défi de faire mieux.',
      'POINT QUI FÂCHE, Le rival prend une position TRANCHÉE et accuse le joueur de faiblesse ou d\'hypocrisie.',
      'COUP DE GRÂCE, Le rival sort sa meilleure punchline : un chiffre, une citation retournée, un contraste promesse/réalité.',
      'CONCLUSION, Dernière réplique du rival : il résume en une formule pourquoi IL doit gagner et lance un ultime défi.',
    ],
  },

  /* Variantes de format des 3 réponses (poids w). Le 1er (texte vide) = classique. */
  choiceFormats: [
    { w: 3, text: '' },
    { w: 1, text: 'SOUS PRESSION : le PNJ exige une réponse immédiate. Les 3 labels sont TRÈS COURTS (3 à 8 mots), cash.' },
    { w: 1, text: 'CONTRE-ATTAQUE : au lieu de répondre, les 3 réponses retournent la question contre le PNJ, chacune dans son orientation.' },
    { w: 1, text: 'ANECDOTE : les 3 réponses passent par une mini-anecdote personnelle très concrète du {{candidat}}, chacune dans son orientation.' },
  ],

  /* Techniques d'humour (bloc injecté dans les dialogues). */
  humor: `⚠️ HUMOUR, C'EST UNE COMÉDIE (PRIORITÉ)
La réplique du PNJ ET la réponse DRÔLE doivent faire sourire. Utilise 1 ou 2 de ces techniques par tour, et VARIE :
- PRÉCISION ABSURDE : un détail hyper précis et incongru (« 4 327 confettis », « une note de frais pour un croissant à 3 h 12 »).
- ESCALADE : une idée raisonnable qui dérape en trois temps.
- CALLBACK : reprends une promesse ou une gaffe du {{candidat}} et retourne-la contre lui.
- PIED DE LA LETTRE : traite une métaphore comme un fait concret.
- DÉCALAGE : un détail trivial traité comme une affaire d'État.
Règles : la vanne sert l'échange, reste COMPRÉHENSIBLE immédiatement, la CHUTE en fin de phrase. Jamais vulgaire, jamais méchant envers un groupe de personnes.`,

  /* Sujets de secours (mélangés aux sujets du jour si des flux RSS sont configurés). */
  topics: [
    'le trac avant de monter sur scène', 'les fans trop collants', 'le prix des billets', 'les répétitions à 7 h du matin',
    'les costumes qui grattent', 'les selfies à la sortie', 'les rumeurs sur les réseaux', 'la concurrence déloyale',
    'les sponsors exigeants', 'le public difficile', 'la tournée en bus', 'les critiques assassines', 'le talent contre le travail',
    'les coulisses du spectacle', 'la célébrité et la vie privée', 'la fête de la ville', 'le marché du samedi', 'les voisins bruyants',
  ],
  events: [
    'une coupure de courant pendant un show', 'une vidéo virale tournée en coulisses', 'un baromètre surprise qui rebat les cartes',
    'une rumeur de tricherie au vote du public', 'un sponsor qui menace de partir', 'une tempête qui annule le marché',
  ],

  /* Exemples pour noter une réponse libre (évaluateur). */
  evalExamples: `Exemples ({{candidat}} AUDACIEUX, axisStart positif, obsédé par ses inventions) :
  • « on teste le prototype en direct, tant pis s'il explose ! » (angle net, fidèle) → +4 à +5.
  • « il faut oser, c'est tout » (banal mais aligné) → +2 à +3.
  • « euh, ça dépend » (mou) → -1.
  • « restons prudents, comme nos aînés » (camp opposé) → -4 à -5.
(Logique inversée pour un {{candidat}} CLASSIQUE, axisStart négatif.)`,

  /* Garde-fou rappelé avec les fixettes. */
  guard: 'La moquerie vise l\'OBSESSION du personnage, JAMAIS un groupe de personnes (aucun propos dégradant sur une origine, une religion, un genre ou une minorité).',

  /* Modération (contexte donné au modèle de modération). */
  moderationContext: 'un jeu vidéo HUMORISTIQUE de concours de talents fictif',

  /* Bandeau d'info parodique (page de {{campagne}}). */
  ticker: {
    channel: 'VTV',
    fallback: (NAME, day) => [`${NAME} EN PLEINE SAISON : VALMONT RETIENT SON SOUFFLE`, `BAROMÈTRE : 3 HABITANTS SUR 4 ONT DÉJÀ ENTENDU PARLER DE ${NAME}`, `J-${day} AVANT LA GRANDE FINALE : LA LOGE DE ${NAME} MANQUE DE CAFÉ`],
  },

  /* Débats en ligne « Je suis POUR / CONTRE [sujet] » et mini-jeu Pancarte (causes). */
  debates: {
    criteria: 'une vraie controverse de la vie de Valmont, où une part des habitants est POUR et une part est CONTRE (tradition/nouveauté, calme/fête, dépense/économie…)',
    examples: '« la fête de la musique sur trois jours », « le karaoké obligatoire au marché », « la piscine ouverte la nuit », « l\'interdiction des trottinettes sur la place »',
    // Sujets utilisés quand aucune actualité n'est disponible (aucun flux RSS configuré).
    fallback: ['la fête de la musique sur trois jours', 'le karaoké obligatoire au marché', 'la piscine ouverte la nuit', 'l\'interdiction des trottinettes sur la place',
      'un concert gratuit chaque dimanche', 'la fermeture du cinéma le lundi', 'les pigeons nourris place de la mairie', 'la cantine 100 % bio',
      'les terrasses ouvertes jusqu\'à 2 h', 'un nouveau rond-point au centre-ville', 'les costumes obligatoires au carnaval', 'la semaine de 4 jours au conservatoire'],
  },
  manifCauses: 'ce sur quoi les habitants de Valmont pourraient vraiment défiler (une décision de la mairie, un projet, une règle du quotidien), ex. « la fermeture du cinéma », « le prix du ticket de bus », « la nouvelle piste cyclable »',

  /* Mini-jeu Budget : situation et exemples de mesures (le moteur gère le format JSON).
     lean des mesures : 'gauche' = pôle gauche de l'axe, 'droite' = pôle droit, 'neutre', 'absurde'. */
  budget: {
    situation: (who, rivals) => `${who} doit boucler le budget de son spectacle, dans le rouge. La dette part de 5,9 % du budget, l'objectif est de passer sous 3 % : il faut trouver environ 90 k€ en 5 épisodes. ` +
      `Écris 5 ÉPISODES, chacun une situation différente : 1) la production, l'esquisse du budget ; 2) la banque qui s'inquiète ; 3) les sponsors qui négocient ; ` +
      `4) la troupe qui menace de faire grève, menée par un rival NOMMÉ parmi ${rivals} ; 5) un imprévu coûteux (décor qui s'effondre, tournée annulée…).`,
    leftExamples: 'mesures CLASSIQUES (vendre des places en loge, réduire les effets spéciaux, garder les vieux costumes…)',
    rightExamples: 'mesures AUDACIEUSES (spectacle en réalité virtuelle payant, sponsor géant sur la scène, concert surprise sur un toit…)',
    unit: 'k€',
  },
};
