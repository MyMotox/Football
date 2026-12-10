/* ===========================================================
   BIG HEAD FOOTBALL — CARTE DES 50 ÉTATS (serveur, /api/theme/map*)
   Monté par theme/server/index.js. Jamais publié.

   Chaque joueur choisit son équipe (une des 32 de content.js → teams) et dépense ses
   footballs (les « bulletins » du moteur) pour la soutenir dans un État. Un État prend la
   couleur de l'équipe la plus soutenue, tous joueurs confondus. Remise à zéro chaque
   lundi 00:00 (fuseau du jeu) : l'équipe qui tient le plus d'États est championne de la
   semaine, et ses fans qui l'ont soutenue reçoivent des footballs.

   Bonus ×2 par football : dans l'État de l'équipe (« home turf »), ou si l'équipe a moins
   de la moitié du soutien du leader de l'État (« underdog »). Recalculé football par
   football, comme la carte du moteur.

   Stockage : tmap:w<semaine> (soutien, via storage.mapVote/mapAll), hash tmapfans:w<semaine>
   (<uid>:<équipe> → footballs dépensés), tmapres:w<semaine> (résultat figé),
   hash tmapclaim:w<semaine> (récompense déjà versée). Compte : fbTeam, fbTeamWeek.
   =========================================================== */
const STATES = ['AL', 'AK', 'AZ', 'AR', 'CA', 'CO', 'CT', 'DE', 'FL', 'GA', 'HI', 'ID', 'IL', 'IN', 'IA', 'KS', 'KY', 'LA', 'ME', 'MD',
  'MA', 'MI', 'MN', 'MS', 'MO', 'MT', 'NE', 'NV', 'NH', 'NJ', 'NM', 'NY', 'NC', 'ND', 'OH', 'OK', 'OR', 'PA', 'RI', 'SC', 'SD', 'TN',
  'TX', 'UT', 'VT', 'VA', 'WA', 'WV', 'WI', 'WY'];
const STEP_MAX = 50;          // footballs par envoi (comme la mise max du moteur)
const CHAMP_REWARD = 30;      // footballs aux fans de l'équipe championne de la semaine
const BONUS = 2;

