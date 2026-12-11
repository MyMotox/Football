#!/usr/bin/env node
/* ===========================================================
   npm run theme:check — vérifie un thème AVANT de le tester.
   Contrôle theme/theme.js, theme/content.js, theme/ai.js et theme/assets/ :
   champs obligatoires, ids croisés (frise → scénarios / personnages), images
   manquantes, jetons {{…}} inconnus, guillemets interdits dans les mots…
   Sortie : liste d'ERREURS (bloquantes) et d'AVERTISSEMENTS. Code 1 s'il y a des erreurs.
   =========================================================== */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const TH = path.join(ROOT, 'theme');
const A = path.join(TH, 'assets');
const errors = [];
const warns = [];
const err = (m) => errors.push(m);
const warn = (m) => warns.push(m);

function load(file) {
  try { return require(path.join(TH, file)); } catch (e) { err(`theme/${file} illisible : ${e.message}`); return null; }
}
const THEME = load('theme.js') || {};
const C = load('content.js') || {};
const AI = load('ai.js') || {};
const TW = require(path.join(ROOT, 'js', 'theme-words.js'))(THEME);

const exists = (rel) => fs.existsSync(path.join(A, rel));
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const HEX = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);

/* ---------------- theme.js ---------------- */
const B = THEME.brand || {};
['name', 'tagline', 'description', 'seoTitle', 'domain', 'appId', 'appName', 'supportEmail', 'themeColor', 'newsName', 'newsTag'].forEach((k) => {
  if (!B[k] || typeof B[k] !== 'string') err(`brand.${k} manquant`);
});
if (!Array.isArray(B.wordmark) || B.wordmark.length !== 2) err('brand.wordmark doit être un tableau de 2 morceaux');
if (B.domain && /^https?:|\//.test(B.domain)) err('brand.domain : sans https:// ni « / » (ex. monjeu.fr)');
if (B.appId && !/^[a-z][a-z0-9]*(\.[a-z][a-z0-9_]*){2,}$/.test(B.appId)) err('brand.appId : format com.societe.jeu (minuscules, sans tiret)');
if (B.appStoreId && !/^\d+$/.test(B.appStoreId)) err('brand.appStoreId : chiffres uniquement');
if (B.themeColor && !HEX.test(B.themeColor)) err('brand.themeColor : couleur #rrggbb');
if (B.appName && B.appName.length > 30) warn('brand.appName > 30 caractères : tronqué sous l\'icône');
['instagram', 'tiktok'].forEach((k) => { if (B[k] && !/^https:\/\//.test(B[k])) err(`brand.${k} : URL complète https://… ou vide`); });

const P = THEME.publisher || {};
['legalName', 'tradeName', 'director', 'email'].forEach((k) => { if (!P[k]) err(`publisher.${k} manquant (mentions légales)`); });

const COL = THEME.colors || {};
['--bg', '--bg-soft', '--bg-card', '--bg-elev', '--accent', '--accent-soft', '--blue', '--yellow', '--hl', '--hl-soft', '--splash-bg'].forEach((k) => {
  if (!COL[k]) err(`colors['${k}'] manquant`);
});
Object.entries(COL).forEach(([k, v]) => {
  if (!k.startsWith('--')) err(`colors : clé « ${k} » doit commencer par --`);
  if (!HEX.test(v)) err(`colors['${k}'] : couleur hexadécimale attendue (${v})`);
  if (/^--purple/.test(k)) err(`colors['${k}'] : le violet est réservé aux offres Premium, ne pas le surcharger`);
});

const HQ = THEME.hq || {};
if (!Array.isArray(HQ.flag) || HQ.flag.length !== 3 || !HQ.flag.every((c) => HEX6.test(c))) err('hq.flag : 3 couleurs #rrggbb');
if (!Array.isArray(HQ.flag2) || HQ.flag2.length !== 2 || !HQ.flag2.every((c) => HEX6.test(c))) err('hq.flag2 : 2 couleurs #rrggbb');

/* Langue, devise, fuseau */
const LOC = THEME.locale || 'fr';
if (!/^[a-z]{2}$/.test(LOC)) err(`locale : code langue en 2 lettres (« fr », « en »)`);
else if (LOC !== 'fr' && !fs.existsSync(path.join(ROOT, 'js', 'lang', LOC + '.js'))) err(`locale « ${LOC} » : dictionnaire js/lang/${LOC}.js absent`);
const CUR = (THEME.monetization || {}).currency;
if (CUR !== undefined && !/^[A-Z]{3}$/.test(CUR)) err('monetization.currency : code ISO 4217 (« EUR », « USD »)');
const TZ = (THEME.game || {}).timezone;
if (TZ) { try { new Intl.DateTimeFormat('en', { timeZone: TZ }); } catch (e) { err(`game.timezone « ${TZ} » inconnu (ex. « Europe/Paris », « America/New_York »)`); } }

if (THEME.texts !== undefined) {
  if (!isObj(THEME.texts)) err('texts : objet { \'texte source du moteur\': \'texte du jeu\' }');
  else Object.entries(THEME.texts).forEach(([k, v]) => { if (typeof v !== 'string') err(`texts[« ${k.slice(0, 40)} »] : chaîne attendue`); });
}

const WORDS = THEME.words || {};
const REQUIRED_WORDS = ['marque', 'candidat', 'electeur', 'bulletin', 'campagne', 'election', 'president', 'elysee', 'parti', 'clan',
  'monument', 'qg', 'pays', 'sondage', 'debat', 'rival', 'programme', 'ligne', 'gauche', 'droite', 'axe', 'jour'];
REQUIRED_WORDS.forEach((k) => { if (WORDS[k] === undefined) err(`words.${k} manquant`); });
Object.entries(WORDS).forEach(([k, w]) => {
  if (k !== k.toLowerCase() || /[^a-z]/.test(k)) err(`words : clé « ${k} » en minuscules sans accent`);
  const vals = typeof w === 'string' ? [w] : (isObj(w) ? [w.s, w.p] : []);
  if (!isObj(w) && typeof w !== 'string') err(`words.${k} : chaîne ou { s, p, g, v, an }`);
  if (isObj(w) && !w.s) err(`words.${k}.s manquant`);
  if (isObj(w) && w.g && !['m', 'f'].includes(w.g)) err(`words.${k}.g : 'm' ou 'f'`);
  vals.filter(Boolean).forEach((v) => { if (/["{}<>]/.test(v)) err(`words.${k} : caractères interdits (" { } < >) dans « ${v} »`); });
});

const AX = THEME.axis || {};
['left', 'right'].forEach((s) => {
  const x = AX[s] || {};
  if (!x.label || !x.emoji || !HEX.test(x.color || '')) err(`axis.${s} : { label, emoji, color #rrggbb }`);
});

const G = THEME.game || {};
['startDay', 'winPopularity', 'presentYear', 'eventYear'].forEach((k) => { if (typeof G[k] !== 'number') err(`game.${k} : nombre`); });
if (G.winPopularity < 1 || G.winPopularity > 100) err('game.winPopularity : entre 1 et 100');

const M = THEME.monetization || {};
const T = M.tiers || {};
['basique', 'premium', 'premiumplus'].forEach((k, i) => {
  const t = T[k];
  if (!t) { err(`monetization.tiers.${k} manquant (les 3 offres sont obligatoires)`); return; }
  if (t.level !== i + 1) err(`monetization.tiers.${k}.level doit valoir ${i + 1}`);
  if (!Number.isInteger(t.cents) || t.cents < 99) err(`monetization.tiers.${k}.cents : entier en centimes`);
});
if (!M.iapPrefix || !/^[a-z][a-z0-9.]*$/.test(M.iapPrefix)) err('monetization.iapPrefix : ex. com.societe.jeu');
if (!Array.isArray(M.packs) || !M.packs.length) err('monetization.packs : au moins un pack');
(M.packs || []).forEach((p, i) => {
  if (!/^[a-z0-9]+$/.test(p.key || '')) err(`monetization.packs[${i}].key : minuscules/chiffres`);
  ['amount', 'cents', 'energy'].forEach((k) => { if (!Number.isInteger(p[k])) err(`monetization.packs[${i}].${k} : entier`); });
});
const AD = M.admob || {};
if (AD.publisherId && !/^pub-\d+$/.test(AD.publisherId)) err('monetization.admob.publisherId : « pub-123… »');
['ios', 'android'].forEach((os) => {
  const o = AD[os] || {};
  if (o.appId && !/^ca-app-pub-\d+~\d+$/.test(o.appId)) err(`admob.${os}.appId : ca-app-pub-…~…`);
  ['interstitial', 'rewarded', 'banner'].forEach((k) => { if (o[k] && !/^ca-app-pub-\d+\/\d+$/.test(o[k])) err(`admob.${os}.${k} : ca-app-pub-…/…`); });
  if (!o.appId) warn(`admob.${os} vide : ids de TEST Google (aucun revenu publicitaire)`);
});

const F = THEME.features || {};
['multiplayer', 'map', 'quiz', 'chiffrage', 'story', 'newsTicker', 'customCandidate', 'unfiltered'].forEach((k) => {
  if (typeof F[k] !== 'boolean') err(`features.${k} : true ou false`);
});
(THEME.pushBanners || []).forEach((t) => {
  if (!['dethrone', 'weekly', 'debate', 'chat', 'announce', 'personal'].includes(t)) err(`pushBanners : type inconnu « ${t} »`);
  else if (!exists(`notif/${t}.jpg`)) err(`pushBanners : theme/assets/notif/${t}.jpg manquant`);
});

/* ---------------- content.js ---------------- */
const chars = Array.isArray(C.characters) ? C.characters : (err('characters manquant'), []);
const charIds = new Set();
chars.forEach((c, i) => {
  const at = `characters[${i}] (${c.id || '?'})`;
  if (!/^[a-z][a-z0-9]*$/.test(c.id || '')) err(`${at}.id : minuscules/chiffres, sans tiret`);
  if (charIds.has(c.id)) err(`${at} : id en double`);
  charIds.add(c.id);
  ['name', 'face', 'img', 'style', 'party', 'color', 'description', 'aiBrief'].forEach((k) => { if (!c[k]) err(`${at}.${k} manquant`); });
  if (!['m', 'f'].includes(c.gender)) err(`${at}.gender : 'm' ou 'f'`);
  if (c.color && !HEX.test(c.color)) err(`${at}.color : #rrggbb`);
  if (typeof c.axisStart !== 'number' || c.axisStart < -100 || c.axisStart > 100) err(`${at}.axisStart : nombre de -100 à 100`);
  if (!c.fixette || !c.fixette.theme || !Array.isArray(c.fixette.ponts) || !c.fixette.signature) err(`${at}.fixette : { theme, ponts[], signature }`);
  const st = c.stats || {};
  ['charisme', 'intellect', 'radicalite'].forEach((k) => { if (typeof st[k] !== 'number' || st[k] < 0 || st[k] > 100) err(`${at}.stats.${k} : 0 à 100`); });
  if (c.img) ['0', '1'].forEach((f) => { if (!exists(`portraits/${c.img}${f}.png`)) err(`${at} : theme/assets/portraits/${c.img}${f}.png manquant`); });
  if (c.name && c.name.split(' ').length < 2) warn(`${at}.name : « Prénom Nom » conseillé (le nom de famille sert dans les écrans courts)`);
});
const rivals = chars.filter((c) => !c.exclusive);
const legends = chars.filter((c) => c.exclusive);
if (rivals.length < 4) err(`characters : au moins 4 personnages jouables sans « exclusive » (${rivals.length})`);
if (rivals.length >= 4 && rivals.length < 6) warn(`characters : ${rivals.length} personnages standard, 6 à 8 conseillés`);
if (legends.length !== 2) err(`characters : exactement 2 personnages « exclusive: true » (Premium+) attendus par le paywall (${legends.length})`);

const scen = Array.isArray(C.scenarios) ? C.scenarios : (err('scenarios manquant'), []);
const scenIds = new Set();
const FORMATS = Object.keys(AI.formats || {});
scen.forEach((s, i) => {
  const at = `scenarios[${i}] (${s.id || '?'})`;
  if (!s.id) err(`${at}.id manquant`);
  if (scenIds.has(s.id)) err(`${at} : id en double`);
  scenIds.add(s.id);
  if (!FORMATS.includes(s.format)) err(`${at}.format : un de ${FORMATS.join(', ')}`);
  ['type', 'icon', 'title', 'description', 'setting', 'playerRole', 'audience'].forEach((k) => { if (!s[k]) err(`${at}.${k} manquant`); });
  if (!Array.isArray(s.topics) || s.topics.length < 3) err(`${at}.topics : au moins 3 sujets`);
  if (!s.npc || !s.npc.name || !s.npc.role) err(`${at}.npc : { name, role, face }`);
  if (typeof s.stakeUp !== 'number' || typeof s.stakeDown !== 'number') err(`${at}.stakeUp / stakeDown : nombres`);
  if (C.briefBio && !C.briefBio[s.type]) warn(`${at} : pas de briefBio['${s.type}']`);
});
if (!scen.some((s) => s.format === 'debate')) err('scenarios : il faut au moins un scénario de format « debate » (duels + finale)');

const CAST = isObj(C.cast) ? C.cast : (err('cast manquant'), {});
const DECORS = Object.keys(C.decors || {});
Object.entries(CAST).forEach(([k, p]) => {
  const at = `cast.${k}`;
  if (!/^[a-z][a-z0-9]*$/.test(k)) err(`${at} : clé en minuscules/chiffres`);
  if (charIds.has(k)) err(`${at} : même id qu'un personnage jouable`);
  ['name', 'role', 'face', 'img', 'color', 'bio', 'persona'].forEach((f) => { if (!p[f]) err(`${at}.${f} manquant`); });
  if (!['m', 'f'].includes(p.gender)) err(`${at}.gender : 'm' ou 'f'`);
  if (p.decor && !DECORS.includes(p.decor)) err(`${at}.decor « ${p.decor} » : un de ${DECORS.join(', ')}`);
  if (p.img) ['0', '1'].forEach((f) => { if (!exists(`portraits/${p.img}${f}.png`)) err(`${at} : theme/assets/portraits/${p.img}${f}.png manquant`); });
});

const FIN = C.finale || {};
if (!FIN.title || !FIN.setting) err('finale : { title, setting, opponents }');
if (!Array.isArray(FIN.opponents) || FIN.opponents.length < 2) err('finale.opponents : au moins 2 ids de personnages');
(FIN.opponents || []).forEach((id) => { if (!charIds.has(id)) err(`finale.opponents : « ${id} » n'est pas un personnage`); });

const COLL = C.collectibles || {};
if (!Array.isArray(COLL.items) || !COLL.items.length) err('collectibles.items manquant');
(COLL.items || []).forEach((it, i) => {
  if (!it.img || !it.name || !it.anecdote) err(`collectibles.items[${i}] : { img, name, anecdote }`);
  if (it.img) ['', '_hidden'].forEach((s) => { if (!exists(`collectibles/${it.img}${s}.png`)) err(`collectibles.items[${i}] : theme/assets/collectibles/${it.img}${s}.png manquant`); });
});
if (!(COLL.eclairCount >= 1 && COLL.eclairCount <= (COLL.items || []).length)) err('collectibles.eclairCount : entre 1 et le nombre d\'objets');

const KINDS = ['debat', 'poster', 'discours', 'twitter', 'manif', 'budget', 'urne', 'oeufs', 'appel'];
const TL = C.timelines || {};
['complete', 'eclair'].forEach((name) => {
  const tl = TL[name];
  if (!Array.isArray(tl) || tl.length < 5) { err(`timelines.${name} : tableau d'au moins 5 cases`); return; }
  let prev = Infinity;
  tl.forEach((n, i) => {
    const at = `timelines.${name}[${i}] (J-${n.day})`;
    if (typeof n.day !== 'number' || n.day >= prev) err(`${at} : « day » strictement décroissant`);
    prev = n.day;
    if (!scenIds.has(n.scenarioId)) err(`${at}.scenarioId « ${n.scenarioId} » inconnu`);
    if (!n.label) err(`${at}.label manquant`);
    if (n.kind && !KINDS.includes(n.kind)) err(`${at}.kind « ${n.kind} » : un de ${KINDS.join(', ')}`);
    if (n.kind && n.opponent) err(`${at} : « kind » et « opponent » sont exclusifs`);
    if (!n.kind && !n.opponent) err(`${at} : il faut « kind » (case normale / mini-jeu) ou « opponent » (duel)`);
    if (n.cast && !CAST[n.cast]) err(`${at}.cast « ${n.cast} » absent de cast`);
    if (n.opponent && n.opponent !== 'finale' && !charIds.has(n.opponent)) err(`${at}.opponent « ${n.opponent} » n'est pas un personnage`);
    if (n.selfSwap && !charIds.has(n.selfSwap)) err(`${at}.selfSwap « ${n.selfSwap} » n'est pas un personnage`);
    if (n.opponent && n.opponent !== 'finale' && !n.selfSwap && !(chars.find((c) => c.id === n.opponent) || {}).exclusive) warn(`${at} : duel sans selfSwap (si le joueur incarne ${n.opponent}, la case sera sautée)`);
    if (n.kind === 'appel' && n.callWith && n.callWith !== 'auto' && !charIds.has(n.callWith)) err(`${at}.callWith « ${n.callWith} » n'est pas un personnage`);
    if (n.kind === 'appel' && F.calls === false) warn(`${at} : case « Coup de fil » alors que features.calls est coupé (case sautée)`);
    if (n.kind && n.kind !== 'debat' && n.kind !== 'appel' && C.minigames && !C.minigames[n.kind === 'twitter' ? 'twitter' : n.kind]) err(`${at} : minigames.${n.kind} manquant`);
  });
  const last = tl[tl.length - 1];
  if (!last || last.day !== 0 || last.opponent !== 'finale') err(`timelines.${name} : la dernière case doit être { day: 0, opponent: 'finale', scenarioId: <format debate> }`);
  if (name === 'complete' && tl[0] && tl[0].day !== G.startDay) err(`timelines.complete[0].day doit valoir game.startDay (${G.startDay})`);
  if (name === 'complete' && (COLL.items || []).length > tl.length) warn('collectibles : plus d\'objets que de cases');
});

const MG = C.minigames || {};
['poster', 'discours', 'twitter', 'manif', 'budget', 'urne', 'oeufs'].forEach((k) => {
  const g = MG[k];
  if (!g) { err(`minigames.${k} manquant`); return; }
  ['emoji', 'label', 'kicker', 'title', 'setting', 'description', 'playerRole'].forEach((f) => { if (!g[f]) err(`minigames.${k}.${f} manquant`); });
  if (!Array.isArray(g.results) || !g.results.length || !g.results.every((r) => Array.isArray(r) && r.length === 2)) err(`minigames.${k}.results : tableau de [titre, texte]`);
});
if (MG.urne && (!Array.isArray(MG.urne.results) || MG.urne.results.length !== 4)) err('minigames.urne.results : exactement 4 entrées');
if (MG.oeufs && (!Array.isArray(MG.oeufs.results) || MG.oeufs.results.length !== 5)) err('minigames.oeufs.results : exactement 5 entrées');
if (MG.poster && (!Array.isArray(MG.poster.slogans) || MG.poster.slogans.length < 5)) err('minigames.poster.slogans : au moins 5');

if (F.quiz) {
  const Q = C.quiz || {};
  const nq = (Q.questions || []).length;
  if (nq < 6) err('quiz.questions : au moins 6 affirmations { e, t }');
  Object.entries(Q.positions || {}).forEach(([id, arr]) => {
    if (!charIds.has(id)) err(`quiz.positions.${id} : pas un personnage`);
    if (!Array.isArray(arr) || arr.length !== nq || !arr.every((v) => Number.isInteger(v) && v >= -2 && v <= 2)) err(`quiz.positions.${id} : ${nq} entiers de -2 à 2`);
  });
  chars.forEach((c) => { if (!(Q.positions || {})[c.id]) err(`quiz.positions.${c.id} manquant`); });
}
if (F.story) {
  const S = C.story || {};
  ['kindText', 'npcLines', 'chips', 'headlines'].forEach((k) => { if (!S[k]) err(`story.${k} manquant (ou features.story: false)`); });
  (S.rota || []).forEach((id) => { if (!(S.npcLines || {})[id]) err(`story.rota : « ${id} » sans story.npcLines.${id}`); });
  Object.keys(S.npcLines || {}).forEach((id) => { if (!CAST[id]) err(`story.npcLines.${id} : absent de cast`); });
}
['suggestedTopics', 'localNames'].forEach((k) => { if (!Array.isArray(C[k]) || C[k].length < 5) err(`${k} : au moins 5 entrées`); });

/* ---------------- assets ---------------- */
const NEED = { 'icon.png': [1024, 1024], 'logo.png': null, 'background.png': null, 'splash.png': [2732, 2732], 'og-image.jpg': [1200, 630], 'music.mp3': null, 'portraits/profile.png': null };
let sharp = null;
try { sharp = require('sharp'); } catch (_) { /* contrôle des tailles sauté */ }
const sizeChecks = [];
Object.entries(NEED).forEach(([f, dim]) => {
  if (!exists(f)) { err(`theme/assets/${f} manquant`); return; }
  if (dim && sharp) sizeChecks.push(sharp(path.join(A, f)).metadata().then((m) => {
    if (m.width !== dim[0] || m.height !== dim[1]) err(`theme/assets/${f} : ${dim[0]}×${dim[1]} attendu (${m.width}×${m.height})`);
  }));
});

/* ---------------- code du jeu (theme.js → code) ---------------- */
const CODE = THEME.code || {};
if (!isObj(CODE)) err('code : objet { scripts: [], styles: [] } attendu');
else ['scripts', 'styles'].forEach((k) => {
  if (CODE[k] == null) return;
  if (!Array.isArray(CODE[k])) { err(`code.${k} : tableau de chemins attendu`); return; }
  CODE[k].forEach((f) => {
    const ext = k === 'scripts' ? 'js' : 'css';
    if (typeof f !== 'string' || !new RegExp('^theme/[\\w\\-./]+\\.' + ext + '$').test(f) || f.includes('..')) err(`code.${k} : « ${f} » doit être un fichier .${ext} de theme/`);
    else if (f.startsWith('theme/server/')) err(`code.${k} : « ${f} » est dans theme/server/ (serveur uniquement)`);
    else if (!fs.existsSync(path.join(ROOT, f))) err(`code.${k} : ${f} introuvable`);
  });
});
if (fs.existsSync(path.join(TH, 'server')) && !fs.existsSync(path.join(TH, 'server', 'index.js'))) err('theme/server/ sans index.js : routes du jeu non chargées');

/* ---------------- jetons {{…}} inconnus ---------------- */
function walk(v, at, out) {
  if (typeof v === 'string') { if (v.includes('{{')) out.push([at, v]); return; }
  if (typeof v === 'function') { try { walk(v(THEME), at, out); } catch (_) { /* ignorée */ } return; }
  if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`, out));
  else if (isObj(v)) Object.entries(v).forEach(([k, x]) => walk(x, at ? `${at}.${k}` : k, out));
}
const strs = [];
walk(C, 'content', strs);
walk(AI, 'ai', strs);
strs.forEach(([at, s]) => {
  const left = TW.t(s).match(/\{\{[^}]*\}\}/g);
  if (left) err(`${at} : jeton inconnu ${[...new Set(left)].join(' ')}`);
});

Promise.all(sizeChecks).then(() => {
  warns.forEach((m) => console.log('  ⚠ ' + m));
  errors.forEach((m) => console.log('  ✖ ' + m));
  console.log(errors.length ? `\n${errors.length} erreur(s), ${warns.length} avertissement(s).` : `\nThème OK (${warns.length} avertissement(s)).`);
  process.exit(errors.length ? 1 : 0);
});
