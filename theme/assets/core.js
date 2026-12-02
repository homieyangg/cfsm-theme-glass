/* Core helpers: DOM, formatting, config/http/auth, Turnstile, live socket. */
(function (w) {
  'use strict';

  var GT = (w.GT = w.GT || {});
  var ADMIN_URL = '/admin#/admin';
  var STORE = { jwt: 'jwt_token', tsToken: 'turnstile_token', tsVerified: 'turnstile_verified', theme: 'theme_preference', siteTheme: 'theme_site_default', view: 'theme_view_mode' };
  var ONLINE_MS = 300000;
  var RECONNECT_FIRST_MS = 1000;
  var RECONNECT_MAX_MS = 30000;
  var RECONNECT_MAX_TRIES = 10;
  var REQUEST_TIMEOUT_MS = 15000;

  GT.ADMIN_URL = ADMIN_URL;
  GT.STORE = STORE;

  GT.ls = {
    get: function (k) { try { return w.localStorage.getItem(k) || ''; } catch (e) { return ''; } },
    set: function (k, v) { try { w.localStorage.setItem(k, v); } catch (e) { /* storage may be blocked */ } },
    del: function (k) { try { w.localStorage.removeItem(k); } catch (e) { /* ignore */ } }
  };

  // Build an element; text always goes through textContent so API data is never parsed as HTML.
  GT.el = function (tag, attrs, children) {
    var n = document.createElement(tag);
    var k;
    if (attrs) {
      for (k in attrs) {
        if (attrs[k] === null || attrs[k] === undefined || attrs[k] === false) continue;
        if (k === 'text') n.textContent = attrs[k];
        else n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
      }
    }
    (children || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
    });
    return n;
  };

  GT.svgEl = function (tag, attrs) {
    var n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (var k in attrs || {}) n.setAttribute(k, attrs[k]);
    return n;
  };

  // Attributes and text are only written when they changed, to avoid needless layout work on frequent updates.
  GT.setAttr = function (node, name, value) {
    if (node.getAttribute(name) !== value) node.setAttribute(name, value);
  };
  GT.setText = function (node, text) {
    if (node && node.textContent !== text) node.textContent = text;
  };

  // Keyed label/value rows from [label, value, level?, rowClass?]. Values are patched in place; the list is rebuilt
  // only when its set of labels changes. Rows with an empty value are left out.
  GT.syncRows = function (box, items, rowClass) {
    items = items.filter(function (i) { return i && i[1] !== '' && i[1] !== null && i[1] !== undefined; });
    var sig = items.map(function (i) { return i[0]; }).join('|');
    if (box._sig !== sig) {
      box._sig = sig;
      box.textContent = '';
      items.forEach(function (i) {
        box.appendChild(GT.el('div', { class: rowClass + (i[3] ? ' ' + i[3] : '') }, [GT.el('span', { class: 'k', text: i[0] }), GT.el('span', { class: 'v' })]));
      });
    }
    items.forEach(function (i, n) {
      var v = box.children[n].lastChild;
      GT.setText(v, String(i[1]));
      var cls = 'v' + (i[2] ? ' ' + i[2] : '');
      if (v.className !== cls) v.className = cls;
    });
  };

  GT.throttle = function (fn, ms) {
    var timer = null;
    var run = function () { timer = null; fn(); };
    var t = function () { if (!timer) timer = setTimeout(run, ms); };
    t.cancel = function () { if (timer) { clearTimeout(timer); timer = null; } };
    return t;
  };

  GT.num = function (v) { var n = parseFloat(v); return isFinite(n) ? n : 0; };
  GT.clampPct = function (v) { var n = GT.num(v); return Math.max(0, Math.min(100, n)); };

  GT.fmtBytes = function (b) {
    b = GT.num(b);
    if (b <= 0) return '0 B';
    var u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    var i = Math.min(u.length - 1, Math.floor(Math.log(b) / Math.log(1024)));
    var v = b / Math.pow(1024, i);
    return (i === 0 ? v.toFixed(0) : v.toFixed(v >= 100 ? 0 : 1)) + ' ' + u[i];
  };
  // "1.5 / 23.4 GB": both sides in the unit of the total, so the pair reads as one quantity.
  GT.fmtPair = function (usedMb, totalMb) {
    var u = ['MB', 'GB', 'TB', 'PB'];
    var t = GT.num(totalMb);
    var i = t > 0 ? Math.min(u.length - 1, Math.floor(Math.log(t) / Math.log(1024))) : 0;
    var f = function (mb) { var v = GT.num(mb) / Math.pow(1024, i); return v.toFixed(v >= 100 || i === 0 ? 0 : 1); };
    return f(usedMb) + ' / ' + f(t) + ' ' + u[i];
  };
  GT.fmtSpeed = function (b) { return GT.fmtBytes(b) + '/s'; };
  GT.fmtPct = function (v, d) { return GT.num(v).toFixed(d === undefined ? 1 : d) + '%'; };
  GT.pad = function (n) { return n < 10 ? '0' + n : '' + n; };

  GT.normTs = function (v) {
    var n = Number(v);
    if (isFinite(n) && n > 0) return n < 1e10 ? n * 1000 : n;
    var p = new Date(v).getTime();
    return isFinite(p) && p > 0 ? p : 0;
  };

  GT.fmtDateTime = function (ts) {
    if (!ts) return '-';
    var d = new Date(ts);
    return d.getFullYear() + '-' + GT.pad(d.getMonth() + 1) + '-' + GT.pad(d.getDate()) + ' ' +
      GT.pad(d.getHours()) + ':' + GT.pad(d.getMinutes());
  };

  GT.bootMs = function (boot) {
    if (!boot) return 0;
    if (typeof boot === 'string' && !/^\d+$/.test(boot)) {
      var p = new Date(boot).getTime();
      return isFinite(p) ? p : 0;
    }
    var n = parseInt(boot, 10);
    if (!isFinite(n) || n <= 0) return 0;
    return n < 1e12 ? n * 1000 : n;
  };

  GT.fmtUptime = function (boot, now) {
    var ms = GT.bootMs(boot);
    if (!ms) return '--';
    var diff = (now || Date.now()) - ms;
    if (diff < 0) return '--';
    var m = Math.floor(diff / 60000);
    var d = Math.floor(m / 1440);
    var h = Math.floor((m % 1440) / 60);
    if (d > 0) return d + ' 天 ' + h + ' 小時';
    if (h > 0) return h + ' 小時 ' + (m % 60) + ' 分';
    return m + ' 分';
  };

  GT.fmtAgo = function (ts, now) {
    var t = GT.normTs(ts);
    if (!t) return '--';
    var m = Math.max(0, Math.floor(((now || Date.now()) - t) / 60000));
    if (m < 1) return '剛剛';
    if (m < 60) return m + ' 分鐘前';
    if (m < 1440) return Math.floor(m / 60) + ' 小時前';
    return Math.floor(m / 1440) + ' 天前';
  };

  GT.isOnline = function (s, now) {
    var t = GT.normTs(s.report_timestamp !== undefined ? s.report_timestamp : s.last_updated);
    return !!t && ((now || Date.now()) - t) < ONLINE_MS;
  };

  GT.parseLoad = function (str) {
    if (!str) return [0, 0, 0];
    var p = String(str).trim().split(/\s+/).map(function (x) { return GT.num(x); });
    return [p[0] || 0, p[1] || 0, p[2] || 0];
  };

  GT.parseGpu = function (raw) {
    if (!raw) return [];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try { var p = JSON.parse(raw); return Array.isArray(p) ? p : []; } catch (e) { return []; }
    }
    return [];
  };

  // Tri-state probe value: false/undefined = not configured, null = timeout, number = valid (0 included).
  GT.probe = function (v) {
    if (v === undefined || v === false || v === 'false') return { state: 'off' };
    if (v === null || v === '') return { state: 'timeout' };
    var n = Number(v);
    return isFinite(n) ? { state: 'ok', value: n } : { state: 'timeout' };
  };

  GT.NODES = [
    { key: 'ct', name: 'custom_ct_name', fallback: 'CT' },
    { key: 'cu', name: 'custom_cu_name', fallback: 'CU' },
    { key: 'cm', name: 'custom_cm_name', fallback: 'CM' },
    { key: 'bd', name: 'custom_bd_name', fallback: 'BGP' },
    { key: 'node_1', name: 'node_1_name', fallback: 'Node 1' },
    { key: 'node_2', name: 'node_2_name', fallback: 'Node 2' },
    { key: 'node_3', name: 'node_3_name', fallback: 'Node 3' },
    { key: 'node_4', name: 'node_4_name', fallback: 'Node 4' }
  ];

  GT.nodeLabel = function (node) {
    var cfg = (GT.state && GT.state.config) || {};
    return cfg[node.name] || node.fallback;
  };

  GT.probeText = function (p, unit) {
    if (p.state === 'timeout') return '逾時';
    if (p.state !== 'ok') return '--';
    return (Number.isInteger(p.value) ? String(p.value) : p.value.toFixed(1)) + unit;
  };
  // Loss caption under a latency value. When the probe itself timed out, "逾時" is already shown once as the value.
  GT.lossText = function (ping, loss) {
    if (loss.state === 'off' || (loss.state === 'timeout' && ping.state === 'timeout')) return '';
    return '遺失 ' + GT.probeText(loss, '%');
  };
  // Four latency grades, measured from probes in the fleet's home region; a timeout is a grade of its own.
  GT.LAT_STEPS = [80, 150, 250];
  GT.latLevel = function (p) {
    if (p.state === 'timeout') return 'to';
    if (p.state !== 'ok') return '';
    for (var i = 0; i < GT.LAT_STEPS.length; i++) if (p.value <= GT.LAT_STEPS[i]) return 'q' + (i + 1);
    return 'q4';
  };
  GT.latKeys = function () {
    var last = GT.LAT_STEPS[GT.LAT_STEPS.length - 1];
    return GT.LAT_STEPS.map(function (ms, i) { return ['q' + (i + 1), '≤' + ms]; }).concat([['q4', '>' + last + ' ms'], ['to', '逾時']]);
  };
  // Fills a legend with one swatch and caption per tone.
  GT.keys = function (box, items) {
    items.forEach(function (it) { box.appendChild(GT.el('span', { class: it[0] }, [GT.el('i'), GT.el('span', { text: it[1] })])); });
    return box;
  };
  // One tick per tone, rebuilt only when the sequence changes.
  GT.ticks = function (box, tones) {
    var sig = tones.join(',');
    if (box._sig === sig) return;
    box._sig = sig;
    box.textContent = '';
    tones.forEach(function (t) { box.appendChild(GT.el('i', { class: t })); });
  };
  GT.nodeHas = function (s, n) {
    return GT.probe(s['ping_' + n.key]).state !== 'off' || GT.probe(s['loss_' + n.key]).state !== 'off';
  };
  // Per-node latency only belongs on the home page when the site has it switched on; that switch is also what
  // makes the server send the sample windows the sparklines and the matrix are drawn from.
  GT.nodesOf = function (list) {
    if ((GT.state.sysConfig || {}).show_three_net_details !== true) return [];
    return GT.NODES.filter(function (n) { return list.some(function (s) { return GT.nodeHas(s, n); }); });
  };
  // Span of the latency sample window as text ("2 小時"), or '' when the server does not state it.
  GT.windowText = function () {
    var h = GT.num(((GT.state.config || {}).latency_window || {}).hours);
    return !h ? '' : h >= 1 ? h + ' 小時' : Math.round(h * 60) + ' 分鐘';
  };
  GT.lossLevel = function (p) {
    if (p.state === 'timeout') return 'bad';
    return p.state === 'ok' && p.value >= 5 ? 'bad' : p.state === 'ok' && p.value > 0 ? 'warn' : '';
  };

  GT.USE_STEPS = [80, 95];
  GT.level = function (pct) { return pct >= GT.USE_STEPS[1] ? 'bad' : pct >= GT.USE_STEPS[0] ? 'warn' : ''; };
  GT.usage = function (s) {
    var rt = GT.num(s.ram_total), dt = GT.num(s.disk_total);
    return {
      cpu: GT.clampPct(s.cpu),
      ram: rt > 0 ? GT.clampPct(GT.num(s.ram_used) / rt * 100) : 0,
      disk: dt > 0 ? GT.clampPct(GT.num(s.disk_used) / dt * 100) : 0
    };
  };
  // Everything about a host that deserves a line in the attention list, as {rank, level, why, value}; rank 0 is
  // the most urgent. An offline host reports only that, since its other numbers are stale.
  GT.issues = function (s, now) {
    if (!GT.isOnline(s, now)) return [{ rank: 0, level: 'bad', why: '主機離線', value: GT.fmtAgo(s.last_updated, now) }];
    var u = GT.usage(s);
    var out = [];
    [['cpu', 'CPU'], ['ram', '記憶體'], ['disk', '磁碟']].forEach(function (m) {
      var lv = GT.level(u[m[0]]);
      if (lv) out.push({ rank: lv === 'bad' ? 1 : 3, level: lv, why: m[1] + ' 使用率偏高', value: GT.fmtPct(u[m[0]], 1) });
    });
    GT.nodesOf([s]).forEach(function (n) {
      var p = GT.probe(s['ping_' + n.key]);
      var l = GT.probe(s['loss_' + n.key]);
      if (p.state === 'timeout') out.push({ rank: 2, level: 'bad', why: GT.nodeLabel(n) + ' 探測逾時', value: '逾時' });
      else if (l.state === 'ok' && l.value > 0) out.push({ rank: l.value >= 5 ? 2 : 4, level: l.value >= 5 ? 'bad' : 'loss', why: GT.nodeLabel(n) + ' 封包遺失', value: GT.probeText(l, '%') });
    });
    return out;
  };

  // A percentage readout for GT.setMeter: the figure with its unit set smaller after it.
  GT.pctNode = function () { return GT.el('b', { class: 'v' }, [GT.el('span'), GT.el('small', { text: '%' })]); };
  // Percentage readout plus its tick meter; value and fill pick up the warn/bad level together.
  GT.setMeter = function (valNode, barNode, pct) {
    var lv = GT.level(pct);
    GT.setText(valNode.firstChild, pct.toFixed(1));
    valNode.classList.toggle('warn', lv === 'warn');
    valNode.classList.toggle('bad', lv === 'bad');
    var wv = pct.toFixed(1) + '%';
    if (barNode.style.width !== wv) barNode.style.width = wv;
    if (barNode.className !== lv) barNode.className = lv;
  };

  GT.tagsOf = function (s) {
    return String(s.tags || '').split(',').map(function (t) { return t.trim(); }).filter(Boolean);
  };

  var OS_MAP = [
    ['os-alma.svg', ['alma']], ['os-alpine.webp', ['alpine']], ['os-centos.svg', ['centos']],
    ['os-debian.svg', ['debian']], ['os-ubuntu.svg', ['ubuntu', 'elementary']],
    ['os-macos.svg', ['macos', 'mac os', 'darwin', 'os x']],
    ['os-windows.svg', ['windows', 'win32', 'win64', 'win10', 'win11', 'microsoft']],
    ['os-arch.svg', ['arch']], ['os-kail.svg', ['kali', 'kail']], ['os-istore.png', ['istore']],
    ['os-openwrt.svg', ['openwrt', 'immortal', 'qwrt', 'kwrt']], ['os-nix.svg', ['nix']],
    ['os-rocky.svg', ['rocky']], ['os-fedora.svg', ['fedora']], ['os-openSUSE.svg', ['suse']],
    ['os-gentoo.svg', ['gentoo']], ['os-redhat.svg', ['redhat', 'rhel', 'red hat']],
    ['os-mint.svg', ['mint']], ['os-manjaro-.svg', ['manjaro']], ['os-armbian.png', ['armbian', 'armbox']],
    ['os-synology.ico', ['synology', 'dsm']], ['os-proxmox.ico', ['proxmox', 'pve']],
    ['os-alibaba.svg', ['alibaba', 'aliyun', 'alinux', 'anolis']], ['os-opencloud.svg', ['opencloud']],
    ['os-oracle.svg', ['oracle']]
  ];
  GT.osIcon = function (os) {
    var s = String(os || '').toLowerCase();
    if (!s) return '';
    for (var i = 0; i < OS_MAP.length; i++) {
      for (var j = 0; j < OS_MAP[i][1].length; j++) {
        if (s.indexOf(OS_MAP[i][1][j]) !== -1) return '/os-icons/' + OS_MAP[i][0];
      }
    }
    return '/os-icons/os-unknown.svg';
  };
  GT.regionOf = function (s) {
    var c = String(s.region || '').toUpperCase();
    return /^[A-Z]{2}$/.test(c) && c !== 'XX' ? c : '';
  };
  // Country names come from the browser's own locale data, so there is no name table to ship.
  var regionNames = null;
  GT.regionName = function (code) {
    if (regionNames === null) {
      try { regionNames = new Intl.DisplayNames(['zh-Hant-TW'], { type: 'region', style: 'short' }); } catch (e) { regionNames = false; }
    }
    var name = '';
    try { name = regionNames ? regionNames.of(code) : ''; } catch (e) { /* not a region code */ }
    return name || code;
  };
  GT.flagUrl = function (region) {
    var c = String(region || '').toLowerCase();
    if (c === 'tw') return '/assets/flags/tw.svg'; // upstream tw.svg is not the ROC flag, so ship our own
    return /^[a-z]{2}$/.test(c) && c !== 'xx' ? '/flags/' + c + '.svg' : '';
  };

  var CYCLES = { month: '月', quarter: '季', half_year: '半年', year: '年', two_years: '2 年', three_years: '3 年', four_years: '4 年', five_years: '5 年' };
  GT.priceText = function (s) {
    var p = String(s.price === undefined || s.price === null ? '' : s.price).trim();
    if (p === '') return '';
    if (p === '-1' || Number(p) === 0) return '免費';
    var cycle = CYCLES[s.billing_cycle] || '';
    return (s.currency || '') + p + (cycle ? ' / ' + cycle : '');
  };
  // Time left on the plan. Worth flagging from a week out, and more strongly once the date has passed.
  GT.expiry = function (s) {
    var d = String(s.expire_date || '').trim();
    var t = new Date(d).getTime();
    if (!d || !isFinite(t)) return null;
    var left = Math.ceil((t - Date.now()) / 86400000);
    return { date: d.slice(0, 10), days: left, left: left >= 0 ? '剩 ' + left + ' 天' : '已過期', level: left < 0 ? 'bad' : left <= 7 ? 'warn' : '' };
  };

  GT.trafficUsage = function (s) {
    var rx = GT.num(s.net_rx_monthly);
    var tx = GT.num(s.net_tx_monthly);
    var t = s.traffic_calc_type || 'total';
    if (t === 'dl') return rx;
    if (t === 'ul') return tx;
    if (t === 'max') return Math.max(rx, tx);
    return rx + tx;
  };

  var bases = null;
  GT.bases = function () {
    if (bases) return bases;
    var meta = document.querySelector('meta[name="apiBase"]');
    var list = meta && meta.content ? meta.content.split(',').map(function (x) { return x.trim().replace(/\/+$/, ''); }).filter(Boolean) : [];
    bases = list.length ? list : [w.location.origin];
    return bases;
  };
  GT.wsBase = function (base) {
    try {
      var u = new URL(base);
      return (u.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + u.host;
    } catch (e) {
      return (w.location.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + w.location.host;
    }
  };

  function buildHeaders(o) {
    var h = {};
    var jwt = GT.ls.get(STORE.jwt);
    if (o.auth !== false && jwt) h['Authorization'] = 'Bearer ' + jwt;
    if (o.turnstile !== false) {
      var tk = GT.ls.get(STORE.tsToken);
      if (tk) h['X-Turnstile-Token'] = tk;
    }
    if (o.turnstileVerified !== false) {
      var tv = GT.ls.get(STORE.tsVerified);
      if (tv) h['X-Turnstile-Verified'] = tv;
    }
    return h;
  }

  // Single request helper. Resolves {ok, status, data, error}; never reloads the page.
  GT.http = function (base, path, o) {
    o = o || {};
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = o.timeout && ctrl ? setTimeout(function () { ctrl.abort(); }, o.timeout) : null;
    var init = { method: o.method || 'GET', headers: buildHeaders(o), credentials: 'include' };
    if (ctrl) init.signal = ctrl.signal;
    if (o.body !== undefined) {
      init.body = JSON.stringify(o.body);
      init.headers['Content-Type'] = 'application/json';
    }
    return fetch(base + path, init).then(function (res) {
      if (timer) clearTimeout(timer);
      if (res.status === 401) {
        GT.ls.del(STORE.jwt);
        if (o.redirect401) w.location.assign(ADMIN_URL);
        return { ok: false, status: 401, error: '未授權' };
      }
      if (res.status === 403) {
        GT.ls.del(STORE.tsToken);
        GT.ls.del(STORE.tsVerified);
        return { ok: false, status: 403, error: '人機驗證未通過' };
      }
      return res.json().catch(function () { return null; }).then(function (data) {
        if (!res.ok) {
          return { ok: false, status: res.status, data: data, error: (data && (data.error || data.message)) || ('HTTP ' + res.status) };
        }
        if (data && data.turnstile_verified) {
          GT.ls.set(STORE.tsVerified, data.turnstile_verified);
          GT.ls.del(STORE.tsToken);
        }
        return { ok: true, status: res.status, data: data };
      });
    }, function (err) {
      if (timer) clearTimeout(timer);
      var timeout = err && err.name === 'AbortError';
      return { ok: false, status: 0, timeout: timeout, error: timeout ? '請求逾時' : ((err && err.message) || '網路錯誤') };
    });
  };

  GT.state = GT.state || { config: {}, servers: [], sysConfig: {}, stats: null, fetchedAt: 0 };

  // Fetch /api/config once. On timeout/403 drop cached Turnstile credentials and retry once without them.
  GT.loadConfig = function () {
    var base = GT.bases()[0];
    return GT.http(base, '/api/config', { timeout: REQUEST_TIMEOUT_MS }).then(function (r) {
      if (!r.ok && (r.timeout || r.status === 403)) {
        GT.ls.del(STORE.tsToken);
        GT.ls.del(STORE.tsVerified);
        return GT.http(base, '/api/config', { timeout: REQUEST_TIMEOUT_MS, turnstile: false, turnstileVerified: false });
      }
      return r;
    }).then(function (r) {
      if (!r.ok || !r.data) throw new Error('無法載入站台設定：' + (r.error || '回應為空'));
      GT.state.config = r.data;
      return r.data;
    });
  };

  function loadTurnstileScript() {
    if (w.turnstile) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js';
      s.async = true;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('無法載入人機驗證元件')); };
      document.head.appendChild(s);
    });
  }

  // Render the Turnstile widget inside the given container and resolve once the server reports verified.
  GT.verifyTurnstile = function (container, siteKey) {
    return loadTurnstileScript().then(function () {
      return new Promise(function (resolve, reject) {
        w.turnstile.render(container, {
          sitekey: siteKey,
          callback: function (token) {
            GT.ls.set(STORE.tsToken, token);
            GT.http(GT.bases()[0], '/api/config', { auth: false, timeout: REQUEST_TIMEOUT_MS }).then(function (r) {
              if (r.ok && r.data && r.data.verified === true) {
                GT.state.config = r.data;
                resolve(r.data);
              } else {
                reject(new Error('人機驗證未通過'));
              }
            });
          },
          'error-callback': function () { reject(new Error('人機驗證發生錯誤')); },
          'expired-callback': function () { GT.ls.del(STORE.tsToken); }
        });
      });
    });
  };

  // opts: base, scope ('all' | serverId), ids (for 'all'), timeoutMinutes, onBatch(updates), onStatus(text), onTimeout().
  GT.Live = function (opts) {
    var ws = null;
    var manual = true;
    var tries = 0;
    var delay = RECONNECT_FIRST_MS;
    var retryTimer = null;
    var lifeTimer = null;
    var self = this;

    function status(t) { if (opts.onStatus) opts.onStatus(t); }
    function clearTimers() {
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      if (lifeTimer) { clearTimeout(lifeTimer); lifeTimer = null; }
    }

    function open() {
      var url;
      try {
        url = new URL(GT.wsBase(opts.base) + '/api/ws');
        url.searchParams.set('subscribe', opts.scope);
        var jwt = GT.ls.get(STORE.jwt);
        if (jwt && url.host !== w.location.host) url.searchParams.set('token', jwt);
        ws = new WebSocket(url.toString());
      } catch (e) {
        status('即時連線不可用');
        return;
      }
      var sock = ws;
      status('連線中');
      sock.addEventListener('open', function () {
        if (sock !== ws || manual) { try { sock.close(); } catch (e) { /* ignore */ } return; }
        tries = 0;
        delay = RECONNECT_FIRST_MS;
        if (opts.scope === 'all') {
          sock.send(JSON.stringify({ type: 'subscribe', scope: 'all', ids: opts.ids || [] }));
        }
        status('即時連線');
        var minutes = Number(opts.timeoutMinutes) || 0;
        if (minutes > 0) {
          lifeTimer = setTimeout(function () {
            if (sock !== ws) return;
            manual = true;
            try { sock.close(1000, 'lifetime'); } catch (e) { /* ignore */ }
            ws = null;
            status('連線已逾時');
            if (opts.onTimeout) opts.onTimeout();
          }, minutes * 60000);
        }
      });
      sock.addEventListener('message', function (ev) {
        if (sock !== ws) return;
        var msg = null;
        try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (msg && msg.type === 'batchUpdate' && Array.isArray(msg.updates)) opts.onBatch(msg.updates);
      });
      sock.addEventListener('close', function () {
        if (sock !== ws) return;
        ws = null;
        if (lifeTimer) { clearTimeout(lifeTimer); lifeTimer = null; }
        if (manual) return;
        scheduleRetry();
      });
      sock.addEventListener('error', function () {
        if (sock !== ws) return;
        try { sock.close(); } catch (e) { /* ignore */ }
      });
    }

    // Exponential backoff with a cap and a maximum attempt count.
    function scheduleRetry() {
      if (retryTimer) return;
      if (tries >= RECONNECT_MAX_TRIES) { status('已中斷'); return; }
      status('重新連線中');
      var d = delay;
      delay = Math.min(delay * 2, RECONNECT_MAX_MS);
      tries++;
      retryTimer = setTimeout(function () { retryTimer = null; if (!manual) open(); }, d);
    }

    self.start = function () {
      clearTimers();
      if (ws) { var old = ws; ws = null; try { old.close(); } catch (e) { /* ignore */ } }
      manual = false;
      tries = 0;
      delay = RECONNECT_FIRST_MS;
      open();
    };
    self.stop = function (label) {
      manual = true;
      clearTimers();
      if (ws) { var old = ws; ws = null; try { old.close(); } catch (e) { /* ignore */ } }
      if (label) status(label);
    };
    self.setIds = function (ids) { opts.ids = ids; };
    self.isActive = function () { return !manual; };
  };

})(window);
