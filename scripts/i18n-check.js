#!/usr/bin/env node
/* ===========================================================
   npm run i18n:check [-- --locale en] [-- --out fichier.json] [-- --unused]
   Liste les textes du moteur (français, langue source) qui n'ont pas de traduction
   dans js/lang/<locale>.js :
     - JS : premiers arguments littéraux des appels L('…') (js/*.js, lib/*.js) ;
     - HTML : textes statiques des pages (même découpage que js/theme-words.js :
       phrase entière si l'élément ne contient que du texte et des balises de mise en forme,
       sinon chaque texte séparément, plus les attributs placeholder/title/aria-label/alt/data-tip).
   --out : écrit les textes manquants dans un fichier JSON { "texte": "" } (à traduire).
   --unused : liste aussi les traductions qui ne servent plus.
   Code de sortie 1 s'il manque des traductions (utilisable en CI).
   =========================================================== */
const fs = require('fs');
const path = require('path');
const acorn = require('acorn');
const walk = require('acorn-walk');
const parse5 = require('parse5');

const ROOT = path.join(__dirname, '..');
const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
let THEME_LOCALE = 'en', THEME_FILE = {};
try { THEME_FILE = require(path.join(ROOT, 'theme', 'theme.js')); THEME_LOCALE = String(THEME_FILE.locale || 'en'); } catch (_) {}
const LOCALE = opt('--locale') || (THEME_LOCALE === 'fr' ? 'en' : THEME_LOCALE);
const OUT = opt('--out');
const UNUSED = args.includes('--unused');

// Fichiers du moteur traduits (stats = page admin, chiffrage = fonctionnalité française).
const SKIP_JS = new Set(['js/stats.js', 'js/chiffrage.js', 'js/theme-words.js']);
const JS_FILES = [
  ...fs.readdirSync(path.join(ROOT, 'js')).filter(f => f.endsWith('.js')).map(f => 'js/' + f),
  ...fs.readdirSync(path.join(ROOT, 'lib')).filter(f => f.endsWith('.js')).map(f => 'lib/' + f),
  'server.js',
].filter(f => !SKIP_JS.has(f));
const HTML_FILES = ['index.html', 'get.html', '404.html', 'offline.html'];

const keys = new Map();   // texte → première occurrence
const add = (k, where) => { if (k && /[A-Za-zÀ-ÿ]/.test(k) && !keys.has(k)) keys.set(k, where); };

/* ---------- JS ---------- */
for (const f of JS_FILES) {
  const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true, allowReturnOutsideFunction: true, locations: true }); }
  catch (e) { console.error('Analyse impossible : ' + f + ' (' + e.message + ')'); process.exitCode = 2; continue; }
  walk.simple(ast, {
    CallExpression(n) {
      const c = n.callee;
      const isL = (c.type === 'Identifier' && c.name === 'L') || (c.type === 'MemberExpression' && !c.computed && c.property.name === 'L');
      if (!isL || !n.arguments.length) return;
      const a = n.arguments[0];
      let v = null;
      if (a.type === 'Literal' && typeof a.value === 'string') v = a.value;
      else if (a.type === 'TemplateLiteral' && a.expressions.length === 0) v = a.quasis[0].value.cooked;
      if (v != null) add(v, f + ':' + n.loc.start.line);
    },
  });
}

/* ---------- HTML (même algorithme que js/theme-words.js) ---------- */
const INLINE = new Set(['b', 'i', 'em', 'strong', 'br', 'small', 'u', 'span', 'sup', 'sub', 's', 'mark', 'code', 'a', 'wbr']);
const TR_ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-tip'];
const norm = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim();
const attr = (el, k) => { const a = (el.attrs || []).find(x => x.name === k); return a ? a.value : null; };
const isEl = (n) => !!n.tagName;
function inlineOnly(el) {
  for (const c of el.childNodes || []) {
    if (!isEl(c)) continue;
    if (!INLINE.has(c.tagName) || attr(c, 'id') || attr(c, 'data-action') != null || !inlineOnly(c)) return false;
  }
  return true;
}
function visit(n, where) {
  if (n.nodeName === '#text') { add(norm(n.value), where); return; }
  if (!isEl(n)) { (n.childNodes || []).forEach(c => visit(c, where)); return; }
  if (n.tagName === 'script' || n.tagName === 'style' || n.tagName === 'template' || n.tagName === 'svg') return;
  for (const a of TR_ATTRS) { const v = attr(n, a); if (v) add(norm(v), where); }
  if ((n.childNodes || []).some(isEl) && inlineOnly(n)) {
    const k = norm(parse5.serialize(n));
    if (/[A-Za-zÀ-ÿ]/.test(k.replace(/<[^>]*>/g, ''))) { add(k, where); return; }
  }
  (n.childNodes || []).forEach(c => visit(c, where));
}
for (const f of HTML_FILES) {
  if (!fs.existsSync(path.join(ROOT, f))) continue;
  const doc = parse5.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  const html = doc.childNodes.find(c => c.tagName === 'html');
  const head = html && html.childNodes.find(c => c.tagName === 'head');
  const title = head && head.childNodes.find(c => c.tagName === 'title');
  // (<title> : écrit par npm run theme:apply depuis theme.js, déjà dans la langue du thème)
  const body = html && html.childNodes.find(c => c.tagName === 'body');
  if (body) visit(body, f);
}

