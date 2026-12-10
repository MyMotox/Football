# game_template — moteur de jeu en marque blanche

Template de tous les jeux mobiles IA de Penguin Studio.

Template **privé** d'un jeu mobile + web : on choisit un personnage, on avance sur une frise
de cases (dialogues IA, duels, mini-jeux), on gagne des points de popularité jusqu'à la
finale. Tout l'univers (nom, couleurs, vocabulaire, personnages, textes, images, consignes
de l'IA) vient du dossier `theme/` : **un dépôt par jeu, un thème par dépôt.**

Le thème fourni (« Valmont », un concours de talents dans une ville imaginaire) est un
**thème de démonstration neutre** : il sert d'exemple complet et de base de test.

➡️ **Créer un jeu : lire [THEME.md](THEME.md).**

## Démarrage local

```bash
npm install
cp .env.example .env          # au minimum MOONAI_API_KEY (ou OPENAI_API_KEY)
npm run theme:check           # vérifie le thème
npm start                     # http://localhost:3000
```

Sans Redis, les comptes sont stockés dans `data/` (gitignoré). Pour tout remettre à zéro :
supprimer `data/`, puis `localStorage.clear()` dans la console du navigateur.

## Ce que le moteur fournit (identique dans tous les jeux)

- **Jeu** : choix du personnage (ou création), frise complète / éclair, dialogues IA notés,
  duels, finale, 7 mini-jeux, objets à collectionner, quêtes, série quotidienne, quiz.
- **Social** : multijoueur en ligne, clans, classements (national, carte), « La Place »
  (propositions des joueurs), images de partage, liens d'invitation (`/get`).
- **Monétisation** : offres à vie Basique / **Premium** / **Premium+** (cumulatives) + packs
  de monnaie ; Stripe sur le web, achats intégrés Apple / Google dans l'appli (l'iOS est
  limité aux achats intégrés) ; publicités AdMob (interstitiel, récompensée, bannière) +
  médiation AppLovin. Le **violet est réservé** à l'interface Premium.
- **Comptes** : e-mail + mot de passe, Sign in with Apple, Google.
- **IA** : Moon AI (OpenAI en secours, modération incluse), consignes dans `theme/ai.js`.
- **Rétention** : notifications locales et push (APNs / FCM), carte hebdo, alertes.
- **Mesure** : Singular (attribution), TikTok Events API, page admin `/stats`.

## Organisation

```
theme/                 ← LE THÈME (seul dossier modifié par un jeu)
  theme.js             marque, couleurs, vocabulaire, monétisation, fonctionnalités
  content.js           personnages, scénarios, frise, mini-jeux, textes
  ai.js                consignes de l'IA (serveur uniquement)
  assets/              portraits, objets, logo, icône, splash, fond, musique
js/                    client (SPA vanilla, sans build)
  theme-words.js       moteur des jetons {{…}} (vocabulaire du thème)
  app.js, state.js…    jeu, état, écrans
css/                   styles
lib/                   serveur : handler.js (routes API), storage, push, clans, theme.js
api/[...path].js       point d'entrée Vercel (toutes les routes /api/*)
server.js              serveur local
scripts/
  theme-check.js       npm run theme:check
  theme-apply.js       npm run theme:apply (natif, icônes, SEO, app-ads.txt)
  copy-web.js          npm run build → www/ (appli native)
  admin-password.js    mot de passe de la page /stats
android/, ios/         projets natifs Capacitor (identifiants réglés par theme:apply)
```

Le frontend est statique ; le backend est une seule fonction (`lib/handler.js`) servie par
`server.js` en local et par `api/[...path].js` sur Vercel.

## Mise en production

1. **Vercel** : importer le dépôt, ajouter **Storage → Upstash Redis** (obligatoire : le
   disque Vercel est en lecture seule), puis les variables de `.env.example`.
2. **Domaine** : celui de `theme.js → brand.domain`.
3. **Stores** : `npm run theme:apply`, puis `npm run cap:sync`, `npm run cap:open:ios` /
   `cap:open:android`. Les applis chargent le site en ligne (`server.url` de
   `capacitor.config.json`) : une mise à jour web est visible sans republier l'appli.
4. Produits d'achat intégré, AdMob, Firebase (`google-services.json`,
   `GoogleService-Info.plist`, à ajouter à la main, gitignorés) : voir THEME.md § 4.8.

Les fichiers de signature (`*.jks`, `*.keystore`, `*.p8`, `*.p12`), `.env` et `data/` ne
doivent **jamais** être commités (`.gitignore` les exclut).

## Mises à jour du moteur

Les améliorations du moteur se font **dans ce template**, puis chaque jeu les récupère par
`git fetch template && git merge template/main` (voir THEME.md § 9).
