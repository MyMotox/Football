# THEME.md — créer un nouveau jeu à partir du template

Ce document est la **spécification complète d'un thème**. Il s'adresse à la personne qui
crée un jeu et à l'IA (Claude) qui génère le contenu. Tout ce qui est décrit ici doit être
respecté à la lettre : `npm run theme:check` vérifie la plupart des règles automatiquement.

---

## 1. Principe : moteur / thème

| Dossier | Rôle | Qui le modifie ? |
|---|---|---|
| `theme/` | **Tout ce qui change d'un jeu à l'autre** : marque, couleurs, vocabulaire, personnages, scénarios, frise, mini-jeux, consignes IA, images, musique | Chaque jeu |
| tout le reste (`js/`, `css/`, `lib/`, `api/`, `*.html`, `scripts/`, `android/`, `ios/`) | **Le moteur** : mécanique, écrans, paiements, pubs, comptes, IA, notifications | Uniquement dans le template, puis récupéré par les jeux (§ 9) |

**Règle d'or : un jeu ne modifie QUE `theme/`.** Les seules exceptions sont les fichiers
générés par `npm run theme:apply` (projets natifs, icônes, `<head>` des pages), qu'on ne
modifie jamais à la main.

Fichiers du thème :

| Fichier | Lu par | Contenu |
|---|---|---|
| `theme/theme.js` | navigateur + serveur | marque, éditeur, couleurs, vocabulaire, axe, réglages, monétisation, fonctionnalités |
| `theme/content.js` | navigateur + serveur | personnages, scénarios, figurants, frise, objets, mini-jeux, quiz, séquences « story » |
| `theme/ai.js` | **serveur uniquement** (jamais servi au navigateur) | consignes d'écriture de l'IA |
| `theme/assets/` | navigateur | portraits, objets, logo, icône, fond, splash, image de partage, musique |

---

## 2. Marche à suivre (nouveau jeu)

1. Sur GitHub : **Use this template** → nouveau dépôt privé (ex. `game_foot`).
2. Ajouter le template comme source des mises à jour du moteur (§ 9).
3. Réécrire `theme/theme.js`, `theme/content.js`, `theme/ai.js` (§ 4 à 6) **en gardant
   toutes les clés** des fichiers d'exemple : on remplace les valeurs, on ne supprime pas de
   structure (sauf indication contraire).
4. Produire les images et la musique (§ 7).
5. `npm install` puis `npm run theme:check` → corriger jusqu'à « Thème OK ».
6. Remplir `.env` (copie de `.env.example`), dont `SINGULAR_*` et `APPLOVIN_SDK_KEY`.
7. `npm run theme:apply` → identifiants iOS/Android, icônes, splash, balises SEO, `app-ads.txt`.
8. `npm start` → http://localhost:3000 : faire une partie complète (création de compte,
   choix du personnage, 3 cases, un mini-jeu, la boutique).
9. Relire les pages légales (`mentions-legales.html`, `cgu.html`, `confidentialite.html`) :
   elles reprennent `publisher` et `brand`, mais leur texte doit rester exact pour ce jeu.
10. Créer les produits d'achat intégré (§ 4.8), le projet Vercel, les applis dans les stores.

---

## 3. Jetons de vocabulaire `{{…}}`

