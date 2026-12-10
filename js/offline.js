/* Page de secours de l'appli (offline.html) : retente le chargement du jeu en ligne
   dès que le site répond. Sonde légère en no-cors (réponse opaque = joignable). */
(() => {
  const SITE = 'https://' + String((window.THEME && window.THEME.brand && window.THEME.brand.domain) || location.host) + '/';
  const st = document.getElementById('st');
  let busy = false;

  // Le splash natif ne doit pas masquer cette page.
  try { window.Capacitor?.Plugins?.SplashScreen?.hide({ fadeOutDuration: 0 }); } catch (_) {}

  async function tryLoad(manual) {
    if (busy) return;
    busy = true;
    if (manual) st.textContent = L("Connexion…");
    try {
      await fetch(SITE + 'theme/assets/logo.png?ping=' + Date.now(), { mode: 'no-cors', cache: 'no-store' });
      st.textContent = L("Chargement du jeu…");
      location.replace(SITE);
      return;
    } catch (_) {
      if (manual) st.textContent = L("Toujours pas de réseau.");
    }
    busy = false;
  }

  document.getElementById('retry').addEventListener('click', () => tryLoad(true));
  window.addEventListener('online', () => tryLoad(false));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tryLoad(false); });
  setInterval(() => tryLoad(false), 4000);
  setTimeout(() => tryLoad(false), 800);
})();
