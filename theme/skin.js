/* ===========================================================
   THÈME — HABILLAGE (facultatif, navigateur uniquement)
   Remplace des décors dessinés par le moteur. Tout est optionnel : une clé absente
   garde le décor par défaut. Styles associés : theme/skin.css (chargé après css/styles.css).
   Voir THEME.md § « Habillage ».

   window.GAME_SKIN = {
     hq: { garage(c, o, kit) {…}, permanence…, qg…, soiree…, elysee…, vide… },   // décors de l'accueil (js/hq.js)
           body(female, col, raised, kit) {…},   // le personnage : renvoie '<svg class="hq-body" viewBox="0 -10 24 40">…</svg>'
     timeline: { colors: { roofRed: '#…', … } },                          // couleurs du décor de la frise (js/tlscenery.js)
     minigames: {
       poster: { sceneHTML, paperHTML(cand, slogan, isOwn, kit), bg: [] },
       urne:   { wallHTML, tableHTML, envHTML, urnHTML, asseSVG, otherSVG },
       oeufs:  { proj: [{ k, html, name, sound }], decorSVG(kit), crowdSVG },
       manif:  { boardColors: [], inks: [] },
     },
   };
   =========================================================== */
window.GAME_SKIN = window.GAME_SKIN || {};
