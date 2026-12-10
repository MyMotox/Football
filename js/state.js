/* ===========================================================
   STATE, état joueur synchronisé avec le serveur
   - currentDay : jours restants (300 → 0)
   - drift : écart entre politicalAxis et candidate.axisStart. Sert au récit
     de fin (alignement) ; n'impacte PLUS la popularité (l'IA s'en charge).
   - les sauvegardes vivent côté serveur (Auth.pushSave)
   =========================================================== */

window.GameState = (() => {
  const SETTINGS_KEY = 'GAME_SETTINGS';

  const ENERGY_MAX  = 30;
  const ENERGY_COST = 10;
  const REGEN_MS    = 20 * 60 * 1000;   // 1 énergie / 20 minutes
  const DAY_MS      = 24 * 60 * 60 * 1000;
  // Décroissance d'inactivité, CANDIDATS PERSO uniquement.
  const DECAY_PER_DAY = 2;              // −2 %/jour d'ABSENCE (au-delà de la grâce)
  const DECAY_FLOOR   = 10;             // ne descend jamais sous 10 %
  const DECAY_GRACE_DAYS = 1;           // 1 jour de grâce : un joueur qui revient chaque
                                        // jour ne perd RIEN (décote qu'à partir de 2 j d'absence)

  // démarrage : 50%, l'aiguille bouge ensuite avec les choix
  const defaultState = () => ({
    candidate: null,
    popularity: 50,
    politicalAxis: 0,
    completed: [],
    skipped: [],                        // nœuds premium volontairement passés (popup fermée)
    currentDay: (window.THEME && THEME.game && THEME.game.startDay) || 300,
    energy: ENERGY_MAX,
    energyAt: Date.now(),
    lastActiveAt: Date.now(),           // dernier scénario joué (décroissance perso)
    memory: [],                         // mémoire inter-scénarios (déclarations passées)
    cast: {},                           // personnages récurrents : { id: { n: rencontres, m: [phrases] } }
    campaignMode: 'complete',           // 'complete' (78 nœuds) ou 'eclair' (~12). Défaut sûr pour les parties existantes.
  });

  // Préférences locales (par appareil). difficulty module l'amplitude du malus.
  const defaultSettings = () => ({ difficulty: 'normal' });

  // premium status comes from the server (auth), kept in memory only
  // Niveau d'offre : 0 aucun · 1 basique · 2 premium · 3 premium+
  let tierLevel = 0;

  let state = defaultState();
  let settings = loadSettings() || defaultSettings();
  let saveDebounce = null;

  // Session de scénario : pendant un scénario, les variations de popularité /
  // d'axe sont PROVISOIRES (affichées mais NON sauvegardées). Elles ne sont
  // enregistrées qu'à la fin (commitScenario). Si le joueur quitte avant
  // (abortScenario), on restaure la valeur d'avant le scénario.
  let scenarioActive = false;
  let scenarioBaseline = null;   // { popularity, politicalAxis }

  function loadSettings() {
    try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) || 'null'); }
    catch (e) { return null; }
  }
  function saveSettingsLocal() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  /** Hydrate state from a server-provided save object (or default). */
  function hydrate(serverSave) {
    if (serverSave && typeof serverSave === 'object') {
      state = { ...defaultState(), ...serverSave };
    } else {
      state = defaultState();
    }
    refreshPresetCandidate();
  }
  // Un candidat PRÉDÉFINI est copié dans la sauvegarde au moment du choix : on le
  // resynchronise avec les données du jeu (nom parodique, parti, fiche IA, image…)
  // pour que les changements éditoriaux s'appliquent aussi aux parties en cours.
  // Le candidat perso (id 'custom') n'est jamais touché (nom et photo du joueur).
  function refreshPresetCandidate() {
    const c = state.candidate;
    if (!c || !c.id || c.id === 'custom') return;
    const list = window.GAME_DATA && Array.isArray(window.GAME_DATA.candidates) ? window.GAME_DATA.candidates : [];
    const fresh = list.find(x => x.id === c.id);
    if (fresh) state.candidate = { ...c, ...fresh };
  }

  /** Push state to server, debounced. Suspendu pendant un scénario. */
  function persist() {
    if (scenarioActive) return;        // sauvegarde différée à la fin du scénario
    if (!window.Auth || !Auth.getToken()) return;
    clearTimeout(saveDebounce);
    saveDebounce = setTimeout(() => {
      Auth.pushSave(state)
        .then(r => {
          if (r && typeof r.ballots === 'number' && window.onBallots) window.onBallots(r.ballots);
          // photo du candidat perso refusée par la modération : on la retire aussi ici
          if (r && r.photoRejected && state.candidate) {
            state.candidate.photo = null;
            window.GameUI?.toast?.(L("📷 Ta photo {{de:candidat}} a été refusée par la modération. Choisis-en une autre."), 4500);
            window.GameUI?.refreshCandidateFace?.();
          }
        })
        .catch(e => console.warn('save failed', e));
    }, 400);
  }

  /** Début d'un scénario : mémorise la popularité/axe d'avant (baseline). */
  function beginScenario() {
    scenarioBaseline = { popularity: state.popularity, politicalAxis: state.politicalAxis };
    scenarioActive = true;
  }
  /** Fin du scénario : on enregistre définitivement (popularité + complétion). */
  function commitScenario() {
    scenarioActive = false;
    scenarioBaseline = null;
    persist();
  }
  /** Abandon : la popularité/axe reviennent à l'état d'avant le scénario. */
  function abortScenario() {
    if (scenarioBaseline) {
      state.popularity   = scenarioBaseline.popularity;
      state.politicalAxis = scenarioBaseline.politicalAxis;
    }
    scenarioActive = false;
    scenarioBaseline = null;
    persist();                         // resync serveur sur la valeur d'avant
  }

  function reset() {
    state = defaultState();
    persist();
  }

  // Annule un scénario tout juste terminé (pour le « Recommencer ») : retire le
  // nœud de completed et restaure popularité / axe / jour d'avant le scénario.
  function undoScenario(nodeIndex, baseline) {
    if (Array.isArray(state.completed)) {
      const i = state.completed.indexOf(nodeIndex);
      if (i !== -1) state.completed.splice(i, 1);
    }
    if (baseline) {
      if (typeof baseline.popularity === 'number')   state.popularity = baseline.popularity;
      if (typeof baseline.politicalAxis === 'number') state.politicalAxis = baseline.politicalAxis;
      if (typeof baseline.currentDay === 'number')    state.currentDay = baseline.currentDay;
    }
    persist();
  }

  function get() { return state; }
  function getSettings() { return settings; }

  function setCandidate(candidate) {
    state.candidate = candidate;
    state.politicalAxis = candidate.axisStart || 0;
    // Tous les candidats commencent à 50%
    state.popularity = 50;
    state.lastActiveAt = Date.now();   // pas de décroissance rétroactive
    persist();
  }

  // Édition d'un candidat perso : met à jour son identité (pseudo, photo,
  // orientation) SANS toucher à la progression (popularité, scénarios, jours,
  // énergie). L'axe est recalé sur la nouvelle ligne d'origine.
  function updateCandidate(candidate) {
    state.candidate = candidate;
    state.politicalAxis = candidate.axisStart || 0;
    persist();
  }

  // Décroissance d'inactivité (CANDIDATS PERSO uniquement) : −2 %/jour entier
  // sans jouer de scénario, plancher à 10 %. Retourne le nb de points perdus.
  function applyInactivityDecay() {
    if (!state.candidate || state.candidate.id !== 'custom') return 0;
    const now = Date.now();
    const last = state.lastActiveAt || now;
    const days = Math.floor((now - last) / DAY_MS);
    if (days <= 0) { if (!state.lastActiveAt) state.lastActiveAt = now; return 0; }
    const before = state.popularity;
    // Grâce d'1 jour : revenir chaque jour = 0 perte. On ne décote qu'à partir
    // du 2ᵉ jour d'absence entière.
    const decayDays = Math.max(0, days - DECAY_GRACE_DAYS);
    if (decayDays > 0) {
      // baisse jusqu'au plancher ; ne remonte jamais une popularité déjà < plancher
      const target = Math.max(DECAY_FLOOR, state.popularity - DECAY_PER_DAY * decayDays);
      state.popularity = Math.min(state.popularity, target);
    }
    // Le joueur est ACTIF aujourd'hui → on recale le compteur sur maintenant et on
    // pousse la sauvegarde (le serveur voit ainsi l'activité → pas de décote au classement).
    state.lastActiveAt = now;
    persist();
    return before - state.popularity;
  }

  /**
   * Apply a turn delta. Le "pop" (déjà plafonné à ±5 côté jeu) est appliqué tel
   * quel : aucun facteur lié à l'écart politique. politicalAxis continue de
   * bouger pour la jauge gauche/droite et le récit de fin (GameState.drift).
   */
  function applyDelta({ pop = 0, axis = 0 } = {}) {
    state.politicalAxis = clamp(state.politicalAxis + axis, -100, 100);
    // Plus de plafond HAUT : la popularité peut dépasser 100 (affichée à 100 % max)
    // pour qu'on continue à gagner des électeurs même « au sommet ».
    state.popularity    = Math.max(0, state.popularity + pop);
    persist();
  }

  function markCompleted(index, timeline, isPlayable) {
    if (state.completed.includes(index)) return;
    state.completed.push(index);
    state.lastActiveAt = Date.now();   // scénario joué → remet à zéro l'inactivité
    // avance le calendrier au prochain scénario non-complété
    // (on saute les nœuds non-jouables : ex. débat avec soi-même)
    if (Array.isArray(timeline)) {
      const playable = typeof isPlayable === 'function' ? isPlayable : () => true;
      let nextDay = 0;
      for (let i = 0; i < timeline.length; i++) {
        if (!state.completed.includes(i) && playable(timeline[i], i) && timeline[i].day < state.currentDay) {
          nextDay = timeline[i].day;
          break;
        }
      }
      state.currentDay = nextDay;
    } else {
      state.currentDay = Math.max(0, state.currentDay - 4);
    }
    persist();
  }

  // Le joueur ferme la pop-up d'un nœud premium ATTEINT : on le marque "passé"
  // (sans le compter comme joué). L'avancement du calendrier est ensuite recalculé
  // par ensureCurrentDayPlayable() côté app, qui saute les nœuds "skipped".
  function skipNode(index) {
    if (!Array.isArray(state.skipped)) state.skipped = [];
    if (!state.skipped.includes(index)) state.skipped.push(index);
    persist();
  }

  /* =========================================================
     ÉNERGIE
     - 20 max, -10 par scénario, +1 par heure
     - illimitée pour les utilisateurs Premium
     ========================================================= */
  function regenEnergy() {
    if (hasBasique()) return;
    const now = Date.now();
    const last = state.energyAt || now;
    // Au-dessus du maximum (cadeau) : pas de recharge, et surtout on ne rabote pas le bonus
    if ((state.energy || 0) >= ENERGY_MAX) { if (state.energyAt !== now) state.energyAt = now; return; }
    const ticks = Math.floor((now - last) / REGEN_MS);
    if (ticks <= 0) return;
    const before = state.energy;
    state.energy = Math.min(ENERGY_MAX, (state.energy || 0) + ticks);
    state.energyAt = last + ticks * REGEN_MS;
    if (state.energy !== before) persist();
  }

  function getEnergy() {
    if (hasBasique()) return Infinity;
    regenEnergy();
    return state.energy || 0;
  }
  function getEnergyMax() { return ENERGY_MAX; }
  function getEnergyCost() { return ENERGY_COST; }

  /** ms restantes avant le prochain +1 (0 si plein ou premium) */
  function nextRegenIn() {
    if (hasBasique() || state.energy >= ENERGY_MAX) return 0;
    const now = Date.now();
    const last = state.energyAt || now;
    return Math.max(0, REGEN_MS - (now - last));
  }

  function hasEnoughEnergy(cost = ENERGY_COST) {
    if (hasBasique()) return true;
    return getEnergy() >= cost;
  }

  function consumeEnergy(cost = ENERGY_COST) {
    if (hasBasique()) return;
    regenEnergy();
    state.energy = Math.max(0, (state.energy || 0) - cost);
    if (state.energy < ENERGY_MAX && !state.energyAt) state.energyAt = Date.now();
    persist();
  }

  // Recharge d'énergie (ex. récompense d'une pub), plafonnée à ENERGY_MAX.
  // overMax : cadeau qui peut dépasser le maximum (ex. +30 pour l'activation des notifications).
  function addEnergy(n, overMax) {
    if (hasBasique()) return;
    regenEnergy();
    const next = (state.energy || 0) + Math.max(0, n | 0);
    // plafonnée à ENERGY_MAX, mais ne fait jamais BAISSER une énergie déjà au-dessus (cadeau)
    state.energy = overMax ? next : Math.max(state.energy || 0, Math.min(ENERGY_MAX, next));
    persist();
  }

  function isCompleted(index) {
    return state.completed.includes(index);
  }

  function hasSave() {
    return !!state.candidate;
  }

  function updateSettings(patch) {
    settings = { ...settings, ...patch };
    saveSettingsLocal();
  }

  function setTier(level)   { tierLevel = Math.max(0, Math.min(3, Number(level) || 0)); }
  function setPremium(v)    { tierLevel = v ? Math.max(tierLevel, 2) : 0; }   // compat ascendante
  function getTierLevel()   { return tierLevel; }
  function hasBasique()     { return tierLevel >= 1; }   // énergie illimitée + zéro pub (Basique+)
  function isPremium()      { return tierLevel >= 2; }   // contenu premium + badge (Premium+)
  function hasPremiumPlus() { return tierLevel >= 3; }   // candidats exclusifs

  // Difficulté (préférence locale) : facile / normal / difficile.
  function getDifficulty() { return settings.difficulty || 'normal'; }
  function setDifficulty(d) {
    if (['facile', 'normal', 'difficile'].includes(d)) { settings.difficulty = d; saveSettingsLocal(); }
  }

  // Mémoire inter-scénarios : courtes déclarations passées du candidat, réinjectées
  // dans le prompt pour la cohérence. Bornée (coût/latence). Persistée au commit.
  // Cale currentDay sur un jour ATTEIGNABLE (ne fait qu'avancer, jamais reculer).
  // Utilisé pour dé-bloquer un joueur dont la frontière est restée sur un nœud
  // premium qu'il ne peut pas jouer.
  function setCurrentDay(day) {
    if (typeof day === 'number' && day < state.currentDay) { state.currentDay = day; persist(); }
  }
  function getCampaignMode() { return state.campaignMode === 'eclair' ? 'eclair' : 'complete'; }
  function setCampaignMode(m) {
    state.campaignMode = (m === 'eclair') ? 'eclair' : 'complete';
    persist();
  }

  const MEMORY_MAX = 10;   // nombre de points du carnet (= ce que l'IA prend en compte)
  const isPlayerNote = (e) => String(e).indexOf('✎ ') === 0;   // ✎ = ajouté par le joueur (premium)
  // Personnages récurrents : nombre de rencontres + dernières phrases marquantes.
  function getCastMemory(id) {
    const c = state.cast && state.cast[id];
    return { encounters: (c && c.n) || 0, memories: (c && Array.isArray(c.m)) ? c.m.slice(-3) : [] };
  }
  function pushCastMemory(id, line) {
    if (!id) return;
    if (!state.cast || typeof state.cast !== 'object') state.cast = {};
    const c = state.cast[id] || { n: 0, m: [] };
    c.n = (c.n || 0) + 1;
    const t = String(line || '').trim().slice(0, 160);
    if (t) { c.m = (Array.isArray(c.m) ? c.m : []).concat(t).slice(-3); }
    state.cast[id] = c;
  }
  function getMemory() { return Array.isArray(state.memory) ? state.memory : []; }
  // Fait de la place pour un NOUVEAU point : supprime en priorité les plus VIEILLES
  // lignes AUTO (non ajoutées par le joueur). Les notes du joueur (✎) sont gardées.
  // Retourne false si plein et impossible à libérer (que des notes joueur).
  function makeRoomInMemory() {
    if (!Array.isArray(state.memory)) state.memory = [];
    while (state.memory.length >= MEMORY_MAX) {
      const idx = state.memory.findIndex(e => !isPlayerNote(e));   // plus vieille ligne auto
      if (idx === -1) return false;                                // que des notes joueur → bloqué
      state.memory.splice(idx, 1);
    }
    return true;
  }
  const MEM_MAX = 550;   // limite de caractères d'une note du carnet (couvre une réponse
                         // libre de 500 car. + le préfixe [TYPE] sans couper le texte)
  // Tronque sans couper en plein mot (coupe au dernier espace, ajoute …).
  function truncateWords(s, max) {
    s = String(s || '').trim();
    if (s.length <= max) return s;
    const cut = s.slice(0, max);
    const sp = cut.lastIndexOf(' ');
    return (sp > max * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,.;:!?-]+$/, '') + '…';
  }
  function pushMemory(entry) {
    if (!entry) return;
    if (!Array.isArray(state.memory)) state.memory = [];
    if (!makeRoomInMemory()) return;   // carnet plein de notes joueur → on n'enregistre plus rien
    state.memory.push(truncateWords(entry, MEM_MAX));
  }
  // Carnet de campagne : suppression d'un point (gratuit) et ajout d'une note perso (premium).
  function deleteMemory(index) {
    if (!Array.isArray(state.memory) || index < 0 || index >= state.memory.length) return;
    state.memory.splice(index, 1);
    persist();
  }
  function addMemory(text) {
    const t = truncateWords(text, MEM_MAX);
    if (!t) return false;
    if (!Array.isArray(state.memory)) state.memory = [];
    if (!makeRoomInMemory()) return false;   // plein de tes notes → supprimes-en une d'abord
    state.memory.push('✎ ' + t);   // marqueur ✎ = note perso ajoutée par le joueur
    persist();
    return true;
  }

  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  /** Compute current drift from candidate baseline (0 to 200). */
  function drift() {
    if (!state.candidate) return 0;
    return Math.abs(state.politicalAxis - state.candidate.axisStart);
  }

  return {
    get, getSettings,
    hydrate, reset,
    setCandidate, updateCandidate, applyDelta,
    markCompleted, skipNode, isCompleted,
    applyInactivityDecay,
    beginScenario, commitScenario, abortScenario, undoScenario,
    hasSave, drift,
    updateSettings,
    setPremium, isPremium, setTier, getTierLevel, hasBasique, hasPremiumPlus,
    getDifficulty, setDifficulty,
    getMemory, pushMemory, deleteMemory, addMemory, getCastMemory, pushCastMemory,
    setCurrentDay,
    getCampaignMode,
    setCampaignMode,
    // énergie
    getEnergy, getEnergyMax, getEnergyCost,
    hasEnoughEnergy, consumeEnergy, addEnergy, nextRegenIn,
  };
})();
