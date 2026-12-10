/* ===========================================================
   ADS, pubs interstitielles entre scénarios (non-premium)
   - Mobile (iOS/Android) : @capacitor-community/admob si installé
   - Web ou plugin absent : fallback "house ad" 5 s skippable
   - Skip natif au bout de 5 s sur AdMob (comportement standard
     interstitiel), pareil pour le fallback.
   =========================================================== */
window.GameAds = (() => {
  /* ----- IDs des blocs d'annonces AdMob : theme/theme.js → monetization.admob -----
     Vides = blocs de TEST officiels Google (fonctionnent tout de suite, ne rapportent rien).
     https://developers.google.com/admob/ios/test-ads · https://developers.google.com/admob/android/test-ads
     ⚠️ Ici = AD UNIT IDs (avec « / »). L'App ID (avec « ~ ») va dans Info.plist /
     AndroidManifest.xml : npm run theme:apply s'en charge. */
  const AD = ((window.THEME && window.THEME.monetization) || {}).admob || {};
  const AI_ = AD.ios || {}, AA_ = AD.android || {};
  const ADMOB_INTERSTITIAL_IOS     = AI_.interstitial || 'ca-app-pub-3940256099942544/4411468910';
  const ADMOB_INTERSTITIAL_ANDROID = AA_.interstitial || 'ca-app-pub-3940256099942544/1033173712';
  const ADMOB_REWARDED_IOS         = AI_.rewarded     || 'ca-app-pub-3940256099942544/1712485313';
  const ADMOB_REWARDED_ANDROID     = AA_.rewarded     || 'ca-app-pub-3940256099942544/5224354917';
  const ADMOB_BANNER_IOS           = AI_.banner       || 'ca-app-pub-3940256099942544/2934735716';
  const ADMOB_BANNER_ANDROID       = AA_.banner       || 'ca-app-pub-3940256099942544/6300978111';

  const SKIP_DELAY_MS = 5000;

  let admobInited = false;
  let admobInitPromise = null;
  let interstitialReady = false;   // un interstitiel est préchargé et prêt
  let rewardedReady = false;       // une pub récompensée est préchargée et prête
  let rewardedNoFill = false;      // dernier showRewarded : aucune pub n'a pu être chargée (≠ pub fermée trop tôt)

  function getAdMob() {
    return window.Capacitor?.Plugins?.AdMob || null;
  }
  function getPlatform() {
    return window.Capacitor?.getPlatform?.() || 'web';
  }
  function getInterstitialAdId() {
    const p = getPlatform();
    if (p === 'ios')     return ADMOB_INTERSTITIAL_IOS;
    if (p === 'android') return ADMOB_INTERSTITIAL_ANDROID;
    return null;
  }
  function getRewardedAdId() {
    const p = getPlatform();
    if (p === 'ios')     return ADMOB_REWARDED_IOS;
    if (p === 'android') return ADMOB_REWARDED_ANDROID;
    return null;
  }
  function getBannerAdId() {
    const p = getPlatform();
    if (p === 'ios')     return ADMOB_BANNER_IOS;
    if (p === 'android') return ADMOB_BANNER_ANDROID;
    return null;
  }
  // Les pubs (dont récompensée) ne fonctionnent qu'en natif iOS/Android.
  function rewardedSupported() {
    return !!getAdMob() && getPlatform() !== 'web';
  }

  // Demande explicite de l'App Tracking Transparency (iOS), AVANT toute pub /
  // collecte. Idempotente : si l'utilisateur a déjà répondu, aucun prompt.
  let attDone = false;
  async function requestTracking() {
    if (attDone) return;
    const am = getAdMob();
    if (!am || getPlatform() !== 'ios') { attDone = true; return; }
    try {
      if (typeof am.requestTrackingAuthorization === 'function') {
        await am.requestTrackingAuthorization();
      }
    } catch (e) {
      console.warn('ATT request failed', e);
    }
    attDone = true;
  }

  // Consentement RGPD (UMP / Funding Choices), requis dans l'EEE / UK / Suisse.
  // Demandé AVANT toute pub : affiche le formulaire Google si nécessaire (c'est lui
  // qui produit la chaîne TC). ⚠️ Ne BLOQUE JAMAIS les pubs : une erreur UMP (réseau,
  // formulaire qui ne s'ouvre pas…) retombe sur le comportement normal, sinon plus
  // aucune pub ne s'affiche. Le diagnostic est visible dans Réglages.
  let consentDone = false;
  let consentErrors = 0;
  let canRequestAds = null;          // valeur UMP (info / diagnostic)
  let privacyOptionsRequired = false;
  const diag = { consent: L("non demandé"), status: '-', canRequestAds: '-', form: '-', lastLoad: '-', init: '-' };
  const errMsg = (e) => String((e && (e.message || e.errorMessage || e.code)) || e || 'erreur').slice(0, 90);
  function applyConsentInfo(info) {
    if (!info) return;
    if (typeof info.canRequestAds === 'boolean') canRequestAds = info.canRequestAds;
    privacyOptionsRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
    diag.status = info.status || diag.status;
    diag.canRequestAds = String(canRequestAds);
  }
  async function requestConsent() {
    if (consentDone) return true;
    const am = getAdMob();
    if (!am || typeof am.requestConsentInfo !== 'function') { consentDone = true; diag.consent = 'indisponible'; return true; }
    try {
      let info = await am.requestConsentInfo();
      applyConsentInfo(info);
      diag.form = info && info.isConsentFormAvailable ? 'disponible' : 'aucun';
      if (info && info.status === 'REQUIRED') {
        if (info.isConsentFormAvailable && typeof am.showConsentForm === 'function') {
          try { info = await am.showConsentForm(); applyConsentInfo(info); diag.form = L("affiché"); }
          catch (e) { diag.form = L("erreur : {0}", [errMsg(e)]); }
        } else {
          console.warn('UMP : consentement requis mais aucun message RGPD disponible pour cette app (AdMob → Confidentialité et messages).');
        }
      }
      diag.consent = 'ok';
      // Encore « requis » (formulaire fermé sans choix, ou pas pu s'afficher) : on reposera la question à la pub suivante.
      consentDone = !(info && info.status === 'REQUIRED' && info.canRequestAds === false);
    } catch (e) {
      console.warn('UMP consent failed', e);
      diag.consent = L("erreur : {0}", [errMsg(e)]);
      // On réessaie une fois (prochaine pub), puis on laisse tomber pour la session.
      if (++consentErrors >= 2) consentDone = true;
    }
    return true;
  }
  // Google : ne demander des annonces que si l'UMP l'autorise (canRequestAds). Sinon, dans l'EEE / UK / Suisse,
  // la demande part SANS chaîne TC (alerte AdMob « Il manque une chaîne TC »). Valeur inconnue (UMP en erreur,
  // vieille appli sans UMP) → on ne bloque pas.
  function adsAllowed() { return canRequestAds !== false; }
  function diagnostics() {
    return L("Consentement : {0} · statut {1} · pubs autorisées {2} · formulaire {3} · init {4} · dernier chargement : {5}", [diag.consent, diag.status, diag.canRequestAds, diag.form, diag.init, diag.lastLoad]);
  }
  // Point d'entrée « Gérer mes choix publicitaires » (exigé par Google quand requis).
  function privacyOptionsNeeded() { return privacyOptionsRequired && !!getAdMob(); }
  async function showPrivacyOptions() {
    const am = getAdMob();
    if (!am || typeof am.showPrivacyOptionsForm !== 'function') return false;
    try {
      await am.showPrivacyOptionsForm();
      if (typeof am.requestConsentInfo === 'function') applyConsentInfo(await am.requestConsentInfo());
      return true;
    } catch (e) { console.warn('UMP privacy options failed', e); return false; }
  }

  async function initAdMob() {
    await requestConsent();   // formulaire RGPD d'abord (ne bloque jamais)
    if (admobInited) return true;
    if (admobInitPromise) return admobInitPromise;
    const am = getAdMob();
    if (!am) return false;
    admobInitPromise = (async () => {
      try {
        await requestTracking();              // prompt ATT iOS AVANT la pub
        await am.initialize({ initializeForTesting: false });
        admobInited = true;
        diag.init = 'ok';
        return true;
      } catch (e) {
        console.warn('AdMob init failed', e);
        diag.init = L("erreur : {0}", [errMsg(e)]);
        admobInitPromise = null;
        return false;
      }
    })();
    return admobInitPromise;
  }

  /** Précharge l'interstitiel pour un affichage instantané ensuite. */
  async function preloadInterstitial() {
    const am = getAdMob();
    if (!am) return false;
    if (!(await initAdMob())) return false;
    if (!adsAllowed()) return false;      // consentement RGPD pas encore donné
    const adId = getInterstitialAdId();
    if (!adId) return false;
    if (interstitialReady) return true;   // déjà préchargée, pas de re-prepare
    try {
      await am.prepareInterstitial({ adId });
      interstitialReady = true;
      diag.lastLoad = 'interstitiel ok';
      return true;
    } catch (e) {
      console.warn('AdMob prepare failed', e);
      diag.lastLoad = 'interstitiel : ' + errMsg(e);
      interstitialReady = false;
      return false;
    }
  }

  /** Affiche un interstitiel, résout quand l'utilisateur ferme la pub. */
  async function showInterstitial() {
    const am = getAdMob();
    if (am && (await initAdMob()) && adsAllowed()) {
      const adId = getInterstitialAdId();
      if (adId) {
        try {
          // Prépare UNIQUEMENT si aucune pub n'est déjà prête. Un double
          // prepare rechargeait une 2ᵉ pub pendant l'affichage (pic mémoire,
          // « tél figé ») et pouvait empêcher l'événement de fermeture.
          if (!interstitialReady) {
            try { await am.prepareInterstitial({ adId }); interstitialReady = true; diag.lastLoad = 'interstitiel ok'; }
            catch (e) { interstitialReady = false; diag.lastLoad = 'interstitiel : ' + errMsg(e); }
          }
          // Si finalement rien n'est prêt, on ne tente pas un show à vide
          // (qui figerait l'attente) → fallback house ad. Renvoie false (pas de vraie pub).
          if (!interstitialReady) { await showHouseAd(); return false; }

          // Résout à TRUE si une vraie pub a été affichée (fermée), FALSE sinon.
          const shown = await new Promise(async (resolve) => {
            let done = false, ok = false;
            const listeners = [];
            let safety = null;
            const finish = () => {
              if (done) return;
              done = true;
              interstitialReady = false;              // pub consommée
              if (safety) clearTimeout(safety);
              listeners.forEach(l => { try { l?.remove?.(); } catch (_) {} });
              resolve(ok);
            };
            // Fermeture = pub réellement vue ; échec = pas de pub.
            try { listeners.push(await am.addListener('interstitialAdDismissed', () => { ok = true; finish(); })); } catch (_) {}
            try { listeners.push(await am.addListener('interstitialAdFailedToShow', () => { ok = false; finish(); })); } catch (_) {}
            try {
              await am.showInterstitial();
              // Filet de sécurité : si aucun événement ne remonte, on ne
              // bloque pas le retour au jeu plus de 15 s (pub probablement vue).
              safety = setTimeout(() => { ok = true; finish(); }, 15_000);
            } catch (e) {
              console.warn('AdMob show failed, fallback', e);
              ok = false;
              finish();
              await showHouseAd();
            }
          });
          return shown;
        } catch (e) {
          console.warn('AdMob interstitial error, fallback', e);
        }
      }
    }
    await showHouseAd();
    return false;   // house ad / pas de plugin → aucune vraie pub
  }

  /** Modale "house ad" : pub fallback skippable au bout de 5 s. */
  function showHouseAd() {
    return new Promise((resolve) => {
      const overlay = document.getElementById('modal-house-ad');
      const btn     = document.getElementById('house-ad-skip');
      const label   = document.getElementById('house-ad-skip-label');
      if (!overlay || !btn || !label) { resolve(); return; }

      let remaining = Math.ceil(SKIP_DELAY_MS / 1000);
      btn.disabled = true;
      label.textContent = L("Passer dans {0} s", [remaining]);
      overlay.hidden = false;

      const tick = setInterval(() => {
        remaining -= 1;
        if (remaining > 0) {
          label.textContent = L("Passer dans {0} s", [remaining]);
        } else {
          clearInterval(tick);
          btn.disabled = false;
          label.textContent = L("Passer →");
        }
      }, 1000);

      const close = () => {
        if (btn.disabled) return;
        clearInterval(tick);
        overlay.hidden = true;
        btn.removeEventListener('click', close);
        resolve();
      };
      btn.addEventListener('click', close);
    });
  }

  /* ===========================================================
     PUB RÉCOMPENSÉE (+énergie)
     =========================================================== */

  /** Précharge la pub récompensée pour un affichage instantané. */
  async function preloadRewarded() {
    const am = getAdMob();
    if (!am || !rewardedSupported()) return false;
    if (rewardedReady) return true;
    if (!(await initAdMob())) return false;
    if (!adsAllowed()) return false;   // consentement RGPD pas encore donné
    const adId = getRewardedAdId();
    if (!adId) return false;
    try {
      await am.prepareRewardVideoAd({ adId });
      rewardedReady = true;
      diag.lastLoad = L("récompensée ok");
      return true;
    } catch (e) {
      console.warn('AdMob rewarded prepare failed', e);
      diag.lastLoad = L("récompensée : {0}", [errMsg(e)]);
      rewardedReady = false;
      return false;
    }
  }

  /**
   * Affiche la pub récompensée. Résout `true` si l'utilisateur a bien gagné
   * la récompense (a regardé jusqu'au bout), `false` sinon (fermée avant,
   * indispo, ou échec). Ne donne JAMAIS la récompense sans l'événement Reward.
   */
  async function showRewarded() {
    rewardedNoFill = false;
    const am = getAdMob();
    if (!am || !rewardedSupported()) { rewardedNoFill = true; return false; }
    if (!(await initAdMob())) { rewardedNoFill = true; return false; }
    if (!adsAllowed()) { rewardedNoFill = true; return false; }   // consentement RGPD pas encore donné
    const adId = getRewardedAdId();
    if (!adId) { rewardedNoFill = true; return false; }

    if (!rewardedReady) {
      try { await am.prepareRewardVideoAd({ adId }); rewardedReady = true; diag.lastLoad = L("récompensée ok"); }
      catch (e) { rewardedReady = false; rewardedNoFill = true; diag.lastLoad = L("récompensée : {0}", [errMsg(e)]); return false; }
    }

    return new Promise(async (resolve) => {
      let done = false, earned = false;
      const listeners = [];
      let safety = null, rewardTimer = null;
      const finish = () => {
        if (done) return;
        done = true;
        rewardedReady = false;                 // pub consommée
        if (safety) clearTimeout(safety);
        if (rewardTimer) clearTimeout(rewardTimer);
        listeners.forEach(l => { try { l?.remove?.(); } catch (_) {} });
        if (earned) window.GameTrack?.event('ad_rewarded_watched');
        resolve(earned);
      };
      // Dès que la récompense est validée, on ne dépend PLUS de l'événement de
      // fermeture (qui parfois ne remonte pas → UI figée). Filet court : on
      // débloque au bout de 3 s même si "Dismissed" n'arrive jamais.
      const markEarned = () => {
        earned = true;
        if (!rewardTimer && !done) rewardTimer = setTimeout(finish, 3000);
      };
      try { listeners.push(await am.addListener('onRewardedVideoAdReward',       markEarned)); } catch (_) {}
      try { listeners.push(await am.addListener('onRewardedVideoAdDismissed',    finish)); } catch (_) {}
      try { listeners.push(await am.addListener('onRewardedVideoAdFailedToShow', finish)); } catch (_) {}
      try {
        const r = await am.showRewardVideoAd();   // résout avec la récompense sur certaines plateformes
        if (r && (r.amount || r.type)) markEarned();
        // Filet global (au cas où AUCUN événement ne remonte) : 30 s au lieu de 90.
        safety = setTimeout(finish, 30_000);
      } catch (e) {
        console.warn('AdMob rewarded show failed', e);
        finish();
      }
    });
  }

  /* ===========================================================
     BANNIÈRE (bas de la page carte, non-premium)
     =========================================================== */
  let bannerShown = false;
  async function showBanner() {
    const am = getAdMob();
    if (!am || getPlatform() === 'web') return;
    if (bannerShown) return;
    if (!(await initAdMob())) return;
    if (!adsAllowed()) return;            // consentement RGPD pas encore donné
    const adId = getBannerAdId();
    if (!adId) return;
    // iOS : marge fixe qui place la bannière au-dessus du slider (calibré, OK en prod).
    // Android : bannière collée en bas (marge 0) + on remonte le slider en CSS via
    // la classe `has-ad-banner` (déterministe malgré la barre de navigation gestuelle).
    const android = getPlatform() === 'android';
    try {
      await am.showBanner({
        adId,
        adSize: 'ADAPTIVE_BANNER',
        position: 'BOTTOM_CENTER',
        margin: android ? 0 : 58,
        isTesting: false,
      });
      bannerShown = true;
      if (android) { try { document.body.classList.add('has-ad-banner'); } catch (_) {} }
    } catch (e) { console.warn('AdMob banner failed', e); }
  }
  async function hideBanner() {
    const am = getAdMob();
    try { document.body.classList.remove('has-ad-banner'); } catch (_) {}
    if (!am || !bannerShown) return;
    bannerShown = false;
    try { await am.removeBanner(); } catch (_) {
      try { await am.hideBanner(); } catch (__) {}
    }
  }
  function bannerSupported() { return !!getAdMob() && getPlatform() !== 'web'; }

  // Après chaque pub plein écran : la musique du jeu reprend (Android la met en pause).
  const afterAd = (fn) => async (...a) => {
    try { return await fn(...a); }
    finally { setTimeout(() => { try { window.GameAudio?.resumeMusic?.(); } catch (_) {} }, 300); }
  };

  return {
    initAdMob, requestTracking, requestConsent, privacyOptionsNeeded, showPrivacyOptions, diagnostics,
    preloadInterstitial, showInterstitial: afterAd(showInterstitial),
    preloadRewarded, showRewarded: afterAd(showRewarded), rewardedSupported, rewardedNoFill: () => rewardedNoFill,
    showBanner, hideBanner, bannerSupported,
  };
})();
