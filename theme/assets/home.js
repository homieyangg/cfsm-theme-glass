/* Home page: totals, server cards, throttled live updates. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var FLUSH_MS = 1000;
  var TICK_MS = 15000;
  var STALE_MS = 300000;

  var STRIP_N = 20;

  var CARD_HTML =
    '<div class="srv-head"><span class="st" data-f="st"><i class="dot"></i></span><span class="srv-name" data-f="name"></span>' +
    '<img class="flag" data-f="flag" alt="" hidden></div>' +
    '<div class="srv-sub"><span data-f="stText"></span><span class="sep">·</span><img class="osi" data-f="osIcon" alt="" hidden>' +
    '<span data-f="os"></span><span class="sep">·</span><span data-f="uptime"></span></div>' +
    '<div class="pair">' + meter('cpu', 'CPU') + meter('ram', '記憶體') + meter('disk', '磁碟') + meter('tf', '流量') + '</div>' +
    '<div class="nets">' + net('up', '上傳') + net('rx', '累計上傳') + net('down', '下載') + net('tx', '累計下載') + '</div>' +
    '<div class="lat" data-f="lat" hidden></div>';

  function meter(id, label) {
    return '<div class="mt"><div class="m-row"><span class="m-l">' + label + '</span><span class="m-v" data-f="' + id + 'V"></span></div>' +
      '<div class="bar"><i data-f="' + id + 'B"></i></div><div class="m-d" data-f="' + id + 'D"></div></div>';
  }
  function net(id, label) {
    return '<div><span class="k">' + label + '</span><span class="v" data-f="' + id + '"></span></div>';
  }

  function refsOf(root) {
    var r = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-f]'), function (n) { r[n.getAttribute('data-f')] = n; });
    return r;
  }

  function setMeter(r, id, pct, detail, label) {
    GT.setText(r[id + 'V'], label || GT.fmtPct(pct, 1));
    GT.setText(r[id + 'D'], detail || '');
    var bar = r[id + 'B'];
    var wv = pct.toFixed(1) + '%';
    if (bar.style.width !== wv) bar.style.width = wv;
    var cls = pct >= 95 ? 'bad' : pct >= 80 ? 'warn' : '';
    if (bar.className !== cls) bar.className = cls;
  }

  function nodeSignature(s) {
    return GT.NODES.filter(function (n) { return GT.probe(s['ping_' + n.key]).state !== 'off' || GT.probe(s['loss_' + n.key]).state !== 'off'; })
      .map(function (n) { return n.key; }).join(',');
  }

  /* ---------- latency strips ---------- */
  function makeStrip() {
    var svg = GT.svgEl('svg', { class: 'strip', viewBox: '0 0 99 10', preserveAspectRatio: 'none' });
    var rects = [];
    for (var i = 0; i < STRIP_N; i++) {
      var rc = GT.svgEl('rect', { x: i * 5, y: 0, width: 4, height: 10, class: 'n' });
      svg.appendChild(rc);
      rects.push(rc);
    }
    return { svg: svg, rects: rects };
  }

  function pingClass(v) {
    var p = GT.probe(v);
    if (p.state === 'off') return 'n';
    if (p.state === 'timeout') return 'r';
    return p.value < 100 ? 'g' : p.value < 200 ? 'y' : 'r';
  }
  function lossClass(v) {
    var p = GT.probe(v);
    if (p.state === 'off') return 'n';
    if (p.state === 'timeout') return 'r';
    return p.value <= 0 ? 'g' : p.value < 5 ? 'y' : 'r';
  }

  // Newest sample sits at the right edge; unused slots stay as the neutral track.
  function paintStrip(strip, win, key, classOf) {
    var pts = Array.isArray(win) ? win.slice(-STRIP_N) : [];
    var off = STRIP_N - pts.length;
    strip.svg.style.visibility = pts.length ? '' : 'hidden';
    strip.rects.forEach(function (rc, i) {
      var c = i < off ? 'n' : classOf(pts[i - off][key]);
      if (rc.getAttribute('class') !== c) rc.setAttribute('class', c);
    });
  }

  function latCell(label) {
    var name = GT.el('span', { class: 'ln', text: label });
    var val = GT.valEl();
    var strip = makeStrip();
    var cell = GT.el('div', { class: 'lc' }, [GT.el('div', { class: 'lh' }, [name, val]), strip.svg]);
    return { cell: cell, name: name, val: val, strip: strip };
  }

  function buildLatency(r, s, show) {
    var box = r.lat;
    box.textContent = '';
    var keys = show ? nodeSignature(s) : '';
    box.hidden = !keys;
    box._sig = keys;
    box._rows = {};
    if (!keys) return;
    GT.NODES.forEach(function (n) {
      if (keys.split(',').indexOf(n.key) === -1) return;
      var p = latCell(GT.nodeLabel(n));
      var l = latCell('遺失');
      box._rows[n.key] = { p: p, l: l };
      box.appendChild(GT.el('div', { class: 'lat-row' }, [p.cell, l.cell]));
    });
  }

  function setProbe(val, p, unit, cls) {
    if (p.state === 'ok') GT.setVal(val, Number.isInteger(p.value) ? String(p.value) : p.value.toFixed(1), unit);
    else GT.setVal(val, p.state === 'timeout' ? '逾時' : '--', '');
    var c = 'val' + (cls ? ' ' + cls : '');
    if (val.className !== c) val.className = c;
  }

  function updateLatency(r, s, show) {
    if ((show ? nodeSignature(s) : '') !== r.lat._sig) buildLatency(r, s, show);
    if (!r.lat._sig) return;
    GT.NODES.forEach(function (n) {
      var row = r.lat._rows[n.key];
      if (!row) return;
      var p = GT.probe(s['ping_' + n.key]);
      var l = GT.probe(s['loss_' + n.key]);
      GT.setText(row.p.name, GT.nodeLabel(n));
      setProbe(row.p.val, p, 'ms', p.state === 'timeout' || (p.state === 'ok' && p.value >= 200) ? 'bad' : '');
      setProbe(row.l.val, l, '%', l.state === 'timeout' || (l.state === 'ok' && l.value >= 5) ? 'bad' : '');
      paintStrip(row.p.strip, s.ping, n.key, pingClass);
      paintStrip(row.l.strip, s.loss, n.key, lossClass);
    });
  }

  function updateCard(card, s, now) {
    var r = card._r;
    var online = GT.isOnline(s, now);
    var flag = GT.flagUrl(s.region);
    if (flag && r.flag.getAttribute('src') !== flag) r.flag.setAttribute('src', flag);
    r.flag.hidden = !flag;
    GT.setText(r.name, s.name || '-');
    GT.setText(r.stText, online ? '在線' : '離線');
    r.st.className = 'st ' + (online ? 'on' : 'off');
    card.classList.toggle('is-off', !online);
    var icon = GT.osIcon(s.os);
    if (icon && r.osIcon.getAttribute('src') !== icon) r.osIcon.setAttribute('src', icon);
    r.osIcon.hidden = !icon;
    GT.setText(r.os, s.os || '--');
    GT.setText(r.uptime, '運作 ' + GT.fmtUptime(s.boot_time, now));

    var cores = GT.num(s.cpu_cores);
    setMeter(r, 'cpu', GT.clampPct(s.cpu), (cores ? cores + ' 核 · ' : '') + '負載 ' + (s.load_avg || '--'));
    var rt = GT.num(s.ram_total), dt = GT.num(s.disk_total);
    setMeter(r, 'ram', rt > 0 ? GT.clampPct(GT.num(s.ram_used) / rt * 100) : 0, rt > 0 ? GT.fmtMb(s.ram_used) + ' / ' + GT.fmtMb(rt) : '');
    setMeter(r, 'disk', dt > 0 ? GT.clampPct(GT.num(s.disk_used) / dt * 100) : 0, dt > 0 ? GT.fmtMb(s.disk_used) + ' / ' + GT.fmtMb(dt) : '');

    var used = GT.trafficUsage(s);
    var limitGb = GT.num(s.traffic_limit);
    var showTf = !GT.state.sysConfig || GT.state.sysConfig.show_tf !== false;
    if (limitGb > 0 && showTf) {
      var limitBytes = limitGb * 1073741824;
      setMeter(r, 'tf', GT.clampPct(used / limitBytes * 100), GT.fmtBytes(used) + ' / ' + GT.fmtBytes(limitBytes));
    } else {
      setMeter(r, 'tf', 0, '本月 ' + GT.fmtBytes(used), '不限');
    }

    GT.setText(r.up, GT.fmtSpeed(s.net_out_speed));
    GT.setText(r.down, GT.fmtSpeed(s.net_in_speed));
    GT.setText(r.tx, GT.fmtBytes(s.net_tx));
    GT.setText(r.rx, GT.fmtBytes(s.net_rx));
    updateLatency(r, s, GT.state.sysConfig && GT.state.sysConfig.show_three_net_details === true);
  }

  function buildCard(s) {
    var a = el('a', { class: 'card srv', href: '#/server/' + encodeURIComponent(s.id) });
    a.innerHTML = CARD_HTML; // static markup only; all dynamic values are written via textContent
    a._r = refsOf(a);
    return a;
  }

  /* ---------- data ---------- */
  function loadServers() {
    var bases = GT.bases();
    return Promise.all(bases.map(function (b, i) {
      return GT.http(b, '/api/servers', { redirect401: true }).then(function (r) { r.index = i; return r; });
    })).then(function (results) {
      var ok = results.filter(function (r) { return r.ok && r.data; });
      if (!ok.length) {
        var f = results[0] || {};
        var err = new Error(f.status === 403 ? '人機驗證已失效，請重新整理頁面後再試。' : '無法載入伺服器列表：' + (f.error || '未知錯誤'));
        err.status = f.status;
        throw err;
      }
      var st = GT.state;
      st.servers = [];
      st.stats = { total: 0, online: 0, offline: 0, globalSpeedIn: 0, globalSpeedOut: 0, globalNetRx: 0, globalNetTx: 0 };
      ok.forEach(function (r) {
        (r.data.servers || []).forEach(function (s) { s._b = r.index; st.servers.push(s); });
        var x = r.data.stats || {};
        for (var k in st.stats) st.stats[k] += GT.num(x[k]);
      });
      st.sysConfig = (ok[0].data && ok[0].data.sysConfig) || {};
      st.byId = {};
      st.servers.forEach(function (s) { st.byId[s.id] = s; });
      st.fetchedAt = Date.now();
      st.partial = ok.length < results.length;
    });
  }

  GT.mergeInto = function (s, data, now) {
    for (var k in data) if (data[k] !== undefined) s[k] = data[k];
    s.last_updated = now;
  };

  /* ---------- page ---------- */
  GT.pages = GT.pages || {};
  GT.pages.home = function (root) {
    var st = GT.state;
    var destroyed = false;
    var paused = false;
    var timedOut = false;
    var cards = {};
    var lives = [];
    var pending = {};
    var tickTimer = null;
    var statsLocal = false;

    var tiles = {
      clock: GT.valEl('big'), online: GT.valEl('big'), regions: GT.valEl('big'),
      traffic: GT.valEl('big'), up: GT.valEl('big'), down: GT.valEl('big')
    };
    var summary = el('section', { class: 'summary' }, [
      tile('目前時間', tiles.clock), tile('在線節點', tiles.online), tile('地區數', tiles.regions),
      tile('累計流量', tiles.traffic), tile('即時上傳', tiles.up), tile('即時下載', tiles.down)
    ]);
    var tabs = el('nav', { class: 'tabs', 'aria-label': '群組' });
    var grid = el('section', { class: 'grid' });
    var note = el('div', { class: 'notice', hidden: true });
    var liveText = el('span', { class: 'live-text' });
    var bar = el('div', { class: 'live-line' }, [liveText]);
    var banner = el('div', { class: 'notice', hidden: true });
    var clockTimer = null;
    root.appendChild(summary);
    root.appendChild(banner);
    root.appendChild(note);
    root.appendChild(tabs);
    root.appendChild(grid);
    root.appendChild(bar);

    function tile(label, val) { return el('div', { class: 'card tile' }, [el('span', { class: 'k', text: label }), val]); }

    function setBytesVal(node, bytes, perSec) {
      var sp = GT.splitBytes(bytes);
      GT.setVal(node, sp.v, sp.u + (perSec ? '/s' : ''));
    }

    // Local clock only; no network involved.
    function tickClock() {
      if (destroyed) return;
      if (!document.hidden) GT.setVal(tiles.clock, GT.fmtTime(Date.now()), '');
      clockTimer = setTimeout(tickClock, 1000);
    }

    function renderTotals(now) {
      var total, online, sin, sout, rx, tx;
      if (!statsLocal) {
        total = st.stats.total; online = st.stats.online;
        sin = st.stats.globalSpeedIn; sout = st.stats.globalSpeedOut;
        rx = st.stats.globalNetRx; tx = st.stats.globalNetTx;
      } else {
        total = st.servers.length; online = 0; sin = 0; sout = 0; rx = 0; tx = 0;
        st.servers.forEach(function (s) {
          rx += GT.num(s.net_rx); tx += GT.num(s.net_tx);
          if (GT.isOnline(s, now)) { online++; sin += GT.num(s.net_in_speed); sout += GT.num(s.net_out_speed); }
        });
      }
      var regions = {};
      st.servers.forEach(function (s) { var c = String(s.region || '').toLowerCase(); if (c && c !== 'xx') regions[c] = 1; });
      GT.setVal(tiles.online, String(online), '/ ' + total);
      GT.setVal(tiles.regions, String(Object.keys(regions).length), '');
      setBytesVal(tiles.traffic, rx + tx, false);
      setBytesVal(tiles.up, sout, true);
      setBytesVal(tiles.down, sin, true);
    }

    function groupOf(s) { return String(s.server_group || '').trim(); }

    function applyGroup() {
      var g = st.group || '';
      st.servers.forEach(function (s) {
        var c = cards[s.id];
        if (!c) return;
        c.hidden = g !== '' && (g === '__none__' ? groupOf(s) !== '' : groupOf(s) !== g);
      });
      Array.prototype.forEach.call(tabs.children, function (b) { b.classList.toggle('on', b.getAttribute('data-g') === g); });
    }

    function renderTabs() {
      var names = [];
      var hasNone = false;
      st.servers.forEach(function (s) {
        var g = groupOf(s);
        if (!g) hasNone = true;
        else if (names.indexOf(g) === -1) names.push(g);
      });
      var items = [['', '全部']].concat(names.map(function (n) { return [n, n]; }));
      if (hasNone && names.length) items.push(['__none__', '未分組']);
      var sig = items.map(function (i) { return i[0]; }).join('|');
      tabs.hidden = items.length < 2;
      if (st.group && items.every(function (i) { return i[0] !== st.group; })) st.group = '';
      if (tabs._sig === sig) return;
      tabs._sig = sig;
      tabs.textContent = '';
      items.forEach(function (i) {
        var b = el('button', { type: 'button', class: 'tab', 'data-g': i[0], text: i[1] });
        b.addEventListener('click', function () { st.group = i[0]; applyGroup(); });
        tabs.appendChild(b);
      });
    }

    function renderGrid() {
      var ids = st.servers.map(function (s) { return s.id; });
      var same = ids.length > 0 && ids.length === Object.keys(cards).length && ids.every(function (id) { return cards[id]; });
      if (!same) {
        grid.textContent = '';
        cards = {};
        if (!st.servers.length) {
          grid.appendChild(el('div', { class: 'empty' }, [
            el('span', { text: '尚無伺服器，請至 ' }),
            el('a', { href: GT.ADMIN_URL, text: '管理後台' }),
            el('span', { text: ' 新增。' })
          ]));
        }
        st.servers.forEach(function (s) {
          var c = buildCard(s);
          cards[s.id] = c;
          grid.appendChild(c);
        });
      }
      var now = Date.now();
      st.servers.forEach(function (s) { updateCard(cards[s.id], s, now); });
      renderTabs();
      applyGroup();
      renderTotals(now);
      note.hidden = !st.partial;
      if (st.partial) note.textContent = '部分站台載入失敗，僅顯示可用的伺服器。';
    }

    // Push live probe values into the in-memory latency window so the strips advance without any REST call.
    function appendWindow(s, data, field, now) {
      if (!Array.isArray(s[field])) return;
      var touched = GT.NODES.some(function (n) { return (field + '_' + n.key) in data; });
      if (!touched) return;
      var pt = { ts: now };
      GT.NODES.forEach(function (n) { pt[n.key] = s[field + '_' + n.key]; });
      s[field].push(pt);
      var max = (st.config.latency_window && st.config.latency_window.points) || 20;
      while (s[field].length > max) s[field].shift();
    }

    var flush = GT.throttle(function () {
      if (destroyed) return;
      var now = Date.now();
      var ids = Object.keys(pending);
      var batch = pending;
      pending = {};
      ids.forEach(function (id) {
        var s = st.byId[id];
        if (!s) return;
        var data = batch[id];
        GT.mergeInto(s, data, now);
        appendWindow(s, data, 'ping', now);
        appendWindow(s, data, 'loss', now);
        if (cards[id]) updateCard(cards[id], s, now);
      });
      if (ids.length) { statsLocal = true; renderTotals(now); }
    }, FLUSH_MS);

    function onBatch(updates) {
      updates.forEach(function (u) {
        (u.samples || []).forEach(function (sm) {
          var d = sm && (sm.data || sm.payload || sm.metrics);
          if (!d || !u.serverId) return;
          var p = pending[u.serverId] || (pending[u.serverId] = {});
          for (var k in d) if (d[k] !== undefined) p[k] = d[k];
        });
      });
      flush();
    }

    function setLive(text) { GT.setText(liveText, text); }

    function startLive() {
      stopLive();
      if (destroyed || paused || timedOut) return;
      var byBase = {};
      st.servers.forEach(function (s) { (byBase[s._b || 0] = byBase[s._b || 0] || []).push(s.id); });
      var status = {};
      Object.keys(byBase).forEach(function (bi) {
        var live = new GT.Live({
          base: GT.bases()[bi], scope: 'all', ids: byBase[bi],
          timeoutMinutes: st.config.frontend_ws_timeout_minutes,
          onBatch: onBatch,
          onStatus: function (t) { status[bi] = t; setLive(Object.keys(status).map(function (k) { return status[k]; }).sort()[0] || ''); },
          onTimeout: showTimeout
        });
        lives.push(live);
        live.start();
      });
    }

    function stopLive(label) {
      lives.forEach(function (l) { l.stop(); });
      lives = [];
      if (label) setLive(label);
    }

    function showTimeout() {
      timedOut = true;
      stopLive('連線已逾時');
      banner.hidden = false;
      banner.textContent = '';
      banner.appendChild(el('span', { text: '即時連線已達時限並中斷，是否繼續接收即時更新？' }));
      var btn = el('button', { class: 'link', type: 'button', text: '繼續' });
      btn.addEventListener('click', function () { timedOut = false; banner.hidden = true; startLive(); });
      banner.appendChild(btn);
    }

    function showError(err) {
      grid.textContent = '';
      var btn = el('button', { class: 'link', type: 'button', text: '重新整理' });
      btn.addEventListener('click', function () { w.location.reload(); });
      grid.appendChild(el('div', { class: 'error' }, [el('span', { text: err.message }), btn]));
    }

    function tick() {
      if (destroyed) return;
      if (!paused) {
        var now = Date.now();
        st.servers.forEach(function (s) { if (cards[s.id]) updateCard(cards[s.id], s, now); });
        statsLocal = true;
        renderTotals(now);
      }
      tickTimer = setTimeout(tick, TICK_MS);
    }

    var stale = !st.servers.length || !st.fetchedAt || (Date.now() - st.fetchedAt) > STALE_MS;
    (stale ? loadServers() : Promise.resolve()).then(function () {
      if (destroyed) return;
      statsLocal = !stale;
      renderGrid();
      startLive();
      tickTimer = setTimeout(tick, TICK_MS);
    }, function (err) { if (!destroyed) showError(err); });
    tickClock();

    return {
      destroy: function () {
        destroyed = true;
        stopLive();
        flush.cancel();
        if (tickTimer) clearTimeout(tickTimer);
        if (clockTimer) clearTimeout(clockTimer);
        root.textContent = '';
      },
      pause: function () { paused = true; stopLive('已暫停（頁面隱藏）'); flush.cancel(); },
      // Refresh once over REST, then reconnect the live socket.
      resume: function () {
        paused = false;
        if (timedOut) return;
        loadServers().then(function () {
          if (destroyed || paused) return;
          statsLocal = false;
          renderGrid();
          startLive();
        }, function (err) { if (!destroyed) setLive(err.message); });
      }
    };
  };
})(window);
