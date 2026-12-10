/* ===========================================================
   npm run theme:apply   (-- --dry : affiche sans écrire · -- --no-native-assets : saute les icônes natives)

   Reporte le thème (theme/theme.js + theme/assets/) dans les fichiers qui ne peuvent pas
   le lire à l'exécution : en-têtes HTML (SEO / aperçus de partage, lus par les robots sans
   JavaScript), config Capacitor, projets iOS et Android (identifiant, nom, clés SDK),
   favicons, images de partage et icônes / écrans de démarrage natifs.
   Idempotent : on peut le relancer après chaque modification du thème.

   Clés de comptes (jamais dans le dépôt du template) lues dans .env si présentes :
     SINGULAR_API_KEY, SINGULAR_API_SECRET, APPLOVIN_SDK_KEY
   =========================================================== */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DRY = process.argv.includes('--dry');
const NATIVE_ASSETS = !process.argv.includes('--no-native-assets');
const THEME = require('../theme/theme.js');
const T = require('../js/theme-words.js')(THEME).t;
const B = THEME.brand || {};
const C = THEME.colors || {};
const MON = THEME.monetization || {};
const ADMOB = MON.admob || {};
const DOMAIN = String(B.domain || 'localhost').replace(/^https?:\/\//, '').replace(/\/+$/, '');
const SITE = 'https://' + DOMAIN;
const APP_ID = String(B.appId || 'com.example.game');
const APP_NAME = String(B.appName || B.name || 'Game');
const SPLASH_BG = C['--splash-bg'] || C['--bg'] || '#000000';
// Ids de TEST officiels de Google (aucun revenu) si le thème n'a pas encore ses ids AdMob
const ADMOB_TEST_APP = { ios: 'ca-app-pub-3940256099942544~1458002511', android: 'ca-app-pub-3940256099942544~3347511713' };

const changed = [];
const warnings = [];
const rel = (p) => path.relative(ROOT, p);
const abs = (p) => path.join(ROOT, p);
const exists = (p) => fs.existsSync(abs(p));
function readEnv() {
  const env = Object.assign({}, process.env);
  try {
    fs.readFileSync(abs('.env'), 'utf8').split('\n').forEach((l) => {
      const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && env[m[1]] === undefined) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    });
  } catch (_) {}
  return env;
}
const ENV = readEnv();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const xmlEsc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, "\\'");

function write(file, content) {
  const p = abs(file);
  const before = fs.existsSync(p) ? fs.readFileSync(p) : null;
  const buf = Buffer.isBuffer(content) ? content : Buffer.from(content);
  if (before && before.equals(buf)) return;
  changed.push(file);
  if (!DRY) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, buf); }
}
function edit(file, fn) {
  if (!exists(file)) { warnings.push('absent : ' + file); return; }
  const src = fs.readFileSync(abs(file), 'utf8');
  write(file, fn(src));
}
function sub(src, re, rep, label) {
  if (!re.test(src)) warnings.push('motif introuvable : ' + label);
  re.lastIndex = 0;
  return src.replace(re, rep);
}
function between(src, tag, inner, label) {
  const re = new RegExp('(<!-- ' + tag + '[^>]*-->)[\\s\\S]*?(\\s*<!-- /' + tag + ' -->)');
  if (!re.test(src)) { warnings.push('marqueurs absents : ' + label); return src; }
  return src.replace(re, (m, a, b) => a + '\n' + inner + b);
}