Le moteur n'écrit jamais « candidat », « campagne », « électeurs »… en dur : il écrit des
**jetons** remplacés par les mots du thème (`theme.js → words`), dans l'interface, les
notifications, les images de partage **et les prompts IA**. Les textes de `content.js` et
`ai.js` peuvent (et doivent, quand c'est naturel) utiliser les mêmes jetons.

| Jeton | Résultat (words.campagne = saison, f) |
|---|---|
| `{{campagne}}` | saison |
| `{{campagnes}}` | saisons (clé + `s` = pluriel ; marche aussi pour les pluriels irréguliers : `{{rivals}}` → « rivaux ») |
| `{{Campagne}}` / `{{CAMPAGNE}}` | Saison / SAISON |
| `{{la:campagne}}` | la saison (`l'`, `le`, `la`, `les` choisis selon genre, voyelle, pluriel) |
| `{{La:campagne}}` | La saison |
| `{{une:campagne}}`, `{{cette:campagne}}`, `{{ta:campagne}}`, `{{ma:…}}`, `{{sa:…}}` | une / cette / ta… (ou un / ce / cet / ton… selon le mot) |
| `{{du:campagne}}`, `{{au:campagne}}` | de la / à la (ou du, de l', au, à l', des, aux) |
| `{{de:campagne}}` | de / d' |
| `{{e:campagne}}` | accord : `e` si féminin (`es` au pluriel), rien sinon → « terminé{{e:campagne}} » |
| `{{brand:domain}}`, `{{brand:name}}`… | champ brut de `theme.js → brand` |
| `{{publisher:legalName}}`… | champ brut de `theme.js → publisher` |

Règles :
- **N'utiliser que des clés existantes de `words`** (et leur pluriel en `s`). Un jeton
  inconnu reste affiché tel quel : `theme:check` le signale.
- Pour un pluriel irrégulier, on écrit la clé + `s` (`{{rivals}}`), jamais le mot pluriel
  (`{{rivaux}}` est inconnu).
- Les mots de `words` ne contiennent **jamais** `"`, `{`, `}`, `<`, `>`.
- Dans `content.js`, quelques textes ont en plus des **variables** entre accolades simples,
  remplies par le moteur : `{n}`, `{total}`, `{p}` (prénom), `{P}`, `{el}`, `{kind}`,
  `{next}`, `{j}`, `{opp}`, `{NAME}`, `{OPP}`… Les garder telles quelles là où elles existent
  dans l'exemple.

### 3.1 Jeu en anglais (`locale: 'en'`)

Avec `locale: 'en'` dans `theme.js`, les mots de `words` sont en anglais et les jetons
prennent des déterminants anglais :

| Jeton | Résultat (words.campagne = season) |
|---|---|
| `{{the:campagne}}` / `{{The:campagne}}` | the season / The season |
| `{{a:campagne}}` | a season (`an` devant une voyelle ; forcer avec `an: true/false`, ex. `{ s: 'hour', an: true }`) |
| `{{a:campagnes}}` | seasons (pas d'article au pluriel) |
| `{{your:…}}`, `{{my:…}}`, `{{his:…}}`, `{{her:…}}`, `{{their:…}}`, `{{our:…}}` | your / my / his… |
| `{{this:…}}`, `{{that:…}}` | this / that (these / those au pluriel) |
| `{{of:…}}`, `{{to:…}}` | of the / to the |

En anglais, `g` (genre) et `v` (élision) ne servent pas ; le pluriel par défaut est le mot
+ `s` : donner `p` pour un pluriel irrégulier (`{ s: 'party', p: 'parties' }`). Les
déterminants français (`{{la:…}}`, `{{ton:…}}`…) ne doivent apparaître que dans des textes
français.

---

## 4. `theme/theme.js`

Chaque champ est commenté dans le fichier d'exemple. Points à respecter :

### 4.0 `locale`
Langue du jeu : `'fr'` (défaut) ou `'en'`. Le moteur est écrit en français ; pour une autre
langue, ses textes sont traduits par le dictionnaire `js/lang/<locale>.js`, chargé
automatiquement (navigateur et serveur). `<html lang>`, formats de date et de nombre,
consigne de langue envoyée à l'IA et balises SEO suivent la `locale` (`theme:apply`).
**Tout le thème (`words`, `content.js`, `ai.js`, pages légales) s'écrit directement dans
cette langue.** Les consignes du moteur à l'IA restent en français : l'IA répond dans la
langue du jeu.

Pages légales : `cgu.html`, `confidentialite.html`, `mentions-legales.html` (français) et
`terms.html`, `privacy.html`, `legal.html` (anglais, droit américain : CCPA/CPRA, COPPA). Un
jeu en anglais redirige automatiquement les adresses françaises vers les anglaises ; donner
`/privacy` et `/terms` aux stores. À relire et adapter à chaque jeu (fonctionnalités,
prestataires), idéalement par un juriste.

### 4.1 `brand`
- `name` : nom du jeu. `wordmark` : **exactement 2 morceaux** (ex. `['FOOT', 'STAR']`). `sideLogo` (facultatif) : `true` (ou un chemin d'image) = sur ordinateur, le logo `theme/assets/logo.png` au-dessus du nom, en blanc contour noir, de chaque côté du cadre.
- `audio.music` (clé `audio` au même niveau que `brand` ; facultatif, 0–1, 1 par défaut) : volume maximal de la musique de fond ; multiplie le réglage du joueur (ex. `0.5` = deux fois moins fort).
- `domain` : domaine de prod **sans** `https://` ni `/`. Sert aux liens de partage,
  `/get`, SEO, `app-ads.txt`, mode hors ligne.
- `appId` : identifiant unique iOS + Android, format `com.societe.jeu` (minuscules, chiffres,
  pas de tiret). **Ne plus le changer une fois l'appli publiée.**
- `appName` : nom sous l'icône (≤ 30 caractères, idéalement ≤ 12).
- `appStoreId` (chiffres) et `playStoreLive` : laisser vides/false tant que l'appli n'est
  pas publiée (les boutons de store sont alors masqués).
- `instagram`, `tiktok` : URL complètes ou vide (bonus « rejoins-nous » masqué).
- `appleTeamId` : équipe Apple Developer (vide = inchangé dans le projet iOS).
- `themeColor` = `colors['--bg']` en général.
- `newsName`, `newsTag` : logo en 2 morceaux de la chaîne d'info parodique du bandeau
  d'actu (ex. `'BFN'` + `'TV'`, `'HTN'` + `'LIVE'`).

### 4.2 `publisher`
Éditeur légal (mentions légales, CGU, confidentialité). Identique pour tous les jeux d'un
même éditeur.

### 4.3 `colors`
Variables CSS : `--bg`, `--bg-soft`, `--bg-card`, `--bg-elev` (fonds du plus sombre au plus
clair), `--accent` / `--accent-soft` (couleur principale des boutons), `--blue`, `--yellow`,
`--hl` / `--hl-soft` (surlignage), `--splash-bg` (= couleur de fond de `splash.png`).
Format `#rrggbb`. **Interdit : redéfinir `--purple*`** — le violet est réservé aux offres
Premium / Premium+ et ne doit apparaître nulle part ailleurs. Éviter aussi de faire de
`--accent` un violet. L'interface est sombre : garder des fonds foncés et un bon contraste
avec le texte blanc.

### 4.4 `hq`
Décor pixel art de l'accueil : `flag` = 3 couleurs `#rrggbb` (bandes verticales des
drapeaux/fanions), `flag2` = `[fond, étoiles]`. Prendre les couleurs de l'univers (club,
ville, marque fictive), pas celles d'un vrai pays si ce n'est pas le sujet.

### 4.5 `words` — le vocabulaire
Forme : `'mot'` (masculin, pluriel en +s) ou `{ s, p, g, v }` (singulier, pluriel, genre
`'m'|'f'`, élision forcée `true|false` — par défaut : élision si le mot commence par une
voyelle ou un h ; mettre `v: false` pour un h aspiré ou un nom propre comme « Valmont »).

**Toutes les clés sont obligatoires.** Les clés gardent leur nom d'origine (héritage du
moteur) ; seul le sens compte :

