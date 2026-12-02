/* Resolve light/dark before first paint to avoid a flash: the visitor's own choice, else the site default seen last time, else dark. */
(function () {
  var pref = '';
  try { pref = localStorage.getItem('theme_preference') || localStorage.getItem('theme_site_default') || ''; } catch (e) { /* storage blocked */ }
  var light = pref === 'light' || (pref === 'auto' && window.matchMedia && !window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-theme', light ? 'light' : 'dark');
})();
