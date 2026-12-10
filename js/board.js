/* ===========================================================
   BOARD « Si j'étais président… »
   - Les candidats PERSO publient une proposition (150 car. max),
     modérée par IA côté serveur avant publication.
   - TOUT le monde peut voter 👍 / 👎 (style Reddit).
   - Top 3 mis en avant : or / argent / bronze.
   =========================================================== */
window.Board = (() => {
  const $  = (id) => document.getElementById(id);
  const UI = () => window.GameUI || {};
  const showScreen = (n) => UI().showScreen && UI().showScreen(n);
  const toast = (m, ms) => UI().toast && UI().toast(m, ms);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  let proposals = [];
  let canPost = false, atLimit = false, loading = false;
  let limit = 5, myCount = 0, tierLevel = 0, female = false;
  // Accroche des propositions (vocabulaire du thème)
  const lead = () => L("Si j'étais {{president}}…");
  // Tri : 'top' (populaires), 'recent' (plus récentes) ou 'mine' (mes propositions). Mémorisé.
  let sortMode = 'top';
  try { const m = localStorage.getItem('board_sort'); if (m === 'recent' || m === 'mine') sortMode = m; } catch (_) {}

  async function open() {
    showScreen('board');
    const list = $('board-list');
    if (list && !proposals.length) list.innerHTML = L("<p class=\"board-empty\"><span class=\"spinner spinner-sm\"></span> Chargement…</p>");
    await load();
  }

  async function load() {
    if (loading) return; loading = true;
    try {
      const r = await window.Auth.boardList(sortMode);
      proposals = (r && r.proposals) || [];
      canPost   = !!(r && r.canPost);
      atLimit   = !!(r && r.atLimit);
      limit     = (r && r.limit) || 5;
      myCount   = (r && r.myCount) || 0;
      tierLevel = (r && r.tierLevel) || 0;
      female    = !!(r && r.female);
      if (sortMode === 'mine' && !canPost && !myCount) { sortMode = 'top'; loading = false; return load(); }
      if (r && typeof r.ballots === 'number' && UI().setBallots) UI().setBallots(r.ballots);   // solde bulletins à jour
    } catch (e) { /* garde l'existant */ }
    loading = false;
    renderCompose();
    render();
  }

  function renderCompose() {
    const compose = $('board-compose'), locked = $('board-locked');
    if (compose) compose.hidden = !canPost;                    // candidats perso uniquement
    const title = document.querySelector('[data-screen="board"] .board-title'); if (title) title.textContent = '💡 ' + lead(female);
    const cl = document.querySelector('.board-compose-lead'); if (cl) cl.textContent = lead(female);
    if (locked)  locked.hidden  = canPost;                     // message pour les non-perso
    const mineTab = $('board-sort-mine'); if (mineTab) mineTab.hidden = !(canPost || myCount);
    // Quota : 5 gratuit · 10 Premium · 20 Premium+. À la limite, le bouton propose l'offre au-dessus.
    const quota = $('board-quota');
    if (quota) quota.textContent = '📝 ' + myCount + '/' + limit + ' propositions' + (atLimit ? L(" · limite atteinte") : '');
    const btn = $('board-post-btn'), label = $('board-post-label'), inpt = $('board-input');
    if (btn && label) {
      const upsell = atLimit && tierLevel < 3;
      btn.dataset.board = upsell ? 'upsell' : 'post';
      btn.disabled = atLimit && !upsell;
      btn.classList.toggle('board-upsell', upsell);
      label.textContent = !atLimit ? 'Publier'
        : tierLevel < 2 ? L("⭐ 10 propositions avec Premium")
        : tierLevel < 3 ? L("⭐ 20 propositions avec Premium+")
        : L("Limite atteinte : supprime une proposition");
      if (inpt) inpt.disabled = atLimit;
      const row = btn.closest('.board-compose-row'); if (row) row.classList.toggle('at-limit', atLimit);
    }
    const inp = $('board-input'), cnt = $('board-count');
    if (inp && !inp._wired) {
      inp._wired = true;
      inp.addEventListener('input', () => { if (cnt) cnt.textContent = inp.value.length; });
    }
  }

  function renderSort() {
    document.querySelectorAll('#board-sort .board-sort-btn').forEach(b => b.classList.toggle('active', b.dataset.sort === sortMode));
  }
  async function setSort(mode) {
    if (mode !== 'top' && mode !== 'recent' && mode !== 'mine') return;
    if (mode === sortMode && proposals.length) return;
    sortMode = mode;
    try { localStorage.setItem('board_sort', mode); } catch (_) {}
    renderSort();
    const list = $('board-list');
    if (list) list.innerHTML = L("<p class=\"board-empty\"><span class=\"spinner spinner-sm\"></span> Chargement…</p>");
    await load();
  }
  // « il y a 5 min », « il y a 3 h », « il y a 2 j »
  function timeAgo(ts) {
    if (!ts) return '';
    const s = Math.max(0, (Date.now() - ts) / 1000);
    if (s < 60) return L("à l'instant");
    if (s < 3600) return L("il y a {0} min", [Math.floor(s / 60)]);
    if (s < 86400) return L("il y a {0} h", [Math.floor(s / 3600)]);
    return L("il y a {0} j", [Math.floor(s / 86400)]);
  }

  function render() {
    renderSort();
    const list = $('board-list'); if (!list) return;
    if (!proposals.length) {
      list.innerHTML = sortMode === 'mine'
        ? L("<p class=\"board-empty\">Tu n'as pas encore publié de proposition. Écris la tienne ci-dessus ! 💡</p>")
        : L("<p class=\"board-empty\">Aucune proposition pour l'instant. Sois le premier·e ! 💡</p>");
      return;
    }
    list.innerHTML = proposals.map((p, i) => card(p, i)).join('');
  }

  function medalClass(i) { if (sortMode !== 'top') return ''; return i === 0 ? ' board-gold' : i === 1 ? ' board-silver' : i === 2 ? ' board-bronze' : ''; }
  const scoreStr = (s) => (s > 0 ? '+' : '') + s;                       // négatif garde déjà son « − »
  const scoreCls = (s) => (s > 0 ? ' pos' : s < 0 ? ' neg' : '');       // vert / rouge / (blanc à 0)
  function card(p, i) {
    const ava  = p.photo ? `<img class="board-ava" src="${esc(p.photo)}" alt="">` : '<span class="board-ava board-ava-empty">🗳️</span>';
    const rank = (sortMode === 'top' && i < 3) ? `<span class="board-rank">${['🥇', '🥈', '🥉'][i]}</span>` : '';
    const when = (sortMode === 'recent' || sortMode === 'mine') && p.at ? `<span class="board-when">${timeAgo(p.at)}</span>` : '';
    const del  = p.mine ? `<button class="board-del" data-board="del" data-id="${esc(p.id)}" aria-label="Supprimer ma proposition">✕</button>` : '';
    // On peut voter pour toutes les propositions, y compris les siennes (1 bulletin par vote).
    const arrows = `<button class="board-arrow up" data-board="vote" data-id="${esc(p.id)}" data-dir="1" aria-label="Pour (1 {{bulletin}})">▲</button>`;
    const arrowsDn = `<button class="board-arrow down" data-board="vote" data-id="${esc(p.id)}" data-dir="-1" aria-label="Contre (1 {{bulletin}})">▼</button>`;
    // Contour selon l'offre : doré Premium+, violet Premium (hors podium).
    const medal = medalClass(i);
    // petit badge sous le nom, comme au classement
    const badge = p.premiumPlus ? '<span class="lb-premium-badge lb-badge-plus">★ PREMIUM+</span>'
                : (p.premium ? '<span class="lb-premium-badge">★ PREMIUM</span>' : '');
    // Pas de contour d'offre sur le podium (top 3) : seule la couleur de médaille compte.
    const tierCls = medal ? '' : (p.premiumPlus ? ' board-tier-plus' : (p.premium ? ' board-tier-premium' : ''));
    return `<div class="board-card${medal}${tierCls}" data-cid="${esc(p.id)}">
      <div class="board-vote">
        ${arrows}
        <span class="board-score${scoreCls(p.score)}">${scoreStr(p.score)}</span>
        ${arrowsDn}
        <span class="board-plus" id="board-plus-${esc(p.id)}" aria-hidden="true"></span>
      </div>
      <div class="board-body">
        <div class="board-head">${ava}<span class="board-who"><span class="board-name">${esc(p.name)}</span>${badge}</span>${rank}${when}${del}</div>
        <div class="board-text"><span class="board-lead">${lead(p.female)}</span> ${esc(p.text)}</div>
      </div>
    </div>`;
  }

  // Met à jour le score d'UNE carte sans tout reconstruire (évite le flicker des photos).
  function patchScore(p) {
    const el = document.querySelector('#board-list .board-card[data-cid="' + p.id + '"] .board-score');
    if (!el) return;
    el.textContent = scoreStr(p.score);
    el.classList.remove('pos', 'neg');
    if (p.score > 0) el.classList.add('pos'); else if (p.score < 0) el.classList.add('neg');
  }
  // Animation +1 / −1 flottante près du score.
  function flashVote(id, dir) {
    const el = document.getElementById('board-plus-' + id); if (!el) return;
    el.textContent = dir > 0 ? '+1' : '−1';
    el.classList.remove('up', 'down', 'go');
    void el.offsetWidth;
    el.classList.add(dir > 0 ? 'up' : 'down', 'go');
  }

  // Vote payé en bulletins, illimité. Batché (500 ms) pour limiter les écritures.
  const pending = {};   // id → { up, down }
  let flushTimer = null;
  function vote(id, dir) {
    const p = proposals.find(x => x.id === id); if (!p) return;
    const bal = (UI().getBallots ? UI().getBallots() : 0);
    if (bal < 1) { toast(L("Plus {{de:bulletins}} ! 🗳️"), 1800); UI().openBallotsInfo && UI().openBallotsInfo(); return; }
    // Optimiste : dépense 1 bulletin, met à jour le score, anime.
    if (UI().setBallots) UI().setBallots(bal - 1);
    if (dir > 0) p.up++; else p.down++;
    p.score = p.up - p.down;
    patchScore(p);
    flashVote(id, dir);
    const q = pending[id] || (pending[id] = { up: 0, down: 0 });
    if (dir > 0) q.up++; else q.down++;
    clearTimeout(flushTimer);
    flushTimer = setTimeout(flushVotes, 500);
  }
  async function flushVotes() {
    const batch = Object.entries(pending);
    for (const k of Object.keys(pending)) delete pending[k];
    for (const [id, q] of batch) {
      try {
        if (q.up)   { const r = await window.Auth.boardVote(id, 1, q.up);  applyVoteResult(id, r); }
        if (q.down) { const r = await window.Auth.boardVote(id, -1, q.down); applyVoteResult(id, r); }
      } catch (e) { toast(e.message || L("Vote impossible."), 2500); load(); }
    }
  }
  function applyVoteResult(id, r) {
    if (!r || !r.ok) return;
    if (typeof r.ballots === 'number' && UI().setBallots) UI().setBallots(r.ballots);   // solde bulletins = autorité serveur
    // On NE réécrit PAS le score depuis le serveur : l'affichage optimiste est déjà
    // juste pour NOS votes, et l'écraser avec une valeur ~500 ms plus vieille faisait
    // « sauter » le score quand d'autres votes étaient déjà en attente. (Les votes des
    // autres joueurs apparaissent au prochain chargement de la page.)
  }

  function showErr(msg) { const err = $('board-err'); if (err) { err.textContent = msg; err.hidden = false; } }

  async function post() {
    const inp = $('board-input'), err = $('board-err');
    if (err) err.hidden = true;
    const text = (inp && inp.value || '').trim();
    if (!text) { showErr(L("Écris ta proposition.")); return; }
    const btn = document.querySelector('[data-board="post"]');
    if (btn) btn.disabled = true;
    try {
      await window.Auth.boardPost(text);
      if (inp) inp.value = '';
      const cnt = $('board-count'); if (cnt) cnt.textContent = '0';
      toast(L("✅ Proposition publiée !"), 2500);
      await setSort('mine');                                   // affiche « Mes propositions »
      if (sortMode !== 'mine') await load();
    } catch (e) {
      if (e && /limite atteinte/i.test(e.message || '')) { await load(); openUpsell(); }
      else showErr(e.message || L("Publication impossible."));
    }
    if (btn) btn.disabled = false;
  }

  async function del(id) {
    if (!confirm(L("Supprimer ta proposition ?"))) return;
    try { await window.Auth.boardDelete(id); await load(); }
    catch (e) { toast(e.message || L("Suppression impossible."), 2500); }
  }

  // Pop-up : limite atteinte → passer à Premium (10) ou Premium+ (20)
  function openUpsell() {
    const m = $('modal-board-upgrade'); if (!m) return;
    const toPlus = tierLevel >= 2;
    $('board-upg-title').textContent = toPlus ? L("20 propositions avec Premium+") : L("10 propositions avec Premium");
    $('board-upg-desc').innerHTML = L("Tu as atteint ta limite de <strong>") + limit + L(" propositions</strong> sur La Place.<br><br>") +
      (toPlus
        ? L("Passe à <strong>Premium+</strong> pour publier jusqu'à <strong>20 propositions</strong> en même temps.")
        : L("Passe à <strong>Premium</strong> pour publier jusqu'à <strong>10 propositions</strong> en même temps (et <strong>20</strong> avec Premium+).")) +
      L("<br><br>Tu peux aussi supprimer une de tes propositions (✕) pour en publier une nouvelle.");
    $('board-upg-btn').textContent = toPlus ? L("⭐ Passer à Premium+") : L("⭐ Passer à Premium");
    m.hidden = false;
  }
  function closeUpsell() { const m = $('modal-board-upgrade'); if (m) m.hidden = true; }

  function openInfo()  { const m = $('modal-info-board'); if (m) m.hidden = false; }
  function closeInfo() { const m = $('modal-info-board'); if (m) m.hidden = true; }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-board]'); if (!el) return;
    const a = el.dataset.board;
    if (a === 'vote')       return vote(el.dataset.id, Number(el.dataset.dir));
    if (a === 'del')        return del(el.dataset.id);
    if (a === 'post')       return post();
    if (a === 'upsell')     return openUpsell();
    if (a === 'upgrade-close') return closeUpsell();
    if (a === 'upgrade-go') { closeUpsell(); return UI().openPaywall && UI().openPaywall(-1, 'board'); }
    if (a === 'sort')       return setSort(el.dataset.sort);
    if (a === 'info')       return openInfo();
    if (a === 'info-close') return closeInfo();
  });

  return { open };
})();
