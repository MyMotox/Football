/* global module */
/* ===========================================================
   VOCABULAIRE + LANGUE DU THÈME
   1) Remplace les jetons {{…}} par les mots du thème (THEME.words).
   2) Traduit les textes du moteur (écrits en français) dans la langue du thème
      (THEME.locale : 'fr' par défaut, 'en'…) grâce au dictionnaire js/lang/<locale>.js.
   Chargé juste après theme/theme.js (navigateur) et requis par le serveur (Node).

   Syntaxe d'un jeton :
     {{candidat}}       → « candidat »         (singulier)
     {{candidats}}      → « candidats »        (pluriel : clé + s)
     {{Candidat}}       → « Candidat »         (1re lettre en capitale)
     {{CANDIDAT}}       → « CANDIDAT »         (tout en capitales)
     {{le:campagne}}    → « la campagne » / « le championnat » / « l'aventure »
     {{Le:campagne}}    → « La campagne »…
   Déterminants français : le, un, ce, ton, mon, son, du, au, de, en, e
     (alias acceptés : la, les, une, des, cette, ces, ta, tes, ma, mes, sa, ses)
     e = accord : « e » si le mot est féminin, rien sinon (« {{campagne}} terminé{{e:campagne}} »).
   Déterminants anglais : the, a (= an : choisi selon le mot), your, my, his, her, their,
     our, this (→ these au pluriel), that (→ those), of (of the), to (to the).
   Mots du thème (THEME.words) : une chaîne (invariable, masculin) ou
     { s: 'campagne', p: 'campagnes', g: 'f', v: false }      (français)
     { s: 'season', p: 'seasons', an: false }                  (anglais)
     g = genre (m/f), v = élision forcée (true/false ; par défaut : commence par une voyelle),
     an = « an » au lieu de « a » (par défaut : commence par une voyelle).

   Traduction (moteur → langue du thème) :
     L('Texte français {0}', [valeur])  → texte traduit, {0}, {1}… remplacés par les valeurs
     (ou L('… {nom} …', { nom: valeur })). En français : renvoie le texte tel quel.
     Le DOM est aussi traduit à la volée (textes statiques des pages HTML).
   =========================================================== */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory;
  else root.ThemeWords = factory(root.THEME || {});
})(this, function (THEME, SERVER_DICT) {
  'use strict';
  const WORDS = (THEME && THEME.words) || {};
  const LOCALE = String((THEME && THEME.locale) || 'fr').toLowerCase();
  const IS_FR = LOCALE === 'fr';
  const TAGS = { fr: 'fr-FR', en: 'en-US' };
  const TAG = (THEME && THEME.localeTag) || TAGS[LOCALE] || LOCALE;
  const VOWEL = /^[aeiouyàâäéèêëîïôöûüœh]/i;
  const VOWEL_EN = /^[aeiou]/i;

  function entry(key) {
    const k = key.toLowerCase();
    let w = WORDS[k], plural = false;
    if (w === undefined && /[sx]$/.test(k) && WORDS[k.slice(0, -1)] !== undefined) { w = WORDS[k.slice(0, -1)]; plural = true; }
    if (w === undefined) return null;
    if (typeof w === 'string') return { s: w, p: /[sxz]$/.test(w) ? w : w + 's', g: 'm', v: VOWEL.test(w), an: VOWEL_EN.test(w), plural };
    const s = String(w.s || '');
    return { s, p: String(w.p || s + 's'), g: w.g === 'f' ? 'f' : 'm', v: typeof w.v === 'boolean' ? w.v : VOWEL.test(s), an: typeof w.an === 'boolean' ? w.an : VOWEL_EN.test(s), plural };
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
    // Anglais
    the:   () => 'the ',
    a:     (e) => e.plural ? '' : (e.an ? 'an ' : 'a '),
    your:  () => 'your ',
    my:    () => 'my ',
    his:   () => 'his ',
    her:   () => 'her ',
    their: () => 'their ',
    our:   () => 'our ',
    this:  (e) => e.plural ? 'these ' : 'this ',
    that:  (e) => e.plural ? 'those ' : 'that ',
    of:    () => 'of the ',
    to:    () => 'to the ',
  };
  // Formes féminines / plurielles acceptées comme alias (pour garder le texte source lisible).
  Object.assign(DET, { la: DET.le, les: DET.le, une: DET.un, des: DET.un, cette: DET.ce, ces: DET.ce, ta: DET.ton, tes: DET.ton, ma: DET.mon, mes: DET.mon, sa: DET.son, ses: DET.son, d: DET.de, l: DET.le, aux: DET.au, cet: DET.ce,
    an: DET.a, these: DET.this, those: DET.that });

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
  // Emoji de la monnaie : le moteur écrit 🗳️, remplacé par theme.js → icons.coin s'il est différent.
  const COIN = (THEME && THEME.icons && THEME.icons.coin) || '';
  const SWAP_COIN = !!COIN && COIN !== '🗳️';
  const COIN_RE = /\u{1F5F3}\uFE0F?/gu;
  function needs(v) { return v.indexOf('{{') !== -1 || (SWAP_COIN && v.indexOf('\u{1F5F3}') !== -1); }

  function t(str) {
    if (typeof str !== 'string' || !needs(str)) return str;
    const out = str.indexOf('{{') !== -1 ? str.replace(TOKEN, replaceToken) : str;
    return SWAP_COIN ? out.replace(COIN_RE, COIN) : out;
  }

  /* ---------- Traduction ---------- */
  // Dictionnaire : { 'texte français': 'traduction' }. Navigateur : window.I18N_DICT (js/lang/<locale>.js) ;
  // serveur : passé à la factory (lib/theme.js).
  // Remplacements propres au jeu (theme.js → texts) : { 'texte source du moteur': 'texte du jeu' },
  // prioritaires sur le dictionnaire, dans toutes les langues (français compris).
  const TEXTS = (THEME && THEME.texts && typeof THEME.texts === 'object') ? THEME.texts : null;
  const HAS_TEXTS = !!TEXTS && Object.keys(TEXTS).length > 0;
  const TRANSLATE = !IS_FR || HAS_TEXTS;
  let mergedFor, merged = null;
  function dict() {
    const base = IS_FR ? null : (SERVER_DICT || (typeof window !== 'undefined' && window.I18N_DICT) || null);
    if (!HAS_TEXTS) return base;
    if (!merged || mergedFor !== base) { mergedFor = base; merged = Object.assign({}, base || {}, TEXTS); }
    return merged;
  }
  function fill(s, vars) {
    if (vars == null || s.indexOf('{') === -1) return s;
    const arr = Array.isArray(vars);
    // Tableau : {0}, {1}… toujours remplacés (comme une concaténation : undefined → 'undefined').
    // Objet : seules les clés présentes (les {n}, {p}… des textes du thème restent pour plus tard).
    return s.replace(/\{([0-9]+|[A-Za-z_]\w*)\}/g, (m, k) => {
      if (arr) return /^\d+$/.test(k) && +k < vars.length ? String(vars[k]) : m;
      return Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : m;
    });
  }
  // L(source, vars) : traduit un texte du moteur. Sans traduction connue : le texte source.
  function L(src, vars) {
    if (typeof src !== 'string') return src;
    const d = dict();
    const out = (d && Object.prototype.hasOwnProperty.call(d, src)) ? d[src] : src;
    return fill(out, vars);
  }
  function has(src) { const d = dict(); return !!(d && Object.prototype.hasOwnProperty.call(d, src)); }

  /* ---------- Formats (nombres, dates, prix) ---------- */
  function num(n, opts) { try { return Number(n || 0).toLocaleString(TAG, opts); } catch (_) { return String(n); } }
  function date(d, opts) { try { return new Date(d).toLocaleDateString(TAG, opts); } catch (_) { return ''; } }
  function time(d, opts) { try { return new Date(d).toLocaleTimeString(TAG, opts || { hour: '2-digit', minute: '2-digit' }); } catch (_) { return ''; } }
  const CURRENCY = String((THEME && THEME.monetization && THEME.monetization.currency) || 'EUR').toUpperCase();
  function money(amount, currency) {
    try { return new Intl.NumberFormat(TAG, { style: 'currency', currency: String(currency || CURRENCY).toUpperCase() }).format(Number(amount) || 0); }
    catch (_) { return (Number(amount) || 0).toFixed(2) + ' ' + (currency || CURRENCY); }
  }
  const TZ = (THEME && THEME.game && THEME.game.timezone) || 'Europe/Paris';
  // Date du jour (AAAA-MM-JJ) dans le fuseau du jeu (séries, défis quotidiens).
  function today() { try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date()); } catch (_) { return new Date().toISOString().slice(0, 10); } }

  /* ---------- Navigateur : remplacement dans le DOM ---------- */
  const ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'content', 'data-tip', 'href'];
  const TR_ATTRS = ['placeholder', 'title', 'aria-label', 'alt', 'data-tip'];
  const INLINE = { B: 1, I: 1, EM: 1, STRONG: 1, BR: 1, SMALL: 1, U: 1, SPAN: 1, SUP: 1, SUB: 1, S: 1, MARK: 1, CODE: 1, A: 1, WBR: 1 };
  const norm = (s) => s.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ').trim();
  // Élément dont le contenu n'est que du texte et des balises de mise en forme (sans id ni action) :
  // on le traduit d'un bloc (phrase entière avec son gras/italique).
  function inlineOnly(el) {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      if (!INLINE[c.tagName] || c.id || c.hasAttribute('data-action') || !inlineOnly(c)) return false;
    }
    return true;
  }
  function trText(n) {
    const v = n.nodeValue;
    if (!v || !/[A-Za-zÀ-ÿ]/.test(v)) return;
    const k = norm(v);
    const d = dict();
    if (k && Object.prototype.hasOwnProperty.call(d, k) && d[k] !== k) {
      const lead = v.match(/^\s*/)[0], tail = v.match(/\s*$/)[0];
      n.nodeValue = lead + d[k] + tail;
    }
  }
  // Traduit un élément d'un bloc si possible. Renvoie true si c'est fait.
  function trBlock(el) {
    if (!el.firstElementChild || !inlineOnly(el)) return false;
    const k = norm(el.innerHTML);
    const d = dict();
    if (!k || !Object.prototype.hasOwnProperty.call(d, k) || d[k] === k) return false;
    el.innerHTML = d[k];
    return true;
  }
  function trAttrs(el) {
    const d = dict();
    for (const a of TR_ATTRS) {
      const v = el.getAttribute(a);
      if (!v) continue;
      const k = norm(v);
      if (Object.prototype.hasOwnProperty.call(d, k) && d[k] !== k) el.setAttribute(a, d[k]);
    }
  }
  function translateNode(n) {
    if (!dict()) return;
    if (n.nodeType === 3) { trText(n); return; }
    if (n.nodeType !== 1 || n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    trAttrs(n);
    if (trBlock(n)) return;
    const doc = n.ownerDocument || document;
    const walk = doc.createTreeWalker(n, 5 /* ELEMENT | TEXT */, {
      acceptNode: (c) => (c.nodeType === 1 && (c.tagName === 'SCRIPT' || c.tagName === 'STYLE')) ? 2 /* REJECT */ : 1,
    });
    let c, skip = null;
    while ((c = walk.nextNode())) {
      if (skip && skip.contains(c)) continue;
      skip = null;
      if (c.nodeType === 3) trText(c);
      else { trAttrs(c); if (trBlock(c)) skip = c; }
    }
  }

  // N'écrit que si le texte change (sinon l'observateur se relancerait sans fin sur un jeton inconnu).
  function setText(n) {
    const v = n.nodeValue;
    if (v && needs(v)) { const r = t(v); if (r !== v) n.nodeValue = r; }
  }
  function fixNode(n) {
    translateNode(n);
    if (n.nodeType === 3) {
      setText(n);
      return;
    }
    if (n.nodeType !== 1) return;
    for (const a of ATTRS) {
      const v = n.getAttribute(a);
      if (v && needs(v)) { const r = t(v); if (r !== v) n.setAttribute(a, r); }
    }
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    const doc = n.ownerDocument || document;
    const walk = doc.createTreeWalker(n, 5 /* ELEMENT | TEXT */);
    let c;
    while ((c = walk.nextNode())) {
      if (c.nodeType === 3) setText(c);
      else if (c.tagName !== 'SCRIPT' && c.tagName !== 'STYLE') {
        for (const a of ATTRS) { const v = c.getAttribute(a); if (v && needs(v)) { const r = t(v); if (r !== v) c.setAttribute(a, r); } }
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
    const tr = (x) => t(L(x));
    ['alert', 'confirm', 'prompt'].forEach((k) => {
      const f = w[k]; if (typeof f !== 'function') return;
      w[k] = function (msg, ...rest) { return f.call(this, tr(msg), ...rest); };
    });
    const C2D = w.CanvasRenderingContext2D && w.CanvasRenderingContext2D.prototype;
    if (C2D) ['fillText', 'strokeText', 'measureText'].forEach((k) => {
      const f = C2D[k]; if (typeof f !== 'function') return;
      C2D[k] = function (txt, ...rest) { return f.call(this, tr(txt), ...rest); };
    });
    const nav = w.navigator;
    const cb = nav && nav.clipboard;
    if (cb && typeof cb.writeText === 'function') { const wt = cb.writeText.bind(cb); try { cb.writeText = (x) => wt(tr(x)); } catch (_) {} }
    if (nav && typeof nav.share === 'function') {
      const sh = nav.share.bind(nav);
      nav.share = (d) => sh(d && typeof d === 'object' ? Object.assign({}, d, { title: tr(d.title), text: tr(d.text) }) : d);
    }
  }
  function fixTitle() {
    let v = document.title;
    if (dict()) { const k = norm(v); const d = dict(); if (Object.prototype.hasOwnProperty.call(d, k)) v = d[k]; }
    if (needs(v)) v = t(v);
    if (v !== document.title) document.title = v;
  }
  let started = false;
  function start() {
    if (typeof document === 'undefined' || started) return;
    started = true;
    if (!IS_FR) document.documentElement.setAttribute('lang', LOCALE);
    try { wrapSinks(); } catch (_) {}
    applyColors();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', applyColors, { once: true });
    fixTitle();
    // Fonctions coupées par le thème (theme.js → features) : [data-feature="x"] retiré (pages légales comprises).
    const prune = () => { const F = (THEME && THEME.features) || {}; document.querySelectorAll('[data-feature]').forEach((el) => { if (F[el.dataset.feature] === false) el.remove(); }); };
    prune(); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', prune, { once: true });
    fixNode(document.documentElement);
    // Tout texte inséré plus tard (rendus JS) est corrigé avant l'affichage
    // (les callbacks d'un MutationObserver passent avant le prochain rendu).
    new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === 'characterData') fixNode(m.target);
        else if (m.type === 'attributes') fixNode(m.target);
        // innerHTML d'une phrase avec du gras : traduire la phrase entière (le parent), pas ses morceaux.
        else if (TRANSLATE && m.target.nodeType === 1 && m.target.firstElementChild && inlineOnly(m.target) && m.target !== document.body) fixNode(m.target);
        else m.addedNodes.forEach(fixNode);
      }
      fixTitle();
    }).observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  // Langue étrangère : le dictionnaire (js/lang/<locale>.js) est chargé juste après ce script,
  // et c'est lui qui appelle start() une fois chargé.
  function needsDict() { return !IS_FR && typeof window !== 'undefined' && !window.I18N_DICT; }

  return { t, L, has, needs, start, entry, needsDict, locale: LOCALE, tag: TAG, currency: CURRENCY, timezone: TZ, num, date, time, money, today };
});
if (typeof window !== 'undefined' && window.ThemeWords) {
  window.W = window.ThemeWords.t;
  window.L = window.ThemeWords.L;
  window.I18N = window.ThemeWords;
  if (window.ThemeWords.needsDict()) {
    // Script externe (CSP : script-src 'self'), même dossier que ce fichier.
    const me = document.currentScript && document.currentScript.src;
    const base = me ? me.replace(/theme-words\.js(\?.*)?$/, '') : '/js/';
    document.write('<script src="' + base + 'lang/' + window.ThemeWords.locale + '.js"><\/script>');
  } else {
    window.ThemeWords.start();
  }
}
