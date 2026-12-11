/* ===========================================================
   BIG HEAD FOOTBALL — DUEL DE LANCER (navigateur)
   Remplace les face-à-face du moteur (GAME_DUEL, voir THEME.md « Code du jeu ») :
   - play(ctx) : duel de la frise / finale contre une star rivale (jouée par l'ordinateur) ;
   - hub(el)   : onglet Duels de la page Multijoueur (défis asynchrones entre joueurs).
   Règles et physique : theme/duel-core.js (les mêmes que le serveur).

   Le lancer : on tire vers l'arrière n'importe où sur le terrain (comme une fronde),
   la ligne pointillée montre où tomberait le ballon SANS vent ; il faut compenser le vent
   et anticiper la course du receveur. 5 lancers, cibles et vent identiques pour les deux joueurs.
   =========================================================== */
(function () {
  'use strict';
  const DC = window.DuelCore;
  if (!DC) return;
  const TC = window.THEME_CONTENT || {};
  const DT = Object.assign({
    title: 'Throwing Duel', you: 'YOU', throwN: 'Throw {n}/{total}',
    hint: 'Pull back to aim · release to throw', windLbl: 'Wind', yds: 'yds', mph: 'mph', run: 'Route',
    hits: ['PERFECT!', 'CAUGHT!', 'TIPPED', 'CLOSE'], miss: 'INCOMPLETE',
    final: 'FINAL', win: 'YOU WIN!', lose: 'YOU LOSE', tie: 'TIE GAME', next: 'See the result →', done: 'Continue →',
    noRival: 'Your score is posted. Who can beat it?',
    results: {
      win: ['Duel won!', 'You outthrew {rival}, {my} to {opp}. The highlight is already on every screen.'],
      tie: ['Dead even', '{my} to {opp}: nobody blinked. The fans want a rematch.'],
      lose: ['Duel lost', '{rival} outthrew you, {opp} to {my}. The slow-motion replay is brutal.'],
    },
    memo: 'Throwing duel vs {rival}: {my} to {opp} ({res})',
    brief: {
      description: 'A throwing duel against {rival}, live on the Hot Take Network. Same 7 throws for both of you: same targets, same wind. Best total wins the fans.',
      playerRole: 'Pull back like a slingshot to aim, release to throw. Hit the receiver in stride: the closer to the center, the more points.',
    },
    hub: {}, // textes de l'onglet Duels (voir plus bas)
  }, TC.duel || {});
  const HT = Object.assign({
    intro: 'Throw a challenge, then anyone can take it: same targets, same wind. Best score wins 🏆.',
    create: '🏈 Throw a challenge', practice: '🤖 Practice', house: 'Daily challenges', open: 'Open challenges', mine: 'My challenges',
    refresh: '↻ Refresh', empty: 'No open challenges right now. Throw the first one!', none: 'No challenges yet.',
    take: 'Take it', played: 'Played', waiting: 'Waiting for a rival…', won: 'Won', lost: 'Lost', tied: 'Tie',
    reward: '+{n} 🏆', signIn: 'Sign in to play duels.', posted: 'Challenge posted! You’ll be notified when someone takes it.',
    winToast: 'You won! +{n} 🏆', loseToast: 'Lost this one. Try another!', tieToast: 'Tie! No trophies this time.',
    by: 'by {p}', ago: { m: '{n} min ago', h: '{n} h ago', d: '{n} d ago', now: 'just now' },
    how: 'Same 7 throws for both players: targets, wind and routes. Pull back like a slingshot to aim, the dotted line shows where the ball lands without wind. Win a player challenge: +100 🏆 (they count for your club). Daily challenges: +25 🏆.',
  }, DT.hub || {});
  const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v) ? v[k] : m);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const UI = () => window.GameUI || {};
  const haptic = (k) => { try { window.GameHaptics && window.GameHaptics[k] && window.GameHaptics[k](); } catch (_) {} };
  const portrait = (c) => c ? (c.photo || (c.img ? 'theme/assets/portraits/' + c.img + '0.png' : '')) : '';
  const lastName = (n) => { const w = String(n || '').trim().split(/\s+/); return (w.length > 1 ? w.slice(1).join(' ') : w[0] || '').toUpperCase(); };

  /* ---------------------------------------------------------------
     LE JEU
     --------------------------------------------------------------- */
  let G = null;   // partie en cours

  function ensureDom() {
    let el = document.getElementById('duel-game');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'duel-game'; el.className = 'mg-duel'; el.hidden = true;
    el.innerHTML =
      '<div class="dl-top"><button class="mg-quit" type="button" aria-label="Quit">‹</button>' +
        '<div class="dl-brand">🏈 <span class="dl-title"></span></div><div class="dl-round"></div></div>' +
      '<div class="dl-board"><div class="dl-side me"><i class="dl-ava"></i><b class="dl-name"></b><span class="dl-pts">0</span></div>' +
        '<div class="dl-vs">VS</div><div class="dl-side op"><span class="dl-pts">0</span><b class="dl-name"></b><i class="dl-ava"></i></div></div>' +
      '<div class="dl-stage"><canvas class="dl-cv"></canvas>' +
        '<div class="dl-pills"><span class="dl-pill dl-wind"></span><span class="dl-pill dl-dist"></span></div>' +
        '<div class="dl-pop" hidden></div><div class="dl-hint"></div><div class="dl-end" hidden></div></div>';
    (document.getElementById('app') || document.body).appendChild(el);
    el.querySelector('.mg-quit').addEventListener('click', () => { if (G && G.onQuit) G.onQuit(); });
    const cv = el.querySelector('.dl-cv');
    cv.addEventListener('pointerdown', onDown);
    cv.addEventListener('pointermove', onMove);
    cv.addEventListener('pointerup', onUp);
    cv.addEventListener('pointercancel', () => { if (G) { G.drag = null; draw(); } });
    window.addEventListener('resize', () => { if (G && !G.el.hidden) { resize(); draw(); } });
    return el;
  }


  /* ---------------------------------------------------------------
     SONS (synthétisés, aucun fichier) : rumeur du stade, sifflet, élastique,
     lancer, réception + jingle selon les points, foule, fanfare de fin.
     Respecte les réglages « effets sonores » et leur volume du moteur.
     --------------------------------------------------------------- */
  const S = (() => {
    let ac = null, out = null, nb = null, amb = null;
    const vol = () => { const g = (window.GameAudio && GameAudio.getCfg) ? GameAudio.getCfg() : { sfx: true, sfxVol: .5 }; return g.sfx ? (g.sfxVol || 0) : 0; };
    function ctx() {
      const v = vol(); if (!v) return null;
      if (!ac) {
        const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
        try { ac = new AC(); out = ac.createGain(); out.connect(ac.destination); } catch (_) { ac = null; return null; }
        document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend().catch(() => {}); else if (G) ac.resume().catch(() => {}); });
      }
      if (ac.state !== 'running') ac.resume().catch(() => {});
      out.gain.value = v;
      return ac;
    }
    function noiseBuf(c) {
      if (nb) return nb;
      nb = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      return nb;
    }
    function env(c, g, at, v, atk, dur) {
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, v), at + atk);
      g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    }
    function tone(f, at, dur, type, v, f2) {
      const c = ctx(); if (!c) return; const t = c.currentTime + (at || 0);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type || 'square'; o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      env(c, g, t, v, .008, dur); o.connect(g).connect(out); o.start(t); o.stop(t + dur + .02);
    }
    function noise(at, dur, v, type, f0, f1, q, atk) {
      const c = ctx(); if (!c) return; const t = c.currentTime + (at || 0);
      const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      n.buffer = noiseBuf(c); n.loop = true;
      f.type = type; f.Q.value = q || 1; f.frequency.setValueAtTime(f0, t);
      if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
      env(c, g, t, v, atk || .01, dur); n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + dur + .02);
    }
    const crowd = (v, dur) => { noise(0, dur, v, 'bandpass', 700, 1100, .7, .18); noise(.05, dur * .9, v * .6, 'bandpass', 1500, 1900, 1.2, .2); };
    return {
      start() {
        const c = ctx(); if (!c) return;
        tone(2600, .15, .18, 'sine', .09); tone(2750, .15, .18, 'sine', .07);          // sifflet de l'arbitre
        tone(2600, .4, .45, 'sine', .09, 2450); tone(2750, .4, .45, 'sine', .07, 2600);
        if (amb) return;
        const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();   // rumeur du stade
        n.buffer = noiseBuf(c); n.loop = true; f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = .5;
        g.gain.setValueAtTime(0.0001, c.currentTime); g.gain.exponentialRampToValueAtTime(.05, c.currentTime + 1.2);
        n.connect(f).connect(g).connect(out); n.start(); amb = { n, g };
      },
      stop() {
        if (!amb || !ac) return;
        const { n, g } = amb; amb = null;
        try { g.gain.cancelScheduledValues(ac.currentTime); g.gain.setValueAtTime(g.gain.value, ac.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + .4); n.stop(ac.currentTime + .45); } catch (_) {}
      },
      tick(p) { tone(260 + p * 760, 0, .035, 'square', .045); },                     // élastique qui se tend
      grab() { tone(180, 0, .06, 'triangle', .12, 120); },
      whoosh(who) {
        const k = who === 'me' ? 1 : .55;
        tone(150, 0, .12, 'sine', .35 * k, 60);                                       // impulsion du lancer
        noise(0, .55, .3 * k, 'bandpass', 450, 2600, 1.4, .04);                       // souffle du ballon
      },
      land(pts, who) {
        const k = who === 'me' ? 1 : .5;
        tone(170, 0, .16, 'sine', .45 * k, 70);                                       // réception (thud)
        if (!pts) {                                                                    // raté : « wah-wah » + « aww »
          tone(330, .08, .22, 'triangle', .16 * k, 300); tone(294, .3, .45, 'triangle', .16 * k, 200);
          noise(.1, 1.1, .16 * k, 'bandpass', 650, 320, 1, .15);
          return;
        }
        const notes = pts >= 100 ? [523, 659, 784, 1047, 1319] : pts >= 70 ? [523, 659, 784, 1047] : pts >= 40 ? [523, 659, 784] : [440, 523];
        notes.forEach((f, i) => tone(f * (who === 'me' ? 1 : .75), .05 + i * .065, .14, 'square', .09 * k));
        if (pts >= 100 && who === 'me') { tone(2093, .4, .35, 'triangle', .08); tone(2637, .48, .35, 'triangle', .06); }
        crowd((pts >= 100 ? .42 : pts >= 70 ? .3 : pts >= 40 ? .18 : .1) * k, pts >= 70 ? 1.8 : 1.1);
      },
      end(res) {
        if (res === 'lose') { [392, 370, 349, 294].forEach((f, i) => tone(f, i * .22, .3, 'triangle', .14)); return; }
        const n = res === 'tie' ? [523, 523, 659] : [523, 659, 784, 1047, 784, 1047];
        n.forEach((f, i) => tone(f, i * .11, i === n.length - 1 ? .5 : .14, 'square', .1));
        if (res !== 'tie') crowd(.45, 2.4);
      },
    };
  })();

  // Projection : caméra derrière le quarterback (yards → pixels)
  const Z0 = 26;
  function proj(x, y, h) {
    const s = Z0 / (Z0 + Math.max(-Z0 + 1, y));
    return { x: G.cx + x * G.ppy * s, y: G.hY + (G.bY - G.hY) * s - (h || 0) * G.ppy * s * .9, s };
  }
  function resize() {
    const cv = G.cv, r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
    G.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    G.W = r.width; G.H = r.height; G.cx = G.W / 2; G.hY = G.H * .02; G.bY = G.H * .9; G.ppy = G.W / 17;
    G.fY = proj(0, 68).y;   // bout du terrain visible : les tribunes commencent là
  }

  function open(opts) {
    stop();
    const el = ensureDom();
    return new Promise((resolve) => {
      G = {
        el, cv: el.querySelector('.dl-cv'), opts, resolve, seed: opts.seed, rounds: DC.rounds(opts.seed),
        rivalInputs: opts.rivalInputs || null, i: 0, inputs: [], my: 0, opp: 0, phase: 'aim', drag: null, anim: null, marks: [],
        onQuit: opts.onQuit || (() => finish(null)),
      };
      G.ctx = G.cv.getContext('2d');
      el.querySelector('.dl-title').textContent = opts.title || DT.title;
      const me = el.querySelector('.dl-side.me'), op = el.querySelector('.dl-side.op');
      me.querySelector('.dl-name').textContent = DT.you;
      setAva(me.querySelector('.dl-ava'), opts.player);
      op.querySelector('.dl-name').textContent = opts.rival ? lastName(opts.rival.name) : '?';
      setAva(op.querySelector('.dl-ava'), opts.rival);
      op.style.visibility = opts.rival ? '' : 'hidden';
      el.querySelector('.dl-vs').style.visibility = opts.rival ? '' : 'hidden';
      el.querySelector('.dl-end').hidden = true; el.querySelector('.dl-pop').hidden = true;
      el.querySelector('.dl-hint').textContent = DT.hint;
      el.style.setProperty('--me', (opts.player && opts.player.color) || '#ff6a2b');
      el.style.setProperty('--op', (opts.rival && opts.rival.color) || '#e5484d');
      el.hidden = false;
      requestAnimationFrame(() => { if (!G) return; resize(); startRound(); idle(); S.start(); });
    });
  }
  function setAva(box, c) {
    const src = portrait(c);
    box.innerHTML = src ? '<img alt="" src="' + esc(src) + '">' : '<span>' + esc((c && c.face) || '🏈') + '</span>';
    box.style.setProperty('--c', (c && c.color) || '#4a6fd6');
  }
  // Visée : on redessine en continu (vent animé)
  function idle() {
    if (!G) return;
    if (G.phase !== 'fly' && G.phase !== 'end') draw();   // visée, impact, effets : le receveur court sur place
    G.idleRaf = requestAnimationFrame(idle);
  }
  function stop() {
    if (!G) return;
    if (G.anim) cancelAnimationFrame(G.anim);
    if (G.idleRaf) cancelAnimationFrame(G.idleRaf);
    S.stop();
    clearTimeout(G.wait);
    G.el.hidden = true; G = null;
  }
  function finish(summary) {
    const g = G; if (!g) return;
    stop();
    g.resolve(summary);
  }

  function startRound() {
    const r = G.rounds[G.i];
    G.phase = 'aim'; G.drag = null; G.ball = null; G.ghost = null; G.t = 0;
    G.el.querySelector('.dl-round').textContent = fill(DT.throwN, { n: G.i + 1, total: DC.THROWS });
    const w = r.wind;
    const wp = G.el.querySelector('.dl-wind');
    wp.className = 'dl-pill dl-wind ' + (w > 0 ? 'r' : w < 0 ? 'l' : 'calm') + (Math.abs(w) >= 12 ? ' strong' : '');
    wp.innerHTML = '💨 <span class="dl-wa">' + (w > 0 ? '➜' : w < 0 ? '➜' : '·') + '</span> ' + Math.abs(w) + ' <small>' + DT.mph + '</small>';
    G.el.querySelector('.dl-dist').innerHTML = '🎯 ' + Math.round(r.dist) + ' <small>' + DT.yds + '</small>';
    G.el.querySelector('.dl-hint').classList.remove('off');
    G.el.querySelector('.dl-pop').hidden = true;   // le résultat du lancer précédent disparaît
    draw();
  }

  // ---------- visée à la fronde ----------
  function aimFrom(d) {
    const dx = d.x - d.x0, dy = d.y - d.y0;
    const p = Math.max(0, Math.min(1, dy / (G.H * .42)));
    const a = Math.max(-DC.MAX_ANGLE, Math.min(DC.MAX_ANGLE, -dx / (G.W * .5) * DC.MAX_ANGLE));
    return { a, p };
  }
  function pt(e) { const r = G.cv.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function onDown(e) {
    if (!G || G.phase !== 'aim') return;
    const q = pt(e); G.drag = { x0: q.x, y0: q.y, x: q.x, y: q.y };
    try { G.cv.setPointerCapture(e.pointerId); } catch (_) {}
    G.el.querySelector('.dl-hint').classList.add('off');
    S.grab();
    draw();
  }
  function onMove(e) {
    if (!G || !G.drag) return;
    const q = pt(e); G.drag.x = q.x; G.drag.y = q.y;
    const k = aimFrom(G.drag), step = Math.round(k.p * 20);
    if (step !== G.lastStep) { G.lastStep = step; haptic('tick'); S.tick(k.p); }
    draw();
  }
  function onUp() {
    if (!G || !G.drag) return;
    const inp = aimFrom(G.drag); G.drag = null;
    if (inp.p < 0.04) { draw(); return; }          // simple tape : on ne lance pas
    haptic('light');
    const input = { a: Math.round(inp.a * 100) / 100, p: Math.round(inp.p * 1000) / 1000 };
    G.inputs.push(input);
    throwBall(input, 'me', () => {
      if (G.rivalInputs) throwBall(G.rivalInputs[G.i], 'op', nextRound, true);
      else G.wait = setTimeout(nextRound, 650);
    });
  }
  function nextRound() {
    if (!G) return;
    G.i++;
    if (G.i >= DC.THROWS) return endGame();
    G.wait = setTimeout(() => { if (G) { G.marks = []; startRound(); } }, 700);
  }

  // ---------- vol du ballon ----------
  function throwBall(input, who, done, quick) {
    const r = G.rounds[G.i], f = DC.flight(r, input), res = DC.throwResult(r, input);
    G.phase = 'fly';
    const dur = Math.max(700, f.t * (quick ? 520 : 760)), t0 = performance.now();
    const apex = 2 + f.range * .22;
    S.whoosh(who);
    const step = (now) => {
      if (!G) return;
      const u = Math.min(1, (now - t0) / dur);
      G.t = f.t * u;
      // trajectoire courbée par le vent (dérive en u²)
      const x = Math.tan(f.a * Math.PI / 180) * f.range * u + f.windDrift * u * u;
      G.ball = { x, y: f.range * u, h: 4 * apex * u * (1 - u), who };
      G.trail = (G.trail || []).concat([proj(x, f.range * u, G.ball.h)]).slice(-10);
      draw();
      if (u < 1) { G.anim = requestAnimationFrame(step); return; }
      G.phase = 'land'; G.ball = null; G.trail = []; G.marks.push({ x: res.x, y: res.y, who, pts: res.pts });
      burst(res, who);
      if (who === 'me') { G.my += res.pts; bump('.dl-side.me', G.my); } else { G.opp += res.pts; bump('.dl-side.op', G.opp); }
      popText(res.pts, who);
      if (res.pts >= 70) { const i = DC.RING_PTS.indexOf(res.pts); G.jumbo = { t: performance.now(), text: (DT.hits[i] || '').replace(/[!.]+$/, '').toUpperCase() + '!', sub: '+' + res.pts }; G.cheer = performance.now() + 1500; }
      S.land(res.pts, who);
      if (who === 'me') haptic(res.pts >= 70 ? 'success' : (res.pts ? 'medium' : 'error'));
      draw();
      G.wait = setTimeout(done, who === 'me' ? 900 : 800);
    };
    G.anim = requestAnimationFrame(step);
  }
  // Effets arcade à l'impact : confettis (plus il y a de points, plus ça pète) + secousse sur un 100
  function burst(res, who) {
    const p = proj(res.x, res.y), n = res.pts >= 100 ? 46 : res.pts >= 70 ? 30 : res.pts ? 16 : 8;
    const cols = res.pts ? (who === 'me' ? ['#ffd23f', '#ffffff', '#ff6a2b', (G.opts.player && G.opts.player.color) || '#ff6a2b'] : [opColor(), '#ffffff']) : ['#7a5a3a', '#9a7a52'];
    G.fx = G.fx || [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = (res.pts ? 2.5 : 1.2) + Math.random() * (res.pts >= 70 ? 5 : 3);
      G.fx.push({ x: p.x, y: p.y - 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .7 - (res.pts ? 3 : 1.5), life: 1, c: cols[i % cols.length], r: 2 + Math.random() * 3 });
    }
    if (res.pts) G.fx.push({ ring: true, x: p.x, y: p.y, r0: DC.RINGS[0] * G.ppy * p.s, life: 1, c: res.pts >= 70 ? '#ffd23f' : '#ffffff' });
    if (res.pts >= 100 && who === 'me') G.shake = 14;
    else if (res.pts >= 70 && who === 'me') G.shake = 6;
  }
  function drawFx(c) {
    if (!G.fx || !G.fx.length) return;
    G.fx = G.fx.filter((f) => (f.life -= f.ring ? .035 : .022) > 0);
    G.fx.forEach((f) => {
      c.globalAlpha = Math.max(0, f.life);
      if (f.ring) { const k = 1 - f.life, rx = f.r0 + k * G.W * .22; c.lineWidth = 5 * f.life + 1; c.strokeStyle = f.c; c.beginPath(); c.ellipse(f.x, f.y, rx, rx * .42, 0, 0, Math.PI * 2); c.stroke(); return; }
      f.x += f.vx; f.y += f.vy; f.vy += .22;
      c.fillStyle = f.c; c.fillRect(f.x - f.r / 2, f.y - f.r / 2, f.r, f.r);
    });
    c.globalAlpha = 1;
  }
  function bump(sel, v) { const n = G.el.querySelector(sel + ' .dl-pts'); n.textContent = v; n.classList.remove('bump'); void n.offsetWidth; n.classList.add('bump'); }
  function popText(pts, who) {
    const p = G.el.querySelector('.dl-pop');
    const i = DC.RING_PTS.indexOf(pts);
    const name = who === 'me' ? '' : lastName(G.opts.rival && G.opts.rival.name) + ' · ';
    p.textContent = name + (i >= 0 ? DT.hits[i] + ' +' + pts : DT.miss);
    p.className = 'dl-pop ' + who + (pts >= 70 ? ' big' : (pts ? '' : ' miss'));
    p.hidden = false;
  }

  // ---------- fin ----------
  function endGame() {
    G.phase = 'end';
    const rival = !!G.opts.rival && !!G.rivalInputs;
    const res = !rival ? null : (G.my > G.opp ? 'win' : (G.my === G.opp ? 'tie' : 'lose'));
    const box = G.el.querySelector('.dl-end');
    box.innerHTML = '<div class="dl-end-k">' + DT.final + '</div>' +
      '<div class="dl-end-sc"><b>' + G.my + '</b>' + (rival ? '<i>–</i><b class="op">' + G.opp + '</b>' : '') + '</div>' +
      '<div class="dl-end-t ' + (res || '') + '">' + (res ? DT[res] : esc(DT.noRival)) + '</div>' +
      '<button type="button" class="mgm-next dl-next">' + (G.opts.nextLabel || DT.next) + '</button>';
    box.hidden = false;
    G.el.querySelector('.dl-pop').hidden = true;
    if (res === 'win') haptic('success'); else if (res === 'lose') haptic('error');
    S.end(res || 'win');
    S.stop();
    box.querySelector('.dl-next').addEventListener('click', () => {
      if (!G) return;   // double appui : le duel est déjà fermé
      haptic('light');
      finish({ inputs: G.inputs.slice(), my: G.my, opp: rival ? G.opp : null, result: res });
    });
  }

  /* ---------- dessin du terrain ---------- */
  function draw() {
    if (!G || !G.ctx) return;
    const c = G.ctx, W = G.W, H = G.H, r = G.rounds[Math.min(G.i, DC.THROWS - 1)];
    c.clearRect(0, 0, W, H);
    c.save();
    if (G.shake > 0) { c.translate((Math.random() - .5) * G.shake, (Math.random() - .5) * G.shake); G.shake = G.shake > .5 ? G.shake * .86 : 0; }
    // ciel de nuit + tribunes
    const fY = G.fY, sky = fY * .3;
    let g = c.createLinearGradient(0, 0, 0, sky);
    g.addColorStop(0, '#060a1c'); g.addColorStop(1, '#1b2550'); c.fillStyle = g; c.fillRect(0, 0, W, sky + 2);
    if (STAD.ready) stadium(c, W, fY);
    else {
    c.fillStyle = '#20263a'; c.fillRect(0, sky, W, fY - sky);
    const rr = DC.rng('crowd');
    for (let y = sky + 2; y < fY - 6; y += 5) for (let x = (Math.round(y) % 2) * 3; x < W; x += 6) { c.fillStyle = ['#f4f6fb', '#e5484d', '#ffd23f', '#3b82f6', '#ff6a2b', '#2a2f40'][(rr() * 6) | 0]; c.globalAlpha = .55; c.fillRect(x, y, 4, 3); }
    c.globalAlpha = 1;
    c.fillStyle = '#ff6a2b'; c.fillRect(0, fY - 5, W, 5);
    [W * .08, W * .92].forEach((x) => { const lg = c.createRadialGradient(x, sky * .5, 2, x, sky * .5, 46); lg.addColorStop(0, 'rgba(255,247,214,.85)'); lg.addColorStop(1, 'rgba(255,247,214,0)'); c.fillStyle = lg; c.fillRect(x - 50, 0, 100, sky * 1.2); });
    }
    // pelouse
    c.fillStyle = '#2f7d3b'; c.fillRect(0, fY, W, H - fY);
    for (let y = 0; y < 68; y += 10) { const a = proj(0, y), b = proj(0, Math.min(68, y + 5)); c.fillStyle = '#358a42'; c.fillRect(0, b.y, W, a.y - b.y); }
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.fillStyle = 'rgba(255,255,255,.7)';
    for (let y = 0; y <= 65; y += 5) {
      const a = proj(-40, y), b = proj(40, y);
      c.lineWidth = y % 10 === 0 ? 2 : 1; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      if (y % 10 === 0 && y > 0) { const n = proj(-8.5, y), s = n.s; c.font = '800 ' + Math.max(8, 16 * s * 1.6) + 'px Inter, sans-serif'; c.textAlign = 'center'; c.fillText(String(y), n.x, n.y - 3 * s); const m = proj(8.5, y); c.fillText(String(y), m.x, m.y - 3 * s); }
    }
    windFx(c, W, H, fY, sky, r.wind);
    // cibles + receveur
    if (G.phase !== 'end') {
      const tg = DC.targetAt(r, G.t || 0);
      // cible façon arcade : anneaux pleins rouge/blanc, cœur jaune qui pulse
      const fills = ['#ffd23f', '#e5484d', '#f4f6fb', '#e5484d'], pulse = 1 + .06 * Math.sin(performance.now() / 160);
      const tp = proj(tg.x, tg.y);
      c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(tp.x, tp.y + 3, DC.RINGS[3] * G.ppy * tp.s + 3, (DC.RINGS[3] * G.ppy * tp.s + 3) * .42, 0, 0, Math.PI * 2); c.fill();
      for (let k = DC.RINGS.length - 1; k >= 0; k--) {
        const rx = DC.RINGS[k] * G.ppy * tp.s * (k === 0 ? pulse : 1), ry = rx * .42;
        c.beginPath(); c.ellipse(tp.x, tp.y, rx, ry, 0, 0, Math.PI * 2);
        c.globalAlpha = k === 0 ? .95 : .78; c.fillStyle = fills[k]; c.fill(); c.globalAlpha = 1;
        c.lineWidth = 2.5; c.strokeStyle = '#0a1220'; c.stroke();
      }
      receiver(c, tp);
      // course du receveur, par-dessus lui (flèche = où il sera quand le ballon arrive)
      if ((r.drift || r.weave || r.vy) && G.phase === 'aim') {
        const T = DC.arrive(r).t, pts = [];   // sa course pendant le vol d'un ballon lancé jusqu'à lui
        for (let t = 0; t <= T + 1e-6; t += T / 24) { const q = DC.targetAt(r, t); pts.push(proj(q.x, q.y)); }
        c.setLineDash([8, 6]); c.strokeStyle = '#ffffff'; c.lineWidth = 3.5; c.beginPath();
        pts.forEach((q, i) => { if (i) c.lineTo(q.x, q.y); else c.moveTo(q.x, q.y); }); c.stroke(); c.setLineDash([]);
        const b = pts[pts.length - 1], a2 = pts[pts.length - 3], dir = Math.sign(b.x - a2.x) || 1;
        c.fillStyle = '#ffffff'; c.strokeStyle = '#0a1220'; c.lineWidth = 2.5; c.lineJoin = 'round'; c.beginPath(); c.moveTo(b.x + dir * 18, b.y); c.lineTo(b.x - dir * 4, b.y - 12); c.lineTo(b.x - dir * 4, b.y + 12); c.closePath(); c.stroke(); c.fill();
      }
    }
    // impacts de la manche
    G.marks.forEach((m) => { const p = proj(m.x, m.y); dot(c, p, m.who === 'me' ? '#ffffff' : opColor(), m.pts ? 1 : .6); });
    // visée : ligne pointillée jusqu'au point d'impact sans vent
    if (G.drag) {
      const k = aimFrom(G.drag);
      if (k.p >= .04) {
        const range = DC.MIN_YDS + k.p * (DC.MAX_YDS - DC.MIN_YDS), lx = range * Math.tan(k.a * Math.PI / 180);
        c.setLineDash([3, 6]); c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 2.5; c.beginPath();
        for (let u = 0; u <= 1.0001; u += .05) { const p = proj(lx * u, range * u, 4 * (2 + range * .22) * u * (1 - u)); if (u === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); }
        c.stroke(); c.setLineDash([]);
        const q = proj(lx, range); c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); c.moveTo(q.x - 6, q.y - 4); c.lineTo(q.x + 6, q.y + 4); c.moveTo(q.x + 6, q.y - 4); c.lineTo(q.x - 6, q.y + 4); c.stroke();
        // jauge de puissance + élastique
        c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 2; c.beginPath(); c.moveTo(G.drag.x0, G.drag.y0); c.lineTo(G.drag.x, G.drag.y); c.stroke();
        const bx = W - 18, bh = H * .38, by = H * .5;
        c.fillStyle = 'rgba(10,18,32,.6)'; c.fillRect(bx - 5, by, 10, bh);
        const pg = c.createLinearGradient(0, by + bh, 0, by); pg.addColorStop(0, '#4fd18b'); pg.addColorStop(.6, '#ffd23f'); pg.addColorStop(1, '#e5484d');
        c.fillStyle = pg; c.fillRect(bx - 5, by + bh * (1 - k.p), 10, bh * k.p);
        c.font = '800 11px Inter, sans-serif'; c.textAlign = 'right'; c.fillStyle = '#fff'; c.fillText(Math.round(range) + ' ' + DT.yds, bx - 9, by + bh * (1 - k.p) + 4);
      }
    }
    // le ballon (au départ dans les mains du QB, puis en vol avec son ombre)
    if (G.ball) {
      const sh = proj(G.ball.x, G.ball.y), p = proj(G.ball.x, G.ball.y, G.ball.h);
      (G.trail || []).forEach((q, i, a) => { const k = (i + 1) / a.length; c.globalAlpha = k * .5; c.fillStyle = G.ball.who === 'op' ? opColor() : '#ffd23f'; c.beginPath(); c.arc(q.x, q.y, Math.max(2, 9 * q.s * k), 0, Math.PI * 2); c.fill(); });
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(sh.x, sh.y, 14 * sh.s, 5.5 * sh.s, 0, 0, Math.PI * 2); c.fill();
      ball(c, p.x, p.y, Math.max(.9, p.s * 2.2), G.ball.who === 'op');
    } else if (G.phase === 'aim') {
      const p = proj(0, 0, 1.2); ball(c, p.x, p.y, 1.7, false);
    }
    drawFx(c);
    c.restore();
  }
  // Vent : traînées qui filent sur la pelouse (nombre, vitesse et longueur selon la force)
  // et manche à air au milieu des tribunes, avec la force en mph.
  function windFx(c, W, H, fY, sky, wind) {
    const now = performance.now(), aw = Math.abs(wind || 0), d = Math.sign(wind || 0) || 1;
    if (aw) {
      const n = Math.round(6 + aw * 1.2), speed = 70 + aw * 20, len = 30 + aw * 4, span = W + len + 60, al = Math.min(.85, .45 + aw * .025);
      c.lineCap = 'round'; c.lineWidth = 3;
      for (let i = 0; i < n; i++) {
        const fy = fY + 14 + ((i * 0.618) % 1) * (H * .84 - fY - 14);
        let x = (((i * 0.377) % 1) * span + now / 1000 * speed * (0.85 + (i % 3) * .12)) % span;
        x = wind > 0 ? x - len - 30 : W + 30 - x;      // x = queue de la traînée, x + d·len = tête
        const g = c.createLinearGradient(x, 0, x + d * len, 0);
        g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(255,255,255,' + al.toFixed(2) + ')');
        c.strokeStyle = g; c.beginPath(); c.moveTo(x, fy); c.lineTo(x + d * len, fy); c.stroke();
      }
      c.lineCap = 'butt';
    }
    // manche à air
    const px = STAD.ready ? W * .17 : W / 2, top = sky + 6, bot = fY - 3, L = Math.min(W * .32, 26 + aw * 4.2);
    c.fillStyle = 'rgba(10,18,32,.55)'; c.fillRect(px - 2.5, top - 2, 5, bot - top + 2);
    c.fillStyle = '#d7dce4'; c.fillRect(px - 1.5, top, 3, bot - top);
    const ang = Math.max(0, 1 - aw / 7) * 1.3;                 // calme : elle pend ; fort : à l'horizontale
    const ux = d * Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux * d;
    for (let k = 0; k < 5; k++) {
      const t0 = k / 5, t1 = (k + 1) / 5, w0 = 7 - t0 * 3, w1 = 7 - t1 * 3;
      const wob = (t) => Math.sin(now / (130 - Math.min(70, aw * 4)) - t * 5) * (0.6 + aw * .09) * t * 3;
      const P = (t, w, sgn) => [px + ux * L * t + nx * (w * sgn + wob(t)), top + 4 + uy * L * t + ny * (w * sgn + wob(t)) * d];
      const a = P(t0, w0, -1), b = P(t1, w1, -1), e = P(t1, w1, 1), f = P(t0, w0, 1);
      c.fillStyle = k % 2 ? '#ffffff' : '#ff6a2b'; c.strokeStyle = '#2a1208'; c.lineWidth = 1;
      c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.lineTo(e[0], e[1]); c.lineTo(f[0], f[1]); c.closePath(); c.fill(); c.stroke();
    }
    // force du vent, sous la manche
    const label = aw ? aw + ' ' + DT.mph.toUpperCase() : '0 ' + DT.mph.toUpperCase();
    c.font = '900 13px Inter, sans-serif'; c.textAlign = 'center';
    const tw = c.measureText(label).width + 14, ly = bot - 6;
    c.fillStyle = 'rgba(10,18,32,.82)'; c.fillRect(px - tw / 2, ly - 13, tw, 18);
    c.fillStyle = aw >= 12 ? '#ffd23f' : '#ffffff'; c.fillText(label, px, ly);
  }
  const opColor = () => (G.opts.rival && G.opts.rival.color) || '#e5484d';
  function dot(c, p, col, a) { c.globalAlpha = a; c.fillStyle = col; c.strokeStyle = '#0a1220'; c.lineWidth = 2; c.beginPath(); c.arc(p.x, p.y, Math.max(3, 7 * p.s), 0, Math.PI * 2); c.fill(); c.stroke(); c.globalAlpha = 1; }
  function ball(c, x, y, s, ghost) {
    c.save(); c.translate(x, y); c.rotate(-.5); c.scale(s, s);
    c.fillStyle = ghost ? opColor() : '#7b4223'; c.strokeStyle = '#2a1208'; c.lineWidth = 1.5;
    c.beginPath(); c.ellipse(0, 0, 13, 8, 0, 0, Math.PI * 2); c.fill(); c.stroke();
    c.strokeStyle = '#f4f1ea'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-5, 0); c.lineTo(5, 0); for (let i = -3; i <= 3; i += 2) { c.moveTo(i, -2); c.lineTo(i, 2); } c.stroke();
    c.restore();
  }
  // Stade (image générée par Grok) : posé « cover », muret orange calé sur le bord du terrain.
  // Par-dessus : écran géant en direct, flashs d'appareils photo, halo des projecteurs.
  const STAD = { img: null, ready: false, flash: [] };
  const JUMBO = { x0: 476 / 1280, x1: 804 / 1280, y0: 226 / 682, y1: 371 / 682 };   // écran dans l'image
  (() => { const im = new Image(); im.onload = () => { STAD.img = im; STAD.ready = true; }; im.src = 'theme/assets/duel/stadium.jpg'; })();
  function stadium(c, W, fY) {
    const im = STAD.img, k = Math.max(W / im.width, fY / im.height), dw = im.width * k, dh = im.height * k;
    const ox = (W - dw) / 2, oy = fY - dh, now = performance.now();
    c.fillStyle = '#060a1c'; c.fillRect(0, 0, W, fY);
    c.drawImage(im, ox, oy, dw, dh);
    // halo des projecteurs qui respire
    const glow = .35 + .12 * Math.sin(now / 700);
    [[.035, .2], [.965, .2]].forEach(([u, v]) => {
      const x = ox + u * dw, y = oy + v * dh, rad = dw * .09, lg = c.createRadialGradient(x, y, 1, x, y, rad);
      lg.addColorStop(0, 'rgba(255,250,225,' + glow.toFixed(2) + ')'); lg.addColorStop(1, 'rgba(255,250,225,0)');
      c.fillStyle = lg; c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    });
    // flashs d'appareils photo dans la foule (plus nombreux juste après un beau lancer)
    const rate = G && G.cheer > now ? .9 : .25;
    if (Math.random() < rate) STAD.flash.push({ x: Math.random() * W, y: oy + dh * (.52 + Math.random() * .4), t: now });
    STAD.flash = STAD.flash.filter((f) => now - f.t < 220);
    STAD.flash.forEach((f) => {
      const a = 1 - (now - f.t) / 220, r = 1.5 + 3 * a;
      c.globalAlpha = a; c.fillStyle = '#ffffff';
      c.fillRect(f.x - r, f.y - .75, r * 2, 1.5); c.fillRect(f.x - .75, f.y - r, 1.5, r * 2);
    });
    c.globalAlpha = 1;
    // écran géant : lancer en cours + scores, ou message après un beau lancer
    if (!G) return;
    const jx = ox + JUMBO.x0 * dw, jy = oy + JUMBO.y0 * dh, jw = (JUMBO.x1 - JUMBO.x0) * dw, jh = (JUMBO.y1 - JUMBO.y0) * dh;
    if (jy + jh < 4) return;
    c.save(); c.beginPath(); c.rect(jx, jy, jw, jh); c.clip();
    c.fillStyle = 'rgba(8,12,28,.55)'; c.fillRect(jx, jy, jw, jh);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const big = G.jumbo && now - G.jumbo.t < 1600;
    if (big) {
      const blink = Math.floor((now - G.jumbo.t) / 160) % 2;
      c.font = '700 ' + Math.round(jh * .36) + "px Silkscreen, monospace";
      c.fillStyle = blink ? '#ffd23f' : '#ffffff';
      c.fillText(G.jumbo.text, jx + jw / 2, jy + jh * .42);
      c.font = '700 ' + Math.round(jh * .2) + "px Silkscreen, monospace"; c.fillStyle = '#ff6a2b';
      c.fillText(G.jumbo.sub, jx + jw / 2, jy + jh * .76);
    } else {
      c.font = '700 ' + Math.round(jh * .17) + "px Silkscreen, monospace"; c.fillStyle = '#9fb0d0';
      c.fillText(fill(DT.throwN, { n: Math.min(G.i + 1, DC.THROWS), total: DC.THROWS }).toUpperCase(), jx + jw / 2, jy + jh * .2);
      c.font = '700 ' + Math.round(jh * .34) + "px Silkscreen, monospace";
      const me = (G.opts.player && G.opts.player.color) || '#ff6a2b';
      if (G.opts.rival) {
        c.fillStyle = me; c.fillText(String(G.my), jx + jw * .27, jy + jh * .6);
        c.fillStyle = '#ffffff'; c.fillText('-', jx + jw / 2, jy + jh * .6);
        c.fillStyle = opColor(); c.fillText(String(G.opp), jx + jw * .73, jy + jh * .6);
      } else { c.fillStyle = me; c.fillText(String(G.my), jx + jw / 2, jy + jh * .6); }
    }
    // trame de pixels de l'écran
    c.fillStyle = 'rgba(0,0,0,.18)'; for (let y = jy; y < jy + jh; y += 3) c.fillRect(jx, y, jw, 1);
    c.restore();
  }

  // Receveur : planche de 4 images (générée par Grok, maillot vert recoloré aux couleurs du joueur)
  const RCV = { img: null, ready: false, tinted: {} };
  (() => { const im = new Image(); im.onload = () => { RCV.img = im; RCV.ready = true; }; im.src = 'theme/assets/duel/receiver.png'; })();
  function rcvSheet(col) {
    if (RCV.tinted[col]) return RCV.tinted[col];
    const im = RCV.img, cv = document.createElement('canvas'); cv.width = im.width; cv.height = im.height;
    const x = cv.getContext('2d'); x.drawImage(im, 0, 0);
    const m = /^#?([0-9a-f]{6})$/i.exec(col || ''), n = m ? parseInt(m[1], 16) : 0xff6a2b, tr = n >> 16, tg = (n >> 8) & 255, tb = n & 255;
    const d = x.getImageData(0, 0, cv.width, cv.height), a = d.data;
    for (let i = 0; i < a.length; i += 4) {
      if (!a[i + 3]) continue;
      const r = a[i], g = a[i + 1], b = a[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (g === mx && g - Math.max(r, b) > 40 && (mx - mn) / mx > .35) {          // vert du maillot et des chaussettes
        const k = Math.min(1.35, g / 205);                                       // garde les ombres et reflets
        a[i] = Math.min(255, tr * k); a[i + 1] = Math.min(255, tg * k); a[i + 2] = Math.min(255, tb * k);
      }
    }
    x.putImageData(d, 0, 0);
    return (RCV.tinted[col] = cv);
  }
  function receiver(c, p) {
    if (RCV.ready) {
      const sheet = rcvSheet((G.opts.player && G.opts.player.color) || '#ff6a2b');
      const fw = sheet.width / 4, fh = sheet.height, now = performance.now();
      const run = G.phase !== 'end', f = run ? Math.floor(now / 120) % 4 : 0;
      const h = Math.max(.8, p.s) * 3 * 54, w = fw * h / fh;
      const bob = run ? Math.abs(Math.sin(now / 120 * Math.PI / 2)) * h * .025 : 0;
      c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.ellipse(p.x, p.y + 1, w * .32, w * .1, 0, 0, Math.PI * 2); c.fill();
      const sm = c.imageSmoothingEnabled; c.imageSmoothingEnabled = false;
      c.drawImage(sheet, f * fw, 0, fw, fh, Math.round(p.x - w / 2), Math.round(p.y - h - bob + h * .02), Math.round(w), Math.round(h));
      c.imageSmoothingEnabled = sm;
      return;
    }
    const s = Math.max(.8, p.s) * 3, col = (G.opts.player && G.opts.player.color) || '#ff6a2b', R = (x, y, w, h, f) => { c.fillStyle = f; c.fillRect(p.x + x * s, p.y + y * s, w * s, h * s); };
    R(-6, -40, 12, 10, '#c9ced6'); R(-5, -39, 10, 8, col);                // casque
    R(-9, -30, 18, 6, col); R(-7, -24, 14, 10, col); R(-3, -27, 6, 5, '#fff');   // maillot + numéro
    R(-11, -36, 3, 9, col); R(8, -36, 3, 9, col); R(-11, -38, 3, 3, '#c98e62'); R(8, -38, 3, 3, '#c98e62');   // bras levés
    R(-6, -14, 12, 6, '#eceef2'); R(-6, -8, 4, 8, '#eceef2'); R(2, -8, 4, 8, '#eceef2'); R(-7, 0, 5, 2, '#0b0b0f'); R(2, 0, 5, 2, '#0b0b0f');
  }

  /* ---------------------------------------------------------------
     DUEL DE LA FRISE (contre une star jouée par l'ordinateur)
     --------------------------------------------------------------- */
  function skillFor(ctx) {
    if (ctx.finale) return 0.66;
    const day = Number(ctx.node && ctx.node.day) || 150;
    return Math.max(0.3, Math.min(0.62, 0.3 + (300 - day) / 300 * 0.32));
  }
  function play(ctx) {
    const rival = ctx.opponent || {};
    const seed = 'tl|' + (ctx.seed || Date.now());
    const rivalInputs = DC.bot(seed, skillFor(ctx), rival.id || rival.name);
    return open({
      seed, player: ctx.player, rival, rivalInputs,
      title: ctx.finale ? ((TC.finale && TC.finale.title) || DT.title) : DT.title,
      onQuit: () => UI().askAbort && UI().askAbort(),
    }).then((s) => {
      if (!s) return null;
      const margin = s.my - s.opp, up = ctx.stakeUp || 12, down = ctx.stakeDown || 24;
      const popDelta = s.result === 'win' ? Math.round(up * (0.55 + 0.45 * Math.min(1, margin / 150)))
        : s.result === 'tie' ? 2 : -Math.round(down * (0.3 + 0.7 * Math.min(1, -margin / 150)));
      const v = { rival: rival.name || '', my: s.my, opp: s.opp, res: s.result };
      const R = DT.results[s.result] || ['', ''];
      return { popDelta, title: fill(R[0], v), narrative: fill(R[1], v), memo: fill(DT.memo, v) };
    });
  }

  /* ---------------------------------------------------------------
     ONGLET DUELS (page Multijoueur) : défis asynchrones
     --------------------------------------------------------------- */
  const api = (m, p, b) => window.Auth.theme(m, 'duel/' + p, b);
  let hubEl = null, hubData = null, busy = false;
  function myStar() {
    const c = (window.GameState && GameState.get && GameState.get().candidate) || null;
    return c ? { id: c.id, name: c.name, img: c.img || null, photo: c.photo || null, color: c.color || null, face: c.face } : { name: DT.you, face: '🏈' };
  }
  function ago(t) {
    const m = Math.round((Date.now() - (t || 0)) / 60000);
    if (m < 1) return HT.ago.now; if (m < 60) return fill(HT.ago.m, { n: m });
    const h = Math.round(m / 60); return h < 24 ? fill(HT.ago.h, { n: h }) : fill(HT.ago.d, { n: Math.round(h / 24) });
  }
  function ava(p) { const src = portrait(p); return '<i class="dl-hub-ava" style="--c:' + esc((p && p.color) || '#4a6fd6') + '">' + (src ? '<img alt="" src="' + esc(src) + '">' : '🏈') + '</i>'; }
  function cardHTML(x, kind) {
    const p = x.p1 || x.rival || {};
    const sub = kind === 'house' ? '' : (p.pseudo ? fill(HT.by, { p: esc(p.pseudo) }) + ' · ' : '') + esc(ago(x.at));
    let right;
    if (kind === 'mine') {
      right = x.status === 'open' ? '<span class="dl-hub-tag wait">' + HT.waiting + '</span>'
        : '<span class="dl-hub-tag ' + x.result + '">' + (x.result === 'win' ? HT.won : x.result === 'lose' ? HT.lost : HT.tied) + ' · ' + x.my + '–' + x.opp + '</span>';
    } else if (x.done) right = '<span class="dl-hub-tag ' + (x.done.result || '') + '">' + HT.played + (x.done.my != null ? ' · ' + x.done.my + '–' + x.done.opp : '') + '</span>';
    else right = '<button type="button" class="btn-a mini dl-take" data-duel-take="' + esc(x.id) + '">' + HT.take + ' <small>' + fill(HT.reward, { n: x.reward }) + '</small></button>';
    const name = kind === 'mine' ? (x.rival ? esc(x.rival.name) : esc(myStar().name)) : esc(p.name || '');
    return '<div class="dl-hub-card">' + ava(kind === 'mine' ? (x.rival || myStar()) : p) + '<div class="dl-hub-txt"><b>' + name + '</b><small>' + sub + '</small></div>' + right + '</div>';
  }
  function renderHub() {
    if (!hubEl) return;
    const d = hubData;
    const tro = (d && typeof d.trophies === 'number') ? d.trophies : ((UI().getUser && UI().getUser() && UI().getUser().trophies) || 0);
    let h = '<div class="mp-chips"><div class="mp-chip"><span class="mp-chip-ico">🏆</span><span id="mp-trophies">' + tro + '</span></div>' +
      '<button class="mp-chip mp-chip-info" data-duel="how" aria-label="How it works">ℹ️</button></div>' +
      '<div class="mp-hub dl-hub"><p class="mp-hub-note">' + HT.intro + '</p>' +
      '<button class="btn btn-primary mp-create-btn" data-duel="create"><span class="btn-label btn-label-center">' + HT.create + '</span></button>' +
      '<button class="btn mp-bot-btn" data-duel="practice"><span class="btn-label btn-label-center">' + HT.practice + '</span></button>';
    if (!d) h += '<p class="mp-empty"><span class="spinner spinner-sm"></span></p>';
    else if (d.error) h += '<p class="mp-empty">' + esc(d.error) + '</p>';
    else {
      h += '<div class="mp-lobby-head"><span>' + HT.house + '</span></div><div class="dl-hub-list">' + d.house.map(x => cardHTML(x, 'house')).join('') + '</div>';
      h += '<div class="mp-lobby-head"><span>' + HT.open + '</span><button class="btn-a mini" data-duel="refresh">' + HT.refresh + '</button></div>' +
        '<div class="dl-hub-list">' + (d.open.length ? d.open.map(x => cardHTML(x, 'open')).join('') : '<p class="mp-empty">' + HT.empty + '</p>') + '</div>';
      h += '<div class="mp-lobby-head" id="dl-mine"><span>' + HT.mine + '</span></div>' +
        '<div class="dl-hub-list">' + (d.mine.length ? d.mine.map(x => cardHTML(x, 'mine')).join('') : '<p class="mp-empty">' + HT.none + '</p>') + '</div>';
    }
    h += '</div>';
    hubEl.innerHTML = h;
  }
  async function loadHub() {
    try { hubData = await api('GET', 'lobby'); }
    catch (e) { hubData = { error: e.status === 401 ? HT.signIn : e.message }; }
    renderHub();
  }
  function hub(el) {
    hubEl = el;
    if (!el.dataset.duelBound) {
      el.dataset.duelBound = '1';
      el.addEventListener('click', onHubClick);
    }
    renderHub(); loadHub();
  }
  async function onHubClick(e) {
    const b = e.target.closest('[data-duel],[data-duel-take]'); if (!b || busy) return;
    haptic('light');
    const a = b.dataset.duel;
    if (a === 'refresh') { hubData = null; renderHub(); return loadHub(); }
    if (a === 'how') { UI().toast && UI().toast(HT.how, 7000); return; }
    if (a === 'practice') {
      busy = true;
      const seed = 'practice|' + Date.now(), ids = (window.GAME_DATA && GAME_DATA.candidates || []).filter(c => !c.exclusive);
      const rival = ids[Math.floor(Math.random() * ids.length)] || null;
      await open({ seed, player: myStar(), rival, rivalInputs: rival ? DC.bot(seed, 0.5, rival.id) : null, title: HT.practice.replace(/^\S+\s/, ''), nextLabel: DT.done, onQuit: () => finish(null) });
      busy = false; return;
    }
    busy = true;
    try {
      if (a === 'create') {
        const st = await api('POST', 'new', { who: myStar() });
        const s = await open({ seed: st.seed, player: myStar(), rival: null, title: DT.title, nextLabel: DT.done, onQuit: () => finish(null) });
        if (s) { await api('POST', 'submit', { id: st.id, inputs: s.inputs, who: myStar() }); UI().toast && UI().toast(HT.posted, 3500); }
      } else if (b.dataset.duelTake) {
        const st = await api('POST', 'accept', { id: b.dataset.duelTake });
        const s = await open({ seed: st.seed, player: myStar(), rival: st.rival, rivalInputs: st.rivalInputs, title: DT.title, nextLabel: DT.done, onQuit: () => finish(null) });
        // abandon : pas d'envoi, le défi ne peut plus être retenté (une seule tentative)
        const inputs = s ? s.inputs : null;
        if (inputs) {
          const r = await api('POST', 'submit', { id: st.id, inputs, who: myStar() });
          const u = UI().getUser && UI().getUser(); if (u && typeof r.trophies === 'number') u.trophies = r.trophies;
          UI().toast && UI().toast(r.result === 'win' ? fill(HT.winToast, { n: r.gain }) : r.result === 'tie' ? HT.tieToast : HT.loseToast, 3200);
          if (r.result === 'win') setTimeout(() => { const chip = document.getElementById('mp-trophies'); if (chip && UI().rewardBurst) UI().rewardBurst(chip.closest('.mp-chip'), '🏆', 12); }, 400);
        }
      }
    } catch (err) { UI().toast && UI().toast(err.status === 401 ? HT.signIn : err.message, 3200); }
    busy = false;
    UI().showScreen && UI().showScreen('multiplayer');
    hubData = null; renderHub(); loadHub();
  }
  function history() {
    const sw = document.querySelector('[data-screen="multiplayer"] [data-mpsw="debats"]');
    if (sw) sw.click();
    setTimeout(() => { const m = document.getElementById('dl-mine'); if (m) m.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 400);
  }

  // Textes du briefing (le scénario « sc-debate » décrit un débat, gardé pour les dialogues sans star)
  function brief(sc) {
    const rival = (sc && sc.npc && sc.npc.name) || 'your rival';
    return { description: fill(DT.brief.description, { rival }), playerRole: fill(DT.brief.playerRole, { rival }) };
  }
  window.GAME_DUEL = { play, stop, hub, history, open, brief, rounds: DC.THROWS, arcade: { emoji: '🏈', label: DT.title } };
})();