module.exports = function createMap(d) {
  const { storage, sendJson, readBody, rateLimit, getSessionUser, questBump, weekKey, weekEndsAt, TH } = d;
  const TEAMS = ((TH.CONTENT && TH.CONTENT.teams) || []).filter(t => t && t.id);
  const TEAM = Object.fromEntries(TEAMS.map(t => [t.id, t]));
  const STATE_SET = new Set(STATES);
  const mapKey = (w) => 'tmap:w' + w;
  const fansKey = (w) => 'tmapfans:w' + w;
  const bad = (res, msg, code) => sendJson(res, code || 400, { error: msg });
  async function body(req) { try { return JSON.parse(await readBody(req, 2_000) || '{}'); } catch (_) { return null; } }

  // Tally d'un État → seules les équipes connues
  const clean = (t) => { const o = {}; for (const id in (t || {})) if (TEAM[id] && Number(t[id]) > 0) o[id] = Number(t[id]); return o; };
  function leaderOf(t) {
    let best = null, bv = 0;
    for (const team of TEAMS) { const v = (t && t[team.id]) || 0; if (v > bv) { bv = v; best = team.id; } }   // égalité : ordre de content.js
    return best;
  }
  function bonusFor(state, team, t) {
    if (TEAM[team] && TEAM[team].state === state) return 'home';
    const L = leaderOf(t), lv = L ? t[L] : 0, mine = (t && t[team]) || 0;
    if (!L || mine * 2 < lv) return 'underdog';
    return null;
  }
  function summary(states) {
    const held = {}, support = {};
    for (const s of Object.keys(states || {})) {
      const t = states[s];
      for (const id in t) support[id] = (support[id] || 0) + t[id];
      const L = leaderOf(t); if (L) held[L] = (held[L] || 0) + 1;
    }
    const ranking = Object.keys(support).map(id => ({ id, states: held[id] || 0, support: support[id] }))
      .sort((a, b) => b.states - a.states || b.support - a.support);
    return { ranking, held };
  }
  async function readMap(w) {
    const all = await storage.mapAll(mapKey(w)), out = {};
    for (const s of Object.keys(all || {})) if (STATE_SET.has(s)) { const t = clean(all[s]); if (Object.keys(t).length) out[s] = t; }
    return out;
  }
  // Résultat d'une semaine terminée (figé une fois calculé)
  async function weekResult(w) {
    const key = 'tmapres:w' + w;
    try { const c = await storage.getConfig(key); if (c && c.week === w) return c; } catch (_) {}
    const sum = summary(await readMap(w));
    const res = { week: w, champion: sum.ranking[0] ? sum.ranking[0].id : null, top: sum.ranking.slice(0, 3) };
    if (res.champion) { try { await storage.setConfig(key, res); } catch (_) {} }
    return res;
  }
  // Fan de l'équipe championne la semaine dernière → récompense (une fois)
  async function claimChampion(u, last) {
    if (!last || !last.champion) return null;
    let spent = 0;
    try { spent = Number(await storage.hashGet(fansKey(last.week), u.id + ':' + last.champion)) || 0; } catch (_) {}
    if (spent <= 0) return null;
    if (!(await storage.hashSetIfAbsent('tmapclaim:w' + last.week, u.id, 1))) return null;
    const f = await storage.getUserById(u.id); if (!f) return null;
    f.ballots = (f.ballots || 0) + CHAMP_REWARD;
    await storage.updateUser(f);
    u.ballots = f.ballots;
    return { team: last.champion, n: CHAMP_REWARD };
  }
  const teamView = (u, w) => ({ team: TEAM[u.fbTeam] ? u.fbTeam : null, canSwitch: !u.fbTeam || u.fbTeamWeek !== w });

  async function handle(req, res, url) {
    if (url !== '/api/theme/map' && !url.startsWith('/api/theme/map/')) return false;
    const u = await getSessionUser(req);
    if (!u) { bad(res, 'Sign in first.', 401); return true; }
    const w = weekKey();

    if (url === '/api/theme/map' && req.method === 'GET') {
      const last = await weekResult(w - 1);
      let reward = null;
      try { reward = await claimChampion(u, last); } catch (_) {}
      sendJson(res, 200, {
        states: await readMap(w), ballots: u.ballots || 0, ...teamView(u, w),
        week: { n: w, endsAt: weekEndsAt() }, last: { champion: last.champion, top: last.top }, reward,
        bonus: BONUS, reward_n: CHAMP_REWARD,
      });
      return true;
    }

    if (url === '/api/theme/map/team' && req.method === 'POST') {
      if (!rateLimit(req, 'tmap-team', 10, 60_000)) { bad(res, 'Too many requests.', 429); return true; }
      const b = await body(req); const team = b && String(b.team || '');
      if (!TEAM[team]) { bad(res, 'Unknown team.'); return true; }
      const f = await storage.getUserById(u.id); if (!f) { bad(res, 'Sign in first.', 401); return true; }
      if (f.fbTeam !== team) {
        // 1er choix libre ; ensuite, un changement par semaine (le soutien déjà donné reste à l'ancienne équipe)
        if (f.fbTeam && TEAM[f.fbTeam] && f.fbTeamWeek === w) { bad(res, 'You already switched teams this week.', 409); return true; }
        if (f.fbTeam && TEAM[f.fbTeam]) f.fbTeamWeek = w;
        f.fbTeam = team;
        await storage.updateUser(f);
      }
      sendJson(res, 200, { ok: true, ...teamView(f, w) });
      return true;
    }

    if (url === '/api/theme/map/rally' && req.method === 'POST') {
      if (!rateLimit(req, 'tmap-rally', 120, 60_000)) { bad(res, 'Too many requests.', 429); return true; }
      const b = await body(req); if (!b) { bad(res, 'Bad request.'); return true; }
      const state = String(b.state || '').toUpperCase();
      if (!STATE_SET.has(state)) { bad(res, 'Unknown state.'); return true; }
      const f = await storage.getUserById(u.id); if (!f) { bad(res, 'Sign in first.', 401); return true; }
      const team = f.fbTeam;
      if (!TEAM[team]) { bad(res, 'Pick your team first.', 409); return true; }
      let count = Math.min(STEP_MAX, Math.floor(Number(b.count) || 0), f.ballots || 0);
      const K = mapKey(w);
      if (count < 1) { sendJson(res, 200, { ballots: f.ballots || 0, state, tally: clean((await storage.mapAll(K))[state]), spent: 0, added: 0 }); return true; }
      const sim = clean((await storage.mapAll(K))[state]);
      let added = 0;
      for (let k = 0; k < count; k++) { const inc = bonusFor(state, team, sim) ? BONUS : 1; sim[team] = (sim[team] || 0) + inc; added += inc; }
      f.ballots = (f.ballots || 0) - count;
      try { questBump(f, 'votes', count); } catch (_) {}   // objectif du jour « distribue des bulletins »
      await storage.updateUser(f);
      await storage.mapVote(state, team, added, K);
      try { await storage.hashIncr(fansKey(w), f.id + ':' + team, count); } catch (_) {}
      sendJson(res, 200, { ballots: f.ballots, state, tally: clean((await storage.mapAll(K))[state]), spent: count, added });
      return true;
    }

    bad(res, 'Not found.', 404);
    return true;
  }
  return { handle };
};
module.exports.STATES = STATES;
