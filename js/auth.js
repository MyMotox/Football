/* ===========================================================
   AUTH, client navigateur
   token stocké dans localStorage (GAME_TOKEN)
   =========================================================== */

window.Auth = (() => {
  const TOKEN_KEY = 'GAME_TOKEN';
  const REF_KEY   = 'GAME_REF';   // code de parrainage capté depuis ?ref=

  const getToken = () => localStorage.getItem(TOKEN_KEY) || null;
  const setToken = (t) => localStorage.setItem(TOKEN_KEY, t);
  const clearToken = () => localStorage.removeItem(TOKEN_KEY);

  // Capte un éventuel ?ref=CODE dans l'URL au chargement et le mémorise jusqu'à
  // l'inscription (il survit à la navigation / au retour depuis l'App Store web).
  function captureRefCode() {
    try {
      const p = new URLSearchParams(window.location.search);
      const c = (p.get('ref') || '').trim().toLowerCase();
      if (c && /^[a-z0-9]{4,32}$/.test(c)) localStorage.setItem(REF_KEY, c);
    } catch (e) {}
  }
  function getRefCode() { try { return localStorage.getItem(REF_KEY) || null; } catch (e) { return null; } }
  function clearRefCode() { try { localStorage.removeItem(REF_KEY); } catch (e) {} }
  captureRefCode();

  // TikTok Ads : identifiant du clic sur une pub (?ttclid=…), gardé 7 jours jusqu'au départ vers le store.
  const TTCLID_KEY = 'GAME_TTCLID';
  (function captureTtclid() {
    try {
      const c = new URLSearchParams(location.search).get('ttclid');
      if (c && /^[A-Za-z0-9._~-]{8,300}$/.test(c)) localStorage.setItem(TTCLID_KEY, JSON.stringify({ c, at: Date.now() }));
    } catch (e) {}
  })();
  function adInfo() {
    let ttclid = null;
    try { const x = JSON.parse(localStorage.getItem(TTCLID_KEY) || 'null'); if (x && Date.now() - x.at < 7 * 86400000) ttclid = x.c; } catch (e) {}
    return { ttclid, url: location.origin + location.pathname };
  }

  function authHeaders() {
    const t = getToken();
    return t ? { 'Authorization': `Bearer ${t}` } : {};
  }

  function appHeaders() {
    const cap = window.Capacitor;
    if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
      const platform = typeof cap.getPlatform === 'function' ? cap.getPlatform() : 'native';
      return { 'X-App-Platform': platform };
    }
    return {};
  }

  async function jsonRequest(method, path, body) {
    const res = await fetch(path, {
      method,
      cache: 'no-store',   // jamais servir une réponse API depuis le cache navigateur
      headers: { 'Content-Type': 'application/json', ...authHeaders(), ...appHeaders() },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch (e) {}
    if (!res.ok) {
      const msg = (data && data.error) || `HTTP ${res.status}`;
      const err = new Error(msg);
      err.status = res.status;                       // 401 = session invalide (≠ souci réseau)
      if (data && data.code) err.code = data.code;   // ex. 'premium_bot' → paywall ciblé
      err.data = data;
      throw err;
    }
    if (data === null) throw new Error(L("Réponse vide du serveur ({0}).", [res.status]));
    return data;
  }

  async function getAntiBotToken() {
    try {
      const r = await jsonRequest('GET', '/api/anti-bot-token');
      return r.token || null;
    } catch (e) { return null; }
  }
  async function signup(email, password, opts = {}) {
    const data = await jsonRequest('POST', '/api/signup', {
      email,
      password,
      abToken: opts.abToken || null,
      hp:      opts.hp      || '',
      ref:     getRefCode(),
    });
    if (data.token) { setToken(data.token); clearRefCode(); }   // parrainage consommé
    return data.user;
  }
  async function login(email, password) {
    const data = await jsonRequest('POST', '/api/login', { email, password });
    if (data.token) setToken(data.token);
    return data.user;
  }
  async function logout() {
    try { await jsonRequest('POST', '/api/logout'); } catch (e) {}
    clearToken();
  }
  // Vérifie la session. On NE déconnecte QUE si le serveur dit « session invalide » (401).
  // Réseau pas prêt (réveil de l'app, retour d'achat Google Play…), lenteur, erreur
  // serveur → on réessaie, et on GARDE le jeton (avant : déconnexion à la moindre erreur).
  async function me() {
    if (!getToken()) return null;
    const delays = [0, 1200, 3000];
    for (let i = 0; i < delays.length; i++) {
      if (delays[i]) await new Promise(r => setTimeout(r, delays[i]));
      try {
        const data = await jsonRequest('GET', '/api/me');
        return data.user;
      } catch (e) {
        if (e && (e.status === 401 || e.status === 403)) { clearToken(); return null; }
      }
    }
    return null;   // toujours injoignable : jeton conservé, nouvel essai au prochain retour dans l'app
  }

  async function savePrefs(p) { try { return await jsonRequest('POST', '/api/prefs', p || {}); } catch (e) { return null; } }
  // Candidat perso : nom + parti passés à la modération avant l'enregistrement
  async function checkCandidate(name, party) { return jsonRequest('POST', '/api/candidate/check', { name, party }); }
  async function markOnboarded() { try { await jsonRequest('POST', '/api/onboarded'); } catch (e) {} }
  async function donationStats() { return jsonRequest('GET', '/api/donation'); }
  async function getMap()         { return jsonRequest('GET', '/api/map'); }
  async function setHomeDep(dep)  { return jsonRequest('POST', '/api/map/home', { dep: dep || null }); }
  async function pushRegister(token, platform, prov) { try { return await jsonRequest('POST', '/api/push/register', { token, platform, prov: !!prov }); } catch (e) { return null; } }
  async function vote(dep, candidate, count) { return jsonRequest('POST', '/api/vote', { dep, candidate, count }); }
  async function rewardBallots() { return jsonRequest('POST', '/api/ballots/reward'); }
  async function dailyClaim() { return jsonRequest('POST', '/api/daily/claim'); }
  async function questsClaim(id) { return jsonRequest('POST', '/api/quests/claim', { id }); }
  async function arcadeReward() { return jsonRequest('POST', '/api/arcade/reward'); }
  async function mandateState(candidate) { return jsonRequest('POST', '/api/mandate/state', { candidate }); }
  async function mandateCase(caseIndex, candidate) { return jsonRequest('POST', '/api/mandate/case', { caseIndex, candidate }); }
  // Contenu du jour (le même pour tous) des mini-jeux du mandat écrits par l'IA : 'fuite' | 'agenda'
  async function mandateGame(kind) { return jsonRequest('POST', '/api/mandate/game', { kind }); }
  async function mandateDecide(caseIndex, i, c, date) { return jsonRequest('POST', '/api/mandate/decide', { caseIndex, i, c, date }); }
  // Fin d'une case mini-jeu / scénario de la frise de l'Élysée.
  // Appel vidéo avec un candidat (quota + jeton éphémère OpenAI Realtime)
  // Identifiant de l'appareil (partagé par tous les comptes du téléphone / navigateur) :
  // le délai entre deux appels est commun à tous les comptes de l'appareil.
  const DEVICE_KEY = 'GAME_DEVICE_ID';
  function deviceId() {
    try {
      let id = localStorage.getItem(DEVICE_KEY);
      if (!id || !/^[A-Za-z0-9-]{16,64}$/.test(id)) {
        id = (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2));
        localStorage.setItem(DEVICE_KEY, id);
      }
      return id;
    } catch (e) { return ''; }
  }
  async function callStatus() { return jsonRequest('POST', '/api/call/status', { device: deviceId() }); }
  // Appel sans filtre : réplique (Mistral) + voix (mp3 en base64)
  async function callLine(history, first) { return jsonRequest('POST', '/api/call/line', { history, first: !!first }); }
  async function callJudge(candidateId, log) { return jsonRequest('POST', '/api/call/judge', { candidateId, log }); }
  async function callStart(opts) { return jsonRequest('POST', '/api/call/start', { ...(opts || {}), device: deviceId() }); }
  // Fin d'appel : « keepalive » pour partir même si l'app passe en arrière-plan à ce moment-là
  async function callEnd() {
    const r = await fetch('/api/call/end', { method: 'POST', keepalive: true, cache: 'no-store',
      headers: { 'Content-Type': 'application/json', ...authHeaders(), ...appHeaders() }, body: JSON.stringify({ device: deviceId() }) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function mandatePlay(slot, pop, date) { return jsonRequest('POST', '/api/mandate/play', { slot, pop, date }); }
  async function mandateReset() { return jsonRequest('POST', '/api/mandate/reset'); }
  async function mandateClear() { return jsonRequest('POST', '/api/mandate/clear'); }
  async function notifBonus()     { return jsonRequest('POST', '/api/ballots/notif'); }
  async function instagramBonus() { return jsonRequest('POST', '/api/ballots/instagram'); }
  async function tiktokBonus()    { return jsonRequest('POST', '/api/ballots/tiktok'); }
  async function sendSuggestion(text) { return jsonRequest('POST', '/api/suggestion', { text }); }

  async function slotsInfo()   { return jsonRequest('GET', '/api/slots'); }
  async function slotSwitch(index) { return jsonRequest('POST', '/api/slots/switch', { index }); }
  async function slotCreate()  { return jsonRequest('POST', '/api/slots/create'); }
  async function loadSave()    { return (await jsonRequest('GET', '/api/save')).save; }
  async function pushSave(s)   { return jsonRequest('PUT', '/api/save', { save: s }); }
  async function deleteSave()  { return jsonRequest('DELETE', '/api/save'); }
  async function leaderboard(offset = 0, limit = 10, scope = 'all') {
    return jsonRequest('GET', `/api/leaderboard?offset=${offset}&limit=${limit}&scope=${scope}`);
  }
  async function myRank(scope = 'all') { return jsonRequest('GET', `/api/myrank?scope=${scope}`); }
  async function candidatePopularity() { return jsonRequest('GET', '/api/candidates/popularity'); }
  async function electorsTotal() { return jsonRequest('GET', '/api/electors-total'); }
  async function popularity() { return jsonRequest('GET', '/api/popularity'); }
  async function newsTopics() { return jsonRequest('GET', '/api/news-topics'); }
  async function ticker() { return jsonRequest('GET', '/api/ticker'); }
  async function resetPassword(email, code, password) { return jsonRequest('POST', '/api/password/reset', { email, code, password }); }
  async function paywallView(reason) { return jsonRequest('POST', '/api/paywall/view', { reason }); }
  async function announcementsList() { return jsonRequest('GET', '/api/announcements'); }
  async function ideasCount() { return jsonRequest('GET', '/api/ideas-count'); }
  // Marque le message perso comme VU côté serveur (seenAt) → visible au dashboard.
  async function markPersonalSeen() { try { return await jsonRequest('GET', '/api/my-announcement'); } catch (_) { return null; } }
  async function deleteAccount() {
    try { await jsonRequest('DELETE', '/api/account'); } finally { clearToken(); }
  }

  /* Stripe */
  async function checkoutInfo() {
    return jsonRequest('GET', '/api/checkout/info');
  }
  async function createCheckout(tier = 'premium') {
    return jsonRequest('POST', '/api/checkout/create', { tier });
  }
  async function createBallotCheckout(pack) {
    return jsonRequest('POST', '/api/checkout/create', { pack });
  }
  async function verifyCheckout(sessionId) {
    return jsonRequest('POST', '/api/checkout/verify', { sessionId });
  }

  async function appleLogin(payload) {
    const data = await jsonRequest('POST', '/api/login/apple', { ...payload, ref: getRefCode() });
    if (data.token) { setToken(data.token); clearRefCode(); }   // parrainage consommé (si nouveau compte)
    if (data.user && data.created) data.user.justCreated = true;   // compte créé à l'instant (suivi Singular)
    return data.user;
  }

  // Connexion Google (app Android) : ID client Web (public) puis échange du jeton d'identité
  async function googleConfig() { return jsonRequest('GET', '/api/login/google/config'); }
  async function googleLogin(idToken) {
    const data = await jsonRequest('POST', '/api/login/google', { idToken, ref: getRefCode() });
    if (data.token) { setToken(data.token); clearRefCode(); }
    if (data.user && data.created) data.user.justCreated = true;   // compte créé à l'instant (suivi Singular)
    return data.user;
  }

  async function referral() { return jsonRequest('GET', '/api/referral'); }

  /* Board « Si j'étais président… » */
  async function boardList(sort)    { return jsonRequest('GET',  '/api/board' + (sort === 'recent' || sort === 'mine' ? '?sort=' + sort : '')); }
  async function boardPost(text)    { return jsonRequest('POST', '/api/board', { text }); }
  async function boardVote(id, dir, n) { return jsonRequest('POST', '/api/board/vote', { id, dir, n: n || 1 }); }
  async function boardDelete(id)    { return jsonRequest('POST', '/api/board/delete', { id }); }

  /* Multijoueur */
  async function mpCreate(candidate)   { return jsonRequest('POST', '/api/mp/create', { candidate }); }
  // Réplique vocale (base64) et écoute d'un vocal du débat
  async function mpVoice(id, v)       { return jsonRequest('POST', '/api/mp/voice', { id, ...v }); }
  async function mpVoiceGet(id, i)    { return jsonRequest('GET', '/api/mp/voice?id=' + encodeURIComponent(id) + '&i=' + (Number(i) || 0)); }
  async function mpBot(candidate, bot, extra) {
    let unfiltered = false; try { unfiltered = localStorage.getItem('GAME_UNFILTERED') === '1'; } catch (_) {}
    // extra = { topic, side } : « Je suis pour/contre [sujet] » choisi par le joueur.
    return jsonRequest('POST', '/api/mp/bot', { candidate, bot, unfiltered, ...(extra || {}) });   // sans filtre → bot insultant
  }
  // Partis politiques (clans)
  async function clan(method, path, body) { return jsonRequest(method, '/api/clan/' + path, body); }
  // Routes propres au jeu (theme/server/index.js) : Auth.theme('POST', 'duel/new', {…})
  async function theme(method, path, body) { return jsonRequest(method, '/api/theme/' + path, body); }
  async function setPseudo(pseudo) { return jsonRequest('POST', '/api/chiffrage/pseudo', { pseudo }); }
  // TikTok Ads : le visiteur part du site vers l'App Store / Google Play (une fois par appareil).
  // sendBeacon : l'envoi survit au changement de page vers le store.
  function trackStoreRedirect() {
    try {
      if (localStorage.getItem('GAME_TT_STORE')) return;
      localStorage.setItem('GAME_TT_STORE', String(Date.now()));
      const data = JSON.stringify({ dev: deviceId(), ad: adInfo() });
      if (navigator.sendBeacon && navigator.sendBeacon('/api/track/store', new Blob([data], { type: 'application/json' }))) return;
      fetch('/api/track/store', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: data }).catch(() => {});
    } catch (e) {}
  }
  async function debateTopics() { return jsonRequest('GET', '/api/debate-topics'); }
  async function mpBotTurn(id)         { return jsonRequest('POST', '/api/mp/bot-turn', { id }); }
  async function mpLobby()             { return jsonRequest('GET',  '/api/mp/lobby'); }
  async function mpEvent()             { return jsonRequest('GET',  '/api/mp/event'); }
  async function mpJoin(id, candidate) { return jsonRequest('POST', '/api/mp/join', { id, candidate }); }
  async function mpOpinion(id, answer)  { return jsonRequest('POST', '/api/mp/opinion', { id, answer }); }
  async function mpOpinionSkip(id, idx) { return jsonRequest('POST', '/api/mp/opinion', { id, timeout: true, idx }); }
  async function mpOpinionPass(id, idx) { return jsonRequest('POST', '/api/mp/opinion', { id, skip: true, idx }); }
  async function mpMatch(id)           { return jsonRequest('GET',  '/api/mp/match?id=' + encodeURIComponent(id)); }
  async function mpAnswer(id, text)    { return jsonRequest('POST', '/api/mp/answer', { id, text }); }
  async function mpEnd(id)             { return jsonRequest('POST', '/api/mp/end', { id }); }
  async function mpCancel(id)          { return jsonRequest('POST', '/api/mp/cancel', { id }); }
  async function mpJudge(id)           { return jsonRequest('POST', '/api/mp/judge', { id }); }
  async function mpLeaderboard()       { return jsonRequest('GET',  '/api/mp/leaderboard'); }
  async function mpHistory()           { return jsonRequest('GET',  '/api/mp/history'); }
  // Calendrier de l'Avent
  async function mpLog(id)             { return jsonRequest('GET',  '/api/mp/log?id=' + encodeURIComponent(id)); }

  async function verifyIap(payload) {
    // Accepte soit { receipt, jws } (nouveau format SK1+SK2), soit une chaîne (legacy)
    const body = (payload && typeof payload === 'object' && !Array.isArray(payload))
      ? payload
      : { receipt: payload };
    return jsonRequest('POST', '/api/iap/verify', body);
  }

  return { setHomeDep, pushRegister, savePrefs, ticker, paywallView, resetPassword, signup, login, logout, me, markOnboarded, checkCandidate, donationStats, getMap, vote, rewardBallots, dailyClaim, questsClaim, arcadeReward, mandateState, mandateCase, mandateGame, mandateDecide, mandatePlay, callStatus, callStart, callEnd, callLine, callJudge, mandateReset, mandateClear, notifBonus, instagramBonus, tiktokBonus, referral, boardList, boardPost, boardVote, boardDelete, sendSuggestion, slotsInfo, slotSwitch, slotCreate, loadSave, pushSave, deleteSave, leaderboard, myRank, candidatePopularity, electorsTotal, popularity, newsTopics, announcementsList, ideasCount, markPersonalSeen, deleteAccount, getToken,
           checkoutInfo, createCheckout, createBallotCheckout, verifyCheckout, appleLogin, googleConfig, googleLogin, verifyIap,
           clan, theme, setPseudo, trackStoreRedirect, mpCreate, mpVoice, mpVoiceGet, mpBot, debateTopics, mpBotTurn, mpLobby, mpEvent, mpJoin, mpOpinion, mpOpinionSkip, mpOpinionPass, mpMatch, mpAnswer, mpEnd, mpCancel, mpJudge, mpLeaderboard, mpHistory, mpLog,
           getAntiBotToken };
})();
