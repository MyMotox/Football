/* Pages légales : un jeu dont la langue n'est pas le français (theme.js → locale) affiche
   les versions anglaises. Les liens /cgu, /confidentialite, /mentions-legales restent valables. */
(function () {
  var loc = (window.THEME && window.THEME.locale) || 'fr';
  if (loc === 'fr') return;
  var MAP = { 'cgu': 'terms', 'confidentialite': 'privacy', 'mentions-legales': 'legal' };
  var m = location.pathname.match(/\/(cgu|confidentialite|mentions-legales)(\.html)?$/);
  if (m) location.replace('/' + MAP[m[1]] + '.html' + location.search + location.hash);
})();
