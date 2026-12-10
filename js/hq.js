/* =========================================================
   QG DE CAMPAGNE — fond décoratif de l'accueil (aucune interaction).
   Une pièce en pixel art, en perspective (plafond, murs latéraux, sol qui fuit vers le fond),
   dessinée en SVG à la taille de l'écran. Elle change avec la campagne :
     garage → permanence → QG → soirée électorale → Élysée
   (pas encore connecté / pas de campagne : l'Élysée, ce qu'on vise).
   La fenêtre et la lumière suivent l'heure réelle (jour, soir, nuit), sauf avant la campagne : toujours le jour.
   Le candidat est un personnage générique (homme / femme) avec sa photo de profil en tête carrée,
   affiché à la place de la carte du candidat quand une campagne est en cours.
   API : GameHQ.render({ screen, illu, stage, candidate, female, popularity, headSrc, headEmoji })
   ========================================================= */
(function () {
  'use strict';
  const P = 4;   // 1 pixel du décor = 4 px à l'écran
  // Couleurs des drapeaux / fanions (theme.js → hq.flag : 3 bandes, hq.flag2 : [fond, étoiles])
  // et textes du décor (theme/content.js → hq).
  const THQ = (window.THEME && window.THEME.hq) || {};
  const FLAG = THQ.flag || ['#0055a4', '#ffffff', '#ef4135'];
  const FLAG2 = THQ.flag2 || ['#1f3fa8', '#ffd23f'];
  const HT = Object.assign({ poster: [String((window.THEME && THEME.game && THEME.game.eventYear) || ''), 'GO', 'MOI', '!'], office: 'BUREAU', night: L("GRANDE SOIRÉE"), results: L("RÉSULTATS"), live: 'DIRECT', estimate: 'ESTIMATION' },
    (window.THEME_CONTENT && window.THEME_CONTENT.hq) || {});

  // ---------- heure (?hqhour=21 pour tester) ----------
  function hourNow() {
    const q = new URLSearchParams(location.search).get('hqhour');
    return q !== null && !isNaN(+q) ? +q : new Date().getHours();
  }
  function lightOf(h) {
    if (h >= 8 && h < 18) return 'day';
    if ((h >= 18 && h < 21) || (h >= 6 && h < 8)) return 'dusk';
    return 'night';
  }
  const SKY = {
    day:   { top: '#4aa3f5', bot: '#bfe6ff', far: '#9db6cf', mid: '#7f97b3', win: '#e4f1fb', grass: '#5cae54', tree: '#2f7d3b', tree2: '#3f9447' },
    dusk:  { top: '#5a3b8c', bot: '#ffb070', far: '#8a5f82', mid: '#5e4467', win: '#ffd86b', grass: '#4a7a44', tree: '#244f2c', tree2: '#2f6034' },
    night: { top: '#070b26', bot: '#1f2c63', far: '#1b2350', mid: '#141a3e', win: '#ffd86b', grass: '#173523', tree: '#0f2618', tree2: '#15301e' },
  };

  /* ---------- outils de couleur ---------- */
  const hex = (n) => n.toString(16).padStart(2, '0');
  function mix(a, b, k) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ch = (sh) => Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k);
    return '#' + [16, 8, 0].map(sh => hex(ch(sh))).join('');
  }
  const shade = (c, k) => k >= 0 ? mix(c, '#ffffff', k) : mix(c, '#000000', -k);

  /* ---------- petit moteur de dessin (unités = pixels du décor) ---------- */
  function canvas() {
    const out = [];
    const R = (x, y, w, h, fill, op) => { if (w > 0 && h > 0) out.push(`<rect x="${+x.toFixed(2)}" y="${+y.toFixed(2)}" width="${+w.toFixed(2)}" height="${+h.toFixed(2)}" fill="${fill}"${op != null ? ` opacity="${op}"` : ''}/>`); };
    const Q = (pts, fill, op) => out.push(`<polygon points="${pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ')}" fill="${fill}"${op != null ? ` opacity="${op}"` : ''}/>`);
    const L = (x1, y1, x2, y2, stroke, w = .5, op) => out.push(`<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${stroke}" stroke-width="${w}"${op != null ? ` opacity="${op}"` : ''}/>`);
    const E = (cx, cy, rx, ry, fill, op) => out.push(`<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="${fill}"${op != null ? ` opacity="${op}"` : ''}/>`);
    const T = (x, y, txt, size, fill, anchor = 'middle', extra = '') => out.push(`<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-family="Silkscreen, monospace" font-weight="700" font-size="${size}" fill="${fill}" text-anchor="${anchor}" ${extra}>${txt}</text>`);
    const raw = (s) => out.push(s);
    let clipN = 0;
    const clipOn = (pts) => { const id = 'hqClip' + (++clipN); out.push(`<clipPath id="${id}"><polygon points="${pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ')}"/></clipPath><g clip-path="url(#${id})">`); };
    const clipOff = () => out.push('</g>');
    // boîte « pixel » : contour sombre, reflet en haut, ombre en bas
    const B = (x, y, w, h, fill, edge) => {
      R(x - .5, y - .5, w + 1, h + 1, edge || shade(fill, -.55));
      R(x, y, w, h, fill); R(x, y, w, Math.max(.5, Math.min(1, h * .15)), shade(fill, .28)); R(x, y + h - Math.max(.5, Math.min(1, h * .15)), w, Math.max(.5, Math.min(1, h * .15)), shade(fill, -.25));
    };
    return { R, Q, L, E, T, B, raw, out, clipOn, clipOff };
  }

  /* ---------- la pièce en perspective ----------
     Mur du fond entre L et Rr (de ceil à f), point de fuite VP (hauteur des yeux du personnage).
     wall(side, u, v) : point sur un mur latéral (u : 0 = bord de l'écran → 1 = coin du fond ; v : 0 = plafond → 1 = sol).
     fx(xb, y) : abscisse, à la hauteur y du sol, de la ligne de fuite qui part de (xb, f). */
  function room(o) {
    const { W, H, f } = o;
    const L = Math.round(W * .15), Rr = W - L, ceil = 5;
    const VP = { x: W / 2, y: f - 34 };
    const edgeY = (xEdge, yBack, xBack) => VP.y + (yBack - VP.y) * ((VP.x - xEdge) / (VP.x - xBack));
    const lFloor = edgeY(0, f, L), lCeil = edgeY(0, ceil, L);
    const wall = (side, u, v) => {
      const x = side < 0 ? L * u : W - L * u;
      const top = lCeil + (ceil - lCeil) * u, bot = lFloor + (f - lFloor) * u;
      return [x, top + (bot - top) * v];
    };
    const fx = (xb, y) => VP.x + (xb - VP.x) * (y - VP.y) / (f - VP.y);
    const depth = (y) => (y - VP.y) / (f - VP.y);   // 1 au fond, plus grand devant
    return Object.assign(o, { L, Rr, ceil, VP, lFloor, lCeil, wall, fx, depth, BW: Rr - L });
  }
  // rectangle « collé » sur un mur latéral (u0..u1, v0..v1)
  function wallQuad(c, o, side, u0, u1, v0, v1, fill, op) { c.Q([o.wall(side, u0, v0), o.wall(side, u1, v0), o.wall(side, u1, v1), o.wall(side, u0, v1)], fill, op); }
  function shell(c, o, { back, side, ceilCol, sideShade = -.18 }) {
    const { W, H, f, L, Rr, ceil } = o;
    c.R(0, 0, W, H, back);
    c.Q([[0, o.lCeil], [W, o.lCeil], [Rr, ceil], [L, ceil]], ceilCol);                         // plafond
    c.Q([[0, o.lCeil], [L, ceil], [L, f], [0, o.lFloor]], shade(side, sideShade));            // mur gauche
    c.Q([[W, o.lCeil], [Rr, ceil], [Rr, f], [W, o.lFloor]], shade(side, sideShade - .06));    // mur droit
    c.R(L, ceil, Rr - L, f - ceil, back);                                                      // mur du fond
    c.L(L, ceil, L, f, shade(back, -.45), .6); c.L(Rr, ceil, Rr, f, shade(back, -.45), .6);  // arêtes
  }
  function floorPoly(o) { const { W, H, f, L, Rr } = o; return [[L, f], [Rr, f], [W, o.lFloor], [W, H], [0, H], [0, o.lFloor]]; }
  // rangées du sol (de plus en plus espacées vers l'avant)
  function rows(o, n = 9) { const out = []; for (let i = 1; i <= n; i++) { const k = i / n; out.push(o.f + (o.H - o.f) * Math.pow(k, 1.7)); } return out; }
  function floorLines(c, o, col, n = 12, w = .4, op) {
    for (let i = 0; i <= n; i++) { const xb = o.L + o.BW * i / n; c.L(xb, o.f, o.fx(xb, o.H + 40), o.H + 40, col, w, op); }
    for (const y of rows(o)) c.L(0, y, o.W, y, col, w, op);
  }
  function checker(c, o, a, b, n = 10) {
    c.Q(floorPoly(o), a);   // (appelé entre clipOn / clipOff : les dalles ne débordent pas sur les murs)
    const ys = [o.f, ...rows(o, 10)];
    for (let r = 0; r < ys.length - 1; r++) for (let i = -8; i < n + 8; i++) {
      if ((i + r) % 2) continue;
      const xa = o.L + o.BW * i / n, xb = o.L + o.BW * (i + 1) / n, y0 = ys[r], y1 = ys[r + 1];
      c.Q([[o.fx(xa, y0), y0], [o.fx(xb, y0), y0], [o.fx(xb, y1), y1], [o.fx(xa, y1), y1]], b);
    }
  }
  // meuble posé au sol : face avant + dessus en perspective ; x = bord gauche au fond, y = sol (pied)
  function floorBox(c, o, x, y, w, h, d, fill) {
    const s = o.depth(y), W2 = w * s, H2 = h * s, xl = o.fx(x, y) , top = y - H2;
    const yb = y - d * s * .35, xlb = o.fx(x, yb), s2 = o.depth(yb);
    c.Q([[xl, top], [xl + W2, top], [xlb + w * s2, yb - h * s2], [xlb, yb - h * s2]], shade(fill, .22));   // dessus
    c.B(xl, top, W2, H2, fill);
    return { x: xl, y: top, w: W2, h: H2, s };
  }
  // flaque de lumière au sol / halo
  function glow(c, cx, cy, rx, ry, col = '#ffe9a0', op = .35) { c.raw(`<ellipse cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${ry.toFixed(2)}" fill="${col}" opacity="${op}" filter="url(#hqBlur)"/>`); }

  /* ---------- éléments ---------- */
  function sky(c, x, y, w, h, light) {
    const s = SKY[light], n = 7;
    for (let i = 0; i < n; i++) c.R(x, y + h * i / n, w, h / n + .2, mix(s.top, s.bot, i / (n - 1)));
    if (light === 'night') { for (let i = 0; i < w * h / 18; i++) c.R(x + (i * 7.3) % w, y + (i * 4.7) % (h * .6), .5, .5, '#ffffff', .4 + (i % 3) * .2); c.E(x + w * .78, y + h * .2, 1.6, 1.6, '#fff8d6'); c.E(x + w * .78 + .7, y + h * .2 - .4, 1.3, 1.3, mix(s.top, s.bot, .1)); }
    else if (light === 'day') { cloud(c, x + w * .15, y + h * .18, 1); cloud(c, x + w * .62, y + h * .32, .8); c.E(x + w * .85, y + h * .14, 2.2, 2.2, '#fff6c8', .9); }
    else { c.E(x + w * .3, y + h * .72, 3, 3, '#ffcf7a', .9); }
  }
  function cloud(c, x, y, k) { c.R(x, y + 1 * k, 7 * k, 1.5 * k, '#ffffff', .9); c.R(x + 1.5 * k, y, 4 * k, 1.5 * k, '#ffffff', .9); }
  function city(c, x, y, w, h, light) {
    const s = SKY[light];
    let bx = x, i = 0;
    while (bx < x + w) { const bw = 3 + (i * 5) % 4, bh = h * (.35 + ((i * 41) % 25) / 100); c.R(bx, y + h - bh, Math.min(bw, x + w - bx), bh, s.far); bx += bw; i++; }
    bx = x; i = 0;
    while (bx < x + w) {
      const bw = 4 + (i * 3) % 5, bh = h * (.22 + ((i * 29) % 30) / 100);
      const ww = Math.min(bw, x + w - bx);
      c.R(bx, y + h - bh, ww, bh, s.mid);
      for (let wy = y + h - bh + 1.5; wy < y + h - .8; wy += 2) for (let wx = bx + .8; wx < bx + ww - .8; wx += 1.6) if (((wx * 3 + wy * 7 + i) | 0) % 4) c.R(wx, wy, .7, .8, s.win, light === 'day' ? .35 : .85);
      bx += bw; i++;
    }
  }
  function garden(c, x, y, w, h, light) {
    const s = SKY[light];
    sky(c, x, y, w, h * .62, light);
    c.R(x, y + h * .55, w, h * .45, s.grass);
    for (let i = 0; i < 6; i++) { const tx = x + (i + .3) * w / 6; c.E(tx, y + h * .52, w / 9, h * .14, i % 2 ? s.tree : s.tree2); }
    c.R(x, y + h * .74, w, h * .06, shade(s.grass, -.15));
    c.E(x + w / 2, y + h * .86, w * .16, h * .05, light === 'night' ? '#2a4a6a' : '#9fd0ef');   // bassin
    c.R(x + w / 2 - .3, y + h * .74, .6, h * .1, '#e8eef2', .8);
  }
  // fenêtre à petits carreaux ; view : 'city' | 'garden' | 'street'
  function frenchWindow(c, x, y, w, h, light, view, frame, cols = 2, rowsN = 3, arch = false) {
    c.R(x - 1, y - 1, w + 2, h + 2, shade(frame, -.35));
    if (view === 'garden') garden(c, x, y, w, h, light);
    else { sky(c, x, y, w, h, light); city(c, x, y + h * .35, w, h * .65, light); }
    if (light === 'day') c.Q([[x, y + h], [x + w * .35, y], [x + w * .55, y], [x + w * .2, y + h]], '#ffffff', .12);   // reflet
    for (let i = 1; i < cols; i++) c.R(x + w * i / cols - .4, y, .8, h, frame);
    for (let j = 1; j < rowsN; j++) c.R(x, y + h * j / rowsN - .4, w, .8, frame);
    c.R(x - 1, y - 1, w + 2, 1, frame); c.R(x - 1, y + h, w + 2, 1.2, shade(frame, -.2)); c.R(x - 1, y, 1, h, frame); c.R(x + w, y, 1, h, frame);
    if (arch) { c.Q([[x - 1, y - 1], [x + w / 2, y - h * .14], [x + w + 1, y - 1]], frame); c.Q([[x + 1, y - 1], [x + w / 2, y - h * .1], [x + w - 1, y - 1]], mix(SKY[light].top, SKY[light].bot, .15)); }
  }
  function curtain(c, x, y, w, h, col) {
    for (let i = 0; i < w; i += 1) c.R(x + i, y, 1, h, i % 2 ? shade(col, -.2) : col);
    c.R(x, y, w, .6, shade(col, .25));
    c.R(x + w * .2, y + h * .55, w * .6, 1, '#d4a84a');   // embrasse
    c.Q([[x, y + h], [x + w, y + h], [x + w * 1.15, y + h + 1], [x - w * .15, y + h + 1]], shade(col, -.35));
  }
  function flagPole(c, x, y, h, stripes, horiz) {
    c.R(x, y, .7, h, '#b9b9b9'); c.E(x + .35, y - .4, .7, .7, '#e3c46b');
    const fw = 7, fh = 5;
    if (horiz) { c.R(x + .7, y + 1, fw, fh, FLAG2[0]); for (let i = 0; i < 12; i++) c.R(x + .7 + fw / 2 + Math.cos(i * .52) * 1.7 - .25, y + 1 + fh / 2 + Math.sin(i * .52) * 1.7 - .25, .5, .5, FLAG2[1]); }
    else stripes.forEach((col, i) => c.R(x + .7 + i * fw / 3, y + 1, fw / 3 + .05, fh, col));
    c.Q([[x + .7 + fw, y + 1], [x + .7 + fw + .8, y + 1.8], [x + .7 + fw + .8, y + 1 + fh + .8], [x + .7 + fw, y + 1 + fh]], '#000', .15);   // pli
  }
  function plant(c, x, y, k = 1) {   // y = sol
    c.B(x - 2 * k, y - 4 * k, 4 * k, 4 * k, '#b4553a');
    [[-2.5, -9, 2.4], [0, -11, 2.8], [2.3, -8.5, 2.2], [-1, -7, 2]].forEach(([dx, dy, r], i) => c.E(x + dx * k, y + dy * k, r * k, r * 1.2 * k, i % 2 ? '#3f9a4b' : '#4cb35a'));
  }
  function frame(c, x, y, w, h, inner) { c.B(x, y, w, h, '#c9a24a', '#7a5a1c'); c.R(x + 1, y + 1, w - 2, h - 2, inner); }
  function poster(c, x, y, w, h, col, l1, l2) {
    c.R(x + .5, y + .5, w, h, '#000', .25);
    c.R(x, y, w, h, col); c.R(x, y, w, h * .5, shade(col, .2)); c.R(x + 1, y + 1, w - 2, .6, '#ffffff', .5);
    c.R(x - .3, y - .5, 2, 1, '#efe6c6', .9); c.R(x + w - 1.7, y - .5, 2, 1, '#efe6c6', .9);
    if (l1) c.T(x + w / 2, y + h * .62, l1, Math.min(3.2, w / 3.6), '#ffffff');
    if (l2) c.T(x + w / 2, y + h * .9, l2, Math.min(2.2, w / 5), '#ffffff');
  }
  function lampPendant(c, x, y, len, light, col = '#f2ecdc') {
    c.R(x - .2, 0, .4, y + len, '#2a2a2e');
    c.Q([[x - 2.5, y + len + 2], [x + 2.5, y + len + 2], [x + 1.2, y + len], [x - 1.2, y + len]], col);
    c.R(x - 1, y + len + 2, 2, .7, '#fff3b8');
    if (light !== 'day') glow(c, x, y + len + 6, 9, 7, '#ffe6a0', .45);
  }
  function lightCone(c, x, y, w0, w1, yEnd, op = .12, col = '#fff3c4') { c.Q([[x - w0, y], [x + w0, y], [x + w1, yEnd], [x - w1, yEnd]], col, op); }
  function laptop(c, x, y, s = 1) { c.B(x, y - 4 * s, 6 * s, 4 * s, '#2b2f3a'); c.R(x + .7 * s, y - 3.3 * s, 4.6 * s, 2.6 * s, '#7fd3ff'); c.R(x + 1 * s, y - 3 * s, 2 * s, .5 * s, '#ffffff', .6); c.R(x - .8 * s, y, 7.6 * s, .8 * s, '#9aa0ab'); }
  function monitor(c, x, y, col, s = 1) { c.B(x, y - 6 * s, 8 * s, 5 * s, '#1b1f29'); c.R(x + .7 * s, y - 5.3 * s, 6.6 * s, 3.6 * s, col); c.R(x + 3.5 * s, y - 1 * s, 1 * s, 1 * s, '#2b2f3a'); c.R(x + 2 * s, y, 4 * s, .6 * s, '#2b2f3a'); }
  function mug(c, x, y, col, s = 1) { c.B(x, y - 2.5 * s, 2.2 * s, 2.5 * s, col); c.R(x + 2.2 * s, y - 2 * s, .8 * s, 1.2 * s, col); }
  function papers(c, x, y, s = 1) { c.R(x, y - .8 * s, 5 * s, .8 * s, '#ffffff'); c.R(x + .4 * s, y - 1.5 * s, 5 * s, .7 * s, '#f1efe6'); c.R(x + 1 * s, y - 1.3 * s, 3 * s, .25 * s, '#9aa3b5'); }
  function chair(c, x, y, col, s = 1) { c.B(x, y - 7 * s, 4.5 * s, 4 * s, col); c.R(x, y - 3.2 * s, 4.5 * s, 1 * s, shade(col, -.3)); c.R(x + .4 * s, y - 2.2 * s, .7 * s, 2.2 * s, '#2a2a2e'); c.R(x + 3.4 * s, y - 2.2 * s, .7 * s, 2.2 * s, '#2a2a2e'); }

  /* ---------- les décors ---------- */
  const STAGES = {
    // ---- 1. le garage : le QG de fortune ----
    garage(c, o) {
      const { W, H, f, L, Rr, ceil, light, col } = o;
      shell(c, o, { back: '#5a606e', side: '#525867', ceilCol: '#3e4350' });
      // parpaings (fond + murs)
      for (let y = ceil + 2; y < f; y += 3) { c.R(L, y, o.BW, .4, '#4a4f5b'); for (let x = L + ((y / 3) % 2 ? 3 : 0); x < Rr; x += 6) c.R(x, y, .4, 3, '#4a4f5b'); }
      for (let v = .08; v < 1; v += .09) { c.L(...o.wall(-1, 0, v), ...o.wall(-1, 1, v), '#454a56', .4); c.L(...o.wall(1, 0, v), ...o.wall(1, 1, v), '#40454f', .4); }
      // porte de garage (lumière qui filtre en dessous)
      const dw = Math.min(46, o.BW * .66), dx = W / 2 - dw / 2, dy = ceil + 14, dh = f - dy;
      c.R(dx - 2, dy - 2, dw + 4, dh + 2, '#33373f');
      for (let y = dy; y < f - 1.5; y += 2) { c.R(dx, y, dw, 2, '#9298a3'); c.R(dx, y + 1.5, dw, .5, '#6c727d'); c.R(dx, y, dw, .4, '#b2b8c2'); }
      c.R(dx, f - 1.5, dw, 1.5, light === 'night' ? '#30364a' : '#fff1b8');
      if (light !== 'night') c.Q([[dx, f], [dx + dw, f], [o.fx(dx + dw, f + 18) + 6, f + 18], [o.fx(dx, f + 18) - 6, f + 18]], '#fff1b8', .14);
      c.B(W / 2 - 3, f - 6, 6, 1.2, '#4a4f58');
      // affiches sur la porte, de part et d'autre du candidat (sous le slogan de l'accueil)
      poster(c, dx + 2, f - 24, 10, 13, col, HT.poster[0], HT.poster[1]); poster(c, dx + dw - 11, f - 22, 9, 11, shade(col, -.2), HT.poster[2], HT.poster[3]);
      // mur gauche : panneau à outils ; mur droit : étagère de pots de peinture
      wallQuad(c, o, -1, .2, .85, .3, .62, '#b78d5a');
      for (let u = .26; u < .82; u += .09) for (let v = .34; v < .6; v += .06) { const p = o.wall(-1, u, v); c.R(p[0], p[1], .4, .4, '#7a5a35'); }
      [[.32, .38, '#d23b3b'], [.48, .36, '#9aa0ab'], [.62, .4, '#ffcf3f'], [.74, .37, '#3b82f6']].forEach(([u, v, cc]) => { const p = o.wall(-1, u, v); c.R(p[0] - .3, p[1], .8, 5, cc); });
      [.38, .6].forEach(v => wallQuad(c, o, 1, .15, .9, v, v + .025, '#7c818b'));
      [[.25, .38], [.45, .38], [.65, .38], [.3, .6], [.55, .6], [.78, .6]].forEach(([u, v], i) => { const p = o.wall(1, u, v); c.B(p[0] - 1.5, p[1] - 3.5, 3, 3.5, ['#3b82f6', '#e74c3c', '#f2f2f2', '#2fb36b', '#ffcf3f', '#8b5cf6'][i]); });
      // néon au plafond
      c.B(W / 2 - 8, ceil + 2, 16, 1.4, '#e9f2ff', '#5b6170'); lightCone(c, W / 2, ceil + 3.4, 8, 26, f + 10, light === 'day' ? .06 : .1, '#e9f2ff');
      // sol béton
      c.clipOn(floorPoly(o));
      c.Q(floorPoly(o), '#6c707a'); floorLines(c, o, '#5b5f68', 6, .35);
      [[.3, .25], [.7, .5], [.45, .75]].forEach(([u, v]) => { const y = f + (H - f) * v; c.E(o.fx(L + o.BW * u, y), y, 4 * o.depth(y), 1.2 * o.depth(y), '#585c64', .7); });
      c.clipOff();
      // devant : cartons (gauche), table pliante (droite)
      floorBox(c, o, L + 4, f + 5, 7, 5, 4, '#d3a066'); floorBox(c, o, L + 2, f + 10, 9, 6, 5, '#c8955a');   // le carton du fond d'abord
      // table pliante (au premier plan, à droite) : pieds jusqu'au sol, câble de l'ordinateur jusqu'à la multiprise
      const ty = f + 22, legH = 11, t = floorBox(c, o, Rr - 23, ty - legH * o.depth(ty), 27, 1.4, 9, '#d8d2c4');
      const foot = t.y + t.h + legH * t.s;
      c.R(t.x + .8 * t.s, t.y + t.h, .7 * t.s, legH * t.s, '#8a8f99'); c.R(t.x + t.w - 1.5 * t.s, t.y + t.h, .7 * t.s, legH * t.s, '#8a8f99');
      c.R(t.x + .8 * t.s, t.y + t.h + legH * t.s * .55, t.w - 1.6 * t.s, .45 * t.s, '#7a7f89');   // barre de renfort
      c.E(t.x + t.w / 2, foot + .4, t.w * .55, 1.2 * t.s, '#000', .22);                         // ombre au sol
      laptop(c, t.x + 3 * t.s, t.y, t.s * 1.25); papers(c, t.x + 13 * t.s, t.y, t.s * 1.15); mug(c, t.x + 20 * t.s, t.y, col, t.s * 1.15);
      if (light !== 'day') glow(c, t.x + 5.5 * t.s, t.y - 3 * t.s, 7, 5, '#7fd3ff', .3);
      const cx2 = t.x + t.w - 1.15 * t.s;
      c.R(cx2 - .15 * t.s, t.y + t.h, .3 * t.s, legH * t.s - .6, '#1d1f24');                    // câble le long du pied
      c.B(cx2 - 3.2 * t.s, foot - 1.2 * t.s, 3.6 * t.s, 1.2 * t.s, '#e9ecf0');                  // multiprise
      [0, 1].forEach(k => c.R(cx2 - (2.6 - k * 1.3) * t.s, foot - .9 * t.s, .6 * t.s, .5 * t.s, '#5b616b'));
    },

    // ---- 2. la permanence : une vitrine sur la rue ----
    permanence(c, o) {
      const { W, H, f, L, Rr, ceil, light, col } = o;
      shell(c, o, { back: '#efe3cb', side: '#e6d6b8', ceilCol: '#f4ecdc', sideShade: -.1 });
      // soubassement aux couleurs du candidat (fond + côtés)
      c.R(L, f - 12, o.BW, 12, shade(col, -.3)); c.R(L, f - 12.6, o.BW, .8, shade(col, .35));
      [-1, 1].forEach(sd => { c.Q([o.wall(sd, 0, .78), o.wall(sd, 1, .78), o.wall(sd, 1, 1), o.wall(sd, 0, 1)], shade(col, -.42)); });
      // grande vitrine
      const vx = L + 3, vw = o.BW - 6, vy = ceil + 9, vh = f - 16 - vy;
      frenchWindow(c, vx, vy, vw, vh, light, 'city', '#2a2f3a', 3, 2);
      c.R(vx, vy + vh - 4, vw, 4, light === 'night' ? '#2b2f3c' : '#9aa4ad', .9);   // trottoir
      c.R(vx + vw * .15, vy + vh * .3, .6, vh * .62, '#2a2f3a'); c.R(vx + vw * .15 - 1, vy + vh * .3, 2.2, 1.2, light === 'night' ? '#ffe6a0' : '#ced6de');   // lampadaire
      c.T(vx + vw / 2, vy + 4.6, HT.office, Math.min(3.4, vw / 12), '#ffffff', 'middle', 'opacity=".92"');
      c.T(vx + vw / 2, vy + 7.6, L("{{DE:CAMPAGNE}}"), Math.min(2.2, vw / 18), '#ffffff', 'middle', 'opacity=".8"');
      // mur gauche : tableau de liège avec tracts ; mur droit : affiche + calendrier
      wallQuad(c, o, -1, .2, .85, .25, .58, '#8a5a32'); wallQuad(c, o, -1, .24, .81, .28, .55, '#c48b55');
      [[.3, .32, '#ffffff'], [.45, .3, col], [.6, .34, '#ffe066'], [.36, .44, '#7fd3ff'], [.55, .45, '#ffffff'], [.7, .42, shade(col, .3)]].forEach(([u, v, cc]) => wallQuad(c, o, -1, u, u + .09, v, v + .09, cc));
      wallQuad(c, o, 1, .25, .7, .2, .52, col); wallQuad(c, o, 1, .28, .67, .22, .32, shade(col, .3));
      wallQuad(c, o, 1, .3, .65, .58, .7, '#ffffff'); wallQuad(c, o, 1, .3, .65, .58, .61, '#e74c3c');
      // suspensions
      [W * .3, W / 2, W * .7].forEach(x => lampPendant(c, x, ceil, 5, light));
      // carrelage
      c.clipOn(floorPoly(o));
      checker(c, o, '#a69d8b', '#8e8574');
      if (light === 'day') c.Q([[vx, f], [vx + vw, f], [o.fx(vx + vw, H) , H], [o.fx(vx, H), H]], '#fff7d6', .1);
      c.clipOff();
      // devant : bureau + téléphone (gauche), fontaine à eau + machine à café (droite), plante
      const d = floorBox(c, o, L + 1, f + 12, 17, 7, 7, '#c9bfae');
      c.R(d.x + 1 * d.s, d.y + 1.5 * d.s, 5 * d.s, 4 * d.s, '#b3a994');
      c.B(d.x + 2 * d.s, d.y - 1.6 * d.s, 4 * d.s, 1.6 * d.s, '#2a2a2e'); papers(c, d.x + 8 * d.s, d.y, d.s); mug(c, d.x + 14 * d.s, d.y, '#ffffff', d.s);
      const m = floorBox(c, o, Rr - 10, f + 10, 8, 9, 5, '#8a8070');
      c.B(m.x + 1 * m.s, m.y - 5 * m.s, 6 * m.s, 5 * m.s, '#2f2f35'); c.R(m.x + 2 * m.s, m.y - 4 * m.s, 1.4 * m.s, 1.4 * m.s, '#e74c3c'); mug(c, m.x + 4.2 * m.s, m.y, '#ffffff', m.s * .8);
      const wc = o.fx(Rr - 18, f + 6), ws = o.depth(f + 6);
      c.B(wc, f + 6 - 10 * ws, 4 * ws, 10 * ws, '#e9eef2'); c.R(wc + .5 * ws, f + 6 - 15 * ws, 3 * ws, 5 * ws, '#7fc4f0', .85);
      plant(c, o.fx(L + 20, f + 4), f + 4, o.depth(f + 4));
    },

    // ---- 3. le QG : la salle de crise (baie vitrée sur la ville, carte de France, mur de télés) ----
    qg(c, o) {
      const { W, H, f, L, Rr, ceil, light, col } = o;
      shell(c, o, { back: '#2a2f3d', side: '#323849', ceilCol: '#1f2330', sideShade: -.05 });
      // baie vitrée panoramique (tout le mur du fond)
      const bx = L + 1.5, bw = o.BW - 3, by = ceil + 4, bh = f - 9 - by;
      c.R(bx - 1, by - 1, bw + 2, bh + 2, '#151821');
      sky(c, bx, by, bw, bh, light); city(c, bx, by + bh * .3, bw, bh * .7, light);
      if (light === 'day') c.Q([[bx, by + bh], [bx + bw * .25, by], [bx + bw * .38, by], [bx + bw * .13, by + bh]], '#ffffff', .1);
      for (let i = 1; i < 4; i++) c.R(bx + bw * i / 4 - .5, by, 1, bh, '#151821');
      c.R(bx, by + bh * .62, bw, .8, '#151821');
      c.R(L, f - 9, o.BW, 9, '#3a4052'); c.R(L, f - 9, o.BW, .7, '#4c5468');   // allège
      for (let x = L + 2; x < Rr - 2; x += 5) c.R(x, f - 6, 3, .6, '#2a2f3d');   // grilles de ventilation
      // mur gauche : carte de France punaisée (l'Hexagone) et fils de couleur
      wallQuad(c, o, -1, .14, .86, .16, .74, '#d9cfb8'); wallQuad(c, o, -1, .17, .83, .19, .71, '#eef4fb');
      const hexa = [[.5, .22], [.74, .3], [.78, .5], [.68, .68], [.46, .7], [.3, .56], [.26, .38], [.38, .26]].map(([u, v]) => o.wall(-1, u, v));
      c.Q(hexa, '#8fb8e0'); c.Q(hexa.map(([x, y], i) => [x + (i % 2 ? .3 : -.3), y + .3]), '#a9cbea', .6);
      const pins = [[.45, .32], [.62, .4], [.55, .55], [.38, .46], [.66, .6], [.5, .64]].map(([u, v]) => o.wall(-1, u, v));
      for (let i = 0; i < pins.length - 1; i++) c.L(...pins[i], ...pins[(i + 2) % pins.length], i % 2 ? col : '#e74c3c', .35, .9);
      pins.forEach(([x, y], i) => { c.R(x - .5, y - .5, 1, 1, i % 2 ? col : '#e74c3c'); c.R(x - .2, y - .5, .4, .3, '#ffffff', .8); });
      // mur droit : quatre télés sur les chaînes d'info
      [[.14, .46, .18, .4], [.52, .86, .18, .4], [.14, .46, .44, .66], [.52, .86, .44, .66]].forEach(([u0, u1, v0, v1], i) => {
        wallQuad(c, o, 1, u0 - .02, u1 + .02, v0 - .02, v1 + .02, '#0d0f16');
        wallQuad(c, o, 1, u0, u1, v0, v1, ['#1d3d8a', '#25304f', '#3a2149', '#1d3d8a'][i]);
        wallQuad(c, o, 1, u0, u1, v1 - (v1 - v0) * .22, v1, '#d23b3b');                       // bandeau rouge
        wallQuad(c, o, 1, u0 + .04, u0 + (u1 - u0) * .45, v0 + .06, v0 + .14, '#ffffff', .8);  // titre
        wallQuad(c, o, 1, u0 + (u1 - u0) * .55, u1 - .04, v0 + .05, v1 - (v1 - v0) * .3, i % 2 ? '#e9b48a' : shade(col, .2), .9);   // invité / graphique
      });
      if (light !== 'day') { const p = o.wall(1, .5, .42); glow(c, p[0], p[1], 8, 10, '#6f9dff', .3); }
      // luminaires suspendus
      [W * .32, W * .68].forEach(x => { c.R(x - .2, 0, .4, ceil + 3, '#2a2a2e'); c.B(x - 7, ceil + 3, 14, 1.2, '#1c1f27'); c.R(x - 6.5, ceil + 4.2, 13, .5, '#fff3c4'); if (light !== 'day') glow(c, x, ceil + 8, 12, 6, '#ffe6a0', .35); });
      // parquet à chevrons + grand tapis
      c.clipOn(floorPoly(o));
      c.Q(floorPoly(o), '#6b4a33');
      const ys = [f, ...rows(o, 11)];
      for (let r = 0; r < ys.length - 1; r++) for (let i = -8; i < 20; i++) {
        const xa = L + o.BW * i / 12, xb = L + o.BW * (i + 1) / 12, y0 = ys[r], y1 = ys[r + 1];
        c.Q([[o.fx(xa, y0), y0], [o.fx(xb, y0), y0], [o.fx(xb, y1), y1], [o.fx(xa, y1), y1]], (i + r) % 2 ? '#5c3f2b' : '#7a553b');
      }
      const rx0 = L + o.BW * .12, rx1 = Rr - o.BW * .12, ry0 = f + 3, ry1 = H - 6;
      c.Q([[o.fx(rx0, ry0), ry0], [o.fx(rx1, ry0), ry0], [o.fx(rx1, ry1), ry1], [o.fx(rx0, ry1), ry1]], '#2b3554');
      c.Q([[o.fx(rx0 + 2, ry0 + 1.5), ry0 + 1.5], [o.fx(rx1 - 2, ry0 + 1.5), ry0 + 1.5], [o.fx(rx1 - 2, ry1 - 2), ry1 - 2], [o.fx(rx0 + 2, ry1 - 2), ry1 - 2]], '#33406a');
      [.35, .65].forEach(k => { const xb = rx0 + (rx1 - rx0) * k; c.L(o.fx(xb, ry0 + 1.5), ry0 + 1.5, o.fx(xb, ry1 - 2), ry1 - 2, shade(col, .1), .4, .7); });
      if (light === 'day') c.Q([[bx, f], [bx + bw, f], [o.fx(bx + bw, f + 30), f + 30], [o.fx(bx, f + 30), f + 30]], '#fff3c4', .08);
      c.clipOff();
      // devant : deux bureaux (écrans, dossiers), desserte à café, plante, fauteuils
      const d1 = floorBox(c, o, L - 3, f + 14, 19, 7, 7, '#3a4052');
      c.R(d1.x, d1.y, d1.w, .6 * d1.s, '#c9cdd6'); monitor(c, d1.x + 2 * d1.s, d1.y, '#7fd3ff', d1.s);
      [0, 1, 2].forEach(k => c.B(d1.x + (12 + k * .4) * d1.s, d1.y - (1.2 + k * 1.1) * d1.s, 4.5 * d1.s, 1 * d1.s, ['#e74c3c', '#ffd23f', col][k]));
      chair(c, d1.x + 4 * d1.s, d1.y + d1.h + 1 * d1.s, '#1c1f27', d1.s * .9);
      const d2 = floorBox(c, o, Rr - 16, f + 14, 19, 7, 7, '#3a4052');
      c.R(d2.x, d2.y, d2.w, .6 * d2.s, '#c9cdd6'); monitor(c, d2.x + 9 * d2.s, d2.y, shade(col, .25), d2.s); laptop(c, d2.x + 1.5 * d2.s, d2.y, d2.s * .9);
      chair(c, d2.x + 10 * d2.s, d2.y + d2.h + 1 * d2.s, '#1c1f27', d2.s * .9);
      const t = floorBox(c, o, L + 16, f + 6, 8, 5, 4, '#9aa0ab');
      c.B(t.x + 1 * t.s, t.y - 3 * t.s, 3 * t.s, 3 * t.s, '#2f2f35'); mug(c, t.x + 5 * t.s, t.y, '#ffffff', t.s * .8);
      plant(c, o.fx(Rr - 20, f + 5), f + 5, o.depth(f + 5) * 1.1);
      flagPole(c, o.fx(L + 4, f + 1), f + 1 - 26 * o.depth(f + 1), 26 * o.depth(f + 1), FLAG);
    },

    // ---- 4. la soirée électorale : écran géant, projecteurs, foule ----
    soiree(c, o) {
      const { W, H, f, L, Rr, ceil, col } = o;
      shell(c, o, { back: '#0d0a20', side: '#120d29', ceilCol: '#07051a' });
      // écran géant
      const sx = L + 2, sw = o.BW - 4, sy = ceil + 8, sh = f - sy - 6;
      c.R(sx - 1, sy - 1, sw + 2, sh + 2, '#000'); c.R(sx, sy, sw, sh, '#0b1a52');
      for (let y = sy; y < sy + sh; y += 1.2) c.R(sx, y, sw, .3, '#000', .25);
      c.T(W / 2, sy + 5, HT.night, Math.min(3, sw / 20), '#ffd23f');
      // de part et d'autre du candidat : histogramme des résultats (gauche), « EN DIRECT » + horloge (droite)
      const colW = sw * .27, bx = sx + 2, by = f - 10;
      [[.9, col], [.62, '#56648f'], [.4, '#3f4b74']].forEach(([k, cc], i) => { const bh = (by - sy - 12) * k; c.B(bx + i * colW / 3 + .4, by - bh, colW / 3 - 1.2, bh, cc); });
      c.T(bx + colW / 2, by + 3.4, HT.results, Math.min(2, colW / 6), '#c8cfe6');
      const rx = sx + sw - colW - 2;
      const ry = f - 26;   // à hauteur des épaules du candidat, sous le titre de l'accueil
      c.R(rx, ry, colW, 5, '#e8322a'); c.E(rx + 2.2, ry + 2.5, .9, .9, '#ffffff'); c.T(rx + colW / 2 + 1.4, ry + 3.7, HT.live, Math.min(2.4, colW / 5), '#ffffff');
      c.T(rx + colW / 2, ry + 11, '20:00', Math.min(4.4, colW / 3.2), '#ffffff');
      c.T(rx + colW / 2, ry + 14.5, HT.estimate, Math.min(1.8, colW / 7), '#9fb0ff');
      glow(c, W / 2, sy + sh / 2, sw * .7, sh * .8, shade(col, .2), .25);
      // pont de projecteurs + faisceaux colorés
      c.R(0, ceil + 1, W, 1.6, '#3a3a46'); for (let x = 1; x < W; x += 3) c.L(x, ceil + 1, x + 1.5, ceil + 2.6, '#55556a', .3);
      [[.12, '#ff4d6d'], [.3, '#5a8cff'], [.7, '#ffd23f'], [.88, '#ff4d6d']].forEach(([k, cc], i) => { const x = W * k; c.B(x - 1.5, ceil + 2.6, 3, 2.4, '#22222a'); c.Q([[x - 1.2, ceil + 5], [x + 1.2, ceil + 5], [x + (i < 2 ? 34 : -34) + 10, H], [x + (i < 2 ? 34 : -34) - 10, H]], cc, .11); });
      // murs latéraux : colonnes de LED + enceintes
      [-1, 1].forEach(sd => { for (let k = 0; k < 4; k++) wallQuad(c, o, sd, .15 + k * .2, .22 + k * .2, .12, .9, k % 2 ? shade(col, .1) : '#3b2a7a', .8); wallQuad(c, o, sd, .55, .85, .6, .98, '#111118'); });
      // ballons et filet au plafond
      for (let i = 0; i < 14; i++) { const x = (i * 9.3) % W, y = ceil + 4 + (i % 3) * 2.5; c.E(x, y, 1.6, 2, FLAG[i % 3]); c.R(x - .5, y - 1, .6, .6, '#ffffff', .6); }
      // scène brillante (reflet de l'écran)
      c.clipOn(floorPoly(o));
      c.Q(floorPoly(o), '#1a1230'); floorLines(c, o, '#271c45', 8, .3);
      c.Q([[sx, f], [sx + sw, f], [o.fx(sx + sw, f + 26), f + 26], [o.fx(sx, f + 26), f + 26]], shade(col, .2), .14);
      c.R(0, f + 22, W, .6, '#ffd23f', .5);   // bord de scène
      c.clipOff();
      // confettis
      const cc = [FLAG[2], FLAG[1], FLAG[0], '#ffd23f', col];
      for (let i = 0; i < 90; i++) c.R((i * 37.7) % W, (i * 53.3) % (H * .85), i % 3 ? .7 : 1.2, i % 2 ? .7 : .45, cc[i % 5], .9);
      // la foule (silhouettes, drapeaux, téléphones)
      for (let row = 0; row < 2; row++) for (let x = -2 + row * 2, i = 0; x < W + 2; x += 4.4, i++) {
        const top = H - 22 + row * 6 - (i % 3) * 1.2, tone = row ? '#0a0716' : '#150f2a';
        c.R(x, top + 3, 4, 14, tone); c.E(x + 2, top + 1.6, 1.8, 2, tone);
        if ((i + row) % 4 === 0) { c.R(x + 3.5, top - 6, .5, 8, tone); c.R(x + 3.6, top - 6, .5, 3.5, tone); }
        if (!row && i % 5 === 0) { c.R(x + 3.6, top - 9, .5, 9, '#9a9a9a'); c.R(x + 4.1, top - 9, 1.8, 2.6, FLAG[0]); c.R(x + 5.9, top - 9, 1.8, 2.6, FLAG[1]); c.R(x + 7.7, top - 9, 1.8, 2.6, FLAG[2]); }
        if (!row && i % 3 === 1) { c.R(x + .3, top - 4, 1, 1.6, '#cfe8ff'); glow(c, x + .8, top - 3.2, 1.6, 1.6, '#cfe8ff', .5); }
      }
    },

    // ---- 5. l'Élysée : salon doré, fenêtre sur le parc ----
    elysee(c, o) {
      const { W, H, f, L, Rr, ceil, light } = o;
      shell(c, o, { back: '#efe4c9', side: '#e7d8b6', ceilCol: '#f6efdd', sideShade: -.08 });
      // corniche dorée
      c.R(L, ceil, o.BW, 2, '#d9c08a'); c.R(L, ceil + 2, o.BW, .6, '#b8913e'); for (let x = L + .5; x < Rr; x += 1.6) c.R(x, ceil + 2.6, .8, .8, '#c9a24a');
      c.Q([[0, o.lCeil], [L, ceil], [L, ceil + 2.6], [0, o.lCeil + 4]], '#cfb57d');
      c.Q([[W, o.lCeil], [Rr, ceil], [Rr, ceil + 2.6], [W, o.lCeil + 4]], '#c5ab72');
      // grande porte-fenêtre en arc sur le parc, rideaux rouges
      const ww = Math.min(30, o.BW * .46), wx = W / 2 - ww / 2, wy = ceil + 13, wh = f - 7 - wy;
      frenchWindow(c, wx, wy, ww, wh, light, 'garden', '#f4ecd8', 2, 4, true);
      if (light === 'day') lightCone(c, W / 2, f - 7, ww / 2, ww * 1.1, H, .1, '#fff6d6');
      curtain(c, wx - 5, wy - 4, 5, wh + 4, '#a8202a'); curtain(c, wx + ww, wy - 4, 5, wh + 4, '#a8202a');
      c.B(wx - 6, wy - 6, ww + 12, 2.4, '#a8202a'); for (let x = wx - 6; x < wx + ww + 6; x += 1.2) c.R(x, wy - 3.6, .6, 1, '#d4a84a');
      // boiseries du fond, de part et d'autre
      const pw = (wx - 5 - L) - 3;
      [[L + 1.5, pw], [wx + ww + 6.5, pw]].forEach(([px, w]) => {
        if (w < 3) return;
        c.R(px, ceil + 6, w, f - ceil - 16, '#e6d6b1'); c.R(px, ceil + 6, w, .5, '#c9a24a'); c.R(px, f - 10, w, .5, '#c9a24a'); c.R(px, ceil + 6, .5, f - ceil - 16, '#c9a24a'); c.R(px + w - .5, ceil + 6, .5, f - ceil - 16, '#c9a24a');
        c.R(px + 1.2, ceil + 7.2, w - 2.4, .3, '#d9bc72'); c.R(px + 1.2, f - 11.2, w - 2.4, .3, '#d9bc72');
      });
      // appliques à bougies
      [[L + 1.5 + pw / 2], [wx + ww + 6.5 + pw / 2]].forEach(([x]) => { c.R(x - 1.5, ceil + 16, 3, .6, '#c9a24a'); [-1.2, 1.2].forEach(d => { c.R(x + d - .25, ceil + 14, .5, 2, '#fffbe8'); c.R(x + d - .25, ceil + 13.4, .5, .6, '#ffb347'); }); glow(c, x, ceil + 14, 5, 4, '#ffe6a0', light === 'day' ? .25 : .55); });
      // drapeaux
      flagPole(c, wx - 9, f - 30, 26, FLAG);
      flagPole(c, wx + ww + 8, f - 30, 26, null, true);
      // murs latéraux : boiseries + grands tableaux
      [-1, 1].forEach(sd => {
        wallQuad(c, o, sd, 0, 1, .86, 1, '#d9c79f');
        [[.12, .45], [.55, .88]].forEach(([u0, u1]) => { wallQuad(c, o, sd, u0, u1, .12, .8, '#c9a24a'); wallQuad(c, o, sd, u0 + .03, u1 - .03, .15, .77, '#e3d2ab'); });
        wallQuad(c, o, sd, .18, .4, .24, .56, '#7a5a1c'); wallQuad(c, o, sd, .2, .38, .27, .53, sd < 0 ? '#3d6b57' : '#5b4a7a');
        wallQuad(c, o, sd, .2, .38, .4, .53, sd < 0 ? '#5e8a4a' : '#8a6a4a');
      });
      // lustre en cristal
      const cx = W / 2;
      c.R(cx - .2, 0, .4, ceil + 4, '#b8913e');
      c.E(cx, ceil + 6, 7, 1.4, '#d4a84a'); c.E(cx, ceil + 8.4, 4.6, 1.1, '#d4a84a');
      for (let i = -6; i <= 6; i += 2) { c.R(cx + i - .2, ceil + 6.8, .4, 2 + (Math.abs(i) % 4) * .4, '#f4fbff', .9); c.R(cx + i - .25, ceil + 4.6, .5, 1.4, '#fffbe8'); }
      glow(c, cx, ceil + 6, light === 'day' ? 12 : 22, light === 'day' ? 7 : 14, '#ffe6a0', light === 'day' ? .25 : .5);
      // parquet Versailles + tapis rouge
      c.clipOn(floorPoly(o));
      c.Q(floorPoly(o), '#a8743f');
      // parquet à lames en perspective (joints décalés d'une rangée à l'autre)
      const ys = [f, ...rows(o, 12)];
      for (let r = 0; r < ys.length - 1; r++) for (let i = -10; i < 24; i++) {
        const off = (r % 2) * .5, xa = L + o.BW * (i + off) / 12, xb = L + o.BW * (i + off + 1) / 12, y0 = ys[r], y1 = ys[r + 1];
        c.Q([[o.fx(xa, y0), y0], [o.fx(xb, y0), y0], [o.fx(xb, y1), y1], [o.fx(xa, y1), y1]], ['#a8743f', '#9a6935', '#b07c46'][(i * 7 + r * 3 + 30) % 3]);
      }
      for (const y of ys) c.L(0, y, W, y, '#7a5028', .35, .8);
      c.Q([[W / 2 - ww * .36, f], [W / 2 + ww * .36, f], [o.fx(W / 2 + ww * .36, H), H], [o.fx(W / 2 - ww * .36, H), H]], '#9a1c25');
      c.Q([[W / 2 - ww * .3, f], [W / 2 + ww * .3, f], [o.fx(W / 2 + ww * .3, H), H], [o.fx(W / 2 - ww * .3, H), H]], '#b3232e');
      [-.33, .33].forEach(k => c.L(W / 2 + ww * k, f, o.fx(W / 2 + ww * k, H), H, '#d4a84a', .5));
      glow(c, W / 2, f + 10, ww * .7, 5, '#fff3c4', light === 'day' ? .18 : .08);
      c.clipOff();
      // mobilier : fauteuil Louis XV (gauche), console + bouquet (droite)
      const ay = f + 12, as = o.depth(ay), a = { x: o.fx(L - 3, ay), s: as, w: 9 * as, h: 5 * as, y: ay - 5 * as };
      c.E(a.x + a.w / 2, ay + .3, a.w * .6, 1.1 * as, '#000', .2);   // ombre
      c.B(a.x, a.y, a.w, a.h, '#b3232e'); c.R(a.x, a.y, a.w, .7 * as, '#d64550');   // assise
      c.B(a.x, a.y - 7 * a.s, a.w, 7 * a.s, '#a8202a'); c.R(a.x, a.y - 7 * a.s, a.w, .6 * a.s, '#d4a84a'); c.R(a.x, a.y + a.h, 1 * a.s, 3 * a.s, '#c9a24a'); c.R(a.x + a.w - 1 * a.s, a.y + a.h, 1 * a.s, 3 * a.s, '#c9a24a');
      const k = floorBox(c, o, Rr - 9, f + 10, 11, 6, 5, '#9a5426');
      c.R(k.x, k.y + 1 * k.s, k.w, .5 * k.s, '#d4a84a');
      c.B(k.x + 4 * k.s, k.y - 4 * k.s, 3 * k.s, 4 * k.s, '#f4f6fb');
      [['#e74c3c', -1.5, -6], ['#ffffff', 0, -7.2], ['#3b62d6', 1.5, -6], ['#e74c3c', .3, -5]].forEach(([fc, dx, dy]) => c.E(k.x + (5.5 + dx) * k.s, k.y + dy * k.s, 1.3 * k.s, 1.3 * k.s, fc));
    },
  };

  // ---------- le personnage (homme / femme), tête = photo de profil carrée ----------
  function bodySVG(female, col, raised) {
    const c = canvas(), R = c.R;
    const skin = '#e9b48a', skinD = '#cf9670', dark = '#1f2742', darkD = '#161c32';
    if (!female) {
      R(4, 2, 16, 4, dark); R(6, 1, 12, 15, dark); R(6, 14, 12, 2, darkD);             // veste
      for (let y = 1; y < 8; y++) { const w = Math.max(2, 6 - Math.floor((y - 1) * .7)); R(12 - Math.ceil(w / 2), y, w, 1, '#f4f6fb'); }   // chemise
      R(11, 2, 2, 1, shade(col, -.2)); R(11, 3, 2, 7, col); R(11, 10, 2, 1, shade(col, -.25));          // cravate
      R(15, 5, 2, 1, '#f4f6fb'); R(11, 12, 1, 1, '#0d1222'); R(11, 14, 1, 1, '#0d1222');
      R(2, 4, 3, 11, dark); R(2, 15, 3, 2, skin);                                                     // bras gauche
      if (raised) { R(19, -6, 3, 10, dark); R(19, -9, 3, 3, skin); R(18, -8, 1, 2, skinD); }           // poing levé
      else { R(19, 4, 3, 11, dark); R(19, 15, 3, 2, skin); }
      R(7, 16, 10, 4, '#1a2036'); R(7, 20, 4, 6, '#1a2036'); R(13, 20, 4, 6, '#1a2036'); R(10, 20, 1, 6, '#121729'); R(16, 20, 1, 6, '#121729');   // pantalon
      R(6, 26, 5, 2, '#0b0b0f'); R(13, 26, 5, 2, '#0b0b0f');
    } else {
      const cc = col, cd = shade(col, -.25);
      R(5, 2, 14, 4, cc); R(7, 1, 10, 13, cc); R(7, 12, 10, 2, cd);                                     // tailleur
      for (let y = 1; y < 7; y++) { const w = Math.max(2, 5 - Math.floor((y - 1) * .8)); R(12 - Math.ceil(w / 2), y, w, 1, '#f4f6fb'); }
      R(10, 3, 1, 1, '#ffd23f'); R(11, 4, 2, 1, '#ffd23f'); R(13, 3, 1, 1, '#ffd23f');                   // collier
      R(11, 9, 1, 1, cd); R(11, 11, 1, 1, cd);
      R(3, 4, 3, 10, cc); R(3, 14, 3, 2, skin);
      if (raised) { R(18, -6, 3, 10, cc); R(18, -9, 3, 3, skin); R(17, -8, 1, 2, skinD); }
      else { R(18, 4, 3, 10, cc); R(18, 14, 3, 2, skin); }
      R(8, 14, 8, 6, dark); R(7, 18, 10, 3, dark); R(7, 20, 10, 1, darkD);                              // jupe
      R(9, 21, 2, 6, skin); R(13, 21, 2, 6, skin);                                                      // jambes
      R(8, 27, 4, 1, '#0b0b0f'); R(13, 27, 4, 1, '#0b0b0f'); R(8, 28, 1, 1, '#0b0b0f'); R(16, 28, 1, 1, '#0b0b0f');
    }
    return `<svg class="hq-body" viewBox="0 -10 24 40" shape-rendering="crispEdges" aria-hidden="true">${c.out.join('')}</svg>`;
  }

  /* ---------- rendu ---------- */
  // Habillage du thème (theme/skin.js → GAME_SKIN.hq) : un décor par étape, prioritaire sur celui du moteur.
  // Chaque fonction reçoit (c, o, kit) : c = pinceaux (c.R, c.Q, c.L, c.E, c.T, c.B, c.raw…), o = la pièce
  // (W, H, f = ligne du sol, L/Rr = bords du mur du fond, ceil, light, col, wall(), fx(), depth()…).
  const SKIN_HQ = (window.GAME_SKIN && window.GAME_SKIN.hq) || {};
  // GAME_SKIN.hq.body(female, col, raised, kit) : le personnage (renvoie un <svg class="hq-body" viewBox="0 -10 24 40">…).
  const SKIN_BODY = typeof SKIN_HQ.body === 'function' ? SKIN_HQ.body : null;
  const KIT = { canvas, mix, shade, shell, wallQuad, floorPoly, rows, floorLines, checker, floorBox, glow, sky, cloud, city, garden,
    frenchWindow, curtain, flagPole, plant, frame, poster, lampPendant, lightCone, laptop, monitor, mug, papers, chair,
    FLAG, FLAG2, HT, STAGES };

  function render(o) {
    const { screen, illu, candidate, female, popularity, headSrc, headEmoji } = o;
    const stage = (STAGES[o.stage] || (o.stage !== 'body' && SKIN_HQ[o.stage])) ? o.stage : 'elysee';
    if (!screen) return;
    let bg = screen.querySelector('.hq-scene');
    if (!bg) { bg = document.createElement('div'); bg.className = 'hq-scene'; bg.setAttribute('aria-hidden', 'true'); screen.insertBefore(bg, screen.firstChild); }
    screen.classList.add('hq-on');
    screen.dataset.hq = stage;

    // personnage : à la place de la carte du candidat quand une campagne est en cours
    let ch = illu && illu.querySelector('.hq-cand');
    const orb = illu && illu.querySelector('.hero-orb');
    if (illu) {
      if (candidate) {
        if (!ch) { ch = document.createElement('div'); ch.className = 'hq-cand'; illu.appendChild(ch); }
        const col = candidate.color || '#6aa8ff';
        const raised = (Number(popularity) || 0) >= 55;
        const key = [female, col, raised, headSrc, headEmoji].join('|');
        if (ch.dataset.key !== key) {
          ch.dataset.key = key;
          ch.innerHTML = `<div class="hq-fig"><div class="hq-head">${headSrc ? '<img alt="">' : '<span></span>'}</div>${body(female, col, raised)}</div><i class="hq-shadow"></i>`;
          ch.querySelector('.hq-head').style.setProperty('--c-color', col);
          if (headSrc) ch.querySelector('.hq-head img').src = headSrc;   // photo perso (data URL) : jamais injectée en HTML
          else ch.querySelector('.hq-head span').textContent = headEmoji || '🙂';
        }
        ch.hidden = false; if (orb) orb.hidden = true;
        // gros plan : le candidat est au premier plan, agrandi vers le bas jusqu'au-dessus des boutons
        // (transform : la mise en page de l'accueil ne bouge pas)
        const acts = screen.querySelector('.menu-actions');
        const top = ch.getBoundingClientRect().top, nat = ch.offsetHeight || 168;
        const room = acts ? acts.getBoundingClientRect().top - top + 4 : nat * 1.5;
        const sc = Math.max(1.15, Math.min(1.9, room / nat));
        ch.style.setProperty('--hq-s', sc.toFixed(3));
      } else { if (ch) ch.hidden = true; if (orb) orb.hidden = false; }
    }

    // décor à la taille de l'écran ; le sol passe sous les pieds du personnage (ou sous la carte)
    const sr = screen.getBoundingClientRect();
    if (!sr.width || !sr.height) return;
    const W = Math.ceil(sr.width / P), H = Math.ceil(sr.height / P);
    const anchor = (ch && !ch.hidden) ? ch : orb;
    const ar = anchor ? anchor.getBoundingClientRect() : null;
    // le personnage, au premier plan, est devant le mur du fond : le sol du fond passe à hauteur de ses hanches
    let f = !ar || !ar.height ? Math.round(H * .5)
      : (ch && !ch.hidden) ? Math.round((ar.bottom - sr.top - ar.height * .42) / P)
      : Math.round((ar.bottom - sr.top) / P) - 4;
    f = Math.max(60, Math.min(H - 20, f));
    // pas encore de campagne (accueil, inscription) : toujours en plein jour, jamais un décor sombre
    const light = candidate ? lightOf(hourNow()) : 'day';
    const col = (candidate && candidate.color) || '#4a6fd6';
    const key = [stage, W, H, f, light, col].join('|');
    if (bg.dataset.key === key) return;
    bg.dataset.key = key;
    const c = canvas();
    ((stage !== 'body' && SKIN_HQ[stage]) || STAGES[stage])(c, room({ W, H, f, light, col }), KIT);
    const tint = light === 'night' ? `<rect width="${W}" height="${H}" fill="#060a26" opacity=".34"/>` : light === 'dusk' ? `<rect width="${W}" height="${H}" fill="#4a2140" opacity=".14"/>` : '';
    // voiles légers (haut : derrière le titre ; bords : léger vignettage) — les petits textes du bas ont leur pastille
    const V = [.16, [[0, .5], [.16, .32], [.26, .1], [.34, 0], [.74, 0], [1, .26]]];
    bg.innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="100%" preserveAspectRatio="xMidYMin slice" shape-rendering="crispEdges">
      <defs><filter id="hqBlur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="2.4"/></filter>
      <radialGradient id="hqVig" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="${V[0]}"/></radialGradient>
      <linearGradient id="hqTop" x1="0" y1="0" x2="0" y2="1">${V[1].map(([k, op]) => `<stop offset="${k}" stop-color="#070a1c" stop-opacity="${op}"/>`).join('')}</linearGradient></defs>
      ${c.out.join('')}${tint}<rect width="${W}" height="${H}" fill="url(#hqVig)"/><rect width="${W}" height="${H}" fill="url(#hqTop)"/></svg>`;
  }

  // body : réutilisé par le mode histoire (le personnage qui marche sur la frise de campagne)
  function body(female, col, raised) { return SKIN_BODY ? SKIN_BODY(female, col, raised, KIT) : bodySVG(female, col, raised); }
  window.GameHQ = { render, body };
})();
