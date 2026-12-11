/* ===========================================================
   AUDIO, musique de fond (theme/assets/music.mp3, en boucle) + SFX synthétiques
     • Click bouton  : blip arcade carré, descente de pitch
     • Frappe texte  : "mumble" Animal Crossing (sinus + glissement aigu→grave)
   Réglages persistés en localStorage : musique on/off, sfx on/off, volumes
   =========================================================== */

window.GameAudio = (() => {
  const KEY = 'GAME_AUDIO';
  const MUSIC_SRC = 'theme/assets/music.mp3';

  function isNativeApp() {
    const cap = window.Capacitor;
    return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform());
  }

  // Le thème peut baisser toute la musique : THEME.audio.music (0–1, 1 par défaut) multiplie le réglage du joueur.
  const MUSIC_SCALE = (() => { const v = Number(((window.THEME || {}).audio || {}).music); return isFinite(v) && v >= 0 ? Math.min(1, v) : 1; })();
  const mVol = () => cfg.musicVol * MUSIC_SCALE;
  const defaults = { music: true, sfx: true, musicVol: 0.5, sfxVol: isNativeApp() ? 1 : 0.5 };

  function load() {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
    catch (e) { return { ...defaults }; }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch (e) {} }

  let cfg = load();
  let ctx = null;
  let masterGain = null;
  let musicEl = null;
  let musicWanted = false;
  let bgPaused = false;
  let musicStarted = false;
  let musicGain = null;   // volume musique (WebAudio) — utilisé sur iOS

  /* iOS (Safari / WKWebView / app Capacitor) : audio.volume est ignoré, le son
     reste à 100 %. Sur iOS, la musique est donc décodée et jouée en WebAudio
     (AudioBuffer en boucle → GainNode) : le slider agit à coup sûr. */
  function isIOS() {
    const cap = window.Capacitor;
    if (cap && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios') return true;
    return /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  const volumeLocked = (() => {
    try { const a = new Audio(); a.volume = 0.5; return Math.abs(a.volume - 0.5) > 0.01; }
    catch (e) { return false; }
  })();
  const bufMode = isIOS() || volumeLocked;
  let musicBytes = null, musicBuf = null, bufLoading = null;
  let musicNode = null, bufOffset = 0, bufStartedAt = 0;

  function ensureCtx() {
    if (!ctx) {
      try {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        masterGain = ctx.createGain();
        masterGain.gain.value = 1;
        masterGain.connect(ctx.destination);
        musicGain = ctx.createGain();
        musicGain.gain.value = mVol();
        musicGain.connect(ctx.destination);
        ctx.onstatechange = () => {
          if (ctx && ctx.state === 'running' && bufMode && musicWanted && cfg.music && !musicNode && !bgPaused && !callActive) {
            bufPlay().catch(() => {});
          }
        };
      } catch (e) { ctx = null; }
    }
    if (ctx && ctx.state !== 'running') {
      try { ctx.resume(); } catch (e) {}
    }
    return ctx;
  }

  function ensureMusic() {
    if (musicEl) return musicEl;
    musicEl = new Audio(MUSIC_SRC);
    musicEl.loop = true;
    musicEl.preload = 'auto';
    musicEl.volume = mVol();
    return musicEl;
  }

  /* --- Mode iOS : musique en AudioBuffer --- */
  function fetchMusic() { return fetch(MUSIC_SRC).then(r => r.arrayBuffer()); }
  function loadBuf() {
    if (musicBuf) return Promise.resolve(musicBuf);
    if (bufLoading) return bufLoading;
    const c = ensureCtx(); if (!c) return Promise.reject(new Error('no ctx'));
    bufLoading = (musicBytes || fetchMusic())
      .then(ab => ab || fetchMusic())
      .then(ab => new Promise((res, rej) => c.decodeAudioData(ab, res, rej)))
      .then(b => { musicBuf = b; musicBytes = null; return b; })
      .catch(e => { bufLoading = null; musicBytes = null; throw e; });
    return bufLoading;
  }
  function bufPlay() {
    if (musicNode) return Promise.resolve();
    return loadBuf().then(b => {
      if (!musicWanted || musicNode || bgPaused || !cfg.music) return;
      if (!ctx || !musicGain) ensureCtx();
      if (!ctx) return;
      const n = ctx.createBufferSource();
      n.buffer = b; n.loop = true; n.connect(musicGain);
      const off = bufOffset % b.duration;
      n.start(0, off);
      bufStartedAt = ctx.currentTime - off;
      musicNode = n;
    });
  }
  function bufStop() {
    if (!musicNode) return;
    try {
      bufOffset = (ctx.currentTime - bufStartedAt) % musicBuf.duration;
      musicNode.stop(); musicNode.disconnect();
    } catch (e) {}
    musicNode = null;
  }

  /* Bouton silencieux iOS : le WebAudio le suit par défaut (session "ambient").
     Musique activée → session "playback" : le son joue même en mode silencieux.
       • iOS 17+ : navigator.audioSession.type
       • avant  : un <audio> silencieux en boucle force la session en lecture.
     Musique coupée → on rend la main ("auto") pour ne pas couper Spotify & co. */
  let silentEl = null;
  // Appel vidéo en cours : le jeu ne touche plus du tout à l'audio (session iOS « appel »,
  // micro actif). Sinon chaque toucher remettait la session en « lecture » → micro coupé.
  let callActive = false;
  function setCallActive(on) {
    callActive = !!on;
    if (callActive) {
      if (silentEl) { try { silentEl.pause(); } catch (e) {} }
      // Moteur audio du jeu (musique iOS + bruitages) ENDORMI pendant l'appel : un contexte
      // WebAudio actif en même temps que le micro fait crépiter le son sur iPhone.
      if (ctx && ctx.state === 'running') { try { ctx.suspend(); } catch (e) {} }
    } else {
      if (ctx && ctx.state === 'suspended') { try { ctx.resume(); } catch (e) {} }
      updateSession();
    }
  }
  function updateSession() {
    if (!bufMode || callActive) return;
    const force = cfg.music;
    try {
      if (navigator.audioSession) { navigator.audioSession.type = force ? 'playback' : 'auto'; return; }
    } catch (e) {}
    if (!force || bgPaused) { if (silentEl) silentEl.pause(); return; }
    if (!silentEl) {
      silentEl = new Audio('silence.mp3');
      silentEl.loop = true;
      silentEl.preload = 'auto';
      silentEl.setAttribute('playsinline', '');
    }
    if (silentEl.paused) {
      const p = silentEl.play();
      if (p && typeof p.catch === 'function') p.catch(() => { /* geste requis : retenté au prochain */ });
    }
  }

  function playMusicNow() {
    if (bufMode) return bufPlay();
    ensureMusic();
    return musicEl.play();
  }

  function tryPlayMusic() {
    if (!cfg.music) return;
    musicWanted = true;
    ensureCtx();
    const p = playMusicNow();
    if (p && typeof p.catch === 'function') p.catch(() => { /* gesture pending */ });
  }
  function pauseMusic() {
    musicWanted = false;
    if (bufMode) { bufStop(); return; }
    if (isNativeApp()) {
      releaseMusic();
      return;
    }
    if (musicEl) musicEl.pause();
  }

  function releaseMusic() {
    if (!musicEl) return;
    try { musicEl.pause(); } catch (e) {}
    try {
      musicEl.removeAttribute('src');
      musicEl.load();
    } catch (e) {}
    musicEl = null;
    musicStarted = false;
  }

  // Après une pub plein écran, la régie (AdMob) prend la main sur le son du téléphone :
  //  • Android : la musique est mise en pause ;
  //  • iPhone : la session audio d'iOS est reprise par la pub → le moteur WebAudio du jeu
  //    paraît « en marche » mais ne sort plus rien.
  // → relance COMPLÈTE : session audio réaffirmée, contexte relancé, piste recréée. Plusieurs
  //   essais (la pub rend la main avec un léger délai), puis encore au prochain toucher.
  function musicPlaying() {
    if (bufMode) return !!musicNode && !!ctx && ctx.state === 'running';
    return !!(musicEl && !musicEl.paused);
  }
  let needsRestart = false;
  // La pub iPhone laisse la session audio en « SoloAmbient » : avec le bouton silencieux
  // activé, TOUT le son du jeu (musique + bruitages) est alors coupé. On rebascule en
  // « playback » en deux temps : WebKit ignore deux changements dans le même tour de boucle.
  function reassertSession() {
    if (!bufMode || callActive) return;
    try {
      if (navigator.audioSession) {
        const want = cfg.music ? 'playback' : 'auto';
        navigator.audioSession.type = want === 'playback' ? 'auto' : 'playback';
        setTimeout(() => { try { if (!callActive) navigator.audioSession.type = want; } catch (e) {} }, 60);
        return;
      }
    } catch (e) {}
    if (silentEl) { try { silentEl.pause(); } catch (e) {} }
    updateSession();
  }
  // Après une pub, l'ancien contexte WebAudio paraît « en marche » mais ne sort plus rien
  // (sa sortie a été coupée par la pub). On le jette et on en crée un neuf : la musique
  // déjà décodée (AudioBuffer) est réutilisée telle quelle.
  function rebuildCtx() {
    if (callActive) return;
    bufStop();
    const old = ctx;
    ctx = null; masterGain = null; musicGain = null;
    if (old) { try { old.onstatechange = null; old.close(); } catch (e) {} }
    ensureCtx();
  }
  function hardRestart(rebuild) {
    if (callActive || bgPaused) return;
    reassertSession();
    if (rebuild) rebuildCtx();       // bruitages ET musique : contexte neuf
    if (!cfg.music) return;
    ensureCtx();
    musicWanted = true;
    if (bufMode) {
      bufStop();   // nouvelle piste (l'ancienne reste « muette » après la pub)
      const go = () => { if (!musicNode && musicWanted && !bgPaused && !callActive) bufPlay().then(() => { musicStarted = true; }).catch(() => {}); };
      if (ctx && ctx.state !== 'running') { try { const r = ctx.resume(); if (r && r.then) r.then(go, go); else go(); } catch (e) { go(); } }
      else go();
      return;
    }
    const el = ensureMusic();
    if (el.paused) { const p = el.play(); if (p && p.then) p.then(() => { musicStarted = true; }).catch(() => {}); }
  }
  function resumeMusic() {
    if (callActive) return;
    needsRestart = true;                       // refait au prochain toucher (le plus fiable sur iPhone)
    hardRestart(true);
    [900, 2500].forEach(ms => setTimeout(() => { if (!musicPlaying() || (ctx && ctx.state !== 'running')) hardRestart(ctx && ctx.state !== 'running'); }, ms));
  }

  function pauseForBackground() {
    if (bufMode) {
      bufStop();
      if (silentEl) silentEl.pause();
    } else if (isNativeApp()) {
      releaseMusic();
    } else if (musicEl) {
      musicEl.pause();
    }
    bgPaused = true;
  }
  function resumeFromBackground() {
    if (!bgPaused) return;
    bgPaused = false;
    ensureCtx();
    updateSession();
    if (cfg.music) tryPlayMusic();
  }

  /* SFX 1, clic bouton arcade */
  function playClick() {
    if (!cfg.sfx || !cfg.sfxVol || callActive) return;
    const c = ensureCtx(); if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(960, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.07);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.32 * cfg.sfxVol), t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
    osc.connect(gain).connect(masterGain);
    osc.start(t); osc.stop(t + 0.1);
  }

  /* SFX 2, frappe texte ("mumble" type Animal Crossing)
     Cooldown pour éviter le bruit de scie sur les phrases longues. */
  let typeCooldown = 0;
  function playType() {
    if (!cfg.sfx || !cfg.sfxVol || callActive) return;
    const now = performance.now();
    if (now - typeCooldown < 55) return;
    typeCooldown = now;
    const c = ensureCtx(); if (!c) return;
    const t = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    const base = 280 + Math.random() * 320;     // 280–600 Hz : voix "humaine" parodique
    osc.frequency.setValueAtTime(base * 1.05, t);
    osc.frequency.linearRampToValueAtTime(base * 0.78, t + 0.045);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, 0.18 * cfg.sfxVol), t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
    osc.connect(gain).connect(masterGain);
    osc.start(t); osc.stop(t + 0.07);
  }

  /* Setters */
  function setMusic(on) {
    cfg.music = !!on; save();
    updateSession();
    if (cfg.music) { _resetStarted(); attemptStart(); } else pauseMusic();
  }
  function setSfx(on) { cfg.sfx = !!on; save(); }
  function setMusicVol(v) {
    cfg.musicVol = clamp(Number(v) || 0, 0, 1); save();
    if (musicEl) musicEl.volume = mVol();
    if (musicGain) musicGain.gain.value = mVol();
  }
  function setSfxVol(v) { cfg.sfxVol = clamp(Number(v) || 0, 0, 1); save(); }
  function getCfg() { return { ...cfg }; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* Le navigateur exige un geste utilisateur avant de pouvoir lire l'audio.
     On précharge le fichier dès maintenant et on tente la lecture au PREMIER
     geste détecté (clic, tactile, ou clavier). On retente automatiquement
     au geste suivant tant que la musique n'a pas démarré. */
  if (bufMode) { musicBytes = fetchMusic().catch(() => null); updateSession(); }
  else ensureMusic();

  function attemptStart() {
    if (callActive) return;
    // 1er toucher après une pub : contexte audio recréé PENDANT le geste (autorisé à jouer).
    if (needsRestart) { needsRestart = false; hardRestart(true); return; }
    // iOS suspend/interrompt le contexte (appel, arrière-plan) : on le relance au geste suivant
    if (ctx && ctx.state !== 'running') { try { ctx.resume(); } catch (e) {} }
    updateSession();
    // « Démarrée » mais en pause (coupée par une pub, un appel système…) → on la relance
    if (!cfg.music || (musicStarted && musicPlaying())) return;
    musicWanted = true;
    ensureCtx();
    const p = playMusicNow();
    if (p && typeof p.then === 'function') {
      p.then(() => { musicStarted = true; })
       .catch(() => { /* rejeté : on retentera au prochain geste */ });
    } else {
      musicStarted = true;
    }
  }
  ['pointerdown', 'click', 'touchstart', 'keydown'].forEach(ev => {
    document.addEventListener(ev, attemptStart, { capture: true, passive: true });
  });
  // si l'utilisateur change de musique on->off->on, on autorise le redémarrage
  function _resetStarted() { musicStarted = false; }

  // natif, ou iOS web (la session "playback" continuerait en arrière-plan)
  if (isNativeApp() || bufMode) {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) pauseForBackground();
      else resumeFromBackground();
    });
    window.addEventListener('pagehide', pauseForBackground);
    window.addEventListener('pageshow', resumeFromBackground);
  }

  return {
    playClick, playType,
    setMusic, setSfx, setMusicVol, setSfxVol,
    getCfg, tryPlayMusic, pauseMusic, setCallActive, resumeMusic,
  };
})();
