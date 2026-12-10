/* ===========================================================
   Stats dashboard, page privée, accès par mot de passe.
   Le mot de passe est envoyé à /api/stats qui re-calcule le
   hash scrypt côté serveur et renvoie les données si OK.
   =========================================================== */
(() => {
  const $ = (s) => document.querySelector(s);
  const gate = $('#gate');
  const dash = $('#dash');
  const form = $('#gate-form');
  const pwInput = $('#pw');
  const errEl = $('#err');
  const submit = $('#gate-submit');

  let adminPw = '';   // conservé en mémoire après login pour les actions admin
  let onlineTimer = null;   // rafraîchit le compteur « en ligne » en direct

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = pwInput.value;
    if (!pw) return;
    submit.disabled = true;
    errEl.textContent = '';
    try {
      const r = await fetch('/api/stats', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw }),
      });
      if (r.status === 401) {
        errEl.textContent = 'Mot de passe invalide.';
        submit.disabled = false;
        pwInput.value = '';
        pwInput.focus();
        return;
      }
      if (r.status === 429 || r.status === 503) {
        let msg = 'Trop de tentatives. Réessaie plus tard.';
        try { const j = await r.json(); if (j && j.error) msg = j.error; } catch (_) {}
        errEl.textContent = msg;
        submit.disabled = false;
        pwInput.value = '';
        return;
      }
      if (!r.ok) {
        errEl.textContent = 'Erreur serveur (' + r.status + ').';
        submit.disabled = false;
        return;
      }
      const data = await r.json();
      adminPw = pw;                 // mémorise pour les appels /api/admin
      gate.hidden = true;
      dash.hidden = false;
      render(data);
    } catch (e) {
      errEl.textContent = 'Erreur réseau.';
      submit.disabled = false;
    }
  });

  function fmt(n, digits = 0) {
    if (n === null || n === undefined || Number.isNaN(n)) return '…';
    return Number(n).toLocaleString('fr-FR', { maximumFractionDigits: digits });
  }
  function pct(x) {
    if (x === null || x === undefined || Number.isNaN(x)) return '…';
    return (x * 100).toFixed(1) + '%';
  }
  function dateFr(ts) {
    if (!ts) return '…';
    const d = new Date(ts);
    return d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  }

  function el(tag, attrs = {}, children = []) {
    const e = document.createElement(tag);
    for (const k in attrs) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'text') e.textContent = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    for (const c of children) {
      if (c == null) continue;
      e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    }
    return e;
  }

  // opts.moneyV / opts.moneyS : marque la valeur / le sous-titre comme « argent »
  // (classe confid-money → flouté en mode confidentiel).
  function statCard(label, value, sub, opts = {}) {
    return el('div', { class: 'stat-card' }, [
      el('div', { class: 'k', text: label }),
      el('div', { class: 'v' + (opts.moneyV ? ' confid-money' : ''), text: value }),
      sub ? el('div', { class: 'sub' + (opts.moneyS ? ' confid-money' : ''), text: sub }) : null,
    ]);
  }

  // Liste repliable : affiche les 10 premiers éléments, avec un bouton pour déplier
  // tout / réduire. `key` mémorise l'état d'expansion entre deux rendus.
  const collapseState = {};
  const LIST_LIMIT = 10;
  function renderCollapsibleList(container, items, rowFn, key, emptyText) {
    container.innerHTML = '';
    if (!items || !items.length) {
      container.appendChild(el('div', { class: 'empty', text: emptyText }));
      return;
    }
    const expanded = !!collapseState[key];
    const shown = expanded ? items : items.slice(0, LIST_LIMIT);
    shown.forEach(it => container.appendChild(rowFn(it)));
    if (items.length > LIST_LIMIT) {
      const btn = el('button', {
        class: 'btn-a mini',
        text: expanded ? '▲ Réduire' : ('▼ Voir les ' + (items.length - LIST_LIMIT) + ' autres'),
      });
      btn.addEventListener('click', () => {
        collapseState[key] = !expanded;
        renderCollapsibleList(container, items, rowFn, key, emptyText);
      });
      container.appendChild(el('div', { class: 'list-more' }, [btn]));
    }
  }

  // Pastille d'état colorée (vert = OK, rouge = KO, gris = non applicable).
  function dot(color) {
    const s = el('span', {});
    s.style.cssText = 'display:inline-block;width:11px;height:11px;border-radius:50%;margin-right:8px;vertical-align:middle;background:' + color + ';box-shadow:0 0 9px ' + color + ';';
    return s;
  }
  // ok: true=vert, false=rouge, null/undefined=gris (non configuré / N/A)
  function healthCard(label, ok, statusText, sub) {
    const color = ok === true ? '#2ecc71' : (ok === false ? '#ff5c6c' : '#8a8f98');
    return el('div', { class: 'stat-card' }, [
      el('div', { class: 'k', text: label }),
      el('div', { class: 'v' }, [dot(color), document.createTextNode(statusText)]),
      sub ? el('div', { class: 'sub', text: sub }) : null,
    ]);
  }

  function section(title, ...children) {
    return el('section', { class: 'stats-section' }, [
      el('h2', { text: title }),
      ...children,
    ]);
  }

  /* ===========================================================
     SOUS-PAGES (onglets) : chaque outil est rangé dans sa page.
     L'onglet actif est mémorisé dans l'URL (#vue, #argent…).
     =========================================================== */
  const PAGES = [
    { key: 'vue',        label: '📊 Vue d\'ensemble' },
    { key: 'argent',     label: '💰 Monétisation' },
    { key: 'joueurs',    label: '👥 Joueurs' },
    { key: 'contenu',    label: '📣 Contenu & événements' },
    { key: 'moderation', label: '🛡️ Modération' },
    { key: 'partis',     label: '🏛️ {{Clans}}' },
    { key: 'journal',    label: '🧾 Journal' },
  ];
  let pages = {};
  function showPage(key) {
    if (!pages[key]) key = 'vue';
    Object.entries(pages).forEach(([k, node]) => { node.hidden = k !== key; });
    document.querySelectorAll('.stats-tab').forEach(b => b.classList.toggle('active', b.dataset.page === key));
    try { history.replaceState(null, '', '#' + key); } catch (_) {}
    window.scrollTo({ top: 0 });
  }

  /* ===========================================================
     GRAPHIQUES (SVG, sans librairie) — palette validée sur le fond sombre
     (bleu #3987e5 / orange #d95926 : contrôles CVD + contraste OK).
     =========================================================== */
  const C = { blue: '#3987e5', orange: '#d95926', grid: '#2c2c2a', axis: '#383835', muted: '#898781',
              red: '#e66767', redSoft: '#a4585a', neutral: '#5f5f5a', blueSoft: '#4f73a3' };
  const SVGNS = 'http://www.w3.org/2000/svg';
  function svgEl(tag, attrs = {}) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    return e;
  }
  // Maximum de l'axe = 4 pas « ronds » (1, 2, 2.5, 3, 4, 5, 6, 8 × 10^n) :
  // les 4 graduations tombent toujours sur des valeurs propres (6, 12, 18, 24…).
  function niceMax(v) {
    if (!(v > 0)) return 4;
    const raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw)));
    for (const m of [1, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * p >= raw) return Math.max(4, m * p * 4);
    return 40 * p;
  }
  // Infobulle partagée (survol à la souris, tap au doigt).
  let tipEl = null;
  function tip(html, x, y) {
    if (!tipEl) { tipEl = el('div', { class: 'viz-tip' }); document.body.appendChild(tipEl); }
    if (!html) { tipEl.hidden = true; return; }
    tipEl.innerHTML = html; tipEl.hidden = false;
    const r = tipEl.getBoundingClientRect();
    let left = x + 14, top = y - r.height - 10;
    if (left + r.width > window.innerWidth - 8) left = x - r.width - 14;
    if (top < 8) top = y + 16;
    tipEl.style.left = left + 'px'; tipEl.style.top = top + 'px';
  }
  document.addEventListener('scroll', () => tip(null), { passive: true });
  const dayLabel = (iso) => { const [y, m, d] = String(iso).split('-'); return d + '/' + m; };
  const dayLong = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

  // Barres dans le temps (1 série, ou 2 empilées). series: [{ name, color, values }]
  function timeBars(days, series, { format = (v) => fmt(v), money = false } = {}) {
    const W = 720, H = 230, padL = 46, padR = 8, padT = 12, padB = 26;
    const n = days.length;
    const totals = days.map((_, i) => series.reduce((a, s) => a + (Number(s.values[i]) || 0), 0));
    const max = niceMax(Math.max(...totals, 0));
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const col = plotW / n, bw = Math.max(3, col - Math.max(2, col * 0.28));
    const y = (v) => padT + plotH - (v / max) * plotH;
    const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'viz-svg' + (money ? ' confid-money' : ''), role: 'img' });
    for (let t = 0; t <= 4; t++) {                             // grille recessive + graduations
      const v = (max / 4) * t, yy = y(v);
      svg.appendChild(svgEl('line', { x1: padL, x2: W - padR, y1: yy, y2: yy, stroke: t === 0 ? C.axis : C.grid, 'stroke-width': 1 }));
      const lab = svgEl('text', { x: padL - 8, y: yy + 4, 'text-anchor': 'end', class: 'viz-tick' }); lab.textContent = format(v); svg.appendChild(lab);
    }
    days.forEach((d, i) => {
      const x = padL + i * col + (col - bw) / 2;
      let base = 0;
      const segs = series.map(s => ({ s, v: Number(s.values[i]) || 0 })).filter(o => o.v > 0);
      segs.forEach((o, k) => {
        const top = base + o.v, y0 = y(base), y1 = y(top);
        const h = Math.max(0, y0 - y1 - (k > 0 ? 2 : 0));      // 2px d'écart entre segments empilés
        const isTop = k === segs.length - 1, r = Math.min(4, bw / 2, h);
        const yb = y0 - (k > 0 ? 2 : 0);
        const path = isTop
          ? `M${x},${yb} L${x},${yb - h + r} Q${x},${yb - h} ${x + r},${yb - h} L${x + bw - r},${yb - h} Q${x + bw},${yb - h} ${x + bw},${yb - h + r} L${x + bw},${yb} Z`
          : `M${x},${yb} L${x},${yb - h} L${x + bw},${yb - h} L${x + bw},${yb} Z`;
        svg.appendChild(svgEl('path', { d: path, fill: o.s.color }));
        base = top;
      });
      if (i % 7 === (n - 1) % 7) {                              // une date par semaine
        const anchor = i === n - 1 ? 'end' : (i === 0 ? 'start' : 'middle');   // pas de date coupée aux bords
        const lx = i === n - 1 ? padL + (i + 1) * col : (i === 0 ? padL + i * col : padL + i * col + col / 2);
        const lab = svgEl('text', { x: lx, y: H - 8, 'text-anchor': anchor, class: 'viz-tick' });
        lab.textContent = dayLabel(d); svg.appendChild(lab);
      }
      const hit = svgEl('rect', { x: padL + i * col, y: padT, width: col, height: plotH, fill: 'transparent', class: 'viz-hit' });
      const html = `<b>${dayLong(d)}</b>` + series.map(s => `<div><i style="background:${s.color}"></i>${s.name} : <b class="${money ? 'confid-money' : ''}">${format(Number(s.values[i]) || 0)}</b></div>`).join('')
        + (series.length > 1 ? `<div class="viz-tip-total">Total : <b class="${money ? 'confid-money' : ''}">${format(totals[i])}</b></div>` : '');
      const show = (e) => { const p = e.touches ? e.touches[0] : e; tip(html, p.clientX, p.clientY); };
      hit.addEventListener('mousemove', show); hit.addEventListener('mouseleave', () => tip(null));
      hit.addEventListener('touchstart', show, { passive: true });
      svg.appendChild(hit);
    });
    const wrap = el('div', { class: 'viz' });
    if (series.length > 1) {
      wrap.appendChild(el('div', { class: 'viz-legend' }, series.map(s => el('span', {}, [el('i', { style: 'background:' + s.color }), s.name]))));
    }
    wrap.appendChild(svg);
    return wrap;
  }
  // Barres horizontales (classements) : libellé, barre, valeur (+ % du total).
  function hBars(items, { color = C.blue, showPct = true, empty = 'Aucune donnée.' } = {}) {
    if (!items.length) return el('div', { class: 'empty', text: empty });
    const max = Math.max(...items.map(i => i.value), 1);
    const total = items.reduce((a, i) => a + i.value, 0);
    return el('div', { class: 'hbars' }, items.map(it => {
      const fill = el('div', { class: 'hbar-fill', style: `width:${(it.value / max) * 100}%;background:${it.color || color}` });
      const p = total ? Math.round((it.value / total) * 1000) / 10 : 0;
      return el('div', { class: 'hbar-row', title: `${it.label} : ${fmt(it.value)}${showPct ? ' (' + String(p).replace('.', ',') + ' %)' : ''}` }, [
        el('span', { class: 'hbar-name', text: it.label }),
        el('div', { class: 'hbar-track' }, [fill]),
        el('span', { class: 'hbar-val', text: fmt(it.value) + (showPct ? '  ·  ' + String(p).replace('.', ',') + ' %' : '') }),
      ]);
    }));
  }
  // Carte de chaleur des départements (fond : /france-departements.svg).
  // Échelle séquentielle d'une seule teinte (bleu sombre → bleu clair sur fond sombre),
  // 5 paliers en racine carrée (Paris ne doit pas écraser le reste), gris = aucun joueur.
  const DEP_STEPS = ['#1f3556', '#26497a', '#2e64a6', '#3987e5', '#86b9f4'];
  let depSvgText = null;
  function depHeatMap(counts, names) {
    const max = Math.max(0, ...Object.values(counts || {}));
    const step = (v) => v > 0 && max > 0 ? Math.min(4, Math.floor(Math.sqrt(v / max) * 5 - 1e-9)) : -1;
    const bounds = [1, 2, 3, 4, 5].map(k => Math.max(1, Math.ceil(max * Math.pow(k / 5, 2))));
    const wrap = el('div', { class: 'viz depmap' });
    const legend = el('div', { class: 'viz-legend depmap-legend' }, [
      el('span', {}, [el('i', { style: 'background:#2a2a28' }), '0']),
      ...DEP_STEPS.map((c, k) => {
        const lo = k === 0 ? 1 : bounds[k - 1] + 1, hi = bounds[k];
        return lo > hi ? null : el('span', {}, [el('i', { style: 'background:' + c }), lo === hi ? fmt(lo) : fmt(lo) + '–' + fmt(hi)]);
      }),
    ]);
    const holder = el('div', { class: 'depmap-svg' });
    wrap.appendChild(legend); wrap.appendChild(holder);
    const paint = (txt) => {
      holder.innerHTML = txt;
      const svg = holder.querySelector('svg'); if (!svg) return;
      svg.removeAttribute('width'); svg.removeAttribute('height'); svg.classList.add('viz-svg');
      svg.querySelectorAll('style').forEach(n => n.remove());          // styles de la carte du jeu (survol blanc…)
      svg.querySelectorAll('.fr-bg,rect').forEach(n => n.setAttribute('fill', 'transparent'));
      svg.querySelectorAll('[data-code]').forEach(path => {
        const code = path.getAttribute('data-code'), v = (counts || {})[code] || 0, k = step(v);
        path.setAttribute('fill', k < 0 ? '#2a2a28' : DEP_STEPS[k]);
        path.setAttribute('stroke', '#1c1c1a'); path.setAttribute('stroke-width', '1');   // 1px de fond entre départements
        path.removeAttribute('tabindex'); path.style.cursor = 'default';
        const nom = (names && names[code]) || path.getAttribute('data-nom') || code;
        const total = Object.values(counts || {}).reduce((a, b) => a + b, 0);
        const html = `<b>${nom} (${code})</b><div>${fmt(v)} joueur${v > 1 ? 's' : ''}${total ? ' · ' + String(Math.round(v / total * 1000) / 10).replace('.', ',') + ' %' : ''}</div>`;
        const show = (e) => { const p = e.touches ? e.touches[0] : e; tip(html, p.clientX, p.clientY); path.setAttribute('stroke', '#ffffff'); path.setAttribute('stroke-width', '2'); };
        const hide = () => { tip(null); path.setAttribute('stroke', '#1c1c1a'); path.setAttribute('stroke-width', '1'); };
        path.addEventListener('mousemove', show); path.addEventListener('mouseleave', hide);
        path.addEventListener('touchstart', show, { passive: true });
      });
    };
    if (depSvgText) paint(depSvgText);
    else fetch('/france-departements.svg').then(r => { if (!r.ok) throw new Error(r.status); return r.text(); })   // absente (jeu sans carte de France) → « Carte indisponible. ».then(t => { depSvgText = t; paint(t); })
      .catch(() => { holder.appendChild(el('div', { class: 'empty', text: 'Carte indisponible.' })); });
    return wrap;
  }
  // Carte « graphique » : titre + sous-titre + contenu.
  function chartCard(title, sub, content) {
    return el('div', { class: 'chart-card' }, [
      el('div', { class: 'chart-head' }, [el('h3', { text: title }), sub ? el('span', { class: 'chart-sub', text: sub }) : null]),
      content,
    ]);
  }

  function render(d) {
    dash.innerHTML = '';
    const eur = n => (Number(n) || 0).toFixed(2).replace('.', ',') + ' €';
    const eurShort = n => (Number(n) || 0) >= 100 ? Math.round(n) + ' €' : (Number(n) || 0).toFixed(Number(n) % 1 ? 2 : 0).replace('.', ',') + ' €';
    const sum = a => (a || []).reduce((x, y) => x + (Number(y) || 0), 0);

    // ---------- En-tête : titre, en ligne en direct, mode confidentiel ----------
    const confidInput = el('input', { type: 'checkbox' });
    let confidOn = false;
    try { confidOn = localStorage.getItem('stats_confidential') === '1'; } catch (_) {}
    confidInput.checked = confidOn;
    document.body.classList.toggle('confidential', confidOn);
    confidInput.addEventListener('change', () => {
      document.body.classList.toggle('confidential', confidInput.checked);
      try { localStorage.setItem('stats_confidential', confidInput.checked ? '1' : '0'); } catch (_) {}
    });
    dash.appendChild(el('header', { class: 'stats-top' }, [
      el('div', {}, [
        el('h1', { class: 'stats-title', text: 'Stats, {{marque}}' }),
        el('p', { class: 'stats-sub', text: 'Généré le ' + dateFr(d.generatedAt) }),
      ]),
      el('div', { class: 'stats-top-right' }, [
        el('span', { class: 'live-pill' }, [el('i', {}), el('b', { id: 'online-count', text: fmt(d.onlineNow || 0) }), ' en ligne']),
        el('label', { class: 'confid-toggle' }, [confidInput, el('span', { class: 'confid-switch' }), el('span', { text: '🔒 Confidentiel' })]),
      ]),
    ]));
    if (onlineTimer) clearInterval(onlineTimer);
    onlineTimer = setInterval(async () => {
      try {
        const r = await fetch('/api/stats/online', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: adminPw }) });
        if (!r.ok) return;
        const j = await r.json();
        const c = document.getElementById('online-count');
        if (c && typeof j.onlineNow === 'number') c.textContent = fmt(j.onlineNow);
      } catch (_) {}
    }, 20000);

    // ---------- Onglets + conteneurs de pages ----------
    const nav = el('nav', { class: 'stats-tabs' }, PAGES.map(p => {
      const b = el('button', { class: 'stats-tab', 'data-page': p.key, text: p.label });
      b.addEventListener('click', () => showPage(p.key));
      return b;
    }));
    dash.appendChild(nav);
    pages = {};
    PAGES.forEach(p => { pages[p.key] = el('div', { class: 'stats-page', 'data-page': p.key }); dash.appendChild(pages[p.key]); });

    const t = d.totals || {}, s = d.signups || {}, mon = d.monetization || {}, mtiers = mon.tiers || {};
    const ret = d.retention || {}, eng = d.engagement || {};
    const ser = d.series || null;

    /* ======================= VUE D'ENSEMBLE ======================= */
    const V = pages.vue;
    V.appendChild(el('div', { class: 'stats-grid' }, [
      statCard('Comptes', fmt(t.accounts), fmt(s.last7d) + ' nouveaux sur 7 j'),
      statCard('Actifs 24 h', fmt(ret.active24h), fmt(ret.active7d) + ' sur 7 j'),
      statCard('Payants', fmt(mon.paidTotal), pct(t.premiumRate) + ' des comptes'),
      statCard('Chiffre d\'affaires', eur(mon.revenueEur), 'offres + {{bulletins}}', { moneyV: true }),
      statCard('CA 7 derniers jours', eur(mon.revenue7dEur), eur(mon.revenuePerNew7dEur) + ' / nouveau joueur', { moneyV: true, moneyS: true }),
      statCard('Clics TikTok 24 h', fmt(d.tiktok24h), 'lien {{brand:domain}}/tt → chiffrage'),
      (() => {   // entonnoir /tt → chiffrage → /get (24 h glissantes)
        const f = d.funnel24h || {}, st = f['cc-tt-start'] || 0, en = f['cc-tt-end'] || 0, gt = f['get-tt'] || 0;
        return statCard('Chiffrage via /tt 24 h', fmt(st), fmt(en) + ' parties finies · ' + fmt(gt) + ' vers /get' + (en ? ' (' + pct(gt / en) + ' des finies)' : ''));
      })(),
      statCard('Clics Twitter 24 h', fmt(d.x24h), 'lien {{brand:domain}}/x'),
      (() => {   // quiz web « Quel candidat es-tu ? » (/quiz)
        const q = d.quiz || {}, f = d.funnel24h || {};
        return statCard('Quiz terminés', fmt(q.done || 0), fmt(f['quiz-done'] || 0) + ' sur 24 h · ' + fmt(q.unique || 0) + ' participants uniques · ' + fmt(f['quiz-game'] || 0) + ' clics vers le jeu (24 h)');
      })(),
      statCard('Passages /get 24 h', fmt((d.funnel24h || {}).get), 'dont ' + fmt((d.funnel24h || {})['get-tt'] || 0) + ' depuis le chiffrage /tt'),
      (() => {   // partenaire Moon AI : clics vers realmoon.ai depuis toujours
        const m = d.moonClicks || {}, L = { accueil: 'accueil', scenario: 'scénarios', 'debat-bot': '{{debats}} bots', appel: 'appels', campagne: 'campagne', landing: 'page jeu', 'web-gauche': 'web G', 'web-droite': 'web D', linkedin: 'LinkedIn', lien: 'lien' };
        const parts = Object.keys(L).filter(k => m[k]).map(k => L[k] + ' ' + fmt(m[k]));
        return statCard('Clics Moon AI', fmt(m.total || 0), parts.length ? parts.join(' · ') : 'depuis le début');
      })(),
    ]));
    if (ser && Array.isArray(ser.days)) {
      V.appendChild(el('div', { class: 'charts-2col' }, [
        chartCard('Inscriptions par jour', `30 derniers jours · ${fmt(sum(ser.signups))} au total`,
          timeBars(ser.days, [{ name: 'Inscriptions', color: C.blue, values: ser.signups }])),
        chartCard('Chiffre d\'affaires par jour', `30 derniers jours · ` + eur(sum(ser.revenueOffersEur) + sum(ser.revenueBallotsEur)),
          timeBars(ser.days, [
            { name: 'Offres', color: C.blue, values: ser.revenueOffersEur },
            { name: '{{Bulletins}}', color: C.orange, values: ser.revenueBallotsEur },
          ], { format: eurShort, money: true })),
      ]));
    }
    const h = d.health || {}, sv = h.services || {};
    const ms = (o) => (o && o.ms != null) ? o.ms + ' ms' : (o && o.error ? o.error : '');
    V.appendChild(section('Santé du système ' + (h.allUp ? '🟢' : '🔴'),
      el('div', { class: 'stats-grid' }, [
        healthCard('Serveur API', sv.api && sv.api.ok === true, (sv.api && sv.api.ok) ? 'En ligne' : 'Hors ligne'),
        healthCard('Base de données', sv.database && sv.database.ok === true, (sv.database && sv.database.ok) ? 'En ligne' : 'Hors ligne', ms(sv.database)),
        healthCard('IA (' + ((sv.openai && sv.openai.provider) || 'OpenAI') + ')', (sv.openai && sv.openai.configured) ? (sv.openai.ok === true) : null,
          !(sv.openai && sv.openai.configured) ? 'Non configurée' : (sv.openai.ok ? 'En ligne' : 'Hors ligne'), ms(sv.openai)),
        healthCard('Stripe (web)', (sv.stripe && sv.stripe.configured) ? true : null, (sv.stripe && sv.stripe.configured) ? 'Configuré' : 'Non configuré'),
        healthCard('Achats Apple', (sv.appleIap && sv.appleIap.configured) ? true : null, (sv.appleIap && sv.appleIap.configured) ? 'Configuré' : 'Non configuré'),
        healthCard('Actualité du jour', sv.news && sv.news.ok === true, (sv.news && sv.news.ok) ? 'À jour' : 'À rafraîchir',
          (sv.news && sv.news.date) ? (sv.news.count + ' sujets · ' + sv.news.date) : 'aucun'),
      ]),
      el('p', { class: 'stats-sub', text: 'Vérifié le ' + dateFr(h.checkedAt) }),
    ));

    /* ======================= MONÉTISATION ======================= */
    const A = pages.argent;
    A.appendChild(el('div', { class: 'stats-grid' }, [
      statCard('Offres payées', fmt(mon.paidTotal), 'tous niveaux'),
      statCard('Basique', fmt(mtiers.basique)),
      statCard('Premium', fmt(mtiers.premium)),
      statCard('Premium+', fmt(mtiers.premiumplus)),
      statCard('CA / compte', eur(mon.revenuePerAccountEur), 'par compte inscrit', { moneyV: true }),
      statCard('Non comptés', fmt(((mon.excluded || {}).test || 0) + ((mon.excluded || {}).duplicates || 0)),
        fmt((mon.excluded || {}).test || 0) + ' achat(s) de test · ' + fmt((mon.excluded || {}).duplicates || 0) + ' doublon(s) du même achat'),
    ]));
    {
      const k = mon.kpi || {};
      A.appendChild(section('Revenu par joueur',
        el('div', { class: 'stats-grid' }, [
          statCard('Payeurs', fmt(k.payers || 0), pct(k.conversion || 0) + ' des comptes ont payé au moins 1 fois'),
          statCard('ARPU', eur(k.arpuEur || 0), 'revenu moyen par compte inscrit', { moneyV: true }),
          statCard('ARPPU', eur(k.arppuEur || 0), 'revenu moyen par payeur', { moneyV: true }),
          statCard('Rachètent', fmt(k.repeatBuyers || 0), pct(k.repeatRate || 0) + ' des payeurs ont acheté 2 fois ou +'),
          statCard('Valeur à J7', eur((k.ltv7 || {}).eur || 0), 'dépensé en 7 j après l\'inscription · ' + fmt((k.ltv7 || {}).eligible || 0) + ' comptes', { moneyV: true }),
          statCard('Valeur à J30', eur((k.ltv30 || {}).eur || 0), 'dépensé en 30 j après l\'inscription · ' + fmt((k.ltv30 || {}).eligible || 0) + ' comptes', { moneyV: true }),
        ]),
        k.unattributedBallotEur ? el('p', { class: 'ann-meta', text: 'Packs {{de:bulletins}} vendus avant le suivi par joueur (' + eur(k.unattributedBallotEur) + ') : comptés dans l\'ARPU, mais pas rattachés à un payeur. L\'ARPPU est donc un peu surestimé au début.' }) : null
      ));
    }
    if (ser && Array.isArray(ser.days)) {
      A.appendChild(el('div', { class: 'charts-2col' }, [
        chartCard('Offres achetées par jour', `30 derniers jours · ${fmt(sum(ser.purchases))} achat(s)`,
          timeBars(ser.days, [{ name: 'Achats', color: C.blue, values: ser.purchases }])),
        chartCard('Répartition des offres', 'comptes par niveau', hBars([
          { label: 'Basique', value: mtiers.basique || 0 },
          { label: 'Premium', value: mtiers.premium || 0 },
          { label: 'Premium+', value: mtiers.premiumplus || 0 },
        ])),
      ]));
    }
    // Orientation politique des payants (axe de départ du candidat actif, perso ou du jeu)
    {
      const pa = mon.paidAxis || { premium: {}, premiumplus: {} };
      const AX5 = [['extGauche', 'Extrême gauche'], ['gauche', 'Gauche'], ['centre', 'Centre'], ['droite', 'Droite'], ['extDroite', 'Extrême droite']];
      const rows = AX5.map(([k, label]) => ({ label, p: (pa.premium || {})[k] || 0, pp: (pa.premiumplus || {})[k] || 0 }));
      const tot = rows.reduce((a, r) => a + r.p + r.pp, 0);
      const max = Math.max(1, ...rows.map(r => r.p + r.pp));
      const pc = (n) => tot ? Math.round(n / tot * 100) + ' %' : '—';
      const chart = el('div', { class: 'axis-chart' }, rows.map(r => el('div', { class: 'axis-col', title: `${r.label} : ${fmt(r.p)} Premium · ${fmt(r.pp)} Premium+` }, [
        el('span', { class: 'axis-val', text: fmt(r.p + r.pp) }),
        el('div', { class: 'axis-track', style: 'display:flex;flex-direction:column;justify-content:flex-end' }, [
          el('div', { class: 'axis-fill', style: `position:static;height:${(r.pp / max) * 100}%;background:${C.purple || '#b07bff'};border-radius:4px 4px 0 0` }),
          el('div', { class: 'axis-fill', style: `position:static;height:${(r.p / max) * 100}%;background:${C.orange};border-radius:${r.pp ? '0' : '4px 4px 0 0'}` }),
        ]),
        el('span', { class: 'axis-lab', text: r.label }),
      ])));
      const table = el('div', { class: 'admin-table-wrap' }, [el('table', { class: 'admin-table' }, [
        el('thead', {}, [el('tr', {}, [el('th', { text: 'Orientation' }), el('th', { text: 'Premium' }), el('th', { text: 'Premium+' }), el('th', { text: 'Total' }), el('th', { text: 'Part' })])]),
        el('tbody', {}, rows.map(r => el('tr', {}, [el('td', { text: r.label }), el('td', { text: fmt(r.p) }), el('td', { text: fmt(r.pp) }), el('td', { text: fmt(r.p + r.pp) }), el('td', { text: pc(r.p + r.pp) })]))),
      ])]);
      A.appendChild(section('Orientation politique des payants',
        el('p', { class: 'ann-meta', text: 'Comptes Premium (orange) et Premium+ (violet), selon la position de départ de leur {{candidat}} actif (perso ou du jeu). Tranches : extrême gauche ≤ −60 · gauche −60 à −20 · centre −20 à +20 · droite +20 à +60 · extrême droite ≥ +60. ' + fmt(tot) + ' compte(s) avec {{un:candidat}}.' }),
        el('div', { class: 'charts-2col' }, [chartCard('Répartition gauche / droite', 'Premium + Premium+', chart), el('div', { class: 'chart-card' }, [table])])
      ));
    }
    // Achats par TYPE de paywall
    const pw = d.paywalls || null;
    const PW_LABELS = {
      default: 'Générique (réglages, profil, promo)', debate: '{{Debat}} premium (frise)', scenario: 'Scénario premium',
      call: 'Appels vidéo', energy: 'Plus d\'énergie', custom: 'Réponses personnalisées', bot: '{{Debats}} contre les bots', ads: 'Après une pub',
      candidate: '{{Candidats}} exclusifs', slots: '2ᵉ {{candidat}}', notebook: 'Carnet {{de:campagne}}',
      mandate: 'Décisions de mandat', ballots: 'Boutique {{bulletins}} (×2)', board: 'La Place (limite de propositions)', content: 'Autre', direct: 'Achat direct (sans paywall récent)',
    };
    if (pw) {
      const views = pw.views || {}, buys = pw.buys || {};
      const keys = [...new Set([...Object.keys(views), ...Object.keys(buys)])];
      const totalBuys = keys.reduce((a, k) => a + (buys[k] || 0), 0);
      keys.sort((a, b) => ((buys[b] || 0) - (buys[a] || 0)) || ((views[b] || 0) - (views[a] || 0)));
      const pc = (n, tt) => tt ? (Math.round((n / tt) * 1000) / 10).toString().replace('.', ',') + ' %' : '—';
      const since = pw.since ? new Date(pw.since + 'T12:00:00').toLocaleDateString('fr-FR') : '';
      const rows = keys.map(k => el('tr', {}, [
        el('td', { text: PW_LABELS[k] || k }), el('td', { text: fmt(views[k] || 0) }), el('td', { text: fmt(buys[k] || 0) }),
        el('td', { text: pc(buys[k] || 0, totalBuys) }), el('td', { text: k === 'direct' ? '—' : pc(buys[k] || 0, views[k] || 0) }),
      ]));
      A.appendChild(section('Achats par paywall',
        el('p', { class: 'ann-meta', text: `Suivi depuis le ${since} · ${fmt(totalBuys)} achat(s) attribué(s). « % des achats » = part de chaque paywall ; « Conversion » = achats ÷ affichages.` }),
        el('div', { class: 'charts-2col' }, [
          chartCard('Achats par paywall', 'part de chaque paywall', hBars(keys.filter(k => buys[k]).map(k => ({ label: PW_LABELS[k] || k, value: buys[k] })), { empty: 'Aucun achat attribué pour l\'instant.' })),
          chartCard('Affichages par paywall', 'combien de fois il a été vu', hBars(keys.filter(k => views[k]).map(k => ({ label: PW_LABELS[k] || k, value: views[k] })), { color: C.orange, empty: 'Aucun affichage pour l\'instant.' })),
        ]),
        el('div', { class: 'admin-table-wrap' }, [
          el('table', { class: 'admin-table' }, [
            el('thead', {}, [el('tr', {}, [el('th', { text: 'Paywall' }), el('th', { text: 'Affichages' }), el('th', { text: 'Achats' }), el('th', { text: '% des achats' }), el('th', { text: 'Conversion' })])]),
            el('tbody', {}, rows.length ? rows : [el('tr', {}, [el('td', { text: 'Aucune donnée pour l\'instant.', colspan: '5' })])]),
          ]),
        ])
      ));
    } else {
      A.appendChild(section('Achats par paywall', el('p', { class: 'ann-meta', text: 'Le suivi démarre dès le prochain affichage d\'un paywall.' })));
    }
    // Offres par plateforme : web (Stripe), Android (Google Play), iOS (App Store)
    const sp = mon.salesByPlatform || {}, spf = (k) => sp[k] || { buyers: 0, revenueEur: 0 };
    A.appendChild(section('Offres par plateforme',
      el('div', { class: 'stats-grid' }, [
        statCard('🌐 Web (Stripe)', fmt(spf('stripe').buyers) + ' acheteurs', eur(spf('stripe').revenueEur), { moneyS: true }),
        statCard('🤖 Android (Google Play)', fmt(spf('google').buyers) + ' acheteurs', eur(spf('google').revenueEur), { moneyS: true }),
        statCard('🍎 iOS (App Store)', fmt(spf('apple').buyers) + ' acheteurs', eur(spf('apple').revenueEur), { moneyS: true }),
      ].concat(spf('autre').buyers ? [statCard('Autre / ancien', fmt(spf('autre').buyers) + ' acheteurs', eur(spf('autre').revenueEur), { moneyS: true })] : []))
    ));
    // Packs de bulletins
    const bal = mon.ballots || {}; const bpk = bal.packs || {};
    const packStat = (o) => o || { count: 0, revenueEur: 0 };
    const b100 = packStat(bpk.ballots100), b500 = packStat(bpk.ballots500), b1000 = packStat(bpk.ballots1000);
    A.appendChild(section('Packs {{de:bulletins}}',
      el('div', { class: 'stats-grid' }, [
        statCard('100 {{bulletins}}', fmt(b100.count), eur(b100.revenueEur), { moneyS: true }),
        statCard('500 {{bulletins}}', fmt(b500.count), eur(b500.revenueEur), { moneyS: true }),
        statCard('1000 {{bulletins}}', fmt(b1000.count), eur(b1000.revenueEur), { moneyS: true }),
        statCard('Packs vendus', fmt(bal.count), 'toutes tailles'),
        statCard('CA {{bulletins}}', eur(bal.revenueEur), 'inclus dans le CA total', { moneyV: true }),
      ])
    ));

    // Remboursements Apple / Google : offre ou bulletins retirés automatiquement, montant déjà déduit du CA
    const rf = mon.refunds || { count: 0, totalEur: 0, apple: {}, google: {}, recent: [] };
    const rfDate = (ts) => ts ? new Date(ts).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
    const rfKept = (d) => d == null ? '—' : (d < 1 ? Math.round(d * 24) + ' h' : String(d).replace('.', ',') + ' j');
    const rfRows = (rf.list || []).map(e => el('tr', {}, [
      el('td', { text: rfDate(e.ts) }), el('td', { text: e.email }), el('td', { text: e.what }), el('td', { text: e.store }),
      el('td', { text: '−' + eur(e.eur) }), el('td', { text: rfDate(e.boughtAt), title: 'date d\'achat' }), el('td', { text: rfKept(e.keptDays) }),
    ]));
    A.appendChild(section('Remboursements',
      el('p', { class: 'ann-meta', text: 'Remboursements accordés par Apple ou Google : l\'offre / {{les:bulletins}} sont retirés du compte et le montant est déjà déduit du CA affiché.' }),
      el('div', { class: 'stats-grid' }, [
        statCard('Total remboursé', '−' + eur(rf.totalEur), fmt(rf.count) + ' remboursement(s)', { moneyV: true }),
        statCard('7 derniers jours', '−' + eur(rf.last7dEur || 0), fmt(rf.last7dCount || 0) + ' remboursement(s)', { moneyS: true }),
        statCard('30 derniers jours', '−' + eur(rf.last30dEur || 0), fmt(rf.last30dCount || 0) + ' remboursement(s)', { moneyS: true }),
        statCard('🍎 App Store', fmt((rf.apple || {}).count || 0), '−' + eur((rf.apple || {}).eur || 0), { moneyS: true }),
        statCard('🤖 Google Play', fmt((rf.google || {}).count || 0), '−' + eur((rf.google || {}).eur || 0), { moneyS: true }),
        statCard('Gardé en moyenne', rf.avgKeptDays != null ? rfKept(Math.round(rf.avgKeptDays * 10) / 10) : '—', 'entre achat et remboursement'),
      ]),
      el('div', { class: 'admin-table-wrap', style: 'max-height:460px;overflow:auto' }, [
        el('table', { class: 'admin-table' }, [
          el('thead', {}, [el('tr', {}, [el('th', { text: 'Remboursé le' }), el('th', { text: 'Email' }), el('th', { text: 'Produit' }), el('th', { text: 'Store' }),
            el('th', { text: 'Montant' }), el('th', { text: 'Acheté le' }), el('th', { text: 'Gardé' })])]),
          el('tbody', {}, rfRows.length ? rfRows : [el('tr', {}, [el('td', { text: 'Aucun remboursement pour l\'instant.', colspan: '7' })])]),
        ]),
      ])
    ));

    /* ======================= JOUEURS ======================= */
    const J = pages.joueurs;
    J.appendChild(el('div', { class: 'stats-grid' }, [
      statCard('Inscrits 24 h', fmt(s.last24h), fmt(s.last30d) + ' sur 30 j'),
      statCard('Actifs 7 j', fmt(ret.active7d), fmt(ret.active30d) + ' sur 30 j'),
      statCard('Reviennent après J+1', fmt(ret.returnedD1), pct(ret.returnedD1Rate) + ' des comptes'),
      statCard('Ont joué ≥ 1 scénario', fmt(eng.playersWithScenario), pct(eng.playedRate) + ' des comptes'),
      statCard('Scénarios / joueur', eng.scenariosAvgPlayers != null ? fmt(eng.scenariosAvgPlayers, 1) : '…', fmt(eng.scenariosTotal) + ' joués au total'),
      statCard('Popularité moyenne', eng.popularityActive != null ? fmt(eng.popularityActive, 1) + '%' : '…', 'joueurs actifs'),
      statCard('{{Candidats}} persos', fmt(t.customCandidates)),
      statCard('Apple Sign-In', fmt(t.appleSignIn)),
      statCard('Google Sign-In', fmt(t.googleSignIn)),
      statCard('Matchs multijoueur', fmt(t.mpMatches), '{{debats}} terminés'),
      statCard('{{Bulletins}} en jeu', fmt(eng.ballotsTotal), 'total des joueurs'),
    ]));
    {
      const rl = ret.rolling || {}, cl = ret.classic || {}, sk = ret.streak || {}, pu = ret.push || {};
      const rate = (o) => (o && o.rate != null) ? pct(o.rate) : '—';
      const subOf = (o, what) => o ? fmt(o.ret || 0) + ' / ' + fmt(o.elig || 0) + ' ' + what : '';
      J.appendChild(section('Rétention',
        el('p', { class: 'ann-meta', text: 'Glissante : comptes encore actifs au moins N jours après leur inscription (parmi ceux inscrits depuis au moins N jours). Exacte : comptes actifs PILE le jour N (suivi jour par jour, comptes inscrits depuis la mise en place du suivi).' }),
        el('div', { class: 'stats-grid' }, [
          statCard('J1 glissante', rate(rl[1]), subOf(rl[1], 'comptes')),
          statCard('J7 glissante', rate(rl[7]), subOf(rl[7], 'comptes')),
          statCard('J30 glissante', rate(rl[30]), subOf(rl[30], 'comptes')),
          statCard('DAU / MAU', pct(ret.stickiness || 0), fmt(ret.active24h) + ' actifs 24 h / ' + fmt(ret.active30d) + ' sur 30 j'),
          statCard('J1 exacte', rate(cl[1]), subOf(cl[1], 'suivis')),
          statCard('J3 exacte', rate(cl[3]), subOf(cl[3], 'suivis')),
          statCard('J7 exacte', rate(cl[7]), subOf(cl[7], 'suivis')),
          statCard('J14 exacte', rate(cl[14]), subOf(cl[14], 'suivis')),
          statCard('J30 exacte', rate(cl[30]), subOf(cl[30], 'suivis')),
        ])
      ));
      const co = ret.cohorts || [];
      const cell = (c) => el('td', { text: c && c.rate != null ? pct(c.rate) : '—', title: c ? fmt(c.ret) + ' / ' + fmt(c.elig) : 'pas encore mesurable' });
      J.appendChild(section('Cohortes par semaine d\'inscription',
        el('div', { class: 'admin-table-wrap' }, [el('table', { class: 'admin-table' }, [
          el('thead', {}, [el('tr', {}, ['Semaine du', 'Inscrits suivis', 'J1', 'J3', 'J7', 'J14', 'J30'].map(h => el('th', { text: h })))]),
          el('tbody', {}, co.length ? co.map(c => el('tr', {}, [
            el('td', { text: new Date(c.start).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) }),
            el('td', { text: fmt(c.size) }), cell(c.d[1]), cell(c.d[3]), cell(c.d[7]), cell(c.d[14]), cell(c.d[30]),
          ])) : [el('tr', {}, [el('td', { text: 'Le suivi jour par jour démarre avec les prochaines inscriptions.', colspan: '7' })])]),
        ])])
      ));
      const conf = pu.configured || {};
      const gn = ret.groupNotif || {};
      J.appendChild(section('Séries & notifications',
        el('div', { class: 'stats-grid' }, [
          statCard('Séries en cours', fmt(sk.active || 0), 'moyenne ' + fmt(sk.avg || 0, 1) + ' j · record ' + fmt(sk.best || 0) + ' j'),
          statCard('Séries ≥ 7 jours', fmt(sk.week || 0), 'joueurs qui jouent chaque jour'),
          statCard('Push activées', fmt(pu.total || 0), fmt(pu.ios || 0) + ' iOS · ' + fmt(pu.android || 0) + ' Android'),
          statCard('Département renseigné', fmt(pu.homeDep || 0), 'alertes « détrôné » possibles'),
          statCard('Notifs {{Clans}} & {{Debats}} multi', fmt(gn.on || 0), fmt(gn.onPush || 0) + ' les reçoivent sur leur tél.' + (gn.chefDefault ? ' · dont ' + fmt(gn.chefDefault) + ' chefs (activé d\'office)' : '') + ' · ' + fmt(gn.off || 0) + ' ont refusé'),
          healthCard('Envoi push iOS', conf.ios ? true : null, conf.ios ? 'Configuré' : 'Non configuré', conf.ios ? 'APNs' : 'clé APNs à ajouter dans Vercel'),
          healthCard('Envoi push Android', conf.android ? true : null, conf.android ? 'Configuré' : 'Non configuré', conf.android ? 'Firebase' : 'compte Firebase à ajouter dans Vercel'),
        ])
      ));
      // Alertes « débat lancé » : les 10 derniers débats et ce qu'est devenue chaque alerte
      const dl = (pu.debateLog || []).slice().reverse();
      J.appendChild(section('Alertes « {{debat}} lancé » (10 derniers {{debats}})',
        el('div', { class: 'admin-table-wrap' }, [el('table', { class: 'admin-table' }, [
          el('thead', {}, [el('tr', {}, ['Quand', 'Lanceur', 'Abonnés', 'Dans {{un:clan}}', 'Cloche activée', 'Avec notifs sur le tél.', 'Livraison discrète (iOS)', 'Anti-spam 15 min', 'Clés manquantes', 'Échecs', 'Envoyées'].map(h => el('th', { text: h })))]),
          el('tbody', {}, dl.length ? dl.map(x => el('tr', {}, [
            el('td', { text: new Date(x.at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) }),
            el('td', { text: x.by || '?' }), el('td', { text: fmt(x.subs || 0) }), el('td', { text: fmt(x.inClan || 0) }), el('td', { text: fmt(x.on || 0) }),
            el('td', { text: fmt(x.token || 0) }), el('td', { text: fmt(x.quiet || 0) }), el('td', { text: fmt(x.throttled || 0) }),
            el('td', { text: fmt(x.notConfigured || 0) }), el('td', { text: fmt(x.failed || 0) + (x.err ? ' · ' + x.err : '') }), el('td', { text: fmt(x.sent || 0) }),
          ])) : [el('tr', {}, [el('td', { text: 'Aucun {{debat}} lancé depuis la mise en ligne de ce suivi.', colspan: '11' })])]),
        ])])
      ));
      // Départements d'origine choisis par les joueurs : carte de chaleur + classement.
      const hd = ret.homeDeps || {}, hdc = hd.counts || {}, hdn = hd.names || {};
      const hdList = Object.entries(hdc).map(([code, v]) => ({ label: (hdn[code] || code) + ' (' + code + ')', value: v })).sort((x, y) => y.value - x.value);
      J.appendChild(section('Départements choisis',
        el('div', { class: 'stats-grid' }, [
          statCard('Joueurs avec un département', fmt(hd.total || 0), fmt(hdList.length) + ' départements représentés sur 101'),
          statCard('Département n°1', hdList[0] ? hdList[0].label : '—', hdList[0] ? fmt(hdList[0].value) + ' joueurs' : 'aucun choix pour l\'instant'),
        ]),
        el('div', { class: 'charts-2col' }, [
          chartCard('Carte de chaleur', 'joueurs par département d\'origine', depHeatMap(hdc, hdn)),
          chartCard('Classement des départements', hdList.length > 20 ? '20 premiers · ' + fmt(hdList.length) + ' au total' : 'nombre de joueurs',
            hBars(hdList.slice(0, 20), { color: C.blue, empty: 'Aucun département choisi pour l\'instant.' })),
        ])
      ));
    }
    if (d.calls) {   // appels vidéo avec les candidats
      const ca = d.calls, days = (ser && ser.days) || [];
      const dur = (s) => s == null ? '—' : (Math.floor(s / 60) + ' min ' + String(Math.round(s % 60)).padStart(2, '0') + ' s');
      const bt = ca.byTier || {}, be = ca.byEngine || {};
      J.appendChild(section('Appels vidéo',
        ca.tracked ? null : el('p', { class: 'ann-meta', text: 'Le détail par jour, par {{candidat}} et par offre démarre avec cette mise à jour ; le total compte tous les appels passés depuis le début.' }),
        el('div', { class: 'stats-grid' }, [
          statCard('Appels au total', fmt(ca.total || 0), fmt(ca.totalMin || 0) + ' min de conversation'),
          statCard('Appels aujourd\'hui', fmt(ca.today || 0), fmt(ca.last7d || 0) + ' sur 7 j · ' + fmt(ca.last30d || 0) + ' sur 30 j'),
          statCard('Joueurs ayant appelé', fmt(ca.callers || 0), pct(ca.callersRate || 0) + ' des comptes · ' + fmt(ca.repeat || 0) + ' ont rappelé'),
          statCard('Appelants récents', fmt(ca.callers7d || 0), fmt(ca.callers24h || 0) + ' sur 24 h · ' + fmt(ca.callers30d || 0) + ' sur 30 j (7 j)'),
          statCard('Appels par joueur', fmt(ca.perCaller || 0, 1), 'parmi ceux qui ont appelé'),
          statCard('Durée moyenne', dur(ca.avgSec), 'par appel terminé'),
          statCard('Gratuit / Premium+', fmt(bt.free || 0) + ' / ' + fmt(bt.prem || 0), 'appels journalisés'),
          statCard('Avec / sans filtre', fmt(be.realtime || 0) + ' / ' + fmt(be.mistral || 0), 'voix temps réel / répliques sans filtre'),
        ])
      ));
      J.appendChild(el('div', { class: 'charts-2col' }, [
        days.length ? chartCard('Appels par jour', `30 derniers jours · ${fmt(sum(ca.series || []))} journalisés`,
          timeBars(days, [{ name: 'Appels', color: C.orange, values: ca.series || [] }])) : null,
        chartCard('{{Candidats}} les plus appelés', ca.topFromLog ? 'nombre d\'appels' : 'dernier {{candidat}} appelé par compte',
          hBars((ca.topCandidates || []).map(c => ({ label: c.name, value: c.count })), { color: C.orange, empty: 'Aucun appel pour l\'instant.' })),
      ]));
    }
    const dist = d.scenarioDistribution || {};
    const ax = d.axisDistribution || {};
    const axisItems = [
      { k: 'Gauche', v: ax.gauche || 0, c: C.red }, { k: 'Centre-G', v: ax.centreGauche || 0, c: C.redSoft },
      { k: 'Centre', v: ax.centre || 0, c: C.neutral }, { k: 'Centre-D', v: ax.centreDroit || 0, c: C.blueSoft },
      { k: 'Droite', v: ax.droite || 0, c: C.blue },
    ];
    const axMax = Math.max(...axisItems.map(a => a.v), 1);
    const axisChart = el('div', { class: 'axis-chart' }, axisItems.map(a => el('div', { class: 'axis-col', title: `${a.k} : ${fmt(a.v)}` }, [
      el('span', { class: 'axis-val', text: fmt(a.v) }),
      el('div', { class: 'axis-track' }, [el('div', { class: 'axis-fill', style: `height:${(a.v / axMax) * 100}%;background:${a.c}` })]),
      el('span', { class: 'axis-lab', text: a.k }),
    ])));
    J.appendChild(el('div', { class: 'charts-2col' }, [
      chartCard('Scénarios joués par compte', 'nombre de comptes par tranche', hBars([
        { label: '0 scénario', value: dist.b0 || 0 }, { label: '1 – 2', value: dist.b1_2 || 0 }, { label: '3 – 5', value: dist.b3_5 || 0 },
        { label: '6 – 10', value: dist.b6_10 || 0 }, { label: '11 et +', value: dist.b11p || 0 },
      ])),
      chartCard('Répartition gauche / droite', 'position de départ {{des:candidats}} joués', axisChart),
    ]));
    const cands = (d.topCandidates || []).map(c => ({ label: c.name, value: c.count }));
    const parties = (d.topParties || []).map(p => ({ label: p.party, value: p.count }));
    J.appendChild(el('div', { class: 'charts-2col' }, [
      chartCard('{{Candidats}} choisis', 'parties en cours', hBars(cands, { empty: 'Aucune partie enregistrée.' })),
      chartCard('{{Clans}}', 'parties en cours', hBars(parties, { color: C.orange, empty: 'Aucun parti enregistré.' })),
    ]));
    const last = d.lastSignups || [];
    J.appendChild(section('10 dernières inscriptions',
      el('div', { class: 'stats-panel' }, [
        last.length === 0 ? el('div', { class: 'empty', text: 'Aucun compte.' })
          : el('div', { class: 'last-list' }, last.map(u => {
              const badges = el('div', { class: 'badges' });
              // Offre exacte : Premium+ (violet), Premium (or), Basique ; achat de test signalé à part
              const TAGS = { premiumplus: ['tag-plus', 'Premium+'], premium: ['tag-premium', 'Premium'], basique: ['tag-basique', 'Basique'] };
              const tg = TAGS[u.tier] || (u.premium ? TAGS.premium : null);
              if (tg) badges.appendChild(el('span', { class: 'tag ' + tg[0], text: tg[1] + (u.test ? ' (test)' : '') }));
              if (u.hasSave) badges.appendChild(el('span', { class: 'tag tag-save', text: 'En jeu' }));
              return el('div', { class: 'row' }, [el('span', { text: dateFr(u.createdAt) }), badges]);
            })),
      ])
    ));

    renderAdmin();
    let initial = 'vue';
    try { const hsh = (location.hash || '').slice(1); if (hsh) initial = hsh; } catch (_) {}
    showPage(initial);
  }

  /* ===========================================================
     ADMIN, modération des comptes + annonce de lancement
     =========================================================== */
  async function adminCall(action, extra = {}) {
    const r = await fetch('/api/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: adminPw, action, ...extra }),
    });
    if (!r.ok) {
      let msg = 'Erreur ' + r.status;
      try { const j = await r.json(); if (j && j.error) msg = j.error; } catch (_) {}
      throw new Error(msg);
    }
    return r.json();
  }

  /* ===========================================================
     JOURNAL D'AUDIT : toutes les actions admin (connexions, mauvais mots de
     passe, blocages, modifications). Lecture seule : aucune suppression possible.
     =========================================================== */
  const AUDIT_LABELS = {
    dashboardLogin: '🔓 Connexion au tableau de bord',
    refund: '💸 Remboursement : retiré du compte',
    badPassword: '⚠️ Mauvais mot de passe admin',
    lockout: '⛔ IP bloquée 15 min (trop d\'essais)',
    liveLogin: '🎥 Connexion à la régie live',
    liveOn: '🔴 Live activé', liveOff: '⚫ Live coupé',
    postsGenerate: '📝 Génération de posts IA',
    setPromo: '🔥 Annonce promo des offres', setPromoTimer: '⏳ Compteur de fin de promo',
    createResetCode: '🔑 Code de réinitialisation créé',
    refreshNewsTopics: '📰 Actualité régénérée', setAdRewards: '🎁 Récompenses pub', setForceUpdate: '🚀 Mise à jour obligatoire',
    setWeeklyTopics: '🗓️ Sujets de la semaine', setBallotBonus: '🗳️ Bonus {{bulletins}}',
    setMpEvent: '⚔️ {{Debat}} multijoueur programmé',
    closeSuggestion: '✅ Idée marquée réalisée', deleteSuggestion: '🗑️ Idée supprimée',
    deleteBoardPost: '🗑️ Proposition de La Place supprimée',
    setAnnouncement: '📣 Annonce publiée', toggleAnnouncement: '📣 Annonce activée/désactivée', deleteAnnouncement: '🗑️ Annonce supprimée',
    delete: '❌ Compte supprimé', setPremium: '💎 Offre accordée / retirée', setLiveAccess: '🎥 Accès live (compte)',
    removePhoto: '🖼️ Photo retirée', setName: '✏️ Nom modifié', setPopularity: '📈 Popularité modifiée',
    notifyUser: '✉️ Message personnel',
  };
  const AUDIT_WHERE = { stats: 'Stats', 'stats-online': 'Stats', admin: 'Admin', live: 'Live', posts: 'Posts' };
  function shortDevice(ua) {
    if (!ua) return '';
    const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Autre';
    const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : /curl|python|node|axios|Go-http/i.test(ua) ? 'Script' : '';
    return os + (br ? ' · ' + br : '');
  }
  function renderAudit() {
    const P = pages.journal; if (!P) return;
    const info = el('p', { class: 'ann-meta', text: 'Chargement…' });
    const tbody = el('tbody');
    const more = el('button', { class: 'btn-a mini', text: 'Charger plus' });
    const refresh = el('button', { class: 'btn-a mini', text: '↻ Actualiser' });
    more.hidden = true;
    let offset = 0, total = 0;
    function row(e) {
      const ok = e.result === 'ok';
      const t = e.target || null;
      const det = e.details && typeof e.details === 'object'
        ? Object.entries(e.details).filter(([, v]) => v !== '' && v != null).map(([k, v]) => k + ' : ' + v).join(' · ') : '';
      return el('tr', {}, [
        el('td', { text: dateFr(e.ts), style: 'white-space:nowrap' }),
        el('td', {}, [el('b', { text: AUDIT_LABELS[e.action] || e.action }), el('div', { class: 'ann-meta', text: AUDIT_WHERE[e.where] || e.where || '' })]),
        el('td', {}, t ? [t.name ? el('div', { text: t.name }) : null, t.email ? el('div', { class: 'ann-meta confid-email', text: t.email }) : null, (!t.name && !t.email && t.id) ? el('div', { class: 'ann-meta', text: t.id }) : null] : ['—']),
        el('td', { text: det || '—', style: 'max-width:280px;word-break:break-word' }),
        el('td', { text: ok ? '✅ ok' : e.result, style: 'color:' + (ok ? '#2ecc71' : '#ff5c6c') + ';white-space:nowrap' }),
        el('td', {}, [el('div', { class: 'confid-email', text: e.ip || '' }), el('div', { class: 'ann-meta', text: shortDevice(e.ua) })]),
      ]);
    }
    async function load(reset) {
      if (reset) { offset = 0; tbody.innerHTML = ''; }
      more.disabled = true;
      try {
        const r = await adminCall('auditLog', { offset, limit: 50 });
        total = r.total || 0;
        (r.entries || []).forEach(e => tbody.appendChild(row(e)));
        offset += (r.entries || []).length;
        if (!total) tbody.appendChild(el('tr', {}, [el('td', { colspan: '6', text: 'Aucune action enregistrée pour l\'instant.' })]));
        info.textContent = fmt(total) + ' action(s) enregistrée(s) · plus récentes en premier. Journal en ajout seul : aucune entrée ne peut être modifiée ni supprimée depuis l\'application.';
        more.hidden = offset >= total;
      } catch (err) { info.textContent = 'Erreur : ' + err.message; }
      more.disabled = false;
    }
    more.addEventListener('click', () => load(false));
    refresh.addEventListener('click', () => load(true));
    P.appendChild(section('Journal des actions admin',
      el('div', { class: 'admin-tools' }, [refresh]),
      info,
      el('div', { class: 'admin-table-wrap' }, [
        el('table', { class: 'admin-table' }, [
          el('thead', {}, [el('tr', {}, ['Date', 'Action', 'Cible', 'Détails', 'Résultat', 'IP · appareil'].map(h => el('th', { text: h })))]),
          tbody,
        ]),
      ]),
      el('div', { style: 'margin-top:10px' }, [more]),
    ));
    load(true);
  }

  let allAccounts = [];
  let accountsExpanded = false;   // affichage compte : 10 par défaut, dépliable
  let flaggedNames = null;        // filtre « pseudos douteux » : { uid: [{ name, party, slot, reason }] } (null = filtre off)

  function renderAdmin() {
    // --- Annonces : composeur + liste (activer/désactiver/supprimer) ---
    const annTitle  = el('input', { type: 'text', id: 'ann-title', placeholder: 'Titre (optionnel)', maxlength: '80' });
    const annMsg    = el('textarea', { id: 'ann-msg', placeholder: 'Message (appuie sur Entrée pour un saut de ligne). Liens cliquables : colle https://… ou écris [texte](https://…)', maxlength: '2000' });
    const annEph    = el('input', { type: 'checkbox', id: 'ann-eph' });
    const annEphLabel = el('label', { class: 'announce-eph' },
      [annEph, 'Éphémère : expire toute seule au bout de 24 h']);
    const annPush   = el('input', { type: 'checkbox', id: 'ann-push' });   // décochée par défaut
    const annPushLabel = el('label', { class: 'announce-eph' },
      [annPush, 'Envoyer aussi en notification push (joueurs qui ont activé les notifications)']);
    const annSaveBtn = el('button', { class: 'btn-a primary', text: 'Publier une nouvelle annonce' });
    const annMsgLine = el('div', { class: 'admin-msg', id: 'ann-feedback' });
    const annList = el('div', { class: 'ann-list', id: 'ann-list' }, [el('div', { class: 'empty', text: 'Chargement…' })]);

    annSaveBtn.addEventListener('click', async () => {
      const message = annMsg.value.trim();
      if (!message) { flash(annMsgLine, 'Message vide.', false); return; }
      annSaveBtn.disabled = true;
      try {
        const res = await adminCall('setAnnouncement', { message, title: annTitle.value.trim(), ephemeral: annEph.checked, push: annPush.checked });
        annMsg.value = ''; annTitle.value = ''; annEph.checked = false; annPush.checked = false;
        const p = res.push;
        flash(annMsgLine, 'Annonce publiée et activée.' + (p ? ' Notification envoyée à ' + p.sent + ' / ' + p.targets + ' joueur(s).' : ''), true);
        renderAnnList(res.announcements);
      } catch (e) { flash(annMsgLine, e.message, false); }
      annSaveBtn.disabled = false;
    });

    function renderAnnList(list) {
      annList.innerHTML = '';
      if (!list || !list.length) { annList.appendChild(el('div', { class: 'empty', text: 'Aucune annonce.' })); return; }
      list.forEach(a => annList.appendChild(annRow(a)));
    }
    function annRow(a) {
      const expired = a.expiresAt && Date.now() > a.expiresAt;
      const active = a.active && !expired;
      const statusTxt = expired ? 'expirée' : (a.active ? 'active' : 'inactive');
      const toggleBtn = el('button', { class: 'btn-a mini' + (a.active ? '' : ' gold'), text: a.active ? 'Désactiver' : 'Activer' });
      toggleBtn.disabled = !!expired;
      toggleBtn.addEventListener('click', async () => {
        toggleBtn.disabled = true;
        try { renderAnnList((await adminCall('toggleAnnouncement', { id: a.id, active: !a.active })).announcements); }
        catch (e) { flash(annMsgLine, e.message, false); toggleBtn.disabled = false; }
      });
      const delBtn = el('button', { class: 'btn-a mini danger', text: 'Supprimer' });
      delBtn.addEventListener('click', async () => {
        if (!confirm('Supprimer définitivement cette annonce ?')) return;
        try { renderAnnList((await adminCall('deleteAnnouncement', { id: a.id })).announcements); }
        catch (e) { flash(annMsgLine, e.message, false); }
      });
      return el('div', { class: 'ann-row' + (active ? ' active' : '') }, [
        el('span', { class: 'ann-dot ' + (active ? 'on' : 'off') }),
        el('div', { class: 'ann-body' }, [
          el('b', { text: a.title || '(sans titre)' }),
          el('div', { class: 'ann-preview', text: (a.message || '').replace(/\s+/g, ' ').slice(0, 120) }),
          el('div', { class: 'ann-meta', text: statusTxt + ' · ' + dateFr(a.createdAt) + (a.expiresAt ? ' · expire ' + dateFr(a.expiresAt) : '') }),
        ]),
        el('div', { class: 'ann-actions' }, [toggleBtn, delBtn]),
      ]);
    }

    const announcePanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'announce-box' }, [
        annTitle, annMsg, annEphLabel, annPushLabel,
        el('div', { class: 'announce-actions' }, [annSaveBtn]),
        annMsgLine,
      ]),
      el('div', { class: 'ann-list-title', text: 'Annonces (activer / désactiver)' }),
      annList,
    ]);

    // --- Annonce PROMO des offres (bannière attirante à l'ouverture du jeu) ---
    const promoStatus = el('div', { class: 'ann-meta', id: 'promo-status', text: 'Chargement…' });
    const promoMsg    = el('div', { class: 'admin-msg', id: 'promo-feedback' });
    const promoOnBtn  = el('button', { class: 'btn-a primary', text: '🔥 Activer l\'annonce' });
    const promoOffBtn = el('button', { class: 'btn-a mini danger', text: 'Désactiver' });
    function renderPromo(enabled) {
      promoStatus.textContent = enabled
        ? '🟢 ACTIVE, annonce promo affichée dès l\'ouverture du jeu'
        : '⚪ Désactivée, aucune annonce à l\'ouverture';
      promoOnBtn.disabled = enabled;
      promoOffBtn.disabled = !enabled;
    }
    async function setPromo(enabled) {
      promoOnBtn.disabled = promoOffBtn.disabled = true;
      try { renderPromo((await adminCall('setPromo', { enabled })).enabled); flash(promoMsg, enabled ? 'Annonce activée ✅' : 'Annonce désactivée.', true); }
      catch (e) { flash(promoMsg, e.message, false); }
    }
    promoOnBtn.addEventListener('click', () => setPromo(true));
    promoOffBtn.addEventListener('click', () => setPromo(false));
    adminCall('getPromo').then(r => renderPromo(r.enabled)).catch(() => { promoStatus.textContent = 'Erreur de chargement.'; });
    // --- Mise à jour obligatoire de l'app (pop-up bloquante pour les anciennes versions) ---
    const fuStatus = el('div', { class: 'ann-meta' });
    const fuMsg = el('div', { class: 'admin-msg' });
    const fuIos = el('button', { class: 'btn-a mini' });
    const fuAnd = el('button', { class: 'btn-a mini' });
    let fuState = { ios: false, android: false };
    function renderFu(f) {
      fuState = f;
      fuStatus.textContent = 'iPhone : ' + (f.ios ? '🔴 BLOQUÉ (mise à jour exigée)' : '⚪ libre') + ' · Android : ' + (f.android ? '🔴 BLOQUÉ (mise à jour exigée)' : '⚪ libre');
      fuIos.textContent = f.ios ? '🍎 Désactiver (iPhone)' : '🍎 Exiger la mise à jour (iPhone)';
      fuAnd.textContent = f.android ? '🤖 Désactiver (Android)' : '🤖 Exiger la mise à jour (Android)';
    }
    async function setFu(patch) {
      const on = Object.values(patch)[0];
      if (on && !confirm('La nouvelle version est-elle bien EN LIGNE sur le store ? Sinon les joueurs seront bloqués sans pouvoir mettre à jour.')) return;
      fuIos.disabled = fuAnd.disabled = true;
      try { renderFu(await adminCall('setForceUpdate', patch)); flash(fuMsg, on ? 'Mise à jour exigée ✅ (effet sous 1 min)' : 'Pop-up désactivée.', true); }
      catch (e) { flash(fuMsg, e.message, false); }
      finally { fuIos.disabled = fuAnd.disabled = false; }
    }
    fuIos.addEventListener('click', () => setFu({ ios: !fuState.ios }));
    fuAnd.addEventListener('click', () => setFu({ android: !fuState.android }));
    renderFu(fuState);
    adminCall('getForceUpdate').then(renderFu).catch(() => { fuStatus.textContent = 'Erreur de chargement.'; });
    const forceUpdatePanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Affiche dès le lancement une pop-up de mise à jour (bouton vers le store, croix pour fermer, elle revient à chaque lancement) aux joueurs qui ont une ancienne version de l\'app (sans les appels). À activer seulement quand la nouvelle version est validée et en ligne sur le store.' }),
      el('div', { style: 'margin:10px 0' }, [fuStatus]),
      el('div', { class: 'announce-actions' }, [fuIos, fuAnd]),
      fuMsg,
    ]);
    const promoPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Affiche une annonce promo attirante des offres payantes (réductions + bouton « Voir les offres » vers le paywall) dès que le joueur ouvre le jeu.' }),
      el('div', { style: 'margin:10px 0' }, [promoStatus]),
      el('div', { class: 'announce-actions' }, [promoOnBtn, promoOffBtn]),
      promoMsg,
    ]);

    // --- Rendez-vous débat multijoueur (date programmée) ---
    const rdvStatus = el('div', { class: 'ann-meta', id: 'rdv-status', text: 'Chargement…' });
    const rdvMsg    = el('div', { class: 'admin-msg', id: 'rdv-feedback' });
    const rdvWhen   = el('input', { type: 'datetime-local', id: 'rdv-when' });
    const rdvTitle  = el('input', { type: 'text', id: 'rdv-title', placeholder: 'Titre (optionnel), ex. « Grand {{debat}} du soir »', maxlength: '80' });
    const rdvSetBtn = el('button', { class: 'btn-a primary', text: '📅 Programmer {{le:debat}}' });
    const rdvClrBtn = el('button', { class: 'btn-a mini danger', text: 'Effacer' });
    function renderRdv(ev) {
      if (ev && ev.at) {
        rdvStatus.textContent = '🟢 Programmé : ' + new Date(ev.at).toLocaleString('fr-FR') + (ev.title ? ' , ' + ev.title : '');
      } else { rdvStatus.textContent = '⚪ Aucun {{debat}} programmé'; }
    }
    rdvSetBtn.addEventListener('click', async () => {
      const v = rdvWhen.value;
      if (!v) { flash(rdvMsg, 'Choisis une date et une heure.', false); return; }
      const at = new Date(v).getTime();
      if (!at || at < Date.now()) { flash(rdvMsg, 'La date doit être dans le futur.', false); return; }
      try { renderRdv((await adminCall('setMpEvent', { at, title: rdvTitle.value.trim() })).event); flash(rdvMsg, '{{Debat}} programmé ✅', true); }
      catch (e) { flash(rdvMsg, e.message, false); }
    });
    rdvClrBtn.addEventListener('click', async () => {
      try { renderRdv((await adminCall('setMpEvent', { at: 0 })).event); flash(rdvMsg, 'Rendez-vous effacé.', true); }
      catch (e) { flash(rdvMsg, e.message, false); }
    });
    adminCall('getMpEvent').then(r => renderRdv(r.event)).catch(() => { rdvStatus.textContent = 'Erreur de chargement.'; });
    const rdvPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: '{{Programme}} un rendez-vous pour que les joueurs se retrouvent et débattent en multijoueur à une heure précise (compte à rebours + ajout à l\'agenda côté joueur).' }),
      el('div', { style: 'margin:10px 0' }, [rdvStatus]),
      el('div', { class: 'announce-box' }, [rdvWhen, rdvTitle]),
      el('div', { class: 'announce-actions' }, [rdvSetBtn, rdvClrBtn]),
      rdvMsg,
    ]);

    // --- Compteur de fin de promo (haut du paywall Premium) ---
    const ptStatus = el('div', { class: 'ann-meta', id: 'pt-status', text: 'Chargement…' });
    const ptMsg    = el('div', { class: 'admin-msg', id: 'pt-feedback' });
    const ptWhen   = el('input', { type: 'datetime-local', id: 'pt-when' });
    const ptLabel  = el('input', { type: 'text', id: 'pt-label', placeholder: 'Libellé (optionnel), ex. « 🔥 Offre de lancement — fin dans »', maxlength: '60' });
    const ptSetBtn = el('button', { class: 'btn-a primary', text: '⏱️ Activer le compteur' });
    const ptClrBtn = el('button', { class: 'btn-a mini danger', text: 'Désactiver' });
    function renderPt(t) {
      if (t && t.active && t.endsAt) {
        ptStatus.textContent = '🟢 Actif , fin le ' + new Date(t.endsAt).toLocaleString('fr-FR') + (t.label ? ' , « ' + t.label + ' »' : '');
      } else { ptStatus.textContent = '⚪ Aucun compteur promo actif'; }
    }
    ptSetBtn.addEventListener('click', async () => {
      const v = ptWhen.value;
      if (!v) { flash(ptMsg, 'Choisis une date et une heure de fin.', false); return; }
      const at = new Date(v).getTime();
      if (!at || at < Date.now()) { flash(ptMsg, 'La date de fin doit être dans le futur.', false); return; }
      try { renderPt((await adminCall('setPromoTimer', { active: true, at, label: ptLabel.value.trim() })).timer); flash(ptMsg, 'Compteur activé ✅', true); }
      catch (e) { flash(ptMsg, e.message, false); }
    });
    ptClrBtn.addEventListener('click', async () => {
      try { renderPt((await adminCall('setPromoTimer', { active: false })).timer); flash(ptMsg, 'Compteur désactivé.', true); }
      catch (e) { flash(ptMsg, e.message, false); }
    });
    adminCall('getPromoTimer').then(r => renderPt(r.timer)).catch(() => { ptStatus.textContent = 'Erreur de chargement.'; });
    const promoTimerPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Affiche un compte à rebours de fin de promo en haut des offres Premium du paywall (crée l\'urgence → meilleure conversion).' }),
      el('div', { style: 'margin:10px 0' }, [ptStatus]),
      el('div', { class: 'announce-box' }, [ptWhen, ptLabel]),
      el('div', { class: 'announce-actions' }, [ptSetBtn, ptClrBtn]),
      ptMsg,
    ]);

    // --- Bonus bulletins : packs boostés (150 / 750 / 1500) avec minuteur ---
    const bbStatus = el('div', { class: 'ann-meta', id: 'bb-status', text: 'Chargement…' });
    const bbMsg    = el('div', { class: 'admin-msg', id: 'bb-feedback' });
    const bbWhen   = el('input', { type: 'datetime-local', id: 'bb-when' });
    const bbSetBtn = el('button', { class: 'btn-a primary', text: '🎁 Activer le bonus {{bulletins}}' });
    const bbClrBtn = el('button', { class: 'btn-a mini danger', text: 'Désactiver' });
    function renderBb(b) {
      if (b && b.until && b.until > Date.now()) {
        bbStatus.textContent = '🟢 Actif (packs 150 / 750 / 1500) , fin le ' + new Date(b.until).toLocaleString('fr-FR');
      } else { bbStatus.textContent = '⚪ Aucun bonus {{bulletins}} actif (packs normaux 100 / 500 / 1000)'; }
    }
    bbSetBtn.addEventListener('click', async () => {
      const v = bbWhen.value;
      if (!v) { flash(bbMsg, 'Choisis une date et une heure de fin.', false); return; }
      const at = new Date(v).getTime();
      if (!at || at < Date.now()) { flash(bbMsg, 'La date de fin doit être dans le futur.', false); return; }
      try { renderBb((await adminCall('setBallotBonus', { active: true, at })).bonus); flash(bbMsg, 'Bonus {{bulletins}} activé ✅', true); }
      catch (e) { flash(bbMsg, e.message, false); }
    });
    bbClrBtn.addEventListener('click', async () => {
      try { renderBb((await adminCall('setBallotBonus', { active: false })).bonus); flash(bbMsg, 'Bonus {{bulletins}} désactivé.', true); }
      catch (e) { flash(bbMsg, e.message, false); }
    });
    adminCall('getBallotBonus').then(r => renderBb(r.bonus)).catch(() => { bbStatus.textContent = 'Erreur de chargement.'; });
    const ballotBonusPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Booste les packs {{de:bulletins}} : 100→150, 500→750, 1000→1500 (même prix), jusqu\'à la date choisie. Le paywall barre l\'ancien montant, affiche le nouveau en vert + un compte à rebours.' }),
      el('div', { style: 'margin:10px 0' }, [bbStatus]),
      el('div', { class: 'announce-box' }, [bbWhen]),
      el('div', { class: 'announce-actions' }, [bbSetBtn, bbClrBtn]),
      bbMsg,
    ]);

    // --- Pubs récompensées : activer / désactiver les boutons « regarder une pub » ---
    const arMsg = el('div', { class: 'admin-msg' });
    const arRows = {};
    const AR_LABELS = { energy: ['⚡ Pub pour gagner de l\'énergie', 'Pop-up « L\'énergie » (+10 ⚡)'], ballots: ['🗳️ Pub pour gagner {{des:bulletins}}', 'Pop-up « {{Bulletins}} » (+10 🗳️, ×2/×5 selon l\'offre)'] };
    let arState = { energy: true, ballots: true };
    function renderAr(s) {
      arState = s || arState;
      Object.keys(arRows).forEach(k => {
        const on = arState[k] !== false;
        arRows[k].status.textContent = on ? '🟢 Activé' : '⚪ Désactivé';
        arRows[k].btn.textContent = on ? 'Désactiver' : 'Activer';
        arRows[k].btn.className = 'btn-a mini' + (on ? ' danger' : ' primary');
      });
    }
    const arList = el('div', { style: 'display:flex;flex-direction:column;gap:10px;margin-top:10px' }, Object.keys(AR_LABELS).map(k => {
      const status = el('span', { class: 'ann-meta', text: '…' });
      const btn = el('button', { class: 'btn-a mini', text: '…' });
      btn.addEventListener('click', async () => {
        btn.disabled = true;
        try { renderAr((await adminCall('setAdRewards', { [k]: arState[k] === false })).adRewards); flash(arMsg, 'Enregistré ✅ (effet au prochain chargement du jeu)', true); }
        catch (e) { flash(arMsg, e.message, false); }
        btn.disabled = false;
      });
      arRows[k] = { status, btn };
      return el('div', { style: 'display:flex;align-items:center;gap:10px;flex-wrap:wrap' }, [
        el('div', { style: 'flex:1;min-width:180px' }, [el('div', { text: AR_LABELS[k][0], style: 'font-weight:700' }), el('div', { class: 'ann-meta', text: AR_LABELS[k][1] })]),
        status, btn,
      ]);
    }));
    adminCall('getAdRewards').then(r => renderAr(r.adRewards)).catch(() => flash(arMsg, 'Erreur de chargement.', false));
    const adRewardsPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Affiche ou masque les boutons « Regarder une pub » dans l\'app (joueurs non Premium). Désactivé = le bouton disparaît ; pour {{les:bulletins}}, le serveur refuse aussi la récompense.' }),
      arList, arMsg,
    ]);

    // --- Actualité du jour : thèmes + faits distillés des flux RSS (ce que l'IA utilise) ---
    const nwStatus = el('div', { class: 'ann-meta', text: 'Chargement…' });
    const nwMsg = el('div', { class: 'admin-msg' });
    const nwTopics = el('div', { class: 'news-chips' });
    const nwFacts = el('ol', { class: 'news-facts' });
    const nwRefresh = el('button', { class: 'btn-a mini', text: '🔄 Régénérer maintenant' });
    function renderNw(n) {
      n = n || {};
      const topics = Array.isArray(n.topics) ? n.topics : [], facts = Array.isArray(n.facts) ? n.facts : [];
      nwTopics.innerHTML = ''; nwFacts.innerHTML = '';
      topics.forEach(t => nwTopics.appendChild(el('span', { class: 'news-chip', text: t })));
      facts.forEach(f => nwFacts.appendChild(el('li', { text: f })));
      const stale = n.date && n.today && n.date !== n.today;
      nwStatus.textContent = !topics.length
        ? '⚪ Aucune actualité en cache (elle se génère au premier scénario du jour).'
        : `${stale ? '🟠 Actualité du ' + n.date + ' (pas encore régénérée aujourd\'hui)' : '🟢 Actualité du jour'} · ${topics.length} thèmes · ${facts.length} faits`
          + (n.at ? ` · générée le ${new Date(n.at).toLocaleString('fr-FR')}` : '')
          + (n.sources ? ` · ${n.sources} titres RSS lus` : '');
    }
    nwRefresh.addEventListener('click', async () => {
      nwRefresh.disabled = true; flash(nwMsg, 'Lecture des flux + synthèse IA…', true);
      try { renderNw((await adminCall('refreshNewsTopics')).news); flash(nwMsg, 'Actualité régénérée ✅', true); }
      catch (e) { flash(nwMsg, e.message, false); }
      nwRefresh.disabled = false;
    });
    adminCall('getNewsTopics').then(r => renderNw(r.news)).catch(() => { nwStatus.textContent = 'Erreur de chargement.'; });
    const newsPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Générée automatiquement une fois par jour à partir des flux RSS. Les THÈMES servent de sujets ({{debats}}, ClashApp, causes de la manif…), les FAITS nourrissent les répliques de l\'IA et le bandeau BFN TV.' }),
      el('div', { style: 'margin:10px 0' }, [nwStatus]),
      el('div', { class: 'news-sub', text: 'Thèmes' }), nwTopics,
      el('div', { class: 'news-sub', text: 'Faits du jour' }), nwFacts,
      el('div', { class: 'announce-actions' }, [nwRefresh]),
      nwMsg,
    ]);

    // --- Sujets de la semaine : priorité dans les dialogues de l'IA + le bandeau d'info ---
    const wkStatus = el('div', { class: 'ann-meta', text: 'Chargement…' });
    const wkMsg = el('div', { class: 'admin-msg' });
    const wkInputs = [1, 2, 3].map(i => el('input', { type: 'text', class: 'admin-search', maxlength: '160', placeholder: `Sujet ${i} (ex. « la polémique du moment sur… »)` }));
    const wkSave = el('button', { class: 'btn-a primary', text: '📰 Enregistrer les sujets' });
    const wkClear = el('button', { class: 'btn-a mini danger', text: 'Tout effacer' });
    function renderWk(w) {
      const t = (w && Array.isArray(w.topics)) ? w.topics : [];
      wkInputs.forEach((inp, i) => { inp.value = t[i] || ''; });
      wkStatus.textContent = t.length
        ? `🟢 ${t.length} sujet(s) actif(s) · mis à jour le ${new Date(w.updatedAt).toLocaleString('fr-FR')}`
        : '⚪ Aucun sujet de la semaine (l\'IA utilise seulement l\'actualité du jour)';
    }
    wkSave.addEventListener('click', async () => {
      const topics = wkInputs.map(i => i.value.trim()).filter(Boolean);
      try { renderWk((await adminCall('setWeeklyTopics', { topics })).weekly); flash(wkMsg, 'Sujets enregistrés ✅', true); }
      catch (e) { flash(wkMsg, e.message, false); }
    });
    wkClear.addEventListener('click', async () => {
      try { renderWk((await adminCall('setWeeklyTopics', { topics: [] })).weekly); flash(wkMsg, 'Sujets effacés.', true); }
      catch (e) { flash(wkMsg, e.message, false); }
    });
    adminCall('getWeeklyTopics').then(r => renderWk(r.weekly)).catch(() => { wkStatus.textContent = 'Erreur de chargement.'; });
    const weeklyPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Jusqu\'à 3 sujets chauds que l\'IA exploite EN PRIORITÉ dans les scénarios (au moins un tour sur trois) et dans le bandeau « BFN TV » de la page {{de:campagne}}. Écris-les en clair, l\'IA transpose avec les noms parodiques du jeu.' }),
      el('div', { style: 'margin:10px 0' }, [wkStatus]),
      el('div', { class: 'announce-box', style: 'display:flex;flex-direction:column;gap:8px' }, wkInputs),
      el('div', { class: 'announce-actions' }, [wkSave, wkClear]),
      wkMsg,
    ]);

    // --- Table des comptes ---
    const search = el('input', { class: 'admin-search', type: 'text', placeholder: 'Rechercher (email, nom {{de:candidat}}, parti)…' });
    const count  = el('span', { class: 'admin-count', id: 'admin-count', text: '…' });
    const refresh = el('button', { class: 'btn-a mini', text: '↻ Rafraîchir' });
    const feedback = el('div', { class: 'admin-msg', id: 'admin-feedback' });
    const tbody = el('tbody', { id: 'admin-rows' });

    search.addEventListener('input', () => { accountsExpanded = false; renderRows(search.value.trim().toLowerCase(), tbody, count, feedback); });
    refresh.addEventListener('click', () => loadAccounts(search, tbody, count, feedback, true));

    // Filtre « pseudos douteux » : scanne tous les candidats perso (insultes, haine, sexuel,
    // nazisme, vrais politiciens…) et n'affiche que les comptes concernés. Ne supprime rien.
    const flagBtn = el('button', { class: 'btn-a mini', text: '🚩 Pseudos douteux' });
    flagBtn.addEventListener('click', async () => {
      if (flaggedNames) {
        flaggedNames = null; flagBtn.textContent = '🚩 Pseudos douteux';
        accountsExpanded = false; renderRows(search.value.trim().toLowerCase(), tbody, count, feedback);
        return;
      }
      flagBtn.disabled = true; flagBtn.textContent = '⏳ Analyse des noms…';
      try {
        const r = await adminCall('flagNames');
        flaggedNames = r.flagged || {};
        flagBtn.textContent = '✕ Tous les comptes';
        accountsExpanded = false;
        renderRows(search.value.trim().toLowerCase(), tbody, count, feedback);
        flash(feedback, Object.keys(flaggedNames).length + ' compte(s) signalé(s) sur ' + (r.scanned || 0) + ' {{candidats}} perso analysés' + (r.moderation ? '' : ' (liste de mots seule : pas de clé OpenAI)') + '.', true);
      } catch (e) {
        flagBtn.textContent = '🚩 Pseudos douteux';
        flash(feedback, e.message, false);
      } finally { flagBtn.disabled = false; }
    });

    // Bouton « voir plus / réduire » sous le tableau des comptes.
    const accountsMoreBtn = el('button', { class: 'btn-a mini', id: 'admin-more' });
    const accountsMoreWrap = el('div', { class: 'list-more', id: 'admin-more-wrap', hidden: 'hidden' }, [accountsMoreBtn]);
    accountsMoreBtn.addEventListener('click', () => {
      accountsExpanded = !accountsExpanded;
      renderRows(search.value.trim().toLowerCase(), tbody, count, feedback);
    });

    const table = el('div', { class: 'admin-table-wrap' }, [
      el('table', { class: 'admin-table' }, [
        el('thead', {}, [ el('tr', {}, [
          el('th', { text: 'Inscrit' }),
          el('th', { text: 'Email' }),
          el('th', { text: '{{Candidat}}' }),
          el('th', { text: 'Popularité' }),
          el('th', { text: 'Scénarios' }),
          el('th', { text: 'Statut' }),
          el('th', { text: 'Actions' }),
        ])]),
        tbody,
      ]),
    ]);

    // --- Messages personnels en attente (annonces ciblées par compte) ---
    const pendMsg  = el('div', { class: 'admin-msg', id: 'pending-feedback' });
    const pendList = el('div', { class: 'ann-list', id: 'pending-list' }, [el('div', { class: 'empty', text: 'Chargement…' })]);
    const pendRefresh = el('button', { class: 'btn-a mini', text: '↻ Rafraîchir' });

    function loadPending() {
      pendList.innerHTML = '';
      pendList.appendChild(el('div', { class: 'empty', text: 'Chargement…' }));
      adminCall('listPending')
        .then(r => renderPending(r.pending))
        .catch(() => { pendList.innerHTML = ''; pendList.appendChild(el('div', { class: 'empty', text: 'Erreur de chargement.' })); });
    }
    function renderPending(list) {
      renderCollapsibleList(pendList, list, pendingRow, 'pending', 'Aucun message personnel en attente.');
    }
    function pendingRow(p) {
      const seen = !!p.seenAt;
      const statusTxt = seen ? 'vu ' + dateFr(p.seenAt) : 'pas encore vu';
      const clearBtn = el('button', { class: 'btn-a mini danger', text: 'Effacer' });
      clearBtn.addEventListener('click', async () => {
        if (!confirm('Effacer le message personnel de ' + (p.email || p.id) + ' ?')) return;
        clearBtn.disabled = true;
        try { await adminCall('notifyUser', { id: p.id, message: '' }); loadPending(); }
        catch (e) { flash(pendMsg, e.message, false); clearBtn.disabled = false; }
      });
      return el('div', { class: 'ann-row' + (seen ? '' : ' active') }, [
        el('span', { class: 'ann-dot ' + (seen ? 'off' : 'on') }),
        el('div', { class: 'ann-body' }, [
          el('b', {}, [
            el('span', { class: 'confid-email', text: (p.email || p.id) }),
            p.title ? ', ' + p.title : '',
          ]),
          el('div', { class: 'ann-preview', text: (p.message || '').replace(/\s+/g, ' ').slice(0, 120) }),
          el('div', { class: 'ann-meta', text: statusTxt + ' · envoyé ' + dateFr(p.createdAt) }),
        ]),
        el('div', { class: 'ann-actions' }, [clearBtn]),
      ]);
    }
    pendRefresh.addEventListener('click', loadPending);

    const pendingPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'admin-tools' }, [pendRefresh]),
      pendMsg,
      pendList,
    ]);

    // --- Boîte à idées : propositions des joueurs (candidats, gameplay, bugs) ---
    const sugCount   = el('span', { class: 'admin-count', id: 'sug-count', text: '…' });
    const sugRefresh = el('button', { class: 'btn-a mini', text: '↻ Rafraîchir' });
    const sugMsg     = el('div', { class: 'admin-msg', id: 'sug-feedback' });
    const sugList    = el('div', { class: 'ann-list', id: 'sug-list' }, [el('div', { class: 'empty', text: 'Chargement…' })]);

    function loadSuggestions() {
      sugList.innerHTML = '';
      sugList.appendChild(el('div', { class: 'empty', text: 'Chargement…' }));
      adminCall('listSuggestions')
        .then(r => renderSuggestions(r.suggestions))
        .catch(() => { sugList.innerHTML = ''; sugList.appendChild(el('div', { class: 'empty', text: 'Erreur de chargement.' })); });
    }
    function renderSuggestions(list) {
      sugList.innerHTML = '';
      const open = (list || []).filter(s => !s.closed).length;
      sugCount.textContent = (list ? list.length : 0) + ' idée' + ((list && list.length > 1) ? 's' : '') + ' · ' + open + ' ouverte' + (open > 1 ? 's' : '');
      renderCollapsibleList(sugList, list, suggestionRow, 'suggestions', 'Aucune idée pour le moment.');
    }
    function suggestionRow(s) {
      const closeBtn = el('button', { class: 'btn-a mini', text: s.closed ? 'Close' : 'Clore' });
      closeBtn.disabled = !!s.closed;
      closeBtn.addEventListener('click', async () => {
        closeBtn.disabled = true;
        try { await adminCall('closeSuggestion', { userId: s.userId, id: s.id }); loadSuggestions(); }
        catch (e) { flash(sugMsg, e.message, false); closeBtn.disabled = false; }
      });
      const delBtn = el('button', { class: 'btn-a mini danger', text: 'Supprimer' });
      delBtn.addEventListener('click', async () => {
        if (!confirm('Supprimer définitivement cette idée ?')) return;
        try { await adminCall('deleteSuggestion', { userId: s.userId, id: s.id }); loadSuggestions(); }
        catch (e) { flash(sugMsg, e.message, false); }
      });
      return el('div', { class: 'ann-row' + (s.closed ? ' done' : ' active') }, [
        el('div', { class: 'ann-body' }, [
          el('div', { class: 'sug-text', text: s.text || '' }),
          el('div', { class: 'ann-meta' }, [
            (s.closed ? 'clos · ' : ''),
            el('span', { class: 'confid-email', text: (s.email || s.userId) }),
            ' · ' + dateFr(s.createdAt),
          ]),
        ]),
        el('div', { class: 'ann-actions' }, [closeBtn, delBtn]),
      ]);
    }
    sugRefresh.addEventListener('click', loadSuggestions);

    const suggestPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'admin-tools' }, [sugRefresh, sugCount]),
      sugMsg,
      sugList,
    ]);

    // --- La Place « Si j'étais président… » : modération des propositions ---
    const brdCount   = el('span', { class: 'admin-count', id: 'brd-count', text: '…' });
    const brdRefresh = el('button', { class: 'btn-a mini', text: '↻ Rafraîchir' });
    const brdMsg     = el('div', { class: 'admin-msg', id: 'brd-feedback' });
    const brdList    = el('div', { class: 'ann-list', id: 'brd-list' }, [el('div', { class: 'empty', text: 'Chargement…' })]);

    function loadBoard() {
      brdList.innerHTML = '';
      brdList.appendChild(el('div', { class: 'empty', text: 'Chargement…' }));
      adminCall('listBoardPosts')
        .then(r => renderBoard(r.posts))
        .catch(() => { brdList.innerHTML = ''; brdList.appendChild(el('div', { class: 'empty', text: 'Erreur de chargement.' })); });
    }
    function renderBoard(list) {
      brdCount.textContent = (list ? list.length : 0) + ' proposition' + ((list && list.length > 1) ? 's' : '');
      renderCollapsibleList(brdList, list, boardRow, 'board', 'Aucune proposition pour le moment.');
    }
    function boardRow(p) {
      const delBtn = el('button', { class: 'btn-a mini danger', text: 'Supprimer' });
      delBtn.addEventListener('click', async () => {
        if (!confirm('Supprimer définitivement cette proposition ?')) return;
        try { await adminCall('deleteBoardPost', { id: p.id }); loadBoard(); }
        catch (e) { flash(brdMsg, e.message, false); }
      });
      return el('div', { class: 'ann-row active' }, [
        el('div', { class: 'ann-body' }, [
          el('div', { class: 'sug-text', text: 'Si j\'étais {{president}}… ' + (p.text || '') }),
          el('div', { class: 'ann-meta' }, [
            (p.score > 0 ? '+' : '') + (p.score || 0) + ' 🗳️ · ',
            el('span', { class: 'confid-email', text: (p.name || '') + (p.email ? ' (' + p.email + ')' : '') }),
            ' · ' + dateFr(p.createdAt),
          ]),
        ]),
        el('div', { class: 'ann-actions' }, [delBtn]),
      ]);
    }
    brdRefresh.addEventListener('click', loadBoard);

    const boardPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'admin-tools' }, [brdRefresh, brdCount]),
      brdMsg,
      brdList,
    ]);

    // Contenu & événements (ce que voient les joueurs)
    pages.contenu.appendChild(section('Actualité du jour (utilisée par l\'IA)', newsPanel));
    pages.contenu.appendChild(section('Sujets de la semaine (dialogues + bandeau BFN TV)', weeklyPanel));
    pages.contenu.appendChild(section('Annonces (boîte de réception des joueurs)', announcePanel));
    pages.contenu.appendChild(section('Rendez-vous {{debat}} multijoueur', rdvPanel));
    pages.contenu.appendChild(el('div', { class: 'charts-2col' }, [
      section('Annonce promo (offres payantes)', promoPanel),
      section('Compteur de fin de promo (paywall)', promoTimerPanel),
    ]));
    pages.contenu.appendChild(section('Mise à jour obligatoire de l\'app', forceUpdatePanel));
    pages.contenu.appendChild(section('Bonus {{bulletins}} (packs boostés + minuteur)', ballotBonusPanel));
    pages.contenu.appendChild(section('Pubs récompensées (boutons « regarder une pub »)', adRewardsPanel));
    // --- Mot de passe oublié : code de réinitialisation (48 h, usage unique) ---
    const rcEmail = el('input', { type: 'email', class: 'admin-search', placeholder: 'E-mail du compte (celui avec lequel le joueur t\'a écrit)' });
    const rcBtn = el('button', { class: 'btn-a primary', text: '🔑 Générer un code' });
    const rcMsg = el('div', { class: 'admin-msg' });
    const rcOut = el('div', { class: 'reset-code-out', hidden: 'hidden' });
    rcBtn.addEventListener('click', async () => {
      const email = rcEmail.value.trim();
      if (!email) { flash(rcMsg, 'Indique l\'e-mail du compte.', false); return; }
      rcBtn.disabled = true;
      try {
        const r = await adminCall('createResetCode', { email });
        const until = new Date(r.exp).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
        const message = `Bonjour ! Voici ton code pour changer ton mot de passe sur {{marque}} : ${r.code}\n\nSur la page de connexion, appuie sur « Mot de passe oublié ? », saisis ton e-mail (${r.email}), ce code et ton nouveau mot de passe. Le code est valable jusqu'au ${until} et ne sert qu'une fois.`;
        rcOut.innerHTML = '';
        const codeEl = el('div', { class: 'reset-code-big', text: r.code });
        const copyCode = el('button', { class: 'btn-a mini', text: '📋 Copier le code' });
        const copyMsg = el('button', { class: 'btn-a mini', text: '✉️ Copier le message pour le joueur' });
        const copy = async (txt, btn) => { try { await navigator.clipboard.writeText(txt); btn.textContent = '✅ Copié'; } catch (_) { btn.textContent = 'Copie impossible'; } };
        copyCode.addEventListener('click', () => copy(r.code, copyCode));
        copyMsg.addEventListener('click', () => copy(message, copyMsg));
        rcOut.append(
          el('div', { class: 'ann-meta', text: `Code pour ${r.email} · valable jusqu'au ${until} · usage unique` }),
          codeEl,
          el('div', { class: 'announce-actions' }, [copyCode, copyMsg]),
        );
        rcOut.hidden = false;
        flash(rcMsg, 'Code généré ✅ Envoie-le au joueur.', true);
      } catch (e) { rcOut.hidden = true; flash(rcMsg, e.message, false); }
      finally { rcBtn.disabled = false; }
    });
    const resetPanel = el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Un joueur a oublié son mot de passe et t\'a écrit ? Vérifie que son e-mail vient bien de l\'adresse du compte, génère un code ici et envoie-le lui. Il le saisit dans « Mot de passe oublié ? » avec un nouveau mot de passe. Le code est lié à ce compte, valable 48 h et à usage unique.' }),
      el('div', { class: 'admin-tools', style: 'margin-top:12px' }, [rcEmail, rcBtn]),
      rcMsg,
      rcOut,
    ]);

    // Modération (ce qu'écrivent les joueurs + comptes)
    /* ======================= PARTIS (modération des clans) ======================= */
    const clMsg = el('div', { class: 'admin-msg' });
    const clSearch = el('input', { type: 'search', class: 'admin-search', placeholder: 'Rechercher {{un:clan}} (nom ou id)' });
    const clRefresh = el('button', { class: 'btn-a mini', text: '↻ Rafraîchir' });
    const clCount = el('span', { class: 'ann-meta' });
    const clList = el('div', { class: 'admin-list' }, [el('div', { class: 'ann-meta', text: 'Chargement…' })]);
    const clReports = el('div', { class: 'admin-list' });
    const clPhotos = el('div', { class: 'admin-list' });
    let clData = null;
    const LV = ['Gratuit', 'Basique', 'Premium', 'Premium+'];
    async function clRun(action, extra, okTxt) {
      try { const r = await adminCall(action, extra); flash(clMsg, okTxt + (r && r.dissolved ? ' {{Le:clan}} a été dissous (plus aucun Premium).' : ''), true); await loadClans(); return r; }
      catch (e) { flash(clMsg, e.message, false); }
    }
    // Détail d'un parti : membres (exclure) + chat (supprimer un message / vider)
    async function openClanDetail(c, box) {
      if (!box.hidden) { box.hidden = true; return; }
      box.hidden = false; box.innerHTML = ''; box.appendChild(el('div', { class: 'ann-meta', text: 'Chargement…' }));
      try {
        const d = await adminCall('clanDetail', { id: c.id });
        box.innerHTML = '';
        box.appendChild(el('div', { class: 'ann-meta', text: `${d.members.length} membres · ${d.requests} demande(s) en attente` }));
        d.members.forEach(m => {
          const kick = el('button', { class: 'btn-a mini danger', text: 'Exclure' });
          kick.addEventListener('click', () => { if (confirm('Exclure ' + m.name + ' {{du:clan}} ?')) clRun('clanKick', { id: c.id, uid: m.id }, m.name + ' exclu.'); });
          box.appendChild(el('div', { class: 'admin-row' }, [
            el('div', {}, [el('strong', { text: (m.admin ? '👑 ' : '') + m.name }), el('div', { class: 'ann-meta', text: `${m.email || m.id} · ${LV[m.level] || 'Gratuit'} · membre depuis le ${dateFr(m.joinedAt)}` })]), kick]));
        });
        const clear = el('button', { class: 'btn-a mini danger', text: '🧹 Vider le chat' });
        clear.addEventListener('click', () => { if (confirm('Supprimer tous les messages du chat de {{ce:clan}} ?')) clRun('clanClearChat', { id: c.id }, 'Chat vidé.'); });
        box.appendChild(el('div', { class: 'admin-tools' }, [el('strong', { text: `💬 Chat (${d.chat.length} messages, les plus récents d'abord)` }), clear]));
        if (!d.chat.length) box.appendChild(el('div', { class: 'ann-meta', text: 'Aucun message.' }));
        d.chat.forEach(m => {
          const del = el('button', { class: 'btn-a mini danger', text: 'Supprimer' });
          del.addEventListener('click', async () => { try { await adminCall('clanDelMsg', { id: c.id, mid: m.id }); row.remove(); } catch (e) { flash(clMsg, e.message, false); } });
          const row = el('div', { class: 'admin-row' }, [el('div', {}, [el('strong', { text: m.n + ' : ' }), document.createTextNode(m.t), el('div', { class: 'ann-meta', text: dateFr(m.ts) })]), del]);
          box.appendChild(row);
        });
      } catch (e) { box.innerHTML = ''; box.appendChild(el('div', { class: 'ann-meta', text: 'Erreur : ' + e.message })); }
    }
    function renderClans() {
      if (!clData) return;
      const q = clSearch.value.trim().toLowerCase();
      const list = clData.clans.filter(c => !q || c.name.toLowerCase().includes(q) || c.id.includes(q));
      clCount.textContent = `${fmt(clData.clans.length)} partis · ${fmt(clData.clans.filter(c => c.certified).length)} certifiés`;
      clList.innerHTML = '';
      if (!list.length) clList.appendChild(el('div', { class: 'ann-meta', text: q ? 'Aucun parti ne correspond.' : 'Aucun parti pour l\'instant.' }));
      list.forEach(c => {
        const detail = el('div', { class: 'clan-adm-detail', hidden: 'hidden' });
        const see = el('button', { class: 'btn-a mini', text: '👁️ Membres & chat' });
        const cert = el('button', { class: 'btn-a mini' + (c.certified ? ' danger' : ''), text: c.certified ? 'Retirer la certification' : '✔ Certifier' });
        const ren = el('button', { class: 'btn-a mini', text: '✏️ Renommer' });
        const ph = c.photo ? el('button', { class: 'btn-a mini', text: '🖼️ Retirer la photo' }) : null;
        const del = el('button', { class: 'btn-a mini danger', text: '🗑️ Dissoudre' });
        see.addEventListener('click', () => openClanDetail(c, detail));
        cert.addEventListener('click', () => clRun('certifyClan', { id: c.id, on: !c.certified }, c.certified ? 'Certification retirée.' : '{{Clan}} certifié ✅ (places illimitées, nom officiel autorisé)'));
        ren.addEventListener('click', () => { const n = prompt('Nouveau nom {{du:clan}} ({{un:clan}} certifié peut porter le nom officiel) :', c.name); if (n) clRun('clanRename', { id: c.id, name: n }, '{{Clan}} renommé.'); });
        if (ph) ph.addEventListener('click', () => clRun('clanRemovePhoto', { id: c.id }, 'Photo retirée.'));
        del.addEventListener('click', () => { if (confirm('Dissoudre « ' + c.name + ' » ? Tous les membres seront libérés.')) clRun('deleteClan', { id: c.id }, '{{Clan}} dissous.'); });
        const thumb = c.photo ? el('img', { class: 'clan-adm-ph', src: c.photo, alt: '' }) : el('span', { class: 'clan-adm-ph', text: '🏛️' });
        clList.appendChild(el('div', { class: 'clan-adm' }, [
          el('div', { class: 'admin-row' }, [
            el('div', { class: 'clan-adm-head' }, [thumb, el('div', {}, [el('strong', { text: (c.certified ? '✔ ' : '') + c.name }),
              el('div', { class: 'ann-meta', text: `${c.count}${c.cap == null ? ' (illimité)' : '/' + c.cap} membres · ${c.open ? 'ouvert' : 'sur demande'} · ${fmt(c.week)} 🏆 cette semaine · créé le ${dateFr(c.at)} · id ${c.id}` })])]),
            el('div', { class: 'announce-actions' }, [see, cert, ren, ph, del]),
          ]), detail]));
      });
      clReports.innerHTML = '';
      const clearRep = el('button', { class: 'btn-a mini', text: 'Tout marquer comme traité' });
      clearRep.addEventListener('click', () => { if (confirm('Effacer la liste des signalements ?')) clRun('clearClanReports', {}, 'Signalements effacés.'); });
      clReports.appendChild(el('div', { class: 'admin-tools' }, [el('strong', { text: `⚑️ Messages signalés (${clData.reports.length})` }), clData.reports.length ? clearRep : null]));
      if (!clData.reports.length) clReports.appendChild(el('div', { class: 'ann-meta', text: 'Aucun signalement.' }));
      clData.reports.forEach(x => {
        const del = el('button', { class: 'btn-a mini danger', text: 'Supprimer le message' });
        del.addEventListener('click', () => clRun('clanDelMsg', { id: x.clanId, mid: x.msg && x.msg.id }, 'Message supprimé.'));
        clReports.appendChild(el('div', { class: 'admin-row' }, [el('div', {}, [
          el('strong', { text: '« ' + (x.msg && x.msg.t || '') + ' »' }),
          el('div', { class: 'ann-meta', text: `par ${(x.msg && x.msg.n) || '?'} · parti « ${x.clan} » · signalé par ${x.byName || x.by} · ${dateFr(x.at)}` })]), del]));
      });
      clPhotos.innerHTML = '';
      clPhotos.appendChild(el('strong', { text: `📷 Photos {{de:candidats}} perso refusées par l'IA (${clData.photoRejects.length})` }));
      if (!clData.photoRejects.length) clPhotos.appendChild(el('div', { class: 'ann-meta', text: 'Aucune.' }));
      clData.photoRejects.forEach(x => clPhotos.appendChild(el('div', { class: 'admin-row' }, [el('div', {}, [
        el('strong', { text: x.name || '(sans nom)' }), el('div', { class: 'ann-meta', text: `${x.email || x.uid} · motif : ${x.why} · ${dateFr(x.at)}` })])])));
    }
    async function loadClans() {
      try { clData = await adminCall('listClans'); renderClans(); }
      catch (e) { clList.innerHTML = ''; clList.appendChild(el('div', { class: 'ann-meta', text: 'Erreur : ' + e.message })); }
    }
    clRefresh.addEventListener('click', loadClans);
    clSearch.addEventListener('input', renderClans);
    loadClans();
    pages.partis.appendChild(section('{{Clans}}', el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Certifier {{un:clan}} seulement après vérification par e-mail que c\'est un représentant officiel : badge ✔, places illimitées et droit de porter le nom d\'un vrai parti (utilise « Renommer »). Exclure un membre ou dissoudre {{un:clan}} le prévient par un message.' }),
      el('div', { class: 'admin-tools' }, [clSearch, clRefresh, clCount]), clMsg, clList,
    ])));
    pages.partis.appendChild(section('Signalements du chat {{des:clans}}', el('div', { class: 'stats-panel' }, [clReports])));
    pages.partis.appendChild(section('Modération des photos', el('div', { class: 'stats-panel' }, [
      el('div', { class: 'ann-meta', text: 'Les photos {{de:candidats}} perso et {{de:clans}} sont vérifiées par la modération d\'images gratuite d\'OpenAI (nudité, violence, haine). Une photo refusée n\'est pas enregistrée et le joueur en est prévenu.' }), clPhotos,
    ])));
    pages.moderation.appendChild(section('Mot de passe oublié : code de réinitialisation', resetPanel));
    pages.moderation.appendChild(section('Messages personnels en attente', pendingPanel));
    pages.moderation.appendChild(section('Boîte à idées des joueurs', suggestPanel));
    pages.moderation.appendChild(section('La Place « Si j\'étais {{president}}… »', boardPanel));
    pages.moderation.appendChild(section('Comptes',
      el('div', { class: 'admin-tools' }, [search, refresh, flagBtn, count]),
      feedback,
      table,
      accountsMoreWrap,
    ));

    renderAudit();

    // Chargements initiaux
    adminCall('listAnnouncements')
      .then(r => renderAnnList(r.announcements))
      .catch(() => { annList.innerHTML = ''; annList.appendChild(el('div', { class: 'empty', text: 'Erreur de chargement.' })); });

    loadPending();
    loadSuggestions();
    loadBoard();
    loadAccounts(search, tbody, count, feedback);
  }

  // Agrandit une photo de candidat dans une lightbox plein écran.
  function openLightbox(src) {
    let ov = document.getElementById('lightbox');
    if (!ov) {
      ov = document.createElement('div');
      ov.id = 'lightbox';
      ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.85);display:grid;place-items:center;z-index:9999;cursor:zoom-out;padding:24px;';
      const im = document.createElement('img');
      im.id = 'lightbox-img';
      im.style.cssText = 'max-width:90vw;max-height:90vh;border-radius:14px;box-shadow:0 12px 60px rgba(0,0,0,.6);';
      ov.appendChild(im);
      ov.addEventListener('click', () => { ov.style.display = 'none'; });
      document.body.appendChild(ov);
    }
    document.getElementById('lightbox-img').src = src;
    ov.style.display = 'grid';
  }

  function flash(elm, msg, ok) {
    elm.textContent = msg;
    elm.className = 'admin-msg ' + (ok ? 'ok' : 'ko');
    if (ok) setTimeout(() => { if (elm.textContent === msg) elm.textContent = ''; }, 4000);
  }

  async function loadAccounts(search, tbody, count, feedback, fresh) {
    tbody.innerHTML = '';
    tbody.appendChild(el('tr', {}, [el('td', { colspan: '7', class: 'empty', text: 'Chargement…' })]));
    try {
      const r = await adminCall('list', fresh ? { fresh: true } : {});
      allAccounts = r.accounts || [];
      renderRows(search.value.trim().toLowerCase(), tbody, count, feedback);
    } catch (e) {
      tbody.innerHTML = '';
      tbody.appendChild(el('tr', {}, [el('td', { colspan: '7', class: 'empty', text: 'Erreur : ' + e.message })]));
    }
  }

  function renderRows(q, tbody, count, feedback) {
    const rows = allAccounts.filter(a => {
      if (flaggedNames && !flaggedNames[a.id]) return false;
      if (!q) return true;
      const hay = [a.email, a.candidate && a.candidate.name, a.candidate && a.candidate.party]
        .filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });
    count.textContent = rows.length + ' / ' + allAccounts.length + ' comptes' + (flaggedNames ? ' · 🚩 signalés' : '');
    tbody.innerHTML = '';
    const moreWrap = document.getElementById('admin-more-wrap');
    const moreBtn  = document.getElementById('admin-more');
    if (rows.length === 0) {
      tbody.appendChild(el('tr', {}, [el('td', { colspan: '7', class: 'empty', text: 'Aucun compte.' })]));
      if (moreWrap) moreWrap.hidden = true;
      return;
    }
    const shown = accountsExpanded ? rows : rows.slice(0, LIST_LIMIT);
    for (const a of shown) tbody.appendChild(accountRow(a, tbody, count, feedback));
    loadRowPhotos(shown);
    if (moreWrap && moreBtn) {
      if (rows.length > LIST_LIMIT) {
        moreWrap.hidden = false;
        moreBtn.textContent = accountsExpanded ? '▲ Réduire' : ('▼ Voir les ' + (rows.length - LIST_LIMIT) + ' autres');
      } else {
        moreWrap.hidden = true;
      }
    }
  }

  // Photos des candidats perso : la liste des comptes ne les contient plus (trop lourd),
  // on les demande par paquets de 60 pour les seules lignes affichées, puis on les garde.
  const photoCache = {};
  async function loadRowPhotos(rows) {
    const ids = rows.filter(a => a.candidate && a.candidate.hasPhoto && !(a.id in photoCache)).map(a => a.id);
    for (let i = 0; i < ids.length; i += 60) {
      try {
        const r = await adminCall('photos', { ids: ids.slice(i, i + 60) });
        for (const id of ids.slice(i, i + 60)) photoCache[id] = (r.photos && r.photos[id]) || null;
      } catch (_) { return; }
    }
    document.querySelectorAll('img[data-photo-of]').forEach(img => {
      const p = photoCache[img.dataset.photoOf];
      if (p && !img.getAttribute('src')) img.src = p;
    });
  }

  function accountRow(a, tbody, count, feedback) {
    const c = a.candidate;
    // Cellule candidat (photo + nom)
    let candCell;
    if (c) {
      const known = photoCache[a.id];
      const img = c.hasPhoto
        ? el('img', { ...(known ? { src: known } : {}), 'data-photo-of': a.id, alt: '', title: 'Agrandir', style: 'cursor:zoom-in' })
        : el('div', { class: 'noimg', text: c.custom ? '👤' : '🏛️' });
      if (c.hasPhoto) img.addEventListener('click', () => { if (img.src) openLightbox(img.src); });
      candCell = el('div', { class: 'cell-cand' }, [
        img,
        el('div', { class: 'cn' }, [
          el('b', { text: c.name || '…' }),
          el('small', { text: (c.custom ? 'perso' : (c.id || '…')) + (c.party ? ' · ' + c.party : '') }),
        ]),
      ]);
    } else {
      candCell = el('span', { class: 'empty', text: '…' });
    }
    // Filtre « pseudos douteux » : nom(s) en cause + raison (y compris les autres sauvegardes)
    const flags = flaggedNames && flaggedNames[a.id];
    if (flags) {
      candCell = el('div', {}, [candCell, ...flags.map(f => el('div', { class: 'name-flag',
        text: '🚩 ' + [f.name, f.party].filter(Boolean).join(' · ') + (f.slot ? ' (sauvegarde ' + (f.slot + 1) + ')' : '') + ' → ' + f.reason }))]);
    }

    // Statut (badges), affiche l'offre exacte
    const TIER_LABELS = { basique: 'Basique', premium: 'Premium', premiumplus: 'Premium+' };
    const status = el('div', { class: 'cell-actions' });
    if (a.tier) status.appendChild(el('span', { class: 'pill pill-prem', text: TIER_LABELS[a.tier] || 'Premium' }));
    if (a.apple)   status.appendChild(el('span', { class: 'pill pill-apple', text: 'Apple' }));
    if (!a.tier && !a.apple) status.appendChild(el('span', { class: 'empty', text: '…' }));

    // Actions
    const actions = el('div', { class: 'cell-actions' });

    // 3 boutons pour accorder une offre manuellement + Retirer.
    async function grantTier(tier, label) {
      try {
        await adminCall('setPremium', { id: a.id, premium: true, tier });
        a.tier = tier; a.premium = (tier !== 'basique');
        flash(feedback, label + ' accordé à ' + (a.email || a.id) + '.', true);
        refreshRow();
      } catch (e) { flash(feedback, e.message, false); }
    }
    [['basique', 'Basique'], ['premium', 'Premium'], ['premiumplus', 'Premium+']].forEach(([tier, label]) => {
      const b = el('button', { class: 'btn-a mini ' + (a.tier === tier ? '' : 'gold'), text: label });
      b.disabled = (a.tier === tier);
      b.addEventListener('click', () => { b.disabled = true; grantTier(tier, label); });
      actions.appendChild(b);
    });
    if (a.tier) {
      const rm = el('button', { class: 'btn-a mini danger', text: 'Retirer' });
      rm.addEventListener('click', async () => {
        rm.disabled = true;
        try {
          await adminCall('setPremium', { id: a.id, premium: false });
          a.tier = null; a.premium = false;
          flash(feedback, 'Offre retirée pour ' + (a.email || a.id) + '.', true);
          refreshRow();
        } catch (e) { flash(feedback, e.message, false); rm.disabled = false; }
      });
      actions.appendChild(rm);
    }

    // Modifier la popularité (uniquement si le compte a une partie en cours).
    if (a.hasSave) {
      const popBtn = el('button', { class: 'btn-a mini', text: '📊 Popularité' });
      popBtn.addEventListener('click', async () => {
        const current = a.popularity != null ? a.popularity : 50;
        const input = prompt('Nouvelle popularité de ' + (a.email || a.id) + ' (0 à 100) :', String(current));
        if (input == null) return;
        const val = Number(input.replace(',', '.').trim());
        if (!Number.isFinite(val)) { flash(feedback, 'Valeur invalide.', false); return; }
        try {
          const res = await adminCall('setPopularity', { id: a.id, popularity: val });
          a.popularity = res.popularity;
          flash(feedback, 'Popularité réglée à ' + res.popularity + '% pour ' + (a.email || a.id) + '.', true);
          refreshRow();
        } catch (e) { flash(feedback, e.message, false); }
      });
      actions.appendChild(popBtn);
    }

    // Notification ciblée : pop-up unique au lancement pour CE compte.
    const notifyBtn = el('button', {
      class: 'btn-a mini' + (a.pendingMessage ? ' gold' : ''),
      text: a.pendingMessage ? '✉️ Message en attente' : '✉️ Notifier',
    });
    notifyBtn.addEventListener('click', async () => {
      const message = prompt(
        'Message envoyé à ' + (a.email || a.id) + ' (affiché une seule fois au prochain lancement).\n' +
        'Laisser vide pour effacer un message en attente :',
        '');
      if (message == null) return;
      try {
        const res = await adminCall('notifyUser', { id: a.id, message: message.trim() });
        a.pendingMessage = !res.cleared && !!message.trim();
        const pd = res.push;
        const pushTxt = !pd ? '' : !pd.hasToken ? ' · 🔕 Push : aucun appareil enregistré (notifications refusées ou appli pas à jour)'
          : pd.ok ? ' · 🔔 Push envoyée (' + pd.platform + ')'
          : pd.configured === false ? ' · ⚠️ Push : clés ' + (pd.platform === 'ios' ? 'APNs' : 'Firebase') + ' absentes dans Vercel'
          : ' · ⚠️ Push refusée par ' + (pd.platform === 'ios' ? 'Apple' : 'Google') + ' : ' + (pd.error || ('code ' + pd.status));
        flash(feedback, res.cleared ? 'Message effacé.' : 'Message envoyé à ' + (a.email || a.id) + '.' + pushTxt, !pd || pd.ok || res.cleared);
        refreshRow();
      } catch (e) { flash(feedback, e.message, false); }
    });
    actions.appendChild(notifyBtn);

    // Accès au live TikTok depuis l'appli : affiche le bouton 🎥 dans le menu de CE compte.
    const liveBtn = el('button', {
      class: 'btn-a mini' + (a.liveAccess ? ' gold' : ''),
      text: a.liveAccess ? '🎥 Live : oui' : '🎥 Live : non',
    });
    liveBtn.addEventListener('click', async () => {
      liveBtn.disabled = true;
      try {
        const res = await adminCall('setLiveAccess', { id: a.id, on: !a.liveAccess });
        a.liveAccess = !!res.liveAccess;
        flash(feedback, (a.liveAccess ? 'Bouton Live activé pour ' : 'Bouton Live retiré pour ') + (a.email || a.id) + '.', true);
        refreshRow();
      } catch (e) { flash(feedback, e.message, false); liveBtn.disabled = false; }
    });
    actions.appendChild(liveBtn);

    if (c) {
      const renameBtn = el('button', { class: 'btn-a mini', text: 'Renommer' });
      renameBtn.addEventListener('click', async () => {
        const name = prompt('Nouveau nom {{du:candidat}} :', c.name || '');
        if (name == null) return;
        const clean = name.trim();
        if (!clean) return;
        try {
          const res = await adminCall('setName', { id: a.id, name: clean });
          c.name = res.name || clean;
          flash(feedback, 'Nom modifié.', true);
          refreshRow();
        } catch (e) { flash(feedback, e.message, false); }
      });
      actions.appendChild(renameBtn);

      if (c.hasPhoto) {
        const photoBtn = el('button', { class: 'btn-a mini', text: 'Retirer photo' });
        photoBtn.addEventListener('click', async () => {
          if (!confirm('Retirer la photo de {{ce:candidat}} ?')) return;
          try {
            await adminCall('removePhoto', { id: a.id });
            c.hasPhoto = false; delete photoCache[a.id];
            flash(feedback, 'Photo retirée.', true);
            refreshRow();
          } catch (e) { flash(feedback, e.message, false); }
        });
        actions.appendChild(photoBtn);
      }
    }

    const delBtn = el('button', { class: 'btn-a mini danger', text: 'Supprimer' });
    delBtn.addEventListener('click', async () => {
      if (!confirm('Supprimer définitivement le compte ' + (a.email || a.id) + ' ?\nCette action est irréversible.')) return;
      delBtn.disabled = true;
      try {
        await adminCall('delete', { id: a.id });
        allAccounts = allAccounts.filter(x => x.id !== a.id);
        flash(feedback, 'Compte supprimé.', true);
        renderRows(($('.admin-search') || {}).value?.trim().toLowerCase() || '', tbody, count, feedback);
      } catch (e) { flash(feedback, e.message, false); delBtn.disabled = false; }
    });
    actions.appendChild(delBtn);

    const tr = el('tr', {}, [
      el('td', { class: 'mono', text: dateFr(a.createdAt) }),
      el('td', {}, [el('div', { class: 'cell-email confid-email', text: a.email || '…' })]),
      el('td', {}, [candCell]),
      el('td', { class: 'mono', text: a.popularity != null ? a.popularity + '%' : '…' }),
      el('td', { class: 'mono', text: String(a.scenarios) }),
      el('td', {}, [status]),
      el('td', {}, [actions]),
    ]);

    // Re-render de la ligne après une action (met à jour badges/boutons)
    function refreshRow() {
      const fresh = accountRow(a, tbody, count, feedback);
      tr.replaceWith(fresh);
    }

    return tr;
  }

  pwInput.focus();
})();
