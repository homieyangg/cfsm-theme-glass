/* Detail page: server info, current metrics, history charts, live append for the 10-minute range. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var FLUSH_MS = 1000;
  var TICK_MS = 15000;
  var HISTORY_TTL_MS = 300000;
  var DEFAULT_HOURS = 0.167;
  var RANGES = [
    [0.167, '10 分鐘'], [0.5, '30 分鐘'], [1, '1 小時'], [6, '6 小時'], [12, '12 小時'],
    [24, '24 小時'], [48, '2 天'], [96, '4 天'], [168, '7 天']
  ];

  function pctFmt(v) { return (Number.isInteger(v) ? v : v.toFixed(1)) + '%'; }
  function msFmt(v) { return Math.round(v) + ' ms'; }
  function numFmt(v) { return Number.isInteger(v) ? String(v) : v.toFixed(2); }

  // Value extractors work on both REST history rows and merged live data.
  function probeVal(prefix, key) {
    return function (row) {
      var p = GT.probe(row[prefix + key]);
      return p.state === 'off' ? undefined : p.state === 'timeout' ? null : p.value;
    };
  }

  function chartDefs(srv, rows) {
    var has = function (fn) { return rows.some(function (r) { var v = fn(r); return v !== undefined; }); };
    var defs = [];
    var ramTotal = function (r) { return GT.num(r.ram_total) || GT.num(srv.ram_total); };
    var swapTotal = function (r) { return GT.num(r.swap_total) || GT.num(srv.swap_total); };

    defs.push({ id: 'cpu', title: 'CPU 使用率', fmt: pctFmt, yMax: 100, area: true,
      series: [{ name: 'CPU', get: function (r) { return r.cpu === undefined ? undefined : GT.num(r.cpu); } }] });
    defs.push({ id: 'mem', title: '記憶體使用率', fmt: pctFmt, yMax: 100,
      series: [
        { name: '記憶體', get: function (r) { var t = ramTotal(r); return r.ram_used === undefined || !t ? undefined : GT.num(r.ram_used) / t * 100; } },
        { name: 'Swap', get: function (r) { var t = swapTotal(r); return r.swap_used === undefined || !t ? undefined : GT.num(r.swap_used) / t * 100; } }
      ] });
    defs.push({ id: 'net', title: '網路速度', fmt: GT.fmtSpeed,
      series: [
        { name: '下載', get: function (r) { return r.net_in_speed === undefined ? undefined : GT.num(r.net_in_speed); } },
        { name: '上傳', get: function (r) { return r.net_out_speed === undefined ? undefined : GT.num(r.net_out_speed); } }
      ] });
    if (has(function (r) { return r.disk && typeof r.disk === 'object' ? 1 : undefined; })) {
      defs.push({ id: 'dio', title: '磁碟 IO', fmt: GT.fmtSpeed,
        series: [
          { name: '讀取', get: function (r) { return r.disk && typeof r.disk === 'object' ? GT.num(r.disk.read_bps) : undefined; } },
          { name: '寫入', get: function (r) { return r.disk && typeof r.disk === 'object' ? GT.num(r.disk.write_bps) : undefined; } }
        ] });
    }
    defs.push({ id: 'load', title: '平均負載', fmt: numFmt,
      series: [
        { name: '1 分', get: function (r) { return r.load_avg === undefined ? undefined : GT.parseLoad(r.load_avg)[0]; } },
        { name: '5 分', get: function (r) { return r.load_avg === undefined ? undefined : GT.parseLoad(r.load_avg)[1]; } },
        { name: '15 分', get: function (r) { return r.load_avg === undefined ? undefined : GT.parseLoad(r.load_avg)[2]; } }
      ] });
    defs.push({ id: 'conn', title: '連線數', fmt: function (v) { return String(Math.round(v)); },
      series: [
        { name: 'TCP', get: function (r) { return r.tcp_conn === undefined ? undefined : GT.num(r.tcp_conn); } },
        { name: 'UDP', get: function (r) { return r.udp_conn === undefined ? undefined : GT.num(r.udp_conn); } }
      ] });
    defs.push({ id: 'proc', title: '處理程序', fmt: function (v) { return String(Math.round(v)); }, area: true,
      series: [{ name: '處理程序', get: function (r) { return r.processes === undefined ? undefined : GT.num(r.processes); } }] });

    var gpuCount = 0;
    rows.forEach(function (r) { gpuCount = Math.max(gpuCount, GT.parseGpu(r.gpu_info).length); });
    if (gpuCount) {
      var gs = [];
      var gpuNames = GT.parseGpu(srv.gpu_info);
      for (var gi = 0; gi < gpuCount; gi++) {
        gs.push((function (idx) {
          return { name: (gpuNames[idx] && gpuNames[idx].name) || ('GPU ' + (idx + 1)), get: function (r) {
            var list = GT.parseGpu(r.gpu_info);
            if (!list[idx]) return undefined;
            var v = parseFloat(list[idx].info);
            return isFinite(v) ? v : null;
          } };
        })(gi));
      }
      defs.push({ id: 'gpu', title: 'GPU 使用率', fmt: pctFmt, yMax: 100, series: gs });
    }

    var lat = [], loss = [];
    GT.NODES.forEach(function (n, i) {
      var pg = probeVal('ping_', n.key);
      var ls = probeVal('loss_', n.key);
      if (has(pg)) lat.push({ name: GT.nodeLabel(n), color: i, get: pg, timeoutLabel: '逾時' });
      if (has(ls)) loss.push({ name: GT.nodeLabel(n), color: i, get: ls, timeoutLabel: '逾時' });
    });
    if (lat.length) defs.push({ id: 'lat', title: '延遲', fmt: msFmt, series: lat, wide: true });
    if (loss.length) defs.push({ id: 'loss', title: '封包遺失率', fmt: pctFmt, series: loss, wide: true });
    return defs;
  }

  function seriesFor(def, rows) {
    var out = [];
    def.series.forEach(function (s) {
      var pts = [];
      rows.forEach(function (r) {
        var v = s.get(r);
        if (v !== undefined) pts.push([r.timestamp, v]);
      });
      if (pts.length || s.timeoutLabel) out.push({ name: s.name, color: s.color, timeoutLabel: s.timeoutLabel, points: pts });
    });
    return out.filter(function (s) { return s.points.length; });
  }

  GT.pages = GT.pages || {};
  GT.pages.detail = function (root, id) {
    var st = GT.state;
    var destroyed = false;
    var paused = false;
    var timedOut = false;
    var srv = null;
    var base = null;
    var hours = DEFAULT_HOURS;
    var rows = [];
    var charts = [];
    var live = null;
    var pending = null;
    var cache = {};
    var tickTimer = null;
    var reqSeq = 0;

    var titleBase = document.title;
    var back = el('a', { class: 'back', href: '#/', text: '← 返回' });
    var head = el('section', { class: 'card host' });
    var infoBox = el('section', { class: 'card info' });
    var metricBox = el('section', { class: 'card metrics' });
    var rangeBox = el('div', { class: 'ranges', role: 'tablist' });
    var noteBox = el('div', { class: 'notice', hidden: true });
    var chartBox = el('section', { class: 'charts' });
    var liveText = el('span', { class: 'live-text' });
    var banner = el('div', { class: 'notice', hidden: true });
    [el('div', { class: 'crumb' }, [back]), head, banner, infoBox, metricBox,
      el('div', { class: 'range-row' }, [el('h2', { class: 'sec', text: '歷史曲線' }), rangeBox]),
      noteBox, chartBox, el('div', { class: 'live-line' }, [liveText])].forEach(function (n) { root.appendChild(n); });
    root.classList.add('detail');
    head.appendChild(el('div', { class: 'srv-name', text: '載入中…' }));

    RANGES.forEach(function (r) {
      var b = el('button', { class: 'rng', type: 'button', 'data-h': String(r[0]), text: r[1] });
      b.addEventListener('click', function () { setRange(r[0]); });
      rangeBox.appendChild(b);
    });
    function markRange() {
      Array.prototype.forEach.call(rangeBox.children, function (b) {
        b.classList.toggle('on', Number(b.getAttribute('data-h')) === hours);
      });
    }
    markRange();

    /* ---- render server info + metrics ---- */
    function kv(label, value) {
      if (value === '' || value === null || value === undefined) return null;
      return el('div', { class: 'row' }, [el('span', { class: 'k', text: label }), el('span', { class: 'v', text: String(value) })]);
    }

    function renderHead(now) {
      var online = GT.isOnline(srv, now);
      var flag = GT.flagUrl(srv.region);
      var icon = GT.osIcon(srv.os);
      head.textContent = '';
      head.appendChild(el('div', { class: 'srv-head' }, [
        flag ? el('img', { class: 'flag', src: flag, alt: '' }) : null,
        el('h1', { class: 'srv-name', text: srv.name || '-' }),
        el('span', { class: 'st ' + (online ? 'on' : 'off') }, [el('i', { class: 'dot' }), el('span', { text: online ? '在線' : '離線' })])
      ]));
      head.appendChild(el('div', { class: 'srv-sub' }, [
        icon ? el('img', { class: 'osi', src: icon, alt: '' }) : null,
        el('span', { text: srv.os || '--' }),
        el('span', { class: 'sep', text: '·' }),
        el('span', { text: '最後回報 ' + (GT.normTs(srv.last_updated) ? GT.fmtTime(GT.normTs(srv.last_updated)) : '--') })
      ]));
    }

    function renderInfo(now) {
      var sc = st.sysConfig || {};
      var gpus = GT.parseGpu(srv.gpu_info).map(function (g) { return g.name || g.id || 'GPU'; }).join(' / ');
      var ip = [srv.ip_v4 === '1' ? 'IPv4' : '', srv.ip_v6 === '1' ? 'IPv6' : ''].filter(Boolean).join(' / ');
      var limit = GT.num(srv.traffic_limit);
      var rows2 = [
        kv('系統', srv.os), kv('架構', srv.arch), kv('核心版本', srv.kernel_version),
        kv('CPU', [srv.cpu_info, GT.num(srv.cpu_cores) ? GT.num(srv.cpu_cores) + ' 核' : ''].filter(Boolean).join(' · ')),
        kv('GPU', gpus), kv('運作時間', GT.fmtUptime(srv.boot_time, now)),
        kv('開機時間', GT.bootMs(srv.boot_time) ? GT.fmtDateTime(GT.bootMs(srv.boot_time)) : ''),
        kv('地區', srv.region && srv.region !== 'xx' ? String(srv.region).toUpperCase() : ''),
        kv('網路', ip), kv('群組', srv.server_group), kv('標籤', srv.tags),
        kv('流量方案', limit > 0 ? GT.fmtBytes(limit * 1073741824) : ''),
        // Price and expiry follow the site switches; unknown (direct visit) means hidden.
        sc.show_price === true ? kv('價格', GT.priceText(srv) + (srv.auto_renewal === '1' && GT.priceText(srv) ? '（自動續費）' : '')) : null,
        sc.show_expire === true ? kv('到期日', GT.expireText(srv)) : null
      ].filter(Boolean);
      infoBox.textContent = '';
      infoBox.appendChild(el('h2', { class: 'sec', text: '主機資訊' }));
      infoBox.appendChild(el('div', { class: 'rows' }, rows2));
    }

    function tile(label, value, sub) {
      return el('div', { class: 'tile' }, [
        el('span', { class: 'k', text: label }),
        el('b', { class: 'num', text: value }),
        sub ? el('span', { class: 'sub', text: sub }) : null
      ]);
    }

    function renderMetrics() {
      var rt = GT.num(srv.ram_total), dt = GT.num(srv.disk_total), sw = GT.num(srv.swap_total);
      var tiles = [
        tile('CPU', GT.fmtPct(srv.cpu), GT.num(srv.cpu_cores) ? GT.num(srv.cpu_cores) + ' 核' : ''),
        tile('記憶體', rt ? GT.fmtPct(GT.num(srv.ram_used) / rt * 100) : '--', rt ? GT.fmtMb(srv.ram_used) + ' / ' + GT.fmtMb(rt) : ''),
        sw ? tile('Swap', GT.fmtPct(GT.num(srv.swap_used) / sw * 100), GT.fmtMb(srv.swap_used) + ' / ' + GT.fmtMb(sw)) : null,
        tile('磁碟', dt ? GT.fmtPct(GT.num(srv.disk_used) / dt * 100) : '--', dt ? GT.fmtMb(srv.disk_used) + ' / ' + GT.fmtMb(dt) : ''),
        tile('下載', GT.fmtSpeed(srv.net_in_speed)),
        tile('上傳', GT.fmtSpeed(srv.net_out_speed)),
        tile('本月流量', GT.fmtBytes(GT.num(srv.net_rx_monthly) + GT.num(srv.net_tx_monthly)),
          '下載 ' + GT.fmtBytes(srv.net_rx_monthly) + ' · 上傳 ' + GT.fmtBytes(srv.net_tx_monthly)),
        tile('累計流量', GT.fmtBytes(GT.num(srv.net_rx) + GT.num(srv.net_tx)),
          '下載 ' + GT.fmtBytes(srv.net_rx) + ' · 上傳 ' + GT.fmtBytes(srv.net_tx)),
        tile('平均負載', srv.load_avg || '--'),
        tile('處理程序', String(GT.num(srv.processes)), 'TCP ' + GT.num(srv.tcp_conn) + ' · UDP ' + GT.num(srv.udp_conn))
      ];
      if (srv.disk && typeof srv.disk === 'object') {
        tiles.push(el('div', { class: 'tile' }, [
          el('span', { class: 'k', text: '磁碟 IO' }),
          el('b', { class: 'num sm', text: '讀 ' + GT.fmtSpeed(srv.disk.read_bps) }),
          el('b', { class: 'num sm', text: '寫 ' + GT.fmtSpeed(srv.disk.write_bps) }),
          el('span', { class: 'sub', text: 'IOPS ' + GT.num(srv.disk.read_iops) + ' / ' + GT.num(srv.disk.write_iops) + ' · 使用率 ' + GT.fmtPct(srv.disk.util) })
        ]));
      }
      var latRows = [];
      GT.NODES.forEach(function (n) {
        var p = GT.probe(srv['ping_' + n.key]);
        var l = GT.probe(srv['loss_' + n.key]);
        if (p.state === 'off' && l.state === 'off') return;
        latRows.push(el('div', { class: 'lat-line' }, [
          el('span', { class: 'ln', text: GT.nodeLabel(n) }),
          el('span', { class: 'lv' + (p.state === 'timeout' ? ' bad' : p.state === 'ok' && p.value >= 160 ? ' warn' : ''),
            text: p.state === 'ok' ? Math.round(p.value) + ' ms' : p.state === 'timeout' ? '逾時' : '--' }),
          el('span', { class: 'll' + (l.state === 'ok' && l.value > 0 ? ' warn' : ''),
            text: l.state === 'ok' ? '遺失 ' + pctFmt(l.value) : l.state === 'timeout' ? '遺失 逾時' : '' })
        ]));
      });
      metricBox.textContent = '';
      metricBox.appendChild(el('h2', { class: 'sec', text: '目前狀態' }));
      metricBox.appendChild(el('div', { class: 'tiles' }, tiles));
      if (latRows.length) {
        metricBox.appendChild(el('h2', { class: 'sec sub-sec', text: '延遲與封包遺失' }));
        metricBox.appendChild(el('div', { class: 'lat-lines' }, latRows));
      }
    }

    function renderAll() {
      var now = Date.now();
      renderHead(now);
      renderInfo(now);
      renderMetrics();
      document.title = (srv.name || '') + ' · ' + titleBase;
    }

    /* ---- history ---- */
    function buildCharts() {
      charts.forEach(function (c) { c.chart.destroy(); });
      charts = [];
      chartBox.textContent = '';
      var defs = chartDefs(srv, rows);
      defs.forEach(function (d) {
        var series = seriesFor(d, rows);
        if (!series.length) return;
        var holder = el('div', { class: 'card chart-card' + (d.wide ? ' wide' : '') });
        chartBox.appendChild(holder);
        var chart = new GT.Chart(holder, { title: d.title, series: series, fmt: d.fmt, yMax: d.yMax, area: d.area, hours: hours });
        charts.push({ def: d, chart: chart });
      });
      noteBox.hidden = charts.length > 0;
      if (!charts.length) noteBox.textContent = '此時間範圍尚無歷史資料。';
    }

    function refreshCharts() {
      charts.forEach(function (c) { c.chart.set({ series: seriesFor(c.def, rows), hours: hours }); });
    }

    function normRows(list) {
      return list.map(function (r) { r.timestamp = GT.normTs(r.timestamp); return r; })
        .filter(function (r) { return r.timestamp; })
        .sort(function (a, b) { return a.timestamp - b.timestamp; });
    }

    function fetchHistory(h) {
      var c = cache[h];
      if (c && Date.now() - c.t < HISTORY_TTL_MS) return Promise.resolve(c.rows);
      return GT.http(base, '/api/history/all?id=' + encodeURIComponent(id) + '&hours=' + h, {}).then(function (r) {
        if (!r.ok) {
          var e = new Error(r.status === 401 ? '超過 24 小時的歷史資料需要登入管理後台。' :
            (r.data && r.data.message === 'databaseUpgradeRequired') ? '資料庫需要升級，請管理員進入後台執行升級。' : '歷史資料載入失敗：' + r.error);
          e.status = r.status;
          throw e;
        }
        var list = normRows(Array.isArray(r.data) ? r.data : []);
        cache[h] = { t: Date.now(), rows: list };
        return list;
      });
    }

    function setRange(h) {
      if (h === hours && charts.length) return;
      var seq = ++reqSeq;
      noteBox.hidden = true;
      fetchHistory(h).then(function (list) {
        if (destroyed || seq !== reqSeq) return;
        hours = h;
        rows = list.slice();
        markRange();
        buildCharts();
      }, function (err) {
        if (destroyed || seq !== reqSeq) return;
        noteBox.hidden = false;
        noteBox.textContent = '';
        noteBox.appendChild(el('span', { text: err.message }));
        if (err.status === 401) noteBox.appendChild(el('a', { href: GT.ADMIN_URL, text: ' 前往登入' }));
      });
    }

    /* ---- live ---- */
    function trimRows() {
      if (hours !== DEFAULT_HOURS) return;
      var cutoff = Date.now() - hours * 3600000 - 60000;
      while (rows.length && rows[0].timestamp < cutoff) rows.shift();
    }

    var flush = GT.throttle(function () {
      if (destroyed || !pending) return;
      var data = pending;
      pending = null;
      var now = Date.now();
      GT.mergeInto(srv, data, now);
      // Append to the chart only for the default live range; other ranges stay as fetched.
      if (hours === DEFAULT_HOURS) {
        var row = { timestamp: now };
        for (var k in data) row[k] = data[k];
        rows.push(row);
        trimRows();
        refreshCharts();
      }
      renderAll();
    }, FLUSH_MS);

    function onBatch(updates) {
      updates.forEach(function (u) {
        if (u.serverId !== id) return;
        (u.samples || []).forEach(function (sm) {
          var d = sm && (sm.data || sm.payload || sm.metrics);
          if (!d) return;
          pending = pending || {};
          for (var k in d) if (d[k] !== undefined) pending[k] = d[k];
        });
      });
      flush();
    }

    function startLive() {
      stopLive();
      if (destroyed || paused || timedOut) return;
      live = new GT.Live({
        base: base, scope: id, timeoutMinutes: st.config.frontend_ws_timeout_minutes, onBatch: onBatch,
        onStatus: function (t) { GT.setText(liveText, t); },
        onTimeout: function () {
          timedOut = true;
          banner.hidden = false;
          banner.textContent = '';
          banner.appendChild(el('span', { text: '即時連線已達時限並中斷，是否繼續接收即時更新？' }));
          var b = el('button', { class: 'link', type: 'button', text: '繼續' });
          b.addEventListener('click', function () { timedOut = false; banner.hidden = true; startLive(); });
          banner.appendChild(b);
        }
      });
      live.start();
    }
    function stopLive(label) {
      if (live) { live.stop(); live = null; }
      if (label) GT.setText(liveText, label);
    }

    function fetchServer() {
      var order = [];
      var known = st.byId && st.byId[id];
      if (known && known._b !== undefined) order.push(known._b);
      GT.bases().forEach(function (b, i) { if (order.indexOf(i) === -1) order.push(i); });
      var tryNext = function (n) {
        var bi = order[n];
        return GT.http(GT.bases()[bi], '/api/server?id=' + encodeURIComponent(id), { redirect401: true }).then(function (r) {
          if (r.ok && r.data) { base = GT.bases()[bi]; return r.data; }
          if (n + 1 < order.length && r.status !== 401 && r.status !== 403) return tryNext(n + 1);
          var e = new Error(r.status === 404 ? '找不到這台伺服器。' : r.status === 403 ? '人機驗證已失效，請重新整理頁面後再試。' : '無法載入伺服器資料：' + r.error);
          e.status = r.status;
          throw e;
        });
      };
      return tryNext(0);
    }

    function showError(err) {
      head.textContent = '';
      var btn = el('button', { class: 'link', type: 'button', text: '重新整理' });
      btn.addEventListener('click', function () { w.location.reload(); });
      head.appendChild(el('div', { class: 'error' }, [el('span', { text: err.message }), btn]));
    }

    function tick() {
      if (destroyed) return;
      if (!paused && srv) renderAll();
      tickTimer = setTimeout(tick, TICK_MS);
    }

    // History must follow the snapshot because the snapshot resolves which API base owns this server.
    fetchServer().then(function (data) {
      if (destroyed) return;
      srv = data;
      renderAll();
      return fetchHistory(DEFAULT_HOURS).then(function (list) {
        if (destroyed) return;
        rows = list.slice();
        buildCharts();
      }, function (err) {
        if (destroyed) return;
        noteBox.hidden = false;
        noteBox.textContent = err.message;
      }).then(function () {
        if (destroyed) return;
        startLive();
        tickTimer = setTimeout(tick, TICK_MS);
      });
    }, function (err) { if (!destroyed) showError(err); });

    return {
      destroy: function () {
        destroyed = true;
        stopLive();
        flush.cancel();
        if (tickTimer) clearTimeout(tickTimer);
        charts.forEach(function (c) { c.chart.destroy(); });
        document.title = titleBase;
        root.classList.remove('detail');
        root.textContent = '';
      },
      pause: function () { paused = true; stopLive('已暫停（頁面隱藏）'); flush.cancel(); },
      // Refresh the snapshot once over REST, then reconnect.
      resume: function () {
        paused = false;
        if (timedOut || !srv) return;
        fetchServer().then(function (data) {
          if (destroyed || paused) return;
          srv = data;
          renderAll();
          startLive();
        }, function (err) { GT.setText(liveText, err.message); });
      }
    };
  };
})(window);
