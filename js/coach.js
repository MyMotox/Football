/* =========================================================
   TUTO GUIDÉ (« coach ») — comme dans la plupart des jeux : l'écran s'assombrit,
   la zone à toucher pulse avec une bulle d'explication à côté, et seules les zones
   mises en avant répondent (le reste est bloqué). Les étapes (définies dans app.js)
   suivent le VRAI parcours du joueur :
     - when()    : l'étape s'affiche quand son écran est là ;
     - reached() : elle se valide toute seule quand le joueur a fait l'action ;
     - info      : présentation seule : la zone est mise en avant mais ne répond pas,
                   un bouton « Suivant » fait avancer ;
     - advanceOn : un clic sur ce sélecteur (dans les zones) la valide et passe ;
     - final     : bulle avec un bouton (« Suivant », « C'est parti »…), la zone reste utilisable.
   Une pop-up qui n'est pas prévue par l'étape (récompense, paywall…) met le tuto
   en pause : on ne bloque jamais le joueur. « Passer le tuto » reste toujours là.
   ========================================================= */
(function () {
  'use strict';
  let steps = [], done = {}, opts = {}, cur = null, curEl = null, root = null, timer = 0, raf = 0;
  let holesG, ringsBox, bubble, txt, okBtn, hand, arrow, lastSig = '', hideTimer = 0;

  function visible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== 'hidden' && cs.display !== 'none' && el.closest('[hidden]') === null;
  }
  // 1er élément VISIBLE parmi un ou plusieurs sélecteurs (les barres de navigation existent sur plusieurs écrans)
  function pick(sel) {
    if (!sel) return null;
    for (const s of [].concat(sel)) {
      for (const el of document.querySelectorAll(s)) if (visible(el)) return el;
    }
    return null;
  }
  // Tous les éléments visibles (zones autorisées : ex. les deux flèches du carrousel)
  function picks(sel) { return [].concat(sel || []).flatMap(s => [...document.querySelectorAll(s)].filter(visible)); }
  const safe = (fn) => { try { return !!fn(); } catch (_) { return false; } };
  const openModals = () => [...document.querySelectorAll('.modal')].filter(m => !m.hidden && visible(m));

  function build() {
    root = document.createElement('div');
    root.className = 'coach';
    root.hidden = true;
    root.innerHTML =
      L("<svg class=\"coach-dim\" aria-hidden=\"true\"><defs><mask id=\"coach-mask\"><rect width=\"100%\" height=\"100%\" fill=\"#fff\"/><g class=\"coach-holes\"></g></mask></defs><rect width=\"100%\" height=\"100%\" mask=\"url(#coach-mask)\"/></svg><div class=\"coach-rings\"></div><div class=\"coach-hand\" aria-hidden=\"true\">👆</div><div class=\"coach-bubble\" role=\"dialog\" aria-live=\"polite\"><i class=\"coach-arrow\"></i><p class=\"coach-text\"></p><div class=\"coach-foot\"><button type=\"button\" class=\"coach-skip\">Passer le tuto</button><button type=\"button\" class=\"coach-ok\" hidden>C'est parti 🚀</button></div></div>");
    document.body.appendChild(root);
    holesG = root.querySelector('.coach-holes'); ringsBox = root.querySelector('.coach-rings');
    bubble = root.querySelector('.coach-bubble'); txt = root.querySelector('.coach-text');
    okBtn = root.querySelector('.coach-ok'); hand = root.querySelector('.coach-hand'); arrow = root.querySelector('.coach-arrow');
    root.querySelector('.coach-skip').addEventListener('click', () => finish(true));
    okBtn.addEventListener('click', () => { if (cur) mark(cur.id); tick(); });
  }

  function mark(id) {
    if (done[id]) return;
    done[id] = true;
    try { opts.save && opts.save(done); } catch (_) {}
  }
  function finish(skipped) {
    stop();
    try { opts.onFinish && opts.onFinish(!!skipped); } catch (_) {}
  }

  // Zone hors de vue : on fait défiler SA liste (frise, briefing…), jamais la page entière.
  // (scrollIntoView décalait tout l'écran sur iPhone : saut visible et anneau à côté de la cible)
  function bringIntoView(t) {
    if (!t) return;
    let sp = t.parentElement;
    while (sp && sp !== document.body) {
      const oy = getComputedStyle(sp).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && sp.scrollHeight > sp.clientHeight + 1) break;
      sp = sp.parentElement;
    }
    if (!sp || sp === document.body) return;
    const r = t.getBoundingClientRect(), pr = sp.getBoundingClientRect();
    if (r.top >= pr.top + 8 && r.bottom <= pr.bottom - 8) return;
    sp.scrollTo({ top: sp.scrollTop + (r.top - pr.top) - Math.max(8, (pr.height - r.height) / 2), behavior: 'smooth' });
  }

  // Étape à afficher maintenant (ou null = rien, le joueur joue librement)
  function current() {
    for (const s of steps) if (!done[s.id] && s.reached && safe(s.reached)) mark(s.id);
    if (steps.every(s => done[s.id])) { finish(false); return undefined; }
    // Saisie au clavier : le tuto s'efface (iOS fait remonter la page sous le voile, l'anneau
    // se retrouvait décalé). Il revient à la fermeture du clavier.
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.isContentEditable) && ae.type !== 'range') return null;
    const modals = openModals();
    for (const s of steps) {
      if (done[s.id]) continue;
      if (s.modal ? !modals.some(m => m.id === s.modal) : false) continue;
      if (modals.some(m => m.id !== s.modal)) continue;   // pop-up imprévue : pause
      if (!safe(s.when)) continue;
      if (!s.final && !s.info && !pick(s.target)) continue;
      return s;
    }
    return null;
  }

  function tick() {
    if (!root) return;
    const s = current();
    if (s === undefined) return;
    if (s !== cur) {
      cur = s; lastSig = '';
      clearTimeout(hideTimer);
      if (!s) {
        // Entre deux écrans : le voile reste un instant (sans bulle) au lieu de clignoter
        curEl = null; bubble.hidden = true; hand.hidden = true; ringsBox.innerHTML = ''; holesG.innerHTML = '';
        hideTimer = setTimeout(() => { root.classList.remove('coach-on'); hideTimer = setTimeout(() => { root.hidden = true; }, 200); }, 400);
        return;
      }
      bubble.hidden = false;
      txt.innerHTML = s.text;
      okBtn.hidden = !(s.final || s.info);
      okBtn.textContent = s.okLabel || (s.info ? L("Suivant ▶") : L("C'est parti 🚀"));
      root.classList.toggle('coach-light', !!s.light);
      root.hidden = false; void root.offsetWidth; root.classList.add('coach-on');
      bubble.classList.remove('coach-in'); void bubble.offsetWidth; bubble.classList.add('coach-in');
      bringIntoView(pick(s.target));
      try { window.GameHaptics?.tick?.(); } catch (_) {}
    }
    if (cur) curEl = pick(cur.target);
  }

  // Trous dans le voile + anneaux qui pulsent + bulle à côté, recalés à chaque image
  // Une animation d'entrée (pop-up qui s'agrandit, page qui glisse) est en cours sur la zone ou
  // un de ses parents ? (les pulsations infinies ne comptent pas)
  // Les TRANSITIONS de la zone elle-même ne comptent pas : ce sont les effets de survol / d'appui
  // (couleur, ombre, léger zoom). Les compter faisait clignoter la bulle à chaque survol de bouton.
  function settling(el) {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      if (!n.getAnimations) return false;
      if (n.getAnimations().some(a => a.playState === 'running' && a.effect && a.effect.getTiming().iterations !== Infinity
        && !(n === el && typeof CSSTransition !== 'undefined' && a instanceof CSSTransition))) return true;
    }
    return false;
  }
  function layout() {
    raf = requestAnimationFrame(layout);
    if (!cur || root.hidden) return;
    const pad = 6, vw = innerWidth, vh = innerHeight;
    const t = curEl && curEl.isConnected ? curEl : pick(cur.target);
    // On attend la fin de l'animation pour tout placer d'un coup à la bonne position : mesuré
    // pendant l'animation, l'anneau restait à côté du bouton sur iPhone (pas redessiné avant un toucher)
    // (zone pas encore là ou déjà partie, ex. page qui change : rien d'affiché non plus)
    const wait = cur.target ? (!t || !visible(t) || settling(t)) : false;
    root.classList.toggle('coach-settling', wait);
    if (wait) { if (lastSig) { lastSig = ''; holesG.innerHTML = ''; } return; }
    const zones = [t, ...picks(cur.zones), ...picks(cur.see)].filter(Boolean);
    const rects = zones.map(el => el.getBoundingClientRect());
    const sig = rects.map(r => [r.left, r.top, r.width, r.height].map(Math.round).join(',')).join('|') + vw + 'x' + vh + bubble.offsetHeight;
    if (sig === lastSig) return;
    lastSig = sig;
    holesG.innerHTML = rects.map(r => `<rect x="${r.left - pad}" y="${r.top - pad}" width="${r.width + pad * 2}" height="${r.height + pad * 2}" rx="14" fill="#000"/>`).join('');
    ringsBox.innerHTML = '';
    hand.hidden = true;
    let anchor = null;
    if (t) {
      anchor = t.getBoundingClientRect();
      const ring = document.createElement('i');
      ring.className = 'coach-ring';
      Object.assign(ring.style, { left: anchor.left - pad + 'px', top: anchor.top - pad + 'px', width: anchor.width + pad * 2 + 'px', height: anchor.height + pad * 2 + 'px' });
      ringsBox.appendChild(ring);
      if (!cur.noHand) {
        hand.hidden = false;
        hand.style.left = Math.min(vw - 40, anchor.left + anchor.width / 2) + 'px';
        hand.style.top = Math.min(vh - 50, anchor.top + Math.min(anchor.height, 60) / 2 + 6) + 'px';
      }
    }
    // bulle : sous la zone s'il y a la place, sinon au-dessus, sinon en haut de l'écran
    const bw = Math.min(320, vw - 24), bh = bubble.offsetHeight || 120;
    bubble.style.width = bw + 'px';
    let top, side;
    if (!anchor) { top = Math.max(12, (vh - bh) / 2); side = 'none'; }
    else if (cur.place === 'top') { top = 70; side = 'none'; }
    else if (cur.place !== 'above' && anchor.bottom + pad + 16 + bh < vh - 8) { top = anchor.bottom + pad + 16; side = 'up'; }
    else if (anchor.top - pad - 16 - bh > 8) { top = anchor.top - pad - 16 - bh; side = 'down'; }
    else { top = 12; side = 'none'; }
    const cx = anchor ? anchor.left + anchor.width / 2 : vw / 2;
    const left = Math.max(12, Math.min(vw - bw - 12, cx - bw / 2));
    bubble.style.left = left + 'px'; bubble.style.top = top + 'px';
    bubble.dataset.side = side;
    arrow.style.left = Math.max(18, Math.min(bw - 18, cx - left)) + 'px';
  }

  // Seules les zones mises en avant répondent (pas celle d'une étape « info », simple présentation)
  function onClick(e) {
    if (!cur || !root || root.hidden) return;
    if (bubble.contains(e.target)) return;
    const allowed = [cur.info ? null : pick(cur.target), ...picks(cur.zones)].filter(Boolean);
    const inside = allowed.some(el => el.contains(e.target));
    const block = () => { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); };
    if (!inside) {
      block();
      bubble.classList.remove('coach-nudge'); void bubble.offsetWidth; bubble.classList.add('coach-nudge');
      return;
    }
    if (cur.advanceOn && e.target.closest(cur.advanceOn)) { mark(cur.id); setTimeout(tick, 60); }
    else setTimeout(tick, 60);
  }

  function onFocus() { setTimeout(tick, 0); }
  function onViewport() { lastSig = ''; }
  function start(o) {
    stop();
    opts = o || {};
    steps = opts.steps || [];
    try { done = (opts.load && opts.load()) || {}; } catch (_) { done = {}; }
    if (!root) build();
    cur = null; lastSig = '';
    window.addEventListener('click', onClick, true);
    document.addEventListener('focusin', onFocus, true); document.addEventListener('focusout', onFocus, true);
    window.visualViewport?.addEventListener('resize', onViewport);   // clavier qui se ferme : tout est recalé
    timer = setInterval(tick, 200);
    raf = requestAnimationFrame(layout);
    tick();
  }
  function stop() {
    clearTimeout(hideTimer);
    clearInterval(timer); cancelAnimationFrame(raf); timer = 0;
    window.removeEventListener('click', onClick, true);
    document.removeEventListener('focusin', onFocus, true); document.removeEventListener('focusout', onFocus, true);
    window.visualViewport?.removeEventListener('resize', onViewport);
    cur = null;
    if (root) { root.hidden = true; root.classList.remove('coach-on'); }
  }

  window.GameCoach = { start, stop, isActive: () => !!timer };
})();
