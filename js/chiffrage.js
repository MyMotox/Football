/* =========================================================
   « COMBIEN ÇA COÛTE ? » — mini-jeu web (page /chiffrage)
   5 promesses d'actualité chiffrées par l'IA (les mêmes pour tous, chaque jour).
   On devine le coût sur une échelle logarithmique ; plus on est proche, plus on marque.
   Sur le web : aucun compte, rien d'enregistré côté serveur.
   Dans l'appli (?app=1, ouverte en iframe depuis la page de campagne) : pas de pub de fin,
   un bouton ✕ pour revenir, et un classement du jour (seule la 1re partie compte).
   Version TikTok (?src=tt, via <domaine>/tt) : à la fin, le classement est verrouillé
   (« inscris ton nom » → /get) et la pub du jeu passe devant tout ; parties comptées pour les stats.
   ========================================================= */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TIME = 10;                   // secondes par promesse
  const MIN = 7, MAX = 12;           // 10 M€ … 1 000 Md€ (log10)
  const MAXPTS = 1000, ZERO_AT = 1.3; // 0 pt à un facteur ×20 d'écart
  const FR = 68e6;                   // habitants
  let items = [], idx = 0, score = 0, results = [], timer = 0, t0 = 0, answered = false, dayNumber = 1, dayDate = '';
  const APP = /[?&]app=1(&|$)/.test(location.search);
  const TT = !APP && /[?&]src=tt(&|$)/.test(location.search);
  // Entonnoir /tt : +1 partie lancée / finie (une fois par visite), envoyé en arrière-plan
  const ttSent = {};
  function ttHit(k) {
    if (!TT || ttSent[k]) return; ttSent[k] = true;
    const u = '/api/link/hit?k=' + k;
    try { if (navigator.sendBeacon && navigator.sendBeacon(u, '')) return; } catch (_) {}
    fetch(u, { method: 'POST', keepalive: true }).catch(() => {});
  }
  // TikTok Ads : identifiant du clic sur une pub (?ttclid=…), relu par /get au départ vers le store (même clé que js/auth.js)
  try {
    const c = new URLSearchParams(location.search).get('ttclid');
    if (c && /^[A-Za-z0-9._~-]{8,300}$/.test(c)) localStorage.setItem('GAME_TTCLID', JSON.stringify({ c, at: Date.now() }));
  } catch (_) {}
  // Compte à rebours jusqu'à minuit (heure de Paris) : nouvelles promesses → jour suivant
  function msToParisMidnight() {
    try {
      const parts = new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).formatToParts(new Date());
      const g = (t) => Number((parts.find(x => x.type === t) || {}).value) || 0;
      return Math.max(0, ((24 - (g('hour') % 24)) * 3600 - g('minute') * 60 - g('second')) * 1000);
    } catch (_) { return 0; }
  }
  function tickCountdown() {
    const ms = msToParisMidnight(), t = Math.floor(ms / 1000);
    const txt = String(Math.floor(t / 3600)).padStart(2, '0') + ':' + String(Math.floor(t % 3600 / 60)).padStart(2, '0') + ':' + String(t % 60).padStart(2, '0');
    document.querySelectorAll('.js-cd').forEach(e => { e.textContent = txt; });
    if (ms <= 1000 && !tickCountdown.reloaded) { tickCountdown.reloaded = true; setTimeout(() => location.reload(), 2500); }   // minuit passé : nouveau jour
  }
  setInterval(tickCountdown, 1000);

  /* ---------- formats ---------- */
  function fmtMoney(v) {
    if (v >= 1e9) { const m = v / 1e9; return m.toLocaleString('fr-FR', { maximumFractionDigits: m < 10 ? 1 : 0 }) + ' Md€'; }
    if (v >= 1e6) { const m = v / 1e6; return m.toLocaleString('fr-FR', { maximumFractionDigits: m < 10 ? 1 : 0 }) + ' M€'; }
    return Math.round(v).toLocaleString('fr-FR') + ' €';
  }
  const money = (v) => v >= 1e12 ? (v / 1e9).toLocaleString('fr-FR', { maximumFractionDigits: 0 }) + ' Md€' : fmtMoney(v);
  function perHead(v) {
    const e = v / FR;
    return '≈ ' + (e >= 10 ? Math.round(e).toLocaleString('fr-FR') : e.toLocaleString('fr-FR', { maximumFractionDigits: 1 })) + ' € par Français';
  }
  const pct = (x) => (x * 100) / (MAX - MIN);

  /* ---------- sons (WebAudio, aucun fichier) ---------- */
  let ac = null;
  function snd(type) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const now = ac.currentTime, out = ac.createGain(); out.gain.value = 0.5; out.connect(ac.destination);
      const tone = (f, dt, d, type2, vol) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = type2 || 'square'; o.frequency.setValueAtTime(f, now + dt); g.gain.setValueAtTime(0.0001, now + dt); g.gain.exponentialRampToValueAtTime(vol || 0.18, now + dt + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, now + dt + d); o.connect(g).connect(out); o.start(now + dt); o.stop(now + dt + d + 0.02); };
      if (type === 'tick') tone(880, 0, 0.05, 'square', 0.08);
      else if (type === 'slide') tone(300 + Math.random() * 400, 0, 0.03, 'triangle', 0.05);
      else if (type === 'go') { tone(523, 0, 0.1); tone(784, 0.09, 0.14); }
      else if (type === 'coin') { tone(988, 0, 0.08); tone(1319, 0.07, 0.25); }               // cha-ching
      else if (type === 'great') { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.07, 0.18)); }
      else if (type === 'bad') { tone(240, 0, 0.18, 'sawtooth', 0.12); tone(170, 0.16, 0.25, 'sawtooth', 0.12); }
      else if (type === 'roll') tone(1200 + Math.random() * 600, 0, 0.02, 'square', 0.04);
    } catch (_) {}
  }
  const buzz = (ms) => { try { navigator.vibrate && navigator.vibrate(ms); } catch (_) {} };

  /* ---------- pluie de billets / pièces ---------- */
  function rain(n, emojis) {
    const box = $('cc-rain'); if (!box) return;
    for (let i = 0; i < n; i++) {
      const e = document.createElement('i');
      e.textContent = emojis[Math.floor(Math.random() * emojis.length)];
      e.style.left = Math.random() * 100 + '%';
      e.style.fontSize = 18 + Math.random() * 22 + 'px';
      e.style.setProperty('--rot', (Math.random() * 720 - 360) + 'deg');
      e.style.animationDuration = 2.2 + Math.random() * 2.5 + 's';
      e.style.animationDelay = Math.random() * 1.2 + 's';
      box.appendChild(e);
      setTimeout(() => e.remove(), 6000);
    }
  }
  setInterval(() => { if (document.hidden) return; rain(2, ['💸', '💶', '💰']); }, 900);

  /* ---------- écrans ---------- */
  function show(id) {
    document.querySelectorAll('.cc-screen').forEach(s => s.classList.toggle('on', s.id === id));
    $('cc').classList.toggle('playing', id === 's-q' || id === 's-r');
    $('cc').classList.toggle('ending', id === 's-end');
  }
  function dots(boxId) {
    $(boxId).innerHTML = items.map((_, i) => '<i class="' + (i < idx ? 'done' : i === idx ? 'cur' : '') + '"></i>').join('');
  }

  /* ---------- question ---------- */
  function ask() {
    answered = false;
    const it = items[idx];
    show('s-q'); dots('q-dots');
    $('q-score').textContent = score.toLocaleString('fr-FR');
    $('q-num').textContent = 'PROMESSE ' + (idx + 1) + '/' + items.length;
    $('q-text').textContent = it.question;
    $('q-ctx').textContent = it.context || '';
    $('q-period').textContent = it.period || 'par an';
    const sl = $('q-slider'); sl.value = 9; onSlide();
    t0 = performance.now();
    $('q-timer').parentElement.classList.remove('hurry');
    cancelAnimationFrame(timer);
    let lastSec = TIME;
    const tick = (now) => {
      const left = Math.max(0, TIME - (now - t0) / 1000);
      $('q-timer').style.transform = 'scaleX(' + (left / TIME) + ')';
      const sec = Math.ceil(left);
      if (sec !== lastSec) { lastSec = sec; if (sec <= 3 && sec > 0) { snd('tick'); $('q-timer').parentElement.classList.add('hurry'); } }
      if (left <= 0) return validate();
      timer = requestAnimationFrame(tick);
    };
    timer = requestAnimationFrame(tick);
  }
  let lastSlideSnd = 0;
  function onSlide() {
    const v = Math.pow(10, Number($('q-slider').value));
    $('q-val').textContent = money(v);
    $('q-eq').textContent = perHead(v);
    const k = (Number($('q-slider').value) - MIN) / (MAX - MIN);   // couleur : vert → or → rouge
    $('q-val').style.color = 'hsl(' + Math.round(140 - 140 * k) + ', 100%, 62%)';
    const now = performance.now(); if (now - lastSlideSnd > 45) { lastSlideSnd = now; snd('slide'); }
  }

  /* ---------- validation + révélation ---------- */
  function validate() {
    if (answered) return;
    answered = true;
    cancelAnimationFrame(timer);
    const it = items[idx];
    const g = Number($('q-slider').value), t = Math.log10(it.amount);
    const d = Math.abs(g - t), pts = Math.round(MAXPTS * Math.max(0, 1 - d / ZERO_AT));
    score += pts;
    results.push({ q: it.promise || it.question, amount: it.amount, guess: Math.pow(10, g), d, pts });
    reveal(it, g, t, d, pts);
  }
  function verdict(d, g, t) {
    if (d < 0.05) return { txt: '🎯 DANS LE MILLE !', c: '#4dff9a', big: true };
    if (d < 0.15) return { txt: '🔥 PRESQUE PARFAIT', c: '#4dff9a', big: true };
    if (d < 0.35) return { txt: '👍 PAS LOIN !', c: '#ffd23f' };
    const f = Math.pow(10, d);
    const fx = f >= 10 ? Math.round(f) : Math.round(f * 10) / 10;
    return g < t ? { txt: '📉 ×' + fx.toLocaleString('fr-FR') + ' TROP BAS', c: '#ff5a5a' } : { txt: '📈 ×' + fx.toLocaleString('fr-FR') + ' TROP HAUT', c: '#ff5a5a' };
  }
  function reveal(it, g, t, d, pts) {
    show('s-r'); dots('r-dots');
    $('r-q').textContent = it.question;
    $('r-period').textContent = it.period || 'par an';
    $('r-score').textContent = (score - pts).toLocaleString('fr-FR');
    $('r-verdict').textContent = ''; $('r-pts').textContent = ''; $('r-calc').textContent = '';
    const you = $('r-you'), truth = $('r-truth');
    you.style.left = pct(g - MIN) + '%'; truth.style.left = '0%';
    $('btn-next').textContent = idx + 1 < items.length ? 'SUIVANT ▶' : 'MON VERDICT 🏆';
    $('btn-next').disabled = true;
    // le compteur s'emballe jusqu'au vrai montant (échelle log, ~1,4 s)
    const start = performance.now(), D = 1400, v0 = MIN;
    const roll = (now) => {
      const k = Math.min(1, (now - start) / D), e = 1 - Math.pow(1 - k, 3);
      const lv = v0 + (t - v0) * e;
      $('r-val').textContent = money(Math.pow(10, lv));
      truth.style.left = pct(lv - MIN) + '%';
      if (Math.random() < 0.5) snd('roll');
      if (k < 1) return requestAnimationFrame(roll);
      $('r-val').textContent = money(it.amount);
      $('r-val').classList.remove('pop'); void $('r-val').offsetWidth; $('r-val').classList.add('pop');
      const v = verdict(d, g, t);
      $('r-verdict').textContent = v.txt; $('r-verdict').style.color = v.c;
      $('r-pts').textContent = '+' + pts.toLocaleString('fr-FR') + ' pts';
      $('r-pts').classList.remove('pop'); void $('r-pts').offsetWidth; $('r-pts').classList.add('pop');
      $('r-calc').textContent = '🧮 ' + (it.calc || '');
      $('r-score').textContent = score.toLocaleString('fr-FR');
      if (v.big) { snd('great'); rain(26, ['💸', '💶', '💰', '💰', '🤑']); buzz([30, 40, 30]); }
      else if (pts > 0) { snd('coin'); rain(10, ['💰', '💶']); buzz(25); }
      else { snd('bad'); buzz(120); }
      $('btn-next').disabled = false;
    };
    requestAnimationFrame(roll);
  }
  function next() {
    snd('go');
    idx++;
    if (idx < items.length) ask(); else end();
  }

  /* ---------- fin ---------- */
  function rankOf(s) {
    if (s >= 4200) return { ico: '🏦', t: 'Ministre des Finances' };
    if (s >= 3200) return { ico: '📊', t: 'Rapporteur du budget' };
    if (s >= 2200) return { ico: '🧐', t: 'Député bien informé' };
    if (s >= 1200) return { ico: '📉', t: 'Économiste de comptoir' };
    return { ico: '💸', t: 'Banqueroute totale' };
  }
  function end() {
    const r = rankOf(score), prec = Math.round(results.reduce((a, x) => a + Math.max(0, 1 - x.d / ZERO_AT), 0) / results.length * 100);
    show('s-end');
    $('e-ico').textContent = r.ico; $('e-rank').textContent = r.t;
    $('e-prec').textContent = 'Précision ' + prec + ' %';
    $('e-list').innerHTML = results.map(x => {
      const ok = x.d < 0.35 ? '✅' : x.d < 0.8 ? '🟠' : '❌';
      const li = document.createElement('li');
      li.innerHTML = '<i></i><span></span><b></b>';
      li.firstChild.textContent = ok; li.children[1].textContent = x.q; li.children[2].textContent = money(x.amount);
      return li.outerHTML;
    }).join('');
    // le score défile
    const st = performance.now();
    const roll = (now) => { const k = Math.min(1, (now - st) / 1200); $('e-score').textContent = Math.round(score * (1 - Math.pow(1 - k, 3))).toLocaleString('fr-FR'); if (k < 1) requestAnimationFrame(roll); };
    requestAnimationFrame(roll);
    snd(score >= 3200 ? 'great' : 'coin'); rain(score >= 3200 ? 40 : 14, ['💸', '💶', '💰', '💰', '🏆']);
    window.__ccFinal = { score, rank: r, prec };
    if (APP) submitScore();
    if (TT) { ttHit('cc-tt-end'); ttLock(); }
  }

  /* ---------- version /tt : classement verrouillé → inscription sur le jeu ---------- */
  async function ttLock() {
    $('tt-lock').hidden = false; $('tt-sticky').hidden = false;
    const me = '<li class="me locked"><b class="cc-lb-rk">#?</b><i class="cc-lb-ava">🔒</i><span>TON NOM ICI</span><b class="cc-lb-sc">' + score.toLocaleString('fr-FR') + '</b></li>';
    $('tt-top').innerHTML = me;
    let d = null;
    try { const r = await fetch('/api/chiffrage/rank?s=' + score, { cache: 'no-store' }); if (r.ok) d = await r.json(); } catch (_) {}
    if (!d) { $('tt-rank').innerHTML = 'Avec <b>' + score.toLocaleString('fr-FR') + ' pts</b>, ta place t\'attend au classement 👀'; return; }
    $('tt-rank').innerHTML = d.total
      ? 'Avec <b>' + score.toLocaleString('fr-FR') + ' pts</b>, tu serais <b>#' + d.rank + '</b> sur ' + (d.total + 1).toLocaleString('fr-FR') + ' joueurs aujourd\'hui' + (d.rank <= 3 ? ' 🔥' : '')
      : 'Personne n\'est encore classé aujourd\'hui : <b>prends la 1<sup>re</sup> place</b> 🥇';
    const rows = d.top.filter(x => x.rank < d.rank).map(rowHTML);
    if (d.rank > 4) rows.push('<li class="cc-lb-gap">…</li>');
    rows.push(me.replace('#?', '#' + d.rank));
    $('tt-top').innerHTML = rows.join('');
  }

  /* ---------- appli : classement du jour ---------- */
  function token() { try { return localStorage.getItem('GAME_TOKEN'); } catch (_) { return null; } }
  async function api(method, path, body) {
    const t = token();
    if (!t) { const e = new Error('Connecte-toi dans l\'appli pour être classé.'); e.status = 401; throw e; }
    const r = await fetch(path, { method, cache: 'no-store', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t }, body: body ? JSON.stringify(body) : undefined });
    let j = null; try { j = await r.json(); } catch (_) {}
    if (!r.ok) { const e = new Error((j && j.error) || 'Classement indisponible.'); e.status = r.status; throw e; }
    return j;
  }
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function rowHTML(r) {
    const medal = r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : '#' + r.rank;
    const src = r.photo ? (/^(https?:|\/|data:image\/)/.test(r.photo) ? r.photo : '/' + r.photo) : '';
    return '<li class="' + (r.me ? 'me' : '') + '"><b class="cc-lb-rk">' + medal + '</b>'
      + (src ? '<img src="' + esc(src) + '" alt="" loading="lazy" />' : '<i class="cc-lb-ava">🗳️</i>')   // pas de photo (candidat perso) : bulletin, comme les autres classements
      + '<span>' + esc(r.name) + (r.me && r.name !== 'Toi' ? ' <em>(toi)</em>' : '') + '</span><b class="cc-lb-sc">' + Number(r.score).toLocaleString('fr-FR') + '</b></li>';
  }
  // limit : nb de lignes affichées (le joueur est ajouté en bas s'il est plus loin)
  function boardHTML(d, limit) {
    if (!d || !d.rows || !d.rows.length) return '<p class="cc-lb-empty">' + (d && d.me ? 'Personne n\'apparaît encore au classement aujourd\'hui.' : 'Personne n\'a encore joué aujourd\'hui. Sois le premier !') + '</p>';
    const rows = d.rows.slice(0, limit);
    let html = '<ol class="cc-lb-list">' + rows.map(rowHTML).join('');
    if (d.me && !d.me.hidden && !rows.some(r => r.me)) html += '<li class="cc-lb-gap">…</li>' + rowHTML({ rank: d.me.rank, name: 'Toi', score: d.me.score, me: true });
    return html + '</ol><p class="cc-lb-count">' + d.total.toLocaleString('fr-FR') + ' joueur' + (d.total > 1 ? 's' : '') + ' aujourd\'hui</p>';
  }
  // Pas de pseudo = pas affiché au classement : on demande d'en choisir un (ou de le changer)
  function pseudoHTML(d) {
    if (!d) return '';
    if (d.pseudo) return '<p class="cc-pseudo-cur">Ton pseudo : <b>' + esc(d.pseudo) + '</b> <button class="cc-pseudo-edit" data-pseudo-edit>✏️ changer</button></p>';
    const why = d.me && d.me.hidden
      ? 'Ton score (<b>' + d.me.score.toLocaleString('fr-FR') + ' pts</b>, ce serait <b>#' + d.me.rank + '</b>) est caché : choisis un pseudo pour apparaître au classement 👇'
      : 'Choisis un pseudo pour apparaître au classement 👇';
    return pseudoForm(why, '');
  }
  function pseudoForm(why, value) {
    return '<form class="cc-pseudo" data-pseudo-form novalidate><p class="cc-pseudo-why">' + why + '</p>'
      + '<div class="cc-pseudo-row"><input name="pseudo" maxlength="16" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ton pseudo" value="' + esc(value) + '" />'
      + '<button type="submit" class="cc-pseudo-ok">OK</button></div><p class="cc-pseudo-err" hidden></p></form>';
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pseudo-edit]'); if (!b) return;
    const cur = b.closest('.cc-pseudo-cur'); if (!cur) return;
    const wrap = document.createElement('div');
    wrap.innerHTML = pseudoForm('Ton nouveau pseudo :', (board && board.pseudo) || '');
    cur.replaceWith(wrap.firstChild);
  });
  document.addEventListener('submit', async (e) => {
    const f = e.target.closest('[data-pseudo-form]'); if (!f) return;
    e.preventDefault();
    const inp = f.querySelector('input'), err = f.querySelector('.cc-pseudo-err'), ok = f.querySelector('button');
    err.hidden = true; ok.disabled = true;
    try {
      board = await api('POST', '/api/chiffrage/pseudo', { pseudo: inp.value });
      snd('coin'); toast('✅ Pseudo enregistré');
      renderBoards();
    } catch (x) { err.textContent = x.message; err.hidden = false; ok.disabled = false; }
  });
  let board = null, lastCounted = true;
  // Redessine tout ce qui affiche le classement (après un score ou un pseudo)
  function renderBoards() {
    renderHookMe();
    const box = $('end-lb');
    if (box && !box.hidden && board) renderEndBox(board, lastCounted);
    if ($('s-lb').classList.contains('on')) $('lb-full').innerHTML = board ? pseudoHTML(board) + boardHTML(board, 50) : '';
  }
  function renderEndBox(d, counted) {
    const box = $('end-lb');
    const note = !d.me || d.me.hidden ? ''
      : counted ? '<p class="cc-lb-note">Tu es <b>#' + d.me.rank + '</b> sur ' + d.total + ' 🔥</p>'
      : '<p class="cc-lb-note">Rejoué : seule ta 1<sup>re</sup> partie compte (classée à <b>' + d.me.score.toLocaleString('fr-FR') + ' pts</b>).</p>';
    box.innerHTML = '<p class="cc-lb-k">🏆 CLASSEMENT DU JOUR</p>' + pseudoHTML(d) + note + boardHTML(d, 10) + '<button class="cc-btn cc-btn-ghost" id="btn-lb-all">VOIR TOUT LE CLASSEMENT</button>';
    $('btn-lb-all').addEventListener('click', openBoard);
  }
  function renderHookMe() {
    const el = $('hook-me'); if (!el) return;
    if (board && board.me) {
      el.innerHTML = '✅ Déjà joué : <b>' + board.me.score.toLocaleString('fr-FR') + ' pts</b> · ' + (board.me.hidden ? 'caché (pas de pseudo)' : '<b>#' + board.me.rank + '</b> sur ' + board.total) + '<br><small>Tu peux rejouer, mais hors classement</small>';
      el.hidden = false;
      $('btn-start').textContent = 'REJOUER ▶';
    } else el.hidden = true;
  }
  async function loadBoard() {
    try { board = await api('GET', '/api/chiffrage/leaderboard'); } catch (_) { board = null; }
    renderHookMe();
    return board;
  }
  async function submitScore() {
    const box = $('end-lb'); if (!box) return;
    box.hidden = false;
    box.innerHTML = '<p class="cc-lb-k">🏆 CLASSEMENT DU JOUR</p><p class="cc-lb-empty">Envoi de ton score…</p>';
    try { parent.postMessage({ type: 'cc-played' }, location.origin); } catch (_) {}
    try {
      const d = await api('POST', '/api/chiffrage/score', { date: dayDate, guesses: results.map(x => Math.log10(x.guess)) });
      board = d; lastCounted = !!d.counted;
      renderHookMe(); renderEndBox(d, lastCounted);
    } catch (e) {
      box.innerHTML = '<p class="cc-lb-k">🏆 CLASSEMENT DU JOUR</p><p class="cc-lb-empty">' + esc(e.message) + '</p>';
    }
  }
  async function openBoard() {
    if (document.querySelector('.cc-screen.on')?.id === 's-end') lbFrom = 's-end';
    show('s-lb');
    $('lb-full').innerHTML = board ? pseudoHTML(board) + boardHTML(board, 50) : '<p class="cc-lb-empty">Chargement…</p>';
    const d = await loadBoard();
    $('lb-full').innerHTML = d ? pseudoHTML(d) + boardHTML(d, 50) : '<p class="cc-lb-empty">Connecte-toi dans l\'appli pour voir le classement.</p>';
  }
  let lbFrom = 's-hook';

  /* ---------- partage ---------- */
  function toast(m) { const t = $('cc-toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove('on'), 2200); }
  const URL_PLAY = location.origin + '/chiffrage';
  async function share() {
    const f = window.__ccFinal || { score: 0, rank: rankOf(0), prec: 0 };
    const text = `💸 Combien ça coûte ? · JOUR ${dayNumber} · J'ai fait ${f.score.toLocaleString('fr-FR')}/5 000 (${f.rank.ico} ${f.rank.t}). Tu fais mieux ? 👉 ${URL_PLAY}`;
    try { if (navigator.share) { await navigator.share({ title: 'Combien ça coûte ?', text, url: URL_PLAY }); return; } } catch (_) { return; }
    try { await navigator.clipboard.writeText(text); toast('📋 Copié ! Colle-le à tes potes'); } catch (_) { toast(text); }
  }
  async function shareImage() {
    const f = window.__ccFinal || { score: 0, rank: rankOf(0), prec: 0 };
    try { await document.fonts.ready; } catch (_) {}
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; const x = c.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1080, 1920); g.addColorStop(0, '#3a0ca3'); g.addColorStop(.5, '#7209b7'); g.addColorStop(1, '#f72585');
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1920);
    x.font = '120px serif'; ['💸', '💶', '💰', '💰'].forEach((e, i) => { for (let k = 0; k < 4; k++) x.fillText(e, (k * 290 + i * 70) % 1000, 140 + i * 450 + k * 60); });
    x.textAlign = 'center';
    x.fillStyle = '#ffd23f'; x.font = 'bold 150px Silkscreen, monospace'; x.fillText('COMBIEN', 540, 420);
    x.fillStyle = '#fff7e6'; x.font = 'bold 110px Silkscreen, monospace'; x.fillText('ÇA COÛTE ?', 540, 560);
    x.fillStyle = '#ff4d8d'; x.fillRect(370, 600, 340, 70); x.fillStyle = '#fff'; x.font = 'bold 50px Silkscreen, monospace'; x.fillText('JOUR ' + dayNumber, 540, 652);
    x.fillStyle = 'rgba(24,10,58,.85)'; x.fillRect(110, 700, 860, 740);
    x.font = '200px serif'; x.fillText(f.rank.ico, 540, 920);
    x.fillStyle = '#ffd23f'; x.font = 'bold 70px Silkscreen, monospace'; wrap(x, f.rank.t.toUpperCase(), 540, 1050, 800, 80);
    x.fillStyle = '#fff'; x.font = '220px VT323, monospace'; x.fillText(f.score.toLocaleString('fr-FR'), 540, 1310);
    x.fillStyle = '#d9c8ff'; x.font = '70px VT323, monospace'; x.fillText('/ 5 000 pts · précision ' + f.prec + ' %', 540, 1400);
    x.fillStyle = '#fff7e6'; x.font = 'bold 64px Inter, sans-serif'; x.fillText('Tu fais mieux ? 👀', 540, 1600);
    x.fillStyle = '#ffd23f'; x.font = 'bold 58px Inter, sans-serif'; x.fillText('{{brand:domain}}', 540, 1700);
    c.toBlob(async (blob) => {
      if (!blob) return;
      const file = new File([blob], 'combien-ca-coute.png', { type: 'image/png' });
      try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: 'Combien ça coûte ?', text: URL_PLAY }); return; } } catch (_) { return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'combien-ca-coute.png'; a.click();
      toast('🖼️ Image enregistrée');
    }, 'image/png');
  }
  function wrap(x, text, cx, y, maxW, lh) {
    const words = text.split(' '); let line = '';
    for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { x.fillText(line, cx, y); y += lh; line = w; } else line = t; }
    x.fillText(line, cx, y);
  }

  /* ---------- démarrage ---------- */
  function start() {
    snd('go'); buzz(20);
    ttHit('cc-tt-start');
    idx = 0; score = 0; results = [];
    ask();
  }
  async function load() {
    try {
      const r = await fetch('/api/chiffrage', { cache: 'no-store' });
      const j = await r.json();
      if (!Array.isArray(j.items) || !j.items.length) throw new Error('vide');
      items = j.items.slice(0, 5);
      dayNumber = Number(j.dayNumber) || 1;
      dayDate = j.date || '';
      document.querySelectorAll('.js-day').forEach(e => { e.textContent = dayNumber; });
      document.querySelectorAll('.js-day-next').forEach(e => { e.textContent = dayNumber + 1; });
      $('hook-q').textContent = items[0].question;          // l'accroche = la 1re promesse du jour
      $('btn-start').disabled = false;
    } catch (_) { $('hook-q').textContent = 'Promesses indisponibles, réessaie dans un instant.'; }
  }
  // Conversion : le bouton de la plateforme du joueur en premier (iPhone → App Store, Android → Google Play, sinon le web)
  (function () {
    const ua = navigator.userAgent || '';
    const ios = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    const main = ios ? 'st-apple' : android ? 'st-play' : 'st-web';
    const el = $(main); if (el) el.classList.add('main');
    if (ios) { const p = $('st-play'); if (p) p.hidden = true; }      // on ne propose pas Google Play sur iPhone
    if (android) { const a = $('st-apple'); if (a) a.hidden = true; }
  })();
  // Version /tt : un seul bouton « jouer à <marque> » (→ /get, qui choisit App Store / Google Play)
  if (TT) {
    document.body.classList.add('cc-tt');
    ['st-apple', 'st-play', 'st-web'].forEach(id => { const e = $(id); if (e) e.hidden = true; });
    $('st-get').hidden = false; $('convert-feats').hidden = false;
    $('convert-k').textContent = '🗳️ LE VRAI JEU T\'ATTEND, GRATUIT 👇';
    $('btn-replay').hidden = true;
  }
  $('btn-start').addEventListener('click', start);
  $('q-slider').addEventListener('input', onSlide);
  $('btn-validate').addEventListener('click', () => { snd('go'); validate(); });
  $('btn-next').addEventListener('click', next);
  $('btn-share').addEventListener('click', share);
  $('btn-img').addEventListener('click', shareImage);
  $('btn-replay').addEventListener('click', () => { show('s-hook'); });
  if (APP) {
    document.body.classList.add('cc-app');
    $('cc-close').hidden = false;
    $('btn-lb').hidden = false;
    $('cc-close').addEventListener('click', () => {
      if (window.parent !== window) parent.postMessage({ type: 'cc-close' }, location.origin);
      else location.href = '/';
    });
    $('btn-lb').addEventListener('click', () => { lbFrom = 's-hook'; openBoard(); });
    $('btn-lb-back').addEventListener('click', () => show(lbFrom));
    loadBoard();
  }
  rain(18, ['💸', '💶', '💰', '💰']);
  tickCountdown();
  load();
})();
