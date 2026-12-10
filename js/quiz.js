/* ===========================================================
   TEST « QUEL PERSONNAGE EST FAIT POUR TOI ? » (écran de choix du personnage)
   Affirmations du thème, réponse sur une échelle d'accord.
   Pas d'IA : chaque candidat a une position fixe (−2 … +2) sur chaque affirmation,
   le score = concordance moyenne sur les questions répondues (« Sans avis » ignoré).
   =========================================================== */
window.CandQuiz = (() => {
  'use strict';
  // Affirmations et positions des personnages : theme/content.js → quiz.
  const QZ = (window.THEME_CONTENT && window.THEME_CONTENT.quiz) || {};
  const Q = Array.isArray(QZ.questions) ? QZ.questions : [];
  // Position de chaque personnage : −2 pas du tout d'accord … +2 tout à fait d'accord.
  const POS = QZ.positions || {};
  const ANSWERS = [
    { v: 2, l: L("Tout à fait d'accord"), c: 'a2' }, { v: 1, l: L("Plutôt d'accord"), c: 'a1' },
    { v: -1, l: L("Plutôt pas d'accord"), c: 'd1' }, { v: -2, l: L("Pas du tout d'accord"), c: 'd2' },
  ];

  // Sous-titre du bouton d'ouverture : nombre réel de questions (≈ 15 s par question).
  function setMeta() {
    const el = document.querySelector('.cq-open-txt small');
    if (el && Q.length) el.textContent = L('Fais le test · {0} questions · {1} min', [Q.length, Math.max(1, Math.round(Q.length / 4))]);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setMeta); else setMeta();

  const UI = () => window.GameUI || {};
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let root = null, idx = 0, answers = [];

  function pool() {
    const list = (window.GAME_DATA && window.GAME_DATA.candidates) || [];
    const plus = !!(window.GameState && GameState.hasPremiumPlus && GameState.hasPremiumPlus());
    return list.filter(c => POS[c.id] && (!c.exclusive || plus));   // exclusifs proposés seulement aux Premium+
  }
  function results() {
    return pool().map(c => {
      let sum = 0, n = 0;
      answers.forEach((a, i) => { if (a == null) return; sum += 1 - Math.abs(a - POS[c.id][i]) / 4; n++; });
      return { c, pct: n ? Math.round(sum / n * 100) : 0 };
    }).sort((a, b) => b.pct - a.pct);
  }

  function open() {
    close();
    idx = 0; answers = new Array(Q.length).fill(undefined);
    root = document.createElement('div');
    root.className = 'cq';
    (document.getElementById('app') || document.body).appendChild(root);
    root.addEventListener('click', onClick);
    renderQuestion();
    window.GameHaptics?.light?.();
  }
  function close() { if (root) { root.remove(); root = null; } }

  function renderQuestion() {
    const q = Q[idx], cur = answers[idx];
    root.innerHTML = L("\n      <div class=\"cq-head\">\n        <button class=\"icon-btn\" data-cq=\"close\" aria-label=\"Fermer\">✕</button>\n        <div class=\"cq-prog\"><div class=\"cq-prog-fill\" style=\"width:{0}%\"></div></div>\n        <span class=\"cq-count\">{1}/{2}</span>\n      </div>\n      <div class=\"cq-body\">\n        <p class=\"cq-kicker\">🧭 QUEL {{CANDIDAT}} EST FAIT POUR TOI ?</p>\n        <div class=\"cq-card\"><div class=\"cq-emoji\">{3}</div><p class=\"cq-q\">{4}</p></div>\n        <div class=\"cq-answers\">\n          {5}\n          <button class=\"cq-skip{6}\" data-cq=\"ans\" data-v=\"skip\">Sans avis</button>\n        </div>\n      </div>\n      <div class=\"cq-foot\">{7}</div>", [(idx / Q.length) * 100, idx + 1, Q.length, q.e, esc(q.t), ANSWERS.map(a => `<button class="cq-ans ${a.c}${cur === a.v ? ' on' : ''}" data-cq="ans" data-v="${a.v}">${esc(a.l)}</button>`).join(''), cur === null ? ' on' : '', idx > 0 ? L("<button class=\"cq-back\" data-cq=\"prev\">‹ Question précédente</button>") : '<span></span>']);
  }

  function renderResult() {
    const r = results();
    const answered = answers.filter(a => a != null).length;
    if (!answered || !r.length) {
      root.innerHTML = L("<div class=\"cq-head\"><button class=\"icon-btn\" data-cq=\"close\" aria-label=\"Fermer\">✕</button></div>\n        <div class=\"cq-body cq-res\"><p class=\"cq-q\">Tu n'as donné ton avis sur aucune question 😅</p><button class=\"btn btn-primary\" data-cq=\"restart\"><span class=\"btn-label btn-label-center\">Refaire le test</span></button></div>");
      return;
    }
    const best = r[0], c = best.c;
    const av = UI().avatarMarkup ? UI().avatarMarkup(c) : '';
    root.innerHTML = L("\n      <div class=\"cq-head\"><button class=\"icon-btn\" data-cq=\"close\" aria-label=\"Fermer\">✕</button><div class=\"cq-prog\"><div class=\"cq-prog-fill\" style=\"width:100%\"></div></div><span class=\"cq-count\">✓</span></div>\n      <div class=\"cq-body cq-res\">\n        <p class=\"cq-kicker\">🧭 {{TON:CANDIDAT}} IDÉAL</p>\n        <div class=\"cq-best\">\n          <div class=\"cq-ava has-candidate-img\" style=\"--c-color:{0}\">{1}</div>\n          <h3 class=\"cq-name\">{2}</h3>\n          <p class=\"cq-party\">{3}</p>\n          <div class=\"cq-pct\"><b>{4}&nbsp;%</b><span>de concordance avec tes réponses</span></div>\n        </div>\n        <p class=\"cq-sub\">Les suivants :</p>\n        <div class=\"cq-others\">{5}</div>\n        <p class=\"cq-note\">Résultat basé sur {6} réponse{7} et sur les idées {{des:candidats}} parodiques du jeu (pas de vrais {{programmes}}).</p>\n      </div>\n      <div class=\"cq-foot cq-foot-res\">\n        <button class=\"btn btn-primary\" data-cq=\"pick\" data-id=\"{8}\"><span class=\"btn-label btn-label-center\">Choisir {9}</span></button>\n        <button class=\"btn btn-ghost\" data-cq=\"other\"><span class=\"btn-label btn-label-center\">Choisir un autre</span></button>\n        <button class=\"cq-back\" data-cq=\"restart\">↺ Refaire le test</button>\n      </div>", [esc(c.color || '#9bbcf2'), av, esc(c.name), esc(c.party || ''), best.pct, r.slice(1, 4).map(x => `<button class="cq-other" data-cq="pick" data-id="${esc(x.c.id)}"><span>${esc(x.c.name)}</span><b>${x.pct}&nbsp;%</b></button>`).join(''), answered, answered > 1 ? 's' : '', esc(c.id), esc(c.name.split(' ')[0])]);
    window.GameHaptics?.success?.();
  }

  function onClick(e) {
    const b = e.target.closest('[data-cq]'); if (!b) return;
    const a = b.dataset.cq;
    if (a === 'close' || a === 'other') return close();
    if (a === 'restart') return open();
    if (a === 'prev') { idx = Math.max(0, idx - 1); return renderQuestion(); }
    if (a === 'ans') {
      answers[idx] = b.dataset.v === 'skip' ? null : Number(b.dataset.v);
      window.GameHaptics?.tick?.();
      b.classList.add('on');
      setTimeout(() => { if (!root) return; idx++; if (idx >= Q.length) renderResult(); else renderQuestion(); }, 160);
      return;
    }
    if (a === 'pick') {   // revient au carrousel, positionné sur ce candidat
      const id = b.dataset.id;
      close();
      if (UI().goToCandidateId) UI().goToCandidateId(id);
    }
  }

  return { open, close, Q, POS };   // Q / POS : réutilisés par le quiz web (scripts/build-quiz27.js)
})();
