/* =========================================================
   BARRE DU BAS (style Clash Royale, en pixel art)
   5 onglets : Débat · Carte · Campagne (gros, au centre) · La Place · Multijoueur
   (icônes / libellés surchargeables par le thème ; Carte et Multi masqués si la fonction est coupée).
   Les icônes sont dessinées ici en pixel art (grilles 16×16 → SVG net, pas d'emoji).
   Chaque écran a son <nav class="navbar" data-nav="…"> (onglet actif) rempli au démarrage.
   ========================================================= */
window.NavBar = (() => {
  // Palette commune (une lettre = une couleur, « . » = transparent)
  const PAL = {
    K: '#141833', W: '#f6f4ff', w: '#c9cde8', G: '#5fbf4a', g: '#3e8f34', L: '#4aa8ec', Y: '#f3d27a', y: '#c9a44e',
    R: '#e8434b', r: '#a3202b', P: '#ff9aa0', B: '#2f62d8', b: '#1d3f99', S: '#f2c29b', H: '#6b3f23', O: '#ffd23f',
    C: '#efe6cf', c: '#b9ac8a', z: 'rgba(0,0,0,.28)', N: '#2ecc71', n: '#178a48',
    M: '#f4e6c3', m: '#cdb98c', l: '#2f7fc4',
    // Bande de l'icône « campagne » : couleurs du thème (theme.js → hq.flag)
    X: '#1d3f99', Q: '#f6f4ff', V: '#e8434b',
  };
  const ICONS = {
    // Gant de boxe (débat contre l'IA)
    debat: [
      '................',
      '....KKKKKK......',
      '...KRRRRRRKK....',
      '..KRPPRRRRRRK...',
      '..KRPRRRRRRRRK..',
      '.KRRRRRRRRRRRK..',
      '.KRRKKKKRRRRRK..',
      '.KRRRRRRKRRRrK..',
      '.KRRRRRRKRRrrK..',
      '..KrRRRRRRrrK...',
      '...KrrrrrrrK....',
      '...KWWWWWWWK....',
      '...KWwWWWwWK....',
      '...KWWWWWWWK....',
      '...KKKKKKKKK....',
      '....zzzzzzzz....',
    ],
    // Plan plié en accordéon (3 volets) : rivière, chemin pointillé et croix rouge
    carte: [
      '................',
      '................',
      '.....KKKKKK.....',
      '.KKKKKmmlmKKKKK.',
      '.KMMMKmmlmKMMMK.',
      '.KMGGKmlmmKMMMK.',
      '.KMGGKmlmmKRMRK.',
      '.KMMMKmlmmKMRMK.',
      '.KMMMKlmrmKRMRK.',
      '.KMMRKlmmmKMMMK.',
      '.KMMMKlmmmKMGGK.',
      '.KRMMKlmmmKMGGK.',
      '.KMMMKKKKKKMMMK.',
      '.KKKKK....KKKKK.',
      '..zzzz....zzzz..',
      '................',
    ],
    // Urne + bulletin (campagne)
    campagne: [
      '.....KKKKKK.....',
      '.....KWWWWK.....',
      '.....KWwwWK.....',
      '.....KWWWWK.....',
      '.....KWwwWK.....',
      '..KKKKWWWWKKKK..',
      '..KLLKKKKKKLLK..',
      '..KBBBBBBBBBBK..',
      '..KBBBBBBBBBBK..',
      '..KBBXXQQVVBBK..',
      '..KBBXXQQVVBBK..',
      '..KBBBBBBBBBBK..',
      '..KbbbbbbbbbbK..',
      '..KKKKKKKKKKKK..',
      '...zzzzzzzzzz...',
      '................',
    ],
    // Bâtiment à colonnes (La Place)
    place: [
      '.......KK.......',
      '......KCCK......',
      '....KKCCCCKK....',
      '..KKCCCCCCCCKK..',
      'KKCCCCCCCCCCCCKK',
      'KKKKKKKKKKKKKKKK',
      '.KcCCcCCcCCcCCK.',
      '.KcCCcCCcCCcCCK.',
      '.KcCCcCCcCCcCCK.',
      '.KcCCcCCcCCcCCK.',
      '.KcCCcCCcCCcCCK.',
      'KKKKKKKKKKKKKKKK',
      'KCCCCCCCCCCCCCCK',
      'KKKKKKKKKKKKKKKK',
      '.zzzzzzzzzzzzzz.',
      '................',
    ],
    // Deux joueurs face à face (multijoueur)
    multi: [
      '................',
      '..KKKK....KKKK..',
      '.KHHHHK..KOOOOK.',
      '.KSSSSK..KSSSSK.',
      '.KSKSSK..KSSKSK.',
      '.KSSSSK..KSSSSK.',
      '..KKKK....KKKK..',
      '.KBBBBK..KRRRRK.',
      'KBBBBBBKKRRRRRRK',
      'KBWBBBBKKRRRRWRK',
      'KBBBBBBKKRRRRRRK',
      'KBBBBBBKKRRRRRRK',
      'KKKKKKKKKKKKKKKK',
      '.zzzzzzzzzzzzzz.',
      '................',
      '................',
    ],
    // Combiné de téléphone (appels)
    appel: [
      '................',
      '..KKKK..........',
      '.KNNNNK.........',
      '.KNNNNK.........',
      '.KNNNK..........',
      '.KNNNK..........',
      '.KNNNNK.........',
      '..KNNNNK........',
      '...KNNNNK..KKK..',
      '....KNNNNKKNNNK.',
      '.....KNNNNNNNNK.',
      '......KKnNNNNNK.',
      '........KKKKKK..',
      '................',
      '................',
      '................',
    ],
  };
  const cache = {};
  function svg(name) {
    if (cache[name]) return cache[name];
    const rows = ICONS[name]; if (!rows) return '';
    let rects = '';
    rows.forEach((row, y) => {
      // pixels consécutifs de même couleur → un seul rectangle (SVG plus léger)
      for (let x = 0; x < row.length;) {
        const ch = row[x]; let n = 1;
        while (x + n < row.length && row[x + n] === ch) n++;
        if (ch !== '.' && PAL[ch]) rects += `<rect x="${x}" y="${y}" width="${n}" height="1" fill="${PAL[ch]}"/>`;
        x += n;
      }
    });
    return (cache[name] = `<svg class="px-ico" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`);
  }

  // Thème : icônes 16×16 (mêmes lettres que PAL, + couleurs en plus) et libellés remplaçables
  // (theme/content.js → navbar : { palette, icons: { debat, carte, campagne, place, multi }, labels }).
  const NB = (window.THEME_CONTENT && window.THEME_CONTENT.navbar) || {};
  const HQF = (window.THEME && window.THEME.hq && window.THEME.hq.flag) || [];
  if (HQF.length === 3) Object.assign(PAL, { X: HQF[0], Q: HQF[1], V: HQF[2] });
  Object.assign(PAL, NB.palette || {});
  Object.assign(ICONS, NB.icons || {});
  const FEAT = (window.THEME && window.THEME.features) || {};
  const LBL = NB.labels || {};
  const TABS = [
    { key: 'debat',    action: 'go-debate',      ico: 'debat',    lbl: LBL.debat || '{{Debat}}' },
    { key: 'map',      action: 'go-map',         ico: 'carte',    lbl: LBL.map || L("Carte"), feature: 'map' },
    { key: 'campaign', action: 'go-campaign',    ico: 'campagne', lbl: LBL.campaign || '{{Campagne}}', big: true },
    { key: 'board',    action: 'go-board',       ico: 'place',    lbl: LBL.board || L("La Place") },
    { key: 'multi',    action: 'go-multiplayer', ico: 'multi',    lbl: LBL.multi || 'Multi', feature: 'multiplayer' },
  ].filter(t => !t.feature || FEAT[t.feature] !== false);
  function tabHTML(t, active) {
    const ico = t.ico, lbl = t.lbl;
    return `<button class="nb-tab${t.big ? ' nb-big' : ''}${active ? ' active' : ''}" data-action="${t.action}" aria-label="${lbl}"${active ? ' aria-current="page"' : ''}>`
      + `<span class="nb-ico">${svg(ico)}</span><span class="nb-lbl">${lbl}</span></button>`;
  }
  function render() {
    document.querySelectorAll('nav.navbar').forEach(nav => {
      const cur = nav.dataset.nav || '';
      nav.innerHTML = TABS.map((t, i) => (i ? '<i class="nb-sep" aria-hidden="true"></i>' : '') + tabHTML(t, t.key === cur)).join('');
    });
    document.querySelectorAll('[data-px]').forEach(el => { el.innerHTML = svg(el.dataset.px); });   // autres icônes pixel
  }

  render();
  return { render, svg };
})();

