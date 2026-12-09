/* ===========================================================
   BACKUP de la base (Upstash / Vercel KV) → fichier JSON local.

   Sauvegarde TOUTES les clés (comptes, config, annonces, carte des
   votes, codes de parrainage…) SAUF les sessions (éphémères).

   Usage :
     1) Récupère les accès KV dans le dashboard Vercel (Storage → ta base
        → .env.local) ou Upstash (REST API), puis ajoute-les à .env :
          KV_REST_API_URL=https://xxxx.upstash.io
          KV_REST_API_TOKEN=xxxxxxxx
        (les variantes UPSTASH_REDIS_REST_URL / _TOKEN marchent aussi)
     2) node scripts/backup.js
   → écrit backups/backup-<horodatage>.json (ignoré par git).

   Restaurer : voir scripts/restore.js (à créer au besoin) — un backup
   JSON contient tout ce qu'il faut pour réinjecter les clés.
   =========================================================== */
const fs   = require('fs');
const path = require('path');

// --- Charge .env (simple, sans dépendance) puis process.env ---
function loadEnv() {
  const p = path.join(__dirname, '..', '.env');
  try {
    for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !(m[1] in process.env)) {
        process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
      }
    }
  } catch (_) { /* pas de .env : on se rabat sur l'environnement */ }
}
loadEnv();

const KV_URL   = process.env.KV_REST_API_URL   || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

if (!KV_URL || !KV_TOKEN) {
  console.error('❌ Accès KV manquants. Ajoute KV_REST_API_URL et KV_REST_API_TOKEN à .env');
  console.error('   (dashboard Vercel → Storage → ta base → .env.local, ou Upstash → REST API).');
  process.exit(1);
}

async function kvCmd(...args) {
  const r = await fetch(KV_URL, {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${KV_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(`KV ${r.status}: ${await r.text()}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

async function scanAll() {
  const keys = [];
  let cursor = '0';
  do {
    const r = await kvCmd('SCAN', cursor, 'MATCH', '*', 'COUNT', 500);
    cursor = Array.isArray(r) ? r[0] : '0';
    for (const k of (Array.isArray(r) ? (r[1] || []) : [])) keys.push(k);
  } while (cursor && cursor !== '0');
  return keys;
}

async function main() {
  console.log('📡 Connexion à la base…');
  let keys = await scanAll();
  // On NE sauvegarde PAS les sessions (jetons éphémères, aucune valeur à conserver).
  keys = keys.filter(k => !String(k).startsWith('session:'));
  console.log(`🔑 ${keys.length} clés à sauvegarder (sessions exclues).`);

  const data = {};       // key → { type, value }
  // Chemin rapide : GET groupé (MGET) pour les chaînes.
  for (let i = 0; i < keys.length; i += 100) {
    const chunk = keys.slice(i, i + 100);
    const vals = await kvCmd('MGET', ...chunk);
    for (let j = 0; j < chunk.length; j++) {
      const v = Array.isArray(vals) ? vals[j] : null;
      if (v !== null && v !== undefined) data[chunk[j]] = { type: 'string', value: v };
    }
  }
  // Les clés non-chaînes (ex. le hash `map`) reviennent nulles au MGET : on les
  // récupère selon leur vrai type.
  const missing = keys.filter(k => !(k in data));
  for (const k of missing) {
    let type = 'string';
    try { type = await kvCmd('TYPE', k); } catch (_) {}
    try {
      if (type === 'hash')      data[k] = { type, value: await kvCmd('HGETALL', k) };
      else if (type === 'set')  data[k] = { type, value: await kvCmd('SMEMBERS', k) };
      else if (type === 'list') data[k] = { type, value: await kvCmd('LRANGE', k, 0, -1) };
      else {
        const v = await kvCmd('GET', k);
        if (v !== null && v !== undefined) data[k] = { type: 'string', value: v };
      }
    } catch (e) { console.warn(`⚠️  clé ignorée ${k}: ${e.message}`); }
  }

  // Petit résumé par préfixe (avant le « : »).
  const byPrefix = {};
  for (const k of Object.keys(data)) {
    const pre = String(k).split(':')[0];
    byPrefix[pre] = (byPrefix[pre] || 0) + 1;
  }

  const outDir = path.join(__dirname, '..', 'backups');
  fs.mkdirSync(outDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const outFile = path.join(outDir, `backup-${stamp}.json`);
  const payload = {
    exportedAt: new Date().toISOString(),
    source: KV_URL.replace(/^https?:\/\//, '').split('.')[0],
    keyCount: Object.keys(data).length,
    byPrefix,
    data,
  };
  fs.writeFileSync(outFile, JSON.stringify(payload, null, 2));

  const sizeMb = (fs.statSync(outFile).size / 1_048_576).toFixed(2);
  console.log(`✅ Backup écrit : ${path.relative(path.join(__dirname, '..'), outFile)} (${sizeMb} Mo)`);
  console.log('   Répartition :', byPrefix);
}

main().catch(e => { console.error('❌ Backup échoué :', e.message); process.exit(1); });
