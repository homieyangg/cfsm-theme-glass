/* Bootstrap: config, Turnstile gate, theme, hash router, visibility handling. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var current = null;
  var mainBox = null;
  var themeBtn = null;
  var MODES = ['auto', 'light', 'dark'];
  var MODE_LABEL = { auto: '跟隨系統', light: '淺色', dark: '深色' };
  var mq = w.matchMedia ? w.matchMedia('(prefers-color-scheme: dark)') : null;

  /* ---------- theme ---------- */
  function mode() {
    var p = GT.ls.get(GT.STORE.theme);
    if (MODES.indexOf(p) !== -1) return p;
    var c = String((GT.state.config || {}).preferred_theme || '').toLowerCase();
    return MODES.indexOf(c) !== -1 ? c : 'light';
  }
  function applyMode() {
    var m = mode();
    var dark = m === 'dark' || (m === 'auto' && mq && mq.matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    if (themeBtn) themeBtn.textContent = '外觀：' + MODE_LABEL[m];
  }
  function cycleMode() {
    var next = MODES[(MODES.indexOf(mode()) + 1) % MODES.length];
    GT.ls.set(GT.STORE.theme, next);
    applyMode();
  }

  // theme_options is read-only here; unknown or invalid values fall back to defaults.
  function applyThemeOptions(o) {
    o = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    var blur = Number(o.blur);
    if (isFinite(blur) && blur >= 0 && blur <= 40) document.documentElement.style.setProperty('--blur', blur + 'px');
    var min = Number(o.cardMinWidth);
    if (isFinite(min) && min >= 260 && min <= 560) document.documentElement.style.setProperty('--card-min', min + 'px');
  }

  /* ---------- shell ---------- */
  function buildShell(cfg) {
    var app = document.getElementById('app');
    app.textContent = '';
    themeBtn = el('button', { class: 'link', type: 'button' });
    themeBtn.addEventListener('click', cycleMode);
    var title = cfg.site_title || document.title || 'CF Server Monitor';
    var footerLink = el('a', { href: 'https://github.com/huilang-me/CF-Server-Monitor/', target: '_blank', rel: 'noopener noreferrer', text: 'Powered by CF Server Monitor' });
    if (cfg.version) footerLink.setAttribute('title', 'v' + cfg.version);
    mainBox = el('main', { class: 'main' });
    app.appendChild(el('header', { class: 'top' }, [
      el('a', { class: 'brand', href: '#/', text: title }),
      el('nav', { class: 'nav' }, [themeBtn, el('a', { href: GT.ADMIN_URL, text: '管理' })])
    ]));
    app.appendChild(mainBox);
    app.appendChild(el('footer', { class: 'foot' }, [footerLink]));
    applyMode();
  }

  /* ---------- router ---------- */
  function route() {
    if (!mainBox) return;
    if (current) { current.destroy(); current = null; }
    var m = /^#\/server\/([^/?]+)/.exec(w.location.hash || '');
    var box = el('div', { class: 'page' });
    mainBox.textContent = '';
    mainBox.appendChild(box);
    w.scrollTo(0, 0);
    current = m ? GT.pages.detail(box, decodeURIComponent(m[1])) : GT.pages.home(box);
  }

  /* ---------- failures ---------- */
  function fatal(err) {
    var app = document.getElementById('app');
    app.textContent = '';
    var btn = el('button', { class: 'link', type: 'button', text: '重新整理' });
    btn.addEventListener('click', function () { w.location.reload(); });
    app.appendChild(el('div', { class: 'gate card' }, [
      el('p', { text: (err && err.message) || '載入失敗' }), btn
    ]));
  }

  function gate(cfg) {
    var app = document.getElementById('app');
    app.textContent = '';
    var box = el('div', { id: 'ts-box' });
    app.appendChild(el('div', { class: 'gate card' }, [el('p', { text: '請完成人機驗證以檢視監控資料。' }), box]));
    return GT.verifyTurnstile(box, cfg.turnstile_site_key);
  }

  /* ---------- boot ---------- */
  function boot() {
    GT.loadConfig().then(function (cfg) {
      var tsOn = cfg.turnstile_enabled === true || cfg.turnstile_enabled === 'true';
      if (tsOn && cfg.turnstile_site_key && cfg.verified !== true) return gate(cfg);
      return cfg;
    }).then(function (cfg) {
      if (cfg.is_public === false && cfg.authorization !== true) {
        w.location.replace(GT.ADMIN_URL);
        return;
      }
      applyThemeOptions(cfg.theme_options);
      buildShell(cfg);
      w.addEventListener('hashchange', route);
      route();
    }).catch(fatal);
  }

  if (mq && mq.addEventListener) mq.addEventListener('change', applyMode);

  // Close sockets while hidden; resume refreshes over REST once, then reconnects.
  document.addEventListener('visibilitychange', function () {
    if (!current) return;
    if (document.hidden) current.pause();
    else current.resume();
  });

  boot();
})(window);
