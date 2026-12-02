/* Resolve light/dark before first paint to avoid a flash. Without a stored choice, start light. */
(function () {
  var pref = '';
  try { pref = localStorage.getItem('theme_preference') || ''; } catch (e) { /* storage blocked */ }
  var dark = pref === 'dark' || (pref === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
})();
