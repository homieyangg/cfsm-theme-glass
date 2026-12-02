/* Preview-only stubs for fetch and WebSocket. Query: ?theme=dark|light&bg=mock (fake worker-injected background)&anon=1 */
(function (w) {
  'use strict';

  var q = new URLSearchParams(w.location.search);
  var now = Date.now();
  var MIN = 60000;
  var log = (w.__mockLog = []);

  if (q.get('theme')) {
    try { w.localStorage.setItem('theme_preference', q.get('theme')); } catch (e) { /* ignore */ }
  }

  // Background image like the Worker injects (body background-image with !important).
  if (q.get('bg') === 'mock') {
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><defs><filter id="b"><feGaussianBlur stdDeviation="90"/></filter></defs>' +
      '<rect width="1600" height="900" fill="#e4e9f4"/><g filter="url(#b)"><circle cx="300" cy="200" r="260" fill="#8fb0e0"/>' +
      '<circle cx="1250" cy="260" r="230" fill="#efc1a5"/><circle cx="800" cy="760" r="300" fill="#a4d8c8"/></g></svg>';
    var st = document.createElement('style');
    st.textContent = "body{background-image:url('data:image/svg+xml;utf8," + encodeURIComponent(svg) + "') !important;background-size:cover !important;background-attachment:fixed !important;}";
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

  /* ---------- data ---------- */
  var cfg = {
    version: '2.7.12', is_public: true, authorization: false, turnstile_enabled: false, turnstile_site_key: '',
    custom_ct_name: '中華電信', custom_cu_name: '台灣大哥大', custom_cm_name: '遠傳', custom_bd_name: '學術網路',
    node_1_name: 'Node 1', node_2_name: 'Node 2', node_3_name: 'Node 3', node_4_name: 'Node 4',
    site_title: '主機監控', preferred_theme: q.get('pref') || 'auto', default_language: 'auto',
    theme_options: {}, verified: false, turnstile_verified: null, frontend_ws_timeout_minutes: 0,
    long_history_points: 120, latency_window: { points: 20, hours: 2 }
  };

  function windowPts(base, jitter, nullAt) {
    var out = [];
    for (var i = 0; i < 20; i++) {
      var pt = { ts: now - (20 - i) * 6 * MIN };
      ['ct', 'cu', 'cm', 'bd'].forEach(function (k, ki) {
        if (base[k] === false) pt[k] = false;
        else if (k === 'ct' && nullAt && i % 3 === 0) pt[k] = null;
        else pt[k] = Math.round(base[k] + Math.sin(i + ki) * jitter);
      });
      out.push(pt);
    }
    return out;
  }
  function lossWin(v) { return windowPts({ ct: v, cu: v, cm: v, bd: v }, 0, false); }

  var servers = [
    { id: 'tw-01', name: 'TW-台北-01', region: 'TW', os: 'Debian GNU/Linux 12', arch: 'x86_64', kernel_version: '6.1.0-18-amd64',
      cpu_info: 'AMD EPYC 7B13', cpu_cores: 4, cpu: 23.4, load_avg: '0.42 0.38 0.31', ram_total: 8192, ram_used: 3350,
      swap_total: 2048, swap_used: 120, disk_total: 102400, disk_used: 41800, net_in_speed: 1850000, net_out_speed: 420000,
      net_rx: 8.2e11, net_tx: 3.1e11, net_rx_monthly: 1.9e11, net_tx_monthly: 6.4e10, traffic_limit: '1000', traffic_calc_type: 'total',
      processes: 188, tcp_conn: 64, udp_conn: 9, boot_time: String(now - 41 * 86400000), ip_v4: '1', ip_v6: '1',
      server_group: 'TW', tags: 'prod,edge', price: '30', currency: '$', billing_cycle: 'month', auto_renewal: '1',
      expire_date: '2027-01-31', ping_ct: 8, ping_cu: 11, ping_cm: 9, ping_bd: 3, loss_ct: 0, loss_cu: 0, loss_cm: 0.5, loss_bd: 0,
      disk: { read_bps: 40960, write_bps: 220000, read_iops: 12, write_iops: 33, await_ms: 1.2, util: 3.1 },
      ping: windowPts({ ct: 8, cu: 11, cm: 9, bd: 3 }, 2, false), loss: lossWin(0), last_updated: now - 2000 },
    { id: 'jp-02', name: 'JP-東京-02 有一個很長很長的名稱用來測試截斷', region: 'JP', os: 'Ubuntu 22.04', arch: 'aarch64', kernel_version: '5.15.0-97-generic',
      cpu_info: 'Neoverse-N1', cpu_cores: 2, cpu: 71.9, load_avg: '1.82 1.44 1.20', ram_total: 4096, ram_used: 3720,
      swap_total: 1024, swap_used: 600, disk_total: 51200, disk_used: 43900, net_in_speed: 52000, net_out_speed: 9100000,
      net_rx: 2.1e11, net_tx: 5.4e12, net_rx_monthly: 4.2e10, net_tx_monthly: 9.1e11, traffic_limit: '1000', traffic_calc_type: 'max',
      processes: 241, tcp_conn: 310, udp_conn: 22, boot_time: String(now - 3 * 86400000), ip_v4: '1', ip_v6: '0',
      server_group: '亞洲', tags: '', price: '0', currency: '$', billing_cycle: 'year', auto_renewal: '0', expire_date: '2026-12-20',
      gpu_info: [{ id: '0', name: 'NVIDIA T4', info: 37.5 }],
      ping_ct: null, ping_cu: 62, ping_cm: 58, ping_bd: 41, loss_ct: null, loss_cu: 1.5, loss_cm: 0, loss_bd: 0,
      ping: windowPts({ ct: 50, cu: 62, cm: 58, bd: 41 }, 6, true),
      loss: windowPts({ ct: 3, cu: 3, cm: 1, bd: 0 }, 3, true).map(function (p) { ['ct', 'cu', 'cm', 'bd'].forEach(function (k) { if (typeof p[k] === 'number') p[k] = Math.abs(p[k]); }); return p; }), last_updated: now - 3000 },
    { id: 'us-03', name: 'US-洛杉磯-03', region: 'US', os: 'CentOS Linux 7', arch: 'x86_64', kernel_version: '3.10.0-1160',
      cpu_info: 'Intel Xeon E5', cpu_cores: 8, cpu: 3.2, load_avg: '0.05 0.04 0.05', ram_total: 16384, ram_used: 2100,
      swap_total: 0, swap_used: 0, disk_total: 204800, disk_used: 90100, net_in_speed: 0, net_out_speed: 0,
      net_rx: 1e12, net_tx: 7e11, net_rx_monthly: 0, net_tx_monthly: 0, traffic_limit: '', traffic_calc_type: 'total',
      processes: 120, tcp_conn: 12, udp_conn: 3, boot_time: String(now - 200 * 86400000), ip_v4: '1', ip_v6: '1',
      server_group: '', tags: 'backup', price: '', currency: '$', billing_cycle: 'month', auto_renewal: '0', expire_date: '',
      ping_ct: 150, ping_cu: 168, ping_cm: 245, ping_bd: 140, loss_ct: 0, loss_cu: 0, loss_cm: 8, loss_bd: 0,
      ping: windowPts({ ct: 150, cu: 168, cm: 245, bd: 140 }, 10, false), loss: lossWin(0), last_updated: now - 2 * 3600000 },
    { id: 'sg-04', name: 'SG-新加坡-04', region: 'SG', os: 'Alpine Linux 3.19', arch: 'x86_64', kernel_version: '6.6.14-0-virt',
      cpu_info: 'Intel Xeon Platinum', cpu_cores: 1, cpu: 9.1, load_avg: '0.10 0.12 0.09', ram_total: 1024, ram_used: 310,
      swap_total: 0, swap_used: 0, disk_total: 20480, disk_used: 5200, net_in_speed: 12000, net_out_speed: 8000,
      net_rx: 3e10, net_tx: 2e10, net_rx_monthly: 5e9, net_tx_monthly: 3e9, traffic_limit: '500', traffic_calc_type: 'total',
      processes: 45, tcp_conn: 8, udp_conn: 1, boot_time: String(now - 12 * 86400000), ip_v4: '1', ip_v6: '0',
      server_group: '亞洲', tags: '', price: '-1', currency: '$', billing_cycle: 'month', auto_renewal: '0', expire_date: '',
      ping_ct: false, ping_cu: false, ping_cm: false, ping_bd: false, loss_ct: false, loss_cu: false, loss_cm: false, loss_bd: false,
      ping: [], loss: [], last_updated: now - 1000 }
  ];

  function history(id, hours) {
    var s = servers.filter(function (x) { return x.id === id; })[0];
    var n = 120;
    var span = hours * 3600000;
    var rows = [];
    for (var i = 0; i < n; i++) {
      var t = now - span + span * i / (n - 1);
      var ph = i / 7;
      var r = {
        timestamp: Math.round(t), cpu: Math.max(0, Math.min(100, s.cpu + Math.sin(ph) * 12 + Math.sin(ph * 3.1) * 4)),
        ram_total: s.ram_total, ram_used: s.ram_used * (0.92 + 0.08 * Math.sin(ph / 2)),
        swap_total: s.swap_total, swap_used: s.swap_used,
        net_in_speed: Math.max(0, s.net_in_speed * (0.6 + 0.5 * Math.sin(ph * 1.3))),
        net_out_speed: Math.max(0, s.net_out_speed * (0.6 + 0.5 * Math.cos(ph))),
        load_avg: [0.4 + Math.sin(ph) * 0.3, 0.4, 0.35].map(function (x) { return Math.max(0, x).toFixed(2); }).join(' '),
        tcp_conn: Math.round(s.tcp_conn * (0.8 + 0.3 * Math.sin(ph))), udp_conn: s.udp_conn, processes: s.processes + Math.round(Math.sin(ph) * 6)
      };
      ['ct', 'cu', 'cm', 'bd'].forEach(function (k) {
        var base = s['ping_' + k];
        if (base === false) { r['ping_' + k] = false; r['loss_' + k] = false; return; }
        if (base === null) { r['ping_' + k] = i % 4 === 0 ? 55 : null; r['loss_' + k] = i % 4 === 0 ? 0 : null; return; }
        r['ping_' + k] = Math.round(base + Math.sin(ph + k.length) * base * 0.12);
        r['loss_' + k] = i % 17 === 0 ? 2 : 0;
      });
      if (s.disk) r.disk = { read_bps: 30000 + 20000 * Math.sin(ph), write_bps: 200000 + 90000 * Math.cos(ph), read_iops: 10, write_iops: 30, await_ms: 1, util: 3 };
      if (s.gpu_info) r.gpu_info = JSON.stringify([{ id: '0', name: 'NVIDIA T4', info: 30 + 20 * Math.sin(ph) }]);
      rows.push(r);
    }
    return rows;
  }

  /* ---------- fetch stub ---------- */
  function json(data, status) {
    return Promise.resolve({ ok: !status || status < 400, status: status || 200, json: function () { return Promise.resolve(data); } });
  }
  w.fetch = function (url) {
    var u = new URL(url, w.location.href);
    log.push(u.pathname + u.search);
    var delay = function (p) { return new Promise(function (r) { setTimeout(function () { r(p); }, 120); }); };
    if (u.pathname === '/api/config' || u.pathname.slice(-11) === '/api/config') return delay(json(cfg));
    if (u.pathname.slice(-12) === '/api/servers') {
      return delay(json({
        servers: servers,
        stats: { total: 4, online: 3, offline: 1, globalSpeedIn: 1914000, globalSpeedOut: 9528000, globalNetRx: 2.0e12, globalNetTx: 6.4e12 },
        sysConfig: { show_price: true, show_expire: true, show_tf: true, show_three_net_details: true }
      }));
    }
    if (u.pathname.slice(-11) === '/api/server') {
      var s = servers.filter(function (x) { return x.id === u.searchParams.get('id'); })[0];
      if (!s) return delay(json({ error: 'Server not found', code: 404 }, 404));
      var copy = Object.assign({}, s); delete copy.ping; delete copy.loss;
      copy.sysConfig = { long_history_points: 120 };
      if (copy.gpu_info) copy.gpu_info = JSON.stringify(copy.gpu_info);
      return delay(json(copy));
    }
    if (u.pathname.slice(-16) === '/api/history/all') {
      var h = Number(u.searchParams.get('hours'));
      if (q.get('anon') && h > 24) return delay(json({ error: 'Unauthorized' }, 401));
      return delay(json(history(u.searchParams.get('id'), h)));
    }
    return delay(json({ error: 'not mocked: ' + u.pathname }, 404));
  };

  /* ---------- WebSocket stub ---------- */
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
        var s = servers.filter(function (x) { return x.id === id; })[0];
        if (!s || id === 'us-03') return null;
        var d = { cpu: Math.max(0, Math.min(100, s.cpu + (Math.random() - 0.5) * 8)), ram_total: s.ram_total, ram_used: s.ram_used + Math.round(Math.random() * 40),
          net_in_speed: Math.round(s.net_in_speed * (0.7 + Math.random() * 0.6)), net_out_speed: Math.round(s.net_out_speed * (0.7 + Math.random() * 0.6)) };
        if (n % 3 === 0) {
          d.load_avg = s.load_avg; d.tcp_conn = s.tcp_conn + n % 5; d.processes = s.processes;
          ['ct', 'cu', 'cm', 'bd'].forEach(function (k) {
            var b = s['ping_' + k];
            d['ping_' + k] = b === false ? false : b === null ? (n % 2 ? null : 60) : Math.round(b + Math.random() * 4);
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
})(window);
