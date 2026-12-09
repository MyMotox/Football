/* ===========================================================
   DATA — adaptateur : construit window.GAME_DATA à partir du thème
   (theme/content.js → window.THEME_CONTENT). Aucun contenu ici :
   tout se modifie dans theme/content.js.
   =========================================================== */
window.GAME_DATA = (() => {
  const C = window.THEME_CONTENT || {};
  const characters = Array.isArray(C.characters) ? C.characters : [];

  // Personnages jouables : la fixette est attachée telle quelle (prompts IA).
  const candidates = characters.map(c => Object.assign({}, c));

  // Scénarios : format technique (interview, debate…) gardé avec l'étiquette affichée (type).
  const scenarios = (Array.isArray(C.scenarios) ? C.scenarios : []).map(s => Object.assign({}, s, { npc: Object.assign({}, s.npc || {}) }));

  // Adversaires nommés (cases « duel ») : dérivés des personnages jouables.
  const opponents = {};
  characters.forEach(c => { opponents[c.id] = { name: c.name, role: c.style || '', face: c.face || '🙂' }; });

  const cast = Object.assign({}, C.cast || {});
  const timelines = C.timelines || {};
  const timeline = Array.isArray(timelines.complete) ? timelines.complete : [];
  const timelineEclair = Array.isArray(timelines.eclair) && timelines.eclair.length ? timelines.eclair : null;

  return { candidates, scenarios, timeline, timelineEclair, opponents, cast };
})();
