/* ===========================================================
   PARTIS POLITIQUES (clans) — page Multijoueur, onglet « Partis »
   - Créer un parti : Premium (5 places) · Premium+ (10 places) · parti certifié (illimité).
     Les places suivent le niveau ACTUEL de l'admin (s'il passe Premium+, le parti passe à 10).
   - Un admin par parti : nom, photo, parti ouvert (entrée directe) ou sur demande, demandes,
     exclusions, transmission de l'admin. Un joueur = un parti à la fois (24 h d'attente après
     un départ volontaire). Pseudo obligatoire (le même que « Combien ça coûte ? »).
   - Trophées de la semaine mis en commun ; le lundi, le top 3 se partage 10 000 / 5 000 / 2 500
     bulletins à parts égales entre ses membres.
   - Chat du parti (filtre de mots + modération OpenAI, suppression par l'admin, signalements).
   - Certification (validée à la main par l'admin du jeu) : badge, places illimitées et droit
     de porter le nom d'un vrai parti.
   Stockage (config KV) : clan:<id> (fiche), clans:index (liste légère), hash clannames
   (unicité des noms), hash clanwk:<semaine> (score), clanwkm:<semaine>:<id> (apport de
   chaque membre), liste clanchat:<id> (100 derniers messages), clanreports, clanpaid.
   =========================================================== */
const crypto = require('crypto');
const { hasLink, LINK_ERROR } = require('./nolinks');
const pushImg = require('./push-images');
const { L } = require('./theme');   // traduction des textes du moteur
const { runInBackground } = require('./background');

