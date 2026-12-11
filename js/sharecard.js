/* ===========================================================
   CARTE DE PARTAGE 9:16 (1080 × 1920) générée à la fin d'un débat :
   les deux candidats, le résultat, la meilleure punchline du joueur et un
   QR code vers le jeu (lien de parrainage du joueur). Partage en un tap via la
   feuille de partage du téléphone → Stories Instagram, TikTok, WhatsApp…
   =========================================================== */
window.ShareCard = (() => {
  const W = 1080, H = 1920;
  const $ = (id) => document.getElementById(id);
  let lastBlob = null, lastData = null;

  /* ---------- utilitaires de dessin ---------- */
  function loadImg(src) {
    return new Promise((resolve) => {
      if (!src) return resolve(null);
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => resolve(null);
      im.src = src;
    });
  }
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function wrap(ctx, text, maxW) {
    const words = String(text || '').split(/\s+/).filter(Boolean), lines = [];
    let cur = '';
    for (const w of words) {
      const t = cur ? cur + ' ' + w : w;
      if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  // Texte qui tient dans une boîte : on réduit la police jusqu'à ce que ça rentre.
  function fitText(ctx, text, maxW, maxLines, size, minSize, weight, family) {
    let lines = [];
    for (let s = size; s >= minSize; s -= 2) {
      ctx.font = `${weight} ${s}px ${family}`;
      lines = wrap(ctx, text, maxW);
      if (lines.length <= maxLines) return { lines, size: s };
    }
    lines = lines.slice(0, maxLines);
    lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, '') + '…';
    return { lines, size: minSize };
  }
  function portrait(ctx, img, cx, cy, r, ring, fallback) {
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, r + 10, 0, Math.PI * 2); ctx.fillStyle = ring; ctx.fill();
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fillStyle = '#1b1f3a'; ctx.fill(); ctx.clip();
    if (img) {
      const s = Math.max((r * 2) / img.width, (r * 2) / img.height);
      ctx.drawImage(img, cx - img.width * s / 2, cy - img.height * s / 2 + r * 0.08, img.width * s, img.height * s);
    } else {
      ctx.font = `${r}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(fallback || '🧑', cx, cy);
    }
    ctx.restore();
  }
  function qrCanvas(text, size) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, size, size);
    if (typeof window.qrcode !== 'function') return c;
    const qr = window.qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), q = 2, cell = size / (n + q * 2);
    ctx.fillStyle = '#0b0d1e';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) {
      if (qr.isDark(r, k)) ctx.fillRect(Math.floor((k + q) * cell), Math.floor((r + q) * cell), Math.ceil(cell), Math.ceil(cell));
    }
    return c;
  }

  /* ---------- rendu de la carte ---------- */
  async function render(d) {
    try { await Promise.all(['900 64px Silkscreen', '800 48px Inter', '600 40px Inter'].map(f => document.fonts.load(f))); } catch (_) {}
    const [pImg, oImg, logo] = await Promise.all([loadImg(d.player.src), loadImg(d.opponent.src), loadImg('theme/assets/logo.png')]);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');

    // fond : dégradé nuit → violet + trame pixel + projecteurs
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0d1230'); g.addColorStop(0.55, '#1f1446'); g.addColorStop(1, '#0b0d1e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,255,255,.035)';
    for (let y = 0; y < H; y += 12) for (let x = (y / 12) % 2 ? 6 : 0; x < W; x += 12) ctx.fillRect(x, y, 6, 6);
    const spot = ctx.createRadialGradient(W / 2, 640, 40, W / 2, 640, 620);
    spot.addColorStop(0, 'rgba(255,209,102,.20)'); spot.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = spot; ctx.fillRect(0, 0, W, H);
    // bande tricolore
    // (couleurs du thème : skin.js → GAME_SKIN.flagColors, 3 bandes égales)
    const band = (window.GAME_SKIN && Array.isArray(GAME_SKIN.flagColors) && GAME_SKIN.flagColors.length === 3) ? GAME_SKIN.flagColors : ['#2f6bff', '#ffffff', '#e5484d'];
    band.forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(i * W / 3, 0, W / 3, 18); });

    // en-tête : logo + titre
    if (logo) { ctx.save(); roundRect(ctx, W / 2 - 70, 80, 140, 140, 32); ctx.clip(); ctx.drawImage(logo, W / 2 - 70, 80, 140, 140); ctx.restore(); }
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#ffffff'; ctx.font = '900 64px Silkscreen, monospace';
    ctx.fillText('{{MARQUE}}', W / 2, 300);
    ctx.fillStyle = '#ffd166'; ctx.font = '700 40px Silkscreen, monospace';
    ctx.fillText(d.kicker || L("{{LE:DEBAT}}"), W / 2, 370);

    // les deux candidats
    portrait(ctx, pImg, 300, 590, 150, '#e5484d', d.player.face);
    portrait(ctx, oImg, 780, 590, 150, '#2f6bff', d.opponent.face);
    ctx.fillStyle = '#ffd166'; ctx.font = '900 84px Silkscreen, monospace';
    ctx.fillText('VS', W / 2, 620);
    ctx.font = '800 38px Inter, sans-serif'; ctx.fillStyle = '#fff';
    const nm = (s) => { s = String(s || ''); return s.length > 18 ? s.slice(0, 17) + '…' : s; };
    ctx.fillText(nm(d.player.name), 300, 800);
    ctx.fillText(nm(d.opponent.name), 780, 800);

    // résultat
    const col = d.outcome === 'win' ? '#2f9e5b' : d.outcome === 'loss' ? '#d64545' : '#4f6db4';
    ctx.save(); ctx.translate(W / 2, 905); ctx.rotate(-0.025);
    roundRect(ctx, -400, -62, 800, 124, 26); ctx.fillStyle = col; ctx.fill();
    ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '900 62px Silkscreen, monospace'; ctx.textBaseline = 'middle';
    ctx.fillText(d.resultTitle || '', 0, 4);
    ctx.restore();
    ctx.textBaseline = 'alphabetic';
    // Sous-titre (électeurs, trophées ou « Sujet : … ») : jusqu'à 2 lignes, police réduite si
    // besoin, centré dans l'espace entre le bandeau résultat et la punchline (≈ 975 → 1075).
    if (d.resultSub) {
      const sub = fitText(ctx, d.resultSub, W - 180, 2, 46, 28, '800', 'Inter, sans-serif');
      ctx.fillStyle = '#ffd166'; ctx.font = `800 ${sub.size}px Inter, sans-serif`;
      const slh = sub.size * 1.15, sy = 1030 - (sub.lines.length - 1) * slh / 2 + (sub.lines.length > 1 ? sub.size * 0.12 : 0);
      sub.lines.forEach((l, i) => ctx.fillText(l, W / 2, sy + i * slh));
    }

    // punchline
    const bx = 90, by = 1085, bw = W - 180, bh = 385;
    roundRect(ctx, bx, by, bw, bh, 36); ctx.fillStyle = '#ffffff'; ctx.fill();
    ctx.fillStyle = '#e5484d'; ctx.font = '900 30px Silkscreen, monospace'; ctx.textAlign = 'left';
    ctx.fillText(d.punchLabel || L("MA MEILLEURE PUNCHLINE"), bx + 50, by + 66);
    ctx.fillStyle = 'rgba(47,107,255,.18)'; ctx.font = '900 220px Georgia, serif'; ctx.fillText('“', bx + 24, by + 230);
    // Le texte doit TENIR dans la hauteur du cadre (≈ 245 px utiles) : on réduit la police
    // jusqu'à ce que toutes les lignes rentrent (avant : 5 lignes en 50 px débordaient).
    const punch = '« ' + (d.punchline || '…') + ' »', boxH = bh - 140;
    let fit = null;
    for (let s = 50; s >= 30; s -= 2) {
      ctx.font = `800 ${s}px Inter, sans-serif`;
      const ls = wrap(ctx, punch, bw - 100);
      if (ls.length * s * 1.22 <= boxH) { fit = { lines: ls, size: s }; break; }
    }
    if (!fit) fit = fitText(ctx, punch, bw - 100, Math.floor(boxH / (30 * 1.22)), 30, 30, '800', 'Inter, sans-serif');
    ctx.fillStyle = '#141833'; ctx.font = `800 ${fit.size}px Inter, sans-serif`;
    const lh = fit.size * 1.22, ty = by + 105 + Math.max(0, (bh - 140 - fit.lines.length * lh) / 2) + fit.size * 0.9;
    fit.lines.forEach((l, i) => ctx.fillText(l, bx + 50, ty + i * lh));
    ctx.textAlign = 'center';

    // QR code + appel à l'action
    ctx.fillStyle = '#fff'; ctx.font = '800 42px Inter, sans-serif';
    ctx.fillText(L("Viens me défier 👇"), W / 2, 1540);
    const qs = 260, qx = W / 2 - qs / 2, qy = 1575;
    roundRect(ctx, qx - 16, qy - 16, qs + 32, qs + 32, 26); ctx.fillStyle = '#fff'; ctx.fill();
    ctx.drawImage(qrCanvas(d.link, qs), qx, qy, qs, qs);
    ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '700 32px Inter, sans-serif';
    ctx.fillText(String((window.THEME && THEME.brand && THEME.brand.domain) || location.host), W / 2, 1895);
    return c;
  }

  /* ---------- partage ---------- */
  const toBlob = (c) => new Promise(r => c.toBlob(r, 'image/png'));
  const toB64 = (blob) => new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1]); fr.readAsDataURL(blob); });
  async function share() {
    if (!lastBlob) return;
    const text = (lastData && lastData.shareText) || L("Viens me défier sur {{marque}} 🗳️");
    const cap = window.Capacitor, P = cap && cap.Plugins;
    try {
      // App native : fichier dans le cache puis feuille de partage système (Stories, TikTok…)
      if (cap && cap.isNativePlatform && cap.isNativePlatform() && P && P.Share && P.Filesystem) {
        const w = await P.Filesystem.writeFile({ path: 'partage-debat.png', data: await toB64(lastBlob), directory: 'CACHE' });
        const TW = window.W || (x => x);
        await P.Share.share({ title: TW('{{marque}}'), text: TW(text), files: [w.uri], dialogTitle: TW(L("Partager {{mon:debat}}")) });
        return;
      }
      const file = new File([lastBlob], 'partage-debat.png', { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text }); return; }
    } catch (e) { if (e && /cancel|abort/i.test(String(e.message || e.name))) return; }
    // Repli (ordinateur…) : téléchargement de l'image
    const a = document.createElement('a');
    a.href = URL.createObjectURL(lastBlob); a.download = 'partage-debat.png';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  async function open(data) {
    const m = $('modal-sharecard'), img = $('sharecard-img'), btn = $('sharecard-share');
    if (!m || !img) return;
    lastData = data; lastBlob = null;
    img.removeAttribute('src'); m.classList.add('loading'); m.hidden = false;
    if (btn) btn.disabled = true;
    try {
      const c = await render(data);
      lastBlob = await toBlob(c);
      img.src = URL.createObjectURL(lastBlob);
    } catch (e) { console.warn('[sharecard]', e); }
    m.classList.remove('loading');
    if (btn) btn.disabled = !lastBlob;
  }
  function close() { const m = $('modal-sharecard'); if (m) m.hidden = true; }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-sharecard]'); if (!el) return;
    const a = el.dataset.sharecard;
    if (a === 'share') share();
    if (a === 'close') close();
  });

  return { open, render, share, close };
})();
