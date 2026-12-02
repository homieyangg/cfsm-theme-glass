/* Preview-only stubs for fetch and WebSocket.
   Query: theme=dark|light (visitor's choice)  pref=dark|light|auto (site default; unset leaves the theme's own fallback)
          state=edge|empty  bg=mock (worker-style wallpaper)  anon=1 (history over 24h answers 401)
          lat=0 (latency details off)  wsmin=<minutes> (socket lifetime)  fail=config|servers  debug=1 (list requests) */
(function (w) {
  'use strict';

  var q = new URLSearchParams(w.location.search);
  var now = Date.now();
  var MIN = 60000;
  var DAY = 86400000;
  var GB = 1024;
  var EDGE = q.get('state') === 'edge';
  var log = (w.__mockLog = []);

  if (q.get('theme')) {
    try { w.localStorage.setItem('theme_preference', q.get('theme')); } catch (e) { /* ignore */ }
  }

  // Same rules the Worker injects for an admin-set background image (desktop on body, mobile on body::after).
  if (q.get('bg') === 'mock') {
    var img = "url('static/bg.webp')";
    var st = document.createElement('style');
    st.textContent = 'body{background-image:' + img + ' !important;background-size:cover !important;background-attachment:fixed !important;background-position:center !important;background-repeat:no-repeat !important;}' +
      '@media (max-width: 767px){body{position:relative;min-height:100vh;background-image:none !important;background-color:transparent !important;background-attachment:scroll !important;}' +
      'body::after{content:"";position:fixed;top:0;left:0;width:100%;height:100vh;height:100lvh;pointer-events:none;z-index:-1;background-image:' + img + ' !important;background-size:cover !important;background-position:center !important;background-repeat:no-repeat !important;}' +
      'html{background-color:var(--bg-primary,#0d1117) !important;}}';
    document.head.appendChild(st);
  }

  // file:// cannot serve /flags and /os-icons from the site root; remap to local copies.
  function remap(img) {
    var s = img.getAttribute && img.getAttribute('src');
    if (!s) return;
    if (s.indexOf('/assets/') === 0) img.setAttribute('src', '../theme' + s);
    else if (s.indexOf('/flags/') === 0 || s.indexOf('/os-icons/') === 0) img.setAttribute('src', 'static' + s);
  }
  new MutationObserver(function (ms) {
    ms.forEach(function (m) {
      if (m.type === 'attributes') remap(m.target);
      m.addedNodes && m.addedNodes.forEach(function (n) {
        if (n.nodeType !== 1) return;
        if (n.tagName === 'IMG') remap(n);
        n.querySelectorAll && n.querySelectorAll('img').forEach(remap);
      });
    });
  }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });

  var cfg = {
    version: '2.7.12', is_public: false, authorization: true, turnstile_enabled: false, turnstile_site_key: '',
    custom_ct_name: '中華電信', custom_cu_name: '台灣大哥大', custom_cm_name: '遠傳', custom_bd_name: '學術網路',
    site_title: '主機監控', preferred_theme: q.get('pref') || '', default_language: 'auto',
    theme_options: {}, verified: false, turnstile_verified: null, frontend_ws_timeout_minutes: Number(q.get('wsmin')) || 0,
    long_history_points: 120, latency_window: { points: 20, hours: 2 }
  };

  var KEYS = ['ct', 'cu', 'cm', 'bd'];

  // Deterministic noise so screenshots are comparable between runs.
  var seed = 7;
  function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

  // 20 samples over the last 2 hours: mostly flat with small jitter and the odd slower sample, like a real route.
  function pingWindow(base, jitter, timeoutKey) {
    var out = [];
    for (var i = 0; i < 20; i++) {
      var pt = { ts: now - (20 - i) * 6 * MIN };
      KEYS.forEach(function (k, ki) {
        if (k === timeoutKey && (i === 7 || i === 8 || i >= 18)) { pt[k] = null; return; }
        var bump = rnd() > 0.93 ? 0.12 + rnd() * 0.2 : 0;
        pt[k] = i === 19 ? base[ki] : Math.round(base[ki] * (1 + (rnd() - 0.5) * jitter * 2 + bump));
      });
      out.push(pt);
    }
    return out;
  }
  function lossWindow(lossy) {
    var out = [];
    for (var i = 0; i < 20; i++) {
      var pt = { ts: now - (20 - i) * 6 * MIN };
      KEYS.forEach(function (k) { pt[k] = k === lossy && i % 6 === 5 ? 2 : 0; });
      out.push(pt);
    }
    return out;
  }

  function host(o) {
    var s = {
      os: 'Ubuntu 24.04.4 LTS', arch: 'arm64', kernel_version: '6.8.0-1018-oracle', cpu_info: 'Neoverse-N1', cpu_cores: 4,
      ram_total: 23.4 * GB, swap_total: 0, swap_used: 0, disk_total: 193 * GB,
      traffic_limit: '', traffic_calc_type: 'total', ip_v4: '1', ip_v6: '1',
      price: '0', currency: '$', billing_cycle: 'month', auto_renewal: '0', expire_date: '',
      is_hidden: '0', last_updated: now - 2000
    };
    for (var k in o) s[k] = o[k];
    KEYS.forEach(function (key, i) {
      s['ping_' + key] = o.lat[i];
      s['loss_' + key] = 0;
    });
    s.ping = pingWindow(o.lat, o.jitter || 0.03);
    s.loss = lossWindow('');
    delete s.lat;
    delete s.jitter;
    return s;
  }

  var servers = [
    host({ id: 'oracle-tokyo', name: 'Oracle 東京', server_group: '亞洲', region: 'JP', tags: 'EZLO,正式', lat: [38, 40, 40, 66],
      cpu: 2.4, load_avg: '0.08 0.05 0.01', ram_used: 1.5 * GB, disk_used: 45 * GB, net_in_speed: 18400, net_out_speed: 42600,
      net_rx: 3.1e11, net_tx: 8.2e11, net_rx_monthly: 2.4e10, net_tx_monthly: 6.1e10, processes: 176, tcp_conn: 48, udp_conn: 6,
      boot_time: String(now - 41 * DAY - 3 * 3600000),
      disk: { read_bps: 0, write_bps: 86000, read_iops: 0, write_iops: 14, await_ms: 0.8, util: 0.6 } }),
    host({ id: 'oracle-singapore', name: 'Oracle 新加坡', server_group: '亞洲', region: 'SG', tags: '個人服務', lat: [47, 53, 91, 76],
      cpu: 4.1, load_avg: '0.21 0.18 0.16', ram_used: 8.3 * GB, disk_used: 41 * GB, net_in_speed: 96300, net_out_speed: 131000,
      net_rx: 9.6e11, net_tx: 1.4e12, net_rx_monthly: 7.3e10, net_tx_monthly: 1.1e11, processes: 312, tcp_conn: 127, udp_conn: 18,
      boot_time: String(now - 18 * DAY - 7 * 3600000), jitter: 0.05,
      disk: { read_bps: 12000, write_bps: 240000, read_iops: 2, write_iops: 31, await_ms: 1.1, util: 1.9 } }),
    host({ id: 'oracle-ashburn', name: 'Oracle 美東', server_group: '美洲', region: 'US', tags: 'EZLO,測試', lat: [191, 200, 182, 190],
      cpu: 1.2, load_avg: '0.02 0.03 0.00', ram_used: 1.6 * GB, disk_used: 42 * GB, net_in_speed: 3100, net_out_speed: 5200,
      net_rx: 1.2e11, net_tx: 9.4e10, net_rx_monthly: 8.1e9, net_tx_monthly: 6.6e9, processes: 168, tcp_conn: 21, udp_conn: 4,
      boot_time: String(now - 63 * DAY - 11 * 3600000) }),
    host({ id: 'phylex-frankfurt', name: 'Phylex 法蘭克福', server_group: '歐洲', region: 'DE', tags: 'CI', lat: [241, 183, 178, 276],
      arch: 'amd64', kernel_version: '6.8.0-49-generic', cpu_info: 'AMD EPYC 7543P', ram_total: 15.6 * GB, disk_total: 157 * GB,
      cpu: 3.3, load_avg: '0.12 0.20 0.24', ram_used: 1.7 * GB, disk_used: 75 * GB, swap_total: 2 * GB, swap_used: 0.1 * GB,
      net_in_speed: 7400, net_out_speed: 9800, net_rx: 4.7e11, net_tx: 2.2e11, net_rx_monthly: 3.9e10, net_tx_monthly: 1.7e10,
      processes: 203, tcp_conn: 34, udp_conn: 5, boot_time: String(now - 9 * DAY - 2 * 3600000), ip_v6: '0',
      price: '20.00', auto_renewal: '1', expire_date: new Date(now + 19 * DAY).toISOString().slice(0, 10), jitter: 0.05,
      disk: { read_bps: 4000, write_bps: 152000, read_iops: 1, write_iops: 22, await_ms: 0.9, util: 1.2 } })
  ];

  // Edge cases: offline host, a probe timing out, high CPU / memory, a quota near its limit, a very long name, an unconfigured node.
  if (EDGE) {
    var tokyo = servers[0], sg = servers[1], us = servers[2], de = servers[3];
    tokyo.cpu = 98.2; tokyo.load_avg = '7.82 6.40 4.11'; tokyo.ram_used = 21.4 * GB;
    sg.ping_ct = null; sg.loss_ct = null; sg.loss_cm = 2;
    sg.ping = pingWindow([47, 53, 91, 76], 0.05, 'ct'); sg.loss = lossWindow('cm');
    sg.ping_bd = false; sg.loss_bd = false;
    sg.ping.forEach(function (p) { p.bd = false; }); sg.loss.forEach(function (p) { p.bd = false; });
    us.last_updated = now - 2 * 3600000 - 14 * MIN; us.net_in_speed = 0; us.net_out_speed = 0;
    de.name = 'Phylex 法蘭克福 CI Runner 有一個很長很長的名稱用來測試截斷 fra1-ci-runner-01';
    de.disk_used = 136 * GB; de.traffic_limit = '1000'; de.net_tx_monthly = 7.1e11; de.net_rx_monthly = 2.0e11;
    de.expire_date = new Date(now + 3 * DAY).toISOString().slice(0, 10);
    de.gpu_info = [{ id: '0', name: 'NVIDIA T4', info: 37.5 }];
  }
  if (q.get('state') === 'empty') servers = [];

  function find(id) { return servers.filter(function (x) { return x.id === id; })[0]; }
  function isOffline(s) { return now - s.last_updated > 5 * MIN; }

  function history(id, hours) {
    var s = find(id);
    if (!s) return [];
    var n = 120;
    var span = hours * 3600000;
    var rows = [];
    for (var i = 0; i < n; i++) {
      var t = now - span + span * i / (n - 1);
      if (isOffline(s) && t > s.last_updated) break;
      var ph = i / 7;
      var burst = i > 70 && i < 78 ? 22 : 0;
      var r = {
        timestamp: Math.round(t),
        cpu: Math.max(0, Math.min(100, s.cpu + Math.sin(ph) * 1.2 + Math.sin(ph * 3.1) * 0.6 + burst)),
        ram_total: s.ram_total, ram_used: s.ram_used * (0.97 + 0.03 * Math.sin(ph / 2)),
        swap_total: s.swap_total, swap_used: s.swap_used,
        net_in_speed: Math.max(0, s.net_in_speed * (0.7 + 0.4 * Math.sin(ph * 1.3)) + burst * 9000),
        net_out_speed: Math.max(0, s.net_out_speed * (0.7 + 0.4 * Math.cos(ph)) + burst * 4000),
        load_avg: [loadAt(s, 0) + Math.sin(ph) * 0.04 + burst / 40, loadAt(s, 1) + burst / 90, loadAt(s, 2)].map(function (x) { return Math.max(0, x).toFixed(2); }).join(' '),
        tcp_conn: Math.round(s.tcp_conn * (0.9 + 0.15 * Math.sin(ph))), udp_conn: s.udp_conn, processes: s.processes + Math.round(Math.sin(ph) * 3)
      };
      KEYS.forEach(function (k, ki) {
        var base = s['ping_' + k];
        if (base === false) { r['ping_' + k] = false; r['loss_' + k] = false; return; }
        if (base === null) { r['ping_' + k] = i % 5 === 0 ? null : 47 + Math.round(Math.sin(ph) * 3); r['loss_' + k] = i % 5 === 0 ? null : 0; return; }
        r['ping_' + k] = Math.round(base * (1 + 0.04 * Math.sin(ph * 1.9 + ki * 2)));
        r['loss_' + k] = EDGE && s['loss_' + k] > 0 && i % 9 === 0 ? 2 : 0;
      });
      if (s.disk) r.disk = { read_bps: s.disk.read_bps * (1 + 0.5 * Math.sin(ph)), write_bps: s.disk.write_bps * (1 + 0.4 * Math.cos(ph)), read_iops: s.disk.read_iops, write_iops: s.disk.write_iops, await_ms: 1, util: 2 };
      if (s.gpu_info) r.gpu_info = JSON.stringify([{ id: '0', name: 'NVIDIA T4', info: 30 + 20 * Math.sin(ph) }]);
      rows.push(r);
    }
    return rows;
  }
  function loadAt(s, i) { return parseFloat(String(s.load_avg).split(' ')[i]) || 0; }

  function json(data, status) {
    return Promise.resolve({ ok: !status || status < 400, status: status || 200, json: function () { return Promise.resolve(data); } });
  }
  w.fetch = function (url) {
    var u = new URL(url, w.location.href);
    log.push(u.pathname + u.search);
    var delay = function (p) { return new Promise(function (r) { setTimeout(function () { r(p); }, 120); }); };
    if (q.get('fail') && u.pathname.slice(-q.get('fail').length) === q.get('fail')) return delay(json({ error: 'mock failure', code: 500 }, 500));
    if (u.pathname.slice(-11) === '/api/config') return delay(json(cfg));
    if (u.pathname.slice(-12) === '/api/servers') {
      var on = servers.filter(function (s) { return !isOffline(s); });
      var sum = function (list, k) { return list.reduce(function (a, s) { return a + (s[k] || 0); }, 0); };
      var showLat = q.get('lat') !== '0';
      return delay(json({
        servers: servers.map(function (s) { var c = Object.assign({}, s); if (!showLat) { c.ping = []; c.loss = []; } return c; }),
        stats: { total: servers.length, online: on.length, offline: servers.length - on.length,
          globalSpeedIn: sum(on, 'net_in_speed'), globalSpeedOut: sum(on, 'net_out_speed'), globalNetRx: sum(servers, 'net_rx'), globalNetTx: sum(servers, 'net_tx') },
        sysConfig: { show_price: true, show_expire: true, show_tf: true, show_three_net_details: showLat }
      }));
    }
    if (u.pathname.slice(-16) === '/api/history/all') {
      var h = Number(u.searchParams.get('hours'));
      if (q.get('anon') && h > 24) return delay(json({ error: 'Unauthorized' }, 401));
      return delay(json(history(u.searchParams.get('id'), h)));
    }
    return delay(json({ error: 'not mocked: ' + u.pathname }, 404));
  };

  function MockWS(url) {
    var self = this;
    self.url = url;
    self.readyState = 0;
    self._h = {};
    self._ids = null;
    log.push('WS ' + url.replace(/^.*\/api/, '/api'));
    var scope = new URL(url).searchParams.get('subscribe');
    setTimeout(function () { self.readyState = 1; self._emit('open', {}); }, 150);
    var n = 0;
    self._timer = setInterval(function () {
      if (self.readyState !== 1) return;
      n++;
      var ids = scope === 'all' ? (self._ids || []) : [scope];
      var updates = ids.map(function (id) {
        var s = find(id);
        if (!s || isOffline(s)) return null;
        var wob = function (v, f) { return v * (1 + (Math.random() - 0.5) * f); };
        var d = { cpu: Math.max(0, Math.min(100, wob(s.cpu, s.cpu > 50 ? 0.03 : 0.5))), ram_total: s.ram_total, ram_used: Math.round(wob(s.ram_used, 0.01)),
          net_in_speed: Math.round(wob(s.net_in_speed, 0.6)), net_out_speed: Math.round(wob(s.net_out_speed, 0.6)) };
        // Report-level fields only ride on every third sample, like the last sample of a real agent report.
        if (n % 3 === 0) {
          d.load_avg = s.load_avg; d.tcp_conn = s.tcp_conn + n % 5; d.processes = s.processes;
          KEYS.forEach(function (k) {
            var b = s['ping_' + k];
            d['ping_' + k] = b === false || b === null ? b : Math.round(wob(b, 0.06));
            d['loss_' + k] = s['loss_' + k];
          });
          if (s.disk) d.disk = s.disk;
        }
        return { serverId: id, samples: [{ ts: Date.now(), data: d }] };
      }).filter(Boolean);
      self._emit('message', { data: JSON.stringify({ type: 'batchUpdate', ts: Date.now(), updates: updates }) });
    }, 2000);
  }
  MockWS.prototype.addEventListener = function (t, fn) { (this._h[t] = this._h[t] || []).push(fn); };
  MockWS.prototype._emit = function (t, ev) { (this._h[t] || []).forEach(function (fn) { fn(ev); }); };
  MockWS.prototype.send = function (m) {
    try { var p = JSON.parse(m); if (p.type === 'subscribe') this._ids = p.ids; log.push('WS send subscribe ids=' + (p.ids || []).length); } catch (e) { /* ignore */ }
  };
  MockWS.prototype.close = function () {
    if (this.readyState === 3) return;
    this.readyState = 3; clearInterval(this._timer); log.push('WS close'); this._emit('close', {});
  };
  w.WebSocket = MockWS;

  // debug=1 prints every request the theme made, so the "one config, one servers, one socket" rule can be checked by eye.
  if (q.get('debug')) {
    setTimeout(function () {
      var pre = document.createElement('pre');
      pre.id = 'mock-log';
      pre.style.cssText = 'margin:0;padding:12px 16px;font:12px/1.5 ui-monospace,monospace;white-space:pre-wrap';
      pre.textContent = log.join('\n');
      document.body.appendChild(pre);
    }, 3500);
  }
})(window);
