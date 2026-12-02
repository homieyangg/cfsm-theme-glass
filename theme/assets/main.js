/* Bootstrap: config, Turnstile gate, appearance, shell (sidebar + pane), hash router, visibility handling. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var TICK_MS = 15000;
  var MODES = [['auto', '系統'], ['light', '淺色'], ['dark', '深色']];
  var LIVE_LEVEL = { '重新連線中': 'warn', '已中斷': 'bad', '連線已逾時': 'bad', '即時連線不可用': 'bad' };
  var OVERVIEW_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="2" y="2" width="5" height="5" rx="1.2"/>' +
    '<rect x="9" y="2" width="5" height="5" rx="1.2"/><rect x="2" y="9" width="5" height="5" rx="1.2"/><rect x="9" y="9" width="5" height="5" rx="1.2"/></svg>';

  var mq = w.matchMedia ? w.matchMedia('(prefers-color-scheme: dark)') : null;
  var view = null;
  var headBox = null;
  var bodyBox = null;
  var navBox = null;
  var liveEl = null;
  var banner = null;
  var navItems = {};
  var modeButtons = [];

  function siteDefault() {
    var c = String((GT.state.config || {}).preferred_theme || '').toLowerCase();
    return c === 'auto' || c === 'dark' ? c : 'light';
  }
  function mode() {
    var p = GT.ls.get(GT.STORE.theme);
    return p === 'auto' || p === 'light' || p === 'dark' ? p : siteDefault();
  }
  function applyMode() {
    var m = mode();
    var dark = m === 'dark' || (m === 'auto' && mq && mq.matches);
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    modeButtons.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-m') === m ? 'true' : 'false'); });
  }
  function modeControl() {
    var box = el('div', { class: 'seg', role: 'group', 'aria-label': '外觀' });
    MODES.forEach(function (m) {
      var b = el('button', { type: 'button', 'data-m': m[0], text: m[1] });
      b.addEventListener('click', function () { GT.ls.set(GT.STORE.theme, m[0]); applyMode(); });
      modeButtons.push(b);
      box.appendChild(b);
    });
    return box;
  }

  // theme_options is read-only here; unknown or invalid values fall back to defaults.
  function applyThemeOptions(o) {
    o = o && typeof o === 'object' && !Array.isArray(o) ? o : {};
    var blur = Number(o.blur);
    if (isFinite(blur) && blur >= 0 && blur <= 60) document.documentElement.style.setProperty('--blur', blur + 'px');
  }

  // The admin's background image arrives as an injected rule on body (desktop) or body::after (mobile).
  // Surfaces stay solid without one and turn into frosted glass only when there is something behind them.
  function detectWallpaper() {
    var has = [null, '::after'].some(function (pseudo) {
      var v = w.getComputedStyle(document.body, pseudo).backgroundImage;
      return !!v && v !== 'none';
    });
    document.documentElement.classList.toggle('wall', has);
  }

  function buildShell(cfg) {
    var app = document.getElementById('app');
    var title = cfg.site_title || document.title || 'CF Server Monitor';
    var powered = el('a', { href: 'https://github.com/huilang-me/CF-Server-Monitor/', target: '_blank', rel: 'noopener noreferrer', text: 'Powered by CF Server Monitor' });
    if (cfg.version) powered.setAttribute('title', 'v' + cfg.version);
    navBox = el('nav', { class: 'side-nav', 'aria-label': '主機' });
    headBox = el('div', { class: 'ph-main' });
    bodyBox = el('div', { class: 'view' });
    liveEl = el('span', { class: 'live' });
    banner = el('div', { class: 'note banner', hidden: true });
    app.textContent = '';
    app.className = 'app';
    app.appendChild(el('aside', { class: 'side' }, [
      el('a', { class: 'brand', href: '#/', text: title }),
      navBox,
      el('div', { class: 'side-foot' }, [modeControl(), el('a', { class: 'side-link', href: GT.ADMIN_URL, text: '管理後台' })])
    ]));
    app.appendChild(el('div', { class: 'main' }, [
      el('header', { class: 'topbar' }, [el('a', { class: 'brand', href: '#/', text: title }), el('a', { class: 'side-link', href: GT.ADMIN_URL, text: '管理後台' })]),
      el('main', { class: 'pane' }, [banner, el('header', { class: 'ph' }, [headBox, liveEl]), bodyBox]),
      el('footer', { class: 'foot' }, [powered, modeControl()])
    ]));
    applyMode();
  }

  function setLive(text) {
    GT.setText(liveEl, text);
    liveEl.className = 'live ' + (LIVE_LEVEL[text] || '');
  }

  function showTimeout() {
    var btn = el('button', { class: 'btn', type: 'button', text: '繼續' });
    btn.addEventListener('click', function () { banner.hidden = true; GT.store.continueLive(); });
    banner.textContent = '';
    banner.appendChild(el('span', { text: '即時連線已達時限並中斷，是否繼續接收即時更新？' }));
    banner.appendChild(btn);
    banner.hidden = false;
  }

  function currentId() {
    var m = /^#\/server\/([^/?]+)/.exec(w.location.hash || '');
    return m ? decodeURIComponent(m[1]) : '';
  }

  function renderNav() {
    var servers = GT.state.servers || [];
    var groups = [];
    var byGroup = {};
    servers.forEach(function (s) {
      var g = String(s.server_group || '').trim();
      if (!byGroup[g]) { byGroup[g] = []; groups.push(g); }
      byGroup[g].push(s);
    });
    // Ungrouped hosts go last, and only get a heading when other groups exist.
    groups.sort(function (a, b) { return (a === '') - (b === ''); });
    var overview = el('a', { class: 'nav-item', href: '#/' });
    overview.innerHTML = OVERVIEW_ICON;
    overview.appendChild(el('span', { class: 'nav-n', text: '總覽' }));
    navBox.textContent = '';
    navBox.appendChild(overview);
    navItems = { '': { a: overview } };
    groups.forEach(function (g) {
      if (g || groups.length > 1) navBox.appendChild(el('div', { class: 'nav-g', text: g || '未分組' }));
      byGroup[g].forEach(function (s) {
        var flag = GT.flagUrl(s.region);
        var att = el('span', { class: 'nav-a' });
        var label = el('span', { class: 'nav-n' });
        var a = el('a', { class: 'nav-item', href: '#/server/' + encodeURIComponent(s.id) }, [
          flag ? el('img', { class: 'flag', src: flag, alt: '' }) : el('span', { class: 'flag none' }), label, att
        ]);
        navItems[s.id] = { a: a, att: att, label: label };
        navBox.appendChild(a);
      });
    });
    updateNav(Date.now());
  }

  function updateNav(now) {
    var active = currentId();
    Object.keys(navItems).forEach(function (id) {
      var item = navItems[id];
      var on = id === active;
      item.a.classList.toggle('on', on);
      if (on) item.a.setAttribute('aria-current', 'page'); else item.a.removeAttribute('aria-current');
      var s = id && GT.state.byId[id];
      if (!s) return;
      var a = GT.attention(s, now);
      GT.setText(item.label, s.name || '-');
      GT.setText(item.att, a ? a.text : '');
      item.att.className = 'nav-a ' + (a ? a.level : '');
    });
  }

  function route() {
    if (view) { view.destroy(); view = null; }
    headBox.textContent = '';
    bodyBox.textContent = '';
    w.scrollTo(0, 0);
    var id = currentId();
    view = id ? GT.views.detail(headBox, bodyBox, id) : GT.views.overview(headBox, bodyBox);
    updateNav(Date.now());
  }

  // Keeps relative times and the online/offline rule moving between live messages; purely local, no requests.
  function tick() {
    if (!document.hidden && view) {
      var now = Date.now();
      view.update(null, now);
      updateNav(now);
    }
    setTimeout(tick, TICK_MS);
  }

  function notice(message, child) {
    var app = document.getElementById('app');
    app.textContent = '';
    app.className = '';
    app.appendChild(el('div', { class: 'gate panel' }, [el('p', { text: message }), child]));
  }

  function fatal(err) {
    var btn = el('button', { class: 'btn', type: 'button', text: '重新整理' });
    btn.addEventListener('click', function () { w.location.reload(); });
    notice((err && err.message) || '載入失敗', btn);
  }

  function gate(cfg) {
    var box = el('div', { id: 'ts-box' });
    notice('請完成人機驗證以檢視監控資料。', box);
    return GT.verifyTurnstile(box, cfg.turnstile_site_key);
  }

  function start(cfg) {
    if (cfg.is_public === false && cfg.authorization !== true) {
      w.location.replace(GT.ADMIN_URL);
      return;
    }
    // Remembered so init.js can paint the site's default on the next visit without waiting for /api/config.
    GT.ls.set(GT.STORE.siteTheme, siteDefault());
    applyThemeOptions(cfg.theme_options);
    detectWallpaper();
    buildShell(cfg);
    bodyBox.appendChild(el('div', { class: 'loading', text: '載入中…' }));
    GT.store.on(function (type, a, b) {
      if (type === 'data') { if (view) view.update(a, b); updateNav(b); }
      else if (type === 'reload') { renderNav(); if (view) view.reload(); }
      else if (type === 'live') setLive(a);
      else if (type === 'timeout') showTimeout();
    });
    return GT.store.load().then(function () {
      renderNav();
      w.addEventListener('hashchange', route);
      route();
      GT.store.start();
      setTimeout(tick, TICK_MS);
      // Close sockets while hidden; coming back refreshes once over REST, then reconnects.
      document.addEventListener('visibilitychange', function () {
        if (document.hidden) GT.store.pause(); else GT.store.resume();
      });
    });
  }

  function boot() {
    GT.loadConfig().then(function (cfg) {
      var tsOn = cfg.turnstile_enabled === true || cfg.turnstile_enabled === 'true';
      if (tsOn && cfg.turnstile_site_key && cfg.verified !== true) return gate(cfg);
      return cfg;
    }).then(start).catch(fatal);
  }

  if (mq && mq.addEventListener) mq.addEventListener('change', applyMode);
  boot();
})(window);