/* ---------- Comparaison avec le dictionnaire ---------- */
const dictFile = path.join(ROOT, 'js', 'lang', LOCALE + '.js');
if (!fs.existsSync(dictFile)) { console.error('Dictionnaire absent : js/lang/' + LOCALE + '.js'); process.exit(2); }
const DICT = require(dictFile);
const missing = [...keys.keys()].filter(k => !Object.prototype.hasOwnProperty.call(DICT, k));
// Textes « universels » (noms propres, symboles…) : pas besoin de traduction
// Noms propres sans traduction (marque de l'éditeur…) : ignorés.
const PROPER = new Set([((THEME_FILE.publisher || {}).tradeName || '') + ' · 2026']);
// Texte fait d'un seul jeton avec déterminant français ({{le:debat}}) : à traduire aussi.
const FR_DET_TOKEN = /\{\{(le|la|les|un|une|ton|ta|tes|du|de|des|au|aux|ce|cette|son|sa|ses|mon|ma|mes):/i;
// Texte visible : contenu hors balises + attributs traduits (placeholder, title… : sinon un <textarea placeholder="…"> passerait inaperçu).
const visibleText = (k) => k.replace(/<[^>]*>/g, (tag) => ' ' + [...tag.matchAll(/\b(?:placeholder|title|aria-label|alt|data-tip)="([^"]*)"/g)].map(m => m[1]).join(' ') + ' ');
const missingReal = missing.filter(k => !PROPER.has(k) && (FR_DET_TOKEN.test(k) || /[a-zà-ÿ]{2}/i.test(visibleText(k).replace(/\{\{[^}]*\}\}/g, '').replace(/\{\d+\}/g, ''))));

console.log(`Textes du moteur : ${keys.size} · traduits (${LOCALE}) : ${keys.size - missing.length} · manquants : ${missingReal.length}`);
if (missingReal.length && !OUT) missingReal.slice(0, 50).forEach(k => console.log('  ✗ ' + JSON.stringify(k).slice(0, 150) + '   (' + keys.get(k) + ')'));
if (missingReal.length > 50 && !OUT) console.log('  … et ' + (missingReal.length - 50) + ' autres (--out fichier.json pour tout exporter)');
if (OUT) {
  fs.writeFileSync(OUT, JSON.stringify(Object.fromEntries(missingReal.map(k => [k, ''])), null, 1));
  console.log('Manquants écrits dans ' + OUT);
}
if (UNUSED) {
  const unused = Object.keys(DICT).filter(k => !keys.has(k));
  console.log(`Traductions inutilisées : ${unused.length}`);
  unused.slice(0, 100).forEach(k => console.log('  · ' + JSON.stringify(k).slice(0, 150)));
}
// Une traduction n'invente pas de {n} (elle peut en omettre : ex. accord du pluriel français),
// et n'emploie pas de déterminant français dans ses jetons {{…}}.
let bad = 0;
for (const k of Object.keys(DICT)) {
  const v = DICT[k];
  if (typeof v !== 'string') { console.log('  ⚠ traduction non textuelle : ' + JSON.stringify(k).slice(0, 100)); bad++; continue; }
  const src = new Set(k.match(/\{\d+\}/g) || []);
  if ((v.match(/\{\d+\}/g) || []).some(x => !src.has(x))) { console.log('  ⚠ {n} absent de la source : ' + JSON.stringify(k).slice(0, 100)); bad++; }
  if (/\{\{[a-z]+:(la|le|les|un|une|ton|ta|tes|du|de|au|aux|ce|cette|son|sa|ses|mon|ma|mes|e)\b/i.test(v)) { console.log('  ⚠ déterminant français dans la traduction : ' + JSON.stringify(v).slice(0, 100)); bad++; }
}
if (missingReal.length || bad) process.exitCode = 1;
