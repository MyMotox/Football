/* ===========================================================
   CODE DU JEU (facultatif) : fichiers propres au thème, chargés après le moteur.
   theme/theme.js → code: { scripts: ['theme/xxx.js'], styles: ['theme/xxx.css'] }
   Seuls des fichiers de theme/ (hors theme/server/, réservé au serveur). Voir THEME.md « Code du jeu ».
   =========================================================== */
(function () {
  'use strict';
  var C = (window.THEME && window.THEME.code) || {};
  var ok = function (p) { return typeof p === 'string' && /^theme\/[\w\-./]+\.(js|css)$/.test(p) && p.indexOf('..') === -1 && p.indexOf('theme/server/') !== 0; };
  // document.write pendant le chargement de la page : les fichiers s'exécutent dans l'ordre,
  // avant DOMContentLoaded (le moteur peut compter dessus dès l'ouverture d'un écran).
  (C.styles || []).filter(ok).forEach(function (h) { document.write('<link rel="stylesheet" href="' + h + '">'); });
  (C.scripts || []).filter(ok).forEach(function (s) { document.write('<script src="' + s + '"><\/script>'); });
})();
