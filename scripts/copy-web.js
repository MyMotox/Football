const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'www');

// (pas de 'data' : c'est le stockage LOCAL de dev (comptes de test + empreintes de mot de
// passe), jamais utilisé par le client → il ne doit pas finir dans les apps iOS/Android)
const ALLOWED_DIRS = new Set(['css', 'js', 'theme']);
const ALLOWED_EXTS = new Set(['.html', '.png', '.jpg', '.jpeg', '.svg', '.ico', '.mp3', '.pdf', '.xml', '.txt']);

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function copyFile(src, dest) {
  ensureDir(path.dirname(dest));
  if (/\.html$/i.test(src) && BAKE) fs.writeFileSync(dest, T(fs.readFileSync(src, 'utf8')));
  else fs.copyFileSync(src, dest);
}

// theme/ai.js = consignes des prompts, serveur uniquement : jamais dans l'appli.
// theme/server/ = routes propres au jeu (serveur uniquement), idem.
const SERVER_ONLY = new Set([path.join(ROOT, 'theme', 'ai.js'), path.join(ROOT, 'theme', 'server')]);
// Jetons de vocabulaire du thème « cuits » dans les pages HTML embarquées (offline.html…),
// qui s'affichent sans le moteur JS.
const THEME = require('../theme/theme.js');
const T = require('../js/theme-words.js')(THEME).t;
// Jeu non francophone : pas de cuisson. Le moteur (chargé par toutes les pages) traduit d'abord
// le texte source français via js/lang/<locale>.js, puis remplace les jetons ; des jetons déjà
// remplacés ne correspondraient plus aux clés du dictionnaire.
const BAKE = (THEME.locale || 'fr') === 'fr';

function copyDir(src, dest) {
  ensureDir(dest);
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    if (SERVER_ONLY.has(from)) continue;
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else if (entry.isFile()) copyFile(from, to);
  }
}

function shouldCopyRootFile(name) {
  if (name === 'index.html') return true;
  const ext = path.extname(name).toLowerCase();
  return ALLOWED_EXTS.has(ext);
}

function main() {
  fs.rmSync(OUT, { recursive: true, force: true });
  ensureDir(OUT);

  for (const entry of fs.readdirSync(ROOT, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const from = path.join(ROOT, entry.name);
    const to = path.join(OUT, entry.name);

    if (entry.isDirectory()) {
      if (ALLOWED_DIRS.has(entry.name)) copyDir(from, to);
    } else if (entry.isFile()) {
      if (shouldCopyRootFile(entry.name)) copyFile(from, to);
    }
  }

  console.log('Web assets copied to www/');
}

main();
