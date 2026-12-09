/* ===========================================================
  PRÉSIDENTIELLE! — server local (dev)
   - charge .env
   - démarre un serveur HTTP qui délègue tout à lib/handler.js
   - en prod sur Vercel, c'est api/[[...path]].js qui est utilisé
   =========================================================== */

const http = require('http');
const fs   = require('fs');
const path = require('path');

/* ----- charge .env (dev only — sur Vercel les env vars viennent du dashboard) ----- */
function loadEnv() {
  const envPath = path.join(__dirname, '.env');
  if (!fs.existsSync(envPath)) return;
  fs.readFileSync(envPath, 'utf8').split(/\r?\n/).forEach(line => {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (!m || process.env[m[1]]) return;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    process.env[m[1]] = v;
  });
}
loadEnv();

const { handle } = require('./lib/handler');

const PORT = parseInt(process.env.PORT || '3000', 10);
const server = http.createServer(handle);
server.listen(PORT, () => {
  console.log('');
  console.log(`  ${require('./theme/theme.js').brand.name} → http://localhost:${PORT}`);
  const moon = !!((process.env.MOONAI_API_KEY || process.env.UNFILTERED_API_KEY) && (process.env.MOONAI_API_URL || process.env.UNFILTERED_API_URL));
  if (moon) console.log('  ✓  IA : Moon AI (textes, voix du live)');
  else      console.warn('  ⚠  MOONAI_API_KEY / MOONAI_API_URL manquantes → IA sur OpenAI.');
  if (!process.env.OPENAI_API_KEY)  console.warn('  ⚠  OPENAI_API_KEY manquante (appels vidéo indisponibles).');
  else                              console.log('  ✓  OpenAI : appels vidéo + modération');
  if (!process.env.STRIPE_SECRET_KEY || process.env.STRIPE_SECRET_KEY.includes('xxx')) {
    console.warn('  ⚠  STRIPE_SECRET_KEY manquante (paywall désactivé).');
  } else {
    const amt = parseInt(process.env.STRIPE_PRICE_AMOUNT || '499', 10) / 100;
    console.log(`  ✓  Stripe configuré (${amt} ${(process.env.STRIPE_CURRENCY || 'EUR').toUpperCase()})`);
  }
  if (process.env.KV_REST_API_URL) console.log('  ✓  Storage : Vercel KV / Upstash');
  else                             console.log('  ✓  Storage : data/users.json (local)');
  console.log('');
});
