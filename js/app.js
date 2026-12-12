/* ===========================================================
   APP, auth flow, router, dialogue runtime, abort modal
   =========================================================== */
(() => {
  const { candidates, scenarios, timeline: timelineFull, timelineEclair: timelineEclairTheme = null, opponents = {}, cast = {} } = window.GAME_DATA;
  const TC = window.THEME_CONTENT || {};          // contenu du thème (theme/content.js)
  const THEME = window.THEME || {};               // configuration du thème (theme/theme.js)
  const BRAND = THEME.brand || {};
  const FEATURES = THEME.features || {};
  const W = window.W || (x => x);                 // vocabulaire du thème : W('{{candidat}}')
  // Scénarios de dialogue COURTS (7 tours + une chute finale). Le gain d'électeurs par
  // réponse est mis à l'échelle (×10/7) pour garder le même gain moyen par scénario
  // qu'avec l'ancien format de 10 tours.
  const DIALOGUE_TURNS = 7;
  const TUTO_TURNS = 3;   // 1er scénario pendant le tuto : version courte
  // Tours du scénario qu'on lance : 3 pour le 1er scénario du tuto, sinon 7
  const scenarioTurns = () => (window.GameCoach?.isActive() && !(GameState.get().completed || []).length) ? TUTO_TURNS : DIALOGUE_TURNS;
  const TURN_POP_SCALE = 10 / DIALOGUE_TURNS;
  const scaleTurnPop = p => Math.round((Number(p) || 0) * TURN_POP_SCALE);
  // Timeline ACTIVE (lue à l'exécution par renderTimeline/markCompleted/etc.) : dépend du mode.
  // « Campagne éclair » = frise courte du thème (content.timelines.eclair), sinon un
  // sous-ensemble réparti de la frise complète (~12 cases, en gardant la 1re et la finale).
  function buildEclairTimeline(full) {
    if (!Array.isArray(full) || !full.length) return [];
    const start = full[0].day || 0, n = Math.min(12, full.length);
    const out = [];
    for (let k = 0; k < n; k++) {
      const day = Math.round(start - k * start / (n - 1));
      let best = null, bd = Infinity;
      for (const node of full) { const d = Math.abs((node.day || 0) - day); if (d < bd && out.indexOf(node) === -1) { bd = d; best = node; } }
      if (best) out.push(best);
    }
    return out.sort((a, b) => b.day - a.day);
  }
  const timelineEclair = timelineEclairTheme || buildEclairTimeline(timelineFull);
  let timeline = timelineFull;
  function applyCampaignMode() {
    const before = timeline;
    const eclair = !!(window.GameState && GameState.getCampaignMode && GameState.getCampaignMode() === 'eclair');
    timeline = eclair ? timelineEclair : timelineFull;
    if (before !== timeline) { _kindMapRef = null; _kindMap = null; }   // invalide la carte des mini-jeux
  }

  /* ---------- MINI-JEUX : rotation des types de case (variété) ----------
     Chaque case JOUABLE non spéciale reçoit un TYPE de mini-jeu, en évitant
     deux fois le même d'affilée : débat → affiches → discours → twitter → …
     Les débats ciblés (adversaire nommé, second tour), les négociations locales
     (sc-signature) et l'élection (J-0) restent des DIALOGUES classiques pour ne
     pas casser la narration. Déterministe par index → stable entre les rendus,
     et appliqué AUX DEUX timelines (éclair ET complète). */
  let practice = null;   // mode arcade : { prevIdx } pendant une partie d'entraînement
  const MINIGAMES_READY = ['debat', 'poster', 'discours', 'twitter', 'budget'];   // types implémentés
  // 'manif' n'est PAS dans la rotation : uniquement sur des cases imposées (kind: 'manif').
  const MG = TC.minigames || {};
  // Habillage des mini-jeux (theme/skin.js → GAME_SKIN.minigames) : décors de remplacement, facultatifs.
  const SKIN_MG = (window.GAME_SKIN && window.GAME_SKIN.minigames) || {};
  const SKP = SKIN_MG.poster || {}, SKU = SKIN_MG.urne || {}, SKO = SKIN_MG.oeufs || {}, SKM = SKIN_MG.manif || {};   // textes des mini-jeux (theme/content.js → minigames)
  // Textes de décor / de mémoire des mini-jeux Urne et Œufs (content.minigames.<jeu>.texts).
  const UT = Object.assign({ banner: L("BUREAU DE VOTE"), poster1: L("VOTE<br>EN COURS"), poster2: L("🆔<br>PIÈCE<br>D'IDENTITÉ<br>OBLIGATOIRE"),
    memoCaught: L("Urne : pris la main dans le sac"), memoOk: L("Urne : {n} {{bulletins}} glissés en douce") }, (MG.urne && MG.urne.texts) || {});
  const OT = Object.assign({ screen: 'SHOW', screenSub: '{{ELECTION}}', memo: L("Show chahuté : {n} projectiles esquivés sur {total}") }, (MG.oeufs && MG.oeufs.texts) || {});
  const MINIGAME_EMOJI = {}, MINIGAME_LABEL = {};
  Object.keys(MG).forEach(k => { MINIGAME_EMOJI[k] = MG[k].emoji || '🎲'; MINIGAME_LABEL[k] = MG[k].label || MG[k].title || k; });
  if (!MINIGAME_EMOJI.appel) MINIGAME_EMOJI.appel = '📞';            // case « Coup de fil » (content.js → minigames.appel facultatif)
  if (!MINIGAME_LABEL.appel) MINIGAME_LABEL.appel = L("Coup de fil");
  // Case réservée à Premium+ (jaune) : toute case marquée plusOnly dans la frise du thème.
  // La case « Coup de fil » gratuite aussi, si le COMPTE l'a déjà faite (nouvelle campagne → Premium+).
  function needsPlus(node) { return !!(node && (node.plusOnly || (node.kind === 'appel' && currentUser && currentUser.callScenUsed))); }
  /* ---------- Cases « Coup de fil » (kind: 'appel') : un rival appelle le joueur en vidéo ----------
     callWith = id du personnage ; absent ou 'auto' → le rival le plus éloigné du joueur sur l'axe. */
  function callOpponentId(node) {
    if (!node || node.kind !== 'appel') return null;
    const st = GameState.get(), me = st.candidate || {}, myId = normalizeId(me.id || '');
    let id = node.callWith && node.callWith !== 'auto' && normalizeId(node.callWith) !== myId ? node.callWith : null;
    if (!id) {
      const ax = typeof me.axisStart === 'number' ? me.axisStart : (Number(st.politicalAxis) || 0);
      const far = candidates.filter(c => c && c.img && !c.exclusive && normalizeId(c.id) !== myId)
        .sort((a, b) => Math.abs((Number(b.axisStart) || 0) - ax) - Math.abs((Number(a.axisStart) || 0) - ax))[0];
      id = far ? far.id : null;
    }
    return id;
  }
  function callOpponent(node) { const id = callOpponentId(node); return id ? (candidates.find(c => normalizeId(c.id) === normalizeId(id)) || null) : null; }
  // Appareil sans micro / WebRTC, ou ancienne app native : la case est sautée.
  function callUnavailable(node) { return !!(node && node.kind === 'appel' && !(window.Call && Call.available && Call.available())); }
  // Format technique du scénario d'une case (interview, debate, meeting, negotiation, summit, crisis, terrain).
  // Genre d'un personnage du thème (content.js → characters[].gender)
  function genderOfId(id) { const c = candidates.find(x => normalizeId(x.id) === normalizeId(id)); return (c && c.gender) || null; }
  // Adversaire de la case finale : le 1er de content.finale.opponents qui n'est pas le joueur.
  function finaleOpponentId() {
    const player = GameState.get().candidate;
    const playerId = player ? normalizeId(player.id) : '';
    const list = ((TC.finale || {}).opponents || []).concat(candidates.filter(c => !c.exclusive).map(c => c.id));
    return list.find(id => normalizeId(id) !== playerId && candidates.some(c => normalizeId(c.id) === normalizeId(id))) || '';
  }
  function scenarioFormatOf(node) { const sc = node && scenarios.find(x => x.id === node.scenarioId); return (sc && sc.format) || ''; }
  function isPlusLocked(node) { return needsPlus(node) && !GameState.hasPremiumPlus(); }
  function isRotatableNode(node) {
    if (!node) return false;
    if (node.day === 0) return false;                 // élection finale
    if (node.opponent) return false;                  // débats ciblés + second tour
    if (scenarioFormatOf(node) === 'negotiation') return false;  // négociations
    return true;
  }
  let _kindMapRef = null, _kindMap = null;
  // Overrides fixes : (mode, prédicat) → type imposé sur une case précise.
  function kindOverride(node, isEclair) {
    if (node && node.kind) return node.kind;    // type imposé par la frise du thème
    return null;
  }
  function kindMap() {
    if (_kindMapRef === timeline && _kindMap) return _kindMap;
    const isEclair = !!(window.GameState && GameState.getCampaignMode && GameState.getCampaignMode() === 'eclair');
    const cycle = MINIGAMES_READY.slice();            // ex. ['debat','poster',…]
    const map = new Array(timeline.length).fill('debat');
    let prev = null, ci = 0;
    for (let i = 0; i < timeline.length; i++) {
      const ov = kindOverride(timeline[i], isEclair);
      if (ov) { map[i] = ov; prev = ov; continue; }    // case imposée (compte dans l'anti-répétition)
      if (!isRotatableNode(timeline[i])) { map[i] = 'debat'; prev = 'debat'; continue; }
      let pick = 'debat';
      for (let k = 0; k < cycle.length; k++) {         // prochain type ≠ précédent
        const cand = cycle[(ci + k) % cycle.length];
        if (cand !== prev) { pick = cand; ci = (ci + k + 1) % cycle.length; break; }
      }
      map[i] = pick; prev = pick;
    }
    _kindMapRef = timeline; _kindMap = map;
    return map;
  }
  function miniGameKindFor(idx) {
    const m = kindMap();
    return (idx >= 0 && idx < m.length) ? m[idx] : 'debat';
  }
  // Icône de la case selon le mini-jeu (null pour un débat → icône standard).
  function miniGameBubbleHTML(kind) {
    if (kind === 'discours') return '<img src="lower_left_fountain_pen.png" class="tl-icon" alt="">';   // stylo
    if (kind !== 'debat' && MINIGAME_EMOJI[kind]) return `<span class="tl-emoji" aria-hidden="true">${MINIGAME_EMOJI[kind]}</span>`;
    return null;
  }

  let askNotifOnResultClose = false;   // demander la permission notif au retour du 3e résumé
  // Campagne GAGNÉE = la case finale (J-0) est complétée avec ≥ 75 % de popularité.
  function electionNodeDone() {
    applyCampaignMode();
    for (let i = timeline.length - 1; i >= 0; i--) {
      if (timeline[i] && timeline[i].day === 0) return GameState.isCompleted(i);
    }
    return false;
  }
  function campaignWon() { return electionNodeDone() && (Number(GameState.get().popularity) || 0) >= 75; }
  // Choix du format au démarrage d'une NOUVELLE campagne.
  let campaignModeThen = null;
  function askCampaignMode(then) {
    campaignModeThen = then || (() => showScreen('timeline'));
    const m = $('#modal-campaign-mode');
    if (m) { m.hidden = false; }
    else { const cb = campaignModeThen; campaignModeThen = null; cb(); }
  }
  // Fermeture (croix / fond) sans choisir : on annule, le joueur reste sur l'écran
  // de choix du candidat (rien n'a encore été enregistré).
  function closeCampaignMode() {
    campaignModeThen = null;
    const m = $('#modal-campaign-mode'); if (m) m.hidden = true;
  }
  function chooseCampaignMode(mode) {
    GameState.setCampaignMode(mode);
    applyCampaignMode();
    const m = $('#modal-campaign-mode'); if (m) m.hidden = true;
    const cb = campaignModeThen; campaignModeThen = null;
    if (cb) cb();   // (le mode « sans filtre » est demandé au toucher d'une case « Coup de fil » ; par défaut : avec filtre)
  }

  /* ---------- DÉCOR 8-BIT de la frise (option, activé par défaut) ---------- */
  const PIXEL_BG_KEY = 'GAME_PIXEL_BG';
  function pixelBgOn() { try { return localStorage.getItem(PIXEL_BG_KEY) !== '0'; } catch (_) { return true; } }

  /* ---------- MODE SANS FILTRE (débats insultants), préférence par appareil ---------- */
  const UNFILTERED_KEY = 'GAME_UNFILTERED';
  function unfilteredOn() { if (FEATURES.unfiltered === false) return false; try { return localStorage.getItem(UNFILTERED_KEY) === '1'; } catch (_) { return false; } }
  if (FEATURES.unfiltered === false) { try { localStorage.setItem(UNFILTERED_KEY, '0'); } catch (_) {} }   // coupé par le thème
  // Stocké sur le COMPTE (serveur) + copie locale (lue par ai.js / auth.js) : le choix
  // suit le joueur à chaque connexion, sur tous ses appareils.
  function setUnfiltered(on, fromServer) {
    try { localStorage.setItem(UNFILTERED_KEY, on ? '1' : '0'); } catch (_) {}
    const t = $('#opt-unfiltered'); if (t) t.checked = !!on;
    if (!fromServer && currentUser) {
      currentUser.unfiltered = !!on;
      window.Auth?.savePrefs?.({ unfiltered: !!on });
    }
  }
  // À chaque connexion / vérification de session : on applique le choix du compte.
  // Compte sans choix enregistré (anciens joueurs) → on y remonte le choix local.
  function syncUnfilteredFromUser(user) {
    if (!user) return;
    if (typeof user.unfiltered === 'boolean') setUnfiltered(user.unfiltered, true);
    else if (unfilteredOn()) { user.unfiltered = true; window.Auth?.savePrefs?.({ unfiltered: true }); }
  }
  /* ---------- DOM helpers ---------- */
  const $  = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  // Produits in-app (theme.js → monetization) : <iapPrefix>.basique / .premium / .premiumplus
  const MON = THEME.monetization || {};
  const IAP_PREFIX = MON.iapPrefix || BRAND.appId || 'com.example.game';
  const IAP_TIER_PRODUCTS = {};
  Object.keys(MON.tiers || {}).forEach(k => { IAP_TIER_PRODUCTS[k] = IAP_PREFIX + '.' + k; });
  // Packs de bulletins (IAP CONSOMMABLES iOS/Android, ou Stripe web).
  // Packs de monnaie (IAP CONSOMMABLES iOS/Android, ou Stripe web) : <iapPrefix>.<key>
  const IAP_BALLOT_PRODUCTS = {};
  (MON.packs || []).forEach(p => { IAP_BALLOT_PRODUCTS[p.key] = IAP_PREFIX + '.' + p.key; });
  const BALLOT_PACKS = (MON.packs || []).map(p => ({ key: p.key, product: IAP_PREFIX + '.' + p.key, ballots: p.amount, eur: p.cents / 100, ...(p.wasCents ? { was: p.wasCents / 100 } : {}) }));
  const CUSTOM_CANDIDATE_KEY_PREFIX = 'GAME_CUSTOM_CANDIDATE_';

  // Objets à collectionner sur la frise (theme/content.js → collectibles). Le DERNIER est le plus prestigieux.
  const MONUMENTS_ALL = ((TC.collectibles || {}).items || []).slice();
  const COLLECTIBLES_DIR = 'theme/assets/collectibles/';
  let MONUMENTS = MONUMENTS_ALL;   // liste du mode en cours (recalculée par renderTimeline)

  let currentUser = null;
  let authResolved = false;   // true une fois la session vérifiée au démarrage
  // Niveau d'offre à partir de l'objet user serveur (tierLevel 0-3 ; compat premium).
  function tierFromUser(u) {
    if (u && typeof u.tierLevel === 'number') return u.tierLevel;
    return (u && u.premium) ? 2 : 0;
  }

  function getCustomCandidateKey() {
    return CUSTOM_CANDIDATE_KEY_PREFIX + (currentUser ? currentUser.email : 'guest');
  }

  function loadCustomCandidate() {
    try { return JSON.parse(localStorage.getItem(getCustomCandidateKey()) || 'null'); }
    catch (e) { return null; }
  }
  function saveCustomCandidateLocal(candidate) {
    try { localStorage.setItem(getCustomCandidateKey(), JSON.stringify(candidate)); }
    catch (e) { /* ignore */ }
  }

  function reloadCustomCandidate() {
    customCandidate = loadCustomCandidate();
    customCandidatePhoto = customCandidate?.photo || null;
  }

  let customCandidate = loadCustomCandidate();
  let customCandidatePhoto = customCandidate?.photo || null;
  let customEditMode = false;   // true = édition d'un candidat perso existant (garde la progression)
  let candidateItems = [];

  function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  function getAxisColor(a) {
    if (a <= -60) return '#d42828';
    if (a <= -20) return '#e26161';
    if (a < 20) return '#8c8c8c';
    if (a < 60) return '#4f80e0';
    return '#2654b5';
  }

  function buildCustomCandidate({ name, axisStart, photo, party, gender }) {
    const axis = Math.max(-100, Math.min(100, Number(axisStart) || 0));
    const AX = THEME.axis || {};
    const L = String((AX.left && AX.left.label) || 'Gauche').toUpperCase(), R = String((AX.right && AX.right.label) || 'Droite').toUpperCase();
    const style = axis <= -35 ? L("{0} PUR ET DUR", [L])
      : axis <= -10 ? L("{0} MODÉRÉ", [L])
      : axis >= 35 ? L("{0} PUR ET DUR", [R])
      : axis >= 10 ? L("{0} MODÉRÉ", [R])
      : L("ENTRE LES DEUX");

    return {
      id: 'custom',
      name: name || '{{Candidat}} custom',
      face: '🙂',
      photo: photo || null,
      style,
      party: (party && party.trim()) ? party.trim().slice(0, 40) : L("Indépendant"),
      gender: gender === 'f' ? 'f' : 'm',   // l'IA accorde au féminin / masculin ; « présidente » sur La Place
      color: getAxisColor(axis),
      description: L("{{Candidat}} créé par le joueur."),
      aiBrief: L("{{Candidat}} créé par le joueur. Ton direct, simple et personnel. Reste cohérent avec sa position de départ sur {{le:axe}}."),
      stats: {
        charisme: randInt(40, 95),
        intellect: randInt(40, 95),
        radicalite: randInt(20, 90),
      },
      axisStart: axis,
    };
  }

  function isNativeIos() {
    const cap = window.Capacitor;
    return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()
      && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'ios');
  }
  function isNativeAndroid() {
    const cap = window.Capacitor;
    return !!(cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()
      && typeof cap.getPlatform === 'function' && cap.getPlatform() === 'android');
  }
  // Achat in-app natif (Apple ou Google Play) vs paiement web (Stripe).
  function isNativeStore() { return isNativeIos() || isNativeAndroid(); }
  // Sur iOS il n'y a PAS d'offre Basique → les pubs (interstitiel) ne s'arrêtent
  // qu'à partir de Premium. Ailleurs : à partir de Basique, comme avant.
  function noInterstitialAds() {
    return isNativeIos() ? GameState.isPremium() : GameState.hasBasique();
  }

  // Web (Safari, PAS l'app native) sur un appareil iOS → on redirige vers l'app / App Store.
  const APPSTORE_URL = BRAND.appStoreId ? 'https://apps.apple.com/app/id' + BRAND.appStoreId : '';
  function isWebIOS() {
    const cap = window.Capacitor;
    if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return false; // déjà dans l'app
    const ua = navigator.userAgent || '';
    return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  // Web (navigateur, PAS l'app native) sur un téléphone Android → Google Play.
  const PLAYSTORE_URL = 'https://play.google.com/store/apps/details?id=' + (BRAND.appId || '');
  function isWebAndroid() {
    const cap = window.Capacitor;
    if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) return false; // déjà dans l'app
    return /Android/i.test(navigator.userAgent || '');
  }
  function goToAppOrStore() {
    window.Auth?.trackStoreRedirect?.();   // TikTok Ads : le départ vers le store compte comme une installation
    // Ouvre l'app si installée (bouton « Ouvrir » de la fiche), sinon la fiche du store.
    try { window.location.href = isWebAndroid() ? PLAYSTORE_URL : APPSTORE_URL; } catch (e) {}
  }
  // Doit-on rediriger un visiteur web mobile vers l'app ? (iPhone → App Store, Android → Google Play)
  function shouldFunnelToStore() { return (isWebIOS() && !!APPSTORE_URL) || (isWebAndroid() && !!BRAND.playStoreLive); }

  // Version de l'app native : marqueur « GameApp/N » ajouté au user-agent
  // (capacitor.config.json). Absent = ancienne app (pas de micro pour les appels…).
  const APP_MARKER_MIN = 1;
  function nativeAppOutdated() {
    if (!isNativeIos() && !isNativeAndroid()) return false;
    const m = (navigator.userAgent || '').match(/GameApp\/(\d+)/);
    return !m || Number(m[1]) < APP_MARKER_MIN;
  }
  // Pop-up de mise à jour : passe devant tout le jeu au lancement tant que l'app n'est pas
  // à jour (croix pour fermer, elle revient au prochain lancement). Activée par plateforme dans les stats, une fois la version en ligne
  // sur l'App Store / Google Play (sinon les joueurs seraient bloqués sans pouvoir mettre à jour).
  async function checkForceUpdate() {
    if (!nativeAppOutdated()) return;
    let f = null;
    try { f = await (await fetch('/api/app/update', { cache: 'no-store' })).json(); } catch (e) { return; }
    const ios = isNativeIos();
    if (!f || !(ios ? f.ios : f.android)) return;
    const url = ios ? APPSTORE_URL : PLAYSTORE_URL;
    const ov = document.createElement('div');
    ov.className = 'force-update';
    ov.setAttribute('role', 'alertdialog');
    ov.setAttribute('aria-modal', 'true');
    ov.innerHTML = '<div class="force-update-card">'
      + '<button type="button" class="force-update-close" aria-label="Fermer">✕</button>'
      + '<div class="force-update-ico">🚀</div>'
      + L("<h2>Nouvelle version disponible&nbsp;!</h2>")
      + L("<p>Mets à jour <strong>{{marque}}</strong> pour profiter de toutes les nouveautés.</p>")
      + L("<button type=\"button\" class=\"btn btn-primary force-update-btn\">Mettre à jour</button>")
      + '<small>' + (ios ? 'App Store' : 'Google Play') + L(" → « Mettre à jour », puis relance le jeu.</small>")
      + '</div>';
    ov.querySelector('.force-update-btn').addEventListener('click', () => {
      // L'app ouvre les liens externes dans le store (comme goToAppOrStore)
      try { window.location.href = url; } catch (e) {}
    });
    // Croix : ferme pour cette fois (la pop-up revient au prochain lancement)
    ov.querySelector('.force-update-close').addEventListener('click', () => {
      ov.remove(); document.body.classList.remove('force-update-on');
    });
    // Rien ne passe en dessous (ni clic, ni touche, ni défilement)
    ['click', 'touchstart', 'keydown', 'wheel'].forEach(t => ov.addEventListener(t, e => e.stopPropagation(), { passive: true }));
    document.body.appendChild(ov);
    document.body.classList.add('force-update-on');
  }

  // Aide achat : e-mail pré-rempli (compte, plateforme, offre) → le joueur nous écrit au lieu
  // de demander directement un remboursement à Apple / Google.
  const SUPPORT_EMAIL = BRAND.supportEmail || ((THEME.publisher || {}).email) || '';
  function openPurchaseHelp() {
    const plat = isNativeIos() ? 'iPhone (App Store)' : isNativeAndroid() ? 'Android (Google Play)' : 'Web';
    const tierLbl = { basique: 'Basique', premium: 'Premium', premiumplus: 'Premium+' };
    const t = currentUser && currentUser.tier;
    const body = [
      L("Bonjour,"), '', L("J'ai un problème avec mon achat :"), L("(explique-nous ce qui se passe : offre non reçue, achat sur un autre compte, bug…)"), '', '',
      L("— Infos pour nous aider (ne pas effacer) —"),
      L("Compte : ") + ((currentUser && (currentUser.email || currentUser.id)) || L("non connecté")),
      'Plateforme : ' + plat,
      L("Offre actuelle : ") + ((t && tierLbl[t]) || 'aucune'),
      'Date : ' + new Date().toLocaleString(I18N.tag),
    ].join('\n');
    const url = 'mailto:' + SUPPORT_EMAIL + '?subject=' + encodeURIComponent(L("Problème avec mon achat – ") + (BRAND.name || '')) + '&body=' + encodeURIComponent(body);
    try { window.location.href = url; } catch (e) {}
    toast(L("📧 Écris-nous à {0}", [SUPPORT_EMAIL]), 4000);
  }
  // Achat déjà lié à un autre compte du jeu : on dit lequel et comment s'y reconnecter.
  function openIapOwner(d) {
    const m = $('#modal-iap-owner'); if (!m) return;
    const desc = $('#iap-owner-desc'), how = $('#iap-owner-how');
    const store = isNativeAndroid() ? L("ton compte Google Play") : L("ton identifiant Apple");
    const where = d.ownerHint ? '<strong>' + escapeHtml(d.ownerHint) + '</strong>' : (d.ownerVia === 'apple' ? L("un compte connecté avec <strong>Apple</strong>") : d.ownerVia === 'google' ? L("un compte connecté avec <strong>Google</strong>") : L("un autre compte du jeu"));
    if (desc) desc.innerHTML = L("Cette offre a déjà été achetée avec {0}, et elle est rattachée au compte {1}.", [store, where]);
    if (how) how.textContent = d.ownerHint ? d.ownerHint : d.ownerVia === 'apple' ? L("le bouton « Continuer avec Apple »") : d.ownerVia === 'google' ? L("le bouton « Continuer avec Google »") : L("l'adresse de ce compte");
    m.hidden = false;
  }

  function getApplePlugin() {
    const cap = window.Capacitor;
    return cap?.Plugins?.SignInWithApple || cap?.Plugins?.AppleSignIn || null;
  }

  function getIapPlugin() {
    return window.CdvPurchase || null;
  }

  function getIapStore() {
    const sdk = getIapPlugin();
    return sdk?.store || null;
  }

  /* ---------- candidate avatar (PNG with talking animation) ---------- */
  function avatarMarkup(c) {
      if (!c) return '';
      if (c.id === 'custom' && !c.photo) {
        const src = 'theme/assets/portraits/profile.png';
        return `<img class="avatar-img frame-0" src="${escapeHtml(src)}" alt="" />` +
          `<img class="avatar-img frame-1" src="${escapeHtml(src)}" alt="" />`;
      }
      if (c.photo) {
        const src = String(c.photo);
        return `<img class="avatar-img frame-0" src="${escapeHtml(src)}" alt="" />` +
          `<img class="avatar-img frame-1" src="${escapeHtml(src)}" alt="" />`;
      }
      if (!c.img) return '';
      const base = `theme/assets/portraits/${c.img}`;
      return `<img class="avatar-img frame-0" src="${base}0.png" alt="" />` +
        `<img class="avatar-img frame-1" src="${base}1.png" alt="" />`;
  }
  /* ---------- timeline bubble content (PNG icons / portraits) ---------- */
  // Icône de la case d'un personnage récurrent (theme/content.js → cast[].icon)
  const NPC_TL_ICON = {};
  Object.keys(cast).forEach(k => { NPC_TL_ICON[k] = '<span class="tl-emoji" aria-hidden="true">' + (cast[k].icon || cast[k].face || '💬') + '</span>'; });
  // Chefs d'État étrangers : le drapeau de leur pays
  function tlBubbleContent(sc, node) {
    if (!sc) return '<img src="rotating_light.png" class="tl-icon" alt="">';
    const fmt = sc.format || '';
    if (fmt === 'debate') {
      if (node.opponent) {
        const cand = candidates.find(c => normalizeId(c.id) === normalizeId(nodeOpponent(node)));
        if (cand && cand.img) return `<img src="theme/assets/portraits/${cand.img}0.png" class="tl-portrait" alt="">`;
      }
      return '<img src="crossed_swords.png" class="tl-icon" alt="">';
    }
    // Personnage récurrent : une icône propre à chacun (les 3 interviewers ne partagent plus le micro)
    const cid = castIdForNode(node, sc.type);
    if (cid && NPC_TL_ICON[cid]) return NPC_TL_ICON[cid];
    if (fmt === 'interview')   return '<img src="studio_microphone.png" class="tl-icon" alt="">';
    if (fmt === 'meeting')     return '<img src="mega.png" class="tl-icon" alt="">';
    if (fmt === 'negotiation') return '<span class="tl-emoji" aria-hidden="true">🤝</span>';   // (le stylo est désormais réservé au mini-jeu Discours)
    if (fmt === 'crisis')       return '<span class="tl-emoji" aria-hidden="true">🚨</span>';
    if (fmt === 'terrain')     return '<span class="tl-emoji" aria-hidden="true">🚶</span>';
    if (fmt === 'summit')      return '<span class="tl-emoji" aria-hidden="true">🌐</span>';
    return '<img src="rotating_light.png" class="tl-icon" alt="">';
  }

  function applyCandidateAvatar(targetEl, candidate, faceFallback = '🎩') {
    if (!targetEl) return;
    const hasPhoto = candidate && (candidate.img || candidate.photo || candidate.id === 'custom');
    if (hasPhoto) {
      targetEl.classList.add('has-candidate-img');
      targetEl.style.setProperty('--c-color', candidate.color || '#9bbcf2');
      targetEl.innerHTML = avatarMarkup(candidate);
    } else {
      targetEl.classList.remove('has-candidate-img');
      targetEl.style.removeProperty('--c-color');
      targetEl.textContent = faceFallback;
    }
  }

  /* ---------- screen router ---------- */
  function showScreen(name) {
    // Mode arcade : la fin (ou l'abandon) d'une partie d'entraînement ramène à l'arcade.
    if (practice && (name === 'timeline' || name === 'result' || name === 'menu')) { endPractice(false); return; }
    if (name !== 'dialogue') stopDialogueTyping();   // stoppe son + vibrations de frappe en quittant le dialogue
    $$('.screen').forEach(s => s.classList.toggle('active', s.dataset.screen === name));
    if (name !== 'multiplayer') window.GameAds?.hideBanner?.();   // bannière réservée au multijoueur (débats)
    if (name === 'timeline') { setTimeout(() => loadMyRank(false), 800); renderTimeline(); refreshInboxDot(); refreshQuestDot(); refreshTicker(); }
    if (name === 'menu') refreshMenu();
    if (name === 'arcade') renderArcade();   // retour du paywall après achat : les cadenas disparaissent
    if (name === 'auth') refreshAntiBotToken().catch(() => {});
    if (name !== 'map') { stopMapTimer(); try { window.GAME_MAP?.close?.(); } catch (_) {} }
    try { window.GameStreak?.onScreen?.(name); } catch (_) {}
  }

  /* ---------- « Combien ça coûte ? » : le jeu du jour (page /chiffrage en mode appli, dans une iframe) ---------- */
  const CC_DAY1 = '2026-10-23', CC_PLAYED_KEY = 'GAME_CC_PLAYED';
  function ccToday() {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: I18N.timezone }).format(new Date()); } catch (_) { return new Date().toISOString().slice(0, 10); }
  }
  function ccDayNumber() { return Math.max(1, Math.round((Date.parse(ccToday() + 'T12:00:00Z') - Date.parse(CC_DAY1 + 'T12:00:00Z')) / 86400000) + 1); }
  // Bouton de la page de campagne : numéro du jour + pastille tant qu'on n'a pas joué aujourd'hui
  function refreshCcFab() {
    if (FEATURES.chiffrage === false) return;
    const n = $('#cc-fab-day'); if (n) n.textContent = ccDayNumber();
    let played = null; try { played = localStorage.getItem(CC_PLAYED_KEY); } catch (_) {}
    const dot = $('#cc-fab-dot'); if (dot) dot.hidden = played === ccToday();
  }
  function openChiffrage() {
    if (FEATURES.chiffrage === false) return;
    const f = $('#cc-frame'); if (!f) return;
    window.GameHaptics?.light?.();
    f.src = '/chiffrage.html?app=1';   // rechargée à chaque ouverture : partie neuve, promesses du jour
    showScreen('chiffrage');
  }
  function closeChiffrage() {
    const f = $('#cc-frame'); if (f) f.src = 'about:blank';   // coupe sons et minuteurs du jeu
    showScreen('timeline');
  }
  // Pub interstitielle du jeu « Combien ça coûte ? » (iframe, non-payants seulement) :
  // à la fin de la partie (écran de score affiché d'abord).
  async function iframeInterstitial() {
    if (noInterstitialAds() || !window.GameAds) return;
    try { await GameAds.showInterstitial(); } catch (_) {}
  }
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
    if (e.data.type === 'cc-played' && $('#cc-frame') && e.source === $('#cc-frame').contentWindow) setTimeout(iframeInterstitial, 1500);
    if (e.data.type === 'cc-close') closeChiffrage();
    if (e.data.type === 'cc-played') { try { localStorage.setItem(CC_PLAYED_KEY, ccToday()); } catch (_) {} refreshCcFab(); }
  });

  /* ---------- Bandeau d'info parodique (page de campagne) ---------- */
  let tickerLines = [], tickerFetchedAt = 0, tickerDirty = true, tickerCandKey = '';
  async function refreshTicker() {
    const box = $('#news-ticker'); if (!box || FEATURES.newsTicker === false) return;
    const cand = GameState.get().candidate;
    if (!currentUser || !cand) { box.hidden = true; setTickerLayout(false); return; }
    const ck = (cand.id || '') + '|' + (cand.name || '');
    const fresh = !tickerDirty && ck === tickerCandKey && tickerLines.length && Date.now() - tickerFetchedAt < 30 * 60_000;
    if (!fresh) {
      try {
        const r = await Auth.ticker();
        if (r && Array.isArray(r.lines)) { tickerLines = r.lines; tickerFetchedAt = Date.now(); tickerDirty = false; tickerCandKey = ck; }
      } catch (_) {}
    }
    renderTicker();
  }
  function renderTicker() {
    const box = $('#news-ticker'), scroll = $('#nt-scroll');
    if (!box || !scroll) return;
    if (!tickerLines.length) { box.hidden = true; setTickerLayout(false); return; }
    const one = tickerLines.map(l => `<span class="nt-item">${escapeHtml(l)}</span><span class="nt-sep">◆</span>`).join('');
    scroll.innerHTML = one + one;   // contenu doublé → défilement en boucle sans couture
    const chars = tickerLines.join('').length;
    scroll.style.animationDuration = Math.max(25, Math.round(chars * 0.17)) + 's';
    box.hidden = false;
    setTickerLayout(true);
  }
  // Bandeau visible → on remonte l'image du candidat, ses badges et la jauge (CSS .has-ticker).
  function setTickerLayout(on) {
    const scr = document.querySelector('.screen[data-screen="timeline"]');
    if (scr) scr.classList.toggle('has-ticker', !!on);
  }

  /* ---------- toast ---------- */
  let toastTimer = null;
  function toast(message, ms = 2500) {
    const el = $('#toast');
    el.textContent = message;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  // Pont pour le module multijoueur (js/multiplayer.js).
  window.GameUI = {
    showScreen: (n) => showScreen(n),
    toast: (m, ms) => toast(m, ms),
    refreshCandidateFace: () => { try { renderCandidateBadge(); if (typeof refreshMenu === 'function') refreshMenu(); } catch (_) {} },
    getUser: () => currentUser,
    askAbort: () => openAbort(),          // fenêtre « Quitter le scénario ? » (mini-jeux du thème)
    openPaywall: (i, r) => openPaywall(typeof i === 'number' ? i : -1, r),
    openSuggest: () => openSuggest(),
    openNotifOptin: (lead) => openNotifOptin(lead),
    getBallots: () => ballots,
    setBallots: (n) => setBallots(n),
    playScenario: () => { const c = GameState.get && GameState.get().candidate; showScreen(c ? 'timeline' : 'menu'); },
    openMap: (dep) => openMapAt(dep),
    openInbox: () => openInbox(),
    depName: (code) => depNameOf(code),
    openBallotsInfo: () => openInfo('ballots'),
    rewardBurst: (targetEl, emoji, count) => rewardBurst(targetEl, emoji, count),
    pulseChip: (el) => pulseChip(el),
    // Test « quel candidat est fait pour toi » : positionne le carrousel sur ce candidat
    goToCandidateId: (id) => { const i = candidateItems.findIndex(it => it && it.id === id); if (i >= 0) { goToCandidate(i); window.GameHaptics?.medium?.(); } },
    unfilteredOn: () => unfilteredOn(),
    setUnfiltered: (on) => setUnfiltered(on),   // préférence du compte (débats, ClashApp, appels)
    avatarMarkup: (c) => avatarMarkup(c),
    orderCandidates: (list) => { loadCandidatePopularity(); return orderCandidates(list); },
    noInterstitialAds: () => noInterstitialAds(),   // payant → pas de pub interstitielle   // ne fait une requête qu'au changement de jour
    totalElectors: () => totalElectors(),
    restart: () => { try { GameState.reset(); if (window.Auth && Auth.deleteSave) Auth.deleteSave().catch(() => {}); } catch (_) {} showScreen('menu'); refreshMenu(); },
  };

  /* ---------- AUTH ---------- */
  let authMode = 'signup'; // or 'login'
  let antiBotToken = null;
  let antiBotFetchedAt = 0;

  async function refreshAntiBotToken() {
    // On rafraîchit toutes les 20 min max (le serveur accepte jusqu'à 60 min)
    if (antiBotToken && Date.now() - antiBotFetchedAt < 20 * 60_000) return antiBotToken;
    antiBotToken = await Auth.getAntiBotToken();
    antiBotFetchedAt = Date.now();
    return antiBotToken;
  }

  function setAuthMode(mode) {
    authMode = mode;
    $$('.auth-tab').forEach(t => t.classList.toggle('active', t.dataset.tab === mode));
    $('#auth-submit-label').textContent = mode === 'signup' ? L("Créer mon compte") : L("Se connecter");
    $('#auth-subtitle').textContent = mode === 'signup'
      ? L("Crée un compte pour sauvegarder {{ton:campagne}}.")
      : L("Bon retour. Connecte-toi pour reprendre.");
    $('#auth-error').hidden = true;
    $('#auth-password').setAttribute('autocomplete', mode === 'signup' ? 'new-password' : 'current-password');
    const forgot = $('#auth-forgot'); if (forgot) forgot.hidden = mode !== 'login';   // lien « mot de passe oublié » : connexion seulement
  }

  // « Mot de passe oublié ? » : e-mail + code donné par l'admin + nouveau mot de
  // passe → le serveur change le mot de passe, puis on connecte le joueur directement.
  async function resetPassword() {
    const email = ($('#reset-email')?.value || '').trim();
    const code = ($('#reset-code')?.value || '').trim();
    const pw = $('#reset-password')?.value || '';
    const err = $('#reset-error');
    const showErr = (m) => { if (err) { err.textContent = m; err.hidden = false; } };
    if (err) err.hidden = true;
    if (!email || !code) return showErr(L("Renseigne ton e-mail et le code reçu."));
    if (pw.length < 6) return showErr(L("Ton nouveau mot de passe doit faire au moins 6 caractères."));
    const btn = $('#reset-submit'); if (btn) btn.disabled = true;
    try {
      await Auth.resetPassword(email, code, pw);
      $('#modal-forgot').hidden = true;
      ['#reset-code', '#reset-password'].forEach(s => { const i = $(s); if (i) i.value = ''; });
      setAuthMode('login');
      $('#auth-email').value = email;
      $('#auth-password').value = pw;
      toast(L("🔑 Mot de passe changé ! Connexion…"), 2500);
      $('#auth-form').requestSubmit();
    } catch (e) {
      showErr(e.message || L("Erreur, réessaie."));
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // Singular : création de compte (méthode = email / apple / google) ou simple connexion.
  function trackAuth(user, signupMethod) {
    if (!user || !window.GameTrack) return;
    GameTrack.setUser(user.id);
    if (signupMethod) GameTrack.event('sng_complete_registration', { method: signupMethod });
    else GameTrack.event('sng_login');
  }

  async function submitAuth(e) {
    e.preventDefault();
    const email = $('#auth-email').value.trim();
    const password = $('#auth-password').value;
    const errorBox = $('#auth-error');
    errorBox.hidden = true;
    const submit = $('#auth-submit');
    submit.disabled = true;
    try {
      let user;
      if (authMode === 'signup') {
        // Anti-bot : token signé HMAC + honeypot
        const abToken = antiBotToken || (await refreshAntiBotToken());
        const hp = $('#hp-website')?.value || '';
        try { user = await Auth.signup(email, password, { abToken, hp }); }
        catch (e) {
          if (e.code !== 'antibot') throw e;
          // jeton refusé (trop vieux, appli restée en arrière-plan…) : on en reprend un neuf et on réessaie seul
          antiBotToken = null;
          const fresh = await refreshAntiBotToken();
          await new Promise(r => setTimeout(r, 1700));   // le serveur exige ≥ 1,5 s entre le jeton et l'envoi
          user = await Auth.signup(email, password, { abToken: fresh, hp });
        }
      } else {
        user = await Auth.login(email, password);
      }
      trackAuth(user, authMode === 'signup' ? 'email' : null);
      currentUser = user;
      syncUnfilteredFromUser(user);
      GameState.setTier(tierFromUser(user));
      setBallots(user.ballots || 0);
      // load existing save (if any) into state
      const save = await Auth.loadSave();
      GameState.hydrate(save);
      applyDecayAndNotify();
      window.GameNotifications?.scheduleEnergyAlerts(GameState.get(), GameState.hasBasique());
      showScreen('menu');
      maybeStartOnboarding();
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.hidden = false;
    } finally {
      submit.disabled = false;
    }
  }

  async function startAppleSignIn() {
    const errorBox = $('#auth-error');
    const btn = $('#btn-apple');
    if (errorBox) errorBox.hidden = true;

    if (!isNativeIos()) {
      if (errorBox) { errorBox.textContent = L("Disponible uniquement dans l'app iOS."); errorBox.hidden = false; }
      return;
    }

    const apple = getApplePlugin();
    if (!apple || typeof apple.authorize !== 'function') {
      if (errorBox) { errorBox.textContent = L("Apple Sign In indisponible sur cet appareil."); errorBox.hidden = false; }
      return;
    }

    if (btn) btn.disabled = true;
    try {
      const res = await apple.authorize({ scopes: 'email name' });
      const payload = res && (res.response || res) ? (res.response || res) : {};
      const identityToken = payload.identityToken || payload.identity_token;
      const authorizationCode = payload.authorizationCode || payload.authorization_code;
      const email = payload.email || payload.user || null;
      const fullName = [payload.givenName, payload.familyName].filter(Boolean).join(' ');

      if (!identityToken) throw new Error(L("Jeton Apple manquant."));

      const user = await Auth.appleLogin({ identityToken, authorizationCode, email, fullName });
      trackAuth(user, user && user.justCreated ? 'apple' : null);
      currentUser = user;
      syncUnfilteredFromUser(user);
      GameState.setTier(tierFromUser(user));
      setBallots(user.ballots || 0);
      const save = await Auth.loadSave();
      GameState.hydrate(save);
      applyDecayAndNotify();
      window.GameNotifications?.scheduleEnergyAlerts(GameState.get(), GameState.hasBasique());
      showScreen('menu');
      maybeStartOnboarding();
    } catch (err) {
      const code = err?.code ?? err?.errorCode ?? null;
      if (errorBox) {
        if (code === 1000 || String(err?.message || '').includes('1000')) {
          errorBox.textContent = L("Apple Sign In a échoué dans le simulateur. Vérifie que l’Apple ID est connecté, puis réessaie.");
        } else {
          errorBox.textContent = err.message || L("Connexion Apple échouée.");
        }
        errorBox.hidden = false;
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // Connexion Google (app Android) : Credential Manager via @capgo/capacitor-social-login.
  let googleReady = null;
  async function startGoogleSignIn() {
    const errorBox = $('#auth-error');
    const btn = $('#btn-google');
    if (errorBox) errorBox.hidden = true;
    const social = window.Capacitor?.Plugins?.SocialLogin;
    if (!isNativeAndroid() || !social) {
      if (errorBox) { errorBox.textContent = L("Connexion Google indisponible : mets l'app à jour."); errorBox.hidden = false; }
      return;
    }
    if (btn) btn.disabled = true;
    try {
      if (!googleReady) {
        googleReady = (async () => {
          const { clientId } = await Auth.googleConfig();
          if (!clientId) throw new Error(L("Connexion Google bientôt disponible."));
          await social.initialize({ google: { webClientId: clientId } });
        })();
        googleReady.catch(() => { googleReady = null; });
      }
      await googleReady;
      // pas d'option « scopes » : email + profil + openid sont déjà inclus par défaut, et passer
      // des scopes exige de modifier MainActivity (sinon erreur « You CANNOT use scopes… »)
      const res = await social.login({ provider: 'google', options: {} });
      const idToken = res?.result?.idToken;
      if (!idToken) throw new Error(L("Jeton Google manquant."));
      const user = await Auth.googleLogin(idToken);
      trackAuth(user, user && user.justCreated ? 'google' : null);
      currentUser = user;
      syncUnfilteredFromUser(user);
      GameState.setTier(tierFromUser(user));
      setBallots(user.ballots || 0);
      const save = await Auth.loadSave();
      GameState.hydrate(save);
      applyDecayAndNotify();
      window.GameNotifications?.scheduleEnergyAlerts(GameState.get(), GameState.hasBasique());
      showScreen('menu');
      maybeStartOnboarding();
    } catch (err) {
      const msg = String(err?.message || '');
      // fenêtre fermée par le joueur : pas de message d'erreur
      if (errorBox && !/cancel|annul/i.test(msg)) {
        errorBox.textContent = /no credentials|aucun compte/i.test(msg)
          ? L("Aucun compte Google sur ce téléphone : ajoute-en un dans les réglages Android.")
          // [16] Account reauth failed : Google refuse l'app (configuration côté Google) ou réseau
          : /reauth|\[16\]/i.test(msg) ? L("Connexion Google indisponible pour le moment. Réessaie plus tard, ou connecte-toi avec ton e-mail.")
          : (msg || L("Connexion Google échouée."));
        errorBox.hidden = false;
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function logout() {
    window.GameCoach?.stop();   // tuto en cours : il appartient au compte qui se déconnecte
    await Auth.logout();
    window.GameTrack?.clearUser();
    setUnfiltered(false, true);   // le choix appartient au compte : rien ne reste sur l'appareil
    currentUser = null;
    GameState.hydrate(null);
    window.GameNotifications?.cancelEnergyAlerts();
    setAuthMode('signup');
    $('#auth-email').value = '';
    $('#auth-password').value = '';
    showScreen('menu');
  }

  /* ---------- MENU ---------- */
  let menuCycleTimer = null;
  let menuCycleIdx = 0;
  function startMenuCarousel() {
    stopMenuCarousel();
    if (!candidates.length) return;
    const heroOrb  = $('#hero-orb');
    const heroFace = $('#hero-face');
    const tick = () => {
      const c = candidates[menuCycleIdx % candidates.length];
      menuCycleIdx++;
      applyCandidateAvatar(heroFace, c, '🎩');
      if (heroOrb) heroOrb.style.setProperty('--c-color', c.color || '#9bbcf2');
    };
    tick();
    menuCycleTimer = setInterval(tick, 2000);
  }
  function stopMenuCarousel() {
    if (menuCycleTimer) { clearInterval(menuCycleTimer); menuCycleTimer = null; }
  }

  // Fond de l'accueil (QG de campagne, js/hq.js) : change avec l'avancement de la campagne
  function hqStage() {
    const s = GameState.get();
    if (!currentUser || !GameState.hasSave() || !s.candidate) return 'vide';   // pas encore de campagne : l'Élysée (ce qu'on vise), sans personnage
    if (campaignWon()) return 'elysee';
    const d = Number(s.currentDay);
    return d > 225 ? 'garage' : d > 150 ? 'permanence' : d > 30 ? 'qg' : 'soiree';
  }
  function renderHQ() {
    if (!window.GameHQ) return;
    const s = GameState.get(), stage = hqStage(), c = stage === 'vide' ? null : s.candidate;
    const female = !!c && (c.gender === 'f' || (c.gender !== 'm' && genderOfId(c.id) === 'f'));
    const headSrc = c ? (c.photo || (c.img ? 'theme/assets/portraits/' + c.img + '0.png' : (c.id === 'custom' ? 'theme/assets/portraits/profile.png' : ''))) : '';
    const draw = () => window.GameHQ.render({ screen: $('[data-screen="menu"]'), illu: $('.menu-illu'), stage, candidate: c, female,
      popularity: s.popularity, headSrc, headEmoji: c && c.face });
    draw(); requestAnimationFrame(draw); setTimeout(draw, 700);   // recalé une fois la mise en page posée
  }
  window.addEventListener('resize', () => { clearTimeout(renderHQ._t); renderHQ._t = setTimeout(() => { if ($('[data-screen="menu"]')?.classList.contains('active')) renderHQ(); }, 150); });
  setInterval(() => { if ($('[data-screen="menu"]')?.classList.contains('active')) renderHQ(); }, 5 * 60_000);   // lumière selon l'heure

  function refreshMenu() {
    reloadCustomCandidate();
    setTimeout(renderHQ, 0);
    // Président : à chaque nouveau chargement (app ou site), on reprend sur la frise de
    // l'Élysée (une fois par session : le joueur peut ensuite revenir sur sa campagne).
    // Précharge l'Élysée : « Continuer » l'affiche ensuite sans attendre le serveur.
    
    const s         = GameState.get();
    const newBtn    = $('#btn-start-new');
    const newLabel  = newBtn?.querySelector('.btn-label');
    const contBtn   = $('#btn-continue');
    const strip     = $('#user-strip');
    const heroOrb   = $('#hero-orb');
    const heroFace  = $('#hero-face');

    const loadBtn   = $('#btn-menu-loading');

    // Session pas encore vérifiée alors qu'un token existe (localStorage) : on
    // n'affiche AUCUN bouton d'action pour éviter un reset accidentel de la
    // campagne existante. On montre « Chargement… » le temps de charger la save.
    if (Auth.getToken() && !authResolved) {
      if (loadBtn) loadBtn.hidden = false;
      newBtn.hidden = true;
      contBtn.hidden = true;
      if (strip) strip.hidden = true;
      startMenuCarousel();
      return;
    }
    if (loadBtn) loadBtn.hidden = true;

    if (strip) strip.hidden = !currentUser;
    if (currentUser) $('#user-email').textContent = currentUser.email;
    updateLiveButton();

    if (!currentUser) {
      // non connecté : CTA « Choisir un candidat » → écran d'auth (onglet Connexion)
      contBtn.hidden  = true;
      newBtn.hidden   = false;
      if (newLabel) newLabel.textContent = L("Choisir {{un:candidat}}");
      startMenuCarousel();
    } else if (GameState.hasSave()) {
      // connecté + partie en cours
      stopMenuCarousel();
      newBtn.hidden  = true;
      contBtn.hidden = false;
      $('#continue-day').textContent  = s.currentDay;
      $('#continue-poll').textContent = Math.round(Math.min(100, s.popularity));
      applyCandidateAvatar(heroFace, s.candidate, s.candidate?.face || '🎩');
      if (s.candidate?.color) heroOrb.style.setProperty('--c-color', s.candidate.color);
      else heroOrb.style.removeProperty('--c-color');
    } else {
      // connecté mais aucune save
      contBtn.hidden = true;
      newBtn.hidden  = false;
      if (newLabel) newLabel.textContent = L("Commencer {{mon:campagne}}");
      startMenuCarousel();
    }
  }

  // Bouton 🎥 (live TikTok) : seulement pour les comptes activés dans le panneau stats.
  function updateLiveButton() {
    const b = $('#btn-live');
    if (b) b.hidden = !(currentUser && currentUser.liveAccess);
  }

  /* ---------- CANDIDATE CAROUSEL ---------- */
  let currentCandidateIndex = 0;
  // Cache local du tri par popularité → ordre correct DÈS l'ouverture (pas de
  // « saut » après le fetch serveur). Rafraîchi en arrière-plan.
  const CANDPOP_KEY = 'GAME_CANDPOP_V2';
  // Ordre de popularité du JOUR (calculé une fois par jour côté serveur, gardé ici jusqu'à minuit).
  const parisToday = () => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: I18N.timezone }).format(new Date()); } catch (_) { return new Date().toISOString().slice(0, 10); } };
  let candPopDate = null;
  function loadCandPopCache() {
    try {
      const c = JSON.parse(localStorage.getItem(CANDPOP_KEY) || 'null');
      if (c && c.date && c.counts) { candPopDate = c.date; return c.counts; }
    } catch (_) {}
    return null;
  }
  let candidatePopMap = loadCandPopCache();   // { candidateId: nb de joueurs }
  // Ordre commun (choix du candidat, débat contre l'IA, appel) : du plus populaire au moins
  // populaire (nb de joueurs qui le jouent), sans priorité aux nouveaux ni aux exclusifs.
  // À égalité, l'ordre du jeu est conservé.
  function orderCandidates(list) {
    if (!candidatePopMap) return list.slice();
    const n = (c) => candidatePopMap[c.id] || 0;
    return list.map((c, i) => ({ c, i })).sort((a, b) => (n(b.c) - n(a.c)) || (a.i - b.i)).map(x => x.c);
  }
  let candPopLoading = false;
  async function loadCandidatePopularity() {
    if (candPopDate === parisToday() && candidatePopMap) return;   // déjà l'ordre du jour : rien à demander
    if (candPopLoading) return;
    candPopLoading = true;
    try {
      const r = await Auth.candidatePopularity();
      const next = (r && r.counts) || {};
      const changed = JSON.stringify(next) !== JSON.stringify(candidatePopMap);
      candidatePopMap = next;
      candPopDate = (r && r.date) || parisToday();
      try { localStorage.setItem(CANDPOP_KEY, JSON.stringify({ date: candPopDate, counts: next })); } catch (_) {}
      // Ne re-render (et donc ne « re-trie ») que si l'ordre a vraiment changé,
      // pour éviter tout saut visuel quand le cache était déjà bon.
      if (changed && $('.screen.active')?.dataset.screen === 'candidate') renderCandidates();
    } catch (_) {}
    candPopLoading = false;
  }

  // Candidats exclusifs (Premium+) : cachés du choix tant que l'offre Premium+
  // n'est pas disponible à l'achat (produit IAP non validé en prod ; sur le web
  // Stripe c'est toujours dispo). En sandbox/TestFlight, le produit se charge → visibles.
  // Une fois le produit vu (il est validé chez Apple), on s'en souvient : les exclusifs ne
  // disparaissent plus quand la boutique tarde à répondre au lancement.
  const PP_SEEN_KEY = 'GAME_PP_AVAIL';
  function premiumPlusAvailable() {
    if (!isNativeIos()) return true;                 // web : Premium+ via Stripe
    if (GameState.hasPremiumPlus && GameState.hasPremiumPlus()) return true;   // déjà Premium+ : toujours visibles
    try {
      const store = getIapStore();
      const id = IAP_TIER_PRODUCTS.premiumplus;
      const product = store && store.get(id);
      const offer = product && (typeof product.getOffer === 'function' ? product.getOffer() : (product.offers && product.offers[0]));
      if (product && offer) { try { localStorage.setItem(PP_SEEN_KEY, '1'); } catch (_) {} return true; }
    } catch (_) {}
    try { return localStorage.getItem(PP_SEEN_KEY) === '1'; } catch (_) { return false; }
  }

  function renderCandidates() {
    const wrap = $('#candidate-carousel');
    wrap.innerHTML = '';
    // Ordre du choix : candidat perso (tout devant), puis exclusifs Premium+, puis nouveaux,
    // puis le reste du plus populaire au moins populaire (chaque groupe trié par popularité).
    // Appels / débats contre l'IA : popularité seule (orderCandidates).
    const avail = orderCandidates(candidates.filter(c => !c.exclusive || premiumPlusAvailable()));
    const list = [...avail.filter(c => c.exclusive), ...avail.filter(c => !c.exclusive && c.isNew), ...avail.filter(c => !c.exclusive && !c.isNew)];
    const withCustom = FEATURES.customCandidate !== false;   // theme.js → features.customCandidate
    candidateItems = withCustom ? [{ __custom: true }, ...list] : [...list];
    $('#candidate-total').textContent = candidateItems.length;

    // custom candidate card (always first)
    const customCard = document.createElement('div');
    customCard.className = 'candidate-card custom-candidate-card';
    customCard.dataset.idx = 0;
    const customTitle = customCandidate?.name || L("Créer {{mon:candidat}}");
    const customDesc = customCandidate ? L("Modifier photo et orientation") : L("Personnaliser photo et orientation");
    const customPreview = customCandidate?.photo
      ? `<img src="${escapeHtml(customCandidate.photo)}" alt="" />`
      : `<img src="theme/assets/portraits/profile.png" alt="" />`;
    const cls = 'custom-card-preview has-photo';
    const cColor = customCandidate ? customCandidate.color : getAxisColor(0);
    customCard.innerHTML = `
      <div class="${cls}" style="--c-color: ${cColor};">${customPreview}</div>
      <h3 class="custom-card-title">${escapeHtml(customTitle)}</h3>
      <p class="custom-card-desc">${customDesc}</p>
    `;
    customCard.addEventListener('click', openCustomCandidate);
    if (withCustom) wrap.appendChild(customCard);

    list.forEach((c, idx) => {
      const card = document.createElement('div');
      card.className = 'candidate-card' + (c.exclusive ? ' candidate-card-exclusive' : '');
      card.dataset.idx = idx + (withCustom ? 1 : 0);
      const hasPhoto = c.img || c.photo || c.id === 'custom';
      const avatarInner = hasPhoto ? avatarMarkup(c) : c.face;
      const cls = hasPhoto ? 'card-avatar has-candidate-img' : 'card-avatar';
      const cardBadge = c.exclusive ? '<span class="card-premium-badge">👑 PREMIUM+</span>'
                      : (c.isNew ? L("<span class=\"card-new-badge\">✨ NOUVEAU</span>") : '');
      card.innerHTML = `
        ${cardBadge}
        <div class="card-head">
          <div class="${cls}" style="--c-color:${c.color || '#9bbcf2'}">${avatarInner}</div>
          <div class="card-headtext">
            <p class="card-style">${c.style}</p>
            <h3 class="card-name">${escapeHtml(c.name)}</h3>
            <p class="card-party">${escapeHtml(c.party || '')}</p>
          </div>
        </div>
        <p class="card-desc">${c.description}</p>
      `;
      wrap.appendChild(card);
    });

    const dots = $('#carousel-dots');
    dots.innerHTML = '';
    candidateItems.forEach((_, idx) => {
      const d = document.createElement('span');
      d.className = 'dot-pip' + (idx === 0 ? ' active' : '');
      dots.appendChild(d);
    });

    wrap.addEventListener('scroll', onCarouselScroll, { passive: true });
    requestAnimationFrame(() => updateActiveCard(0));
    renderDifficulty();   // reflète le réglage courant sur le sélecteur de départ
  }

  function onCarouselScroll() {
    const wrap = $('#candidate-carousel');
    const cards = $$('.candidate-card', wrap);
    const center = wrap.scrollLeft + wrap.clientWidth / 2;
    let bestIdx = 0, bestDist = Infinity;
    cards.forEach((card, i) => {
      const cardCenter = card.offsetLeft + card.offsetWidth / 2;
      const dist = Math.abs(center - cardCenter);
      if (dist < bestDist) { bestDist = dist; bestIdx = i; }
    });
    if (bestIdx !== currentCandidateIndex) updateActiveCard(bestIdx);
  }

  function goToCandidate(idx) {
    const wrap = $('#candidate-carousel');
    const cards = $$('.candidate-card', wrap);
    idx = Math.max(0, Math.min(cards.length - 1, idx));
    const card = cards[idx];
    if (!card) return;
    const left = card.offsetLeft - (wrap.clientWidth - card.offsetWidth) / 2;
    wrap.scrollTo({ left, behavior: 'smooth' });
    updateActiveCard(idx);
  }

  function updateActiveCard(idx) {
    currentCandidateIndex = idx;
    $$('.candidate-card').forEach((c, i) => c.classList.toggle('active', i === idx));
    $$('#carousel-dots .dot-pip').forEach((d, i) => d.classList.toggle('active', i === idx));
    const prevBtn = $('.carousel-arrow-prev');
    const nextBtn = $('.carousel-arrow-next');
    if (prevBtn) prevBtn.disabled = idx <= 0;
    if (nextBtn) nextBtn.disabled = idx >= candidateItems.length - 1;
    $('#candidate-index').textContent = idx + 1;
    const item = candidateItems[idx];
    const isCustom = !!(item && item.__custom);
    if (isCustom) {
      $('#confirm-name').textContent = customCandidate?.name || L("{{mon:candidat}}");
    } else {
      $('#confirm-name').textContent = item?.name || candidates[0]?.name || '…';
    }
    // Pas d'option de difficulté pour les candidats perso (toujours en Normal).
    const diffStart = $('.diff-settings-start');
    if (diffStart) diffStart.style.display = isCustom ? 'none' : '';
  }

  function renderCustomCandidatePreview(photo, axis = 0) {
    const preview = $('#custom-candidate-preview');
    if (!preview) return;
    preview.style.setProperty('--c-color', getAxisColor(axis));
    const imgSrc = photo || 'theme/assets/portraits/profile.png';
    preview.innerHTML = `<img src="${imgSrc}" alt="" /><span class="custom-photo-badge" aria-hidden="true">📷</span>`;
    preview.classList.add('has-photo');
    
    const removeBtn = $('#btn-remove-custom-photo');
    if (removeBtn) removeBtn.hidden = !photo;
  }

  function openCustomCandidate() {
    const errBox = $('#custom-candidate-err'); if (errBox) errBox.hidden = true;
    const saveBtn = $('#custom-candidate-save'); if (saveBtn) saveBtn.disabled = false;
    const nameInput = $('#custom-candidate-name');
    const axisInput = $('#custom-candidate-axis');
    // En édition, on pré-remplit depuis le candidat EN COURS (garde son identité).
    const src = customEditMode ? GameState.get().candidate : customCandidate;
    customCandidatePhoto = src?.photo || null;
    const initialAxis = src?.axisStart ?? 0;

    if (nameInput) nameInput.value = src?.name || '';
    const partyInput = $('#custom-candidate-party');
    if (partyInput) partyInput.value = (src?.party && src.party !== 'Indépendant' && src.party !== 'Independant' && src.party !== L("Indépendant")) ? src.party : '';
    if (axisInput) axisInput.value = initialAxis;
    setCustomGender(src?.gender || null);   // à choisir (un ancien candidat sans genre devra le préciser)
    renderCustomCandidatePreview(customCandidatePhoto, initialAxis);

    const titleEl = $('#custom-candidate-title');
    if (titleEl) titleEl.textContent = customEditMode ? L("Modifier {{mon:candidat}}") : L("Créer {{mon:candidat}}");
    const saveLbl = document.querySelector('#custom-candidate-save .btn-label');
    if (saveLbl) saveLbl.textContent = customEditMode ? L("Enregistrer les modifs") : L("Enregistrer");

    $('#modal-custom-candidate').hidden = false;
  }

  function closeCustomCandidate() {
    $('#modal-custom-candidate').hidden = true;
  }

  async function loadCustomCandidatePhoto(file) {
    if (!file) return;
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('photo read failed'));
      reader.readAsDataURL(file);
    });

    const resized = await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxSize = 256;
        const scale = Math.min(1, maxSize / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.9));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });

    customCandidatePhoto = resized;
    const currentAxis = Number($('#custom-candidate-axis')?.value || 0);
    renderCustomCandidatePreview(customCandidatePhoto, currentAxis);
  }

  // Homme / femme du candidat perso
  let customGender = null;
  function setCustomGender(g) {
    customGender = g === 'f' || g === 'm' ? g : null;
    document.querySelectorAll('#custom-candidate-gender [data-gender]').forEach(b => {
      const on = b.dataset.gender === customGender;
      b.classList.toggle('active', on); b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('#custom-candidate-gender [data-gender]');
    if (b) { window.GameHaptics?.tick?.(); setCustomGender(b.dataset.gender); }
  });

  async function saveCustomCandidate() {
    const name = ($('#custom-candidate-name')?.value || '').trim();
    const party = ($('#custom-candidate-party')?.value || '').trim();
    const axis = Number($('#custom-candidate-axis')?.value || 0);
    const err = $('#custom-candidate-err'), btn = $('#custom-candidate-save');
    if (err) err.hidden = true;
    if (!name) return toast(L("Donne un nom a {{ton:candidat}}."));
    if (!customGender) return toast(L("{{Ton:candidat}} est un homme ou une femme ?"));
    // Nom et parti modérés par le serveur (affichés dans les classements publics).
    // Refus = on reste sur le formulaire ; panne réseau / serveur = on laisse passer.
    if (btn) btn.disabled = true;
    try { await Auth.checkCandidate(name, party); }
    catch (e) {
      if (e.status === 400 || e.status === 429) {
        if (btn) btn.disabled = false;
        if (err) { err.textContent = e.message; err.hidden = false; }
        const field = $(e.data?.field === 'party' ? '#custom-candidate-party' : '#custom-candidate-name');
        if (field && e.status === 400) field.focus();
        return;
      }
    }
    if (btn) btn.disabled = false;
    customCandidate = buildCustomCandidate({ name, axisStart: axis, photo: customCandidatePhoto, party, gender: customGender });
    saveCustomCandidateLocal(customCandidate);
    closeCustomCandidate();
    if (customEditMode) {
      // Édition : on garde la progression (popularité, scénarios, jours).
      GameState.updateCandidate(customCandidate);
      customEditMode = false;
      toast(L("Profil mis à jour ✅"));
      showScreen('timeline');
    } else {
      // Création : nouvelle campagne → on demande le FORMAT (éclair / complète).
      // Le candidat n'est enregistré qu'une fois le format choisi (croix = annuler).
      const chosen = customCandidate;
      askCampaignMode(() => { GameState.setCandidate(chosen); window.GameTrack?.event('campaign_start', { candidate: String(chosen && chosen.id || '') }); showScreen('timeline'); });
    }
  }

  /* ---------- TIMELINE ---------- */
  /**
   * Un débat dont l'opposant est le candidat choisi par le joueur n'a pas
   * de sens : on le masque côté UI et on le saute aussi dans l'avancement
   * du calendrier (state.markCompleted).
   * Les ids candidats utilisent un tiret (le-pincon) ; les ids opposants
   * de la timeline non (lepincon). On normalise les deux.
   */
  function normalizeId(id) { return String(id || '').replace(/-/g, '').toLowerCase(); }
  // Adversaire EFFECTIF d'une case : si le joueur incarne l'adversaire prévu et que la
  // case le permet (selfSwap), le débat se fait contre un remplaçant (ex. Gluckmiel).
  function nodeOpponent(node) {
    if (!node || !node.opponent) return null;
    const me = GameState.get().candidate;
    if (node.selfSwap && me && normalizeId(node.opponent) === normalizeId(me.id)) return node.selfSwap;
    return node.opponent;
  }
  function nodeLabel(node) {
    if (!node) return '';
    const opp = nodeOpponent(node);
    if (node.selfSwap && opp && opp !== node.opponent) {
      const c = candidates.find(x => normalizeId(x.id) === normalizeId(opp));
      if (c) return L('{{Debat}} {0}', [c.name.split(' ').slice(-1)[0]]);
    }
    return node.label;
  }
  function isSelfDebate(node, candidate) {
    if (!candidate || !node || scenarioFormatOf(node) !== 'debate' || !node.opponent) return false;
    return normalizeId(nodeOpponent(node)) === normalizeId(candidate.id);
  }
  // Affichage : on masque seulement les débats contre soi-même. Les nœuds
  // premium RESTENT visibles (verrouillés) pour inciter à passer premium.
  function isVisibleNode(node) {
    return !isSelfDebate(node, GameState.get().candidate);
  }
  function nodeIsSkipped(idx) {
    const sk = GameState.get().skipped;
    return Array.isArray(sk) && sk.includes(idx);
  }
  // Progression (avancement de currentDay) : on saute les débats contre soi-même
  // et les nœuds premium DÉJÀ passés (pop-up fermée). Les nœuds premium NON passés
  // RESTENT des étapes bloquantes : le joueur doit cliquer dessus (→ pop-up premium),
  // puis fermer pour continuer avec le scénario suivant.
  function isPlayableNode(node, idx) {
    if (isSelfDebate(node, GameState.get().candidate)) return false;
    if (nodeIsSkipped(idx)) return false;
    // Non-premium : les cases premium ne bloquent PAS la progression → la frontière
    // saute directement au prochain scénario gratuit (les cases premium restent
    // visibles/cliquables comme upsell, mais on n'attend pas que le joueur clique).
    if (node.premium && !GameState.isPremium()) return false;
    if (isPlusLocked(node)) return false;      // case Premium+ : upsell, ne bloque pas la progression
    if (callUnavailable(node)) return false;   // appareil / appli sans appels vidéo : case sautée
    return true;
  }

  function nodeStatus(idx) {
    const node = timeline[idx];
    const s = GameState.get();
    if (GameState.isCompleted(idx)) return 'completed';
    // Les cases premium restent VIOLETTES (verrouillées) pour un non-premium, où
    // qu'elles soient dans la campagne, même pas encore atteintes.
    if (node.premium && !GameState.isPremium()) return 'premium';
    if (isPlusLocked(node)) return 'premiumplus';   // JAUNE : gratuit et Premium classique
    if (callUnavailable(node)) return 'nocall';
    if (node.day >= s.currentDay) return 'available';
    return 'future';
  }

  // "Électeurs" (idée 6) : la popularité (%) devient un NOMBRE D'ÉLECTEURS =
  // popularité × nombre de scénarios de campagne. Plus on avance, plus chaque
  // point de popularité vaut d'électeurs → progression continue (fini le blocage
  // à 100 %). min ×1.
  const ELECTOR_SCALE = 10;   // facteur d'échelle pour des nombres plus "population française"
  function electorsAmount(pop, mult) {
    const em = (window.GameState && GameState.getCampaignMode && GameState.getCampaignMode() === 'eclair') ? 10 : 1;
    return Math.round((Number(pop) || 0) * Math.max(1, Number(mult) || 0) * ELECTOR_SCALE * em);
  }
  // Électeurs gagnés pendant le MANDAT (renvoyés par le serveur) — s'ajoutent au total.
  // Total d'électeurs du joueur = campagne (popularité × scénarios) + gains de mandat.
  function totalElectors() {
    const s = GameState.get();
    return electorsAmount(s.popularity, s.completed.length);
  }
  // POPULARITÉ (affichage) = courbe ABSOLUE sur le nombre d'électeurs (racine carrée
  // vers une référence). Départ modeste (~20 %), montée progressive, 100 % pour une
  // très grosse campagne. Prévisible et indépendant des autres joueurs.
  const POP_REF = 100000;   // électeurs pour atteindre 100 % de popularité
  function popularityShare(s) {
    const my = electorsAmount(s.popularity, s.completed.length);
    if (my <= 0) return 0;
    return Math.min(100, Math.max(1, Math.ceil(100 * Math.sqrt(my / POP_REF))));
  }
  // Formatage avec séparateur de milliers (virgule) : 10000 → "10,000".
  function fmtNum(n) { return Math.round(Number(n) || 0).toLocaleString('en-US'); }
  // Multiplicateur d'affichage des gains de bulletins, aligné sur le serveur
  // (ballotMultiplier) : ×1 gratuit, ×2 Basique/Premium, ×5 Premium+.
  function ballotMult() { return GameState.hasPremiumPlus() ? 5 : (GameState.hasBasique() ? 2 : 1); }
  // Pendant un scénario : scénarios terminés + celui en cours (min 1).
  // À l'Élysée : multiplicateur du mandat (prolonge celui de la campagne, renvoyé par le serveur).
  function dlgMult() { return GameState.get().completed.length + 1; }
  // Chip « électeurs » pendant un dialogue : total de campagne, ou total + gains de la case à l'Élysée.
  function dlgElectorsShown(popNow) {
    return electorsAmount(popNow, dlgMult());
  }

  // Dé-blocage : cale la frontière sur le premier nœud jouable non complété
  // (saute les nœuds premium pour un non-premium, les débats contre soi, etc.).
  function ensureCurrentDayPlayable() {
    const s = GameState.get();
    for (let i = 0; i < timeline.length; i++) {
      if (!s.completed.includes(i) && isPlayableNode(timeline[i], i)) {
        if (timeline[i].day < s.currentDay) GameState.setCurrentDay(timeline[i].day);
        return;
      }
    }
  }

  // Index du nœud actuellement bloquant (la « frontière ») : premier nœud non
  // complété, non passé, non-débat-contre-soi. C'est le seul qu'on peut "passer".
  function currentFrontierIndex() {
    const s = GameState.get();
    for (let i = 0; i < timeline.length; i++) {
      if (!s.completed.includes(i) && isPlayableNode(timeline[i], i)) return i;
    }
    return -1;
  }

  /* ---------- PRÉCHARGEMENT DES IMAGES ----------
     Premier lancement : les portraits doivent être là AVANT d'être affichés.
     1) priorité haute : ton candidat + le personnage du prochain scénario (2 images chacun) ;
     2) ensuite : tous les candidats (écran de choix), image fixe puis image « bouche ouverte » ;
     3) enfin, quand le navigateur est libre : les personnages récurrents.
     Chaque image n'est demandée qu'une fois (le cache du navigateur fait le reste). */
  const warmed = new Set();
  function warmImg(url, high) {
    if (!url || warmed.has(url)) return Promise.resolve();
    warmed.add(url);
    return new Promise((done) => {
      const im = new Image();
      if (high) im.fetchPriority = 'high';
      im.decoding = 'async';
      im.onload = () => { (im.decode ? im.decode().catch(() => {}) : Promise.resolve()).then(done); };
      im.onerror = done;
      im.src = url;
    });
  }
  const portraitUrls = (c) => (c && c.img) ? ['theme/assets/portraits/' + c.img + '0.png', 'theme/assets/portraits/' + c.img + '1.png'] : [];
  async function warmImages() {
    try {
      const me = GameState.get().candidate;
      const first = [];
      first.push(...portraitUrls(me));
      const fi = timeline.length ? currentFrontierIndex() : -1;
      if (fi >= 0) {
        const sc = scenarioForNode(timeline[fi]);
        const npc = sc && sc.npc;
        const opp = npc && npc.candidateId ? candidates.find(c => c.id === npc.candidateId) : null;
        first.push(...portraitUrls(opp || npc));
      }
      await Promise.all(first.map(u => warmImg(u, true)));
      // tous les candidats : l'image fixe d'abord (choix du candidat), par petits lots
      const all = candidates.filter(c => c.img);
      for (let i = 0; i < all.length; i += 6) await Promise.all(all.slice(i, i + 6).map(c => warmImg('theme/assets/portraits/' + c.img + '0.png')));
      for (let i = 0; i < all.length; i += 6) await Promise.all(all.slice(i, i + 6).map(c => warmImg('theme/assets/portraits/' + c.img + '1.png')));
      const idle = window.requestIdleCallback || ((f) => setTimeout(f, 1500));
      idle(() => Object.values(cast).forEach(c => portraitUrls(c).forEach(u => warmImg(u))));
    } catch (_) {}
  }

  function renderTimeline() {
    applyCampaignMode();   // timeline active = éclair ou complète selon la partie
    ensureCurrentDayPlayable();
    warmImages();          // prochain scénario : son personnage est préchargé en priorité
    const s = GameState.get();
    const share = popularityShare(s);                                  // popularité = part des électeurs mondiaux
    $('#hud-pop').textContent = share;
    $('#hud-pop-num').textContent = share;                             // chip Popularité = part (%)
    // Couleur selon le % : rouge (bas) → vert (haut).
    const popColor = `hsl(${Math.round(share * 1.2)}, 75%, 48%)`;
    const barPop = $('#bar-pop');
    if (barPop) { barPop.style.width = share + '%'; barPop.style.background = popColor; }
    // On colore les parents pour englober aussi le signe « % » (hors des <span> chiffres).
    const popNumEl = $('#hud-pop-num'); if (popNumEl && popNumEl.parentElement) popNumEl.parentElement.style.color = popColor;
    const popChip = $('#hud-pop'); if (popChip && popChip.parentElement) popChip.parentElement.style.color = popColor;
    const elEl = $('#hud-electors');                                    // chip Électeurs = campagne + mandat
    if (elEl) elEl.textContent = fmtNum(totalElectors());
    renderBallots();
    updateNotifGiftVisibility();   // cadeau « 30 énergies » sous le bouton Classement
    updateDayStreak();             // pastille flamme (série de jours)

    // candidate badge bottom-left
    renderCandidateBadge();

    // énergie
    refreshEnergyHUD();

    // current axis knob
    const axisPct = (s.politicalAxis + 100) / 2;
    $('#axis-knob').style.left = axisPct + '%';

    // anchor (the candidate's natural position) shown as a white tick
    if (s.candidate && typeof s.candidate.axisStart === 'number') {
      const anchorPct = (s.candidate.axisStart + 100) / 2;
      $('#axis-anchor').style.left = anchorPct + '%';
      $('#axis-anchor').style.display = '';
    } else {
      $('#axis-anchor').style.display = 'none';
    }

    $('#poll-text').textContent = pollNarrative(s.popularity);
    $('#tl-day').textContent = s.currentDay;

    refreshCcFab();

    const list = $('#timeline-list');
    list.innerHTML = '';

    // Filtre : on retire les débats où l'opposant est le candidat choisi.
    // On garde les indices ORIGINAUX (utilisés pour state.completed).
    const visibleNodes = timeline
      .map((node, idx) => ({ node, idx }))
      .filter(({ node }) => isVisibleNode(node));

    const campaignCount = visibleNodes.length;
    // Campagne GAGNÉE : un bouton au bout de la frise mène à la frise de l'Élysée.

    const VBW = 100;
    const SLOT = 110;
    const TOP = 50;
    const BUBBLE = 64;
    // Campagne gagnée : une case « Mode arcade » (plus large, centrée) suit la dernière case.
    // seulement quand la campagne EN COURS est terminée (case finale jouée) ; cachée sinon, même si l'arcade a déjà été débloquée avant
    let showArcade = false; try { showArcade = visibleNodes.length > 0 && electionNodeDone(); } catch (_) {}
    const ARC_H = 76;
    const arcY = TOP + visibleNodes.length * SLOT + BUBBLE / 2 + 6;
    const totalH = showArcade ? arcY + ARC_H / 2 + 170 : TOP + (visibleNodes.length - 1) * SLOT + BUBBLE + 30;
    list.style.height = totalH + 'px';

    const xs = visibleNodes.map((v, i) => {
      const phase = i % 4;
      if (phase === 0) return 50;
      if (phase === 1) return 72;
      if (phase === 2) return 50;
      return 28;
    });
    const ys = visibleNodes.map((_, i) => TOP + i * SLOT + BUBBLE / 2);

    // Objets à collectionner : répartis RÉGULIÈREMENT sur la frise, posés dans un virage
    // du zigzag, côté opposé à la bulle, en alternant les côtés. En éclair, seulement
    // les `eclairCount` premiers (le dernier objet, le plus prestigieux, est toujours gardé).
    const MON_SIZE = 120;
    const MON_HALF = Math.round(MON_SIZE / 2);
    const monAssignments = new Map(); // vi → index dans MONUMENTS
    const monSide = new Map();        // vi → true (à gauche) / false (à droite)
    const isEclairMode = !!(GameState.getCampaignMode && GameState.getCampaignMode() === 'eclair');
    const eclairCount = Number((TC.collectibles || {}).eclairCount) || 5;
    MONUMENTS = (isEclairMode && MONUMENTS_ALL.length > eclairCount)
      ? MONUMENTS_ALL.slice(0, eclairCount - 1).concat(MONUMENTS_ALL.slice(-1))
      : MONUMENTS_ALL;
    {
      const nMon = Math.min(MONUMENTS.length, Math.max(0, campaignCount - 2));
      const targets = Array.from({ length: nMon }, (_, k) => Math.round((k + 0.75) * (campaignCount - 1) / nMon));
      const plan = (startLeft) => {
        const used = new Set(); const res = []; let cost = 0;
        for (let k = 0; k < targets.length; k++) {
          const left = (k % 2 === 0) ? startLeft : !startLeft;
          const wantX = left ? 72 : 28;                    // objet à gauche ↔ bulle à droite
          let pick = -1;
          for (let dlt = 0; dlt < 8 && pick < 0; dlt++) {
            for (const c of [targets[k] + dlt, targets[k] - dlt]) {
              const prevVi = res.length ? res[res.length - 1].vi : -1;
              if (c > prevVi && c < campaignCount && (xs[c] === wantX || xs[c] === 50) && !used.has(c)) { pick = c; cost += dlt; break; }
            }
          }
          if (pick < 0) continue;
          used.add(pick); res.push({ vi: pick, left });
        }
        return { res, cost };
      };
      const pa = plan(true), pb = plan(false);
      const best = (pb.res.length > pa.res.length || (pb.res.length === pa.res.length && pb.cost < pa.cost)) ? pb : pa;
      // l'objet le plus prestigieux va sur le dernier emplacement trouvé
      const off = MONUMENTS.length - best.res.length;
      best.res.forEach((r, k) => { monAssignments.set(r.vi, k + Math.max(0, off) * (k === best.res.length - 1 ? 1 : 0)); monSide.set(r.vi, r.left); });
    }

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.classList.add('tl-path');
    svg.setAttribute('viewBox', `0 0 ${VBW} ${totalH}`);
    svg.setAttribute('preserveAspectRatio', 'none');

    let d = `M ${xs[0]} ${ys[0]}`;
    for (let i = 1; i < visibleNodes.length; i++) {
      const x0 = xs[i - 1], y0 = ys[i - 1];
      const x1 = xs[i],     y1 = ys[i];
      const cy = (y0 + y1) / 2;
      d += ` C ${x0} ${cy}, ${x1} ${cy}, ${x1} ${y1}`;
    }
    if (showArcade) {
      const x0 = xs[xs.length - 1], y0 = ys[ys.length - 1], cy = (y0 + arcY) / 2;
      d += ` C ${x0} ${cy}, 50 ${cy}, 50 ${arcY}`;
    }
    const path = document.createElementNS(svgNS, 'path');
    path.classList.add('tl-path-stroke');
    path.setAttribute('d', d);
    path.setAttribute('stroke', `url(#tl-grad)`);

    const completedRatio = visibleNodes.length ? s.completed.length / visibleNodes.length : 0;
    const defs = document.createElementNS(svgNS, 'defs');
    const grad = document.createElementNS(svgNS, 'linearGradient');
    grad.setAttribute('id', 'tl-grad');
    grad.setAttribute('x1', '0'); grad.setAttribute('x2', '0');
    grad.setAttribute('y1', '0'); grad.setAttribute('y2', '1');
    [
      { off: 0,                                  color: 'rgba(74,222,128,0.6)' },
      { off: Math.max(0, completedRatio - 0.05), color: 'rgba(74,222,128,0.6)' },
      { off: Math.min(1, completedRatio + 0.05), color: 'rgba(255,107,129,0.55)' },
      { off: Math.min(1, completedRatio + 0.25), color: 'rgba(255,107,129,0.4)' },
      { off: 1,                                  color: 'rgba(255,255,255,0.06)' },
    ].forEach(stp => {
      const stop = document.createElementNS(svgNS, 'stop');
      stop.setAttribute('offset', stp.off);
      stop.setAttribute('stop-color', stp.color);
      grad.appendChild(stop);
    });
    defs.appendChild(grad);
    svg.appendChild(defs);
    svg.appendChild(path);
    list.appendChild(svg);

    visibleNodes.forEach(({ node, idx }, vi) => {
      const sc = scenarios.find(x => x.id === node.scenarioId);
      const status = nodeStatus(idx);

      const wrap = document.createElement('div');
      // « current » = LA prochaine case à jouer (frontière de la campagne) → pulse renforcé
      const isCurrent = status === 'available' && node.day === s.currentDay;
      wrap.className = `tl-node ${status}${isCurrent ? ' current' : ''}`;
      wrap.style.left = xs[vi] + '%';
      wrap.style.top  = (ys[vi] - BUBBLE / 2) + 'px';
      wrap.style.transform = 'translateX(-50%)';

      const bubble = document.createElement('div');
      bubble.className = 'tl-bubble';
      bubble.dataset.idx = idx;
      bubble.dataset.status = status;
      if (sc) bubble.dataset.type = sc.type;
      const mgKind = miniGameKindFor(idx);
      const mgHTML = miniGameBubbleHTML(mgKind);
      if (mgHTML) { bubble.dataset.type = mgKind; bubble.innerHTML = mgHTML; }
      else { bubble.innerHTML = tlBubbleContent(sc, node); }
      wrap.appendChild(bubble);
      if (isCurrent) {
        const cue = document.createElement('div');
        cue.className = 'tl-current-cue';
        cue.innerHTML = L("<span>À JOUER</span><i></i>");
        wrap.appendChild(cue);
      }

      const label = document.createElement('span');
      label.className = 'tl-day-label';
      const callOpp = mgKind === 'appel' ? callOpponent(node) : null;
      label.textContent = `${W('{{jour}}')}${node.day} · ${callOpp ? '📞 ' + callOpp.name.split(' ').slice(-1)[0] : (MINIGAME_LABEL[mgKind] || nodeLabel(node))}`;
      wrap.appendChild(label);
      if (callOpp && callOpp.img) {   // petite tête du rival qui appelle
        const head = document.createElement('div'); head.className = 'tl-call-head';
        head.innerHTML = `<img src="theme/assets/portraits/${callOpp.img}0.png" alt="">`;
        bubble.appendChild(head);
      }

      bubble.addEventListener('click', () => onNodeClick(idx, status));
      list.appendChild(wrap);

      // monument at this peak position (if assigned)
      const monIdx = monAssignments.get(vi);
      if (monIdx !== undefined) {
        const mon = MONUMENTS[monIdx];
        // Débloqué seulement si le nœud est réellement ATTEINT (jour courant passé
        // sur cette case). Indépendant du statut premium : une case premium plus
        // loin dans la campagne reste "à venir" → monument caché.
        const isUnlocked = GameState.isCompleted(idx) || node.day >= s.currentDay;
        const monWrap = document.createElement('div');
        monWrap.className = 'tl-monument';
        const monImg = document.createElement('img');
        monImg.src = isUnlocked
          ? COLLECTIBLES_DIR + mon.img + '.png'
          : COLLECTIBLES_DIR + mon.img + '_hidden.png';
        monImg.alt = mon.name;
        monImg.className = 'tl-monument-img' + (isUnlocked ? '' : ' tl-monument-locked');
        monWrap.appendChild(monImg);

        // Vertical: centered on the bubble
        monWrap.style.top = (ys[vi] - MON_HALF) + 'px';

        // Horizontal: alternance gauche / droite selon la parité de l'index.
        // Le mode complet est inversé par rapport à l'éclair (positions L/R
        // corrigées uniquement en classique).
        const monEclair = GameState.getCampaignMode && GameState.getCampaignMode() === 'eclair';
        const monLeft = monSide.has(vi) ? monSide.get(vi) : (monEclair ? (monIdx % 2 === 0) : (monIdx % 2 === 1));
        if (monLeft) {
          monWrap.style.left  = '8px';
          monWrap.style.right = 'auto';
        } else {
          monWrap.style.right = '8px';
          monWrap.style.left  = 'auto';
        }

        if (isUnlocked) {
          monWrap.addEventListener('click', () => openMonumentPopup(mon));
        }
        list.appendChild(monWrap);
      }
    });

    if (showArcade) {
      const prem = GameState.isPremium();
      const arc = document.createElement('div');
      arc.className = 'tl-arcade' + (prem ? '' : ' locked');
      arc.style.top = (arcY - ARC_H / 2) + 'px';
      arc.innerHTML = '<button class="tl-arcade-btn" data-action="tl-arcade"><span class="tl-arcade-emoji" aria-hidden="true">🎮</span>' +
        '<span class="tl-arcade-txt"><b>' + L("Mode arcade") + '</b><small>' + L("Rejoue tous les mini-jeux") + '</small></span>' +
        '<span class="tl-arcade-tag">' + (prem ? L("Jouer ▶") : L("🔒 Premium")) + '</span></button>';
      list.appendChild(arc);
    }

    // Mode histoire : on garde la géométrie du tracé et on pose le personnage à côté de la case à jouer
    tlGeom = { xs: xs.slice(), ys: ys.slice(), idxs: visibleNodes.map(v => v.idx) };
    try { placeStoryWalker(list); } catch (e) { console.warn('[story]', e); }

    // Décor 8-bit isométrique (herbe, chemin, forêts, montagnes, villes) SOUS les cases :
    // simple habillage, les positions des cases et des monuments ne changent pas.
    try {
      if (!pixelBgOn()) { list.classList.remove('tl-pixel'); sceneryOverscroll(list); }   // option désactivée → fond d'origine (aplat + tracé)
      else if (window.TLScenery) {
        const W = list.clientWidth || 390;
        const points = visibleNodes.map(({ node, idx }, vi) => ({
          xPct: xs[vi], y: ys[vi],
          done: GameState.isCompleted(idx),
          // atteinte = jouée, ou la campagne en est arrivée là (cases premium comprises)
          reached: GameState.isCompleted(idx) || node.day >= s.currentDay,
        }));
        if (showArcade) points.push({ xPct: 50, y: arcY, done: true, reached: true });
        const exclude = [...list.querySelectorAll('.tl-monument')].map(m => {
          const top = parseFloat(m.style.top) || 0;
          const onLeft = m.style.left && m.style.left !== 'auto';
          return onLeft ? { x0: 0, y0: top, x1: 136, y1: top + 124 } : { x0: W - 136, y0: top, x1: W, y1: top + 124 };
        });
        const seed = (timeline.length * 7919 + (GameState.getCampaignMode() === 'eclair' ? 13 : 0)) >>> 0;
        // On recouvre aussi les marges haute/basse de la page (sinon bande verte unie).
        const scroller = list.parentElement;
        const cs = scroller ? getComputedStyle(scroller) : null;
        const padTop = Math.ceil((cs ? parseFloat(cs.paddingTop) || 0 : 0) + 140 + OVERSCROLL_DECOR);   // + décor visible quand on tire vers le bas
        const padBottom = Math.max(116, Math.ceil(cs ? parseFloat(cs.paddingBottom) || 0 : 0));   // couvre aussi la bande du bandeau BFN TV (affiché après coup)
        // Non bloquant : l'ancien décor reste affiché pendant que le nouveau se calcule.
        const canvas = window.TLScenery.getOrSchedule({ width: W, height: totalH, points, exclude, seed, padTop, padBottom, overBottom: OVERSCROLL_DECOR }, (fresh) => {
          const old = list.querySelector('.tl-scenery');
          if (old) old.replaceWith(fresh); else list.insertBefore(fresh, list.firstChild);
          sceneryOverscroll(list);
        });
        if (canvas) { list.insertBefore(canvas, list.firstChild); sceneryOverscroll(list); }
        list.classList.add('tl-pixel');
      }
    } catch (e) { console.warn('[scenery]', e); }
  }

  /* Quand on TIRE la frise au-delà du haut ou du bas (rebond iOS), on voyait un aplat gris.
     - en haut : le décor est dessiné plus haut que la page (OVERSCROLL_DECOR px de plus, hors défilement) ;
     - en bas : on ne peut pas allonger le décor de la liste sans ajouter de la place à faire défiler.
       → une COPIE du décor est posée DERRIÈRE la zone qui défile (.tl-under) et recalée à chaque
       défilement sur le décor de la liste : pendant le rebond, la zone découverte montre la vraie
       suite de la carte (même image, mêmes pixels), sans raccord. */
  const OVERSCROLL_DECOR = 420;
  function sceneryOverscroll(list) {
    const sc = list && list.parentElement, screen = sc && sc.closest('.screen'); if (!screen) return;
    let wrap = screen.querySelector(':scope > .tl-under');
    const cv = list.querySelector('.tl-scenery');
    if (!cv || !list.classList.contains('tl-pixel') || !cv.width) { if (wrap) wrap.hidden = true; return; }
    if (!wrap) {
      wrap = document.createElement('div'); wrap.className = 'tl-under'; wrap.setAttribute('aria-hidden', 'true');
      wrap.appendChild(document.createElement('canvas'));
      screen.insertBefore(wrap, sc);
      sc.addEventListener('scroll', () => syncSceneryUnder(list), { passive: true });
      if ('ResizeObserver' in window) new ResizeObserver(() => syncSceneryUnder(list)).observe(sc);
    }
    wrap.hidden = false;
    const u = wrap.firstChild;
    const src = cv.__full || cv;   // image complète (prolongée vers le bas), voir TLScenery.renderOver
    if (u.width !== src.width || u.height !== src.height) { u.width = src.width; u.height = src.height; }
    const g = u.getContext('2d'); g.clearRect(0, 0, u.width, u.height); g.drawImage(src, 0, 0);
    u.style.height = src.style.height;
    syncSceneryUnder(list);
    requestAnimationFrame(() => syncSceneryUnder(list));
  }
  function syncSceneryUnder(list) {
    const screen = list.parentElement && list.parentElement.closest('.screen');
    const wrap = screen && screen.querySelector(':scope > .tl-under'), cv = list.querySelector('.tl-scenery');
    if (!wrap || wrap.hidden || !cv) return;
    const y = cv.getBoundingClientRect().top - wrap.getBoundingClientRect().top;   // suit le décor, rebond compris
    wrap.firstChild.style.transform = `translate3d(0, ${y}px, 0)`;
  }
  function onNodeClick(idx, status) {
    if (status === 'completed') return toast(L("Scénario déjà joué, pas de rejouer."));
    if (status === 'future')    return toast(L("Pas encore. Avance dans {{le:campagne}}."));
    if (status === 'premium')   return openDebateLock(idx);
    if (status === 'premiumplus') return openDebateLock(idx);
    if (status === 'nocall')    return toast(L("📞 Mets l'appli à jour pour les appels vidéo."), 2200);
    if (miniGameKindFor(idx) === 'appel' && FEATURES.unfiltered !== false) return askUnfiltered(() => openBriefing(idx), callOpponent(timeline[idx]));
    openBriefing(idx);
  }
  // Demandé au toucher d'une case « Coup de fil », avant le briefing. `then` = la suite (briefing).
  let unfilteredThen = null;
  function askUnfiltered(then, opp) {
    unfilteredThen = then || null;
    const m = $('#modal-unfiltered');
    if (!m) { const cb = unfilteredThen; unfilteredThen = null; if (cb) cb(); return; }
    const d = m.querySelector('.modal-mini-desc');
    if (d) d.innerHTML = L("<strong>{0}</strong> va t'appeler. En mode sans filtre, il ne prend plus de gants&nbsp;: il t'<strong>insulte</strong>, te rabaisse, se moque de toi et peut être grossier.", [escapeHtml(opp ? opp.name : L("Ton rival"))]);
    const no = m.querySelector('.btn-unfiltered-no .btn-label'); if (no) no.textContent = unfilteredOn() ? L("Non, appel classique") : L("Non merci, appel classique");
    m.hidden = false;
  }
  function answerUnfiltered(on) {
    setUnfiltered(on);
    const m = $('#modal-unfiltered'); if (m) m.hidden = true;
    if (on) { window.GameHaptics?.medium?.(); toast(L("🔥 Mode sans filtre activé. Accroche-toi."), 2600); }
    const cb = unfilteredThen; unfilteredThen = null;
    if (cb) cb();
  }
  function closeUnfiltered() {   // croix / fond : on ne lance rien, la case reste à jouer
    unfilteredThen = null;
    const m = $('#modal-unfiltered'); if (m) m.hidden = true;
  }

  /* ---------- POP-UP « scénario premium » (débats candidats exclusifs) ---------- */
  let debateLockIdx = -1;
  function openDebateLock(idx) {
    debateLockIdx = idx;
    const node = timeline[idx];
    const isDebate = node && scenarioFormatOf(node) === 'debate';
    const titleEl = $('#debate-lock-title');
    const textEl  = $('#debate-lock-text');
    const plus = needsPlus(node);
    const emo = document.querySelector('#modal-debate-lock .debate-lock-emoji'); if (emo) emo.textContent = plus ? '⭐' : '⚔️';
    const cta = document.querySelector('#modal-debate-lock .debate-lock-cta .btn-label'); if (cta) cta.textContent = plus ? L("⭐ Passer Premium+") : L("✨ Passer Premium");
    const card = document.querySelector('#modal-debate-lock .debate-lock-card'); if (card) card.classList.toggle('plus', plus);
    if (plus && node && node.kind === 'appel') {
      const opp = callOpponent(node);
      if (emo) emo.textContent = '📞';
      if (titleEl) titleEl.textContent = L("Appel exclusif Premium+");
      if (textEl) textEl.innerHTML = L("<strong>{0}</strong> t'appelle pour te déstabiliser&nbsp;! Ces <strong>coups de fil</strong> sont réservés à <strong>Premium+</strong> : un vrai duel en direct, à la voix.", [escapeHtml(opp ? opp.name : L("Un rival"))]);
      $('#modal-debate-lock').hidden = false;
      return;
    }
    if (plus) {
      if (titleEl) titleEl.textContent = L("Case exclusive Premium+");
      if (textEl) textEl.innerHTML = L("Cette case est réservée à <strong>Premium+</strong> : un moment fort de plus, avec tous les autres avantages Premium+.");
      $('#modal-debate-lock').hidden = false;
      return;
    }
    if (titleEl) titleEl.textContent = isDebate ? L("{{Debat}} exclusif Premium") : L("Scénario exclusif Premium");
    if (textEl) {
      const opp = node && node.opponent && opponents[nodeOpponent(node)];
      const who = opp ? opp.name : L("un rival à ta hauteur");
      textEl.innerHTML = isDebate
        ? L("Les <strong>{{debats}} face {{au:candidats}}</strong> sont réservés au <strong>Premium</strong>, un affrontement unique face à <strong>{0}</strong>, écrit en direct par l'IA. Les meilleurs moments {{du:campagne}}&nbsp;!", [escapeHtml(who)])
        : L("Ce <strong>scénario spécial</strong> est réservé au <strong>Premium</strong>, les séquences les plus intenses {{du:campagne}} (crises, sommets, scandales, shows géants).");
    }
    $('#modal-debate-lock').hidden = false;
  }
  // Fermeture (croix / fond) = le joueur passe ce nœud premium et peut continuer
  // avec le scénario suivant (non premium).
  // Passe la case premium bloquante ET toute la SÉRIE de premium consécutifs,
  // jusqu'au prochain scénario réellement jouable (non premium). Corrige le blocage
  // quand 2 scénarios premium (ou plus) se suivent.
  function skipPremiumRun() {
    let guard = 0;
    while (guard++ < timeline.length) {
      const idx = currentFrontierIndex();
      if (idx < 0) break;
      const node = timeline[idx];
      if (!(node && ((node.premium && !GameState.isPremium()) || isPlusLocked(node)))) break;  // frontière jouable → on s'arrête
      GameState.skipNode(idx);
    }
  }
  function closeDebateLock() {
    $('#modal-debate-lock').hidden = true;
    const idx = debateLockIdx;
    debateLockIdx = -1;
    if (idx < 0) return;
    // On ne "passe" que si on ferme la pop-up de la frontière courante. On saute
    // alors TOUTE la série premium d'affilée → on retombe sur un scénario jouable.
    if (idx === currentFrontierIndex()) {
      skipPremiumRun();
      renderTimeline();   // ensureCurrentDayPlayable() cale sur le prochain scénario jouable
      toast(L("Scénario suivant débloqué 👇"), 1400);
    }
  }
  function debateLockToPaywall() {
    const idx = debateLockIdx;
    $('#modal-debate-lock').hidden = true;   // on garde debateLockIdx : non "passé" tant qu'on n'a pas fermé
    const node = idx >= 0 ? timeline[idx] : null;
    openPaywall(idx, needsPlus(node) ? 'plusnode' : undefined);   // case Premium+ : paywall Premium+
  }

  /* ---------- ENERGY HUD ---------- */
  let energyTickTimer = null;
  function refreshEnergyHUD() {
    const txt  = $('#hud-energy-text');
    const bar  = $('#bar-energy');
    const hint = $('#energy-hint');
    if (!txt) return;

    if (GameState.hasBasique()) {
      txt.textContent = '∞';
      txt.classList.add('energy-infinite');
      txt.classList.remove('energy-low');
      if (bar) bar.style.width = '100%';
      if (hint) hint.textContent = L("Premium · énergie illimitée");
      setEnergyModalChip('∞', false);
      const tb = $('#energy-timer-block');
      if (tb) tb.hidden = true;
      return;
    }
    txt.classList.remove('energy-infinite');

    const e = GameState.getEnergy();
    const max = GameState.getEnergyMax();
    txt.textContent = `${e}/${max}`;
    txt.classList.toggle('energy-low', e < GameState.getEnergyCost());
    setEnergyModalChip(`${e}/${max}`, e < GameState.getEnergyCost());
    if (bar) bar.style.width = (e / max * 100) + '%';

    const ms = GameState.nextRegenIn();
    const timerBlock = $('#energy-timer-block');
    const timer      = $('#energy-timer');
    if (ms <= 0 || e >= max) {
      if (hint) hint.textContent = L("Plein · {0} par scénario", [GameState.getEnergyCost()]);
      if (timerBlock) timerBlock.hidden = true;
    } else {
      const totalSec = Math.ceil(ms / 1000);
      const m = Math.floor(totalSec / 60);
      const s = totalSec % 60;
      const timeStr = m > 0 ? `${m} min ${String(s).padStart(2, '0')} s` : `${s} s`;
      if (hint) hint.textContent = L("+1 dans {0} min · {1} par scénario", [Math.ceil(ms / 60000), GameState.getEnergyCost()]);
      if (timerBlock) timerBlock.hidden = false;
      if (timer) timer.textContent = timeStr;
    }

    // Rafraîchit CHAQUE seconde quand la pop-up énergie est ouverte (compte à rebours
    // vivant), sinon toutes les 30 s (économie) tant qu'on est loin du prochain +1.
    clearInterval(energyTickTimer);
    if (e < max) {
      const modalOpen = !!$('#modal-info-energy') && !$('#modal-info-energy').hidden;
      const interval = (modalOpen || ms <= 90_000) ? 1_000 : 30_000;
      energyTickTimer = setInterval(refreshEnergyHUD, interval);
    }
  }

  // Chip « énergie actuelle » dans la pop-up énergie (au-dessus du minuteur).
  function setEnergyModalChip(label, low) {
    const n = $('#energy-modal-num'); if (n) n.textContent = label;
    const c = $('#energy-modal-chip'); if (c) c.classList.toggle('low', !!low);
  }

  function renderCandidateBadge() {
    const badge = $('#candidate-badge');
    const face  = $('#candidate-badge-face');
    const ring  = $('#candidate-badge-ring');
    const flag  = $('#premium-flag');
    if (!badge) return;
    const c = GameState.get().candidate;
    if (!c) { badge.style.display = 'none'; return; }
    badge.style.display = '';
    ring.style.setProperty('--c-color', c.color || '#9bbcf2');
    if (c.img || c.photo || c.id === 'custom') {
      ring.classList.add('has-candidate-img');
      face.innerHTML = avatarMarkup(c);
    } else {
      ring.classList.remove('has-candidate-img');
      face.textContent = c.face;
    }
    if (flag) {
      const lvl = GameState.getTierLevel();
      flag.classList.remove('flag-basique', 'flag-premiumplus', 'flag-upgrade');
      if (lvl >= 3)           { flag.hidden = false; flag.textContent = '★ PREMIUM+'; flag.classList.add('flag-premiumplus'); }
      else if (lvl === 2){ flag.hidden = false; flag.textContent = '★ PREMIUM'; }
      else if (lvl === 1){ flag.hidden = false; flag.textContent = L("★ BASIQUE"); flag.classList.add('flag-basique'); }
      // aucune offre : badge « Passer Premium » (le clic ouvre la pop-up joueur, comme l'avatar)
      else               { flag.hidden = false; flag.innerHTML = L("⭐ PASSER<br>PREMIUM"); flag.classList.add('flag-upgrade'); }
    }
  }

  /* ---------- INFO POPUPS (HUD + candidate) ---------- */
  function openInfo(name) {
    const m = $(`#modal-info-${name}`);
    if (m) m.hidden = false;
    if (name === 'energy') {
      refreshEnergyHUD();
      // Énergie illimitée (offre payante) : on met en avant Premium, sinon on le confirme.
      const isP = GameState.hasBasique();
      ['#info-energy-premium', '#energy-premium-card'].forEach(sel => { const e = $(sel); if (e) e.hidden = isP; });
      const onLine = $('#energy-premium-on'); if (onLine) onLine.hidden = !isP;
      updateRewardEnergyBtn();
      updateEnergyNotifBtn();
      // Précharge la pub récompensée pour un affichage instantané au clic.
      if (!isP && window.GameAds?.rewardedSupported?.()) {
        window.GameAds.preloadRewarded?.().catch(() => {});
      }
    }
    if (name === 'ballots') {
      const paid = GameState.hasBasique();
      const adGain = 10 * ballotMult();
      const nEl = $('#ballots-scenario-n'); if (nEl) nEl.textContent = 10 * ballotMult();
      const note = $('#ballots-premium-note'); if (note) note.style.display = paid ? 'none' : '';
      // Pub OPTIONNELLE pour gagner des bulletins (dispo qu'en natif via AdMob).
      const btn = $('#info-ballots-reward');
      const ok = !!window.GameAds?.rewardedSupported?.() && adRewardOn('ballots');
      if (btn) {
        btn.hidden = !ok;
        btn.disabled = false;
        const lbl = btn.querySelector('.btn-label'); if (lbl) lbl.innerHTML = L("🎬 Regarder une pub&nbsp;: +{0}&nbsp;🗳️", [adGain]);
      }
      if (ok) window.GameAds.preloadRewarded?.().catch(() => {});
    }
  }

  const INSTAGRAM_URL = BRAND.instagram || '';
  async function claimInstagramBonus() {
    if (!currentUser) { setAuthMode('login'); showScreen('auth'); return; }
    // Ouvre Instagram (le geste reste sur l'honneur : impossible de vérifier le suivi).
    try { window.open(INSTAGRAM_URL, '_blank', 'noopener'); } catch (e) {}
    const btn = $('#info-ballots-ig');
    if (btn) btn.disabled = true;
    try {
      const res = await Auth.instagramBonus();
      if (res && typeof res.ballots === 'number') celebrateBallots(res.ballots);
      if (res && res.granted) {
        currentUser.igRewarded = true;
        if (btn) btn.hidden = true;
        toast(L("🗳️ +10 {{bulletins}}, merci de nous suivre !"), 2800);
      } else {
        currentUser.igRewarded = true;
        if (btn) btn.hidden = true;
        toast(L("Bonus déjà récupéré 😉"), 2500);
      }
    } catch (e) {
      if (btn) btn.disabled = false;
      toast(e.message || L("Erreur, réessaie."), 3000);
    }
  }

  /* ---------- CADEAU : 30 énergies pour l'activation des notifications (une seule fois) ---------- */
  function updateNotifGiftVisibility() {
    const g = $('#lb-gift');
    // pas pour les joueurs à énergie illimitée (Premium) : le cadeau ne leur servirait à rien
    if (g) g.hidden = !(currentUser && !currentUser.notifRewarded && !GameState.hasBasique());
  }
  async function refreshNotifGiftBtn() {
    const btn = $('#notif-gift-btn'); if (!btn) return 'prompt';
    const lbl = btn.querySelector('.btn-label');
    let st = 'prompt';
    try { st = await (window.GameNotifications?.permissionState?.() || 'prompt'); } catch (_) {}
    btn.dataset.state = st;
    btn.disabled = false;
    if (lbl) {
      if (st === 'granted')      lbl.textContent = L("🎁 Récupérer mes 30 énergies");
      else if (st === 'denied')  lbl.textContent = L("⚙️ Activer dans les Réglages");
      else if (st === 'unsupported') lbl.textContent = L("🔔 Activer les notifications");
      else                       lbl.textContent = L("🔔 Activer les notifications");
    }
    return st;
  }
  async function openNotifGift() {
    if (!currentUser) { setAuthMode('login'); showScreen('auth'); return; }
    if (currentUser.notifRewarded) { toast(L("Cadeau déjà récupéré 😉"), 2200); updateNotifGiftVisibility(); return; }
    const m = $('#modal-notif-gift'); if (!m) return;
    const err = $('#notif-gift-error'); if (err) err.hidden = true;
    m.hidden = false;
    refreshNotifGiftBtn();
  }
  function closeNotifGift() { const m = $('#modal-notif-gift'); if (m) m.hidden = true; }
  async function notifGiftAction() {
    const btn = $('#notif-gift-btn'); if (!btn) return;
    const err = $('#notif-gift-error'); if (err) err.hidden = true;
    const st = btn.dataset.state || 'prompt';
    if (st === 'granted') return claimNotifBonus();
    if (st === 'denied') {
      // Même méthode que la pop-up d'activation : ouvre les Réglages de l'app (iOS).
      if (err) { err.textContent = L("Autorise les notifications dans les Réglages, puis reviens ici pour récupérer le cadeau."); err.hidden = false; }
      openAppSettings();
      setTimeout(refreshNotifGiftBtn, 1000);   // re-check quand le joueur revient
      return;
    }
    // prompt / unsupported → on tente la demande native
    btn.disabled = true;
    let granted = false;
    try { granted = await (window.GameNotifications?.requestPermission?.() ?? false); } catch (_) {}
    const nowSt = await refreshNotifGiftBtn();
    if (granted) return claimNotifBonus();
    if (err) {
      if (nowSt === 'denied') { err.textContent = L("Notifications refusées. Tu peux les activer dans les Réglages pour recevoir le cadeau."); err.hidden = false; }
      else if (nowSt === 'unsupported') { err.textContent = L("Ouvre le jeu depuis l'application pour activer les notifications."); err.hidden = false; }
    }
  }
  async function claimNotifBonus() {
    const btn = $('#notif-gift-btn'); const err = $('#notif-gift-error');
    if (btn) btn.disabled = true;
    try {
      const r = await Auth.notifBonus();
      const gift = (r && r.granted) ? (Number(r.energy) || 30) : 0;
      if (gift) { GameState.addEnergy(gift, true); refreshEnergyHUD(); }   // peut dépasser le maximum
      if (currentUser) currentUser.notifRewarded = true;
      closeNotifGift();
      updateNotifGiftVisibility();
      toast(r && r.already ? L("Cadeau déjà récupéré 😉") : L("🎁 +{0} ⚡ énergie ! Merci 🔔", [gift]), 3000);
      // Les notifs sont actives → on (re)programme les rappels d'énergie.
      try { window.GameNotifications?.scheduleEnergyAlerts?.(GameState.get(), GameState.hasBasique()); } catch (_) {}
    } catch (e) {
      if (btn) btn.disabled = false;
      if (err) { err.textContent = e.message || L("Réessaie dans un instant."); err.hidden = false; }
    }
  }

  const TIKTOK_URL = BRAND.tiktok || '';
  async function claimTiktokBonus() {
    if (!currentUser) { setAuthMode('login'); showScreen('auth'); return; }
    try { window.open(TIKTOK_URL, '_blank', 'noopener'); } catch (e) {}   // sur l'honneur (pas de vérif d'abonnement)
    const btn = $('#info-ballots-tt');
    if (btn) btn.disabled = true;
    try {
      const res = await Auth.tiktokBonus();
      if (res && typeof res.ballots === 'number') celebrateBallots(res.ballots);
      currentUser.ttRewarded = true;
      if (btn) btn.hidden = true;
      toast(res && res.granted ? L("🗳️ +10 {{bulletins}}, merci de nous suivre !") : L("Bonus déjà récupéré 😉"), 2800);
    } catch (e) {
      if (btn) btn.disabled = false;
      toast(e.message || L("Erreur, réessaie."), 3000);
    }
  }

  /* ===== Propositions de candidats (100 car., 5 max/joueur) ===== */
  function updateSuggestRemaining(n) {
    const left = $('#suggest-left'), send = $('#suggest-send'), input = $('#suggest-input');
    const full = n <= 0;
    if (left) left.textContent = full
      ? L("Limite atteinte (5 max)")
      : L("{0} proposition{1} restante{1}", [n, n > 1 ? 's' : '']);
    if (send) send.disabled = full;
    if (input) { input.disabled = full; input.placeholder = full ? L("Merci pour tes idées !") : L("Ton idée, ta suggestion ou le bug rencontré (500 caractères max)…"); }
  }
  /* ---------- PARRAINAGE (lien d'invitation → bulletins) ---------- */
  let referralLink = null;
  function openReferral() {
    if (!currentUser) { setAuthMode('login'); showScreen('auth'); return; }
    const err = $('#ref-error'); if (err) err.hidden = true;
    const linkEl = $('#ref-link'); if (linkEl) linkEl.value = L("Chargement…");
    $('#modal-referral').hidden = false;
    Auth.referral().then(r => {
      if (!r) return;
      referralLink = r.link || null;
      if (linkEl) linkEl.value = r.link || '';
      const set = (id, v) => { const el = $(id); if (el) el.textContent = v; };
      set('#ref-count',   r.count  || 0);
      set('#ref-earned',  r.earned || 0);
      set('#ref-bonus',   r.bonus  || 100);
      set('#ref-welcome', r.welcome || 50);
    }).catch(e => { if (err) { err.textContent = e.message || L("Erreur de chargement."); err.hidden = false; } if (linkEl) linkEl.value = ''; });
  }
  function closeReferral() { const m = $('#modal-referral'); if (m) m.hidden = true; }
  async function shareReferral() {
    if (!referralLink) return;
    // Le lien est INCLUS dans le texte : certains partages « Copier » ne gardent
    // que le texte (pas le champ url) → le lien serait perdu sans ça.
    const text = L("Rejoins-moi sur {{marque}} 🎉 On lance nos {{campagnes}} — inscris-toi avec mon lien et on gagne {{des:bulletins}} tous les deux 🗳️\n{0}", [referralLink]);
    if (navigator.share) {
      try { await navigator.share({ title: '{{marque}}', text, url: referralLink }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    const ok = await copyToClipboard(referralLink);
    toast(ok ? L("📋 Lien copié, partage-le à tes amis !") : referralLink, 3000);
  }
  // Copie DIRECTE du lien (bouton dédié) — fiable, pas de feuille de partage.
  async function copyReferral() {
    if (!referralLink) { toast(L("Lien en cours de chargement…"), 2000); return; }
    const input = $('#ref-link');
    try { if (input) { input.focus(); input.select(); input.setSelectionRange(0, 99999); } } catch (_) {}
    const ok = await copyToClipboard(referralLink);
    toast(ok ? L("📋 Lien copié !") : referralLink, 3000);
  }

  /* Compteur « idées de joueurs implémentées » : dernière valeur gardée sur l'appareil (affichage
     immédiat), rafraîchie au lancement et à l'ouverture de la fenêtre des idées. */
  const IDEAS_KEY = 'GAME_IDEAS_COUNT';
  function ideasCountCached() { try { return Number(localStorage.getItem(IDEAS_KEY)) || 0; } catch (_) { return 0; } }
  let ideasLoading = null;
  function loadIdeasCount() {
    if (!ideasLoading) ideasLoading = Auth.ideasCount().then(r => {
      const n = r && typeof r.closed === 'number' ? r.closed : ideasCountCached();
      try { localStorage.setItem(IDEAS_KEY, String(n)); } catch (_) {}
      return n;
    }).catch(() => ideasCountCached()).finally(() => { setTimeout(() => { ideasLoading = null; }, 1000); });
    return ideasLoading;
  }
  // Le bandeau vert s'affiche TOUJOURS tout de suite : sans chiffre tant qu'on ne le connaît pas,
  // puis avec le nombre dès qu'il arrive (jamais de zone vide).
  function renderIdeasCount(n) {
    const impl = $('#suggest-implemented'); if (!impl) return;
    impl.innerHTML = n > 0
      ? L("💡 Depuis le début, <strong>{0} idée{1}</strong> de joueurs {2} été implémentée{3} sur le jeu, grâce à vous&nbsp;!", [fmtNum(n), n > 1 ? 's' : '', n > 1 ? 'ont' : 'a', n > 1 ? 's' : ''])
      : L("💡 Depuis le début, des <strong>idées de joueurs</strong> sont implémentées sur le jeu, grâce à vous&nbsp;!");
    impl.hidden = false;
  }
  function openSuggest() {
    if (!currentUser) { setAuthMode('login'); showScreen('auth'); return; }
    const input = $('#suggest-input'), count = $('#suggest-count');
    if (input) input.value = '';
    if (count) count.textContent = '0/500';
    const remaining = (typeof currentUser.suggestionsLeft === 'number') ? currentUser.suggestionsLeft : 5;
    updateSuggestRemaining(remaining);
    if (input && !input._wired) {
      input._wired = true;
      input.addEventListener('input', () => { if (count) count.textContent = input.value.length + '/500'; });
    }
    // Compteur d'idées implémentées (suggestions closes) → valorise la contribution.
    // Affiche tout de suite le dernier nombre connu (préchargé au lancement), puis le met à jour.
    renderIdeasCount(ideasCountCached());
    loadIdeasCount().then(n => { if (n > 0) renderIdeasCount(n); });
    $('#modal-suggest').hidden = false;
  }
  async function sendSuggestion() {
    if (!currentUser) return;
    const input = $('#suggest-input'), send = $('#suggest-send'), count = $('#suggest-count');
    const text = (input && input.value || '').trim();
    if (!text) { toast(L("Écris ta proposition d'abord."), 2500); return; }
    if (send) send.disabled = true;
    try {
      const res = await Auth.sendSuggestion(text);
      if (res && res.ok) {
        currentUser.suggestionsLeft = res.remaining;
        if (input) input.value = '';
        if (count) count.textContent = '0/500';
        toast(L("📮 Merci ! Ton idée est bien envoyée."), 2800);
        updateSuggestRemaining(res.remaining);
      } else if (res && res.full) {
        currentUser.suggestionsLeft = 0;
        updateSuggestRemaining(0);
        toast(L("Tu as atteint la limite de 5 propositions."), 3000);
      } else if (send) { send.disabled = false; }
    } catch (e) {
      if (send) send.disabled = false;
      toast(e.message || L("Erreur, réessaie."), 3000);
    }
  }

  // Boutons « regarder une pub » activables depuis stats.html (défaut : activés).
  function adRewardOn(kind) { return !(currentUser && currentUser.adRewards && currentUser.adRewards[kind] === false); }
  async function watchAdForBallots() {
    if (!window.GameAds?.showRewarded || !adRewardOn('ballots')) return;
    const btn = $('#info-ballots-reward');
    if (btn) { btn.disabled = true; const l = btn.querySelector('.btn-label'); if (l) l.textContent = L("Chargement de la pub…"); }
    let earned = false;
    try { earned = await window.GameAds.showRewarded(); } catch (e) { earned = false; }
    if (earned) {
      try {
        const res = await Auth.rewardBallots();
        if (res && typeof res.ballots === 'number') celebrateBallots(res.ballots);
        const gain = (res && typeof res.gain === 'number') ? res.gain : (10 * ballotMult());
        toast('🗳️ +' + gain + ' {{bulletins}} !', 2500);
        window.GameAds.preloadRewarded?.().catch(() => {});   // précharge la suivante
      } catch (e) { toast(e.message || L("Erreur, réessaie."), 3000); }
    } else {
      window.GameHaptics?.error(); toast(L("Pub indisponible pour le moment. Réessaie."), 3000);
    }
    if (btn) { btn.disabled = false; const l = btn.querySelector('.btn-label'); if (l) l.innerHTML = L("🎬 Regarder une pub&nbsp;: +") + (10 * ballotMult()) + '&nbsp;🗳️'; }
  }
  function closeInfo() {
    ['pop', 'energy', 'axis', 'points', 'ballots', 'map', 'weekly-reward'].forEach(n => {
      const m = $(`#modal-info-${n}`);
      if (m) m.hidden = true;
    });
  }

  // Énergie gagnée en regardant une pub récompensée (indépendant du coût d'un scénario).
  const REWARD_ENERGY = 5;
  // Affiche/masque le bouton « pub récompensée +énergie » selon l'état.
  // Bouton « Me prévenir quand c'est plein » : visible tant que les notifications
  // ne sont pas autorisées (inutile en énergie illimitée).
  async function updateEnergyNotifBtn() {
    const btn = $('#info-energy-notif'); if (!btn) return;
    btn.hidden = true;
    if (GameState.hasBasique() || !window.GameNotifications?.permissionState) return;
    let st = 'unsupported';
    try { st = await GameNotifications.permissionState(); } catch (_) {}
    btn.hidden = !(st === 'prompt' || st === 'denied');
    btn.dataset.state = st;
  }
  async function energyNotifAction() {
    const btn = $('#info-energy-notif'); if (!btn || !window.GameNotifications) return;
    let st = 'prompt';
    try { st = await GameNotifications.permissionState(); } catch (_) {}
    if (st === 'prompt') {
      // Jamais demandé → la pop-up système (sur iOS, l'entrée n'existe dans les
      // Réglages qu'après cette première demande).
      let ok = false;
      try { ok = await GameNotifications.requestPermission(); } catch (_) {}
      if (ok) {
        GameNotifications.scheduleEnergyAlerts?.(GameState.get(), GameState.hasBasique())?.catch?.(() => {});
        toast(L("🔔 On te prévient dès que ton énergie est pleine !"), 2800);
        updateEnergyNotifBtn();
        return;
      }
      try { st = await GameNotifications.permissionState(); } catch (_) {}
      if (st !== 'denied') return;   // simple refus sans blocage : on n'insiste pas
    }
    // Bloquées → Réglages de l'app pour les réactiver.
    toast(L("Active les notifications dans les Réglages, puis reviens 😉"), 3200);
    let opened = false;
    try { opened = await GameNotifications.openSettings?.(); } catch (_) {}
    if (!opened) openAppSettings();
  }
  // Retour des Réglages → on recalcule le bouton (et on programme l'alerte si autorisé).
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) return;
    const m = $('#modal-info-energy'); if (!m || m.hidden) return;
    await updateEnergyNotifBtn();
    const btn = $('#info-energy-notif');
    if (btn && btn.hidden && !GameState.hasBasique()) {
      GameNotifications?.scheduleEnergyAlerts?.(GameState.get(), false)?.catch?.(() => {});
    }
  });

  function rewardEnergyLabel() {
    return L("🎬 Regarder une pub&nbsp;: +{0}&nbsp;⚡", [REWARD_ENERGY]);
  }
  function updateRewardEnergyBtn() {
    const btn = $('#info-energy-reward');
    if (!btn) return;
    const canReward = !GameState.hasBasique()
      && adRewardOn('energy')
      && !!window.GameAds?.rewardedSupported?.()
      && GameState.getEnergy() < GameState.getEnergyMax();
    btn.hidden = !canReward;
    btn.disabled = false;
    const lbl = btn.querySelector('.btn-label');
    if (lbl) lbl.innerHTML = rewardEnergyLabel();
  }

  async function watchAdForEnergy() {
    const btn = $('#info-energy-reward');
    if (!window.GameAds?.showRewarded || !adRewardOn('energy')) return;
    const lbl = btn && btn.querySelector('.btn-label');
    if (btn) btn.disabled = true;
    if (lbl) lbl.textContent = L("Chargement de la pub…");
    let earned = false;
    try { earned = await window.GameAds.showRewarded(); } catch (e) { earned = false; }
    if (earned) {
      GameState.addEnergy(REWARD_ENERGY);
      refreshEnergyHUD();
      window.GameNotifications?.scheduleEnergyAlerts?.(GameState.get(), GameState.hasBasique());
      toast(L("⚡ +{0} énergie !", [REWARD_ENERGY]), 2500);
      window.GameAds.preloadRewarded?.().catch(() => {});   // précharge la suivante
    } else {
      window.GameHaptics?.error(); toast(L("Pub indisponible pour le moment. Réessaie plus tard."), 3000);
    }
    updateRewardEnergyBtn();   // restaure le libellé, ou masque si énergie pleine
  }
  /* ---------- POP-UP : ACTIVER LES NOTIFICATIONS ---------- */
  function openNotifOptin(lead) {
    const s = $('#notif-optin-settings'); if (s) s.hidden = true;   // état par défaut (avant tentative)
    const d = document.querySelector('#modal-notif-optin .modal-mini-desc');
    if (d) { if (!d.dataset.def) d.dataset.def = d.textContent; d.textContent = lead || d.dataset.def; }
    const m = $('#modal-notif-optin'); if (m) m.hidden = false;
  }
  function closeNotifOptin() { const m = $('#modal-notif-optin'); if (m) m.hidden = true; }
  async function enableNotifsFromOptin() {
    if (!window.GameNotifications) { toast(L("Notifications indisponibles sur cet appareil."), 3000); return; }
    // Action explicite du joueur → on demande toujours (sauf refus OS définitif).
    const granted = await GameNotifications.requestPermission();
    if (granted) {
      toast(L("🔔 Notifications activées !"), 2500);
      // (re)programme les rappels d'énergie + le rappel de débat si un RDV est prévu.
      GameNotifications.scheduleEnergyAlerts?.(GameState.get(), GameState.hasBasique()).catch?.(() => {});
      closeNotifOptin();
    } else {
      // Bloqué au niveau du système → on révèle les étapes + le bouton réglages.
      const s = $('#notif-optin-settings'); if (s) s.hidden = false;
    }
  }
  function openAppSettings() {
    // iOS : le schéma `app-settings:` ouvre la page Réglages de l'app depuis la WKWebView.
    // Android / web : non supporté sans plugin natif → les étapes affichées guident le joueur.
    try { window.location.href = 'app-settings:'; } catch (_) {}
  }

  function openCandidateInfo() {
    const c = GameState.get().candidate;
    if (!c) return;
    $('#candidate-info-name').textContent = c.name;
    $('#candidate-info-style').textContent = c.style;
    $('#candidate-info-party').textContent = c.party;
    $('#candidate-info-desc').textContent = c.description;
    const portrait = $('#candidate-info-portrait');
    portrait.style.setProperty('--c-color', c.color || '#9bbcf2');
    if (c.img || c.photo || c.id === 'custom') {
      portrait.classList.add('has-candidate-img');
      portrait.innerHTML = avatarMarkup(c);
    } else {
      portrait.classList.remove('has-candidate-img');
      portrait.innerHTML = `<div class="char-face">${c.face}</div>`;
    }

    // Bouton « Modifier mon profil » : candidats perso uniquement
    const editBtn = $('#candidate-edit-btn');
    if (editBtn) editBtn.hidden = c.id !== 'custom';

    // Bouton « Effacer ma campagne » : candidats CLASSIQUES uniquement
    // (les perso ont l'édition + le reset des réglages ; le reset reste aussi dans les réglages).
    const resetBtn = $('#candidate-reset-btn');
    if (resetBtn) resetBtn.hidden = (c.id === 'custom');

    // Bouton « Passer Premium » (violet) si non-premium
    const premBtn = $('#candidate-premium-btn');
    if (premBtn) {
      premBtn.hidden = GameState.hasPremiumPlus();   // masqué seulement au max (Premium+)
      const lbl = premBtn.querySelector('.btn-label');
      if (lbl) lbl.textContent = GameState.getTierLevel() >= 2 ? L("✨ Passer Premium+") : L("✨ Passer Premium");
    }

    // Points + classement pour TOUS les candidats (masqué le temps du fetch).
    // Perso → rang dans le classement public. Classique → rang parmi TOUS les
    // joueurs (électeurs), même s'il n'apparaît pas dans la liste publique.
    const rankEl = $('#candidate-rank');
    if (rankEl) rankEl.hidden = true;
    if (Auth.getToken()) {
      // Affichage IMMÉDIAT du dernier rang connu (même candidat), puis mise à jour.
      const cached = cachedRank();
      if (cached) showRank(cached);
      loadMyRank(true).then(r => { if (r) showRank(r); });
    }

    $('#modal-candidate').hidden = false;
  }
  function closeCandidateInfo() { $('#modal-candidate').hidden = true; }

  // Rang du joueur : mis en cache (mémoire + appareil, par candidat) pour un affichage
  // instantané dans la fiche profil ; préchargé à l'ouverture de la campagne.
  const RANK_CACHE_KEY = 'GAME_MY_RANK';
  const rankCandKey = () => { const c = GameState.get().candidate; return c ? (c.id + ':' + (c.name || '')) : ''; };
  let rankMem = null, rankAt = 0, rankPromise = null;
  function cachedRank() {
    if (rankMem && rankMem.k === rankCandKey()) return rankMem.r;
    try { const v = JSON.parse(localStorage.getItem(RANK_CACHE_KEY) || 'null'); if (v && v.k === rankCandKey()) { rankMem = v; return v.r; } } catch (_) {}
    return null;
  }
  function loadMyRank(force) {
    if (!Auth.getToken()) return Promise.resolve(null);
    if (!force && Date.now() - rankAt < 60000) return Promise.resolve(cachedRank());
    if (rankPromise) return rankPromise;
    const k = rankCandKey();
    rankPromise = Auth.myRank().then(r => {
      rankAt = Date.now();
      if (r && r.ranked) { rankMem = { k, r }; try { localStorage.setItem(RANK_CACHE_KEY, JSON.stringify(rankMem)); } catch (_) {} return r; }
      return null;
    }).catch(() => null).finally(() => { rankPromise = null; });
    return rankPromise;
  }
  function showRank(r) {
    const rankEl = $('#candidate-rank');
    if (!rankEl || !r || !r.ranked) return;
    $('#candidate-rank-points').textContent = fmtNum(r.points * ELECTOR_SCALE);
    $('#candidate-rank-pos').textContent = '#' + r.rank + (r.total ? ' / ' + r.total : '');
    const lbl = $('#candidate-rank-lbl');
    if (lbl) lbl.textContent = (r.pool === 'all') ? L("parmi tous les joueurs") : L("au classement");
    rankEl.hidden = false;
  }

  /* ---------- SÉLECTEUR DE CANDIDATS (2 slots, Premium+) ---------- */
  function slotSquare(cand, opts) {
    const b = document.createElement('button');
    b.className = 'slot-sq' + (opts.active ? ' active' : '');
    b.dataset.action = opts.action;
    if (opts.index != null) b.dataset.index = opts.index;
    const ava = document.createElement('div'); ava.className = 'slot-ava';
    applyCandidateAvatar(ava, cand ? { id: cand.id, name: cand.name, img: cand.img, photo: cand.photo, color: cand.color, face: cand.face } : null, (cand && cand.face) || '🎩');
    b.appendChild(ava);
    const nm = document.createElement('div'); nm.className = 'slot-name'; nm.textContent = cand ? (cand.name || '{{Candidat}}') : 'Vide';
    b.appendChild(nm);
    const tag = document.createElement('div'); tag.className = 'slot-tag';
    tag.textContent = opts.active ? L("● Actif") : (opts.label || '');
    b.appendChild(tag);
    return b;
  }
  function slotPlus(opts) {
    const b = document.createElement('button');
    b.className = 'slot-sq slot-plus' + (opts.locked ? ' locked' : '');
    b.dataset.action = opts.action;
    b.innerHTML = (opts.locked ? '<span class="slot-badge">★ PREMIUM+</span>' : '')
      + `<div class="slot-ava slot-ava-plus">${opts.locked ? '🔒' : '＋'}</div>`
      + `<div class="slot-name">${opts.locked ? '2ᵉ {{candidat}}' : L("Nouveau {{candidat}}")}</div>`
      + `<div class="slot-tag">${opts.locked ? L("Débloquer") : '2ᵉ {{candidat}}'}</div>`;
    return b;
  }
  function renderSlots(info) {
    const grid = $('#slots-grid'); if (!grid) return;
    info = info || {};
    const active = info.active || (GameState.get().candidate ? { id: GameState.get().candidate.id, name: GameState.get().candidate.name, img: GameState.get().candidate.img, photo: GameState.get().candidate.photo, color: GameState.get().candidate.color, face: GameState.get().candidate.face } : null);
    const other = (info.others && info.others[0]) || null;
    grid.innerHTML = '';
    grid.appendChild(slotSquare(active, { active: true, action: 'slot-info' }));
    if (other) grid.appendChild(slotSquare(other, { action: 'slot-switch', index: 0, label: L("↔ Jouer") }));
    else if (info.canCreate) grid.appendChild(slotPlus({ action: 'slot-create' }));
    else grid.appendChild(slotPlus({ action: 'slot-locked', locked: true }));
  }
  function openSlots() {
    if (!currentUser) { setAuthMode('login'); showScreen('auth'); return; }
    renderSlots(currentUser.slots);
    // Bouton d'upsell : masqué si déjà Premium+. Libellé : « Passer Premium » si le
    // joueur est déjà Premium, sinon « Passer Premium+ ».
    const sp = $('#slots-premium-btn');
    if (sp) {
      sp.hidden = GameState.hasPremiumPlus();   // déjà au max → pas d'upsell
      const l = sp.querySelector('.btn-label');
      // Déjà Premium → propose Premium+ ; rien → propose Premium.
      if (l) l.textContent = GameState.isPremium() ? L("✨ Passer Premium+") : L("✨ Passer Premium");
    }
    $('#modal-slots').hidden = false;
    // Rafraîchit depuis le serveur (état des 2 slots).
    Auth.slotsInfo().then(s => { if (s) { currentUser.slots = s; renderSlots(s); } }).catch(() => {});
  }
  function closeSlots() { $('#modal-slots').hidden = true; }
  async function switchSlot(index) {
    toast(L("Changement {{de:candidat}}…"), 1500);
    try { await Auth.slotSwitch(index); location.reload(); }
    catch (e) { toast(e.message || L("Impossible de changer."), 3000); }
  }
  async function createSlot() {
    toast(L("Création du 2ᵉ {{candidat}}…"), 1500);
    try { await Auth.slotCreate(); location.reload(); }
    catch (e) { toast(e.message || L("Création impossible."), 3000); }
  }

  function pollNarrative(pop) {
    if (pop < 12) return L("Vous êtes hors radar. Personne ne vous cite.");
    if (pop < 24) return L("Vous restez un outsider discret.");
    if (pop < 36) return L("Vous commencez à percer, sans convaincre.");
    if (pop < 48) return L("Vous installez une présence crédible.");
    if (pop < 60) return L("Vous talonnez les favoris, la presse vous suit.");
    if (pop < 72) return L("Vous passez devant dans plusieurs baromètres.");
    if (pop < 84) return L("Vous menez {{les:sondages}}... la dynamique est nette.");
    if (pop < 96) return L("Vous écrasez {{les:sondages}}, vos rivaux décrochent.");
    return L("Vous survolez la course, la victoire paraît inévitable.");
  }

  /* ---------- BRIEFING ---------- */
  let activeNodeIndex = -1;
  let retryBaseline = null;   // état d'avant le scénario, pour « Recommencer » (5 ⚡)
  const FREE_ENERGY_SCENARIOS = 2;   // les 2 premiers scénarios ne coûtent pas d'énergie (éclair comme complète)

  // Noms d'élus locaux pour les scénarios de négociation (sc-signature), variés
  // et déterministes (chaque case garde son nom). "Lemercier" n'apparaît qu'une fois.
  const LOCAL_ELECT_NAMES = (TC.localNames && TC.localNames.length) ? TC.localNames : ['Martin'];

  /** Returns the scenario for this timeline node with NPC override applied. */
  function scenarioForNode(node) {
    const base = scenarios.find(s => s.id === node.scenarioId);
    if (!base) return null;
    // shallow clone + opponent override (so AI prompt + UI both see the right NPC)
    const sc = { ...base, npc: { ...base.npc } };
    let opponentId = nodeOpponent(node);
    const isSecondTour = opponentId === 'finale' || opponentId === 'second-tour';   // case finale (J-0)
    if (isSecondTour) {
      opponentId = finaleOpponentId();
      sc.title = (TC.finale && TC.finale.title) || node.label || sc.title;
      sc.setting = ((TC.finale && TC.finale.setting) || sc.setting) + L(" · face à {0}", [opponents[opponentId]?.name || W('{{le:rival}}')]);
    }
    if (opponentId && opponents[opponentId]) {
      sc.npc = { ...opponents[opponentId] };
      if (!isSecondTour) {
        sc.title = W(L("{{Debat}} avec ")) + sc.npc.name;
        sc.setting = L("{0} · face à {1}", [base.setting || '', sc.npc.name]);
      }
    }
    if (opponentId) {
      const oppCandidate = candidates.find(c => normalizeId(c.id) === normalizeId(opponentId));
      if (oppCandidate) {
        sc.npc = {
          ...sc.npc,
          name: oppCandidate.name,
          face: oppCandidate.face,
          candidateId: oppCandidate.id,
          img: oppCandidate.img,
          color: oppCandidate.color,
          aiBrief: oppCandidate.aiBrief,   // permet à l'IA de jouer l'adversaire EN PERSONNAGE
          fixette: oppCandidate.fixette,   // son idée fixe, ramenée dans tout le débat (parodie)
        };
        if (!isSecondTour) {
          sc.title = W(L("{{Debat}} avec ")) + sc.npc.name;
          sc.setting = L("{0} · face à {1}", [base.setting || '', sc.npc.name]);
        }
      }
    }
    // Négociation : interlocuteur varié selon la case (content.localNames, précédé de
    // content.localNamesTitle, ex. « Maison Lemercier »). Déterministe et unique.
    if (scenarioFormatOf(node) === 'negotiation') {
      const sigNodes = timeline.filter(n => scenarioFormatOf(n) === 'negotiation');
      const rank = Math.max(0, sigNodes.indexOf(node));
      const surname = LOCAL_ELECT_NAMES[rank % LOCAL_ELECT_NAMES.length];
      const title = TC.localNamesTitle || '';
      sc.npc = { ...sc.npc, name: (title ? title + ' ' : '') + surname };
    }
    // Personnages RÉCURRENTS (hors débats) : même visage d'un scénario à l'autre, avec
    // le souvenir de vos rencontres passées (pour les clins d'œil de l'IA).
    if (!opponentId) {
      const castId = castIdForNode(node, sc.type);
      const c = castId && cast[castId];
      if (c) {
        const mem = GameState.getCastMemory ? GameState.getCastMemory(castId) : { encounters: 0, memories: [] };
        // Négociation : l'élu propre à la case (ex. « Maire Dufresne ») est celui que le personnage représente.
        const represents = scenarioFormatOf(node) === 'negotiation' ? (sc.npc.name || '') : '';
        sc.npc = { ...sc.npc, name: c.name, role: c.role, face: c.face, img: c.img, color: c.color, castId, persona: c.persona, encounters: mem.encounters, memories: mem.memories, represents };
        // Sommet avec un chef d'État (campagne) : sujet DRÔLE lié au pays, imposé (stable pour la case)
        if (Array.isArray(c.funTopics) && c.funTopics.length) sc.forcedTopic = c.funTopics[(node.day || 0) % c.funTopics.length];
      }
    }
    return sc;
  }
  // Choix déterministe du personnage récurrent pour une case : on alterne entre les
  // personnages du même type (ex. les 3 journalistes) selon le rang de la case.
  function castIdForNode(node, type) {
    if (node && node.cast && cast[node.cast]) return node.cast;   // personnage imposé par la case (frises v5 / complète v4)
    const ids = Object.keys(cast).filter(k => Array.isArray(cast[k].types) && cast[k].types.includes(type));
    if (!ids.length) return null;
    const same = timeline.filter(n => n.scenarioId === node.scenarioId);
    const rank = Math.max(0, same.indexOf(node));
    return ids[rank % ids.length];
  }

  // Briefings des mini-jeux : contexte adapté au type de case (le bouton « start »
  // reste le même → startScenario route ensuite vers le bon mini-jeu).
  // Briefing des cases mini-jeu (theme/content.js → minigames) : kicker, icon, title, setting, description, playerRole…
  const MINIGAME_BRIEF = {};
  Object.keys(MG).forEach(k => { MINIGAME_BRIEF[k] = Object.assign({ icon: MG[k].emoji }, MG[k]); });
  // Construit / met à jour le tutoriel animé affiché dans le briefing d'un mini-jeu.
  function renderBriefTutorial(mb) {
    const body = document.querySelector('.briefing-body');
    if (!body) return;
    let t = document.getElementById('brief-minigame');
    if (!t) {
      t = document.createElement('div');
      t.id = 'brief-minigame';
      t.className = 'mg-tuto';
      body.appendChild(t);
    }
    if (mb.tutoKind && window.MiniTutos && MiniTutos.has(mb.tutoKind)) {   // tutos animés (js/minigame-tutos.js)
      t.innerHTML = MiniTutos.html(mb.tutoKind); t.hidden = false; return;
    }
    if (!mb.tuto || !mb.tuto.length) { t.hidden = true; t.innerHTML = ''; return; }
    if (mb.tutoKind === 'oeufs') {   // L'esquive : projectile qui arrive, geste, le candidat s'écarte
      t.innerHTML = mb.tuto.map(step =>
        L("<div class=\"mg-tuto-item\"><div class=\"mgo-tuto {0}\"><div class=\"mgo-tuto-cand\"><i class=\"h\"></i><i class=\"b\"></i></div><div class=\"mgo-tuto-proj\">{1}</div><div class=\"mgo-tuto-hand {2}\">👆</div></div><div class=\"mg-tuto-label\">{3}</div></div>", [step.from, step.proj, step.dir, step.label])).join('');
      t.hidden = false;
      return;
    }
    t.innerHTML = (mb.tuto || []).map(step => {
      const inner = step.gesture === 'rip'
        ? '<div class="mg-tuto-half l"></div><div class="mg-tuto-half r"></div>'   // se déchire en 2
        : '<div class="mg-tuto-whole"></div>';                                     // reste ENTIER, glisse
      return (
        L("<div class=\"mg-tuto-item\"><div class=\"mg-tuto-card {0} {1}\">{2}<div class=\"mg-tuto-hand\">👆</div></div><div class=\"mg-tuto-label\">{3}</div></div>", [step.cls, step.gesture, inner, step.label])
      );
    }).join('');
    t.hidden = false;
  }
  function fillBriefMinigame(mb, dayLabel) {
    const stakes = document.querySelector('.brief-stakes');
    const meta   = document.querySelector('.brief-meta');
    $('#brief-kicker').textContent = mb.kicker;
    $('#brief-day').textContent = dayLabel;
    $('#brief-icon').textContent = mb.icon;
    $('#brief-title').textContent = mb.title;
    $('#brief-setting').textContent = mb.setting || '';
    $('#brief-desc').textContent = mb.description;
    $('#brief-role').textContent = mb.playerRole || '—';
    if (stakes) stakes.hidden = true;      // pas de « gain max / perte max » sur les mini-jeux
    if (meta)   meta.hidden = true;
    const heroMg = $('#brief-npc-hero'); if (heroMg) heroMg.hidden = true;   // pas de personnage en face
    renderBriefTutorial(mb);               // tutoriel animé des gestes
    const moon = $('#brief-moon'); if (moon) moon.hidden = !mb.ai;   // « Propulsé par Moon AI » : seulement si l'IA joue
  }
  // Le face-à-face de cette case est-il remplacé par le duel du thème (GAME_DUEL) ?
  function usesThemeDuel(idx, sc) {
    return miniGameKindFor(idx) === 'debat' && scenarioFormatOf(timeline[idx]) === 'debate' && !!(sc && sc.npc && sc.npc.candidateId)
      && !!window.GAME_DUEL && typeof window.GAME_DUEL.play === 'function';
  }
  function fillBriefScenario(sc, dayLabel) {
    const stakes = document.querySelector('.brief-stakes');
    const meta   = document.querySelector('.brief-meta');
    const roleRow = document.querySelector('.brief-role');
    const tuto   = document.getElementById('brief-minigame');
    if (stakes) stakes.hidden = false;
    if (meta)   meta.hidden = false;
    if (roleRow) roleRow.hidden = false;
    if (tuto) tuto.hidden = true;
    const moon = $('#brief-moon'); if (moon) moon.hidden = false;   // dialogue écrit par l'IA
    $('#brief-kicker').textContent = sc.type;
    $('#brief-day').textContent = dayLabel;
    $('#brief-icon').textContent = sc.icon;
    $('#brief-title').textContent = sc.title;
    $('#brief-setting').textContent = sc.setting || '';
    $('#brief-desc').textContent = sc.description;
    if (sc.forcedTopic) {   // sommet : le sujet (drôle) est imposé par le chef d'État
      const tp = document.createElement('span'); tp.className = 'brief-topic';
      tp.textContent = L("🎯 Au menu du sommet : « {0} »", [sc.forcedTopic]);
      $('#brief-desc').appendChild(tp);
    }
    $('#brief-role').textContent = sc.playerRole || '…';
    $('#brief-up').textContent = sc.stakeUp;
    $('#brief-down').textContent = sc.stakeDown;
    // Duel du thème : son propre nombre de manches (GAME_DUEL.rounds), pas les tours du dialogue.
    const duelRounds = usesThemeDuel(activeNodeIndex, sc) && Number(window.GAME_DUEL.rounds) > 0 ? Number(window.GAME_DUEL.rounds) : 0;
    const turnsEl = $('#brief-turns'); if (turnsEl) turnsEl.textContent = duelRounds || scenarioTurns();
    if (moon && duelRounds) moon.hidden = true;   // pas de dialogue IA dans le duel
    // Textes du briefing propres au duel (GAME_DUEL.brief(sc) → { description, playerRole })
    let duelBrief = null;
    try { duelBrief = usesThemeDuel(activeNodeIndex, sc) && typeof window.GAME_DUEL.brief === 'function' ? window.GAME_DUEL.brief(sc) : null; } catch (_) {}
    if (duelBrief && duelBrief.description) $('#brief-desc').textContent = duelBrief.description;
    if (duelBrief && duelBrief.playerRole) $('#brief-role').textContent = duelBrief.playerRole;
    $('#brief-npc').textContent = sc.npc.name + ' · ' + sc.npc.role;
    $('#brief-audience').textContent = sc.audience || '…';
    renderBriefNpcHero(sc);
  }
  function openBriefing(nodeIdx) {
    activeNodeIndex = nodeIdx;
    const node = timeline[nodeIdx];
    const sc = scenarioForNode(node);
    if (!sc) return;
    const mg = miniGameKindFor(nodeIdx);
    if (mg === 'appel') {
      const opp = callOpponent(node);
      const who = opp ? opp.name : L("Un rival");
      const A = MG.appel || {};
      fillBriefMinigame({ ai: true, icon: A.emoji || '📞', kicker: A.kicker ? W(A.kicker) : L("APPEL VIDÉO"),
        title: L("Coup de fil de {0}", [who.split(' ').slice(-1)[0]]),
        setting: A.setting ? W(A.setting) : L("Appel en direct · 2 minutes · micro activé"),
        description: A.description ? W(A.description).replace(/\{name\}/g, who) : L("{0} t'appelle pour te déstabiliser. Décroche et tiens-lui tête, à la voix : réponds sur le fond, contre-attaque, ne te laisse pas marcher dessus. Plus tu le mets en difficulté, plus tu gagnes {{de:electeurs}}.", [who]),
        playerRole: A.playerRole ? W(A.playerRole) : L("Toi, au téléphone") }, W('{{jour}}') + node.day);
      if (opp) renderBriefNpcHero({ npc: { candidateId: opp.id, name: opp.name } });
      showScreen('briefing');
      return;
    }
    const mb = (mg !== 'debat') ? MINIGAME_BRIEF[mg] : null;
    if (mb) {
      fillBriefMinigame(mb, W('{{jour}}') + node.day);
      if (mg === 'budget') prefetchBudget().catch(() => {});   // l'IA prépare les épisodes pendant la lecture
      showScreen('briefing');
      return;
    }
    fillBriefScenario(sc, W('{{jour}}') + node.day);
    showScreen('briefing');
  }

  // Intro d'un scénario de dialogue : le personnage / candidat d'en face, centré en
  // haut (portrait, nom, rôle, courte description).
  const BRIEF_NPC_BIO = TC.briefBio || {};
  // Portrait d'un personnage récurrent ; si son image n'existe pas (encore), on
  // retombe proprement sur son emoji au lieu d'afficher une image cassée.
  function setNpcPortrait(avEl, faceEl, npc) {
    avEl.classList.add('has-candidate-img');
    avEl.style.setProperty('--c-color', npc.color || '#9bbcf2');
    faceEl.innerHTML = avatarMarkup({ img: npc.img });
    const first = faceEl.querySelector('img');
    if (first) first.onerror = () => {
      avEl.classList.remove('has-candidate-img');
      avEl.style.removeProperty('--c-color');
      faceEl.textContent = npc.face || '🎤';
    };
  }
  function renderBriefNpcHero(sc) {
    const hero = $('#brief-npc-hero'); if (!hero || !sc || !sc.npc) return;
    const npc = sc.npc;
    const oppCand = npc.candidateId ? candidates.find(c => c.id === npc.candidateId) : null;
    const castEntry = npc.castId ? cast[npc.castId] : null;
    const av = $('#brief-npc-avatar'), face = $('#brief-npc-face');
    if (oppCand && (oppCand.img || oppCand.photo)) {
      av.classList.add('has-candidate-img');
      av.style.setProperty('--c-color', oppCand.color || '#9bbcf2');
      face.innerHTML = avatarMarkup(oppCand);
    } else if (npc.img) {
      setNpcPortrait(av, face, npc);
    } else {
      av.classList.remove('has-candidate-img');
      av.style.removeProperty('--c-color');
      face.textContent = npc.face || '🎤';
    }
    $('#brief-npc-name').textContent = npc.name || '';
    $('#brief-npc-role').textContent = oppCand ? (oppCand.party || npc.role || '') : (npc.role || '');
    $('#brief-npc-desc').textContent = (oppCand && oppCand.description)
      || (castEntry && castEntry.bio)
      || BRIEF_NPC_BIO[sc.type] || '';
    hero.hidden = false;
  }

  /* ---------- DIALOGUE RUNTIME ---------- */
  let dlg = null;

  function isAgreementDebate(playerCandidate, npcCandidate) {
    if (!playerCandidate || !npcCandidate) return false;
    const a = normalizeId(playerCandidate.id);
    const b = normalizeId(npcCandidate.id);
    // Même groupe (content.js → party) : débat « d'accord » (on se renvoie les compliments).
    const pa = (candidates.find(c => normalizeId(c.id) === a) || {}).party, pb = (candidates.find(c => normalizeId(c.id) === b) || {}).party;
    return !!pa && pa === pb && a !== b;
  }

  function runAgreementDebate(playerCandidate, npcCandidate) {
    const playerName = playerCandidate?.name?.split(' ')[0] || L("Vous");
    const npcName = npcCandidate?.name?.split(' ')[0] || L("Vous");
    const npcLine = L("Soyons honnêtes, {0} : on dit la même chose. À quoi sert {{ce:debat}} ?", [playerName]);
    const playerLine = L("On est d'accord, {0}. C'est {{un:debat}} pour la forme.", [npcName]);
    const box = $('#choices');
    if (box) box.innerHTML = '';
    $('#dlg-turn').textContent = '1';
    setSpeaker('npc');
    typeLine(npcLine, () => {
      setSpeaker('player');
      typeLine(playerLine, () => {
        dlg.turn = 10;
        endScenario();
      });
    });
  }

  async function startScenario(energyCost) {
    if (typeof energyCost !== 'number') {
      energyCost = GameState.get().completed.length < FREE_ENERGY_SCENARIOS ? 0 : GameState.getEnergyCost();
    }
    if (activeNodeIndex < 0 || !timeline[activeNodeIndex]) {
      return toast(L("Sélectionnez d'abord un jour."));
    }
    // Case de l'Élysée : scénario « Président » préparé au briefing.
    const sc = scenarioForNode(timeline[activeNodeIndex]);
    if (!sc) return toast(L("Scénario introuvable."));

    const candidate = GameState.get().candidate;
    if (!candidate) {
      toast(L("Choisissez d'abord {{un:candidat}}."));
      return showScreen('candidate');
    }
    if (!GameState.hasEnoughEnergy(energyCost)) {
      // Ouvre la modale énergie : elle propose la pub récompensée (+énergie)
      // et Premium, et affiche le compte à rebours de régénération.
      window.GameHaptics?.error();
      openInfo('energy');
      return;
    }
    // Case « Coup de fil » : l'énergie n'est débitée que si l'appel a vraiment eu lieu
    // (micro refusé, réseau… → rien n'est consommé). Voir runCallScenario.
    const deferEnergy = miniGameKindFor(activeNodeIndex) === 'appel';
    if (!deferEnergy) GameState.consumeEnergy(energyCost);
    pendingCallEnergy = deferEnergy ? energyCost : 0;
    // Mémorise l'état AVANT ce scénario → permet de « Recommencer » depuis la page de fin.
    retryBaseline = { nodeIndex: activeNodeIndex, popularity: GameState.get().popularity, politicalAxis: GameState.get().politicalAxis, currentDay: GameState.get().currentDay };
    // Ouvre la session de scénario : à partir d'ici la popularité est
    // PROVISOIRE (non sauvegardée) jusqu'à la page de fin. Un abandon la
    // ramène à la valeur d'avant ce scénario.
    GameState.beginScenario();
    // Précharge l'interstitiel pour un affichage instantané à la fin (non-premium,
    // et seulement si ce ne sera pas le tout premier scénario terminé).
    if (!noInterstitialAds() && GameState.get().completed.length >= ADS_FROM_SCENARIO - 1) {   // la 1re pub arrive à la fin du 4e
      window.GameAds?.preloadInterstitial?.().catch(() => {});
    }
    // (Re)programme les rappels d'énergie SI la permission est déjà accordée.
    // La DEMANDE de permission se fait à la FIN du 1ᵉʳ scénario réussi
    // (voir endScenario, completed.length === 1), pas au démarrage.
    if (window.GameNotifications) {
      GameNotifications.scheduleEnergyAlerts(GameState.get(), GameState.hasBasique()).catch(() => {});
    }

    // coupe un éventuel timer de choix resté en attente d'un dialogue précédent
    if (dlg && dlg._choicesTimer) { clearTimeout(dlg._choicesTimer); dlg._choicesTimer = null; }

    dlg = {
      scenario: sc,
      runId: Math.random().toString(36).slice(2, 10) + Date.now().toString(36),   // 1 partie = 1 id
      turn: 0,
      turns: scenarioTurns(),   // fixé au lancement (passer le tuto en cours ne change rien)
      popDelta: 0,
      axisDelta: 0,
      typing: false,
      // Verrou d'entrée : vrai dès qu'un tour est en cours de traitement
      // (attente IA, animation) et libéré seulement quand les choix réapparaissent.
      // Empêche le spam-clic (choix ou réponse perso) de lancer plusieurs tours.
      awaitingAI: false,
      history: [],
      answers: [],            // { content, delta } par réponse du joueur → pour le carnet
      currentChoices: null,
      currentSpeaker: null,
      kind: 'debat',
    };

    // Routage MINI-JEUX : les cases non-débat lancent leur propre boucle, puis
    // retombent sur endScenario() (même pipeline : énergie, bulletins, résultat).
    const mgKind = miniGameKindFor(activeNodeIndex);
    dlg.kind = mgKind;
    if (mgKind === 'appel')    { runCallScenario(); return; }
    if (mgKind === 'poster')   { runPosterGame(sc); return; }
    if (mgKind === 'discours') { askScenarioTopic(); return; }   // le sujet, puis le discours
    if (mgKind === 'twitter')  { runClashGame(); return; }
    if (mgKind === 'manif')    { runManifGame(); return; }
    if (mgKind === 'budget')   { runBudgetGame(); return; }
    if (mgKind === 'urne')     { runUrneGame(); return; }
    if (mgKind === 'oeufs')    { runOeufsGame(); return; }
    // Duel propre au thème (GAME_DUEL.play, voir THEME.md « Code du jeu ») : remplace le face-à-face
    // contre une star rivale (débats ciblés et finale). Les dialogues avec les figurants restent.
    if (usesThemeDuel(activeNodeIndex, sc)) { runThemeDuel(timeline[activeNodeIndex], sc); return; }

    const playerAvatar = $('#dlg-player-avatar');
    if (candidate.img || candidate.photo || candidate.id === 'custom') {
      playerAvatar.classList.add('has-candidate-img');
      playerAvatar.style.setProperty('--c-color', candidate.color || '#9bbcf2');
      $('#dlg-player-face').innerHTML = avatarMarkup(candidate);
    } else {
      playerAvatar.classList.remove('has-candidate-img');
      playerAvatar.style.removeProperty('--c-color');
      $('#dlg-player-face').textContent = candidate.face;
    }
    $('#dlg-player-name').textContent = candidate.name.split(' ')[0];
    const npcAvatar = $('#dlg-npc-avatar');
    const npcCandidate = sc.npc?.candidateId
      ? candidates.find(c => c.id === sc.npc.candidateId)
      : null;
    if (npcCandidate && (npcCandidate.img || npcCandidate.photo)) {
      npcAvatar.classList.add('has-candidate-img');
      npcAvatar.style.setProperty('--c-color', npcCandidate.color || '#9bbcf2');
      $('#dlg-npc-face').innerHTML = avatarMarkup(npcCandidate);
    } else if (sc.npc && sc.npc.img) {
      // Personnage récurrent (journalistes, Kévin, Gégé, Josiane, Bernard) : portrait animé 0/1.
      setNpcPortrait(npcAvatar, $('#dlg-npc-face'), sc.npc);
    } else {
      npcAvatar.classList.remove('has-candidate-img');
      npcAvatar.style.removeProperty('--c-color');
      $('#dlg-npc-face').textContent = sc.npc.face || '🎤';
    }
    $('#dlg-npc-name').textContent = sc.npc.name;
    const tag0 = $('#speaker-tag'); if (tag0) tag0.textContent = String(sc.npc.role || sc.npc.name || '').toUpperCase();   // pas de « JOURNALISTE » par défaut avant la 1re réplique
    setDialogueScene(sc);
    $('#dlg-pop').textContent = fmtNum(dlgElectorsShown(GameState.get().popularity));

    showScreen('dialogue');
    if (isAgreementDebate(candidate, npcCandidate)) return runAgreementDebate(candidate, npcCandidate);
    askScenarioTopic();   // le joueur choisit un sujet (ou un sujet du jeu), puis on lance
  }

  /* Sujet du scénario : le joueur impose un thème (max 50 car.) que l'IA suit
     sur les 10 tours. Vide → un sujet déjà prévu dans le scénario. */
  function updateTopicCount() {
    const input = $('#topic-input'), c = $('#topic-count');
    if (input && c) c.textContent = input.value.length + '/50';
  }
  // Sujets d'ACTUALITÉ du jour (flux RSS distillé côté serveur), rafraîchis à l'ouverture.
  let gameNewsTopics = [];
  async function loadNewsTopics() {
    try { const r = await window.Auth.newsTopics(); if (r && Array.isArray(r.topics)) gameNewsTopics = r.topics; }
    catch (_) {}
  }
  function randomGameTopic() {
    // Priorité à l'actualité du jour, sinon les sujets propres au scénario.
    if (gameNewsTopics.length) return gameNewsTopics[Math.floor(Math.random() * gameNewsTopics.length)];
    const topics = (dlg && dlg.scenario && Array.isArray(dlg.scenario.topics)) ? dlg.scenario.topics : [];
    return topics.length ? topics[Math.floor(Math.random() * topics.length)] : '';
  }
  function askScenarioTopic() {
    const m = $('#modal-topic');
    if (!m) { topicContinue(); return; }            // sécurité
    // Sommet de campagne : sujet imposé par le chef d'État, pas de choix
    if (dlg && dlg.scenario && dlg.scenario.forcedTopic) { dlg.topic = dlg.scenario.forcedTopic; topicContinue(); return; }
    loadNewsTopics();                               // charge l'actu du jour (non bloquant)
    // Formulation adaptée : débat (questions) vs discours (thème du discours).
    const isDisc = dlg && dlg.kind === 'discours';
    const descEl = m.querySelector('.modal-mini-desc');
    if (descEl) descEl.textContent = isDisc
      ? L("Choisis le thème de ton discours : l'IA construira tes phrases autour. Laisse vide pour un sujet d'actualité.")
      : L("Choisis un sujet : l'IA orientera ses questions dessus pendant tout le scénario. Laisse vide pour un sujet d'actualité.");
    const input = $('#topic-input');
    if (input) { input.disabled = false; }
    topicSuggest();                                 // pré-rempli avec un sujet d'actualité au hasard
    updateTopicCount();
    m.hidden = false;
    if (input && !input._wired) {
      input._wired = true;
      input.addEventListener('input', updateTopicCount);
    }
    // (pendant le tuto : pas de clavier d'office, il cacherait la bulle sur « Lancer le scénario »)
    if (input && !window.GameCoach?.isActive()) setTimeout(() => { try { input.focus(); } catch (e) {} }, 60);
  }
  // Réservoir de sujets suggérés (viraux, drôles, d'actualité, clivants), max 50 car.
  const SUGGESTED_TOPICS = (TC.suggestedTopics && TC.suggestedTopics.length) ? TC.suggestedTopics : [L("La vie quotidienne")];
  let lastSuggestedTopic = '';
  function topicSuggest() {
    const input = $('#topic-input');
    if (!input) return;
    // Priorité aux sujets d'ACTUALITÉ du jour ; sinon réservoir viral + sujets du scénario.
    const scTopics = (dlg && dlg.scenario && Array.isArray(dlg.scenario.topics)) ? dlg.scenario.topics : [];
    const fun = dlg && dlg.scenario && Array.isArray(dlg.scenario.funTopics) ? dlg.scenario.funTopics : null;
    const pool = fun || (gameNewsTopics.length ? gameNewsTopics : SUGGESTED_TOPICS.concat(scTopics));   // rencontre au sommet : sujets drôles du personnage (funTopics)
    let t = '';
    for (let tries = 0; tries < 10; tries++) {
      t = pool[Math.floor(Math.random() * pool.length)];
      if (t && t !== lastSuggestedTopic) break;   // évite de reproposer le même deux fois de suite
    }
    if (t) { lastSuggestedTopic = t; input.value = String(t).slice(0, 50); updateTopicCount(); }
  }
  function topicGo() {
    const input = $('#topic-input');
    let t = (input && input.value || '').trim().slice(0, 50);
    if (!t) t = randomGameTopic();                  // vide → sujet du jeu par défaut
    if (dlg) dlg.topic = t;
    const m = $('#modal-topic'); if (m) m.hidden = true;
    topicContinue();
  }
  // Après le choix du sujet : dialogue classique OU mini-jeu discours.
  function topicContinue() {
    if (dlg && dlg.kind === 'discours') return startDiscoursRounds();
    return nextNpcTurn();
  }

  async function nextNpcTurn() {
    if (dlg.turn >= dlg.turns) return playFinale();

    dlg.awaitingAI = true;   // verrou pendant la génération du tour
    $('#dlg-turn').textContent = dlg.turn + 1;
    $('#dlg-total').textContent = dlg.turns;
    setSpeaker('npc');

    // "thinking" goes in the dialogue area; the choices area stays empty
    const line = $('#dialogue-line');
    line.classList.add('thinking');
    line.textContent = L("L'IA réfléchit");
    $('#choices').innerHTML = '';

    try {
      const turn = await AI.generateTurn({
        scenario: dlg.scenario,
        candidate: GameState.get().candidate,
        turnIndex: dlg.turn,
        totalTurns: dlg.turns,
        history: dlg.history,
        memory: GameState.getMemory(),
        topic: dlg.topic || '',
      });
      // store ONLY the npc_line in history (clean for the model to scan)
      dlg.history.push({ role: 'assistant', content: turn.npc_line });
      dlg.currentChoices = turn.choices;
      typeLine(turn.npc_line, () => scheduleChoices(turn.choices));
    } catch (e) {
      console.error('AI error', e);
      if (e && (e.code === 'premium_content' || e.code === 'premium_candidate')) {   // contenu payant refusé par le serveur
        if (dlg) dlg.awaitingAI = false;
        GameState.abortScenario?.();
        showScreen('timeline');
        openPaywall(-1, e.code === 'premium_candidate' ? 'candidate' : 'debate');
        return;
      }
      showAIError(e.message || L("erreur inconnue"));
    }
  }

  // CHUTE : après la dernière réponse, le PNJ clôt la scène par une punchline, puis
  // on passe à l'écran de résultat. Jamais bloquant (échec / délai → fin directe).
  async function playFinale() {
    const myDlg = dlg;
    if (!myDlg) return;
    const stillHere = () => dlg === myDlg && document.querySelector('.screen.active')?.dataset.screen === 'dialogue';
    myDlg.awaitingAI = true;
    setSpeaker('npc');
    const line = $('#dialogue-line');
    line.classList.add('thinking');
    line.textContent = L("Le mot de la fin");
    $('#choices').innerHTML = '';
    let text = '';
    try {
      const r = await Promise.race([
        AI.generateFinale({ scenario: myDlg.scenario, candidate: GameState.get().candidate, history: myDlg.history }),
        new Promise(res => setTimeout(() => res(null), 12000)),
      ]);
      text = (r && r.npc_line) ? String(r.npc_line) : '';
    } catch (_) {}
    if (!stillHere()) return;
    if (!text) { line.classList.remove('thinking'); return endScenario(); }
    myDlg.history.push({ role: 'assistant', content: text });
    typeLine(text, () => setTimeout(() => { if (stillHere()) endScenario(); }, 1800));
  }

  /** Show a retry/quit prompt when the AI call fails. */
  function showAIError(msg) {
    if (dlg) dlg.awaitingAI = false;   // débloque : les boutons retry/quit reprennent la main
    const line = $('#dialogue-line');
    line.classList.remove('thinking', 'cursor');
    line.textContent = L("⚠️ L'IA n'a pas répondu ({0}). Réessaye, ou quitte la séquence.", [msg]);
    const box = $('#choices');
    box.innerHTML = '';
    const retry = document.createElement('button');
    retry.className = 'choice-btn';
    retry.dataset.tone = 'left';
    retry.dataset.err = '1';   // (le tuto ne met pas de bulle sur Réessayer / Quitter)
    retry.innerHTML = L("<span class=\"choice-num\">↻</span><span>Réessayer</span>");
    retry.addEventListener('click', () => nextNpcTurn());
    box.appendChild(retry);
    const quit = document.createElement('button');
    quit.className = 'choice-btn';
    quit.dataset.tone = 'absurd';
    quit.dataset.err = '1';
    quit.innerHTML = L("<span class=\"choice-num\">✕</span><span>Quitter le scénario</span>");
    quit.addEventListener('click', () => showScreen('timeline'));
    box.appendChild(quit);
  }


  /* ---------- DÉCORS DES SCÉNARIOS DE DIALOGUE ----------
     Un décor par personnage récurrent + un plateau commun pour les débats entre candidats.
     Dessinés en CSS (aucune image), animés, derrière la mise en page (qui ne change pas). */
  // Textes peints dans les décors (theme/content.js → decors). Décors disponibles :
  // debate, matinale, tvnews, radio, crisis, meeting, market, office, summit (drapeaux).
  const DCT = TC.decors || {};
  const dct = (set, key, fb) => escapeHtml(String(((DCT[set] || {})[key]) ?? fb));
  const dctRaw = (set, key, fb) => String(((DCT[set] || {})[key]) ?? fb);   // texte avec <br> autorisé (contenu du thème)
  const DLG_SETS = {
    debate:
      L("<i class=\"ds-led\"><b>{0}</b><span>{1}</span></i><i class=\"ds-beam l\"></i><i class=\"ds-beam r\"></i><i class=\"ds-arc\"></i><i class=\"ds-pod l\"></i><i class=\"ds-pod r\"></i><i class=\"ds-live\">● EN DIRECT</i><i class=\"ds-crowd\"></i>", [dct('debate', 'led', 'DUEL'), dct('debate', 'sub', L("EN DIRECT"))]),
    matinale:
      '<i class="ds-window"><b class="ds-sun"></b><b class="ds-eiffel"></b><b class="ds-roofs"></b><b class="ds-cloud c1"></b><b class="ds-cloud c2"></b></i>' +
      '<i class="ds-logo">' + dct('matinale', 'logo', L("LA MATINALE")) + '</i><i class="ds-desk"></i><i class="ds-mug"><b></b></i><i class="ds-ticker"><span>' + dct('matinale', 'ticker', L("LA MATINALE · LE GRAND ENTRETIEN · ")) + '</span></i>',
    tvnews:
      '<i class="ds-wall">' + '<b></b>'.repeat(12) + '</i><i class="ds-breaking">' + dct('tvnews', 'breaking', 'ALERTE INFO') + '</i><i class="ds-bfn">' + dct('tvnews', 'channel', 'TV') + '</i>' +
      '<i class="ds-ticker red"><span>' + dct('tvnews', 'ticker', L("BREAKING · EXCLUSIF · ")) + '</span></i>',
    radio:
      '<i class="ds-foam"></i><i class="ds-onair">ON AIR</i><i class="ds-mic"><b></b></i><i class="ds-vinyl"></i>' +
      '<i class="ds-vu l">' + '<b></b>'.repeat(7) + '</i><i class="ds-vu r">' + '<b></b>'.repeat(7) + '</i><i class="ds-freq">' + dct('radio', 'freq', 'RADIO 107.7') + '</i>',
    crisis:
      '<i class="ds-office"></i><i class="ds-board"><b>' + dct('crisis', 'board', L("TABLEAU DES CATASTROPHES")) + '</b><s></s><s></s><s></s><u></u></i>' +
      '<i class="ds-postit p1"></i><i class="ds-postit p2"></i><i class="ds-postit p3"></i>' +
      '<i class="ds-gyro"><b></b></i><i class="ds-phone">📞</i><i class="ds-clock"><b class="h"></b><b class="m"></b></i>',
    meeting:
      '<i class="ds-stage-lights"><b></b><b></b><b></b><b></b></i><i class="ds-banner">' + dct('meeting', 'banner', L("TOUS ENSEMBLE !")) + '</i>' +
      '<i class="ds-flag f1"></i><i class="ds-flag f2"></i><i class="ds-hall-crowd"></i>',
    market:
      '<i class="ds-sky"><b class="ds-cloud c1"></b><b class="ds-cloud c2"></b></i><i class="ds-stall s1"><b></b></i><i class="ds-stall s2"><b></b></i><i class="ds-stall s3"><b></b></i>' +
      '<i class="ds-crates"><span>' + dct('market', 'crates', '🥕🥬🍅🧅🥔🍎') + '</span></i><i class="ds-price">' + dctRaw('market', 'price', L("POIREAUX<br>2,40 €")) + '</i><i class="ds-pigeon">🐦</i>',
    office:
      '<i class="ds-panel"></i><i class="ds-flagpole"><b></b></i><i class="ds-frame"><b>' + dct('office', 'frame', '🏛️') + '</b><span>' + dct('office', 'label', 'BUREAU') + '</span></i>' +
      '<i class="ds-books"></i><i class="ds-clock wood"><b class="h"></b><b class="m"></b></i><i class="ds-sash"></i>',
  };
  /* Décor « Rencontre au sommet » : bureau diplomatique (boiseries, fenêtre à rideaux, lustre,
     portrait, table de négociation) — seuls les DRAPEAUX changent selon le pays. */
  const DIPLO_FLAGS = {
    fr: '<rect width="30" height="20" fill="#fff"/><rect width="10" height="20" fill="#0055a4"/><rect x="20" width="10" height="20" fill="#ef4135"/>',
    us: '<rect width="30" height="20" fill="#fff"/>' + [0, 2, 4, 6, 8, 10, 12].map(i => '<rect y="' + (i * 20 / 13) + '" width="30" height="' + (20 / 13) + '" fill="#b22234"/>').join('') + '<rect width="13" height="10.8" fill="#3c3b6e"/>' + [0, 1, 2].map(r => [0, 1, 2, 3].map(c => '<circle cx="' + (2 + c * 3) + '" cy="' + (2 + r * 3.3) + '" r=".7" fill="#fff"/>').join('')).join(''),
    it: '<rect width="10" height="20" fill="#008c45"/><rect x="10" width="10" height="20" fill="#f4f5f0"/><rect x="20" width="10" height="20" fill="#cd212a"/>',
    de: '<rect width="30" height="6.7" fill="#000"/><rect y="6.7" width="30" height="6.7" fill="#dd0000"/><rect y="13.4" width="30" height="6.6" fill="#ffce00"/>',
    uk: '<rect width="30" height="20" fill="#012169"/><path d="M0 0L30 20M30 0L0 20" stroke="#fff" stroke-width="4"/><path d="M0 0L30 20M30 0L0 20" stroke="#c8102e" stroke-width="1.6"/><path d="M15 0V20M0 10H30" stroke="#fff" stroke-width="6"/><path d="M15 0V20M0 10H30" stroke="#c8102e" stroke-width="3.6"/>',
    ca: '<rect width="30" height="20" fill="#fff"/><rect width="7.5" height="20" fill="#d52b1e"/><rect x="22.5" width="7.5" height="20" fill="#d52b1e"/><path d="M15 4l1.2 2.6 1.6-.8-.6 3.4 2-1.4.4 1.4 1.8-.3-1 1.8.8.6-3.2 2.4.4 1.3-2.8-.4V18h-1.2v-3.2l-2.8.4.4-1.3-3.2-2.4.8-.6-1-1.8 1.8.3.4-1.4 2 1.4-.6-3.4 1.6.8z" fill="#d52b1e"/>',
    jp: '<rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="6" fill="#bc002d"/>',
  };
  function diploFlag(code, x, y, w) {   // drapeau sur mât, légèrement ondulé (clip)
    return '<g class="dip-flag"><rect x="' + (x - 2) + '" y="' + (y - 8) + '" width="3" height="' + (w * 2.8) + '" fill="#c9a34a"/><circle cx="' + (x - .5) + '" cy="' + (y - 9) + '" r="3" fill="#e2c46a"/>' +
      '<svg x="' + (x + 1) + '" y="' + y + '" width="' + w + '" height="' + (w * 2 / 3) + '" viewBox="0 0 30 20" preserveAspectRatio="none"><g class="dip-wave">' + (DIPLO_FLAGS[code] || DIPLO_FLAGS.fr) + '</g></svg></g>';
  }
  function diploSceneMarkup(code) {
    return '<svg class="dip-svg" viewBox="0 0 390 230" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="dipWall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e9dfc8"/><stop offset="1" stop-color="#d6c7a5"/></linearGradient>' +
      '<linearGradient id="dipSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7fb2e5"/><stop offset="1" stop-color="#cfe3f5"/></linearGradient>' +
      '<linearGradient id="dipDesk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b3f22"/><stop offset="1" stop-color="#3f2413"/></linearGradient></defs>' +
      '<rect width="390" height="230" fill="url(#dipWall)"/>' +
      [0, 1, 2, 3, 4, 5].map(i => '<rect x="' + (8 + i * 64) + '" y="150" width="56" height="70" rx="2" fill="none" stroke="#b8a47c" stroke-width="2"/>').join('') +
      '<rect x="0" y="146" width="390" height="5" fill="#b8a47c"/>' +
      // fenêtre à rideaux (centre)
      '<rect x="150" y="34" width="90" height="108" fill="url(#dipSky)" stroke="#f6f0e0" stroke-width="5"/><path d="M195 34V142M150 88H240" stroke="#f6f0e0" stroke-width="3"/>' +
      '<path d="M140 28 Q156 90 146 146 L132 146 Q134 80 128 28Z" fill="#7a1f2b"/><path d="M250 28 Q234 90 244 146 L258 146 Q256 80 262 28Z" fill="#7a1f2b"/><rect x="124" y="24" width="142" height="7" rx="3" fill="#c9a34a"/>' +
      // lustre
      '<g class="dip-chandelier"><line x1="195" y1="0" x2="195" y2="14" stroke="#c9a34a" stroke-width="2"/><path d="M175 16 Q195 26 215 16" stroke="#c9a34a" stroke-width="3" fill="none"/>' + [178, 188, 202, 212].map(x => '<circle cx="' + x + '" cy="18" r="2.5" fill="#fff6c8"/>').join('') + '</g>' +
      // portrait encadré + horloge
      '<rect x="40" y="52" width="58" height="72" fill="#c9a34a"/><rect x="45" y="57" width="48" height="62" fill="#3d4a5c"/><circle cx="69" cy="80" r="11" fill="#d9b48f"/><rect x="56" y="93" width="26" height="24" rx="6" fill="#222c45"/>' +
      '<rect x="300" y="60" width="44" height="60" rx="4" fill="#6b3f22"/><circle cx="322" cy="84" r="14" fill="#f6f0e0" stroke="#c9a34a" stroke-width="2"/><path d="M322 84V75M322 84L329 87" stroke="#222" stroke-width="1.6"/>' +
      // drapeaux : France à gauche, pays hôte à droite
      diploFlag(dctRaw('summit', 'home', 'fr'), 98, 40, 36) + diploFlag(code, 268, 40, 36) +
      // table de négociation + petits fanions
      '<path d="M60 196 L330 196 L350 230 L40 230Z" fill="url(#dipDesk)"/><rect x="60" y="192" width="270" height="6" fill="#8a5631"/>' +
      '<g><line x1="150" y1="192" x2="150" y2="172" stroke="#c9a34a" stroke-width="1.5"/><svg x="151" y="172" width="15" height="10" viewBox="0 0 30 20" preserveAspectRatio="none">' + (DIPLO_FLAGS[dctRaw('summit', 'home', 'fr')] || DIPLO_FLAGS.fr) + '</svg></g>' +
      '<g><line x1="240" y1="192" x2="240" y2="172" stroke="#c9a34a" stroke-width="1.5"/><svg x="241" y="172" width="15" height="10" viewBox="0 0 30 20" preserveAspectRatio="none">' + (DIPLO_FLAGS[code] || '') + '</svg></g>' +
      '<rect x="182" y="184" width="26" height="9" rx="1" fill="#f6f0e0"/><rect x="186" y="186" width="18" height="1.4" fill="#9aa"/><rect x="186" y="189" width="14" height="1.4" fill="#9aa"/>' +
    '</svg>';
  }
  // Rencontre au sommet : un décor diplomatique par personnage qui a un pays (cast[].country).
  Object.keys(cast).forEach(k => { if (cast[k].country) DLG_SETS['summit-' + k] = diploSceneMarkup(cast[k].country); });
  // Décor par défaut selon le format du scénario (si le personnage n'a pas de « decor »).
  const DLG_SET_BY_FORMAT = { interview: 'matinale', debate: 'debate', meeting: 'meeting', crisis: 'crisis', terrain: 'market', negotiation: 'office', summit: 'office' };
  function setDialogueScene(sc) {
    const el = $('#dlg-scene'); if (!el) return;
    const castId = sc && sc.npc && sc.npc.castId;
    const castDecor = castId && cast[castId] ? (cast[castId].country ? 'summit-' + castId : cast[castId].decor) : null;
    const key = (sc && sc.npc && sc.npc.candidateId) ? 'debate'
      : ((castDecor && DLG_SETS[castDecor]) ? castDecor : (DLG_SET_BY_FORMAT[sc && sc.format] || 'matinale'));
    el.dataset.set = key.startsWith('summit-') ? 'summit' : key;
    // Le thème peut remplacer un décor par une image (GAME_SKIN.decorImages[clé]) ; le bandeau défilant reste.
    const img = ((window.GAME_SKIN || {}).decorImages || {})[el.dataset.set];
    if (img) {
      const ticker = (DLG_SETS[key].match(/<i class="ds-ticker[^"]*"><span>[\s\S]*?<\/span><\/i>/) || [''])[0];
      el.dataset.img = '1';
      el.innerHTML = '<div class="ds-art ds-photo"><b class="ds-photo-img" style="background-image:url(\'' + escapeHtml(img) + '\')"></b>' + ticker + '</div><i class="ds-shade"></i>';
    } else {
      delete el.dataset.img;
      el.innerHTML = '<div class="ds-art">' + DLG_SETS[key] + '</div><i class="ds-shade"></i>';
    }
    el.classList.remove('cheer', 'boo');
  }
  // Réactions : le personnage qui « encaisse » ou qui jubile, une émoticône au-dessus de sa tête,
  // et le décor qui réagit (foule qui applaudit / hue, lumières…).
  function charReact(delta) {
    const scene = $('#dlg-scene'), pl = $('#char-player'), npc = $('#char-npc');
    if (!pl || !npc) return;
    const good = delta > 0;
    const emote = (charEl, txt, cls) => {
      const e = document.createElement('span');
      e.className = 'char-emote ' + (cls || ''); e.textContent = txt;
      charEl.appendChild(e); setTimeout(() => e.remove(), 1300);
    };
    const play = (el, cls) => { el.classList.remove('react-win', 'react-hit', 'react-laugh', 'react-sad'); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 900); };
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    if (good) { play(pl, 'react-win'); play(npc, 'react-hit'); emote(pl, pick(['✨', '💪', '😎', '🔥']), 'up'); emote(npc, pick(['😤', '😳', '💢', '😵']), 'hit'); }
    else      { play(pl, 'react-sad'); play(npc, 'react-laugh'); emote(pl, pick(['😰', '💧', '😬']), 'down'); emote(npc, pick(['😏', '🤭', '😂', '👌']), 'up'); }
    if (scene) { scene.classList.remove('cheer', 'boo'); void scene.offsetWidth; scene.classList.add(good ? 'cheer' : 'boo'); setTimeout(() => scene.classList.remove('cheer', 'boo'), 1400); }
  }

  function setSpeaker(who) {
    const player = $('#char-player');
    const npc = $('#char-npc');
    const divider = $('#divider');
    const tag = $('#speaker-tag');
    if (dlg) dlg.currentSpeaker = who;

    const lunge = (el) => { el.classList.remove('lunge'); void el.offsetWidth; el.classList.add('lunge'); };
    if (who !== dlg?._lastSpeaker) lunge(who === 'npc' ? npc : player);
    if (dlg) dlg._lastSpeaker = who;
    if (who === 'npc') {
      player.classList.remove('active'); player.classList.add('dimmed');
      npc.classList.remove('dimmed'); npc.classList.add('active');
      divider.classList.remove('tilt-player'); divider.classList.add('tilt-npc');
      tag.textContent = dlg.scenario.npc.role;
      tag.classList.remove('player');
    } else {
      npc.classList.remove('active'); npc.classList.add('dimmed');
      player.classList.remove('dimmed'); player.classList.add('active');
      divider.classList.remove('tilt-npc'); divider.classList.add('tilt-player');
      tag.textContent = L("VOUS");
      tag.classList.add('player');
    }
  }

  function typeLine(text, done) {
    const el = $('#dialogue-line');
    el.classList.remove('thinking');
    el.classList.add('cursor');
    el.textContent = '';
    dlg.typing = true;

    const playerAvatar = $('#dlg-player-avatar');
    const npcAvatar = $('#dlg-npc-avatar');
    const isPlayer = dlg.currentSpeaker === 'player';
    if (isPlayer && playerAvatar) playerAvatar.classList.add('talking');
    if (!isPlayer && npcAvatar) npcAvatar.classList.add('talking');

    let i = 0;
    const safe = String(text || '');
    const speed = safe.length > 200 ? 28 : 38;
    const dt = el.parentElement; // .dialogue-text
    if (dlg._typeIv) clearInterval(dlg._typeIv);   // sécurité : jamais deux frappes en //
    const myDlg = dlg;
    let finished = false;
    // Fin de la frappe : naturelle, ou tout de suite si le joueur touche « Passer »
    const finish = () => {
      if (finished) return; finished = true;
      clearInterval(interval);
      if (myDlg._typeIv === interval) myDlg._typeIv = null;
      if (myDlg._typeFinish === finish) myDlg._typeFinish = null;
      el.textContent = safe;
      if (dt) dt.scrollTop = dt.scrollHeight;
      el.classList.remove('cursor');
      if (playerAvatar) playerAvatar.classList.remove('talking');
      if (npcAvatar) npcAvatar.classList.remove('talking');
      myDlg.typing = false;
      if (done) done();
      updateDialogueSkip();
    };
    const interval = setInterval(() => {
      el.textContent = safe.slice(0, ++i);
      if (dt) dt.scrollTop = dt.scrollHeight;
      if (window.GameAudio && i % 2 === 0) GameAudio.playType();
      // Petites secousses successives PENDANT la frappe (IA comme joueur) : une
      // impulsion légère UNIQUE tous les 3 caractères → secousses nettes, sans
      // l'oscillation du retour « selection » (qui enchaîne start/changed/end).
      if (i % 3 === 0) window.GameHaptics?.tick();
      if (i >= safe.length) finish();
    }, speed);
    dlg._typeIv = interval;
    dlg._typeFinish = finish;
    updateDialogueSkip();
  }
  /* Chip « Passer » en bas à droite du cadre de dialogue : un seul toucher affiche toute
     la réplique ET les choix tout de suite. Toucher le cadre fait pareil. */
  function updateDialogueSkip() {
    const box = document.querySelector('.dialogue-text');
    if (box) box.classList.toggle('can-skip', !!(dlg && (dlg._typeFinish || dlg._choicesNow)));
  }
  document.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('#dlg-skip, .dialogue-text')) skipDialogue();
  });
  function skipDialogue() {
    if (!dlg) return;
    // Un seul toucher : toute la réplique, puis les choix tout de suite (pas de pause de 3 s)
    if (!dlg._typeFinish && !dlg._choicesNow) return;
    window.GameHaptics?.light();
    if (dlg._typeFinish) dlg._typeFinish();
    if (dlg && dlg._choicesNow) dlg._choicesNow();
  }
  // Coupe net la frappe en cours (son + vibrations) quand on quitte le dialogue,
  // sinon l'interval continue de jouer après le retour à la frise. Défensif.
  function stopDialogueTyping() {
    if (typeof dlg === 'undefined' || !dlg) return;
    if (dlg._typeIv) { clearInterval(dlg._typeIv); dlg._typeIv = null; }
    dlg.typing = false;
    dlg._typeFinish = null; dlg._choicesNow = null; updateDialogueSkip();
    const el = $('#dialogue-line'); if (el) el.classList.remove('cursor');
    $('#dlg-player-avatar')?.classList.remove('talking');
    $('#dlg-npc-avatar')?.classList.remove('talking');
  }

  function scheduleChoices(choices) {
    // on n'affiche RIEN pendant la pause, le texte du PNJ peut respirer
    // sur la pleine hauteur disponible avant l'apparition des choix
    const box = $('#choices');
    box.innerHTML = '';
    if (dlg && dlg._choicesTimer) clearTimeout(dlg._choicesTimer);
    if (!dlg) return;
    const myDlg = dlg;
    const show = () => {
      // garde-fous anti-course : ne jamais afficher les choix si un nouveau
      // dialogue a démarré, si une réplique s'écrit encore, ou si on a quitté
      // l'écran de dialogue (sinon les choix peuvent surgir avant le dialogue).
      if (dlg !== myDlg) return;
      clearTimeout(myDlg._choicesTimer);
      myDlg._choicesTimer = null; myDlg._choicesNow = null; updateDialogueSkip();
      if (dlg.typing) return;
      if (document.querySelector('.screen.active')?.dataset.screen !== 'dialogue') return;
      renderChoices(choices);
      dlg.awaitingAI = false;   // choix affichés → on redonne la main au joueur
    };
    myDlg._choicesTimer = setTimeout(show, 3000);
    myDlg._choicesNow = show;   // « passer » : les choix tout de suite
    updateDialogueSkip();
  }

  function shuffleChoices(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  // Palette de couleurs des boutons (purement décoratives). On les permute à
  // chaque tour pour qu'aucune couleur ne soit liée à une position ni à une
  // tonalité, impossible d'en déduire la bonne/mauvaise réponse.
  const DISPLAY_TONES = ['left', 'absurd', 'right'];

  function renderChoices(choices) {
    const box = $('#choices');
    box.innerHTML = '';
    // ordre des réponses ALÉATOIRE + couleurs ALÉATOIRES, indépendamment :
    // ni l'ordre des bonnes/mauvaises réponses ni leur couleur ne se répètent.
    const ordered = shuffleChoices(choices);
    const colors  = shuffleChoices(DISPLAY_TONES);
    // après l'apparition des choix, la zone de texte rétrécit :
    // on défile au bas du dernier message pour qu'il reste visible
    requestAnimationFrame(() => {
      const dt = $('.dialogue-text');
      if (dt) dt.scrollTop = dt.scrollHeight;
    });
    ordered.forEach((choice, i) => {
      const btn = document.createElement('button');
      btn.className = 'choice-btn';
      // couleur tirée au hasard (sans rapport avec la tonalité réelle du choix).
      btn.dataset.tone = colors[i] || colors[colors.length - 1];
      btn.innerHTML = `
        <span class="choice-num">${i + 1}</span>
        <span>${escapeHtml(choice.label)}</span>
      `;
      btn.addEventListener('click', () => onPlayerChoice(choice));
      box.appendChild(btn);
    });

    // 1er tour du scénario du tuto : pas de réponse perso (le tuto la présente au tour suivant)
    if (dlg.turns === TUTO_TURNS && dlg.turn === 0) return;
    // 4th button, free-text answer. Hors Premium : UN scénario d'essai par compte,
    // au choix du joueur (silencieux). Badge PREMIUM seulement une fois verrouillé.
    const customBtn = document.createElement('button');
    customBtn.className = 'choice-custom';
    const pill = customAnswerAllowed() ? '' : '<span class="premium-pill">PREMIUM</span>';
    customBtn.innerHTML = L("\n      <span class=\"choice-num\">✎</span>\n      <span>Écrire ta propre réponse</span>\n      {0}\n    ", [pill]);
    customBtn.addEventListener('click', onCustomAnswerClick);
    box.appendChild(customBtn);
  }

  // Réponses libres : Premium = illimité. Sinon, UN seul scénario d'essai par
  // compte, choisi par le joueur (le 1er où il l'utilise) : l'essai est rattaché
  // à cette partie (dlg.runId) et le serveur le vérifie (currentUser.customTrialRun).
  function customTrialRun() { return (currentUser && currentUser.customTrialRun) || null; }
  function customAnswerAllowed() {
    if (GameState.isPremium()) return true;
    const run = customTrialRun();
    return !run || !!(dlg && run === dlg.runId);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function onPlayerChoice(choice) {
    if (dlg.typing || dlg.awaitingAI) return;
    dlg.awaitingAI = true;
    $$('#choices .choice-btn, #choices .choice-custom').forEach(b => b.disabled = true);

    const popBefore = GameState.get().popularity;
    GameState.applyDelta({ pop: scaleTurnPop(choice.pop), axis: choice.axis });
    const popAfter = GameState.get().popularity;
    const realDelta = popAfter - popBefore;     // = pop (×10/7), sauf si borné à [0,100]
    dlg.popDelta += realDelta;
    dlg.axisDelta += choice.axis;
    $('#dlg-pop').textContent = fmtNum(dlgElectorsShown(popAfter));
    flashPopDelta(realDelta);

    dlg.history.push({ role: 'user', content: choice.label });
    dlg.answers.push({ content: choice.label, delta: realDelta });   // impact → carnet

    setSpeaker('player');
    const myDlg = dlg;
    const stillHere = () => dlg === myDlg && document.querySelector('.screen.active')?.dataset.screen === 'dialogue';
    typeLine(choice.label, () => {
      const reply = choice.reply;
      // On laisse la réplique du joueur affichée PLAYER_LINE_HOLD_MS avant la suite.
      if (reply) {
        setTimeout(() => {
          if (!stillHere()) return;
          setSpeaker('npc');
          typeLine(reply, () => {
            dlg.turn++;
            setTimeout(() => { if (stillHere()) nextNpcTurn(); }, 500);
          });
        }, PLAYER_LINE_HOLD_MS);
      } else {
        dlg.turn++;
        setTimeout(() => { if (stillHere()) nextNpcTurn(); }, PLAYER_LINE_HOLD_MS);
      }
    });
  }
  // Temps pendant lequel la réponse du joueur reste affichée (fin de l'écriture)
  // avant de passer à « L'IA réfléchit » : laisse lire la fin de la phrase.
  const PLAYER_LINE_HOLD_MS = 2000;

  /* ---------- CUSTOM (FREE-TEXT) ANSWER ---------- */
  function onCustomAnswerClick() {
    if (dlg && (dlg.typing || dlg.awaitingAI)) return;
    if (!customAnswerAllowed()) {
      // Essai gratuit déjà utilisé sur un autre scénario → paywall dédié
      paywallNodeIndex = -1;
      openPaywall(-1, 'custom');
      return;
    }
    openCustomModal();
  }

  /* Réponse libre écrite DANS la zone des choix (plus de pop-up) : la zone de texte prend
     la hauteur des 3 réponses, le bouton violet se partage en « Retour » / « Envoyer ».
     La réplique de l'adversaire reste visible au-dessus. Brouillon gardé tant qu'on reste
     sur la même question (Retour puis réouverture = texte intact). */
  const customDraftKey = () => dlg ? (dlg.runId || '') + ':' + dlg.turn : '';
  function openCustomModal() {
    const box = $('#choices'); if (!box || box.classList.contains('composing')) return;
    const btns = [...box.querySelectorAll('.choice-btn')];
    const custom = box.querySelector('.choice-custom');
    let h = 140;
    if (btns.length) { const t = btns[0].getBoundingClientRect().top, bt = btns[btns.length - 1].getBoundingClientRect().bottom; h = Math.max(120, Math.round(bt - t)); }
    const keep = dlg && dlg._customDraft && dlg._customDraft.key === customDraftKey();
    const draft = keep ? dlg._customDraft.text : '';
    const wrap = document.createElement('div');
    wrap.className = 'cc-wrap'; wrap.style.height = h + 'px';
    wrap.innerHTML = L("<textarea id=\"cc-text\" class=\"cc-text\" maxlength=\"500\" placeholder=\"Tape ta réplique : une phrase ou deux, en restant en personnage…\" aria-label=\"Ta réponse\"></textarea>") +
      '<span class="cc-count"><span id="cc-count">0</span>/500</span>';
    const actions = document.createElement('div');
    actions.className = 'cc-actions';
    actions.innerHTML = L("<button type=\"button\" class=\"cc-back\">Retour</button><button type=\"button\" class=\"cc-send\" id=\"cc-send\" disabled>Envoyer</button>");
    box.classList.add('composing');
    box.insertBefore(wrap, btns[0] || custom || null);
    if (custom) custom.after(actions); else box.appendChild(actions);
    const ta = wrap.querySelector('textarea'), send = actions.querySelector('.cc-send');
    const sync = () => { $('#cc-count').textContent = String(ta.value.length); send.disabled = ta.value.trim().length < 3; };
    ta.value = draft; sync();
    ta.addEventListener('input', sync);
    actions.querySelector('.cc-back').addEventListener('click', () => { window.GameHaptics?.light(); closeCustomModal(); });
    send.addEventListener('click', submitCustomAnswer);
    setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 50);
  }
  function closeCustomModal() {
    const box = $('#choices'); if (!box || !box.classList.contains('composing')) return;
    const ta = $('#cc-text');
    if (dlg && ta) dlg._customDraft = { key: customDraftKey(), text: ta.value };
    box.querySelectorAll('.cc-wrap, .cc-actions').forEach(n => n.remove());
    box.classList.remove('composing');
  }

  async function submitCustomAnswer() {
    if (!dlg || dlg.typing || dlg.awaitingAI) return;
    const ta = $('#cc-text');
    const text = ta ? ta.value.trim() : '';
    if (!text || text.length < 3) return;

    dlg.awaitingAI = true;                 // verrou immédiat (anti spam-clic « Envoyer »)
    const send = $('#cc-send'); if (send) send.disabled = true;
    closeCustomModal();
    dlg._customDraft = null;               // envoyée : plus de brouillon
    $$('#choices .choice-btn, #choices .choice-custom').forEach(b => b.disabled = true);

    // mark this as the player's response
    setSpeaker('player');
    typeLine(text, async () => {
      // handoff to AI: free-text answer (server prompt instructs eval)
      dlg.history.push({ role: 'user', content: text });
      // jump-ahead to next turn but request previous_eval. Even on the LAST turn
      // we still call the AI so the custom answer gets evaluated (previous_eval)
      // before ending, otherwise the 10th-turn free answer would never score.
      dlg.turn++;
      const isLast = dlg.turn >= dlg.turns;
      const myDlg = dlg;

      // La requête IA part TOUT DE SUITE ; seul l'affichage attend PLAYER_LINE_HOLD_MS
      // pour laisser lire la fin de la réponse du joueur (aucune attente ajoutée).
      const turnP = AI.generateTurn({
        scenario: dlg.scenario,
        candidate: GameState.get().candidate,
        turnIndex: dlg.turn,
        history: dlg.history,
        customAnswer: true,
        memory: GameState.getMemory(),
        topic: dlg.topic || '',
        runId: dlg.runId,
        totalTurns: dlg.turns,
      });
      turnP.catch(() => {});   // l'erreur est traitée plus bas (évite un rejet non géré pendant l'attente)
      await new Promise(r => setTimeout(r, PLAYER_LINE_HOLD_MS));
      if (dlg !== myDlg || document.querySelector('.screen.active')?.dataset.screen !== 'dialogue') return;

      $('#dlg-turn').textContent = Math.min(dlg.turn + 1, dlg.turns);
      setSpeaker('npc');
      const line = $('#dialogue-line');
      line.classList.add('thinking');
      line.textContent = L("L'IA évalue ta réponse");
      $('#choices').innerHTML = '';

      try {
        const turn = await turnP;
        // Essai gratuit : désormais rattaché à CE scénario (le serveur l'a enregistré).
        if (!GameState.isPremium() && currentUser && !currentUser.customTrialRun) {
          currentUser.customTrialRun = dlg.runId;
        }
        // apply the AI's evaluation of the previous custom answer
        if (turn.previous_eval) {
          const evPop  = Number(turn.previous_eval.pop);
          const evAxis = Number(turn.previous_eval.axis);
          const safePop  = Number.isFinite(evPop)  ? evPop  : 0;
          const safeAxis = Number.isFinite(evAxis) ? evAxis : 0;
          const popBefore = GameState.get().popularity;
          GameState.applyDelta({ pop: scaleTurnPop(safePop), axis: safeAxis });
          const popAfter = GameState.get().popularity;
          const realDelta = popAfter - popBefore;
          dlg.popDelta += realDelta;
          dlg.axisDelta += safeAxis;
          dlg.answers.push({ content: text, delta: realDelta });   // impact → carnet
          $('#dlg-pop').textContent = fmtNum(dlgElectorsShown(popAfter));
          flashPopDelta(realDelta);
        }
        if (isLast) return playFinale();
        dlg.history.push({ role: 'assistant', content: turn.npc_line });
        dlg.currentChoices = turn.choices;
        typeLine(turn.npc_line, () => scheduleChoices(turn.choices));
      } catch (e) {
        console.error('AI custom error', e);
        if (e && e.code === 'premium_custom') { dlg.awaitingAI = false; openPaywall(-1, 'custom'); return; }
        showAIError(e.message || L("erreur inconnue"));
      }
    });
  }

  /* =====================================================================
     MINI-JEU 1 — « La guerre des affiches » (rapidité / swipe)
     Des affiches défilent au centre. Adverse → arracher (glisse diagonale).
     La tienne → garder (glisse à droite). 30 s chrono. Score en électeurs :
       affiche adverse arrachée   → +10 × N   (N = scénarios comptés)
       mauvais geste (l'inverse)  → −20 × N
       la tienne gardée (correct) →   0
     À la fin : bascule sur endScenario() (mêmes bulletins/résultat/anim).
     ===================================================================== */
  const POSTER_DURATION_MS = 30000;
  const POSTER_OWN_RATIO   = 0.35;    // ~35 % d'affiches "à toi"
  const POSTER_SLOGANS = ((MG.poster || {}).slogans || []).length ? MG.poster.slogans : [L("Votez pour moi")];
  const POSTER_BG = (SKP.bg && SKP.bg.length) ? SKP.bg : ['#c0392b', '#2471a3', '#1e8449', '#8e44ad', '#d68910', '#16a085', '#a93226', '#2c3e50'];
  let poster = null;   // état de la manche en cours
  // Décor : mur de briques de nuit, réverbère, trottoir, et le panneau électoral municipal
  // (tôle grise, numéro du candidat) sur lequel on colle / arrache.
  const POSTER_SCENE_HTML = SKP.sceneHTML ||
    '<div class="mgp-wall"><i class="mgp-lamp"></i><i class="mgp-glow"></i></div>' +
    '<div class="mgp-pavement"></div>' +
    '<div class="mgp-board"><span class="mgp-plate">N° <b class="mgp-plate-n">7</b></span><div class="mgp-scraps"></div></div>' +
    '<div class="mgp-combo" hidden><b>×<span class="mgp-combo-n">3</span></b><span>COMBO</span></div>' +
    '<i class="mgp-flash"></i>';

  function posterFace(c) {
    if (!c) return '';
    if (c.img)   return `<img class="mgp-face-img" draggable="false" src="theme/assets/portraits/${c.img}0.png" alt="">`;
    if (c.photo) return `<img class="mgp-face-img" draggable="false" src="${escapeHtml(c.photo)}" alt="">`;
    return `<span class="mgp-face-emoji">${c.face || '🧑'}</span>`;
  }
  // Contenu "affiche réaliste" (papier agrafé sur le panneau) — réutilisé par le
  // tutoriel et par la manche.
  function posterPaperHTML(cand, slogan, isOwn) {
    if (typeof SKP.paperHTML === 'function') return SKP.paperHTML(cand, slogan, isOwn, { face: posterFace, esc: escapeHtml, W, L, THEME });
    return (
      '<div class="mgp-paper">' +
        '<i class="mgp-staple tl"></i><i class="mgp-staple tr"></i>' +
        '<i class="mgp-staple bl"></i><i class="mgp-staple br"></i>' +
        (isOwn ? L("<div class=\"mgp-tag mgp-tag-own\">TON AFFICHE</div>") : '') +
        '<div class="mgp-face">' + posterFace(cand) + '</div>' +
        '<div class="mgp-band"><div class="mgp-name">' + (cand && cand.name ? escapeHtml(String(cand.name).toUpperCase()) : '') + '</div>' +
        (cand && cand.party ? '<div class="mgp-party">' + escapeHtml(cand.party) + '</div>' : '') + '</div>' +
        '<div class="mgp-slogan">« ' + slogan + ' »</div>' +
        '<div class="mgp-foot"><i class="mgp-tri"></i>' + escapeHtml(W('{{ELECTION}}') + ' ' + ((THEME.game && THEME.game.eventYear) || '')) + '</div>' +
        '<i class="mgp-gloss"></i>' +
      '</div>'
    );
  }

  function ensurePosterDom() {
    let el = document.getElementById('poster-game');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'poster-game';
    el.className = 'mg-poster';
    el.hidden = true;
    el.innerHTML =
      L("<div class=\"mgp-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quitter\">‹</button><div class=\"mgp-time\">⏱️ <span class=\"mgp-time-num\">30</span>s</div><div class=\"mgp-timer\"><i class=\"mgp-timer-fill\"></i></div><div class=\"mgp-score\">👤 <span class=\"mgp-score-num\">0</span></div></div><div class=\"mgp-stage\">{0}</div><div class=\"mgp-hint\"><span>↖️↗️ Arrache les adversaires</span><span>➡️ Garde les tiens</span></div><div class=\"mgp-countdown\" hidden><span class=\"mgp-cd-num\"></span><span class=\"mgp-cd-sub\">Prêt…</span></div>", [POSTER_SCENE_HTML]);
    // Dans le cadre "téléphone" (#app.phone-frame) → format mobile même sur le web,
    // avec le fond des autres pages autour.
    (document.getElementById('app') || document.body).appendChild(el);
    const quit = el.querySelector('.mg-quit'); if (quit) quit.addEventListener('click', openAbort);
    return el;
  }

  /* --- Sons synthétisés (WebAudio, aucun asset requis) --- */
  let posterAC = null;
  function posterAudioCtx() {
    try {
      if (!posterAC) posterAC = new (window.AudioContext || window.webkitAudioContext)();
      if (posterAC.state === 'suspended') posterAC.resume();
      return posterAC;
    } catch (_) { return null; }
  }
  function posterSound(type) {
    // respecte les réglages "Effets sonores" (on/off + volume)
    const acfg = window.GameAudio ? GameAudio.getCfg() : { sfx: true, sfxVol: 1 };
    if (!acfg.sfx || !acfg.sfxVol) return;
    const ac = posterAudioCtx(); if (!ac) return;
    const now = ac.currentTime;
    const out = ac.createGain(); out.gain.value = acfg.sfxVol; out.connect(ac.destination);
    function noiseSrc(dur) {   // bruit blanc (souffles, écrasements)
      const buf = ac.createBuffer(1, Math.max(1, Math.floor(ac.sampleRate * dur)), ac.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = buf; return src;
    }
    if (type === 'tear') {
      // bruit blanc filtré + descente rapide → déchirure de papier
      const dur = 0.28, buf = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 1.6);
      const src = ac.createBufferSource(); src.buffer = buf;
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.8;
      bp.frequency.setValueAtTime(3200, now); bp.frequency.exponentialRampToValueAtTime(900, now + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(0.5, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      src.connect(bp); bp.connect(g); g.connect(out); src.start(now); src.stop(now + dur);
    } else if (type === 'check') {
      // deux blips ascendants → validation
      [[880, 0], [1320, 0.09]].forEach(([f, dt]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sine'; o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, now + dt); g.gain.exponentialRampToValueAtTime(0.32, now + dt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.12);
        o.connect(g); g.connect(out); o.start(now + dt); o.stop(now + dt + 0.13);
      });
    } else if (type === 'error') {
      // buzz grave descendant → erreur
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'square'; o.frequency.setValueAtTime(220, now); o.frequency.exponentialRampToValueAtTime(90, now + 0.22);
      g.gain.setValueAtTime(0.28, now); g.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      o.connect(g); g.connect(out); o.start(now); o.stop(now + 0.27);
    } else if (type === 'throw' || type === 'swish') {
      // « L'esquive » : souffle qui monte puis retombe (lancer) / court (déplacement du candidat)
      const dur = type === 'throw' ? 0.42 : 0.16;
      const src = noiseSrc(dur), bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(type === 'throw' ? 500 : 1400, now);
      bp.frequency.exponentialRampToValueAtTime(type === 'throw' ? 2600 : 3200, now + dur * 0.55);
      bp.frequency.exponentialRampToValueAtTime(700, now + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(type === 'throw' ? 0.35 : 0.22, now + dur * 0.4);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(bp); bp.connect(g); g.connect(out); src.start(now); src.stop(now + dur);
    } else if (type === 'splat-egg' || type === 'splat-tomato' || type === 'splat-flour' || type === 'thud') {
      // impact : craquement de coquille / écrasement mouillé / nuage de farine / chute sur le décor
      const soft = type === 'thud', dur = type === 'splat-flour' ? 0.45 : 0.3;
      const src = noiseSrc(dur), f = ac.createBiquadFilter();
      f.type = type === 'splat-flour' ? 'highpass' : 'lowpass';
      f.frequency.setValueAtTime(type === 'splat-flour' ? 1800 : (type === 'splat-egg' ? 2600 : 1500), now);
      if (type !== 'splat-flour') f.frequency.exponentialRampToValueAtTime(260, now + dur);
      const g = ac.createGain(); g.gain.setValueAtTime(soft ? 0.18 : 0.55, now); g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      src.connect(f); f.connect(g); g.connect(out); src.start(now); src.stop(now + dur);
      if (type !== 'splat-flour') {   // « ploc » grave sous l'écrasement
        const o = ac.createOscillator(), og = ac.createGain();
        o.type = 'sine'; o.frequency.setValueAtTime(soft ? 180 : 140, now); o.frequency.exponentialRampToValueAtTime(55, now + 0.18);
        og.gain.setValueAtTime(soft ? 0.18 : 0.45, now); og.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        o.connect(og); og.connect(out); o.start(now); o.stop(now + 0.21);
      }
      if (type === 'splat-egg') {      // coquille qui casse
        const o = ac.createOscillator(), og = ac.createGain();
        o.type = 'square'; o.frequency.setValueAtTime(2400, now); o.frequency.exponentialRampToValueAtTime(900, now + 0.04);
        og.gain.setValueAtTime(0.12, now); og.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
        o.connect(og); og.connect(out); o.start(now); o.stop(now + 0.06);
      }
    } else if (type === 'gain') {
      // pièce : deux notes vives qui montent
      [[988, 0], [1480, 0.07], [1976, 0.14]].forEach(([fq, dt]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'triangle'; o.frequency.value = fq;
        g.gain.setValueAtTime(0.0001, now + dt); g.gain.exponentialRampToValueAtTime(0.22, now + dt + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.14);
        o.connect(g); g.connect(out); o.start(now + dt); o.stop(now + dt + 0.15);
      });
    } else if (type === 'loss') {
      // « wouin-wouin » descendant
      [[392, 0], [311, 0.16]].forEach(([fq, dt]) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = 'sawtooth'; o.frequency.setValueAtTime(fq, now + dt); o.frequency.exponentialRampToValueAtTime(fq * 0.82, now + dt + 0.15);
        const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1200;
        g.gain.setValueAtTime(0.0001, now + dt); g.gain.exponentialRampToValueAtTime(0.16, now + dt + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dt + 0.17);
        o.connect(lp); lp.connect(g); g.connect(out); o.start(now + dt); o.stop(now + dt + 0.18);
      });
    } else if (type === 'tick' || type === 'go') {
      const o = ac.createOscillator(), g = ac.createGain();
      o.type = 'sine'; o.frequency.value = type === 'go' ? 1046 : 660;
      g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(0.3, now + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + (type === 'go' ? 0.3 : 0.14));
      o.connect(g); g.connect(out); o.start(now); o.stop(now + 0.31);
    }
  }

  function runPosterGame() {
    const player = GameState.get().candidate;
    const enemies = candidates.filter(c => (c.img || c.photo) && normalizeId(c.id) !== normalizeId(player && player.id));
    const el = ensurePosterDom();
    const stage = el.querySelector('.mgp-stage');
    const fill  = el.querySelector('.mgp-timer-fill');
    const scoreNum = el.querySelector('.mgp-score-num');
    const timeNum = el.querySelector('.mgp-time-num');
    stage.innerHTML = POSTER_SCENE_HTML;   // décor + panneau neuf (sans restes d'affiches)
    const plate = stage.querySelector('.mgp-plate-n'); if (plate) plate.textContent = 1 + Math.floor(Math.random() * 12);
    el.classList.remove('low');
    scoreNum.textContent = '0';
    if (timeNum) timeNum.textContent = Math.round(POSTER_DURATION_MS / 1000);
    if (fill) fill.style.width = '100%';

    poster = {
      el, stage, fill, scoreNum, timeNum, player, enemies,
      N: dlgMult(),
      em: (GameState.getCampaignMode && GameState.getCampaignMode() === 'eclair') ? 10 : 1,
      score: 0, start: 0, raf: 0, over: false, current: null, started: false, combo: 0,
    };

    posterAudioCtx();     // débloque l'audio (déclenché par le tap "Démarrer")
    el.hidden = false;
    // Compte à rebours « Prêt… 3 · 2 · 1 · Partez ! » avant de lancer le chrono.
    posterCountdown(() => {
      if (!poster || poster.over) return;
      poster.started = true;
      poster.start = performance.now();
      poster.raf = requestAnimationFrame(posterTick);
      spawnPoster();
    });
  }

  function posterCountdown(done) {
    const el = poster && poster.el; if (!el) return done && done();
    const cd = el.querySelector('.mgp-countdown');
    const num = cd && cd.querySelector('.mgp-cd-num');
    const sub = cd && cd.querySelector('.mgp-cd-sub');
    if (!cd) return done && done();
    cd.hidden = false;
    const seq = ['3', '2', '1', L("PARTEZ !")];
    let i = 0;
    const step = () => {
      if (!poster || poster.over) { cd.hidden = true; return; }
      const val = seq[i];
      const go = (i === seq.length - 1);
      if (num) { num.textContent = val; num.classList.remove('cd-anim'); void num.offsetWidth; num.classList.add('cd-anim'); }
      if (sub) sub.textContent = go ? '' : L("Prêt…");
      if (go && cd) cd.classList.add('go');
      posterSound(go ? 'go' : 'tick');
      i++;
      if (i < seq.length) { setTimeout(step, 800); }
      else { setTimeout(() => { cd.hidden = true; cd.classList.remove('go'); done && done(); }, 550); }
    };
    step();
  }

  function posterTick(now) {
    if (!poster || poster.over || !poster.started) return;
    const elapsed = now - poster.start;
    const t = Math.min(1, elapsed / POSTER_DURATION_MS);
    if (poster.fill) poster.fill.style.width = (100 - t * 100) + '%';
    if (poster.timeNum) {
      const secs = Math.max(0, Math.ceil((POSTER_DURATION_MS - elapsed) / 1000));
      poster.timeNum.textContent = secs;
      if (poster.timeNum.parentElement) poster.timeNum.parentElement.classList.toggle('low', secs <= 5);
      poster.el.classList.toggle('low', secs <= 5);
    }
    if (t >= 1) { finishPosterGame(); return; }
    poster.raf = requestAnimationFrame(posterTick);
  }

  function spawnPoster() {
    if (!poster || poster.over) return;
    const isOwn = poster.enemies.length === 0 ? true : (Math.random() < POSTER_OWN_RATIO);
    const cand = isOwn ? poster.player : poster.enemies[Math.floor(Math.random() * poster.enemies.length)];
    const slogan = POSTER_SLOGANS[Math.floor(Math.random() * POSTER_SLOGANS.length)];
    const bg = isOwn ? (poster.player && poster.player.color) || '#4a86ff'
                     : POSTER_BG[Math.floor(Math.random() * POSTER_BG.length)];
    const card = document.createElement('div');
    card.className = 'mgp-card pop' + (isOwn ? ' own' : '');
    card.style.setProperty('--pbg', bg);
    // léger désaxage aléatoire → papier collé "à la main"
    card.style.setProperty('--ptilt', (Math.random() * 4 - 2).toFixed(2) + 'deg');
    card.innerHTML = L("{0}<span class=\"mgp-intent keep\">✓ GARDER</span><span class=\"mgp-intent rip\">✂️ ARRACHER</span>", [posterPaperHTML(cand, slogan, isOwn)]);
    card.dataset.own = isOwn ? '1' : '0';
    poster.stage.appendChild(card);
    // retire la classe "pop" (ondulation papier) une fois l'anim terminée
    setTimeout(() => card.classList.remove('pop'), 460);
    poster.current = card;
    wirePosterSwipe(card);
  }

  function wirePosterSwipe(card) {
    let sx = 0, sy = 0, dragging = false, id = null;
    const onDown = (e) => {
      if (!poster || poster.over || card.classList.contains('leaving')) return;
      dragging = true; id = e.pointerId; sx = e.clientX; sy = e.clientY;
      try { card.setPointerCapture(id); } catch (_) {}
      card.classList.add('dragging');
    };
    const onMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy, dist = Math.hypot(dx, dy);
      const keep = dx > 0 && Math.abs(Math.atan2(dy, dx) * 180 / Math.PI) < 32;
      const k = Math.min(1, dist / 120);
      card.classList.toggle('intent-keep', dist > 30 && keep);
      card.classList.toggle('intent-rip', dist > 30 && !keep);
      card.style.setProperty('--ik', k.toFixed(2));
      // en arrachant, le papier se tend et se plie un peu (le haut résiste, agrafé)
      card.style.transform = keep
        ? `translate(${dx}px, ${dy * 0.4}px) rotate(${dx * 0.05}deg)`
        : `translate(${dx * 0.85}px, ${dy * 0.85}px) rotate(${dx * 0.07}deg) skewX(${(-dx * 0.04).toFixed(1)}deg) scaleY(${(1 - k * 0.06).toFixed(3)})`;
    };
    const onUp = (e) => {
      if (!dragging) return;
      dragging = false;
      try { card.releasePointerCapture(id); } catch (_) {}
      card.classList.remove('dragging');
      const dx = e.clientX - sx, dy = e.clientY - sy;
      const dist = Math.hypot(dx, dy);
      if (dist < 55) {                                        // trop court → l'affiche se recolle
        card.classList.remove('intent-keep', 'intent-rip');
        card.animate([{ transform: card.style.transform || 'none' }, { transform: `rotate(var(--ptilt, 0deg))` }], { duration: 260, easing: 'cubic-bezier(.3,1.5,.5,1)' });
        card.style.transform = ''; return;
      }
      const angle = Math.abs(Math.atan2(dy, dx) * 180 / Math.PI);
      const isKeepGesture = (dx > 0 && angle < 32);            // glisse ~horizontale droite
      resolvePoster(card, isKeepGesture ? 'keep' : 'rip', dx, dy);
    };
    card.addEventListener('pointerdown', onDown);
    card.addEventListener('pointermove', onMove);
    card.addEventListener('pointerup', onUp);
    card.addEventListener('pointercancel', onUp);
  }

  function resolvePoster(card, action, dx, dy) {
    if (!poster || poster.over || card.classList.contains('leaving')) return;
    const isOwn = card.dataset.own === '1';
    const correct = isOwn ? (action === 'keep') : (action === 'rip');
    let delta = 0;
    if (!isOwn && action === 'rip') delta = 10 * poster.N;        // adverse arraché ✔
    else if (!correct)             delta = -20 * poster.N;        // geste inverse = erreur
    // (ta propre affiche gardée = 0)

    // Son : déchirure (arrachage correct), check (garde correcte), sinon erreur.
    if (correct) posterSound(action === 'rip' ? 'tear' : 'check');
    else posterSound('error');
    // Vibration : arrachage adverse = impact moyen ; mauvais geste = erreur.
    if (!isOwn && action === 'rip') window.GameHaptics?.medium();
    else if (!correct) window.GameHaptics?.error();

    poster.score += delta;
    if (poster.scoreNum) {
      poster.scoreNum.textContent = fmtNum(poster.score);
      poster.scoreNum.parentElement.classList.remove('bump'); void poster.scoreNum.offsetWidth;
      poster.scoreNum.parentElement.classList.add('bump');
    }
    floatPosterDelta(card, delta);
    posterCombo(correct);
    if (!correct) posterFlash();
    card.classList.add('leaving');
    card.style.pointerEvents = 'none';

    if (action === 'rip') tearPoster(card, dx, dy, isOwn);
    else {                                                        // garder → tampon, puis glisse à droite
      card.classList.remove('intent-keep', 'intent-rip');
      const st = document.createElement('span');
      st.className = 'mgp-stamp ' + (correct ? 'ok' : 'ko');
      st.textContent = correct ? L("✓ COLLÉE") : L("✗ ADVERSE");
      card.appendChild(st);
      card.animate(
        [{ transform: card.style.transform || 'translate(0,0)' }, { transform: card.style.transform || 'translate(0,0)', offset: .35 },
         { transform: 'translate(150%, 10%) rotate(16deg)', opacity: 0 }],
        { duration: 560, easing: 'cubic-bezier(.5,0,.3,1)' }
      ).onfinish = () => card.remove();
    }
    poster.current = null;
    if (!poster.over) setTimeout(spawnPoster, 90);
  }

  // Série de bons gestes : badge « ×N COMBO » qui grossit (visuel seulement).
  function posterCombo(ok) {
    if (!poster) return;
    poster.combo = ok ? poster.combo + 1 : 0;
    const b = poster.stage.querySelector('.mgp-combo'); if (!b) return;
    if (poster.combo >= 3) {
      b.hidden = false;
      b.querySelector('.mgp-combo-n').textContent = poster.combo;
      b.classList.toggle('hot', poster.combo >= 8);
      b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump');
    } else if (!ok && !b.hidden) {
      b.classList.add('broken'); setTimeout(() => { b.hidden = true; b.classList.remove('broken'); }, 420);
    } else b.hidden = true;
  }
  // Mauvais geste : flash rouge + secousse du panneau.
  function posterFlash() {
    if (!poster) return;
    const st = poster.stage;
    st.classList.remove('wrong'); void st.offsetWidth; st.classList.add('wrong');
  }
  // Reste d'affiche déchirée collé sur le panneau (s'accumule au fil de la partie).
  function posterScrap(color) {
    const box = poster && poster.stage.querySelector('.mgp-scraps'); if (!box) return;
    const sc = document.createElement('i');
    sc.className = 'mgp-scrap';
    const w = 12 + Math.random() * 16, h = 6 + Math.random() * 11;
    sc.style.cssText = `left:${(4 + Math.random() * 82).toFixed(0)}%;top:${(4 + Math.random() * 84).toFixed(0)}%;width:${w.toFixed(0)}%;height:${h.toFixed(0)}%;` +
      `--pbg:${color};transform:rotate(${(Math.random() * 30 - 15).toFixed(0)}deg)`;
    box.appendChild(sc);
    while (box.children.length > 14) box.firstChild.remove();
  }

  function tearPoster(card, gdx, gdy, isOwn) {
    const host = (poster && poster.el) || document.body;   // reste dans le cadre "téléphone"
    const hr = host.getBoundingClientRect();
    const r = card.getBoundingClientRect();
    const left = r.left - hr.left, top = r.top - hr.top;    // coords relatives au cadre
    // Ligne de déchirure EN DENTS DE SCIE (papier arraché), légèrement en biais.
    const leftClip  = 'polygon(0 0, 58% 0, 52% 12%, 60% 26%, 48% 40%, 57% 55%, 46% 70%, 55% 84%, 44% 100%, 0 100%)';
    const rightClip = 'polygon(58% 0, 100% 0, 100% 100%, 44% 100%, 55% 84%, 46% 70%, 57% 55%, 48% 40%, 60% 26%, 52% 12%)';
    const mk = (clip, tx, rot, curl) => {
      const c = card.cloneNode(true);
      c.classList.add('mgp-shard');
      c.classList.remove('pop', 'leaving', 'intent-keep', 'intent-rip');
      c.style.cssText += `position:absolute;left:${left}px;top:${top}px;width:${r.width}px;height:${r.height}px;margin:0;clip-path:${clip};`;
      host.appendChild(c);
      c.animate(
        [
          { transform: 'translate(0,0) rotate(0) scaleY(1)', opacity: 1, offset: 0 },
          { transform: `translate(${tx * .55}px, -30px) rotate(${rot * .55}deg) scaleY(${curl})`, opacity: 1, offset: .16 },  // arrachage RAPIDE
          { transform: `translate(${tx}px, 120vh) rotate(${rot * 1.6}deg) scaleY(${curl})`, opacity: 0, offset: 1 },         // chute
        ],
        { duration: 620, easing: 'cubic-bezier(.36,.06,.2,1)' }
      ).onfinish = () => c.remove();
    };
    // les morceaux partent dans le sens du geste
    const bias = Math.max(-1, Math.min(1, (gdx || 0) / 160));
    mk(leftClip,  -150 + bias * 90, -30 + bias * 10, .92);
    mk(rightClip,  160 + bias * 90,  34 + bias * 10, .88);
    // confettis de papier + un reste d'affiche qui reste collé au panneau
    const color = getComputedStyle(card).getPropertyValue('--pbg') || '#c0392b';
    for (let i = 0; i < 10; i++) {
      const bit = document.createElement('i');
      bit.className = 'mgp-bit';
      bit.style.cssText = `left:${left + r.width * (.25 + Math.random() * .5)}px;top:${top + r.height * (.15 + Math.random() * .7)}px;--pbg:${color};` +
        `width:${(6 + Math.random() * 12).toFixed(0)}px;height:${(4 + Math.random() * 9).toFixed(0)}px`;
      host.appendChild(bit);
      bit.animate([{ transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: `translate(${(Math.random() * 220 - 110 + (gdx || 0) * .4).toFixed(0)}px, ${(Math.random() * 120 + 160).toFixed(0)}px) rotate(${(Math.random() * 720 - 360).toFixed(0)}deg)`, opacity: 0 }],
        { duration: 700 + Math.random() * 400, easing: 'cubic-bezier(.2,.6,.4,1)' }).onfinish = () => bit.remove();
    }
    posterScrap(color);
    if (isOwn) posterScrap(color);
    card.remove();
  }

  function floatPosterDelta(card, delta) {
    const stage = poster && poster.stage; if (!stage) return;
    const s = document.createElement('div');
    s.className = 'mgp-float ' + (delta > 0 ? 'pos' : (delta < 0 ? 'neg' : 'zero'));
    s.textContent = delta === 0 ? '✓' : (delta > 0 ? '+' : '') + fmtNum(delta) + ' 👤';
    stage.appendChild(s);
    s.animate(
      [{ transform: 'translate(-50%, 0) scale(.8)', opacity: 0 }, { transform: 'translate(-50%, -18px) scale(1.1)', opacity: 1, offset: .3 }, { transform: 'translate(-50%, -74px) scale(1)', opacity: 0 }],
      { duration: 900, easing: 'cubic-bezier(.2,.7,.2,1)' }
    ).onfinish = () => s.remove();
  }

  function finishPosterGame() {
    if (!poster || poster.over) return;
    poster.over = true;
    if (poster.raf) cancelAnimationFrame(poster.raf);
    const el = poster.el;
    const S = poster.score, N = poster.N, em = poster.em;
    // Convertit le score (électeurs) en Δpopularité pour que endScenario affiche
    // EXACTEMENT S : electorsAmount(Δpop, N) = Δpop × N × ELECTOR_SCALE × em = S.
    const targetPop = S / (Math.max(1, N) * ELECTOR_SCALE * em);
    const before = GameState.get().popularity;
    GameState.applyDelta({ pop: targetPop, axis: 0 });
    dlg.popDelta = GameState.get().popularity - before;
    dlg.axisDelta = 0;
    dlg.answers = []; dlg.history = [];
    if (el) el.hidden = true;
    poster = null;
    endScenario();
  }

  /* =====================================================================
     MINI-JEU 2 — « Le grand discours »
     10 lignes : à chaque tour l'IA propose 3 phrases (forte / plate / gaffe),
     cohérentes avec les lignes déjà choisies et la phase (intro/dev/conclusion).
     Chaque choix modifie la popularité. À la fin, le candidat prononce le
     discours ; score < 0 → tomates, sinon → applaudissements.
     ===================================================================== */
  let discours = null;
  const DISCOURS_DELTA = { strong: 3, weak: -2, blunder: -4 };
  function discoursPhase(turn) { return turn < 2 ? 'intro' : (turn >= 8 ? 'conclusion' : 'dev'); }
  function shuffle3(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
  function fallbackDiscoursOptions(turn) {
    const p = discoursPhase(turn);
    if (p === 'intro') return shuffle3([
      { text: L("Chers amis, ce soir nous écrivons une nouvelle page de notre histoire."), quality: 'strong' },
      { text: L("Bonsoir à toutes et à tous, merci d'être venus si nombreux ce soir."), quality: 'weak' },
      { text: L("On m'a dit qu'il y aurait un buffet, alors faisons vite !"), quality: 'blunder' },
    ]);
    if (p === 'conclusion') return shuffle3([
      { text: L("Alors le jour J, levez-vous, venez nombreux, et rendons à cette ville sa fierté !"), quality: 'strong' },
      { text: L("Voilà, en gros, c'est à peu près tout ce que je voulais dire."), quality: 'weak' },
      { text: L("Et si je perds, promis, je pars vivre à l'étranger !"), quality: 'blunder' },
    ]);
    return shuffle3([
      { text: L("Car notre projet, c'est le talent récompensé et un public qui vibre à chaque instant."), quality: 'strong' },
      { text: L("Il faut, comment dire, faire des choses, plein de choses, vous voyez l'idée."), quality: 'weak' },
      { text: L("Je propose des billets gratuits ET des cachets doublés, c'est mathématique !"), quality: 'blunder' },
    ]);
  }

  function ensureDiscoursDom() {
    let el = document.getElementById('discours-game');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'discours-game';
    el.className = 'mg-discours';
    el.hidden = true;
    el.innerHTML =
      L("<div class=\"mgd-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quitter\">‹</button><div class=\"mgd-turn\">Ligne <span class=\"mgd-turn-num\">1</span>/10</div><div class=\"mgd-amb\" title=\"Ambiance de la salle\"><i class=\"mgd-amb-fill\"></i></div><div class=\"mgd-score\">👤 <span class=\"mgd-score-num\">0</span></div></div><div class=\"mgd-stage\"><div class=\"mgd-podium\"><div class=\"mgd-avatar\" id=\"mgd-avatar\"></div><div class=\"mgd-desk\"></div></div><div class=\"mgd-speech\" id=\"mgd-speech\"></div></div><div class=\"mgd-choices\" id=\"mgd-choices\"></div>");
    (document.getElementById('app') || document.body).appendChild(el);
    const quit = el.querySelector('.mg-quit'); if (quit) quit.addEventListener('click', openAbort);
    return el;
  }

  function setDiscoursAmb(v) {
    if (!discours) return;
    discours.amb = Math.max(3, Math.min(100, v));
    const fill = discours.el.querySelector('.mgd-amb-fill');
    if (fill) { fill.style.width = discours.amb + '%'; fill.style.background = `hsl(${Math.round(discours.amb * 1.2)}, 75%, 50%)`; }
  }
  function updateDiscoursScore() {
    if (!discours) return;
    const n = discours.el.querySelector('.mgd-score-num');
    const e = electorsAmount(discours.popDelta, dlgMult());
    if (n) { n.textContent = (discours.popDelta >= 0 ? '+' : '') + fmtNum(e); n.parentElement.classList.remove('bump'); void n.parentElement.offsetWidth; n.parentElement.classList.add('bump'); }
  }
  function appendSpeechLine(text, quality) {
    if (!discours) return;
    const sp = discours.el.querySelector('#mgd-speech');
    const line = document.createElement('p');
    line.className = 'mgd-line ' + quality;
    line.textContent = text;
    sp.appendChild(line);
    sp.scrollTop = sp.scrollHeight;
  }

  function startDiscoursRounds() {
    const candidate = GameState.get().candidate;
    const el = ensureDiscoursDom();
    discours = { el, topic: (dlg && dlg.topic) || '', lines: [], turn: 0, popDelta: 0, amb: 50, candidate, busy: false };
    el.querySelectorAll('.mgd-splat, .mgd-tomato, .mgd-clap').forEach(n => n.remove());   // nettoie une partie précédente
    const av = el.querySelector('#mgd-avatar');
    const hasImg = !!(candidate && (candidate.img || candidate.photo || candidate.id === 'custom'));
    av.className = 'mgd-avatar' + (hasImg ? ' has-candidate-img' : '');
    if (candidate && candidate.color) av.style.setProperty('--c-color', candidate.color);
    av.innerHTML = hasImg ? avatarMarkup(candidate) : ('<span class="mgd-emoji">' + ((candidate && candidate.face) || '🧑') + '</span>');
    el.querySelector('#mgd-speech').innerHTML = '';
    el.querySelector('.mgd-turn-num').textContent = '1';
    const sn = el.querySelector('.mgd-score-num'); if (sn) sn.textContent = '0';
    setDiscoursAmb(50);
    el.hidden = false;
    fetchDiscoursOptions();
  }

  async function fetchDiscoursOptions() {
    if (!discours || discours.busy) return;
    discours.busy = true;
    const box = discours.el.querySelector('#mgd-choices');
    box.innerHTML = L("<div class=\"mgd-loading\">✍️ {{Le:candidat}} cherche ses mots…</div>");
    let opts;
    try {
      // Garde-fou : si l'IA traîne ou ne répond pas (réseau/serveur), on ne reste
      // JAMAIS bloqué → au bout de 9 s on bascule sur des propositions de secours.
      opts = await AI.discoursLines({          // pas de timeout client (comme le débat)
        candidate: discours.candidate, topic: discours.topic,
        phase: discoursPhase(discours.turn), lineIndex: discours.turn,
        chosen: discours.lines.map(l => l.text),
      });
      if (!Array.isArray(opts) || opts.length < 3) throw new Error('bad');
    } catch (e) {
      console.warn('[Discours] options IA indisponibles → secours :', e && e.message);
      opts = fallbackDiscoursOptions(discours.turn);   // jamais bloquant
    }
    if (!discours) return;
    discours.busy = false;
    renderDiscoursOptions(shuffle3(opts).slice(0, 3));
  }

  function renderDiscoursOptions(opts) {
    if (!discours) return;
    const box = discours.el.querySelector('#mgd-choices');
    box.innerHTML = '';
    opts.forEach(o => {
      const b = document.createElement('button');
      b.className = 'mgd-choice';
      b.textContent = o.text;
      b.addEventListener('click', () => pickDiscoursOption(o), { once: true });
      box.appendChild(b);
    });
  }

  function pickDiscoursOption(o) {
    if (!discours || discours.busy) return;
    discours.busy = true;
    discours.el.querySelectorAll('.mgd-choice').forEach(b => { b.disabled = true; });
    const delta = (DISCOURS_DELTA[o.quality] != null) ? DISCOURS_DELTA[o.quality] : -2;
    const before = GameState.get().popularity;
    GameState.applyDelta({ pop: delta, axis: 0 });
    const real = GameState.get().popularity - before;
    discours.popDelta += real;
    discours.lines.push({ text: o.text, quality: o.quality, delta: real });
    appendSpeechLine(o.text, o.quality);
    updateDiscoursScore();
    setDiscoursAmb(discours.amb + delta * 4);
    posterSound(delta > 0 ? 'check' : 'error');   // réutilise les sons du mini-jeu
    discours.turn++;
    discours.el.querySelector('.mgd-turn-num').textContent = Math.min(discours.turn + 1, 10);
    discours.busy = false;
    if (discours.turn >= 10) reciteDiscours();
    else fetchDiscoursOptions();
  }

  function reciteDiscours() {
    if (!discours) return;
    const box = discours.el.querySelector('#mgd-choices');
    box.innerHTML = L("<div class=\"mgd-loading\">🎤 Le grand final…</div>");
    const sp = discours.el.querySelector('#mgd-speech');
    const av = discours.el.querySelector('#mgd-avatar');
    const lineEls = Array.from(discours.el.querySelectorAll('.mgd-line'));
    const texts = lineEls.map(l => l.textContent);
    lineEls.forEach(l => { l.textContent = ''; });   // on réécrit le discours ligne par ligne
    av.classList.add('talking');
    let li = 0;
    // Machine à écrire + son de frappe (comme les débats) pour chaque ligne.
    const typeOne = (el, text, done) => {
      let i = 0; const speed = text.length > 90 ? 14 : 22;
      el.classList.add('reciting');
      try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) {}
      const iv = setInterval(() => {
        if (!discours) { clearInterval(iv); return; }
        el.textContent = text.slice(0, ++i);
        if (window.GameAudio && i % 2 === 0) GameAudio.playType();
        if (i % 3 === 0) window.GameHaptics?.tick();   // petites secousses pendant la récitation
        if (sp) sp.scrollTop = sp.scrollHeight;
        if (i >= text.length) { clearInterval(iv); done(); }
      }, speed);
    };
    const next = () => {
      if (!discours) return;
      if (li > 0 && lineEls[li - 1]) lineEls[li - 1].classList.remove('reciting');
      if (li >= lineEls.length) { av.classList.remove('talking'); return discoursVerdict(); }
      typeOne(lineEls[li], texts[li] || '', () => { li++; setTimeout(next, 240); });
    };
    next();
  }

  function discoursVerdict() {
    if (!discours) return;
    const av = discours.el.querySelector('#mgd-avatar');
    const bad = discours.popDelta < 0;    // seuil simple
    if (bad) { throwTomatoes(av); window.GameHaptics?.error(); }
    else { applaudDiscours(av); window.GameHaptics?.success(); }
    setTimeout(finishDiscours, 1900);
  }

  function throwTomatoes(av) {
    if (!av) return;
    posterSound('error');
    const host = (discours && discours.el) || document.body;
    const hr = host.getBoundingClientRect(), r = av.getBoundingClientRect();
    const cx = r.left - hr.left + r.width / 2, cy = r.top - hr.top + r.height / 2;
    av.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 300, iterations: 3 });
    for (let k = 0; k < 8; k++) {
      const t = document.createElement('div');
      t.className = 'mgd-tomato'; t.textContent = '🍅';
      const fromX = (Math.random() * r.width) + (r.left - hr.left);
      t.style.left = fromX + 'px'; t.style.top = (hr.height + 20) + 'px';
      host.appendChild(t);
      const tx = cx - fromX + (Math.random() * 60 - 30), ty = cy - hr.height - 20 + (Math.random() * 50 - 25);
      t.animate(
        [{ transform: 'translate(0,0) scale(1)', opacity: 1, offset: 0 },
         { transform: `translate(${tx}px, ${ty}px) scale(1.1)`, opacity: 1, offset: .6 },
         { transform: `translate(${tx}px, ${ty}px) scale(1.6)`, opacity: 0, offset: 1 }],
        { duration: 620 + Math.random() * 200, easing: 'cubic-bezier(.4,0,.6,1)', delay: k * 70 }
      ).onfinish = () => t.remove();
      // Trace de tomate écrasée (éclaboussure CSS organique) qui RESTE sur l'écran.
      setTimeout(() => {
        if (!discours) return;
        const s = document.createElement('div');
        s.className = 'mgd-splat';
        const sz = 46 + Math.random() * 42;
        s.style.width = sz + 'px'; s.style.height = sz + 'px';
        s.style.left = (cx + Math.random() * 74 - 37) + 'px';
        s.style.top  = (cy + Math.random() * 74 - 37) + 'px';
        const rot = (Math.random() * 360).toFixed(0) + 'deg';
        host.appendChild(s);
        s.animate(
          [{ transform: `translate(-50%,-50%) rotate(${rot}) scale(.15)`, opacity: 0 },
           { transform: `translate(-50%,-50%) rotate(${rot}) scale(1.18)`, opacity: 1, offset: .55 },
           { transform: `translate(-50%,-50%) rotate(${rot}) scale(1)`, opacity: 1 }],
          { duration: 300, easing: 'cubic-bezier(.3,1.5,.5,1)', fill: 'forwards' }
        );
      }, k * 70 + 460);
    }
  }
  function applaudDiscours(av) {
    posterSound('check');
    if (av) av.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.08)' }, { transform: 'scale(1)' }], { duration: 500, iterations: 2 });
    const host = (discours && discours.el) || document.body;
    const hr = host.getBoundingClientRect();
    const cx = hr.width / 2, cy = hr.height * 0.42;
    for (let k = 0; k < 18; k++) {
      const s = document.createElement('div');
      s.className = 'mgd-clap'; s.textContent = Math.random() < .5 ? '👏' : '🎉';
      s.style.left = cx + 'px'; s.style.top = cy + 'px';
      host.appendChild(s);
      const ang = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 140;
      const tx = Math.cos(ang) * dist, ty = Math.sin(ang) * dist - 40;
      s.animate(
        [{ transform: 'translate(-50%,-50%) scale(.5)', opacity: 0, offset: 0 },
         { transform: `translate(calc(-50% + ${tx * .5}px), calc(-50% + ${ty * .5}px)) scale(1.2)`, opacity: 1, offset: .3 },
         { transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(1)`, opacity: 0, offset: 1 }],
        { duration: 1000 + Math.random() * 400, easing: 'cubic-bezier(.2,.7,.2,1)', delay: k * 35 }
      ).onfinish = () => s.remove();
    }
  }

  function finishDiscours() {
    if (!discours) return;
    dlg.popDelta = discours.popDelta; dlg.axisDelta = 0;
    dlg.answers = discours.lines.map(l => ({ content: l.text, delta: l.delta }));
    dlg.history = [];
    const el = discours.el;
    discours = null;
    if (el) el.hidden = true;
    endScenario();
  }

  /* =====================================================================
     MINI-JEU 3 — « ClashApp » (parodie de réseau social)
     5 posts provocateurs de rivaux → tu réponds en 140 caractères, l'IA juge
     la répartie (drôle/percutante) → électeurs. Auteurs = candidats à image.
     Bandeau parodie permanent. Même pipeline que les autres (endScenario).
     ===================================================================== */
  let clash = null;
  const CLASH_ROUNDS = 5;
  const CLASH_BIRD = '<svg viewBox="0 0 24 24" class="mgc-bird" aria-hidden="true"><path fill="currentColor" d="M4 12a8 8 0 0 1 16 0c0 1.7-.5 3.2-1.5 4.4L20 19.5l-3.3-1.1c-1.4.7-3 1.1-4.7 1.1A8 8 0 0 1 4 12z"/><circle cx="13.6" cy="10.4" r="1.25" fill="#fff"/><path fill="#ffb02e" d="M17.6 11.4l3.4-.9-2.8 2.4z"/></svg>';
  // Attaques de secours (visent notre candidat) — {name} remplacé au rendu.
  const CLASH_FALLBACK_POSTS = ((MG.twitter || {}).fallbackPosts || []).length ? MG.twitter.fallbackPosts : [L("{name} ? Pas convaincu. #Bof")];
  function shuffleArr(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // Choisit le texte du post en évitant tout doublon dans la partie (IA prioritaire,
  // sinon file de secours mélangée, avec le nom du candidat injecté).
  function pickClashPost(aiText) {
    const norm = s => String(s || '').trim().toLowerCase();
    const used = (clash && clash.usedPosts) || [];
    if (aiText && !used.some(u => norm(u) === norm(aiText))) return aiText;
    const meName = (clash && clash.player && clash.player.name) || L("l'adversaire");
    for (let tries = 0; tries < CLASH_FALLBACK_POSTS.length + 1; tries++) {
      if (!clash.fbQueue || !clash.fbQueue.length) clash.fbQueue = shuffleArr(CLASH_FALLBACK_POSTS.slice());
      const cand = clash.fbQueue.shift().replace(/\{name\}/g, meName);
      if (!used.some(u => norm(u) === norm(cand))) return cand;
    }
    return aiText || CLASH_FALLBACK_POSTS[0].replace(/\{name\}/g, meName);
  }
  function clashHandle(name) {
    return '@' + String(name || 'candidat').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '').slice(0, 16);
  }
  function clashNum(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    if (n >= 1000) { const k = n / 1000; return (k >= 10 ? Math.round(k) : k.toFixed(1).replace('.0', '')) + 'k'; }
    return String(n);
  }
  // Met en bleu la mention du candidat visé (« @Nom ») et les autres @pseudos.
  function clashLinkify(rawText, name) {
    let text = String(rawText || '');
    if (name) {
      const escRe = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp('@?' + escRe, 'g'), '' + name + '');   // force un @Nom
    }
    text = text.replace(/@([\p{L}0-9_]{2,})/gu, '$1');                       // autres @pseudos
    return escapeHtml(text)
      .replace(//g, '<span class="mgc-mention">@')
      .replace(//g, '</span>');
  }
  function clashAvatarHTML(c) {
    if (c && c.img)   return `<img class="mgc-ava-img" draggable="false" src="theme/assets/portraits/${c.img}0.png" alt="">`;
    if (c && c.photo) return `<img class="mgc-ava-img" draggable="false" src="${escapeHtml(c.photo)}" alt="">`;
    return `<span class="mgc-ava-emoji">${(c && c.face) || '🧑'}</span>`;
  }

  function ensureClashDom() {
    let el = document.getElementById('clash-game');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'clash-game';
    el.className = 'mg-clash';
    el.hidden = true;
    el.innerHTML =
      L("<div class=\"mgc-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quitter\">‹</button><div class=\"mgc-brand\">{0}<span>Piaf</span></div><div class=\"mgc-round\">Post <span class=\"mgc-round-num\">1</span>/{1}</div><div class=\"mgc-score\">👤 <span class=\"mgc-score-num\">0</span></div></div><div class=\"mgc-feed\" id=\"mgc-feed\"></div><div class=\"mgc-composer\"><textarea id=\"mgc-input\" class=\"mgc-input\" maxlength=\"140\" placeholder=\"Réponds du tac au tac…\" rows=\"2\"></textarea><div class=\"mgc-composer-bar\"><span class=\"mgc-count\">0/140</span><button class=\"mgc-send\" id=\"mgc-send\" type=\"button\">Répondre</button></div></div>", [CLASH_BIRD, CLASH_ROUNDS]);
    (document.getElementById('app') || document.body).appendChild(el);
    const input = el.querySelector('#mgc-input');
    const count = el.querySelector('.mgc-count');
    input.addEventListener('input', () => { count.textContent = input.value.length + '/140'; });
    el.querySelector('#mgc-send').addEventListener('click', sendClashReply);
    const quit = el.querySelector('.mg-quit'); if (quit) quit.addEventListener('click', openAbort);
    // Clavier mobile : on ajuste l'overlay à la zone visible (visualViewport) pour que
    // le champ reste au-dessus du clavier SANS pousser/cacher le post au-dessus.
    input.addEventListener('focus', () => setTimeout(clashFitViewport, 120));
    input.addEventListener('blur', () => setTimeout(clashResetViewport, 120));
    const vv = window.visualViewport;
    if (vv && !ensureClashDom._vvBound) {
      ensureClashDom._vvBound = true;
      vv.addEventListener('resize', clashFitViewport);
      vv.addEventListener('scroll', clashFitViewport);
    }
    return el;
  }
  // Ajuste l'overlay ClashApp à la hauteur réellement visible (au-dessus du clavier).
  function clashFitViewport() {
    const el = document.getElementById('clash-game');
    if (!el || el.hidden) return;
    const vv = window.visualViewport;
    if (!vv) return;
    el.style.top = Math.round(vv.offsetTop) + 'px';
    el.style.bottom = 'auto';
    el.style.height = Math.round(vv.height) + 'px';
  }
  function clashResetViewport() {
    const el = document.getElementById('clash-game');
    if (!el) return;
    el.style.top = ''; el.style.bottom = ''; el.style.height = '';
  }

  // Figures historiques exclues de ClashApp (pas de clash irrespectueux).
  const CLASH_EXCLUDE = candidates.filter(c => c.exclusive).map(c => normalizeId(c.id));   // personnages Premium+ : pas de rivaux sur ClashApp
  function runClashGame() {
    const player = GameState.get().candidate;
    const enemies = candidates.filter(c =>
      (c.img || c.photo) &&
      normalizeId(c.id) !== normalizeId(player && player.id) &&
      CLASH_EXCLUDE.indexOf(normalizeId(c.id)) === -1);
    const el = ensureClashDom();
    el.querySelector('#mgc-feed').innerHTML = '';
    el.querySelector('.mgc-score-num').textContent = '0';
    clash = {
      el, player, enemies, round: 0, popDelta: 0, busy: false,
      N: dlgMult(),
      post: '', author: null,
      usedPosts: [],                                   // anti-doublons
      fbQueue: shuffleArr(CLASH_FALLBACK_POSTS.slice()),
      topics: pickClashTopics(CLASH_ROUNDS),           // 5 thèmes distincts
      memory: (window.GameState && GameState.getMemory) ? GameState.getMemory() : [],   // carnet de campagne
    };
    loadNewsTopics();
    el.hidden = false;
    clashResetViewport();   // repart d'une hauteur pleine (styles clavier éventuels nettoyés)
    nextClashRound();
  }

  // Choisit n thèmes DISTINCTS pour la partie (évite 2 fois le même sujet).
  function pickClashTopics(n) {
    const scTopics = (dlg && dlg.scenario && Array.isArray(dlg.scenario.topics)) ? dlg.scenario.topics : [];
    let pool = (gameNewsTopics && gameNewsTopics.length) ? gameNewsTopics.slice() : SUGGESTED_TOPICS.concat(scTopics);
    pool = Array.from(new Set(pool.filter(Boolean).map(String)));
    shuffleArr(pool);
    const out = pool.slice(0, n);
    while (out.length < n) out.push(randomGameTopic() || '');   // filet si le pool est trop petit
    return out;
  }

  function updateClashScore() {
    if (!clash) return;
    const n = clash.el.querySelector('.mgc-score-num');
    const e = electorsAmount(clash.popDelta, dlgMult());
    if (n) { n.textContent = (clash.popDelta >= 0 ? '+' : '') + fmtNum(e); n.parentElement.classList.remove('bump'); void n.parentElement.offsetWidth; n.parentElement.classList.add('bump'); }
  }

  function nextClashRound() {
    if (!clash) return;
    if (clash.round >= CLASH_ROUNDS) return finishClash();
    clash.el.querySelector('.mgc-round-num').textContent = clash.round + 1;
    fetchClashPost();
  }

  async function fetchClashPost() {
    if (!clash) return;
    clash.busy = true;
    const feed = clash.el.querySelector('#mgc-feed');
    const author = clash.enemies.length ? clash.enemies[Math.floor(Math.random() * clash.enemies.length)]
                                        : { name: L("Un rival"), face: '🧑' };
    clash.author = author;
    // Un thème DIFFÉRENT à chaque tour (pas deux fois le même sur les 5 posts).
    const topic = (clash.topics && clash.topics[clash.round]) || randomGameTopic() || '';
    feed.innerHTML = L("<div class=\"mgc-loading\">🐦 Nouveau post…</div>");
    setClashComposerEnabled(false);
    let aiText = null;
    try {
      // Posts 2 et 4 : le rival attaque une déclaration PRÉCISE du carnet de campagne
      // (notes ajoutées par le joueur ✎ en priorité), les autres restent sur l'actu.
      let focus = '';
      if ((clash.round === 1 || clash.round === 3) && Array.isArray(clash.memory) && clash.memory.length) {
        const used = clash.usedFocus || (clash.usedFocus = []);
        const mine = clash.memory.filter(m => String(m).indexOf('✎ ') === 0 && used.indexOf(m) === -1);
        const rest = clash.memory.filter(m => used.indexOf(m) === -1);
        const pool = mine.length ? mine : rest;
        if (pool.length) { focus = pool[Math.floor(Math.random() * pool.length)]; used.push(focus); }
      }
      aiText = await AI.clashPost({ author, topic, target: clash.player, memory: clash.memory, focus });   // pas de timeout client
    } catch (e) { aiText = null; console.warn('[ClashApp] post IA indisponible → secours :', e && e.message); }
    if (!clash) return;
    const text = pickClashPost(aiText);   // garantit un texte NON répété (IA ou secours)
    clash.usedPosts.push(text);
    clash.post = text;
    renderClashPost(author, text);
    clash.busy = false;
    setClashComposerEnabled(true);
  }

  function renderClashPost(author, text) {
    if (!clash) return;
    const feed = clash.el.querySelector('#mgc-feed');
    const likes = 200 + Math.floor(Math.random() * 40000);
    const rts = Math.floor(likes * (0.2 + Math.random() * 0.4));
    const rep = Math.floor(likes * (0.1 + Math.random() * 0.2));
    const views = likes * (8 + Math.floor(Math.random() * 30));
    feed.innerHTML =
      '<article class="mgc-post">' +
        '<div class="mgc-post-head">' +
          '<div class="mgc-ava' + (author && (author.img || author.photo) ? ' has-img' : '') + '">' + clashAvatarHTML(author) + '</div>' +
          '<div class="mgc-id"><span class="mgc-name">' + escapeHtml(author.name || 'Rival') + '</span>' +
            '<span class="mgc-handle">' + clashHandle(author.name) + ' · ' + (1 + Math.floor(Math.random() * 5)) + 'h</span></div>' +
          '<span class="mgc-verified">🔵</span>' +
        '</div>' +
        '<div class="mgc-text">' + clashLinkify(text, clash.player && clash.player.name) + '</div>' +
        '<div class="mgc-metrics"><span>💬 ' + clashNum(rep) + '</span><span>🔁 ' + clashNum(rts) + '</span><span>❤️ ' + clashNum(likes) + '</span><span>👁️ ' + clashNum(views) + '</span></div>' +
      '</article>';
    const input = clash.el.querySelector('#mgc-input');
    const count = clash.el.querySelector('.mgc-count');
    if (input) { input.value = ''; }
    if (count) count.textContent = '0/140';
    if (input) setTimeout(() => { try { input.focus(); } catch (e) {} }, 80);
  }

  function setClashComposerEnabled(on) {
    if (!clash) return;
    const input = clash.el.querySelector('#mgc-input');
    const btn = clash.el.querySelector('#mgc-send');
    if (input) input.disabled = !on;
    if (btn) { btn.disabled = !on; btn.textContent = on ? L("Répondre") : '…'; }
  }

  async function sendClashReply() {
    if (!clash || clash.busy) return;
    const input = clash.el.querySelector('#mgc-input');
    const reply = (input && input.value || '').trim();
    if (reply.length < 2) { if (input) input.focus(); return; }
    clash.busy = true;
    setClashComposerEnabled(false);
    let res;
    try {
      res = await AI.clashJudge({ post: clash.post, reply, candidate: clash.player });   // pas de timeout client
    } catch (e) {
      console.warn('[ClashApp] jugement IA indisponible → secours :', e && e.message);
      // Secours (IA indisponible) : on récompense toujours une vraie répartie.
      const fbPop = Math.min(5, 1 + Math.floor(reply.length / 22));   // +1 à +5
      res = { pop: fbPop, likes: 60 + reply.length * (8 + Math.floor(Math.random() * 20)), verdict: L("Répartie envoyée !") };
    }
    if (!clash) return;
    const delta = Math.max(-2, Math.min(7, Math.round(Number(res.pop) || 0)));   // pertes plafonnées à -2
    const before = GameState.get().popularity;
    GameState.applyDelta({ pop: delta, axis: 0 });
    const real = GameState.get().popularity - before;
    clash.popDelta += real;
    appendClashReply(reply, res.likes || 0, res.verdict || '', delta);
    clashFloat(delta);
    updateClashScore();
    posterSound(delta > 0 ? 'check' : (delta < 0 ? 'error' : 'check'));
    if (delta > 0) window.GameHaptics?.success(); else if (delta < 0) window.GameHaptics?.error();   // réponse jugée
    clash.round++;
    clash.busy = false;
    setTimeout(nextClashRound, 1900);
  }

  function appendClashReply(reply, likes, verdict, delta) {
    if (!clash) return;
    const feed = clash.el.querySelector('#mgc-feed');
    const p = clash.player;
    const art = document.createElement('article');
    art.className = 'mgc-post mgc-reply-post ' + (delta > 0 ? 'good' : (delta < 0 ? 'bad' : 'neutral'));
    art.innerHTML =
      L("<div class=\"mgc-thread\">↳ Ta réponse</div>") +
      '<div class="mgc-post-head">' +
        '<div class="mgc-ava' + (p && (p.img || p.photo || p.id === 'custom') ? ' has-img' : '') + '">' + clashAvatarHTML(p) + '</div>' +
        '<div class="mgc-id"><span class="mgc-name">' + escapeHtml((p && p.name) || L("Toi")) + '</span>' +
          '<span class="mgc-handle">' + clashHandle(p && p.name) + L(" · à l'instant</span></div>") +
      '</div>' +
      '<div class="mgc-text">' + escapeHtml(reply) + '</div>' +
      '<div class="mgc-metrics"><span class="mgc-likes-live">❤️ ' + clashNum(likes) + '</span></div>' +
      (verdict ? '<div class="mgc-verdict">' + escapeHtml(verdict) + '</div>' : '');
    feed.appendChild(art);
    feed.scrollTop = feed.scrollHeight;
  }

  function clashFloat(delta) {
    if (!clash) return;
    const feed = clash.el.querySelector('#mgc-feed');
    const s = document.createElement('div');
    s.className = 'mgc-float ' + (delta > 0 ? 'pos' : (delta < 0 ? 'neg' : 'zero'));
    s.textContent = delta === 0 ? '±0' : (electorsAmount(delta, dlgMult()) >= 0 ? '+' : '') + fmtNum(electorsAmount(delta, dlgMult())) + ' 👤';
    clash.el.appendChild(s);
    s.animate(
      [{ transform: 'translate(-50%, 0) scale(.8)', opacity: 0 }, { transform: 'translate(-50%, -26px) scale(1.1)', opacity: 1, offset: .3 }, { transform: 'translate(-50%, -90px) scale(1)', opacity: 0 }],
      { duration: 1000, easing: 'cubic-bezier(.2,.7,.2,1)' }
    ).onfinish = () => s.remove();
  }

  function finishClash() {
    if (!clash) return;
    dlg.popDelta = clash.popDelta; dlg.axisDelta = 0;
    dlg.answers = []; dlg.history = [];
    const el = clash.el;
    clash = null;
    if (el) el.hidden = true;
    endScenario();
  }

  /* ---------------------------------------------------------------
     MINI-JEU 4 — « La manif » (pancarte en carton)
     5 tours : une cause tirée de l'actu → le joueur défile POUR ou CONTRE,
     écrit un slogan (100 car. max, 60 s) et colle 1-2 autocollants qu'il
     glisse sur le carton. Puis la foule brandit des dizaines de copies de
     sa pancarte et l'IA juge le slogan (gain / perte d'électeurs).
     --------------------------------------------------------------- */
  let manif = null;
  const MANIF_ROUNDS = 5;
  const MANIF_SECONDS = 60;
  const MANIF_MAX_CHARS = 100;
  const MANIF_MAX_STICKERS = 2;
  const MANIF_STICKERS = ((MG.manif || {}).stickers || []).length ? MG.manif.stickers : ['✊', '📢', '🔥', '❤️'];
  const MANIF_BOARD_COLORS = (SKM.boardColors && SKM.boardColors.length) ? SKM.boardColors : ['#c9a36b', '#f3efe6', '#f7d154', '#f49ac1', '#9be29b', '#8ecae6', '#f6a15b', '#d9c2f0'];
  const MANIF_INKS = (SKM.inks && SKM.inks.length) ? SKM.inks : ['#1b1b1f', '#1b1b1f', '#1b1b1f', '#b3261e', '#1e4fa3'];
  const MANIF_FALLBACK_CAUSES = ((MG.manif || {}).fallbackCauses || []).length ? MG.manif.fallbackCauses : [L("le prix du pain")];
  // Taille du texte selon sa longueur (carton de 280 × 180).
  function manifFontSize(len) {
    if (len <= 12) return 34;
    if (len <= 26) return 28;
    if (len <= 45) return 23;
    if (len <= 70) return 19;
    return 16;
  }
  // Pancarte (copie, non éditable) : texte + autocollants aux mêmes positions (%).
  function manifSignHTML(text, stickers, color, ink) {
    const st = (stickers || []).map(s =>
      '<span class="mgm-sticker" style="left:' + s.x + '%;top:' + s.y + '%;--r:' + s.r + 'deg">' + s.e + '</span>').join('');
    return '<div class="mgm-board" style="--board:' + (color || MANIF_BOARD_COLORS[0]) + ';--ink:' + (ink || '#1b1b1f') + '">' +
      '<div class="mgm-board-text" style="font-size:' + manifFontSize(String(text || '').length) + 'px">' + escapeHtml(text || '') + '</div>' +
      st + '</div>';
  }

  function ensureManifDom() {
    let el = document.getElementById('manif-game');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'manif-game';
    el.className = 'mg-manif';
    el.hidden = true;
    el.innerHTML =
      L("<div class=\"mgm-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quitter\">‹</button><div class=\"mgm-brand\">✊ La manif</div><div class=\"mgm-round\">Tour <span class=\"mgm-round-num\">1</span>/{0}</div><div class=\"mgm-score\">👤 <span class=\"mgm-score-num\">0</span></div></div><div class=\"mgm-stage\" id=\"mgm-stage\"></div>", [MANIF_ROUNDS]);
    (document.getElementById('app') || document.body).appendChild(el);
    el.querySelector('.mg-quit').addEventListener('click', openAbort);
    const vv = window.visualViewport;
    if (vv && !ensureManifDom._vvBound) {
      ensureManifDom._vvBound = true;
      vv.addEventListener('resize', manifFitViewport);
      vv.addEventListener('scroll', manifFitViewport);
    }
    return el;
  }
  // Clavier mobile : l'overlay suit la zone visible pour garder le carton à l'écran.
  function manifFitViewport() {
    const el = document.getElementById('manif-game');
    if (!el || el.hidden) return;
    const vv = window.visualViewport;
    if (!vv) return;
    const kb = window.innerHeight - vv.height > 120;
    el.classList.toggle('kb-open', kb);
    if (kb) { el.style.top = Math.round(vv.offsetTop) + 'px'; el.style.bottom = 'auto'; el.style.height = Math.round(vv.height) + 'px'; }
    else { el.style.top = ''; el.style.bottom = ''; el.style.height = ''; }
  }

  // Causes déjà jouées (par appareil) → jamais deux manifs sur les mêmes causes.
  const MANIF_RECENT_KEY = 'manif_recent_causes';
  function manifRecentCauses() {
    try { const a = JSON.parse(localStorage.getItem(MANIF_RECENT_KEY) || '[]'); return Array.isArray(a) ? a.slice(-30) : []; } catch (_) { return []; }
  }
  function manifRememberCauses(list) {
    try { localStorage.setItem(MANIF_RECENT_KEY, JSON.stringify(manifRecentCauses().concat(list).slice(-30))); } catch (_) {}
  }

  async function runManifGame() {
    const el = ensureManifDom();
    el.querySelector('.mgm-score-num').textContent = '0';
    el.querySelector('.mgm-round-num').textContent = '1';
    manif = {
      el, player: GameState.get().candidate, round: 0, popDelta: 0,
      causes: null, side: null, stickers: [], timer: null, busy: false, answers: [],
    };
    el.hidden = false;
    manifFitViewport();
    const stage = el.querySelector('#mgm-stage');
    stage.innerHTML = L("<div class=\"mgm-loading\"><div class=\"mgm-loading-ico\">📣</div>Les syndicats préparent le cortège…</div>");
    const me = manif;
    if (!gameNewsTopics.length) await loadNewsTopics();
    const recent = manifRecentCauses();
    let causes = null;
    try { causes = await AI.manifCauses(shuffleArr(gameNewsTopics.slice()), recent); }   // ordre mélangé → autres sujets en tête
    catch (e) { console.warn('[Manif] causes IA indisponibles → secours :', e && e.message); }
    if (manif !== me) return;   // quitté pendant le chargement
    const norm = c => String(c).toLowerCase().trim();
    const fresh = MANIF_FALLBACK_CAUSES.filter(c => recent.map(norm).indexOf(norm(c)) === -1);
    const fb = shuffleArr((fresh.length >= MANIF_ROUNDS ? fresh : MANIF_FALLBACK_CAUSES).slice());
    manif.causes = (causes && causes.length >= MANIF_ROUNDS) ? causes.slice(0, MANIF_ROUNDS) : fb.slice(0, MANIF_ROUNDS);
    manifRememberCauses(manif.causes);
    nextManifRound();
  }

  function updateManifScore() {
    if (!manif) return;
    const n = manif.el.querySelector('.mgm-score-num');
    const e = electorsAmount(manif.popDelta, dlgMult());
    if (n) { n.textContent = (manif.popDelta >= 0 ? '+' : '') + fmtNum(e); n.parentElement.classList.remove('bump'); void n.parentElement.offsetWidth; n.parentElement.classList.add('bump'); }
  }

  function nextManifRound() {
    if (!manif) return;
    if (manif.round >= MANIF_ROUNDS) return finishManif();
    manif.el.querySelector('.mgm-round-num').textContent = manif.round + 1;
    manif.side = null; manif.stickers = [];
    const cause = manif.causes[manif.round];
    const stage = manif.el.querySelector('#mgm-stage');
    stage.innerHTML =
      L("<div class=\"mgm-cause\"><div class=\"mgm-cause-kicker\">📣 Appel à manifester</div><div class=\"mgm-cause-text\">«&nbsp;{0}&nbsp;»</div><div class=\"mgm-cause-q\">Tu défiles pour ou contre&nbsp;?</div><div class=\"mgm-sides\"><button type=\"button\" class=\"mgm-side pour\" data-side=\"pour\"><span>✊</span>POUR</button><button type=\"button\" class=\"mgm-side contre\" data-side=\"contre\"><span>✋</span>CONTRE</button></div></div>", [escapeHtml(cause)]);
    stage.querySelectorAll('.mgm-side').forEach(b => b.addEventListener('click', () => {
      if (!manif || manif.side) return;
      manif.side = b.dataset.side;
      window.GameHaptics?.light();
      openManifEditor();
    }));
  }

  function openManifEditor() {
    if (!manif) return;
    const cause = manif.causes[manif.round];
    const stage = manif.el.querySelector('#mgm-stage');
    stage.innerHTML =
      '<div class="mgm-edit">' +
        '<div class="mgm-edit-head">' +
          '<span class="mgm-side-chip ' + manif.side + '">' + (manif.side === 'pour' ? L("✊ POUR") : L("✋ CONTRE")) + '</span>' +
          '<span class="mgm-edit-cause">' + escapeHtml(cause) + '</span>' +
          '<span class="mgm-timer-num">' + MANIF_SECONDS + '</span>' +
        '</div>' +
        '<div class="mgm-timer"><div class="mgm-timer-bar"></div></div>' +
        '<div class="mgm-edit-board-wrap">' +
          '<div class="mgm-board mgm-board-edit" id="mgm-board-edit">' +
            '<textarea class="mgm-input" id="mgm-input" rows="1" maxlength="' + MANIF_MAX_CHARS + L("\" placeholder=\"Écris ton slogan…\" autocomplete=\"off\" autocorrect=\"off\" spellcheck=\"false\"></textarea>") +
          '</div>' +
          '<div class="mgm-stick"></div>' +
        '</div>' +
        L("<div class=\"mgm-palette-label\">Autocollants <small>(2 max · glisse-les sur le carton)</small></div>") +
        '<div class="mgm-palette">' + MANIF_STICKERS.map(e => '<button type="button" class="mgm-pal" data-e="' + e + '">' + e + '</button>').join('') + '</div>' +
        '<div class="mgm-edit-bar"><span class="mgm-count">0/' + MANIF_MAX_CHARS + L("</span><button type=\"button\" class=\"mgm-send\" id=\"mgm-send\">Brandir ! 📢</button></div>") +
      '</div>';
    const input = stage.querySelector('#mgm-input');
    const count = stage.querySelector('.mgm-count');
    const fit = () => {
      const len = input.value.length;
      input.style.fontSize = manifFontSize(len) + 'px';
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 170) + 'px';
      count.textContent = len + '/' + MANIF_MAX_CHARS;
    };
    input.addEventListener('input', () => {
      if (input.value.indexOf('\n') !== -1) input.value = input.value.replace(/\n+/g, ' ');   // une pancarte, pas un roman
      fit();
    });
    input.addEventListener('focus', () => setTimeout(manifFitViewport, 120));
    input.addEventListener('blur', () => setTimeout(manifFitViewport, 120));
    fit();
    try { document.fonts && document.fonts.ready.then(() => { if (input.isConnected) fit(); }); } catch (_) {}   // hauteur recalculée avec la police marqueur
    stage.querySelectorAll('.mgm-pal').forEach(b => b.addEventListener('click', () => addManifSticker(b.dataset.e)));
    stage.querySelector('#mgm-send').addEventListener('click', submitManifSign);
    setTimeout(() => { try { input.focus(); } catch (e) {} }, 80);
    startManifTimer();
  }

  function startManifTimer() {
    if (!manif) return;
    clearInterval(manif.timer);
    const t0 = Date.now();
    const bar = manif.el.querySelector('.mgm-timer-bar');
    const num = manif.el.querySelector('.mgm-timer-num');
    const tick = () => {
      if (!manif) return;
      const left = Math.max(0, MANIF_SECONDS - (Date.now() - t0) / 1000);
      if (bar) bar.style.transform = 'scaleX(' + (left / MANIF_SECONDS) + ')';
      if (num) { num.textContent = Math.ceil(left); num.classList.toggle('urgent', left <= 10); }
      if (bar) bar.classList.toggle('urgent', left <= 10);
      if (left <= 0) { clearInterval(manif.timer); manif.timer = null; submitManifSign(); }
    };
    tick();
    manif.timer = setInterval(tick, 200);
  }

  // Colle un autocollant au centre du carton (au-delà de 2, remplace le plus ancien).
  function addManifSticker(e) {
    if (!manif || manif.busy) return;
    const board = manif.el.querySelector('#mgm-board-edit');
    if (!board) return;
    if (manif.stickers.length >= MANIF_MAX_STICKERS) {
      const old = manif.stickers.shift();
      if (old && old.node) old.node.remove();
    }
    const s = manif.stickers.length ? { e, x: 88, y: 80 } : { e, x: 12, y: 18 };   // coins du carton
    s.r = Math.round(Math.random() * 30 - 15);
    const node = document.createElement('span');
    node.className = 'mgm-sticker mgm-sticker-live pop';
    node.textContent = e;
    s.node = node;
    placeManifSticker(s);
    board.appendChild(node);
    manif.stickers.push(s);
    bindManifStickerDrag(s, board);
    window.GameHaptics?.light();
  }
  function placeManifSticker(s) {
    s.node.style.left = s.x + '%';
    s.node.style.top = s.y + '%';
    s.node.style.setProperty('--r', s.r + 'deg');
  }
  // Glisser-déposer : on déplace en % du carton ; lâché loin du carton = décollé.
  function bindManifStickerDrag(s, board) {
    const node = s.node;
    node.addEventListener('pointerdown', ev => {
      if (!manif || manif.busy) return;
      ev.preventDefault();
      try { node.setPointerCapture(ev.pointerId); } catch (_) {}
      node.classList.add('dragging');
      node.classList.remove('pop');
      const move = mv => {
        const r = board.getBoundingClientRect();
        s.x = Math.round(((mv.clientX - r.left) / r.width) * 100);
        s.y = Math.round(((mv.clientY - r.top) / r.height) * 100);
        placeManifSticker(s);
        node.classList.toggle('off', s.x < -15 || s.x > 115 || s.y < -20 || s.y > 120);
      };
      const up = () => {
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        node.classList.remove('dragging');
        if (node.classList.contains('off')) {            // décollé
          node.remove();
          if (manif) manif.stickers = manif.stickers.filter(x => x !== s);
        } else {
          s.x = Math.max(6, Math.min(94, s.x));           // reste sur le carton
          s.y = Math.max(8, Math.min(92, s.y));
          placeManifSticker(s);
        }
        window.GameHaptics?.light();
      };
      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
    });
  }

  async function submitManifSign() {
    if (!manif || manif.busy) return;
    manif.busy = true;
    clearInterval(manif.timer); manif.timer = null;
    const input = manif.el.querySelector('#mgm-input');
    const slogan = (input && input.value || '').replace(/\s+/g, ' ').trim().slice(0, MANIF_MAX_CHARS);
    try { input && input.blur(); } catch (_) {}
    const stickers = manif.stickers.map(s => ({ e: s.e, x: s.x, y: s.y, r: s.r }));
    const cause = manif.causes[manif.round];
    const side = manif.side || 'pour';
    const me = manif;
    const shown = playManifCrowd(slogan, stickers);        // animation lancée tout de suite
    let res;
    if (slogan.length < 2) {
      res = { pop: -3, reaction: L("Un panneau vide ?!"), verdict: L("Brandir un carton vierge, c'est audacieux… mais personne n'a compris."), crowd: 40 };
    } else {
      try {
        res = await AI.manifJudge({ cause, side, slogan, stickers: stickers.map(s => s.e), candidate: manif.player });
      } catch (e) {
        console.warn('[Manif] jugement IA indisponible → secours :', e && e.message);
        const fbPop = Math.min(5, 1 + Math.floor(slogan.length / 20));
        res = { pop: fbPop, reaction: L("On lâche rien !"), verdict: L("Le cortège reprend ton slogan en chœur."), crowd: 800 + slogan.length * 90 };
      }
    }
    await shown;                                           // laisse la foule se lever
    if (manif !== me) return;
    const delta = Math.max(-6, Math.min(8, Math.round(Number(res.pop) || 0)));
    const before = GameState.get().popularity;
    GameState.applyDelta({ pop: delta, axis: 0 });
    const real = GameState.get().popularity - before;
    manif.popDelta += real;
    manif.answers.push({ content: 'Manif ' + side + ' ' + cause + ' : « ' + slogan + ' »', delta: real });
    updateManifScore();
    showManifVerdict(res, delta);
    posterSound(delta > 0 ? 'check' : 'error');
    if (delta > 0) window.GameHaptics?.success(); else if (delta < 0) window.GameHaptics?.error();
    manif.round++;
    manif.busy = false;
  }

  // Scène de foule : décor de rue (ciel, nuages, immeubles), 3 rangées de manifestants qui
  // lèvent leurs pancartes en vagues (de l'arrière vers l'avant), drapeaux, et la pancarte du
  // joueur au premier plan. Résout après ~2,6 s (le temps que tout le monde soit levé).
  function playManifCrowd(slogan, stickers) {
    const stage = manif.el.querySelector('#mgm-stage');
    const rnd = (a, b) => a + Math.random() * (b - a);
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const rows = [
      { z: 1, n: 7, scale: [0.26, 0.34], bottom: [48, 58], people: 14, pBottom: 30, pScale: 0.62, wave: 0.10 },
      { z: 2, n: 6, scale: [0.36, 0.46], bottom: [34, 44], people: 11, pBottom: 15, pScale: 0.82, wave: 0.45 },
      { z: 3, n: 4, scale: [0.48, 0.58], bottom: [18, 27], people: 8,  pBottom: 0,  pScale: 1.05, wave: 0.80 },
    ];
    let html = '<div class="mgm-scene"><div class="mgm-sky"><i class="mgm-sun"></i>' +
      '<i class="mgm-cloud c1"></i><i class="mgm-cloud c2"></i><i class="mgm-cloud c3"></i></div>';
    // immeubles haussmanniens : façade, fenêtres, toit en zinc
    html += '<div class="mgm-city">';
    const facades = ['#e9dcc3', '#e2d3b6', '#efe3cc', '#dccbae', '#e6d8bd'];
    let x = -2;
    while (x < 100) {
      const w = rnd(12, 19), h = rnd(58, 96);
      html += '<span class="mgm-bld" style="left:' + x.toFixed(1) + '%;width:' + w.toFixed(1) + '%;height:' + h.toFixed(0) + '%;--f:' + pick(facades) + '"><b></b></span>';
      x += w - 0.6;
    }
    html += '</div>';
    rows.forEach((row, ri) => {
      // Pancartes de la rangée (réparties sur la largeur, légèrement décalées)
      for (let i = 0; i < row.n; i++) {
        if (ri === 2 && (i === 1 || i === 2)) continue;                   // place pour la pancarte du joueur
        const left = ((i + 0.5) / row.n) * 100 + rnd(-5, 5);
        const sc = rnd(row.scale[0], row.scale[1]);
        const color = MANIF_BOARD_COLORS[Math.floor(Math.random() * MANIF_BOARD_COLORS.length)];
        const ink = MANIF_INKS[Math.floor(Math.random() * MANIF_INKS.length)];
        html += '<div class="mgm-held" style="left:' + left.toFixed(1) + '%;bottom:' + rnd(row.bottom[0], row.bottom[1]).toFixed(1) + '%;z-index:' + (row.z * 2) +
          ';--s:' + sc.toFixed(2) + ';--tilt:' + rnd(-9, 9).toFixed(1) + 'deg;--bob:' + rnd(0.55, 1.05).toFixed(2) + 's;--delay:' + rnd(0, 0.9).toFixed(2) + 's;--rise:' + (row.wave + rnd(0, 0.35)).toFixed(2) + 's;--sway:' + rnd(2, 6).toFixed(1) + 'deg">' +
          '<div class="mgm-bob">' + manifSignHTML(slogan, stickers, color, ink) + '<div class="mgm-stick"></div></div></div>';
      }
      // drapeaux tricolores dans la rangée du milieu
      if (ri === 1) [18, 82].forEach((l, k) => {
        html += '<div class="mgm-flagpole" style="left:' + l + '%;bottom:' + rnd(38, 46).toFixed(0) + '%;z-index:' + (row.z * 2) + ';--rise:' + (row.wave + 0.2 + k * 0.15).toFixed(2) + 's"><i class="mgm-flag"></i></div>';
      });
      // Rangée de manifestants (devant les bâtons de sa rangée)
      html += '<div class="mgm-people" style="bottom:' + row.pBottom + '%;z-index:' + (row.z * 2 + 1) + ';--ps:' + row.pScale + '">';
      for (let i = 0; i < row.people; i++) {
        const shirt = 'hsl(' + Math.floor(rnd(0, 360)) + ',' + Math.floor(rnd(35, 70)) + '%,' + Math.floor(rnd(32, 58)) + '%)';
        const skin = ['#f2d0b1', '#e0b08c', '#c68b62', '#8d5a3b', '#5e3b26'][Math.floor(Math.random() * 5)];
        const hair = ['#2b1d14', '#4a3222', '#1b1b1b', '#8a6a3d', '#c9c3b8', '#a0522d'][Math.floor(Math.random() * 6)];
        const hat = Math.random() < 0.18 ? ' hat' : (Math.random() < 0.12 ? ' cap' : '');
        html += '<div class="mgm-person' + hat + '" style="--shirt:' + shirt + ';--skin:' + skin + ';--hair:' + hair + ';--pb:' + rnd(0.7, 1.3).toFixed(2) + 's;--pd:' + rnd(0, 0.8).toFixed(2) + 's;--aw:' + rnd(0.3, 0.5).toFixed(2) + 's"><i></i><b></b><u class="al"></u><u class="ar"></u></div>';
      }
      html += '</div>';
    });
    // La pancarte du joueur, au premier plan (levée en dernier, avec un petit élan)
    html += '<div class="mgm-held mgm-held-me" style="left:50%;bottom:16%;z-index:9;--s:0.78;--tilt:-3deg;--bob:.8s;--delay:0s;--rise:1.15s;--sway:3deg">' +
      '<div class="mgm-bob">' + manifSignHTML(slogan, stickers, MANIF_BOARD_COLORS[0], '#1b1b1f') + '<div class="mgm-stick"></div></div></div>';
    html += '<div class="mgm-fx" id="mgm-fx"></div><div class="mgm-result" id="mgm-result" hidden></div></div>';
    stage.innerHTML = html;
    window.GameHaptics?.medium();
    return new Promise(r => setTimeout(r, 2600));
  }

  // Réaction de la foule : ovation (confettis, fumigènes, slogans repris), huées (tomates et
  // œufs lancés en cloche qui s'écrasent sur la pancarte) ou indifférence (silence, criquets).
  function showManifVerdict(res, delta) {
    if (!manif) return;
    const scene = manif.el.querySelector('.mgm-scene');
    if (!scene) return;
    const fx = scene.querySelector('#mgm-fx');
    const mood = delta > 0 ? 'hype' : (delta < 0 ? 'flop' : 'meh');
    scene.classList.add(mood);
    const rnd = (a, b) => a + Math.random() * (b - a);
    // (les variables CSS « --x » exigent setProperty : Object.assign sur style les ignore)
    const add = (cls, html, css, ttl) => { const e = document.createElement('span'); e.className = cls; if (html) e.innerHTML = html;
      for (const [k, v] of Object.entries(css || {})) { if (k.startsWith('--')) e.style.setProperty(k, v); else e.style[k] = v; }
      fx.appendChild(e); if (ttl) setTimeout(() => e.remove(), ttl); return e; };
    const shout = (txt, left, delay, bad, bottom) => add('mgm-shoutb' + (bad ? ' bad' : ''), escapeHtml(txt), { left: left + '%', bottom: (bottom || 52) + '%', animationDelay: delay + 's' });
    if (mood === 'hype') {
      const COLORS = ['#e5484d', '#2f6bff', '#ffffff', '#ffd166', '#4ade80', '#f49ac1'];
      for (let i = 0; i < 46; i++) {
        add('mgm-confetti', '', { left: rnd(0, 100) + '%', background: COLORS[i % COLORS.length], animationDelay: rnd(0, 1.2).toFixed(2) + 's',
          animationDuration: rnd(1.8, 3).toFixed(2) + 's', '--sx': rnd(-40, 40).toFixed(0) + 'px', '--rz': rnd(-540, 540).toFixed(0) + 'deg', width: rnd(6, 10) + 'px', height: rnd(10, 16) + 'px' });
      }
      [12, 88].forEach((l, k) => add('mgm-smoke', '', { left: l + '%', animationDelay: (0.2 + k * 0.3) + 's' }));
      const lines = [L("On lâche rien !"), L("Tous ensemble !"), L("Ouais !!"), (res.reaction || 'Bravo !')];
      lines.forEach((t, k) => shout(t, [6, 56, 22, 50][k], 0.1 + k * 0.45, false, [50, 56, 64, 44][k]));
    } else if (mood === 'flop') {
      // projectiles lancés depuis la foule, en cloche, vers la pancarte du joueur
      const me = scene.querySelector('.mgm-held-me .mgm-board'), sr = scene.getBoundingClientRect();
      const n = Math.min(9, 4 + Math.round(-delta));
      for (let i = 0; i < n; i++) {
        const egg = Math.random() < 0.3;
        const fromLeft = i % 2 === 0;
        const sx = fromLeft ? rnd(-6, 18) : rnd(82, 106), sy = sr.height + 30;
        const br = me ? me.getBoundingClientRect() : { left: sr.width * 0.3, top: sr.height * 0.5, width: 200, height: 120 };
        const tx = br.left - sr.left + rnd(0.15, 0.85) * br.width, ty = br.top - sr.top + rnd(0.2, 0.8) * br.height;
        const dx = tx - sx / 100 * sr.width, dy = ty - sy;
        const delay = 0.15 + i * 0.22 + rnd(0, 0.12), dur = rnd(0.62, 0.8);
        const p = add('mgm-proj', '<i>' + (egg ? '🥚' : '🍅') + '</i>', { left: sx + '%', top: sy + 'px', '--dx': dx.toFixed(0) + 'px', '--dy': dy.toFixed(0) + 'px',
          '--up': (Math.min(dy, 0) - rnd(70, 130)).toFixed(0) + 'px', '--spin': (fromLeft ? 1 : -1) * rnd(300, 620) + 'deg', animationDelay: delay + 's', animationDuration: dur + 's' });
        p.firstChild.style.animationDelay = delay + 's'; p.firstChild.style.animationDuration = dur + 's';
        // impact : tache sur la pancarte + secousse
        setTimeout(() => {
          p.remove();
          if (!me || !manif) return;
          const r = me.getBoundingClientRect(), sc = r.width / me.offsetWidth || 1;
          const sp = document.createElement('span');
          sp.className = 'mgm-splat ' + (egg ? 'egg' : 'tomato');
          sp.style.left = ((tx + sr.left - r.left) / sc).toFixed(0) + 'px';
          sp.style.top = ((ty + sr.top - r.top) / sc).toFixed(0) + 'px';
          sp.style.setProperty('--rot', rnd(0, 360).toFixed(0) + 'deg');
          me.appendChild(sp);
          const held = me.closest('.mgm-held'); held.classList.remove('hit'); void held.offsetWidth; held.classList.add('hit');
          window.GameHaptics?.light();
        }, (delay + dur) * 1000);
      }
      [L("Bouuuh !"), L("Hors sujet !"), (res.reaction || L("Dégage !"))].forEach((t, k) => shout(t, [8, 60, 30][k], 0.2 + k * 0.45, true, [52, 56, 64][k]));
    } else {
      add('mgm-cricket', '🦗 cri… cri…', { left: '58%' });
      add('mgm-tumble', '', {});
      shout('Euh…', 30, 0.3);
    }
    const e = electorsAmount(delta, dlgMult());
    const crowd = Math.max(10, Math.round(Number(res.crowd) || 0));
    const police = Math.max(3, Math.round(crowd / (4 + Math.random() * 5)));
    const box = scene.querySelector('#mgm-result');
    box.innerHTML =
      (res.reaction ? '<div class="mgm-shout">« ' + escapeHtml(res.reaction) + ' »</div>' : '') +
      '<div class="mgm-delta ' + (delta > 0 ? 'pos' : (delta < 0 ? 'neg' : 'zero')) + '">' + (delta === 0 ? '±0' : (e >= 0 ? '+' : '') + fmtNum(e)) + ' 👤</div>' +
      (res.verdict ? '<div class="mgm-verdict">' + escapeHtml(res.verdict) + '</div>' : '') +
      '<div class="mgm-count-crowd">' + fmtNum(crowd).replace(/,/g, ' ') + L(" manifestants selon les organisateurs · ") + fmtNum(police).replace(/,/g, ' ') + L(" selon la police</div>") +
      '<button type="button" class="mgm-next">' + (manif.round + 1 >= MANIF_ROUNDS ? L("Voir le bilan →") : L("Manif suivante →")) + '</button>';
    // le verdict arrive après la réaction de la foule (on profite du spectacle)
    setTimeout(() => { if (box.isConnected) box.hidden = false; }, mood === 'flop' ? 1900 : 1300);
    box.querySelector('.mgm-next').addEventListener('click', () => { window.GameHaptics?.light(); nextManifRound(); });
  }

  function finishManif() {
    if (!manif) return;
    clearInterval(manif.timer);
    dlg.popDelta = manif.popDelta; dlg.axisDelta = 0;
    dlg.answers = manif.answers.slice(); dlg.history = [];
    const el = manif.el;
    manif = null;
    if (el) { el.hidden = true; el.classList.remove('kb-open'); el.style.top = ''; el.style.bottom = ''; el.style.height = ''; }
    endScenario();
  }

  /* ---------------------------------------------------------------
     MINI-JEU 5 — « Le Budget » (inspiré de La Bataille du Budget)
     5 épisodes générés par l'IA (Bercy, Bruxelles, marchés, Assemblée,
     imprévu) : une situation + un montant à trouver + 5 mesures chiffrées
     (👤 électeurs / 💶 Md€). Le joueur coche jusqu'à atteindre le montant,
     ou renonce (les marchés sanctionnent). Déficit : part de 5,9 %,
     ~30 Md€ ≈ 1 point de PIB (calé sur les montants), objectif sous 3 %. Les mesures de SA ligne
     (gauche / droite) coûtent moins d'électeurs.
     --------------------------------------------------------------- */
  let budget = null;
  const BUDGET_ROUNDS = 5;
  const BUDGET_START = 5.9, BUDGET_GOAL = 3, BUDGET_MD_PER_PT = 30;
  const BUDGET_MG = (MG && MG.budget) || {};
  const BUDGET_FALLBACK = BUDGET_MG.fallback || [];
  const BT = Object.assign({
    gauge: L("📉 Déficit"), unitPct: '%', unit: 'k€', loading: L("Préparation des dossiers…"), loadingSub: '',
    collected: L("Économies réunies"), found: L("trouvés"), debt: L("Déficit"), debtFinal: L("Déficit final"), start: L("départ 5,9 %"),
    winDefault: L("Les comptes tiennent"), sanction: 'Sanction', failDefault: L("Le déficit dérape"), onLine: L("{{ton:ligne}} plaît 👍"),
    tiers: [[L("Objectif atteint !"), ''], [L("Presque !"), ''], [L("Équilibre fragile"), ''], [L("Dérapage"), '']],
  }, BUDGET_MG.texts || {});
  // un chiffre après la virgule, au format de la langue du jeu (5,9 en français, 5.9 en anglais)
  const fmt1 = (n) => { const v = Math.round(n * 10) / 10; return window.I18N && I18N.num ? I18N.num(v, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : v.toFixed(1); };
  const fmtMd = fmt1, fmtPct = fmt1;

  // Les épisodes sont préparés dès le briefing (l'IA met ~10-15 s) pour démarrer sans attente.
  let budgetPrefetch = null;
  function prefetchBudget() {
    const cand = GameState.get().candidate;
    const key = (cand && cand.id) + '|' + activeNodeIndex;
    if (budgetPrefetch && budgetPrefetch.key === key && Date.now() - budgetPrefetch.at < 10 * 60 * 1000) return budgetPrefetch.promise;
    const promise = (async () => {
      if (!gameNewsTopics.length) await loadNewsTopics();
      return AI.budgetEpisodes({ candidate: cand, axis: GameState.get().politicalAxis || 0, topics: shuffleArr(gameNewsTopics.slice()) });
    })();
    promise.catch(() => { if (budgetPrefetch && budgetPrefetch.promise === promise) budgetPrefetch = null; });
    budgetPrefetch = { key, promise, at: Date.now() };
    return promise;
  }

  function ensureBudgetDom() {
    let el = document.getElementById('budget-game');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'budget-game';
    el.className = 'mg-budget';
    el.hidden = true;
    el.innerHTML =
      '<div class="mgm-top">' +
        '<button class="mg-quit" type="button" aria-label="Quitter">‹</button>' +
        '<div class="mgm-brand">' + (BUDGET_MG.emoji || '💶') + ' ' + escapeHtml(BUDGET_MG.label || L("Le Budget")) + '</div>' +
        L("<div class=\"mgm-round\">Épisode <span class=\"mgb-round-num\">1</span>/") + BUDGET_ROUNDS + '</div>' +
        '<div class="mgm-score">👤 <span class="mgb-score-num">0</span></div>' +
      '</div>' +
      '<div class="mgb-gauge">' +
        '<div class="mgb-g-head"><span>' + W(BT.gauge) + '</span><b><span class="mgb-def">' + fmtPct(5.9) + '</span> ' + W(BT.unitPct) + '</b></div>' +
        '<div class="mgb-g-bar"><i class="mgb-g-fill"></i><b class="mgb-g-goal" title="Objectif 3 %"></b></div>' +
        L("<div class=\"mgb-g-sub\">Objectif : passer sous <b>3 %</b></div>") +
      '</div>' +
      L("<div class=\"mgb-ticker\" hidden><span class=\"mgb-live\">● DIRECT</span><div class=\"mgb-ticker-track\"><div class=\"mgb-ticker-txt\"></div></div></div>") +
      '<div class="mgb-stage" id="mgb-stage"></div>';
    (document.getElementById('app') || document.body).appendChild(el);
    el.querySelector('.mg-quit').addEventListener('click', openAbort);
    return el;
  }

  // Ligne du joueur (selon son positionnement ACTUEL) et coût d'une mesure en popularité.
  function budgetSide() { const a = GameState.get().politicalAxis || 0; return a < -15 ? 'gauche' : (a > 15 ? 'droite' : 'centre'); }
  function budgetCost(m) {
    if (m.lean === 'absurde') return 1;                       // ça fait rire : petit bonus
    const base = Math.max(-4, Math.min(-1, Math.round(Number(m.pop) || -2)));
    const side = budget ? budget.side : 'centre';
    if (m.lean === 'neutre') return side === 'centre' ? Math.min(0, base + 1) : base;
    if (side === 'centre') return Math.min(0, base + 1);       // centriste : pioche des deux côtés sans trop fâcher
    return m.lean === side ? Math.min(1, base + 2) : base - 1;   // sa ligne : ses électeurs suivent
  }
  function budgetOnLine(m) { return budget && m.lean !== 'absurde' && m.lean !== 'neutre' && m.lean === budget.side; }

  function setBudgetDeficit(v) {
    if (!budget) return;
    budget.deficit = v;
    const el = budget.el;
    el.querySelector('.mgb-def').textContent = fmtPct(v);
    const pct = Math.max(2, Math.min(100, (v / 7) * 100));     // échelle 0 → 7 %
    const fill = el.querySelector('.mgb-g-fill');
    fill.style.width = pct + '%';
    fill.classList.toggle('ok', v < BUDGET_GOAL);
    fill.classList.toggle('mid', v >= BUDGET_GOAL && v < 4.5);
  }
  function updateBudgetScore() {
    if (!budget) return;
    const n = budget.el.querySelector('.mgb-score-num');
    const e = electorsAmount(budget.popDelta, dlgMult());
    n.textContent = (budget.popDelta >= 0 ? '+' : '') + fmtNum(e);
    const box = n.parentElement; box.classList.remove('bump'); void box.offsetWidth; box.classList.add('bump');
  }
  function setBudgetTicker(lines) {
    const t = budget && budget.el.querySelector('.mgb-ticker');
    if (!t) return;
    const list = (lines || []).filter(Boolean);
    t.hidden = !list.length;
    const txt = list.map(escapeHtml).join(' <i>●</i> ');
    t.querySelector('.mgb-ticker-txt').innerHTML = '<span>' + txt + ' <i>●</i> </span><span>' + txt + ' <i>●</i> </span>';   // 2 copies → défilement continu
  }

  async function runBudgetGame() {
    const el = ensureBudgetDom();
    budget = { el, round: 0, popDelta: 0, deficit: BUDGET_START, episodes: null, picked: new Set(), busy: false, answers: [], side: budgetSide(), onLine: 0 };
    el.querySelector('.mgb-round-num').textContent = '1';
    el.querySelector('.mgb-score-num').textContent = '0';
    setBudgetDeficit(BUDGET_START);
    setBudgetTicker([]);
    el.hidden = false;
    const stage = el.querySelector('#mgb-stage');
    stage.innerHTML = '<div class="mgm-loading"><div class="mgm-loading-ico">🧮</div>' + W(BT.loading) + '<div class="mgb-load-sub">' + W(BT.loadingSub) + '</div></div>';
    const me = budget;
    let eps = null;
    try { eps = await prefetchBudget(); }
    catch (e) { console.warn('[Budget] épisodes IA indisponibles → secours :', e && e.message); }
    budgetPrefetch = null;                                   // une partie = un jeu d'épisodes neuf
    if (budget !== me) return;                               // quitté pendant le chargement
    budget.episodes = (eps && eps.length >= BUDGET_ROUNDS ? eps : BUDGET_FALLBACK).slice(0, BUDGET_ROUNDS);
    // Conversion milliards → points de PIB calée sur les montants RÉELS des épisodes :
    // boucler les 5 épisodes au montant exact fait passer le déficit juste sous 3 % (2,85 %).
    const totalTarget = budget.episodes.reduce((a, e) => a + (Number(e.target) || 0), 0);
    budget.mdPerPt = totalTarget > 0 ? totalTarget / (BUDGET_START - BUDGET_GOAL + 0.05) : BUDGET_MD_PER_PT;
    nextBudgetRound();
  }

  function nextBudgetRound() {
    if (!budget) return;
    if (budget.round >= BUDGET_ROUNDS) return showBudgetFinal();
    const ep = budget.episodes[budget.round];
    budget.picked = new Set();
    budget.busy = false;
    budget.el.querySelector('.mgb-round-num').textContent = budget.round + 1;
    setBudgetTicker(ep.headlines);
    const mult = dlgMult();
    const rows = ep.measures.map((m, i) => {
      const c = budgetCost(m), e = electorsAmount(c, mult);
      return '<button type="button" class="mgb-m' + (m.lean === 'absurde' ? ' fun' : '') + '" data-i="' + i + '">' +
        '<span class="mgb-check"></span>' +
        '<span class="mgb-m-label">' + escapeHtml(m.label) +
          (budgetOnLine(m) ? L(" <em class=\"mgb-tag line\">👍 {{ton:ligne}}</em>") : '') + (m.lean === 'absurde' ? ' <em class="mgb-tag fun">🤪</em>' : '') + '</span>' +
        '<span class="mgb-m-nums"><span class="mgb-m-pop ' + (c > 0 ? 'pos' : (c < 0 ? 'neg' : 'zero')) + '">👤 ' + (c > 0 ? '+' : '') + fmtNum(e) + '</span>' +
        '<span class="mgb-m-md">💶 +' + fmtMd(m.md) + '</span></span>' +
      '</button>';
    }).join('');
    const stage = budget.el.querySelector('#mgb-stage');
    stage.innerHTML =
      L("<div class=\"mgb-scroll\"><div class=\"mgb-card\"><div class=\"mgb-ico\">{0}</div><div class=\"mgb-kicker\">{1}</div><h3 class=\"mgb-title\">{2}</h3><p class=\"mgb-text\">{3}</p><div class=\"mgb-list\">{4}</div></div></div><div class=\"mgb-foot\"><div class=\"mgb-sum\"></div><div class=\"mgb-actions\"><button type=\"button\" class=\"mgb-btn giveup\">Renoncer 📉</button><button type=\"button\" class=\"mgb-btn go\" disabled>Valider</button></div></div>", [escapeHtml(ep.icon || '💶'), escapeHtml(ep.kicker || ''), escapeHtml(ep.title || ''), escapeHtml(ep.text || '').replace(/(\d+(?:[,.]\d+)?\s*(?:milliards|Md€|k€|M€|%))/g, '<b>$1</b>'), rows]);
    stage.querySelectorAll('.mgb-m').forEach(b => b.addEventListener('click', () => {
      if (!budget || budget.busy) return;
      const i = Number(b.dataset.i);
      if (budget.picked.has(i)) budget.picked.delete(i); else budget.picked.add(i);
      b.classList.toggle('on', budget.picked.has(i));
      window.GameHaptics?.light();
      posterSound('check');
      refreshBudgetSum();
    }));
    stage.querySelector('.mgb-btn.go').addEventListener('click', () => resolveBudgetRound(false));
    stage.querySelector('.mgb-btn.giveup').addEventListener('click', () => resolveBudgetRound(true));
    refreshBudgetSum();
  }

  function refreshBudgetSum() {
    if (!budget) return;
    const ep = budget.episodes[budget.round];
    const sum = [...budget.picked].reduce((a, i) => a + (Number(ep.measures[i].md) || 0), 0);
    const ok = sum >= ep.target - 1e-6;
    const box = budget.el.querySelector('.mgb-sum');
    box.className = 'mgb-sum ' + (ok ? 'ok' : 'ko');
    box.innerHTML = L("{0}&nbsp;: <b>{1}</b> ", [W(BT.collected), fmtMd(sum) + ' / ' + fmtMd(ep.target) + ' ' + BT.unit]) + (ok ? '✅' : L("— insuffisant"));
    const go = budget.el.querySelector('.mgb-btn.go');
    go.disabled = !ok;
    go.textContent = ok ? L("Valider le budget ✓") : L("Valider");
  }

  function resolveBudgetRound(giveUp) {
    if (!budget || budget.busy) return;
    budget.busy = true;
    const ep = budget.episodes[budget.round];
    const picked = giveUp ? [] : [...budget.picked].map(i => ep.measures[i]);
    const saved = picked.reduce((a, m) => a + (Number(m.md) || 0), 0);
    let delta = giveUp ? -4 : picked.reduce((a, m) => a + budgetCost(m), 0) + 6;   // +6 : budget bouclé (mesures de sa ligne → gain net)
    delta = Math.max(-8, Math.min(8, delta));
    const before = budget.deficit;
    const after = giveUp ? before + 0.3 : Math.max(0.5, before - saved / (budget.mdPerPt || BUDGET_MD_PER_PT));
    const popBefore = GameState.get().popularity;
    GameState.applyDelta({ pop: delta, axis: 0 });
    const real = GameState.get().popularity - popBefore;
    budget.popDelta += real;
    budget.onLine += picked.filter(budgetOnLine).length;
    budget.answers.push({ content: 'Budget « ' + ep.title + ' » : ' + (giveUp ? 'renonce' : picked.map(m => m.label).join(', ')), delta: real });
    updateBudgetScore();
    setBudgetDeficit(after);
    posterSound(giveUp || real < 0 ? 'error' : 'check');
    if (giveUp) window.GameHaptics?.error(); else window.GameHaptics?.success();
    const e = electorsAmount(real, dlgMult());
    const stage = budget.el.querySelector('#mgb-stage');
    stage.innerHTML =
      '<div class="mgb-res ' + (giveUp ? 'fail' : 'win') + '">' +
        '<div class="mgb-res-ico">' + (giveUp ? '📉' : '✅') + '</div>' +
        '<div class="mgb-res-kicker">' + (giveUp ? W(BT.sanction).toUpperCase() : L("BUDGET BOUCLÉ")) + '</div>' +
        '<div class="mgb-res-head">« ' + escapeHtml((giveUp ? ep.fail : ep.win) || W(giveUp ? BT.failDefault : BT.winDefault)) + ' »</div>' +
        '<div class="mgb-res-def">' + W(BT.debt) + ' <b>' + fmtPct(before) + ' %</b> → <b class="' + (after < before ? 'down' : 'up') + '">' + fmtPct(after) + ' %</b></div>' +
        (giveUp ? '' : '<div class="mgb-res-detail">' + fmtMd(saved) + ' ' + BT.unit + ' ' + W(BT.found) + (picked.some(budgetOnLine) ? ' · ' + W(BT.onLine) : '') + '</div>') +
        '<div class="mgb-delta ' + (real > 0 ? 'pos' : (real < 0 ? 'neg' : 'zero')) + '">' + (real === 0 ? '±0' : (e >= 0 ? '+' : '') + fmtNum(e)) + ' 👤</div>' +
        '<button type="button" class="mgm-next mgb-next">' + (budget.round + 1 >= BUDGET_ROUNDS ? L("Voir le bilan →") : L("Épisode suivant →")) + '</button>' +
      '</div>';
    stage.querySelector('.mgb-next').addEventListener('click', () => { window.GameHaptics?.light(); if (!budget) return; budget.round++; nextBudgetRound(); });
  }

  // Bilan : bonus / malus selon le déficit final (l'objectif < 3 %).
  function showBudgetFinal() {
    if (!budget) return;
    const d = budget.deficit;
    const TT = (i) => BT.tiers[Math.min(i, BT.tiers.length - 1)] || ['', ''];
    const mk = (b, ico, i) => ({ b, ico, t: W(TT(i)[0]), s: W(TT(i)[1]) });
    const tier = d < BUDGET_GOAL ? mk(8, '🏆', 0) : d < 4 ? mk(3, '👏', 1) : d < 5 ? mk(-2, '😬', 2) : mk(-6, '💸', 3);
    const popBefore = GameState.get().popularity;
    GameState.applyDelta({ pop: tier.b, axis: 0 });
    const real = GameState.get().popularity - popBefore;
    budget.popDelta += real;
    budget.answers.push({ content: 'Budget : ' + W(BT.debtFinal).toLowerCase() + ' ' + fmtPct(d) + ' %', delta: real });
    updateBudgetScore();
    setBudgetTicker([]);
    const e = electorsAmount(real, dlgMult());
    const stage = budget.el.querySelector('#mgb-stage');
    stage.innerHTML =
      '<div class="mgb-res final ' + (d < BUDGET_GOAL ? 'win' : 'fail') + '">' +
        '<div class="mgb-res-ico">' + tier.ico + '</div>' +
        L("<div class=\"mgb-res-kicker\">BILAN DU BUDGET</div>") +
        '<div class="mgb-res-head">' + tier.t + '</div>' +
        '<div class="mgb-res-def">' + W(BT.debtFinal) + ' : <b class="' + (d < BUDGET_GOAL ? 'down' : 'up') + '">' + fmtPct(d) + ' %</b> <span>(' + W(BT.start) + ')</span></div>' +
        '<div class="mgb-res-detail">' + tier.s + (budget.onLine ? '<br>' + budget.onLine + ' mesure' + (budget.onLine > 1 ? 's' : '') + L(" fidèle") + (budget.onLine > 1 ? 's' : '') + L(" à ton {{ligne}} 👍") : '') + '</div>' +
        '<div class="mgb-delta ' + (real > 0 ? 'pos' : (real < 0 ? 'neg' : 'zero')) + '">' + (real === 0 ? '±0' : (e >= 0 ? '+' : '') + fmtNum(e)) + ' 👤</div>' +
        L("<button type=\"button\" class=\"mgm-next mgb-next\">Voir le résultat →</button>") +
      '</div>';
    posterSound(real >= 0 ? 'check' : 'error');
    stage.querySelector('.mgb-next').addEventListener('click', () => { window.GameHaptics?.light(); finishBudget(); });
  }

  function finishBudget() {
    if (!budget) return;
    dlg.popDelta = budget.popDelta; dlg.axisDelta = 0;
    dlg.answers = budget.answers.slice(); dlg.history = [];
    const el = budget.el;
    budget = null;
    if (el) el.hidden = true;
    endScenario();
  }

  /* ---------------------------------------------------------------
     MINI-JEU 6 — « Le bourrage d'urne » (satire)
     45 s : un bulletin pop au-dessus de l'urne, chaque tap l'enfonce dans
     la fente (+1 électeur). L'assesseur discute… mais se retourne de temps
     en temps (signe annonciateur « Hmm ? » juste avant). Taper pendant
     qu'il regarde = pris la main dans le sac : tous les gains de la case
     sont perdus et la partie s'arrête.
     --------------------------------------------------------------- */
  let urne = null;
  const URNE_SECONDS = 45;
  const URNE_ELECTORS_PER_BALLOT = 2;   // électeurs gagnés par bulletin glissé
  const URNE_CHAT = ((MG.urne || {}).chat || []).length ? MG.urne.chat : [['asse', '…'], ['other', '…']];
  let urneLastCaught = false, urneLastCount = 0, urneBallotHTML = '';

  // Personnages dessinés (SVG) : tête qui pivote, yeux qui bougent, bouche qui parle.
  const URNE_ASSE_SVG = SKU.asseSVG ||
    '<svg class="mgu-svg" viewBox="0 0 120 140" aria-hidden="true">' +
      '<path d="M10 140 C12 104 32 92 60 92 C88 92 108 104 110 140Z" fill="#33415f"/>' +
      '<path d="M48 93 L60 118 L72 93Z" fill="#f4f4f4"/><path d="M57 97 L60 125 L63 97Z" fill="#c0392b"/>' +
      '<rect x="72" y="106" width="22" height="12" rx="2" fill="#f4f4f4"/><rect x="75" y="109" width="16" height="2" fill="#2f5aa8"/><rect x="75" y="113" width="11" height="2" fill="#2f5aa8"/>' +
      '<g class="mgu-head">' +
        '<ellipse cx="32" cy="60" rx="5" ry="8" fill="#e5ad83"/><ellipse cx="88" cy="60" rx="5" ry="8" fill="#e5ad83"/>' +
        '<ellipse cx="60" cy="58" rx="28" ry="32" fill="#f1c7a0"/>' +
        '<path d="M32 52 C29 26 50 18 62 20 C82 21 93 32 88 54 C85 41 74 36 60 37 C46 37 37 43 32 52Z" fill="#4a2f1a"/>' +
        '<g class="mgu-brows"><rect x="40" y="44" width="14" height="3.5" rx="1.7" fill="#3a2414"/><rect x="66" y="44" width="14" height="3.5" rx="1.7" fill="#3a2414"/></g>' +
        '<ellipse cx="48" cy="57" rx="6.5" ry="7" fill="#fff"/><ellipse cx="72" cy="57" rx="6.5" ry="7" fill="#fff"/>' +
        '<g class="mgu-pupils"><circle cx="48" cy="58" r="3.2" fill="#1b1b1f"/><circle cx="72" cy="58" r="3.2" fill="#1b1b1f"/></g>' +
        '<g fill="none" stroke="#2b2b33" stroke-width="2"><circle cx="48" cy="57" r="9.5"/><circle cx="72" cy="57" r="9.5"/><path d="M57.5 57 L62.5 57"/></g>' +
        '<path d="M46 73 Q60 66 74 73 Q60 78 46 73Z" fill="#4a2f1a"/>' +
        '<ellipse class="mgu-mouth" cx="60" cy="82" rx="6" ry="3" fill="#7a2e2e"/>' +
      '</g>' +
    '</svg>';
  const URNE_OTHER_SVG = SKU.otherSVG ||
    '<svg class="mgu-svg" viewBox="0 0 120 140" aria-hidden="true">' +
      '<path d="M12 140 C14 106 34 94 60 94 C86 94 106 106 108 140Z" fill="#9b4f78"/>' +
      '<path d="M44 96 Q60 112 76 96" fill="none" stroke="#f4e9ef" stroke-width="5"/>' +
      '<g class="mgu-head">' +
        '<circle cx="60" cy="18" r="13" fill="#cfcfd6"/>' +
        '<ellipse cx="60" cy="58" rx="27" ry="31" fill="#f3cfb0"/>' +
        '<path d="M33 56 C30 30 48 24 60 25 C76 25 92 32 87 56 C84 42 74 38 60 38 C46 38 37 44 33 56Z" fill="#d7d7de"/>' +
        '<circle cx="33" cy="66" r="3" fill="#e8c34a"/><circle cx="87" cy="66" r="3" fill="#e8c34a"/>' +
        '<g class="mgu-brows"><rect x="41" y="46" width="12" height="3" rx="1.5" fill="#a8a8b2"/><rect x="67" y="46" width="12" height="3" rx="1.5" fill="#a8a8b2"/></g>' +
        '<ellipse cx="48" cy="57" rx="5.5" ry="6" fill="#fff"/><ellipse cx="72" cy="57" rx="5.5" ry="6" fill="#fff"/>' +
        '<g class="mgu-pupils"><circle cx="48" cy="58" r="2.8" fill="#3b2a1a"/><circle cx="72" cy="58" r="2.8" fill="#3b2a1a"/></g>' +
        '<ellipse cx="40" cy="70" rx="5" ry="3" fill="#f2a3a3" opacity=".6"/><ellipse cx="80" cy="70" rx="5" ry="3" fill="#f2a3a3" opacity=".6"/>' +
        '<ellipse class="mgu-mouth" cx="60" cy="77" rx="6" ry="3" fill="#b03a5b"/>' +
      '</g>' +
    '</svg>';

  function ensureUrneDom() {
    let el = document.getElementById('urne-game');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'urne-game';
    el.className = 'mg-urne';
    el.hidden = true;
    el.innerHTML =
      '<div class="mgm-top">' +
        '<button class="mg-quit" type="button" aria-label="Quitter">‹</button>' +
        '<div class="mgm-brand">' + (MG.urne && MG.urne.emoji || '🗳️') + ' ' + escapeHtml((MG.urne && MG.urne.label) || '') + '</div>' +
        '<div class="mgm-round"><span class="mgu-time">60</span> s</div>' +
        '<div class="mgm-score">👤 <span class="mgu-score">0</span></div>' +
      '</div>' +
      '<div class="mgu-timer"><i class="mgu-timer-bar"></i></div>' +
      '<div class="mgu-stage">' +
        '<div class="mgu-wall">' + (SKU.wallHTML ||
          '<div class="mgu-banner">' + UT.banner + ' <b id="mgu-num">N°3</b></div>' +
          '<div class="mgu-poster p1">' + UT.poster1 + '</div>' +
          '<div class="mgu-poster p2">' + UT.poster2 + '</div>' +
          '<div class="mgu-clock"><i class="h"></i><i class="m"></i></div>' +
          '<div class="mgu-booth"><i></i><i></i></div>') +
        '</div>' +
        '<div class="mgu-floor"></div>' +
        '<div class="mgu-people">' +
          '<div class="mgu-char mgu-other" id="mgu-other">' + URNE_OTHER_SVG + '</div>' +
          '<div class="mgu-char mgu-asse" id="mgu-asse">' + URNE_ASSE_SVG + '<span class="mgu-mark" id="mgu-mark">?</span></div>' +
          '<div class="mgu-bubble" id="mgu-bubble"></div>' +
        '</div>' +
        (SKU.tableHTML || L("<div class=\"mgu-table\"><div class=\"mgu-sheet\"></div><div class=\"mgu-pen\"></div><span class=\"mgu-tag\">ASSESSEUR</span></div>")) +
        '<div class="mgu-glare"></div>' +
        L("<div class=\"mgu-status\" id=\"mgu-status\">😌 Il discute… vas-y !</div>") +
        '<div class="mgu-urn-zone">' +
          // pile de bulletins blancs : on tape celui du dessus, il part dans la fente
          '<div class="mgu-insert" id="mgu-insert"></div>' +
          L("<button class=\"mgu-env\" id=\"mgu-env\" type=\"button\" aria-label=\"Glisser {{le:bulletin}} dans l'urne\">") +
            (SKU.envHTML || L("<span class=\"mgu-env-k\">{{ELECTIONS}} ANTICIPÉES</span><span class=\"mgu-env-name\" id=\"mgu-env-name\"></span><span class=\"mgu-env-flag\"></span>")) +
          '</button>' +
          '<span class="mgu-hand" aria-hidden="true">👆</span>' +
          '<div class="mgu-urn">' + (SKU.urnHTML ||
            '<div class="mgu-slot"></div><div class="mgu-fill" id="mgu-fill"></div>' +
            '<div class="mgu-counter" id="mgu-counter">0000</div>') +
          '</div>' +
        '</div>' +
        L("<div class=\"mgu-hint\">👆 Tape {{le:bulletin}} à toute vitesse… mais jamais quand il regarde !</div>") +
        L("<div class=\"mgu-busted\" id=\"mgu-busted\"><span>PRIS !</span></div>") +
        '<div class="mgu-end" id="mgu-end" hidden></div>' +
      '</div>';
    (document.getElementById('app') || document.body).appendChild(el);
    el.querySelector('.mg-quit').addEventListener('click', openAbort);
    // pointerdown : réagit tout de suite (on peut taper très vite) ; pas de focus → pas de défilement
    const env = el.querySelector('#mgu-env');
    env.addEventListener('pointerdown', (e) => { e.preventDefault(); urneStuff(); });
    env.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); urneStuff(); } });
    return el;
  }

  function runUrneGame() {
    const el = ensureUrneDom();
    const cand = GameState.get().candidate || {};
    // nom de famille seulement (« Marina Le Pinçon » → « LE PINÇON »), taille adaptée à sa longueur
    const words = String(cand.name || L("Moi")).trim().split(/\s+/);
    const last = (words.length > 1 ? words.slice(1).join(' ') : words[0]).toUpperCase();
    const nm = el.querySelector('#mgu-env-name');
    if (nm) { nm.textContent = last; nm.style.fontSize = (last.length > 12 ? 12 : last.length > 9 ? 14 : 17) + 'px'; }
    urneBallotHTML = el.querySelector('#mgu-env').innerHTML;
    const num = el.querySelector('#mgu-num'); if (num) num.textContent = 'N°' + (1 + Math.floor(Math.random() * 42));
    el.querySelector('.mgu-score').textContent = '0';
    el.querySelector('#mgu-counter').textContent = '0000';
    el.querySelector('#mgu-end').hidden = true;
    el.querySelector('#mgu-fill').style.height = '0%';
    el.querySelectorAll('.mgu-fly, .mgu-avote').forEach(n => n.remove());
    el.classList.remove('caught', 'looking', 'warning', 'over', 'won', 'tapped');
    urneLastCaught = false;
    urne = { el, count: 0, start: performance.now(), phase: 'talk', phaseUntil: 0, timer: null, over: false, chatT: 0, chatI: Math.floor(Math.random() * URNE_CHAT.length), side: 0 };
    el.hidden = false;
    urneSetPhase('talk', performance.now());
    urneChat();
    urne.timer = setInterval(urneTick, 100);
  }
  // Rythme : de plus en plus de coups d'œil au fil des 60 s
  function urneSetPhase(ph, now) {
    if (!urne) return;
    const k = Math.min(1, (now - urne.start) / (URNE_SECONDS * 1000));   // 0 → 1
    const rnd = (a, b) => a + Math.random() * (b - a);
    urne.phase = ph;
    const el = urne.el;
    el.classList.toggle('warning', ph === 'warn' || ph === 'fake');
    el.classList.toggle('looking', ph === 'look');
    const st = el.querySelector('#mgu-status'), bub = el.querySelector('#mgu-bubble'), mark = el.querySelector('#mgu-mark');
    if (ph === 'talk') {
      urne.phaseUntil = now + rnd(2600 - 900 * k, 5200 - 1800 * k);
      st.textContent = L("😌 Il discute… vas-y !");
    } else if (ph === 'warn' || ph === 'fake') {
      urne.phaseUntil = now + rnd(650, 850) - 200 * k;                    // signe annonciateur
      st.textContent = L("⚠️ Il va se retourner !");
      bub.textContent = ph === 'fake' ? L("Hmm ?… non, rien.") : 'Hmm ?';
      bub.dataset.who = 'asse'; mark.textContent = '?';
    } else if (ph === 'look') {
      urne.phaseUntil = now + rnd(1000, 2100);
      st.textContent = L("👀 IL REGARDE ! Ne touche à rien !");
      bub.textContent = L("Tout va bien par ici ?");
      bub.dataset.who = 'asse'; mark.textContent = '!';
      window.GameHaptics?.medium();
    }
  }
  function urneChat() {
    if (!urne || urne.phase !== 'talk') return;
    const [who, line] = URNE_CHAT[urne.chatI++ % URNE_CHAT.length];
    const bub = urne.el.querySelector('#mgu-bubble');
    bub.textContent = line; bub.dataset.who = who;
    bub.classList.remove('pop'); void bub.offsetWidth; bub.classList.add('pop');
    urne.el.querySelector('#mgu-asse').classList.toggle('talking', who === 'asse');
    urne.el.querySelector('#mgu-other').classList.toggle('talking', who === 'other');
  }
  function urneTick() {
    if (!urne || urne.over) return;
    const now = performance.now();
    const left = Math.max(0, URNE_SECONDS - (now - urne.start) / 1000);
    const el = urne.el;
    el.querySelector('.mgu-time').textContent = Math.ceil(left);
    el.querySelector('.mgu-timer-bar').style.transform = 'scaleX(' + (left / URNE_SECONDS) + ')';
    el.classList.toggle('hurry', left <= 10);
    if (left <= 0) return urneFinish(false);
    if (now >= urne.phaseUntil) {
      if (urne.phase === 'talk') urneSetPhase(Math.random() < 0.15 ? 'fake' : 'warn', now);
      else if (urne.phase === 'warn') urneSetPhase('look', now);
      else { urneSetPhase('talk', now); urneChat(); }
    } else if (urne.phase === 'talk' && now - urne.chatT > 2200) { urne.chatT = now; urneChat(); }
    if (urne.phase !== 'talk') { el.querySelector('#mgu-asse').classList.remove('talking'); el.querySelector('#mgu-other').classList.remove('talking'); }
  }
  function urneStuff() {
    if (!urne || urne.over) return;
    if (urne.phase === 'look') return urneFinish(true);            // pris la main dans le sac
    urne.count++;
    const el = urne.el, zone = el.querySelector('.mgu-urn-zone');
    el.querySelector('.mgu-score').textContent = '+' + fmtNum(urne.count * URNE_ELECTORS_PER_BALLOT);
    el.querySelector('#mgu-fill').style.height = Math.min(88, 3 + Math.sqrt(urne.count) * 6.5) + '%';
    const cnt = el.querySelector('#mgu-counter');
    cnt.textContent = String(Math.min(9999, urne.count)).padStart(4, '0');
    cnt.classList.remove('tick'); void cnt.offsetWidth; cnt.classList.add('tick');
    // le bulletin du dessus quitte la pile, se redresse au-dessus de la fente et s'y enfonce
    // (copie indépendante : chaque animation va jusqu'au bout, même si on retape tout de suite)
    const fly = document.createElement('span');
    fly.className = 'mgu-fly';
    fly.innerHTML = urneBallotHTML;
    fly.style.setProperty('--r', (Math.random() * 10 - 5).toFixed(1) + 'deg');
    el.querySelector('#mgu-insert').appendChild(fly);
    setTimeout(() => fly.remove(), 560);
    if (urne.count >= 3) el.classList.add('tapped');                // la main d'aide disparaît
    // « A voté ! » (une fois sur trois, alterné gauche / droite)
    if (urne.count % 3 === 1) {
      zone.querySelectorAll('.mgu-avote').forEach(n => n.remove());   // un seul « A voté ! » à la fois
      const av = document.createElement('span');
      av.className = 'mgu-avote ' + ((urne.side ^= 1) ? 'l' : 'r');
      av.textContent = L("A voté !");
      zone.appendChild(av);
      setTimeout(() => av.remove(), 900);
    }
    if (urne.count % 4 === 0) window.GameHaptics?.light();
  }
  function urneFinish(caught) {
    if (!urne || urne.over) return;
    urne.over = true;
    clearInterval(urne.timer);
    urneLastCaught = caught;
    const el = urne.el, n = urne.count, gain = n * URNE_ELECTORS_PER_BALLOT;
    el.classList.add('over');
    el.querySelector('#mgu-asse').classList.remove('talking'); el.querySelector('#mgu-other').classList.remove('talking');
    if (caught) {
      el.classList.add('caught');
      const bub = el.querySelector('#mgu-bubble'); bub.textContent = L("MONSIEUR ! Qu'est-ce que vous faites ?!"); bub.dataset.who = 'asse';
      el.querySelector('#mgu-mark').textContent = '!!';
      el.querySelector('#mgu-status').textContent = L("🚨 PRIS LA MAIN DANS LE SAC !");
      window.GameHaptics?.error(); posterSound('error');
    } else { el.classList.add('won'); window.GameHaptics?.success(); posterSound('check'); }
    const box = el.querySelector('#mgu-end');
    box.innerHTML = caught
      ? L("<div class=\"mgu-end-ico\">🚨</div><div class=\"mgu-end-t\">Pris la main dans le sac !</div>") +
        L("<div class=\"mgu-end-s\">L'assesseur t'a vu glisser {0}. Urne annulée, gains perdus.</div>", [fmtNum(n) + ' ' + W(n > 1 ? '{{bulletins}}' : '{{bulletin}}')]) +
        '<div class="mgu-end-d neg"><s>+' + fmtNum(gain) + '</s> 0 👤</div>'
      : L("<div class=\"mgu-end-ico\">🗳️</div><div class=\"mgu-end-t\">Dépouillement</div>") +
        L("<div class=\"mgu-end-s\">{0} glissé{1} sans te faire voir.</div>", ['<b class="mgu-count-up">0</b> ' + W(n > 1 ? '{{bulletins}}' : '{{bulletin}}'), n > 1 ? 's' : '']) +
        '<div class="mgu-end-d pos">+<span class="mgu-gain-up">0</span> 👤</div>';
    box.innerHTML += L("<button type=\"button\" class=\"mgm-next\">Voir le résultat →</button>");
    box.querySelector('.mgm-next').addEventListener('click', () => { window.GameHaptics?.light(); finishUrne(); });
    setTimeout(() => {
      box.hidden = false;
      if (caught) return;
      // le décompte défile (0 → total)
      const a = box.querySelector('.mgu-count-up'), g = box.querySelector('.mgu-gain-up'), t0 = performance.now(), D = Math.min(1400, 300 + n * 12);
      const step = (t) => { const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
        a.textContent = fmtNum(Math.round(n * e)); g.textContent = fmtNum(Math.round(gain * e)); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    }, caught ? 1100 : 350);
  }
  function finishUrne() {
    if (!urne) return;
    urneLastCount = urneLastCaught ? 0 : urne.count;
    const electors = urneLastCount * URNE_ELECTORS_PER_BALLOT;
    // électeurs → points de popularité (même conversion que l'affichage : electorsAmount)
    const per = electorsAmount(1, dlgMult()) || 1;
    const pop = electors / per;
    if (pop > 0) GameState.applyDelta({ pop, axis: 0 });
    dlg.popDelta = pop; dlg.axisDelta = 0;
    dlg.answers = urneLastCaught
      ? [{ content: W(UT.memoCaught), delta: 0 }]
      : [{ content: W(UT.memoOk).replace('{n}', urne.count), delta: pop }];
    dlg.history = [];
    const el = urne.el; urne = null;
    if (el) el.hidden = true;
    endScenario();
  }

  /* ---------------------------------------------------------------
     MINI-JEU 7 — « L'esquive » : œufs, farine et tomates
     Le candidat en grand ; la foule lui lance des projectiles. Il faut glisser
     du bon côté AVANT l'impact : venu de la gauche → glisse à droite, venu de
     la droite → glisse à gauche, lancé de face (vers la tête) → glisse en bas.
     Esquive = + électeurs, touché = − électeurs. 20 lancers, de plus en plus rapides.
     --------------------------------------------------------------- */
  let oeufs = null;
  const OEUFS_N = 20, OEUFS_GAIN = 10, OEUFS_LOSS = 8;
  const OEUFS_PROJ = (SKO.proj && SKO.proj.length) ? SKO.proj : [
    { k: 'egg', html: '🥚', name: L("œuf") },
    { k: 'tomato', html: '🍅', name: 'tomate' },
    { k: 'flour', name: 'farine', html:
      L("<svg class=\"mgo-sack\" viewBox=\"0 0 40 46\" xmlns=\"http://www.w3.org/2000/svg\"><path d=\"M9 12 Q20 6 31 12 L34 40 Q20 46 6 40 Z\" fill=\"#efe6cf\" stroke=\"#b9a37a\" stroke-width=\"1.5\"/><path d=\"M10 12 L13 3 L17 9 L20 2 L23 9 L27 3 L30 12 Z\" fill=\"#e3d6b6\" stroke=\"#b9a37a\" stroke-width=\"1.2\"/><rect x=\"9\" y=\"11\" width=\"22\" height=\"3\" rx=\"1.5\" fill=\"#a8774b\"/><rect x=\"10\" y=\"20\" width=\"20\" height=\"13\" rx=\"2\" fill=\"#2f5fb3\"/><text x=\"20\" y=\"29.5\" text-anchor=\"middle\" font-family=\"Inter, Arial, sans-serif\" font-weight=\"900\" font-size=\"6.2\" fill=\"#fff\">FARINE</text><path d=\"M15 38 q2 -4 5 0 q3 -4 5 0\" stroke=\"#c9a85a\" stroke-width=\"1.4\" fill=\"none\"/><circle cx=\"5\" cy=\"9\" r=\"2\" fill=\"#fff\" opacity=\".8\"/><circle cx=\"35\" cy=\"7\" r=\"1.6\" fill=\"#fff\" opacity=\".7\"/><circle cx=\"33\" cy=\"16\" r=\"1.2\" fill=\"#fff\" opacity=\".7\"/></svg>") },
  ];
  // 3 places sur scène (gauche / centre / droite) : le candidat RESTE où on le met ;
  // glisser vers le bas = se baisser un instant (évite ce qui vise la tête).
  const OEUFS_LANES = [24, 50, 76];   // % de la largeur de scène
  const OEUFS_CROUCH_MS = 700;
  let oeufsLast = { dodged: 0, total: 0, electors: 0 };
  // Décor : meeting de nuit — écran géant, rampe de projecteurs, drapeaux, scène en bois.
  const OEUFS_DECOR_SVG = SKO.decorSVG ? (typeof SKO.decorSVG === 'function' ? SKO.decorSVG({ OT, W, esc: escapeHtml }) : SKO.decorSVG) :
    '<svg viewBox="0 0 390 620" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">' +
      '<defs><linearGradient id="mgoBg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0f1330"/><stop offset=".6" stop-color="#2a1f5c"/><stop offset="1" stop-color="#3b2470"/></linearGradient>' +
      '<linearGradient id="mgoScreen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1f4fa8"/><stop offset=".5" stop-color="#3a7bd5"/><stop offset="1" stop-color="#1b3c86"/></linearGradient>' +
      '<linearGradient id="mgoFloor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6b4226"/><stop offset="1" stop-color="#3d2414"/></linearGradient>' +
      '<radialGradient id="mgoGlow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6c8" stop-opacity=".55"/><stop offset="1" stop-color="#fff6c8" stop-opacity="0"/></radialGradient></defs>' +
      '<rect width="390" height="620" fill="url(#mgoBg)"/>' +
      // rampe de projecteurs
      '<rect x="0" y="34" width="390" height="8" fill="#2a2d3a"/>' +
      [30, 95, 160, 230, 295, 360].map(x => '<g><rect x="' + (x - 9) + '" y="40" width="18" height="16" rx="3" fill="#1c1e28"/><circle cx="' + x + '" cy="58" r="7" fill="#ffe9a3"/><circle cx="' + x + '" cy="58" r="16" fill="url(#mgoGlow)"/></g>').join('') +
      // écran géant + drapeaux
      '<rect x="62" y="88" width="266" height="150" rx="10" fill="#090b18"/><rect x="68" y="94" width="254" height="138" rx="6" fill="url(#mgoScreen)"/>' +
      '<g opacity=".25">' + [0, 1, 2, 3, 4, 5].map(i => '<path d="M' + (80 + i * 44) + ' 100 l6 12 13 2 -10 9 3 13 -12 -7 -12 7 3 -13 -10 -9 13 -2z" fill="#fff"/>').join('') + '</g>' +
      '<text x="195" y="160" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="900" font-size="34" fill="#fff" letter-spacing="3">' + escapeHtml(OT.screen) + '</text>' +
      '<text x="195" y="190" text-anchor="middle" font-family="Inter, Arial, sans-serif" font-weight="800" font-size="13" fill="#ffd54f" letter-spacing="4">' + escapeHtml(W(OT.screenSub)) + '</text>' +
      [[22, 0], [338, 1]].map(([x]) => '<g><rect x="' + (x + 13) + '" y="80" width="3" height="190" fill="#9aa0ab"/><rect x="' + (x - 2) + '" y="86" width="11" height="44" fill="#2f5fb3"/><rect x="' + (x + 9) + '" y="86" width="11" height="44" fill="#f5f5f5" transform="translate(0,0)"/><rect x="' + (x + 20) + '" y="86" width="11" height="44" fill="#d9363e"/></g>').join('') +
      // scène en bois (perspective) + bord lumineux
      '<path d="M0 360 L390 360 L390 620 L0 620 Z" fill="url(#mgoFloor)"/>' +
      [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => '<line x1="' + (i * 48.75) + '" y1="360" x2="' + (-180 + i * 93.75) + '" y2="620" stroke="#2c180c" stroke-width="1.5" opacity=".6"/>').join('') +
      '<rect x="0" y="356" width="390" height="6" fill="#ffd54f" opacity=".85"/>' +
    '</svg>';
  // Foule en silhouettes (premier rang), quelques bras levés avec tomates / pancartes
  const OEUFS_CROWD_SVG = SKO.crowdSVG ||
    '<svg viewBox="0 0 390 120" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">' +
      [[20, 0], [62, 1], [104, 0], [146, 2], [188, 0], [230, 1], [272, 0], [314, 3], [356, 0]].map(([x, t], i) =>
        '<g class="mgo-fan" style="animation-delay:' + (i % 4) * 0.18 + 's">' +
          (t === 1 ? '<rect x="' + (x + 12) + '" y="16" width="5" height="40" rx="2" fill="#141629"/><circle cx="' + (x + 15) + '" cy="12" r="8" fill="#e53935"/>' : '') +
          (t === 2 ? '<rect x="' + (x + 10) + '" y="10" width="4" height="46" fill="#5b3a20"/><rect x="' + (x - 8) + '" y="0" width="40" height="22" rx="2" fill="#f5efe2"/><text x="' + (x + 12) + '" y="15" text-anchor="middle" font-family="Inter, Arial" font-weight="900" font-size="10" fill="#c62828">HOU !</text>' : '') +
          (t === 3 ? '<rect x="' + (x + 12) + '" y="16" width="5" height="40" rx="2" fill="#141629"/><ellipse cx="' + (x + 15) + '" cy="11" rx="6" ry="8" fill="#fff7e0"/>' : '') +
          '<circle cx="' + x + '" cy="62" r="17" fill="#141629"/><rect x="' + (x - 26) + '" y="78" width="52" height="60" rx="22" fill="#141629"/>' +
        '</g>').join('') +
    '</svg>';

  function ensureOeufsDom() {
    let el = document.getElementById('oeufs-game');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'oeufs-game';
    el.className = 'mg-oeufs';
    el.hidden = true;
    el.innerHTML =
      L("<div class=\"mgm-top\"><button class=\"mg-quit\" type=\"button\" aria-label=\"Quitter\">‹</button><div class=\"mgm-brand\">{3}</div><div class=\"mgm-round\"><span class=\"mgo-n\">1</span>/{0}</div><div class=\"mgm-score\">👤 <span class=\"mgo-score\">0</span></div></div><div class=\"mgo-stage\" id=\"mgo-stage\"><div class=\"mgo-bg\">{1}</div><div class=\"mgo-beams\"><i></i><i></i><i></i><i></i></div><div class=\"mgo-cand\" id=\"mgo-cand\"><div class=\"mgo-face\" id=\"mgo-face\"></div><div class=\"mgo-splats\" id=\"mgo-splats\"></div></div><div class=\"mgo-podium\"><div class=\"mgo-podium-top\"></div><div class=\"mgo-podium-body\"><i></i><span id=\"mgo-name\"></span></div></div><div class=\"mgo-warn\" id=\"mgo-warn\"></div><div class=\"mgo-target\" id=\"mgo-target\">🎯</div><div class=\"mgo-arrow\" id=\"mgo-arrow\"><span>➜</span><b></b></div><div class=\"mgo-crowd\">{2}</div><div class=\"mgo-pop\" id=\"mgo-pop\"></div><div class=\"mgo-hint\" id=\"mgo-hint\">Ne reste pas sur la cible 🎯 !</div><div class=\"mgo-end\" id=\"mgo-end\" hidden></div></div><div class=\"mgo-pad\"><button class=\"mgo-btn\" data-dir=\"left\" aria-label=\"Esquiver à gauche\">⬅️</button><button class=\"mgo-btn\" data-dir=\"down\" aria-label=\"Se baisser\">⬇️</button><button class=\"mgo-btn\" data-dir=\"right\" aria-label=\"Esquiver à droite\">➡️</button></div>", [OEUFS_N, OEUFS_DECOR_SVG, OEUFS_CROWD_SVG, escapeHtml(((MG.oeufs && MG.oeufs.emoji) || '🥚') + ' ' + ((MG.oeufs && MG.oeufs.label) || L("L'esquive")))]);
    (document.getElementById('app') || document.body).appendChild(el);
    el.querySelector('.mg-quit').addEventListener('click', openAbort);
    el.querySelectorAll('.mgo-btn').forEach(b => b.addEventListener('pointerdown', (e) => { e.preventDefault(); oeufsDodge(b.dataset.dir); }));
    // Glissement sur la scène : la direction est reconnue dès 24 px (réactif)
    const stage = el.querySelector('#mgo-stage');
    let sx = 0, sy = 0, down = false;
    // Sur ordinateur, appuyer sur le portrait lançait le glisser-déposer natif de l'image (pas de swipe) :
    // on le bloque et on capture le pointeur pour que le geste marche aussi en partant du candidat.
    stage.addEventListener('dragstart', (e) => e.preventDefault());
    stage.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button, .mgo-end')) return;
      down = true; sx = e.clientX; sy = e.clientY;
      if (e.pointerType === 'mouse') e.preventDefault();
      try { stage.setPointerCapture(e.pointerId); } catch (_) {}
    });
    stage.addEventListener('pointermove', (e) => {
      if (!down) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      down = false;
      if (Math.abs(dx) > Math.abs(dy)) oeufsDodge(dx > 0 ? 'right' : 'left');
      else if (dy > 0) oeufsDodge('down');
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => stage.addEventListener(t, () => { down = false; }));
    document.addEventListener('keydown', (e) => {
      if (!oeufs || el.hidden) return;
      const d = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down' }[e.key];
      if (d) { e.preventDefault(); oeufsDodge(d); }
    });
    return el;
  }

  function runOeufsGame() {
    const el = ensureOeufsDom();
    const cand = GameState.get().candidate || {};
    const face = el.querySelector('#mgo-face');
    face.innerHTML = (cand.img || cand.photo || cand.id === 'custom') ? avatarMarkup(cand) : '<span class="mgo-emoji">' + (cand.face || '🙂') + '</span>';
    face.classList.toggle('photo', !cand.img);   // photo perso (rectangulaire) → médaillon ; sprites du jeu → sans fond
    face.style.setProperty('--c-color', cand.color || '#9bbcf2');
    el.querySelector('#mgo-name').textContent = String(cand.name || L("Toi")).split(' ').slice(-1)[0].toUpperCase();
    el.querySelector('#mgo-splats').innerHTML = '';
    el.querySelector('.mgo-score').textContent = '0';
    el.querySelector('.mgo-n').textContent = '1';
    el.querySelector('#mgo-end').hidden = true;
    el.querySelector('#mgo-hint').hidden = false;
    el.querySelectorAll('.mgo-proj').forEach(n => n.remove());
    el.classList.remove('over');
    oeufs = { el, i: 0, dodged: 0, hits: 0, electors: 0, proj: null, raf: 0, wait: 0, lane: 1, crouch: false, crouchT: 0, over: false };
    oeufsPlace();
    el.hidden = false;
    oeufs.wait = setTimeout(oeufsThrow, 1100);
  }

  // Position du candidat (place + accroupi)
  function oeufsPlace() {
    const cand = oeufs.el.querySelector('#mgo-cand');
    cand.style.left = OEUFS_LANES[oeufs.lane] + '%';
    cand.classList.toggle('crouch', oeufs.crouch);
  }
  // Point visé dans la scène : place (gauche / centre / droite) et hauteur (tête / buste)
  function oeufsAimPoint(stage, lane, height) {
    const W = stage.clientWidth, H = stage.clientHeight;
    return { x: W * OEUFS_LANES[lane] / 100, y: H * (height === 'head' ? 0.33 : 0.5) };
  }
  function oeufsThrow() {
    if (!oeufs || oeufs.over) return;
    if (oeufs.i >= OEUFS_N) return oeufsFinish();
    const el = oeufs.el, stage = el.querySelector('#mgo-stage'), k = oeufs.i / (OEUFS_N - 1);
    el.querySelector('.mgo-n').textContent = String(oeufs.i + 1);
    // la foule vise surtout là où tu ES (sinon une autre place) ; surtout la tête, parfois le buste
    const lane = Math.random() < 0.7 ? oeufs.lane : [0, 1, 2].filter(l => l !== oeufs.lane)[Math.floor(Math.random() * 2)];
    const height = Math.random() < 0.72 ? 'head' : 'body';
    const from = ['left', 'right', 'front'][Math.floor(Math.random() * 3)];
    const type = OEUFS_PROJ[Math.floor(Math.random() * OEUFS_PROJ.length)];
    const W = stage.clientWidth, H = stage.clientHeight;
    const start = from === 'left' ? { x: -30, y: H * 0.7 } : from === 'right' ? { x: W + 30, y: H * 0.7 } : { x: W * (0.25 + Math.random() * 0.5), y: H + 20 };
    const end = oeufsAimPoint(stage, lane, height);
    const node = document.createElement('div');
    node.className = 'mgo-proj ' + type.k;
    node.innerHTML = type.html;
    stage.appendChild(node);
    // cible 🎯 : là où le projectile va atterrir
    const tgt = el.querySelector('#mgo-target');
    tgt.style.left = end.x + 'px'; tgt.style.top = end.y + 'px';
    tgt.className = 'mgo-target on';
    el.querySelector('#mgo-warn').className = 'mgo-warn on ' + from;
    el.querySelector('#mgo-warn').textContent = '⚠️';
    oeufs.proj = { node, from, type, lane, height, start, end, t0: performance.now(), dur: 1350 - 650 * k };
    posterSound('throw');
    oeufsHint();
    cancelAnimationFrame(oeufs.raf);
    oeufs.raf = requestAnimationFrame(oeufsFrame);
  }
  // Flèche : un geste qui t'enlève de la cible (ou « reste là » si tu n'es pas visé)
  function oeufsHint() {
    const p = oeufs.proj, arrow = oeufs.el.querySelector('#mgo-arrow');
    if (!p) { arrow.className = 'mgo-arrow'; return; }
    const exposed = p.lane === oeufs.lane && !(p.height === 'head' && oeufs.crouch);
    let dir = null, lbl = '';
    if (!exposed) { dir = 'stay'; lbl = L("Reste là !"); }
    else if (p.height === 'head') { dir = 'down'; lbl = L("Baisse-toi !"); }
    else { dir = oeufs.lane === 0 ? 'right' : oeufs.lane === 2 ? 'left' : (Math.random() < 0.5 ? 'left' : 'right'); lbl = L("Écarte-toi !"); }
    if (arrow.dataset.dir === dir && arrow.classList.contains('on')) return;
    arrow.dataset.dir = dir;
    arrow.className = 'mgo-arrow on ' + dir;
    arrow.querySelector('span').textContent = dir === 'stay' ? '✋' : '➜';
    arrow.querySelector('b').textContent = lbl;
  }

  function oeufsFrame(now) {
    if (!oeufs || !oeufs.proj) return;
    const p = oeufs.proj;
    const t = Math.min(1, (now - p.t0) / p.dur);
    const x = p.start.x + (p.end.x - p.start.x) * t;
    const arc = p.from === 'front' ? 0 : Math.sin(t * Math.PI) * 60;   // petite cloche pour les lancers de côté
    const y = p.start.y + (p.end.y - p.start.y) * t - arc;
    const sc = p.from === 'front' ? 0.55 + 0.75 * t : 1;
    p.node.style.transform = 'translate(' + (x - 20) + 'px,' + (y - 20) + 'px) scale(' + sc.toFixed(2) + ') rotate(' + (t * 540).toFixed(0) + 'deg)';
    if (t >= 1) return oeufsImpact();
    oeufs.raf = requestAnimationFrame(oeufsFrame);
  }

  // Gestes : gauche / droite = changer de place (on y reste), bas = se baisser un instant
  function oeufsDodge(dir) {
    if (!oeufs || oeufs.over) return;
    if (dir === 'left' || dir === 'right') {
      const nl = Math.max(0, Math.min(2, oeufs.lane + (dir === 'left' ? -1 : 1)));
      if (nl === oeufs.lane) return;
      oeufs.lane = nl; oeufs.crouch = false; clearTimeout(oeufs.crouchT);
    } else if (dir === 'down') {
      // baissé jusqu'à l'atterrissage du projectile en vol (sinon un court instant)
      oeufs.crouch = true; clearTimeout(oeufs.crouchT);
      if (!oeufs.proj) oeufs.crouchT = setTimeout(oeufsStandUp, OEUFS_CROUCH_MS);
    }
    oeufsPlace(); oeufsHint();
    oeufs.el.querySelector('#mgo-hint').hidden = true;
    posterSound('swish');
    window.GameHaptics?.tick?.();
  }

  function oeufsStandUp() { if (!oeufs || !oeufs.crouch) return; oeufs.crouch = false; oeufsPlace(); oeufsHint(); }
  function oeufsPop(txt, good) {
    const pop = oeufs.el.querySelector('#mgo-pop');
    pop.textContent = txt; pop.className = 'mgo-pop ' + (good ? 'good' : 'bad');
    void pop.offsetWidth; pop.classList.add('show');
  }

  // Impact : touché seulement si le candidat est SUR la cible (même place, et pas baissé
  // quand ça vise la tête). Sinon le projectile s'écrase derrière lui.
  function oeufsImpact() {
    if (!oeufs || !oeufs.proj) return;
    const p = oeufs.proj, el = oeufs.el, cand = el.querySelector('#mgo-cand'), stage = el.querySelector('#mgo-stage');
    oeufs.proj = null;
    el.querySelector('#mgo-warn').className = 'mgo-warn';
    el.querySelector('#mgo-target').className = 'mgo-target';
    el.querySelector('#mgo-arrow').className = 'mgo-arrow';
    const hit = p.lane === oeufs.lane && !(p.height === 'head' && oeufs.crouch);
    p.node.remove();
    if (!hit) {
      oeufs.dodged++; oeufs.electors += OEUFS_GAIN;
      const sp = document.createElement('span');        // tache sur le décor, derrière le candidat
      sp.className = 'mgo-splat mgo-splat-bg ' + p.type.k;
      sp.style.left = p.end.x + 'px'; sp.style.top = p.end.y + 'px';
      sp.style.setProperty('--r', Math.floor(Math.random() * 360) + 'deg');
      stage.appendChild(sp); setTimeout(() => sp.remove(), 1200);
      oeufsPop(L("Esquivé ! +{0} 👤", [OEUFS_GAIN]), true);
      posterSound('thud'); setTimeout(() => posterSound('gain'), 90);
      window.GameHaptics?.light?.();
    } else {
      oeufs.hits++; oeufs.electors -= OEUFS_LOSS;
      const sp = document.createElement('span');
      sp.className = 'mgo-splat ' + p.type.k;
      sp.style.left = (35 + Math.random() * 30) + '%'; sp.style.top = (p.height === 'head' ? 22 + Math.random() * 18 : 55 + Math.random() * 12) + '%';
      sp.style.setProperty('--r', Math.floor(Math.random() * 360) + 'deg');
      const box = el.querySelector('#mgo-splats');
      box.appendChild(sp); while (box.children.length > 5) box.firstChild.remove();
      cand.classList.remove('hit'); void cand.offsetWidth; cand.classList.add('hit');
      oeufsPop((p.type.hit ? W(p.type.hit) : L("Touché ") + (p.type.k === 'flour' ? L("par la farine") : 'par ' + (p.type.k === 'egg' ? L("un œuf") : L("une tomate"))) + ' !') + ' −' + OEUFS_LOSS + ' 👤', false);
      window.GameHaptics?.error?.();
      posterSound(p.type.sound || ('splat-' + (p.type.k === 'egg' ? 'egg' : p.type.k === 'tomato' ? 'tomato' : 'flour'))); setTimeout(() => posterSound('loss'), 120);
    }
    const sc = el.querySelector('.mgo-score');
    sc.textContent = (oeufs.electors > 0 ? '+' : '') + fmtNum(oeufs.electors);
    if (oeufs.crouch) { clearTimeout(oeufs.crouchT); oeufs.crouchT = setTimeout(oeufsStandUp, 260); }   // se relève après l'impact
    oeufs.i++;
    const gap = 520 - 220 * (oeufs.i / OEUFS_N) + Math.random() * 260;
    oeufs.wait = setTimeout(oeufsThrow, gap);
  }

  function oeufsFinish() {
    if (!oeufs || oeufs.over) return;
    oeufs.over = true;
    cancelAnimationFrame(oeufs.raf); clearTimeout(oeufs.wait); clearTimeout(oeufs.crouchT);
    const el = oeufs.el, n = oeufs.dodged, ok = n >= OEUFS_N / 2;
    el.classList.add('over');
    oeufsLast = { dodged: n, total: OEUFS_N, electors: oeufs.electors };
    const box = el.querySelector('#mgo-end');
    box.innerHTML = '<div class="mgu-end-ico">' + (n >= 16 ? '🕺' : ok ? '😅' : '🍳') + '</div>' +
      '<div class="mgu-end-t">' + (n >= 16 ? 'Insaisissable !' : ok ? L("Pas mal esquivé") : L("Omelette géante")) + '</div>' +
      L("<div class=\"mgu-end-s\"><b>{0}</b> esquive{1} sur {2} lancers.</div>", [n, n > 1 ? 's' : '', OEUFS_N]) +
      '<div class="mgu-end-d ' + (oeufs.electors >= 0 ? 'pos' : 'neg') + '">' + (oeufs.electors > 0 ? '+' : '') + fmtNum(oeufs.electors) + ' 👤</div>' +
      L("<button type=\"button\" class=\"mgm-next\">Voir le résultat →</button>");
    box.querySelector('.mgm-next').addEventListener('click', () => { window.GameHaptics?.light(); finishOeufs(); });
    if (ok) { window.GameHaptics?.success(); posterSound('check'); } else window.GameHaptics?.error();
    setTimeout(() => { box.hidden = false; }, 450);
  }
  function finishOeufs() {
    if (!oeufs) return;
    const per = electorsAmount(1, dlgMult()) || 1;
    const pop = oeufs.electors / per;
    if (pop) GameState.applyDelta({ pop, axis: 0 });
    dlg.popDelta = pop; dlg.axisDelta = 0;
    dlg.answers = [{ content: W(OT.memo).replace('{n}', oeufs.dodged).replace('{total}', OEUFS_N), delta: pop }];
    dlg.history = [];
    const el = oeufs.el; oeufs = null;
    if (el) el.hidden = true;
    endScenario();
  }

  // Mémoire inter-scénarios (idée 6) : on retient une trace COMPACTE des
  // dernières déclarations du candidat pour la cohérence future. Persistée
  // au commit. Volontairement bref pour ne pas alourdir l'IA.
  function rememberScenario() {
    try {
      // On ne retient qu'UNE ligne par scénario : la réponse la plus CLIVANTE,
      // celle qui a le plus fait bouger les électeurs (impact absolu maximal).
      const answers = (Array.isArray(dlg.answers) ? dlg.answers : [])
        .filter(a => a && typeof a.content === 'string' && a.content.trim());
      let best = null;
      for (const a of answers) {
        if (!best || Math.abs(a.delta || 0) > Math.abs(best.delta || 0)) best = a;
      }
      // Fallback : si aucun delta n'a été suivi, on garde la dernière réponse.
      if (!best) {
        const myLines = (dlg.history || [])
          .filter(h => h && h.role === 'user' && typeof h.content === 'string')
          .map(h => h.content.trim()).filter(Boolean);
        if (myLines.length) best = { content: myLines[myLines.length - 1] };
      }
      if (best) GameState.pushMemory(`[${dlg.scenario?.type || ''}] ${best.content.trim()}`);
      // Personnage récurrent : +1 rencontre et on retient la phrase marquante.
      const castId = dlg.scenario?.npc?.castId;
      if (castId && GameState.pushCastMemory) GameState.pushCastMemory(castId, best ? best.content : '');
    } catch (e) {}
    tickerDirty = true;   // le bandeau d'info reparlera des nouvelles déclarations
  }

  /* ---------- MODE ARCADE ----------
     Débloqué en gagnant {{le:campagne}} (Premium) : chaque mini-jeu de la frise se rejoue à volonté,
     gratuitement (0 ⚡). Les cases ne bougent pas ; les GAINS comptent : popularité gagnée
     (= {{electeurs}}, jamais de perte) et bulletins d'un scénario (crédités par le serveur). */
  const ARCADE_KEY = 'GAME_ARCADE';
  function arcadeUnlocked() {
    try { if (localStorage.getItem(ARCADE_KEY) === '1') return true; } catch (_) {}
    let won = false; try { won = electionNodeDone(); } catch (_) {}
    if (won) unlockArcade();
    return won;
  }
  function unlockArcade() { try { localStorage.setItem(ARCADE_KEY, '1'); } catch (_) {} }
  function arcadeEntries() {
    const seen = {}, out = [];
    for (let i = 0; i < timeline.length; i++) {
      const k = miniGameKindFor(i);
      if (k === 'appel') continue;                                     // appel vidéo : jamais en arcade
      if (k === 'debat') {
        const sc = scenarioForNode(timeline[i]);
        if (!seen.duel && sc && usesThemeDuel(i, sc)) {
          seen.duel = 1;
          const a = (window.GAME_DUEL && window.GAME_DUEL.arcade) || {};
          out.push({ idx: i, kind: 'duel', emoji: a.emoji || '⚔️', label: a.label || L("Duel") });
        }
        continue;
      }
      if (seen[k] || !isPlayableNode(timeline[i], i)) continue;
      seen[k] = 1;
      out.push({ idx: i, kind: k, emoji: MINIGAME_EMOJI[k] || '🎲', label: MINIGAME_LABEL[k] || k });
    }
    return out;
  }
  function renderArcade() {
    const grid = $('#arcade-grid'); if (!grid) return;
    const list = arcadeEntries(), prem = GameState.isPremium();
    grid.innerHTML = list.length ? list.map(e =>
      '<button class="arcade-card' + (prem ? '' : ' locked') + '" data-action="arcade-play" data-idx="' + e.idx + '"><span class="arcade-emoji">' + escapeHtml(e.emoji) + '</span>' +
      '<b class="arcade-name">' + escapeHtml(e.label) + '</b><span class="arcade-go">' + (prem ? L("Jouer ▶") : L("🔒 Premium")) + '</span></button>').join('')
      : '<p class="arcade-sub">' + L("Aucun mini-jeu dans cette partie.") + '</p>';
  }
  function openArcade() {
    if (!arcadeUnlocked()) { toast(L("Gagne {{ton:campagne}} pour débloquer le mode arcade.")); return; }
    showScreen('arcade'); renderArcade();
  }
  // Case « Mode arcade » au bout de la frise : Premium → page arcade ; sinon pop-up d'explication.
  function onTimelineArcade() {
    window.GameHaptics?.light?.();
    if (GameState.isPremium()) return openArcade();
    $('#modal-arcade').hidden = false;
  }
  function playArcade(idx) {
    if (!GameState.get().candidate) { toast(L("Choisissez d'abord {{un:candidat}}.")); return showScreen('candidate'); }
    if (!timeline[idx]) return;
    if (!GameState.isPremium()) { window.GameHaptics?.error?.(); openPaywall(-1, 'arcade'); return; }   // réservé aux membres Premium
    practice = { prevIdx: activeNodeIndex };
    activeNodeIndex = idx;
    window.GameHaptics?.light?.();
    startScenario(0);
  }
  function endPractice(done) {
    const p = practice; practice = null;
    GameState.abortScenario();                 // popularité / axe d'avant la partie…
    const d = dlg;
    const gain = (done && d) ? Math.max(0, Math.round(Number(d.popDelta) || 0)) : 0;
    if (gain) GameState.applyDelta({ pop: gain, axis: 0 });   // …puis on garde le gain (jamais de perte)
    if (p) activeNodeIndex = p.prevIdx;
    showScreen('arcade'); renderArcade();
    if (!done || !d) return;
    const res = d.result || ((d.kind && d.kind !== 'debat') ? miniGameResultText(d.kind, d.popDelta) : null);
    const fans = gain ? electorsAmount(gain, GameState.get().completed.length) : 0;
    const title = (res && res.title) || L("Bien joué !");
    toast(fans ? title + ' · +' + fmtNum(fans) + ' 👤' : title, 2600);
    if (currentUser && window.Auth && Auth.arcadeReward) {
      Auth.arcadeReward().then((r) => {
        if (!r || typeof r.ballots !== 'number') return;
        celebrateBallots(r.ballots);
        if (r.gain) setTimeout(() => toast(W(L("🎮 Arcade : +{0} {{bulletins}} !", [r.gain])), 2600), 1400);
      }).catch(() => {});
    }
  }

  async function endScenario() {
    if (practice) return endPractice(true);   // mode arcade : rien n'est enregistré
    const storyWasNew = !GameState.isCompleted(activeNodeIndex);
    storyPending = null;
    GameState.markCompleted(activeNodeIndex, timeline, isPlayableNode);
    rememberScenario();
    window.GameTrack?.event('scenario_complete', { node: Number(activeNodeIndex) || 0, gain: Math.round(Number(dlg && dlg.popDelta) || 0) });
    // Campagne : bouton « Recommencer » et ligne « Axe » (masqués à l'Élysée)
    const retryBtnC = document.querySelector('[data-action="retry-scenario"]'); if (retryBtnC) retryBtnC.hidden = !!(dlg && dlg.kind === 'appel');   // un appel ne se rejoue pas
    const axisKeyC = $('#result-axis') && $('#result-axis').closest('.result-stat') && $('#result-axis').closest('.result-stat').querySelector('.stat-key');
    if (axisKeyC) axisKeyC.textContent = 'Axe';

    const positive = dlg.popDelta >= 0;
    $('#result-icon').textContent = positive
      ? (dlg.popDelta > 25 ? '🏆' : '🎉')
      : (dlg.popDelta < -10 ? '😱' : '😬');
    // Vibration de récompense en fin de scénario : gains d'électeurs + bulletins.
    if (positive) window.GameHaptics?.success();
    else window.GameHaptics?.error();
    // Titre + récit adaptés aux mini-jeux (l'axe / la dérive de ligne n'ont pas de sens ici).
    const mgRes = dlg.result || ((dlg.kind && dlg.kind !== 'debat') ? miniGameResultText(dlg.kind, dlg.popDelta) : null);
    if (mgRes) {
      $('#result-title').textContent = mgRes.title;
      $('#result-narrative').textContent = mgRes.narrative;
    } else {
      $('#result-title').textContent = positive ? L("L'opinion vous suit") : L("L'opinion s'éloigne");
      $('#result-narrative').textContent = resultNarrative(dlg.popDelta, dlg.axisDelta);
    }
    // markCompleted a déjà incrémenté completed.length → il inclut ce scénario.
    const resultElectors = electorsAmount(dlg.popDelta, GameState.get().completed.length);
    $('#result-pop').textContent = (dlg.popDelta >= 0 ? '+' : '') + fmtNum(resultElectors) + ' 👤';
    // Carte de partage (débats face à un candidat) : on garde de quoi la générer.
    const isDebateSc = (!dlg.kind || dlg.kind === 'debat') && /^D[ÉE]BAT/i.test(String(dlg.scenario?.type || '')) && dlg.scenario?.npc?.name;
    lastDebateShare = isDebateSc ? {
      opponent: dlg.scenario.npc, answers: (dlg.answers || []).slice(), popDelta: dlg.popDelta, electors: resultElectors,
    } : null;
    const shareDebBtn = $('#btn-share-debate'); if (shareDebBtn) shareDebBtn.hidden = !isDebateSc;
    $('#result-pop').style.color = positive ? 'var(--green)' : 'var(--red)';

    const axisLabel = dlg.axisDelta > 0 ? W('→ {{Droite}}') : (dlg.axisDelta < 0 ? W('← {{Gauche}}') : '· Centre');
    $('#result-axis').textContent = `${axisLabel} (${dlg.axisDelta > 0 ? '+' : ''}${dlg.axisDelta})`;
    // L'axe politique n'a pas de sens dans les mini-jeux (affiches, etc.) → on masque la ligne.
    const axisRow = $('#result-axis') && $('#result-axis').closest('.result-stat');
    if (axisRow) axisRow.style.display = (dlg.kind && dlg.kind !== 'debat') ? 'none' : '';

    // Bulletins gagnés pour ce scénario (10 gratuit, ×2 Basique/Premium, ×5 Premium+).
    // = exactement ce que crédite le serveur (ballotsPerScenario) → affichage fiable.
    const ballotGain = 10 * ballotMult();
    const rb = $('#result-ballots');
    if (rb) rb.textContent = '+' + ballotGain + ' 🗳️';

    // Fin de partie UNIQUEMENT après le second tour (case J-0) ou s'il ne reste
    // plus aucune case jouable. Sinon (ex. un mini-jeu juste avant l'élection qui
    // fait passer currentDay à 0), on affiche le résultat normal et on laisse
    // jouer le second tour.
    const endNode = timeline[activeNodeIndex];
    const isElectionNode = !!(endNode && endNode.day === 0);
    let anyPlayableLeft = false;
    for (let i = 0; i < timeline.length; i++) {
      if (!GameState.isCompleted(i) && isPlayableNode(timeline[i], i)) { anyPlayableLeft = true; break; }
    }
    if (isElectionNode || !anyPlayableLeft) {
      // Fin de partie : on enregistre définitivement la popularité finale.
      GameState.commitScenario();
      const finalPopularity = GameState.get().popularity;
      const finalElectors = electorsAmount(finalPopularity, GameState.get().completed.length);
      const endScreen = finalPopularity >= 75 ? 'end-win' : 'end-lose';   // victoire : popularité ≥ 75 %
      showScreen(endScreen);
      animateEndScreen(endScreen, finalElectors, finalPopularity);
      if (endScreen === 'end-win') { unlockArcade(); const ap = $('#arcade-prem'); if (ap) ap.hidden = GameState.isPremium(); }
      if (endScreen === 'end-win') { const c = GameState.get().candidate; window.GameTrack?.event('campaign_win', { candidate: String(c && c.id || '') }); window.GameHaptics?.heavy(); setTimeout(() => window.GameHaptics?.success(), 220); }   // victoire : vibration forte
      else window.GameHaptics?.error();
      return;
    }

    // Ordre voulu : scénario → PUB → page de fin (avec enregistrement).
    // Interstitiel non-premium, jamais après le tout premier scénario terminé.
    // Page de fin : c'est ICI que la popularité est enregistrée. L'interstitiel
    // classique n'est PLUS avant la page : il passe APRÈS, à la fermeture du
    // résumé (voir handleBackToTimeline) — pour laisser le bouton « ×2 bulletins ».
    GameState.commitScenario();
    doubledThisScenario = false;
    lastScenarioBallotGain = ballotGain;
    // Mode histoire : de quoi raconter la suite au retour sur la frise
    if (storyWasNew && endNode) {
      try { storyPending = { ...storyNodeInfo(activeNodeIndex), fromIdx: activeNodeIndex, popDelta: Number(dlg.popDelta) || 0, electors: resultElectors }; } catch (_) { storyPending = null; }
    }
    // Vibration de fin (gain d'électeurs). Les mini-jeux discours/ClashApp ont déjà
    // leur vibration à leur verdict → on évite le doublon ici.
    if (positive && dlg.kind !== 'discours' && dlg.kind !== 'twitter') window.GameHaptics?.success();
    updateRetryLabel();
    showScreen('result');

    // 3e scénario réussi (le joueur a accroché) : on demandera la permission de notifications APRÈS
    // que le joueur a FERMÉ la page de résumé (voir handleBackToTimeline).
    if (GameState.get().completed.length === 3) askNotifOnResultClose = true;
    // Fin du 3e SCÉNARIO joué (éclair ou classique, quel que soit son type) : on propose
    // de NOTER le jeu (demande native). Pas de pub sur ce scénario. Une fois par appareil.
    if (GameState.get().completed.length === REVIEW_AFTER_SCENARIOS && isNativeStore() && !localStorage.getItem('GAME_REVIEW_ASKED')) {
      suppressAdOnce = true;
      setTimeout(maybeRequestAppReview, 900);
    }
  }

  // Proposition NATIVE de notation App Store (SKStoreReviewController), une fois par
  // appareil. Nécessite un plugin Capacitor de review (voir note) ; sinon no-op.
  const REVIEW_AFTER_SCENARIOS = 3;   // demande de note : à la fin du 3e scénario
  const ADS_FROM_SCENARIO = 4;        // pubs interstitielles : à partir de la fin du 4e scénario
  function maybeRequestAppReview() {
    try {
      if (!isNativeStore()) return;   // iOS (App Store) ou Android (Google Play)
      if (localStorage.getItem('GAME_REVIEW_ASKED')) return;
      const P = window.Capacitor && window.Capacitor.Plugins;
      const plugin = P && (P.InAppReview || P.RateApp || P.AppReview || P.CapacitorRateApp);
      const fn = plugin && (plugin.requestReview || plugin.review || plugin.rateApp);
      if (!plugin || typeof fn !== 'function') return;   // plugin absent → on ne fait rien
      localStorage.setItem('GAME_REVIEW_ASKED', '1');
      Promise.resolve(fn.call(plugin)).catch(() => {});
    } catch (_) {}
  }

  // Gains de bulletins par pub : SUPPRIMÉ (plus aucun bulletin gagnable via pub).
  // `doubledThisScenario`/`suppressAdOnce` restent utilisés par la logique d'interstitiel.
  let doubledThisScenario = false, lastScenarioBallotGain = 0, suppressAdOnce = false;

  /* ---------- ANIMATION DES ÉCRANS DE FIN (sondage 2nd tour + score) ---------- */
  // Report au second tour : 75 % de popularité = 50/50 ; +1 pt ≈ +2 pts de report.
  // Ainsi la barre du sondage est COHÉRENTE avec l'issue (≥75 % → tu passes devant).
  function endRunoffShare(pop) {
    return Math.max(2, Math.min(98, Math.round(50 + (Number(pop) - 75) * 2)));
  }
  function secondTourOpponent() {
    const player = GameState.get().candidate;
    const playerId = player ? normalizeId(player.id) : '';
    const oppId = finaleOpponentId();
    const c = candidates.find(x => normalizeId(x.id) === normalizeId(oppId));
    if (c) return c;
    const o = opponents[oppId] || {};
    return { name: o.name || 'L\'opposant', face: o.face || '🧑', color: '#8a8f98' };
  }
  function animateCount(el, from, to, ms, fmt) {
    if (!el) return;
    const t0 = performance.now();
    (function step(now) {
      const t = Math.min(1, (now - t0) / ms);
      const e = 1 - Math.pow(1 - t, 3);   // easeOutCubic
      el.textContent = fmt(Math.round(from + (to - from) * e));
      if (t < 1) requestAnimationFrame(step);
    })(t0);
  }
  function setEpAvatar(el, cand) {
    if (!el) return;
    // Photo du candidat (comme la fiche / la frise) plutôt qu'un emoji.
    applyCandidateAvatar(el, cand, (cand && cand.face) || '🧑');
    if (cand && cand.color) el.style.borderColor = cand.color;
  }
  function animateEndScreen(screenName, electors, pop) {
    const root = document.querySelector(`.screen[data-screen="${screenName}"]`);
    if (!root) return;
    const player = GameState.get().candidate || { name: L("Toi"), face: '🗳️' };
    const opp = secondTourOpponent();
    const meShare = endRunoffShare(pop);
    const oppShare = 100 - meShare;

    // Identités des deux finalistes
    setEpAvatar(root.querySelector('.ep-me-face'), player);
    setEpAvatar(root.querySelector('.ep-opp-face'), opp);
    const meName = root.querySelector('.ep-me-name');  if (meName)  meName.textContent  = player.name || L("Toi");
    const oppName = root.querySelector('.ep-opp-name'); if (oppName) oppName.textContent = opp.name || 'Adversaire';

    // Barre du sondage : part de 50/50 puis diverge vers le résultat.
    const track = root.querySelector('.ep-bar');
    const bar   = root.querySelector('.ep-bar-me');
    if (track) track.style.background = opp.color || '#8a8f98';
    if (bar) {
      bar.style.background = player.color || 'var(--hl)';
      bar.style.width = '50%';
      requestAnimationFrame(() => { requestAnimationFrame(() => { bar.style.width = meShare + '%'; }); });
    }

    // Pourcentages qui divergent + électeurs qui montent depuis 0.
    animateCount(root.querySelector('.ep-me-pct'),  50, meShare,  1500, v => v + '%');
    animateCount(root.querySelector('.ep-opp-pct'), 50, oppShare, 1500, v => v + '%');
    animateCount(document.getElementById(screenName === 'end-win' ? 'end-win-pop' : 'end-lose-pop'), 0, electors, 1700, v => fmtNum(v) + ' 👤');
  }

  // Recommencer le scénario qu'on vient de terminer : coûte 5 ⚡ (gratuit sur les
  // 3 premiers scénarios, éclair comme complète), annule le gain/perte de popularité
  // et d'électeurs, et relance le même scénario.
  const RETRY_ENERGY_COST = 5;
  const FREE_RETRY_SCENARIOS = 3;
  // completed inclut déjà le scénario qu'on vient de finir (markCompleted).
  function retryCost() {
    return GameState.get().completed.length <= FREE_RETRY_SCENARIOS ? 0 : RETRY_ENERGY_COST;
  }
  function updateRetryLabel() {
    const lbl = $('#retry-label');
    if (lbl) lbl.innerHTML = retryCost() ? L("🔄 Recommencer ({0}&nbsp;⚡)", [RETRY_ENERGY_COST]) : L("🔄 Recommencer");
  }
  function retryScenario() {
    if (!retryBaseline || (dlg && dlg.kind === 'appel')) return handleBackToTimeline();
    const cost = retryCost();
    if (!GameState.hasEnoughEnergy(cost)) { window.GameHaptics?.error(); openInfo('energy'); return; }   // besoin de 5 ⚡
    const base = retryBaseline;
    GameState.undoScenario(base.nodeIndex, base);   // annule la complétion + restaure l'état
    doubledThisScenario = false;
    activeNodeIndex = base.nodeIndex;
    startScenario(cost);   // consomme l'énergie (0 ou 5 ⚡) et relance le scénario à zéro
  }

  async function handleBackToTimeline() {
    // Interstitiel CLASSIQUE à la fermeture du résumé, à la fin de TOUS les mini-jeux
    // (affiches, discours, ClashApp, interview, débat…), sauf :
    //   • les 3 premiers scénarios : la 1re pub arrive à la fin du 4e (ADS_FROM_SCENARIO),
    //   • le scénario qui demande de noter le jeu (suppressAdOnce),
    //   • après la pub « ×2 bulletins » (pour éviter deux pubs d'affilée),
    //   • les payants (noInterstitialAds).
    if (!noInterstitialAds() && !suppressAdOnce && !askNotifOnResultClose && !doubledThisScenario && GameState.get().completed.length >= ADS_FROM_SCENARIO && window.GameAds) {
      let adShown = false;
      try { adShown = await GameAds.showInterstitial(); } catch (_) { adShown = false; }
      // La pop-up « passe Premium » n'apparaît QUE si une vraie pub a été affichée.
      if (adShown && !GameState.isPremium()) { const m = $('#modal-premium-nudge'); if (m) m.hidden = false; }
    }
    suppressAdOnce = false;
    doubledThisScenario = false;
    const story = storyPending; storyPending = null;
    if (story && storyAllowed()) storyFromIdx = story.fromIdx;   // le personnage repart de la case jouée
    showScreen('timeline');
    if (storyFromIdx != null) setTimeout(() => runStory(story), 900);
    // Électeurs ce scénario → 👤 volent vers le chip (gain) ou s'en échappent (perte).
    if (dlg && dlg.popDelta > 0) setTimeout(celebrateElectors, 350);
    else if (dlg && dlg.popDelta < 0) setTimeout(celebrateElectorsLoss, 350);
    // Après le 3e scénario : on demande la permission de notifications une fois
    // le résumé FERMÉ (meilleur moment, action volontaire du joueur).
    if (askNotifOnResultClose) {
      askNotifOnResultClose = false;
      setTimeout(() => {
        window.GameNotifications?.ensurePermission?.()
          .then(ok => { if (ok) { window.GameNotifications?.scheduleEnergyAlerts?.(GameState.get(), GameState.hasBasique()); window.GameNotifications?.scheduleReengagement?.(GameState.get()); } })
          .catch(() => {});
      }, 400);
    }
  }

  /* ===================== MODE HISTOIRE (js/story.js) =====================
     Entre deux cases : la une du journal, le personnage qui marche jusqu'à la case
     suivante, une rencontre en route, un dialogue avec un personnage récurrent. */
  let tlGeom = null, storyPending = null, storyFromIdx = null;
  const STORY_FORMAT_KIND = { debate: 'debat', interview: 'interview', crisis: 'crise', terrain: 'terrain', meeting: 'meeting', negotiation: 'signature', summit: 'interview' };
  function storyNodeInfo(idx) {
    const node = timeline[idx]; if (!node) return null;
    const sc = scenarios.find(x => x.id === node.scenarioId);
    const mg = miniGameKindFor(idx);
    let castId = null, oppName = null;
    if (scenarioFormatOf(node) === 'debate') {
      const o = nodeOpponent(node);
      const c = o && candidates.find(x => normalizeId(x.id) === normalizeId(o));
      oppName = c ? c.name : null;
    } else if (mg === 'debat' && sc) castId = castIdForNode(node, sc.type);
    return { kind: mg !== 'debat' ? mg : (STORY_FORMAT_KIND[scenarioFormatOf(node)] || 'debat'), castId, oppName, label: MINIGAME_LABEL[mg] || nodeLabel(node), day: node.day };
  }
  // la prochaine case jouable (la « frontière » de la campagne)
  function storyCurrentIdx() {
    const i = currentFrontierIndex();
    return i >= 0 && isVisibleNode(timeline[i]) ? i : null;
  }
  function storyLook() {
    const c = GameState.get().candidate; if (!c) return null;
    const female = c.gender === 'f' || (c.gender !== 'm' && genderOfId(c.id) === 'f');
    const headSrc = c.photo || (c.img ? 'theme/assets/portraits/' + c.img + '0.png' : (c.id === 'custom' ? 'theme/assets/portraits/profile.png' : ''));
    return { female, color: c.color || '#6aa8ff', headSrc, headEmoji: c.face };
  }
  function placeStoryWalker(list) {
    if (!window.GameStory || !tlGeom || !list) return;
    const s = GameState.get();
    if (!s.candidate || (currentUser && campaignWon())) return;
    const idx = storyFromIdx != null ? storyFromIdx : storyCurrentIdx();
    if (idx == null) return;
    GameStory.placeWalker(list, tlGeom, idx, storyLook());
  }
  function storyAllowed() {
    const s = GameState.get();
    return !!(window.GameStory && currentUser && s.candidate && !window.GameCoach?.isActive()
      && (s.completed || []).length >= 2 && !document.hidden);
  }
  async function runStory(prev) {
    if (FEATURES.story === false) return;
    try {
      // une pop-up ouverte (offre, notification…) : on attend qu'elle se ferme (30 s max)
      for (let i = 0; i < 75 && document.querySelector('.modal:not([hidden])'); i++) await new Promise(r => setTimeout(r, 400));
      const onTl = $('.screen.active')?.dataset.screen === 'timeline';
      const toIdx = storyCurrentIdx();
      if (!prev || !onTl || toIdx == null || !storyAllowed() || document.querySelector('.modal:not([hidden])')) return;
      const s = GameState.get(), c = s.candidate;
      const nextInfo = storyNodeInfo(toIdx);
      await GameStory.play({
        list: $('#timeline-list'), geom: tlGeom, fromIdx: prev.fromIdx, toIdx, fromDay: prev.day, toDay: s.currentDay,
        n: (s.completed || []).length, cast, fmt: fmtNum, dayEl: $('#tl-day'),
        player: { name: c.name, first: String(c.name || '').split(' ')[0], look: storyLook() },
        prev, next: nextInfo,
        applyPop(delta) {
          GameState.applyDelta({ pop: delta });
          const gained = electorsAmount(Math.abs(delta), GameState.get().completed.length);
          const e = $('#hud-electors'); if (e) e.textContent = fmtNum(totalElectors());
          if (delta > 0) celebrateElectors(); else celebrateElectorsLoss();
          return gained;
        },
      });
    } catch (e) { console.warn('[story]', e); }
    finally {
      storyFromIdx = null;
      placeStoryWalker($('#timeline-list'));
    }
  }

  // Tests en local uniquement : naviguer entre les écrans, tester le dialogue sans IA.
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) {
    window.__go = (name) => showScreen(name);
    // Teste le dialogue (frappe + bouton « passer ») sans IA ni partie en cours
    window.__dlgTest = (line) => {
      dlg = { scenario: { npc: { role: 'JOURNALISTE' } }, turn: 0, history: [], answers: [], typing: false, awaitingAI: true, kind: 'debat' };
      showScreen('dialogue'); setSpeaker('npc');
      typeLine(line, () => scheduleChoices([{ label: L("En taxant les superprofits."), delta: 2 }, { label: L("Avec la croissance, évidemment."), delta: 0 }, { label: L("Je ne vous répondrai pas."), delta: -2 }]));
    };
    // Lance un mini-jeu sans passer par la frise : __mg('poster' | 'twitter' | 'manif' | 'budget' | 'urne' | 'oeufs')
    window.__mg = (kind) => {
      dlg = { scenario: { npc: {} }, turn: 0, popDelta: 0, axisDelta: 0, typing: false, awaitingAI: false, history: [], answers: [], kind };
      const run = { poster: runPosterGame, twitter: runClashGame, manif: runManifGame, budget: runBudgetGame, urne: runUrneGame, oeufs: runOeufsGame }[kind];
      if (run) run();
    };
  }
  // Tests en local uniquement (jamais en ligne) : valider des cases et rejouer la séquence.
  if (/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.__story = {
    complete(n) {
      applyCampaignMode();   // la bonne frise (éclair / complète) avant de valider
      for (let i = 0, k = 0; i < timeline.length && k < n; i++) if (isPlayableNode(timeline[i], i) && !GameState.isCompleted(i)) { GameState.markCompleted(i, timeline, isPlayableNode); k++; }
      showScreen('timeline');
    },
    run(popDelta = 12) {
      const done = GameState.get().completed, fromIdx = done[done.length - 1];
      storyFromIdx = fromIdx; renderTimeline();
      return runStory({ ...storyNodeInfo(fromIdx), fromIdx, popDelta, electors: electorsAmount(popDelta, done.length) });
    },
  };

  // Titre + récit de fin propres à chaque mini-jeu (pas de « statu quo / dérive de ligne »).
  /* ---------- CASE « COUP DE FIL » : appel vidéo avec un rival, noté par l'IA ---------- */
  let callLast = { verdict: '', opp: '' };
  let pendingCallEnergy = 0;   // énergie à débiter quand l'appel de la case a vraiment eu lieu
  function runCallScenario() {
    const node = timeline[activeNodeIndex];
    const opp = callOpponent(node);
    callLast = { verdict: '', opp: opp ? opp.name : '' };
    const back = (msg) => { pendingCallEnergy = 0; GameState.abortScenario(); showScreen('timeline'); if (msg) toast(msg, 2600); };
    if (!opp || !window.Call || !Call.startScenario) return back(L("📞 Appel indisponible sur cet appareil."));
    Call.startScenario(opp.id, {
      free: !node.plusOnly,
      onEnd: async (res, why) => {
        const cost = pendingCallEnergy; pendingCallEnergy = 0;
        if (!res && why === 'mic') {
          // Micro refusé : pas d'énergie consommée ; la campagne continue sur la case suivante.
          GameState.abortScenario();
          GameState.skipNode(activeNodeIndex);
          showScreen('timeline');
          toast(L("🎙️ Micro refusé : case passée. Tu pourras revenir dessus en autorisant le micro."), 3600);
          return;
        }
        if (!res && why === 'locked' && currentUser) { currentUser.callScenUsed = true; }
        if (!res) return back();   // jamais décroché (réseau…) : pas d'énergie consommée, la case reste à jouer
        if (cost) GameState.consumeEnergy(cost);
        if (!node.plusOnly && currentUser) currentUser.callScenUsed = true;   // case gratuite consommée (compte)
        let j = null;
        try { j = await window.Auth.callJudge(res.candidateId, res.log); } catch (_) {}
        const said = (res.log || []).filter(l => l.role === 'user').length;
        const pop = (j && typeof j.score === 'number') ? j.score : Math.min(10, said * 2);
        callLast = { verdict: (j && j.verdict) || '', opp: opp.name };
        if (pop) GameState.applyDelta({ pop, axis: 0 });
        dlg.popDelta = pop; dlg.axisDelta = 0;
        dlg.answers = [{ content: L("Coup de fil avec {0}", [opp.name]) + (callLast.verdict ? ' : ' + callLast.verdict : ''), delta: pop }];
        dlg.history = [];
        endScenario();
      },
    });
  }

  function miniGameResultText(kind, pop) {
    if (kind === 'appel') {
      const who = callLast.opp || L("ton rival");
      const v = callLast.verdict;
      if (pop > 20)  return { title: L("Tu lui as raccroché au nez !"), narrative: v || L("{0} ne s'en remet pas : l'appel tourne déjà sur les réseaux.", [who]) };
      if (pop > 8)   return { title: L("Duel gagné"), narrative: v || L("Tu as tenu tête à {0}, réplique après réplique.", [who]) };
      if (pop >= 0)  return { title: L("Match nul au téléphone"), narrative: v || L("Quelques bonnes répliques de part et d'autre.") };
      if (pop > -12) return { title: L("Appel compliqué"), narrative: v || L("{0} a pris le dessus sur la fin.", [who]) };
      return { title: L("Démonté au téléphone"), narrative: v || L("{0} t'a laminé : l'enregistrement fait le tour des rédactions.", [who]) };
    }
    const R = (MG[kind] && MG[kind].results) || [];
    const pick = (i) => { const r = R[Math.min(i, R.length - 1)]; return r ? { title: W(r[0]), narrative: W(r[1]) } : null; };
    let i;
    if (kind === 'oeufs') { const n = oeufsLast.dodged; i = n >= 18 ? 0 : n >= 13 ? 1 : n >= 9 ? 2 : n >= 5 ? 3 : 4; }
    else if (kind === 'urne') i = urneLastCaught ? 0 : urneLastCount >= 60 ? 1 : urneLastCount > 0 ? 2 : 3;
    else i = pop > 25 ? 0 : pop > 10 ? 1 : pop >= 0 ? 2 : pop > -15 ? 3 : 4;
    return pick(i) || { title: pop >= 0 ? L("Bien joué") : L("Raté"), narrative: '' };
  }

  function resultNarrative(pop, axis) {
    const drift = GameState.drift();
    let driftLine = '';
    if (drift > 35) driftLine = L(" {{Tes:electeurs}} historiques ne te reconnaissent plus.");
    else if (drift > 22) driftLine = L(" Ton positionnement commence à brouiller ton image.");
    else if (drift < 8) driftLine = L(" Tu restes parfaitement fidèle à {{ton:ligne}}, {{tes:electeurs}} apprécient.");

    if (pop > 25) return L("Performance remarquée. Les éditorialistes parlent de « moment ».{0}", [driftLine]);
    if (pop > 10) return L("Échange maîtrisé. Tu gagnes en crédibilité, sans triomphalisme.{0}", [driftLine]);
    if (pop >= 0) return L("Pas de faute majeure. Statu quo. Les chaînes attendent mieux la prochaine fois.{0}", [driftLine]);
    if (pop > -10) return L("Quelques formules malheureuses. Ton équipe rectifie déjà sur les réseaux.{0}", [driftLine]);
    return L("Séquence catastrophique. Les chaînes en boucle ressortent tes pires extraits.{0}", [driftLine]);
  }

  /* ---------- PARTAGE DU SCORE ---------- */
  const SHARE_URL = 'https://' + (BRAND.domain || location.host) + '/get';

  function buildShareText() {
    const st   = GameState.get();
    const cand = st.candidate;
    const pop  = st.popularity;
    const electors = electorsAmount(st.popularity, st.completed.length);
    const who  = cand ? `${cand.face || '🗳️'} ${cand.name}${cand.party ? `, ${cand.party}` : ''}` : L("{{Mon:candidat}}");
    const activeScreen = $('.screen.active')?.dataset.screen;

    let lines;
    if (activeScreen === 'end-win') {
      lines = [
        L("🏆 TU DEVIENS {{PRESIDENT}} !"),
        '',
        who,
        `👤 ${fmtNum(electors)} {{electeurs}} conquis`,
        '',
        L("Tu penses faire mieux que moi {{au:election}} ? 🇫🇷"),
      ];
    } else if (activeScreen === 'end-lose') {
      lines = [
        L("📉 Battu·e d'un cheveu {{au:election}}…"),
        '',
        who,
        `👤 ${fmtNum(electors)} {{electeurs}} conquis`,
        '',
        L("À toi de tenter ta chance et de viser {{le:elysee}} 🇫🇷"),
      ];
    } else {
      const deltaTxt = dlg && typeof dlg.popDelta === 'number'
        ? L("\n{0} Dernière séquence : {1}{2} 👤", [dlg.popDelta >= 0 ? '🔥' : '🥶', dlg.popDelta >= 0 ? '+' : '', fmtNum(electorsAmount(dlg.popDelta, dlgMult()))])
        : '';
      lines = [
        L("🗳️ Je fais {{campagne}} pour {{le:elysee}} !"),
        '',
        who,
        `👤 ${fmtNum(electors)} {{electeurs}}${deltaTxt}`,
        L("⏳ Plus que J-{0} avant {{la:election}}", [st.currentDay]),
        '',
        L("Tu penses gérer {{un:campagne}} mieux que moi ? 🇫🇷"),
      ];
    }

    lines.push(L("👉 Joue à {0} {1}", [BRAND.name || '', SHARE_URL]));
    return lines.join('\n');
  }

  async function copyToClipboard(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) { /* on tente le fallback ci-dessous */ }
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return ok;
    } catch (e) {
      return false;
    }
  }

  /* ---------- Carte de partage 9:16 (fin de débat) ---------- */
  let lastDebateShare = null, refLinkCache = null;
  async function myInviteLink() {
    if (refLinkCache) return refLinkCache;
    try { const r = await Auth.referral(); if (r && r.link) refLinkCache = r.link; } catch (_) {}
    return refLinkCache || SHARE_URL;
  }
  function candSrc(c) {
    if (!c) return null;
    if (c.photo) return c.photo;
    if (c.img) return 'theme/assets/portraits/' + c.img + '0.png';
    if (c.id === 'custom') return 'theme/assets/portraits/profile.png';
    return null;
  }
  // Meilleure punchline : la réponse qui a rapporté le plus ; sinon la plus « punchy ».
  function bestLine(lines, deltas) {
    const L = (lines || []).map((t, i) => ({ t: String(t || '').trim(), d: deltas ? (deltas[i] || 0) : 0 })).filter(x => x.t.length > 3);
    if (!L.length) return '';
    const score = x => x.d * 10 + (/[!?]/.test(x.t) ? 3 : 0) + (x.t.length >= 25 && x.t.length <= 180 ? 4 : 0) - (x.t.length > 260 ? 6 : 0);
    return L.sort((a, b) => score(b) - score(a))[0].t;
  }
  async function openDebateShareCard() {
    const d = lastDebateShare; if (!d || !window.ShareCard) return;
    const me = GameState.get().candidate || {};
    const win = d.popDelta > 0;
    window.ShareCard.open({
      kicker: L("{{LE:DEBAT}}"),
      player: { name: me.name || L("Moi"), src: candSrc(me), face: me.face },
      opponent: { name: d.opponent.name, src: candSrc(d.opponent), face: d.opponent.face },
      outcome: win ? 'win' : 'loss',
      resultTitle: win ? L("{{DEBAT}} GAGNÉ") : L("{{DEBAT}} PERDU"),
      resultSub: (d.popDelta >= 0 ? '+' : '') + fmtNum(d.electors).replace(/,/g, '\u202f') + ' {{electeurs}}',
      punchline: bestLine(d.answers.map(a => a.content), d.answers.map(a => a.delta)),
      link: await myInviteLink(),
      shareText: L("J'ai débattu face à {0} sur {{marque}} 🗳️ Viens me défier 👉 {1}", [d.opponent.name, await myInviteLink()]),
    });
  }
  window.GameShareCard = { bestLine, candSrc, myInviteLink };

  async function shareScore(btn) {
    const text = buildShareText();

    // Sur mobile (app native / navigateur compatible), on propose la feuille
    // de partage native, plus naturel pour envoyer à un ami.
    if (navigator.share) {
      try {
        await navigator.share({ title: BRAND.name || '', text, url: SHARE_URL });
        return;
      } catch (e) {
        if (e && e.name === 'AbortError') return; // l'utilisateur a annulé
        // sinon : on retombe sur la copie presse-papier
      }
    }

    const ok = await copyToClipboard(text);
    if (ok) {
      toast(L("📋 Score copié, partage-le à tes amis !"), 3000);
      if (btn) {
        const lbl = btn.querySelector('.btn-label');
        const original = lbl ? lbl.textContent : null;
        if (lbl) lbl.textContent = L("✓ Copié dans le presse-papier");
        btn.classList.add('is-copied');
        setTimeout(() => {
          if (lbl && original !== null) lbl.textContent = original;
          btn.classList.remove('is-copied');
        }, 2200);
      }
    } else {
      toast(L("Impossible de copier automatiquement 😕"), 3000);
    }
  }

  /* ---------- MONUMENT POPUP ---------- */
  function openMonumentPopup(mon) {
    $('#monument-popup-img').src = COLLECTIBLES_DIR + mon.img + '.png';
    $('#monument-popup-img').alt = mon.name;
    $('#monument-popup-name').textContent = mon.name;
    $('#monument-popup-anecdote').textContent = mon.anecdote;
    $('#modal-monument').hidden = false;
  }
  function closeMonumentPopup() { $('#modal-monument').hidden = true; }

  /* ---------- ABORT MODAL ---------- */
  function openAbort()  { $('#modal-abort').hidden = false; }
  function closeAbort() { $('#modal-abort').hidden = true; }
  // Duel du thème : GAME_DUEL.play(ctx) → Promise<{ popDelta, title, narrative, memo } | null (abandon)>.
  function runThemeDuel(node, sc) {
    dlg.kind = 'duel';
    const runId = dlg.runId;
    const player = GameState.get().candidate || {};
    const opponent = candidates.find(c => normalizeId(c.id) === normalizeId(sc.npc.candidateId)) || sc.npc;
    let p;
    try {
      p = window.GAME_DUEL.play({ player, opponent, scenario: sc, node, finale: !!(node && node.day === 0), seed: runId,
        stakeUp: Number(sc.stakeUp) || 12, stakeDown: Number(sc.stakeDown) || 24, mult: dlgMult() });
    } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then((r) => {
      if (!r || !dlg || dlg.runId !== runId) return;   // abandon (géré par la fenêtre « Quitter »)
      const pop = Number(r.popDelta) || 0;
      if (pop) GameState.applyDelta({ pop, axis: 0 });
      dlg.popDelta = pop; dlg.axisDelta = 0; dlg.history = [];
      dlg.answers = r.memo ? [{ content: String(r.memo), delta: pop }] : [];
      dlg.result = (r.title || r.narrative) ? { title: String(r.title || ''), narrative: String(r.narrative || '') } : null;
      endScenario();
    }).catch((e) => { console.warn('[duel]', e); toast(L("Oups, {{le:debat}} n'a pas pu se lancer.")); GameState.abortScenario(); showScreen('timeline'); });
  }
  // Coupe proprement un mini-jeu en cours (timers/état) et cache son overlay.
  function cleanupMiniGames() {
    try { if (window.GAME_DUEL && typeof window.GAME_DUEL.stop === 'function') window.GAME_DUEL.stop(); } catch (_) {}
    if (typeof poster !== 'undefined' && poster) { poster.over = true; if (poster.raf) cancelAnimationFrame(poster.raf); if (poster.el) poster.el.hidden = true; poster = null; }
    if (typeof discours !== 'undefined' && discours) { const el = discours.el; discours = null; if (el) el.hidden = true; }
    if (typeof clash !== 'undefined' && clash) { const el = clash.el; clash = null; if (el) el.hidden = true; }
    if (typeof urne !== 'undefined' && urne) { clearInterval(urne.timer); const el = urne.el; urne = null; if (el) el.hidden = true; }
    if (typeof oeufs !== 'undefined' && oeufs) { cancelAnimationFrame(oeufs.raf); clearTimeout(oeufs.wait); clearTimeout(oeufs.crouchT); const el = oeufs.el; oeufs = null; if (el) el.hidden = true; }
    if (typeof budget !== 'undefined' && budget) { const el = budget.el; budget = null; if (el) el.hidden = true; }
    if (typeof manif !== 'undefined' && manif) { clearInterval(manif.timer); const el = manif.el; manif = null; if (el) { el.hidden = true; el.classList.remove('kb-open'); el.style.top = ''; el.style.bottom = ''; el.style.height = ''; } }
  }
  function confirmAbort() {
    closeAbort();
    if (dlg && dlg._choicesTimer) { clearTimeout(dlg._choicesTimer); dlg._choicesTimer = null; dlg._choicesNow = null; }
    cleanupMiniGames();          // arrête aussi affiches / discours / ClashApp
    GameState.abortScenario();   // popularité/axe reviennent à l'avant-scénario
    showScreen('timeline');
  }

  /* ---------- POP FLASH FEEDBACK ---------- */
  function flashPopDelta(delta) {
    if (!delta) return;
    if (dlg && dlg.kind === 'debat' && document.querySelector('.screen.active')?.dataset.screen === 'dialogue') charReact(delta);
    const electors = electorsAmount(delta, dlgMult());   // delta de popularité → électeurs (×échelle)
    const overlay = $('#flash-overlay');
    const badge = $('#pop-badge');
    const cls = delta > 0 ? 'flash-pos' : 'flash-neg';
    overlay.className = 'flash-overlay';
    badge.className = 'pop-badge';
    void overlay.offsetWidth; // restart animation
    void badge.offsetWidth;
    overlay.classList.add(cls);
    badge.textContent = (electors > 0 ? '+' : '') + fmtNum(electors) + ' 👤';   // espace insécable → même ligne
    badge.classList.add(cls);
    // Le nombre d'électeurs (chip) réagit aussi : flash vert (hausse) / rouge (baisse).
    const dlgPop = $('#dlg-pop');
    if (dlgPop) {
      dlgPop.classList.remove('dlg-pop-up', 'dlg-pop-down');
      void dlgPop.offsetWidth;
      dlgPop.classList.add('dlg-pop-flash', delta > 0 ? 'dlg-pop-up' : 'dlg-pop-down');
      setTimeout(() => dlgPop.classList.remove('dlg-pop-up', 'dlg-pop-down'), 550);
    }
  }

  /* ---------- PAYWALL ---------- */
  let paywallNodeIndex = -1;
  // Promo par offre : barre le prix de référence et affiche le vrai prix (plus bas) dessous.
  // N'affiche la promo QUE si le prix réel est bien inférieur au prix de référence.
  const TIER_REF_EUR = {};   // prix de référence barrés (theme.js → monetization.tiers[].refEur)
  Object.entries(MON.tiers || {}).forEach(([k, v]) => { const r = v && (v.ref != null ? v.ref : v.refEur); if (r) TIER_REF_EUR[k] = r; });
  // Prix réels connus (pour la ligne « Seulement X de plus que Premium »).
  const TIER_PRICE = {};
  // Formate un montant comme un prix déjà affiché (même devise, même séparateur).
  function fmtLikePrice(str, v) {
    const m = String(str || '').match(/\d+(?:[.,]\d{1,2})?/);
    if (!m) return I18N.money(v);
    const sep = /[.,]/.test(m[0]) ? m[0].match(/[.,]/)[0] : ',';
    return String(str).replace(m[0], v.toFixed(2).replace('.', sep));
  }
  function updateUpsellLine() {
    const el = $('#pw-upsell'), diffEl = $('#pw-upsell-diff'); if (!el || !diffEl) return;
    const a = TIER_PRICE.premium, b = TIER_PRICE.premiumplus;
    const cur = GameState.getTierLevel ? GameState.getTierLevel() : 0;
    const premCard = document.querySelector('.pw-tier[data-tier="premium"]');
    const show = !!(a && b && b.euros > a.euros && !paywallOnlyPlus && cur < 2 && premCard && !premCard.hidden);
    if (show) diffEl.textContent = fmtLikePrice(b.str, b.euros - a.euros);
    el.hidden = !show;
  }
  function applyTierPromo(tier, realStr, euros) {
    if (realStr && Number.isFinite(euros)) { TIER_PRICE[tier] = { str: realStr, euros }; }
    const ref = TIER_REF_EUR[tier];
    const card = document.querySelector(`.pw-tier[data-tier="${tier}"]`);
    const wrap = card && card.querySelector('.pw-price-promo');
    const now = $('#pw-price-' + tier);
    const old = $('#pw-old-' + tier);
    const tag = $('#pw-promo-' + tier);
    if (now && realStr) now.textContent = realStr;
    const isPromo = Number.isFinite(euros) && Number.isFinite(ref) && euros < ref - 0.005;
    if (old) old.hidden = !isPromo;
    if (wrap) wrap.classList.toggle('is-promo', isPromo);
    if (card) card.classList.toggle('is-promo', isPromo);
    if (tag && isPromo) {
      const pct = Math.round((1 - euros / ref) * 100);
      tag.textContent = pct >= 5 ? `🔥 Promo −${pct}%` : '🔥 Promo';
    }
    // Reflète le prix sur le bouton dès qu'il est connu (variante B, offre achetable).
    const cur = GameState.getTierLevel ? GameState.getTierLevel() : 0;
    const cta = card && card.querySelector('.pw-tier-cta');
    if (cta && !((TIER_LEVELS[tier] || 0) > 0 && cur >= (TIER_LEVELS[tier] || 0))) {
      cta.textContent = tierCtaLabel(tier);
    }
    updateUpsellLine();
  }
  function fmtPrice(cents, currency) {
    const amount = (Number(cents) || 0) / 100;
    try {
      return new Intl.NumberFormat(navigator.language || I18N.tag, { style: 'currency', currency: (currency || I18N.currency).toUpperCase() }).format(amount);
    } catch (_) { return I18N.money(amount, currency); }
  }
  // iOS : ne montre que les offres dont le produit App Store est réellement
  // chargé (les non-validées restent masquées ; elles réapparaissent seules une
  // fois approuvées par Apple). En sandbox/TestFlight, tout se charge → visible.
  function refreshIapCards() {
    const store = getIapStore();
    let anyShown = false;
    Object.entries(IAP_TIER_PRODUCTS).forEach(([tier, id]) => {
      const card = document.querySelector(`.pw-tier[data-tier="${tier}"]`);
      if (!card) return;
      const product = store && store.get(id);
      const offer = product && (typeof product.getOffer === 'function' ? product.getOffer() : (product.offers && product.offers[0]));
      const available = !!(product && offer) && !tierHidden(tier);
      card.hidden = !available;
      if (available) anyShown = true;
    });
    const loading = $('#pw-loading');
    if (loading) loading.hidden = anyShown;   // cache le "chargement" dès qu'une offre est prête
    applyTierLocks();
  }
  // Offres masquées pour l'instant (non disponibles) — Basique est retiré.
  const HIDDEN_TIERS = ['basique'];
  // Paywall des APPELS : seule l'offre Premium+ les débloque → on n'affiche qu'elle.
  let paywallOnlyPlus = false;
  const tierHidden = (tier) => HIDDEN_TIERS.includes(tier) || (paywallOnlyPlus && tier !== 'premiumplus');
  function showAllPaywallCards() {
    document.querySelectorAll('.pw-tier').forEach(c => { c.hidden = tierHidden(c.dataset.tier); });
    const loading = $('#pw-loading'); if (loading) loading.hidden = true;
    applyTierLocks();
  }
  // Verrouille les offres inférieures/égales à celle déjà possédée : elles restent
  // visibles mais non achetables, avec un message (ex. Premium ne peut plus acheter Basique).
  const TIER_LEVELS = { basique: 1, premium: 2, premiumplus: 3 };
  // Le prix sur le bouton réduit l'anxiété du clic : « Débloquer · 9,99 € ».
  function tierCtaLabel(tier) {
    const now = $('#pw-price-' + tier);
    const price = now && now.textContent ? now.textContent.trim() : '';
    return price ? L("Débloquer · {0}", [price]) : L("Débloquer");
  }
  function applyTierLocks() {
    const cur = GameState.getTierLevel ? GameState.getTierLevel() : 0;
    document.querySelectorAll('.pw-tier').forEach(card => {
      const lvl = TIER_LEVELS[card.dataset.tier] || 0;
      const cta = card.querySelector('.pw-tier-cta');
      if (lvl > 0 && cur >= lvl) {
        card.classList.add('pw-locked');
        card.setAttribute('disabled', '');
        if (cta) cta.textContent = (cur === lvl) ? L("✓ Offre déjà active") : L("✓ Offre supérieure déjà possédée");
      } else {
        card.classList.remove('pw-locked');
        card.removeAttribute('disabled');
        // Variante A (ancienne) : CTA sobre « Choisir ». Variante B : prix sur le bouton.
        if (cta) cta.textContent = tierCtaLabel(card.dataset.tier);
      }
    });
    updateUpsellLine();
  }

  let paywallReturnScreen = null;
  // En-têtes du paywall selon ce qui a bloqué le joueur.
  // Noms tirés du thème : 3 rivaux connus et les personnages exclusifs Premium+.
  const PW_RIVALS = candidates.filter(c => !c.exclusive).slice(0, 3).map(c => c.name.split(' ').slice(-1)[0]).join(', ');
  const PW_LEGENDS = candidates.filter(c => c.exclusive).map(c => c.name).join(L(" et "));
  // Portraits animés du paywall (Premium : 3 rivaux · Premium+ : les exclusifs) + noms des exclusifs.
  (function fillPaywallRoster() {
    const pool = { rival: candidates.filter(c => !c.exclusive), legend: candidates.filter(c => c.exclusive) };
    document.querySelectorAll('img[data-pw]').forEach((im) => {
      const c = (pool[im.dataset.pw] || [])[Number(im.dataset.i) || 0];
      if (c && c.img) im.src = 'theme/assets/portraits/' + c.img + (im.dataset.f || '0') + '.png';
      else im.closest('.pwc')?.remove();
    });
    const legends = pool.legend;
    document.querySelectorAll('.pw-legends-names').forEach((el) => { el.innerHTML = legends.map(c => '<strong>' + escapeHtml(c.name) + '</strong> ' + (c.face || '')).join(L(" et ")); });
    document.querySelectorAll('.pw-legends-short').forEach((el) => { el.textContent = legends.map(c => c.name.split(' ').slice(-1)[0]).join(' ' + L("et") + ' '); });
  })();
  // Fonctions coupées par le thème (theme.js → features) : les éléments [data-feature="x"] disparaissent.
  document.querySelectorAll('[data-feature]').forEach((el) => { if (FEATURES[el.dataset.feature] === false) el.remove(); });
  // Choix du format : nombre d'étapes et jour de départ tirés des frises du thème.
  document.querySelectorAll('.cmode-n-eclair').forEach((el) => { el.textContent = timelineEclair.length; });
  document.querySelectorAll('.cmode-start').forEach((el) => { el.textContent = (THEME.game && THEME.game.startDay) || 300; });
  // Marque : wordmark desktop, liens réseaux sociaux et stores (theme.js → brand).
  (function fillBrand() {
    const wm = Array.isArray(BRAND.wordmark) ? BRAND.wordmark : [BRAND.name || ''];
    document.querySelectorAll('[data-wordmark]').forEach((el) => { el.textContent = wm[Number(el.dataset.wordmark)] || ''; });
    // brand.sideLogo : le logo du jeu au-dessus du nom (blanc, contour noir) au lieu du wordmark coloré.
    if (BRAND.sideLogo) document.querySelectorAll('.brand-side').forEach((side) => {
      side.classList.add('brand-side-logo');
      if (side.querySelector('.brand-logo')) return;
      const img = document.createElement('img');
      img.className = 'brand-logo'; img.alt = ''; img.draggable = false;
      img.src = typeof BRAND.sideLogo === 'string' ? BRAND.sideLogo : 'theme/assets/logo.png';
      side.prepend(img);
    });
    document.querySelectorAll('.pw-rivals-short').forEach((el) => { el.textContent = PW_RIVALS; });
    const links = { instagram: INSTAGRAM_URL, tiktok: TIKTOK_URL };
    document.querySelectorAll('[data-brand-link]').forEach((a) => {
      const u = links[a.dataset.brandLink];
      if (u) a.href = u; else a.remove();
    });
    const as = document.getElementById('appstore-banner'); if (as) { if (APPSTORE_URL) as.href = APPSTORE_URL; else as.remove(); }
    const ps = document.getElementById('playstore-banner'); if (ps) { if (BRAND.playStoreLive) ps.href = PLAYSTORE_URL; else ps.remove(); }
  })();
  const PAYWALL_HEADERS = {
    default:   { title: L("Affronte-les tous."),                       sub: W(L("{{Debats}} face à ")) + PW_RIVALS + W(L(". Toute {{la:campagne}}, jusqu'à {{la:election}}.")) },
    debate:    { title: W(L("Débloque ce {{debat}}.")),                sub: W(L("Affronte les grands {{candidats}} en face-à-face, et toute {{la:campagne}} jusqu'à {{la:election}}.")) },
    scenario:  { title: L("Débloque ce scénario."),                    sub: W(L("Tous les scénarios premium, et toute {{la:campagne}} jusqu'à {{la:election}}.")) },
    energy:    { title: L("Fini d'attendre."),                        sub: W(L("Énergie illimitée, zéro pub, toute {{la:campagne}} jusqu'à {{la:election}}.")) },
    custom:    { title: L("Écris tes propres réponses en illimité."),  sub: L("Réponds ce que tu veux, dans tous les scénarios : l'IA juge chacune de tes répliques.") },
    bot:       { title: W(L("{{Debats}} contre les bots en illimité.")), sub: L("Entraîne-toi autant que tu veux contre l'IA, sans limite de parties.") },
    ads:       { title: L("Joue sans aucune pub."),                    sub: L("Plus aucune publicité entre tes scénarios, et énergie illimitée.") },
    candidate: { title: L("Incarne les légendes."),                    sub: (PW_LEGENDS || W(L("Des {{candidats}} exclusifs"))) + L(", jouables en exclusivité avec Premium+.") },
    slots:     { title: W(L("Mène deux {{campagnes}} à la fois.")),     sub: W(L("Un 2ᵉ {{candidat}} en parallèle, avec Premium+.")) },
    notebook:  { title: L("Ton carnet, sans limite."),                 sub: L("Note tes positions : l'IA s'en souvient dans tous tes scénarios.") },
    ballots:   { title: W(L("Double tes {{bulletins}}.")),              sub: W(L("{{Bulletins}} ×2 à chaque scénario, et 250 {{bulletins}} offerts.")) },
    party:     { title: W(L("Fonde ton {{clan}}.")),                    sub: W(L("Avec Premium : crée ton {{clan}} (5 membres), choisis son nom et sa photo, discute avec tes membres et grimpe au classement.")) },
    partyplus: { title: W(L("Un {{clan}} de 10 membres.")),             sub: W(L("Avec Premium+ : ton {{clan}} passe de 5 à 10 places. Plus de membres, plus de trophées, plus de chances de finir sur le podium.")) },
    arcade:    { title: L("Le mode arcade, en illimité."),             sub: L("Rejoue tous les mini-jeux quand tu veux, sans énergie, avec Premium.") },
    plusnode:  { title: L("Débloque les cases Premium+."),            sub: W(L("Avec Premium+ : toutes les cases exclusives de {{la:campagne}}, et tous les autres avantages.")) },
  };

  let pwLoadTimer = 0;
  async function openPaywall(idx, reason) {
    paywallNodeIndex = idx;
    window.GameTrack?.event('paywall_view', { reason: String(reason || '') });
    // Mémorise l'écran d'où l'on vient (pour y revenir en fermant).
    const cur = $('.screen.active')?.dataset.screen;
    if (cur && cur !== 'paywall') paywallReturnScreen = cur;
    const err = $('#paywall-error');
    const foot = $('#paywall-foot');
    if (err) err.hidden = true;
    // Header contextuel : on nomme la fonctionnalité que le joueur vient de toucher.
    const titleEl = $('#paywall-title'), subEl = $('#paywall-sub');
    const node = idx >= 0 ? timeline[idx] : null;
    const key = reason || (node ? (node.opponent ? 'debate' : 'scenario') : 'default');
    paywallOnlyPlus = key === 'plusnode' || key === 'partyplus';
    const pwScreen = document.querySelector('.screen[data-screen="paywall"]'); if (pwScreen) pwScreen.classList.toggle('pw-only-plus', paywallOnlyPlus);
    const h = PAYWALL_HEADERS[key] || PAYWALL_HEADERS.default;
    try { window.Auth?.paywallView?.(key)?.catch?.(() => {}); } catch (_) {}   // stats : vues par type de paywall
    if (titleEl) titleEl.textContent = h.title;
    if (subEl) subEl.innerHTML = L("{0}<br><strong class=\"pw-life\">Achat unique, à&nbsp;vie</strong> · pas d'abonnement.", [h.sub]);
    showScreen('paywall');   // écran dédié → la bannière de pub est masquée automatiquement
    refreshPromoTimer();     // compteur de fin de promo (si activé par l'admin)

    if (isNativeStore()) {
      if (foot) foot.textContent = isNativeAndroid() ? L("Achat via Google Play · facturé une fois") : L("Achat in-app Apple · facturé une fois");
      // masque tout par défaut : on ne révèle que les offres disponibles
      document.querySelectorAll('.pw-tier').forEach(c => { c.hidden = true; });
      const loading = $('#pw-loading'); if (loading) loading.hidden = false;
      initIapStore();
      loadIapPrices();
      refreshIapCards();
      // Aucune offre chargée au bout de 12 s (boutique de test, produit pas encore validé
      // par Apple/Google, réseau) : on arrête le chargement et on l'explique.
      clearTimeout(pwLoadTimer);
      pwLoadTimer = setTimeout(() => {
        const anyShown = [...document.querySelectorAll('.pw-tier')].some(c => !c.hidden);
        if (anyShown || $('.screen.active')?.dataset.screen !== 'paywall') return;
        const l = $('#pw-loading'); if (l) l.hidden = true;
        if (err) { err.textContent = paywallOnlyPlus
          ? L("L'offre Premium+ n'est pas encore disponible sur la boutique. Réessaie un peu plus tard.")
          : L("Les offres n'ont pas pu être chargées depuis la boutique. Vérifie ta connexion et réessaie."); err.hidden = false; }
      }, 12000);
      return;
    }

    // Web (Stripe) : toutes les offres sont disponibles tout de suite.
    showAllPaywallCards();
    if (foot) foot.textContent = L("Paiement sécurisé Stripe · facturé une fois");
    try {
      const info = await Auth.checkoutInfo();
      if (info && Array.isArray(info.tiers)) {
        info.tiers.forEach(t => {
          applyTierPromo(t.key, fmtPrice(t.amount, info.currency), (Number(t.amount) || 0) / 100);
        });
      }
      if (info && !info.configured && err) {
        err.textContent = L("Le paiement n'est pas encore configuré côté serveur.");
        err.hidden = false;
      }
    } catch (e) {
      if (err) { err.textContent = L("Impossible de joindre le serveur."); err.hidden = false; }
    }
  }
  /* ---------- Compteur de fin de promo (paywall) ---------- */
  let promoTimerInterval = null;
  async function refreshPromoTimer() {
    const box = $('#pw-promo-timer'); if (!box) return;
    if (promoTimerInterval) { clearInterval(promoTimerInterval); promoTimerInterval = null; }
    let data = null;
    try { const r = await fetch('/api/promo-timer'); if (r.ok) data = await r.json(); } catch (_) {}
    if (!data || !data.active || !data.endsAt) { box.hidden = true; return; }
    const lbl = $('#ppt-label'); if (lbl && data.label) lbl.textContent = data.label;
    const tick = () => {
      const ms = Number(data.endsAt) - Date.now();
      if (ms <= 0) { box.hidden = true; if (promoTimerInterval) { clearInterval(promoTimerInterval); promoTimerInterval = null; } return; }
      const s = Math.floor(ms / 1000);
      const set = (id, v) => { const el = $(id); if (el) el.textContent = v < 10 ? '0' + v : v; };
      set('#ppt-d', Math.floor(s / 86400));
      set('#ppt-h', Math.floor((s % 86400) / 3600));
      set('#ppt-m', Math.floor((s % 3600) / 60));
      set('#ppt-s', s % 60);
      box.hidden = false;
    };
    tick();
    promoTimerInterval = setInterval(tick, 1000);
  }
  function stopPromoTimer() { if (promoTimerInterval) { clearInterval(promoTimerInterval); promoTimerInterval = null; } }

  function closePaywall() {
    stopPromoTimer();
    const back = paywallReturnScreen || 'menu';
    // Le multijoueur relance son propre flux (lobby + bannière) via MP.open().
    if (back === 'multiplayer' && window.MP?.open) { window.MP.open(); return; }
    if (back === 'debate' && window.MP?.openDebate) { window.MP.openDebate(); return; }
    showScreen(back);
    // Revenu sur la carte : on ré-affiche la bannière (non-premium).
    // (plus de bannière sur la carte)
  }
  // Bouton d'achat : état « chargement » (roue) pendant l'init du paiement Apple
  // (latence au 1er appel) → le joueur ne pense pas que ça ne marche pas.
  let purchaseLoadingBtn = null;
  // Zone à animer : uniquement le "bouton" violet (CTA), pas toute la carte de l'offre.
  function purchaseCtaZone(btn) {
    if (!btn) return null;
    return btn.querySelector('.pw-tier-cta') || btn.querySelector('.bshop-price') || btn;
  }
  function setPurchaseLoading(btn, on) {
    if (on) {
      if (purchaseLoadingBtn && purchaseLoadingBtn !== btn) setPurchaseLoading(purchaseLoadingBtn, false);
      purchaseLoadingBtn = btn || null;
      if (btn) {
        btn.disabled = true; btn.classList.add('is-loading');
        const zone = purchaseCtaZone(btn);
        if (zone && zone.dataset._html == null) {
          zone.dataset._html = zone.innerHTML;
          // Emplacement étroit (prix d'un pack de bulletins) → roue seule, sinon roue + texte.
          const compact = zone.classList.contains('bshop-price');
          zone.innerHTML = compact
            ? '<span class="btn-spinner" aria-hidden="true"></span>'
            : L("<span class=\"btn-spinner\" aria-hidden=\"true\"></span>Chargement…");
        }
      }
    } else {
      const b = btn || purchaseLoadingBtn;
      if (b) {
        b.disabled = false; b.classList.remove('is-loading');
        const zone = purchaseCtaZone(b);
        if (zone && zone.dataset._html != null) { zone.innerHTML = zone.dataset._html; delete zone.dataset._html; }
      }
      if (!btn || btn === purchaseLoadingBtn) purchaseLoadingBtn = null;
    }
  }
  // Achat d'une offre : IAP sur iOS, Stripe sur le web.
  function chooseTier(tier, btn) {
    if (!tier) return;
    // Garde-fou : on ne peut pas acheter une offre inférieure/égale à celle déjà possédée.
    const cur = GameState.getTierLevel ? GameState.getTierLevel() : 0;
    const lvl = TIER_LEVELS[tier] || 0;
    if (lvl > 0 && cur >= lvl) {
      const err = $('#paywall-error');
      if (err) {
        err.textContent = (cur === lvl) ? L("Tu possèdes déjà cette offre ✓") : L("Tu as déjà une offre supérieure ✓");
        err.hidden = false;
      }
      return;
    }
    setPurchaseLoading(btn, true);
    return isNativeStore() ? startIapPurchase(tier, btn) : startStripeCheckout(tier, btn);
  }
  async function startStripeCheckout(tier, btn) {
    const err = $('#paywall-error');
    if (err) err.hidden = true;
    try {
      const r = await Auth.createCheckout(tier);
      if (r.alreadyOwned) { setPurchaseLoading(btn, false); closePaywall(); toast(L("Tu possèdes déjà cette offre ✓")); return; }
      if (r.url) { window.location.href = r.url; return; }
      throw new Error(L("Réponse Stripe inattendue."));
    } catch (e) {
      setPurchaseLoading(btn, false);
      if (err) { err.textContent = e.message; err.hidden = false; }
    }
  }

  // Singular : achat intégré NOUVEAU confirmé par le serveur → événement de revenu.
  // Montant : prix réellement payé renvoyé par le serveur (Google / StoreKit 2), sinon le
  // prix affiché par la boutique. Achats de test (TestFlight, testeurs Google) : événement
  // séparé, sans revenu, pour pouvoir vérifier l'intégration sans fausser les chiffres.
  function trackIapPurchase(productId, r, kind) {
    if (!window.GameTrack) return;
    const args = { product_id: String(productId || ''), kind };
    if (r && r.test) { GameTrack.event('iap_test_purchase', args); return; }
    let amount = (r && Number.isFinite(Number(r.paidCents)) && Number(r.paidCents) > 0) ? Number(r.paidCents) / 100 : NaN;
    let currency = (r && r.currency) || null;
    if (!(amount > 0) || !currency) {
      try {
        const prod = productId && getIapStore()?.get(productId);
        const pricing = prod && (prod.pricing || prod.offers?.[0]?.pricingPhases?.[0]);
        if (pricing && Number.isFinite(pricing.priceMicros) && pricing.currency) { amount = pricing.priceMicros / 1_000_000; currency = pricing.currency; }
      } catch (_) {}
    }
    if (amount > 0 && currency) GameTrack.revenue(currency, amount, args);
    else GameTrack.event('iap_purchase_no_price', args);
  }

  let iapStoreReady = false;
  let iapInitPromise = null;
  function initIapStore() {
    if (iapStoreReady) return iapInitPromise;
    const sdk = getIapPlugin();
    const store = getIapStore();
    if (!sdk || !store) return null;

    const IAP_PLATFORM = isNativeAndroid() ? sdk.Platform.GOOGLE_PLAY : sdk.Platform.APPLE_APPSTORE;
    store.register(Object.values(IAP_TIER_PRODUCTS).map(id => ({
      id,
      type: sdk.ProductType.NON_CONSUMABLE,
      platform: IAP_PLATFORM,
    })));
    // Packs de bulletins = CONSOMMABLES (rachetables).
    store.register(Object.values(IAP_BALLOT_PRODUCTS).map(id => ({
      id,
      type: sdk.ProductType.CONSUMABLE,
      platform: IAP_PLATFORM,
    })));

    store.when()
      .productUpdated(() => {
        loadIapPrices();
        // si l'écran de choix est ouvert, révèle les candidats exclusifs quand Premium+ se charge
        if ($('.screen.active')?.dataset.screen === 'candidate') renderCandidates();
      })
      .approved(async (transaction) => {
        const err = $('#paywall-error');
        // --- Pack de bulletins (consommable) : crédite puis "finish", sans reload. ---
        const pid = (transaction.products && transaction.products[0] && transaction.products[0].id)
          || (transaction.productIds && transaction.productIds[0])
          || (transaction.product && transaction.product.id) || null;
        if (pid && Object.values(IAP_BALLOT_PRODUCTS).indexOf(pid) !== -1) {
          const eb = $('#ballots-shop-error');
          try {
            let r;
            if (isNativeAndroid()) {
              const purchaseToken = transaction.purchaseToken || transaction.nativePurchase?.purchaseToken || transaction.transactionId || null;
              let priceMicros, currency;
              try { const prod = getIapStore()?.get(pid); const pricing = prod && (prod.pricing || prod.offers?.[0]?.pricingPhases?.[0]); if (pricing) { priceMicros = pricing.priceMicros; currency = pricing.currency; } } catch (_) {}
              r = await Auth.verifyIap({ platform: 'android', productId: pid, purchaseToken, priceMicros, currency });
            } else {
              const jws = transaction?.jwsRepresentation || null;
              const receipt = transaction?.parentReceipt?.appStoreReceipt || transaction?.parentReceipt?.nativeData?.appStoreReceipt || transaction?.receipt?.raw || (typeof transaction?.receipt === 'string' ? transaction.receipt : null) || null;
              r = await Auth.verifyIap({ receipt, jws });
            }
            if (!r || !r.paid) throw new Error(L("Paiement non confirmé."));
            if (r.granted !== false) trackIapPurchase(pid, r, 'ballots');
            if (typeof r.ballots === 'number') setBallots(r.ballots);
            if (transaction?.finish) transaction.finish();
            setPurchaseLoading(null, false);
            closeBallotsShop();
            toast(L("🗳️ {{Bulletins}} ajoutés ! Merci 🎉"), 2800);
            Auth.me().catch(() => {});   // récupère le bonus énergie du pack (crédité via energyGift)
          } catch (e) { setPurchaseLoading(null, false); if (eb) { eb.textContent = e.message; eb.hidden = false; } else toast(e.message || L("Achat échoué."), 3000); }
          return;
        }
        clearTimeout(iapWaitTimer);   // la boutique a répondu : le minuteur de secours n'a plus lieu d'être
        try {
          let r;
          if (isNativeAndroid()) {
            // Google Play : on envoie le purchaseToken + productId → vérif serveur.
            const productId = (transaction.products && transaction.products[0] && transaction.products[0].id)
              || (transaction.productIds && transaction.productIds[0])
              || (transaction.product && transaction.product.id) || null;
            const purchaseToken = transaction.purchaseToken
              || transaction.nativePurchase?.purchaseToken
              || transaction.transactionId || null;
            if (!productId || !purchaseToken) throw new Error(L("Achat Google introuvable."));
            let priceMicros, currency;
            try {
              const prod = getIapStore()?.get(productId);
              const pricing = prod && (prod.pricing || (prod.offers?.[0]?.pricingPhases?.[0]));
              if (pricing) { priceMicros = pricing.priceMicros; currency = pricing.currency; }
            } catch (_) {}
            r = await Auth.verifyIap({ platform: 'android', productId, purchaseToken, priceMicros, currency });
          } else {
            // StoreKit 2 (iOS 15+) renvoie un JWS. StoreKit 1 renvoie un appStoreReceipt base64.
            const jws = transaction?.jwsRepresentation || null;
            const receipt = transaction?.parentReceipt?.appStoreReceipt
              || transaction?.parentReceipt?.nativeData?.appStoreReceipt
              || transaction?.receipt?.raw
              || (typeof transaction?.receipt === 'string' ? transaction.receipt : null)
              || null;
            if (!jws && !receipt) throw new Error(L("Recu Apple introuvable."));
            r = await Auth.verifyIap({ receipt, jws });
          }
          if (!r.paid) throw new Error(L("Paiement non confirmé."));
          if (transaction?.finish) transaction.finish();
          // La boutique renvoie aussi, à chaque ouverture, les achats DÉJÀ faits : dans ce cas
          // (rien de nouveau côté serveur) on ne dit rien et on ne recharge pas.
          if (r.granted === false) {
            if (typeof r.tierLevel === 'number') GameState.setTier(r.tierLevel);
            setPurchaseLoading(null, false);
            return;
          }
          trackIapPurchase((transaction.products && transaction.products[0] && transaction.products[0].id)
            || (transaction.productIds && transaction.productIds[0])
            || (transaction.product && transaction.product.id) || null, r, 'offre');
          closePaywall();
          toast(L("🎉 Offre activée. Rechargement…"), 1500);
          // Recharge pour propager la nouvelle offre partout (badges, énergie,
          // scénarios débloqués, etc.), /api/me renvoie le bon tier.
          setTimeout(() => location.reload(), 800);
        } catch (e) {
          const wasBuying = !!purchaseLoadingBtn;
          setPurchaseLoading(null, false);
          // Achat d'un AUTRE compte sur ce téléphone : on le clôt sans bruit (sinon il revient à chaque ouverture).
          if (e && e.code === 'iap_other_account') {
            try { transaction?.finish?.(); } catch (_) {}
            // Pop-up explicative seulement si le joueur vient d'acheter (pas aux achats rejoués à l'ouverture)
            if (wasBuying) openIapOwner(e.data || {});
            return;
          }
          if (err) { err.textContent = e.message; err.hidden = false; }
        }
      });

    // Erreurs de la boutique : on n'affiche que celles d'un achat en cours. Un échec de
    // chargement des produits (« Load failed », fréquent juste après une mise en ligne Apple
    // ou sur un réseau lent) est retenté en silence au lieu de s'afficher dans le paywall.
    let iapLoadRetries = 0;
    store.error((e) => {
      const buying = !!purchaseLoadingBtn;
      const isLoad = e?.code === sdk.ErrorCode?.LOAD || /load failed/i.test(e?.message || '');
      console.warn('[iap] erreur boutique', e?.code, e?.message);
      if (isLoad && iapLoadRetries < 4) {
        const n = ++iapLoadRetries;
        setTimeout(() => { Promise.resolve(store.update?.()).then(() => loadIapPrices()).catch(() => {}); }, 4000 * n);
      }
      if (!buying) return;
      setPurchaseLoading(null, false);
      const err = $('#paywall-error');
      if (err) { err.textContent = isLoad ? L("La boutique ne répond pas pour le moment. Réessaie dans un instant.") : (e?.message || L("Achat échoué.")); err.hidden = false; }
    });

    iapStoreReady = true;
    iapInitPromise = Promise.resolve(store.initialize([{ platform: IAP_PLATFORM }]))
      .then(() => { loadIapPrices(); })   // révèle les offres disponibles une fois l'init faite
      .catch(e => { console.error('IAP init failed', e); });
    return iapInitPromise;
  }

  // Attend que le produit `id` soit fetché depuis l'App Store (max `timeoutMs` ms).
  async function waitForIapProduct(id, timeoutMs = 8000) {
    const store = getIapStore();
    if (!store) return null;
    const start = Date.now();
    let product = store.get(id);
    while ((!product || !product.getOffer || !product.getOffer()) && Date.now() - start < timeoutMs) {
      await new Promise(r => setTimeout(r, 200));
      product = store.get(id);
    }
    return product || null;
  }

  // Renseigne le prix affiché de chaque offre depuis les produits App Store.
  function loadIapPrices() {
    const store = getIapStore();
    if (!store) return;
    Object.entries(IAP_TIER_PRODUCTS).forEach(([tier, id]) => {
      try {
        const product = store.get(id);
        if (!product) return;
        const pricing = product.pricing || product.offers?.[0]?.pricingPhases?.[0] || null;
        let priceStr = null;
        if (pricing && Number.isFinite(pricing.priceMicros) && pricing.currency) {
          try {
            priceStr = new Intl.NumberFormat(navigator.language || I18N.tag, { style: 'currency', currency: pricing.currency }).format(pricing.priceMicros / 1_000_000);
          } catch (_) {}
        }
        priceStr = priceStr || pricing?.price || product.price || product.priceString;
        // valeur numérique en € pour détecter une éventuelle promo (< prix de référence)
        const euros = Number.isFinite(pricing?.priceMicros) ? pricing.priceMicros / 1_000_000 : NaN;
        applyTierPromo(tier, priceStr, euros);
      } catch (_) {}
    });
    refreshIapCards();   // affiche/masque les cartes selon la disponibilité réelle
  }

  let iapWaitTimer = 0;
  async function startIapPurchase(tier, btn) {
    const err = $('#paywall-error');
    if (err) err.hidden = true;
    const id = IAP_TIER_PRODUCTS[tier];
    const sdk = getIapPlugin();
    const store = getIapStore();
    if (!id || !sdk || !store) {
      setPurchaseLoading(btn, false);
      if (err) { err.textContent = L("Achat in-app indisponible sur cet appareil."); err.hidden = false; }
      return;
    }
    try {
      const initP = initIapStore();
      if (initP) await initP;
      const product = await waitForIapProduct(id, 8000);
      if (!product) throw new Error(L("Produit indisponible. Vérifie ta connexion et réessaie."));
      const offer = (typeof product.getOffer === 'function' ? product.getOffer() : null) || (product.offers && product.offers[0]);
      if (!offer) throw new Error(L("Aucune offre disponible pour ce produit."));
      // cdv-purchase v13 : order() NE THROW PAS, il renvoie une IError en cas d'échec.
      const result = (typeof offer.order === 'function') ? await offer.order() : await store.order(offer);
      if (result && (result.isError || result.code || result.message)) {
        console.warn('IAP order error', result);
        throw new Error(result.message || (L("Achat impossible (code ") + (result.code || '?') + ').'));
      }
      // Succès : le handler .approved recharge la page. On laisse la roue tourner… mais pas à
      // l'infini : si Apple/Google ne confirme pas (boutique de test lente, réseau), on rend la main.
      clearTimeout(iapWaitTimer);
      iapWaitTimer = setTimeout(() => {
        if (purchaseLoadingBtn !== btn) return;
        setPurchaseLoading(btn, false);
        if (err) { err.textContent = L("La boutique n'a pas encore confirmé ton achat. Si tu as été débité, ton offre s'activera automatiquement à la prochaine ouverture du jeu."); err.hidden = false; }
      }, 45000);
    } catch (e) {
      console.warn('startIapPurchase failed', e);
      setPurchaseLoading(btn, false);
      if (err) { err.textContent = e.message || L("Achat annulé."); err.hidden = false; }
    }
  }

  /* ---------- BOUTIQUE DE BULLETINS (packs consommables) ---------- */
  function iapPriceStr(id) {
    try {
      const store = getIapStore(); if (!store) return null;
      const product = store.get(id); if (!product) return null;
      const pricing = product.pricing || product.offers?.[0]?.pricingPhases?.[0] || null;
      if (pricing && Number.isFinite(pricing.priceMicros) && pricing.currency) {
        return new Intl.NumberFormat(navigator.language || I18N.tag, { style: 'currency', currency: pricing.currency }).format(pricing.priceMicros / 1_000_000);
      }
      return pricing?.price || product.price || product.priceString || null;
    } catch (_) { return null; }
  }
  function fmtEur(n) { return I18N.money(n); }   // devise du catalogue (theme.js → monetization.currency)
  // Bonus bulletins (promo admin) : packs boostés + minuteur.
  const BALLOT_BONUS_MAP = Object.fromEntries((MON.packs || []).map(p => [p.amount, Math.round(p.amount * 1.5)]));
  let bshopTimer = null;
  function ballotBonusActive() {
    const b = currentUser && currentUser.ballotBonus;
    return (b && b.active && b.until && b.until > Date.now()) ? b : null;
  }
  function renderBallotsShop() {
    const list = $('#bshop-list'); if (!list) return;
    const bonus = ballotBonusActive();
    const base = BALLOT_PACKS[0];
    const baseUnit = base.eur / base.ballots;
    list.innerHTML = BALLOT_PACKS.map((p, i) => {
      const disc = Math.round((1 - (p.eur / p.ballots) / baseUnit) * 100);
      const price = (isNativeStore() && iapPriceStr(p.product)) || fmtEur(p.eur);
      const best = (i === BALLOT_PACKS.length - 1);
      const bonusN = bonus ? (BALLOT_BONUS_MAP[p.ballots] || p.ballots) : 0;
      const amt = bonusN
        ? `<span class="bshop-amt-n"><span class="bshop-n-old">${fmtNum(p.ballots)}</span><span class="bshop-n bshop-n-bonus">${fmtNum(bonusN)}</span></span>`
        : `<span class="bshop-n">${fmtNum(p.ballots)}</span>`;
      return `<button class="bshop-card${best ? ' popular' : ''}${bonus ? ' has-bonus' : ''}" data-action="buy-ballots" data-pack="${p.key}">
        ${best ? L("<span class=\"bshop-pop\">★ Le plus populaire</span>") : ''}
        <div class="bshop-amt"><img class="bshop-img" src="theme/assets/packs/${p.key}.png" alt="" /><span class="bshop-amt-col">${amt}${energyBonus(p.ballots)}</span></div>
        <div class="bshop-right">
          <span class="bshop-price-wrap">${p.was ? `<s class="bshop-old">${fmtEur(p.was)}</s>` : ''}<span class="bshop-price">${price}</span></span>
          ${disc > 0 ? `<span class="bshop-disc">-${disc}% 🔥</span>` : ''}
        </div>
      </button>`;
    }).join('');
    // Image de pack absente du thème (theme/assets/packs/<key>.png) : on la retire plutôt que d'afficher un cadre vide
    list.querySelectorAll('.bshop-img').forEach((im) => im.addEventListener('error', () => im.remove(), { once: true }));
    renderBshopBonusBanner(bonus);
  }
  // Compte à rebours du bonus bulletins — MÊME style que le paywall Premium
  // (bloc .pw-promo-timer + unités j/h/min/s), mis à jour chaque seconde.
  // Bonus énergie offert avec chaque pack (pas affiché aux joueurs à énergie illimitée)
  const PACK_ENERGY = Object.fromEntries((MON.packs || []).map(p => [p.amount, Number(p.energy) || 0]));
  function energyBonus(base) {
    const n = PACK_ENERGY[base];
    return n && !GameState.hasBasique() ? L("<span class=\"bshop-energy\">+{0} ⚡<span class=\"be-txt\"> en bonus</span></span>", [n]) : '';
  }
  function renderBshopBonusBanner(bonus) {
    const box = $('#bshop-promo-timer'); if (!box) return;
    if (bshopTimer) { clearInterval(bshopTimer); bshopTimer = null; }
    if (!bonus) { box.hidden = true; return; }
    const set = (id, v) => { const el = $(id); if (el) el.textContent = v < 10 ? '0' + v : v; };
    const tick = () => {
      const ms = bonus.until - Date.now();
      if (ms <= 0) { box.hidden = true; clearInterval(bshopTimer); bshopTimer = null; renderBallotsShop(); return; }  // expiré → repasse en normal
      const s = Math.floor(ms / 1000);
      set('#bpt-d', Math.floor(s / 86400));
      set('#bpt-h', Math.floor((s % 86400) / 3600));
      set('#bpt-m', Math.floor((s % 3600) / 60));
      set('#bpt-s', s % 60);
      box.hidden = false;
    };
    tick();
    bshopTimer = setInterval(tick, 1000);
  }
  function openBallotsShop() {
    if (!currentUser) { setAuthMode('login'); showScreen('auth'); return; }
    const info = $('#modal-info-ballots'); if (info) info.hidden = true;
    const eb = $('#ballots-shop-error'); if (eb) eb.hidden = true;
    if (isNativeStore()) { const p = initIapStore(); if (p && p.then) p.then(() => renderBallotsShop()); }
    renderBallotsShop();
    const prem = $('#bshop-premium'); if (prem) prem.hidden = GameState.hasBasique();   // « payer » : non-payants
    const m = $('#modal-ballots-shop'); if (m) m.hidden = false;
  }
  function closeBallotsShop() { if (bshopTimer) { clearInterval(bshopTimer); bshopTimer = null; } const m = $('#modal-ballots-shop'); if (m) m.hidden = true; }
  function chooseBallotPack(key, btn) {
    const pack = BALLOT_PACKS.find(p => p.key === key); if (!pack) { setPurchaseLoading(btn, false); return; }
    if (isNativeStore()) return startIapPurchaseBallots(pack, btn);
    // Web : Stripe.
    const eb = $('#ballots-shop-error'); if (eb) eb.hidden = true;
    Auth.createBallotCheckout(key).then(r => {
      if (r && r.url) { window.location.href = r.url; return; }
      throw new Error(L("Réponse Stripe inattendue."));
    }).catch(e => { setPurchaseLoading(btn, false); if (eb) { eb.textContent = e.message; eb.hidden = false; } });
  }
  async function startIapPurchaseBallots(pack, btn) {
    const eb = $('#ballots-shop-error'); if (eb) eb.hidden = true;
    const id = pack.product;
    const sdk = getIapPlugin(); const store = getIapStore();
    if (!id || !sdk || !store) { setPurchaseLoading(btn, false); if (eb) { eb.textContent = L("Achat in-app indisponible sur cet appareil."); eb.hidden = false; } return; }
    try {
      const initP = initIapStore(); if (initP) await initP;
      const product = await waitForIapProduct(id, 8000);
      if (!product) throw new Error(L("Produit indisponible. Vérifie ta connexion et réessaie."));
      const offer = (typeof product.getOffer === 'function' ? product.getOffer() : null) || (product.offers && product.offers[0]);
      if (!offer) throw new Error(L("Aucune offre disponible pour ce pack."));
      const result = (typeof offer.order === 'function') ? await offer.order() : await store.order(offer);
      if (result && (result.isError || result.code || result.message)) throw new Error(result.message || (L("Achat impossible (code ") + (result.code || '?') + ').'));
      // Le crédit + le toast se font dans le handler .approved du store.
    } catch (e) { setPurchaseLoading(btn, false); if (eb) { eb.textContent = e.message || L("Achat annulé."); eb.hidden = false; } }
  }

  /** Called at boot when ?stripe_session=... is present in the URL. */
  async function handleStripeReturn() {
    if (isNativeIos()) return;
    const params = new URLSearchParams(location.search);
    const session = params.get('stripe_session');
    const cancel  = params.get('stripe_cancel');
    if (cancel) {
      toast(L("Paiement annulé."));
      // clean URL
      history.replaceState({}, '', location.pathname);
      return;
    }
    if (!session) return;
    try {
      const r = await Auth.verifyCheckout(session);
      if (r.paid) {
        GameState.setTier(typeof r.tierLevel === 'number' ? r.tierLevel : 2);
        window.GameNotifications?.cancelEnergyAlerts();
        toast(L("🎉 Offre activée, merci !"), 4000);
      } else {
        toast(L("Paiement non confirmé."));
      }
    } catch (e) {
      toast(L("Erreur de vérification : {0}", [e.message]));
    } finally {
      history.replaceState({}, '', location.pathname);
    }
  }

  /* ---------- SETTINGS MODAL ---------- */
  function openSettings() {
    $('#modal-settings').hidden = false;
    // Choix publicitaires (RGPD/UMP) : lien exigé par Google quand le consentement s'applique.
    const adPriv = $('#btn-ad-privacy');
    if (adPriv) adPriv.hidden = !window.GameAds?.privacyOptionsNeeded?.();
    // Diagnostic pubs (app native uniquement) : aide à comprendre un « pub indisponible ».
    const adDiag = $('#ads-diag');
    if (adDiag) {
      const native = !!(window.Capacitor?.isNativePlatform?.());
      adDiag.hidden = !native || !window.GameAds?.diagnostics;
      if (!adDiag.hidden) adDiag.textContent = '📡 ' + window.GameAds.diagnostics();
    }
    // show "reset" only if there's an active campaign
    $('#btn-reset').hidden = !GameState.hasSave();
    // "Passer Premium" : visible si connecté et pas encore premium
    const premiumBtn = $('#btn-go-premium');
    if (premiumBtn) {
      premiumBtn.hidden = !(currentUser && !GameState.hasPremiumPlus());   // visible tant qu'on n'est pas au max
      const lbl = premiumBtn.querySelector('.btn-label');
      if (lbl) lbl.textContent = GameState.getTierLevel() >= 2 ? L("✨ Passer Premium+") : L("✨ Passer Premium");
    }
    // "Supprimer mon compte" : visible dès qu'on est connecté
    const delBtn = $('#btn-delete-account');
    if (delBtn) delBtn.hidden = !currentUser;
    // Difficulté : reflète le réglage courant + branche les boutons (une fois).
    renderDifficulty();
  }
  function renderDifficulty() {
    const cur = GameState.getDifficulty();
    // Candidat perso = toujours Normal → on masque le sélecteur dans les réglages.
    const isCustom = GameState.get().candidate?.id === 'custom';
    const settingsDiff = $('#diff-seg')?.closest('.diff-settings');
    if (settingsDiff) settingsDiff.style.display = isCustom ? 'none' : '';
    // Deux sélecteurs partagent le même réglage : réglages + écran de choix.
    $$('.diff-seg').forEach(seg => {
      $$('.diff-opt', seg).forEach(b => b.classList.toggle('active', b.dataset.diff === cur));
      if (!seg._wired) {
        seg._wired = true;
        seg.addEventListener('click', e => {
          const b = e.target.closest('.diff-opt');
          if (!b) return;
          GameState.setDifficulty(b.dataset.diff);
          renderDifficulty();
        });
      }
    });
  }
  function closeSettings() { $('#modal-settings').hidden = true; }

  async function confirmDeleteAccount() {
    $('#modal-delete-account').hidden = true;
    try { await Auth.deleteAccount(); } catch (e) { /* token déjà effacé */ }
    currentUser = null;
    GameState.setTier(0);
    GameState.hydrate(null);
    window.GameNotifications?.cancelEnergyAlerts();
    closeSettings();
    setAuthMode('signup');
    toast(L("Compte supprimé."));
    showScreen('menu');
    refreshMenu();
  }

  /* ---------- WIRING ---------- */
  function bindAudioSfx() {
    if (!window.GameAudio) return;
    // SFX clic : tout bouton ou élément interactif
    document.addEventListener('pointerdown', e => {
      const t = e.target.closest('button, [data-action]:not(.modal-backdrop), .choice-btn, .choice-custom, .tl-bubble, .candidate-card, .auth-tab');
      if (t && !t.disabled) GameAudio.playClick();
    }, true);
  }

  function paintSlider(input) {
    if (!input) return;
    input.style.setProperty('--v', input.value + '%');
  }
  function bindAudioSettings() {
    if (!window.GameAudio) return;
    const cfg = GameAudio.getCfg();
    const m  = $('#opt-music'),     s  = $('#opt-sfx');
    const mv = $('#opt-music-vol'), sv = $('#opt-sfx-vol');
    if (m)  { m.checked = cfg.music; m.addEventListener('change', () => GameAudio.setMusic(m.checked)); }
    if (s)  { s.checked = cfg.sfx;   s.addEventListener('change', () => GameAudio.setSfx(s.checked)); }
    if (mv) {
      mv.value = Math.round(cfg.musicVol * 100);
      paintSlider(mv);
      mv.addEventListener('input', () => { GameAudio.setMusicVol(mv.value / 100); paintSlider(mv); });
    }
    if (sv) {
      sv.value = Math.round(cfg.sfxVol * 100);
      paintSlider(sv);
      sv.addEventListener('input', () => { GameAudio.setSfxVol(sv.value / 100); paintSlider(sv); });
    }
  }
  // Interrupteur « Vibrations » (indépendant de l'audio) : reflète l'état persisté
  // et le bascule via GameHaptics (qui coupe alors toutes les vibrations du jeu).
  function bindHapticsSetting() {
    // Décor 8-bit de la frise (activé par défaut) — préférence par appareil.
    const pb = $('#opt-pixel-bg');
    if (pb && !pb._bound) {
      pb._bound = true;
      pb.checked = pixelBgOn();
      pb.addEventListener('change', () => {
        try { localStorage.setItem(PIXEL_BG_KEY, pb.checked ? '1' : '0'); } catch (_) {}
        if ($('.screen.active')?.dataset.screen === 'timeline') renderTimeline();
      });
    }
    const uf = $('#opt-unfiltered');
    if (uf && !uf._bound) {
      uf._bound = true;
      uf.checked = unfilteredOn();
      uf.addEventListener('change', () => { setUnfiltered(uf.checked); if (uf.checked) toast(L("🔥 Mode sans filtre activé"), 2000); });
    }
    const h = $('#opt-haptics');
    if (!h || !window.GameHaptics) return;
    h.checked = window.GameHaptics.isEnabled();
    h.addEventListener('change', () => window.GameHaptics.setEnabled(h.checked));
  }

  const LB_PAGE = 10;
  let lbOffset = 0, lbTotal = 0, lbLoading = false, lbScope = 'all';
  const WEEKLY_REWARDS = [500, 250, 100];   // bulletins offerts au top 3 hebdo (miroir serveur)

  function lbRankLabel(i) {
    return i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : (i + 1);
  }
  function appendLbRows(wrap, list, startIndex) {
    list.forEach((r, k) => {
      const i = startIndex + k;
      const row = document.createElement('div');
      // Effet lumineux : podium (or/argent/bronze) PRIORITAIRE, sinon violet si premium.
      const glow = i === 0 ? ' lb-gold' : i === 1 ? ' lb-silver' : i === 2 ? ' lb-bronze'
                 : (r.premium && !r.premiumPlus ? ' lb-premium' : '');
      // Premium+ : contour doré, en plus (même sur le podium).
      const plusBorder = r.premiumPlus ? ' lb-plus' : '';
      row.className = 'lb-row' + (i < 3 ? ' lb-top' : '') + glow + plusBorder;
      const ava = r.photo
        ? `<img src="${escapeHtml(r.photo)}" alt="" />`
        : '<span class="lb-ava-fallback">🗳️</span>';
      const pts = (r.points != null ? r.points : 0) * ELECTOR_SCALE;
      const premiumBadge = r.premiumPlus ? '<span class="lb-premium-badge lb-badge-plus">★ PREMIUM+</span>'
                         : (r.premium ? '<span class="lb-premium-badge">★ PREMIUM</span>' : '');
      // Récompense hebdo : badge "+X 🗳️" sous le nombre d'électeurs, sur le top 3 de la semaine.
      let rewardBadge = '';
      if (lbScope === 'week' && i < WEEKLY_REWARDS.length) {
        rewardBadge = `<span class="lb-reward-badge" data-action="info-weekly-reward">+${WEEKLY_REWARDS[i]} 🗳️</span>`;
      }
      row.innerHTML =
        `<span class="lb-rank">${lbRankLabel(i)}</span>` +
        `<div class="lb-ava">${ava}</div>` +
        `<div class="lb-info"><div class="lb-name">${escapeHtml(r.name)}</div>${premiumBadge}</div>` +
        `<div class="lb-points"><span class="lb-points-num">${fmtNum(pts)} 👤</span>${rewardBadge}</div>`;
      wrap.appendChild(row);
    });
  }
  function renderLbMore(wrap) {
    const old = $('#lb-more'); if (old) old.remove();
    if (lbOffset >= lbTotal) return;
    const btn = document.createElement('button');
    btn.id = 'lb-more';
    btn.className = 'lb-more';
    btn.dataset.action = 'lb-more';
    btn.textContent = L("Voir plus ({0}/{1})", [lbOffset, lbTotal]);
    wrap.appendChild(btn);
  }

  function wireLbScope() {
    const seg = $('#lb-scope-seg');
    if (!seg) return;
    $$('.lb-scope-opt', seg).forEach(b => b.classList.toggle('active', b.dataset.scope === lbScope));
    const note = $('#lb-story-note'); if (note) note.hidden = (lbScope !== 'week');   // top 10 → story Insta
    if (!seg._wired) {
      seg._wired = true;
      seg.addEventListener('click', e => {
        const b = e.target.closest('.lb-scope-opt');
        if (!b || b.dataset.scope === lbScope) return;
        lbScope = b.dataset.scope;
        openLeaderboard();
      });
    }
  }

  async function openLeaderboard() {
    showScreen('leaderboard');
    wireLbScope();
    const wrap = $('#leaderboard-list');
    if (!wrap) return;
    if (!Auth.getToken()) {
      wrap.innerHTML = L("<p class=\"lb-empty\">Connecte-toi pour voir le classement.</p>");
      return;
    }
    wrap.innerHTML = '<div class="lb-loading"><span class="spinner" aria-label="Chargement"></span></div>';
    lbOffset = 0; lbTotal = 0; lbLoading = false;
    try {
      const data = await Auth.leaderboard(0, LB_PAGE, lbScope);
      const list = data.leaderboard || [];
      lbTotal = data.total || list.length;
      if (list.length === 0) {
        wrap.innerHTML = lbScope === 'week'
          ? L("<p class=\"lb-empty\">Personne n'a encore gagné {{de:electeurs}} cette semaine.<br>Joue un scénario pour lancer la semaine !</p>")
          : L("<p class=\"lb-empty\">Aucun classement pour le moment.<br>Crée {{ton:candidat}} et joue un scénario pour y apparaître !</p>");
        return;
      }
      wrap.innerHTML = '';
      appendLbRows(wrap, list, 0);
      lbOffset = list.length;
      renderLbMore(wrap);
    } catch (e) {
      const msg = /authentifi/i.test(e.message || '')
        ? L("Connecte-toi pour voir le classement.")
        : L("Impossible de charger le classement.");
      wrap.innerHTML = `<p class="lb-empty">${msg}</p>`;
    }
  }

  async function loadMoreLeaderboard() {
    if (lbLoading || lbOffset >= lbTotal) return;
    lbLoading = true;
    const wrap = $('#leaderboard-list');
    const btn = $('#lb-more');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner spinner-sm"></span>'; }
    try {
      const data = await Auth.leaderboard(lbOffset, LB_PAGE, lbScope);
      const list = data.leaderboard || [];
      if (typeof data.total === 'number') lbTotal = data.total;
      appendLbRows(wrap, list, lbOffset);
      lbOffset += list.length;
      renderLbMore(wrap);
    } catch (e) {
      if (btn) { btn.disabled = false; btn.textContent = L("Réessayer"); }
    }
    lbLoading = false;
  }

  /* ================= BULLETINS + CARTE DE FRANCE ================= */
  const candById = {};
  candidates.forEach(c => { candById[c.id] = c; });

  // Palette CATÉGORIELLE dédiée à la carte : les couleurs pastel des candidats se
  // ressemblaient trop → on force des teintes bien séparées pour distinguer
  // clairement le candidat en tête dans chaque département.
  // Teintes calées sur l'orientation politique : gauche → rouge/rose, écolo →
  // vert, centre → jaune/orange, droite → bleu, extrême droite → bleu marine.
  // Couleur d'un personnage sur la carte = sa couleur du thème (content.js → characters[].color)
  function mapColorFor(id) { return (candById[id] && candById[id].color) || '#9bbcf2'; }

  let ballots = 0;
  window.onBallots = (n) => setBallots(n);   // appelé par state.persist après une sauvegarde
  /* Énergie offerte avec un pack de bulletins : le serveur la remet UNE fois (energyGift dans
     /api/auth/me). On la garde sur l'appareil puis on la crédite une fois la sauvegarde chargée
     (sinon le chargement de la sauvegarde l'écraserait). Peut dépasser le maximum. */
  const ENERGY_GIFT_KEY = 'GAME_ENERGY_GIFT';
  let saveHydrated = false, energyGiftMem = 0;
  function stashEnergyGift(u) {
    const n = Number(u && u.energyGift) || 0; if (!(n > 0)) return;
    energyGiftMem += n;
    try { localStorage.setItem(ENERGY_GIFT_KEY, String((Number(localStorage.getItem(ENERGY_GIFT_KEY)) || 0) + n)); } catch (_) {}
    if (saveHydrated) applyEnergyGift();
  }
  function applyEnergyGift() {
    let n = energyGiftMem;
    try { n = Math.max(n, Number(localStorage.getItem(ENERGY_GIFT_KEY)) || 0); localStorage.removeItem(ENERGY_GIFT_KEY); } catch (_) {}
    energyGiftMem = 0;
    if (!(n > 0)) return;
    GameState.addEnergy(n, true);
    refreshEnergyHUD();
    toast(L("⚡ +{0} énergies offertes avec ton pack {{de:bulletins}} !", [n]), 3200);
  }
  { const me = Auth.me; Auth.me = async (...a) => { const u = await me(...a); try { stashEnergyGift(u); } catch (_) {} return u; }; }
  function setBallots(n) {
    ballots = Math.max(0, n | 0);
    renderBallots();
    // (l'écran de résultat affiche déjà le vrai gain du scénario = ballotGain, cf. endScenario ;
    //  on ne recalcule plus « solde − ballotsBeforeCommit » qui incluait à tort les gains
    //  non encore synchronisés → affichait par ex. « +213 » au lieu de « +50 ».)
  }
  function renderBallots() {
    ['#ballot-count-campaign', '#ballot-count-map', '#dep-vote-ballots', '#ballot-count-board'].forEach(sel => {
      const el = $(sel); if (el) el.textContent = ballots;
    });
  }

  /* ===== ANIMATIONS DE RÉCOMPENSE ===== */
  function ensureRewardLayer() {
    let l = document.getElementById('reward-layer');
    if (!l) { l = document.createElement('div'); l.id = 'reward-layer'; l.className = 'reward-layer'; document.body.appendChild(l); }
    return l;
  }
  function pulseChip(el) { if (!el) return; el.classList.remove('chip-pulse'); void el.offsetWidth; el.classList.add('chip-pulse'); }
  // Fait jaillir `count` emojis depuis le centre de l'écran vers `targetEl`.
  function rewardBurst(targetEl, emoji, count) {
    return new Promise(resolve => {
      if (!targetEl) return resolve();
      const tr = targetEl.getBoundingClientRect();
      if (!tr.width && !tr.height) return resolve();
      const tx = tr.left + tr.width / 2, ty = tr.top + tr.height / 2;
      const cx = window.innerWidth / 2, cy = window.innerHeight / 2;
      const layer = ensureRewardLayer();
      const n = Math.max(6, Math.min(24, count || 12));
      for (let i = 0; i < n; i++) {
        const p = document.createElement('span');
        p.className = 'reward-particle'; p.textContent = emoji;
        p.style.left = cx + 'px'; p.style.top = cy + 'px';
        layer.appendChild(p);
        const ang = Math.random() * Math.PI * 2, rad = 20 + Math.random() * 120;
        const bx = Math.cos(ang) * rad, by = Math.sin(ang) * rad;
        const dx = tx - cx, dy = ty - cy;
        const anim = p.animate([
          { transform: 'translate(-50%,-50%) translate(0,0) scale(.2)', opacity: 0 },
          { transform: `translate(-50%,-50%) translate(${bx}px,${by}px) scale(1.2)`, opacity: 1, offset: .22 },
          { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.7)`, opacity: 1, offset: .9 },
          { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.12)`, opacity: 0 },
        ], { duration: 720 + Math.random() * 220, delay: i * 32, easing: 'cubic-bezier(.4,0,.3,1)', fill: 'forwards' });
        anim.onfinish = () => p.remove();
      }
      setTimeout(resolve, 720);   // ≈ instant où les emojis atteignent le chip → on incrémente
    });
  }
  const particleCount = (gain) => Math.min(24, Math.max(8, Math.ceil((gain || 0) / 3)));

  // Bulletins gagnés : emojis 🗳️ vers le chip (réel si visible, sinon chip volant),
  // puis on incrémente. `newTotal` = solde après gain.
  async function celebrateBallots(newTotal) {
    newTotal = Math.max(0, newTotal | 0);
    const gain = newTotal - ballots;
    if (gain <= 0 || document.hidden) { setBallots(newTotal); return; }
    window.GameHaptics?.success();   // vibration de récompense (gain de bulletins)
    const cnt = particleCount(gain);
    const active = $('.screen.active')?.dataset.screen;
    let realChip = null;
    if (active === 'map')   realChip = $('#ballot-count-map')?.closest('.ballot-chip');
    else if (active === 'board') realChip = $('#ballot-count-board')?.closest('.ballot-chip');
    if (realChip) {
      await rewardBurst(realChip, '🗳️', cnt);
      setBallots(newTotal); pulseChip(realChip);
      return;
    }
    // Pas de chip bulletins visible → on en fait entrer un temporaire par la droite.
    const chip = document.createElement('div');
    chip.className = 'reward-fly-chip';
    chip.innerHTML = '<span class="fly-ico">🗳️</span><span class="fly-num">' + fmtNum(ballots) + '</span>';
    document.body.appendChild(chip);
    await new Promise(r => { requestAnimationFrame(() => { chip.classList.add('in'); setTimeout(r, 430); }); });
    await rewardBurst(chip, '🗳️', cnt);
    const num = chip.querySelector('.fly-num'); if (num) num.textContent = fmtNum(newTotal);
    setBallots(newTotal); pulseChip(chip);
    await new Promise(r => setTimeout(r, 850));
    chip.classList.remove('in');
    setTimeout(() => chip.remove(), 500);
  }

  // Électeurs gagnés : emojis 👤 vers le chip électeurs (déjà affiché sur la campagne).
  async function celebrateElectors() {
    if (document.hidden) return;
    const chip = $('#hud-electors')?.closest('.hud-mini-electors') || $('#hud-electors');
    if (!chip) return;
    window.GameHaptics?.success();   // vibration de récompense (gain d'électeurs)
    await rewardBurst(chip, '👤', 16);
    pulseChip(chip);
  }

  // Emojis qui S'ÉCHAPPENT d'un élément vers le bas (perte).
  function lossBurst(sourceEl, emoji, count) {
    if (!sourceEl) return;
    const sr = sourceEl.getBoundingClientRect();
    if (!sr.width && !sr.height) return;
    const sx = sr.left + sr.width / 2, sy = sr.top + sr.height / 2;
    const layer = ensureRewardLayer();
    const n = Math.max(5, Math.min(16, count || 10));
    for (let i = 0; i < n; i++) {
      const p = document.createElement('span');
      p.className = 'reward-particle reward-particle-loss'; p.textContent = emoji;
      p.style.left = sx + 'px'; p.style.top = sy + 'px';
      layer.appendChild(p);
      const dx = (Math.random() - 0.5) * 140, dy = 70 + Math.random() * 130;
      const anim = p.animate([
        { transform: 'translate(-50%,-50%) translate(0,0) scale(1)', opacity: 1 },
        { transform: `translate(-50%,-50%) translate(${dx}px,${dy}px) scale(.4) rotate(${(Math.random()-.5)*60}deg)`, opacity: 0 },
      ], { duration: 720 + Math.random() * 220, delay: i * 28, easing: 'cubic-bezier(.4,0,.7,1)', fill: 'forwards' });
      anim.onfinish = () => p.remove();
    }
  }
  // Électeurs perdus : 👤 s'échappent du chip + flash rouge.
  function celebrateElectorsLoss() {
    if (document.hidden) return;
    const chip = $('#hud-electors')?.closest('.hud-mini-electors') || $('#hud-electors');
    if (!chip) return;
    lossBurst(chip, '👤', 12);
    chip.classList.remove('chip-flash-loss'); void chip.offsetWidth; chip.classList.add('chip-flash-loss');
  }

  let mapLoaded = false, mapData = {}, curDep = null, mapDragged = false;

  let mapWeek = null, mapLast = null, mapTimer = null, homePendingDep = null;
  // Carte propre au thème (window.GAME_MAP, voir THEME.md « Code du jeu ») : remplace la carte de France.
  const themeMap = () => !!(window.GAME_MAP && typeof window.GAME_MAP.open === 'function');
  async function openMap(area) {
    if (themeMap()) {
      showScreen('map'); renderBallots();
      try { await window.GAME_MAP.open(document.querySelector('[data-screen="map"]'), { area: area || null }); } catch (e) { console.warn('[GAME_MAP]', e); }
      return;
    }
    showScreen('map');
    renderBallots();
    // (plus de bannière pub sur la carte : réservée aux débats multijoueur)
    await ensureMapSvg();
    try {
      const d = await Auth.getMap();
      mapData = d.deps || {};
      mapWeek = d.week || null; mapLast = d.last || null;
      if (d.home && currentUser) currentUser.home = { ...(currentUser.home || {}), ...d.home };
      if (typeof d.ballots === 'number') setBallots(d.ballots);
      colorAllDeps();
      renderMapLeader();
      markHomeDep();
      startMapTimer();
      // 1re ouverture de la carte : « de quel département viens-tu ? » (une seule fois : la
      // réponse, ou « je préfère ne pas le dire », est enregistrée sur le compte).
      if (currentUser && !(currentUser.home && currentUser.home.dep) && $('.screen.active')?.dataset.screen === 'map'
          && !document.querySelector('.modal:not([hidden]), .coach.coach-on:not([hidden])')) openHomeDep(null);   // pas pendant le tutoriel
    } catch (e) { /* réseau : on garde la carte neutre */ }
  }
  // Depuis une notification : ouvre la carte, puis le département visé.
  async function openMapAt(dep) {
    if (themeMap()) return openMap(dep);
    await openMap();
    if (dep) { const p = $('#map-canvas') && $('#map-canvas').querySelector(`path.dep[data-code="${dep}"]`); openDepVote(dep, p ? p.getAttribute('data-nom') : depNameOf(dep)); }
  }
  const depOrder = (c) => c === '2A' ? 20.1 : c === '2B' ? 20.2 : Number(c) || 999;
  function depNameOf(code) {
    const p = document.querySelector(`#map-canvas path.dep[data-code="${code}"]`);
    return (p && p.getAttribute('data-nom')) || code;
  }
  // Minuteur « remise à zéro » (lundi 00:00, heure de Paris) + résultat de la semaine dernière.
  function fmtLeft(ms) {
    if (ms <= 0) return L("quelques secondes");
    const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60;
    if (d > 0) return `${d} j ${String(h).padStart(2, '0')} h`;
    if (h > 0) return `${h} h ${String(mm).padStart(2, '0')} min`;
    const sec = Math.floor((ms % 60000) / 1000);
    return `${mm} min ${String(sec).padStart(2, '0')} s`;
  }
  function renderMapTimer() {
    const el = $('#map-reset'); if (!el || !mapWeek) return;
    const left = mapWeek.endsAt - Date.now();
    el.querySelector('.mr-left').textContent = fmtLeft(left);
    el.classList.toggle('mr-soon', left < 24 * 3600 * 1000);
    if (left <= 0) { stopMapTimer(); setTimeout(() => { if ($('.screen.active')?.dataset.screen === 'map') openMap(); }, 3000); }
  }
  // « 🏆 Semaine dernière : … » : affiché sur la page du CLASSEMENT national (pas sur la carte)
  function renderLastWeek() {
    const lw = $('#map-lastweek'); if (!lw) return;
    const w = mapLast && mapLast.top && mapLast.top[0];
    lw.hidden = !w;
    if (w) {
      const c = candById[w.id];
      lw.innerHTML = L("🏆 Semaine dernière : <strong>{0}</strong> ({1} dép.)", [escapeHtml((c && c.name) || w.name), w.deps]) +
        (mapLast.myDepLeader && currentUser && currentUser.home && currentUser.home.dep ? L(" · chez toi : {0}", [escapeHtml((candById[mapLast.myDepLeader] || {}).name || mapLast.myDepLeader)]) : '');
    }
  }
  function startMapTimer() {
    stopMapTimer();
    renderMapTimer();
    mapTimer = setInterval(renderMapTimer, 1000);
  }
  function stopMapTimer() { if (mapTimer) { clearInterval(mapTimer); mapTimer = null; } }
  let mapScale = 1;   // zoom courant de la carte (pour garder le drapeau à taille fixe)
  function markHomeDep() {
    const svg = $('#map-canvas') && $('#map-canvas').querySelector('svg'); if (!svg) return;
    svg.querySelectorAll('.home-flag').forEach(n => n.remove());
    const h = currentUser && currentUser.home && currentUser.home.dep; if (!h) return;
    const NS = 'http://www.w3.org/2000/svg';
    const vbW = Number((svg.getAttribute('viewBox') || '0 0 1200 1052').split(/\s+/)[2]) || 1200;
    const unit = vbW / Math.max(1, svg.clientWidth || 390);   // unités SVG par pixel écran
    svg.querySelectorAll(`path.dep[data-code="${h}"]`).forEach(p => {
      let b; try { b = p.getBBox(); } catch (_) { return; }
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'home-flag');
      g.dataset.x = b.x + b.width / 2; g.dataset.y = b.y + b.height / 2;
      g.dataset.k = p.closest('.idf-inset') ? 5 : 1;   // encart Paris agrandi ×5
      g.appendChild(pixelFlag(NS, 2.3 * unit));   // 1 pixel du dessin = 2,3 px à l'écran (~30 px de haut)
      p.parentNode.appendChild(g);   // même groupe que le département (l'encart garde son agrandissement)
    });
    scaleHomeFlags();
  }
  // Drapeau du thème (theme.js → hq.flag, 3 bandes) en pixel art, planté sur son mât (pied du mât = point d'ancrage).
  // Deux images dessinées à la main en alternance : la moitié droite ondule → il flotte.
  const FLAG_FRAMES = [
    ['..y.........', '.kkkkkkkkkk.', '.kBBBWWWRRRk', '.kBBBWWWRRRk', '.kBBBWWWRRRk', '.kbbbwwwrrrk', '.kkkkkkkkkk.',
     '.k..........', '.k..........', '.k..........', '.k..........', '.k..........', 'kkk.........'],
    ['..y.........', '.kkkkkk.....', '.kBBBWWkkkk.', '.kBBBWWWRRRk', '.kBBBWWWRRRk', '.kbbbwwWRRRk', '.kkkkkkwrrrk',
     '.k.....kkkk.', '.k..........', '.k..........', '.k..........', '.k..........', 'kkk.........'],
  ];
  const FLAG3 = (THEME.hq && THEME.hq.flag) || ['#3b6fe8', '#f6f7ff', '#ef4135'];
  const shade = (hex) => '#' + (hex.replace('#', '').match(/../g) || ['00', '00', '00']).map(h => Math.round(parseInt(h, 16) * 0.78).toString(16).padStart(2, '0')).join('');
  const FLAG_COL = { y: '#ffd23f', k: '#10142a', B: FLAG3[0], b: shade(FLAG3[0]), W: FLAG3[1], w: shade(FLAG3[1]), R: FLAG3[2], r: shade(FLAG3[2]) };
  function pixelFlag(NS, s) {
    const root = document.createElementNS(NS, 'g');
    root.setAttribute('shape-rendering', 'crispEdges');
    const sh = document.createElementNS(NS, 'ellipse');   // ombre au pied du mât
    sh.setAttribute('cx', 0); sh.setAttribute('cy', s * 0.15); sh.setAttribute('rx', s * 2.4); sh.setAttribute('ry', s * 0.7);
    sh.setAttribute('fill', 'rgba(0,0,0,.35)');
    root.appendChild(sh);
    FLAG_FRAMES.forEach((rows, frame) => {
      const f = document.createElementNS(NS, 'g');
      f.setAttribute('class', 'hf-frame hf-f' + frame);
      rows.forEach((row, r) => [...row].forEach((ch, c) => {
        if (ch === '.') return;
        const rect = document.createElementNS(NS, 'rect');
        rect.setAttribute('x', (c - 1.5) * s); rect.setAttribute('y', (r - rows.length) * s);
        rect.setAttribute('width', s * 1.02); rect.setAttribute('height', s * 1.02);
        rect.setAttribute('fill', FLAG_COL[ch]);
        f.appendChild(rect);
      }));
      root.appendChild(f);
    });
    return root;
  }
  function scaleHomeFlags() {
    document.querySelectorAll('#map-canvas .home-flag').forEach(g => {
      const k = 1 / (mapScale * (Number(g.dataset.k) || 1));
      g.setAttribute('transform', `translate(${g.dataset.x},${g.dataset.y}) scale(${k})`);
    });
  }
  // 1er tap sur la carte : « de quel département viens-tu ? » (alertes si ton candidat y est détrôné).
  function openHomeDep(pendingCode, pendingNom) {
    homePendingDep = pendingCode ? { code: pendingCode, nom: pendingNom } : null;
    const m = $('#modal-home-dep'); if (!m) return false;
    const list = $('#home-dep-list'), q = $('#home-dep-q');
    const deps = [...document.querySelectorAll('#map-canvas path.dep:not([data-inset])')]
      .map(p => ({ code: p.getAttribute('data-code'), nom: p.getAttribute('data-nom') || '' }))
      .filter((x, i, a) => x.code && a.findIndex(y => y.code === x.code) === i)
      .sort((a, b) => depOrder(a.code) - depOrder(b.code));
    const norm = (t) => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const paint = () => {
      const f = norm(q.value.trim());
      list.innerHTML = deps.filter(x => !f || norm(x.nom).includes(f) || x.code.toLowerCase().startsWith(f))
        .map(x => `<button type="button" class="hd-item${pendingCode === x.code ? ' hd-guess' : ''}" data-hd="${x.code}"><span class="hd-code">${x.code}</span><span class="hd-name">${escapeHtml(x.nom)}</span></button>`).join('')
        || L("<p class=\"hd-empty\">Aucun département trouvé.</p>");
    };
    q.value = ''; q.oninput = paint; paint();
    list.onclick = (e) => { const b = e.target.closest('[data-hd]'); if (b) saveHomeDep(b.dataset.hd); };
    m.hidden = false;
    return true;
  }
  async function saveHomeDep(code) {
    const m = $('#modal-home-dep'); if (m) m.hidden = true;
    if (currentUser) currentUser.home = { ...(currentUser.home || {}), dep: code || null, asked: true };
    try { const r = await Auth.setHomeDep(code); if (r && r.home && currentUser) currentUser.home = r.home; } catch (_) {}
    markHomeDep();
    if (code) {
      toast(L("🏠 {0} enregistré ! On te préviendra si {{ton:candidat}} s'y fait détrôner.", [depNameOf(code)]), 4000);
      // Alertes = notifications. Jamais demandées → fenêtre native d'Apple / Android ;
      // déjà refusées → la pop-up de notifications du jeu (avec les étapes pour les réglages).
      setTimeout(async () => {
        try {
          const st = await window.GameNotifications?.permissionState?.();
          const quiet = await window.GameNotifications?.isQuiet?.();
          if (st === 'granted' || quiet) window.GamePush?.register?.();   // iPhone en provisoire : l'alerte « détrôné » passe déjà, sans fenêtre
          else if (st === 'prompt') await window.GameNotifications?.requestPermission?.();   // enregistre aussi le jeton push
          else if (st === 'denied') openNotifOptin();
        } catch (_) {}
      }, 900);
    }
    const p = homePendingDep; homePendingDep = null;
    if (p && p.code) setTimeout(() => openDepVote(p.code, p.nom), code ? 250 : 0);
  }

  async function ensureMapSvg() {
    if (mapLoaded) return;
    const canvas = $('#map-canvas');
    if (!canvas) return;
    try {
      const r = await fetch('/france-departements.svg');
      canvas.innerHTML = await r.text();
      mapLoaded = true;
      window.MapPixel?.init(canvas.querySelector('svg'));   // habillage 8-bit (le SVG reste la référence)
      initMapZoom();   // la sélection d'un département se fait au "tap" (voir up())
    } catch (e) {
      canvas.innerHTML = L("<p class=\"map-loading\">Carte indisponible.</p>");
    }
  }

  function leaderOf(code) {
    const t = mapData[code]; if (!t) return null;
    let best = null, bv = 0;
    for (const id in t) { if (t[id] > bv) { bv = t[id]; best = id; } }
    return bv > 0 ? best : null;
  }
  // Candidat avec le plus de voix au total (toute la France).
  function nationalLeader() {
    const totals = {};
    for (const dep in mapData) {
      const t = mapData[dep];
      for (const id in t) totals[id] = (totals[id] || 0) + t[id];
    }
    let best = null, bv = 0;
    for (const id in totals) { if (totals[id] > bv) { bv = totals[id]; best = id; } }
    return best ? { id: best, votes: bv } : null;
  }
  // Totaux nationaux par candidat (toute la France), triés décroissant.
  function nationalTotals() {
    const totals = {};
    for (const dep in mapData) { const t = mapData[dep]; for (const id in t) totals[id] = (totals[id] || 0) + t[id]; }
    return candidates.filter(c => !c.exclusive).map(c => ({ id: c.id, votes: totals[c.id] || 0 }))
      .sort((a, b) => b.votes - a.votes);
  }
  function candFace(c) {
    if (c && c.img) return `<img class="nat-face-img" src="theme/assets/portraits/${c.img}0.png" alt="">`;
    if (c && c.photo) return `<img class="nat-face-img" src="${escapeHtml(c.photo)}" alt="">`;
    return '<span class="nat-face-fb">🗳️</span>';
  }
  function openNationalRanking() {
    renderLastWeek();
    const arr = nationalTotals();
    const podium = $('#national-podium');
    const list = $('#national-list');
    const medal = i => i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉';
    if (podium) {
      const cell = (e, rank) => {
        if (!e) return '';
        const c = candById[e.id] || {};
        return L("<div class=\"nat-pod nat-pod-{0}\" style=\"--pc:{1}\">\n          <div class=\"nat-medal\">{2}</div>\n          <div class=\"nat-face\">{3}</div>\n          <div class=\"nat-pname\">{4}</div>\n          <div class=\"nat-pvotes\">{5} voix</div>\n          <div class=\"nat-pillar\"><span>{6}</span></div>\n        </div>", [rank + 1, mapColorFor(e.id), medal(rank), candFace(c), escapeHtml(c.name || ''), e.votes, rank + 1]);
      };
      // Ordre visuel : 2e à gauche, 1er au centre (plus haut), 3e à droite.
      podium.innerHTML = cell(arr[1], 1) + cell(arr[0], 0) + cell(arr[2], 2);
    }
    if (list) {
      list.innerHTML = arr.slice(3).map((e, i) => {
        const c = candById[e.id] || {};
        return `<div class="nat-row">
          <span class="nat-rank">${i + 4}</span>
          <span class="dv-dot" style="background:${mapColorFor(e.id)}"></span>
          <span class="nat-name">${escapeHtml(c.name || '')}</span>
          <span class="nat-votes">${e.votes}</span>
        </div>`;
      }).join('');
    }
    showScreen('national');
  }

  function renderMapLeader() {
    const el = $('#map-leader'); if (!el) return;
    const L = nationalLeader();
    if (!L || !candById[L.id]) {
      el.innerHTML = L("<span class=\"ml-empty\">Aucun vote pour l'instant, sois le premier ! 🗳️</span>");
      return;
    }
    const c = candById[L.id];
    el.innerHTML =
      L("<span class=\"ml-label\">🏆 En tête en France</span><span class=\"ml-cand\"><span class=\"ml-dot\" style=\"background:{0}\"></span>{1}</span><span class=\"ml-votes\">{2} voix</span>", [mapColorFor(L.id), escapeHtml(c.name), L.votes]);
  }
  function colorOneDep(code) {
    const p = $('#map-canvas') && $('#map-canvas').querySelector(`path[data-code="${code}"]`);
    if (!p) return;
    const leader = leaderOf(code);
    p.style.fill = (leader && candById[leader]) ? mapColorFor(leader) : '';
    window.MapPixel?.render();   // redessine la version pixel (regroupé : 1 fois par frame)
  }
  function colorAllDeps() {
    const canvas = $('#map-canvas'); if (!canvas) return;
    canvas.querySelectorAll('path.dep').forEach(p => colorOneDep(p.getAttribute('data-code')));
  }

  function initMapZoom() {
    const vp = $('#map-viewport'), canvas = $('#map-canvas');
    if (!vp || !canvas) return;
    let scale = 1, tx = 0, ty = 0;
    const pointers = new Map();
    let startDist = 0, startScale = 1, startMid = { x: 0, y: 0 }, startT = { x: 0, y: 0 }, panStart = null, moved = 0;
    const clampS = s => Math.max(1, Math.min(6, s));
    // Applique le transform via requestAnimationFrame (max 1 fois/frame) et en
    // translate3d pour un rendu composé par le GPU → pan/zoom fluide.
    let rafPending = false;
    const apply = () => {
      if (rafPending) return;
      rafPending = true;
      requestAnimationFrame(() => {
        rafPending = false;
        canvas.style.transform = `translate3d(${tx}px,${ty}px,0) scale(${scale})`;
        if (mapScale !== scale) { mapScale = scale; scaleHomeFlags(); }
      });
    };

    vp.addEventListener('pointerdown', e => {
      try { vp.setPointerCapture(e.pointerId); } catch (_) {}
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved = 0;
      if (pointers.size === 1) panStart = { x: e.clientX - tx, y: e.clientY - ty };
      else if (pointers.size === 2) {
        const p = [...pointers.values()];
        startDist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) || 1;
        startScale = scale;
        const r = vp.getBoundingClientRect();
        startMid = { x: (p[0].x + p[1].x) / 2 - r.left, y: (p[0].y + p[1].y) / 2 - r.top };
        startT = { x: tx, y: ty }; panStart = null;
      }
    });
    vp.addEventListener('pointermove', e => {
      const prev = pointers.get(e.pointerId); if (!prev) return;
      moved += Math.hypot(e.clientX - prev.x, e.clientY - prev.y);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (moved > 8) mapDragged = true;
      if (pointers.size === 1 && panStart) { tx = e.clientX - panStart.x; ty = e.clientY - panStart.y; apply(); }
      else if (pointers.size === 2) {
        const p = [...pointers.values()];
        const dist = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
        const ns = clampS(startScale * (dist / startDist));
        const k = ns / startScale;
        tx = startMid.x - (startMid.x - startT.x) * k;
        ty = startMid.y - (startMid.y - startT.y) * k;
        scale = ns; apply();
      }
    });
    const up = e => {
      const wasTap = !mapDragged && pointers.size === 1;   // dernier pointeur, sans déplacement
      pointers.delete(e.pointerId);
      if (pointers.size === 1) { const p = [...pointers.values()][0]; panStart = { x: p.x - tx, y: p.y - ty }; }
      if (pointers.size === 0) {
        if (wasTap) {
          const el = document.elementFromPoint(e.clientX, e.clientY);
          const path = el && el.closest && el.closest('path.dep');
          if (path) openDepVote(path.getAttribute('data-code'), path.getAttribute('data-nom'));
        }
        setTimeout(() => { mapDragged = false; }, 40);
      }
    };
    vp.addEventListener('pointerup', up);
    vp.addEventListener('pointercancel', up);
    vp.addEventListener('wheel', e => {
      e.preventDefault();
      const r = vp.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const ns = clampS(scale * (e.deltaY < 0 ? 1.15 : 0.87)), k = ns / scale;
      tx = mx - (mx - tx) * k; ty = my - (my - ty) * k; scale = ns; apply();
    }, { passive: false });
  }

  /* --- Vote dans un département --- */
  // Mise par tap : 1 (défaut), 10 ou 50 bulletins. Retenue pendant la session.
  let voteStep = 1;
  function setVoteStep(n) {
    voteStep = [1, 10, 50].includes(n) ? n : 1;
    document.querySelectorAll('#dep-vote-steps .dv-step').forEach(b => {
      const on = Number(b.dataset.step) === voteStep;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  let depVoteOpenedAt = 0;   // anti « ghost click » : le tap qui OUVRE la modale
                             // ne doit pas voter pour le candidat qui se retrouve sous le doigt.
  function openDepVote(code, nom) {
    // Pour voter, il faut avoir indiqué son département (pop-up obligatoire, puis le vote s'ouvre).
    if (currentUser && !(currentUser.home && currentUser.home.dep) && $('#modal-home-dep') && openHomeDep(code, nom)) return;
    curDep = code;
    depVoteOpenedAt = Date.now();
    clearTimeout(reorderTimer);   // pas de ré-ordonnancement différé d'une session précédente
    const isHome = !!(currentUser && currentUser.home && currentUser.home.dep === code);
    $('#dep-vote-name').textContent = (isHome ? '🏠 ' : '') + (nom || L("Département")) + ' · ' + code;
    renderDepList();
    renderBallots();
    setVoteStep(voteStep);
    $('#modal-dep-vote').hidden = false;
  }
  // Bonus outsider : tout candidat sous la MOITIÉ des voix du 1er reçoit ×2 par bulletin
  // (dynamique : le seuil suit le leader ; au démarrage tout le monde en profite).
  function depBonusSet(tally) {
    const arr = candidates.filter(c => !c.exclusive).map(c => ({ id: c.id, n: (tally && tally[c.id]) || 0 }));
    const max = arr.reduce((m, x) => Math.max(m, x.n), 0);
    const set = new Set();
    if (max === 0) { arr.forEach(x => set.add(x.id)); return set; }   // début : tous outsiders
    arr.forEach(x => { if (x.n < max / 2) set.add(x.id); });
    return set;
  }
  function refreshBonusBadges() {
    const set = depBonusSet(mapData[curDep] || {});
    candidates.filter(c => !c.exclusive).forEach(c => {
      const b = $('#dv-bonus-' + c.id), p = $('#dv-plus-' + c.id);
      const on = set.has(c.id);
      if (b) b.hidden = !on;
    });
  }
  // Ré-ordonne les lignes en direct selon les voix (le classement bouge quand on vote,
  // donc le bonus ×2 reste visuellement cohérent au lieu de « sauter » un candidat).
  function reorderDepList() {
    const list = $('#dep-vote-list'); if (!list) return;
    const tally = mapData[curDep] || {};
    // Déplacer un nœud relance son anim CSS → on retire d'abord toute classe .go
    // résiduelle pour éviter des +N fantômes sur plusieurs lignes.
    Array.from(list.querySelectorAll('.dv-plus.go')).forEach(p => p.classList.remove('go'));
    Array.from(list.children)
      .sort((a, b) => (tally[b.dataset.cid] || 0) - (tally[a.dataset.cid] || 0))
      .forEach(r => list.appendChild(r));   // déplace les nœuds existants (garde les écouteurs)
  }
  function renderDepList() {
    const list = $('#dep-vote-list'); if (!list) return;
    const tally = mapData[curDep] || {};
    const bonusSet = depBonusSet(tally);
    const arr = candidates.filter(c => !c.exclusive).sort((a, b) => (tally[b.id] || 0) - (tally[a.id] || 0));
    list.innerHTML = '';
    arr.forEach(c => {
      const on = bonusSet.has(c.id);
      const row = document.createElement('div');
      row.className = 'dv-row';
      row.dataset.cid = c.id;   // pour ré-ordonner en direct après un vote
      row.innerHTML =
        `<span class="dv-dot" style="background:${mapColorFor(c.id)}"></span>` +
        `<span class="dv-name">${escapeHtml(c.name)}</span>` +
        `<span class="dv-bonus" id="dv-bonus-${c.id}"${on ? '' : ' hidden'}>×2</span>` +
        `<span class="dv-votes" id="dv-votes-${c.id}">${tally[c.id] || 0}</span>` +
        `<span class="dv-plus" id="dv-plus-${c.id}">+1</span>`;
      row.addEventListener('click', () => giveBallot(c.id));
      list.appendChild(row);
    });
  }
  function giveBallot(candId) {
    // Ignore le clic « fantôme » synthétique émis juste après le tap qui a ouvert
    // la modale (sinon il voterait pour le candidat tombé sous le doigt).
    if (Date.now() - depVoteOpenedAt < 400) return;
    if (ballots <= 0) {
      // Plus de bulletins → on propose de regarder une pub (+bulletins) ou de passer Premium.
      toast(L("Plus {{de:bulletins}} ! 🗳️"), 1600);
      openInfo('ballots');
      return;
    }
    // Mise de 1, 10 ou 50 bulletins (sélecteur de la modale), plafonnée au solde.
    const spend = Math.min(voteStep, ballots);
    mapData[curDep] = mapData[curDep] || {};
    const tally = mapData[curDep];
    // Bonus ×2 recalculé bulletin par bulletin (comme le serveur) : le candidat peut
    // sortir du bonus en cours de lot.
    let added = 0;
    for (let k = 0; k < spend; k++) {
      const inc = depBonusSet(tally).has(candId) ? 2 : 1;   // ×2 si outsider
      tally[candId] = (tally[candId] || 0) + inc;
      added += inc;
    }
    ballots -= spend; renderBallots();                   // bulletins dépensés (le bonus est gratuit)
    const v = $('#dv-votes-' + candId); if (v) v.textContent = tally[candId];
    refreshBonusBadges();                                 // le bonus (×2) se met à jour tout de suite
    // Anim +N à la position ACTUELLE (la ligne ne bouge pas immédiatement).
    const plus = $('#dv-plus-' + candId);
    if (plus) {
      plus.textContent = '+' + added;
      plus.classList.remove('go'); void plus.offsetWidth; plus.classList.add('go');
      plus.addEventListener('animationend', () => plus.classList.remove('go'), { once: true });
    }
    colorOneDep(curDep);
    renderMapLeader();
    queueVote(curDep, candId, spend);
    scheduleReorder();                                    // classement ré-ordonné 2 s après le dernier vote
  }

  // Ré-ordonnancement DIFFÉRÉ du classement du département : on ne bouge les lignes
  // que 2 s après le dernier vote, sinon en spammant on voterait pour la ligne qui
  // vient de glisser sous le doigt.
  let reorderTimer = null;
  function scheduleReorder() {
    clearTimeout(reorderTimer);
    reorderTimer = setTimeout(() => { reorderDepList(); }, 2000);
  }

  const pendingVotes = {};
  let voteTimer = null;
  function queueVote(dep, cand, n) {
    const k = dep + '|' + cand;
    pendingVotes[k] = (pendingVotes[k] || 0) + (n || 1);
    clearTimeout(voteTimer);
    voteTimer = setTimeout(flushVotes, 500);
  }
  async function flushVotes() {
    const batch = Object.entries(pendingVotes);
    Object.keys(pendingVotes).forEach(k => delete pendingVotes[k]);
    for (const [k, count] of batch) {
      const [dep, cand] = k.split('|');
      try {
        const res = await Auth.vote(dep, cand, count);
        if (res && typeof res.ballots === 'number') setBallots(res.ballots);   // solde serveur = autorité
        if (res && res.streak && currentUser) { currentUser.streak = res.streak; updateDayStreak(); }
        if (res && res.dep && res.tally) {
          mapData[res.dep] = res.tally;                  // total national à jour (autres joueurs inclus)
          colorOneDep(res.dep);
          renderMapLeader();
          if (curDep === res.dep && !$('#modal-dep-vote').hidden) {
            candidates.forEach(c => { const el = $('#dv-votes-' + c.id); if (el) el.textContent = res.tally[c.id] || 0; });
            refreshBonusBadges();   // recale le ×2 sur le tally serveur (autres joueurs inclus)
            scheduleReorder();      // classement ré-ordonné 2 s après le dernier vote (pas pendant le spam)
          }
        }
      } catch (e) { /* on garde l'optimiste */ }
    }
  }

  function bind() {
    document.addEventListener('click', e => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;

      switch (action) {
        case 'auth-tab':
          setAuthMode(target.dataset.tab);
          break;
        case 'dep-vote-step':
          setVoteStep(Number(target.dataset.step));
          window.GameHaptics?.selection?.();
          break;
        case 'auth-apple':
          startAppleSignIn();
          break;
        case 'auth-google':
          startGoogleSignIn();
          break;
        case 'open-live':      window.location.href = '/live'; break;
        case 'logout':
          logout();
          break;
        case 'purchase-help':   openPurchaseHelp(); break;
        case 'iap-owner-close': { const m = $('#modal-iap-owner'); if (m) m.hidden = true; break; }
        case 'iap-owner-switch': { const m = $('#modal-iap-owner'); if (m) m.hidden = true; closePaywall(); logout(); break; }
        case 'new-game':
          if (shouldFunnelToStore()) { goToAppOrStore(); break; }    // web sur iPhone → on renvoie vers l'app / App Store
          if (Auth.getToken() && !authResolved) break;   // session en cours de vérif : on ne reset rien
          if (!currentUser) { setAuthMode('signup'); showScreen('auth'); break; }   // nouveau joueur → inscription d'abord
          GameState.reset();
          renderCandidates();
          loadCandidatePopularity();   // trie par popularité dès que les compteurs arrivent
          showScreen('candidate');
          break;
        case 'continue':
          if (shouldFunnelToStore()) { goToAppOrStore(); break; }    // web sur iPhone → on renvoie vers l'app / App Store
          if (!currentUser) { setAuthMode('login'); showScreen('auth'); break; }
          if (GameState.hasSave()) showScreen('timeline');
          break;
        case 'ask-reset':
          $('#modal-candidate').hidden = true;   // ferme la fiche candidat si ouverte
          $('#modal-reset').hidden = false;
          break;
        case 'cancel-reset':
          $('#modal-reset').hidden = true;
          break;
        case 'open-premium':
          closeSettings();
          closeSlots();
          openPaywall(-1);
          break;
        case 'ask-delete-account':
          $('#modal-delete-account').hidden = false;
          break;
        case 'cancel-delete-account':
          $('#modal-delete-account').hidden = true;
          break;
          break;
        case 'confirm-delete-account':
          confirmDeleteAccount();
          break;
        case 'confirm-reset':
          $('#modal-reset').hidden = true;
          GameState.reset();
          Auth.deleteSave().catch(() => {});
          closeSettings();
          renderCandidates();
          loadCandidatePopularity();   // trie par popularité dès que les compteurs arrivent
          showScreen('candidate');
          break;
        case 'back-menu':       showScreen('menu');     break;
        case 'open-arcade':     openArcade();           break;
        case 'arcade-play':     playArcade(Number(target.dataset.idx)); break;
        case 'open-leaderboard': openLeaderboard();     break;
        case 'lb-more':          loadMoreLeaderboard(); break;
        case 'candidate-prev':  goToCandidate(currentCandidateIndex - 1); break;
        case 'candidate-next':  goToCandidate(currentCandidateIndex + 1); break;
        case 'open-quiz':       window.CandQuiz?.open(); break;
        case 'confirm-candidate': {
          const cand = candidateItems[currentCandidateIndex];
          if (cand?.__custom) {
            customEditMode = false;   // création (nouvelle campagne)
            openCustomCandidate();
            break;
          }
          // Candidat exclusif sans Premium+ → paywall
          if (cand?.exclusive && !GameState.hasPremiumPlus()) {
            openPaywall(-1, 'candidate');
            break;
          }
          // Candidat enregistré seulement une fois le format choisi (croix = annuler).
          askCampaignMode(() => { GameState.setCandidate(cand); window.GameTrack?.event('campaign_start', { candidate: String(cand && cand.id || '') }); showScreen('timeline'); });
          break;
        }
        case 'back-timeline':   showScreen('timeline'); break;
        case 'start-scenario':  startScenario();        break;
        case 'topic-suggest': {
          // Petite vibration + le dé tourne à chaque appui
          window.GameHaptics?.tick();
          const dice = target.querySelector('.dice-emoji');
          if (dice) { dice.classList.remove('dice-roll'); void dice.offsetWidth; dice.classList.add('dice-roll'); }
          topicSuggest();
          break;
        }
        case 'topic-go':        topicGo();              break;
        case 'abort-dialogue':  openAbort();            break;
        case 'cancel-abort':    closeAbort();           break;
        case 'confirm-abort':   confirmAbort();         break;
        case 'back-to-timeline': handleBackToTimeline();         break;
        case 'retry-scenario':   retryScenario();                break;
        case 'unfiltered-yes':   answerUnfiltered(true);         break;
        case 'unfiltered-no':    answerUnfiltered(false);        break;
        case 'unfiltered-close': closeUnfiltered();              break;
        case 'share-score':     shareScore(target);     break;
        case 'share-debate-card': openDebateShareCard(); break;
        case 'open-settings':   openSettings();         break;
        case 'close-settings':  closeSettings();        break;
        case 'close-paywall':   closePaywall();         break;
        case 'daily-claim':     claimDaily();           break;
        case 'daily-close':     { const m=$('#modal-daily'); if(m) m.hidden=true; break; }
        case 'open-daily':      window.GameStreak?.open(); break;   // ancienne roue → série de jours
        case 'open-streak':     window.GameStreak?.open(); break;
        case 'daily-notify':    { const m=$('#modal-daily'); if(m) m.hidden=true; openNotifOptin(); break; }
        case 'toggle-fabs':     toggleFabs();           break;
        case 'open-quests':     openQuests();           break;
        case 'campaign-mode-eclair':   chooseCampaignMode('eclair');   break;
        case 'campaign-mode-complete': chooseCampaignMode('complete'); break;
        case 'close-campaign-mode':    closeCampaignMode();            break;
        case 'quests-back':     questsBack();           break;
        case 'quest-claim':     claimQuest(target.dataset.id, target); break;
        case 'choose-tier':     chooseTier(target.dataset.tier, target); break;
        case 'debate-lock-close':   closeDebateLock();      break;
        case 'debate-lock-paywall': debateLockToPaywall();  break;
        case 'promo-close':         closePromoAnnouncement(); break;
        case 'promo-paywall':       promoOfferToPaywall();    break;
        case 'open-notebook':       openNotebook();           break;
        case 'close-notebook':      closeNotebook();          break;
        case 'notebook-del':        deleteNotebookPoint(Number(target.dataset.idx)); break;
        case 'notebook-toggle':     target.classList.toggle('expanded'); break;
        case 'notebook-add':        addNotebookPoint();       break;
        case 'notebook-paywall':    notebookToPaywall();      break;
        case 'info-notebook':       openNotebookInfo();       break;
        case 'close-info-notebook': closeNotebookInfo();      break;
        case 'info-pop':        openInfo('pop');        break;
        case 'info-energy':     openInfo('energy');     break;
        case 'energy-notif':    energyNotifAction();    break;
        case 'ad-privacy-options': window.GameAds?.showPrivacyOptions?.(); break;
        case 'info-axis':       openInfo('axis');       break;
        case 'close-info':      closeInfo();            break;
        case 'open-forgot': {
          const re = $('#reset-email'); if (re && !re.value) re.value = ($('#auth-email')?.value || '').trim();
          const er = $('#reset-error'); if (er) er.hidden = true;
          $('#modal-forgot').hidden = false;
          break;
        }
        case 'reset-password':  resetPassword();        break;
        case 'close-forgot':    $('#modal-forgot').hidden = true;  break;
        case 'open-paywall-info': closeInfo(); openPaywall(-1, 'energy'); break;
        case 'info-points': openInfo('points'); break;
        case 'info-weekly-reward': openInfo('weekly-reward'); break;
        case 'go-campaign':     showScreen('timeline'); break;
        case 'go-map':          openMap();              break;
        case 'go-leaderboard':  openLeaderboard();      break;
        case 'go-multiplayer':  window.MP?.open(); break;          // onglet « Multi »
        case 'go-debate':       window.MP?.openDebate(); break;    // onglet « Débat » : le ring contre l'IA
        case 'open-chiffrage':  openChiffrage(); break;            // « Combien ça coûte ? » (page de campagne)
        case 'go-board':        window.Board?.open();     break;
        case 'info-ballots':    openInfo('ballots');    break;
        case 'open-inbox':      openInbox();            break;
        case 'close-inbox':     { const m = $('#modal-inbox'); if (m) m.hidden = true; break; }
        case 'ballots-premium': { const a = $('#modal-info-ballots'); if (a) a.hidden = true; const b = $('#modal-ballots-shop'); if (b) b.hidden = true; openPaywall(-1, 'ballots'); break; }
        case 'open-ballots-shop':  openBallotsShop();  break;
        case 'open-notif-gift':    openNotifGift();     break;
        case 'close-notif-gift':   closeNotifGift();    break;
        case 'notif-gift-action':  notifGiftAction();   break;
        case 'close-ballots-shop': closeBallotsShop(); break;
        case 'buy-ballots':        setPurchaseLoading(target, true); chooseBallotPack(target.dataset.pack, target); break;
        case 'watch-ad-ballots':   watchAdForBallots();    break;
        case 'ig-bonus':        claimInstagramBonus();  break;
        case 'tt-bonus':        claimTiktokBonus();     break;
        case 'open-referral':   openReferral();         break;
        case 'close-referral':  closeReferral();        break;
        case 'share-referral':  shareReferral();        break;
        case 'copy-referral':   copyReferral();         break;
        case 'open-notif-optin':  openNotifOptin();       break;
        case 'close-notif-optin': closeNotifOptin();      break;
        case 'enable-notifs':     enableNotifsFromOptin(); break;
        case 'open-app-settings': openAppSettings();      break;
        case 'open-suggest':    openSuggest();          break;
        case 'send-suggestion': sendSuggestion();       break;
        case 'close-suggest':   $('#modal-suggest').hidden = true; break;
        case 'info-map':        openInfo('map');        break;
        case 'close-dep-vote':  if (Date.now() - depVoteOpenedAt >= 400) $('#modal-dep-vote').hidden = true; break;
        case 'national-ranking': openNationalRanking(); break;
        case 'close-national':  openMap();              break;
        case 'close-premium-nudge': $('#modal-premium-nudge').hidden = true; break;
        case 'nudge-premium':   $('#modal-premium-nudge').hidden = true; openPaywall(-1, 'ads'); break;
        case 'candidate-premium': closeCandidateInfo(); openPaywall(-1); break;
        case 'edit-candidate': customEditMode = true; closeCandidateInfo(); openCustomCandidate(); break;
        case 'watch-ad-energy': watchAdForEnergy(); break;
        case 'open-candidate-info': openCandidateInfo(); break;
        case 'open-slots':   openSlots();   break;
        case 'close-slots':  closeSlots();  break;
        case 'slot-info':    closeSlots(); openCandidateInfo(); break;
        case 'slot-switch':  switchSlot(Number(target.dataset.index)); break;
        case 'slot-create':  createSlot();  break;
        case 'slot-locked':  closeSlots(); openPaywall(-1, 'slots'); break;
        case 'close-candidate-info': closeCandidateInfo(); break;
        case 'close-custom-candidate': closeCustomCandidate(); break;
        case 'save-custom-candidate': saveCustomCandidate(); break;
        case 'close-monument': closeMonumentPopup(); break;
        case 'tl-arcade': onTimelineArcade(); break;
        case 'close-arcade-modal': $('#modal-arcade').hidden = true; break;
        case 'arcade-paywall': $('#modal-arcade').hidden = true; openPaywall(-1, 'arcade'); break;
      }
    });

    const customAxis = $('#custom-candidate-axis');
    if (customAxis) {
      customAxis.addEventListener('input', () => {
        renderCustomCandidatePreview(customCandidatePhoto, customAxis.value);
      });
    }

    const customPhotoInput = $('#custom-candidate-photo');
    if (customPhotoInput) {
      customPhotoInput.addEventListener('change', () => {
        const file = customPhotoInput.files && customPhotoInput.files[0];
        if (file) loadCustomCandidatePhoto(file);
      });
    }
    const customPreview = $('#custom-candidate-preview');
    if (customPreview && customPhotoInput) {
      customPreview.addEventListener('click', () => customPhotoInput.click());
    }

    const customRemoveBtn = $('#btn-remove-custom-photo');
    if (customRemoveBtn) {
      customRemoveBtn.addEventListener('click', () => {
        customCandidatePhoto = null;
        if (customPhotoInput) customPhotoInput.value = '';
        renderCustomCandidatePreview(null, customAxis?.value || 0);
      });
    }

    // Auth form submit
    $('#auth-form').addEventListener('submit', submitAuth);

    // Direct listener on start button (defense in depth)
    const directStart = $('#btn-start');
    if (directStart) {
      directStart.addEventListener('click', (e) => {
        e.stopPropagation();
        startScenario();
      });
    }
  }

  /* ---------- BOOT ---------- */
  /* ---------- BOÎTE DE RÉCEPTION (historique des annonces actives) ---------- */
  const INBOX_SEEN_KEY = 'GAME_INBOX_SEEN';
  let inboxCache = null;
  function inboxSeenIds() { try { return JSON.parse(localStorage.getItem(INBOX_SEEN_KEY) || '[]') || []; } catch (_) { return []; } }
  function inboxMarkAllSeen(list) { try { localStorage.setItem(INBOX_SEEN_KEY, JSON.stringify((list || []).map(a => String(a.id)))); } catch (_) {} }
  function fmtAnnDate(ts) { if (!ts) return ''; try { return new Date(ts).toLocaleDateString(I18N.tag, { day: 'numeric', month: 'long', year: 'numeric' }); } catch (_) { return ''; } }
  async function refreshInboxDot() {
    try {
      const r = await Auth.announcementsList();
      inboxCache = (r && r.announcements) || [];
      const seen = inboxSeenIds();
      const unseen = inboxCache.some(a => seen.indexOf(String(a.id)) === -1);
      const dot = $('#inbox-dot'); if (dot) dot.hidden = !unseen;
      const fab = document.querySelector('.lb-fab-inbox'); if (fab) fab.classList.toggle('has-unread', unseen);
    } catch (_) {}
  }
  // Pulse + pastille rouge (comme les annonces) sur l'icône Objectifs quand un objectif
  // est ATTEINT mais pas encore récupéré.
  let _questDotAt = 0;
  function questHasClaimable(u) {
    const qs = u && Array.isArray(u.quests) ? u.quests : [];
    return qs.some(q => q && q.done && !q.claimed);
  }
  function setQuestPulse(on) {
    const fab = document.querySelector('.lb-fab-quests');
    if (fab) fab.classList.toggle('has-goal', !!on);
    const dot = $('#quest-dot'); if (dot) dot.hidden = !on;
  }
  async function refreshQuestDot() {
    setQuestPulse(questHasClaimable(currentUser));       // immédiat depuis le cache
    const now = Date.now();
    if (!currentUser || now - _questDotAt < 5000) return;   // throttle du refetch
    _questDotAt = now;
    try {
      const u = await Auth.me();
      if (u) { currentUser = u; setQuestPulse(questHasClaimable(u)); updateDayStreak(); updateNotifGiftVisibility(); updateLiveButton(); }
    } catch (_) {}
  }
  /* Liens cliquables dans les annonces : https://…, www.… et [texte](https://…).
     Le texte est d'abord échappé : seuls des liens http(s) peuvent sortir de là. */
  function linkifyText(raw) {
    const a = (href, label) => {
      const url = /^www\./i.test(href) ? 'https://' + href : href;
      return '<a class="ann-link" href="' + url + '" target="_blank" rel="noopener noreferrer">' + label + '</a>';
    };
    return escapeHtml(String(raw)).replace(/\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)]+)\)|((?:https?:\/\/|www\.)[^\s<]+)/gi, (m, label, href, bare) => {
      if (href) return a(href, label);
      const trail = (bare.match(/[.,;:!?»)\]]+$/) || [''])[0];            // ponctuation finale hors du lien
      const url = trail ? bare.slice(0, -trail.length) : bare;
      return a(url, url.replace(/^https?:\/\//i, '')) + trail;
    });
  }
  function renderInbox(list) {
    const box = $('#inbox-list'); if (!box) return;
    if (!list || !list.length) { box.innerHTML = L("<p class=\"mp-empty\">Aucune annonce pour le moment.</p>"); return; }
    // Liste renvoyée récente → ancienne (la dernière tout en haut).
    box.innerHTML = list.map(a => `
      <div class="inbox-item${a.personal ? ' perso' : ''}">
        <div class="inbox-top">
          <span class="inbox-title">${a.personal ? '💬 ' : ''}${escapeHtml(a.title || (a.personal ? L("Message perso") : 'Information'))}</span>
          <span class="inbox-date">${fmtAnnDate(a.createdAt)}</span>
        </div>
        <p class="inbox-msg">${linkifyText(a.message || '')}</p>
      </div>`).join('');
  }
  async function openInbox() {
    const modal = $('#modal-inbox'); if (!modal) return;
    modal.hidden = false;
    const box = $('#inbox-list'); if (box) box.innerHTML = L("<p class=\"mp-empty\">Chargement…</p>");
    try { const r = await Auth.announcementsList(); inboxCache = (r && r.announcements) || []; }
    catch (_) { inboxCache = inboxCache || []; }
    renderInbox(inboxCache);
    inboxMarkAllSeen(inboxCache);
    const dot = $('#inbox-dot'); if (dot) dot.hidden = true;
    const fab = document.querySelector('.lb-fab-inbox'); if (fab) fab.classList.remove('has-unread');
    // Marque le message perso comme VU côté serveur (pour le dashboard admin).
    if (inboxCache.some(a => a.personal)) Auth.markPersonalSeen?.();
  }

  // Annonce PROMO des offres (activée par l'admin) : affichée à chaque ouverture
  // du jeu, sauf si le joueur est déjà au niveau max (Premium+).
  function maybeShowPromoOffer() {
    if (!currentUser || !currentUser.promoOffer) return false;
    if (GameState.hasPremiumPlus()) return false;
    openPromoAnnouncement();
    return true;
  }
  function openPromoAnnouncement() { const m = $('#modal-promo-offer'); if (m) m.hidden = false; }
  function closePromoAnnouncement() { const m = $('#modal-promo-offer'); if (m) m.hidden = true; }
  function promoOfferToPaywall() { closePromoAnnouncement(); openPaywall(-1); }

  /* ---------- CARNET DE CAMPAGNE (aide-mémoire de ta ligne) ---------- */
  const NOTEBOOK_MAX = 300;   // limite de caractères par note (anti-spam)
  function updateNotebookCount() {
    const inp = $('#notebook-input'); const cnt = $('#notebook-count');
    if (inp && cnt) cnt.textContent = Math.min(NOTEBOOK_MAX, (inp.value || '').length);
  }
  function openNotebook() {
    renderNotebook();
    const inp = $('#notebook-input');
    if (inp) { inp.oninput = updateNotebookCount; }
    updateNotebookCount();
    $('#modal-notebook').hidden = false;
  }
  function closeNotebook() { $('#modal-notebook').hidden = true; }
  function renderNotebook() {
    const list = $('#notebook-list'); if (!list) return;
    const mem = GameState.getMemory();
    const isPrem = GameState.isPremium();
    const addBox = $('#notebook-add'); if (addBox) addBox.hidden = !isPrem;   // premium : ajouter
    const cta = $('#notebook-premium-cta'); if (cta) cta.hidden = isPrem;      // gratuit : CTA premium
    list.innerHTML = '';
    if (!mem.length) {
      list.innerHTML = L("<p class=\"notebook-empty\">Ton carnet est encore vide.<br>Joue des scénarios : tes prises de position s'y noteront toutes seules.</p>");
      return;
    }
    mem.forEach((entry, i) => {
      let tag = '', text = entry;
      if (entry.indexOf('✎ ') === 0) { tag = '✎'; text = entry.slice(2); }
      else { const m = entry.match(/^\[([^\]]+)\]\s*([\s\S]*)$/); if (m) { tag = m[1]; text = m[2]; } }
      const row = document.createElement('div');
      row.className = 'notebook-item';
      row.dataset.action = 'notebook-toggle';   // tap = déplier / replier le texte complet
      row.innerHTML =
        `<div class="notebook-main">${tag ? `<span class="notebook-tag">${escapeHtml(tag)}</span>` : ''}<span class="notebook-text">${escapeHtml(text)}</span></div>` +
        `<button class="notebook-del" data-action="notebook-del" data-idx="${i}" aria-label="Supprimer ce point">✕</button>`;
      list.appendChild(row);
    });
  }
  function deleteNotebookPoint(idx) { GameState.deleteMemory(idx); renderNotebook(); }
  function addNotebookPoint() {
    if (!GameState.isPremium()) { closeNotebook(); openPaywall(-1, 'notebook'); return; }
    const inp = $('#notebook-input');
    const v = (inp && inp.value || '').trim().slice(0, NOTEBOOK_MAX);
    if (!v) return;
    if (GameState.addMemory(v)) { inp.value = ''; updateNotebookCount(); renderNotebook(); }
    else { toast(L("📔 Carnet plein, supprime un point d'abord."), 3000); }
  }
  function notebookToPaywall() { closeNotebook(); openPaywall(-1, 'notebook'); }
  function openNotebookInfo() { $('#modal-info-notebook').hidden = false; }
  function closeNotebookInfo() { $('#modal-info-notebook').hidden = true; }

  // Décroissance d'inactivité (candidats perso : −2 %/jour sans jouer, min 10 %).
  function applyDecayAndNotify() {
    const lost = GameState.applyInactivityDecay?.() || 0;
    // 1 décimale max, virgule française (la popularité n'est pas entière : « 1,56454646 » → « 1,6 »)
    const lostTxt = (Math.round(lost * 10) / 10).toLocaleString(I18N.tag, { maximumFractionDigits: 1 });
    if (lost >= 0.05) toast(L("📉 −{0} % de popularité (jours sans jouer).", [lostTxt]), 4500);
  }

  /* ---------- ONBOARDING (tutoriel, une seule fois) ---------- */
  // Clé par COMPTE (et non par appareil) : chaque nouveau compte revoit le
  // tutoriel, mais le même compte n'est pas rejoué à chaque lancement.
  function onboardKey() {
    return 'GAME_ONBOARDED_' + (currentUser && currentUser.id ? currentUser.id : 'anon');
  }
  // Tuto guidé sur le VRAI parcours (js/coach.js) : la zone à toucher pulse, une bulle explique,
  // le reste est bloqué. Chaque étape s'affiche quand son écran est là et se valide quand
  // le joueur a fait l'action. Progression gardée par compte (reprise après relance).
  const onScreen = () => document.querySelector('.screen.active')?.dataset.screen || '';
  const modalOpen = (id) => { const m = document.getElementById(id); return !!m && !m.hidden; };
  const hasCandidate = () => !!GameState.get().candidate;
  const scenariosDone = () => (GameState.get().completed || []).length;
  // Bulle → briefing → sujet : validés seulement au 1er scénario TERMINÉ (s'il quitte en cours, on le reguide)
  const firstScenarioDone = () => scenariosDone() > 0;
  const ONBOARD_STEPS = [
    { id: 'start', target: ['#btn-start-new', '#btn-continue'],
      when: () => onScreen() === 'menu', reached: () => hasCandidate() || onScreen() === 'candidate',
      text: L("<b>Bienvenue dans {{marque}}</b> 🇫🇷<br>Ta course {{au:elysee}} commence ici. Touche le bouton pour lancer {{ton:campagne}}.") },
    { id: 'pick', target: '[data-screen="candidate"] [data-action="confirm-candidate"]', place: 'above',
      zones: ['#candidate-carousel', '.carousel-arrow', '#carousel-dots', '#diff-seg-start'],
      when: () => onScreen() === 'candidate', reached: hasCandidate,
      text: L("<b>Choisis {{ton:candidat}}</b> 🎩<br>Glisse ← → pour tous les voir (tu peux aussi créer ton propre {{candidat}}), puis touche ce bouton.") },
    { id: 'hud', target: '#timeline-hud .hud-top-row', info: true, noHand: true,
      when: () => onScreen() === 'timeline',
      text: L("<b>Ton tableau de bord</b> 📊<br>Ta <b>popularité</b> et tes <b>{{electeurs}} 👤</b> montent quand tu réponds bien. Chaque scénario coûte de l'<b>énergie ⚡</b>, qui se recharge avec le temps.") },
    { id: 'axis', target: '.hud-mini-axis', info: true, noHand: true,
      when: () => onScreen() === 'timeline',
      text: L("<b>{{Ton:ligne}}</b> ⚖️<br>Le repère blanc, c'est ta position. Les réponses <b>fidèles à {{ton:ligne}}</b> rapportent le plus {{de:electeurs}}.") },
    { id: 'node', target: ['.tl-node.current .tl-bubble', '.tl-node.available .tl-bubble'],
      when: () => onScreen() === 'timeline', reached: firstScenarioDone,
      text: L("<b>{{Ton:campagne}}</b> 🗺️<br>Chaque bulle est un événement : interview, {{debat}}, crise, et même des <b>coups de fil</b> 📞 de tes rivaux… Touche la première pour la jouer !") },
    { id: 'brief', target: '#btn-start', place: 'above',
      when: () => onScreen() === 'briefing', reached: firstScenarioDone,
      text: L("<b>Le briefing</b> 📋<br>Ce qui t'attend : les enjeux, le nombre de tours, ce que tu peux gagner ou perdre. Prêt ? Lance-toi !") },
    { id: 'topic', modal: 'modal-topic', target: '[data-action="topic-go"]', zones: ['#topic-input', '[data-action="topic-suggest"]'], place: 'top',   // en haut : ne cache ni le champ ni le 🎲
      when: () => true, reached: firstScenarioDone,
      text: L("<b>Choisis le sujet</b> 🗣️<br>Écris un thème (l'école, la dette…) ou tire un sujet d'actu 🎲, puis lance le scénario !") },
    { id: 'answer', target: '#choices', advanceOn: '.choice-btn', place: 'top', light: true, noHand: true, see: '.dialogue-text',
      when: () => onScreen() === 'dialogue' && !!$('#choices .choice-btn:not([disabled]):not([data-err])'), reached: () => scenariosDone() > 0,   // (« Réessayer / Quitter » après une erreur : pas de bulle)
      text: L("<b>À toi de répondre !</b> 💬<br>Lis la question, puis choisis la réponse <b>la plus fidèle à {{ton:ligne}}</b>. Les couleurs sont tirées au hasard : ne t'y fie pas !") },
    { id: 'custom', target: '#choices .choice-custom', zones: '#choices', advanceOn: '#choices button', place: 'top', light: true, see: '.dialogue-text',
      when: () => onScreen() === 'dialogue' && !!$('#choices .choice-custom') && !!$('#choices .choice-btn:not([disabled]):not([data-err])'),
      reached: () => scenariosDone() > 0 || (onScreen() === 'dialogue' && !customAnswerAllowed()),
      text: L("<b>Ou écris ta propre réponse</b> ✍️<br>L'IA la note selon {{ton:ligne}}. C'est gratuit sur ton premier scénario, essaie !") },
    { id: 'result', target: '[data-screen="result"] [data-action="back-to-timeline"]', place: 'above', see: '.result-stats',
      when: () => onScreen() === 'result', reached: () => scenariosDone() > 0 && onScreen() !== 'result',
      text: L("<b>Scénario terminé !</b> 🎉<br>Selon tes réponses, tu gagnes (ou perds) {{des:electeurs}}, et tu reçois des <b>{{bulletins}} 🗳️</b>. Retourne à {{ton:campagne}}.") },
    { id: 'map', target: '[data-screen="timeline"] .nb-tab[data-action="go-map"]', place: 'above',
      when: () => onScreen() === 'timeline' && scenariosDone() > 0, reached: () => onScreen() === 'map',
      text: L("<b>La carte de France</b> 🇫🇷<br>C'est là que tu dépenses {{tes:bulletins}}. Touche « Carte » !") },
    { id: 'vote', target: '#map-viewport', final: true, noHand: true, place: 'top', okLabel: L("Suivant ▶"),
      when: () => onScreen() === 'map',
      text: L("<b>Touche un département</b> pour y voter 🗳️ : il prend la couleur {{du:candidat}} en tête. La carte est partagée par tous les joueurs !") },
    { id: 'map-reset', target: '#map-reset', info: true, noHand: true, okLabel: L("Suivant ▶"),
      when: () => onScreen() === 'map',
      text: L("<b>Chaque lundi, la carte repart à zéro</b> ⏳<br>{{Le:candidat}} qui gagne le plus de départements remporte la semaine. Indique ton département 🏠 : on te préviendra si {{ton:candidat}} s'y fait détrôner.") },
    { id: 'go-debate', target: '[data-screen="map"] .nb-tab[data-action="go-debate"]', place: 'above',
      when: () => onScreen() === 'map', reached: () => onScreen() === 'debate',
      text: L("<b>Le ring</b> 🥊<br>Touche « {{Debat}} » pour affronter {{les:candidats}}.") },
    { id: 'debate', target: '[data-screen="debate"] .dbt-ring', final: true, noHand: true, okLabel: L("Suivant ▶"),
      when: () => onScreen() === 'debate',
      text: L("<b>{{Debats}} contre l'IA</b> 🥊<br>Choisis ton adversaire ← → et affronte-le en direct : l'IA joue le vrai {{candidat}}.") },
    { id: 'go-board', target: '[data-screen="debate"] .nb-tab[data-action="go-board"]', place: 'above',
      when: () => onScreen() === 'debate', reached: () => onScreen() === 'board',
      text: L("<b>La Place</b> 🏛️<br>Touche « La Place » : c'est là que les joueurs proposent leurs idées.") },
    { id: 'board', target: '[data-screen="board"] .board-scroll', final: true, noHand: true, place: 'top', okLabel: L("Suivant ▶"),
      when: () => onScreen() === 'board',
      text: L("<b>Si j'étais {{president}}…</b> 💡<br>Les joueurs publient leurs propositions et tout le monde vote 👍👎. Crée {{ton:candidat}} perso pour publier les tiennes !") },
    { id: 'go-multi', target: '[data-screen="board"] .nb-tab[data-action="go-multiplayer"]', place: 'above',
      when: () => onScreen() === 'board', reached: () => onScreen() === 'multiplayer',
      text: L("<b>Multi</b> 👥<br>Touche « Multi » pour jouer avec les autres joueurs.") },
    { id: 'clans', target: '[data-screen="multiplayer"] [data-mpsw="partis"]', see: '#mp-view-partis', info: true, noHand: true,
      when: () => onScreen() === 'multiplayer' && !$('#mp-view-partis').hidden,
      text: L("<b>{{Les:clans}}</b> 🏛️<br>Rejoins {{le:clan}} d'autres joueurs, ou fonde le tien avec Premium : chat entre membres, trophées et classement {{des:clans}} 🏆.") },
    { id: 'mp-debats', target: '[data-screen="multiplayer"] [data-mpsw="debats"]',
      when: () => onScreen() === 'multiplayer', reached: () => onScreen() === 'multiplayer' && !$('#mp-view-debats').hidden,
      text: L("<b>{{Debats}} en ligne</b> ⚔️<br>Touche « {{Debats}} » pour affronter d'autres joueurs en direct.") },
    { id: 'end', final: true, okLabel: L("C'est parti 🚀"),   // bulle centrée, sans zone : seul « C'est parti » répond
      when: () => onScreen() === 'multiplayer' && !$('#mp-view-debats').hidden,
      text: L("Lance {{un:debat}}, invite un ami ou entraîne-toi contre un bot 🤖.<br><b>Tu sais tout : à toi {{le:elysee}} !</b> 🏛️") },
  ];
  const onboardProgressKey = () => onboardKey() + '_STEPS';

  function maybeStartOnboarding() {
    if (!currentUser) return false;
    // Source de vérité = le serveur (survit aux changements d'URL de preview,
    // aux redéploiements et aux réinstallations). localStorage = cache local.
    if (currentUser.onboarded) return false;
    if (localStorage.getItem(onboardKey())) return false;
    if (shouldFunnelToStore()) return false;   // web sur téléphone : on renvoie vers l'app, pas de tuto ici
    startOnboarding();
    return true;
  }
  function startOnboarding() {
    if (window.GameCoach?.isActive()) return;
    window.GameCoach?.start({
      steps: ONBOARD_STEPS,
      load: () => { try { return JSON.parse(localStorage.getItem(onboardProgressKey()) || '{}'); } catch (_) { return {}; } },
      save: (d) => { try { localStorage.setItem(onboardProgressKey(), JSON.stringify(d)); } catch (_) {} },
      onFinish: finishOnboarding,
    });
  }
  function finishOnboarding(skipped) {
    window.GameCoach?.stop();
    window.GameTrack?.event('sng_tutorial_complete', { skipped: skipped !== false });
    if (skipped === false && currentUser && GameState.get().candidate) showScreen('timeline');   // tuto terminé : retour à la campagne
    localStorage.setItem(onboardKey(), '1');
    try { localStorage.removeItem(onboardProgressKey()); } catch (_) {}
    if (currentUser) currentUser.onboarded = true;
    Auth.markOnboarded?.();          // persiste côté serveur (par compte)
    setTimeout(() => window.GameStreak?.check?.(), 900);   // animation de série mise en attente pendant le tuto
  }

  // Retire l'écran de chargement (au moins 1,2 s affiché, le temps de voir le titre)
  function hideSplash() {
    const splash = $('#splash-screen');
    if (!splash || splash.classList.contains('splash-out')) return;
    const wait = Math.max(0, 1200 - performance.now());
    setTimeout(() => {
      splash.classList.add('splash-out');
      setTimeout(() => splash.remove(), 500);
    }, wait);
  }

  async function boot() {
    bind();
    warmImages();   // portraits : préchargés dès le lancement (pendant l'écran de démarrage)
    bindAudioSfx();
    bindAudioSettings();
    bindHapticsSetting();
    setAuthMode('signup');

    document.body.classList.toggle('platform-native-ios', isNativeIos());
    document.body.classList.toggle('platform-native-android', isNativeAndroid());
    // "platform-web" = vrai web uniquement (ni iOS ni Android natif) → cache l'encart App Store sur Android.
    document.body.classList.toggle('platform-web', !isNativeIos() && !isNativeAndroid());
    document.body.classList.toggle('web-android', isWebAndroid());   // badge Google Play au lieu de l'App Store
    document.body.classList.toggle('web-ios', isWebIOS());           // iPhone : badge App Store seul
    checkForceUpdate();   // ancienne app native + mise à jour exigée → pop-up bloquante

    // Écran de chargement animé : il prend le relais du splash natif (même fond, même logo),
    // qu'on cache tout de suite, et reste jusqu'à ce que le jeu soit prêt (hideSplash).
    try { window.Capacitor?.Plugins?.SplashScreen?.hide({ fadeOutDuration: 0 }); } catch (_) {}
    setTimeout(hideSplash, 8000);   // sécurité : jamais bloqué sur le chargement

    const appleBtn = $('#btn-apple');
    const authDivider = $('.auth-divider');
    const googleBtn = $('#btn-google');
    // Google : app Android uniquement, et seulement si le plugin natif est présent
    // (anciennes versions de l'app chargeant le site en ligne → bouton masqué).
    const hasGoogle = isNativeAndroid() && !!window.Capacitor?.Plugins?.SocialLogin;
    if (appleBtn) appleBtn.hidden = !isNativeIos();
    if (googleBtn) googleBtn.hidden = !hasGoogle;
    if (authDivider) authDivider.hidden = !(isNativeIos() || hasGoogle);
    if (isNativeIos()) initIapStore();

    // Consentement RGPD (UMP) PUIS App Tracking Transparency (iOS) puis init AdMob :
    // initAdMob enchaîne les trois dans l'ordre recommandé par Google. Les prompts
    // n'apparaissent QUE si l'app est au premier plan → on diffère un peu.
    setTimeout(() => {
      Promise.resolve(window.GameAds?.initAdMob?.()).catch(() => {});
    }, 1000);

    // Toujours afficher le menu en premier
    showScreen('menu');

    // Vérification de session en arrière-plan
    try {
      const user = await Auth.me();
      if (user) {
        currentUser = user;
        window.GameTrack?.setUser(user.id);   // Singular : relie les événements au compte
        syncUnfilteredFromUser(user);
        GameState.setTier(tierFromUser(user));
        setBallots(user.ballots || 0);
        if (user.weeklyReward) {   // podium de la semaine écoulée → notif
          const w = user.weeklyReward;
          const medal = w.rank === 1 ? '🥇' : w.rank === 2 ? '🥈' : '🥉';
          toast(L("{0} {1}ᵉ du classement de la semaine ! +{2} {{bulletins}} 🗳️", [medal, w.rank, w.ballots]), 5000);
        }
        if (user.refReward) {   // un filleul a joué → bulletins de parrainage crédités
          toast(L("🎉 Parrainage : +{0} {{bulletins}} 🗳️ ! Un ami a rejoint {{le:campagne}}.", [user.refReward]), 5000);
        }
        if (user.comeback) {    // cadeau de retour (promis par les relances J+3 / J+7)
          const cb = user.comeback;
          setTimeout(() => { toast(L("🎁 Content de te revoir ! Cadeau de retour : +{0} {{bulletins}} 🗳️", [cb.ballots]), 5500); celebrateBallots(user.ballots || 0); }, 1500);
        }
        try { window.GameStreak?.boot?.(user.streak); } catch (_) {}
        setTimeout(() => { loadIdeasCount().catch(() => {}); }, 2500);   // compteur d'idées prêt avant d'ouvrir la fenêtre
        // Appli iOS / Android : vraie autorisation des notifications dès le lancement (bannières, sons,
        // pastilles, livraison immédiate), puis jeton push. Petit délai : l'écran du jeu d'abord.
        try {
          setTimeout(() => {
            Promise.resolve(window.GameNotifications?.ensureFull?.()).catch(() => null)
              .then(() => window.GamePush?.register?.()).then(() => window.GamePush?.flushPending?.());
          }, 1500);
        } catch (_) {}
        const save = await Auth.loadSave();
        GameState.hydrate(save);
        saveHydrated = true; applyEnergyGift();   // bonus énergie d'un pack acheté (gardé en attente)
        await handleStripeReturn();
        try {
          const refreshed = await Auth.me();
          if (refreshed) { currentUser = refreshed; GameState.setTier(tierFromUser(refreshed)); updateDayStreak(); updateNotifGiftVisibility(); updateLiveButton(); }
        } catch (e) {}
      }
    } catch (e) { /* non connecté, menu déjà affiché */ }

    authResolved = true;   // session vérifiée → on peut afficher le bon CTA
    refreshMenu();          // bascule « Chargement… » → « Continuer » ou « Commencer »
    hideSplash();           // le jeu est prêt
    // iOS : pré-charge la boutique IAP pour connaître la dispo de Premium+
    // (affichage des candidats exclusifs) avant l'écran de choix.
    if (isNativeIos()) initIapStore();

    // Précharge le tri des candidats par popularité dès le démarrage → l'ordre
    // est prêt avant même d'ouvrir l'écran de choix (plus de « saut » à l'ouverture).
    if (currentUser) loadCandidatePopularity();

    // Décroissance d'inactivité (candidats perso) appliquée au chargement.
    if (currentUser) applyDecayAndNotify();

    // UNE SEULE annonce à la fois. Priorité : tutoriel > promo. (La roue du jour a été
    // remplacée par la série de jours : plus de pop-up de roue au lancement.)
    if (!maybeStartOnboarding()) {
      const shown = false;
      // Annonces GLOBALES et messages PERSO ne s'affichent PLUS en pop-up au
      // lancement : ils vivent dans la boîte de réception (icône ✉️). La SEULE
      // pop-up d'annonce au démarrage = la promo des offres Premium.
      if (!shown) maybeShowPromoOffer();
    }

    // (Re)programme les rappels d'énergie + relances de retour au démarrage.
    if (currentUser) {
      window.GameNotifications?.scheduleEnergyAlerts(GameState.get(), GameState.hasBasique());
      window.GameNotifications?.scheduleReengagement?.(GameState.get(), currentUser);
    }

    refreshMenu();
  }

  /* ---------- RÉCOMPENSE QUOTIDIENNE (rétention) ---------- */
  /* ---------- ROUE DU JOUR ---------- */
  const WHEEL_COLORS = ['#4a86ff', '#7b3ff2', '#ff8c42', '#22c55e', '#ff5c8a', '#f6c445', '#16a3a3'];
  /* Récompense du jour au RETOUR dans l'app : sur téléphone, l'app reste en mémoire et
     ne se relance pas le lendemain → on revérifie à chaque retour au premier plan.
     Au plus une pop-up auto par jour, jamais pendant un scénario ou une autre pop-up. */
  const DAILY_POPUP_KEY = 'GAME_DAILY_POPUP_DAY';
  const parisDay = () => { try { return new Date().toLocaleDateString('en-CA', { timeZone: I18N.timezone }); } catch (_) { return new Date().toISOString().slice(0, 10); } };
  function markDailyPopupShown() { try { localStorage.setItem(DAILY_POPUP_KEY, parisDay()); } catch (_) {} }
  let dailyResumeAt = 0;
  async function checkDailyOnResume() {
    if (document.hidden || !currentUser || !authResolved) return;
    if (Date.now() - dailyResumeAt < 30000) return;   // anti-rafale
    dailyResumeAt = Date.now();
    let u = null;
    try { u = await Auth.me(); } catch (_) { return; }
    if (!u) return;
    currentUser = u;
    updateDayStreak();   // pastille flamme à jour (nouveau jour → grise tant qu'on n'a pas joué)
  }
  // Jeton conservé mais session pas encore vérifiée (réseau absent au lancement) → au retour
  // dans l'app, on relance le démarrage pour reconnecter le joueur automatiquement.
  let sessionRetryAt = 0;
  function retrySessionIfNeeded() {
    if (document.hidden || currentUser || !authResolved || !Auth.getToken()) return;
    if (Date.now() - sessionRetryAt < 60000) return;
    sessionRetryAt = Date.now();
    Auth.me().then(u => { if (u) location.reload(); }).catch(() => {});
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { setTimeout(checkDailyOnResume, 600); setTimeout(retrySessionIfNeeded, 400); } });
  window.addEventListener('pageshow', () => setTimeout(checkDailyOnResume, 600));
  try { window.Capacitor?.Plugins?.App?.addListener?.('resume', () => setTimeout(checkDailyOnResume, 600)); } catch (_) {}

  let dailyWheelSlots = [10, 10, 10, 20, 20, 50, 100];
  let dailyWheelSpinning = false;
  function renderDailyWheel(slots) {
    const wheel = $('#daily-wheel'); if (!wheel) return;
    dailyWheelSlots = (Array.isArray(slots) && slots.length) ? slots : dailyWheelSlots;
    const n = dailyWheelSlots.length;
    const seg = 360 / n;
    // Segments colorés via conic-gradient (segment 0 centré en haut : from -seg/2).
    const stops = dailyWheelSlots.map((_, i) => {
      const c = WHEEL_COLORS[i % WHEEL_COLORS.length];
      return `${c} ${(i * seg).toFixed(2)}deg ${((i + 1) * seg).toFixed(2)}deg`;
    }).join(', ');
    wheel.style.background = `conic-gradient(from ${(-seg / 2).toFixed(2)}deg, ${stops})`;
    // Libellés (montant) au centre de chaque segment, maintenus lisibles.
    // Libellés RADIAUX (pointent vers l'extérieur) : le lot gagnant finit droit,
    // en haut, sous le curseur, à la fin du tour.
    wheel.innerHTML = dailyWheelSlots.map((v, i) =>
      `<div class="wheel-lbl" style="transform: rotate(${(i * seg).toFixed(2)}deg);"><span>${v}</span></div>`).join('');
    wheel.style.transition = 'none';
    wheel.style.transform = 'rotate(0deg)';
  }
  // Flèche : déplie/replie les icônes secondaires.
  function toggleFabs(){
    const extra = $('#fab-extra'), tog = $('#fab-toggle');
    if (!extra || !tog) return;
    const open = extra.hidden;   // on va l'ouvrir si elle est cachée
    extra.hidden = !open;
    tog.classList.toggle('open', open);
    tog.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  // Pastille flamme (série de jours) : met à jour le chiffre.
  function updateDayStreak(){
    if (window.GameStreak && currentUser && currentUser.streak) GameStreak.paint(currentUser.streak);
    else { const el = $('#day-streak-num'); if (el) el.textContent = 0; }
    const fab = $('#day-streak-fab');
    if (fab) fab.classList.remove('ready');   // (ancienne pulsation « roue dispo » : la roue n'existe plus)
  }
  // Ouvre la roue depuis la pastille flamme (même si déjà tournée aujourd'hui).
  function openDaily(){
    if (!currentUser) { setAuthMode('login'); showScreen('auth'); return; }
    showDailyModal(currentUser.daily || { slots: dailyWheelSlots, available: true, streak: 0 });
  }
  function showDailyModal(daily){
    const m = $('#modal-daily'); if (!m || !daily) return;
    renderDailyWheel(daily.slots);
    dailyWheelSpinning = false;
    const available = daily.available !== false;
    const st = $('#daily-streak-txt');
    if (st) {
      const sn = (currentUser && currentUser.streak && currentUser.streak.n) || 0;   // série de jours JOUÉS
      const streakLine = sn > 0 ? L(" · 🔥 série de {0} jour{1}", [sn, sn > 1 ? 's' : '']) : '';
      st.innerHTML = available
        ? L("Tourne la roue chaque jour et gagne {{des:bulletins}} 🗳️{0}", [streakLine])
        : L("✅ Roue déjà tournée aujourd'hui. Reviens demain !{0}", [streakLine]);
    }
    const btn = $('#daily-claim-btn');
    if (btn){
      const l = btn.querySelector('.btn-label');
      if (available) {
        btn.hidden = false; btn.disabled = false; btn.dataset.action = 'daily-claim';
        if (l) l.textContent = L("🎡 Tourner la roue");
      } else {
        // Roue déjà tournée : bouton « être notifié » SEULEMENT si les notifs ne sont
        // pas déjà activées ; sinon aucun bouton.
        btn.hidden = true;
        Promise.resolve(window.GameNotifications?.checkPermission?.()).then(granted => {
          if (granted) { btn.hidden = true; return; }
          btn.hidden = false; btn.disabled = false; btn.dataset.action = 'daily-notify';
          if (l) l.textContent = L("🔔 Être notifié quand la roue est prête");
        }).catch(() => {});
      }
    }
    m.hidden = false;
  }
  async function claimDaily(){
    if (dailyWheelSpinning) return;
    const btn = $('#daily-claim-btn');
    const wheel = $('#daily-wheel');
    dailyWheelSpinning = true;
    if (btn){ btn.disabled = true; const l=btn.querySelector('.btn-label'); if (l) l.textContent = L("La roue tourne…"); }
    let r;
    try { r = await Auth.dailyClaim(); }
    catch(e){ dailyWheelSpinning = false; if (btn){ btn.disabled=false; const l=btn.querySelector('.btn-label'); if(l) l.textContent=L("🎡 Tourner la roue"); } toast(L("Réessaie dans un instant."), 2500); return; }
    if (!r || !r.claimed) {   // déjà tournée aujourd'hui
      dailyWheelSpinning = false;
      const m=$('#modal-daily'); if (m) m.hidden = true;
      toast(L("Roue déjà tournée aujourd'hui. Reviens demain 🎡"), 2500);
      return;
    }
    if (r.slots) renderDailyWheel(r.slots);
    const n = dailyWheelSlots.length, seg = 360 / n;
    const idx = Math.max(0, Math.min(n - 1, Number(r.index) || 0));
    // Amène le segment gagnant sous le curseur (haut) + plusieurs tours.
    const target = 360 * 6 - idx * seg;
    if (wheel) {
      wheel.style.transition = 'transform 4s cubic-bezier(.15,.85,.2,1)';
      requestAnimationFrame(() => requestAnimationFrame(() => { wheel.style.transform = `rotate(${target}deg)`; }));
    }
    window.GameHaptics?.light?.();
    wheelTicks(4000);   // tic-tic-tic qui ralentit pendant la rotation
    setTimeout(() => {
      window.GameHaptics?.success?.();
      posterSound('go'); setTimeout(() => posterSound('check'), 120);   // jingle de victoire
      if (currentUser && currentUser.daily) currentUser.daily.available = false;   // roue consommée
      if (typeof r.streak === 'number' && currentUser && currentUser.daily) currentUser.daily.streak = r.streak;
      updateDayStreak();
      if (typeof r.ballots === 'number') { setBallots(r.ballots); celebrateBallots(r.ballots); }
      wheelReveal();                                   // 👏 + explosion de 🗳️
      const st = $('#daily-streak-txt'); if (st) st.innerHTML = L("🎉 Tu gagnes <strong>+{0} {{bulletins}}</strong> 🗳️ !", [r.reward]);
      const l = btn && btn.querySelector('.btn-label'); if (l) l.textContent = `✅ +${r.reward} 🗳️`;
      toast(`🎡 +${r.reward} {{bulletins}} !`, 3000);
      dailyWheelSpinning = false;
      setTimeout(()=>{ const m=$('#modal-daily'); if (m) m.hidden = true; }, 2200);
    }, 4100);
  }
  // Tics de la roue qui RALENTISSENT (dense au début, espacé à la fin).
  function wheelTicks(durationMs){
    try { posterAudioCtx(); } catch (_) {}   // débloque l'audio (déclenché par le tap)
    const N = 26;
    for (let i = 1; i <= N; i++) {
      const t = Math.pow(i / N, 2.4) * durationMs;   // écarts croissants → rythme décroissant
      setTimeout(() => { try { posterSound('tick'); } catch (_) {} }, Math.round(t));
    }
  }
  // Explosion 👏 / 🗳️ autour de la roue au moment du reveal.
  function wheelReveal(){
    const host = $('#modal-daily') && $('#modal-daily').querySelector('.wheel-wrap');
    if (!host) return;
    const hr = host.getBoundingClientRect();
    const cx = hr.width / 2, cy = hr.height / 2;
    const emojis = ['👏', '🗳️', '👏', '🗳️', '🎉'];
    for (let k = 0; k < 22; k++) {
      const s = document.createElement('div');
      s.className = 'wheel-burst';
      s.textContent = emojis[k % emojis.length];
      s.style.left = cx + 'px'; s.style.top = cy + 'px';
      host.appendChild(s);
      const ang = Math.random() * Math.PI * 2, dist = 90 + Math.random() * 150;
      const tx = Math.cos(ang) * dist, ty = Math.sin(ang) * dist - 30;
      s.animate(
        [{ transform: 'translate(-50%,-50%) scale(.4)', opacity: 0, offset: 0 },
         { transform: `translate(calc(-50% + ${tx * .5}px), calc(-50% + ${ty * .5}px)) scale(1.2)`, opacity: 1, offset: .3 },
         { transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(1)`, opacity: 0, offset: 1 }],
        { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.2,1)', delay: k * 25 }
      ).onfinish = () => s.remove();
    }
  }
  /* ---------- OBJECTIFS DU JOUR (page dédiée) ---------- */
  let questsReturnScreen = null;
  async function openQuests(){
    const cur = $('.screen.active')?.dataset.screen;
    if (cur && cur !== 'quests') questsReturnScreen = cur;
    const dm = $('#modal-daily'); if (dm) dm.hidden = true;
    showScreen('quests');
    const box = $('#quests-list'); if (box) box.innerHTML = L("<p class=\"mp-empty\">Chargement…</p>");
    try {
      const u = await Auth.me();
      if (u){ currentUser = u; if (typeof u.ballots === 'number') setBallots(u.ballots); renderQuests(u.quests || []); setQuestPulse(questHasClaimable(u)); }
    } catch(e){ if (box) box.innerHTML = L("<p class=\"mp-empty\">Erreur de chargement.</p>"); }
  }
  function renderQuests(quests){
    const box = $('#quests-list'); if (!box) return;
    if (!quests || !quests.length){ box.innerHTML = L("<p class=\"mp-empty\">Aucun objectif aujourd'hui.</p>"); return; }
    box.innerHTML = quests.map(q => {
      const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
      const state = q.claimed ? 'claimed' : (q.done ? 'done' : '');
      const btn = q.claimed
        ? '<span class="quest-claimed">✅</span>'
        : q.done
          ? L("<button class=\"btn btn-primary quest-claim-btn\" data-action=\"quest-claim\" data-id=\"{0}\"><span class=\"btn-label btn-label-center\">Récupérer</span></button>", [q.id])
          : `<span class="quest-reward">+${q.reward} 🗳️</span>`;
      return `<div class="quest-card ${state}">
        <div class="quest-head"><span class="quest-label">${q.label}</span><span class="quest-frac">${Math.min(q.progress, q.target)}/${q.target}</span></div>
        <div class="quest-row">
          <div class="quest-bar"><div class="quest-fill" style="width:${pct}%"></div></div>
          ${btn}
        </div>
      </div>`;
    }).join('');
  }
  async function claimQuest(id, btn){
    if (btn) btn.disabled = true;
    try {
      const r = await Auth.questsClaim(id);
      if (r && typeof r.ballots === 'number') celebrateBallots(r.ballots);
      if (r && r.claimed) toast(L("🎯 Objectif accompli ! +{0} 🗳️", [r.reward]), 3000);
      if (r && r.quests) { renderQuests(r.quests); if (currentUser) currentUser.quests = r.quests; setQuestPulse(questHasClaimable({ quests: r.quests })); }
    } catch(e){ if (btn) btn.disabled = false; toast(L("Réessaie dans un instant."), 2000); }
  }
  function questsBack(){
    const back = questsReturnScreen || 'menu';
    if (back === 'multiplayer' && window.MP?.open) { window.MP.open(); return; }
    if (back === 'debate' && window.MP?.openDebate) { window.MP.openDebate(); return; }
    showScreen(back);
    // (plus de bannière sur la carte)
  }

  boot();
})();
