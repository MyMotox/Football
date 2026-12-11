/* ===========================================================
   CASE « COUP DE FIL » : appel vidéo avec un rival (façon appel Duolingo).
   - Le serveur (/api/call/start) vérifie l'accès et délivre un jeton éphémère ;
     le navigateur se connecte directement à OpenAI Realtime en WebRTC (voix ↔ voix).
   - Tour de parole : pendant que le rival parle, le micro est coupé ; le bouton ✋ lui
     coupe la parole. Une réponse n'est déclenchée qu'après vérification de ce que le
     joueur a dit (bruits / hallucinations ignorés).
   - Sans filtre : répliques écrites par Mistral (/api/call/line) + voix de synthèse ;
     la ligne temps réel ne sert qu'à transcrire le joueur.
   - Disponible sur le web, et dans les apps qui déclarent le micro (marqueur « GameApp/… »
     dans le user-agent, voir capacitor.config.json → appendUserAgent).
   Point d'entrée : Call.startScenario(characterId, { free, onEnd(res | null, why) }).
   =========================================================== */
window.Call = (() => {
  const $ = (id) => document.getElementById(id);
  const UI = () => window.GameUI || {};
  const toast = (m, ms) => UI().toast && UI().toast(m, ms);
  const Lx = (s, v) => (window.L ? window.L(s, v) : s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const portrait = (c, f) => `theme/assets/portraits/${esc(c.img)}${f}.png`;
  const firstName = (c) => String((c && c.name) || '').split(' ')[0];
  // Transcriptions typiques d'un bruit / d'un silence (à ignorer)
  const NOISE_RE = /amara|sous-?titr|merci d'avoir regard|abonnez|thanks for watching|subscribe|^\W*(merci|ok|okay|euh+|hum+|uh+|um+|ah|oh|bon|yeah)\W*$/i;

  let call = null;        // appel en cours
  let scen = null;        // { free, onEnd(res, why) } : la campagne reprend la main à la fin

  /* ---------- disponibilité (web / app native à jour) ---------- */
  function isNative() { const c = window.Capacitor; return !!(c && c.isNativePlatform && c.isNativePlatform()); }
  function available() {
    if (!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.RTCPeerConnection)) return false;
    if (isNative()) return /GameApp\/\d/.test(navigator.userAgent || '');
    return true;
  }
  const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // iPhone : micro SANS le traitement « appel » d'iOS (qui faisait crépiter la voix) ; pas d'écho
  // pour autant : le micro est en sourdine pendant que le rival parle.
  const micConstraints = () => isIOS()
    ? { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }
    : { audio: { echoCancellation: true, noiseSuppression: false, autoGainControl: true } };
  const unfOn = () => !!(UI().unfilteredOn && UI().unfilteredOn());
  const fmtClock = (s) => Math.floor(s / 60) + ':' + String(Math.max(0, s % 60)).padStart(2, '0');
  function setView(v) { ['room', 'end'].forEach(k => { const el = $('call-' + k); if (el) el.hidden = k !== v; }); }
  function character(id) { return ((window.GAME_DATA && GAME_DATA.candidates) || []).find(c => c && c.id === id) || null; }

  /* ---------- sonnerie (WebAudio, aucun fichier) ---------- */
  function ringback(ctx) {
    let stop = false, t = null;
    const beep = () => {
      if (stop) return;
      const o = ctx.createOscillator(), g = ctx.createGain(), now = ctx.currentTime;
      o.frequency.value = 440; g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(0.12, now + 0.03);
      g.gain.setValueAtTime(0.12, now + 1.2); g.gain.exponentialRampToValueAtTime(0.0001, now + 1.3);
      o.connect(g).connect(ctx.destination); o.start(now); o.stop(now + 1.35);
      t = setTimeout(beep, 3000);
    };
    beep();
    return () => { stop = true; clearTimeout(t); };
  }

  /* ---------- l'appel ---------- */
  async function dial(cand) {
    if (call) return;
    window.GameHaptics?.medium?.();
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = AC ? new AC() : null;   // créé pendant le geste (autorisation audio iOS)
    const audioEl = document.createElement('audio');
    audioEl.autoplay = true; audioEl.setAttribute('playsinline', ''); audioEl.style.display = 'none';
    document.body.appendChild(audioEl);
    call = { cand, ctx, audioEl, pc: null, dc: null, mic: null, left: 0, dur: 0, timer: 0, started: false, ended: false, muted: false, log: [],
             sub: '', subMe: '', speaking: false, raf: 0, stopRing: null, musicWasOn: false };
    renderRoom(cand);
    setView('room');
    setState(Lx("Appel en cours…"), 'ringing');
    try { const a = window.GameAudio && GameAudio.getCfg(); call.musicWasOn = !!(a && a.music); GameAudio?.pauseMusic?.(); GameAudio?.setCallActive?.(true); } catch (_) {}
    if (ctx && !isIOS()) { try { await ctx.resume(); } catch (_) {} call.stopRing = ringback(ctx); }
    else if (ctx) { try { ctx.close(); } catch (_) {} call.ctx = null; }
    // iPhone : contexte dédié à l'AMPLI de la voix (créé pendant le geste = autorisé à jouer).
    if (isIOS() && AC) {
      try { call.boostCtx = new AC({ latencyHint: 'playback' }); call.boostCtx.resume().catch(() => {}); call.stopRing = ringback(call.boostCtx); } catch (_) {}
    } else if (AC) {
      try { call.ttsCtx = new AC({ latencyHint: 'playback' }); call.ttsCtx.resume().catch(() => {}); } catch (_) {}
    }
    // 1) micro
    try { if (navigator.audioSession) { call.prevSession = navigator.audioSession.type; navigator.audioSession.type = 'auto'; } } catch (_) {}
    try { call.mic = await navigator.mediaDevices.getUserMedia(micConstraints()); }
    catch (e) { return fail(Lx("🎙️ Autorise le micro pour parler à ton rival (réglages du téléphone ou du navigateur)."), 'mic'); }
    if (!call || call.ended) return;
    // 2) jeton (le serveur vérifie l'accès à la case)
    let tok;
    try {
      const me = (window.GameState && GameState.get().candidate) || {};
      tok = await window.Auth.callStart({ candidateId: cand.id, playerName: me.name || '', unfiltered: unfOn(), scenario: scen && !scen.free ? 'plus' : 'free' });
    } catch (e) { return fail((e && e.message) || Lx("Le rival ne répond pas."), (e && e.status === 403) ? 'locked' : 'error'); }
    if (!call || call.ended) return;
    call.left = call.dur = tok.durSec;
    call.mistral = tok.engine === 'mistral'; call.hist = [];
    if (call.mistral) toast(Lx("🔥 Sans filtre : ton rival ne retient plus ses coups"), 2600);
    // 3) WebRTC
    try {
      const pc = new RTCPeerConnection(); call.pc = pc;
      pc.ontrack = (ev) => { audioEl.srcObject = ev.streams[0]; audioEl.play().catch(() => {}); boostVoice(ev.streams[0]); };
      call.onDev = () => { if (!call || call.ended) return; try { audioEl.play().catch(() => {}); call.boostCtx && call.boostCtx.resume().catch(() => {}); } catch (_) {}
        const tr = call.mic && call.mic.getAudioTracks()[0]; if (!tr || tr.readyState === 'ended' || tr.muted) recoverMic(); };
      try { navigator.mediaDevices.addEventListener('devicechange', call.onDev); } catch (_) {}
      call.mic.getTracks().forEach(t => { call.sender = pc.addTrack(t, call.mic); watchTrack(t); });
      const dc = pc.createDataChannel('oai-events'); call.dc = dc;
      dc.onopen = onConnected;
      dc.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch (_) {} };
      pc.onconnectionstatechange = () => { if (call && ['failed', 'disconnected', 'closed'].includes(pc.connectionState) && call.started) hangUp('lost'); };
      const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
      const r = await fetch('https://api.openai.com/v1/realtime/calls', {
        method: 'POST', body: offer.sdp,
        headers: { Authorization: 'Bearer ' + tok.key, 'Content-Type': 'application/sdp' },
      });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      await pc.setRemoteDescription({ type: 'answer', sdp: await r.text() });
    } catch (e) { return fail(Lx("La ligne est coupée ({0}). Réessaie dans un instant.", [(e && e.message) || 'réseau'])); }
  }

  function onConnected() {
    if (!call || call.ended) return;
    if (call.stopRing) { call.stopRing(); call.stopRing = null; }
    try { call.ctx && call.ctx.close(); } catch (_) {}
    call.ctx = null;
    call.started = true;
    window.GameHaptics?.success?.();
    setState('', 'live');
    // Le rival ouvre l'appel : micro coupé jusqu'à la fin de sa première réplique.
    if (call.mistral) mistralSay(true);
    else {
      setAiTalking(true);
      call.responding = true; call.respondAt = Date.now();
      send({ type: 'response.create' });
    }
    tick(); call.timer = setInterval(tick, 1000);
    call.watchdog = setInterval(watchdog, 1000);
    loop();
  }
  function tick() {
    if (!call) return;
    const t = $('call-timer'); if (t) { t.textContent = fmtClock(call.left); t.classList.toggle('low', call.left <= 20); }
    if (call.left <= 0) return hangUp('time');
    call.left--;
  }
  function setMicLive(on) { try { call.mic.getAudioTracks().forEach(t => { t.enabled = on && !call.muted; }); } catch (_) {} }
  function setAiTalking(on) {
    if (!call) return;
    call.aiTalking = on; call.aiSince = Date.now();
    if (!on) call.thinking = false;
    clearTimeout(call.reopenT);
    if (on) setMicLive(false);
    // iPhone : pas d'anti-écho → on attend que la fin de sa voix ait fini de résonner.
    else call.reopenT = setTimeout(() => { if (call && !call.ended && !call.aiTalking) setMicLive(true); }, isIOS() ? 700 : 400);
    const room = $('call-room'); if (room) room.classList.toggle('ai-talking', on);
  }
  // Filet de sécurité : jamais de micro bloqué ni d'attente infinie.
  function watchdog() {
    if (!call || call.ended) return;
    const now = Date.now();
    if (call.aiTalking && now - call.aiSince > 25000) setAiTalking(false);
    if (call.awaitT && now - call.awaitT > 6000) { call.awaitT = 0; respond(); }
    if (call.responding && !call.audioPlaying && now - (call.respondAt || 0) > 12000) call.responding = false;
    if (call.thinking && !call.audioPlaying && now - call.aiSince > 14000) { call.sub = ''; showSub(); setAiTalking(false); }
    const tr = call.mic && call.mic.getAudioTracks()[0];
    if (tr && tr.readyState === 'ended' && !call.recovering) recoverMic();
  }
  function watchTrack(t) { try { t.addEventListener('ended', () => { if (call && !call.ended) recoverMic(); }); } catch (_) {} }
  // Micro coupé par le système (appel, Siri, changement de sortie audio…) : on le reprend.
  async function recoverMic() {
    if (!call || call.ended || call.recovering) return;
    call.recovering = true;
    try {
      const ms = await navigator.mediaDevices.getUserMedia(micConstraints());
      const nt = ms.getAudioTracks()[0];
      if (call && !call.ended && call.sender && nt) {
        await call.sender.replaceTrack(nt);
        try { call.mic.getTracks().forEach(t => t.stop()); } catch (_) {}
        call.mic = ms; watchTrack(nt);
        setMicLive(!call.aiTalking);
      } else ms.getTracks().forEach(t => t.stop());
    } catch (_) { toast(Lx("🎙️ Le micro a été coupé. Raccroche puis rappelle."), 3500); }
    if (call) call.recovering = false;
  }
  // iPhone : sans le traitement « appel » d'iOS, la voix sortait moins fort → ampli + limiteur.
  const VOICE_BOOST = 5;
  function boostVoice(stream) {
    const bc = call && call.boostCtx; if (!bc || call.boosted) return;
    try {
      const src = bc.createMediaStreamSource(stream);
      const gain = bc.createGain(); gain.gain.value = VOICE_BOOST;
      const lim = bc.createDynamicsCompressor();
      lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.2;
      src.connect(gain).connect(lim).connect(bc.destination);
      call.audioEl.muted = true; call.boosted = true;
      bc.resume().catch(() => {});
    } catch (_) { try { call.audioEl.muted = false; } catch (__) {} }
  }

  /* ---------- Appel SANS FILTRE : réplique Mistral + voix de synthèse ---------- */
  function b64ToBuf(b64) { const bin = atob(b64), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8.buffer; }
  async function mistralSay(first) {
    if (!call || call.ended) return;
    if (call.mlBusy) { call.mlPending = true; if (!call.audioPlaying) call.mlStale = true; return; }
    call.mlBusy = true; call.mlPending = false; call.mlStale = false;
    call.newLine = true; call.sub = (first ? '📞 ' : '💬 ') + (first ? Lx("{0} décroche…", [firstName(call.cand)]) : Lx("{0} prépare sa réponse…", [firstName(call.cand)])); showSub();
    let r = null;
    try { r = await window.Auth.callLine(call.hist.slice(-12), first); } catch (e) { r = null; toast((e && e.message) || Lx("Le rival ne répond plus."), 2500); }
    if (!call || call.ended) return;
    const restartIfStale = () => {
      if (!call.mlStale) return false;
      call.mlBusy = false; call.mlStale = false; call.mlPending = false;
      mistralSay();
      return true;
    };
    if (restartIfStale()) return;
    if (!r || !r.text) { call.mlBusy = false; call.sub = ''; showSub(); if (call.mlPending) { call.mlPending = false; mistralSay(); } else { call.thinking = false; setAiTalking(false); } return; }
    const done = () => {
      if (!call) return;
      revealWords(r.text, 0);
      call.mlSrc = null; call.audioPlaying = false; setAiTalking(false);
      call.mlBusy = false;
      if (call.mlPending && !call.ended) mistralSay();
    };
    const ac = call.boostCtx || call.ttsCtx;
    const estMs = Math.min(9000, 900 + r.text.length * 55);
    const played = () => { call.hist.push({ role: 'assistant', content: r.text }); call.log.push({ role: 'assistant', content: r.text }); };
    if (!r.audio || !ac) { played(); revealWords(r.text, estMs); setTimeout(done, estMs); return; }
    try {
      const buf = await ac.decodeAudioData(b64ToBuf(r.audio));
      if (!call || call.ended) return;
      if (restartIfStale()) return;
      played();
      const src = ac.createBufferSource(); src.buffer = buf;
      const gain = ac.createGain(); gain.gain.value = call.boostCtx ? 3.5 : 2;
      const lim = ac.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 4; lim.ratio.value = 12; lim.attack.value = 0.003; lim.release.value = 0.2;
      src.connect(gain).connect(lim).connect(ac.destination);
      src.onended = done;
      call.mlSrc = src; call.audioPlaying = true; call.audioSince = Date.now(); call.thinking = false; setAiTalking(true);
      ac.resume().catch(() => {});
      src.start();
      revealWords(r.text, buf.duration * 1000);
    } catch (_) { if (call.hist[call.hist.length - 1]?.content !== r.text) played(); revealWords(r.text, estMs); setTimeout(done, estMs); }
  }
  // Sous-titre MOT PAR MOT, calé sur la durée de la voix. durMs = 0 → tout le texte d'un coup.
  const WORDS_PER_STEP = 3;
  function revealWords(text, durMs) {
    if (!call) return;
    clearTimeout(call.wordT);
    const words = String(text || '').split(/\s+/).filter(Boolean);
    if (!durMs || words.length < 2) { call.sub = words.join(' '); showSub(); return; }
    const weight = (w) => w.length + 2 + (/[.!?…]$/.test(w) ? 6 : /[,;:]$/.test(w) ? 3 : 0);
    const total = words.reduce((a, w) => a + weight(w), 0), per = (durMs * 0.96) / total;
    let i = 0;
    const step = () => {
      if (!call || call.ended) return;
      const grp = words.slice(i, i + WORDS_PER_STEP); i += grp.length;
      call.sub = words.slice(0, i).join(' '); showSub();
      if (i < words.length) call.wordT = setTimeout(step, grp.reduce((a, w) => a + weight(w), 0) * per);
    };
    step();
  }

  // Déclenche la réponse du rival (une seule à la fois).
  function respond() {
    if (!call || call.ended || call.mistral) return;
    if (call.responding) {
      if (call.audioPlaying) { call.replyPending = true; return; }
      send({ type: 'response.cancel' });
    }
    call.replyPending = false;
    call.responding = true; call.respondAt = Date.now();
    send({ type: 'response.create' });
  }
  function send(obj) { try { if (call && call.dc && call.dc.readyState === 'open') call.dc.send(JSON.stringify(obj)); } catch (_) {} }

  // Événements Realtime → sous-titres
  function onEvent(ev) {
    if (!call) return;
    const t = ev.type || '';
    if (t === 'response.output_audio_transcript.delta' || t === 'response.audio_transcript.delta') {
      if (call.newLine) { call.sub = ''; call.subFull = ''; call.subShown = 0; call.newLine = false; }
      call.subFull = (call.subFull || '') + (ev.delta || '');
      if (!call.wordT) rtWordTick();
    } else if (t === 'response.output_audio_transcript.done' || t === 'response.audio_transcript.done') {
      if (ev.transcript) call.log.push({ role: 'assistant', content: String(ev.transcript) });
    } else if (t === 'response.created') {
      call.newLine = true; call.responding = true;
    } else if (t === 'response.done') {
      call.responding = false;
      if (!call.audioSince || call.audioSince < call.aiSince) setTimeout(() => { if (call && call.aiTalking && !call.audioPlaying) setAiTalking(false); }, 1500);
    } else if (t === 'output_audio_buffer.started') {
      call.thinking = false;
      call.audioPlaying = true; call.audioSince = Date.now(); setAiTalking(true);
    } else if (t === 'output_audio_buffer.stopped' || t === 'output_audio_buffer.cleared') {
      call.audioPlaying = false; setAiTalking(false);
      if (call.replyPending && !call.mistral) { call.replyPending = false; setTimeout(() => { if (call && !call.ended && !call.userTalking) { call.responding = false; respond(); } }, 300); }
    } else if (t === 'input_audio_buffer.speech_started') {
      call.userTalking = true; call.subMe = '…'; call.liveMe = ''; showSub();
    } else if (t === 'conversation.item.input_audio_transcription.delta') {
      call.liveMe = (call.liveMe || '') + (ev.delta || '');
      call.subMe = call.liveMe.trim() || '…'; showSub();
    } else if (t === 'input_audio_buffer.speech_stopped') {
      call.userTalking = false;
    } else if (t === 'input_audio_buffer.committed') {
      call.awaitT = Date.now();
      // Fin de ta phrase : micro en pause PENDANT QU'IL RÉFLÉCHIT (sinon ses réponses se décalent).
      if (!call.aiTalking) {
        setAiTalking(true); call.thinking = true;
        call.newLine = true; call.sub = '💭 ' + Lx("{0} réfléchit…", [firstName(call.cand)]); showSub();
      }
    } else if (t === 'conversation.item.input_audio_transcription.completed') {
      call.awaitT = 0;
      const said = String(ev.transcript || '').trim();
      if (said.replace(/[^\p{L}]/gu, '').length < 3 || NOISE_RE.test(said)) {
        // bruit, écho ou « hallucination » : on l'efface, le rival ne change pas de sujet
        if (ev.item_id) send({ type: 'conversation.item.delete', item_id: ev.item_id });
        if (call.subMe === '…' || call.subMe === (call.liveMe || '').trim()) { call.subMe = ''; showSub(); }
        if (call.thinking && !call.audioPlaying && !call.responding && !call.mlBusy) { call.thinking = false; call.sub = ''; showSub(); setAiTalking(false); }
        return;
      }
      call.subMe = said; showSub();
      call.log.push({ role: 'user', content: said });
      if (call.mistral) { call.hist.push({ role: 'user', content: said }); mistralSay(); }
      else respond();
    } else if (t === 'conversation.item.input_audio_transcription.failed') {
      call.awaitT = 0; if (!call.mistral) respond();
    } else if (t === 'error') {
      console.warn('[call]', ev.error && ev.error.message);
      if (/already has an active response/i.test((ev.error && ev.error.message) || '')) { call.responding = true; call.respondAt = call.respondAt || Date.now(); }
    }
  }
  // Sous-titres des appels normaux : ~3 mots au débit de parole, plus vite si la réserve grossit.
  function rtWordTick() {
    call.wordT = 0;
    if (!call || call.ended) return;
    const words = String(call.subFull || '').split(/\s+/).filter(Boolean);
    const complete = /\s$/.test(call.subFull || '') ? words.length : words.length - 1;
    if (complete - call.subShown >= WORDS_PER_STEP || (!call.responding && call.subShown < complete)) {
      call.subShown = Math.min(complete, call.subShown + WORDS_PER_STEP);
      call.sub = words.slice(0, call.subShown).join(' '); showSub();
    } else if (!call.responding && call.subShown < words.length) {
      call.subShown = words.length; call.sub = words.join(' '); showSub();
    }
    if (call.subShown < words.length || call.responding) {
      const backlog = complete - call.subShown;
      call.wordT = setTimeout(rtWordTick, backlog > 12 ? 520 : 870);
    }
  }
  function showSub() {
    const s = $('call-sub'), me = $('call-sub-me');
    if (s) { s.textContent = call.sub; s.hidden = !call.sub; s.scrollTop = s.scrollHeight; }
    if (me) {
      const listening = call.subMe === '…';
      me.textContent = call.subMe ? (listening ? Lx("🎙️ Je t'écoute…") : Lx("Toi : {0}", [call.subMe])) : '';
      me.classList.toggle('listening', listening); me.hidden = !call.subMe;
    }
  }
  // Bouche du rival et anneau du joueur pilotés par les événements de l'appel.
  function loop() {
    if (!call || call.ended) return;
    const talking = !!call.audioPlaying;
    const ava = $('call-ava');
    if (ava) {
      ava.classList.toggle('speaking', talking);
      const beat = Math.floor(performance.now() / 125);
      ava.classList.toggle('talk', talking && ((beat * 7) % 5 < 3));
    }
    call.speaking = talking;
    const cut = $('call-cut'); if (cut) cut.classList.toggle('on', talking);
    const self = $('call-self'); if (self) self.classList.toggle('speaking', !!call.userTalking && !call.muted);
    call.raf = setTimeout(loop, 125);
  }

  /* ---------- contrôles ---------- */
  function toggleMic() {
    if (!call || !call.mic) return;
    call.muted = !call.muted;
    setMicLive(!call.aiTalking);
    const b = $('call-mic'); if (b) { b.classList.toggle('off', call.muted); b.setAttribute('aria-label', call.muted ? Lx("Réactiver le micro") : Lx("Couper le micro")); }
    window.GameHaptics?.light?.();
  }
  function interrupt() {
    if (!call || !call.started) return;
    if (call.mistral) {
      const src = call.mlSrc; call.mlSrc = null;
      if (src) { src.onended = null; try { src.stop(); } catch (_) {} }
      clearTimeout(call.wordT);
      call.audioPlaying = false; call.mlBusy = false; setAiTalking(false);
      window.GameHaptics?.light?.();
      return;
    }
    send({ type: 'response.cancel' });
    send({ type: 'output_audio_buffer.clear' });
    clearTimeout(call.wordT); call.wordT = 0; call.subFull = call.sub;
    call.audioPlaying = false; call.responding = false; call.respondAt = 0;
    setAiTalking(false);
    window.GameHaptics?.light?.();
  }
  function hangUp(reason) {
    if (!call || call.ended) return;
    const c = call; c.ended = true;
    const spoke = c.started;
    cleanup();
    const s = scen; scen = null;
    if (spoke) {
      window.Auth.callEnd().catch(() => {});
      const box = $('call-end');
      if (box) {
        box.style.setProperty('--cc', c.cand.color || '#4a86ff');
        box.innerHTML = `<div class="call-end-ava"><img src="${portrait(c.cand, 0)}" alt=""></div><h2 class="call-end-title">${esc(reason === 'time' ? Lx("Temps écoulé !") : Lx("Appel terminé"))}</h2><p class="call-end-sub">${esc(Lx("⚖️ Le verdict tombe…"))}</p>`;
        setView('end');
      }
    }
    window.GameHaptics?.heavy?.();
    try { s && s.onEnd(spoke ? { log: c.log.slice(), secs: Math.max(0, c.dur - c.left), candidateId: c.cand.id, reason } : null); } catch (_) {}
  }
  function fail(msg, why) {
    cleanup();
    if (why !== 'mic') toast(msg, 4200);   // micro refusé : le jeu affiche son propre message
    const s = scen; scen = null;
    try { s && s.onEnd(null, why || 'error'); } catch (_) {}
  }
  // opts = { free, onEnd(res | null, why) } ; res = { log, secs, candidateId, reason }.
  function startScenario(candidateId, opts) {
    const cand = character(candidateId);
    if (call || !cand || !available()) { try { opts && opts.onEnd && opts.onEnd(null); } catch (_) {} return false; }
    scen = { free: !!(opts && opts.free), onEnd: (opts && opts.onEnd) || (() => {}) };
    UI().showScreen && UI().showScreen('call');
    dial(cand);
    return true;
  }
  function cleanup() {
    const c = call; if (!c) return;
    c.ended = true;
    if (c.stopRing) c.stopRing();
    clearInterval(c.timer); clearInterval(c.watchdog); clearTimeout(c.reopenT); clearTimeout(c.raf); clearTimeout(c.wordT);
    try { c.onDev && navigator.mediaDevices.removeEventListener('devicechange', c.onDev); } catch (_) {}
    try { c.dc && c.dc.close(); } catch (_) {}
    try { c.pc && c.pc.close(); } catch (_) {}
    try { c.mic && c.mic.getTracks().forEach(t => t.stop()); } catch (_) {}
    try { c.audioEl.srcObject = null; c.audioEl.remove(); } catch (_) {}
    try { c.ctx && c.ctx.close(); } catch (_) {}
    try { if (c.mlSrc) { c.mlSrc.onended = null; c.mlSrc.stop(); } } catch (_) {}
    try { c.boostCtx && c.boostCtx.close(); } catch (_) {}
    try { c.ttsCtx && c.ttsCtx.close(); } catch (_) {}
    try { if (navigator.audioSession && c.prevSession != null) navigator.audioSession.type = c.prevSession; } catch (_) {}
    try { GameAudio?.setCallActive?.(false); } catch (_) {}
    if (c.musicWasOn) { try { GameAudio.tryPlayMusic(); } catch (_) {} }
    call = null;
  }

  /* ---------- rendus ---------- */
  function renderRoom(c) {
    const room = $('call-room'); if (room) room.style.setProperty('--cc', c.color || '#4a86ff');
    $('call-ava').innerHTML = `<img class="f0" src="${portrait(c, 0)}" alt=""><img class="f1" src="${portrait(c, 1)}" alt="">`;
    $('call-name').textContent = c.name;
    $('call-party').textContent = c.party || '';
    const me = (window.GameState && GameState.get().candidate) || null;
    const self = $('call-self');
    if (self) self.innerHTML = me && UI().avatarMarkup ? UI().avatarMarkup(me) : '<span>🙂</span>';
    const t = $('call-timer'); if (t) { t.textContent = fmtClock(0); t.classList.remove('low'); }
    const b = $('call-mic'); if (b) b.classList.remove('off');
    $('call-sub').textContent = ''; $('call-sub').hidden = true;
    $('call-sub-me').textContent = ''; $('call-sub-me').hidden = true;
  }
  function setState(txt, cls) {
    const s = $('call-state'); if (s) { s.textContent = txt; s.hidden = !txt; }
    const room = $('call-room'); if (room) { room.classList.toggle('ringing', cls === 'ringing'); room.classList.toggle('live', cls === 'live'); }
  }

  /* ---------- événements ---------- */
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-call]'); if (!el) return;
    const a = el.dataset.call;
    if (a === 'mic') return toggleMic();
    if (a === 'cut') return interrupt();
    if (a === 'hangup') return hangUp('user');
  });
  // Toucher le rival pendant qu'il parle = lui couper la parole
  document.addEventListener('click', (e) => { if (call && call.speaking && e.target.closest('#call-ava')) interrupt(); });
  // App en arrière-plan / onglet caché : on raccroche
  document.addEventListener('visibilitychange', () => { if (document.hidden && call) hangUp('lost'); });

  return { available, startScenario, active: () => !!call };
})();
