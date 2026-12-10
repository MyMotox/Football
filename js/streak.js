/* ===========================================================
   SÉRIE DE JOURS (façon Duolingo)
   - La série gagne +1 au PREMIER SCÉNARIO TERMINÉ de la journée (calculé côté serveur à
     l'enregistrement de la partie, /api/save) ou à la première CASE DE MANDAT jouée
     (/api/mandate/play ou /decide, joueur élu). Débats, mini-jeux et votes ne comptent pas.
   - Au moment calme suivant (menu, frise, carte…), animation plein écran :
     la flamme s'allume, le compteur passe de N à N+1, le jour du calendrier se coche.
   - Pastille flamme (grise tant qu'aucun scénario n'est joué aujourd'hui) → modale de la série :
     semaine, record, prochain palier, gels de série (achetés en bulletins), bouton « Jouer ».
   =========================================================== */
window.GameStreak = (() => {
  const CALM = ['menu', 'timeline', 'mandate', 'map', 'board', 'debate', 'multiplayer', 'leaderboard', 'national'];
  // Initiale du jour dans la langue du jeu (getDay() : 0 = dimanche ; 4 janv. 1970 = un dimanche).
  const DAY_LETTERS = [0, 1, 2, 3, 4, 5, 6].map((i) => {
    const s = (window.I18N && I18N.date) ? I18N.date(Date.UTC(1970, 0, 4 + i, 12), { weekday: 'narrow', timeZone: 'UTC' }) : '';
    return s || ['D', 'L', 'M', 'M', 'J', 'V', 'S'][i];
  });
  let state = null;          // dernier état connu (serveur)
  let due = false;           // une activité vient d'avoir lieu → vérifier la série
  let lastCheck = 0, checking = false, playing = false, pollTimer = null;
  let pending = null;        // animation à montrer dès que l'écran est calme (après le tuto…)

  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const plural = (n, a, b) => n > 1 ? b : a;
  const ui = () => window.GameUI || {};

  async function api(method, path, body) {
    const t = window.Auth && Auth.getToken && Auth.getToken();
    if (!t) return null;
    const r = await fetch(path, { method, cache: 'no-store', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined });
    let d = null; try { d = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error((d && d.error) || 'HTTP ' + r.status); e.code = d && d.code; throw e; }
    return d;
  }

  /* ---------- Pastille flamme (en-tête) ---------- */
  function paint(s) {
    if (s) state = s;
    const n = state ? state.n : 0;
    const num = $('#day-streak-num'); if (num) num.textContent = n;
    const fab = $('#day-streak-fab');
    if (fab) {
      fab.classList.toggle('ds-off', !(state && state.doneToday));   // gris tant qu'on n'a pas joué aujourd'hui
      fab.classList.toggle('ds-risk', !!(state && state.atRisk && n > 0));
      fab.setAttribute('aria-label', plural(n, L("Série : {0} jour", [n]), L("Série : {0} jours", [n])));
    }
    try { window.GameNotifications?.scheduleStreakReminder?.(state); } catch (_) {}
  }

  /* ---------- Modale de la série ---------- */
  function weekHtml(week, animateToday) {
    return (week || []).map((w, i) => {
      const d = new Date(w.d + 'T12:00:00');
      const isToday = i === week.length - 1;
      const cls = w.st === 'done' ? (isToday && animateToday ? 'sk-d sk-pending' : 'sk-d sk-done') : w.st === 'frozen' ? 'sk-d sk-frozen' : isToday ? 'sk-d sk-today' : 'sk-d sk-miss';
      const ico = w.st === 'done' ? '✓' : w.st === 'frozen' ? '❄' : '';
      return `<div class="sk-day"><span class="sk-letter${isToday ? ' sk-letter-today' : ''}">${DAY_LETTERS[d.getDay()]}</span><span class="${cls}">${ico}</span></div>`;
    }).join('');
  }
  function renderModal() {
    const s = state || { n: 0, best: 0, freezes: 0, freezeMax: 2, freezeCost: 200, week: [] };
    $('#sk-num').textContent = s.n;
    $('#sk-title').textContent = plural(s.n, L("jour de série"), L("jours de série"));
    $('#sk-flame').classList.toggle('sk-flame-off', !s.doneToday);
    $('#sk-desc').textContent = s.doneToday
      ? L("Série prolongée aujourd'hui ✅ Reviens demain pour la continuer.")
      : s.n > 0 ? L("⚠️ Joue un scénario avant minuit pour ne pas perdre ta série !")
                : L("Joue un scénario chaque jour pour allumer ta flamme 🔥");
    $('#sk-week').innerHTML = weekHtml(s.week, false);
    const nx = $('#sk-next');
    if (nx) nx.innerHTML = s.next ? L("🏆 Prochain palier : <strong>{0} jours</strong> · +{1} 🗳️", [s.next.day, s.next.reward]) : L("🏆 Tous les paliers sont atteints, respect !");
    const fz = $('#sk-freezes');
    if (fz) fz.innerHTML = Array.from({ length: s.freezeMax }, (_, i) => `<span class="sk-ice${i < s.freezes ? ' on' : ''}">🧊</span>`).join('');
    const fb = $('#sk-freeze-btn');
    if (fb) {
      const full = s.freezes >= s.freezeMax;
      fb.disabled = full;
      fb.querySelector('.btn-label').textContent = full ? L("Gels au maximum") : L("Acheter un gel · {0} 🗳️", [s.freezeCost]);
    }
    const best = $('#sk-best'); if (best) best.textContent = plural(s.best, L("Record : {0} jour", [s.best]), L("Record : {0} jours", [s.best]));
    const pb = $('#sk-play-btn'); if (pb) pb.hidden = !!s.doneToday;   // déjà joué aujourd'hui : rien à faire
  }
  async function open() {
    const m = $('#modal-streak'); if (!m) return;
    if (!(window.Auth && Auth.getToken && Auth.getToken())) { ui().showScreen?.('auth'); return; }
    renderModal();
    m.hidden = false;
    window.GameHaptics?.light?.();
    try { const d = await api('GET', '/api/streak'); if (d && d.streak) { paint(d.streak); renderModal(); } } catch (_) {}
  }
  function close() { const m = $('#modal-streak'); if (m) m.hidden = true; }
  async function buyFreeze() {
    const fb = $('#sk-freeze-btn'); if (fb) fb.disabled = true;
    try {
      const d = await api('POST', '/api/streak/freeze');
      if (d && d.streak) paint(d.streak);
      if (d && typeof d.ballots === 'number') ui().setBallots?.(d.ballots);
      ui().toast?.(L("🧊 Gel de série acheté ! Il protégera ta flamme si tu rates un jour."), 3500);
      window.GameHaptics?.success?.();
    } catch (e) {
      if (e.code === 'no_ballots') { close(); ui().toast?.(L("Pas assez {{de:bulletins}} 🗳️"), 2500); ui().openBallotsInfo?.(); return; }
      else ui().toast?.(e.message || L("Réessaie dans un instant."), 2500);
    }
    renderModal();
  }

  /* ---------- Animation « nouveau jour » (plein écran, dans la colonne du jeu) ---------- */
  function sound(kind) {
    try {
      const cfg = window.GameAudio ? GameAudio.getCfg() : { sfx: true, sfxVol: 1 };
      if (!cfg.sfx || !cfg.sfxVol) return;
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      const ac = sound.ac || (sound.ac = new AC()); if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime, out = ac.createGain(); out.gain.value = 0.5 * cfg.sfxVol; out.connect(ac.destination);
      const note = (f, at, dur, type = 'sine', vol = 0.5) => {
        const o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t + at); g.gain.exponentialRampToValueAtTime(vol, t + at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + at + dur);
        o.connect(g); g.connect(out); o.start(t + at); o.stop(t + at + dur + 0.05);
      };
      if (kind === 'ignite') {   // souffle qui monte (allumage de la flamme)
        const n = ac.createBufferSource(), len = Math.floor(ac.sampleRate * 0.7), b = ac.createBuffer(1, len, ac.sampleRate), ch = b.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(i / len, 1.5) * (1 - i / len) * 2.2;
        const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(2400, t + 0.6); f.Q.value = 0.8;
        n.buffer = b; n.connect(f); f.connect(out); n.start(t);
      } else if (kind === 'tick') {
        note(1320, 0, 0.09, 'triangle', 0.45);
      } else if (kind === 'win') {   // arpège de réussite
        [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => note(f, i * 0.085, 0.35, 'triangle', 0.4));
      } else if (kind === 'ice') {
        [1760, 2349, 2637].forEach((f, i) => note(f, i * 0.06, 0.4, 'sine', 0.25));
      }
    } catch (_) {}
  }
  function sparks(host, n) {
    const r = host.getBoundingClientRect();
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span');
      p.className = 'sk-spark'; p.textContent = Math.random() < 0.7 ? '✦' : '🔥';
      host.appendChild(p);
      const a = Math.random() * Math.PI * 2, d = 60 + Math.random() * 90;
      p.animate([
        { transform: 'translate(-50%,-50%) scale(.6)', opacity: 1 },
        { transform: `translate(calc(-50% + ${Math.cos(a) * d}px), calc(-50% + ${Math.sin(a) * d - 40}px)) scale(.2)`, opacity: 0 },
      ], { duration: 700 + Math.random() * 500, delay: Math.random() * 120, easing: 'cubic-bezier(.2,.7,.3,1)', fill: 'forwards' }).onfinish = () => p.remove();
    }
    void r;
  }
  function play(anim, s) {
    if (playing || !anim) return;
    playing = true;
    const host = $('#app') || document.body;
    const from = Math.max(0, anim.from | 0), to = Math.max(1, anim.to | 0);
    const sub = anim.froze
      ? L("🧊 {0} sauvé ta série !", [anim.froze > 1 ? anim.froze + ' gels ont' : L("Un gel a")])
      : anim.lost > 1 ? L("Ta série de {0} jours s'était éteinte… nouvelle flamme allumée !", [anim.lost])
      : to === 1 ? L("Ta première flamme est allumée. Reviens demain pour la faire grandir !")
      : L("Reviens demain pour continuer ta série 🔥");
    const el = document.createElement('div');
    el.className = 'sk-cele';
    el.innerHTML = L("\n      <div class=\"sk-cele-glow\"></div>\n      <div class=\"sk-cele-in\">\n        <div class=\"sk-cele-flame\"><span class=\"sk-cele-emoji\">🔥</span></div>\n        <div class=\"sk-cele-count\"><span class=\"sk-roll\"><span class=\"sk-roll-a\">{0}</span><span class=\"sk-roll-b\">{1}</span></span></div>\n        <div class=\"sk-cele-title\">{2}</div>\n        <div class=\"sk-week sk-cele-week\">{3}</div>\n        <p class=\"sk-cele-sub\">{4}</p>\n        {5}\n        <button class=\"btn btn-primary sk-cele-btn\" type=\"button\"><span class=\"btn-label btn-label-center\">Continuer</span></button>\n      </div>", [from, to, plural(to, L("jour de série !"), L("jours de série !")), weekHtml((s && s.week) || [], true), esc(sub), anim.reward ? L("<div class=\"sk-cele-reward\">🏆 Palier {0} jours : <strong>+{1} 🗳️</strong></div>", [to, anim.reward]) : '']);
    host.appendChild(el);
    requestAnimationFrame(() => el.classList.add('in'));
    window.GameHaptics?.light?.();
    setTimeout(() => sound('ignite'), 80);
    const flame = el.querySelector('.sk-cele-flame');
    setTimeout(() => sparks(flame, 14), 450);
    // 1,1 s : le compteur roule de N à N+1 et le jour se coche
    setTimeout(() => {
      el.querySelector('.sk-roll').classList.add('go');
      const pend = el.querySelector('.sk-pending');
      if (pend) { pend.classList.remove('sk-pending'); pend.classList.add('sk-done', 'sk-pop'); }
      sound(anim.froze ? 'ice' : 'tick');
      window.GameHaptics?.success?.();
    }, 1100);
    setTimeout(() => { sound('win'); sparks(flame, 10); el.classList.add('done'); }, 1500);
    if (anim.reward) setTimeout(() => {
      const u = ui().getUser ? ui().getUser() : null;
      if (u && typeof u.ballots === 'number') { u.ballots += anim.reward; ui().setBallots?.(u.ballots); }
    }, 1600);
    const finish = () => {
      el.classList.remove('in'); el.classList.add('out');
      setTimeout(() => { el.remove(); playing = false; }, 320);
      api('POST', '/api/streak/seen').catch(() => {});
    };
    el.querySelector('.sk-cele-btn').addEventListener('click', finish);
  }

  /* ---------- Quand vérifier ? ---------- */
  function isCalm() {
    const scr = document.querySelector('.screen.active')?.dataset.screen;
    if (!CALM.includes(scr)) return false;
    return !document.querySelector('.modal:not([hidden]), .mg-clash:not([hidden]), .mg-manif:not([hidden]), .st-layer, .sk-cele, .coach.coach-on:not([hidden])');
  }
  async function check(force) {
    if (checking || playing || document.hidden) return;
    if (!(window.Auth && Auth.getToken && Auth.getToken())) return;
    if (!force && !isCalm()) return;
    checking = true; lastCheck = Date.now();
    try {
      const d = await api('GET', '/api/streak');
      due = false;
      if (d && d.streak) {
        paint(d.streak);
        if (d.streak.anim) { if (isCalm()) { pending = null; play(d.streak.anim, d.streak); } else pending = d.streak; }
      }
    } catch (_) {} finally { checking = false; }
  }
  // Une activité vient d'avoir lieu : on vérifie dès que le joueur revient à un écran calme.
  function activity() {
    if (state && state.doneToday) return;   // déjà prolongée aujourd'hui
    due = true;
    clearInterval(pollTimer);
    let tries = 0;
    pollTimer = setInterval(() => {
      if (!due || ++tries > 120) { clearInterval(pollTimer); return; }   // 3 min max
      if (isCalm()) { clearInterval(pollTimer); check(); }
    }, 1500);
  }
  function onScreen(name) {
    if (!CALM.includes(name)) return;
    if (pending) { setTimeout(() => { if (pending && isCalm()) { const p = pending; pending = null; play(p.anim, p); } }, 900); return; }
    const idle = state && !state.doneToday && Date.now() - lastCheck > 60_000;   // ex. retour du mini-jeu « Combien ça coûte ? »
    if (due || idle) setTimeout(() => check(), 700);
  }
  // Au démarrage : animation encore à montrer (jeu sur un autre appareil, appli fermée avant).
  function boot(s) {
    paint(s);
    if (s && s.anim) { due = true; activity(); }
  }

  // Enregistrement de la partie (fin d'un scénario) → vérification de la série au prochain écran
  // calme. Le serveur ne prolonge la série QUE si un scénario a été terminé.
  const ACTIVITY_RE = /^\/api\/(save|mandate\/(play|decide))$/;
  try {
    const nativeFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      const p = nativeFetch(input, init);
      try {
        const method = String((init && init.method) || (input && input.method) || 'GET').toUpperCase();
        const path = new URL(typeof input === 'string' ? input : input.url, location.href).pathname;
        if ((method === 'PUT' || method === 'POST') && ACTIVITY_RE.test(path)) p.then(r => { if (r && r.ok) activity(); }).catch(() => {});
      } catch (_) {}
      return p;
    };
  } catch (_) {}

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-streak]'); if (!t) return;
    const a = t.dataset.streak;
    if (a === 'close') close();
    else if (a === 'freeze') buyFreeze();
    else if (a === 'play') { close(); ui().playScenario?.(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && state && !state.doneToday) setTimeout(() => check(), 1200); });

  return { paint, open, close, check, activity, onScreen, boot, getState: () => state, _play: play };
})();