/* Emojis centrés dans les boutons : sur Apple (iPhone/iPad/Mac), en petite taille, la zone
   d'un emoji est plus large que son dessin (~3 px de vide à DROITE à 18 px) → l'emoji paraît
   décalé à gauche. On mesure ce vide sur l'appareil et on le compense (--emo-pad, en em). */
(function emojiNudge() {
  try {
    // Seulement Chrome / Edge sur Mac (moteur Chromium) : sous WebKit (Safari, et TOUS les navigateurs
    // iPhone/iPad, app comprise) l'emoji est déjà centré dans sa zone → le décaler le pousserait à droite.
    const ua = navigator.userAgent;
    if (!/Macintosh/.test(ua) || !/Chrome\/|Chromium\/|Edg\//.test(ua) || /iPhone|iPad|iPod/.test(ua)) return;
    const fs = 18, s = document.createElement('span');
    s.textContent = '🏆'; s.style.cssText = `position:absolute;visibility:hidden;font-size:${fs}px;line-height:1;white-space:nowrap`;
    document.body.appendChild(s); const extra = s.getBoundingClientRect().width - fs; s.remove();
    if (extra > 0.5 && extra < 8) {
      document.documentElement.style.setProperty('--emo-pad', (extra / fs).toFixed(3) + 'em');
      document.documentElement.style.setProperty('--emo-pad-top', '0.1em');   // le dessin est aussi ~1 px trop haut
    }
  } catch (_) {}
})();

/* Sélecteurs à 2-3 choix (.auth-tabs, .mp-switch, .board-sort) : une pastille bleue en relief
   glisse sous le choix actif. Le reste du code ne change rien : il bascule toujours
   .active / .on ; on observe ces classes (et le redimensionnement) pour replacer la pastille. */
(function segmentedThumbs() {
  try {
    const rails = document.querySelectorAll('.auth-tabs, .mp-switch, .board-sort');
    if (!rails.length || !('ResizeObserver' in window)) return;
    const place = (rail, animate) => {
      let th = rail.querySelector(':scope > .seg-thumb');
      if (!th) { th = document.createElement('span'); th.className = 'seg-thumb'; th.setAttribute('aria-hidden', 'true'); rail.prepend(th); }
      const a = [...rail.children].find(b => b !== th && !b.hidden && (b.classList.contains('active') || b.classList.contains('on')));
      if (!a) { th.style.opacity = '0'; return; }
      if (!a.offsetWidth) return;                       // écran caché : on replacera à l'affichage
      const first = !rail.classList.contains('seg-ready');
      if (!animate || first) th.classList.add('no-anim');
      th.style.width = a.offsetWidth + 'px'; th.style.height = a.offsetHeight + 'px';
      th.style.transform = `translate(${a.offsetLeft}px, ${a.offsetTop}px)`;
      th.style.opacity = '1';
      if (first) rail.classList.add('seg-ready');      // (ajout seulement si absent : sinon mutation → boucle)
      if (!animate || first) { void th.offsetWidth; th.classList.remove('no-anim'); }
    };
    const ro = new ResizeObserver(es => es.forEach(e => place(e.target, false)));
    rails.forEach(rail => {
      place(rail, false);
      ro.observe(rail);
      new MutationObserver(() => place(rail, true)).observe(rail, { subtree: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    });
  } catch (_) {}
})();
