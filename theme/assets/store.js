/* Fleet data shared by every view: one /api/servers load, then live merges over WS (subscribe=all). */
(function (w) {
  'use strict';

  var GT = w.GT;
  var FLUSH_MS = 1000;
  // Worst first: the status line shows the least healthy connection when several API bases are in use.
  var LIVE_ORDER = ['已中斷', '即時連線不可用', '連線已逾時', '重新連線中', '連線中', '即時連線'];

  var st = GT.state;
  var subs = [];
  var lives = [];
  var pending = {};
  var paused = false;
  var timedOut = false;
  var statsLocal = false;

  function emit(type, a, b) { subs.slice().forEach(function (fn) { fn(type, a, b); }); }

  function loadServers() {
    var bases = GT.bases();
    return Promise.all(bases.map(function (b, i) {
      return GT.http(b, '/api/servers', { redirect401: true }).then(function (r) { r.index = i; return r; });
    })).then(function (results) {
      var ok = results.filter(function (r) { return r.ok && r.data; });
      if (!ok.length) {
        var f = results[0] || {};
        var err = new Error(f.status === 403 ? '人機驗證已失效，請重新整理頁面後再試。' : '無法載入主機列表：' + (f.error || '未知錯誤'));
        err.status = f.status;
        throw err;
      }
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
      statsLocal = false;
    });
  }

  // Samples are incremental: only fields present in the update overwrite, everything else keeps its last value.
  function mergeInto(s, data, now) {
    for (var k in data) if (data[k] !== undefined) s[k] = data[k];
    s.last_updated = now;
  }

  // Push live probe values into the in-memory latency window so sparklines advance without any REST call.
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

  // Messages only accumulate here; views hear about them at most once per second.
  var flush = GT.throttle(function () {
    var now = Date.now();
    var batch = pending;
    var changed = {};
    var any = false;
    pending = {};
    Object.keys(batch).forEach(function (id) {
      var s = st.byId[id];
      if (!s) return;
      mergeInto(s, batch[id], now);
      appendWindow(s, batch[id], 'ping', now);
      appendWindow(s, batch[id], 'loss', now);
      changed[id] = batch[id];
      any = true;
    });
    if (any) { statsLocal = true; emit('data', changed, now); }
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

  function stopLive(label) {
    lives.forEach(function (l) { l.stop(); });
    lives = [];
    if (label) emit('live', label);
  }

  function startLive() {
    stopLive();
    if (paused || timedOut || !st.servers.length) return;
    var byBase = {};
    var status = {};
    st.servers.forEach(function (s) { (byBase[s._b || 0] = byBase[s._b || 0] || []).push(s.id); });
    Object.keys(byBase).forEach(function (bi) {
      var live = new GT.Live({
        base: GT.bases()[bi], scope: 'all', ids: byBase[bi],
        timeoutMinutes: st.config.frontend_ws_timeout_minutes,
        onBatch: onBatch,
        onStatus: function (t) {
          status[bi] = t;
          var all = Object.keys(status).map(function (k) { return status[k]; });
          all.sort(function (a, b) { return LIVE_ORDER.indexOf(a) - LIVE_ORDER.indexOf(b); });
          emit('live', all[0] || '');
        },
        onTimeout: function () {
          timedOut = true;
          stopLive('連線已逾時');
          emit('timeout');
        }
      });
      lives.push(live);
      live.start();
    });
  }

  GT.store = {
    on: function (fn) { subs.push(fn); },
    load: loadServers,
    start: startLive,
    pause: function () {
      paused = true;
      stopLive('已暫停');
      flush.cancel();
      pending = {};
    },
    // Coming back from a hidden tab: one REST refresh, then reconnect. A lifetime timeout stays closed until the user continues.
    resume: function () {
      paused = false;
      if (timedOut) return;
      loadServers().then(function () {
        if (paused) return;
        emit('reload');
        startLive();
      }, function (err) { emit('live', err.message); });
    },
    continueLive: function () { timedOut = false; startLive(); },
    // Totals come from the API's own stats until live data moves them; after that the same 5-minute rule is applied locally.
    totals: function (now) {
      var t = { total: 0, online: 0, offline: 0, speedIn: 0, speedOut: 0 };
      if (!statsLocal && st.stats) {
        t.total = st.stats.total; t.online = st.stats.online;
        t.speedIn = st.stats.globalSpeedIn; t.speedOut = st.stats.globalSpeedOut;
      } else {
        t.total = st.servers.length;
        st.servers.forEach(function (s) {
          if (!GT.isOnline(s, now)) return;
          t.online++;
          t.speedIn += GT.num(s.net_in_speed);
          t.speedOut += GT.num(s.net_out_speed);
        });
      }
      t.offline = Math.max(0, t.total - t.online);
      return t;
    }
  };
})(window);
