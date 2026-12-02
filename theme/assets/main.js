/* Bootstrap: config, Turnstile gate, appearance, shell (top bar + page), hash router, visibility handling. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var TICK_MS = 15000;
  var MODES = [['auto', '系統'], ['light', '淺色'], ['dark', '深色']];
  var LIVE_LEVEL = { '重新連線中': 'warn', '已中斷': 'bad', '連線已逾時': 'bad', '即時連線不可用': 'bad' };
  var mq = w.matchMedia ? w.matchMedia('(prefers-color-scheme: dark)') : null;
  var view = null;
  var headBox = null;
  var bodyBox = null;
  var liveEl = null;
  var banner = null;
  var modeButtons = [];

  // The theme is drawn dark first, so that is the fallback when the site states no preference.
  function siteDefault() {
    var c = String((GT.state.config || {}).preferred_theme || '').toLowerCase();
    return c === 'auto' || c === 'light' ? c : 'dark';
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
    GT.fx.sync();
  }
  function modeControl() {
    var box = el('div', { class: 'seg quiet', role: 'group', 'aria-label': '外觀' });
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
    if (isFinite(blur) && blur > 0 && blur <= 60) {
      document.documentElement.style.setProperty('--blur', blur + 'px');
      document.documentElement.classList.add('blur');
    }
    var map = String(o.map || '').toLowerCase();
    GT.mapKind = GT.mapKinds[map] ? map : 'a';
    return String(o.backdrop || '').toLowerCase();
  }

  // The admin's background image arrives as an injected rule on body (desktop) or body::after (mobile). With one
  // set the theme's own artwork stays out, and outside the dark backdrop the whole sheet turns translucent over it.
  function detectWallpaper() {
    var has = [null, '::after'].some(function (pseudo) {
      var v = w.getComputedStyle(document.body, pseudo).backgroundImage;
      return !!v && v !== 'none';
    });
    document.documentElement.classList.toggle('wall', has);
    return has;
  }

  function mark() {
    var svg = GT.svgEl('svg', { class: 'mark', viewBox: '0 0 16 16', 'aria-hidden': 'true' });
    svg.appendChild(GT.svgEl('circle', { cx: 8, cy: 8, r: 6.5 }));
    svg.appendChild(GT.svgEl('path', { d: 'M8 0v3M8 13v3M0 8h3M13 8h3' }));
    svg.appendChild(GT.svgEl('rect', { class: 'dot', x: 6.5, y: 6.5, width: 3, height: 3 }));
    return svg;
  }

  function buildShell(cfg) {
    var app = document.getElementById('app');
    var title = cfg.site_title || document.title || 'CF Server Monitor';
    var powered = el('a', { href: 'https://github.com/huilang-me/CF-Server-Monitor/', target: '_blank', rel: 'noopener noreferrer', text: 'Powered by CF Server Monitor' });
    if (cfg.version) powered.setAttribute('title', 'v' + cfg.version);
    headBox = el('header', { class: 'ph row', hidden: true });
    bodyBox = el('div', { class: 'view' });
    liveEl = el('span', { class: 'live', hidden: true }, [el('i'), el('span')]);
    banner = el('div', { class: 'note banner row', hidden: true });
    app.textContent = '';
    app.className = 'frame';
    app.appendChild(el('header', { class: 'top row' }, [
      el('a', { class: 'brand', href: '#/' }, [mark(), el('span', { text: title })]),
      el('div', { class: 'top-r' }, [liveEl, modeControl(), el('a', { class: 'link', href: GT.ADMIN_URL, text: '管理後台' })])
    ]));
    app.appendChild(el('main', { class: 'page' }, [banner, headBox, bodyBox]));
    app.appendChild(el('footer', { class: 'foot' }, [powered, modeControl()]));
    applyMode();
  }

  function setLive(text) {
    GT.setText(liveEl.lastChild, text);
    liveEl.hidden = !text;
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

  function route() {
    if (view) { view.destroy(); view = null; }
    headBox.textContent = '';
    bodyBox.textContent = '';
    w.scrollTo(0, 0);
    var id = currentId();
    headBox.hidden = !id;
    view = id ? GT.views.detail(headBox, bodyBox, id) : GT.views.overview(headBox, bodyBox);
  }

  // Keeps relative times and the online/offline rule moving between live messages; purely local, no requests.
  function tick() {
    if (!document.hidden && view) view.update(null, Date.now());
    setTimeout(tick, TICK_MS);
  }

  function notice(message, child) {
    var app = document.getElementById('app');
    app.textContent = '';
    app.className = '';
    app.appendChild(el('div', { class: 'gate' }, [el('p', { text: message }), child]));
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
    GT.fx.init(applyThemeOptions(cfg.theme_options), detectWallpaper());
    buildShell(cfg);
    bodyBox.appendChild(el('div', { class: 'loading', text: '載入中…' }));
    GT.store.on(function (type, a, b) {
      if (type === 'data') { if (view) view.update(a, b); }
      else if (type === 'reload') { if (view) view.reload(); }
      else if (type === 'live') setLive(a);
      else if (type === 'timeout') showTimeout();
    });
    return GT.store.load().then(function () {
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
