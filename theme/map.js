/* ===========================================================
   BIG HEAD FOOTBALL — CARTE DES 50 ÉTATS (window.GAME_MAP, voir THEME.md « Code du jeu »)
   Remplace la carte de France du moteur dans l'onglet Carte. Serveur : theme/server/map.js.
   Le joueur choisit son équipe, touche un État et y dépense ses footballs pour la soutenir ;
   l'État prend la couleur de l'équipe la plus soutenue. Remise à zéro chaque lundi.
   Rendu 8-bit : window.MapPixel du moteur, sur theme/assets/map/us-states.svg.
   =========================================================== */
(function () {
  'use strict';
  const TC = window.THEME_CONTENT || {};
  const TEAMS = (TC.teams || []).filter(t => t && t.id);
  if (!TEAMS.length) return;
  const TEAM = Object.fromEntries(TEAMS.map(t => [t.id, t]));
  const T = Object.assign({
    title: 'Fan Map 🇺🇸',
    resetIn: 'Map resets in <strong>{t}</strong>', soon: 'a few seconds', d: '{d} d {h} h', h: '{h} h {m} min', m: '{m} min {s} s',
    leader: '🏆 Leading', states: ['{n} state', '{n} states'], empty: 'No fans on the map yet. Be the first! 🏈',
    you: 'Your team', pick: '🏈 Pick your team', change: 'Switch',
    hint: 'Pinch to zoom · drag to move · tap a state to rally your fans',
    pickTitle: 'Pick your team', pickSub: 'Rally fans for your team across the country. You can switch once a week.',
    starTeam: 'Your star plays here', locked: 'You already switched teams this week.', picked: '{team}: let’s paint the map! 🏈',
    homeOf: 'Home of {teams}', noFans: 'No fans here yet: grab it!', rally: 'Rally +{n} 🏈',
    rallySub: 'Each football 🏈 rallies fans for <strong>{team}</strong> here.',
    home: '×2 Home turf', underdog: '×2 Underdog', needTeam: 'Pick your team first!', out: 'Out of footballs! 🏈',
    taken: '{state} is yours! 🎉', gained: '+{n} fans for {team}',
    standings: 'Standings', teamsTab: 'Teams', statesTab: 'States', lastChamp: 'Last week’s champion: <strong>{team}</strong>',
    reward: '🏆 {team} won the week! +{n} 🏈 for its fans', close: 'Close', support: '{n} 🏈',
    infoTitle: 'The Fan Map',
    info: 'A map <strong>shared by every player</strong>!<br><br>🏈 Pick your team, tap a state and spend your <strong>footballs</strong> (earned by playing) to rally fans there. Each state takes the color of the team with the <strong>most support</strong>.<br><br>×2 per football in your team’s <strong>home state</strong>, or when your team has <strong>less than half</strong> the state leader’s support.<br><br>⏳ <strong>Every Monday at midnight (ET)</strong>, the map resets: the team holding the most states wins the week, and every fan who rallied for it gets <strong>+{n} 🏈</strong>. You can switch teams once a week.',
    ok: 'Got it',
  }, TC.mapTexts || {});
  const fill = (s, v) => String(s).replace(/\{(\w+)\}/g, (m, k) => (v && k in v) ? v[k] : m);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const UI = () => window.GameUI || {};
  const toast = (m, ms) => { try { UI().toast(m, ms); } catch (_) {} };
  const haptic = (k) => { try { window.GameHaptics && window.GameHaptics[k] && window.GameHaptics[k](); } catch (_) {} };
  const num = (n) => (window.I18N && I18N.num) ? I18N.num(n) : String(n);
  const statesN = (n) => fill(n === 1 ? T.states[0] : T.states[1], { n: num(n) });
  const abbr = (t) => String(t.id).toUpperCase().slice(0, 3);
  const badge = (t, cls) => t ? `<span class="tm-badge ${cls || ''}" style="--c1:${t.colors[0]};--c2:${t.colors[1] || t.colors[0]}">${esc(abbr(t))}</span>` : '';
  const shortName = (t) => String(t.name).split(' ').slice(-1)[0];
  // Couleur d'une équipe sur la carte : sa 1re couleur, éclaircie si trop sombre (bleu marine ≈ noir en 8-bit)
  const mapColor = (() => {
    const cache = {};
    return (t) => {
      if (cache[t.id]) return cache[t.id];
      const rgb = (t.colors[0].replace('#', '').match(/../g) || ['80', '80', '80']).map(h => parseInt(h, 16));
      const lum = (0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]) / 255;
      const k = lum < 0.12 ? 0.42 : lum < 0.22 ? 0.25 : 0;
      return (cache[t.id] = '#' + rgb.map(v => Math.round(v + (255 - v) * k).toString(16).padStart(2, '0')).join(''));
    };
  })();

  let screen = null, root = null, svg = null, data = null, timer = null, step = 10, curState = null, loading = null, busy = false;

  /* ---------- DOM ---------- */
  function ensureDom(el) {
    if (root && el.contains(root)) return;
    screen = el;
    // L'écran du moteur garde sa barre du haut (compteur de footballs), le bouton « obtenir plus » et la navigation.
    ['#map-reset', '#map-leader', '#map-viewport', '.map-hint'].forEach(s => { const n = el.querySelector(s); if (n) n.remove(); });
    const title = el.querySelector('.map-title'); if (title) title.textContent = T.title;
    const info = el.querySelector('[data-action="info-map"]');
    if (info) { info.removeAttribute('data-action'); info.dataset.tm = 'info'; }
    root = document.createElement('div');
    root.className = 'tm-root';
    root.innerHTML =
      `<div class="map-reset tm-reset" id="map-reset" data-tm="info" role="button" tabindex="0"><span class="mr-ico">⏳</span><span class="mr-txt"></span></div>` +
      `<div class="tm-bars"><div class="tm-mine" data-tm="pick" role="button" tabindex="0"></div><div class="tm-lead" data-tm="standings" role="button" tabindex="0"></div></div>` +
      `<div class="map-viewport" id="map-viewport"><div class="map-canvas" id="map-canvas"><p class="map-loading"><span class="spinner"></span></p></div></div>` +
      `<p class="map-hint">${esc(T.hint)}</p>`;
    const before = el.querySelector('.map-get-ballots') || el.querySelector('.navbar');
    el.insertBefore(root, before);
    // hint sous le bouton « obtenir plus » (comme le moteur)
    const hint = root.querySelector('.map-hint'); if (before && before.classList.contains('map-get-ballots')) before.after(hint);
    el.addEventListener('click', onClick);
    initZoom(root.querySelector('#map-viewport'), root.querySelector('#map-canvas'));
  }

  function onClick(e) {
    const b = e.target.closest('[data-tm]'); if (!b) return;
    const a = b.dataset.tm;
    if (a === 'info') openInfo();
    else if (a === 'pick') openPicker();
    else if (a === 'standings') openStandings('teams');
  }

  async function ensureSvg() {
    if (svg) return;
    const canvas = root.querySelector('#map-canvas');
    const r = await fetch('theme/assets/map/us-states.svg');
    canvas.innerHTML = await r.text();
    svg = canvas.querySelector('svg');
    try { window.MapPixel && window.MapPixel.init(svg); } catch (_) {}
  }

  /* ---------- données ---------- */
  function leaderOf(t) {
    let best = null, bv = 0;
    for (const team of TEAMS) { const v = (t && t[team.id]) || 0; if (v > bv) { bv = v; best = team.id; } }
    return best;
  }
  function summary() {
    const held = {}, support = {};
    for (const s in (data.states || {})) {
      const t = data.states[s];
      for (const id in t) support[id] = (support[id] || 0) + t[id];
      const L = leaderOf(t); if (L) held[L] = (held[L] || 0) + 1;
    }
    return TEAMS.map(t => ({ id: t.id, states: held[t.id] || 0, support: support[t.id] || 0 }))
      .sort((a, b) => b.states - a.states || b.support - a.support);
  }
  function bonusFor(state, team) {
    const t = (data.states && data.states[state]) || {};
    if (TEAM[team] && TEAM[team].state === state) return 'home';
    const L = leaderOf(t);
    if (!L || ((t[team] || 0) * 2 < t[L])) return 'underdog';
    return null;
  }
  const stateName = (code) => { const p = svg && svg.querySelector(`path.dep[data-code="${code}"]`); return (p && p.getAttribute('data-nom')) || code; };

  function colorAll() {
    if (!svg) return;
    svg.querySelectorAll('path.dep').forEach(p => {
      const L = leaderOf((data.states || {})[p.getAttribute('data-code')]);
      p.style.fill = L ? mapColor(TEAM[L]) : '';
    });
    try { window.MapPixel && window.MapPixel.render(); } catch (_) {}
  }
  function renderBars() {
    if (!root || !data) return;
    const sum = summary(), mine = TEAM[data.team];
    const me = mine ? sum.find(x => x.id === mine.id) : null;
    root.querySelector('.tm-mine').innerHTML = mine
      ? `<small>${esc(T.you)}</small><span class="tm-lead-row">${badge(mine, 'tm-badge-s')}<b>${esc(shortName(mine))}</b><span>${esc(statesN(me ? me.states : 0))}</span></span>`
      : `<span class="tm-mine-pick">${esc(T.pick)}</span>`;
    root.querySelector('.tm-mine').classList.toggle('tm-mine-empty', !mine);
    const top = sum[0];
    root.querySelector('.tm-lead').innerHTML = (top && top.states)
      ? `<small>${esc(T.leader)}</small><span class="tm-lead-row">${badge(TEAM[top.id], 'tm-badge-s')}<b>${esc(shortName(TEAM[top.id]))}</b><span>${esc(statesN(top.states))}</span></span>`
      : `<span class="tm-lead-empty">${esc(T.empty)}</span>`;
  }
  function fmtLeft(ms) {
    if (ms <= 0) return T.soon;
    const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60, s = Math.floor((ms % 60000) / 1000);
    const p2 = (v) => String(v).padStart(2, '0');
    if (d > 0) return fill(T.d, { d, h: p2(h) });
    if (h > 0) return fill(T.h, { h, m: p2(mm) });
    return fill(T.m, { m: mm, s: p2(s) });
  }
  function tick() {
    if (!root || !data || !data.week) return;
    const left = data.week.endsAt - Date.now();
    root.querySelector('.mr-txt').innerHTML = fill(T.resetIn, { t: esc(fmtLeft(left)) });
    root.querySelector('#map-reset').classList.toggle('mr-soon', left < 24 * 3600 * 1000);
    if (left <= 0) { stopTimer(); setTimeout(() => { if (screen && screen.classList.contains('active')) load(); }, 3000); }
  }
  function stopTimer() { if (timer) { clearInterval(timer); timer = null; } }

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      try {
        const r = await window.Auth.theme('GET', 'map');
        data = r || { states: {} };
        if (typeof r.ballots === 'number') { try { UI().setBallots(r.ballots); } catch (_) {} }
        colorAll(); renderBars();
        stopTimer(); tick(); timer = setInterval(tick, 1000);
        if (r.reward && TEAM[r.reward.team]) {
          setTimeout(() => {
            toast(fill(T.reward, { team: TEAM[r.reward.team].name, n: r.reward.n }), 5000);
            try { UI().rewardBurst(screen.querySelector('.ballot-chip'), '🏈', 10); } catch (_) {}
          }, 500);
        }
      } catch (e) { data = data || { states: {} }; renderBars(); }
      finally { loading = null; }
    })();
    return loading;
  }

  /* ---------- fenêtres ---------- */
  function modal(cls, html) {
    closeModal();
    const m = document.createElement('div');
    m.className = 'modal modal-center tm-modal ' + (cls || '');
    m.innerHTML = `<div class="modal-backdrop" data-tmx="close"></div><div class="modal-mini info-card tm-card">` +
      `<button class="modal-x" type="button" data-tmx="close" aria-label="${esc(T.close)}">✕</button>${html}</div>`;
    m.addEventListener('click', (e) => { if (e.target.closest('[data-tmx="close"]')) closeModal(); });
    document.body.appendChild(m);
    return m;
  }
  function closeModal() { document.querySelectorAll('.tm-modal').forEach(m => m.remove()); curState = null; }
  const coachOn = () => !!document.querySelector('.coach.coach-on:not([hidden])');

  function openInfo() {
    modal('tm-info', `<div class="modal-mini-icon">🗺️</div><h3 class="modal-title">${esc(T.infoTitle)}</h3>` +
      `<p class="modal-mini-desc">${fill(T.info, { n: (data && data.reward_n) || 30 })}</p>` +
      `<div class="modal-mini-actions modal-mini-actions-single"><button class="btn btn-primary" type="button" data-tmx="close"><span class="btn-label btn-label-center">${esc(T.ok)}</span></button></div>`);
  }

  function openPicker() {
    const star = (window.GameState && GameState.get && GameState.get().candidate) || null;
    const starTeam = star && TEAM[star.party] ? star.party : null;
    const order = TEAMS.slice().sort((a, b) => (b.id === starTeam) - (a.id === starTeam) || a.name.localeCompare(b.name));
    const cur = data && data.team;
    const m = modal('tm-pick', `<h3 class="modal-title">${esc(T.pickTitle)}</h3><p class="tm-sub">${esc(T.pickSub)}</p>` +
      `<div class="tm-teams">${order.map(t => `<button type="button" class="tm-team${t.id === cur ? ' on' : ''}" data-team="${t.id}">${badge(t)}` +
        `<span class="tm-team-name">${esc(t.name)}${t.id === starTeam ? `<small>⭐ ${esc(T.starTeam)}</small>` : ''}</span></button>`).join('')}</div>`);
    m.querySelector('.tm-teams').addEventListener('click', async (e) => {
      const b = e.target.closest('[data-team]'); if (!b || busy) return;
      const id = b.dataset.team;
      if (id === cur) { closeModal(); return; }
      if (data && data.team && !data.canSwitch) { toast(T.locked, 2500); return; }
      busy = true;
      try {
        const r = await window.Auth.theme('POST', 'map/team', { team: id });
        data.team = r.team; data.canSwitch = r.canSwitch;
        haptic('success'); closeModal(); renderBars();
        toast(fill(T.picked, { team: TEAM[id].name }), 3000);
      } catch (err) { toast((err && err.message) || T.locked, 2500); }
      finally { busy = false; }
    });
  }

  function standingRow(id, v, i, mine) {
    const t = TEAM[id];
    return `<div class="tm-row${mine ? ' tm-row-me' : ''}"><span class="tm-rank">${i + 1}</span>${badge(t, 'tm-badge-s')}` +
      `<span class="tm-row-name">${esc(t.name)}</span><span class="tm-row-v">${esc(v)}</span></div>`;
  }
  function openStandings(tab) {
    const sum = summary();
    const last = data && data.last && TEAM[data.last.champion] ? `<p class="tm-champ">${fill(T.lastChamp, { team: esc(TEAM[data.last.champion].name) })}</p>` : '';
    const teamsHtml = sum.map((x, i) => standingRow(x.id, x.states ? statesN(x.states) : fill(T.support, { n: num(x.support) }), i, x.id === (data && data.team))).join('');
    const codes = svg ? [...svg.querySelectorAll('path.dep')].map(p => p.getAttribute('data-code')) : [];
    const statesHtml = codes.map(c => ({ c, n: stateName(c) })).sort((a, b) => a.n.localeCompare(b.n)).map(s => {
      const L = leaderOf((data.states || {})[s.c]);
      return `<button type="button" class="tm-srow" data-state="${s.c}"><span class="tm-scode">${s.c}</span><span class="tm-sname">${esc(s.n)}</span>` +
        (L ? badge(TEAM[L], 'tm-badge-s') : '<span class="tm-sfree">—</span>') + '</button>';
    }).join('');
    const m = modal('tm-stand', `<h3 class="modal-title">${esc(T.standings)}</h3>${last}` +
      `<div class="tm-tabs"><button type="button" class="tm-tab" data-tab="teams">${esc(T.teamsTab)}</button><button type="button" class="tm-tab" data-tab="states">${esc(T.statesTab)}</button></div>` +
      `<div class="tm-list" data-pane="teams">${teamsHtml}</div><div class="tm-list" data-pane="states">${statesHtml}</div>`);
    const show = (k) => {
      m.querySelectorAll('.tm-tab').forEach(b => b.classList.toggle('on', b.dataset.tab === k));
      m.querySelectorAll('[data-pane]').forEach(p => { p.hidden = p.dataset.pane !== k; });
    };
    show(tab || 'teams');
    m.addEventListener('click', (e) => {
      const tb = e.target.closest('[data-tab]'); if (tb) { show(tb.dataset.tab); return; }
      const s = e.target.closest('[data-state]'); if (s) openState(s.dataset.state);
    });
  }

  function stateHtml(code) {
    const t = (data.states && data.states[code]) || {};
    const ids = Object.keys(t).filter(id => TEAM[id]).sort((a, b) => t[b] - t[a]);
    const max = ids.length ? t[ids[0]] : 0;
    const homes = TEAMS.filter(x => x.state === code);
    const mine = TEAM[data.team];
    let rows = ids.slice(0, 5);
    if (mine && t[mine.id] && !rows.includes(mine.id)) rows = rows.concat(mine.id);
    const bar = (id) => `<div class="tm-bar${mine && id === mine.id ? ' tm-bar-me' : ''}">${badge(TEAM[id], 'tm-badge-s')}<span class="tm-bar-name">${esc(shortName(TEAM[id]))}</span>` +
      `<span class="tm-bar-track"><i style="width:${Math.max(4, Math.round(t[id] / max * 100))}%;background:${mapColor(TEAM[id])}"></i></span><span class="tm-bar-v">${esc(num(t[id]))}</span></div>`;
    const bonus = mine ? bonusFor(code, mine.id) : null;
    return `<h3 class="modal-title">${esc(stateName(code))} <span class="tm-code">${code}</span></h3>` +
      (homes.length ? `<p class="tm-homes">${fill(esc(T.homeOf), { teams: homes.map(h => badge(h, 'tm-badge-s') + ' ' + esc(shortName(h))).join(', ') })}</p>` : '') +
      `<div class="tm-bars-list">${rows.length ? rows.map(bar).join('') : `<p class="tm-nofans">${esc(T.noFans)}</p>`}</div>` +
      (mine
        ? `<p class="tm-sub">${fill(T.rallySub, { team: esc(mine.name) })}${bonus ? ` <span class="tm-bonus">${esc(bonus === 'home' ? T.home : T.underdog)}</span>` : ''}</p>` +
          `<div class="dv-steps tm-steps">${[1, 10, 50].map(n => `<button type="button" class="dv-step${n === step ? ' on' : ''}" data-step="${n}">+${n}</button>`).join('')}</div>` +
          `<button type="button" class="btn btn-primary tm-rally" data-rally="1" style="--c1:${mine.colors[0]}"><span class="btn-label btn-label-center">${esc(fill(T.rally, { n: step }))}</span></button>`
        : `<button type="button" class="btn btn-primary tm-rally" data-needteam="1"><span class="btn-label btn-label-center">${esc(T.pick)}</span></button>`);
  }
  function openState(code) {
    if (!data || !svg) return;
    const m = modal('tm-state', '<div class="tm-state-in"></div>');
    curState = code;
    const paint = () => { const box = m.querySelector('.tm-state-in'); if (box) box.innerHTML = stateHtml(code); };
    paint();
    m.addEventListener('click', async (e) => {
      const s = e.target.closest('[data-step]');
      if (s) { step = Number(s.dataset.step) || 1; haptic('selection'); paint(); return; }
      if (e.target.closest('[data-needteam]')) { openPicker(); return; }
      if (!e.target.closest('[data-rally]') || busy) return;
      const have = (UI().getBallots && UI().getBallots()) || 0;
      if (have <= 0) { toast(T.out, 1800); try { UI().openBallotsInfo(); } catch (_) {} return; }
      busy = true;
      const before = leaderOf((data.states || {})[code]);
      try {
        const r = await window.Auth.theme('POST', 'map/rally', { state: code, count: Math.min(step, have) });
        data.states = data.states || {};
        data.states[code] = r.tally || {};
        if (typeof r.ballots === 'number') { try { UI().setBallots(r.ballots); } catch (_) {} }
        colorAll(); renderBars(); paint();
        const after = leaderOf(data.states[code]);
        if (r.added) {
          haptic(after === data.team && before !== data.team ? 'success' : 'light');
          toast(after === data.team && before !== data.team ? fill(T.taken, { state: stateName(code) }) : fill(T.gained, { n: r.added, team: shortName(TEAM[data.team]) }), 1600);
        }
      } catch (err) { toast((err && err.message) || 'Oops', 2000); }
      finally { busy = false; }
    });
  }

  /* ---------- zoom / déplacement (comme la carte du moteur) ---------- */
  function initZoom(vp, canvas) {
    let scale = 1, tx = 0, ty = 0, dragged = false, raf = 0;
    const pts = new Map();
    let d0 = 0, s0 = 1, mid0 = null, t0 = null, pan = null, moved = 0;
    const clamp = (s) => Math.max(1, Math.min(6, s));
    const apply = () => { if (raf) return; raf = requestAnimationFrame(() => { raf = 0; canvas.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${scale})`; }); };
    vp.addEventListener('pointerdown', (e) => {
      try { vp.setPointerCapture(e.pointerId); } catch (_) {}
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); moved = 0;
      if (pts.size === 1) pan = { x: e.clientX - tx, y: e.clientY - ty };
      else if (pts.size === 2) {
        const p = [...pts.values()], r = vp.getBoundingClientRect();
        d0 = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1; s0 = scale;
        mid0 = { x: (p[0].x + p[1].x) / 2 - r.left, y: (p[0].y + p[1].y) / 2 - r.top }; t0 = { x: tx, y: ty }; pan = null;
      }
    });
    vp.addEventListener('pointermove', (e) => {
      const prev = pts.get(e.pointerId); if (!prev) return;
      moved += Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (moved > 8) dragged = true;
      if (pts.size === 1 && pan) { tx = e.clientX - pan.x; ty = e.clientY - pan.y; apply(); }
      else if (pts.size === 2) {
        const p = [...pts.values()], ns = clamp(s0 * (Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) / d0)), k = ns / s0;
        tx = mid0.x - (mid0.x - t0.x) * k; ty = mid0.y - (mid0.y - t0.y) * k; scale = ns; apply();
      }
    });
    const up = (e) => {
      const tap = !dragged && pts.size === 1;
      pts.delete(e.pointerId);
      if (pts.size === 1) { const p = [...pts.values()][0]; pan = { x: p.x - tx, y: p.y - ty }; }
      if (!pts.size) {
        if (tap) {
          const el = document.elementFromPoint(e.clientX, e.clientY);
          const path = el && el.closest && el.closest('path.dep');
          if (path) { haptic('selection'); openState(path.getAttribute('data-code')); }
        }
        setTimeout(() => { dragged = false; }, 40);
      }
    };
    vp.addEventListener('pointerup', up);
    vp.addEventListener('pointercancel', up);
    vp.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = vp.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const ns = clamp(scale * (e.deltaY < 0 ? 1.15 : 0.87)), k = ns / scale;
      tx = mx - (mx - tx) * k; ty = my - (my - ty) * k; scale = ns; apply();
    }, { passive: false });
  }

  /* ---------- accroches du moteur ---------- */
  async function open(el, opts) {
    if (!el) return;
    ensureDom(el);
    try { await ensureSvg(); } catch (_) { const c = root.querySelector('#map-canvas'); if (c) c.innerHTML = '<p class="map-loading">Map unavailable.</p>'; return; }
    await load();
    if (!el.classList.contains('active')) return;
    const area = opts && opts.area ? String(opts.area).toUpperCase() : null;
    if (area && svg.querySelector(`path.dep[data-code="${area}"]`)) openState(area);
    else if (data && !data.team && !coachOn() && !document.querySelector('.modal:not([hidden]):not(.tm-modal)')) openPicker();
  }
  function close() { stopTimer(); closeModal(); }

  window.GAME_MAP = { open, close };
})();
