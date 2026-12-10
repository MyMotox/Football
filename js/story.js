/* =========================================================
   MODE HISTOIRE — de la vie ENTRE deux cases de la campagne.
   Quand le joueur ferme le résumé d'une case, une courte séquence se joue
   (tout est passable : un toucher accélère, « Passer » coupe tout) :
     1. parfois LA UNE DU JOURNAL sur ce qui vient de se passer ;
     2. son PERSONNAGE MARCHE sur le chemin jusqu'à la case suivante (le compte
        à rebours des jours défile) ;
     3. parfois une RENCONTRE en route (2 choix, petit effet sur la popularité) ;
     4. un DIALOGUE à l'arrivée avec un des personnages récurrents (theme/content.js
        → cast) : il réagit au résultat ou annonce la case suivante.
   Entre deux séquences, le personnage reste debout à côté de la case à jouer.
   Textes écrits à la main (aucun appel IA) : instantané, gratuit, maîtrisé.
   API : GameStory.placeWalker(list, geom, idx, look)  GameStory.play(ctx) → Promise
   ========================================================= */
(function () {
  'use strict';

  /* ---------------------------------------------------------------
     TEXTES
     Variables : {p} prénom · {P} PRÉNOM · {el} électeurs · {kind} ce qui vient
     d'être joué · {next} case suivante · {j} jours avant · {opp} adversaire
     --------------------------------------------------------------- */
  // Tous les textes viennent du thème (theme/content.js → story).
  const ST = (window.THEME_CONTENT && window.THEME_CONTENT.story) || {};
  const KIND_TXT = ST.kindText || {};
  const NPC_LINES = ST.npcLines || {};
  const CHIPS = ST.chips || { good: [L("Merci ! 😎")], bad: ['Je vais me rattraper 💪'], tease: [L("J'arrive ! 💪")] };
  // Ordre de passage quand ni la case jouée ni la suivante n'ont de personnage
  const ROTA = (ST.rota && ST.rota.length) ? ST.rota : Object.keys(NPC_LINES);

  /* ---------- Rencontres en route : 2 choix, petit effet (popularité) ---------- */
  const EXTRA = ST.extras || {};
  const ENCOUNTERS = ST.encounters || [];

  /* ---------- La une du journal ---------- */
  const PAPERS = (ST.papers && ST.papers.length) ? ST.papers : [L("LE JOURNAL")];
  const HEADLINES = ST.headlines || {};

  /* ---------------------------------------------------------------
     OUTILS
     --------------------------------------------------------------- */
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = x => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const reduced = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (_) { return false; } };
  const pick = (arr, n) => arr[((n % arr.length) + arr.length) % arr.length];
  function fill(tpl, v) {
    return String(tpl).replace(/\{(\w+)\}/g, (_, k) => (v[k] != null ? v[k] : ''));
  }
  function who(id, cast) {
    if (cast && cast[id]) {
      const c = cast[id];
      return { id, name: c.name, role: c.role, color: c.color || '#6aa8ff', face: c.face, img: c.img ? 'theme/assets/portraits/' + c.img : null };
    }
    const e = EXTRA[id];
    return e ? { id, name: e.name, role: e.role, color: e.color, face: e.face, img: null } : null;
  }

  /* ---------------------------------------------------------------
     LE PERSONNAGE SUR LA CARTE
     --------------------------------------------------------------- */
  let walker = null, walkerKey = '', busy = false, walkPos = null;
  function walkerEl(look) {
    const key = look ? [look.female, look.color, look.headSrc, look.headEmoji].join('|') : '';
    if (walker && walkerKey === key) return walker;
    if (!walker) { walker = document.createElement('div'); walker.className = 'st-walker'; walker.setAttribute('aria-hidden', 'true'); }
    walkerKey = key;
    const body = window.GameHQ && window.GameHQ.body ? window.GameHQ.body(!!(look && look.female), (look && look.color) || '#6aa8ff', false) : '';
    walker.innerHTML = `<div class="st-fig"><div class="hq-head">${look && look.headSrc ? '<img alt="">' : '<span></span>'}</div>${body}</div><i class="st-shadow"></i>`;
    const head = walker.querySelector('.hq-head');
    if (head) head.style.setProperty('--c-color', (look && look.color) || '#6aa8ff');
    if (look && look.headSrc) walker.querySelector('.hq-head img').src = look.headSrc;
    else { const sp = walker.querySelector('.hq-head span'); if (sp) sp.textContent = (look && look.headEmoji) || '🙂'; }
    return walker;
  }
  // point (px dans la liste) d'une case visible + décalage pour se tenir À CÔTÉ de la bulle
  function nodePoint(geom, vi, W) {
    const xp = geom.xs[vi], x = xp / 100 * W, y = geom.ys[vi];
    const side = xp >= 50 ? -1 : 1;   // à gauche de la bulle si elle est à droite / au centre
    return { x, y, ox: side * 50, oy: 26 };
  }
  function setWalker(x, y, o) {
    if (!walker) return;
    o = o || {};
    walker.style.left = x.toFixed(1) + 'px';
    walker.style.top = y.toFixed(1) + 'px';
    const fig = walker.querySelector('.st-fig');
    if (fig) fig.style.transform = `translateY(${(o.bob || 0).toFixed(1)}px) rotate(${(o.rot || 0).toFixed(1)}deg)`;
    walker.classList.toggle('walking', !!o.walking);
  }
  /** Pose le personnage à côté d'une case (appelé à chaque rendu de la frise). */
  function placeWalker(list, geom, idx, look) {
    if (!list || !geom) return;
    const el = walkerEl(look);
    if (el.parentElement !== list) list.appendChild(el);
    if (busy && walkPos) { setWalker(walkPos.x, walkPos.y, walkPos); return; }   // séquence en cours : on garde sa position
    const vi = geom.idxs.indexOf(idx);
    if (vi < 0) { el.hidden = true; return; }
    el.hidden = false;
    const p = nodePoint(geom, vi, list.clientWidth || 390);
    setWalker(p.x + p.ox, p.y + p.oy);
  }

  /* ---------------------------------------------------------------
     CALQUE PLEIN ÉCRAN (journal, rencontre, dialogue) + « Passer »
     --------------------------------------------------------------- */
  let layer = null, skipAll = false, tapResolve = null;
  function ensureLayer() {
    if (layer) return layer;
    layer = document.createElement('div');
    layer.className = 'st-layer';
    layer.innerHTML = L("<div class=\"st-catch\"></div><div class=\"st-stage\"></div><button class=\"st-skip\" type=\"button\">Passer ›</button>");
    layer.querySelector('.st-skip').addEventListener('click', (e) => { e.stopPropagation(); skip(); });
    layer.querySelector('.st-catch').addEventListener('click', () => { if (tapResolve) { const r = tapResolve; tapResolve = null; r(); } });
    // Toucher la boîte de dialogue, le portrait, le journal… = continuer aussi (sauf les vrais boutons : choix, liens).
    layer.querySelector('.st-stage').addEventListener('click', (e) => {
      if (e.target.closest('button, a, input, textarea, select, .st-chip')) return;
      if (layer.querySelector('.st-chip')) return;   // choix affichés : il faut toucher un choix (ou « Passer »)
      if (tapResolve) { const r = tapResolve; tapResolve = null; r(); }
    });
    // dans le cadre du jeu (sur ordinateur, le jeu est une colonne de la taille d'un téléphone)
    (document.getElementById('app') || document.body).appendChild(layer);
    return layer;
  }
  const stage = () => ensureLayer().querySelector('.st-stage');
  function skip() {
    skipAll = true;
    window.GameHaptics?.selection?.();
    if (tapResolve) { const r = tapResolve; tapResolve = null; r(); }
  }
  // attend un toucher n'importe où (ou `ms`), renvoie tout de suite si on passe tout
  function waitTap(ms) {
    if (skipAll) return Promise.resolve();
    return new Promise(res => {
      let t = 0;
      tapResolve = () => { clearTimeout(t); res(); };
      if (ms) t = setTimeout(() => { if (tapResolve) { tapResolve = null; res(); } }, ms);
    });
  }

  /* ---------- texte qui s'écrit (avec les petits sons « mumble » du jeu) ---------- */
  function typeInto(el, text, portrait) {
    return new Promise(res => {
      if (skipAll) { el.textContent = text; return res(); }
      let i = 0, done = false, mouth = 0;
      const finish = () => { if (done) return; done = true; clearInterval(iv); el.textContent = text; if (portrait) portrait.dataset.mouth = '0'; tapResolve = null; res(); };
      const iv = setInterval(() => {
        if (skipAll) return finish();
        i += 1;
        el.textContent = text.slice(0, i);
        if (i % 2 === 0) { try { window.GameAudio?.playType?.(); } catch (_) {} }
        if (portrait && i % 3 === 0) { mouth = 1 - mouth; portrait.dataset.mouth = String(mouth); }
        if (i >= text.length) finish();
      }, 26);
      tapResolve = finish;   // un toucher : la phrase s'affiche en entier
    });
  }

  function portraitHTML(w) {
    if (w.img) return `<div class="st-portrait" data-mouth="0" style="--npc:${w.color}"><img class="m0" src="${esc(w.img)}0.png" alt=""><img class="m1" src="${esc(w.img)}1.png" alt=""></div>`;
    return `<div class="st-portrait st-portrait-emo" style="--npc:${w.color}"><span>${esc(w.face || '🙂')}</span></div>`;
  }

  // Bulle de dialogue en bas : 1 ou 2 répliques, puis (option) 2 réponses et la réplique finale
  async function dialogue(w, lines, chips, replies) {
    if (skipAll || !w) return null;
    const st = stage();
    st.innerHTML = L("<div class=\"st-dlg\" style=\"--npc:{0}\">{1}\n      <div class=\"st-dlg-main\"><div class=\"st-dlg-name\">{2} <small>{3}</small></div>\n      <p class=\"st-dlg-txt\"></p><div class=\"st-chips\"></div><div class=\"st-tap\">Touche pour continuer ▾</div></div></div>", [w.color, portraitHTML(w), esc(w.name), esc(w.role || '')]);
    layer.classList.add('dim');
    const box = st.querySelector('.st-dlg'), txt = st.querySelector('.st-dlg-txt'), por = st.querySelector('.st-portrait'), chipBox = st.querySelector('.st-chips'), tap = st.querySelector('.st-tap');
    requestAnimationFrame(() => box.classList.add('in'));
    window.GameHaptics?.light?.();
    let choice = null;
    for (let i = 0; i < lines.length; i++) {
      tap.hidden = true;
      await typeInto(txt, lines[i], por);
      if (skipAll) break;
      const last = i === lines.length - 1;
      if (last && chips) break;
      tap.hidden = false;
      await waitTap(9000);
    }
    if (chips && !skipAll) {
      tap.hidden = true;
      choice = await new Promise(res => {
        chipBox.innerHTML = chips.map((c, k) => `<button type="button" class="st-chip" data-k="${k}">${esc(c)}</button>`).join('');
        chipBox.querySelectorAll('.st-chip').forEach(b => b.addEventListener('click', (e) => {
          e.stopPropagation(); window.GameAudio?.playClick?.(); window.GameHaptics?.selection?.();
          res(Number(b.dataset.k));
        }));
        tapResolve = () => res(null);   // « Passer » ferme sans choisir
      });
      tapResolve = null;
      chipBox.innerHTML = '';
      if (choice != null && replies && replies[choice] && !skipAll) {
        await typeInto(txt, replies[choice], por);
        tap.hidden = false;
        await waitTap(7000);
      }
    }
    box.classList.remove('in'); box.classList.add('out');
    layer.classList.remove('dim');
    await wait(skipAll ? 0 : 180);
    st.innerHTML = '';
    return choice;
  }

  /* ---------- 5. La une du journal ---------- */
  async function newspaper(ctx) {
    if (skipAll) return;
    const prev = ctx.prev, good = prev.popDelta >= 0;
    const H = HEADLINES[prev.kind] || HEADLINES.meeting;
    const NAME = String(ctx.player.name || '').toUpperCase();
    const head = fill(pick(good ? H.good : H.bad, ctx.n), { NAME, OPP: String(prev.oppName || L("SON ADVERSAIRE")).toUpperCase() });
    const sub = good
      ? L("+{0} {{electeurs}} selon nos sondeurs", [ctx.fmt(Math.abs(prev.electors))])
      : L("{0} {{electeurs}} envolés selon nos sondeurs", [ctx.fmt(Math.abs(prev.electors))]);
    const photo = ctx.player.look && ctx.player.look.headSrc
      ? `<img src="${esc(ctx.player.look.headSrc)}" alt="">` : `<span>${esc((ctx.player.look && ctx.player.look.headEmoji) || '🗳️')}</span>`;
    const st = stage();
    st.innerHTML = L("<div class=\"st-paper {0}\">\n      <div class=\"st-paper-mast\">{1}</div>\n      <div class=\"st-paper-date\">J-{2} · ÉDITION SPÉCIALE · 1,20 €</div>\n      <h2 class=\"st-paper-head\">{3}</h2>\n      <div class=\"st-paper-row\"><div class=\"st-paper-photo\">{4}</div>\n        <div class=\"st-paper-cols\"><p class=\"st-paper-sub\">{5}</p><i></i><i></i><i></i><i class=\"s\"></i></div></div>\n      <div class=\"st-paper-foot\">Suite {{du:campagne}} en page 2 ▸</div></div>", [good ? 'good' : 'bad', esc(pick(PAPERS, ctx.n)), esc(prev.day), esc(head), photo, esc(sub)]);
    layer.classList.add('dim');
    const paper = st.querySelector('.st-paper');
    requestAnimationFrame(() => paper.classList.add('in'));
    setTimeout(() => window.GameHaptics?.medium?.(), 650);
    await waitTap(5200);
    paper.classList.remove('in'); paper.classList.add('out');
    layer.classList.remove('dim');
    await wait(skipAll ? 0 : 260);
    st.innerHTML = '';
  }

  /* ---------- 1. La marche (avec 6. une rencontre possible à mi-chemin) ---------- */
  function cubic(p0, p1, p2, p3, t) {
    const u = 1 - t;
    return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
  }
  function buildPath(geom, viA, viB, W) {
    // même tracé que la frise : M x0 y0 C x0 cy, x1 cy, x1 y1 (x en % de la largeur)
    const pts = [];
    for (let vi = viA; vi < viB; vi++) {
      const x0 = geom.xs[vi] / 100 * W, y0 = geom.ys[vi], x1 = geom.xs[vi + 1] / 100 * W, y1 = geom.ys[vi + 1], cy = (y0 + y1) / 2;
      for (let s = vi === viA ? 0 : 1; s <= 24; s++) { const t = s / 24; pts.push({ x: cubic(x0, x0, x1, x1, t), y: cubic(y0, cy, cy, y1, t) }); }
    }
    const len = [0];
    for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    const total = len[len.length - 1] || 1;
    return (k) => {   // position à la fraction k de la longueur
      const d = clamp(k) * total;
      let i = 1; while (i < len.length - 1 && len[i] < d) i++;
      const a = pts[i - 1], b = pts[i], f = (d - len[i - 1]) / ((len[i] - len[i - 1]) || 1);
      return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, dir: b.x >= a.x ? 1 : -1 };
    };
  }

  async function walk(ctx, encounter) {
    const { list, geom } = ctx;
    const scroller = list.closest('.timeline-scroll') || list.parentElement;
    const viA = geom.idxs.indexOf(ctx.fromIdx), viB = geom.idxs.indexOf(ctx.toIdx);
    walkerEl(ctx.player.look);
    if (walker.parentElement !== list) list.appendChild(walker);
    walker.hidden = false;
    if (viA < 0 || viB < 0 || viB <= viA) { busy = false; placeWalker(list, geom, ctx.toIdx, ctx.player.look); return; }
    const W = list.clientWidth || 390;
    const A = nodePoint(geom, viA, W), B = nodePoint(geom, viB, W);
    const at = buildPath(geom, viA, viB, W);
    const segs = viB - viA;
    const dur = reduced() ? 0 : Math.min(3400, 1300 + segs * 650);
    const dayEl = ctx.dayEl;
    const listTop = () => list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
    const follow = (y, k) => { const target = listTop() + y - scroller.clientHeight * 0.55; scroller.scrollTop += (target - scroller.scrollTop) * k; };
    // on cadre d'abord le départ
    follow(A.y, 1);
    const posAt = (k) => {
      const p = at(k);
      const offIn = 1 - clamp(k / 0.12), offOut = clamp((k - 0.88) / 0.12);
      return { x: p.x + A.ox * offIn + B.ox * offOut, y: p.y + A.oy * offIn + B.oy * offOut, dir: p.dir };
    };
    // un toucher pendant la marche : on arrive tout de suite
    let fast = false;
    ensureLayer().classList.add('walking');
    tapResolve = () => { fast = true; };
    const run = (k0, k1, ms) => new Promise(res => {
      if (skipAll || fast || ms <= 0) { res(); return; }
      const t0 = performance.now();
      const step = (now) => {
        if (skipAll || fast) return res();
        const f = clamp((now - t0) / ms);
        const k = k0 + (k1 - k0) * ease(f);
        const p = posAt(k);
        const ph = (now - t0) / 140;
        walkPos = { x: p.x, y: p.y, bob: -Math.abs(Math.sin(ph)) * 3, rot: Math.sin(ph) * 5, walking: true };
        setWalker(walkPos.x, walkPos.y, walkPos);
        if (walker.querySelector('.st-fig')) walker.classList.toggle('left', p.dir < 0);
        if (dayEl) dayEl.textContent = Math.round(ctx.fromDay + (ctx.toDay - ctx.fromDay) * k);
        follow(p.y, 0.12);
        if (f < 1) requestAnimationFrame(step); else res();
      };
      requestAnimationFrame(step);
    });
    if (encounter && !reduced()) {
      await run(0, 0.5, dur * 0.5);
      tapResolve = null;
      if (!skipAll) {
        walker.classList.remove('walking');
        setWalker(walkPos ? walkPos.x : A.x, walkPos ? walkPos.y : A.y);
        await meet(ctx, encounter, walkPos || A);
      }
      fast = false;
      tapResolve = () => { fast = true; };
      await run(0.5, 1, dur * 0.5);
    } else {
      await run(0, 1, dur);
    }
    tapResolve = null;
    layer && layer.classList.remove('walking');
    walkPos = { x: B.x + B.ox, y: B.y + B.oy };
    setWalker(walkPos.x, walkPos.y);
    walker.classList.remove('walking', 'left');
    if (dayEl) dayEl.textContent = ctx.toDay;
    follow(B.y, 1);
    window.GameHaptics?.light?.();
  }

  // 6. La rencontre : un personnage surgit à côté du joueur, 2 choix
  async function meet(ctx, enc, pos) {
    const w = who(enc.who, ctx.cast);
    if (!w || skipAll) return;
    // petite tête du personnage sur la carte, à côté du joueur
    const pop = document.createElement('div');
    pop.className = 'st-meet';
    pop.style.left = (pos.x + (pos.x > (ctx.list.clientWidth || 390) / 2 ? -46 : 46)) + 'px';
    pop.style.top = (pos.y - 38) + 'px';
    pop.innerHTML = (w.img ? `<img src="${esc(w.img)}0.png" alt="">` : `<span>${esc(w.face)}</span>`) + '<b>!</b>';
    pop.style.setProperty('--npc', w.color);
    ctx.list.appendChild(pop);
    requestAnimationFrame(() => pop.classList.add('in'));
    window.GameHaptics?.medium?.();
    await wait(450);
    const k = await dialogue(w, [enc.text], enc.choices.map(c => c.label), enc.choices.map(c => c.reply));
    if (k != null && enc.choices[k]) {
      const delta = enc.choices[k].pop || 0;
      if (delta) {
        const gained = ctx.applyPop(delta);
        const g = document.createElement('div');
        g.className = 'st-gain ' + (delta > 0 ? 'up' : 'down');
        g.textContent = (delta > 0 ? '+' : '−') + ctx.fmt(Math.abs(gained)) + ' 👤';
        g.style.left = pos.x + 'px'; g.style.top = (pos.y - 70) + 'px';
        ctx.list.appendChild(g);
        setTimeout(() => g.remove(), 1500);
      }
    }
    pop.classList.remove('in');
    setTimeout(() => pop.remove(), 250);
  }

  /* ---------- 2. Le dialogue à l'arrivée ---------- */
  function arrivalScene(ctx) {
    const { prev, next, n } = ctx;
    const good = prev.popDelta >= 0;
    const v = {
      p: ctx.player.first, P: String(ctx.player.first || '').toUpperCase(), el: ctx.fmt(Math.abs(prev.electors || 0)),
      kind: KIND_TXT[prev.kind] || L("cette étape"), next: next ? next.label : '', j: next ? Math.max(1, prev.day - next.day) : '',
      opp: prev.oppName || '',
    };
    let id, type;
    if (next && next.castId && NPC_LINES[next.castId] && (n % 2 === 0 || !prev.castId)) { id = next.castId; type = 'tease'; }
    else if (prev.castId && NPC_LINES[prev.castId]) { id = prev.castId; type = good ? 'good' : 'bad'; }
    else { id = pick(ROTA, n); type = good ? 'good' : 'bad'; }
    const L = NPC_LINES[id];
    const lines = [fill(pick(L[type], n), v)];
    if (type !== 'tease' && next) lines.push(fill(L.next, v));
    return { id, lines, chips: CHIPS[type], replies: [L.yes, L.no] };
  }

  /* ---------------------------------------------------------------
     LA SÉQUENCE COMPLÈTE
     --------------------------------------------------------------- */
  async function play(ctx) {
    if (busy) return;
    busy = true; skipAll = false;
    ensureLayer();
    layer.classList.add('on');
    try {
      const n = ctx.n;
      const prev = ctx.prev;
      const bigResult = Math.abs(prev.popDelta || 0) >= 25;
      const showPaper = prev.kind === 'debat' && !!prev.oppName || bigResult || n % 4 === 0;
      const enc = !showPaper && n % 3 === 2 ? pick(ENCOUNTERS, Math.floor(n / 3) * 5 + n) : null;
      if (showPaper) await newspaper(ctx);
      await walk(ctx, enc);
      if (!skipAll && ctx.next) {
        const sc = arrivalScene(ctx);
        await dialogue(who(sc.id, ctx.cast), sc.lines, sc.chips, sc.replies);
      }
    } catch (e) { console.warn('[story]', e); }
    finally {
      skipAll = false; tapResolve = null; busy = false; walkPos = null;
      if (layer) { layer.classList.remove('on', 'dim', 'walking'); const st = layer.querySelector('.st-stage'); if (st) st.innerHTML = ''; }
      if (ctx.list && ctx.list.isConnected) placeWalker(ctx.list, ctx.geom, ctx.toIdx, ctx.player.look);
      if (ctx.dayEl) ctx.dayEl.textContent = ctx.toDay;
    }
  }

  window.GameStory = { play, placeWalker, isBusy: () => busy };
})();
