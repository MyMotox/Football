/* ===========================================================
   PARTIS POLITIQUES (clans) — onglet « Partis » de la page Multijoueur
   Sans parti : promo Premium, créer, classement, recherche, liste (rejoindre / demander).
   Dans un parti : fiche, chat (rafraîchi toutes les 4 s), membres, demandes (admin),
   réglages (admin), classement hebdo, certification (par e-mail).
   Règles côté serveur : lib/clans.js.
   =========================================================== */
window.Clans = (() => {
  const $ = (id) => document.getElementById(id);
  const UI = () => window.GameUI || {};
  const toast = (m, ms) => UI().toast && UI().toast(m, ms);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString(I18N.tag);
  const api = (m, p, b) => window.Auth.clan(m, p, b);
  const CONTACT = 'contact@penguinstudio.fr';
  const TAB_KEY = 'GAME_MP_TAB';

  let st = null;           // réponse /api/clan/me
  let tab = 'chat';        // onglet du parti : chat | members | requests
  let chat = [], chatSince = 0, chatTimer = 0, query = '', listTimer = 0, pollN = 0;

  /* ---------- interrupteur Débats / Partis ---------- */
  function setView(v) {
    v = v === 'debats' ? 'debats' : 'partis';
    try { localStorage.setItem(TAB_KEY, v); } catch (_) {}
    document.querySelectorAll('.mp-sw').forEach(b => { const on = b.dataset.mpsw === v; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
    const d = $('mp-view-debats'), p = $('mp-view-partis');
    if (d) d.hidden = v !== 'debats';
    if (p) p.hidden = v !== 'partis';
    if (v === 'partis') load(); else { stopChat(); ensureState(); if (d && window.GAME_DUEL && typeof window.GAME_DUEL.hub === 'function') window.GAME_DUEL.hub(d); }
  }
  function restoreView() { let v = 'partis'; try { v = localStorage.getItem(TAB_KEY) || 'partis'; } catch (_) {} setView(v); }   // Partis par défaut
  const visible = () => { const p = $('mp-view-partis'); return p && !p.hidden && document.querySelector('.screen.active')?.dataset.screen === 'multiplayer'; };

  /* ---------- chargement + rendu ---------- */
  async function load() {
    const box = $('mp-view-partis'); if (!box) return;
    if (!st) box.innerHTML = L("<p class=\"mp-empty\"><span class=\"spinner spinner-sm\"></span> Chargement…</p>");
    try { st = await api('GET', 'me'); }
    catch (e) { box.innerHTML = '<p class="mp-empty">' + esc(e.status === 401 ? L("Connecte-toi pour rejoindre {{un:clan}}.") : e.message) + '</p>'; return; }
    render();
    updateNotifButtons();
  }
  function render() {
    const box = $('mp-view-partis'); if (!box || !st) return;
    if (st.clan) { box.innerHTML = clanHTML(st.clan); renderTab(); startChat(); maybeAskNotif(); }
    else { stopChat(); box.innerHTML = hubHTML(); loadList(); }
  }
  const photoHTML = (src, cls) => src ? `<img class="${cls}" src="${esc(src)}" alt="" />` : `<span class="${cls} clan-ph-empty">🏛️</span>`;
  const capTxt = (n, cap) => cap == null ? L("{0} membres · ∞", [fmt(n)]) : fmt(n) + '/' + cap;
  const cert = (on) => on ? L("<span class=\"clan-cert\" title=\"{{Clan}} certifié\">✔</span>") : '';

  // Sans parti
  function hubHTML() {
    const promo = st.canCreate ? '' : L("\n      <button class=\"clan-promo\" data-clan=\"promo\">\n        <span class=\"clan-promo-ico\">🏛️</span>\n        <span><b>Fonde ton propre parti</b><small>Avec Premium : 5 membres · Premium+ : 10 membres</small></span>\n        <span class=\"clan-promo-go\">›</span>\n      </button>");
    const cd = st.cooldownMs > 0 ? L("<p class=\"clan-note\">⏳ Tu as quitté {{un:clan}} : tu pourras en rejoindre un autre dans {0} h.</p>", [Math.ceil(st.cooldownMs / 3600000)]) : '';
    return L("{0}\n      <div class=\"clan-actions one\">\n        <button class=\"btn btn-primary clan-create\" data-clan=\"create\"><span class=\"btn-label btn-label-center\">🏛️ Fonder {{un:clan}}</span></button>\n      </div>\n      <p class=\"clan-rule\">🏆 Les trophées des membres s'additionnent. Chaque lundi, le top 3 se partage <b>{1}</b>, <b>{2}</b> et <b>{3}</b> {{bulletins}} 🗳️.</p>\n      {4}\n      <input class=\"clan-search\" id=\"clan-search\" type=\"search\" maxlength=\"28\" placeholder=\"🔎 Rechercher {{un:clan}}\" value=\"{5}\" autocomplete=\"off\" />\n      <div class=\"clan-list\" id=\"clan-list\"><p class=\"mp-empty\"><span class=\"spinner spinner-sm\"></span> Chargement…</p></div>\n      <button class=\"clan-link\" data-clan=\"certif\">✔ Tu représentes un vrai parti ? Demande la certification</button>", [promo, fmt(st.pool[0]), fmt(st.pool[1]), fmt(st.pool[2]), cd, esc(query)]);
  }
  async function loadList() {
    const box = $('clan-list'); if (!box) return;
    try {
      const r = await api('GET', 'list' + (query ? '?q=' + encodeURIComponent(query) : ''));
      if (!r.clans.length) { box.innerHTML = `<p class="mp-empty">${query ? L("Aucun{{e:clan}} {{clan}} ne correspond.") : L("Aucun{{e:clan}} {{clan}} pour l'instant. Crée-en un{{e:clan}} !")}</p>`; return; }
      box.innerHTML = r.clans.map(c => {
        const isFull = c.cap != null && c.count >= c.cap;
        const inClan = !!(st && st.clan);
        const btn = c.mine ? L("<span class=\"clan-btn mine\">{{Ton:clan}}</span>")
          : inClan ? ''   // déjà dans un parti : on consulte seulement (quitter d'abord pour rejoindre)
          : c.pending ? L("<button class=\"clan-btn wait\" data-clan=\"cancel\" data-id=\"{0}\">⏳ En attente</button>", [c.id])
          : isFull ? L("<span class=\"clan-btn full\">Complet</span>")
          : `<button class="clan-btn ${c.open ? 'go' : 'ask'}" data-clan="join" data-id="${c.id}" data-open="${c.open ? 1 : 0}">${c.open ? L("Rejoindre") : 'Demander'}</button>`;
        return L("<div class=\"clan-card\">{0}\n          <div class=\"clan-card-txt\"><b>{1}{2}</b>\n            <small>👥 {3} · {4}</small>\n            <span class=\"clan-troph\" title=\"Trophées gagnés cette semaine\">🏆 <b>{5}</b> trophée{6}</span></div>{7}</div>", [photoHTML(c.photo, 'clan-ph'), esc(c.name), cert(c.certified), capTxt(c.count, c.cap), c.open ? '🔓 Ouvert' : L("🔒 Sur demande"), fmt(c.week), c.week > 1 ? 's' : '', btn]);
      }).join('') + (r.total > r.clans.length ? L("<p class=\"clan-note\">{0} autres partis : affine ta recherche.</p>", [fmt(r.total - r.clans.length)]) : '');
    } catch (e) { box.innerHTML = '<p class="mp-empty">' + esc(e.message) + '</p>'; }
  }

  // Dans un parti : une barre compacte (photo, nom, chiffres, 3 icônes), les onglets, puis le
  // contenu de l'onglet (le chat prend toute la hauteur restante). Offre 10 membres et
  // certification : dans « Gérer ».
  const ICO_GEAR = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></g></svg>';
  const ICO_EXIT = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M14 4H6v16h8M10 12h10M16.5 8.5 20 12l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function clanHTML(c) {
    const admin = c.adminId === myId();
    const isFull = c.cap != null && c.count >= c.cap;
    return L("<div class=\"clan-bar\">\n        {0}\n        <div class=\"clan-bar-txt\">\n          <b>{1}{2}</b>\n          <span>👥 {3}{4} · 🏆 {5}{6}</span>\n        </div>\n        {7}\n        {8}\n        <button class=\"clan-ico\" data-clan=\"leave\" aria-label=\"Quitter {{le:clan}}\" title=\"Quitter {{le:clan}}\">{9}</button>\n      </div>\n      <div class=\"clan-tabs\">\n        <button class=\"clan-tab\" data-clantab=\"chat\">💬 Chat</button>\n        <button class=\"clan-tab\" data-clantab=\"members\">👥 {10}</button>\n        {11}\n        <button class=\"clan-tab\" data-clantab=\"partis\">🔎 {{Clans}}</button>\n      </div>\n      <div class=\"clan-pane\" id=\"clan-pane\"></div>", [photoHTML(c.photo, 'clan-ph'), esc(c.name), cert(c.certified), capTxt(c.count, c.cap), isFull ? L(" · complet") : '', fmt(c.week.score), c.week.rank ? ` · #${c.week.rank}` : '', notifBtnHTML(), admin ? L("<button class=\"clan-ico\" data-clan=\"edit\" aria-label=\"Gérer {{le:clan}}\" title=\"Gérer {{le:clan}}\">{0}</button>", [ICO_GEAR]) : '', ICO_EXIT, c.count, admin ? L("<button class=\"clan-tab\" data-clantab=\"requests\"><span class=\"clan-tab-t\">📨 Demandes</span>{0}</button>", [c.requestCount ? `<i class="clan-badge">${c.requestCount > 9 ? '9+' : c.requestCount}</i>` : '']) : '']);
  }
  const myId = () => (UI().getUser && UI().getUser() || {}).id;

  /* ---------- notifications des messages du parti ----------
     Chef : activées par défaut. Membre qui arrive : une pop-up lui demande son choix.
     Tout le monde : bouton à 2 états sous la fiche du parti. */
  const BELL = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z M10 20a2 2 0 0 0 4 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  const BELL_OFF = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M6 16V11a6 6 0 0 1 9.5-4.9M18 11v5l1.5 2h-15M10 20a2 2 0 0 0 4 0M4 4l16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  function notifBtnHTML() {
    const on = !!(st && st.notif && st.notif.on);
    const lbl = on ? L("Désactiver les messages {{du:clan}} et {{des:debats}}") : L("Activer les messages {{du:clan}} et {{des:debats}}");
    return `<button class="clan-ico clan-notif${on ? ' on' : ''}" data-clan="notif" aria-pressed="${on}" aria-label="${lbl}" title="${lbl}">${on ? BELL : BELL_OFF}</button>`;
  }
  // Bouton de la page Débats : même réglage que la cloche du parti
  function updateNotifButtons() {
    const bell = document.querySelector('#mp-view-partis .clan-notif');
    if (bell) bell.outerHTML = notifBtnHTML();
    const on = !!(st && st.notif && st.notif.on);
    document.querySelectorAll('.mp-notif-btn').forEach(b => {
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
      b.innerHTML = `<span class="btn-label btn-label-center">${on ? BELL : BELL_OFF}<span>${on ? L("Notifs activées") : L("Activer les notifs")}</span></span>`;
      b.title = on ? L("Désactiver les notifications ({{debats}} lancés et messages {{du:clan}})") : L("Être prévenu quand un joueur lance {{un:debat}} (et des messages de {{ton:clan}})");
    });
  }
  async function ensureState() { if (!st) { try { st = await api('GET', 'me'); } catch (_) {} } updateNotifButtons(); }
  let notifAskedSession = false;
  function maybeAskNotif() {
    if (!st || !st.clan || !st.notif || st.notif.asked || notifAskedSession) return;
    if (st.clan.adminId === myId()) return;          // le chef est notifié d'office
    notifAskedSession = true;
    modal(L("<div class=\"modal-mini-icon\">💬</div><h3 class=\"modal-title\">Messages {{du:clan}}</h3>\n      <p class=\"modal-mini-desc\">Veux-tu recevoir une notification quand un membre de <b>{0}</b> écrit dans le chat, et quand un joueur lance {{un:debat}} multijoueur ? Tu pourras changer d'avis à tout moment avec la cloche en haut {{du:clan}}.</p>\n      <div class=\"modal-mini-actions\"><button class=\"btn btn-ghost\" data-clan=\"notif-no\"><span class=\"btn-label btn-label-center\">Non merci</span></button>\n      <button class=\"btn btn-primary\" data-clan=\"notif-yes\"><span class=\"btn-label btn-label-center\">Activer</span></button></div>", [esc(st.clan.name)]));
  }
  async function setNotif(on, el) {
    if (el) el.disabled = true;
    try {
      if (on) {   // autorisation du téléphone + jeton push, sinon rien ne peut arriver
        let ok = true;
        try { ok = !!(await window.GameNotifications?.requestPermission?.()); } catch (_) { ok = false; }
        try { await window.GamePush?.register?.(); } catch (_) {}
        if (!ok && window.GamePush?.available?.()) toast(L("Autorise les notifications de {{marque}} dans les réglages de ton téléphone pour les recevoir."), 4200);
      }
      const r = await api('POST', 'notif', { on });
      st.notif = r.notif;
      updateNotifButtons();
      toast(on ? L("🔔 Tu seras prévenu des messages {{du:clan}} et {{des:debats}} lancés") : L("🔕 Notifications {{du:clan}} et {{des:debats}} désactivées"), 2600);
    } catch (e) { toast(e.message, 3000); }
    finally { if (el) el.disabled = false; }
  }
  function renderTab() {
    const c = st.clan, pane = $('clan-pane'); if (!c || !pane) return;
    if (tab === 'requests' && c.adminId !== myId()) tab = 'chat';
    document.querySelectorAll('.clan-tab').forEach(b => b.classList.toggle('on', b.dataset.clantab === tab));
    if (tab === 'partis') {
      pane.innerHTML = L("<input class=\"clan-search\" id=\"clan-search\" type=\"search\" maxlength=\"28\" placeholder=\"🔎 Rechercher {{un:clan}}\" value=\"{0}\" autocomplete=\"off\" />\n        <p class=\"clan-note\">Pour rejoindre {{un:clan}} différent{{e:clan}}, quitte d'abord {{ton:clan}}.</p>\n        <div class=\"clan-list\" id=\"clan-list\"><p class=\"mp-empty\"><span class=\"spinner spinner-sm\"></span> Chargement…</p></div>", [esc(query)]);
      loadList();
    }
    else if (tab === 'members') pane.innerHTML = '<div class="clan-members">' + c.members.map(m => memberHTML(m, c)).join('') + '</div>';
    else if (tab === 'requests') pane.innerHTML = c.requests && c.requests.length
      ? '<div class="clan-members">' + c.requests.map(r => L("<div class=\"clan-mem\">{0}<span class=\"clan-mem-n\"><b>{1}</b><small>🏆 {2}</small></span>\n          <button class=\"clan-btn\" data-clan=\"accept\" data-uid=\"{3}\">Accepter</button><button class=\"clan-btn off\" data-clan=\"refuse\" data-uid=\"{4}\">✕</button></div>", [photoHTML(r.photo, 'clan-ava'), esc(r.name), fmt(r.trophies), r.id, r.id])).join('') + '</div>'
      : L("<p class=\"mp-empty\">Aucune demande en attente.</p>");
    else {
      pane.innerHTML = L("<div class=\"clan-chat\" id=\"clan-chat\"></div>\n        <form class=\"clan-send\" id=\"clan-send\"><input id=\"clan-input\" maxlength=\"300\" placeholder=\"Écris à {{ton:clan}}…\" autocomplete=\"off\" /><button type=\"submit\" aria-label=\"Envoyer\">➤</button></form>");
      renderChat(true);
    }
  }
  function memberHTML(m, c) {
    const admin = c.adminId === myId(), self = m.id === myId();
    const canLead = m.premium || c.certified;   // admin = membre Premium ou Premium+ uniquement
    const acts = admin && !self ? `${canLead ? `<button class="clan-mini" data-clan="promote" data-uid="${m.id}" title="Nommer admin">👑</button>` : ''}<button class="clan-mini danger" data-clan="kick" data-uid="${m.id}" title="Exclure">✕</button>` : '';
    return L("<div class=\"clan-mem\">{0}\n      <span class=\"clan-mem-n\"><b>{1}{2}</b>\n        <small>{3}{4}🏆 +{5} cette semaine</small></span>{6}</div>", [photoHTML(m.photo, 'clan-ava'), esc(m.name), self ? ' <em>(toi)</em>' : '', m.admin ? '<span class="clan-admin">ADMIN</span> ' : '', m.plus ? '<span class="clan-plus">⭐ Premium+</span> ' : m.premium ? '<span class="clan-prem">Premium</span> ' : '', fmt(m.week), acts]);
  }

  /* ---------- chat ---------- */
  function renderChat(scrollEnd) {
    const box = $('clan-chat'); if (!box || !st.clan) return;
    const me = myId(), admin = st.clan.adminId === me;
    const atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    box.innerHTML = chat.length ? chat.map(m => {
      if (m.sys === 'join') {   // message automatique : un nouveau membre arrive
        const at = new Date(m.ts).toLocaleTimeString(I18N.tag, { hour: '2-digit', minute: '2-digit' });
        return L("<p class=\"clan-sys\"><span><b>{0}</b> a rejoint {{le:clan}}</span><time>{1}</time></p>", [esc(m.n), at]);
      }
      const mine = m.uid === me;
      const time = new Date(m.ts).toLocaleTimeString(I18N.tag, { hour: '2-digit', minute: '2-digit' });
      const tool = admin ? `<button class="clan-msg-x" data-clan="delmsg" data-mid="${m.id}" title="Supprimer">🗑️</button>` : (!mine ? `<button class="clan-msg-x" data-clan="report" data-mid="${m.id}" title="Signaler">⚑️</button>` : '');
      return `<div class="clan-msg${mine ? ' me' : ''}"><div class="clan-msg-h"><b>${esc(m.n)}</b>${m.uid === st.clan.adminId ? '<span class="clan-admin">ADMIN</span>' : ''}<time>${time}</time>${tool}</div><p>${esc(m.t)}</p></div>`;
    }).join('') : L("<p class=\"mp-empty\">Aucun message. Lance la discussion !</p>");
    if (scrollEnd || atEnd) box.scrollTop = box.scrollHeight;
  }
  async function pollChat() {
    if (!visible() || !st || !st.clan) return stopChat();
    try {
      // « since » = dernier message RENVOYÉ PAR LE SERVEUR (jamais celui qu'on vient d'envoyer) + dédoublonnage par id
      const r = await api('GET', 'chat?since=' + Math.max(0, chatSince - 5000));
      const known = new Set(chat.map(m => m.id));
      const fresh = r.messages.filter(m => !known.has(m.id));
      if (r.messages.length) chatSince = Math.max(chatSince, r.messages[r.messages.length - 1].ts);
      if (fresh.length) { chat = chat.concat(fresh).sort((a, b) => a.ts - b.ts).slice(-100); if (tab === 'chat') renderChat(false); }
    } catch (_) {}
    // toutes les ~20 s : la fiche du parti (nouveaux membres, demandes, trophées)
    if (++pollN % 5 === 0) { try { const me = await api('GET', 'me'); if (!me.clan || !st.clan || me.clan.id !== st.clan.id) { st = me; return render(); } st = me; refreshHead(); } catch (_) {} }
  }
  function startChat() {
    stopChat();
    if (!st || !st.clan) return;
    chat = []; chatSince = 0; pollChat();
    chatTimer = setInterval(pollChat, 4000);
  }
  function stopChat() { clearInterval(chatTimer); chatTimer = 0; }
  // Met à jour l'en-tête et les onglets sans toucher au chat ni au champ de saisie
  function refreshHead() {
    const box = $('mp-view-partis'); if (!box || !st.clan) return;
    const tmp = document.createElement('div'); tmp.innerHTML = clanHTML(st.clan);
    ['.clan-bar', '.clan-tabs'].forEach(sel => { const a = box.querySelector(sel), b = tmp.querySelector(sel); if (a && b) a.replaceWith(b); });
    document.querySelectorAll('.clan-tab').forEach(b => b.classList.toggle('on', b.dataset.clantab === tab));
    if (tab !== 'chat') renderTab();
  }
  async function send() {
    const inp = $('clan-input'); const text = (inp && inp.value || '').trim(); if (!text) return;
    inp.disabled = true;
    try { const r = await api('POST', 'chat', { text }); chat.push(r.message); inp.value = ''; renderChat(true); }
    catch (e) { toast(e.message, 2800); }
    finally { inp.disabled = false; inp.focus(); }
  }

  /* ---------- fenêtre générique ---------- */
  function modal(html) { const b = $('clan-modal-body'), m = $('modal-clan'); if (!b || !m) return; b.innerHTML = '<button class="modal-x" data-clan="close" aria-label="Fermer">✕</button>' + html; m.hidden = false; }
  function closeModal() { const m = $('modal-clan'); if (m) m.hidden = true; }
  function confirmBox(title, text, action, extra) {
    modal(L("<h3 class=\"modal-title\">{0}</h3><p class=\"modal-mini-desc\">{1}</p>\n      <div class=\"modal-mini-actions\"><button class=\"btn btn-ghost\" data-clan=\"close\"><span class=\"btn-label btn-label-center\">Annuler</span></button>\n      <button class=\"btn btn-primary\" data-clan=\"{2}\" {3}><span class=\"btn-label btn-label-center\">Confirmer</span></button></div>", [title, text, action, extra || '']));
  }
  function promo(plus) {
    modal(L("<div class=\"modal-mini-icon\">🏛️</div><h3 class=\"modal-title\">{0}</h3>\n      <div class=\"clan-offers\">\n        <div class=\"clan-offer{1}\"><b>Premium</b><ul><li>🏛️ Crée {{ton:clan}}</li><li>👥 Jusqu'à <b>5 membres</b></li><li>🖼️ Nom, photo, parti ouvert ou sur demande</li><li>💬 Chat {{de:clan}}</li></ul></div>\n        <div class=\"clan-offer{2}\"><b>Premium+ ⭐</b><ul><li>Tout le Premium</li><li>👥 Jusqu'à <b>10 membres</b></li><li>🏆 Plus de membres = plus de trophées</li></ul></div>\n      </div>\n      <p class=\"modal-mini-desc\">🏆 Le top 3 {{des:clans}} se partage chaque semaine <b>10 000</b>, <b>5 000</b> et <b>2 500</b> {{bulletins}} 🗳️.<br>✔ {{Les:clans}} <b>certifiés</b> ont des places illimitées.</p>\n      {3}\n      <button class=\"btn btn-plus-gold\" data-clan=\"pay\" data-r=\"partyplus\"><span class=\"btn-label btn-label-center\">Voir Premium+ ⭐</span></button>", [plus ? L("{{Un:clan}} de 10 membres") : 'Fonde {{ton:clan}}', plus ? '' : ' hl', plus ? ' hl' : '', plus ? '' : '<button class="btn btn-primary" data-clan="pay" data-r="party"><span class="btn-label btn-label-center">Voir Premium</span></button>']));
  }
  function certif() {
    const c = st && st.clan;
    const subject = encodeURIComponent(L("Certification {{de:clan}}") + (c ? ' : ' + c.name + ' (' + c.id + ')' : ''));
    const body = encodeURIComponent(L("Bonjour,\n\nJe représente officiellement {{le:clan}} suivant et je souhaite certifier {{son:clan}} dans {{marque}} :\n\n- {{Clan}} réel :\n- Ma fonction :\n- Lien vers une page officielle prouvant mon rôle :\n- Nom {{du:clan}} dans le jeu : ") + (c ? c.name : '') + L("\n- Mon pseudo dans le jeu : ") + (st && st.pseudo || '') + L("\n\nMerci !"));
    modal(L("<div class=\"modal-mini-icon\">✔</div><h3 class=\"modal-title\">Certifier {{ton:clan}}</h3>\n      <p class=\"modal-mini-desc\">La certification est réservée aux <b>représentants officiels d'un vrai {{clan}}</b> (élus, responsables, équipe de communication).<br><br>\n      {{Un:clan}} certifié reçoit :<br>✔ le <b>badge de certification</b><br>👥 des <b>places illimitées</b><br>🏷️ le droit de porter le <b>nom officiel</b> {{du:clan}}<br><br>\n      Écris-nous avec une preuve de ton rôle (adresse e-mail ou page officielle {{du:clan}}). Nous vérifions chaque demande à la main.</p>\n      <a class=\"btn btn-primary\" href=\"mailto:{0}?subject={1}&body={2}\"><span class=\"btn-label btn-label-center\">✉️ Écrire à {3}</span></a>", [CONTACT, subject, body, CONTACT]));
  }
  // Classement des partis : une vraie page (podium, liste, récompenses, semaine dernière)
  let boardFrom = 'multiplayer';
  async function board() {
    const cur = document.querySelector('.screen.active');
    if (cur && cur.dataset.screen !== 'clan-board') boardFrom = cur.dataset.screen || 'multiplayer';
    UI().showScreen && UI().showScreen('clan-board');
    const box = $('clan-board-page'); if (!box) return;
    box.innerHTML = L("<p class=\"mp-empty\"><span class=\"spinner spinner-sm\"></span> Chargement…</p>");
    box.scrollTop = 0;
    try {
      const r = await api('GET', 'leaderboard');
      const left = Math.max(0, r.weekEndsAt - Date.now()), dd = Math.floor(left / 86400000), hh = Math.floor(left % 86400000 / 3600000);
      const medal = ['🥇', '🥈', '🥉'];
      const top = r.rows.slice(0, 3), rest = r.rows.slice(3);
      // Podium : 2e · 1er · 3e
      const step = (x, i) => x ? `<div class="cb-step s${x.rank}${x.mine ? ' me' : ''}">
          <span class="cb-medal">${medal[x.rank - 1]}</span>${photoHTML(x.photo, 'cb-pph')}
          <b class="cb-pname">${esc(x.name)}${cert(x.certified)}</b>
          <span class="cb-score">🏆 ${fmt(x.score)}</span>
          <div class="cb-block"><span>${x.rank}</span><small>🗳️ ${fmt(r.pool[x.rank - 1])}</small></div>
        </div>` : `<div class="cb-step s${i + 1} empty"><span class="cb-medal">${medal[i]}</span><span class="cb-pph clan-ph-empty">?</span><b class="cb-pname">Place libre</b><span class="cb-score">🏆 0</span><div class="cb-block"><span>${i + 1}</span><small>🗳️ ${fmt(r.pool[i])}</small></div></div>`;
      const podium = r.rows.length ? `<div class="cb-podium">${step(top[1], 1)}${step(top[0], 0)}${step(top[2], 2)}</div>` : '';
      const rows = rest.map(x => L("<li class=\"{0}\"><b class=\"cb-rk\">#{1}</b>{2}\n          <span class=\"clan-mem-n\"><b>{3}{4}</b><small>👥 {5} membre{6}</small></span><span class=\"cb-pill\">🏆 {7}</span></li>", [x.mine ? 'me' : '', x.rank, photoHTML(x.photo, 'clan-ava'), esc(x.name), cert(x.certified), x.count, x.count > 1 ? 's' : '', fmt(x.score)])).join('');
      const mine = r.mine ? (r.mine.score > 0
          ? L("<div class=\"cb-mine\">🏛️ {{Ton:clan}} : <b>#{0}</b> <span class=\"cb-pill\">🏆 {1}</span></div>", [r.mine.rank, fmt(r.mine.score)])
          : L("<div class=\"cb-mine\">🏛️ {{Ton:clan}} n'a pas encore de trophée cette semaine : gagne {{des:debats}} pour le faire monter !</div>")) : '';
      const last = r.last.length ? L("<h3 class=\"cb-h\">Podium de la semaine dernière</h3><ol class=\"clan-board small\">{0}</ol>", [r.last.map(w => L("<li><b class=\"clan-rk\">{0}</b>{1}<span class=\"clan-mem-n\"><b>{2}</b><small>{3} 🗳️ gagnés par membre</small></span><span class=\"cb-pill\">🏆 {4}</span></li>", [medal[w.rank - 1], photoHTML(w.photo, 'clan-ava'), esc(w.name), fmt(w.share), fmt(w.score)])).join('')]) : '';
      box.innerHTML = L("\n        <div class=\"cb-hero\">\n          <div class=\"cb-hero-t\">🏆 Classement {{des:clans}}</div>\n          <div class=\"cb-hero-s\">Trophées gagnés en {{debat}} par les membres <b>cette semaine</b></div>\n          <div class=\"cb-timer\">⏱️ Fin de la semaine dans <b>{0} j {1} h</b></div>\n        </div>\n        <div class=\"cb-prizes\">\n          {2}\n        </div>\n        <p class=\"cb-note\">{{Les:bulletins}} du top 3 sont partagés à parts égales entre les membres {{du:clan}}.</p>\n        {3}\n        {4}\n        {5}\n        {6}", [dd, hh, [0, 1, 2].map(i => `<div class="cb-prize p${i + 1}"><span>${medal[i]}</span><b>${fmt(r.pool[i])}</b><small>{{bulletins}}</small></div>`).join(''), mine, podium || L("<p class=\"mp-empty\">Aucun trophée cette semaine. Gagne {{des:debats}} pour {{ton:clan}} !</p>"), rows ? `<ol class="clan-board cb-list">${rows}</ol>` : '', last]);
    } catch (e) { box.innerHTML = `<p class="mp-empty">${esc(e.message || L("Erreur de chargement."))}</p>`; }
  }
  // Création / réglages
  let pendingPhoto;   // undefined = inchangée, null = retirée, string = nouvelle
  function editForm(c) {
    pendingPhoto = undefined;
    modal(L("<h3 class=\"modal-title\">{0}</h3>\n      <form class=\"clan-form\" id=\"clan-form\">\n        <label class=\"clan-photo-pick\">{1}<span>📷 {2} la photo</span><input type=\"file\" accept=\"image/*\" id=\"clan-photo\" hidden /></label>\n        {3}\n        <input class=\"clan-search\" id=\"clan-name\" maxlength=\"28\" placeholder=\"Nom {{du:clan}}\" value=\"{4}\" autocomplete=\"off\" required />\n        <label class=\"clan-toggle\"><input type=\"checkbox\" id=\"clan-open\" {5} /> <span><b>{{Clan}} ouvert</b><small>Coché : on entre directement. Décoché : tu acceptes chaque demande.</small></span></label>\n        {6}\n        <p class=\"gate-err\" id=\"clan-err\" hidden></p>\n        <button class=\"btn btn-primary\" type=\"submit\" id=\"clan-save\"><span class=\"btn-label btn-label-center\">{7}</span></button>\n        {8}\n        {9}\n      </form>", [c ? L("⚙️ Gérer {{le:clan}}") : L("🏛️ Créer {{ton:clan}}"), photoHTML(c && c.photo, 'clan-ph big'), c && c.photo ? 'Changer' : 'Ajouter', c && c.photo ? L("<button type=\"button\" class=\"clan-link\" data-clan=\"nophoto\">Retirer la photo</button>") : '', esc(c ? c.name : ''), !c || c.open ? 'checked' : '', c ? '' : L("<p class=\"clan-note\">{{Ton:clan}} aura <b>{0} places</b>{1}. Les noms de vrais partis sont réservés {{au:clans}} certifiés.</p>", [st.capIfCreate, st.capIfCreate < 10 ? L(" (10 avec Premium+)") : '']), c ? L("Enregistrer") : 'Fonder {{le:clan}}', c && !c.certified && c.cap === 5 ? L("<button type=\"button\" class=\"clan-promo small\" data-clan=\"promo-plus\"><span class=\"clan-promo-ico\">⭐</span><span><b>Passe à 10 membres</b><small>{{Ton:clan}} double ses places avec Premium+</small></span><span class=\"clan-promo-go\">›</span></button>") : '', c && !c.certified ? L("<button type=\"button\" class=\"clan-link\" data-clan=\"certif\">✔ Demander la certification de {{ton:clan}}</button>") : '']));
  }
  function resizePhoto(file) {
    return new Promise((resolve, reject) => {
      const img = new Image(), url = URL.createObjectURL(file);
      img.onload = () => {
        const s = 160, k = Math.min(1, s / Math.max(img.width, img.height));
        const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
        resolve(cv.toDataURL('image/jpeg', 0.82));
      };
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Image illisible.')); };
      img.src = url;
    });
  }
  async function saveForm() {
    const err = $('clan-err'), btn = $('clan-save'); err.hidden = true; btn.disabled = true;
    const payload = { name: $('clan-name').value, open: $('clan-open').checked };
    if (pendingPhoto !== undefined) payload.photo = pendingPhoto;
    try {
      const r = await api('POST', st.clan ? 'update' : 'create', payload);
      st.clan = r.clan; if (!st.notif) st.notif = { on: st.clan.adminId === myId(), asked: false };   // nouveau parti : le chef est notifié d'office
      closeModal(); render(); toast(st.clan && payload.name ? L("🏛️ {{Clan}} enregistré") : L("Enregistré"), 2200);
      if (!st.clan) load();
    } catch (e) {
      if (e.code === 'premium') { closeModal(); return promo(false); }
      err.textContent = e.message; err.hidden = false;
    } finally { btn.disabled = false; }
  }
  // Pseudo obligatoire (le même que pour « Combien ça coûte ? »)
  let afterPseudo = null;
  function askPseudo(then) {
    afterPseudo = then;
    modal(L("<h3 class=\"modal-title\">Choisis ton pseudo</h3><p class=\"modal-mini-desc\">Il s'affiche dans {{ton:clan}}, dans le chat et dans les classements.</p>\n      <form class=\"clan-form\" id=\"clan-pseudo-form\"><input class=\"clan-search\" id=\"clan-pseudo\" maxlength=\"16\" placeholder=\"Ton pseudo (3 à 16 caractères)\" autocomplete=\"off\" />\n      <p class=\"gate-err\" id=\"clan-perr\" hidden></p><button class=\"btn btn-primary\" type=\"submit\"><span class=\"btn-label btn-label-center\">Valider</span></button></form>"));
  }

  /* ---------- actions ---------- */
  async function act(a, el) {
    const id = el.dataset.id, uid = el.dataset.uid, mid = el.dataset.mid;
    const run = async (fn, okMsg) => { el.disabled = true; try { await fn(); if (okMsg) toast(okMsg, 2200); } catch (e) { if (e.code === 'pseudo') return askPseudo(() => act(a, el)); toast(e.message, 3000); } finally { el.disabled = false; } };
    if (a === 'close') return closeModal();
    if (a === 'notif') { if (!st) await ensureState(); if (!st) return toast(L("Connecte-toi pour activer les notifications."), 2600); return setNotif(!(st.notif && st.notif.on), el); }
    if (a === 'notif-yes' || a === 'notif-no') { closeModal(); return setNotif(a === 'notif-yes', null); }
    if (a === 'promo') return promo(false);
    if (a === 'promo-plus') return promo(true);
    if (a === 'pay') { closeModal(); return UI().openPaywall && UI().openPaywall(-1, el.dataset.r); }
    if (a === 'certif') return certif();
    if (a === 'board') return board();
    if (a === 'board-back') return UI().showScreen && UI().showScreen(boardFrom || 'multiplayer');
    if (a === 'create') { if (!st.canCreate) return promo(false); if (!st.pseudo) return askPseudo(() => editForm(null)); return editForm(null); }
    if (a === 'edit') return editForm(st.clan);
    if (a === 'nophoto') { pendingPhoto = null; el.remove(); const ph = document.querySelector('#clan-form .clan-ph'); if (ph) ph.outerHTML = photoHTML(null, 'clan-ph big'); return; }
    if (a === 'join') return run(async () => { const r = await api('POST', 'join', { id }); if (r.joined) { toast(L("🏛️ Bienvenue dans {{le:clan}} !"), 2400); await load(); } else { toast(L("📨 Demande envoyée à l'admin"), 2400); load(); } });
    if (a === 'cancel') return run(async () => { await api('POST', 'cancel', { id }); load(); }, L("Demande annulée"));
    if (a === 'leave') return confirmBox(L("Quitter {{le:clan}} ?"), st.clan.adminId === myId() && st.clan.count > 1 ? (st.clan.certified ? L("Tu es l'admin : le membre le plus ancien prendra ta place (ou nomme toi-même un admin dans « Membres »).") : st.clan.members.some(m => !m.admin && m.premium) ? L("Tu es l'admin : le membre Premium le plus ancien prendra ta place (ou nomme toi-même un admin dans « Membres »).") : L("⚠️ Tu es le seul membre Premium : sans admin Premium, <b>{{le:clan}} sera dissous</b> et tous les membres libérés.")) + L(" Tu devras attendre 24 h pour rejoindre {{un:clan}} différent{{e:clan}}.") : L("Tu devras attendre 24 h pour rejoindre {{un:clan}} différent{{e:clan}}.") + (st.clan.count <= 1 ? L(" Tu es le dernier membre : {{le:clan}} sera dissous.") : ''), 'leave-ok');
    if (a === 'leave-ok') return run(async () => { await api('POST', 'leave', {}); closeModal(); st = null; load(); }, L("Tu as quitté {{le:clan}}"));
    if (a === 'accept' || a === 'refuse') return run(async () => { const r = await api('POST', 'request', { uid, accept: a === 'accept' }); st.clan = r.clan; render(); tab = 'requests'; renderTab(); });
    if (a === 'kick') return confirmBox(L("Exclure ce membre ?"), L("Il quittera {{le:clan}} immédiatement."), 'kick-ok', `data-uid="${uid}"`);
    if (a === 'kick-ok') return run(async () => { const r = await api('POST', 'kick', { uid }); st.clan = r.clan; closeModal(); tab = 'members'; render(); }, L("Membre exclu"));
    if (a === 'promote') return confirmBox('Nommer admin ?', L("Ce membre deviendra l'admin {{du:clan}} et tu perdras tes droits d'admin."), 'promote-ok', `data-uid="${uid}"`);
    if (a === 'promote-ok') return run(async () => { await api('POST', 'promote', { uid }); closeModal(); tab = 'members'; await load(); }, L("👑 Nouvel admin nommé"));
    if (a === 'delmsg') return run(async () => { await api('POST', 'chat/delete', { mid }); chat = chat.filter(m => m.id !== mid); renderChat(false); }, L("Message supprimé"));
    if (a === 'report') return run(async () => { await api('POST', 'report', { mid }); }, L("⚑️ Message signalé, merci"));
  }

  document.addEventListener('click', (e) => {
    const sw = e.target.closest('[data-mpsw]'); if (sw) { window.GameHaptics?.tick?.(); return setView(sw.dataset.mpsw); }
    const t = e.target.closest('[data-clantab]'); if (t) { tab = t.dataset.clantab; return renderTab(); }
    const el = e.target.closest('[data-clan]'); if (el) { e.preventDefault(); act(el.dataset.clan, el); }
  });
  document.addEventListener('submit', async (e) => {
    if (e.target.id === 'clan-send') { e.preventDefault(); return send(); }
    if (e.target.id === 'clan-form') { e.preventDefault(); return saveForm(); }
    if (e.target.id === 'clan-pseudo-form') {
      e.preventDefault();
      const err = $('clan-perr'); err.hidden = true;
      try { await window.Auth.setPseudo($('clan-pseudo').value); st.pseudo = $('clan-pseudo').value.trim(); closeModal(); toast(L("✅ Pseudo enregistré"), 2000); if (afterPseudo) afterPseudo(); }
      catch (x) { err.textContent = x.message; err.hidden = false; }
    }
  });
  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'clan-photo' || !e.target.files || !e.target.files[0]) return;
    try { pendingPhoto = await resizePhoto(e.target.files[0]); const ph = document.querySelector('#clan-form .clan-ph'); if (ph) ph.outerHTML = photoHTML(pendingPhoto, 'clan-ph big'); }
    catch (x) { toast(x.message, 2500); }
  });
  document.addEventListener('input', (e) => {
    if (e.target.id !== 'clan-search' || !document.getElementById('clan-list')) return;
    query = e.target.value.trim(); clearTimeout(listTimer); listTimer = setTimeout(loadList, 300);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopChat(); else if (visible() && st && st.clan) startChat(); });

  return { restoreView, setView, reload: load, stop: stopChat };
})();
