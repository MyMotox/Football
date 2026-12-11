/* ===========================================================
   BIG HEAD FOOTBALL — HABILLAGE
   Décors propres au football, à la place de ceux du moteur (voir THEME.md § « Habillage »).
   Styles associés : theme/skin.css.

   Accueil (étapes de la carrière, js/hq.js) :
     vide       → stade vide, en plein jour (pas encore de partie : ce qu'on vise)
     garage     → vestiaire du lycée (début de carrière, > T-225)
     permanence → vestiaire de la fac (> T-150)
     qg         → vestiaire des pros (> T-30)
     soiree     → tunnel du stade, soir du Championship
     elysee     → victoire : sur la pelouse, trophée et confettis
   Personnage : joueur en maillot (couleur de la star), épaulières, pantalon, crampons.
   Mini-jeux : Card Rip (boutique de cartes), Air Pressure (salle du matériel, arbitres,
   ballons), Pocket Escape (stade de nuit, plaqueurs et mascotte), Hot Take Desk (couleurs).
   =========================================================== */
(function () {
  'use strict';
  const TC = window.THEME_CONTENT || {};
  const TH = window.THEME || {};
  const HT = Object.assign({ poster: ['GO', 'BIG', 'HEAD', '!'], office: 'LOCKER ROOM', night: 'GAME NIGHT', results: 'SCORE', live: 'LIVE' }, TC.hq || {});
  const UT = (((TC.minigames || {}).urne || {}).texts) || {};
  const OT = (((TC.minigames || {}).oeufs || {}).texts) || {};
  const YEAR = String((TH.game && TH.game.eventYear) || '');
  const BRAND = String((TH.brand && TH.brand.name) || 'BIG HEAD FOOTBALL').toUpperCase();
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

  // Aléatoire déterministe (le décor ne change pas d'un rendu à l'autre)
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* ---------------------------------------------------------------
     ÉLÉMENTS DE DÉCOR (unités = pixels du décor, 1 = 4 px à l'écran)
     --------------------------------------------------------------- */
  // Rangée de casiers métalliques sur le mur du fond
  function lockers(c, k, x0, x1, y0, y1, col, n) {
    const w = (x1 - x0) / n, h = y1 - y0;
    for (let i = 0; i < n; i++) {
      const x = x0 + i * w, cc = i % 2 ? col : k.shade(col, -.07);
      c.B(x + .25, y0, w - .5, h, cc);
      for (let v = 0; v < 3; v++) c.R(x + w * .22, y0 + 1.6 + v * 1.1, w * .56, .4, k.shade(cc, -.38));            // aérations
      c.R(x + w * .25, y0 + h * .2, w * .5, 1, '#eef1f4', .85);                                                    // étiquette
      c.R(x + w - 1.5, y0 + h * .46, .5, 2.2, '#dfe3e8');                                                         // poignée
    }
  }
  // Casiers collés sur un mur latéral
  function lockersSide(c, o, k, side, u0, u1, v0, v1, col, n) {
    for (let i = 0; i < n; i++) {
      const a = u0 + (u1 - u0) * i / n, b = u0 + (u1 - u0) * (i + 1) / n;
      k.wallQuad(c, o, side, a, b, v0, v1, k.shade(col, -.45));
      k.wallQuad(c, o, side, a + .006, b - .006, v0 + .01, v1, i % 2 ? col : k.shade(col, -.08));
      [.08, .12, .16].forEach(dv => k.wallQuad(c, o, side, a + (b - a) * .25, b - (b - a) * .25, v0 + dv, v0 + dv + .012, k.shade(col, -.38)));
      k.wallQuad(c, o, side, b - (b - a) * .25, b - (b - a) * .17, v0 + (v1 - v0) * .45, v0 + (v1 - v0) * .55, '#dfe3e8');
    }
  }
  // Ballon de football (vue de côté)
  function football(c, x, y, s) {
    c.E(x, y + 1.6 * s, 3.4 * s, .7 * s, '#000', .22);
    c.E(x, y, 3.4 * s, 2 * s, '#5a2f17'); c.E(x - .4 * s, y - .4 * s, 2.8 * s, 1.4 * s, '#7b4223');
    c.R(x - 2.6 * s, y - .5 * s, .5 * s, 1 * s, '#f4f1ea'); c.R(x + 2.1 * s, y - .5 * s, .5 * s, 1 * s, '#f4f1ea');
    c.R(x - 1 * s, y - 1.4 * s, 2 * s, .35 * s, '#f4f1ea');
    for (let i = -1; i <= 1; i++) c.R(x + i * .6 * s - .1 * s, y - 1.75 * s, .25 * s, .8 * s, '#f4f1ea');
  }
  // Casque (de profil, visière à droite)
  function helmet(c, k, x, y, s, col) {
    c.E(x, y, 3 * s, 2.6 * s, k.shade(col, -.5)); c.E(x, y - .1 * s, 2.7 * s, 2.3 * s, col);
    c.R(x - 2.2 * s, y - 2 * s, 4 * s, .4 * s, k.shade(col, .3));                         // reflet
    c.R(x - .3 * s, y - 2.3 * s, .6 * s, 4.2 * s, '#f4f6fb', .9);                        // bande
    c.E(x - .6 * s, y + .3 * s, .7 * s, .7 * s, k.shade(col, -.55));                      // trou d'oreille
    c.R(x + 1.6 * s, y - .2 * s, 2 * s, .35 * s, '#c9ced6'); c.R(x + 1.6 * s, y + .9 * s, 2 * s, .35 * s, '#c9ced6');
    c.R(x + 3.3 * s, y - .4 * s, .4 * s, 1.9 * s, '#c9ced6');                             // grille
  }
  // Maillot sur un cintre (x = centre, y = haut du cintre)
  function jersey(c, k, x, y, s, col, num) {
    c.R(x - .2 * s, y, .4 * s, 1 * s, '#9aa0ab'); c.R(x - 2.6 * s, y + 1 * s, 5.2 * s, .35 * s, '#9aa0ab');
    c.B(x - 3.2 * s, y + 1.2 * s, 6.4 * s, 2 * s, col);                                   // épaules + manches
    c.B(x - 2.2 * s, y + 1.4 * s, 4.4 * s, 6 * s, col);                                   // corps
    c.R(x - 3.2 * s, y + 2.5 * s, 1.1 * s, .5 * s, '#f4f6fb'); c.R(x + 2.1 * s, y + 2.5 * s, 1.1 * s, .5 * s, '#f4f6fb');
    c.R(x - .8 * s, y + 1.2 * s, 1.6 * s, .5 * s, k.shade(col, -.45));                    // col
    if (num != null && s >= .7) c.T(x, y + 6 * s, String(num), 2.8 * s, '#ffffff');
  }
  // Fanion triangulaire
  function pennant(c, x, y, w, col, txt) {
    c.R(x - .3, y - .5, .6, w * .45 + 1, '#6b4a2b');
    c.Q([[x, y], [x + w, y + w * .22], [x, y + w * .45]], col);
    c.Q([[x, y], [x + w, y + w * .22], [x + w * .5, y + w * .11]], '#ffffff', .18);
    if (txt) c.T(x + w * .38, y + w * .27, txt, Math.min(2.4, w * .2), '#ffffff');
  }
  // Tableau noir avec un schéma de jeu (X et O, flèches)
  function chalkboard(c, x, y, w, h) {
    c.B(x - 1, y - 1, w + 2, h + 2, '#7a5226');
    c.R(x, y, w, h, '#24453a'); c.R(x, y, w, h * .15, '#2b5246');
    const ch = '#e8efe9';
    const os = [[.2, .62], [.35, .66], [.5, .68], [.65, .66], [.8, .62]];
    os.forEach(([u, v]) => { c.E(x + w * u, y + h * v, 1.1, 1.1, ch); c.E(x + w * u, y + h * v, .6, .6, '#24453a'); });
    const xs = [[.25, .32], [.42, .28], [.58, .3], [.75, .34], [.5, .14]];
    xs.forEach(([u, v]) => { const px = x + w * u, py = y + h * v; c.L(px - .9, py - .9, px + .9, py + .9, ch, .45); c.L(px + .9, py - .9, px - .9, py + .9, ch, .45); });
    c.L(x + w * .2, y + h * .55, x + w * .14, y + h * .2, ch, .35); c.L(x + w * .14, y + h * .2, x + w * .1, y + h * .26, ch, .35);
    c.L(x + w * .8, y + h * .55, x + w * .9, y + h * .3, ch, .35); c.L(x + w * .9, y + h * .3, x + w * .86, y + h * .22, ch, .35);
    c.R(x + w * .1, y + h + .2, w * .2, .5, '#f4f4f0');                                   // craie
  }
  // Banc de vestiaire (x = bord gauche au fond, y = sol)
  function bench(c, o, k, x, y, w, col) {
    const b = k.floorBox(c, o, x, y - 3 * o.depth(y), w, 1.2, 4, col);
    const legH = 3 * b.s;
    c.R(b.x + 1 * b.s, b.y + b.h, .6 * b.s, legH, '#3a3f48'); c.R(b.x + b.w - 1.6 * b.s, b.y + b.h, .6 * b.s, legH, '#3a3f48');
    c.E(b.x + b.w / 2, b.y + b.h + legH + .3, b.w * .55, .9 * b.s, '#000', .2);
    return b;
  }
  // Sac de sport
  function duffel(c, k, x, y, s, col) {
    c.E(x, y + .2 * s, 4 * s, .8 * s, '#000', .22);
    c.B(x - 3.5 * s, y - 3 * s, 7 * s, 3 * s, col); c.R(x - 3.5 * s, y - 1.8 * s, 7 * s, .5 * s, k.shade(col, -.35));
    c.R(x - 1.5 * s, y - 4 * s, .5 * s, 1.2 * s, '#2a2d35'); c.R(x + 1 * s, y - 4 * s, .5 * s, 1.2 * s, '#2a2d35'); c.R(x - 1.5 * s, y - 4.2 * s, 3 * s, .4 * s, '#2a2d35');
  }
  // Lumière néon au plafond
  function tube(c, k, x, y, w, light) {
    c.B(x - w / 2, y, w, 1.2, '#eef6ff', '#5b6170');
    k.lightCone(c, x, y + 1.2, w / 2, w * 1.6, y + 60, light === 'day' ? .05 : .09, '#eef6ff');
  }
  // Trophée du Championship (ballon argenté sur un pied)
  function trophy(c, x, y, s) {
    c.E(x, y + .3 * s, 4 * s, .9 * s, '#000', .25);
    c.B(x - 3 * s, y - 2.4 * s, 6 * s, 2.4 * s, '#2a2d35');                                 // socle
    c.R(x - 2.4 * s, y - 1.6 * s, 4.8 * s, .5 * s, '#d4a84a');
    c.Q([[x - 1.6 * s, y - 2.4 * s], [x + 1.6 * s, y - 2.4 * s], [x + .5 * s, y - 9 * s], [x - .5 * s, y - 9 * s]], '#c9ced6');
    c.R(x - .2 * s, y - 9 * s, .4 * s, 6.6 * s, '#f1f4f8', .7);
    c.E(x + .3 * s, y - 11.2 * s, 2.6 * s, 1.6 * s, '#dfe4ea');                             // ballon
    c.E(x - .2 * s, y - 11.6 * s, 1.6 * s, .8 * s, '#ffffff', .8);
    c.R(x - .4 * s, y - 12.3 * s, 1.6 * s, .3 * s, '#9aa3ad');
  }
  // Confettis
  function confetti(c, W, H, top, bot, cols, n, seed) {
    const r = rng(seed);
    for (let i = 0; i < n; i++) { const x = r() * W, y = top + r() * (bot - top); c.R(x, y, .6 + r() * .6, .4 + r() * .9, cols[i % cols.length], .9); }
  }

  /* Le stade (vide le jour, plein le soir du sacre) : ciel, tribunes, projecteurs, écran géant, pelouse. */
  function stadium(c, o, k, opt) {
    const { W, H, f, L, Rr, ceil, light, col } = o;
    const r = rng(7);
    const top = ceil + 20;                                   // haut des tribunes
    k.sky(c, 0, 0, W, top + 6, light);
    // tribune haute + tribune basse, en couronne
    c.R(0, top, W, f - top + 30, '#262c3c');
    const crowdCols = opt.full ? ['#f4f6fb', col, k.shade(col, .3), '#ffd23f', '#e74c3c', '#3b82f6', '#2a2d35'] : null;
    for (let y = top + 1, row = 0; y < f + 30; y += 2, row++) {
      c.R(0, y, W, .5, row % 2 ? '#323a4f' : '#2d3446');
      const seat = (row < 7) ? '#3d4a66' : k.shade(col, -.35);
      for (let x = (row % 2) * 1.2; x < W; x += 2.4) {
        if (crowdCols && r() < .82) { c.R(x, y + .5, 1.2, 1.2, crowdCols[(r() * crowdCols.length) | 0]); c.R(x + .2, y - .1, .8, .6, ['#e9b48a', '#c98e62', '#8d5a3b', '#f1c7a0'][(r() * 4) | 0]); }
        else c.R(x, y + .7, 1.6, .9, seat, .9);
      }
      if (row === 6) { c.R(0, y + 1.5, W, 1.6, col); c.R(0, y + 1.5, W, .4, k.shade(col, .35)); }   // bandeau de la tribune
    }
    // projecteurs (deux pylônes)
    [L - 6, Rr + 6].forEach((x) => {
      c.R(x - .4, 2, .8, top - 2, '#3a3f4a');
      c.B(x - 5, 1.5, 10, 4.5, '#2a2d35');
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) c.R(x - 4.2 + i * 2.2, 2.2 + j * 1.9, 1.6, 1.4, light === 'day' ? '#e7edf5' : '#fff7d6');
      if (light !== 'day') k.glow(c, x, 4, 14, 8, '#fff7d6', .55);
    });
    // écran géant
    const sw = Math.min(30, o.BW * .5), sx = W / 2 - sw / 2, sy = 2.5, sh = Math.max(9, top - 6);
    c.B(sx - 1, sy - 1, sw + 2, sh + 2, '#15181f');
    c.R(sx, sy, sw, sh, opt.full ? k.shade(col, -.25) : '#1d3a6b');
    c.R(sx, sy, sw, sh * .3, '#ffffff', .08);
    c.T(W / 2, sy + sh * .52, opt.screen || BRAND.split(' ').slice(0, 2).join(' '), Math.min(3.4, sw / 9), '#ffffff');
    if (opt.screen2) c.T(W / 2, sy + sh * .86, opt.screen2, Math.min(2.2, sw / 14), '#ffd23f');
    c.R(W / 2 - .5, sy + sh + 1, 1, top - sy - sh - 1, '#2a2d35');
    // pelouse : bandes de tonte, lignes des yards
    c.clipOn(FP(o));
    c.Q(FP(o), '#3f8f3e');
    const ys = [f, ...k.rows(o, 10)];
    for (let i = 0; i < ys.length - 1; i++) if (i % 2) c.Q([[0, ys[i]], [W, ys[i]], [W, ys[i + 1]], [0, ys[i + 1]]], '#47a046');
    ys.forEach((y, i) => { if (i % 2 === 0) c.L(0, y, W, y, '#f4f6fb', .5, .9); });
    [.25, .75].forEach(u => { const xb = L + o.BW * u; c.L(xb, f, o.fx(xb, H + 40), H + 40, '#f4f6fb', .4, .55); });   // marques du centre
    c.R(0, f - .6, W, .8, '#f4f6fb', .9);
    if (light !== 'day') k.glow(c, W / 2, f + 14, W * .6, 10, '#fff7d6', .12);
    c.clipOff();
  }

  /* ---------------------------------------------------------------
     ACCUEIL : DÉCORS
     --------------------------------------------------------------- */
  // Sol de l'accueil sur TOUTE la largeur (pelouse, lino, moquette) : plus de coins de mur en bas.
  const FP = (o) => [[0, o.f], [o.W, o.f], [o.W, o.H], [0, o.H]];
  const hq = {
    // Pas encore de partie : le stade du Championship, vide, en plein jour.
    vide(c, o, k) {
      stadium(c, o, k, { full: false, screen: 'BIG HEAD', screen2: 'FOOTBALL' });
      football(c, o.W / 2 + 14, o.f + 18, 1.2);
    },

    // 1. Vestiaire du lycée : parpaings peints, casiers cabossés, tableau noir.
    garage(c, o, k) {
      const { W, H, f, L, Rr, ceil, light, col } = o;
      k.shell(c, o, { back: '#c7cfd7', side: '#bcc5ce', ceilCol: '#a7b0ba' });
      for (let y = ceil + 2; y < f; y += 3) { c.R(L, y, o.BW, .3, '#b0b9c3'); for (let x = L + ((y / 3) % 2 ? 3 : 0); x < Rr; x += 6) c.R(x, y, .3, 3, '#b0b9c3'); }
      c.R(L, ceil + 9, o.BW, 2, col); c.R(L, ceil + 11, o.BW, .5, k.shade(col, -.35));      // frise aux couleurs de l'école
      [-1, 1].forEach(sd => k.wallQuad(c, o, sd, 0, 1, .1, .13, k.shade(col, -.12)));
      [-1, 1].forEach(sd => lockersSide(c, o, k, sd, .06, .96, .26, 1, k.shade(col, -.18), 6));
      // tableau noir et fanions
      const bw = Math.min(40, o.BW * .62), bx = W / 2 - bw / 2, by = ceil + 15, bh = Math.max(12, Math.min(20, (f - by) * .4));
      chalkboard(c, bx, by, bw, bh);
      pennant(c, L + 2, ceil + 15, Math.min(11, (bx - L) - 3), col, HT.poster[0]);
      pennant(c, Rr - Math.min(11, (bx - L) - 3) - 2, ceil + 15, Math.min(11, (bx - L) - 3), k.shade(col, -.25), HT.poster[1]);
      // casiers bas sur le mur du fond, de part et d'autre
      lockers(c, k, L + 1, bx - 1, f - 22, f, k.shade(col, -.18), 2);
      lockers(c, k, bx + bw + 1, Rr - 1, f - 22, f, k.shade(col, -.18), 2);
      tube(c, k, W / 2, ceil + 2, 16, light);
      // sol en lino moucheté
      c.clipOn(FP(o));
      c.Q(FP(o), '#9aa3ad');
      k.checker(c, o, '#9aa3ad', '#8f98a3', 10);
      const r = rng(3); for (let i = 0; i < 160; i++) { const y = f + r() * (H - f), x = r() * W; c.R(x, y, .4, .4, r() < .5 ? '#7e8792' : '#b5bdc6', .8); }
      c.clipOff();
      // banc, sac, casque, ballon
      const b = bench(c, o, k, L + 2, f + 16, 22, '#b07c46');
      helmet(c, k, b.x + 5 * b.s, b.y - 2.4 * b.s, b.s, col);
      duffel(c, k, o.fx(Rr - 10, f + 22), f + 22, o.depth(f + 22), '#2f3542');
      football(c, o.fx(Rr - 3, f + 12), f + 12, o.depth(f + 12) * .9);
    },

    // 2. Vestiaire de la fac : casiers ouverts en bois, maillots numérotés, moquette au logo.
    permanence(c, o, k) {
      const { W, H, f, L, Rr, ceil, light, col } = o;
      k.shell(c, o, { back: '#ece4d3', side: '#e3d8c2', ceilCol: '#f2ece0', sideShade: -.1 });
      c.R(L, ceil, o.BW, 4, col); c.R(L, ceil + 4, o.BW, .6, k.shade(col, .4));
      c.Q([[0, o.lCeil], [L, ceil], [L, ceil + 4], [0, o.lCeil + 6]], k.shade(col, -.15));
      c.Q([[W, o.lCeil], [Rr, ceil], [Rr, ceil + 4], [W, o.lCeil + 6]], k.shade(col, -.2));
      c.T(W / 2, ceil + 3.2, HT.office, 2.6, '#ffffff');
      // casiers ouverts en bois sur le mur du fond (maillots + casques)
      const n = Math.max(4, Math.min(6, Math.round(o.BW / 12))), sw = o.BW / n, top = ceil + 12;
      for (let i = 0; i < n; i++) {
        const x = L + i * sw;
        c.B(x + .4, top, sw - .8, f - top, '#8a5a32');
        c.R(x + 1.2, top + 1, sw - 2.4, f - top - 2, '#4b2f1a');                              // fond du casier
        c.R(x + 1.2, top + 6, sw - 2.4, .7, '#a06c3e');                                        // étagère
        helmet(c, k, x + sw / 2 - .4, top + 3.6, .7, col);
        jersey(c, k, x + sw / 2, top + 8, 1.05, i % 2 ? col : k.shade(col, -.15), [1, 7, 12, 22, 33, 88][i]);
        c.R(x + 1.6, f - 6, sw - 3.2, 1.1, '#f4efe4');                                         // plaque du nom
      }
      // murs latéraux : casiers en bois
      [-1, 1].forEach(sd => {
        for (let i = 0; i < 4; i++) {
          const a = .06 + i * .22, b = a + .2;
          k.wallQuad(c, o, sd, a, b, .2, 1, '#7d5130'); k.wallQuad(c, o, sd, a + .02, b - .02, .23, .98, '#4b2f1a');
          k.wallQuad(c, o, sd, a + .06, b - .06, .42, .78, i % 2 ? col : k.shade(col, -.15));
        }
      });
      for (let i = 0; i < 3; i++) k.lampPendant(c, L + o.BW * (i + .5) / 3, ceil, 4, light);
      // moquette aux couleurs de l'équipe + logo au centre
      c.clipOn(FP(o));
      c.Q(FP(o), k.shade(col, -.5));
      k.floorLines(c, o, k.shade(col, -.58), 10, .3, .6);
      const ly = f + (H - f) * .32, ld = o.depth(ly);
      c.E(W / 2, ly, 14 * ld, 4.5 * ld, '#f4efe4'); c.E(W / 2, ly, 12.6 * ld, 3.8 * ld, col);
      c.E(W / 2, ly, 5 * ld, 2 * ld, '#5a2f17'); c.R(W / 2 - 2 * ld, ly - .25 * ld, 4 * ld, .5 * ld, '#f4efe4');
      c.clipOff();
      const b = bench(c, o, k, Rr - 24, f + 18, 24, '#a06c3e');
      duffel(c, k, b.x + b.w * .55, b.y, b.s * .9, col);
      football(c, o.fx(L + 4, f + 14), f + 14, o.depth(f + 14));
    },

    // 3. Vestiaire des pros : bois sombre, écran géant, rubans lumineux, logo au sol.
    qg(c, o, k) {
      const { W, H, f, L, Rr, ceil, light, col } = o;
      k.shell(c, o, { back: '#1f2533', side: '#252c3c', ceilCol: '#151a24' });
      c.R(L, ceil + 1, o.BW, .7, col); k.glow(c, W / 2, ceil + 1.5, o.BW * .5, 2, col, .5);      // ruban LED
      c.L(0, o.lCeil + 1, L, ceil + 1, col, .7); c.L(W, o.lCeil + 1, Rr, ceil + 1, col, .7);
      // écran géant au centre (schéma de jeu)
      const sw = Math.min(34, o.BW * .5), sx = W / 2 - sw / 2, sy = ceil + 8, sh = sw * .5;
      c.B(sx - 1, sy - 1, sw + 2, sh + 2, '#0c0f16');
      c.R(sx, sy, sw, sh, '#2f7d3b'); for (let i = 1; i < 6; i++) c.R(sx + sw * i / 6, sy, .3, sh, '#ffffff', .5);
      [[.3, .4], [.45, .4], [.6, .4]].forEach(([u, v]) => c.E(sx + sw * u, sy + sh * v, .9, .9, '#ffffff'));
      [[.35, .7], [.55, .72], [.7, .65]].forEach(([u, v]) => { const px = sx + sw * u, py = sy + sh * v; c.L(px - .8, py - .8, px + .8, py + .8, '#ffd23f', .4); c.L(px + .8, py - .8, px - .8, py + .8, '#ffd23f', .4); });
      c.L(sx + sw * .45, sy + sh * .4, sx + sw * .8, sy + sh * .15, '#ffd23f', .35);
      c.R(sx + 1, sy + 1, 6, 1.8, '#e5484d'); c.T(sx + 4, sy + 2.5, HT.live, 1.4, '#ffffff');
      // casiers des pros (bois sombre, nom rétroéclairé)
      const n = 2, gw = (sx - L - 2) / n;
      [[L + 1, 1], [sx + sw + 1, 1]].forEach(([x0]) => {
        for (let i = 0; i < n; i++) {
          const x = x0 + i * gw;
          c.B(x + .3, ceil + 8, gw - .6, f - ceil - 8, '#3a2a20');
          c.R(x + 1, ceil + 9, gw - 2, 1.2, '#f4f6fb', .85); k.glow(c, x + gw / 2, ceil + 9.6, gw * .5, 1.5, '#ffffff', .3);
          c.R(x + 1, ceil + 11, gw - 2, f - ceil - 13, '#191d27');
          helmet(c, k, x + gw / 2 - .3, ceil + 14, .75, col);
          jersey(c, k, x + gw / 2, ceil + 17, 1, col, [15, 87, 9, 17][i + (x0 > W / 2 ? 2 : 0)]);
        }
      });
      // murs latéraux : panneaux bois + bande lumineuse
      [-1, 1].forEach(sd => {
        k.wallQuad(c, o, sd, 0, 1, .12, 1, '#2e2219');
        for (let i = 0; i < 4; i++) { const a = .05 + i * .23; k.wallQuad(c, o, sd, a, a + .2, .16, .96, '#3a2a20'); k.wallQuad(c, o, sd, a + .03, a + .17, .55, .85, k.shade(col, -.1)); }
        k.wallQuad(c, o, sd, 0, 1, .1, .12, col);
      });
      // moquette sombre + grand logo
      c.clipOn(FP(o));
      c.Q(FP(o), '#141924');
      k.floorLines(c, o, '#1b2130', 10, .3);
      const ly = f + (H - f) * .3, ld = o.depth(ly);
      c.E(W / 2, ly, 16 * ld, 5 * ld, col, .9); c.E(W / 2, ly, 14 * ld, 4.2 * ld, '#141924');
      c.T(W / 2, ly + 1.1 * ld, HT.poster[1] + ' ' + HT.poster[2], 2.6 * ld, col);
      k.glow(c, W / 2, f + 6, o.BW * .5, 4, col, light === 'day' ? .12 : .2);
      c.clipOff();
      // fauteuil en cuir + sac aux couleurs
      k.chair(c, o.fx(L - 2, f + 18), f + 18, '#5b3a26', o.depth(f + 18) * 1.4);
      duffel(c, k, o.fx(Rr - 8, f + 20), f + 20, o.depth(f + 20), col);
    },

    // 4. Le tunnel, soir du Championship : béton, fumée, la pelouse illuminée au bout.
    soiree(c, o, k) {
      const { W, H, f, L, Rr, ceil, col } = o;
      k.shell(c, o, { back: '#3b4049', side: '#434953', ceilCol: '#2a2e35' });
      // ouverture sur le stade (vue en petit)
      const ow = Math.min(46, o.BW * .7), ox = W / 2 - ow / 2, oy = ceil + 14, oh = f - oy;
      c.R(ox - 2, oy - 2, ow + 4, oh + 2, '#23262c');
      c.clipOn([[ox, oy], [ox + ow, oy], [ox + ow, f], [ox, f]]);
      k.sky(c, ox, oy, ow, oh * .4, 'night');
      const r = rng(11);
      for (let y = oy + oh * .3; y < f - oh * .25; y += 1.5) for (let x = ox; x < ox + ow; x += 1.2) c.R(x, y, .9, .9, ['#f4f6fb', col, '#ffd23f', '#e74c3c', '#2a2d35'][(r() * 5) | 0], .9);
      c.R(ox, f - oh * .25, ow, oh * .25, '#47a046'); c.R(ox, f - oh * .25, ow, .5, '#f4f6fb');
      for (let i = 1; i < 5; i++) c.R(ox + ow * i / 5, f - oh * .25, .3, oh * .25, '#f4f6fb', .6);
      k.glow(c, W / 2, oy + oh * .45, ow * .6, oh * .45, '#fff7d6', .4);
      c.clipOff();
      c.R(ox - 2, oy - 6, ow + 4, 4, col); c.R(ox - 2, oy - 2.4, ow + 4, .4, k.shade(col, .4));
      c.T(W / 2, oy - 3, HT.night, 2.6, '#ffffff');
      // murs du tunnel : béton + bannières aux couleurs + cages lumineuses
      for (let y = ceil + 4; y < f; y += 6) c.R(L, y, ox - L - 2, .3, '#353a42'), c.R(ox + ow + 2, y, Rr - ox - ow - 2, .3, '#353a42');
      [-1, 1].forEach(sd => {
        [.2, .62].forEach(u => { k.wallQuad(c, o, sd, u, u + .18, .12, .7, col); k.wallQuad(c, o, sd, u + .02, u + .16, .14, .2, k.shade(col, .35)); });
        [.08, .5, .9].forEach(u => { const p = o.wall(sd, u, .06); c.B(p[0] - 1.2, p[1], 2.4, 1.6, '#fff1c4', '#5b5f68'); k.glow(c, p[0], p[1] + 2, 5, 4, '#fff1c4', .3); });
      });
      // sol : tapis de course aux couleurs vers la pelouse, fumée
      c.clipOn(FP(o));
      c.Q(FP(o), '#2e3239');
      c.Q([[ox + 4, f], [ox + ow - 4, f], [o.fx(ox + ow - 4, H), H], [o.fx(ox + 4, H), H]], k.shade(col, -.3));
      c.Q([[ox + 6, f], [ox + ow - 6, f], [o.fx(ox + ow - 6, H), H], [o.fx(ox + 6, H), H]], col, .85);
      [.3, .7].forEach(kk => c.L(ox + ow * kk, f, o.fx(ox + ow * kk, H), H, '#ffffff', .4, .5));
      k.lightCone(c, W / 2, f, ow * .45, ow * .9, H, .12, '#fff7d6');
      c.clipOff();
      k.glow(c, W / 2 - 18, f + 6, 16, 4, '#d8dde6', .3); k.glow(c, W / 2 + 20, f + 9, 18, 5, '#d8dde6', .3);   // fumée
    },

    // 5. Champion ! Sur la pelouse : stade plein, confettis, trophée.
    elysee(c, o, k) {
      const { W, H, f, Rr, col } = o;
      stadium(c, o, k, { full: true, screen: 'CHAMPIONS', screen2: YEAR });
      confetti(c, W, H, 0, H, ['#ffd23f', '#f4f6fb', col, k.shade(col, .4), '#e5484d'], Math.round(W * H / 22), 5);
      const ty = f + 20; trophy(c, o.fx(Rr - 8, ty), ty, o.depth(ty) * 1.1);
    },

    // Personnage : joueur en tenue (épaulières, maillot à la couleur de la star, pantalon, crampons)
    body(female, col, raised, k) {
      const c = k.canvas(), R = c.R;
      const skin = '#c98e62', skinD = '#a8714a', pant = '#eceef2', pantD = '#c9ced6', dk = k.shade(col, -.35), lt = '#f4f6fb';
      const n = female ? 1 : 0;   // un peu plus fine
      R(2 + n, 1, 20 - 2 * n, 5, dk); R(3 + n, 1, 18 - 2 * n, 4, col);                         // épaulières
      R(5 + n, 4, 14 - 2 * n, 12, col); R(5 + n, 14, 14 - 2 * n, 2, dk);                        // maillot
      R(10, 1, 4, 1, k.shade(col, -.5));                                                         // col
      R(2 + n, 3, 3, 1, lt); R(19 - n, 3, 3, 1, lt);                                              // bandes des manches
      // numéro (pixel)
      R(9, 6, 1, 6, lt); R(8, 7, 1, 1, lt);                                                       // 1
      R(12, 6, 3, 1, lt); R(14, 7, 1, 2, lt); R(12, 9, 3, 1, lt); R(12, 10, 1, 2, lt); R(12, 11, 3, 1, lt);   // 2
      R(2 + n, 6, 3, 8, col); R(2 + n, 14, 3, 2, skin);                                           // bras gauche
      if (raised) { R(19 - n, -5, 3, 10, col); R(19 - n, -8, 3, 3, skin); R(18 - n, -7, 1, 2, skinD); }
      else { R(19 - n, 6, 3, 8, col); R(19 - n, 14, 3, 2, skin); }
      R(6 + n, 16, 12 - 2 * n, 5, pant); R(11, 16, 2, 5, pantD);                                  // pantalon
      R(6 + n, 16, 1, 5, col); R(17 - n, 16, 1, 5, col);                                          // liseré
      R(7, 21, 4, 2, pant); R(13, 21, 4, 2, pant);                                                // genoux
      R(7, 23, 4, 3, col); R(13, 23, 4, 3, col); R(7, 24, 4, .6, lt); R(13, 24, 4, .6, lt);      // chaussettes
      R(6, 26, 5, 2, '#0b0b0f'); R(13, 26, 5, 2, '#0b0b0f'); R(6, 28, 1, .6, '#c9ced6'); R(9, 28, 1, .6, '#c9ced6'); R(13, 28, 1, .6, '#c9ced6'); R(16, 28, 1, .6, '#c9ced6');   // crampons
      return `<svg class="hq-body" viewBox="0 -10 24 40" shape-rendering="crispEdges" aria-hidden="true">${c.out.join('')}</svg>`;
    },
  };

  /* ---------------------------------------------------------------
     FRISE : la campagne devient une route américaine vers le stade
     --------------------------------------------------------------- */
  // Pixels logiques (1 = 3 px écran). (x, y) = pointe avant au sol ; k = outils du moteur (js/tlscenery.js).
  const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];
  function ellipse(k, cx, cy, rx, ry, col) {
    for (let dy = -Math.floor(ry); dy <= Math.floor(ry); dy++) {
      const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry))));
      k.px(cx - w, cy + dy, w * 2 + 1, 1, col);
    }
  }
  // Terrain de football en perspective isométrique : u = longueur, v = largeur.
  function gridiron(k, cx, cy, U, V, ez) {
    const dot = (u, v, col) => k.px(Math.round(cx + u - v), Math.round(cy + (u + v) / 2), 1, 1, col);
    for (let u = -U; u <= U; u += 0.25) for (let v = -V; v <= V; v += 0.25)
      dot(u, v, Math.abs(u) > U - ez ? (u < 0 ? '#b22234' : '#3c3b6e') : '#56b84b');
    const g = U - ez, lines = g >= 12 ? [-g, -g / 2, 0, g / 2, g] : [-g, 0, g];
    lines.forEach((u0) => { for (let v = -V; v <= V; v += 0.25) dot(u0, v, '#f4f6f8'); });
    for (let u = -U; u <= U; u += 0.25) { dot(u, -V, '#f4f6f8'); dot(u, V, '#f4f6f8'); }
  }
  function goalpost(k, x, y, hgt) {
    k.px(x, y - 3, 1, 3, '#e8b923'); k.px(x - 2, y - 3, 5, 1, '#ffd23f');
    k.px(x - 2, y - 3 - hgt, 1, hgt, '#ffd23f'); k.px(x + 2, y - 3 - hgt, 1, hgt, '#ffd23f');
  }
  function lightPole(k, x, y, hgt) {
    k.px(x, y - hgt, 1, hgt, '#59606c'); k.px(x - 2, y - hgt - 3, 5, 3, '#2b303a');
    k.px(x - 1, y - hgt - 2, 3, 1, '#fff6c2'); k.px(x - 2, y - hgt - 3, 5, 1, '#fffbe0');
  }
  function hipRoof(k, x, y, hw, col, dk) {
    k.diamond(x, y, hw + 1, dk); k.diamond(x - 1, y - 1, hw - 1, col); k.diamond(x - 1, y - 2, Math.max(1, hw - 3), col);
    k.px(x - 1, y - 3, 2, 1, dk);
  }
  const SIDING = [['#eef0f2', '#c3c8d0'], ['#bcd3ea', '#90aac6'], ['#f1e2a6', '#cbb978'], ['#cfe0c6', '#a5bb9b'], ['#e9d6c4', '#c2a98f']];
  const ROOFS = [['#5d6470', '#41464f'], ['#6b4b3a', '#4b3327'], ['#3f4b5e', '#2c3443']];

  // Campagne américaine : maisons à bardage, granges, silos, château d'eau, pick-up, poteaux de but.
  function village(k, x, y, r) {
    const t = r();
    if (t < 0.36 || (t >= 0.82 && t < 0.9)) {          // maison à bardage + porche blanc
      const [L, R] = pick(r, SIDING), [rf, rd] = pick(r, ROOFS), wallH = 5;
      k.shadow(x + 2, y + 1, 7);
      k.isoBox(x, y, 6, wallH, L, R);
      k.isoBand(x, y, 6, 1, '#ffffff', '#dfe3e8');
      k.px(x - 3, y - 3, 1, 2, '#5a3a24'); k.px(x - 5, y - 3, 1, 1, r() < 0.3 ? k.C.winLit : k.C.win); k.px(x + 3, y - 2, 1, 1, r() < 0.3 ? k.C.winLit : k.C.win);
      hipRoof(k, x, y - wallH, 6, rf, rd);
    } else if (t < 0.52) {                             // grange rouge à toit gris, porte blanche en X
      const wallH = 6;
      k.shadow(x + 2, y + 1, 7);
      k.isoBox(x, y, 6, wallH, '#b8322b', '#8e241f');
      k.isoBand(x, y, 6, wallH - 1, '#f4f1ea', '#d8d3c8');
      k.px(x - 4, y - 4, 3, 3, '#f4f1ea'); k.px(x - 3, y - 3, 1, 1, '#b8322b');
      hipRoof(k, x, y - wallH, 6, '#6e737c', '#4a4e56');
    } else if (t < 0.57) {                             // silo
      k.shadow(x + 1, y + 1, 4);
      for (let dx = -3; dx <= 3; dx++) k.px(x + dx, y - 13 + Math.round(Math.abs(dx) / 2), 1, 13, dx < 0 ? '#d9dde2' : dx === 0 ? '#c4c9d0' : '#9ea5ae');
      for (let b = 3; b < 13; b += 4) k.px(x - 3, y - b, 7, 1, '#868d97');
      k.stamp(x, y - 13, 3, '#b9c0c8'); k.px(x - 2, y - 15, 2, 1, '#e6e9ed');
    } else if (t < 0.66) {                             // château d'eau
      k.shadow(x + 1, y + 1, 4);
      k.px(x - 3, y - 8, 1, 8, '#6d7480'); k.px(x + 3, y - 8, 1, 8, '#6d7480'); k.px(x, y - 8, 1, 9, '#59606c');
      k.px(x - 3, y - 5, 7, 1, '#6d7480');
      k.stamp(x, y - 11, 4, '#9cc3e6'); k.px(x - 4, y - 11, 9, 1, '#b22234'); k.px(x - 2, y - 13, 2, 1, '#d4e6f6');
      k.px(x - 1, y - 16, 3, 1, '#6d7480'); k.px(x, y - 17, 1, 1, '#59606c');
    } else if (t < 0.82) {                             // pick-up
      const [L, R] = pick(r, [['#c0392b', '#8e2a1f'], ['#2f62d8', '#1d3f99'], ['#e9ecef', '#b7bec7'], ['#3a3f47', '#262a30']]);
      k.shadow(x + 1, y + 1, 5);
      k.isoBox(x, y, 5, 2, L, R);
      k.isoBox(x - 2, y - 1, 2, 3, L, R); k.px(x - 3, y - 4, 2, 1, '#9fd0f0');
      k.px(x - 4, y, 1, 1, '#1b1d22'); k.px(x + 3, y + 1, 1, 1, '#1b1d22');
    } else {                                           // carré de pelouse et poteaux de but
      k.diamond(x, y - 1, 7, '#69c158'); k.diamond(x, y - 1, 5, '#5cb44c');
      k.px(x - 5, y - 1, 11, 1, '#f4f6f8');
      goalpost(k, x, y, 7);
    }
  }

  // Centre-ville américain : immeubles en brique à château d'eau sur le toit, boutiques à enseigne.
  function building(k, x, y, r, u) {
    const t = r();
    if (t < 0.3) {
      const wallH = 9 + Math.floor(r() * 5 + u * 3), [L, R] = pick(r, [['#a8513a', '#7d3a29'], ['#9a4a3c', '#6f342a'], ['#b9805a', '#8d5f40']]);
      return { h: wallH + 8, draw: () => {
        k.shadow(x + 2, y + 1, 7);
        k.isoBox(x, y, 6, wallH, L, R);
        k.isoWindows(x, y, 6, wallH, r, '#2c3444', k.C.winLit, 2, 3);
        k.isoBand(x, y, 6, wallH - 1, '#d9cfc2', '#b3a898');
        k.diamond(x, y - wallH, 6, '#5d5853');
        k.px(x + 1, y - wallH - 5, 1, 4, '#4a3324'); k.px(x + 4, y - wallH - 5, 1, 4, '#4a3324');
        k.px(x + 1, y - wallH - 8, 4, 4, '#8a5a35'); k.px(x + 1, y - wallH - 8, 1, 4, '#a8724a'); k.px(x + 2, y - wallH - 9, 2, 1, '#6b4429');
      } };
    }
    if (t < 0.48) {
      const wallH = 5, aw = pick(r, ['#b22234', '#1f4fa8', '#f5b301', '#1b7a43']);
      return { h: wallH + 4, draw: () => {
        k.shadow(x + 2, y + 1, 7);
        k.isoBox(x, y, 6, wallH, '#e7e2d8', '#bfb8ab');
        k.isoBand(x, y, 6, 2, '#9fd0f0', '#7fb2d4');
        k.isoBand(x, y, 6, 3, aw, aw);
        k.isoBand(x, y, 6, wallH, '#3b3f47', '#2b2e35');
        k.diamond(x, y - wallH, 6, '#77716a');
        k.px(x - 4, y - wallH - 3, 5, 2, aw); k.px(x - 3, y - wallH - 2, 3, 1, '#fff6c2');
      } };
    }
    return null;
  }

  // Les stades de la carrière : lycée (vendredi soir), fac, pros.
  function hsField(k, x, y) {
    const cx = x, cy = y - 8;
    for (let u = -10.5; u <= 10.5; u += 0.5) for (let v = -5; v <= 5; v += 0.5) k.px(Math.round(cx + u - v), Math.round(cy + (u + v) / 2), 1, 1, '#b5563a');
    gridiron(k, cx, cy, 9, 3.5, 1.8);
    for (let t = 0; t < 3; t++) for (let u = -6; u <= 6; u += 0.5) {         // gradins en alu, côté du fond
      const v = -6 - t;
      k.px(Math.round(cx + u - v), Math.round(cy + (u + v) / 2) - t * 2, 1, 3, t % 2 ? '#8e95a0' : '#c9ced6');
    }
    goalpost(k, Math.round(cx - 9), Math.round(cy - 4.5), 5);
    goalpost(k, Math.round(cx + 9), Math.round(cy + 4.5), 5);
    lightPole(k, Math.round(cx - 3), Math.round(cy - 13), 11);
    lightPole(k, Math.round(cx + 13), Math.round(cy - 5), 11);
  }
  function bowl(k, x, y, o) {
    const { rx, ry, H, seatA, seatB, wallL, wallR, poles, board } = o;
    const cy = y - ry - 1, top = cy - H;
    ellipse(k, x + 3, cy + 1, rx + 1, ry + 1, 'rgba(20,50,20,.35)');
    if (poles) { lightPole(k, Math.round(x - rx * 0.72), Math.round(top - ry * 0.62), H + 8); lightPole(k, Math.round(x + rx * 0.72), Math.round(top - ry * 0.62), H + 8); }
    if (board) { k.px(x - 5, top - ry - 9, 11, 7, '#1d2433'); k.px(x - 4, top - ry - 8, 9, 5, '#2f8fe0'); k.px(x - 3, top - ry - 7, 3, 1, '#ffffff'); k.px(x + 1, top - ry - 7, 2, 1, '#ffd23f'); k.px(x, top - ry - 2, 1, 4, '#59606c'); }
    for (let dx = -rx; dx <= rx; dx++) {
      const e = Math.round(ry * Math.sqrt(Math.max(0, 1 - (dx * dx) / (rx * rx))));
      k.px(x + dx, top + e, 1, H, dx < 0 ? wallL : wallR);
      if (((dx + rx) % 3) === 1) k.px(x + dx, top + e + 2, 1, H - 3, dx < 0 ? '#8d939d' : '#6d737d');
    }
    ellipse(k, x, top, rx, ry, '#d8dce2');
    ellipse(k, x, top, rx - 1, ry - 0.5, seatA);
    ellipse(k, x, top + 1, Math.round(rx * 0.8), ry * 0.8, '#cfd3d9');
    ellipse(k, x, top + 1, Math.round(rx * 0.8) - 1, ry * 0.8 - 0.5, seatB);
    ellipse(k, x, top + 2, Math.round(rx * 0.6), ry * 0.6, '#3f8f35');
    gridiron(k, x, top + 2, Math.round(rx * 0.36), Math.max(2, Math.round(ry * 0.32)), 1.5);
    if (poles) { lightPole(k, Math.round(x - rx * 0.86), Math.round(top + ry * 0.5), H + 6); lightPole(k, Math.round(x + rx * 0.86), Math.round(top + ry * 0.5), H + 6); }
  }

  const timeline = {
    colors: {
      grassA: '#4fa33f', grassB: '#489a3a', grassLine: '#3f8f35', tuft: '#3c8232', tuftHi: '#6cbf55',
      laneMark: '#ffffff',
      roofRed: '#b22234', roofRedDk: '#7e1824', roofBlue: '#3c3b6e', roofBlueDk: '#2a2950',
      wheat: '#e2c45a', wheatDk: '#c9aa40',
    },
    village, building,
    landmarks: [
      { at: 0.08, w: 36, h: 30, draw: (k, x, y) => hsField(k, x, y) },
      { at: 0.5, w: 46, h: 34, draw: (k, x, y) => bowl(k, x, y, { rx: 21, ry: 10, H: 6, seatA: '#d4782a', seatB: '#f1ece2', wallL: '#c2b8a6', wallR: '#9c927f', poles: true }) },
      { at: 0.94, w: 56, h: 46, draw: (k, x, y) => bowl(k, x, y, { rx: 26, ry: 13, H: 9, seatA: '#3c3b6e', seatB: '#b22234', wallL: '#aeb4be', wallR: '#848b96', poles: true, board: true }) },
    ],
  };

  /* ---------------------------------------------------------------
     MINI-JEUX
     --------------------------------------------------------------- */
  // Card Rip : boutique de cartes à collectionner ; les « affiches » deviennent des cartes.
  const poster = {
    bg: ['#b22234', '#1f4fa8', '#1b7a43', '#5b2a86', '#d06a16', '#0f766e', '#8b1e3f', '#203046'],
    sceneHTML:
      '<div class="mgp-wall bhf-shop"><i class="bhf-shelf s1"></i><i class="bhf-shelf s2"></i><i class="bhf-neon">CARD SHOP</i><i class="mgp-glow"></i></div>' +
      '<div class="mgp-pavement bhf-counter"></div>' +
      '<div class="mgp-board bhf-mat"><span class="mgp-plate">PACK <b class="mgp-plate-n">7</b></span><div class="mgp-scraps"></div></div>' +
      '<div class="mgp-combo" hidden><b>×<span class="mgp-combo-n">3</span></b><span>COMBO</span></div>' +
      '<i class="mgp-flash"></i>',
    paperHTML(cand, slogan, isOwn, kit) {
      const name = cand && cand.name ? kit.esc(String(cand.name).toUpperCase()) : '';
      const sub = [cand && cand.style, cand && cand.party].filter(Boolean).map(kit.esc).join(' · ');
      return '<div class="mgp-paper bhf-card">' +
        (isOwn ? kit.L('<div class="mgp-tag mgp-tag-own">TON AFFICHE</div>') : '') +
        '<div class="bhf-card-in">' +
          '<div class="bhf-card-top"><b>RC</b><span>' + esc(YEAR) + '</span></div>' +
          '<div class="mgp-face">' + kit.face(cand) + '</div>' +
          '<div class="mgp-band"><div class="mgp-name">' + name + '</div>' + (sub ? '<div class="mgp-party">' + sub + '</div>' : '') + '</div>' +
          '<div class="mgp-slogan">“' + slogan + '”</div>' +
          '<div class="mgp-foot">🏈 ' + esc(BRAND) + '</div>' +
        '</div>' +
        '<i class="bhf-holo"></i><i class="mgp-gloss"></i>' +
      '</div>';
    },
  };

  // Air Pressure : la salle du matériel ; deux arbitres bavards ; on dégonfle les ballons.
  const refShirt = (id) =>
    '<defs><pattern id="' + id + '" width="12" height="10" patternUnits="userSpaceOnUse"><rect width="6" height="10" fill="#f4f4f4"/><rect x="6" width="6" height="10" fill="#1b1b1f"/></pattern></defs>';
  const urne = {
    wallHTML:
      '<div class="mgu-banner">' + esc(UT.banner || 'EQUIPMENT ROOM') + '</div>' +
      '<div class="mgu-poster p1">' + (UT.poster1 || '') + '</div>' +
      '<div class="mgu-poster p2">' + (UT.poster2 || '') + '</div>' +
      '<div class="mgu-clock"><i class="h"></i><i class="m"></i></div>' +
      '<div class="bhf-rack"><i></i><i></i><i></i><i></i><i></i><i></i></div>',
    tableHTML: '<div class="mgu-table bhf-bench"><div class="bhf-pump"></div><div class="bhf-gauge"><i></i></div><span class="mgu-tag">REF</span></div>',
    envHTML: '<span class="mgu-env-k">OFFICIAL GAME BALL</span><span class="mgu-env-name" id="mgu-env-name"></span><span class="mgu-env-flag"></span>',
    urnHTML: '<div class="mgu-slot"></div><div class="mgu-fill" id="mgu-fill"></div><span class="bhf-bin-tag">DEFLATED</span><div class="mgu-counter" id="mgu-counter">0000</div>',
    // l'arbitre qui surveille : maillot rayé, casquette blanche, sifflet
    asseSVG:
      '<svg class="mgu-svg" viewBox="0 0 120 140" aria-hidden="true">' + refShirt('bhfRefA') +
        '<path d="M10 140 C12 104 32 92 60 92 C88 92 108 104 110 140Z" fill="url(#bhfRefA)"/>' +
        '<path d="M46 93 L60 104 L74 93Z" fill="#1b1b1f"/>' +
        '<path d="M60 104 L66 118" stroke="#2b2b33" stroke-width="1.5"/><rect x="63" y="117" width="9" height="5" rx="2" fill="#c9ced6"/>' +
        '<g class="mgu-head">' +
          '<ellipse cx="32" cy="60" rx="5" ry="8" fill="#d79f78"/><ellipse cx="88" cy="60" rx="5" ry="8" fill="#d79f78"/>' +
          '<ellipse cx="60" cy="58" rx="28" ry="32" fill="#e8b48c"/>' +
          '<path d="M30 46 C30 24 46 18 60 18 C76 18 90 24 90 46 Z" fill="#f4f4f4"/><path d="M88 44 L108 48 L88 50 Z" fill="#e2e2e2"/>' +
          '<rect x="30" y="43" width="60" height="5" rx="2" fill="#1b1b1f"/>' +
          '<g class="mgu-brows"><rect x="40" y="49" width="14" height="3.5" rx="1.7" fill="#5a3a22"/><rect x="66" y="49" width="14" height="3.5" rx="1.7" fill="#5a3a22"/></g>' +
          '<ellipse cx="48" cy="59" rx="6" ry="6.5" fill="#fff"/><ellipse cx="72" cy="59" rx="6" ry="6.5" fill="#fff"/>' +
          '<g class="mgu-pupils"><circle cx="48" cy="60" r="3.1" fill="#1b1b1f"/><circle cx="72" cy="60" r="3.1" fill="#1b1b1f"/></g>' +
          '<path d="M44 74 Q60 68 76 74 Q60 79 44 74Z" fill="#6b4a30"/>' +
          '<ellipse class="mgu-mouth" cx="60" cy="82" rx="6" ry="3" fill="#7a2e2e"/>' +
        '</g>' +
      '</svg>',
    // l'autre arbitre : chauve, grosse moustache, maillot rayé
    otherSVG:
      '<svg class="mgu-svg" viewBox="0 0 120 140" aria-hidden="true">' + refShirt('bhfRefB') +
        '<path d="M12 140 C14 106 34 94 60 94 C86 94 106 106 108 140Z" fill="url(#bhfRefB)"/>' +
        '<path d="M46 95 L60 106 L74 95Z" fill="#1b1b1f"/>' +
        '<rect x="22" y="118" width="18" height="10" rx="2" fill="#ffd23f"/>' +
        '<g class="mgu-head">' +
          '<ellipse cx="33" cy="60" rx="5" ry="7" fill="#f0c3a0"/><ellipse cx="87" cy="60" rx="5" ry="7" fill="#f0c3a0"/>' +
          '<ellipse cx="60" cy="56" rx="27" ry="32" fill="#f6d1b2"/>' +
          '<path d="M33 54 C32 44 36 40 40 39 L40 52 Z M87 54 C88 44 84 40 80 39 L80 52 Z" fill="#9a9aa4"/>' +
          '<ellipse cx="52" cy="30" rx="9" ry="4" fill="#ffffff" opacity=".35"/>' +
          '<g class="mgu-brows"><rect x="41" y="45" width="12" height="3.5" rx="1.5" fill="#7a7a84"/><rect x="67" y="45" width="12" height="3.5" rx="1.5" fill="#7a7a84"/></g>' +
          '<ellipse cx="48" cy="56" rx="5.5" ry="6" fill="#fff"/><ellipse cx="72" cy="56" rx="5.5" ry="6" fill="#fff"/>' +
          '<g class="mgu-pupils"><circle cx="48" cy="57" r="2.8" fill="#3b2a1a"/><circle cx="72" cy="57" r="2.8" fill="#3b2a1a"/></g>' +
          '<path d="M40 72 Q50 64 60 70 Q70 64 80 72 Q70 76 60 73 Q50 76 40 72Z" fill="#8a8a94"/>' +
          '<ellipse class="mgu-mouth" cx="60" cy="79" rx="6" ry="3" fill="#a3384f"/>' +
        '</g>' +
      '</svg>',
  };

  // Pocket Escape : de nuit, au stade ; on évite plaqueurs, linebackers… et la mascotte.
  const helmetSVG = (cls, shell, mask, stripe) =>
    '<svg class="bhf-proj ' + cls + '" viewBox="0 0 48 40" xmlns="http://www.w3.org/2000/svg">' +
      '<path d="M6 24 C4 10 16 3 26 3 C38 3 45 12 44 22 L44 28 L30 28 L28 36 L12 36 C8 34 6 30 6 24Z" fill="' + shell + '" stroke="#0b0b0f" stroke-width="2"/>' +
      '<path d="M22 4 C26 10 27 20 26 28" stroke="' + stripe + '" stroke-width="4" fill="none"/>' +
      '<circle cx="18" cy="24" r="3" fill="#0b0b0f" opacity=".6"/>' +
      '<path d="M30 20 L47 20 M30 27 L47 27 M38 18 L38 34 M46 18 L46 30" stroke="' + mask + '" stroke-width="2.4" fill="none" stroke-linecap="round"/>' +
      '<path d="M12 9 C16 6 20 5 24 5" stroke="#ffffff" stroke-width="2" opacity=".45" fill="none"/>' +
    '</svg>';
  const mascotSVG =
    '<svg class="bhf-proj mascot" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">' +
      '<circle cx="10" cy="10" r="7" fill="#b5651d" stroke="#0b0b0f" stroke-width="2"/><circle cx="38" cy="10" r="7" fill="#b5651d" stroke="#0b0b0f" stroke-width="2"/>' +
      '<circle cx="24" cy="26" r="18" fill="#c97a2b" stroke="#0b0b0f" stroke-width="2"/>' +
      '<ellipse cx="24" cy="33" rx="9" ry="7" fill="#f2d2a6"/><ellipse cx="24" cy="29" rx="3.5" ry="2.5" fill="#0b0b0f"/>' +
      '<circle cx="17" cy="22" r="3.4" fill="#fff"/><circle cx="31" cy="22" r="3.4" fill="#fff"/><circle cx="18" cy="22" r="1.7" fill="#0b0b0f"/><circle cx="30" cy="22" r="1.7" fill="#0b0b0f"/>' +
      '<path d="M19 37 Q24 41 29 37" stroke="#0b0b0f" stroke-width="2" fill="none"/>' +
      '<path d="M10 16 L16 19 M38 16 L32 19" stroke="#0b0b0f" stroke-width="2.4"/>' +
    '</svg>';
  const oeufs = {
    proj: [
      { k: 'lineman', html: helmetSVG('lineman', '#b22234', '#e8e8ec', '#ffffff'), name: 'lineman', hit: 'Sacked by a lineman!', sound: 'thud' },
      { k: 'linebacker', html: helmetSVG('linebacker', '#1f3f8a', '#ffd23f', '#ffd23f'), name: 'linebacker', hit: 'Blindsided by a linebacker!', sound: 'thud' },
      { k: 'mascot', html: mascotSVG, name: 'mascot', hit: 'Flattened by the mascot!', sound: 'splat-flour' },
    ],
    decorSVG(kit) {
      const r = rng(21), W2 = 390;
      let crowd = '';
      for (let y = 120; y < 330; y += 9) for (let x = (y / 9 % 2) * 5; x < W2; x += 10) {
        const c = ['#f4f6fb', '#e5484d', '#ffd23f', '#3b82f6', '#ff6a2b', '#1b1f2a'][(r() * 6) | 0];
        crowd += '<rect x="' + x.toFixed(0) + '" y="' + (y + 3) + '" width="7" height="5" fill="' + c + '" opacity=".8"/><rect x="' + (x + 1.5).toFixed(0) + '" y="' + y + '" width="4" height="3.5" fill="#d9a77e" opacity=".75"/>';
      }
      const towers = [36, 354].map(x =>
        '<rect x="' + (x - 2) + '" y="20" width="4" height="110" fill="#30343f"/>' +
        '<rect x="' + (x - 26) + '" y="12" width="52" height="22" rx="3" fill="#1c1f28"/>' +
        [0, 1, 2, 3].map(i => [0, 1].map(j => '<rect x="' + (x - 23 + i * 12.5) + '" y="' + (15 + j * 9) + '" width="9" height="7" rx="1.5" fill="#fff7d6"/>').join('')).join('') +
        '<circle cx="' + x + '" cy="23" r="46" fill="url(#bhfGlow)"/>').join('');
      return '<svg viewBox="0 0 390 620" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">' +
        '<defs><linearGradient id="bhfSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070b1f"/><stop offset="1" stop-color="#1d2852"/></linearGradient>' +
        '<radialGradient id="bhfGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff7d6" stop-opacity=".6"/><stop offset="1" stop-color="#fff7d6" stop-opacity="0"/></radialGradient>' +
        '<linearGradient id="bhfTurf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2f7d3b"/><stop offset="1" stop-color="#245f2d"/></linearGradient></defs>' +
        '<rect width="390" height="620" fill="url(#bhfSky)"/>' +
        '<rect x="0" y="112" width="390" height="250" fill="#20263a"/>' + crowd +
        '<rect x="0" y="176" width="390" height="10" fill="#ff6a2b"/><rect x="0" y="176" width="390" height="2" fill="#ffb08a"/>' +
        towers +
        // écran géant
        '<rect x="92" y="34" width="206" height="96" rx="8" fill="#0a0c14"/><rect x="98" y="40" width="194" height="84" rx="5" fill="#16305e"/>' +
        '<text x="195" y="84" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="900" font-size="28" fill="#fff" letter-spacing="3">' + kit.esc(OT.screen || 'BIG GAME') + '</text>' +
        '<text x="195" y="108" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="10" fill="#ffd23f" letter-spacing="1.5">' + kit.esc(kit.W(OT.screenSub || '')) + '</text>' +
        // pelouse en perspective, lignes des yards
        '<path d="M0 360 L390 360 L390 620 L0 620 Z" fill="url(#bhfTurf)"/>' +
        [0, 1, 2, 3, 4].map(i => '<path d="M0 ' + (360 + [0, 22, 52, 96, 160][i]) + ' L390 ' + (360 + [0, 22, 52, 96, 160][i]) + ' L390 ' + (360 + [11, 36, 72, 126, 210][i]) + ' L0 ' + (360 + [11, 36, 72, 126, 210][i]) + ' Z" fill="#3a9145" opacity=".55"/>').join('') +
        [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => '<line x1="' + (i * 48.75) + '" y1="360" x2="' + (-180 + i * 93.75) + '" y2="620" stroke="#f4f6fb" stroke-width="2" opacity=".7"/>').join('') +
        '<rect x="0" y="357" width="390" height="4" fill="#f4f6fb" opacity=".9"/>' +
      '</svg>';
    },
    // premier rang : supporters avec mains en mousse et pancartes
    crowdSVG:
      '<svg viewBox="0 0 390 120" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">' +
        [[20, 0, '#e5484d'], [62, 1, '#1f3f8a'], [104, 0, '#ffd23f'], [146, 2, '#e5484d'], [188, 0, '#1f3f8a'], [230, 1, '#ff6a2b'], [272, 0, '#e5484d'], [314, 3, '#1f3f8a'], [356, 0, '#ffd23f']].map(([x, t, jc], i) =>
          '<g class="mgo-fan" style="animation-delay:' + (i % 4) * 0.18 + 's">' +
            (t === 1 ? '<rect x="' + (x + 12) + '" y="20" width="6" height="36" rx="2" fill="#141629"/><path d="M' + (x + 8) + ' 24 L' + (x + 8) + ' 6 Q' + (x + 8) + ' 2 ' + (x + 12) + ' 2 L' + (x + 13) + ' -8 Q' + (x + 16) + ' -12 ' + (x + 18) + ' -8 L' + (x + 18) + ' 24 Z" fill="#ffd23f" stroke="#8a6d00" stroke-width="1.5"/>' : '') +
            (t === 2 ? '<rect x="' + (x + 10) + '" y="10" width="4" height="46" fill="#5b3a20"/><rect x="' + (x - 14) + '" y="0" width="52" height="22" rx="2" fill="#f5efe2"/><text x="' + (x + 12) + '" y="15" text-anchor="middle" font-family="Inter, Arial" font-weight="900" font-size="10" fill="#c62828">DE-FENSE!</text>' : '') +
            (t === 3 ? '<rect x="' + (x + 10) + '" y="10" width="4" height="46" fill="#5b3a20"/><rect x="' + (x - 10) + '" y="0" width="44" height="22" rx="2" fill="#1f3f8a"/><text x="' + (x + 12) + '" y="15" text-anchor="middle" font-family="Inter, Arial" font-weight="900" font-size="11" fill="#ffd23f">SACK!</text>' : '') +
            '<circle cx="' + x + '" cy="62" r="17" fill="#141629"/><rect x="' + (x - 26) + '" y="78" width="52" height="60" rx="22" fill="#141629"/>' +
            '<rect x="' + (x - 22) + '" y="84" width="44" height="40" rx="16" fill="' + jc + '" opacity=".55"/>' +
          '</g>').join('') +
      '</svg>',
  };

  // Hot Take Desk : cartes du plateau et encres aux couleurs de HTN
  const manif = {
    boardColors: ['#f4f6fb', '#ffd23f', '#ff6a2b', '#9be29b', '#8ecae6', '#f49ac1', '#ffe0c2', '#d9c2f0'],
    inks: ['#0a1220', '#0a1220', '#0a1220', '#b22234', '#1f3f8a'],
  };

  // Décors des scénarios de dialogue : images générées par Grok (theme/assets/decors), préchargées.
  const decorImages = {};
  ['debate', 'matinale', 'tvnews', 'radio', 'crisis', 'meeting', 'market', 'office'].forEach((k) => { decorImages[k] = 'theme/assets/decors/' + k + '.jpg'; });
  setTimeout(() => Object.values(decorImages).forEach((u) => { const im = new Image(); im.src = u; }), 2500);

  window.GAME_SKIN = { hq, timeline, decorImages, flagColors: ['#b22234', '#ffffff', '#3c3b6e'], minigames: { poster, urne, oeufs, manif } };
})();
