/* ===========================================================
   STORAGE, abstraction (fichier local OU Vercel KV / Upstash)
   - en local        : data/users.json + sessions en mémoire
   - en cloud (KV)   : Redis-compatible REST (Upstash / Vercel KV)
   Détection auto via env KV_REST_API_URL + KV_REST_API_TOKEN
   =========================================================== */

const fs   = require('fs');
const path = require('path');

// Accepte les deux nommages : Vercel KV legacy ou Upstash direct
// (les deux pointent vers la même API REST Upstash)
const KV_URL   = process.env.KV_REST_API_URL   || process.env.UPSTASH_REDIS_REST_URL;
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const useKV    = !!(KV_URL && KV_TOKEN);

const DATA_DIR    = path.join(__dirname, '..', 'data');
const USERS_FILE  = path.join(DATA_DIR, 'users.json');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

if (!useKV) {
  // ensure local data dir exists (fine to no-op on read-only fs in prod)
  try {
    if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);
    if (!fs.existsSync(USERS_FILE)) fs.writeFileSync(USERS_FILE, '[]');
  } catch (e) { /* read-only fs, will fail later, OK */ }
}

/* ---------- Upstash REST helper ---------- */
async function kvCmd(...args) {
  const r = await fetch(KV_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${KV_TOKEN}`,
      'Content-Type':  'application/json',
    },
    body: JSON.stringify(args),
  });
  if (!r.ok) throw new Error(`KV ${r.status}: ${await r.text()}`);
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

/* ---------- atomic file write (defends against torn writes) ---------- */
function writeFileAtomic(p, content) {
  const tmp = p + '.tmp';
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, p);
}
function readUsersFile() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); }
  catch (e) { return []; }
}

/* ============== USERS ============== */
async function getUserById(id) {
  if (useKV) {
    const v = await kvCmd('GET', `user:${id}`);
    return v ? JSON.parse(v) : null;
  }
  return readUsersFile().find(u => u.id === id) || null;
}
async function getUserByEmail(email) {
  const lower = String(email || '').toLowerCase();
  if (useKV) {
    const id = await kvCmd('GET', `email:${lower}`);
    if (!id) return null;
    return getUserById(id);
  }
  return readUsersFile().find(u => u.email === lower) || null;
}
async function getUserByAppleSub(sub) {
  const key = String(sub || '');
  if (!key) return null;
  if (useKV) {
    const id = await kvCmd('GET', `apple:${key}`);
    if (!id) return null;
    return getUserById(id);
  }
  return readUsersFile().find(u => u.appleSub === key) || null;
}
async function getUserByGoogleSub(sub) {
  const key = String(sub || '');
  if (!key) return null;
  if (useKV) {
    const id = await kvCmd('GET', `google:${key}`);
    if (!id) return null;
    return getUserById(id);
  }
  return readUsersFile().find(u => u.googleSub === key) || null;
}
async function createUser(user) {
  if (useKV) {
    await kvCmd('SET', `user:${user.id}`, JSON.stringify(user));
    await kvCmd('SET', `email:${user.email}`, user.id);
    if (user.appleSub) await kvCmd('SET', `apple:${user.appleSub}`, user.id);
    if (user.googleSub) await kvCmd('SET', `google:${user.googleSub}`, user.id);
    return;
  }
  const list = readUsersFile();
  list.push(user);
  writeFileAtomic(USERS_FILE, JSON.stringify(list, null, 2));
}
async function updateUser(user) {
  if (useKV) {
    await kvCmd('SET', `user:${user.id}`, JSON.stringify(user));
    if (user.appleSub) await kvCmd('SET', `apple:${user.appleSub}`, user.id);
    if (user.googleSub) await kvCmd('SET', `google:${user.googleSub}`, user.id);
    if (user.iapTransactionId) {
      await kvCmd('SET', `iap-tx:${user.iapTransactionId}`, user.id);
    }
    return;
  }
  const list = readUsersFile();
  const idx = list.findIndex(u => u.id === user.id);
  if (idx >= 0) list[idx] = user;
  else list.push(user);
  writeFileAtomic(USERS_FILE, JSON.stringify(list, null, 2));
}

async function deleteUser(user) {
  if (!user || !user.id) return;
  if (useKV) {
    await kvCmd('DEL', `user:${user.id}`);
    if (user.email)            await kvCmd('DEL', `email:${String(user.email).toLowerCase()}`);
    if (user.appleSub)         await kvCmd('DEL', `apple:${user.appleSub}`);
    if (user.googleSub)        await kvCmd('DEL', `google:${user.googleSub}`);
    if (user.iapTransactionId) await kvCmd('DEL', `iap-tx:${user.iapTransactionId}`);
    return;
  }
  const list = readUsersFile().filter(u => u.id !== user.id);
  writeFileAtomic(USERS_FILE, JSON.stringify(list, null, 2));
}

async function listAllUsers() {
  if (useKV) {
    // 1) on récupère TOUTES les clés user:* via SCAN
    const keys = [];
    let cursor = '0';
    do {
      const r = await kvCmd('SCAN', cursor, 'MATCH', 'user:*', 'COUNT', 500);
      cursor = Array.isArray(r) ? r[0] : '0';
      const ks = Array.isArray(r) ? (r[1] || []) : [];
      for (const k of ks) keys.push(k);
    } while (cursor && cursor !== '0');
    // 2) on lit les valeurs par LOTS via MGET (1 requête pour ~100 comptes), 8 lots en parallèle
    const chunks = [];
    for (let i = 0; i < keys.length; i += 100) chunks.push(keys.slice(i, i + 100));
    const res = new Array(chunks.length);
    let next = 0;
    async function worker() {
      while (next < chunks.length) { const k = next++; res[k] = await kvCmd('MGET', ...chunks[k]); }
    }
    await Promise.all(Array.from({ length: Math.min(8, chunks.length) }, worker));
    const out = [];
    for (const vals of res) {
      if (Array.isArray(vals)) {
        for (const v of vals) { if (v) { try { out.push(JSON.parse(v)); } catch (_) {} } }
      }
    }
    return out;
  }
  return readUsersFile();
}

// Nombre de comptes inscrits : on COMPTE seulement les clés user:* (SCAN), sans lire les fiches.
async function countUsers() {
  if (useKV) {
    let n = 0, cursor = '0';
    do {
      const r = await kvCmd('SCAN', cursor, 'MATCH', 'user:*', 'COUNT', 1000);
      cursor = Array.isArray(r) ? r[0] : '0';
      n += Array.isArray(r) && Array.isArray(r[1]) ? r[1].length : 0;
    } while (cursor && cursor !== '0');
    return n;
  }
  return readUsersFile().length;
}

// Lit plusieurs comptes d'un coup (MGET par lots). Renvoie un tableau ALIGNÉ
// sur `ids` (null pour un compte introuvable).
async function getUsersByIds(ids) {
  if (!ids || !ids.length) return [];
  if (useKV) {
    const out = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const vals = await kvCmd('MGET', ...chunk.map(id => `user:${id}`));
      for (let j = 0; j < chunk.length; j++) {
        const v = Array.isArray(vals) ? vals[j] : null;
        let u = null; if (v) { try { u = JSON.parse(v); } catch (_) {} }
        out.push(u);
      }
    }
    return out;
  }
  const list = readUsersFile(); const byId = {};
  for (const u of list) byId[u.id] = u;
  return ids.map(id => byId[id] || null);
}

async function findUserByIapTxId(txId) {
  const key = String(txId || '');
  if (!key) return null;
  if (useKV) {
    const id = await kvCmd('GET', `iap-tx:${key}`);
    if (!id) return null;
    return getUserById(id);
  }
  return readUsersFile().find(u => u.iapTransactionId === key) || null;
}

/* ============== CONFIG GLOBALE (annonces, réglages admin…) ============== */
async function getConfig(key) {
  if (useKV) {
    const v = await kvCmd('GET', `config:${key}`);
    return v ? JSON.parse(v) : null;
  }
  try {
    const c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    return key in c ? c[key] : null;
  } catch (e) { return null; }
}
async function setConfig(key, value) {
  if (useKV) {
    if (value === null || value === undefined) await kvCmd('DEL', `config:${key}`);
    else await kvCmd('SET', `config:${key}`, JSON.stringify(value));
    return;
  }
  let c = {};
  try { c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch (e) {}
  if (value === null || value === undefined) delete c[key];
  else c[key] = value;
  writeFileAtomic(CONFIG_FILE, JSON.stringify(c, null, 2));
}

/* ============== CARTE NATIONALE, votes partagés par département ==============
   KV : un hash par carte (`map:w<semaine>` depuis la remise à zéro hebdomadaire ; `map` =
   ancienne carte unique), champs `<dep>:<candidat>` → compteur (HINCRBY atomique).
   Local (fichier) : config `voteMap` (ancienne) ou `voteMap:w<semaine>` = { dep: { candidat: n } }. ============== */
const localMapKey = (key) => key === 'map' ? 'voteMap' : 'voteMap:' + String(key).replace(/^map:/, '');
async function mapVote(dep, cand, n, key = 'map') {
  const inc = Math.max(0, n | 0);
  if (!inc) return;
  if (useKV) { await kvCmd('HINCRBY', key, `${dep}:${cand}`, inc); return; }
  const lk = localMapKey(key);
  const m = (await getConfig(lk)) || {};
  m[dep] = m[dep] || {};
  m[dep][cand] = (m[dep][cand] || 0) + inc;
  await setConfig(lk, m);
}
async function mapAll(key = 'map') {
  if (useKV) {
    const r = await kvCmd('HGETALL', key);
    const out = {};
    const put = (field, val) => {
      const i = String(field).indexOf(':');
      if (i < 0) return;
      const dep = String(field).slice(0, i), cand = String(field).slice(i + 1);
      const v = Number(val) || 0;
      if (!dep || !cand || !v) return;
      (out[dep] = out[dep] || {})[cand] = v;
    };
    if (Array.isArray(r)) { for (let i = 0; i < r.length; i += 2) put(r[i], r[i + 1]); }
    else if (r && typeof r === 'object') { for (const k in r) put(k, r[k]); }
    return out;
  }
  return (await getConfig(localMapKey(key))) || {};
}

/* ============== CACHE COURT (ex. index du classement) ============== */
async function getCache(key) {
  if (!useKV) return null;
  try {
    const v = await kvCmd('GET', key);
    return v ? JSON.parse(v) : null;
  } catch (e) { return null; }
}
async function setCache(key, value, ttlSeconds) {
  if (!useKV) return;
  try { await kvCmd('SETEX', key, ttlSeconds, JSON.stringify(value)); } catch (e) {}
}

/* ============== PRÉSENCE (« en ligne ») ==============
   Une clé courte par joueur actif : online:<id> avec TTL. Le nb de joueurs en
   ligne = nb de ces clés encore vivantes. Local : Map en mémoire (par instance). */
const memPresence = new Map();
async function touchPresence(userId, ttlSeconds = 120) {
  if (!userId) return;
  if (useKV) { try { await kvCmd('SETEX', `online:${userId}`, ttlSeconds, '1'); } catch (e) {} return; }
  memPresence.set(String(userId), Date.now() + ttlSeconds * 1000);
}
async function countOnline() {
  if (useKV) {
    let cursor = '0', count = 0;
    do {
      const r = await kvCmd('SCAN', cursor, 'MATCH', 'online:*', 'COUNT', 500);
      cursor = Array.isArray(r) ? r[0] : '0';
      count += Array.isArray(r) ? (r[1] || []).length : 0;
    } while (cursor && cursor !== '0');
    return count;
  }
  const now = Date.now(); let c = 0;
  for (const [k, exp] of memPresence) { if (exp > now) c++; else memPresence.delete(k); }
  return c;
}

/* ============== SESSIONS ============== */
const memSessions = new Map();
async function setSession(token, userId, ttlSeconds) {
  if (useKV) {
    await kvCmd('SETEX', `session:${token}`, ttlSeconds, JSON.stringify({ userId }));
    return;
  }
  memSessions.set(token, { userId, expiresAt: Date.now() + ttlSeconds * 1000 });
}
async function getSession(token) {
  if (!token) return null;
  if (useKV) {
    const v = await kvCmd('GET', `session:${token}`);
    return v ? JSON.parse(v) : null;
  }
  const s = memSessions.get(token);
  if (!s) return null;
  if (s.expiresAt < Date.now()) { memSessions.delete(token); return null; }
  return { userId: s.userId };
}
// Prolonge une session active (session « glissante » : un joueur régulier ne se déconnecte jamais).
async function touchSession(token, ttlSeconds) {
  if (!token) return;
  if (useKV) { try { await kvCmd('EXPIRE', `session:${token}`, ttlSeconds); } catch (_) {} return; }
  const s = memSessions.get(token);
  if (s) s.expiresAt = Date.now() + ttlSeconds * 1000;
}
async function delSession(token) {
  if (useKV) { await kvCmd('DEL', `session:${token}`); return; }
  memSessions.delete(token);
}

/* ============== COMPTEURS À EXPIRATION (anti force brute admin) ==============
   Partagés entre toutes les instances Vercel (Upstash). Local : Map en mémoire. */
const memCounters = new Map();   // key → { n, exp }
function memLive(key) {
  const c = memCounters.get(key);
  if (c && c.exp <= Date.now()) { memCounters.delete(key); return null; }
  return c || null;
}
// Incrémente et renvoie la nouvelle valeur ; la fenêtre démarre au 1er incrément.
async function counterIncr(key, ttlSeconds) {
  if (useKV) {
    const n = Number(await kvCmd('INCR', `ctr:${key}`)) || 0;
    if (n === 1) await kvCmd('EXPIRE', `ctr:${key}`, ttlSeconds);
    return n;
  }
  const c = memLive(key);
  if (c) { c.n++; return c.n; }
  memCounters.set(key, { n: 1, exp: Date.now() + ttlSeconds * 1000 });
  return 1;
}
// Pose un drapeau qui expire seul (ex. blocage 15 min).
async function counterSet(key, ttlSeconds) {
  if (useKV) { await kvCmd('SETEX', `ctr:${key}`, ttlSeconds, '1'); return; }
  memCounters.set(key, { n: 1, exp: Date.now() + ttlSeconds * 1000 });
}
// Secondes restantes avant expiration (0 si absent).
async function counterTtl(key) {
  if (useKV) { const t = Number(await kvCmd('TTL', `ctr:${key}`)); return t > 0 ? t : 0; }
  const c = memLive(key);
  return c ? Math.ceil((c.exp - Date.now()) / 1000) : 0;
}
async function counterDel(key) {
  if (useKV) { await kvCmd('DEL', `ctr:${key}`); return; }
  memCounters.delete(key);
}

/* ============== CLASSEMENT DU JOUR (« Combien ça coûte ? ») ==============
   KV : un hash par jour, champ = id du joueur → JSON. HSETNX : seul le 1er essai est gardé
   (atomique, même si deux parties arrivent en même temps). Local : config. ============== */
async function dailyScoreFirst(key, field, value, ttlSeconds) {
  if (useKV) {
    const ok = Number(await kvCmd('HSETNX', key, field, JSON.stringify(value))) === 1;
    if (ok) await kvCmd('EXPIRE', key, ttlSeconds);
    return ok;
  }
  const all = (await getConfig(key)) || {};
  if (field in all) return false;
  all[field] = value;
  await setConfig(key, all);
  return true;
}
async function dailyScoreAll(key) {
  if (!useKV) return (await getConfig(key)) || {};
  const r = await kvCmd('HGETALL', key);
  const out = {};
  const put = (f, v) => { try { out[f] = JSON.parse(v); } catch (e) {} };
  if (Array.isArray(r)) { for (let i = 0; i < r.length; i += 2) put(r[i], r[i + 1]); }
  else if (r && typeof r === 'object') { for (const k in r) put(k, r[k]); }
  return out;
}

// Champ isolé d'un hash (valeur JSON) : lecture, écriture, suppression, réservation (1er arrivé).
async function hashGet(key, field) {
  if (useKV) { const v = await kvCmd('HGET', key, field); try { return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  const all = (await getConfig(key)) || {};
  return field in all ? all[field] : null;
}
async function hashSet(key, field, value) {
  if (useKV) { await kvCmd('HSET', key, field, JSON.stringify(value)); return; }
  const all = (await getConfig(key)) || {};
  all[field] = value;
  await setConfig(key, all);
}
async function hashDel(key, field) {
  if (useKV) { await kvCmd('HDEL', key, field); return; }
  const all = (await getConfig(key)) || {};
  delete all[field];
  await setConfig(key, all);
}
// Compteur dans un hash (ex. clics par jour) : +n, renvoie la nouvelle valeur.
async function hashIncr(key, field, n = 1) {
  if (useKV) return Number(await kvCmd('HINCRBY', key, field, n)) || 0;
  const all = (await getConfig(key)) || {};
  all[field] = (Number(all[field]) || 0) + n;
  await setConfig(key, all);
  return all[field];
}
async function hashSetIfAbsent(key, field, value) {
  if (useKV) return Number(await kvCmd('HSETNX', key, field, JSON.stringify(value))) === 1;
  const all = (await getConfig(key)) || {};
  if (field in all) return false;
  all[field] = value;
  await setConfig(key, all);
  return true;
}

// Plusieurs configs en une requête (MGET) → tableau aligné sur keys (null si absent).
async function getConfigs(keys) {
  if (!keys || !keys.length) return [];
  if (useKV) {
    const out = [];
    for (let i = 0; i < keys.length; i += 100) {
      const chunk = keys.slice(i, i + 100);
      const vals = await kvCmd('MGET', ...chunk.map(k => `config:${k}`));
      chunk.forEach((_, j) => { const v = Array.isArray(vals) ? vals[j] : null; let x = null; if (v) { try { x = JSON.parse(v); } catch (_) {} } out.push(x); });
    }
    return out;
  }
  return Promise.all(keys.map(k => getConfig(k)));
}
// Liste courte en file (ex. chat) : ajoute à la fin, garde les `max` derniers éléments.
async function listPush(key, value, max = 100) {
  if (useKV) { await kvCmd('RPUSH', key, JSON.stringify(value)); await kvCmd('LTRIM', key, -max, -1); return; }
  const arr = (await getConfig(key)) || [];
  arr.push(value);
  await setConfig(key, arr.slice(-max));
}
async function listAll(key) {
  if (useKV) { const r = (await kvCmd('LRANGE', key, 0, -1)) || []; return r.map(x => { try { return JSON.parse(x); } catch (_) { return null; } }).filter(Boolean); }
  return (await getConfig(key)) || [];
}
async function listSet(key, arr) {   // réécrit toute la liste (suppression d'un message)
  if (useKV) { await kvCmd('DEL', key); if (arr.length) await kvCmd('RPUSH', key, ...arr.map(x => JSON.stringify(x))); return; }
  await setConfig(key, arr);
}
async function delKey(key) {
  if (useKV) { await kvCmd('DEL', key); return; }
  await setConfig(key, null);
}

/* ============== JOURNAL D'AUDIT ADMIN (ajout seul) ==============
   Liste Redis `audit:admin` : on AJOUTE (RPUSH) et on LIT, rien d'autre.
   Volontairement AUCUNE fonction de suppression / modification exportée :
   l'application ne peut pas effacer une entrée. Local : data/audit.jsonl. */
const AUDIT_KEY = 'audit:admin';
const AUDIT_FILE = path.join(DATA_DIR, 'audit.jsonl');
async function auditAppend(entry) {
  const line = JSON.stringify(entry);
  if (useKV) { await kvCmd('RPUSH', AUDIT_KEY, line); return; }
  try { fs.appendFileSync(AUDIT_FILE, line + '\n'); } catch (e) {}
}
// Plus récentes d'abord : offset 0 = la dernière action.
async function auditRead(offset = 0, limit = 50) {
  offset = Math.max(0, offset | 0); limit = Math.max(1, Math.min(200, limit | 0));
  if (useKV) {
    const total = Number(await kvCmd('LLEN', AUDIT_KEY)) || 0;
    if (offset >= total) return { total, entries: [] };
    const end = total - 1 - offset, start = Math.max(0, end - limit + 1);
    const raw = (await kvCmd('LRANGE', AUDIT_KEY, start, end)) || [];
    const entries = raw.map(r => { try { return JSON.parse(r); } catch (e) { return null; } }).filter(Boolean).reverse();
    return { total, entries };
  }
  let lines = [];
  try { lines = fs.readFileSync(AUDIT_FILE, 'utf8').split('\n').filter(Boolean); } catch (e) {}
  const total = lines.length;
  const slice = lines.slice(Math.max(0, total - offset - limit), Math.max(0, total - offset));
  const entries = slice.map(r => { try { return JSON.parse(r); } catch (e) { return null; } }).filter(Boolean).reverse();
  return { total, entries };
}

module.exports = {
  useKV,
  getUserById, getUserByEmail, getUserByAppleSub, getUserByGoogleSub, createUser, updateUser, deleteUser,
  findUserByIapTxId, listAllUsers, countUsers, getUsersByIds,
  getConfig, setConfig,
  mapVote, mapAll,
  getCache, setCache,
  touchPresence, countOnline,
  setSession, getSession, delSession, touchSession,
  counterIncr, counterSet, counterTtl, counterDel,
  auditAppend, auditRead,
  dailyScoreFirst, dailyScoreAll, hashGet, hashSet, hashDel, hashSetIfAbsent, hashIncr,
  getConfigs, listPush, listAll, listSet, delKey,
};
