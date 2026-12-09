/* ===========================================================
   HAPTIQUE (vibrations) — couche unique pour tout le jeu.
   - Natif iOS/Android : plugin @capacitor/haptics (retours riches).
   - Web (Android) : repli sur navigator.vibrate.
   - iOS Safari (web) : silencieux (API non supportée) → no-op.
   Tout est défensif : jamais bloquant, jamais d'erreur visible.
   Interrupteur global (réglages) : activable/désactivable par le joueur,
   persisté en localStorage. Quand OFF → toutes les méthodes sont des no-op.
   =========================================================== */
window.GameHaptics = (() => {
  const PREF_KEY = 'GAME_HAPTICS';
  let enabled = true;
  try { enabled = localStorage.getItem(PREF_KEY) !== '0'; } catch (_) {}   // défaut : activé

  function plugin() {
    try { return window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics; }
    catch (_) { return null; }
  }
  function webVibe(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (_) {} }

  function impact(style) {
    if (!enabled) return;
    const p = plugin();
    if (p && p.impact) { try { p.impact({ style: String(style || 'MEDIUM').toUpperCase() }); return; } catch (_) {} }
    webVibe(style === 'HEAVY' ? 40 : (style === 'LIGHT' ? 12 : 22));
  }
  function notify(type) {
    if (!enabled) return;
    const p = plugin();
    if (p && p.notification) { try { p.notification({ type: String(type || 'SUCCESS').toUpperCase() }); return; } catch (_) {} }
    webVibe(type === 'ERROR' ? [30, 50, 30] : (type === 'WARNING' ? [20, 40, 20] : [16, 30, 16]));
  }
  function selection() {
    if (!enabled) return;
    const p = plugin();
    if (p && p.selectionStart) { try { p.selectionStart(); p.selectionChanged && p.selectionChanged(); p.selectionEnd && p.selectionEnd(); return; } catch (_) {} }
    webVibe(8);
  }
  // Petite secousse UNIQUE et nette (frappe machine à écrire) : une impulsion
  // légère sans l'enchaînement start/changed/end de « selection » (qui oscille).
  function tick() {
    if (!enabled) return;
    const p = plugin();
    if (p && p.impact) { try { p.impact({ style: 'LIGHT' }); return; } catch (_) {} }
    webVibe(9);
  }

  function setEnabled(v) {
    enabled = !!v;
    try { localStorage.setItem(PREF_KEY, enabled ? '1' : '0'); } catch (_) {}
    if (enabled) tick();   // petit retour de confirmation à l'activation
  }
  function isEnabled() { return enabled; }

  return {
    light:   () => impact('LIGHT'),
    medium:  () => impact('MEDIUM'),
    heavy:   () => impact('HEAVY'),
    success: () => notify('SUCCESS'),
    warning: () => notify('WARNING'),
    error:   () => notify('ERROR'),
    selection,
    tick,
    setEnabled,
    isEnabled,
  };
})();
