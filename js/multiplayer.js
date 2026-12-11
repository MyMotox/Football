/* ===========================================================
   MULTIJOUEUR, débats en direct (lobby + match par polling KV)
   Ouvert à tous ; seuls les candidats perso apparaissent au
   classement 🏆. Le créateur paie 10 énergie au démarrage.
   Pas de réponse dans les 3 min = FORFAIT (vrai multi : l'autre gagne les trophées ;
   mode bot : partie annulée).
   Trophées : +100 en vrai multi (comptent pour le parti). Contre l'IA : entraînement, pas de trophées.
   Mode bot (premium) : débat d'entraînement contre une IA.
   =========================================================== */
window.MP = (() => {
  const $  = (id) => document.getElementById(id);
  const UI = () => window.GameUI || {};
  const showScreen = (n) => UI().showScreen && UI().showScreen(n);
  const toast = (m, ms) => UI().toast && UI().toast(m, ms);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const LOADING = L("<p class=\"mp-empty mp-loading\"><span class=\"spinner spinner-sm\"></span> Chargement…</p>");
  const MAX_TURNS = 10;
  const TURN_MS = 180000;     // 3 min par réponse
  const COUNTDOWN_MS = 5000;  // 5 s avant le débat
  const OPINION_MS = 10000;   // 10 s par question oui/non
  const POLL_MS = 1500;
  const VERDICT_DELAY_MS = 30000;  // fin normale (10 tours) : 30 s pour lire la dernière réplique avant le verdict
  const END_EARLY_DELAY_MS = 6000; // arrêt mutuel anticipé : court délai de lecture

  let cur = null;        // match courant
  let mySide = null;     // 'p1' | 'p2'
  let pollTimer = null;
  let tickTimer = null;  // 1 s : timer de tour + countdown
  let energyCharged = false;
  let judgeSent = false;
  let verdictAt = 0;     // horodatage de révélation du verdict (fenêtre de lecture)
  let cancelSent = false;
  let myTrophies = 0;
  let pendingTrophyCelebrate = false;   // animation 🏆 à déclencher au retour sur le hub
  let rec = null;            // message vocal en cours d'enregistrement
  let voiceSending = false;
  let vp = null;             // lecture d'un vocal en cours { key, i, audio, dur }
  let lastSig = '';      // signature d'état : ne re-render en entier que si ça change
  let doneHandled = false;
  let myOpAnsweredIdx = -1;   // index de la question oui/non déjà répondue par moi
  let opTimeoutSentIdx = -1;  // évite de spammer le "skip" au timeout
  let botThinking = false;    // évite de déclencher 2 fois la réplique du bot

  /* ---------- helpers candidat ---------- */
  function axisColor(a) {
    a = Math.max(-100, Math.min(100, Number(a) || 0));
    if (a <= -60) return '#e53935';
    if (a <= -20) return '#ec407a';
    if (a < 20)   return '#f5a623';
    if (a < 60)   return '#1e88e5';
    return '#3f51b5';
  }
  function myCandidate() {
    const c = (window.GameState && GameState.get && GameState.get().candidate) || {};
    const axis = Number(c.axisStart) || 0;
    // Perso : photo = data URL (c.photo). Classique : portrait candidats/<img>0.png.
    const photo = (typeof c.photo === 'string' && c.photo) ? c.photo
                : (c.img ? 'theme/assets/portraits/' + c.img + '0.png' : null);
    return { id: c.id, name: c.name || L("{{Mon:candidat}}"), party: c.party || '', axis, color: axisColor(axis), photo };
  }
  const isCustom = () => {
    const c = (window.GameState && GameState.get && GameState.get().candidate) || null;
    return !!(c && c.id === 'custom');
  };

  // Synchronise le total de trophées avec la VÉRITÉ SERVEUR (renvoyée par /api/mp/judge
  // et par le classement). Évite que la puce 🏆 dérive de la valeur réelle (ex. 100
  // affiché alors que le serveur/classement compte 150).
  function applyServerTrophies(n) {
    if (typeof n !== 'number' || !isFinite(n) || n < 0) return;
    myTrophies = n;
    const u = UI().getUser && UI().getUser();
    if (u) u.trophies = n;
    updateChips();
  }

  /* ---------- chips (trophées + énergie) ---------- */
  function updateChips() {
    const u = UI().getUser && UI().getUser();
    if (u && typeof u.trophies === 'number' && myTrophies < u.trophies) myTrophies = u.trophies;
    const t = $('mp-trophies'); if (t) t.textContent = myTrophies;
    const t2 = $('dbt-trophies'); if (t2) t2.textContent = myTrophies;
    const e = $('mp-energy');
    if (e) {
      const gs = window.GameState;
      e.textContent = (gs && gs.hasBasique && gs.hasBasique()) ? '∞'
        : ((gs && gs.getEnergy ? gs.getEnergy() : 0) + '/' + (gs && gs.getEnergyMax ? gs.getEnergyMax() : 30));
    }
  }

  /* ---------- HUB ---------- */
  let lobbyTimer = null;
  let lastLobbyJson = '';
  function startLobbyPoll() {
    stopLobbyPoll();
    lobbyTimer = setInterval(() => {
      if (document.querySelector('.screen.active')?.dataset.screen === 'multiplayer') refreshLobby(false);
      else stopLobbyPoll();
    }, 3000);
  }
  function stopLobbyPoll() { if (lobbyTimer) { clearInterval(lobbyTimer); lobbyTimer = null; } }

  let lastHub = 'debate';   // page d'origine (retour depuis classement / historique / fin de match)
  // Onglet Débats remplacé par le thème (GAME_DUEL.hub, voir THEME.md « Code du jeu »)
  const themeHub = () => !!(window.GAME_DUEL && typeof window.GAME_DUEL.hub === 'function');
  function open() {
    lastHub = 'multiplayer';
    stopMatch();
    const u = UI().getUser && UI().getUser();
    myTrophies = (u && u.trophies) || myTrophies || 0;
    showScreen('multiplayer');
    updateChips();
    const note = $('mp-hub-note');
    if (note) note.textContent = '';   // (plus de classement des débatteurs : seul le classement des partis compte)
    updateBotBadge();   // badge Premium caché tant que la partie offerte n'est pas utilisée
    refreshRdvBadge();  // pulse sur le bouton « Rendez-vous » si un débat est programmé
    // Retour au hub après une victoire → 🏆 volent vers la puce trophées.
    if (pendingTrophyCelebrate) {
      pendingTrophyCelebrate = false;
      window.GameHaptics?.heavy();
      setTimeout(() => { try { window.GameHaptics?.success(); } catch (_) {} }, 200);
      setTimeout(() => {
        const chip = $('mp-trophies') && $('mp-trophies').closest('.mp-chip');
        if (chip && UI().rewardBurst) { UI().rewardBurst(chip, '🏆', 14); UI().pulseChip && UI().pulseChip(chip); }
      }, 350);
    }
    lastLobbyJson = '';
    if (!themeHub()) {
      refreshLobby(true);
      startLobbyPoll();   // le lobby se rafraîchit tout seul (~3 s) → on voit les nouvelles parties
    }
    window.Clans?.restoreView();   // onglet Débats / Partis mémorisé
    // Plus de bannières de pub : uniquement des interstitiels en fin de mini-jeux.
  }

  // force=true : affiche "Chargement…" et re-render toujours. Sinon (auto-poll) :
  // ne re-render que si la liste a changé (évite les clics ratés / clignotements).
  /* Carte d'un débat en attente : portrait (candidat du jeu ou photo perso, sinon initiales),
     teintée par l'orientation politique, parti, pseudo du joueur, depuis quand il attend. */
  function axisLabel(a) {
    a = Math.max(-100, Math.min(100, Number(a) || 0));
    const AX = (window.THEME && window.THEME.axis) || {};
    const L = (AX.left && AX.left.label) || 'Gauche', R = (AX.right && AX.right.label) || 'Droite';
    if (a <= -60) return L("Très {0}", [L.toLowerCase()]);
    if (a <= -20) return L;
    if (a < 20)   return L("Entre les deux");
    if (a < 60)   return R;
    return L("Très {0}", [R.toLowerCase()]);
  }
  function waitedTxt(t) {
    const m = Math.max(0, Math.floor((Date.now() - (Number(t) || Date.now())) / 60000));
    return m < 1 ? L("à l'instant") : L("il y a {0} min", [m]);
  }
  const initialsOf = n => String(n || '?').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  // Débat EN COURS : carte grisée, les deux débatteurs, bouton « En cours » inactif
  function liveCardHTML(g) {
    const o = g.opp || {};
    const ava = (ph, n, ax) => `<div class="mpl-ava" style="--ac:${axisColor(ax)}">${ph ? `<img src="${esc(ph)}" alt="">` : `<span>${esc(initialsOf(n))}</span>`}</div>`;
    const who = [g.pseudo, o.pseudo].filter(Boolean);
    return L("<div class=\"mp-lobby-card mpl-live\" style=\"--ac:{0};--ac2:{1}\">\n        <div class=\"mpl-duo\">{2}{3}</div>\n        <div class=\"mpl-txt\">\n          <b class=\"mpl-name\">{4}</b>\n          <span class=\"mpl-party\"><i class=\"mpl-vs\">vs</i> {5}</span>\n          <span class=\"mpl-meta\"><span class=\"mpl-phase\">{6}</span>{7}</span>\n        </div>\n        <button class=\"mpl-join mpl-join-off\" disabled aria-disabled=\"true\"><span class=\"mpl-dot\"></span>En cours</button>\n      </div>", [axisColor(g.axis), axisColor(o.axis), ava(g.photo, g.name, g.axis), ava(o.photo, o.name, o.axis), esc(g.name), esc(o.name || '?'), g.phase === 'opinion' ? L("🗳️ Choix du sujet") : '⚔️ Tour ' + (g.turn || 1) + '/' + (g.maxTurns || MAX_TURNS), who.length === 2 ? `<span>${esc(who[0])} contre ${esc(who[1])}</span>` : '']);
  }
  function lobbyCardHTML(g) {
    if (g.live) return liveCardHTML(g);
    const ac = axisColor(g.axis);
    const initials = initialsOf(g.name);
    const ava = g.photo ? `<img src="${esc(g.photo)}" alt="">` : `<span>${esc(initials)}</span>`;
    return L("<div class=\"mp-lobby-card\" style=\"--ac:{0}\">\n        <div class=\"mpl-ava\">{1}</div>\n        <div class=\"mpl-txt\">\n          <b class=\"mpl-name\">{2}</b>\n          {3}\n          <span class=\"mpl-meta\"><i class=\"mpl-axis\">{4}</i>{5}<span>{6}</span></span>\n        </div>\n        <button class=\"mpl-join mp-join-btn\" data-mp=\"join\" data-id=\"{7}\">Affronter</button>\n      </div>", [ac, ava, esc(g.name), g.party ? `<span class="mpl-party">${esc(g.party)}</span>` : '', axisLabel(g.axis), g.pseudo ? L("<span>par {0}</span>", [esc(g.pseudo)]) : '', waitedTxt(g.createdAt), esc(g.id)]);
  }

  async function refreshLobby(force) {
    const box = $('mp-lobby');
    if (force && box) box.innerHTML = LOADING;
    try {
      const r = await window.Auth.mpLobby();
      const games = (r && r.games) || [];
      const j = JSON.stringify(games);
      if (!force && j === lastLobbyJson) return;   // rien de neuf
      lastLobbyJson = j;
      if (!box) return;
      const open = games.filter(g => !g.live), live = games.filter(g => g.live);
      if (!games.length) { box.innerHTML = L("<p class=\"mp-empty\">Aucun {{debat}} ouvert. Lance le tien&nbsp;!</p>"); return; }
      // Débats ouverts d'abord (à rejoindre), puis ceux en cours (grisés)
      box.innerHTML = (open.length ? open.map(lobbyCardHTML).join('') : L("<p class=\"mp-empty\">Aucun {{debat}} ouvert. Lance le tien&nbsp;!</p>"))
        + live.map(lobbyCardHTML).join('');
    } catch (e) {
      // On surface le vrai message d'erreur pour diagnostiquer (401, 500…).
      if (force && box) box.innerHTML = L("<p class=\"mp-empty\">Erreur : {0}</p>", [esc(e.message || 'inconnue')]);
    }
  }

  async function createGame() {
    const gs = window.GameState;
    try {
      const r = await window.Auth.mpCreate(myCandidate());
      cur = r.match; mySide = 'p1'; energyCharged = false; judgeSent = false; verdictAt = 0; cancelSent = false;
      enterMatch();
    } catch (e) { toast(e.message || L("Impossible de créer la partie."), 3000); }
  }

  async function joinGame(id) {
    try {
      const r = await window.Auth.mpJoin(id, myCandidate());
      cur = r.match; mySide = 'p2'; energyCharged = true; judgeSent = false; verdictAt = 0; cancelSent = false;  // le joiner ne paie pas
      enterMatch();
    } catch (e) { toast(e.message || L("Impossible de rejoindre."), 3000); refreshLobby(true); }
  }

  /* ---------- PAGE « DÉBAT » (ring) : choix de l'adversaire IA au swipe ---------- */
  // Personnages exclusifs (Premium+) exclus du ring.
  const DBT_EXCLUDE = ((window.GAME_DATA && window.GAME_DATA.candidates) || []).filter(c => c && c.exclusive).map(c => c.id);
  let dbtRoster = [];
  let dbtIdx = 0;
  function dbtBuildRoster() {
    const list = (window.GAME_DATA && Array.isArray(window.GAME_DATA.candidates)) ? window.GAME_DATA.candidates : [];
    const me = (window.GameState && GameState.get && GameState.get().candidate) || {};
    const usable = list.filter(c => c && c.img && c.id !== me.id && DBT_EXCLUDE.indexOf(c.id) === -1);
    // Même ordre que le choix du candidat : du plus populaire au moins populaire.
    return UI().orderCandidates ? UI().orderCandidates(usable) : usable;
  }
  // Catégorie « de combat » selon la position gauche/droite.
  function dbtWeightClass(axis) {
    const a = Number(axis) || 0, abs = Math.abs(a);
    const w = abs >= 60 ? L("Poids lourd") : abs >= 30 ? L("Poids moyen") : L("Poids plume");
    const AX = (window.THEME && window.THEME.axis) || {};
    return a <= -15 ? w + ' · ' + ((AX.left && AX.left.label) || 'Gauche') : a >= 15 ? w + ' · ' + ((AX.right && AX.right.label) || 'Droite') : L("Poids plume · entre les deux");
  }
  function dbtCardHTML(c, i) {
    return `<div class="dbt-card" data-i="${i}" style="--c:${esc(c.color || '#4f6db4')}">
      <div class="dbt-portrait"><img src="theme/assets/portraits/${esc(c.img)}0.png" alt="" draggable="false"
        onerror="this.replaceWith(Object.assign(document.createElement('span'),{className:'dbt-face',textContent:${JSON.stringify(c.face || '🧑')}}))"></div>
      <div class="dbt-nameplate"><span class="dbt-name">${esc(c.name)}</span><span class="dbt-party">${esc(c.party || '')}</span></div>
    </div>`;
  }
  function dbtRenderMe() {
    const box = $('dbt-me'); if (!box) return;
    const me = myCandidate();
    box.innerHTML = (me.photo ? `<img src="${esc(me.photo)}" alt="">` : '<span>🧑</span>')
      + `<em>${esc((me.name || L("Toi")).split(' ')[0])}</em>`;
  }
  function dbtRenderTape() {
    const box = $('dbt-tape'); const c = dbtRoster[dbtIdx]; if (!box || !c) return;
    const f = c.fixette || {};
    const axis = Math.max(-100, Math.min(100, Number(c.axisStart) || 0));
    box.innerHTML = L("\n      <div class=\"dbt-tape-title\">Fiche du combattant <span>{0}</span></div>\n      <div class=\"dbt-tape-row\"><b>Catégorie</b><span>{1}</span></div>\n      <div class=\"dbt-tape-row\"><b>Obsession</b><span class=\"dbt-l2\">{2}</span></div>\n      <div class=\"dbt-tape-row\"><b>Coup spécial</b><span class=\"dbt-sig dbt-l3\">{3}</span></div>\n      <div class=\"dbt-tape-row\"><b>Garde</b><span class=\"dbt-axis\"><i style=\"left:{4}%\"></i></span></div>\n      <div class=\"dbt-axis-lbl\"><span>{{Gauche}}</span><span>{{Droite}}</span></div>", [esc(c.style || ''), esc(dbtWeightClass(axis)), esc(f.theme || '—'), esc(f.signature || '—'), (axis + 100) / 2]);
    const lbl = $('dbt-fight-lbl'); if (lbl) lbl.textContent = L("🔔 Affronter ") + ((c.name || '').split(' ').slice(1).join(' ') || c.name);
  }
  function dbtGo(i, silent) {
    if (!dbtRoster.length) return;
    dbtIdx = (i + dbtRoster.length) % dbtRoster.length;
    const track = $('dbt-track');
    if (track) {
      track.style.transform = `translateX(${-dbtIdx * 100}%)`;
      track.querySelectorAll('.dbt-card').forEach((el, k) => el.classList.toggle('active', k === dbtIdx));
    }
    const cnt = $('dbt-counter'); if (cnt) cnt.textContent = (dbtIdx + 1) + '/' + dbtRoster.length;
    dbtRenderTape();
    if (!silent) { try { window.GameHaptics?.tick?.(); } catch (_) {} }
  }
  function dbtBindSwipe() {
    const vp = $('dbt-viewport'); if (!vp || vp._swipe) return;
    vp._swipe = true;
    // Tactile : événements « touch » (le navigateur ne les annule pas en plein geste, contrairement
    // aux « pointer » sur iOS qui revenaient en place au hasard). Sens verrouillé après quelques
    // pixels (vertical = ignoré), geste rapide reconnu, et chaque nouveau contact repart de zéro
    // (un geste perdu ne bloque plus le carrousel). Souris / stylet : événements « pointer ».
    let x0 = null, y0 = 0, dx = 0, t0 = 0, axis = null;
    const track = () => $('dbt-track');
    const place = (px) => { const t = track(); if (t) t.style.transform = `translateX(calc(${-dbtIdx * 100}% + ${px}px))`; };
    const start = (x, y) => {
      x0 = x; y0 = y; dx = 0; t0 = performance.now(); axis = null;
      const t = track(); if (t) t.style.transition = 'none';
    };
    const move = (x, y) => {
      if (x0 == null) return false;
      dx = x - x0; const dy = y - y0;
      if (!axis && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      if (axis === 'x') { place(dx); return true; }
      return false;
    };
    const end = (cancelled) => {
      if (x0 == null) return;
      const t = track(); if (t) t.style.transition = '';
      const dt = Math.max(1, performance.now() - t0), fast = Math.abs(dx) > 20 && Math.abs(dx) / dt > 0.4;
      const swipe = !cancelled && axis === 'x' && (Math.abs(dx) > 40 || fast);
      x0 = null;
      if (swipe) dbtGo(dbtIdx + (dx < 0 ? 1 : -1)); else dbtGo(dbtIdx, true);
    };
    vp.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) { end(true); return; }
      const p = e.touches[0]; start(p.clientX, p.clientY);
    }, { passive: true });
    vp.addEventListener('touchmove', e => {
      const p = e.touches[0];
      if (p && move(p.clientX, p.clientY) && e.cancelable) e.preventDefault();   // glissement horizontal : pas de défilement
    }, { passive: false });
    vp.addEventListener('touchend', () => end(false));
    vp.addEventListener('touchcancel', () => end(false));
    let pid = null;
    vp.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' || !e.isPrimary) return;
      pid = e.pointerId; try { vp.setPointerCapture(pid); } catch (_) {}
      start(e.clientX, e.clientY);
    });
    vp.addEventListener('pointermove', e => { if (e.pointerType !== 'touch' && e.pointerId === pid) move(e.clientX, e.clientY); });
    const pend = (e, cancelled) => {
      if (e.pointerType === 'touch' || e.pointerId !== pid) return;
      pid = null; try { vp.releasePointerCapture(e.pointerId); } catch (_) {}
      end(cancelled);
    };
    vp.addEventListener('pointerup', e => pend(e, false));
    vp.addEventListener('pointercancel', e => pend(e, true));
  }

  function openDebate() {
    lastHub = 'debate';
    stopMatch(); stopLobbyPoll();
    const u = UI().getUser && UI().getUser();
    myTrophies = (u && u.trophies) || myTrophies || 0;
    const prevId = dbtRoster[dbtIdx] && dbtRoster[dbtIdx].id;
    dbtRoster = dbtBuildRoster();
    const keep = prevId ? dbtRoster.findIndex(c => c.id === prevId) : -1;
    const track = $('dbt-track');
    if (track) track.innerHTML = dbtRoster.map(dbtCardHTML).join('');
    showScreen('debate');
    dbtRenderMe();
    dbtBindSwipe();
    dbtGo(keep >= 0 ? keep : 0, true);
    updateChips();
    updateBotBadge();
    if (pendingTrophyCelebrate) {
      pendingTrophyCelebrate = false;
      window.GameHaptics?.heavy();
      setTimeout(() => {
        const chip = $('dbt-trophies') && $('dbt-trophies').closest('.mp-chip');
        if (chip && UI().rewardBurst) { UI().rewardBurst(chip, '🏆', 14); UI().pulseChip && UI().pulseChip(chip); }
      }, 350);
    }
  }
  // Retour « hub » : vers la page d'où l'on vient (Débat ou Multijoueur).
  async function backToHub() {
    const wasBot = !!(cur && cur.bot);
    const finished = !!(cur && cur.status === 'done');
    stopMatch(); cur = null; doneHandled = false;
    // Débat terminé (contre l'IA ou un joueur) : pub interstitielle pour les non-payants, au retour
    if (finished && window.GameAds && UI().noInterstitialAds && !UI().noInterstitialAds()) {
      try { await GameAds.showInterstitial(); } catch (_) {}
    }
    return (wasBot || lastHub === 'debate') ? openDebate() : open();
  }
  /* ----- Choix du sujet : « Je suis POUR / CONTRE [sujet] » (actu + dé, ou sujet libre) ----- */
  const DBT_FALLBACK_TOPICS = [
    L("la retraite à 64 ans"), L("la semaine de 4 jours"), L("l'interdiction des réseaux sociaux avant 15 ans"), L("la limitation à 80 km/h"),
    L("le retour du service militaire"), L("la hausse du SMIC"), L("la taxe sur les superprofits"), L("la gratuité des transports en commun"),
    L("l'interdiction du portable à l'école"), L("le vote obligatoire"), L("l'encadrement des loyers"), L("les éoliennes en mer"),
    L("la suppression du Sénat"), L("le référendum d'initiative citoyenne"), L("l'uniforme à l'école"), L("la légalisation du cannabis"),
  ];
  let dbtTopics = null, dbtTopicsAt = 0, dbtSide = 'pour';
  async function dbtLoadTopics() {
    if (dbtTopics && Date.now() - dbtTopicsAt < 30 * 60_000) return dbtTopics;
    let list = [];
    try { const r = await window.Auth.debateTopics(); list = (r && Array.isArray(r.topics)) ? r.topics : []; } catch (_) {}
    dbtTopics = (list.length >= 4 ? list : DBT_FALLBACK_TOPICS).slice();
    dbtTopicsAt = Date.now();
    return dbtTopics;
  }
  // 4 sujets d'actu, chacun avec « Pour » / « Contre » : un seul toucher choisit le sujet ET le camp.
  let dbtShown = [];
  const dbtCap = (t) => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
  function dbtRenderSugg() {
    const box = $('dbt-sugg'); if (!box || !dbtTopics) return;
    let pool = dbtTopics.filter(t => dbtShown.indexOf(t) === -1);
    if (pool.length < 4) pool = dbtTopics.slice();
    dbtShown = pool.sort(() => Math.random() - .5).slice(0, 4);
    box.innerHTML = dbtShown.map(t => L("<div class=\"dbt-trow\">\n        <span class=\"dbt-ttxt\">{0}</span>\n        <button type=\"button\" class=\"dbt-pick pour\" data-mp=\"dbt-pick\" data-side=\"pour\" data-t=\"{1}\">👍 Pour</button>\n        <button type=\"button\" class=\"dbt-pick contre\" data-mp=\"dbt-pick\" data-side=\"contre\" data-t=\"{2}\">👎 Contre</button>\n      </div>", [esc(dbtCap(t)), esc(t), esc(t)])).join('');
  }
  function dbtRollTopic() {
    const d = $('dbt-dice-ico'); if (d) { d.classList.remove('spin'); void d.offsetWidth; d.classList.add('spin'); }
    window.GameHaptics?.tick?.();
    dbtRenderSugg();
  }
  function dbtToggleOwn() {
    const own = $('dbt-own'); if (!own) return;
    own.hidden = !own.hidden;
    if (!own.hidden) { const i = $('dbt-topic-input'); if (i) i.focus(); }
  }
  async function dbtOpenTopic() {
    if (!isPremiumNow() && botFreeUsed()) { UI().openPaywall && UI().openPaywall(-1, 'bot'); return; }
    const c = dbtRoster[dbtIdx]; if (!c) return;
    const m = $('modal-dbt-topic'); if (!m) return;
    const d = $('dbt-topic-desc'); if (d) d.textContent = L("Choisis un sujet et ton camp. ") + (c.name || L("Ton adversaire")) + L(" défendra l'inverse.");
    const own = $('dbt-own'); if (own) own.hidden = true;
    const inp = $('dbt-topic-input'); if (inp) inp.value = '';
    dbtShown = [];
    m.hidden = false;
    await dbtLoadTopics();
    dbtRenderSugg();
  }
  function dbtLaunch(topicRaw, side) {
    const topic = String(topicRaw || '').replace(/\s+/g, ' ').trim();
    if (topic.length < 3) { toast(L("Écris ton sujet 🙂"), 2500); const inp = $('dbt-topic-input'); if (inp) inp.focus(); return; }
    dbtSide = side === 'contre' ? 'contre' : 'pour';
    window.GameHaptics?.medium?.();
    const m = $('modal-dbt-topic'); if (m) m.hidden = true;
    const c = dbtRoster[dbtIdx];
    createBotGame(c ? dbtOpponentPayload(c) : null, { topic, side: dbtSide });
  }
  function dbtOpponentPayload(c) {
    return { id: 'bot:' + c.id, name: c.name, party: c.party || '', color: c.color || '#4f6db4', axis: Number(c.axisStart) || 0, photo: 'theme/assets/portraits/' + c.img + '0.png' };
  }

  /* ---------- MODE BOT (premium, entraînement hors classement) ---------- */
  // Choisit un candidat du jeu du CAMP OPPOSÉ à la ligne du joueur (sa jauge
  // gauche/droite de base = axisStart). Droite → adversaire de gauche, et inverse.
  // Centre → n'importe lequel. On renvoie nom/parti/couleur/axe + photo réelle.
  function selectBotOpponent() {
    const list = (window.GAME_DATA && Array.isArray(window.GAME_DATA.candidates)) ? window.GAME_DATA.candidates : [];
    if (!list.length) return null;
    const me = (window.GameState && GameState.get && GameState.get().candidate) || {};
    const myAxis = Number(me.axisStart) || 0;
    const usable = list.filter(c => c && c.img && c.id !== me.id && DBT_EXCLUDE.indexOf(c.id) === -1);   // jamais de Gaulle / Chirac
    let pool;
    if (myAxis > 0)      pool = usable.filter(c => (Number(c.axisStart) || 0) < 0);   // je suis à droite → bot de gauche
    else if (myAxis < 0) pool = usable.filter(c => (Number(c.axisStart) || 0) > 0);   // je suis à gauche → bot de droite
    else                 pool = usable;                                                // centre → n'importe qui
    if (!pool || !pool.length) pool = usable;
    if (!pool.length) return null;
    const c = pool[Math.floor(Math.random() * pool.length)];
    return {
      id: 'bot:' + c.id, name: c.name, party: c.party || '',
      color: c.color || '#4f6db4', axis: Number(c.axisStart) || 0,
      photo: 'theme/assets/portraits/' + c.img + '0.png',
    };
  }
  // Débats contre bot : 3 OFFERTS par compte (hors Premium), suivis CÔTÉ SERVEUR
  // (currentUser.botFreeLeft, décrémenté à la fin de chaque débat terminé).
  const BOT_FREE_MATCHES = 1;
  let botCountedMatch = null;   // évite de décompter 2× la même partie (serveur + local)
  function botFreeLeft() {
    const u = UI().getUser && UI().getUser();
    return (u && typeof u.botFreeLeft === 'number') ? u.botFreeLeft : BOT_FREE_MATCHES;
  }
  function setBotFreeLeft(n) { const u = UI().getUser && UI().getUser(); if (u) u.botFreeLeft = Math.max(0, n); }
  function botFreeUsed() { return botFreeLeft() <= 0; }
  // Fin d'un débat contre bot : décompte local (si le serveur ne l'a pas déjà fait).
  function markBotFreeUsed() {
    if (isPremiumNow() || !cur || botCountedMatch === cur.id) return;
    botCountedMatch = cur.id;
    setBotFreeLeft(botFreeLeft() - 1);
  }
  function isPremiumNow() { const gs = window.GameState; return !!(gs && gs.isPremium && gs.isPremium()); }
  // Badge « Premium » visible seulement une fois les débats offerts épuisés (silencieux avant).
  function updateBotBadge() {
    document.querySelectorAll('.dbt-fight-btn .mp-prem-tag').forEach(tag => {
      tag.textContent = 'Premium';
      tag.style.display = (!isPremiumNow() && botFreeUsed()) ? '' : 'none';
    });
  }
  let botStarting = false;
  async function createBotGame(opponent, extra) {
    // Premium OU débats offerts restants → on lance ; sinon → paywall.
    if (!isPremiumNow() && botFreeUsed()) { UI().openPaywall && UI().openPaywall(-1, 'bot'); return; }
    if (botStarting) return;
    botStarting = true;
    try {
      const r = await window.Auth.mpBot(myCandidate(), opponent || selectBotOpponent(), extra);
      cur = r.match; mySide = 'p1';
      energyCharged = true;   // entraînement : pas de débit d'énergie
      judgeSent = false; verdictAt = 0; cancelSent = false; botThinking = false;
      enterMatch();
    } catch (e) {
      if (e && e.code === 'premium_bot') { setBotFreeLeft(0); updateBotBadge(); UI().openPaywall && UI().openPaywall(-1, 'bot'); return; }
      toast(e.message || L("Impossible de lancer {{le:debat}}."), 3000);
    } finally { botStarting = false; }
  }

  // Déclenche la réplique du bot quand c'est à lui de jouer (match d'entraînement).
  function maybeBotTurn() {
    if (!cur || !cur.bot || cur.status !== 'active') return;
    const now = Date.now();
    if (now < (cur.startAt || 0) + COUNTDOWN_MS) return;   // pendant le décompte initial
    if ((cur.turns || []).length >= MAX_TURNS) return;
    if (turnOwner() === mySide) return;                    // c'est mon tour, pas celui du bot
    if (botThinking || judgeSent) return;
    botThinking = true;
    const delay = 1400 + Math.random() * 2200;             // petit temps de "réflexion"
    setTimeout(() => {
      if (!cur || !cur.bot || cur.status !== 'active' || turnOwner() === mySide) { botThinking = false; return; }
      window.Auth.mpBotTurn(cur.id).then(r => {
        botThinking = false;
        if (!r || !r.match) return;
        cur = r.match;
        if ((cur.turns || []).length >= MAX_TURNS && !cur.judged && !judgeSent) requestJudge(VERDICT_DELAY_MS);
        afterState();
      }).catch(() => { botThinking = false; });
    }, delay);
  }

  /* ---------- MATCH ---------- */
  function enterMatch() {
    doneHandled = false; lastSig = ''; myOpAnsweredIdx = -1; opTimeoutSentIdx = -1;
    stopLobbyPoll();
    showScreen('mp-match');
    renderMatch();
    startPoll();
    startTick();
  }
  // Signature d'état : phase (countdown/débat), statut, nb de tours, à qui de jouer.
  function matchSig() {
    if (!cur) return '';
    if (cur.status === 'opinion') {
      const pre = Date.now() < (cur.opReadyAt || 0) ? 'pre' : 'q';
      return `opinion|${cur.opIdx}|${pre}|${myOpAnsweredIdx === cur.opIdx ? 'a' : 'w'}`;
    }
    const cd = (cur.status === 'active' && Date.now() < (cur.startAt || 0) + COUNTDOWN_MS) ? 'cd' : 'go';
    return `${cur.status}|${(cur.turns || []).length}|${cd}|${cur.status === 'active' ? turnOwner() : ''}`;
  }
  // Met à jour SEULEMENT les compteurs (countdown / 60 s) sans reconstruire le HTML
  // → on ne perd pas ce que le joueur est en train d'écrire.
  function updateTimers() {
    if (!cur) return;
    const now = Date.now();
    if (cur.status === 'opinion') {
      const pre = $('mp-op-precd');
      if (pre) { pre.textContent = Math.max(0, Math.ceil(((cur.opReadyAt || 0) - now) / 1000)); return; }
      const ot = $('mp-op-timer');
      if (ot) { const s = Math.max(0, Math.ceil(((cur.opStartAt || 0) + OPINION_MS - now) / 1000)); ot.textContent = s + 's'; ot.classList.toggle('low', s <= 3); }
      return;
    }
    if (cur.status !== 'active') return;
    const cd = $('mp-cd');
    if (cd) { cd.textContent = Math.max(0, Math.ceil(((cur.startAt || 0) + COUNTDOWN_MS - now) / 1000)); return; }
    if ((cur.turns || []).length >= MAX_TURNS) {
      const vcd = $('mp-verdict-cd');
      if (vcd && verdictAt) vcd.textContent = Math.max(0, Math.ceil((verdictAt - now) / 1000));
      return;
    }
    const remaining = Math.max(0, Math.ceil((turnStartAt() + TURN_MS - now) / 1000));
    const t = $('mp-timer'); if (t) { t.textContent = remaining + 's'; t.classList.toggle('low', remaining <= 10); }
    updateEndBtn();   // reflète en place la demande d'arrêt de l'adversaire (sans reconstruire)
  }
  function startPoll() {
    stopPoll();
    pollTimer = setInterval(pollOnce, POLL_MS);
  }
  function stopPoll() { if (pollTimer) { clearInterval(pollTimer); pollTimer = null; } }
  function startTick() { stopTick(); tickTimer = setInterval(onTick, 1000); }
  function stopTick() { if (tickTimer) { clearInterval(tickTimer); tickTimer = null; } }
  function stopMatch() { stopPoll(); stopTick(); if (rec) cancelRec(); stopVoice(); }

  function onMatchScreen() {
    return document.querySelector('.screen.active')?.dataset.screen === 'mp-match';
  }

  async function pollOnce() {
    if (!cur || !onMatchScreen()) { stopMatch(); return; }
    if (cur.bot) return;   // match d'entraînement : aucun autre joueur à interroger
    // Pas besoin de poller quand c'est mon tour d'écrire (rien ne change côté serveur).
    try {
      const r = await window.Auth.mpMatch(cur.id);
      if (r && r.match) { cur = r.match; afterState(); }
    } catch (e) {
      // Partie disparue (ex. : on attendait un adversaire, l'app est restée en veille,
      // la partie a été nettoyée) → retour au lobby au lieu de rester bloqué.
      if (cur && cur.status === 'open' && /introuvable|404/i.test(e && e.message || '')) {
        toast(L("Partie expirée, retour au lobby."), 2500); stopMatch(); open();
      }
      /* sinon : erreur transitoire, on laisse le tick gérer */
    }
  }

  // Programme le verdict après une fenêtre de LECTURE : la dernière réplique reste
  // affichée avec un compte à rebours (30 s en fin normale, ~6 s sur arrêt mutuel),
  // puis on appelle le juge IA. judgeSent = verrou anti double-appel.
  function requestJudge(ms) {
    if (judgeSent || !cur) return;
    judgeSent = true;
    ms = (typeof ms === 'number') ? ms : VERDICT_DELAY_MS;
    verdictAt = Date.now() + ms;
    renderMatch();   // affiche la fenêtre de lecture + le compte à rebours
    setTimeout(() => {
      if (!cur || cur.status !== 'active') return;   // annulé / déjà jugé entre-temps
      window.Auth.mpJudge(cur.id)
        .then(r => { if (r && r.match) { if (typeof r.botFreeLeft === 'number') { setBotFreeLeft(r.botFreeLeft); botCountedMatch = r.match.id; } cur = r.match; onDone(); applyServerTrophies(r.trophies); renderMatch(); stopPoll(); } })
        .catch(() => { judgeSent = false; });
    }, ms);
  }

  // Réagit aux transitions d'état (énergie, jugement) puis re-render.
  function afterState() {
    if (!cur) return;
    // Débats multijoueur gratuits : aucune énergie consommée (ni pour lancer, ni pour rejoindre).
    // Débat terminé → jugement IA (avec fenêtre de lecture). Fin normale = 30 s pour
    // lire la dernière réplique ; arrêt mutuel = court délai. requestJudge gère le
    // verrou anti double-appel (judgeSent).
    const bothEnd = cur.endReq && cur.endReq.p1 && cur.endReq.p2;
    const nT = (cur.turns || []).length;
    if (cur.status === 'active' && !cur.judged && !judgeSent) {
      if (nT >= MAX_TURNS) requestJudge(VERDICT_DELAY_MS);
      else if (bothEnd && nT >= 1) requestJudge(END_EARLY_DELAY_MS);
    }
    if (cur.status === 'done') onDone();
    if (matchSig() !== lastSig) renderMatch(); else updateTimers();
    maybeBotTurn();   // mode bot : réplique dès que c'est au bot de jouer
    if (cur.status === 'done' || cur.status === 'cancelled') { stopPoll(); }
  }

  function onDone() {
    if (doneHandled || !cur || cur.status !== 'done') return;
    doneHandled = true;
    // Victoire en vrai multi : +100 (affichage optimiste, aligné serveur). Contre l'IA : rien.
    if (cur.winner === mySide && !cur.bot) {
      myTrophies += 100;
      // Répercute AUSSI sur currentUser.trophies, sinon un retour au hub (open())
      // remet myTrophies à l'ancienne valeur → puce 🏆 qui « redescend ».
      const u = UI().getUser && UI().getUser();
      if (u) u.trophies = myTrophies;
      pendingTrophyCelebrate = true;   // animation 🏆 au retour sur le hub
    }
    if (cur.bot) { markBotFreeUsed(); updateBotBadge(); }           // partie offerte consommée → badge Premium de retour
    updateChips();
  }

  // Instant de départ du tour courant (basé sur les timestamps serveur → synchro).
  function turnStartAt() {
    const turns = cur.turns || [];
    if (turns.length === 0) return (cur.startAt || 0) + COUNTDOWN_MS;
    return turns[turns.length - 1].at || 0;
  }
  function turnOwner() {
    const n = (cur.turns || []).length;
    const other = cur.starter === 'p1' ? 'p2' : 'p1';
    return (n % 2 === 0) ? cur.starter : other;
  }

  function onTick() {
    if (!cur || !onMatchScreen()) { stopMatch(); return; }
    // Phase d'opinion : au bout de 10 s sans que les deux aient répondu → on avance.
    if (cur.status === 'opinion') {
      const now = Date.now();
      if (now > (cur.opStartAt || 0) + OPINION_MS && opTimeoutSentIdx !== cur.opIdx) {
        opTimeoutSentIdx = cur.opIdx;
        window.Auth.mpOpinionSkip(cur.id, cur.opIdx).then(r => { if (r && r.match) { cur = r.match; afterState(); } }).catch(() => {});
      }
    }
    if (cur.status === 'active') {
      const now = Date.now();
      const inCountdown = now < (cur.startAt || 0) + COUNTDOWN_MS;
      if (!inCountdown && (cur.turns || []).length < MAX_TURNS) {
        maybeBotTurn();   // en mode bot : le bot réplique quand c'est son tour
        // Grâce de 4 s pour laisser le polling rattraper une réponse de dernière seconde.
        // En mode bot on n'annule que si c'est LE JOUEUR qui ne répond pas (jamais le bot).
        const remaining = turnStartAt() + TURN_MS - now;
        const botsTurn = cur.bot && turnOwner() !== mySide;
        if (remaining <= -4000 && !cancelSent && !botsTurn) {
          cancelSent = true;
          // Le SERVEUR tranche (horloge serveur) : forfait du joueur en retard en vrai
          // multi (l'autre gagne), annulation en mode bot. S'il juge que c'est trop tôt
          // (horloges décalées), la partie reste active → on réessaie un peu plus tard.
          window.Auth.mpCancel(cur.id).then(r => {
            if (!r || !r.match) { cancelSent = false; return; }
            cur = r.match;
            if (cur.status === 'active') { setTimeout(() => { cancelSent = false; }, 3000); return; }
            if (cur.status === 'done') { onDone(); if (typeof applyServerTrophies === 'function') applyServerTrophies(r.trophies); }
            renderMatch(); stopPoll();
          }).catch(() => { setTimeout(() => { cancelSent = false; }, 3000); });
          return;
        }
      }
    }
    // Ne reconstruit que si l'état a changé (sinon on met juste les compteurs à jour).
    if (matchSig() !== lastSig) renderMatch(); else updateTimers();
  }

  // Page « recherche d'un adversaire » : phrases qui tournent (sérieuses et drôles) + chrono
  const SEEK_SERIOUS = [
    L("👀 {{Ton:debat}} est affiché dans la liste {{des:debats}} ouverts, visible par tous les joueurs."),
    L("📲 Les joueurs qui ont activé les notifications sont prévenus que tu lances {{un:debat}}."),
    L("⏳ Reste ici : {{le:debat}} démarre automatiquement dès qu'un adversaire te rejoint."),
    L("🗳️ Une fois l'adversaire arrivé, quelques questions oui/non choisissent le sujet sur lequel vous n'êtes pas d'accord."),
    L("🏆 Une victoire rapporte des trophées, à toi et à {{ton:clan}}."),
    L("🎙️ Astuce : pendant {{le:debat}}, tu peux répondre en message vocal avec le micro."),
    L("🧑‍⚖️ À la fin, une IA arbitre {{le:debat}} et désigne le gagnant."),
  ];
  const SEEK_FUN = [
    L("🧐 On cherche un adversaire à la hauteur de ton éloquence…"),
    L("☕ Ton futur adversaire finit son café et arrive…"),
    L("🎤 Réglage des micros sur le plateau télé…"),
    L("📊 Les sondeurs hésitent encore sur le vainqueur…"),
    L("🗞️ Les éditorialistes affûtent déjà leurs commentaires…"),
    L("🧹 On dépoussière les pupitres…"),
    L("📜 Les conseillers préparent les fiches de ton adversaire…"),
    L("😬 Quelque part, un joueur révise ses éléments de langage…"),
  ];
  const SEEK_LINES = (() => { const out = []; for (let k = 0; k < Math.max(SEEK_SERIOUS.length, SEEK_FUN.length); k++) { if (SEEK_SERIOUS[k]) out.push(SEEK_SERIOUS[k]); if (SEEK_FUN[k]) out.push(SEEK_FUN[k]); } return out; })();
  let seekIv = 0;
  function startSeekTicker() {
    clearInterval(seekIv);
    let tick = 0, line = 0;
    seekIv = setInterval(() => {
      const msg = $('mp-seek-msg');
      if (!msg || !cur || cur.status !== 'open') { clearInterval(seekIv); seekIv = 0; return; }
      const t = $('mp-seek-time'); if (t) t.textContent = fmtDur((Date.now() - (cur.createdAt || Date.now())) / 1000);
      if (++tick % 4 === 0) {   // nouvelle phrase toutes les 4 s, en fondu
        msg.classList.add('out');
        setTimeout(() => { line = (line + 1) % SEEK_LINES.length; msg.textContent = SEEK_LINES[line]; msg.classList.remove('out'); }, 300);
      }
    }, 1000);
  }

  function vsHeader(big) {
    const p1 = cur.p1 || {}, p2 = cur.p2 || {};
    // Pendant le débat : on surligne le joueur À QUI C'EST LE TOUR (celui qui écrit).
    const activeSide = (cur.status === 'active' && Date.now() >= (cur.startAt || 0) + COUNTDOWN_MS && (cur.turns || []).length < MAX_TURNS)
      ? turnOwner() : null;
    const card = (p, side) => `
      <div class="mp-vscard ${mySide === side ? 'me' : ''} ${activeSide === side ? 'turn-active' : ''}" style="--pc:${esc(p.color || '#4f6db4')}">
        ${p.photo ? `<img class="mp-vs-ava" src="${esc(p.photo)}" alt="">` : `<div class="mp-vs-ava mp-vs-ava-empty">🗳️</div>`}
        <div class="mp-vs-name">${esc(p.name || '…')}</div>
        ${p.party ? `<div class="mp-vs-party">${esc(p.party)}</div>` : ''}
      </div>`;
    return `<div class="mp-vs-row ${big ? 'big' : ''}">
      ${card(p1, 'p1')}
      <div class="mp-vs-mid">VS</div>
      ${p2 && p2.name ? card(p2, 'p2') : L("<div class=\"mp-vscard waiting seeking\"><div class=\"mp-vs-ava mp-seek\"><span class=\"mp-seek-ring\"></span><span class=\"mp-seek-ring r2\"></span><span class=\"mp-seek-ico\">🔎</span></div><div class=\"mp-vs-name\">Recherche…</div></div>")}
    </div>`;
  }

  // Sujet « Pour ou contre X ? » écrit par le serveur (anciens matchs) → traduit à l'affichage.
  function dilemmaTxt(d) {
    const m = /^Pour ou contre (.+?)\s*\?$/.exec(String(d || ''));
    return m ? L("Pour ou contre {0} ?", [m[1]]) : String(d || '');
  }

  // « Tu es POUR · Méringuon est CONTRE » (débat contre l'IA sur un sujet choisi).
  function stanceLine() {
    if (!cur || !cur.motion || !cur.stance || !mySide) return '';
    const other = mySide === 'p1' ? 'p2' : 'p1';
    const on = (cur[other] && cur[other].name || L("L'adversaire")).split(' ').slice(-1)[0];
    const sideTxt = (v) => v === 'contre' ? L("CONTRE") : v === 'pour' ? L("POUR") : String(v).toUpperCase();
    return L("<div class=\"mp-stance\"><span class=\"me\">Tu es {0}</span> · <span>{1} est {2}</span></div>", [esc(sideTxt(cur.stance[mySide])), esc(on), esc(sideTxt(cur.stance[other]))]);
  }

  // Le serveur efface les messages en fin de match → on garde une copie pour la carte de partage.
  let turnsCache = { id: null, turns: [] };
  function myBestPunchline() {
    const turns = (turnsCache.id === (cur && cur.id) ? turnsCache.turns : []).filter(t => t.by === mySide).map(t => t.text);
    return (window.GameShareCard && window.GameShareCard.bestLine(turns)) || '';
  }
  async function openMatchShareCard() {
    if (!cur || !window.ShareCard || !window.GameShareCard) return;
    const other = mySide === 'p1' ? 'p2' : 'p1';
    const me = cur[mySide] || {}, op = cur[other] || {};
    const gc = (window.GameState && GameState.get().candidate) || {};
    const outcome = cur.draw ? 'draw' : (cur.winner === mySide ? 'win' : 'loss');
    const link = await window.GameShareCard.myInviteLink();
    window.ShareCard.open({
      kicker: cur.bot ? L("{{LE:DEBAT}} · vs IA") : L("{{LE:DEBAT}} · EN DIRECT"),
      player: { name: me.name || gc.name || L("Moi"), src: me.photo || window.GameShareCard.candSrc(gc), face: gc.face },
      opponent: { name: op.name || 'Adversaire', src: op.photo || null, face: '🗳️' },
      outcome,
      resultTitle: outcome === 'win' ? (cur.forfeit ? L("VICTOIRE (FORFAIT)") : 'VICTOIRE') : outcome === 'draw' ? L("MATCH NUL") : L("DÉFAITE"),
      resultSub: outcome === 'win' ? (cur.bot ? L("Victoire d'entraînement 💪") : L("+100 trophées 🏆 pour toi et {{ton:clan}}")) : (cur.motion ? L("Sujet : {0}", [cur.motion]) : ''),
      punchline: myBestPunchline() || cur.verdict || '',
      link,
      shareText: L("{{Debat}} sur {{marque}} {0}🗳️ Viens me défier 👉 {1}", [cur.motion ? '« ' + cur.motion + ' » ' : '', link]),
    });
  }

  function renderMatch() {
    const box = $('mp-match'); if (!box || !cur) return;
    if (rec) cancelRec();   // le tour a changé pendant l'enregistrement → on jette le vocal
    if ((cur.turns || []).length) turnsCache = { id: cur.id, turns: cur.turns.slice() };
    lastSig = matchSig();
    const st = cur.status;
    // Le grand titre "Présidentielle le débat" reste visible partout SAUF pendant
    // le débat en cours (on libère l'espace pour les messages). Réaffiché ailleurs.
    const bigTitle = document.querySelector('.mp-bigtitle');
    if (bigTitle) bigTitle.style.display = '';
    // Dégradé de la carte : à GAUCHE la couleur du créateur (p1), à DROITE celle
    // de celui qui rejoint (p2). Tant que personne n'a rejoint, teinte unie.
    const p1c = (cur.p1 && cur.p1.color) || '#4f6db4';
    const p2c = (cur.p2 && cur.p2.color) || p1c;
    box.style.background = `linear-gradient(90deg, ${p1c}33 0%, ${p2c}33 100%)`;

    if (st === 'open') {
      box.className = 'mp-match-wrap';
      box.innerHTML = L("<div class=\"mp-phase mp-seeking\">\n        {0}\n        <div class=\"mp-seek-title\">Recherche d'un adversaire<span class=\"mp-dots\"></span></div>\n        <div class=\"mp-seek-bar\"><i></i></div>\n        <p class=\"mp-seek-msg\" id=\"mp-seek-msg\">{1}</p>\n        <p class=\"mp-seek-time\">En attente depuis <b id=\"mp-seek-time\">{2}</b></p>\n        <div class=\"mp-seek-stay\">⚠️ <b>Ne quitte pas cette page</b> et ne ferme pas l'appli&nbsp;: sinon ta partie disparaît de la liste et personne ne pourra te rejoindre.</div>\n        <button class=\"btn btn-ghost\" data-mp=\"leave\"><span class=\"btn-label btn-label-center\">Annuler la partie</span></button>\n      </div>", [vsHeader(true), SEEK_LINES[0], fmtDur((Date.now() - (cur.createdAt || Date.now())) / 1000)]);
      startSeekTicker();
      return;
    }
    if (st === 'cancelled') {
      box.className = 'mp-match-wrap';
      box.innerHTML = L("<div class=\"mp-phase\">\n        <div class=\"mp-result-icon\">🚫</div>\n        <h2 class=\"mp-result-title\">Partie annulée</h2>\n        <p class=\"mp-wait\">Un joueur n'a pas répondu à temps (ou a quitté). Aucun trophée.</p>\n        <button class=\"btn btn-primary\" data-mp=\"hub\"><span class=\"btn-label btn-label-center\">Retour</span></button>\n      </div>");
      return;
    }
    if (st === 'done') {
      box.className = 'mp-match-wrap';
      if (cur.draw) {
        box.innerHTML = L("<div class=\"mp-phase\">\n          <div class=\"mp-result-icon\">🤝</div>\n          <h2 class=\"mp-result-title\">Match nul</h2>\n          {0}\n          <p class=\"mp-trophy-line\">+0 🏆</p>\n          <button class=\"btn btn-primary btn-sharecard\" data-mp=\"share-card\"><span class=\"btn-label btn-label-center\">📲 Partager en story</span></button>\n          <button class=\"btn btn-primary\" data-mp=\"hub\"><span class=\"btn-label btn-label-center\">Retour</span></button>\n        </div>", [cur.verdict ? `<p class="mp-verdict">« ${esc(cur.verdict)} »</p>` : '']);
        return;
      }
      const iWon = cur.winner === mySide;
      const winName = cur.winner === 'p1' ? (cur.p1 && cur.p1.name) : (cur.p2 && cur.p2.name);
      box.innerHTML = L("<div class=\"mp-phase\">\n        <div class=\"mp-result-icon\">{0}</div>\n        <h2 class=\"mp-result-title\">{1}</h2>\n        <p class=\"mp-result-win\">Vainqueur : <strong>{2}</strong></p>\n        {3}\n        <p class=\"mp-trophy-line\">{4}{5}</p>\n        <button class=\"btn btn-primary btn-sharecard\" data-mp=\"share-card\"><span class=\"btn-label btn-label-center\">📲 Partager en story</span></button>\n          <button class=\"btn btn-primary\" data-mp=\"hub\"><span class=\"btn-label btn-label-center\">Retour</span></button>\n      </div>", [iWon ? '🏆' : '🥈', iWon ? (cur.forfeit ? 'Victoire par forfait !' : 'Victoire !') : (cur.forfeit ? L("Défaite par forfait") : L("Défaite")), esc(winName || ''), cur.verdict ? `<p class="mp-verdict">« ${esc(cur.verdict)} »</p>` : '', iWon ? '+' + (cur.bot ? 50 : 100) + ' 🏆' : '+0 🏆', cur.bot ? ' <span class="mp-vs-ai">(vs IA)</span>' : '']);
      return;
    }
    if (st === 'opinion') {
      const now = Date.now();
      box.className = 'mp-match-wrap';
      // Compte à rebours de 5 s avant la 1re question oui/non.
      if (now < (cur.opReadyAt || 0)) {
        const cd = Math.max(0, Math.ceil(((cur.opReadyAt || 0) - now) / 1000));
        box.innerHTML = L("<div class=\"mp-phase\">\n          {0}\n          <p class=\"mp-op-intro\">On va chercher un sujet qui vous <strong>oppose</strong>…</p>\n          <div class=\"mp-countdown\" id=\"mp-op-precd\">{1}</div>\n          <p class=\"mp-wait\">Prépare-toi à répondre par Oui ou Non&nbsp;!</p>\n        </div>", [vsHeader(true), cd]);
        return;
      }
      const s = Math.max(0, Math.ceil(((cur.opStartAt || 0) + OPINION_MS - now) / 1000));
      const answered = myOpAnsweredIdx === cur.opIdx;
      box.innerHTML = L("<div class=\"mp-phase\">\n        {0}\n        <p class=\"mp-op-intro\">On cherche un sujet qui vous <strong>oppose</strong>…</p>\n        <div class=\"mp-op-q\">🤔 {1}</div>\n        {2}\n        <div class=\"mp-op-timer {3}\" id=\"mp-op-timer\">{4}s</div>\n      </div>", [vsHeader(true), esc(cur.opQ || ''), answered
          ? L("<p class=\"mp-wait\">Ton avis est enregistré. En attente de l'autre joueur…</p>")
          : L("<div class=\"mp-op-btns\">\n               <button class=\"mp-op-btn yes\" data-mp=\"op-yes\">👍 Oui</button>\n               <button class=\"mp-op-btn no\" data-mp=\"op-no\">👎 Non</button>\n             </div>\n             {0}", [cur.bot ? L("<button class=\"mp-op-pass\" data-mp=\"op-pass\">Passer cette question →</button>") : '']), s <= 3 ? 'low' : '', s]);
      return;
    }

    // status === 'active'
    const now = Date.now();
    box.className = 'mp-match-wrap';

    const inCountdown = now < (cur.startAt || 0) + COUNTDOWN_MS;
    if (inCountdown) {
      const s = Math.ceil(((cur.startAt || 0) + COUNTDOWN_MS - now) / 1000);
      box.innerHTML = L("<div class=\"mp-phase\">\n        {0}\n        <div class=\"mp-countdown\" id=\"mp-cd\">{1}</div>\n        <p class=\"mp-wait\">{{Le:debat}} commence…</p>\n      </div>", [vsHeader(true), s]);
      return;
    }

    const turns = cur.turns || [];
    if (turns.length >= MAX_TURNS) {
      // Fenêtre de LECTURE avant le verdict : on garde le transcript + un compte à
      // rebours, pour laisser le temps de lire la dernière réplique.
      if (cur.status === 'active' && !cur.judged && verdictAt && now < verdictAt) {
        const secs = Math.max(0, Math.ceil((verdictAt - now) / 1000));
        const tr = turns.map(turnHTML).join('');
        box.innerHTML = L("\n          <div class=\"mp-match-head\">{0}</div>\n          <div class=\"mp-dilemma\">🗳️ {1}{2}</div>\n          <div class=\"mp-transcript\" id=\"mp-transcript\">{3}</div>\n          <div class=\"mp-verdict-wait\">🧑‍⚖️ Verdict dans <b id=\"mp-verdict-cd\">{4}</b>&nbsp;s — relis la dernière réplique&nbsp;!</div>", [vsHeader(false), esc(dilemmaTxt(cur.dilemma)), stanceLine(), tr, secs]);
        const trEnd = $('mp-transcript'); if (trEnd) trEnd.scrollTop = trEnd.scrollHeight;   // on voit direct la dernière réplique
        afterVoiceRender();
        return;
      }
      box.innerHTML = L("<div class=\"mp-phase\">{0}\n        <div class=\"mp-judging\"><span class=\"spinner spinner-sm\"></span> L'IA délibère…</div></div>", [vsHeader(false)]);
      return;
    }

    // Débat en cours → on masque le grand titre pour laisser la place aux messages.
    if (bigTitle) bigTitle.style.display = 'none';
    const owner = turnOwner();
    const myTurn = owner === mySide;
    const remaining = Math.max(0, Math.ceil((turnStartAt() + TURN_MS - now) / 1000));
    const transcript = turns.map(turnHTML).join('');

    box.innerHTML = L("\n      <div class=\"mp-match-head\">{0}</div>\n      <div class=\"mp-dilemma\">🗳️ {1}{2}</div>\n      <div class=\"mp-transcript\" id=\"mp-transcript\">{3}</div>\n      <div class=\"mp-turnbar\">\n        <span class=\"mp-tour\">Tour {4}/{5}</span>\n        <span class=\"mp-timer {6}\" id=\"mp-timer\">{7}s</span>\n      </div>\n      {8}\n      <button class=\"mp-end-btn\" id=\"mp-end-btn\" data-mp=\"end\">🤝 Terminer {{le:debat}}</button>\n    ", [vsHeader(false), esc(dilemmaTxt(cur.dilemma)), stanceLine(), transcript || L("<p class=\"mp-empty\">Le premier joueur ouvre {{le:debat}}…</p>"), turns.length + 1, MAX_TURNS, remaining <= 10 ? 'low' : '', remaining, myTurn
        ? L("<div class=\"mp-answer\">\n             <div class=\"mp-compose\" id=\"mp-compose\">\n               <textarea id=\"mp-answer\" maxlength=\"1500\" rows=\"4\" placeholder=\"{0}\"></textarea>\n               <button type=\"button\" class=\"mp-mic\" data-mp=\"mic\" aria-label=\"Enregistrer un message vocal\">{1}</button>\n             </div>\n             <div class=\"mp-rec\" id=\"mp-rec\" hidden>\n               <button type=\"button\" class=\"mp-rec-x\" data-mp=\"rec-cancel\" aria-label=\"Annuler le vocal\">✕</button>\n               <span class=\"mp-rec-dot\"></span><span class=\"mp-rec-t\" id=\"mp-rec-t\">0:00</span>\n               <span class=\"mp-rec-wave\" id=\"mp-rec-wave\"></span>\n               <button type=\"button\" class=\"mp-rec-send\" data-mp=\"rec-send\" aria-label=\"Envoyer le vocal\">{2}</button>\n             </div>\n             <button class=\"btn btn-primary btn-centered\" id=\"mp-send-btn\" data-mp=\"send\"><span class=\"btn-label btn-label-center\">Envoyer</span></button>\n           </div>", [turns.length === 0 ? L("Ouvre {{le:debat}} sur ce dilemme…") : L("Réplique à ton adversaire…"), MIC_SVG, SEND_SVG])
        : L("<p class=\"mp-wait\">✍️ {0} rédige sa réplique<span class=\"mp-dots\"></span></p>", [esc((owner === 'p1' ? cur.p1 && cur.p1.name : cur.p2 && cur.p2.name) || 'L\'adversaire')])]);
    const tr = $('mp-transcript'); if (tr) tr.scrollTop = tr.scrollHeight;
    updateEndBtn();
    afterVoiceRender();
  }

  /* ---------- MESSAGES VOCAUX (débat multi) ----------
     Micro à côté de la zone de texte → enregistrement (60 s max) avec visualiseur en direct,
     envoi au serveur qui le transcrit (le texte sert à l'adversaire IA et au jugement).
     Dans le chat : bulle façon Insta (▶, barres d'onde qui se remplissent, durée) + transcription.
     L'audio est supprimé côté serveur à la fin de la partie. */
  const MIC_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3"/></svg>';
  const SEND_SVG = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12 2-12 2z"/></svg>';
  const PLAY_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7 4.5v15l13-7.5z"/></svg>';
  const PAUSE_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><rect x="6" y="4.5" width="4" height="15" rx="1"/><rect x="14" y="4.5" width="4" height="15" rx="1"/></svg>';
  const VOICE_MAX_S = 60, VOICE_BARS = 40, VOICE_MAX_BYTES = 440_000;
  const voiceUrls = new Map();   // "<partie>:<tour>" → blob: URL (préchargé)
  const voiceLoading = new Map();

  const fmtDur = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function turnHTML(t, i) {
    const who = t.by === 'p1' ? (cur.p1 && cur.p1.name) : (cur.p2 && cur.p2.name);
    const mine = t.by === mySide ? ' mine' : '';
    if (!t.voice) return `<div class="mp-turn${mine}"><span class="mp-turn-who">${esc(who || '')}</span><span class="mp-turn-txt">${esc(t.text)}</span></div>`;
    const peaks = (t.voice.peaks && t.voice.peaks.length ? t.voice.peaks : Array(VOICE_BARS).fill(0.3));
    const bars = peaks.map(p => `<i style="height:${Math.round(18 + Math.max(0, Math.min(1, p)) * 82)}%"></i>`).join('');
    const tx = /^🎙️ \(message vocal\)$/.test(t.text) ? '' : `<span class="mp-turn-txt mp-vtxt">${esc(t.text)}</span>`;
    return `<div class="mp-turn mp-turn-voice${mine}"><span class="mp-turn-who">${esc(who || '')}</span>
      <div class="mp-voice" data-vi="${i}" data-dur="${t.voice.dur || 0}">
        <button type="button" class="mp-vplay" data-mp="vplay" data-i="${i}" aria-label="${L("Écouter le vocal")}">${PLAY_SVG}</button>
        <span class="mp-vwave">${bars}</span><span class="mp-vdur">${fmtDur(t.voice.dur)}</span>
      </div>${tx}</div>`;
  }

  /* Musique du jeu coupée pendant l'écoute d'un vocal (et pendant l'enregistrement, pour ne pas
     l'enregistrer), puis relancée ensuite — seulement si elle jouait avant. */
  let musicHeldByVoice = false, musicReleaseT = 0;
  function holdMusic() {
    clearTimeout(musicReleaseT);
    if (musicHeldByVoice) return;
    try {
      const a = window.GameAudio && GameAudio.getCfg();
      if (a && a.music) { musicHeldByVoice = true; GameAudio.pauseMusic(); }
    } catch (_) {}
  }
  function releaseMusic() {
    // petit délai : passer d'un vocal à l'autre ne relance pas la musique entre les deux
    clearTimeout(musicReleaseT);
    musicReleaseT = setTimeout(() => {
      if (!musicHeldByVoice || rec || (vp && !vp.audio.paused)) return;
      musicHeldByVoice = false;
      try { window.GameAudio && GameAudio.tryPlayMusic(); } catch (_) {}
    }, 400);
  }

  /* Micro (comme les appels vidéo, voir call.js) : sur iPhone, la session audio « lecture » du jeu
     BLOQUE le micro (getUserMedia échoue même si l'autorisation est donnée) et chaque toucher la
     remettait. On passe donc le moteur audio du jeu en mode « appel » le temps de l'enregistrement. */
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function micBegin() {
    try { window.GameAudio?.setCallActive?.(true); } catch (_) {}
    try { if (navigator.audioSession) navigator.audioSession.type = 'auto'; } catch (_) {}
  }
  function micEnd() {
    try { window.GameAudio?.setCallActive?.(false); } catch (_) {}   // remet la session du jeu
  }
  async function openMic() {
    const c = isIOS() ? { audio: true } : { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
    try { return await navigator.mediaDevices.getUserMedia(c); }
    catch (e) {
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw e;
      // micro occupé / session audio pas encore basculée → un 2e essai un peu plus tard
      await new Promise(r => setTimeout(r, 350));
      return navigator.mediaDevices.getUserMedia({ audio: true });
    }
  }

  /* Enregistrement */
  // Formats essayés dans l'ordre : AAC/mp4 d'abord (lisible partout, iPhone compris), puis Opus.
  // Certains navigateurs annoncent l'AAC mais échouent à l'encodage → on bascule sur le suivant.
  function recMimes() {
    if (!window.MediaRecorder) return null;
    const ok = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']
      .filter(m => { try { return MediaRecorder.isTypeSupported(m); } catch (_) { return false; } });
    return ok.length ? ok : [''];
  }
  function startRecorder(r) {
    const mime = r.mimes[r.mi];
    let mr;
    try { mr = new MediaRecorder(r.stream, Object.assign({ audioBitsPerSecond: 32000 }, mime ? { mimeType: mime } : {})); }
    catch (_) { if (r.mi + 1 < r.mimes.length) { r.mi++; return startRecorder(r); } return false; }
    r.mr = mr; r.chunks = [];
    mr.ondataavailable = e => { if (mr === r.mr && e.data && e.data.size) r.chunks.push(e.data); };
    mr.onerror = () => {
      if (mr !== r.mr || r.done) return;
      if (!r.chunks.length && !r.t1 && r.mi + 1 < r.mimes.length) { r.mi++; if (startRecorder(r)) return; }
      toast(L("Enregistrement impossible sur cet appareil."), 3000); stopRec(false);
    };
    mr.onstop = () => { if (mr === r.mr) finishRec(r); };
    try { mr.start(250); } catch (_) { if (r.mi + 1 < r.mimes.length) { r.mi++; return startRecorder(r); } return false; }
    return true;
  }
  function myTurnNow() { return !!(cur && cur.status === 'active' && turnOwner() === mySide && (cur.turns || []).length < MAX_TURNS); }
  function showRecUI(on) {
    const c = $('mp-compose'), r = $('mp-rec'), b = $('mp-send-btn');
    if (c) c.hidden = on; if (r) r.hidden = !on; if (b) b.hidden = on;
    if (on) { const w = $('mp-rec-wave'); if (w) w.innerHTML = '<i></i>'.repeat(30); }
  }
  async function startRec() {
    if (rec || voiceSending || !myTurnNow()) return;
    const mimes = recMimes();
    if (!mimes || !(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)) { toast(L("Les vocaux ne sont pas pris en charge sur cet appareil."), 3000); return; }
    stopVoice();
    holdMusic();
    micBegin();
    let stream;
    try { stream = await openMic(); }
    catch (e) {
      micEnd(); releaseMusic();
      toast(e && e.name === 'NotAllowedError'
        ? L("🎙️ Accès au micro refusé : autorise-le dans les réglages du téléphone ({{marque}} → Micro).")
        : L("🎙️ Micro indisponible pour le moment, réessaie (il est peut-être utilisé par une autre appli)."), 4000);
      return;
    }
    if (rec || !myTurnNow() || !$('mp-rec')) { stream.getTracks().forEach(t => t.stop()); micEnd(); releaseMusic(); return; }
    const r = rec = { mr: null, stream, mimes, mi: 0, chunks: [], levels: [], t0: Date.now(), t1: 0, send: false };
    if (!startRecorder(r)) { rec = null; stream.getTracks().forEach(t => t.stop()); micEnd(); releaseMusic(); toast(L("Enregistrement impossible sur cet appareil."), 3000); return; }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      r.ctx = new AC(); r.an = r.ctx.createAnalyser(); r.an.fftSize = 1024;
      r.ctx.createMediaStreamSource(stream).connect(r.an);
      r.buf = new Uint8Array(r.an.fftSize);
    } catch (_) {}
    showRecUI(true);
    window.GameHaptics?.tick?.();
    r.iv = setInterval(() => {
      let lvl = 0.05;
      if (r.an) {
        r.an.getByteTimeDomainData(r.buf);
        let sum = 0; for (let k = 0; k < r.buf.length; k++) { const v = (r.buf[k] - 128) / 128; sum += v * v; }
        lvl = Math.min(1, Math.sqrt(sum / r.buf.length) * 4.5);
      } else lvl = 0.2 + Math.random() * 0.4;   // pas d'analyseur : barres décoratives
      r.levels.push(lvl);
      const el = (Date.now() - r.t0) / 1000;
      const t = $('mp-rec-t'); if (t) t.textContent = fmtDur(el);
      const w = $('mp-rec-wave');
      if (w) { const bars = w.children, last = r.levels.slice(-bars.length); for (let k = 0; k < bars.length; k++) { const v = last[k - (bars.length - last.length)]; bars[k].style.height = (v == null ? 12 : Math.round(12 + v * 88)) + '%'; } }
      if (el >= VOICE_MAX_S) stopRec(true);   // 60 s max → envoi automatique
    }, 70);
  }
  function stopRec(send) {
    const r = rec; if (!r) return;
    r.send = !!send; r.t1 = Date.now();
    clearInterval(r.iv);
    try { if (r.mr.state !== 'inactive') r.mr.stop(); else finishRec(r); } catch (_) { finishRec(r); }
  }
  function cancelRec() { stopRec(false); }
  function peaksOf(levels) {
    if (!levels.length) return Array(VOICE_BARS).fill(0.3);
    const out = [];
    for (let k = 0; k < VOICE_BARS; k++) {
      const a = Math.floor(k * levels.length / VOICE_BARS), b = Math.max(a + 1, Math.floor((k + 1) * levels.length / VOICE_BARS));
      let m = 0; for (let j = a; j < b && j < levels.length; j++) m = Math.max(m, levels[j]); out.push(m);
    }
    const mx = Math.max(...out, 0.05);
    return out.map(v => Math.round(Math.min(1, v / mx) * 100) / 100);
  }
  async function finishRec(r) {
    if (r.done) return; r.done = true;
    clearInterval(r.iv);
    try { r.stream.getTracks().forEach(t => t.stop()); } catch (_) {}
    try { r.ctx && r.ctx.close(); } catch (_) {}
    if (rec === r) rec = null;
    showRecUI(false);
    micEnd();
    releaseMusic();
    if (!r.send) return;
    const dur = ((r.t1 || Date.now()) - r.t0) / 1000;
    if (dur < 1) { toast(L("Vocal trop court : maintiens l'enregistrement au moins 1 seconde."), 2500); return; }
    const mime = (r.mr.mimeType || r.chunks[0]?.type || 'audio/mp4').split(';')[0];
    const blob = new Blob(r.chunks, { type: mime });
    if (blob.size > VOICE_MAX_BYTES) { toast(L("Vocal trop lourd, fais plus court."), 3000); return; }
    await sendVoice(blob, mime, dur, peaksOf(r.levels));
  }
  async function sendVoice(blob, mime, dur, peaks) {
    if (!cur || !myTurnNow()) return;
    voiceSending = true;
    const ans = document.querySelector('.mp-answer'); if (ans) ans.classList.add('sending');
    const mic = document.querySelector('.mp-mic'); if (mic) mic.innerHTML = '<span class="spinner spinner-sm"></span>';
    try {
      const data = await new Promise((ok, ko) => { const fr = new FileReader(); fr.onload = () => ok(String(fr.result).split(',')[1] || ''); fr.onerror = ko; fr.readAsDataURL(blob); });
      const matchId = cur.id;
      const r = await window.Auth.mpVoice(matchId, { mime, data, dur: Math.round(dur), peaks });
      if (r && r.match) {
        // Mon propre vocal : déjà en mémoire, pas besoin de le retélécharger
        const idx = (r.match.turns || []).length - 1;
        if (idx >= 0) voiceUrls.set(matchId + ':' + idx, URL.createObjectURL(blob));
        cur = r.match;
        if ((cur.turns || []).length >= MAX_TURNS && !cur.judged && !judgeSent) requestJudge(VERDICT_DELAY_MS);
        afterState();
      }
    } catch (e) { toast(e.message || L("Envoi du vocal impossible."), 3000); }
    finally {
      voiceSending = false;
      const a2 = document.querySelector('.mp-answer'); if (a2) a2.classList.remove('sending');
      const m2 = document.querySelector('.mp-mic'); if (m2) m2.innerHTML = MIC_SVG;
    }
  }

  /* Lecture */
  function b64ToUrl(b64, mime) {
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let k = 0; k < bin.length; k++) u8[k] = bin.charCodeAt(k);
    return URL.createObjectURL(new Blob([u8], { type: mime || 'audio/mp4' }));
  }
  function loadVoice(id, i) {
    const key = id + ':' + i;
    if (voiceUrls.has(key)) return Promise.resolve(voiceUrls.get(key));
    if (voiceLoading.has(key)) return voiceLoading.get(key);
    const p = window.Auth.mpVoiceGet(id, i).then(r => { const u = b64ToUrl(r.data, r.mime); voiceUrls.set(key, u); return u; })
      .finally(() => voiceLoading.delete(key));
    voiceLoading.set(key, p);
    return p;
  }
  // Après chaque rendu du chat : précharge les vocaux (lecture instantanée au tap) + remet l'état du lecteur.
  function afterVoiceRender() {
    if (!cur) return;
    // Partie différente → on libère la mémoire des vocaux précédents
    for (const [k, u] of voiceUrls) if (!k.startsWith(cur.id + ':')) { try { URL.revokeObjectURL(u); } catch (_) {} voiceUrls.delete(k); }
    (cur.turns || []).forEach((t, i) => { if (t.voice) loadVoice(cur.id, i).catch(() => {}); });
    syncVoiceUI();
  }
  function stopVoice() {
    if (!vp) return;
    try { vp.audio.pause(); } catch (_) {}
    cancelAnimationFrame(vp.raf); vp = null; syncVoiceUI();
    releaseMusic();
  }
  async function playVoice(i) {
    if (!cur || rec) return;
    const key = cur.id + ':' + i;
    if (vp && vp.key === key) {
      if (vp.audio.paused) { holdMusic(); vp.audio.play().catch(() => releaseMusic()); } else vp.audio.pause();
      return syncVoiceUI();
    }
    stopVoice();
    const el = document.querySelector(`.mp-voice[data-vi="${i}"]`);
    let url = voiceUrls.get(key);
    if (!url) {
      if (el) el.classList.add('loading');
      try { url = await loadVoice(cur.id, i); }
      catch (e) { if (el) el.classList.remove('loading'); toast(/expir|introuvable/i.test(e.message || '') ? L("Ce vocal a expiré.") : (e.message || L("Vocal indisponible.")), 2500); return; }
      if (el) el.classList.remove('loading');
    }
    const audio = new Audio(url);
    audio.setAttribute('playsinline', '');
    const me = vp = { key, i, audio, dur: Number(el && el.dataset.dur) || 0 };
    const frame = () => { if (vp !== me) return; syncVoiceUI(); me.raf = requestAnimationFrame(frame); };
    audio.onplay = () => { cancelAnimationFrame(me.raf); me.raf = requestAnimationFrame(frame); };
    audio.onpause = () => { cancelAnimationFrame(me.raf); syncVoiceUI(); releaseMusic(); };
    audio.onended = () => { if (vp === me) { cancelAnimationFrame(me.raf); vp = null; syncVoiceUI(); } releaseMusic(); };
    holdMusic();
    try { await audio.play(); }
    catch (e) { if (vp === me) vp = null; syncVoiceUI(); releaseMusic(); toast(e && e.name === 'NotAllowedError' ? L("Touche encore ▶ pour écouter.") : L("Lecture impossible sur cet appareil."), 2500); }
  }
  function syncVoiceUI() {
    document.querySelectorAll('.mp-voice').forEach(el => {
      const i = Number(el.dataset.vi), active = !!(vp && cur && vp.key === cur.id + ':' + i);
      const playing = active && !vp.audio.paused;
      const total = active && isFinite(vp.audio.duration) && vp.audio.duration > 0 ? vp.audio.duration : Number(el.dataset.dur) || 0;
      const t = active ? vp.audio.currentTime : 0;
      const p = active && total ? Math.min(1, t / total) : 0;
      el.classList.toggle('playing', playing);
      const btn = el.querySelector('.mp-vplay');
      if (btn && btn.dataset.st !== String(playing)) { btn.dataset.st = String(playing); btn.innerHTML = playing ? PAUSE_SVG : PLAY_SVG; }
      const bars = el.querySelectorAll('.mp-vwave i'), on = Math.round(p * bars.length);
      bars.forEach((b, k) => b.classList.toggle('on', k < on));
      const d = el.querySelector('.mp-vdur'); if (d) d.textContent = active && t > 0 ? fmtDur(t) : fmtDur(Number(el.dataset.dur));
    });
  }

  // Bouton vert : arrêt anticipé du débat (les 2 doivent l'accepter).
  function updateEndBtn() {
    const b = $('mp-end-btn'); if (!b || !cur || cur.status !== 'active' || !cur.endReq) return;
    const mine = !!cur.endReq[mySide];
    const other = !!cur.endReq[mySide === 'p1' ? 'p2' : 'p1'];
    b.classList.toggle('waiting', mine);
    b.disabled = mine;
    // Bouton grisé = ça charge : roue + 3 petits points animés
    if (mine) b.innerHTML = '<span class="spinner spinner-sm mp-end-spin"></span>' + (other ? L("{{Debat}} terminé, verdict en cours") : L("En attente de l'adversaire (1/2)")) + '<span class="mp-dots"></span>';
    else b.textContent = other ? L("🤝 L'adversaire veut arrêter, accepter (1/2)") : L("🤝 Terminer {{le:debat}}");
  }
  async function endEarly() {
    if (!cur || cur.status !== 'active') return;
    if (cur.endReq && cur.endReq[mySide]) { toast(L("En attente que l'adversaire accepte…"), 2500); return; }
    const b = $('mp-end-btn');
    if (b) { b.disabled = true; b.classList.add('waiting'); b.innerHTML = L("<span class=\"spinner spinner-sm mp-end-spin\"></span>Un instant<span class=\"mp-dots\"></span>"); }
    try {
      const r = await window.Auth.mpEnd(cur.id);
      if (r && r.match) {
        cur = r.match;
        // Les deux ont accepté → verdict après un court délai de lecture.
        if (cur.endReq && cur.endReq.p1 && cur.endReq.p2 && (cur.turns || []).length >= 1 && !cur.judged && !judgeSent) {
          requestJudge(END_EARLY_DELAY_MS);
        }
        afterState();
      }
    } catch (e) { toast(e.message || 'Erreur.', 3000); if (b) { b.disabled = false; b.classList.remove('waiting'); b.textContent = L("🤝 Terminer {{le:debat}}"); } }
  }

  async function sendOpinion(answer) {
    if (!cur || cur.status !== 'opinion') return;
    myOpAnsweredIdx = cur.opIdx;   // optimiste → bascule en "en attente de l'autre"
    renderMatch();
    try {
      const r = await window.Auth.mpOpinion(cur.id, answer);
      if (r && r.match) { cur = r.match; afterState(); }
    } catch (e) { toast(e.message || 'Erreur.', 3000); }
  }

  // « Passer » (débat IA) : question oui/non suivante, sans attendre le chrono.
  async function passOpinion() {
    if (!cur || cur.status !== 'opinion' || !cur.bot) return;
    try {
      const r = await window.Auth.mpOpinionPass(cur.id, cur.opIdx);
      if (r && r.match) { cur = r.match; afterState(); }
    } catch (e) { toast(e.message || 'Erreur.', 3000); }
  }

  async function sendAnswer() {
    if (!cur) return;
    const ta = $('mp-answer'); if (!ta) return;
    const text = (ta.value || '').trim();
    if (!text) { toast(L("Écris ta réplique."), 2000); return; }
    ta.disabled = true;
    try {
      const r = await window.Auth.mpAnswer(cur.id, text);
      if (r && r.match) {
        cur = r.match;
        // Si je viens de poster le 10e tour, je programme le verdict avec la fenêtre
        // de lecture de 30 s → chacun a le temps de lire la dernière réplique.
        if ((cur.turns || []).length >= MAX_TURNS && !cur.judged && !judgeSent) requestJudge(VERDICT_DELAY_MS);
        afterState();
      }
    } catch (e) { toast(e.message || L("Envoi impossible."), 3000); if (ta) ta.disabled = false; }
  }

  async function leaveMatch() {
    if (cur) { try { await window.Auth.mpCancel(cur.id); } catch (_) {} }
    stopMatch(); cur = null; doneHandled = false; open();
  }

  /* ---------- HISTORIQUE (3 gratuits, reste premium) ---------- */
  async function openHistory() {
    showScreen('mp-history');
    const box = $('mp-hist-list'); if (box) box.innerHTML = LOADING;
    try {
      const r = await window.Auth.mpHistory();
      const rows = (r && r.rows) || [];
      if (!box) return;
      if (!rows.length) { box.innerHTML = L("<p class=\"mp-empty\">Aucun match joué pour l'instant.</p>"); return; }
      const stat = `<div class="mp-winrate">Victoires : <strong>${r.winRate || 0}%</strong> <span>(${r.wins || 0}/${r.total || 0})</span></div>`;
      const cls = (m) => m.result === 'win' ? 'win' : (m.result === 'draw' ? 'draw' : 'loss');
      const ico = (m) => m.result === 'win' ? '🏆' : (m.result === 'draw' ? '🤝' : '🥈');
      const card = (m) => `<button type="button" class="mp-hist-card ${cls(m)}" data-mp="hist-open" data-id="${esc(m.id || '')}">
        <span class="mp-hist-res">${ico(m)}</span>
        <div class="mp-hist-body">
          <div class="mp-hist-vs"><strong>${esc(m.me)}</strong> vs ${esc(m.opp)}</div>
          <div class="mp-hist-meta">${esc(dilemmaTxt(m.dilemma))}</div>
          <div class="mp-hist-date">${new Date(m.at).toLocaleDateString(I18N.tag)}${m.forfeit ? L(" · par forfait") : ''}</div>
        </div>
        <span class="mp-hist-go">›</span>
      </button>`;
      histRows = rows;
      const lock = r.hidden > 0 ? L("<div class=\"mp-hist-lock\">\n          <p>🔒 {0} {{debat}}{1} plus ancien{2}. Sans Premium, tu vois tes {3} derniers {{debats}}.</p>\n          <button class=\"btn btn-primary btn-centered\" data-mp=\"hist-premium\"><span class=\"btn-label btn-label-center\">Tout mon historique avec Premium</span></button>\n        </div>", [r.hidden, r.hidden > 1 ? 's' : '', r.hidden > 1 ? 's' : '', rows.length]) : '';
      box.innerHTML = stat + rows.map(card).join('') + lock;
    } catch (e) { if (box) box.innerHTML = L("<p class=\"mp-empty\">Erreur de chargement.</p>"); }
  }

  // Conversation complète d'un débat (vocaux = leur transcription : l'audio est supprimé en fin de partie)
  let histRows = [];
  async function openHistoryLog(id) {
    const box = $('mp-hist-list'); if (!box || !id) return;
    const row = histRows.find(x => x.id === id) || {};
    box.innerHTML = LOADING;
    box.scrollTop = 0;
    try {
      const r = await window.Auth.mpLog(id);
      const log = r && r.log;
      const side = row.side || (r.entry && r.entry.side) || null;
      const res = row.result === 'win' ? L("🏆 Victoire") : (row.result === 'draw' ? L("🤝 Match nul") : L("🥈 Défaite"));
      const turns = (log && log.turns) || [];
      const nameOf = by => (side ? (by === side ? row.me : row.opp) : (by === 'p1' ? L("Joueur 1") : L("Joueur 2"))) || '';
      const bubbles = turns.map(t => `<div class="mp-turn${side && t.by === side ? ' mine' : ''}"><span class="mp-turn-who">${esc(nameOf(t.by))}${t.voice ? L(" · 🎙️ vocal") : ''}</span><span class="mp-turn-txt">${esc(t.text)}</span></div>`).join('');
      box.innerHTML = L("<button class=\"mp-hist-back\" data-mp=\"hist-back\">‹ Tous {{mes:debats}}</button>\n        <div class=\"mp-hist-head\">\n          <div class=\"mp-hist-vs\"><strong>{0}</strong> vs {1}</div>\n          <div class=\"mp-hist-date\">{2} · {3}{4}</div>\n        </div>\n        {5}\n        <div class=\"mp-hist-thread\">{6}</div>\n        {7}", [esc(row.me || ''), esc(row.opp || ''), row.at ? new Date(row.at).toLocaleDateString(I18N.tag, { day: 'numeric', month: 'long', year: 'numeric' }) : '', res, row.forfeit ? L(" par forfait") : '', (row.dilemma || (log && log.dilemma)) ? `<div class="mp-dilemma">🗳️ ${esc(dilemmaTxt(row.dilemma || log.dilemma))}</div>` : '', bubbles || '<p class="mp-empty">' + (log ? L("Aucune réplique échangée.") : L("Les messages de {{ce:debat}} ne sont pas disponibles ({{debat}} joué avant cette mise à jour).")) + '</p>', log && log.verdict ? `<div class="mp-hist-verdict"><b>🧑‍⚖️ Verdict</b><p>${esc(log.verdict)}</p></div>` : '']);
    } catch (e) {
      if (e && e.data && e.data.code === 'premium_hist') { UI().openPaywall && UI().openPaywall(-1, 'debate'); return openHistory(); }
      box.innerHTML = L("<button class=\"mp-hist-back\" data-mp=\"hist-back\">‹ Tous {{mes:debats}}</button><p class=\"mp-empty\">{0}</p>", [esc((e && e.message) || L("Erreur de chargement."))]);
    }
  }

  /* ---------- lien d'invitation (iPhone → App Store, sinon → jeu web) ---------- */
  const INVITE_LINK = 'https://' + String((window.THEME && THEME.brand && THEME.brand.domain) || location.host) + '/get';
  function fallbackCopy(text, cb) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.focus(); ta.select();
      document.execCommand('copy'); ta.remove(); cb();
    } catch (_) { toast(L("Lien : {0}", [text]), 6000); }
  }
  async function inviteLink() {
    const text = L("Viens m'affronter sur {{marque}} 🎉 ") + ((window.THEME && THEME.brand && THEME.brand.tagline) || '') + '.';
    // Feuille de partage native (iMessage, WhatsApp…) comme le partage de score.
    if (navigator.share) {
      try { await navigator.share({ title: '{{marque}}', text, url: INVITE_LINK }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const done = () => toast(L("Lien copié ! 📋 Partage-le à tes amis."), 3000);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(INVITE_LINK).then(done).catch(() => fallbackCopy(INVITE_LINK, done));
      } else fallbackCopy(INVITE_LINK, done);
    } catch (_) { fallbackCopy(INVITE_LINK, done); }
  }

  /* ---------- RENDEZ-VOUS DÉBAT (date programmée par l'admin) ---------- */
  let rdvEvent = null;
  let rdvTimer = null;
  function stopRdvTimer() { if (rdvTimer) { clearInterval(rdvTimer); rdvTimer = null; } }
  // Pulse le bouton « Rendez-vous » s'il y a un débat programmé à venir.
  async function refreshRdvBadge() {
    const btn = document.querySelector('.mp-rdv-btn'); if (!btn) return;
    try {
      const r = await window.Auth.mpEvent();
      const ev = r && r.event;
      btn.classList.toggle('has-rdv', !!(ev && ev.at && ev.at > Date.now()));
    } catch (_) { btn.classList.remove('has-rdv'); }
  }
  async function openRdv() {
    const m = $('modal-mp-rdv'); if (m) m.hidden = false;
    const body = $('mp-rdv-body'); if (body) body.innerHTML = L("<p class=\"modal-mini-desc\">Chargement…</p>");
    try { const r = await window.Auth.mpEvent(); rdvEvent = (r && r.event) || null; }
    catch (_) { rdvEvent = null; }
    renderRdv();
    stopRdvTimer();
    if (rdvEvent && rdvEvent.at) rdvTimer = setInterval(updateRdvCountdown, 1000);
  }
  function closeRdv() { const m = $('modal-mp-rdv'); if (m) m.hidden = true; stopRdvTimer(); }
  function renderRdv() {
    const body = $('mp-rdv-body'); if (!body) return;
    if (!rdvEvent || !rdvEvent.at) {
      body.innerHTML = L("<p class=\"modal-mini-desc\">Aucun {{debat}} programmé pour l'instant. Reviens plus tard&nbsp;! 👀</p><button class=\"btn btn-ghost\" data-mp=\"rdv-close\"><span class=\"btn-label btn-label-center\">Fermer</span></button>");
      return;
    }
    const d = new Date(rdvEvent.at);
    const dateStr = d.toLocaleString(I18N.tag, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    const past = rdvEvent.at <= Date.now();
    const subbed = !!(window.GameNotifications && GameNotifications.mpSubscribedAt() === rdvEvent.at);
    const subBtn = past ? '' : (subbed
      ? L("<button class=\"btn btn-ghost btn-centered\" data-mp=\"rdv-unsub\"><span class=\"btn-label btn-label-center\">🔕 Annuler le rappel</span></button>")
      : L("<button class=\"btn btn-primary btn-centered\" data-mp=\"rdv-sub\"><span class=\"btn-label btn-label-center\">🔔 M'alerter (rappel notif)</span></button>"));
    body.innerHTML = L("\n      {0}\n      <p class=\"modal-mini-desc\">Retrouve les autres joueurs pour débattre en direct&nbsp;:</p>\n      <p class=\"mp-rdv-date\">🗓️ {1}</p>\n      <div class=\"mp-rdv-cd\" id=\"mp-rdv-countdown\">…</div>\n      {2}\n      {3}\n      <button class=\"btn btn-ghost\" data-mp=\"rdv-close\"><span class=\"btn-label btn-label-center\">Fermer</span></button>", [rdvEvent.title ? `<p class="mp-rdv-title">${esc(rdvEvent.title)}</p>` : '', esc(dateStr), subBtn, past ? '' : L("<button class=\"btn btn-ghost btn-centered\" data-mp=\"rdv-cal\"><span class=\"btn-label btn-label-center\">📆 Ajouter à mon agenda</span></button>")]);
    updateRdvCountdown();
  }
  async function subscribeRdv() {
    if (!rdvEvent || !rdvEvent.at) return;
    if (!window.GameNotifications) { toast(L("Notifications indisponibles.")); return; }
    const ok = await GameNotifications.subscribeMpEvent(rdvEvent.at, rdvEvent.title);
    if (ok) { toast(L("🔔 Rappel programmé ! On te préviendra avant {{le:debat}}."), 3000); renderRdv(); }
    else if (UI().openNotifOptin) { closeRdv(); UI().openNotifOptin(); }   // notifs refusées → tuto d'activation
    else { toast(L("Active les notifications pour recevoir le rappel."), 3500); }
  }
  async function unsubscribeRdv() {
    if (!window.GameNotifications) return;
    await GameNotifications.unsubscribeMpEvent();
    toast(L("Rappel annulé."), 2000);
    renderRdv();
  }
  function updateRdvCountdown() {
    const el = $('mp-rdv-countdown'); if (!el || !rdvEvent) return;
    const ms = rdvEvent.at - Date.now();
    if (ms <= 0) { el.textContent = L("C'est maintenant ! 🔥"); el.classList.add('live'); return; }
    const s = Math.floor(ms / 1000);
    const dd = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60;
    const pad = n => String(n).padStart(2, '0');
    el.textContent = (dd > 0 ? dd + 'j ' : '') + pad(h) + ':' + pad(mi) + ':' + pad(se);
  }
  function addRdvToCalendar() {
    if (!rdvEvent || !rdvEvent.at) return;
    // On ouvre l'URL .ics (servie en text/calendar) → iPhone propose « Ajouter au
    // calendrier ». Bien plus fiable qu'un téléchargement de blob.
    const a = document.createElement('a');
    a.href = '/api/mp/event.ics';
    a.target = '_blank';
    a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
  }

  /* ---------- délégation clic (data-mp) ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-mp]'); if (!el) return;
    const a = el.dataset.mp;
    if (a === 'create')        return createGame();
    if (a === 'bot')           return createBotGame();
    if (a === 'share-card')    return openMatchShareCard();
    if (a === 'dbt-fight')     { window.GameHaptics?.medium?.(); return dbtOpenTopic(); }
    if (a === 'dbt-topic-close') { const m = $('modal-dbt-topic'); if (m) m.hidden = true; return; }
    if (a === 'dbt-dice')      return dbtRollTopic();
    if (a === 'dbt-pick')      return dbtLaunch(el.dataset.t, el.dataset.side);
    if (a === 'dbt-own-toggle') return dbtToggleOwn();
    if (a === 'dbt-own')       return dbtLaunch(($('dbt-topic-input') || {}).value, el.dataset.side);
    if (a === 'dbt-prev')      return dbtGo(dbtIdx - 1);
    if (a === 'dbt-next')      return dbtGo(dbtIdx + 1);
    if (a === 'open-multi')    return open();
    if (a === 'debate')        return openDebate();
    if (a === 'join')          return joinGame(el.dataset.id);
    if (a === 'refresh-lobby') return refreshLobby(true);
    if (a === 'invite')        return inviteLink();
    if (a === 'rdv')           return openRdv();
    if (a === 'rdv-close')     return closeRdv();
    if (a === 'rdv-cal')       return addRdvToCalendar();
    if (a === 'rdv-sub')       return subscribeRdv();
    if (a === 'rdv-unsub')     return unsubscribeRdv();
    if (a === 'op-yes')        return sendOpinion('oui');
    if (a === 'op-no')         return sendOpinion('non');
    if (a === 'op-pass')       return passOpinion();
    if (a === 'send')          return sendAnswer();
    if (a === 'mic')           return startRec();
    if (a === 'rec-cancel')    return cancelRec();
    if (a === 'rec-send')      return stopRec(true);
    if (a === 'vplay')         return playVoice(Number(el.dataset.i));
    if (a === 'end')           return endEarly();
    if (a === 'leave')         return leaveMatch();
    if (a === 'hub')           return backToHub();
    if (a === 'leaderboard')   return document.querySelector('[data-clan="board"]')?.click();   // ancien bouton → classement des partis
    if (a === 'history')       return (themeHub() && typeof window.GAME_DUEL.history === 'function') ? window.GAME_DUEL.history() : openHistory();
    if (a === 'hist-open')     return openHistoryLog(el.dataset.id);
    if (a === 'hist-back')     return openHistory();
    if (a === 'hist-premium')  return UI().openPaywall && UI().openPaywall(-1, 'debate');
    if (a === 'info')          { const m = $('modal-mp-info'); if (m) m.hidden = false; return; }
    if (a === 'info-close')    { const m = $('modal-mp-info'); if (m) m.hidden = true; return; }
    if (a === 'beta')          { const m = $('modal-mp-beta'); if (m) m.hidden = false; return; }
    if (a === 'beta-close')    { const m = $('modal-mp-beta'); if (m) m.hidden = true; return; }
    if (a === 'beta-report')   { const m = $('modal-mp-beta'); if (m) m.hidden = true; UI().openSuggest && UI().openSuggest(); return; }
    if (a === 'paywall')       { UI().openPaywall && UI().openPaywall(-1); return; }
  });

  return { open, openDebate };
})();
