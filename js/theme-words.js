/* global module */
/* ===========================================================
   VOCABULAIRE DU THÈME : remplace les jetons {{…}} par les mots du thème.
   Chargé juste après theme/theme.js (navigateur) et requis par le serveur (Node).

   Syntaxe d'un jeton :
     {{candidat}}       → « candidat »         (singulier)
     {{candidats}}      → « candidats »        (pluriel : clé + s)
     {{Candidat}}       → « Candidat »         (1re lettre en capitale)
     {{CANDIDAT}}       → « CANDIDAT »         (tout en capitales)
     {{le:campagne}}    → « la campagne » / « le championnat » / « l'aventure »
     {{Le:campagne}}    → « La campagne »…
   Déterminants reconnus : le, un, ce, ton, mon, son, du, au, de, en, e
     (alias acceptés : la, les, une, des, cette, ces, ta, tes, ma, mes, sa, ses)
     e = accord : « e » si le mot est féminin, rien sinon (« {{campagne}} terminé{{e:campagne}} »).
   Mots du thème (THEME.words) : une chaîne (invariable, masculin) ou
     { s: 'campagne', p: 'campagnes', g: 'f', v: false }
     g = genre (m/f), v = élision forcée (true/false ; par défaut : commence par une voyelle).
   =========================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.ThemeWords = factory(root.THEME || {});
})(this, function (THEME) {
  'use strict';
  const WORDS = (THEME && THEME.words) || {};
  const VOWEL = /^[aeiouyàâäéèêëîïôöûüœh]/i;

  function entry(key) {
    const k = key.toLowerCase();
    let w = WORDS[k], plural = false;
    if (w === undefined && /[sx]$/.test(k) && WORDS[k.slice(0, -1)] !== undefined) { w = WORDS[k.slice(0, -1)]; plural = true; }
    if (w === undefined) return null;
    if (typeof w === 'string') return { s: w, p: /[sxz]$/.test(w) ? w : w + 's', g: 'm', v: VOWEL.test(w), plural };
    const s = String(w.s || '');
    return { s, p: String(w.p || s + 's'), g: w.g === 'f' ? 'f' : 'm', v: typeof w.v === 'boolean' ? w.v : VOWEL.test(s), plural };
  }

  const DET = {
    le:  (e) => e.plural ? 'les ' : (e.v ? 'l\'' : (e.g === 'f' ? 'la ' : 'le ')),
    un:  (e) => e.plural ? 'des ' : (e.g === 'f' ? 'une ' : 'un '),
    ce:  (e) => e.plural ? 'ces ' : (e.g === 'f' ? 'cette ' : (e.v ? 'cet ' : 'ce ')),
    ton: (e) => e.plural ? 'tes ' : (e.g === 'f' && !e.v ? 'ta ' : 'ton '),
    mon: (e) => e.plural ? 'mes ' : (e.g === 'f' && !e.v ? 'ma ' : 'mon '),
    son: (e) => e.plural ? 'ses ' : (e.g === 'f' && !e.v ? 'sa ' : 'son '),
    du:  (e) => e.plural ? 'des ' : (e.v ? 'de l\'' : (e.g === 'f' ? 'de la ' : 'du ')),
    au:  (e) => e.plural ? 'aux ' : (e.v ? 'à l\'' : (e.g === 'f' ? 'à la ' : 'au ')),
    de:  (e) => e.v ? 'd\'' : 'de ',
    en:  () => 'en ',
  };
  // Formes féminines acceptées comme alias (pour garder le texte source lisible).
  Object.assign(DET, { la: DET.le, les: DET.le, une: DET.un, des: DET.un, cette: DET.ce, ces: DET.ce, ta: DET.ton, tes: DET.ton, ma: DET.mon, mes: DET.mon, sa: DET.son, ses: DET.son, d: DET.de, l: DET.le, aux: DET.au, cet: DET.ce });

  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  const TOKEN = /\{\{([A-Za-zÀ-ÿ]+:)?([A-Za-zÀ-ÿ_]+)\}\}/g;
  function replaceToken(m, detRaw, key) {
    // {{brand:domain}}, {{publisher:legalName}}… : champs bruts de theme.js
    if (detRaw && /^(brand|publisher):$/.test(detRaw)) {
      const v = THEME && THEME[detRaw.slice(0, -1)] && THEME[detRaw.slice(0, -1)][key];
      return (typeof v === 'string' || typeof v === 'number') ? String(v) : m;
    }
    const e = entry(key);
    if (!e) return m;
    const det = detRaw ? detRaw.slice(0, -1) : '';
    if (det && det.toLowerCase() === 'e') return e.g === 'f' ? (e.plural ? 'es' : 'e') : (e.plural ? 's' : '');
    let out = e.plural ? e.p : e.s;
    if (det) {
      const f = DET[det.toLowerCase()];
      if (!f) return m;
      out = f(e) + out;
    }
    const lead = det || key;
    const allCaps = key.length > 1 && key === key.toUpperCase() && (!det || det === det.toUpperCase());
    if (allCaps) return out.toUpperCase();
    if (lead.charAt(0) !== lead.charAt(0).toLowerCase()) return cap(out);
    return out;
  }

  // Remplace tous les jetons d'une chaîne (laisse intacts les jetons inconnus).
  function t(str) {
    if (typeof str !== 'string' || str.indexOf('{{') === -1) return str;
    return str.replace(TOKEN, replaceToken);
  }

  /* ---------- Navigateur : remplacement dans le DOM ---------- */
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'content', 'data-tip', 'href'];
  // N'écrit que si le texte change (sinon l'observateur se relancerait sans fin sur un jeton inconnu).
  function setText(n) {
    const v = n.nodeValue;
    if (v && v.indexOf('{{') !== -1) { const r = t(v); if (r !== v) n.nodeValue = r; }
  }
  function fixNode(n) {
    if (n.nodeType === 3) {
      setText(n);
      return;
    }
    if (n.nodeType !== 1) return;
    for (const a of ATTRS) {
      const v = n.getAttribute(a);
      if (v && v.indexOf('{{') !== -1) { const r = t(v); if (r !== v) n.setAttribute(a, r); }
    }
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    const doc = n.ownerDocument || document;
    const walk = doc.createTreeWalker(n, 5 /* ELEMENT | TEXT */);
    let c;
    while ((c = walk.nextNode())) {
      if (c.nodeType === 3) setText(c);
      else if (c.tagName !== 'SCRIPT' && c.tagName !== 'STYLE') {
        for (const a of ATTRS) { const v = c.getAttribute(a); if (v && v.indexOf('{{') !== -1) { const r = t(v); if (r !== v) c.setAttribute(a, r); } }
      }
    }
  }
  // Couleurs du thème → variables CSS (theme.colors), et <meta name="theme-color">.
  function applyColors() {
    const c = (THEME && THEME.colors) || {};
    const st = document.documentElement.style;
    Object.keys(c).forEach((k) => { if (k.indexOf('--') === 0) st.setProperty(k, c[k]); });
    const tc = THEME && THEME.brand && THEME.brand.themeColor;
    const m = document.querySelector('meta[name="theme-color"]');
    if (tc && m) m.setAttribute('content', tc);
  }
  // Textes qui ne passent pas par le DOM : boîtes de dialogue, canvas (images de partage),
  // partage web. (Notifications et partage natif : W() appelé directement dans le code.)
  function wrapSinks() {
    const w = window;
    ['alert', 'confirm', 'prompt'].forEach((k) => {
      const f = w[k]; if (typeof f !== 'function') return;
      w[k] = function (msg, ...rest) { return f.call(this, t(msg), ...rest); };
    });
    const C2D = w.CanvasRenderingContext2D && w.CanvasRenderingContext2D.prototype;
    if (C2D) ['fillText', 'strokeText', 'measureText'].forEach((k) => {
      const f = C2D[k]; if (typeof f !== 'function') return;
      C2D[k] = function (txt, ...rest) { return f.call(this, t(txt), ...rest); };
    });
    const nav = w.navigator;
    const cb = nav && nav.clipboard;
    if (cb && typeof cb.writeText === 'function') { const wt = cb.writeText.bind(cb); try { cb.writeText = (x) => wt(t(x)); } catch (_) {} }
    if (nav && typeof nav.share === 'function') {
      const sh = nav.share.bind(nav);
      nav.share = (d) => sh(d && typeof d === 'object' ? Object.assign({}, d, { title: t(d.title), text: t(d.text) }) : d);
    }
  }
  function fixTitle() { const v = document.title; if (v.indexOf('{{') !== -1) { const r = t(v); if (r !== v) document.title = r; } }
  function start() {
    if (typeof document === 'undefined') return;
    try { wrapSinks(); } catch (_) {}
    applyColors();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyColors, { once: true });
    fixTitle();
    fixNode(document.documentElement);
    // Tout texte inséré plus tard (rendus JS) est corrigé avant l'affichage
    // (les callbacks d'un MutationObserver passent avant le prochain rendu).
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') fixNode(m.target);
        else if (m.type === 'attributes') fixNode(m.target);
        else m.addedNodes.forEach(fixNode);
      }
      fixTitle();
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  return { t, start, entry };
});
if (typeof window !== 'undefined' && window.ThemeWords) {
  window.W = window.ThemeWords.t;
  window.ThemeWords.start();
}
