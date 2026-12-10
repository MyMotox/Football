/* ===========================================================
   BIG HEAD FOOTBALL — DÉFIS DE LANCER ASYNCHRONES (serveur, /api/theme/duel/*)
   (la carte des 50 États est dans map.js, branchée en bas de ce fichier)
   Monté par lib/handler.js (voir THEME.md « Code du jeu »). Jamais publié.

   Déroulé : A lance un défi (graine tirée par le serveur), joue ses 5 lancers, envoie ses gestes.
   Le défi apparaît dans le lobby. B l'accepte (une seule tentative), joue la MÊME graine en
   voyant les lancers de A, envoie ses gestes → le serveur recalcule les deux scores
   (theme/duel-core.js) et attribue les trophées au gagnant.
   Défis maison : 3 par jour (stars du jeu jouées par l'ordinateur), un essai chacun.

   Stockage : duel:<id> (fiche), duels:open (index du lobby), liste duels:u:<uid> (mes défis),
   duelDraft:<id> (défi en cours de création, valable 1 h), hash duellock (qui joue quel défi),
   hash duelhouse:<date> (défis maison déjà joués).
   =========================================================== */
const crypto = require('crypto');
const DC = require('../duel-core.js');

const WIN_TROPHIES = 100;        // défi entre joueurs (comme les débats du moteur)
const HOUSE_TROPHIES = 25;       // défi maison gagné
const HOUSE_PER_DAY = 3;
const MAX_OPEN_PER_USER = 5;
const LOCK_MS = 10 * 60_000;     // temps pour jouer un défi accepté
const LOBBY_MAX = 30;