module.exports = function createClans(d) {
  const { storage, sendJson, readBody, rateLimit, getSessionUser, userLevel, nameFlagWord, normName,
          moderateTexts, moderateImage, ccPhotoOf, weekKey, weekEndsAt, parisDate, pushTo } = d;

  // Notifications des messages du chat. Chaque joueur choisit pour SON parti actuel
  // (u.clanNotif = { clanId, on }) : le chef est notifié par défaut, un membre qui rejoint
  // choisit dans une pop-up, et tout le monde peut changer avec le bouton du parti.
  // Un seul réglage par joueur (u.notifPref), le même bouton en page Débats et en page Parti :
  // messages du parti + débats lancés. Sans choix : activé pour le chef d'un parti.
  // (Ancien format u.clanNotif = { clanId, on } : repris pour le parti concerné.)
  const notifPref = (u, c) => {
    if (u && typeof u.notifPref === 'boolean') return u.notifPref;
    return (u && c && u.clanNotif && u.clanNotif.clanId === c.id) ? !!u.clanNotif.on : null;
  };
  const notifOn = (u, c) => { const p = notifPref(u, c); return p == null ? !!(c && c.adminId === u.id) : p; };
  const notifState = (u, c) => ({ on: notifOn(u, c), asked: notifPref(u, c) != null });
  // Push aux AUTRES membres qui ont activé les messages du parti. Pas à ceux qui ont le chat
  // ouvert (lecture il y a moins de 20 s), et 1 notification / 2 min / joueur au plus
  // (la suivante remplace la précédente sur le téléphone).
  async function notifyChat(c, from, m) {
    if (!pushTo) return;
    const ids = c.members.map(x => x.id).filter(id => id !== from.id);
    if (!ids.length) return;
    const users = (await storage.getUsersByIds(ids)).filter(x => x && x.push && x.push.token && x.clanId === c.id && notifOn(x, c));
    await Promise.all(users.map(async (x) => {
      try {
        if ((await storage.counterTtl('clanlive:' + x.id)) > 0) return;                 // en train de lire le chat
        if ((await storage.counterIncr('pushclan:' + x.id, 120)) > 1) return;           // déjà notifié il y a < 2 min
      } catch (_) {}
      await pushTo(x, { title: '💬 ' + c.name, body: m.n + ' : ' + m.t.slice(0, 140), data: { screen: 'clan' }, collapse: 'clan-' + c.id, image: pushImg.banner('chat') });
    }));
  }

  // Arrivée d'un joueur dans le parti (ou demande pour un parti sur invitation) : push au CHEF
  // seulement, s'il a activé les notifications Partis & Débats. Les autres membres ne sont pas
  // notifiés (ils voient juste le message « X a rejoint le parti » dans le chat).
  async function notifyAdminJoin(c, joiner, pending) {
    try {
      if (!pushTo || !c || !c.adminId || !joiner || c.adminId === joiner.id) return;
      const a = await storage.getUserById(c.adminId);
      if (!a || !a.push || !a.push.token || a.clanId !== c.id || !notifOn(a, c)) return;
      const n = String(joiner.ccPseudo || 'Un joueur').slice(0, 30);
      await pushTo(a, pending
        ? { title: '🏛️ ' + c.name, body: L("{0} demande à rejoindre {{ton:clan}}. Accepte ou refuse sa demande.", [n]), data: { screen: 'clan' }, collapse: 'clanjoin-' + c.id, image: pushImg.banner('chat') }
        : { title: '🏛️ ' + c.name, body: L("{0} a rejoint {{ton:clan}} ! Souhaite-lui la bienvenue 👋", [n]), data: { screen: 'clan' }, collapse: 'clanjoin-' + c.id, image: pushImg.banner('chat') });
    } catch (_) {}
  }

  /* Débats multijoueur : ceux qui ont activé les messages du parti sont aussi prévenus quand
     un joueur lance un débat (avec son pseudo). Index des abonnés : hash mpdebsubs, tenu à jour
     au choix (cloche), à la création du parti, au changement de chef et à l'ouverture du parti. */
  const DEB_SUBS = 'mpdebsubs';
  async function syncDebSub(u, c) {
    try { if (u && notifOn(u, c)) await storage.hashSet(DEB_SUBS, u.id, 1); else if (u) await storage.hashDel(DEB_SUBS, u.id); } catch (_) {}
  }
  async function notifyDebate(from, name, image) {
    // Journal (10 derniers débats) visible dans la page stats : pourquoi chaque alerte est partie ou non
    const log = { at: now(), by: String(name || '').slice(0, 30), subs: 0, inClan: 0, on: 0, token: 0, quiet: 0, throttled: 0, sent: 0, failed: 0, notConfigured: 0, err: '' };
    try {
      if (!pushTo || !from) { log.err = 'envoi push indisponible'; return log; }
      const subs = (await storage.dailyScoreAll(DEB_SUBS)) || {};
      const ids = Object.keys(subs).filter(id => id !== from.id).slice(0, 3000);
      log.subs = ids.length;
      if (!ids.length) return log;
      const users = (await storage.getUsersByIds(ids)).filter(Boolean);
      log.inClan = users.filter(x => x.clanId).length;
      const clanIds = [...new Set(users.map(x => x.clanId).filter(Boolean))];
      const recs = await storage.getConfigs(clanIds.map(clanKey));
      const byId = {}; clanIds.forEach((id, i) => { byId[id] = recs[i]; });
      const who = String(name || 'Un joueur').slice(0, 30);
      const msg = { title: L("⚔️ {{Debat}} multijoueur"), body: L("{0} lance {{un:debat}} ! Rejoins-le avant qu'un autre ne prenne la place.", [who]), data: { screen: 'mp' }, collapse: 'mpdeb', urgent: true, ...(image ? { image } : {}) };
      await Promise.all(users.map(async (x) => {
        const c = x.clanId ? byId[x.clanId] : null;
        if (!notifOn(x, c)) { storage.hashDel(DEB_SUBS, x.id).catch(() => {}); return; }   // plus abonné : on nettoie l'index
        log.on++;
        if (!x.push || !x.push.token) return;
        log.token++;
        try { if ((await storage.counterIncr('pushdeb:' + x.id, 900)) > 1) { log.throttled++; return; } } catch (_) {}   // 1 alerte de débat / 15 min max
        const r = await pushTo(x, msg).catch(e => ({ ok: false, error: e.message }));
        if (r && r.ok) log.sent++;
        else if (r && r.quiet) log.quiet++;
        else if (r && r.skipped) log.notConfigured++;
        else { log.failed++; if (!log.err && r && r.error) log.err = String(r.error).slice(0, 80); }
      }));
      return log;
    } catch (e) { log.err = String(e.message || e).slice(0, 80); return log; }
    finally { try { await storage.listPush('mpdeb:log', log, 10); } catch (_) {} }
  }

  const CAP_PREMIUM = 5, CAP_PLUS = 10;
  const POOL = [10000, 5000, 2500];
  const LEAVE_COOLDOWN = 24 * 3600_000;
  const MAX_PENDING = 5;
  const PHOTO_MAX = 80_000;   // photo réduite côté appli (~160 px) : quelques dizaines de Ko au plus
  const PHOTO_OK = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

  // Noms réservés aux clans CERTIFIÉS (vraies organisations, sinon usurpation) : theme/content.js → reservedClanNames.
  const REAL_PARTIES = (require('./theme').CONTENT.reservedClanNames || []).map(x => String(x).toLowerCase());
  const REAL_RE = REAL_PARTIES.length ? new RegExp('(?:^|[^a-z0-9])(' + REAL_PARTIES.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[^a-z0-9]*')).join('|') + ')(?=$|[^a-z0-9])', 'i') : /(?!)/;
  // Chat : insultes graves, haine, extrémisme (le reste passe par la modération OpenAI)
  const CHAT_BLOCK = /(?:^|[^a-z0-9])(nazi\w*|hitler|heil|1488|kkk|negres?|negro|nigg\w*|bougnoul\w*|bicots?|youpin|youtre|chinetoque|bamboula|pd|pede|tapettes?|tarlouze|fiottes?|travelo|pedo\w*|viol\w*|fdp|ntm|encul\w*|salopes?|putes?)(?=$|[^a-z0-9])/i;

  const clanKey = (id) => 'clan:' + id;
  const nameKey = (n) => normName(n).replace(/[^a-z0-9]/g, '');
  const now = () => Date.now();
  const cleanName = (n) => String(n || '').normalize('NFC').replace(/\s+/g, ' ').trim();

  async function getClan(id) { if (!/^[a-f0-9]{10}$/.test(String(id || ''))) return null; return storage.getConfig(clanKey(id)); }
  async function capOf(c, admin) {
    if (c.certified) return null;   // illimité
    const a = admin || await storage.getUserById(c.adminId);
    return a && userLevel(a) >= 3 ? CAP_PLUS : CAP_PREMIUM;
  }
  // Écrit la fiche + met à jour la liste légère
  async function saveClan(c, cap) {
    await storage.setConfig(clanKey(c.id), c);
    const idx = (await storage.getConfig('clans:index')) || {};
    idx[c.id] = { name: c.name, key: nameKey(c.name), n: c.members.length, open: !!c.open, cert: !!c.certified, cap: cap === undefined ? (idx[c.id] && idx[c.id].cap) : cap, at: c.createdAt };
    await storage.setConfig('clans:index', idx);
  }
  async function deleteClan(c) {
    const idx = (await storage.getConfig('clans:index')) || {};
    delete idx[c.id];
    await storage.setConfig('clans:index', idx);
    try { await storage.hashDel('clannames', nameKey(c.name)); } catch (_) {}
    try { await storage.delKey('clanchat:' + c.id); } catch (_) {}
    await storage.setConfig(clanKey(c.id), null);
  }

  /* ---------- admin : toujours un membre Premium (sinon parti dissous) ---------- */
  // Un parti a besoin d'un admin Premium ou Premium+. Si l'admin n'en est plus un (départ,
  // exclusion, remboursement…), le membre Premium le plus ancien prend la suite ; s'il n'y en a
  // aucun, le parti est dissous. Les partis certifiés (validés à la main) ne sont jamais dissous ainsi.
  function premiumHeir(c, byId) {
    return c.members.slice().sort((a, b) => a.at - b.at).find(m => byId[m.id] && userLevel(byId[m.id]) >= 2) || null;
  }
  async function dissolve(c, why, keepIds) {
    const users = await storage.getUsersByIds(c.members.map(m => m.id));
    for (const x of users) {
      if (!x || x.clanId !== c.id) continue;
      x.clanId = null;
      if (!(keepIds || []).includes(x.id)) x.personalAnnouncement = { id: now(), title: L("🏛️ {{Ton:clan}} a été dissous"), message: L("« {0} » a été dissous : {1} Tu peux rejoindre ou fonder un autre parti dans Multijoueur → {{Clans}}.", [c.name, why]), createdAt: now() };
      await storage.updateUser(x);
    }
    await deleteClan(c);
  }
  const NO_PREMIUM = L("plus aucun membre n'est Premium ou Premium+ pour en être l'admin.");
  // Vérifie l'admin ; renvoie false si le parti a été dissous.
  async function ensureAdmin(c, byId) {
    const a = byId[c.adminId];
    if (a && c.members.some(m => m.id === c.adminId) && (userLevel(a) >= 2 || c.certified)) return true;
    const heir = premiumHeir(c, byId);
    if (heir) { c.adminId = heir.id; return true; }
    if (c.certified) { c.adminId = c.members.slice().sort((x, y) => x.at - y.at)[0].id; return true; }
    await dissolve(c, NO_PREMIUM);
    return false;
  }

  /* ---------- validations ---------- */
  async function nameProblem(name, certified) {
    if (name.length < 3 || name.length > 28) return L('Le nom {{du:clan}} doit faire entre 3 et 28 caractères.');
    if (!/^[\p{L}\p{N} '’.&!-]+$/u.test(name)) return L('Lettres, chiffres, espaces et - \' . & ! uniquement.');
    if (!nameKey(name)) return L('Ce nom n\'est pas accepté.');
    if (hasLink(name)) return LINK_ERROR;
    if (nameFlagWord(name)) return L('Ce nom n\'est pas accepté. Choisis-en un autre.');
    if (!certified && REAL_RE.test(normName(name))) return L('Ce nom est réservé {{au:clans}} certifiés.');
    const [mod] = await moderateTexts([name]);
    if (mod) return L('Ce nom n\'est pas accepté. Choisis-en un autre.');
    return '';
  }
  async function photoProblem(photo) {
    if (photo.length > PHOTO_MAX || !PHOTO_OK.test(photo)) return L('Image invalide ou trop lourde.');
    if (await moderateImage(photo)) return L('Cette image n\'est pas acceptée. Choisis-en une autre.');
    return '';
  }
  async function claimName(name, id) {
    const k = nameKey(name);
    if (await storage.hashSetIfAbsent('clannames', k, id)) return true;
    return (await storage.hashGet('clannames', k)) === id;
  }

  /* ---------- vue d'un parti ---------- */
  async function weekScores(wk) { return storage.dailyScoreAll('clanwk:' + wk); }   // { clanId: trophées }
  function rankOf(scores, id) {
    const list = Object.entries(scores).filter(([, v]) => Number(v) > 0).sort((a, b) => b[1] - a[1]);
    const i = list.findIndex(([k]) => k === id);
    return i >= 0 ? i + 1 : null;
  }
  // Fiche complète (membres à jour : pseudos et portraits relus sur les comptes, comptes supprimés retirés)
  async function fullClan(c, me) {
    const ids = [...new Set([...c.members.map(m => m.id), ...(c.requests || []).map(r => r.id)])];
    const users = await storage.getUsersByIds(ids);
    const byId = {}; users.forEach(u => { if (u) byId[u.id] = u; });
    const before = c.members.length;
    c.members = c.members.filter(m => byId[m.id] && byId[m.id].clanId === c.id);
    c.requests = (c.requests || []).filter(r => byId[r.id] && !byId[r.id].clanId);
    let changed = c.members.length !== before;
    if (!c.members.length) { await deleteClan(c); return null; }
    const prevAdmin = c.adminId;
    if (!(await ensureAdmin(c, byId))) return null;   // plus aucun Premium : parti dissous
    if (c.adminId !== prevAdmin) changed = true;
    const cap = await capOf(c, byId[c.adminId]);
    if (changed) await saveClan(c, cap);
    const wk = weekKey();
    const contrib = await storage.dailyScoreAll('clanwkm:' + wk + ':' + c.id);
    const scores = await weekScores(wk);
    const isAdmin = !!me && me.id === c.adminId;
    const view = (u, extra) => ({ id: u.id, name: u.ccPseudo || 'Joueur', photo: ccPhotoOf(u), trophies: u.trophies || 0, plus: userLevel(u) >= 3, premium: userLevel(u) >= 2, ...extra });
    return {
      id: c.id, name: c.name, photo: c.photo || null, open: !!c.open, certified: !!c.certified, createdAt: c.createdAt,
      adminId: c.adminId, cap, count: c.members.length,
      week: { score: Number(scores[c.id]) || 0, rank: rankOf(scores, c.id) },
      members: c.members.slice().sort((a, b) => (a.id === c.adminId ? -1 : b.id === c.adminId ? 1 : (Number(contrib[b.id]) || 0) - (Number(contrib[a.id]) || 0)))
        .map(m => view(byId[m.id], { admin: m.id === c.adminId, joinedAt: m.at, week: Number(contrib[m.id]) || 0 })),
      requests: isAdmin ? c.requests.map(r => view(byId[r.id], { at: r.at })) : undefined,
      requestCount: (c.requests || []).length,
    };
  }

  /* ---------- trophées et récompenses ---------- */
  // Appelé à chaque trophée gagné (débats multi et contre l'IA)
  async function trophyGain(u, n) {
    if (!u || !u.clanId || !(n > 0)) return;
    const wk = weekKey();
    try { await storage.hashIncr('clanwk:' + wk, u.clanId, n); await storage.hashIncr('clanwkm:' + wk + ':' + u.clanId, u.id, n); } catch (e) { console.warn('[clan trophées]', e.message); }
  }
  // Récompenses de la semaine passée : une seule fois (verrou atomique), au 1er passage de la semaine
  async function payoutIfDue() {
    const wk = weekKey() - 1;
    if (!(await storage.hashSetIfAbsent('clanpaid', String(wk), now()))) return;
    const scores = await weekScores(wk);
    const top = Object.entries(scores).filter(([, v]) => Number(v) > 0).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const winners = [];
    for (let i = 0; i < top.length; i++) {
      const c = await getClan(top[i][0]); if (!c || !c.members.length) continue;
      const share = Math.floor(POOL[i] / c.members.length);
      const users = await storage.getUsersByIds(c.members.map(m => m.id));
      for (const u of users) {
        if (!u || u.clanId !== c.id) continue;
        u.ballots = (u.ballots || 0) + share;
        u.personalAnnouncement = { id: now() + i, title: L("🏆 {{Ton:clan}} est sur le podium !"),
          message: L("« {0} » termine {1}{2} du classement {{des:clans}} de la semaine avec {3} trophées. Tu reçois {4} {{bulletins}} 🗳️ (part égale des {5} {{bulletins}} {{du:clan}}).", [c.name, i + 1, i ? 'e' : 'er', Number(top[i][1]).toLocaleString('fr-FR'), share.toLocaleString('fr-FR'), POOL[i].toLocaleString('fr-FR')]), createdAt: now() };
        await storage.updateUser(u);
      }
      winners.push({ rank: i + 1, id: c.id, name: c.name, photo: c.photo || null, score: Number(top[i][1]), members: c.members.length, share, pool: POOL[i] });
    }
    await storage.setConfig('clanpaid:' + wk, { week: wk, at: now(), winners });
  }

  /* ---------- helpers d'adhésion ---------- */
  async function clearRequests(u, exceptId) {
    for (const id of (u.clanReqs || [])) {
      if (id === exceptId) continue;
      const c = await getClan(id); if (!c) continue;
      c.requests = (c.requests || []).filter(r => r.id !== u.id);
      await storage.setConfig(clanKey(c.id), c);
    }
    u.clanReqs = [];
  }
  async function addMember(c, u) {
    const isNew = c.members.length > 0 && !c.members.some(m => m.id === u.id);   // pas pour le fondateur
    c.members = c.members.filter(m => m.id !== u.id);
    c.members.push({ id: u.id, at: now() });
    // Message automatique dans le chat : « X a rejoint le parti » (pas de notification push)
    if (isNew) {
      const n = u.ccPseudo || 'Un nouveau membre';
      try { await storage.listPush('clanchat:' + c.id, { id: crypto.randomBytes(6).toString('hex'), sys: 'join', uid: u.id, n, t: n + ' a rejoint {{le:clan}}', ts: now() }, 100); } catch (_) {}
    }
    c.requests = (c.requests || []).filter(r => r.id !== u.id);
    await clearRequests(u, c.id);
    u.clanId = c.id;
  }
  async function removeMember(c, uid) {
    c.members = c.members.filter(m => m.id !== uid);
    if (!c.members.length) { await deleteClan(c); return null; }
    if (c.adminId === uid) {   // l'admin part : le membre Premium le plus ancien prend la suite, sinon dissolution
      const byId = {}; (await storage.getUsersByIds(c.members.map(m => m.id))).forEach(x => { if (x) byId[x.id] = x; });
      if (!(await ensureAdmin(c, byId))) return null;
    }
    await saveClan(c, await capOf(c));
    return c;
  }
  const full = (c, cap) => cap !== null && c.members.length >= cap;
  const bad = (res, msg, code = 400) => sendJson(res, code, { error: msg });
  async function body(req) { try { return JSON.parse(await readBody(req, 120_000) || '{}'); } catch (_) { return null; } }

  /* ---------- routes /api/clan/* ---------- */
  async function handle(req, res, url) {
    if (!url.startsWith('/api/clan/')) return false;
    const u = await getSessionUser(req);
    if (!u) { sendJson(res, 401, { error: L("Non authentifié.") }); return true; }
    if (!rateLimit(req, 'clan', 90, 60_000)) { bad(res, L('Trop de requêtes.'), 429); return true; }
    try { await payoutIfDue(); } catch (e) { console.warn('[clan payout]', e.message); }
    const lvl = userLevel(u);
    const myClan = u.clanId ? await getClan(u.clanId) : null;
    if (u.clanId && !myClan) { u.clanId = null; await storage.updateUser(u); }
    const isAdmin = !!myClan && myClan.adminId === u.id;

    // État du joueur + son parti
    if (url === '/api/clan/me' && req.method === 'GET') {
      const fc = myClan ? await fullClan(myClan, u) : null;
      await syncDebSub(u, fc ? myClan : null);
      if (myClan && !fc) { u.clanId = null; await storage.updateUser(u); }
      sendJson(res, 200, {
        pseudo: u.ccPseudo || null, level: lvl, canCreate: lvl >= 2, capIfCreate: lvl >= 3 ? CAP_PLUS : CAP_PREMIUM,
        clan: fc, pending: u.clanReqs || [], notif: notifState(u, fc ? myClan : null),
        cooldownMs: !fc && u.clanLeftAt ? Math.max(0, u.clanLeftAt + LEAVE_COOLDOWN - now()) : 0,
        weekEndsAt: weekEndsAt(), pool: POOL,
      });
      return true;
    }
    // Liste / recherche
    if (url === '/api/clan/list' && req.method === 'GET') {
      const q = nameKey(new URLSearchParams(req.url.split('?')[1] || '').get('q') || '');
      const idx = (await storage.getConfig('clans:index')) || {};
      const scores = await weekScores(weekKey());
      let list = Object.entries(idx).map(([id, e]) => ({ id, ...e, week: Number(scores[id]) || 0 }));
      if (q) list = list.filter(e => (e.key || '').includes(q));
      list.sort((a, b) => (b.cert ? 1 : 0) - (a.cert ? 1 : 0) || b.week - a.week || b.n - a.n || a.at - b.at);   // certifiés en premier
      const top = list.slice(0, 30);
      const recs = await storage.getConfigs(top.map(e => clanKey(e.id)));
      sendJson(res, 200, { total: list.length, clans: top.map((e, i) => ({ id: e.id, name: e.name, photo: (recs[i] && recs[i].photo) || null, count: e.n, cap: e.cap === undefined ? CAP_PREMIUM : e.cap,
        open: e.open, certified: e.cert, week: e.week, mine: e.id === u.clanId, pending: (u.clanReqs || []).includes(e.id) })) });
      return true;
    }
    // Classement des partis (semaine en cours) + podium de la semaine passée
    if (url === '/api/clan/leaderboard' && req.method === 'GET') {
      const wk = weekKey();
      const scores = await weekScores(wk);
      const list = Object.entries(scores).filter(([, v]) => Number(v) > 0).sort((a, b) => b[1] - a[1]);
      const top = list.slice(0, 20);
      const recs = await storage.getConfigs(top.map(([id]) => clanKey(id)));
      const last = await storage.getConfig('clanpaid:' + (wk - 1));
      sendJson(res, 200, { weekEndsAt: weekEndsAt(), pool: POOL,
        rows: top.map(([id, sc], i) => ({ rank: i + 1, id, name: (recs[i] && recs[i].name) || L("{{Clan}} dissous"), photo: (recs[i] && recs[i].photo) || null, certified: !!(recs[i] && recs[i].certified),
          count: recs[i] ? recs[i].members.length : 0, score: Number(sc), mine: id === u.clanId })),
        mine: u.clanId ? { rank: rankOf(scores, u.clanId), score: Number(scores[u.clanId]) || 0 } : null,
        last: last && last.winners ? last.winners : [] });
      return true;
    }
    // Chat : lecture (messages postérieurs à since)
    if (url === '/api/clan/chat' && req.method === 'GET') {
      if (!myClan) { bad(res, L('Tu n\'es dans aucun parti.'), 403); return true; }
      const since = Number(new URLSearchParams(req.url.split('?')[1] || '').get('since')) || 0;
      try { await storage.counterSet('clanlive:' + u.id, 20); } catch (_) {}   // chat ouvert → pas de push pour lui
      const all = await storage.listAll('clanchat:' + myClan.id);
      sendJson(res, 200, { messages: all.filter(m => m.ts > since), adminId: myClan.adminId });
      return true;
    }
    if (req.method !== 'POST') return false;
    const b = await body(req);
    if (!b) { bad(res, L('Requête invalide.')); return true; }
    const needPseudo = () => { if (!u.ccPseudo) { sendJson(res, 400, { error: L("Choisis d'abord ton pseudo."), code: 'pseudo' }); return true; } return false; };

    if (url === '/api/clan/create') {
      if (lvl < 2) { sendJson(res, 403, { error: L("Créer {{un:clan}} est réservé aux joueurs Premium."), code: 'premium' }); return true; }
      if (needPseudo()) return true;
      if (myClan) { bad(res, L('Tu es déjà dans {{un:clan}}. Quitte-le d\'abord.')); return true; }
      if (!rateLimit(req, 'clan-create', 4, 3600_000)) { bad(res, L('Trop de créations, réessaie plus tard.'), 429); return true; }
      const name = cleanName(b.name);
      const pb = await nameProblem(name, false); if (pb) { bad(res, pb); return true; }
      let photo = null;
      if (b.photo) { const pp = await photoProblem(String(b.photo)); if (pp) { bad(res, pp); return true; } photo = String(b.photo); }
      const id = crypto.randomBytes(5).toString('hex');
      if (!(await claimName(name, id))) { bad(res, L('Ce nom {{de:clan}} est déjà pris.'), 409); return true; }
      const c = { id, name, photo, open: b.open !== false, adminId: u.id, members: [], requests: [], certified: false, createdAt: now() };
      await addMember(c, u);
      await saveClan(c, lvl >= 3 ? CAP_PLUS : CAP_PREMIUM);
      await storage.updateUser(u);
      await syncDebSub(u, c);   // le chef est notifié d'office
      sendJson(res, 200, { ok: true, clan: await fullClan(c, u) });
      return true;
    }
    if (url === '/api/clan/join') {
      if (needPseudo()) return true;
      if (myClan) { bad(res, L('Tu es déjà dans {{un:clan}}. Quitte-le d\'abord.')); return true; }
      const wait = u.clanLeftAt ? u.clanLeftAt + LEAVE_COOLDOWN - now() : 0;
      if (wait > 0) { bad(res, L("Tu as quitté {{un:clan}} récemment : attends encore {0} h.", [Math.ceil(wait / 3600_000)])); return true; }
      const c = await getClan(b.id); if (!c) { bad(res, L('{{Clan}} introuvable.'), 404); return true; }
      const cap = await capOf(c);
      if (full(c, cap)) { bad(res, L('{{Ce:clan}} est complet.')); return true; }
      if (c.open) {
        await addMember(c, u); await saveClan(c, cap); await storage.updateUser(u);
        await notifyAdminJoin(c, u, false);
        sendJson(res, 200, { ok: true, joined: true, clan: await fullClan(c, u) });
      } else {
        u.clanReqs = (u.clanReqs || []).filter(x => x !== c.id);
        if (u.clanReqs.length >= MAX_PENDING) { bad(res, L("Tu as déjà {0} demandes en attente.", [MAX_PENDING])); return true; }
        c.requests = (c.requests || []).filter(r => r.id !== u.id).concat({ id: u.id, at: now() });
        u.clanReqs.push(c.id);
        await storage.setConfig(clanKey(c.id), c); await storage.updateUser(u);
        await notifyAdminJoin(c, u, true);
        sendJson(res, 200, { ok: true, pending: true });
      }
      return true;
    }
    // Messages du parti : activer / désactiver les notifications (pour le parti actuel)
    if (url === '/api/clan/notif') {
      u.notifPref = !!b.on;
      delete u.clanNotif;
      await storage.updateUser(u);
      await syncDebSub(u, myClan);
      sendJson(res, 200, { ok: true, notif: notifState(u, myClan) });
      return true;
    }
    if (url === '/api/clan/cancel') {
      const c = await getClan(b.id);
      if (c) { c.requests = (c.requests || []).filter(r => r.id !== u.id); await storage.setConfig(clanKey(c.id), c); }
      u.clanReqs = (u.clanReqs || []).filter(x => x !== b.id); await storage.updateUser(u);
      sendJson(res, 200, { ok: true }); return true;
    }
    if (url === '/api/clan/leave') {
      if (!myClan) { bad(res, L('Tu n\'es dans aucun parti.')); return true; }
      await removeMember(myClan, u.id);
      u.clanId = null; u.clanLeftAt = now(); await storage.updateUser(u);
      sendJson(res, 200, { ok: true }); return true;
    }
    if (url === '/api/clan/report') {
      if (!myClan) { bad(res, L('Tu n\'es dans aucun parti.'), 403); return true; }
      const msg = (await storage.listAll('clanchat:' + myClan.id)).find(m => m.id === b.mid);
      if (msg) await storage.listPush('clanreports', { at: now(), clanId: myClan.id, clan: myClan.name, by: u.id, byName: u.ccPseudo || '', msg }, 300);
      sendJson(res, 200, { ok: true }); return true;
    }
    if (url === '/api/clan/chat') {
      if (!myClan) { bad(res, L('Tu n\'es dans aucun parti.'), 403); return true; }
      if (!rateLimit(req, 'clan-chat', 15, 60_000)) { bad(res, L('Doucement, attends un peu avant d\'écrire.'), 429); return true; }
      const text = String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 300);
      if (!text) { bad(res, L('Message vide.')); return true; }
      if (hasLink(text)) { bad(res, LINK_ERROR); return true; }
      if (CHAT_BLOCK.test(normName(text))) { bad(res, L('Message refusé : reste courtois.')); return true; }
      const [mod] = await moderateTexts([text]);
      if (mod) { bad(res, L('Message refusé par la modération.')); return true; }
      const m = { id: crypto.randomBytes(6).toString('hex'), uid: u.id, n: u.ccPseudo || 'Joueur', t: text, ts: now() };
      await storage.listPush('clanchat:' + myClan.id, m, 100);
      await runInBackground(notifyChat(myClan, u, m));   // les push finissent même après la réponse
      sendJson(res, 200, { ok: true, message: m }); return true;
    }

    /* --- réservé à l'admin du parti --- */
    if (!myClan || !isAdmin) { bad(res, L('Réservé à l\'admin {{du:clan}}.'), 403); return true; }
    if (url === '/api/clan/update') {
      if (typeof b.name === 'string' && cleanName(b.name) !== myClan.name) {
        const name = cleanName(b.name);
        const pb = await nameProblem(name, myClan.certified); if (pb) { bad(res, pb); return true; }
        if (!(await claimName(name, myClan.id))) { bad(res, L('Ce nom {{de:clan}} est déjà pris.'), 409); return true; }
        if (nameKey(name) !== nameKey(myClan.name)) await storage.hashDel('clannames', nameKey(myClan.name));
        myClan.name = name;
      }
      if (b.photo === null) myClan.photo = null;
      else if (typeof b.photo === 'string' && b.photo !== myClan.photo) { const pp = await photoProblem(b.photo); if (pp) { bad(res, pp); return true; } myClan.photo = b.photo; }
      if (typeof b.open === 'boolean') myClan.open = b.open;
      await saveClan(myClan, await capOf(myClan, u));
      sendJson(res, 200, { ok: true, clan: await fullClan(myClan, u) }); return true;
    }
    if (url === '/api/clan/request') {
      const t = await storage.getUserById(b.uid);
      myClan.requests = (myClan.requests || []).filter(r => r.id !== b.uid);
      if (t) t.clanReqs = (t.clanReqs || []).filter(x => x !== myClan.id);
      if (b.accept && t) {
        if (t.clanId) { await storage.setConfig(clanKey(myClan.id), myClan); await storage.updateUser(t); bad(res, L('Ce joueur a déjà rejoint un autre parti.')); return true; }
        const cap = await capOf(myClan, u);
        if (full(myClan, cap)) { bad(res, L('{{Ton:clan}} est complet.')); return true; }
        await addMember(myClan, t);
        t.personalAnnouncement = { id: now(), title: L("🏛️ Bienvenue {{au:clan}} !"), message: L("Ta demande pour rejoindre « {0} » a été acceptée. Retrouve {{ton:clan}} dans Multijoueur → {{Clans}}.", [myClan.name]), createdAt: now() };
      }
      if (t) await storage.updateUser(t);
      await saveClan(myClan, await capOf(myClan, u));
      sendJson(res, 200, { ok: true, clan: await fullClan(myClan, u) }); return true;
    }
    if (url === '/api/clan/kick') {
      if (b.uid === u.id) { bad(res, L('Utilise « Quitter {{le:clan}} ».')); return true; }
      const t = await storage.getUserById(b.uid);
      if (!myClan.members.some(m => m.id === b.uid)) { bad(res, L('Ce joueur n\'est pas dans {{ton:clan}}.')); return true; }
      await removeMember(myClan, b.uid);
      if (t && t.clanId === myClan.id) { t.clanId = null; await storage.updateUser(t); }   // exclu : pas de délai d'attente
      sendJson(res, 200, { ok: true, clan: await fullClan(myClan, u) }); return true;
    }
    if (url === '/api/clan/promote') {
      if (!myClan.members.some(m => m.id === b.uid)) { bad(res, L('Ce joueur n\'est pas dans {{ton:clan}}.')); return true; }
      const t = await storage.getUserById(b.uid);
      if (!myClan.certified && !(t && userLevel(t) >= 2)) { bad(res, L('Seul un membre Premium ou Premium+ peut devenir admin.')); return true; }
      myClan.adminId = b.uid;
      await saveClan(myClan, await capOf(myClan));
      await syncDebSub(u, myClan); if (t) await syncDebSub(t, myClan);   // l'ancien et le nouveau chef
      sendJson(res, 200, { ok: true, clan: await fullClan(myClan, u) }); return true;
    }
    if (url === '/api/clan/chat/delete') {
      const all = await storage.listAll('clanchat:' + myClan.id);
      await storage.listSet('clanchat:' + myClan.id, all.filter(m => m.id !== b.mid));
      sendJson(res, 200, { ok: true }); return true;
    }
    return false;
  }

  /* ---------- panneau stats (admin du jeu) ---------- */
  async function adminList() {
    const idx = (await storage.getConfig('clans:index')) || {};
    const scores = await weekScores(weekKey());
    const list = Object.entries(idx).map(([id, e]) => ({ id, name: e.name, count: e.n, cap: e.cap, open: e.open, certified: e.cert, week: Number(scores[id]) || 0, at: e.at }))
      .sort((a, b) => (b.certified ? 1 : 0) - (a.certified ? 1 : 0) || b.week - a.week || b.count - a.count);
    const recs = await storage.getConfigs(list.map(e => clanKey(e.id)));
    const clans = list.map((e, i) => ({ ...e, photo: (recs[i] && recs[i].photo) || null, adminId: recs[i] && recs[i].adminId }));
    const reports = (await storage.listAll('clanreports')).slice(-100).reverse();
    const photoRejects = (await storage.listAll('photoreject')).slice(-50).reverse();   // photos de candidats perso refusées
    return { clans, reports, photoRejects };
  }
  async function adminAction(action, b) {
    const c = await getClan(b.id); if (!c) throw new Error('{{Clan}} introuvable.');
    // Fiche détaillée : membres (pseudo, e-mail, offre) + 100 derniers messages du chat
    if (action === 'clanDetail') {
      const users = await storage.getUsersByIds(c.members.map(m => m.id));
      const byId = {}; users.forEach(x => { if (x) byId[x.id] = x; });
      return { id: c.id, name: c.name, photo: c.photo || null, certified: !!c.certified, adminId: c.adminId,
        members: c.members.map(m => { const x = byId[m.id] || {}; return { id: m.id, name: x.ccPseudo || '?', email: x.email || '', level: userLevel(x), admin: m.id === c.adminId, joinedAt: m.at }; }),
        requests: (c.requests || []).length, chat: (await storage.listAll('clanchat:' + c.id)).slice().reverse() };
    }
    if (action === 'clanDelMsg') {
      const all = await storage.listAll('clanchat:' + c.id);
      await storage.listSet('clanchat:' + c.id, all.filter(m => m.id !== b.mid));
      return { ok: true };
    }
    if (action === 'clanKick') {   // exclusion par la modération (l'admin du parti peut être exclu aussi)
      const t = await storage.getUserById(b.uid);
      const left = await removeMember(c, b.uid);
      if (t && t.clanId === c.id) { t.clanId = null; t.personalAnnouncement = { id: now(), title: L("🏛️ Exclu d'{{un:clan}}"), message: L("La modération t'a retiré {{du:clan}} « {0} ».", [c.name]), createdAt: now() }; await storage.updateUser(t); }
      return { ok: true, dissolved: !left };
    }
    if (action === 'clanClearChat') { await storage.delKey('clanchat:' + c.id); return { ok: true }; }
    if (action === 'certifyClan') { c.certified = !!b.on; await saveClan(c, await capOf(c)); return { ok: true }; }
    if (action === 'clanRemovePhoto') { c.photo = null; await saveClan(c); return { ok: true }; }
    if (action === 'clanRename') {   // ex. donner le nom du vrai parti à un parti certifié
      const name = cleanName(b.name);
      const pb = await nameProblem(name, true); if (pb && !/vrai parti/.test(pb)) throw new Error(pb);
      if (!(await claimName(name, c.id))) throw new Error('Ce nom {{de:clan}} est déjà pris.');
      if (nameKey(name) !== nameKey(c.name)) await storage.hashDel('clannames', nameKey(c.name));
      c.name = name; await saveClan(c); return { ok: true };
    }
    if (action === 'deleteClan') {
      const users = await storage.getUsersByIds(c.members.map(m => m.id));
      for (const x of users) if (x && x.clanId === c.id) { x.clanId = null; await storage.updateUser(x); }
      await deleteClan(c); return { ok: true };
    }
    throw new Error('Action inconnue.');
  }

  return { handle, trophyGain, payoutIfDue, adminList, adminAction, notifyDebate };
};
