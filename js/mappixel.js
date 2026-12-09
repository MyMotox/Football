/* ===========================================================
   CARTE DE FRANCE en 8-bit : habillage seul.
   Le SVG d'origine reste la SOURCE DE VÉRITÉ (départements, couleurs posées par
   colorOneDep, taps, zoom). Ses tracés deviennent transparents et on dessine
   DESSOUS une version pixel art : chaque département converti en blocs, frontières
   et côtes assombries, mer en pixels (fond marin, hauts-fonds, écume, vagues).
   Redessiné automatiquement à chaque changement de couleur.
   =========================================================== */
window.MapPixel = (() => {
  const B = 5;          // taille d'un bloc, en unités du viewBox (1200 × 1052) ≈ 1,6 px écran sur mobile
  const UP = 5;         // facteur d'agrandissement de l'image finale (≈ 1200 px : léger, assez net)
  const DEFAULT_FILL = '#aecbf0';

  let svg = null, img = null, cols = 0, rows = 0, owner = null, deps = [], pending = 0, lastUrl = null, gen = 0;

  const hex = (c) => {
    c = String(c || '').trim();
    let m = c.match(/^#([0-9a-f]{6})$/i);
    if (m) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
    m = c.match(/^#([0-9a-f]{3})$/i);
    if (m) return m[1].split('').map(h => parseInt(h + h, 16));
    m = c.match(/rgba?\(([^)]+)\)/i);
    if (m) { const p = m[1].split(',').map(v => parseFloat(v)); return [p[0] | 0, p[1] | 0, p[2] | 0]; }
    return hex(DEFAULT_FILL);
  };
  const shade = (rgb, f) => rgb.map(v => Math.max(0, Math.min(255, Math.round(v * f))));

  // 1) Carte d'appartenance des blocs (calculée une seule fois) : quel département couvre chaque bloc.
  function buildOwnership() {
    const vb = (svg.getAttribute('viewBox') || '0 0 1200 1052').split(/\s+/).map(Number);
    cols = Math.ceil(vb[2] / B); rows = Math.ceil(vb[3] / B);
    owner = new Int16Array(cols * rows);   // 0 = mer, k = département k-1
    const ctx = document.createElement('canvas').getContext('2d');
    deps = [...svg.querySelectorAll('path.dep')];
    const toUser = (p) => {   // matrice « repère du tracé → repère du SVG » (translate, scale des encarts…)
      const a = p.getScreenCTM(), b = svg.getScreenCTM();
      return (a && b) ? DOMMatrix.fromMatrix(b).inverse().multiply(DOMMatrix.fromMatrix(a)) : new DOMMatrix();
    };
    deps.forEach((p, k) => {
      let bb; try { bb = p.getBBox(); } catch (_) { return; }
      const M = toUser(p), Mi = M.inverse();
      const corners = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]
        .map(([x, y]) => M.transformPoint(new DOMPoint(x, y)));
      const xs = corners.map(c => c.x), ys = corners.map(c => c.y);
      const path = new Path2D(p.getAttribute('d'));
      const i0 = Math.max(0, Math.floor(Math.min(...xs) / B)), i1 = Math.min(cols - 1, Math.ceil(Math.max(...xs) / B));
      const j0 = Math.max(0, Math.floor(Math.min(...ys) / B)), j1 = Math.min(rows - 1, Math.ceil(Math.max(...ys) / B));
      let n = 0;
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const q = Mi.transformPoint(new DOMPoint((i + 0.5) * B, (j + 0.5) * B));
        if (ctx.isPointInPath(path, q.x, q.y)) { owner[j * cols + i] = k + 1; n++; }
      }
      // tout petit département : au moins un pixel, au centre de sa zone
      if (!n) owner[Math.min(rows - 1, Math.floor((Math.min(...ys) + Math.max(...ys)) / 2 / B)) * cols + Math.min(cols - 1, Math.floor((Math.min(...xs) + Math.max(...xs)) / 2 / B))] = k + 1;
    });
    // Bouche les « trous » d'un bloc entre deux départements (sinon points bleus dans les terres).
    const fix = owner.slice();
    for (let j = 1; j < rows - 1; j++) for (let i = 1; i < cols - 1; i++) {
      const idx = j * cols + i; if (owner[idx]) continue;
      const n = [owner[idx - 1], owner[idx + 1], owner[idx - cols], owner[idx + cols]].filter(Boolean);
      if (n.length >= 3) fix[idx] = n[0];
    }
    owner = fix;
  }

  // 2) Rendu pixel (à chaque changement de couleur).
  function render() {
    pending = 0;
    if (!svg || !owner || !img) return;
    const fillOf = (p) => {
      if (p.dataset.inset) { const o = svg.querySelector(`path.dep[data-code="${p.getAttribute('data-code')}"]:not([data-inset])`); return (o && o.style.fill) || DEFAULT_FILL; }
      return p.style.fill || DEFAULT_FILL;
    };
    const colors = deps.map(p => hex(fillOf(p)));
    const size = new Int32Array(deps.length + 1);
    for (let n = 0; n < owner.length; n++) size[owner[n]]++;
    const c = document.createElement('canvas'); c.width = cols; c.height = rows;
    const ctx = c.getContext('2d');
    const im = ctx.createImageData(cols, rows), d = im.data;
    const at = (i, j) => (i < 0 || j < 0 || i >= cols || j >= rows) ? 0 : owner[j * cols + i];
    // distance (en blocs) à la terre la plus proche, pour les hauts-fonds (calcul approché, 3 passes)
    const near = new Uint8Array(cols * rows);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (at(i, j)) continue;
      let dmin = 9;
      for (let dj = -3; dj <= 3 && dmin > 1; dj++) for (let di = -3; di <= 3; di++) {
        if (at(i + di, j + dj)) { const dd = Math.max(Math.abs(di), Math.abs(dj)); if (dd < dmin) dmin = dd; }
      }
      near[j * cols + i] = dmin;
    }
    const DEEP = hex('#2a6fb8'), DEEP2 = hex('#2f78c4'), MID = hex('#3a88d6'), SHALLOW = hex('#5aa6e6'), FOAM = hex('#bfe6ff'), WAVE = hex('#8ccaf5');
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const o = owner[j * cols + i], q = (j * cols + i) * 4;
      let rgb;
      if (!o) {
        const n = near[j * cols + i];
        if (n === 1) rgb = FOAM;
        else if (n === 2) rgb = SHALLOW;
        else if (n === 3) rgb = MID;
        else {
          rgb = ((i + j) % 2) ? DEEP : DEEP2;                                     // trame 8-bit
          if (((i * 7 + j * 13) % 97) === 0 || ((i * 7 + j * 13) % 97) === 1) rgb = WAVE;   // petites vagues
        }
      } else {
        const base = colors[o - 1];
        const small = size[o] < 40;                                                // Paris & petite couronne…
        const nb = [at(i - 1, j), at(i + 1, j), at(i, j - 1), at(i, j + 1)];
        if (nb.some(v => v === 0)) rgb = shade(base, small ? 0.8 : 0.6);            // côte : contour sombre
        // frontière d'UN SEUL côté (voisin de droite / du bas) → trait d'1 bloc, pas 2
        else if (!small && ((at(i + 1, j) && at(i + 1, j) !== o) || (at(i, j + 1) && at(i, j + 1) !== o))) rgb = shade(base, 0.7);
        else if (small) rgb = base;                                                // tout petit : couleur pleine
        else if (at(i - 1, j - 1) !== o) rgb = shade(base, 1.1);                   // reflet en haut à gauche
        else rgb = ((i + j) % 2) ? base : shade(base, 0.96);                        // léger tramage
      }
      d[q] = rgb[0]; d[q + 1] = rgb[1]; d[q + 2] = rgb[2]; d[q + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    // agrandissement sans lissage → vrais gros pixels, nets même zoomés
    const big = document.createElement('canvas'); big.width = cols * UP; big.height = rows * UP;
    const bctx = big.getContext('2d'); bctx.imageSmoothingEnabled = false;
    bctx.drawImage(c, 0, 0, big.width, big.height);
    // encodage ASYNCHRONE (toBlob) : un vote ne fige pas l'écran
    // n° de rendu : un encodage plus ancien qui finit APRÈS un plus récent ne doit pas l'écraser
    const myGen = ++gen;
    const apply = (url) => {
      if (myGen !== gen) { if (url.startsWith('blob:')) URL.revokeObjectURL(url); return; }
      img.setAttribute('href', url);
      if (lastUrl && lastUrl.startsWith('blob:')) URL.revokeObjectURL(lastUrl);
      lastUrl = url;
    };
    if (big.toBlob) big.toBlob(b => { if (b) apply(URL.createObjectURL(b)); }, 'image/png');
    else apply(big.toDataURL('image/png'));
  }

  function schedule() {
    if (pending) return;
    pending = requestAnimationFrame(render);
  }

  // Encart « Paris & petite couronne » : copies agrandies ×5 des départements 75/92/93/94,
  // dans l'Atlantique en haut à gauche. Cliquables (même data-code → même vote).
  const IDF = ['75', '92', '93', '94'], IDF_K = 5, IDF_X = 30, IDF_Y = 16;
  function addParisInset() {
    const NS = 'http://www.w3.org/2000/svg';
    const src = IDF.map(c => svg.querySelector(`path.dep[data-code="${c}"]`)).filter(Boolean);
    if (!src.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    src.forEach(p => { const b = p.getBBox(); x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); });
    const pad = 3; x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const w = (x1 - x0) * IDF_K, h = (y1 - y0) * IDF_K;
    const g = document.createElementNS(NS, 'g');
    g.setAttribute('class', 'idf-inset');
    g.setAttribute('transform', `translate(${IDF_X},${IDF_Y}) scale(${IDF_K}) translate(${-x0},${-y0})`);
    src.forEach(p => { const c = p.cloneNode(false); c.removeAttribute('id'); c.dataset.inset = '1'; g.appendChild(c); });
    svg.appendChild(g);
    const frame = document.createElementNS(NS, 'rect');
    frame.setAttribute('class', 'inset-box idf-box'); frame.setAttribute('x', IDF_X - 6); frame.setAttribute('y', IDF_Y - 6);
    frame.setAttribute('width', w + 12); frame.setAttribute('height', h + 12); frame.setAttribute('rx', 4);
    svg.insertBefore(frame, g);
    const label = document.createElementNS(NS, 'text');
    label.setAttribute('class', 'idf-label'); label.setAttribute('x', IDF_X - 4); label.setAttribute('y', IDF_Y + h + 26);
    label.textContent = 'PARIS & PETITE COURONNE';
    svg.appendChild(label);
  }

  function init(svgEl) {
    if (!svgEl || svgEl === svg) return;
    svg = svgEl;
    try { addParisInset(); } catch (e) { console.warn('[map8bit] encart Paris', e); }
    try { buildOwnership(); } catch (e) { console.warn('[map8bit]', e); svg = null; return; }
    const vb = (svg.getAttribute('viewBox') || '0 0 1200 1052').split(/\s+/).map(Number);
    img = document.createElementNS('http://www.w3.org/2000/svg', 'image');
    img.setAttribute('x', vb[0]); img.setAttribute('y', vb[1]);
    img.setAttribute('width', cols * B); img.setAttribute('height', rows * B);
    img.setAttribute('preserveAspectRatio', 'none');
    img.setAttribute('class', 'map-pixel-img');
    const bg = svg.querySelector('.fr-bg');
    if (bg && bg.nextSibling) svg.insertBefore(img, bg.nextSibling); else svg.insertBefore(img, svg.firstChild);
    svg.classList.add('map-8bit');
    render();
  }

  return { init, render: schedule };
})();
