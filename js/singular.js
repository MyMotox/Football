/* ===========================================================
   SINGULAR : événements envoyés à l'attribution (apps iOS / Android)
   Le SDK natif compte seul installations et sessions. Ici on ajoute
   les moments clés du jeu : création de compte, connexion, tuto,
   campagne, paywall, pubs récompensées et ACHATS INTÉGRÉS (revenu).
   Sans le pont natif (web, ou ancienne version de l'app) : ne fait rien.
   =========================================================== */
window.GameTrack = (() => {
  function plugin() {
    const cap = window.Capacitor;
    if (!cap) return null;
    if (cap.Plugins && cap.Plugins.Singular) return cap.Plugins.Singular;
    return null;
  }
  // Le pont n'existe que dans l'app native à jour : on vérifie qu'il est vraiment exposé.
  function available() {
    const p = plugin();
    return !!(p && typeof p.event === 'function' && window.Capacitor?.isNativePlatform?.()
      && window.Capacitor?.isPluginAvailable?.('Singular') !== false);
  }
  function call(method, payload) {
    if (!available()) return;
    try {
      const r = plugin()[method](payload);
      if (r && typeof r.catch === 'function') r.catch(e => console.warn('[singular]', method, e && e.message));
    } catch (e) { console.warn('[singular]', method, e && e.message); }
  }

  // Attributs : texte ou nombre uniquement, 20 max.
  function clean(args) {
    const out = {};
    if (!args) return out;
    Object.keys(args).slice(0, 20).forEach(k => {
      const v = args[k];
      if (typeof v === 'string') out[k] = v.slice(0, 100);
      else if (typeof v === 'number' && Number.isFinite(v)) out[k] = v;
      else if (typeof v === 'boolean') out[k] = v ? 'true' : 'false';
    });
    return out;
  }

  function event(name, args) { call('event', { name, args: clean(args) }); }

  // Achat intégré confirmé par le serveur. amount en unités (ex. 4.99), currency ISO (EUR…).
  function revenue(currency, amount, args) {
    amount = Number(amount);
    if (!currency || !Number.isFinite(amount) || amount <= 0) return;
    call('revenue', { currency: String(currency).toUpperCase(), amount: Math.round(amount * 100) / 100, args: clean(args) });
  }

  let lastUser = null;
  function setUser(id) {
    if (!id || id === lastUser) return;
    lastUser = id;
    call('setCustomUserId', { id: String(id) });
  }
  function clearUser() {
    lastUser = null;
    call('unsetCustomUserId', {});
  }

  return { event, revenue, setUser, clearUser, available };
})();
