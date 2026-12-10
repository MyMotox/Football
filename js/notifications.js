/* ===========================================================
   NOTIFICATIONS, rappels de recharge d'énergie
   - Non-premium uniquement
   - Programme une notif : énergie pleine. Comme la régénération est déterministe
     (+1 toutes les 20 min), on calcule l'horodatage exact.
   - iOS natif : @capacitor/local-notifications (app fermée OK).
     Si le plugin n'est pas installé, fallback silencieux.
   - Web : Notification API + setTimeout (onglet ouvert seulement).
   =========================================================== */
window.GameNotifications = (() => {
  const APP_NAME    = (window.W || (x => x))('{{marque}}');
  const PREF_KEY    = 'GAME_NOTIF_PREF';
  const REGEN_MS    = 20 * 60 * 1000;   // 1 énergie / 20 minutes
  const ENERGY_MAX  = 30;
  const ID_HALF     = 1001; // énergie = 10
  const ID_FULL     = 1002; // énergie = 20
  const ID_DECAY    = 1003; // rappel décroissance popularité (candidat perso)
  const ID_RE       = [1011, 1012, 1013, 1014]; // relances de re-engagement J+1/2/3/7
  const ID_MP_RDV     = 1020; // rappel « débat multi programmé » (à l'heure H)
  const ID_MP_RDV_PRE = 1021; // rappel 10 min avant
  const ID_CALL       = 1030; // « ton appel vidéo est rechargé »
  const ID_STREAK     = 1040; // « ta série va s'éteindre ce soir »
  const MP_SUB_KEY    = 'GAME_MP_RDV_SUB';   // timestamp du RDV auquel on s'est abonné
  const DAY_MS      = 24 * 60 * 60 * 1000;
  const NAG_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // ne re-demande pas avant 7 j

  let webTimers = [];

  // Plugin natif, avec les jetons de vocabulaire du thème remplacés dans chaque notification.
  function getLN() {
    const ln = window.Capacitor?.Plugins?.LocalNotifications || null;
    if (!ln) return null;
    const TW = window.W || (x => x);
    return new Proxy(ln, { get(target, k) {
      const v = target[k];
      if (k === 'schedule') return (opts) => target.schedule(Object.assign({}, opts, { notifications: (opts && opts.notifications || []).map(n => Object.assign({}, n, { title: TW(n.title), body: TW(n.body) })) }));
      return typeof v === 'function' ? v.bind(target) : v;
    } });
  }
  function hasWebNotif() {
    return typeof window.Notification !== 'undefined';
  }
  function loadPref() {
    try { return JSON.parse(localStorage.getItem(PREF_KEY) || 'null') || {}; }
    catch (_) { return {}; }
  }
  function savePref(p) {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(p)); } catch (_) {}
  }

  /* ---------- Notifications PROVISOIRES (iOS, façon Duolingo) ----------
     iOS 12+ permet d'envoyer des notifs SANS fenêtre d'autorisation : elles arrivent
     discrètement dans le centre de notifications. Pour ne pas spammer, seules les plus
     efficaces passent dans ce mode (QUIET_KINDS) ; toutes les autres attendent la vraie
     autorisation. Les plugins Capacitor comptent « provisoire » comme « accordé » : on lit
     donc le vrai statut via le pont natif NotifAuth (AppDelegate.swift).
     Android : pas d'équivalent (Android 13+ demande toujours la permission). */
  const QUIET_KINDS = new Set(['streak', 'reengage']);
  const notifAuth = () => window.Capacitor?.Plugins?.NotifAuth || null;
  async function nativeStatus() {
    const na = notifAuth(); if (!na) return null;
    try { const r = await na.status(); return (r && r.status) || null; } catch (_) { return null; }
  }
  async function isQuiet() { return (await nativeStatus()) === 'provisional'; }
  // Peut-on programmer ce type de notif ? Autorisation complète → tout ; provisoire → la liste courte.
  async function canNotify(kind) {
    const s = await nativeStatus();
    if (s === 'provisional') return QUIET_KINDS.has(kind);
    return checkPermission();
  }
  // Au lancement (joueur connecté) : si jamais sollicité, autorisation provisoire en silence,
  // puis enregistrement du jeton push et (re)programmation des rappels autorisés.
  let lastRe = null, lastStreak = null;
  // Proposition d'activation « au bon moment » (iPhone en provisoire) : quand la série atteint
  // 3 jours, une seule fois, via la pop-up du jeu (« Plus tard » possible). La fenêtre d'Apple
  // ne s'ouvre que si le joueur touche « Activer ».
  const SOFT_KEY = 'GAME_NOTIF_SOFTASK';
  let softTimer = 0;
  async function maybeSoftAsk(streak) {
    if (!streak || !(streak.n >= 3) || !notifAuth()) return;
    try { if (localStorage.getItem(SOFT_KEY)) return; } catch (_) { return; }
    if (!(await isQuiet())) return;
    clearTimeout(softTimer);
    softTimer = setTimeout(() => {
      const scr = document.querySelector('.screen.active');
      const busy = document.querySelector('.modal:not([hidden])') || !scr || !['timeline', 'menu'].includes(scr.dataset.screen);
      if (busy) return;   // pas le bon moment : on retentera à la prochaine mise à jour de la série
      try { localStorage.setItem(SOFT_KEY, String(Date.now())); } catch (_) {}
      window.GameUI?.openNotifOptin?.(L("🔥 {0} jours de série ! Active les notifications pour ne jamais la perdre :", [streak.n]));
    }, 2500);
  }
  async function ensureQuiet() {
    const na = notifAuth(); if (!na) return null;
    let s = await nativeStatus();
    if (s !== 'notDetermined') return s;
    try { const r = await na.requestProvisional(); s = (r && r.status) || s; } catch (_) { return s; }
    if (s === 'provisional') {
      try { await window.GamePush?.register?.(); } catch (_) {}
      if (lastRe) scheduleReengagement(lastRe[0], lastRe[1]).catch(() => {});
      if (lastStreak) scheduleStreakReminder(lastStreak).catch(() => {});
    }
    return s;
  }

  /* Au lancement (appli native) : demande directement l'autorisation COMPLÈTE — bannières,
     sons et pastilles, livraison immédiate — au lieu des notifications provisoires (discrètes,
     sans son ni vibration). Joueurs déjà en provisoire : iOS affiche la vraie fenêtre une fois.
     Jamais sur le web (les navigateurs pénalisent les demandes non sollicitées). */
  async function ensureFull() {
    if (!getLN()) return false;
    if (await checkPermission()) { try { await window.GamePush?.register?.(); } catch (_) {} return true; }
    if ((await permissionState()) !== 'prompt') return false;   // refusé : seuls les Réglages du téléphone peuvent rétablir
    return await requestPermission();                             // → jeton push enregistré si accepté
  }

  async function checkPermission() {
    const s = await nativeStatus();
    if (s) return s === 'authorized' || s === 'ephemeral';   // provisoire ≠ autorisation complète
    const ln = getLN();
    if (ln) {
      try {
        const r = await ln.checkPermissions();
        return r?.display === 'granted';
      } catch (_) { return false; }
    }
    if (hasWebNotif()) return Notification.permission === 'granted';
    return false;
  }

  // État précis de la permission : 'granted' | 'denied' | 'prompt' | 'unsupported'.
  async function permissionState() {
    const s = await nativeStatus();
    if (s) return (s === 'authorized' || s === 'ephemeral') ? 'granted' : (s === 'denied' ? 'denied' : 'prompt');   // provisoire → on peut encore demander
    const ln = getLN();
    if (ln) {
      try { const r = await ln.checkPermissions(); const d = r && r.display;
        return d === 'granted' ? 'granted' : (d === 'denied' ? 'denied' : 'prompt'); }
      catch (_) { return 'prompt'; }
    }
    if (hasWebNotif()) {
      const p = Notification.permission;
      return p === 'granted' ? 'granted' : (p === 'denied' ? 'denied' : 'prompt');
    }
    return 'unsupported';
  }
  // Ouvre les réglages de l'app (best-effort natif) → true si une tentative a été lancée.
  async function openSettings() {
    try {
      const P = window.Capacitor && window.Capacitor.Plugins;
      if (P && P.NativeSettings && P.NativeSettings.open) { await P.NativeSettings.open({ optionAndroid: 'application_details', optionIOS: 'app' }); return true; }
      if (P && P.App && P.App.openUrl) { await P.App.openUrl({ url: 'app-settings:' }); return true; }
    } catch (_) {}
    return false;
  }

  async function requestPermission() {
    const ln = getLN();
    if (ln) {
      try {
        const r = await ln.requestPermissions();
        const ok = r?.display === 'granted';
        if (ok) { try { window.GamePush?.register?.(); } catch (_) {} }   // jeton push (alertes carte, résultats)
        return ok;
      } catch (_) { return false; }
    }
    if (hasWebNotif()) {
      if (Notification.permission === 'granted') return true;
      if (Notification.permission === 'denied')  return false;
      try {
        const r = await Notification.requestPermission();
        return r === 'granted';
      } catch (_) { return false; }
    }
    return false;
  }

  /**
   * Demande la permission au "bon" moment. Anti-nag : si l'utilisateur a déjà
   * refusé récemment, on n'insiste pas. À appeler en réponse à une action user.
   */
  async function ensurePermission() {
    if (await checkPermission()) return true;
    // iPhone (pont natif présent) : jamais de fenêtre automatique. La fenêtre d'Apple ne
    // s'affiche qu'UNE fois : un refus bloquerait aussi les notifications provisoires
    // (sans accord). On garde le provisoire et on propose l'activation plus tard (maybeSoftAsk).
    if (notifAuth()) { const ns = await nativeStatus(); if (ns === 'provisional' || ns === 'notDetermined') return false; }
    const pref = loadPref();
    if (pref.askedAt && Date.now() - pref.askedAt < NAG_COOLDOWN_MS) return false;
    savePref({ ...pref, askedAt: Date.now() });
    return await requestPermission();
  }

  function clearWebTimers() {
    webTimers.forEach(t => clearTimeout(t));
    webTimers = [];
  }

  // Nom ENTIER du candidat pour les notifications (prénom + nom).
  function candidateName(candidate) {
    if (!candidate) return L("Votre {{candidat}}");
    return String(candidate.name || '').trim() || L("Votre {{candidat}}");
  }

  /**
   * Calcule les horodatages cibles + planifie. À appeler après tout changement
   * d'énergie ou de statut premium. Annule d'abord les notifs précédentes.
   */
  async function scheduleEnergyAlerts(state, premiumUnlocked) {
    await cancelEnergyAlerts();

    if (!state || !state.candidate) return;
    if (!(await checkPermission())) return;      // pas de droit → on ne fait rien

    const energy   = state.energy   || 0;
    const energyAt = state.energyAt || Date.now();
    const now      = Date.now();
    const name     = candidateName(state.candidate);

    const items = [];

    // (Plus de rappel « baisse de popularité » : la relance J+3 le couvre déjà.)

    // Notifs d'énergie : non-premium uniquement (premium = énergie illimitée).
    if (!premiumUnlocked) {
      // À chaque tick (1 énergie), il s'écoule REGEN_MS depuis energyAt.
      const tFull = energyAt + Math.max(0, ENERGY_MAX - energy) * REGEN_MS;

      if (energy < ENERGY_MAX && tFull > now + 30_000) {
        items.push({
          id: ID_FULL,
          when: tFull,
          title: APP_NAME,
          body: L("{0} t'attend pour continuer {{son:campagne}} ! Énergie pleine.", [name]),
        });
      }
    }
    if (items.length === 0) return;
    const TW = window.W || (x => x);   // jetons de vocabulaire du thème
    items.forEach(i => { i.title = TW(i.title); i.body = TW(i.body); });

    // Plugin natif iOS (notif OS, app fermée) si dispo
    const ln = getLN();
    if (ln) {
      try {
        await ln.schedule({
          notifications: items.map(i => ({
            id: i.id,
            title: i.title,
            body: i.body,
            schedule: i.repeats
              ? { at: new Date(i.when), repeats: true, every: i.every, allowWhileIdle: true }
              : { at: new Date(i.when), allowWhileIdle: true },
          })),
        });
      } catch (e) { console.warn('LocalNotifications.schedule failed', e); }
      return;
    }

    // Fallback web : setTimeout (onglet ouvert seulement)
    items.forEach(i => {
      const delay = i.when - Date.now();
      const t = setTimeout(() => {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try { new Notification(i.title, { body: i.body, icon: 'theme/assets/logo.png' }); }
          catch (_) {}
        }
      }, delay);
      webTimers.push(t);
    });
  }

  async function cancelEnergyAlerts() {
    const ln = getLN();
    if (ln) {
      try {
        // ID_HALF / ID_DECAY ne sont plus programmées, mais on les annule pour nettoyer
        // celles déjà posées sur les téléphones (la baisse de popularité se répétait chaque jour).
        await ln.cancel({ notifications: [{ id: ID_HALF }, { id: ID_FULL }, { id: ID_DECAY }] });
      } catch (_) {}
    }
    clearWebTimers();
  }

  // Relances de retour, PERSONNALISÉES : J+3 puis J+7 sans jouer. Reprogrammées à chaque
  // ouverture → ne sonnent QUE si le joueur ne revient pas. Le cadeau promis est réel
  // (crédité par le serveur au retour : 100 bulletins après 3 jours, 300 après 7).
  // Natif uniquement (le web ne peut pas notifier appli fermée).
  async function scheduleReengagement(state, user) {
    lastRe = [state, user];
    const ln = getLN();
    if (!ln) return;
    try { await ln.cancel({ notifications: ID_RE.map(id => ({ id })) }); } catch (_) {}   // efface aussi les anciennes J+1/J+2
    if (!(await canNotify('reengage'))) return;
    const name = (state && state.candidate) ? candidateName(state.candidate) : L("{{Ton:candidat}}");
    const streak = user && user.streak && user.streak.n || 0;
    const depCode = user && user.home && user.home.dep;
    const depName = depCode ? (window.GameUI?.depName?.(depCode) || depCode) : '';
    const j3 = depName
      ? L("📉 {0} perd du terrain en {1}… Reviens défendre ton département : 100 {{bulletins}} t'attendent 🎁", [name, depName])
      : L("📉 {0} perd du terrain dans {{les:sondages}}… Reviens vite : 100 {{bulletins}} t'attendent 🎁", [name]);
    const j7 = streak > 1
      ? L("🔥 Ta série de {0} jours s'est éteinte, mais on t'a gardé 300 {{bulletins}} pour {1}. Rallume la flamme !", [streak, name])
      : L("🗳️ Ça fait une semaine ! On t'a gardé 300 {{bulletins}} pour relancer {{le:campagne}} de {0} 🎁", [name]);
    const now = Date.now();
    try {
      await ln.schedule({
        notifications: [
          { id: ID_RE[2], title: APP_NAME, body: j3, schedule: { at: new Date(now + 3 * DAY_MS), allowWhileIdle: true } },
          { id: ID_RE[3], title: APP_NAME, body: j7, schedule: { at: new Date(now + 7 * DAY_MS), allowWhileIdle: true } },
        ],
      });
    } catch (e) { console.warn('reengagement schedule failed', e); }
  }

  // Rappel du soir façon Duolingo : « ta série va s'éteindre ». Programmé pour ce soir si la
  // série n'est pas encore prolongée aujourd'hui, sinon pour demain soir (annulé dès qu'on joue).
  async function scheduleStreakReminder(streak) {
    lastStreak = streak;
    const ln = getLN();
    if (!ln) return;
    try { await ln.cancel({ notifications: [{ id: ID_STREAK }] }); } catch (_) {}
    maybeSoftAsk(streak);
    if (!streak || !(streak.n > 0) || !(await canNotify('streak'))) return;
    const at = new Date();
    if (streak.doneToday) { at.setDate(at.getDate() + 1); at.setHours(19, 30, 0, 0); }
    else {
      at.setHours(19, 30, 0, 0);
      if (at.getTime() < Date.now() + 5 * 60 * 1000) { at.setHours(22, 0, 0, 0); if (at.getTime() < Date.now() + 5 * 60 * 1000) return; }
    }
    const n = streak.n;
    const ice = streak.freezes > 0 ? L(" (ton gel 🧊 la protège une fois)") : '';
    const body = L("🔥 Ta série de {0} jour{1} va s'éteindre ! Joue un scénario avant minuit pour la garder{2}.", [n, n > 1 ? 's' : '', ice]);
    try { await ln.schedule({ notifications: [{ id: ID_STREAK, title: APP_NAME, body, schedule: { at, allowWhileIdle: true } }] }); }
    catch (e) { console.warn('streak reminder failed', e); }
  }

  /* ---------- RENDEZ-VOUS DÉBAT MULTI : rappel local (app fermée, natif) ----------
     L'heure est connue à l'avance (programmée par l'admin) → on peut poser une
     notif LOCALE sur l'appareil, sans push serveur. Rappel à H et 10 min avant. */
  function mpSubscribedAt() {
    try { return Number(localStorage.getItem(MP_SUB_KEY)) || 0; } catch (_) { return 0; }
  }
  async function subscribeMpEvent(at, title) {
    at = Number(at) || 0;
    if (!at || at <= Date.now() + 30_000) return false;   // rien à programmer (passé/imminent)
    // Action EXPLICITE du joueur → on demande toujours l'autorisation si pas déjà
    // accordée (on court-circuite l'anti-spam de ensurePermission). Si l'OS l'a déjà
    // refusée définitivement, requestPermission renvoie false → l'appelant invite à
    // l'activer dans les réglages.
    if (!(await checkPermission())) {
      const granted = await requestPermission();
      if (!granted) return false;
    }
    await unsubscribeMpEvent();
    const t = (title && String(title).trim()) ? String(title).trim() : L("{{Debat}} multijoueur");
    const items = [{ id: ID_MP_RDV, when: at, body: L("🎤 {0} — c'est maintenant ! Rejoins {{le:debat}} multijoueur. 🗳️", [t]) }];
    const pre = at - 10 * 60 * 1000;
    if (pre > Date.now() + 30_000) items.unshift({ id: ID_MP_RDV_PRE, when: pre, body: L("⏰ {0} dans 10 min ! Prépare-toi à débattre en multijoueur.", [t]) });
    const ln = getLN();
    if (ln) {
      try {
        await ln.schedule({ notifications: items.map(i => ({
          id: i.id, title: APP_NAME, body: i.body,
          schedule: { at: new Date(i.when), allowWhileIdle: true },
        })) });
      } catch (e) { console.warn('mp rdv schedule failed', e); return false; }
    } else {
      // Web : fallback minuteur (onglet ouvert seulement).
      items.forEach(i => {
        const delay = i.when - Date.now();
        if (delay > 0) setTimeout(() => {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            try { new Notification(APP_NAME, { body: (window.W || (x => x))(i.body), icon: 'theme/assets/logo.png' }); } catch (_) {}
          }
        }, delay);
      });
    }
    try { localStorage.setItem(MP_SUB_KEY, String(at)); } catch (_) {}
    return true;
  }
  async function unsubscribeMpEvent() {
    const ln = getLN();
    if (ln) { try { await ln.cancel({ notifications: [{ id: ID_MP_RDV }, { id: ID_MP_RDV_PRE }] }); } catch (_) {} }
    try { localStorage.removeItem(MP_SUB_KEY); } catch (_) {}
  }

  /* ---------- APPEL VIDÉO RECHARGÉ : rappel local à l'heure où l'appel revient ----------
     Ne DEMANDE jamais l'autorisation : on ne programme que si les notifs sont déjà activées.
     Même identifiant à chaque fois → un nouvel appel remplace le rappel précédent. */
  let callWebTimer = 0;
  async function scheduleCallReady(at, premium) {
    at = Number(at) || 0;
    const ln = getLN();
    if (ln) { try { await ln.cancel({ notifications: [{ id: ID_CALL }] }); } catch (_) {} }
    clearTimeout(callWebTimer);
    if (!at || at <= Date.now() + 30_000) return false;
    if (!(await checkPermission())) return false;
    const body = premium
      ? L("📹 Ton appel est rechargé : rappelle {{un:candidat}}, il t'attend !")
      : L("📹 Ton appel gratuit est rechargé ! {{Un:candidat}} attend ton coup de fil.");
    if (ln) {
      try { await ln.schedule({ notifications: [{ id: ID_CALL, title: APP_NAME, body, schedule: { at: new Date(at), allowWhileIdle: true } }] }); }
      catch (e) { console.warn('call ready schedule failed', e); return false; }
    } else {
      // Web : seulement si l'onglet reste ouvert
      callWebTimer = setTimeout(() => {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try { new Notification(APP_NAME, { body: (window.W || (x => x))(body), icon: 'theme/assets/logo.png' }); } catch (_) {}
        }
      }, at - Date.now());
    }
    return true;
  }

  return {
    ensureQuiet,
    ensureFull,
    isQuiet,
    scheduleCallReady,
    checkPermission,
    permissionState,
    openSettings,
    requestPermission,
    ensurePermission,
    scheduleEnergyAlerts,
    cancelEnergyAlerts,
    scheduleReengagement,
    scheduleStreakReminder,
    mpSubscribedAt,
    subscribeMpEvent,
    unsubscribeMpEvent,
  };
})();