| Clé | Sens dans le moteur | Ex. thème neutre | Ex. thème football |
|---|---|---|---|
| `marque` | nom du jeu dans les phrases | Valmont | Foot Star |
| `candidat` | le personnage joué (et ses rivaux) | candidat | joueur |
| `electeur` | les points de score | fan | supporter |
| `bulletin` | la monnaie achetable | jeton | ballon |
| `campagne` | une partie complète | saison | saison |
| `election` | l'épreuve finale (J-0) | Grande Finale | finale de la Coupe |
| `president` | le titre gagné | star de Valmont | Ballon d'or |
| `elysee` | le lieu visé | grande scène | stade de la finale |
| `parti` | le groupe d'un personnage (`party`) | troupe | club |
| `clan` | équipe de joueurs en ligne | clan | équipe |
| `monument` | objet à collectionner | trophée | maillot collector |
| `qg` | quartier général (accueil) | loge | vestiaire |
| `pays` | le territoire du jeu | Valmont | championnat |
| `sondage` | la jauge de popularité | baromètre | classement |
| `debat` | un face-à-face | duel | match |
| `rival` | un adversaire | rival | rival |
| `programme` | les idées / le répertoire | répertoire | style de jeu |
| `ligne` | l'identité du personnage | style | style |
| `gauche` / `droite` | les 2 pôles de l'axe (§ 4.6) | classique / audacieux | défensif / offensif |
| `axe` | le nom de l'axe | axe classique-audacieux | axe défense-attaque |
| `jour` | préfixe du compte à rebours | J- | J- |

Vérifier la lecture de phrases types : « {{Ton:candidat}} a gagné 120 {{electeurs}} »,
« {{La:election}} approche », « Bienvenue dans {{ton:qg}} ».

### 4.6 `axis`
L'axe sur lequel chaque réponse déplace le personnage (−100 … +100). `left` / `right` :
`{ label, emoji, color }`. Les deux pôles doivent être **deux styles également sympathiques**
(ex. défensif/offensif, prudent/fonceur), jamais un « bon » et un « mauvais » camp. Pas de
vert/rouge pour opposer les deux pôles.

### 4.6 bis `icons`
`coin` : emoji de la monnaie (`words.bulletin`). Le moteur écrit 🗳️ ; tout texte affiché
(interface, notifications, réponses du serveur) le remplace par cette valeur.

### 4.6 ter `texts` — remplacer des textes du moteur
Facultatif. `{ 'texte source du moteur (en français)': 'texte du jeu' }`, prioritaire sur le
dictionnaire de traduction, dans toutes les langues. Sert quand une phrase du moteur ne
colle pas à l'univers (ex. le mini-jeu `urne` dit « A voté ! » : un jeu de foot met
`'A voté !': 'Psst… deflated!'`). La clé est le texte exact passé à `L()` ou présent dans
le HTML (voir `npm run i18n:check -- --out textes.json` pour la liste). Les jetons `{{…}}`
et variables `{0}` restent utilisables dans la valeur.