module.exports = function createDuels(d) {
  const { storage, sendJson, readBody, rateLimit, getSessionUser, questBump, pushTo, trophyGain, stripLinks, TH } = d;
  const ROSTER = TH.ROSTER || {};
  const now = () => Date.now();
  const day = () => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: (TH.THEME.game && TH.THEME.game.timezone) || 'UTC' }).format(new Date()); } catch (_) { return new Date().toISOString().slice(0, 10); } };
  const bad = (res, msg, code) => sendJson(res, code || 400, { error: msg });
  async function body(req) { try { return JSON.parse(await readBody(req, 20_000) || '{}'); } catch (_) { return null; } }

  // Identité affichée : une star du jeu (nom, portrait, couleur officiels) ou une star perso (nom nettoyé).
  function who(u, w) {
    w = w && typeof w === 'object' ? w : {};
    const pseudo = String(u.ccPseudo || '').slice(0, 24);
    const r = ROSTER[String(w.id || '')];
    if (r) return { uid: u.id, id: String(w.id), name: r.name, img: r.img || null, color: r.color || null, pseudo };
    let name = String(w.name || '').replace(/[<>]/g, '').trim();
    if (stripLinks) name = stripLinks(name);
    name = name.slice(0, 30) || 'Rookie';
    const color = /^#[0-9a-f]{6}$/i.test(String(w.color || '')) ? String(w.color) : null;
    return { uid: u.id, id: 'custom', name, img: null, color, pseudo };
  }
  const pub = (p) => p ? { name: p.name, img: p.img, color: p.color, pseudo: p.pseudo || '' } : null;

  // ---------- défis maison (stars du jeu, joués par l'ordinateur) ----------
  function houseDuels(date) {
    const ids = Object.keys(ROSTER).filter(id => !ROSTER[id].exclusive);
    const out = [];
    for (let n = 0; n < HOUSE_PER_DAY; n++) {
      const seed = 'house|' + date + '|' + n, r = DC.rng(seed);
      const id = ids[Math.floor(r() * ids.length)] || 'rookie';
      const star = ROSTER[id] || { name: 'Rookie' };
      out.push({ id: 'h-' + date + '-' + n, seed, house: true, reward: HOUSE_TROPHIES, at: 0,
        p1: { uid: null, id, name: star.name, img: star.img || null, color: star.color || null, pseudo: '', inputs: DC.bot(seed, 0.42 + n * 0.12, id) } });
    }
    return out;
  }
  async function getDuel(id) {
    if (/^h-\d{4}-\d{2}-\d{2}-\d$/.test(id)) { const date = id.slice(2, 12); return houseDuels(date).find(x => x.id === id) || null; }
    return /^[a-f0-9]{16}$/.test(id) ? storage.getConfig('duel:' + id) : null;
  }

  // ---------- verrou « en train de jouer ce défi » ----------
  async function takeLock(id, uid) {
    const v = { uid, at: now() };
    if (await storage.hashSetIfAbsent('duellock', id, v)) return true;
    const cur = await lockOf(id);
    if (cur && cur.uid !== uid && now() - cur.at < LOCK_MS) return false;
    await storage.hashSet('duellock', id, v); return true;
  }
  async function lockOf(id) { try { const v = await storage.hashGet('duellock', id); return v && typeof v === 'object' ? v : null; } catch (_) { return null; } }

  async function handle(req, res, url) {
    if (!url.startsWith('/api/theme/duel/')) return false;
    const u = await getSessionUser(req);
    if (!u) { sendJson(res, 401, { error: 'Sign in to play duels.' }); return true; }
    if (!rateLimit(req, 'duel', 60, 60_000)) { bad(res, 'Too many requests.', 429); return true; }
    const path = url.split('?')[0];

    // Lobby : défis ouverts (des autres) + défis maison du jour + mes défis
    if (path === '/api/theme/duel/lobby' && req.method === 'GET') {
      const idx = (await storage.getConfig('duels:open')) || {};
      const locks = {};
      const open = [];
      for (const e of Object.values(idx).sort((a, b) => b.at - a.at)) {
        if (e.p1 && e.p1.uid === u.id) continue;
        if (open.length >= LOBBY_MAX) break;
        const lk = locks[e.id] = await lockOf(e.id);
        if (lk && lk.uid !== u.id && now() - lk.at < LOCK_MS) continue;   // quelqu'un le joue
        if ((e.tried || []).includes(u.id)) continue;
        open.push({ id: e.id, at: e.at, p1: pub(e.p1), reward: WIN_TROPHIES });
      }
      const date = day(), played = (await storage.getConfig('duelhouse:' + date)) || {};
      const house = houseDuels(date).map(h => ({ id: h.id, house: true, reward: h.reward, p1: pub(h.p1), done: played[u.id + '|' + h.id] || null }));
      const ids = (await storage.listAll('duels:u:' + u.id)) || [];
      const mine = [];
      for (const id of ids.slice(-20).reverse()) {
        const x = await storage.getConfig('duel:' + id); if (!x) continue;
        const role = x.p1 && x.p1.uid === u.id ? 'p1' : 'p2', me = x[role], op = x[role === 'p1' ? 'p2' : 'p1'];
        mine.push({ id, at: x.at, status: x.status, role, rival: pub(op), my: me ? me.score : null, opp: op ? op.score : null,
          result: x.status === 'done' ? (x.winner === 'tie' ? 'tie' : (x.winner === role ? 'win' : 'lose')) : null });
      }
      sendJson(res, 200, { open, house, mine, trophies: u.trophies || 0 });
      return true;
    }

    // Lancer un défi : graine tirée ici, le défi n'existe qu'une fois les gestes envoyés
    if (path === '/api/theme/duel/new' && req.method === 'POST') {
      const b = await body(req); if (!b) { bad(res, 'Bad request.'); return true; }
      const idx = (await storage.getConfig('duels:open')) || {};
      if (Object.values(idx).filter(e => e.p1 && e.p1.uid === u.id).length >= MAX_OPEN_PER_USER) { bad(res, 'You already have ' + MAX_OPEN_PER_USER + ' open challenges. Wait for someone to take one!'); return true; }
      const id = crypto.randomBytes(8).toString('hex'), seed = crypto.randomBytes(12).toString('hex');
      await storage.setConfig('duelDraft:' + id, { id, seed, p1: who(u, b.who), at: now() });
      sendJson(res, 200, { id, seed });
      return true;
    }

    // Accepter un défi (joueur ou maison) : une seule tentative
    if (path === '/api/theme/duel/accept' && req.method === 'POST') {
      const b = await body(req); const id = String(b && b.id || '');
      const x = await getDuel(id);
      if (!x || (x.status && x.status !== 'open')) { bad(res, 'This challenge is no longer available.', 404); return true; }
      if (x.p1 && x.p1.uid === u.id) { bad(res, 'You cannot take your own challenge.'); return true; }
      if (x.house) {
        const date = id.slice(2, 12), played = (await storage.getConfig('duelhouse:' + date)) || {};
        if (played[u.id + '|' + id]) { bad(res, 'You already played this one today.'); return true; }
        played[u.id + '|' + id] = { at: now(), result: 'playing' };
        await storage.setConfig('duelhouse:' + date, played);
      } else {
        if ((x.tried || []).includes(u.id)) { bad(res, 'You already tried this challenge.'); return true; }
        if (!(await takeLock(id, u.id))) { bad(res, 'Someone is already playing this challenge.', 409); return true; }
        x.tried = (x.tried || []).concat(u.id).slice(-50);
        await storage.setConfig('duel:' + id, x);
        const idx = (await storage.getConfig('duels:open')) || {};
        if (idx[id]) { idx[id].tried = x.tried; await storage.setConfig('duels:open', idx); }
      }
      sendJson(res, 200, { id, seed: x.seed, house: !!x.house, reward: x.house ? x.reward : WIN_TROPHIES, rival: pub(x.p1), rivalInputs: x.p1.inputs });
      return true;
    }

    // Envoyer ses 5 gestes (créateur ou adversaire)
    if (path === '/api/theme/duel/submit' && req.method === 'POST') {
      const b = await body(req); const id = String(b && b.id || '');
      if (!b || !DC.validInputs(b.inputs)) { bad(res, 'Invalid throws.'); return true; }
      const inputs = DC.clean(b.inputs);
      // 1) créateur : le défi passe dans le lobby
      const draft = /^[a-f0-9]{16}$/.test(id) ? await storage.getConfig('duelDraft:' + id) : null;
      if (draft && now() - draft.at < 3600_000) {
        if (draft.p1.uid !== u.id) { bad(res, 'Not your challenge.', 403); return true; }
        const sc = DC.score(draft.seed, inputs).total;
        const x = { id, seed: draft.seed, at: now(), status: 'open', p1: Object.assign({}, draft.p1, { inputs, score: sc }), p2: null, tried: [] };
        await storage.setConfig('duel:' + id, x);
        await storage.delKey('duelDraft:' + id);
        const idx = (await storage.getConfig('duels:open')) || {};
        idx[id] = { id, at: x.at, p1: x.p1 && { uid: x.p1.uid, name: x.p1.name, img: x.p1.img, color: x.p1.color, pseudo: x.p1.pseudo }, tried: [] };
        await storage.setConfig('duels:open', idx);
        await storage.listPush('duels:u:' + u.id, id, 30);
        sendJson(res, 200, { ok: true, score: sc });
        return true;
      }
      const x = await getDuel(id);
      if (!x) { bad(res, 'Challenge not found.', 404); return true; }
      // 2) défi maison
      if (x.house) {
        const date = id.slice(2, 12), played = (await storage.getConfig('duelhouse:' + date)) || {};
        const k = u.id + '|' + id;
        if (!played[k] || played[k].result !== 'playing') { bad(res, 'Take the challenge first.'); return true; }
        const my = DC.score(x.seed, inputs).total, opp = DC.score(x.seed, x.p1.inputs).total;
        const result = my > opp ? 'win' : (my === opp ? 'tie' : 'lose');
        const gain = result === 'win' ? x.reward : 0;
        played[k] = { at: now(), result, my, opp };
        await storage.setConfig('duelhouse:' + date, played);
        if (gain) { u.trophies = (u.trophies || 0) + gain; await trophyGain(u, gain); }
        questBump(u, 'debate', 1); if (result === 'win') questBump(u, 'debateWin', 1);
        await storage.updateUser(u);
        sendJson(res, 200, { score: my, rivalScore: opp, result, gain, trophies: u.trophies || 0 });
        return true;
      }
      // 3) adversaire d'un défi de joueur
      if (x.status !== 'open') { bad(res, 'This challenge is over.'); return true; }
      const lk = await lockOf(id);
      if (!lk || lk.uid !== u.id) { bad(res, 'Take the challenge first.'); return true; }
      const my = DC.score(x.seed, inputs).total, opp = DC.score(x.seed, x.p1.inputs).total;
      x.p1.score = opp;
      x.p2 = Object.assign(who(u, b.who), { inputs, score: my });
      x.status = 'done'; x.doneAt = now();
      x.winner = my > opp ? 'p2' : (my === opp ? 'tie' : 'p1');
      await storage.setConfig('duel:' + id, x);
      await storage.hashDel('duellock', id);
      const idx = (await storage.getConfig('duels:open')) || {};
      if (idx[id]) { delete idx[id]; await storage.setConfig('duels:open', idx); }
      await storage.listPush('duels:u:' + u.id, id, 30);
      // trophées + objectifs
      const p1u = await storage.getUserById(x.p1.uid);
      const winU = x.winner === 'p2' ? u : (x.winner === 'p1' ? p1u : null);
      if (winU) { winU.trophies = (winU.trophies || 0) + WIN_TROPHIES; await trophyGain(winU, WIN_TROPHIES); questBump(winU, 'debateWin', 1); }
      questBump(u, 'debate', 1);
      if (p1u) { questBump(p1u, 'debate', 1); await storage.updateUser(p1u); }
      await storage.updateUser(u);
      // le créateur est prévenu
      if (p1u && pushTo) {
        const res1 = x.winner === 'p1' ? 'You won' : (x.winner === 'tie' ? 'It’s a tie' : 'You lost');
        pushTo(p1u, { kind: 'debate', title: '🏈 ' + res1 + '!', body: x.p2.name + ' took your challenge: ' + my + ' vs your ' + opp + '.' }).catch(() => {});
      }
      const result = x.winner === 'p2' ? 'win' : (x.winner === 'tie' ? 'tie' : 'lose');
      sendJson(res, 200, { score: my, rivalScore: opp, result, gain: result === 'win' ? WIN_TROPHIES : 0, trophies: u.trophies || 0 });
      return true;
    }

    bad(res, 'Not found.', 404);
    return true;
  }

  return { handle };
};

// Routes du jeu : défis de lancer (ci-dessus) + carte des 50 États (map.js)
const createDuels = module.exports;
module.exports = function createThemeServer(deps) {
  const parts = [createDuels(deps), require('./map.js')(deps)];
  return {
    async handle(req, res, url) {
      for (const p of parts) if (await p.handle(req, res, url)) return true;
      return false;
    },
  };
};
