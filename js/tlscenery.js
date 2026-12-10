/* ===========================================================
   DÉCOR 8-BIT ISOMÉTRIQUE de la frise de campagne (habillage seul).
   Dessine, en vrai pixel art (1 pixel logique = PX pixels écran), sous les
   cases existantes : herbe en tuiles isométriques, chemin de terre (pavé une
   fois parcouru) qui suit EXACTEMENT le tracé des cases, une dalle sous chaque
   case, et le décor : champs, villages, forêts, lacs, montagnes, puis Paris
   à l'approche du scrutin. Aléatoire DÉTERMINISTE (même frise = même décor).
   =========================================================== */
window.TLScenery = (() => {
  const PX = 3;   // taille d'un « pixel » 8-bit en pixels CSS

  const C = {
    grassA: '#5fae4c', grassB: '#58a346', grassLine: '#4f9640', tuft: '#47883a', tuftHi: '#78c25f',
    flowers: ['#fff7d6', '#ffd84d', '#ff8fb1', '#b9a6ff'],
    roadEdge: '#6b4a2b', dirt: '#c9a26a', dirtDk: '#b08a55', dirtLt: '#dcb985',
    stoneEdge: '#1f2126', stone: '#43464e', stoneDk: '#383b42', stoneLt: '#55585f', laneMark: '#e9e6dc',   // asphalte (cases validées)
    slabTop: '#e3dccd', slabTopLt: '#f1ece1', slabL: '#a89f8c', slabR: '#8e8574', slabEdge: '#5e5749',
    pine: '#2e6b34', pineHi: '#3f8a44', pineDk: '#245629', trunk: '#6b4423',
    oak: '#3f8f3e', oakHi: '#5cb85a', oakDk: '#2f6f2f',
    shadow: 'rgba(20,50,20,.35)',
    mtnL: '#a1958a', mtnR: '#776b62', mtnEdge: '#544a43', snow: '#f4f6f9', snowSh: '#cbd3dd',
    water: '#3d8fd6', waterHi: '#7cc0f2', waterDk: '#2f6fa8', sand: '#e2cf96',
    wheat: '#dcc35a', wheatDk: '#c3aa45', soil: '#9b7446', soilDk: '#7f5d37',
    wallA: '#efe0c0', wallAd: '#cdb98f', wallB: '#e6e1d6', wallBd: '#bfb7a6',
    roofRed: '#c0392b', roofRedDk: '#8e2a1f', roofBlue: '#55667d', roofBlueDk: '#3d4a5c',
    win: '#3b4a63', winLit: '#ffd86b',
    pave: '#9da1a8', paveLt: '#b4b8be', paveDk: '#7f848c', curb: '#cfcac0',
    glassL: '#86acd0', glassR: '#5a7fa4', glassLine: '#45678b', glassLineR: '#3a5878', towerTop: '#a3acb6', towerTopDk: '#6c757e',
    concreteL: '#d8d3c8', concreteR: '#aea79a',
  };
  // Habillage du thème (theme/skin.js → GAME_SKIN.timeline.colors) : remplace des couleurs du décor.
  Object.assign(C, (window.GAME_SKIN && window.GAME_SKIN.timeline && window.GAME_SKIN.timeline.colors) || {});

  // PRNG déterministe
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  /* Dessin dans un TAMPON de pixels en mémoire (puis un seul putImageData) : bien plus
     rapide que des milliers de fillRect (≈ 2 300 éléments sur une frise complète). */
  let BW = 0, BH = 0, buf = null;
  const colCache = new Map();
  function parseCol(c) {
    let v = colCache.get(c);
    if (v) return v;
    let m = /^#([0-9a-f]{6})$/i.exec(c);
    if (m) v = [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16), 1];
    else if ((m = /^#([0-9a-f]{3})$/i.exec(c))) v = m[1].split('').map(h => parseInt(h + h, 16)).concat(1);
    else if ((m = /rgba?\(([^)]+)\)/i.exec(c))) { const q = m[1].split(',').map(Number); v = [q[0], q[1], q[2], q.length > 3 ? q[3] : 1]; }
    else v = [255, 0, 255, 1];
    colCache.set(c, v);
    return v;
  }
  function span(xs, y, w, c) {             // une ligne horizontale de w pixels (entiers)
    if (y < 0 || y >= BH || w <= 0) return;
    let x0 = xs, x1 = xs + w;
    if (x0 < 0) x0 = 0; if (x1 > BW) x1 = BW; if (x1 <= x0) return;
    let i = (y * BW + x0) * 4;
    const [r, g, b, a] = c;
    if (a >= 1) {
      for (let x = x0; x < x1; x++, i += 4) { buf[i] = r; buf[i + 1] = g; buf[i + 2] = b; buf[i + 3] = 255; }
    } else {
      const k = 1 - a;
      for (let x = x0; x < x1; x++, i += 4) { buf[i] = r * a + buf[i] * k; buf[i + 1] = g * a + buf[i + 1] * k; buf[i + 2] = b * a + buf[i + 2] * k; buf[i + 3] = 255; }
    }
  }
  const px = (x, y, w, h, col) => {
    const c = parseCol(col), X = Math.round(x), Y = Math.round(y), ww = Math.round(w), hh = Math.round(h);
    for (let yy = Y; yy < Y + hh; yy++) span(X, yy, ww, c);
  };

  // Losange isométrique plein (rapport 2:1), centré en (cx, cy), demi-largeur hw.
  function diamond(cx, cy, hw, col) {
    const hh = Math.max(1, Math.round(hw / 2)), c = parseCol(col);
    for (let dy = -hh; dy <= hh; dy++) {
      const w = Math.round(hw * (1 - Math.abs(dy) / (hh + 0.5)));
      if (w > 0) span(Math.round(cx - w), Math.round(cy + dy), w * 2, c);
    }
  }

  /* ---------- sol ---------- */
  function drawGrass(W, H, r) {
    px(0, 0, W, H, C.grassA);
    const tw = 16, th = 8;
    for (let row = -1; row * (th / 2) < H + th; row++) {
      for (let col = -1; col * tw < W + tw; col++) {
        const cx = col * tw + (row % 2 ? tw / 2 : 0), cy = row * (th / 2);
        if ((row + col) % 2 === 0) diamond(cx, cy, tw / 2 - 1, C.grassB);
      }
    }
    const n = Math.round(W * H / 55);
    for (let i = 0; i < n; i++) {
      const x = r() * W, y = r() * H, k = r();
      if (k < 0.6) { px(x, y, 1, 1, C.tuft); px(x + 1, y - 1, 1, 1, C.tuft); }
      else if (k < 0.85) px(x, y, 1, 1, C.tuftHi);
      else px(x, y, 1, 1, C.flowers[Math.floor(r() * C.flowers.length)]);
    }
  }

  /* ---------- chemin (même courbe de Bézier que le SVG d'origine) ---------- */
  function roadSamples(pts) {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], cy = (a.y + b.y) / 2;
      const steps = Math.max(8, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 1.5));
      for (let s = 0; s <= steps; s++) {
        const t = s / steps, mt = 1 - t;
        const x = mt * mt * mt * a.x + 3 * mt * mt * t * a.x + 3 * mt * t * t * b.x + t * t * t * b.x;
        const y = mt * mt * mt * a.y + 3 * mt * mt * t * cy + 3 * mt * t * t * cy + t * t * t * b.y;
        out.push({ x, y, done: !!b.done && !!a.done });
      }
    }
    return out;
  }
  function stamp(x, y, rad, col) {
    const c = parseCol(col);
    for (let dy = -rad; dy <= rad; dy++) {
      const w = Math.round(Math.sqrt(rad * rad - dy * dy));
      span(Math.round(x - w), Math.round(y + dy), w * 2 + 1, c);
    }
  }
  function drawRoad(samples, r) {
    samples.forEach(p => stamp(p.x, p.y, 6, p.done ? C.stoneEdge : C.roadEdge));
    samples.forEach(p => stamp(p.x, p.y, 4, p.done ? C.stone : C.dirt));
    // texture : pavés (parcouru) / cailloux et ornières (à venir)
    samples.forEach((p, i) => {
      if (i % 3) return;
      const ox = (r() - 0.5) * 7, oy = (r() - 0.5) * 7;
      if (p.done) {
        px(p.x + ox, p.y + oy, 1, 1, r() < 0.5 ? C.stoneDk : C.stoneLt);   // grain de l'enrobé
        if (i % 12 === 0) px(p.x, p.y, 2, 1, C.laneMark);                 // ligne blanche discontinue au centre
      }
      else { px(p.x + ox, p.y + oy, 1, 1, r() < 0.5 ? C.dirtDk : C.dirtLt); }
    });
  }

  /* ---------- dalle sous chaque case (bloc isométrique) ---------- */
  // Socle de case : pierre claire une fois la case ATTEINTE, gris tant qu'elle ne l'est pas.
  const SLAB_GREY = { top: '#9a9ea6', topLt: '#aeb2b9', L: '#7a7e86', R: '#666a72', edge: '#45484e' };
  function drawSlab(x, y, reached) {
    const c = reached ? { top: C.slabTop, topLt: C.slabTopLt, L: C.slabL, R: C.slabR, edge: C.slabEdge } : SLAB_GREY;
    const hw = 14, hh = 7, depth = 4, top = y + 3;
    // faces latérales
    for (let d = 1; d <= depth; d++) {
      for (let i = 0; i <= hw; i++) px(x - hw + i, top + i / 2 + d, 1, 1, c.L);
      for (let i = 0; i <= hw; i++) px(x + i, top + hh - i / 2 + d, 1, 1, c.R);
    }
    diamond(x, top, hw + 1, c.edge);
    diamond(x, top, hw, c.top);
    diamond(x - 2, top - 1, hw - 6, c.topLt);
  }

  /* ---------- éléments de décor ---------- */
  function shadow(x, y, hw) { diamond(x + 1, y, hw, C.shadow); }
  function pine(x, y, s) {
    shadow(x, y, 3 + s);
    px(x, y - 2, 1, 3, C.trunk);
    const layers = 3 + s;
    for (let l = 0; l < layers; l++) {
      const w = layers - l + 1, yy = y - 3 - l * 2;
      px(x - w, yy, w * 2 + 1, 2, C.pine);
      px(x - w, yy, Math.max(1, w), 1, C.pineHi);
      px(x + 1, yy + 1, w, 1, C.pineDk);
    }
    px(x, y - 4 - layers * 2, 1, 2, C.pine);
  }
  function oak(x, y, s) {
    const rad = 3 + s;
    shadow(x, y, rad);
    px(x, y - 3, 1, 3, C.trunk);
    stamp(x, y - 3 - rad, rad, C.oakDk);
    stamp(x - 0.5, y - 4 - rad, rad - 1, C.oak);
    px(x - rad + 2, y - 4 - rad * 1.5, 2, 2, C.oakHi);
  }
  function mountain(x, y, w, r) {
    const h = Math.round(w * (0.75 + r() * 0.35));
    for (let dy = 0; dy < h; dy++) {
      const half = Math.round(w * (dy / h));
      const yy = y - h + dy;
      px(x - half, yy, half, 1, C.mtnL);
      px(x, yy, half + 1, 1, C.mtnR);
      px(x - half - 1, yy, 1, 1, C.mtnEdge); px(x + half + 1, yy, 1, 1, C.mtnEdge);
    }
    const sh = Math.round(h * 0.32);
    for (let dy = 0; dy < sh; dy++) {
      const half = Math.round(w * (dy / h)) + ((dy === sh - 1) ? 0 : (dy % 2));
      const yy = y - h + dy;
      px(x - half, yy, half, 1, C.snow); px(x, yy, half + 1, 1, C.snowSh);
    }
    for (let i = 0; i < w / 3; i++) px(x + (r() - 0.5) * w, y - r() * h * 0.6, 1, 1, C.mtnEdge);
  }
  // Bâtiment isométrique : emprise en losange (pointe basse en (x, y + hh)),
  // face gauche claire, face droite ombrée, toit en losange au sommet.
  function house(x, y, r, tall, paris, u) {
    const hw = 6, hh = 3, wallH = tall ? 9 + Math.floor(r() * 6 + (u || 0) * 6) : 5;
    const wl = paris ? C.wallA : (r() < 0.5 ? C.wallA : C.wallB);
    const wld = paris ? C.wallAd : (wl === C.wallA ? C.wallAd : C.wallBd);
    const roof = (paris || tall) ? C.roofBlue : C.roofRed, roofDk = (paris || tall) ? C.roofBlueDk : C.roofRedDk;
    shadow(x + 2, y + 1, hw + 1);
    for (let i = 0; i <= hw; i++) {
      const ybL = Math.round(y + i / 2);            // arête basse gauche → pointe basse
      px(x - hw + i, ybL - wallH, 1, wallH, wl);
      const ybR = Math.round(y + hh - i / 2);       // pointe basse → arête basse droite
      px(x + i, ybR - wallH, 1, wallH, wld);
    }
    // fenêtres (une par étage)
    const floors = Math.max(1, Math.floor((wallH - 2) / 3));
    for (let f = 0; f < floors; f++) {
      const fy = y - wallH + 3 + f * 3;
      px(x - 4, fy, 1, 1, r() < 0.25 ? C.winLit : C.win);
      px(x - 2, fy + 1, 1, 1, r() < 0.25 ? C.winLit : C.win);
      px(x + 2, fy + 1, 1, 1, r() < 0.25 ? C.winLit : C.win);
      px(x + 4, fy, 1, 1, r() < 0.25 ? C.winLit : C.win);
    }
    // toit
    diamond(x, y - wallH, hw + 1, roofDk);
    diamond(x - 1, y - wallH - 1, hw - 1, roof);
    if (paris && r() < 0.5) px(x + 2, y - wallH - 4, 1, 3, C.roofBlueDk);   // cheminée
  }
  // Tour / immeuble moderne : grand bloc isométrique vitré, toit plat avec équipements.
  function tower(x, y, r, u, fixedH) {
    const hw = 6, hh = 3, wallH = fixedH || (18 + Math.floor((u || 0.7) * 16 + r() * 14));
    const glass = fixedH ? r() < 0.25 : r() < 0.6;
    const L = glass ? C.glassL : C.concreteL, R = glass ? C.glassR : C.concreteR;
    shadow(x + 3, y + 1, hw + 2);
    for (let i = 0; i <= hw; i++) {
      const ybL = Math.round(y + i / 2), ybR = Math.round(y + hh - i / 2);
      px(x - hw + i, ybL - wallH, 1, wallH, L);
      px(x + i, ybR - wallH, 1, wallH, R);
      for (let f = 3; f < wallH - 1; f += 3) {          // lignes d'étages
        px(x - hw + i, ybL - wallH + f, 1, 1, C.glassLine);
        px(x + i, ybR - wallH + f, 1, 1, C.glassLineR);
      }
    }
    for (let k = 0; k < wallH / 4; k++) {               // quelques fenêtres allumées
      const lx = x - hw + 1 + Math.floor(r() * (hw * 2 - 1)), ly = y - wallH + 2 + Math.floor(r() * (wallH - 3));
      if (r() < 0.5) px(lx, ly, 1, 1, C.winLit);
    }
    diamond(x, y - wallH, hw + 1, C.towerTopDk);
    diamond(x, y - wallH, hw - 1, C.towerTop);
    if (fixedH) {                                                    // commerce : vitrine colorée
      const aw = ['#e5484d', '#2f9e5b', '#1e88e5', '#f5b301'][Math.floor(r() * 4)];
      for (let i = 0; i <= hw; i++) px(x - hw + i, Math.round(y + i / 2) - 2, 1, 1, aw);
      return;
    }
    if (r() < 0.5) px(x - 2, y - wallH - 3, 3, 2, C.towerTopDk);   // local technique
    if (r() < 0.35) px(x + 2, y - wallH - 7, 1, 6, C.towerTopDk);  // antenne
  }
  // Dalle de ville (sol pavé) : remplace l'herbe quand on s'approche de Paris.
  function paveTile(cx, cy, hw) {
    diamond(cx, cy, hw, C.paveDk);
    diamond(cx, cy - 0.5, hw - 1, C.pave);
    if ((cx + cy) % 3 < 1) diamond(cx - 1, cy - 1, hw - 4, C.paveLt);
  }

  /* ---------- bâtiments de ville variés ---------- */
  // Bloc isométrique : emprise en losange (pointe basse en (x, y + hw/2)).
  function isoBox(x, y, hw, wallH, L, R) {
    const hh = hw / 2;
    for (let i = 0; i <= hw; i++) {
      px(x - hw + i, Math.round(y + i / 2) - wallH, 1, wallH, L);
      px(x + i, Math.round(y + hh - i / 2) - wallH, 1, wallH, R);
    }
  }
  // Fenêtres sur les deux faces (un pixel par fenêtre, par étage).
  function isoWindows(x, y, hw, wallH, r, col, lit, from, step) {
    const hh = hw / 2;
    for (let f = from; f < wallH - 1; f += step) {
      for (let i = 1; i < hw; i += 2) {
        px(x - hw + i, Math.round(y + i / 2) - wallH + f, 1, 1, r() < 0.12 ? lit : col);
        px(x + i, Math.round(y + hh - i / 2) - wallH + f, 1, 1, r() < 0.12 ? lit : col);
      }
    }
  }
  // Ligne horizontale sur les deux faces (balcons, corniche, store de boutique…).
  function isoBand(x, y, hw, h, colL, colR) {
    const hh = hw / 2;
    for (let i = 0; i <= hw; i++) {
      px(x - hw + i, Math.round(y + i / 2) - h, 1, 1, colL);
      px(x + i, Math.round(y + hh - i / 2) - h, 1, 1, colR || colL);
    }
  }
  const AWNINGS = ['#e5484d', '#2f9e5b', '#1e88e5', '#f5b301', '#8e5cd0', '#ef7f3a'];
  const PASTELS = [['#f2c6c2', '#d6a19c'], ['#c8e0c4', '#a2c19c'], ['#f5e2a8', '#d6bf7f'], ['#c9d8ef', '#a1b5d2'], ['#e8d3ee', '#c5aecb']];

  // Choisit un type de bâtiment selon l'urbanisation → { h: hauteur max (pour les tests), draw }.
  function pickBuilding(x, y, r, u) {
    const k = r(), hw = 6;
    // immeuble haussmannien : crème, balcons filants, toit en zinc à lucarnes, boutiques en rez-de-chaussée
    const haussmann = () => {
      const wallH = 10 + Math.floor(r() * 4 + u * 3), aw = AWNINGS[Math.floor(r() * AWNINGS.length)];
      return { h: wallH + 7, draw: () => {
        shadow(x + 2, y + 1, hw + 1);
        isoBox(x, y, hw, wallH, '#efe3c4', '#cdbb92');
        isoWindows(x, y, hw, wallH, r, '#4a5a73', C.winLit, 3, 3);
        isoBand(x, y, hw, wallH - 4, '#3d4350', '#2f343f');          // balcon filant
        isoBand(x, y, hw, 3, '#3d4350', '#2f343f');
        isoBand(x, y, hw, 1, aw, aw);                                 // stores des boutiques
        diamond(x, y - wallH, hw + 1, '#4b5566'); diamond(x - 1, y - wallH - 1, hw - 1, '#6b7a90');
        px(x - 3, y - wallH - 1, 1, 1, '#e8edf3'); px(x + 2, y - wallH - 1, 1, 1, '#e8edf3');   // lucarnes
        if (r() < 0.6) px(x + 1, y - wallH - 4, 2, 3, '#b0582f');                              // cheminée
      } };
    };
    // immeuble en briques : toit plat + château d'eau
    const brick = () => {
      const wallH = 8 + Math.floor(r() * 6);
      return { h: wallH + 7, draw: () => {
        shadow(x + 2, y + 1, hw + 1);
        isoBox(x, y, hw, wallH, '#b8653f', '#8f4a31');
        isoWindows(x, y, hw, wallH, r, '#f1e6d6', C.winLit, 2, 3);
        diamond(x, y - wallH, hw + 1, '#6f3a26'); diamond(x, y - wallH, hw - 1, '#8c8f94');
        if (r() < 0.5) { px(x - 1, y - wallH - 5, 3, 3, '#7a5a3a'); px(x - 1, y - wallH - 2, 1, 2, '#3a2a1c'); px(x + 1, y - wallH - 2, 1, 2, '#3a2a1c'); }
      } };
    };
    // résidence moderne blanche : balcons colorés, toit végétalisé parfois
    const modern = () => {
      const wallH = 10 + Math.floor(r() * 8), acc = AWNINGS[Math.floor(r() * AWNINGS.length)];
      return { h: wallH + 3, draw: () => {
        shadow(x + 2, y + 1, hw + 1);
        isoBox(x, y, hw, wallH, '#eef0f2', '#c4c9cf');
        for (let f = 3; f < wallH - 1; f += 3) isoBand(x, y, hw, wallH - f, f % 6 ? acc : '#9aa3ad', '#8a929b');
        isoWindows(x, y, hw, wallH, r, '#5b7fa4', C.winLit, 2, 3);
        diamond(x, y - wallH, hw + 1, '#aab1b9');
        if (r() < 0.5) { diamond(x, y - wallH, hw - 1, '#4f9a45'); px(x - 2, y - wallH - 1, 1, 1, '#7cc36a'); px(x + 2, y - wallH, 1, 1, '#7cc36a'); }
        else diamond(x, y - wallH, hw - 1, '#d3d7dc');
      } };
    };
    // bureaux vitrés de hauteur moyenne
    const office = () => {
      const wallH = 13 + Math.floor(r() * 8);
      return { h: wallH + 3, draw: () => {
        shadow(x + 3, y + 1, hw + 1);
        isoBox(x, y, hw, wallH, '#8fb6d8', '#6488ad');
        for (let f = 2; f < wallH; f += 2) isoBand(x, y, hw, wallH - f, '#6f95ba', '#4f7396');
        diamond(x, y - wallH, hw + 1, '#7c8590'); diamond(x, y - wallH, hw - 1, '#b8c0c8');
      } };
    };
    // maison de ville pastel, toit pointu
    const townhouse = () => {
      const wallH = 6 + Math.floor(r() * 3), [L, R] = PASTELS[Math.floor(r() * PASTELS.length)];
      const roof = r() < 0.5 ? ['#c0392b', '#8e2a1f'] : ['#55667d', '#3d4a5c'];
      return { h: wallH + 7, draw: () => {
        shadow(x + 2, y + 1, hw + 1);
        isoBox(x, y, hw, wallH, L, R);
        isoWindows(x, y, hw, wallH, r, '#4a5a73', C.winLit, 2, 3);
        isoBand(x, y, hw, 1, '#6b4a2b', '#5a3d22');                   // porte / soubassement
        diamond(x, y - wallH, hw + 1, roof[1]); diamond(x - 1, y - wallH - 2, hw - 1, roof[0]);
        diamond(x - 1, y - wallH - 4, hw - 4, roof[0]);
      } };
    };
    // église (rare) : nef en pierre + clocher pointu
    const church = () => ({ h: 30, draw: () => {
      shadow(x + 2, y + 1, hw + 1);
      isoBox(x, y, hw, 8, '#e3d9c4', '#bfb39b');
      isoWindows(x, y, hw, 8, r, '#7a4fa0', '#c0a0e0', 3, 4);
      diamond(x, y - 8, hw + 1, '#7a6f5f'); diamond(x - 1, y - 9, hw - 1, '#958a79');
      px(x - 2, y - 20, 4, 12, '#d6cbb5'); px(x, y - 20, 2, 12, '#b5a990');               // tour
      px(x - 1, y - 27, 2, 7, '#5c6b80'); px(x - 2, y - 22, 4, 2, '#5c6b80');               // flèche
      px(x - 1, y - 18, 1, 2, '#3b3f4a');
      px(x, y - 30, 1, 3, '#d4af37');                                                        // croix dorée
    } });
    const pool = [];
    pool.push([haussmann, 4 + u * 3], [brick, 2], [modern, 1 + u * 3], [townhouse, 3 - u * 2.5], [office, u * 3], [church, 0.25]);
    let tot = pool.reduce((a, p) => a + Math.max(0, p[1]), 0), pick = k * tot;
    for (const [fn, w] of pool) { pick -= Math.max(0, w); if (pick <= 0) return fn(); }
    return haussmann();
  }

  /* ---------- mobilier urbain (bas, ne cache jamais une case) ---------- */
  function streetProp(x, y, r, flatOnly) {
    let k = r();
    if (flatOnly) k = [0.2, 0.25, 0.72, 0.75, 0.9][Math.floor(r() * 5)];   // voitures / fleurs / vélos uniquement
    if (k < 0.16) {                                   // colonne Morris (affiches)
      diamond(x, y, 3, 'rgba(20,40,20,.35)');
      px(x - 2, y - 7, 4, 7, '#2f6f4f'); px(x + 1, y - 7, 1, 7, '#22543b');
      px(x - 2, y - 6, 3, 1, '#f5b301'); px(x - 2, y - 4, 3, 1, '#e5484d'); px(x - 2, y - 2, 3, 1, '#f1f3f5');
      px(x - 3, y - 8, 6, 1, '#22543b'); px(x - 1, y - 10, 2, 2, '#2f6f4f');
    } else if (k < 0.32) {                            // voitures garées (vue iso)
      const cols = ['#e5484d', '#1e88e5', '#f5b301', '#f1f3f5', '#2f9e5b', '#34363c', '#8e5cd0'];
      for (let i = 0; i < 2; i++) {
        const cx = x - 3 + i * 6, cy = y - 1 + i * 3, c = cols[Math.floor(r() * cols.length)];
        diamond(cx + 1, cy + 1, 3, 'rgba(0,0,0,.3)');
        px(cx - 2, cy - 1, 5, 2, c); px(cx - 1, cy - 2, 3, 1, c); px(cx - 1, cy - 2, 2, 1, '#bfe2ff');
        px(cx - 2, cy + 1, 1, 1, '#222'); px(cx + 2, cy + 1, 1, 1, '#222');
      }
    } else if (k < 0.46) {                            // terrasse de café (parasols)
      for (let i = 0; i < 2; i++) {
        const cx = x - 3 + i * 6, cy = y + i * 2, c = i ? '#e5484d' : '#2f9e5b';
        px(cx, cy - 4, 1, 4, '#6b4a2b'); diamond(cx, cy - 5, 3, c); px(cx - 2, cy - 5, 2, 1, '#ffffff');
        px(cx - 2, cy, 1, 1, '#3b3f4a'); px(cx + 2, cy, 1, 1, '#3b3f4a');
      }
    } else if (k < 0.58) {                            // arbre d'alignement sur grille
      diamond(x, y, 3, '#6d6a62'); px(x, y - 4, 1, 4, C.trunk);
      stamp(x, y - 7, 3, C.oakDk); stamp(x - 0.5, y - 8, 2, C.oak); px(x - 2, y - 9, 1, 1, C.oakHi);
    } else if (k < 0.68) {                            // lampadaire + banc
      px(x - 3, y - 9, 1, 9, '#2c2f36'); px(x - 4, y - 10, 3, 1, '#2c2f36'); px(x - 4, y - 9, 3, 1, '#ffe08a');
      px(x, y - 1, 5, 1, '#7a5a3a'); px(x, y - 2, 5, 1, '#94704a'); px(x, y, 1, 1, '#2c2f36'); px(x + 4, y, 1, 1, '#2c2f36');
    } else if (k < 0.78) {                            // massif de fleurs
      diamond(x, y, 5, '#6b4a2b'); diamond(x, y - 1, 4, '#3f8f3e');
      for (let i = 0; i < 6; i++) px(x - 3 + Math.floor(r() * 7), y - 2 + Math.floor(r() * 3), 1, 1, C.flowers[Math.floor(r() * C.flowers.length)]);
    } else if (k < 0.87) {                            // fontaine à vasque
      diamond(x, y, 5, '#cfcac0'); diamond(x, y, 4, '#9aa3ad'); diamond(x, y - 1, 3, C.water);
      px(x, y - 5, 1, 4, '#cfcac0'); px(x - 1, y - 6, 3, 1, C.waterHi); px(x, y - 7, 1, 1, '#ffffff');
    } else if (k < 0.94) {                            // vélos en libre-service
      px(x - 5, y, 11, 1, '#5b5f66');
      for (let i = 0; i < 4; i++) { px(x - 4 + i * 3, y - 2, 2, 1, '#8fbf3f'); px(x - 4 + i * 3, y - 1, 1, 1, '#222'); px(x - 3 + i * 3, y - 1, 1, 1, '#222'); }
    } else {                                          // food truck
      diamond(x + 1, y + 1, 5, 'rgba(0,0,0,.3)');
      px(x - 4, y - 5, 8, 4, '#f5b301'); px(x - 4, y - 5, 8, 1, '#ffffff'); px(x - 3, y - 4, 3, 2, '#3b4a63');
      px(x - 4, y - 1, 8, 1, '#c68a00'); px(x - 3, y, 1, 1, '#222'); px(x + 2, y, 1, 1, '#222');
    }
  }

  function pond(x, y, w) {
    const o = Math.round(w * 0.45);
    diamond(x, y, w + 2, C.sand); diamond(x + o, y + 2, Math.round(w * 0.7) + 2, C.sand);
    diamond(x, y, w, C.waterDk); diamond(x + o, y + 2, Math.round(w * 0.7), C.waterDk);
    diamond(x - 1, y - 1, w - 2, C.water); diamond(x + o - 1, y + 1, Math.round(w * 0.7) - 2, C.water);
    for (let i = 0; i < 4; i++) px(x - w / 2 + i * 4, y - 1 + (i % 2) * 2, 3, 1, C.waterHi);
    px(x - w + 3, y - 2, 1, 1, '#ffffff');
  }
  function field(x, y, w, r) {
    const wheat = r() < 0.6;
    diamond(x, y, w + 1, wheat ? C.wheatDk : C.soilDk);
    const hh = Math.round(w / 2);
    for (let dy = -hh; dy <= hh; dy += 2) {
      const ww = Math.round(w * (1 - Math.abs(dy) / (hh + 0.5)));
      if (ww > 0) px(x - ww, y + dy, ww * 2, 1, wheat ? C.wheat : C.soil);
    }
  }

  /* ---------- THÈME ÉLYSÉE (frise du mandat) ----------
     Cour d'honneur en gravier clair, pelouses à la française bordées de buis, tapis rouge
     à liseré doré à la place du chemin, socles en marbre et or, et le décor du Palais :
     façade à colonnes + drapeau en haut, grilles dorées, ifs taillés, fontaines, lanternes,
     gardes républicains, massifs tricolores, statues. */
  const E = {
    gravel: '#e9e0cb', gravelB: '#e2d8bf', gravelDot: '#cfc2a4', gravelLt: '#f4eee0',
    lawn: '#4f9a45', lawnB: '#468c3e', lawnHi: '#63b056',
    hedge: '#2c6630', hedgeHi: '#3f8a44', hedgeDk: '#1f4d24',
    gold: '#d4af37', goldLt: '#f3d36b', goldDk: '#9c7c1c',
    carpet: '#b3122e', carpetHi: '#d42a45', carpetDk: '#7d0b1f',
    marble: '#f4f1ea', marbleLt: '#ffffff', marbleL: '#d8d2c4', marbleR: '#c4bca9',
    stone: '#efe7d6', stoneL: '#e4d9c2', stoneDk: '#c9bb9c', stoneSh: '#b3a582',
    roof: '#4b5566', roofLt: '#6b7a90', roofDk: '#37404d', win: '#34425a', winLit: '#ffd86b',
    blue: '#1f4fbf', red: '#d42a2a', white: '#ffffff', skin: '#f0c8a0', boot: '#15171c', tunic: '#1b2a55',
  };
  function elyGround(W, H, r) {
    px(0, 0, W, H, E.gravel);
    const tw = 16, th = 8;
    for (let row = -1; row * (th / 2) < H + th; row++) {
      for (let col = -1; col * tw < W + tw; col++) {
        const cx = col * tw + (row % 2 ? tw / 2 : 0), cy = row * (th / 2);
        if ((row + col) % 2 === 0) diamond(cx, cy, tw / 2 - 1, E.gravelB);
      }
    }
    const n = Math.round(W * H / 40);
    for (let i = 0; i < n; i++) px(r() * W, r() * H, 1, 1, r() < 0.6 ? E.gravelDot : E.gravelLt);
  }
  // Haut de la frise (autour du Palais) : ciel dégradé + nuages, puis herbe jusqu'à la grille.
  function elySkyAndGrass(W, horizon, grassEnd, r) {
    const top = [58, 140, 222], low = [150, 205, 245];
    for (let y = 0; y < horizon; y += 2) {                       // dégradé en bandes (effet 8-bit)
      const t = Math.min(1, y / Math.max(1, horizon));
      const c = top.map((v, i) => Math.round(v + (low[i] - v) * t));
      px(0, y, W, 2, `rgb(${c[0]},${c[1]},${c[2]})`);
    }
    const nClouds = Math.max(5, Math.round(W / 18));
    for (let i = 0; i < nClouds; i++) {                          // nuages
      const cx = r() * W, cy = 6 + r() * Math.max(4, horizon - 30), w = 6 + Math.floor(r() * 8);
      px(cx - w, cy, w * 2, 3, '#ffffff'); px(cx - w + 3, cy - 2, w * 2 - 6, 2, '#ffffff');
      px(cx - w + 2, cy + 3, w * 2 - 4, 1, '#e3eef8');
    }
    px(0, horizon, W, grassEnd - horizon, C.grassA);             // herbe
    const tw = 16, th = 8;
    for (let row = Math.floor(horizon / (th / 2)); row * (th / 2) < grassEnd + th; row++) {
      for (let col = -1; col * tw < W + tw; col++) {
        const cx = col * tw + (row % 2 ? tw / 2 : 0), cy = row * (th / 2);
        if ((row + col) % 2 === 0 && cy > horizon + 2 && cy < grassEnd - 2) diamond(cx, cy, tw / 2 - 1, C.grassB);
      }
    }
    for (let i = 0; i < W * (grassEnd - horizon) / 50; i++) {
      const x = r() * W, y = horizon + 1 + r() * (grassEnd - horizon - 2);
      px(x, y, 1, 1, r() < 0.7 ? C.tuft : C.tuftHi);
    }
    for (let x = 2; x < W; x += 7 + Math.floor(r() * 4)) {        // rideau d'arbres à l'horizon
      const s = 3 + Math.floor(r() * 2);
      stamp(x, horizon - s + 1, s, C.oakDk); stamp(x - 0.5, horizon - s, s - 1, C.oak);
    }
    px(0, horizon + 1, W, 1, C.grassLine);
  }
  // Pelouse à la française : rectangle bordé de buis, motif en broderie (losanges).
  function elyLawn(x0, y0, w, h, r) {
    px(x0, y0, w, h, E.hedgeDk);
    px(x0 + 1, y0 + 1, w - 2, h - 2, E.lawn);
    for (let y = y0 + 3; y < y0 + h - 3; y += 6) {
      for (let x = x0 + 4; x < x0 + w - 4; x += 8) diamond(x, y, 3, E.lawnB);
    }
    for (let i = 0; i < w * h / 30; i++) px(x0 + 2 + r() * (w - 4), y0 + 2 + r() * (h - 4), 1, 1, E.lawnHi);
    px(x0, y0, w, 1, E.hedge); px(x0, y0 + h - 1, w, 1, E.hedge);
  }
  function elyCarpet(samples) {
    samples.forEach(p => stamp(p.x, p.y, 6, E.goldDk));
    samples.forEach(p => stamp(p.x, p.y, 5, E.gold));
    samples.forEach(p => stamp(p.x, p.y, 4, p.done ? E.carpet : E.carpetDk));
    samples.forEach((p, i) => {
      if (i % 2) return;
      px(p.x - 1, p.y, 2, 1, p.done ? E.carpetHi : E.carpet);             // reflet du velours
      if (p.done && i % 14 === 0) px(p.x + 2, p.y - 1, 1, 1, E.goldLt);    // paillettes dorées (cases jouées)
    });
  }
  function elySlab(x, y, reached) {
    const c = reached ? { top: E.marble, topLt: E.marbleLt, L: E.marbleL, R: E.marbleR, edge: E.goldDk } : SLAB_GREY;
    const hw = 14, hh = 7, depth = 4, top = y + 3;
    for (let d = 1; d <= depth; d++) {
      for (let i = 0; i <= hw; i++) px(x - hw + i, top + i / 2 + d, 1, 1, c.L);
      for (let i = 0; i <= hw; i++) px(x + i, top + hh - i / 2 + d, 1, 1, c.R);
    }
    diamond(x, top, hw + 1, reached ? E.gold : c.edge);
    diamond(x, top, hw, c.top);
    diamond(x - 2, top - 1, hw - 6, c.topLt);
  }
  // Façade du Palais (vue de face), centrée en cx, rez-de-chaussée posé sur yb.
  function elyPalace(cx, yb, W, r) {
    const pw = Math.min(W - 8, 116), x0 = Math.round(cx - pw / 2), ph = 30;
    px(x0 - 2, yb, pw + 4, 3, 'rgba(60,50,30,.25)');                              // ombre portée
    px(x0, yb - ph, pw, ph, E.stone);                                            // corps
    px(x0, yb - ph, pw, 2, E.stoneDk);                                           // corniche
    for (let x = x0 + 1; x < x0 + pw - 1; x += 2) px(x, yb - ph - 2, 1, 2, E.stoneL);   // balustrade
    px(x0, yb - 3, pw, 3, E.stoneL);                                             // soubassement
    // pavillons d'angle
    [x0 - 2, x0 + pw - 16].forEach(px0 => {
      px(px0, yb - ph - 4, 18, ph + 4, E.stoneL); px(px0, yb - ph - 4, 18, 2, E.stoneDk);
      px(px0 + 2, yb - ph - 9, 14, 5, E.roof); px(px0 + 2, yb - ph - 9, 14, 1, E.roofLt);
    });
    // toit à la Mansart + lucarnes + cheminées
    px(x0 + 14, yb - ph - 8, pw - 28, 6, E.roof); px(x0 + 14, yb - ph - 8, pw - 28, 1, E.roofLt);
    for (let x = x0 + 18; x < x0 + pw - 18; x += 9) { px(x, yb - ph - 6, 3, 3, E.stone); px(x + 1, yb - ph - 5, 1, 2, E.win); }
    [x0 + 22, x0 + pw - 25].forEach(x => { px(x, yb - ph - 12, 3, 4, E.stoneDk); px(x, yb - ph - 12, 3, 1, E.stoneSh); });
    // fenêtres (2 étages)
    for (let x = x0 + 4; x < x0 + pw - 5; x += 6) {
      if (Math.abs(x + 1 - cx) < 17) continue;                                   // avant-corps central
      [yb - ph + 6, yb - ph + 16].forEach(y => {
        px(x - 1, y - 1, 4, 8, E.stoneDk);
        px(x, y, 2, 6, r() < 0.25 ? E.winLit : E.win);
        px(x - 1, y + 7, 4, 1, E.stoneSh);
      });
    }
    // avant-corps central : fronton + colonnes + porte
    const ax = cx - 16;
    px(ax, yb - ph - 6, 32, ph + 6, E.stoneL);
    for (let i = 0; i < 8; i++) px(cx - 15 + i * 2, yb - ph - 6 - i, 30 - i * 4, 1, i === 0 ? E.stoneDk : E.stone);   // fronton
    px(cx - 3, yb - ph - 10, 6, 3, E.gold);                                       // écusson doré
    for (let k = 0; k < 4; k++) {
      const colx = cx - 13 + k * 8;
      px(colx, yb - 18, 3, 15, E.marbleLt); px(colx + 2, yb - 18, 1, 15, E.marbleL);
      px(colx - 1, yb - 19, 5, 1, E.stoneDk); px(colx - 1, yb - 3, 5, 1, E.stoneDk);
    }
    px(cx - 3, yb - 14, 6, 11, '#2a2018'); px(cx - 2, yb - 13, 4, 1, E.goldLt);   // porte d'honneur
    // perron + petit tapis rouge
    px(cx - 12, yb, 24, 1, E.marbleL); px(cx - 14, yb + 1, 28, 1, E.marbleR);
    px(cx - 3, yb - 3, 6, 5, E.carpet);
    // mât + drapeau tricolore
    px(cx, yb - ph - 26, 1, 16, '#8a8f98');
    px(cx + 1, yb - ph - 26, 3, 6, E.blue); px(cx + 4, yb - ph - 26, 3, 6, E.white); px(cx + 7, yb - ph - 26, 3, 6, E.red);
    px(cx, yb - ph - 27, 1, 1, E.gold);
    return { x0: x0 - 4, y0: yb - ph - 28, x1: x0 + pw + 4, y1: yb + 3 };
  }
  // Grille d'honneur dorée avec portail central.
  function elyFence(yy, W, cx) {
    for (let x = 2; x < W - 2; x++) {
      if (Math.abs(x - cx) < 9) continue;
      if (x % 2 === 0) { px(x, yy - 6, 1, 6, '#2b2b30'); px(x, yy - 7, 1, 1, E.gold); }
    }
    px(2, yy - 5, Math.max(0, cx - 11), 1, '#2b2b30'); px(cx + 9, yy - 5, W - cx - 11, 1, '#2b2b30');
    [cx - 11, cx + 8].forEach(x => { px(x, yy - 9, 3, 9, E.stone); px(x, yy - 10, 3, 1, E.gold); px(x + 1, yy - 12, 1, 2, E.goldLt); });
  }
  function elyTopiary(x, y) {          // if taillé en cône, dans une caisse de Versailles
    diamond(x + 1, y, 4, 'rgba(30,40,20,.3)');
    px(x - 2, y - 3, 5, 3, E.white); px(x - 2, y - 3, 5, 1, E.hedgeDk); px(x - 2, y - 1, 1, 1, E.hedgeDk); px(x + 2, y - 1, 1, 1, E.hedgeDk);
    for (let l = 0; l < 5; l++) { const w = 3 - Math.floor(l * 0.6); px(x - w, y - 5 - l * 2, w * 2 + 1, 2, E.hedge); px(x - w, y - 5 - l * 2, Math.max(1, w), 1, E.hedgeHi); }
    px(x, y - 15, 1, 1, E.hedgeHi);
  }
  function elyBall(x, y) {             // boule de buis
    diamond(x + 1, y, 3, 'rgba(30,40,20,.3)');
    stamp(x, y - 3, 3, E.hedgeDk); stamp(x - 0.5, y - 3.5, 2, E.hedge); px(x - 1, y - 5, 1, 1, E.hedgeHi);
  }
  function elyFountain(x, y) {
    diamond(x, y, 9, E.marbleR); diamond(x, y - 1, 8, E.marble); diamond(x, y - 1, 6, C.waterDk); diamond(x - 1, y - 2, 5, C.water);
    px(x - 1, y - 9, 2, 8, E.marbleL); px(x - 3, y - 9, 6, 1, E.marble);
    px(x, y - 13, 1, 4, C.waterHi); px(x - 2, y - 11, 1, 2, C.waterHi); px(x + 2, y - 11, 1, 2, C.waterHi); px(x, y - 14, 1, 1, E.white);
    px(x - 4, y - 3, 2, 1, C.waterHi); px(x + 3, y - 2, 2, 1, C.waterHi);
  }
  function elyLamp(x, y) {
    diamond(x, y, 2, 'rgba(30,30,30,.3)');
    px(x, y - 11, 1, 11, '#1f2126'); px(x - 1, y - 1, 3, 1, '#1f2126');
    px(x - 1, y - 14, 3, 3, E.goldLt); px(x - 1, y - 15, 3, 1, E.goldDk); px(x, y - 16, 1, 1, E.gold);
    px(x - 2, y - 13, 1, 1, 'rgba(255,230,140,.6)'); px(x + 2, y - 13, 1, 1, 'rgba(255,230,140,.6)');
  }
  function elyGuard(x, y) {            // garde républicain (casque doré, plumet rouge)
    diamond(x, y, 2, 'rgba(30,30,30,.3)');
    px(x - 1, y - 1, 3, 1, E.boot);
    px(x - 1, y - 4, 3, 3, E.white);
    px(x - 1, y - 8, 3, 4, E.tunic); px(x - 2, y - 7, 1, 3, E.tunic); px(x + 2, y - 7, 1, 3, E.tunic);
    px(x - 1, y - 6, 3, 1, E.gold);
    px(x, y - 9, 1, 1, E.skin);
    px(x - 1, y - 11, 3, 2, E.gold); px(x, y - 13, 1, 2, E.red);
    px(x + 2, y - 13, 1, 9, '#c9ccd2');                                           // sabre au clair
  }
  function elyFlag(x, y) {
    px(x, y - 16, 1, 16, '#8a8f98'); px(x, y - 17, 1, 1, E.gold);
    px(x + 1, y - 16, 2, 5, E.blue); px(x + 3, y - 16, 2, 5, E.white); px(x + 5, y - 16, 2, 5, E.red);
  }
  function elyParterre(x, y, r) {      // massif tricolore
    diamond(x, y, 7, E.hedgeDk); diamond(x, y - 1, 6, E.lawn);
    const cols = [E.blue, E.white, E.red];
    for (let i = -4; i <= 4; i++) for (let j = -1; j <= 1; j++) if (r() < 0.8) px(x + i, y - 1 + j, 1, 1, cols[Math.min(2, Math.floor((i + 5) / 3.4))]);
  }
  function elyStatue(x, y) {
    diamond(x + 1, y, 4, 'rgba(30,30,30,.3)');
    px(x - 3, y - 5, 6, 5, E.marbleR); px(x - 3, y - 5, 6, 1, E.marble);
    px(x - 1, y - 12, 3, 7, E.marble); px(x - 2, y - 10, 1, 3, E.marbleL); px(x + 2, y - 11, 1, 2, E.marbleL);
    px(x - 1, y - 14, 2, 2, E.marbleLt);
  }
  function elyStanchion(x, y) {        // poteau doré de cordon
    px(x, y - 4, 1, 4, E.gold); px(x - 1, y - 5, 3, 1, E.goldLt); px(x - 1, y, 3, 1, E.goldDk);
  }

  function renderElysee(ctx) {
    const { W, H, pts, samples, r, mark, markHard, free, oy, palaceY } = ctx;
    elyGround(W, H, r);
    // pelouses à la française le long des bords (sous tout le reste)
    for (let y = Math.round(palaceY + 14); y < H - 10; y += 46) {
      const h = 36;
      elyLawn(2, y, Math.round(W * 0.2), h, r);
      elyLawn(Math.round(W * 0.8) - 2, y, Math.round(W * 0.2), h, r);
    }
    // tapis rouge : du perron jusqu'à la 1re case, puis le long de la frise
    const cx = Math.round(W / 2);
    const lead = [];
    if (pts.length) {
      const a = { x: cx, y: palaceY + 2 }, b = pts[0], n = Math.max(4, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) * 1.5));
      for (let s = 0; s <= n; s++) lead.push({ x: a.x + (b.x - a.x) * s / n, y: a.y + (b.y - a.y) * s / n, done: true });
    }
    const all = lead.concat(samples);
    all.forEach(p => markHard(p.x - 7, p.y - 6, p.x + 7, p.y + 6));
    elySkyAndGrass(W, palaceY - 16, palaceY + 15, r);   // ciel derrière le Palais, herbe à ses pieds
    const pal = elyPalace(cx, palaceY, W, r);
    markHard(pal.x0, pal.y0, pal.x1, pal.y1 + 12);
    elyFence(palaceY + 14, W, cx);
    markHard(0, palaceY + 4, W, palaceY + 16);
    elyCarpet(all);

    const items = [];
    const place = (x0, y0, x1, y1, item) => { if (!free(x0, y0, x1, y1)) return false; mark(x0, y0, x1, y1); items.push(item); return true; };
    // cordons dorés + gardes le long du tapis
    all.forEach((p, i) => {
      if (i % 9 || i < 4) return;
      const q = all[Math.min(all.length - 1, i + 1)], dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1;
      const nx = -dy / L, ny = dx / L;
      [1, -1].forEach(sg => {
        const x = Math.round(p.x + nx * 9 * sg), y = Math.round(p.y + ny * 9 * sg);
        if (i % 45 === 0) place(x - 3, y - 14, x + 3, y + 1, { y, f: () => elyGuard(x, y) });
        else place(x - 1, y - 5, x + 1, y + 1, { y, f: () => elyStanchion(x, y) });
      });
    });
    // jardins : fontaines, statues, massifs, lanternes, ifs, boules de buis, drapeaux
    for (let y = Math.round(palaceY + 24); y < H; y += 8) {
      for (let x = 6; x < W; x += 9) {
        const jx = Math.round(x + (r() - 0.5) * 5), jy = Math.round(y + (r() - 0.5) * 4), k = r();
        if (k < 0.012) place(jx - 10, jy - 15, jx + 10, jy + 5, { y: jy, f: () => elyFountain(jx, jy) });
        else if (k < 0.03) place(jx - 4, jy - 15, jx + 4, jy + 1, { y: jy, f: () => elyStatue(jx, jy) });
        else if (k < 0.07) place(jx - 8, jy - 4, jx + 8, jy + 4, { y: jy - 40, f: () => elyParterre(jx, jy, r) });
        else if (k < 0.11) place(jx - 2, jy - 17, jx + 2, jy + 1, { y: jy, f: () => elyLamp(jx, jy) });
        else if (k < 0.2)  place(jx - 3, jy - 16, jx + 3, jy + 1, { y: jy, f: () => elyTopiary(jx, jy) });
        else if (k < 0.3)  place(jx - 3, jy - 7, jx + 3, jy + 1, { y: jy, f: () => elyBall(jx, jy) });
        else if (k < 0.315) place(jx - 1, jy - 17, jx + 8, jy + 1, { y: jy, f: () => elyFlag(jx, jy) });
      }
    }
    items.sort((a, b) => a.y - b.y).forEach(i => i.f());
    pts.forEach(p => elySlab(p.x, p.y, p.reached));
  }

  /* ---------- placement ---------- */
  function render(opts) {
    const padTop = Math.max(0, opts.padTop || 0), padBottom = Math.max(0, opts.padBottom || 0);
    const Wc = Math.max(200, opts.width), Hc = Math.max(200, opts.height) + padTop + padBottom;
    const W = Math.ceil(Wc / PX), H = Math.ceil(Hc / PX);
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    canvas.className = 'tl-scenery';
    canvas.style.height = Hc + 'px';
    canvas.style.top = (-padTop) + 'px';   // déborde dans les marges de la page → plus de vert uni
    BW = W; BH = H; buf = new Uint8ClampedArray(W * H * 4);
    const r = rng(opts.seed || 1);

    const oy = padTop / PX;
    const pts = opts.points.map(p => ({ x: p.xPct / 100 * W, y: p.y / PX + oy, done: p.done, reached: p.reached !== false }));
    const elysee = opts.theme === 'elysee';
    if (!elysee) drawGrass(W, H, r);
    const samples = roadSamples(pts);

    // grille d'occupation (cases de 4 px logiques) : route, cases, étiquettes, monuments
    const G = 4, gw = Math.ceil(W / G), gh = Math.ceil(H / G);
    const occ = new Uint8Array(gw * gh);
    const hard = new Uint8Array(gw * gh);     // cases + libellés + monuments : jamais recouverts
    const hardRoad = new Uint8Array(gw * gh); // la route : seuls les petits/moyens bâtiments peuvent la masquer en partie
    const tallG = new Uint8Array(gw * gh);    // silhouettes des tours : deux tours ne se superposent jamais
    const mark = (x0, y0, x1, y1, grid) => {
      grid = grid || occ;
      for (let gy = Math.max(0, Math.floor(y0 / G)); gy <= Math.min(gh - 1, Math.floor(y1 / G)); gy++)
        for (let gx = Math.max(0, Math.floor(x0 / G)); gx <= Math.min(gw - 1, Math.floor(x1 / G)); gx++) grid[gy * gw + gx] = 1;
    };
    const markHard = (x0, y0, x1, y1, grid) => { mark(x0, y0, x1, y1); mark(x0, y0, x1, y1, grid || hard); };
    const clearOf = (x0, y0, x1, y1, grid) => {   // la zone (hauteur comprise) ne touche pas la grille donnée
      grid = grid || hard;
      x0 = Math.max(0, x0); x1 = Math.min(W - 1, x1); y0 = Math.max(0, y0);
      for (let gy = Math.floor(y0 / G); gy <= Math.min(gh - 1, Math.floor(y1 / G)); gy++)
        for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) if (grid[gy * gw + gx]) return false;
      return true;
    };
    const free = (x0, y0, x1, y1, edgeOK) => {
      if (edgeOK) { x0 = Math.max(0, x0); x1 = Math.min(W - 1, x1); }   // peut déborder de l'écran (montagnes, lacs)
      if (x0 < 1 || x1 > W - 1 || y0 < 1 || y1 > H - 1) return false;
      for (let gy = Math.floor(y0 / G); gy <= Math.floor(y1 / G); gy++)
        for (let gx = Math.floor(x0 / G); gx <= Math.floor(x1 / G); gx++) if (occ[gy * gw + gx]) return false;
      return true;
    };
    if (elysee) {
      pts.forEach(p => {
        markHard(p.x - 12, p.y - 18, p.x + 12, p.y + 4);
        markHard(p.x - 16, p.y - 4, p.x + 16, p.y + 15);
        markHard(p.x - 40, p.y + 14, p.x + 40, p.y + 22);
      });
      markHard(0, 0, W, oy + 66);   // en-tête (carte du jour) : on n'y dessine rien par-dessus
      renderElysee({ W, H, pts, samples, r, mark, markHard, free, oy, palaceY: Math.round((opts.palaceY || 150) / PX + oy) });
      canvas.getContext('2d').putImageData(new ImageData(buf, W, H), 0, 0);
      buf = null;
      return canvas;
    }
    samples.forEach(p => markHard(p.x - 5, p.y - 5, p.x + 5, p.y + 5, hardRoad));   // bâtiments au ras de la chaussée
    pts.forEach(p => {                                  // au plus juste (unités logiques, cf. CSS -20px / libellé +32px)
      markHard(p.x - 12, p.y - 18, p.x + 12, p.y + 4);  // la case
      markHard(p.x - 16, p.y - 4, p.x + 16, p.y + 15);  // le socle
      markHard(p.x - 34, p.y + 14, p.x + 34, p.y + 22); // le libellé « J-xx · … »
    });
    (opts.exclude || []).forEach(e => markHard(e.x0 / PX, e.y0 / PX + oy, e.x1 / PX, e.y1 / PX + oy));

    // biomes le long de la frise : village/champs au départ, Paris à l'arrivée
    const yEnd = pts.length ? pts[pts.length - 1].y : H;
    const yStart = pts.length ? pts[0].y : 0;
    const bands = [];
    const BIOMES = ['fields', 'forest', 'lake', 'mountain', 'village', 'mountain', 'forest', 'mountain', 'fields', 'lake'];
    for (let y = 0; y < H; y += 110 + Math.floor(r() * 90)) bands.push({ y, b: BIOMES[Math.floor(r() * BIOMES.length)] });
    const progressAt = (y) => (y - yStart) / Math.max(1, yEnd - yStart);
    // Urbanisation PROGRESSIVE : 0 jusqu'à ~35 % de la campagne, puis monte jusqu'à 1 au scrutin.
    // opts.rural (maquette « tournée des maires ») : campagne du début à la fin, pas de Paris.
    const urbanAt = opts.rural ? () => 0 : (y) => { const u = Math.max(0, Math.min(1, (progressAt(y) - 0.35) / 0.6)); return Math.pow(u, 1.25); };
    const biomeAt = (y) => {
      if (progressAt(y) < 0.06) return 'village';
      let b = bands[0].b; for (const bd of bands) if (bd.y <= y) b = bd.b; return b;
    };

    // Sol de ville : dalles pavées de plus en plus nombreuses (presque plus d'herbe à la fin).
    {
      const tw = 16, th = 8;
      for (let row = -1; row * (th / 2) < H + th; row++) {
        const cy = row * (th / 2), u = urbanAt(cy);
        const pPave = Math.max(0, (u - 0.25) / 0.75) * 0.97;
        if (pPave <= 0) continue;
        for (let col = -1; col * tw < W + tw; col++) {
          const cx = col * tw + (row % 2 ? tw / 2 : 0);
          if (r() < pPave) paveTile(cx, cy, tw / 2);
        }
      }
    }

    const items = [];
    const place = (x0, y0, x1, y1, item, edgeOK) => { if (!free(x0, y0, x1, y1, edgeOK)) return false; mark(x0, y0, x1, y1); items.push(item); return true; };
    // Décor du thème (theme/skin.js → GAME_SKIN.timeline) : outils de dessin en unités logiques
    const SK = (window.GAME_SKIN && window.GAME_SKIN.timeline) || {};
    const kit = { px, diamond, stamp, shadow, isoBox, isoBand, isoWindows, pine, oak, C, W, H };
    // 0) grands repères du thème, posés une fois chacun à une étape de la frise (at : 0 = 1re case, 1 = dernière),
    //    du côté de la route où ils tiennent, sans jamais couvrir la route, une case ni un libellé.
    if (!opts.rural && pts.length > 1) (SK.landmarks || []).forEach((lm) => {
      const w = lm.w || 30, h = lm.h || 20, yAt = yStart + Math.max(0, Math.min(1, lm.at || 0)) * (yEnd - yStart);
      const xs = [W * 0.8, W * 0.88, W - w / 2 + 6, W * 0.2, W * 0.12, w / 2 - 6];   // à droite d'abord : la colonne de boutons est à gauche
      for (const dy of [0, 10, -10, 20, -20, 32, -32, 46, -46, 60, -60]) {
        const yb = yAt + dy;
        const cx = xs.find(x => clearOf(x - w / 2, yb - h, x + w / 2, yb + 2) && clearOf(x - w / 2, yb - h, x + w / 2, yb + 2, hardRoad));
        if (cx === undefined) continue;
        markHard(cx - w / 2, yb - h, cx + w / 2, yb + 2);
        items.push({ y: yb, f: () => lm.draw(kit, cx, yb, r) });
        return;
      }
    });
    // 1) grandes pièces (montagnes, lacs, champs) : disparaissent avec l'urbanisation
    for (let y = 8; y < H; y += 14) {
      for (let x = 6; x < W; x += 16) {
        const jx = x + (r() - 0.5) * 10, jy = y + (r() - 0.5) * 8;
        const b = biomeAt(jy), u = urbanAt(jy), edge = jx < W * 0.24 || jx > W * 0.76, k = r();
        if (r() < u * 1.3) continue;
        if ((b === 'mountain' && edge && k < 0.7) || (b === 'forest' && edge && k < 0.18)) {
          const w = 16 + Math.floor(r() * 14);
          const mx = jx < W / 2 ? Math.min(jx, W * 0.1) : Math.max(jx, W * 0.9);
          place(mx - w - 1, jy - w * 1.1, mx + w + 1, jy + 1, { y: jy, f: () => mountain(mx, jy, w, r) }, true);
        } else if (b === 'lake' && edge && k < 0.5) {
          const w = 12 + Math.floor(r() * 10);
          const lx = jx < W / 2 ? Math.min(jx, W * 0.12) : Math.max(jx, W * 0.88);
          place(lx - w - 2, jy - w / 2 - 2, lx + w + 2, jy + w / 2 + 2, { y: jy - 50, f: () => pond(lx, jy, w) }, true);
        } else if ((b === 'fields' && k < 0.5) || (b === 'village' && k < 0.18)) {
          const w = 7 + Math.floor(r() * 5);
          place(jx - w - 1, jy - w / 2 - 1, jx + w + 1, jy + w / 2 + 1, { y: jy - 50, f: () => field(jx, jy, w, r) });
        }
      }
    }
    // 2) VILLE en grille isométrique : chaque bâtiment ne réserve que son EMPRISE au sol
    //    (losange), les étages se chevauchent d'arrière en avant comme une vraie vue iso.
    //    Avenues en diagonale pour la lisibilité. Densité / hauteur selon l'urbanisation.
    for (let row = 0; row * 3 < H + 12; row++) {
      const y = row * 3 + 2;
      for (let col = -1; col * 12 < W + 12; col++) {
        const x = col * 12 + (row % 2 ? 6 : 0);   // pavage serré : on ne voit presque plus le sol
        const u = urbanAt(y);
        if (u <= 0.02) continue;
        const diag = (col * 2 + (row % 2) - row), diag2 = (col * 2 + (row % 2) + row);
        // avenues en diagonale : de plus en plus rares vers le centre-ville
        const av = u > 0.8 ? 18 : 10;
        if (u > 0.35 && (((diag % av) + av) % av === 0 || (u < 0.8 && ((diag2 % 14) + 14) % 14 === 0))) continue;
        if (r() > Math.min(0.99, 0.05 + u * 1.35)) continue;
        const v = r();
        if (u < 0.5 && !free(x - 5, y - 2, x + 5, y + 2)) continue;   // périphérie : lacs / champs / montagnes
        // emprise au sol : jamais sur la route ni sur une case / un monument
        if (!clearOf(x - 4, y - 2, x + 4, y + 2, hardRoad) || !clearOf(x - 4, y - 2, x + 4, y + 2)) continue;
        const nearRoad = !clearOf(x - 7, y - 26, x + 7, y + 3, hardRoad);
        // tours : rares, espacées (silhouettes jamais superposées), jamais devant la route
        const towerP = u > 0.5 ? (u - 0.5) * 0.9 : 0;
        if (!nearRoad && v < towerP && clearOf(x - 7, y - 48, x + 7, y + 3) && clearOf(x - 8, y - 46, x + 8, y + 3, tallG)) {
          mark(x - 8, y - 46, x + 8, y + 3, tallG);
          mark(x - 6, y - 3, x + 6, y + 3); items.push({ y, f: () => tower(x, y, r, u) });
          continue;
        }
        // immeubles moyens (haussmanniens) partout, y compris en bord de route (ils peuvent
        // masquer un peu la chaussée derrière eux, comme une vraie rue) ; jamais une case.
        let f = null;
        const bld = (SK.building && SK.building(kit, x, y, r, u)) || pickBuilding(x, y, r, u);   // le thème peut fournir ses bâtiments ({ h, draw })
        if (clearOf(x - 7, y - bld.h, x + 7, y + 3)) f = bld.draw;
        else { const low = pickBuilding(x, y, r, 0); if (low.h <= 16 && clearOf(x - 7, y - low.h, x + 7, y + 3)) f = low.draw; }
        if (!f && u > 0.3 && clearOf(x - 7, y - 8, x + 7, y + 3)) f = () => tower(x, y, r, u, 3 + Math.floor(r() * 2));
        if (!f && u > 0.3) { const flat = !clearOf(x - 6, y - 11, x + 6, y + 2); f = () => streetProp(x, y, r, flat); }   // mobilier urbain bas
        if (!f) continue;
        mark(x - 6, y - 3, x + 6, y + 3);
        items.push({ y, f });
      }
    }
    // villages de campagne (début de frise)
    for (let y = 5; y < H; y += 6) {
      for (let x = 4; x < W; x += 8) {
        const jx = x + (r() - 0.5) * 3, jy = y + (r() - 0.5) * 2;
        if (urbanAt(jy) > 0.02) continue;
        if (biomeAt(jy) === 'village' && r() < 0.4) place(jx - 6, jy - 13, jx + 6, jy + 3, { y: jy, f: SK.village ? () => SK.village(kit, jx, jy, r) : () => house(jx, jy, r, false, false) });
      }
    }
    // 3) arbres : forêts à la campagne, quelques arbres d'alignement en ville
    for (let y = 4; y < H; y += 6) {
      for (let x = 3; x < W; x += 7) {
        const jx = x + (r() - 0.5) * 5, jy = y + (r() - 0.5) * 4;
        const b = biomeAt(jy), u = urbanAt(jy), k = r();
        let dens = b === 'forest' ? 0.62 : b === 'mountain' ? 0.32 : b === 'lake' ? 0.22 : b === 'village' ? 0.1 : 0.07;
        dens = dens * (1 - u) + 0.04 * u;
        if (k < dens) {
          const s = Math.floor(r() * 2);
          const isPine = u < 0.3 && (b === 'mountain' || (b === 'forest' && r() < 0.6));
          place(jx - 4, jy - 12, jx + 4, jy + 2, { y: jy, f: isPine ? () => pine(jx, jy, s) : () => oak(jx, jy, s) });
        }
      }
    }

    // ordre de profondeur isométrique : du haut vers le bas
    drawRoad(samples, r);
    items.sort((a, b) => a.y - b.y).forEach(i => i.f());
    pts.forEach(p => drawSlab(p.x, p.y, p.reached));
    canvas.getContext('2d').putImageData(new ImageData(buf, W, H), 0, 0);
    buf = null;
    return canvas;
  }

  // Cache PAR THÈME (campagne / Élysée) : même frise (taille, cases, progression) → même
  // canvas, pas de redessin. Passer d'une frise à l'autre ne jette plus le décor de l'autre.
  const caches = new Map();   // theme → { key, canvas, sk }
  const slot = (opts) => { const t = opts.theme || ''; if (!caches.has(t)) caches.set(t, { key: '', canvas: null, sk: '' }); return caches.get(t); };
  /* Décor « prolongé » vers le bas (opts.overBottom px) : on dessine plus bas que la page, mais on
     ne met dans la page qu'un canvas ROGNÉ (sinon la zone à faire défiler s'allongerait). L'image
     complète reste accessible via canvas.__full (copie placée derrière la frise, vue quand on la tire). */
  function renderOver(opts) {
    const over = Math.max(0, Math.round(opts.overBottom || 0));
    if (!over) return render(opts);
    const full = render(Object.assign({}, opts, { padBottom: (opts.padBottom || 0) + over }));
    const fullCss = parseFloat(full.style.height), k = fullCss / full.height;   // px CSS par pixel du décor
    const rows = Math.max(1, full.height - Math.floor(over / k));
    const crop = document.createElement('canvas');
    crop.width = full.width; crop.height = rows; crop.className = full.className;
    crop.getContext('2d').drawImage(full, 0, 0);
    crop.style.top = full.style.top; crop.style.height = (rows * k) + 'px';
    crop.__full = full;
    return crop;
  }
  const fullKey = (opts) => [opts.overBottom || 0, opts.theme || '', opts.rural ? 'rural' : '', opts.width, opts.height, opts.padTop, opts.padBottom, opts.seed, opts.points.map(p => Math.round(p.xPct) + ':' + Math.round(p.y) + (p.done ? 'd' : '') + (p.reached ? 'r' : '')).join(','), JSON.stringify(opts.exclude || [])].join('|');
  const sizeKeyOf = (opts) => [opts.overBottom || 0, opts.theme || '', opts.width, opts.height, opts.padTop, opts.padBottom, opts.seed].join('|');
  function get(opts) {
    const c = slot(opts), key = fullKey(opts);
    if (key === c.key && c.canvas) return c.canvas;
    c.canvas = renderOver(opts); c.key = key; c.sk = sizeKeyOf(opts);
    return c.canvas;
  }

  // Version NON BLOQUANTE : si le décor est en cache → tout de suite. Sinon on renvoie
  // l'ancien décor (même taille) pour ne pas figer l'affichage de la page, et le nouveau
  // est calculé juste après (onReady le met en place).
  let pendingT = 0;
  function getOrSchedule(opts, onReady) {
    const c = slot(opts), key = fullKey(opts), sk = sizeKeyOf(opts);
    if (key === c.key && c.canvas) return c.canvas;
    const stale = (c.canvas && sk === c.sk) ? c.canvas : null;
    clearTimeout(pendingT);
    pendingT = setTimeout(() => {
      const fresh = renderOver(opts);
      c.canvas = fresh; c.key = key; c.sk = sk;
      try { onReady(fresh); } catch (_) {}
    }, 30);
    return stale;
  }

  return { get, getOrSchedule, PX };
})();
