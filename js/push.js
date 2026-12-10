/* ===========================================================
   NOTIFICATIONS PUSH (serveur → téléphone) : @capacitor/push-notifications
   - Enregistre le jeton de l'appareil sur le compte (/api/push/register) dès que les
     notifications sont autorisées. Ne DEMANDE jamais l'autorisation lui-même : c'est
     GameNotifications (opt-in du jeu) qui le fait, puis appelle GamePush.register().
   - Tap sur une notification → ouvre l'écran visé (ex. la carte sur le département).
   - Sans le plugin (ancienne version de l'appli, web) : ne fait rien.
   =========================================================== */
window.GamePush = (() => {
  const plugin = () => window.Capacitor?.Plugins?.PushNotifications || null;
  const platform = () => (window.Capacitor && Capacitor.getPlatform && Capacitor.getPlatform()) || 'web';
  let listening = false, lastToken = null, pendingOpen = null;

  function listen() {
    const pn = plugin(); if (!pn || listening) return;
    listening = true;
    pn.addListener('registration', async (t) => {
      const token = t && t.value; if (!token) return;
      lastToken = token;
      // « provisoire » (iOS, sans fenêtre d'autorisation) : le serveur n'enverra que les push essentielles.
      let prov = false; try { prov = !!(await window.GameNotifications?.isQuiet?.()); } catch (_) {}
      window.Auth?.pushRegister?.(token, platform(), prov);
    });
    pn.addListener('registrationError', (e) => console.warn('push registration', e && e.error));
    // Notification reçue appli ouverte : petit toast (le système ne l'affiche pas toujours).
    pn.addListener('pushNotificationReceived', (n) => {
      try { window.GameHaptics?.medium?.(); } catch (_) {}   // vibre même si iOS n'en joue pas (app ouverte)
      try { if (n && (n.title || n.body)) window.GameUI?.toast?.(`${n.title ? n.title + ' · ' : ''}${n.body || ''}`, 5000); } catch (_) {}
    });
    pn.addListener('pushNotificationActionPerformed', (a) => {
      const data = (a && a.notification && a.notification.data) || {};
      open(data);
    });
  }
  function open(data) {
    if (!data || !data.screen) return;
    if (!window.GameUI || !window.GameUI.getUser || !window.GameUI.getUser()) { pendingOpen = data; return; }   // pas encore connecté : après le démarrage
    if (data.screen === 'map') window.GameUI.openMap?.(data.dep || null);
    else if (data.screen === 'inbox') window.GameUI.openInbox?.();   // annonce / message perso
    else if (data.screen === 'clan') { window.MP?.open?.(); setTimeout(() => window.Clans?.setView?.('partis'), 400); }   // chat du parti
    else if (data.screen === 'mp') { window.MP?.open?.(); setTimeout(() => window.Clans?.setView?.('debats'), 400); }   // débat multijoueur lancé
  }
  // À appeler quand l'utilisateur est connecté (et après toute autorisation des notifications).
  async function register() {
    const pn = plugin(); if (!pn) return false;
    listen();
    try {
      const p = await pn.checkPermissions();
      if (!p || p.receive !== 'granted') return false;
      await pn.register();   // → événement « registration » → jeton envoyé au serveur
      return true;
    } catch (_) { return false; }
  }
  function flushPending() { if (pendingOpen) { const d = pendingOpen; pendingOpen = null; setTimeout(() => open(d), 600); } }

  listen();   // écoute tôt : un tap qui a lancé l'appli est livré au démarrage
  return { register, flushPending, available: () => !!plugin(), token: () => lastToken };
})();