### 4.7 `game`
`startDay` (1re case de la frise complète, = `timelines.complete[0].day`), `winPopularity`
(% requis à la case finale), `presentYear`, `eventYear`, `timezone` (fuseau IANA du public
visé : `'Europe/Paris'`, `'America/New_York'`… ; il fixe le changement de jour, la semaine
de classement et l'heure des notifications).

### 4.8 `monetization` — ne pas changer la structure
- `tiers` : **les 3 offres à vie `basique` (1), `premium` (2), `premiumplus` (3)** sont
  obligatoires ; seuls `cents`, `label`, `refEur` (prix barré de référence, alias `ref`) changent.
- `currency` : devise ISO 4217 des prix (`'EUR'` par défaut, `'USD'`…). Affichage et
  paiement web suivent cette devise ; les prix des stores se règlent dans les consoles.
- `iapPrefix` : préfixe des produits d'achat intégré, en général = `brand.appId`.
  Produits à créer **à l'identique** dans App Store Connect et Google Play :
  `<prefix>.basique`, `<prefix>.premium`, `<prefix>.premiumplus` (non-consommables) et
  `<prefix>.<pack.key>` pour chaque pack (consommables).
- `packs` : `{ key, amount, cents, energy, wasCents? }`.
- `admob` : ids AdMob. Vides = blocs de **test** Google (aucun revenu). `publisherId`
  (`pub-…`) génère `app-ads.txt`.

### 4.9 `features`
| Clé | Effet si `false` |
|---|---|
| `multiplayer` | onglet Multi + clans masqués |
| `map` | onglet Carte masqué (carte des départements français) |
| `quiz` | bouton du quiz masqué (`content.quiz` alors facultatif) |
| `chiffrage` | jeu du jour « Combien ça coûte ? » masqué (laisser `false` sauf thème adapté) |
| `story` | pas de séquences entre deux cases (`content.story` alors facultatif) |
| `newsTicker` | pas de bandeau d'actu |
| `customCandidate` | pas de création de personnage perso |
| `unfiltered` | pas de mode « sans filtre » (laisser `false` par défaut) |

### 4.10 `pushBanners`, `ai.newsFeeds`
`pushBanners` : types (`dethrone`, `weekly`, `debate`, `chat`, `announce`, `personal`) qui
ont une image `theme/assets/notif/<type>.jpg` (2:1, ex. 1200×600). `ai.newsFeeds` : URLs de
flux RSS d'actualité liés au thème (sujets du jour) ; vide = sujets de secours de `ai.js`.

---

## 5. `theme/content.js`

Partir du fichier d'exemple et **remplacer toutes les valeurs**. Chaque bloc y est commenté.

### 5.1 `characters` — personnages jouables (et rivaux)
- **4 personnages standard minimum** (6 à 8 conseillé) + **exactement 2 personnages
  `exclusive: true`** (réservés à Premium+, affichés comme « légendes » sur le paywall).
- `id` : minuscules/chiffres, unique, **ne change plus jamais** (sauvegardes, classements).
- `img` : nom de fichier des portraits (`theme/assets/portraits/<img>0.png` et `<img>1.png`).
- `name` : « Prénom Nom » (le nom seul sert dans les écrans courts). `gender` : `'m'|'f'`.
- `face` : 1 emoji ; `style` : sous-titre en MAJUSCULES (ex. `'BUTEUR FLAMBEUR'`) ;
  `party` : son groupe (`words.parti`) ; `color` : `#rrggbb` (bien distinctes entre persos).
- `axisStart` : −100 … +100, à répartir sur tout l'axe.
- `description` : 1 à 2 phrases drôles, affichées au choix du personnage.
- `fixette` : `{ theme, ponts[2], signature }` — l'obsession comique du personnage, comment il
  y ramène tout, sa réplique culte. C'est le moteur de l'humour : être précis.
- `aiBrief` : fiche de jeu d'acteur pour l'IA (voix, tics, références, interdits), 400 à
  1 500 caractères.
- `stats` : `charisme`, `intellect`, `radicalite` de 0 à 100.

### 5.2 `scenarios` — les formats de case
6 scénarios, un par format : `interview`, `debate`, `meeting`, `negotiation`, `crisis`,
`terrain` (les formats sont définis dans `ai.js → formats`). **Au moins un `debate`**
(duels et finale). Champs : `id` (ex. `'sc-debate'`), `format`, `type` (étiquette en
MAJUSCULES, clé de `briefBio`), `icon`, `title`, `description`, `setting`, `playerRole`,
`topics` (≥ 3), `audience`, `npc { name, role, face }`, `stakeUp`, `stakeDown`.

### 5.3 `cast` — les personnages récurrents (non jouables)
Clé = id (minuscules, différent des `characters`). Champs : `name`, `role` (MAJUSCULES),
`face`, `img` (portraits comme 5.1), `color`, `types` (types de scénario où il apparaît),
`decor` (clé de `decors`), `icon`, `gender`, `bio` (1 phrase), `persona` (consignes IA).
6 à 8 figurants conseillés : un journaliste, un présentateur TV, un chroniqueur, une
assistante/coach, un supporter de base, un sponsor…

### 5.4 `finale`, `collectibles`
- `finale` : `{ title, setting, opponents[] }` — la case J-0 oppose le joueur au 1er
  personnage de `opponents` qui n'est pas lui-même (≥ 2 ids de `characters`).
- `collectibles.items` : `{ img, name, anecdote }` (6 à 8), images
  `theme/assets/collectibles/<img>.png` et `<img>_hidden.png`. `eclairCount` : nombre
  d'objets dans la frise courte.

### 5.5 `timelines` — les frises
`complete` (≈ 40 cases, de `game.startDay` à 0) et `eclair` (≈ 20 cases). Chaque case :
- `day` (strictement décroissant), `scenarioId` (un id de `scenarios`), `label` (court) ;
- **soit** `kind` : `debat` (dialogue avec un figurant, + `cast: '<id>'`) ou un mini-jeu
  `poster`, `discours`, `twitter`, `manif`, `budget`, `urne`, `oeufs` ;
- **soit** `opponent` : duel contre un personnage (`premium: true` = case réservée aux
  abonnés, `plusOnly: true` = Premium+, `selfSwap: '<id>'` = remplaçant si le joueur
  incarne lui-même cet adversaire).
- **soit** `kind: 'appel'` : case « Coup de fil », un rival appelle le joueur en appel vidéo
  (voix en temps réel OpenAI, micro requis, 2 min), noté par l'IA. `callWith: '<id>'` = le
  rival (absent = le plus éloigné du joueur sur l'axe) ; sans `plusOnly`, la case est offerte
  **une fois par compte** (ensuite Premium+) ; `plusOnly: true` = Premium+. Textes facultatifs
  dans `minigames.appel` (`emoji`, `label`, `kicker`, `setting`, `description` avec `{name}`,
  `playerRole`). Voix par personnage : `characters[].voice` (`ash`, `ballad`, `cedar`, `echo`,
  `verse`, `coral`, `marin`, `sage`, `shimmer`, `alloy` ; sinon selon `gender`). `noCall: true`
  exclut un personnage. `features.calls: false` coupe les appels.
- **Dernière case obligatoire** : `{ day: 0, scenarioId: '<scénario debate>', label: '…', opponent: 'finale' }`.
- Alterner dialogues, mini-jeux et duels ; les cases `premium`/`plusOnly` sont des
  incitations à l'achat, en mettre quelques-unes réparties sur la frise.

### 5.6 `minigames`
7 mini-jeux, mêmes clés que l'exemple : `emoji`, `label`, `kicker`, `title`, `setting`,
`description`, `playerRole`, `results` (liste de `[titre, texte]`, du meilleur au pire —
`urne` : exactement 4, `oeufs` : exactement 5), plus les textes propres à chacun
(`poster.slogans`, `twitter.fallbackPosts`, `manif.stickers` / `fallbackCauses`,
`budget.texts` / `fallback`, `urne.texts`, `oeufs.texts`). Réécrire chaque mini-jeu dans
l'univers (ex. foot : « la guerre des affiches » → « la guerre des banderoles »), sans
changer la mécanique décrite dans `tuto`.

### 5.7 Autres blocs
- `briefBio` : une phrase par `type` de scénario.
- `suggestedTopics` (≥ 10) : sujets proposés quand le joueur choisit le thème.
- `localNames` (≥ 10) + `localNamesTitle` : interlocuteurs des négociations.
- `hq` : textes du décor de l'accueil (`poster` = 4 mots courts, `office`, `night`, …).
- `reservedClanNames` : noms de clans réservés (vraies équipes, marques…), minuscules sans accents.
- `decors` : textes des décors de dialogue (logos de chaînes, bandeaux…).
- `quiz` (si `features.quiz`) : `title`, `questions` (6 à 10 affirmations `{ e, t }`),
  `positions` = pour **chaque** personnage, un entier de −2 à +2 par affirmation.
- `story` (si `features.story`) : `kindText`, `npcLines` (par id de `cast`), `chips`,
  `rota`, `extras`, `encounters`, `papers`, `headlines`.
- `navbar` (facultatif) : `{ labels: { debat, map, campaign, board, multi }, icons, palette }`.

---

## 6. `theme/ai.js` — consignes de l'IA

Fournisseur : Moon AI (OpenAI en secours). Ce fichier n'est jamais envoyé au navigateur.
Réécrire chaque bloc pour l'univers, en gardant les clés :
`context`, `narrator`, `namesRule(names, groups)`, `epoch(presentYear, eventYear)`, `scope`,
`axis.left/right` (ce que signifie une réponse de chaque pôle), `formats` (une consigne
par format de scénario), `beats` (arcs narratifs), `choiceFormats`, `humor`, `topics`,
`events`, `evalExamples`, `guard`, `moderationContext`, `ticker`, `debates`,
`manifCauses`, `budget`, `speech` (facultatif : cadre du mini-jeu Discours, qui l'emporte sur
« grand discours devant le public » ; ex. qui parle, à qui, et ce qu'est une gaffe dans cet univers).
`unfiltered` (facultatif : remplace tout le bloc du mode « sans filtre », ton, vocabulaire
d'insultes **dans la langue du jeu**, exemples, limites absolues ; garder les limites).

Règles de contenu, **non négociables** :
- Univers **100 % fictif** : aucun nom de vraie personne vivante, de vrai club, de vraie
  marque ou de vraie organisation, ni dans `content.js` ni dans les exemples de `ai.js`.
- Humour bienveillant : on se moque de l'**obsession** des personnages, jamais d'un groupe
  (origine, religion, genre, handicap, orientation, minorité).
- Tout public (12+) : pas de sexe, pas de violence graphique, pas de drogue valorisée.
- Français uniquement, tutoiement du joueur.

---

## 7. Images et son (`theme/assets/`)

| Fichier | Format | Remarques |
|---|---|---|
| `portraits/<img>0.png`, `<img>1.png` | PNG 512×512 **fond transparent** | buste face caméra, pixel art ou illustration ; `0` = bouche fermée, `1` = bouche ouverte (animation de parole), même cadrage exact. Un couple par `characters[].img` et `cast[].img` |
| `portraits/profile.png` | PNG 512×512 transparent | avatar par défaut du joueur |
| `collectibles/<img>.png` | PNG 1000×1000 transparent | l'objet, centré |
| `collectibles/<img>_hidden.png` | idem | silhouette sombre du même objet (avant obtention) |
| `logo.png` | PNG 512×512 | logo carré (notifications, images de partage) |
| `icon.png` | PNG **1024×1024 opaque**, sans coins arrondis | icône d'appli (iOS, Android, favicons) |
| `splash.png` | PNG **2732×2732** | logo centré dans le tiers central, fond uni = `colors['--splash-bg']` |
| `background.png` | PNG ≈ 1408×768 | décor flouté derrière le jeu sur ordinateur |
| `og-image.jpg` | JPG **1200×630** | aperçu des liens partagés |
| `music.mp3` | MP3 en boucle, 60–120 s, ≤ 1 Mo | musique d'ambiance |
| `notif/<type>.jpg` | JPG 2:1 | facultatif, voir `pushBanners` |

Les icônes et splash natifs, favicons et `og-twitter.jpg` sont **générés** par
`npm run theme:apply` à partir de ces fichiers.

---

## 7 bis. Habillage (`theme/skin.js`, `theme/skin.css`) — facultatif

Pour remplacer des **décors dessinés par le moteur** (sans toucher au moteur, donc sans
conflit lors des mises à jour du template). `theme/skin.js` définit `window.GAME_SKIN` ;
toute clé absente garde le décor par défaut. `theme/skin.css` est chargé après
`css/styles.css` pour restyler. Les drapeaux des décors (meeting, bureau, manif, urne,
podium) utilisent les variables `--flag-h` (bandes horizontales), `--flag-v` (drapeau qui
pend), `--flag-a` / `--flag-b` (bords de banderole) : les redéfinir dans `:root` de `skin.css`
pour un autre pays.

| Clé | Remplace |
|---|---|
| `hq.<étape>(c, o, kit)` | décor de l'accueil (`js/hq.js`) ; étapes : `vide` (pas de partie), `garage` (> J-225), `permanence` (> J-150), `qg` (> J-30), `soiree`, `elysee` (victoire). `c` = pinceaux SVG, `o` = géométrie de la pièce, `kit` = outils du moteur (`shell`, `floorLines`, `floorBox`, `glow`, `poster`, `flagPole`…) |
| `hq.body(female, col, raised, kit)` | le personnage de l'accueil et de la frise ; renvoie `<svg class="hq-body" viewBox="0 -10 24 40">…</svg>` (`kit.canvas()` donne les pinceaux, `raised` = poing levé quand la popularité est haute) |
| `decorImages` | images des décors de dialogue, par clé (`debate`, `matinale`, `tvnews`, `radio`, `crisis`, `meeting`, `market`, `office`, `summit`) : `{ radio: 'theme/assets/decors/radio.jpg' }`. Format paysage ≈ 16:9, cadré « cover » (bas des côtés laissé libre pour les personnages) ; le bandeau défilant du décor est conservé |
| `flagColors` | 3 couleurs de la bande en haut de la carte de partage (par défaut bleu-blanc-rouge) |
| `timeline.colors` | couleurs du décor de la frise (`js/tlscenery.js` → `C` : `roofRed`, `roofBlue`, `wallA`…) |
| `timeline.village(k, x, y, r)` | les maisons de campagne de la frise (emprise : 12 × 16 pixels logiques au-dessus de `(x, y)`). `k` = outils de dessin (`px`, `diamond`, `stamp`, `shadow`, `isoBox`, `isoBand`, `isoWindows`, `pine`, `oak`, `C`, `W`, `H`), `r()` = aléatoire déterministe ; 1 pixel logique = 3 px écran |
| `timeline.building(k, x, y, r, u)` | les immeubles de ville (`u` = urbanisation 0…1) : renvoie `{ h, draw() }` ou `null` pour garder celui du moteur |
| `timeline.landmarks` | grands repères posés une fois chacun : `[{ at, w, h, draw(k, x, y, r) }]` (`at` : 0 = 1re case, 1 = dernière ; `(x, y)` = milieu du bas) ; jamais sur la route, une case ou un libellé |
| `minigames.poster` | `sceneHTML` (décor), `paperHTML(cand, slogan, isOwn, kit)` (une carte), `bg` (couleurs des cartes adverses) |
| `minigames.urne` | `wallHTML`, `tableHTML`, `envHTML` (garder `#mgu-env-name` si utile), `urnHTML` (garder `#mgu-fill` et `#mgu-counter`), `asseSVG`, `otherSVG` (les 2 personnages) |
| `minigames.oeufs` | `proj` (`[{ k, html, name, hit, sound }]` : `hit` = message quand on est touché, `sound` = `thud`, `splat-egg`…), `decorSVG` (chaîne ou fonction), `crowdSVG` |
| `minigames.manif` | `boardColors`, `inks` |

Les classes CSS des éléments remplacés sont libres ; les `id` cités ci-dessus doivent
rester présents. Les textes passent par `texts` (§ 4.6 ter).

---

## 7 ter. Code du jeu (`theme.js → code`, `theme/server/`) — facultatif

Pour un mode de jeu qui n'existe pas dans le moteur, sans toucher au moteur (pas de conflit
lors des mises à jour du template).

**Navigateur** : `theme.js → code: { scripts: ['theme/duel.js'], styles: ['theme/duel.css'] }`.
Chargés par `js/theme-scripts.js` après le moteur, dans l'ordre, avant l'ouverture des écrans.
Uniquement des fichiers de `theme/` (hors `theme/server/`). Un fichier partagé avec le serveur
(ex. `theme/duel-core.js` au format UMD) se met aussi dans `code.scripts`.

Le moteur appelle `window.GAME_DUEL` s'il existe :

| Accroche | Rôle |
|---|---|
| `play(ctx)` | remplace le face-à-face contre une star rivale (cases avec `opponent`, et la finale). `ctx` = `{ player, opponent, scenario, node, finale, seed, stakeUp, stakeDown, mult }`. Renvoie une promesse : `{ popDelta, title, narrative, memo }` (résultat du scénario), ou `null` si le joueur a abandonné. Les dialogues avec les figurants ne changent pas. |
| `stop()` | appelé quand le joueur quitte le scénario (fenêtre « Quitter ») : arrêter les animations, cacher l'écran. |
| `hub(el)` | remplace le contenu de l'onglet {{Debats}} de la page Multijoueur (`el` = `#mp-view-debats`, rendu à chaque ouverture de l'onglet). Garder un élément `#mp-trophies` pour la puce des trophées. |
| `history()` | bouton 📜 de la page Multijoueur. |
| `rounds` | (facultatif) nombre de manches du duel, affiché au briefing à la place des tours du dialogue. |
| `brief(sc)` | (facultatif) renvoie `{ description, playerRole }` : textes du briefing propres au duel (à la place de ceux du scénario). |

Le moteur appelle aussi `window.GAME_MAP` s'il existe (et si `features.map` est vrai) : carte propre au jeu, à la place de la carte de France.

| Accroche | Rôle |
|---|---|
| `open(el, { area })` | appelé à chaque ouverture de l'onglet Carte (`el` = l'écran `[data-screen="map"]`, déjà affiché ; la barre du haut, le compteur {{de:bulletins}} et la barre de navigation restent au moteur). `area` = zone à ouvrir directement (notification), sinon `null`. Le moteur ne charge alors ni la carte de France, ni ses votes, ni sa fenêtre « ton département ». Garder des éléments `#map-viewport` et `#map-reset` pour le tutoriel. |
| `close()` | appelé à chaque changement d'écran hors de la carte (arrêter minuteurs et animations ; peut être appelé plusieurs fois). |

`window.MapPixel.init(svg)` (rendu 8-bit, `path.dep` colorés par `style.fill`) et `MapPixel.render()` sont réutilisables.

Outils du moteur : `GameUI` (`showScreen`, `toast`, `getUser`, `askAbort`, `rewardBurst`…), `GameState`, `L()`, `W()`, `I18N`,
`Auth.theme(méthode, chemin, corps)` (appel authentifié à `/api/theme/<chemin>`).

**Serveur** : `theme/server/index.js` (jamais publié : bloqué sur le site et hors de l'appli native)
exporte `module.exports = (deps) => ({ handle(req, res, url) })`, monté sur `/api/theme/*` ;
`handle` renvoie `true` s'il a répondu. `deps` = `{ storage, sendJson, readBody, rateLimit, getSessionUser,
userLevel, questBump, pushTo, trophyGain, hasLink, stripLinks, normName, weekKey, weekEndsAt, TH, L }`
(`weekKey()` = n° de la semaine, lundi 00:00 dans le fuseau du jeu ; `weekEndsAt()` = fin de la semaine, en ms).
`npm run theme:check` vérifie que les fichiers déclarés existent.

## 8. Commandes

| Commande | Rôle |
|---|---|
| `npm run theme:check` | vérifie le thème (champs, ids croisés, images, jetons). À lancer après chaque génération |
| `npm run theme:apply` | applique le thème aux fichiers qui ne le lisent pas en direct : Capacitor, Xcode (bundle id, nom, AdMob, AppLovin, Singular), Android (package, nom, AdMob…), icônes/splash, `<head>` SEO de `index.html`/`get.html`, `app-ads.txt`. Idempotent : relançable à volonté |
| `npm run i18n:check` | vérifie que chaque texte du moteur a sa traduction dans `js/lang/<locale>.js` (`-- --out manquants.json` pour les lister, `-- --unused` pour les traductions orphelines). À lancer après une mise à jour du moteur pour un jeu non francophone |
| `npm start` | serveur local http://localhost:3000 |
| `npm run build` puis `npx cap sync` | appli native |

---

## 9. Mises à jour du moteur (template → jeux)

Dans chaque jeu, une seule fois :

```bash
git remote add template https://github.com/MyMotox/game_template.git
```

Puis à chaque amélioration du moteur :

```bash
git fetch template
git merge template/main --allow-unrelated-histories   # la 1re fois seulement ce flag
npm run theme:check && npm run theme:apply
```

Comme un jeu ne modifie que `theme/` (et les fichiers générés par `theme:apply`), la fusion
ne crée pas de conflit sur le moteur. En cas de conflit sur un fichier de `theme/`, **garder
la version du jeu** ; sur un fichier généré, prendre n'importe laquelle puis relancer
`npm run theme:apply`. Une nouvelle clé ajoutée au thème d'exemple doit être reportée dans
chaque jeu (`theme:check` la signale si elle est obligatoire).

### 9.1 Écrire du texte dans le moteur (multilingue)

Tout texte visible ajouté au moteur (JS client, `lib/`, `server.js`) passe par `L()` :

```js
toast(L('Bravo, {{ton:candidat}} gagne {0} {{electeurs}} !', [n]));
```

- Le 1er argument est **le texte français littéral** (il sert de clé de traduction) ; les
  valeurs variables vont dans `{0}`, `{1}`… (tableau) ou `{nom}` (objet), jamais par
  concaténation ou `${…}`.
- En français, `L()` renvoie le texte tel quel ; sinon il cherche sa traduction dans
  `js/lang/<locale>.js` (clé = texte français, valeur = traduction avec jetons anglais).
- Le HTML statique (`index.html`…) est traduit automatiquement s'il figure au dictionnaire.
- Formats : `I18N.num(n)`, `I18N.date(d, opts)`, `I18N.money(cents/100)`, `I18N.today()`.
- Après l'ajout de textes : `npm run i18n:check -- --out manquants.json`, traduire, ajouter
  au dictionnaire, relancer jusqu'à « manquants : 0 ».

---

## 10. Demande type pour générer un thème avec Claude

> Lis `THEME.md`, `theme/theme.js`, `theme/content.js` et `theme/ai.js` du template.
> Génère un nouveau thème **« <univers, ex. football amateur> »** : nom du jeu « <nom> »,
> domaine « <domaine> », appId « <com.societe.jeu> ». Réécris les trois fichiers en entier
> en conservant exactement leur structure et toutes leurs clés, en respectant toutes les
> règles de THEME.md (univers fictif, 2 personnages exclusive, frises valides, jetons
> connus, pas de violet). Donne ensuite la liste des images à produire (§ 7) avec, pour
> chacune, une description visuelle cohérente (même style graphique pour tous les portraits).
> Termine en lançant `npm run theme:check` et corrige jusqu'à « Thème OK ».
