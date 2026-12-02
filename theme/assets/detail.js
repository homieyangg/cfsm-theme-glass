/* Host page: current state readouts, host facts, latency per node, history charts. Reads the shared fleet state; only history is fetched here. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var HISTORY_TTL_MS = 300000;
  var DEFAULT_HOURS = 0.167;
  var STRIP_MAX_CELLS = 40;
  var LATENCY_CHART_H = 220;
  var LOSS_CHART_H = 132;
  var RANGES = [
    [0.167, '10 分鐘'], [0.5, '30 分鐘'], [1, '1 小時'], [6, '6 小時'], [12, '12 小時'],
    [24, '24 小時'], [48, '2 天'], [96, '4 天'], [168, '7 天']
  ];

  // History responses are kept for 5 minutes per host and range, across visits. While a 10-minute entry is alive the
  // shared live feed keeps extending it, so hopping between hosts neither refetches nor leaves a hole in the chart.
  var histCache = {};
  var openKey = ''; // the entry the visible view is drawing from; it is never dropped under it

  GT.store.on(function (type, changed, now) {
    if (type !== 'data') return;
    Object.keys(changed).forEach(function (id) {
      var key = id + '|' + DEFAULT_HOURS;
      var c = histCache[key];
      if (!c) return;
      if (key !== openKey && now - c.t >= HISTORY_TTL_MS) { delete histCache[key]; return; }
      var row = { timestamp: now };
      for (var k in changed[id]) row[k] = changed[id][k];
      c.rows.push(row);
      var cutoff = now - DEFAULT_HOURS * 3600000 - 60000;
      while (c.rows.length && c.rows[0].timestamp < cutoff) c.rows.shift();
    });
  });

  function pctFmt(v) { return (Number.isInteger(v) ? v : v.toFixed(1)) + '%'; }
  function msFmt(v) { return Math.round(v) + ' ms'; }
  function numFmt(v) { return Number.isInteger(v) ? String(v) : v.toFixed(2); }
  function intFmt(v) { return String(Math.round(v)); }
  function speedAxis(v) { return GT.fmtSpeed(v).replace('.0 ', ' '); }

  // Value extractors work on both REST history rows and merged live data.
  function probeVal(prefix, key) {
    return function (row) {
      var p = GT.probe(row[prefix + key]);
      return p.state === 'off' ? undefined : p.state === 'timeout' ? null : p.value;
    };
  }
  function field(name) { return function (r) { return r[name] === undefined ? undefined : GT.num(r[name]); }; }
  function loadAt(i) { return function (r) { return r.load_avg === undefined ? undefined : GT.parseLoad(r.load_avg)[i]; }; }
  function diskIo(name) { return function (r) { return r.disk && typeof r.disk === 'object' ? GT.num(r.disk[name]) : undefined; }; }

  function gpuSeries(srv, rows) {
    var count = 0;
    rows.forEach(function (r) { count = Math.max(count, GT.parseGpu(r.gpu_info).length); });
    var names = GT.parseGpu(srv.gpu_info);
    var out = [];
    for (var i = 0; i < count; i++) {
      out.push((function (idx) {
        return { name: (names[idx] && names[idx].name) || ('GPU ' + (idx + 1)), get: function (r) {
          var list = GT.parseGpu(r.gpu_info);
          if (!list[idx]) return undefined;
          var v = parseFloat(list[idx].info);
          return isFinite(v) ? v : null;
        } };
      })(i));
    }
    return out;
  }

  function chartDefs(srv, rows) {
    var has = function (fn) { return rows.some(function (r) { return fn(r) !== undefined; }); };
    var ramTotal = function (r) { return GT.num(r.ram_total) || GT.num(srv.ram_total); };
    var swapTotal = function (r) { return GT.num(r.swap_total) || GT.num(srv.swap_total); };
    var lat = [], loss = [];
    GT.NODES.forEach(function (n, i) {
      var pg = probeVal('ping_', n.key);
      var ls = probeVal('loss_', n.key);
      if (has(pg)) lat.push({ name: GT.nodeLabel(n), color: i, get: pg, timeoutLabel: '逾時' });
      if (has(ls)) loss.push({ name: GT.nodeLabel(n), color: i, get: ls, timeoutLabel: '逾時' });
    });
    var io = has(diskIo('read_bps'));
    var gpus = gpuSeries(srv, rows);
    // Latency and loss are per node, so their legends need the full width; they share one card above the grid.
    // Network speed closes the grid: when the last row is short it is the chart that gains most from stretching.
    return {
      wide: [
        lat.length ? { title: '延遲', fmt: msFmt, integer: true, height: LATENCY_CHART_H, series: lat } : null,
        loss.length ? { title: '封包遺失率', fmt: pctFmt, yFloor: 4, height: LOSS_CHART_H, series: loss } : null
      ].filter(Boolean),
      grid: [
        { title: 'CPU 使用率', fmt: pctFmt, yMax: 100, area: true, series: [{ name: 'CPU', get: field('cpu') }] },
        { title: '記憶體使用率', fmt: pctFmt, yMax: 100, series: [
          { name: '記憶體', get: function (r) { var t = ramTotal(r); return r.ram_used === undefined || !t ? undefined : GT.num(r.ram_used) / t * 100; } },
          { name: 'Swap', get: function (r) { var t = swapTotal(r); return r.swap_used === undefined || !t ? undefined : GT.num(r.swap_used) / t * 100; } }
        ] },
        { title: '平均負載', fmt: numFmt, series: [{ name: '1 分', get: loadAt(0) }, { name: '5 分', get: loadAt(1) }, { name: '15 分', get: loadAt(2) }] },
        gpus.length ? { title: 'GPU 使用率', fmt: pctFmt, yMax: 100, series: gpus } : null,
        io ? { title: '磁碟 IO', fmt: GT.fmtSpeed, fmtAxis: speedAxis, bytes: true, yFloor: 4096,
          series: [{ name: '讀取', get: diskIo('read_bps') }, { name: '寫入', get: diskIo('write_bps') }] } : null,
        { title: '連線數', fmt: intFmt, integer: true, yFloor: 4, series: [{ name: 'TCP', get: field('tcp_conn') }, { name: 'UDP', get: field('udp_conn') }] },
        { title: '處理程序', fmt: intFmt, integer: true, yFloor: 4, series: [{ name: '處理程序', get: field('processes') }] },
        { title: '網路速度', fmt: GT.fmtSpeed, fmtAxis: speedAxis, bytes: true, yFloor: 4096,
          series: [{ name: '下載', get: field('net_in_speed') }, { name: '上傳', get: field('net_out_speed') }] }
      ].filter(Boolean)
    };
  }

  function seriesFor(def, rows) {
    var out = [];
    def.series.forEach(function (s) {
      var pts = [];
      rows.forEach(function (r) {
        var v = s.get(r);
        if (v !== undefined) pts.push([r.timestamp, v]);
      });
      if (pts.length) out.push({ name: s.name, color: s.color, timeoutLabel: s.timeoutLabel, points: pts });
    });
    return out;
  }

  function kpi(label) {
    var r = { val: GT.pctNode(), bar: el('i'), sub: el('div', { class: 'ft' }) };
    r.el = el('div', { class: 'sum' }, [el('div', { class: 'k', text: label }), el('div', { class: 'big' }, [r.val]), el('div', { class: 'bar' }, [r.bar]), r.sub]);
    return r;
  }

  function section(title, child, extra) {
    return el('section', { class: 'band row' }, [el('div', { class: 'bh' }, [el('h2', { class: 'k', text: title }), extra || null]), child]);
  }

  GT.views = GT.views || {};
  GT.views.detail = function (head, body, id) {
    var st = GT.state;
    var destroyed = false;
    var hours = DEFAULT_HOURS;
    var rows = [];
    var charts = [];
    var reqSeq = 0;
    var titleBase = document.title;
    var srv = st.byId && st.byId[id];

    head.appendChild(el('a', { class: 'back', href: '#/', text: '‹ 總覽' }));
    if (!srv) {
      head.appendChild(el('h1', { class: 'ph-title', text: '找不到這台主機' }));
      head.appendChild(el('p', { class: 'ph-sub' }, [el('a', { class: 'ul', href: '#/', text: '回到總覽' })]));
      return { update: function () {}, reload: function () {}, destroy: function () { head.textContent = ''; body.textContent = ''; } };
    }

    var flag = el('img', { class: 'flag big', alt: '', hidden: true });
    var name = el('span', { class: 'ph-name' });
    var osIcon = el('img', { class: 'osi', alt: '', hidden: true });
    var sub = { st: el('span', { class: 'st' }, [el('i'), el('span')]), os: el('span', { class: 'os' }, [osIcon, el('span')]), up: el('span') };
    head.appendChild(el('h1', { class: 'ph-title' }, [flag, name]));
    head.appendChild(el('p', { class: 'ph-sub sep' }, [sub.st, sub.os, sub.up]));

    var k = { cpu: kpi('CPU'), ram: kpi('記憶體'), disk: kpi('磁碟') };
    var net = { up: el('b'), down: el('b'), sub: el('div', { class: 'ft' }) };
    var netEl = el('div', { class: 'sum' }, [
      el('div', { class: 'k', text: '網路' }),
      el('div', { class: 'kpi-n num' }, [el('span', {}, [el('i', { text: '↑' }), net.up]), el('span', {}, [el('i', { text: '↓' }), net.down])]),
      net.sub
    ]);
    var sysBox = el('div', { class: 'facts' });
    var infoBox = el('div', { class: 'facts' });
    var latBox = el('div', { class: 'ltiles' });
    var latSec = section('延遲', latBox, GT.keys(el('div', { class: 'keys' }), GT.latKeys()));
    var rangeBox = el('div', { class: 'seg scroll', role: 'group', 'aria-label': '時間範圍' });
    var noteBox = el('div', { class: 'note', hidden: true });
    var wideBox = el('div', { class: 'chart-card wide', hidden: true });
    var chartBox = el('div', { class: 'charts' });
    var histBox = el('div', { class: 'hist' }, [noteBox, wideBox, chartBox]);

    body.appendChild(el('div', { class: 'summary kpis row' }, [k.cpu.el, k.ram.el, k.disk.el, netEl]));
    body.appendChild(el('div', { class: 'cols' }, [section('系統', sysBox), section('網路與費用', infoBox)]));
    body.appendChild(latSec);
    body.appendChild(section('歷史', histBox, rangeBox));

    RANGES.forEach(function (r) {
      var b = el('button', { type: 'button', 'data-h': String(r[0]), text: r[1] });
      b.addEventListener('click', function () { setRange(r[0]); });
      rangeBox.appendChild(b);
    });
    function markRange() {
      Array.prototype.forEach.call(rangeBox.children, function (b) {
        b.setAttribute('aria-pressed', Number(b.getAttribute('data-h')) === hours ? 'true' : 'false');
      });
    }

    function renderHead(now) {
      var online = GT.isOnline(srv, now);
      var f = GT.flagUrl(srv.region);
      var icon = GT.osIcon(srv.os);
      if (f && flag.getAttribute('src') !== f) flag.setAttribute('src', f);
      flag.hidden = !f;
      if (icon && osIcon.getAttribute('src') !== icon) osIcon.setAttribute('src', icon);
      osIcon.hidden = !icon;
      GT.setText(name, srv.name || '-');
      GT.setText(sub.st.lastChild, online ? '線上' : '離線 · 最後回報 ' + GT.fmtAgo(srv.last_updated, now));
      sub.st.className = online ? 'st ok' : 'st off';
      body.classList.toggle('stale', !online);
      GT.setText(sub.os.lastChild, [srv.os, srv.arch].filter(Boolean).join(' · '));
      GT.setText(sub.up, online && GT.bootMs(srv.boot_time) ? '已運作 ' + GT.fmtUptime(srv.boot_time, now) : '');
      document.title = (srv.name || '') + ' · ' + titleBase;
    }

    function renderKpis() {
      var u = GT.usage(srv);
      var cores = GT.num(srv.cpu_cores);
      GT.setMeter(k.cpu.val, k.cpu.bar, u.cpu);
      GT.setText(k.cpu.sub, [cores ? cores + ' 核' : '', srv.load_avg ? '負載 ' + GT.parseLoad(srv.load_avg)[0].toFixed(2) : ''].filter(Boolean).join(' · '));
      GT.setMeter(k.ram.val, k.ram.bar, u.ram);
      GT.setText(k.ram.sub, GT.num(srv.ram_total) > 0 ? GT.fmtPair(srv.ram_used, srv.ram_total) : '');
      GT.setMeter(k.disk.val, k.disk.bar, u.disk);
      GT.setText(k.disk.sub, GT.num(srv.disk_total) > 0 ? GT.fmtPair(srv.disk_used, srv.disk_total) : '');
      GT.setText(net.up, GT.fmtSpeed(srv.net_out_speed));
      GT.setText(net.down, GT.fmtSpeed(srv.net_in_speed));
      GT.setText(net.sub, '本月 ' + GT.fmtBytes(GT.trafficUsage(srv)));
    }

    function buildLatency(nodes) {
      var cells = Math.min(STRIP_MAX_CELLS, GT.num(((st.config || {}).latency_window || {}).points) || 20);
      latBox.textContent = '';
      latBox._rows = nodes.map(function (n) {
        var r = { node: n, strip: GT.strip(cells), val: el('b'), unit: el('small'), loss: el('span', { class: 'll' }) };
        latBox.appendChild(el('div', { class: 'ltile' }, [
          el('div', { class: 'lt-h' }, [el('span', { text: GT.nodeLabel(n) }), r.loss]), el('div', { class: 'lt-v num' }, [r.val, r.unit]), r.strip.el
        ]));
        return r;
      });
    }

    function renderLatency() {
      var nodes = GT.NODES.filter(function (n) { return GT.nodeHas(srv, n); });
      var sig = nodes.map(function (n) { return n.key; }).join(',');
      if (latBox._sig !== sig) { latBox._sig = sig; buildLatency(nodes); }
      latSec.hidden = !nodes.length;
      latBox._rows.forEach(function (r) {
        var p = GT.probe(srv['ping_' + r.node.key]);
        var l = GT.probe(srv['loss_' + r.node.key]);
        GT.setText(r.val, GT.probeText(p, ''));
        GT.setText(r.unit, p.state === 'ok' ? 'ms' : '');
        r.val.className = GT.latLevel(p);
        GT.setText(r.loss, GT.lossText(p, l));
        r.loss.className = 'll ' + GT.lossLevel(l);
        r.strip.set(srv.ping, srv.loss, r.node.key);
      });
    }

    function renderFacts() {
      var sc = st.sysConfig || {};
      var sw = GT.num(srv.swap_total);
      var io = srv.disk && typeof srv.disk === 'object' ? srv.disk : null;
      var boot = GT.bootMs(srv.boot_time);
      GT.syncRows(sysBox, [
        ['處理器', [srv.cpu_info, GT.num(srv.cpu_cores) ? GT.num(srv.cpu_cores) + ' 核' : ''].filter(Boolean).join(' · '), '', 'w2'],
        ['核心版本', srv.kernel_version],
        ['開機時間', boot ? GT.fmtDateTime(boot) : ''],
        ['平均負載', srv.load_avg || '--'],
        ['處理程序', String(GT.num(srv.processes))],
        ['連線數', 'TCP ' + GT.num(srv.tcp_conn) + ' · UDP ' + GT.num(srv.udp_conn)],
        sw ? ['Swap', GT.fmtPair(srv.swap_used, sw) + '（' + GT.fmtPct(GT.num(srv.swap_used) / sw * 100, 1) + '）'] : null,
        io ? ['磁碟讀寫', '讀 ' + GT.fmtSpeed(io.read_bps) + ' · 寫 ' + GT.fmtSpeed(io.write_bps), '', 'w2'] : null,
        io ? ['磁碟 IOPS', GT.num(io.read_iops) + ' / ' + GT.num(io.write_iops) + ' · 使用率 ' + GT.fmtPct(io.util, 1)] : null
      ].concat(GT.parseGpu(srv.gpu_info).map(function (g, i) {
        var v = parseFloat(g.info);
        return ['GPU ' + (i + 1), (g.name || g.id || 'GPU') + (isFinite(v) ? ' · ' + pctFmt(v) : '')];
      })), 'fact');

      var limit = GT.num(srv.traffic_limit) * 1073741824;
      var used = GT.trafficUsage(srv);
      var quota = limit > 0 && sc.show_tf !== false ? used / limit * 100 : -1;
      var price = sc.show_price === true ? GT.priceText(srv) : '';
      var exp = sc.show_expire === true ? GT.expiry(srv) : null;
      GT.syncRows(infoBox, [
        ['本月流量', '↑ ' + GT.fmtBytes(srv.net_tx_monthly) + ' · ↓ ' + GT.fmtBytes(srv.net_rx_monthly), '', 'w2'],
        quota >= 0 ? ['流量額度', GT.fmtBytes(used) + ' / ' + GT.fmtBytes(limit) + '（' + GT.fmtPct(quota, 1) + '）', GT.level(quota), 'w2'] : null,
        ['累計流量', '↑ ' + GT.fmtBytes(srv.net_tx) + ' · ↓ ' + GT.fmtBytes(srv.net_rx), '', 'w2'],
        ['地區', srv.region && String(srv.region).toLowerCase() !== 'xx' ? String(srv.region).toUpperCase() : ''],
        ['網路', [srv.ip_v4 === '1' ? 'IPv4' : '', srv.ip_v6 === '1' ? 'IPv6' : ''].filter(Boolean).join(' / ')],
        ['群組', srv.server_group],
        ['標籤', GT.tagsOf(srv).join('、')],
        ['費用', price ? price + (srv.auto_renewal === '1' && price !== '免費' ? '（自動續費）' : '') : '', '', 'w2'],
        ['到期日', exp ? exp.date + '（' + exp.left + '）' : '', exp ? exp.level : '', 'w2']
      ], 'fact');
    }

    function renderAll(now) {
      renderHead(now);
      renderKpis();
      renderLatency();
      renderFacts();
    }

    function addChart(holder, d) {
      charts.push({ def: d, chart: new GT.Chart(holder, {
        title: d.title, series: seriesFor(d, rows), fmt: d.fmt, fmtAxis: d.fmtAxis, yMax: d.yMax, yFloor: d.yFloor,
        bytes: d.bytes, integer: d.integer, area: d.area, height: d.height, hours: hours
      }) });
    }

    function buildCharts() {
      charts.forEach(function (c) { c.chart.destroy(); });
      charts = [];
      chartBox.textContent = '';
      var defs = chartDefs(srv, rows);
      var hasData = function (d) { return seriesFor(d, rows).length > 0; };
      var wide = defs.wide.filter(hasData);
      wideBox.textContent = '';
      wideBox.hidden = !wide.length;
      wide.forEach(function (d) {
        var holder = el('div');
        wideBox.appendChild(holder);
        addChart(holder, d);
      });
      defs.grid.filter(hasData).forEach(function (d) {
        var holder = el('div', { class: 'chart-card' });
        chartBox.appendChild(holder);
        addChart(holder, d);
      });
      noteBox.hidden = charts.length > 0;
      if (!charts.length) noteBox.textContent = '此時間範圍尚無歷史資料。';
    }

    function normRows(list) {
      return list.map(function (r) { r.timestamp = GT.normTs(r.timestamp); return r; })
        .filter(function (r) { return r.timestamp; })
        .sort(function (a, b) { return a.timestamp - b.timestamp; });
    }

    function fetchHistory(h) {
      var key = id + '|' + h;
      var c = histCache[key];
      if (c && Date.now() - c.t < HISTORY_TTL_MS) return Promise.resolve(c.rows);
      var base = GT.bases()[srv._b || 0];
      return GT.http(base, '/api/history/all?id=' + encodeURIComponent(id) + '&hours=' + h, {}).then(function (r) {
        if (!r.ok) {
          var e = new Error(r.status === 401 ? '超過 24 小時的歷史資料需要登入管理後台。' :
            (r.data && r.data.message === 'databaseUpgradeRequired') ? '資料庫需要升級，請管理員進入後台執行升級。' : '歷史資料載入失敗：' + r.error);
          e.status = r.status;
          throw e;
        }
        histCache[key] = { t: Date.now(), rows: normRows(Array.isArray(r.data) ? r.data : []) };
        return histCache[key].rows;
      });
    }

    // Only called for the initial 10-minute range and when the user picks another one.
    function setRange(h) {
      if (h === hours && charts.length) return;
      var seq = ++reqSeq;
      noteBox.hidden = true;
      histBox.classList.add('busy');
      fetchHistory(h).then(function (list) {
        if (destroyed || seq !== reqSeq) return;
        hours = h;
        rows = list;
        openKey = id + '|' + h;
        markRange();
        histBox.classList.remove('busy');
        buildCharts();
      }, function (err) {
        if (destroyed || seq !== reqSeq) return;
        histBox.classList.remove('busy');
        noteBox.hidden = false;
        noteBox.textContent = '';
        noteBox.appendChild(el('span', { text: err.message }));
        if (err.status === 401) noteBox.appendChild(el('a', { class: 'ul', href: GT.ADMIN_URL, text: '前往登入' }));
      });
    }

    // The 10-minute rows are extended by the cache listener above; longer ranges stay as fetched.
    function redrawLive() {
      if (hours !== DEFAULT_HOURS) return;
      charts.forEach(function (c) { c.chart.set({ series: seriesFor(c.def, rows), hours: hours }); });
    }

    markRange();
    renderAll(Date.now());
    setRange(DEFAULT_HOURS);

    return {
      update: function (changed, now) {
        if (changed && !changed[id]) return;
        if (changed) redrawLive();
        renderAll(now);
      },
      // The list was refetched, so the host object behind this view was replaced.
      reload: function () {
        var next = st.byId && st.byId[id];
        if (!next) return;
        srv = next;
        renderAll(Date.now());
      },
      destroy: function () {
        destroyed = true;
        openKey = '';
        body.classList.remove('stale');
        charts.forEach(function (c) { c.chart.destroy(); });
        document.title = titleBase;
        head.textContent = '';
        body.textContent = '';
      }
    };
  };
})(window);