/* ---------- 1. En-têtes HTML (SEO, aperçus de partage) ---------- */
const LOCALE = String(THEME.locale || 'fr').toLowerCase();
const LANG_TAG = THEME.localeTag || ({ fr: 'fr-FR', en: 'en-US' })[LOCALE] || LOCALE;
const CUR = String((THEME.monetization || {}).currency || 'EUR').toUpperCase();
const title = B.seoTitle || B.name;
const desc = T(B.description || '');
const ogImg = SITE + '/og-image.jpg';
const ld = { '@context': 'https://schema.org', '@type': 'VideoGame', name: B.name, url: SITE + '/', image: [SITE + '/favicon-512.png', ogImg], thumbnailUrl: SITE + '/favicon-512.png',
  description: desc, inLanguage: LANG_TAG, genre: ['Simulation', 'Humour'], gamePlatform: ['Web', 'iOS', 'Android'], applicationCategory: 'Game', operatingSystem: 'iOS, Android, Web',
  publisher: { '@type': 'Organization', name: (THEME.publisher || {}).tradeName || '' }, offers: { '@type': 'Offer', price: '0', priceCurrency: CUR } };
const indexHead = [
  `  <meta name="theme-color" content="${esc(B.themeColor || C['--bg'] || '#000')}" />`,
  B.appStoreId ? `  <meta name="apple-itunes-app" content="app-id=${esc(B.appStoreId)}" />` : null,
  `  <title>${esc(title)}</title>`,
  '  <link rel="icon" href="/favicon.ico" sizes="48x48" />',
  '  <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png" />',
  '  <link rel="apple-touch-icon" href="/favicon-192.png" />',
  `  <meta name="description" content="${esc(desc)}" />`,
  `  <meta name="keywords" content="${esc(B.keywords || '')}" />`,
  `  <meta name="author" content="${esc((THEME.publisher || {}).tradeName || '')}" />`,
  '  <meta name="robots" content="index, follow" />',
  `  <link rel="canonical" href="${SITE}/" />`,
  '  <meta property="og:type" content="website" />',
  `  <meta property="og:site_name" content="${esc(B.name)}" />`,
  `  <meta property="og:locale" content="${LANG_TAG.replace('-', '_')}" />`,
  `  <meta property="og:title" content="${esc(title)}" />`,
  `  <meta property="og:description" content="${esc(desc)}" />`,
  `  <meta property="og:url" content="${SITE}/" />`,
  `  <meta property="og:image" content="${ogImg}" />`,
  `  <meta property="og:image:secure_url" content="${ogImg}" />`,
  '  <meta property="og:image:type" content="image/jpeg" />',
  '  <meta property="og:image:width" content="1200" />',
  '  <meta property="og:image:height" content="630" />',
  `  <meta property="og:image:alt" content="${esc(B.name + ' · ' + (B.tagline || ''))}" />`,
  '  <meta name="twitter:card" content="summary_large_image" />',
  `  <meta name="twitter:title" content="${esc(title)}" />`,
  `  <meta name="twitter:description" content="${esc(desc)}" />`,
  `  <meta name="twitter:image" content="${ogImg}" />`,
  '  <script type="application/ld+json">',
  '  ' + JSON.stringify(ld),
  '  </script>',
].filter(Boolean).join('\n');
edit('index.html', (s) => between(s, 'theme:head', indexHead, 'index.html'));
// Langue des pages (<html lang="…">) : celle du thème.
['index.html', 'get.html', '404.html', 'offline.html', 'cgu.html', 'confidentialite.html', 'mentions-legales.html']
  .forEach((f) => edit(f, (s) => s.replace(/<html lang="[^"]*"/, '<html lang="' + LOCALE + '"')));

const getHead = [
  `<title>${esc(B.name)}</title>`,
  `<meta name="description" content="${esc(desc)}">`,
  '<meta name="robots" content="noindex, follow">',
  '<meta property="og:type" content="website">',
  `<meta property="og:site_name" content="${esc(B.name)}">`,
  `<meta property="og:title" content="${esc(B.inviteTitle || B.name)}">`,
  `<meta property="og:description" content="${esc(desc)}">`,
  `<meta property="og:url" content="${SITE}/get">`,
  `<meta property="og:image" content="${SITE}/og-twitter.jpg">`,
  `<meta property="og:image:secure_url" content="${SITE}/og-twitter.jpg">`,
  '<meta property="og:image:type" content="image/jpeg">',
  '<meta property="og:image:width" content="1200">',
  '<meta property="og:image:height" content="630">',
  '<meta name="twitter:card" content="summary_large_image">',
  `<meta name="twitter:image" content="${SITE}/og-twitter.jpg">`,
].join('\n');
edit('get.html', (s) => between(s, 'theme:head', getHead, 'get.html'));
edit('chiffrage.html', (s) => s.replace(/https:\/\/[a-z0-9.-]+\/og-image\.jpg/g, ogImg));
edit('offline.html', (s) => s.replace(/(html, body \{[^}]*background: )#[0-9a-fA-F]{3,8}/, '$1' + SPLASH_BG).replace(/(button \{ font: inherit; color: )#[0-9a-fA-F]{3,8}/, '$1' + SPLASH_BG));

// robots.txt (pages d'administration non indexées)
write('robots.txt', 'User-agent: *\nDisallow: /stats.html\nDisallow: /api/\n');
write('app-ads.txt', ADMOB.publisherId
  ? 'google.com, ' + String(ADMOB.publisherId).replace(/^ca-app-/, '') + ', DIRECT, f08c47fec0942fa0\n'
  : '# app-ads.txt : renseigner theme.js → monetization.admob.publisherId puis npm run theme:apply\n');

/* ---------- 2. Capacitor + package.json ---------- */
edit('capacitor.config.json', (s) => {
  const j = JSON.parse(s);
  j.appId = APP_ID; j.appName = APP_NAME; j.backgroundColor = SPLASH_BG;
  j.server = Object.assign({}, j.server, { url: SITE });
  if (j.plugins && j.plugins.SplashScreen) j.plugins.SplashScreen.backgroundColor = SPLASH_BG;
  j.appendUserAgent = 'GameApp/1';
  return JSON.stringify(j, null, 2) + '\n';
});
edit('package.json', (s) => {
  const j = JSON.parse(s);
  j.name = APP_ID.split('.').pop().toLowerCase().replace(/[^a-z0-9-]/g, '-') || 'game';
  j.description = B.tagline || j.description;
  return JSON.stringify(j, null, 2) + '\n';
});

/* ---------- 3. iOS ---------- */
const IOS = 'ios/App/';
edit(IOS + 'App.xcodeproj/project.pbxproj', (s) => {
  s = s.replace(/PRODUCT_BUNDLE_IDENTIFIER = [^;]*?\.NotificationService;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${APP_ID}.NotificationService;`);
  s = s.replace(/PRODUCT_BUNDLE_IDENTIFIER = (?![^;]*NotificationService)[^;]*;/g, `PRODUCT_BUNDLE_IDENTIFIER = ${APP_ID};`);
  if (B.appleTeamId) s = s.replace(/DEVELOPMENT_TEAM = [^;]*;/g, `DEVELOPMENT_TEAM = ${B.appleTeamId};`);
  return s;
});
const plistSet = (s, key, val) => sub(s, new RegExp('(<key>' + key + '</key>\\s*<string>)[^<]*(</string>)'), (m, a, b) => a + xmlEsc(val).replace(/\\'/g, "'") + b, 'Info.plist ' + key);
edit(IOS + 'App/Info.plist', (s) => {
  s = plistSet(s, 'CFBundleDisplayName', APP_NAME);
  s = plistSet(s, 'GADApplicationIdentifier', (ADMOB.ios && ADMOB.ios.appId) || ADMOB_TEST_APP.ios);
  if (ENV.APPLOVIN_SDK_KEY) s = plistSet(s, 'AppLovinSdkKey', ENV.APPLOVIN_SDK_KEY);
  s = plistSet(s, 'NSCameraUsageDescription', T('L\'accès à l\'appareil photo permet de prendre une photo pour personnaliser {{ton:candidat}}.'));
  s = plistSet(s, 'NSPhotoLibraryUsageDescription', T('L\'accès à vos photos permet de choisir une image pour personnaliser {{ton:candidat}}.'));
  s = plistSet(s, 'NSMicrophoneUsageDescription', T('Le micro sert uniquement pendant les appels vidéo avec les personnages et pour enregistrer tes messages vocaux dans les {{debats}}.'));
  return s;
});
edit(IOS + 'App/AppDelegate.swift', (s) => {
  if (ENV.SINGULAR_API_KEY) s = s.replace(/(let kSingularAPIKey = ")[^"]*(")/, '$1' + ENV.SINGULAR_API_KEY + '$2');
  if (ENV.SINGULAR_API_SECRET) s = s.replace(/(let kSingularAPISecret = ")[^"]*(")/, '$1' + ENV.SINGULAR_API_SECRET + '$2');
  return s;
});

/* ---------- 4. Android ---------- */
const AND = 'android/app/';
let oldPkg = null;
edit(AND + 'build.gradle', (s) => {
  const m = s.match(/applicationId "([^"]+)"/); oldPkg = m ? m[1] : null;
  s = sub(s, /namespace "[^"]+"/, `namespace "${APP_ID}"`, 'build.gradle namespace');
  return sub(s, /applicationId "[^"]+"/, `applicationId "${APP_ID}"`, 'build.gradle applicationId');
});
edit(AND + 'src/main/res/values/strings.xml', (s) => {
  const set = (k, v) => { s = sub(s, new RegExp('(<string name="' + k + '">)[^<]*(</string>)'), (m, a, b) => a + xmlEsc(v) + b, 'strings.xml ' + k); };
  set('app_name', APP_NAME); set('title_activity_main', APP_NAME); set('package_name', APP_ID); set('custom_url_scheme', APP_ID);
  return s;
});
edit(AND + 'src/main/AndroidManifest.xml', (s) => {
  s = sub(s, /(android:name="com\.google\.android\.gms\.ads\.APPLICATION_ID"\s*android:value=")[^"]*(")/, '$1' + ((ADMOB.android && ADMOB.android.appId) || ADMOB_TEST_APP.android) + '$2', 'manifest AdMob');
  if (ENV.APPLOVIN_SDK_KEY) s = s.replace(/(android:name="applovin\.sdk\.key"\s*android:value=")[^"]*(")/, '$1' + ENV.APPLOVIN_SDK_KEY + '$2');
  if (oldPkg && oldPkg !== APP_ID) s = s.split(oldPkg).join(APP_ID);
  return s;
});
// Code Java : déplacé dans le dossier du nouvel identifiant (com/exemple/jeu/…)
(function movePackage() {
  const javaRoot = abs(AND + 'src/main/java');
  if (!fs.existsSync(javaRoot)) return;
  const files = [];
  (function walk(d) { fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.(java|kt)$/.test(e.name)) files.push(p); }); })(javaRoot);
  const target = path.join(javaRoot, ...APP_ID.split('.'));
  files.forEach((f) => {
    let src = fs.readFileSync(f, 'utf8');
    const m = src.match(/^package\s+([\w.]+);?/m);
    const pkg = m ? m[1] : null;
    const keys = (x) => {
      if (ENV.SINGULAR_API_KEY) x = x.replace(/(SINGULAR_API_KEY = ")[^"]*(")/, '$1' + ENV.SINGULAR_API_KEY + '$2');
      if (ENV.SINGULAR_API_SECRET) x = x.replace(/(SINGULAR_API_SECRET = ")[^"]*(")/, '$1' + ENV.SINGULAR_API_SECRET + '$2');
      return x;
    };
    if (pkg === APP_ID && path.dirname(f) === target) { write(rel(f), keys(src)); return; }
    src = keys(src);
    if (pkg) src = src.replace(/^package\s+[\w.]+;?/m, 'package ' + APP_ID + ';').split(pkg + '.').join(APP_ID + '.');
    const dest = path.join(target, path.basename(f));
    write(rel(dest), src);
    if (!DRY && dest !== f) fs.rmSync(f);
  });
  if (!DRY) (function prune(d) { fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { if (e.isDirectory()) prune(path.join(d, e.name)); }); if (d !== javaRoot && !fs.readdirSync(d).length) fs.rmdirSync(d); })(javaRoot);
})();

/* ---------- 5. Images : favicons, partage, sources des icônes natives ---------- */
async function images() {
  let sharp;
  try { sharp = require('sharp'); } catch (_) { warnings.push('sharp introuvable (npm install) : images non générées'); return; }
  const A = 'theme/assets/';
  const icon = abs(A + 'icon.png'), splash = abs(A + 'splash.png'), og = abs(A + 'og-image.jpg');
  if (!fs.existsSync(icon)) { warnings.push('theme/assets/icon.png absent'); return; }
  const png = (size) => sharp(icon).resize(size, size).png().toBuffer();
  write('favicon-512.png', await png(512));
  write('android/app/src/main/ic_launcher-playstore.png', await png(512));   // icône de la fiche Google Play
  write('favicon-192.png', await png(192));
  write('favicon.ico', ico(await png(48)));
  write('assets/icon.png', await sharp(icon).resize(1024, 1024).png().toBuffer());
  write(IOS + 'App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', await sharp(icon).resize(1024, 1024).flatten({ background: SPLASH_BG }).png().toBuffer());
  if (fs.existsSync(splash)) {
    const sp = await sharp(splash).resize(2732, 2732, { fit: 'cover' }).png().toBuffer();
    write('assets/splash.png', sp);
    ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'].forEach((n) => write(IOS + 'App/Assets.xcassets/Splash.imageset/' + n, sp));
  }
  if (fs.existsSync(og)) {
    const j = await sharp(og).resize(1200, 630, { fit: 'cover' }).jpeg({ quality: 88 }).toBuffer();
    write('og-image.jpg', j); write('og-twitter.jpg', j);
  }
}
// .ico contenant un PNG (format accepté par tous les navigateurs récents)
function ico(pngBuf) {
  const h = Buffer.alloc(22);
  h.writeUInt16LE(0, 0); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  h.writeUInt8(48, 6); h.writeUInt8(48, 7); h.writeUInt8(0, 8); h.writeUInt8(0, 9);
  h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(pngBuf.length, 14); h.writeUInt32LE(22, 18);
  return Buffer.concat([h, pngBuf]);
}

(async () => {
  await images();
  if (NATIVE_ASSETS && !DRY && exists('android') && changed.some((f) => /^assets\//.test(f))) {
    try {
      execSync('npx --no-install capacitor-assets generate --android --assetPath assets', { cwd: ROOT, stdio: 'ignore' });
      changed.push('android/app/src/main/res/* (icônes et splash, @capacitor/assets)');
      // Anciennes icônes .webp du même nom : Android refuse les ressources en double.
      const res = abs(AND + 'src/main/res');
      fs.readdirSync(res).filter((d) => /^(mipmap|drawable)/.test(d)).forEach((d) => {
        fs.readdirSync(path.join(res, d)).filter((f) => f.endsWith('.webp')).forEach((f) => {
          if (fs.existsSync(path.join(res, d, f.replace(/\.webp$/, '.png')))) fs.rmSync(path.join(res, d, f));
        });
      });
    } catch (e) { warnings.push('icônes Android non régénérées (npx capacitor-assets generate --android) : ' + e.message.split('\n')[0]); }
  }
  console.log((DRY ? '[à blanc] ' : '') + 'Thème « ' + B.name + ' » appliqué.');
  console.log(changed.length ? changed.map((f) => '  ✓ ' + f).join('\n') : '  (rien à changer)');
  if (!ENV.SINGULAR_API_KEY) console.log('  · SINGULAR_API_KEY absente du .env : clés Singular natives inchangées.');
  if (!ENV.APPLOVIN_SDK_KEY) console.log('  · APPLOVIN_SDK_KEY absente du .env : clé AppLovin native inchangée.');
  if (warnings.length) console.log('\n⚠️  ' + warnings.join('\n⚠️  '));
})();
