/* Home: fleet summary, world map with side readouts, country strip, latency matrix, then one card (or table row)
   per host. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var NARROW = w.matchMedia ? w.matchMedia('(max-width: 880px)') : null;
  var ISSUE_ROWS = 3;
  var EXPIRY_ROWS = 4;
  var ROW_PX = { issue: 44, group: 24, expiry: 26 }; // row heights of the side blocks, as set in app.css
  var SIDE_SPARE = 180; // px of rows the side column can hold and still fit the fleet gauges beside the map
  // Chosen group and country (null = all), one at a time; kept at module level so they survive a round trip to a
  // host page.
  var group = null;
  var country = null;

  function setClass(node, cls) { if (node.className !== cls) node.className = cls; }
  function nodeKeys(nodes) { return nodes.map(function (n) { return n.key; }).join(','); }
  function groupOf(s) { return String(s.server_group || '').trim(); }
  function hrefOf(s) { return '#/server/' + encodeURIComponent(s.id); }
  function tonesOf(hosts, now) { return hosts.map(function (s) { return GT.isOnline(s, now) ? 'ok' : 'off'; }); }
  function splitUnit(text) {
    var i = text.indexOf(' ');
    return i === -1 ? [text, ''] : [text.slice(0, i), text.slice(i + 1)];
  }

  // Keeps one row per item, in order. Rows are rebuilt only when the set of keys changes; values are patched in place.
  function syncList(box, items, keyOf, make, fill) {
    var sig = items.map(keyOf).join('|');
    if (box._sig !== sig) {
      box._sig = sig;
      box.textContent = '';
      box._rows = items.map(function (it) {
        var r = make(it);
        box.appendChild(r.el);
        return r;
      });
    }
    items.forEach(function (it, i) { fill(box._rows[i], it); });
  }

  function setFlag(img, s) {
    var flag = GT.flagUrl(s.region);
    if (flag && img.getAttribute('src') !== flag) img.setAttribute('src', flag);
    img.hidden = !flag;
  }

  function setStatus(node, s, online, now) {
    GT.setText(node.lastChild, online ? '線上' : '離線 · ' + GT.fmtAgo(s.last_updated, now));
    setClass(node, online ? 'st ok' : 'st off');
  }

  function stat(label, span) {
    var t = { val: el('b'), unit: el('span', { class: 'u' }), ft: el('div', { class: 'ft' }) };
    t.el = el('div', { class: 'sum ' + span }, [el('div', { class: 'k', text: label }), el('div', { class: 'big' }, [t.val, t.unit]), t.ft]);
    return t;
  }
  function setStat(t, value, unit) {
    GT.setText(t.val, value);
    GT.setText(t.unit, unit);
  }

  function seam() { return el('div', { class: 'seam row' }); }

  function block(title) {
    var b = { count: el('span', { class: 'bc' }), body: el('div') };
    b.el = el('div', { class: 'blk' }, [el('div', { class: 'bh' }, [el('span', { class: 'k', text: title }), b.count]), b.body]);
    return b;
  }

  function gauge(label) {
    var g = { val: GT.pctNode(), fill: el('i'), sub: el('span', { class: 'd' }) };
    g.el = el('div', { class: 'gz' }, [el('span', { text: label }), el('div', { class: 'bar' }, [g.fill]), g.val, g.sub]);
    return g;
  }
  function setGauge(g, pct, sub) {
    GT.setMeter(g.val, g.fill, pct);
    GT.setText(g.sub, sub);
  }

  // This month's traffic as a share of the plan's quota, or null when the host has none or the site hides it.
  function quotaOf(s) {
    var limit = GT.num(s.traffic_limit) * 1073741824;
    if (!(limit > 0) || (GT.state.sysConfig || {}).show_tf === false) return null;
    return { limit: limit, pct: GT.clampPct(GT.trafficUsage(s) / limit * 100) };
  }

  function netHalf(arrow, label, speed, month) {
    return el('div', { class: 'nh' }, [
      el('div', {}, [el('span', { class: 'ar', text: arrow }), el('span', { text: label }), speed]),
      el('div', {}, [el('span', { class: 'ar' }), el('span', { text: '本月' }), month])
    ]);
  }

  // One line per route the host probes: name, sparkline of the window, loss when there is some, current latency.
  function syncLats(box, s) {
    var nodes = GT.nodesOf([s]);
    var sig = nodeKeys(nodes);
    if (box._sig !== sig) {
      var span = GT.windowText();
      var grid = el('div', { class: 'lgrid' });
      box._sig = sig;
      box.textContent = '';
      box.appendChild(el('div', { class: 'lh' }, [el('span', { class: 'k', text: '延遲' }), el('span', { text: 'ms' + (span ? ' · 近 ' + span : '') })]));
      box.appendChild(grid);
      box._rows = nodes.map(function (n) {
        var r = { node: n, spark: GT.spark(), loss: el('span', { class: 'll' }), val: el('b') };
        [el('span', { class: 'ln', text: GT.nodeLabel(n) }), r.spark.el, r.loss, r.val].forEach(function (c) { grid.appendChild(c); });
        return r;
      });
    }
    box.hidden = !nodes.length;
    box._rows.forEach(function (r) {
      var p = GT.probe(s['ping_' + r.node.key]);
      var l = GT.probe(s['loss_' + r.node.key]);
      GT.setText(r.val, GT.probeText(p, ''));
      setClass(r.val, 'num ' + GT.latLevel(p));
      // Loss is only spelled out when there is some; a clean route shows just its latency.
      GT.setText(r.loss, GT.lossLevel(l) ? GT.lossText(p, l) : '');
      setClass(r.loss, 'll ' + GT.lossLevel(l));
      r.spark.set(s.ping, s.loss, r.node.key);
    });
  }

  function buildCard(s) {
    var c = {
      flag: el('img', { class: 'flag', alt: '', hidden: true }), name: el('h3'), st: el('span', { class: 'st' }, [el('i'), el('span')]),
      tags: el('span', { class: 'tg' }), up: el('span', { class: 'up' }),
      cpu: gauge('CPU'), ram: gauge('記憶體'), disk: gauge('磁碟'), tf: gauge('流量'),
      tx: el('b', { class: 'num' }), rx: el('b', { class: 'num' }), monthTx: el('span', { class: 'num' }), monthRx: el('span', { class: 'num' }),
      lats: el('div', { class: 'sec lats', hidden: true }), price: el('span'), exp: el('span')
    };
    c.bill = el('div', { class: 'sec bill' }, [c.price, c.exp]);
    c.el = el('a', { class: 'card', href: hrefOf(s) }, [
      el('div', { class: 'ctop' }, [c.flag, c.name, c.st]),
      el('div', { class: 'meta' }, [c.tags, c.up]),
      el('div', { class: 'sec' }, [c.cpu.el, c.ram.el, c.disk.el, c.tf.el]),
      el('div', { class: 'sec net' }, [netHalf('↑', '上傳', c.tx, c.monthTx), netHalf('↓', '下載', c.rx, c.monthRx)]),
      c.lats, c.bill
    ]);
    return c;
  }

  function updateCard(c, s, now, sc) {
    var online = GT.isOnline(s, now);
    var u = GT.usage(s);
    var cores = GT.num(s.cpu_cores);
    var quota = quotaOf(s);
    var price = sc.show_price === true ? GT.priceText(s) : '';
    var exp = sc.show_expire === true ? GT.expiry(s) : null;
    setFlag(c.flag, s);
    GT.setText(c.name, s.name || '-');
    GT.setAttr(c.name, 'title', s.name || '');
    setStatus(c.st, s, online, now);
    // Group and tags share one line; either may be missing, so the separator only ever sits between two of them.
    GT.setText(c.tags, [groupOf(s)].concat(GT.tagsOf(s)).filter(Boolean).join(' / '));
    GT.setText(c.up, online && GT.bootMs(s.boot_time) ? '運作 ' + GT.fmtUptime(s.boot_time, now) : '');
    setGauge(c.cpu, u.cpu, [cores ? cores + ' 核' : '', s.load_avg ? '負載 ' + GT.parseLoad(s.load_avg)[0].toFixed(2) : ''].filter(Boolean).join(' '));
    setGauge(c.ram, u.ram, GT.num(s.ram_total) > 0 ? GT.fmtPair(s.ram_used, s.ram_total) : '');
    setGauge(c.disk, u.disk, GT.num(s.disk_total) > 0 ? GT.fmtPair(s.disk_used, s.disk_total) : '');
    c.tf.el.hidden = !quota;
    if (quota) setGauge(c.tf, quota.pct, GT.fmtPair(GT.trafficUsage(s) / 1048576, quota.limit / 1048576));
    GT.setText(c.tx, GT.fmtSpeed(s.net_out_speed));
    GT.setText(c.rx, GT.fmtSpeed(s.net_in_speed));
    GT.setText(c.monthTx, GT.fmtBytes(s.net_tx_monthly));
    GT.setText(c.monthRx, GT.fmtBytes(s.net_rx_monthly));
    syncLats(c.lats, s);
    GT.setText(c.price, price);
    GT.setText(c.exp, exp ? '到期 ' + exp.date.replace(/-/g, '/') + ' · ' + exp.left : '');
    setClass(c.exp, exp ? exp.level : '');
    c.bill.hidden = !price && !exp;
    c.el.classList.toggle('stale', !online);
  }

  function meterCell(sep) {
    var m = { val: GT.pctNode(), fill: el('i') };
    m.el = el('div', { class: 'mc' + (sep ? ' gs' : '') }, [el('div', { class: 'bar' }, [m.fill]), m.val]);
    return m;
  }

  function buildRow(s, nodes) {
    var r = {
      flag: el('img', { class: 'flag', alt: '', hidden: true }), name: el('b'), sub: el('span'), st: el('span', { class: 'st' }, [el('i'), el('span')]),
      cpu: meterCell(true), ram: meterCell(), disk: meterCell(),
      tx: el('span', { class: 'num rt gs' }), rx: el('span', { class: 'num rt' }), tf: el('span', { class: 'num rt' })
    };
    r.el = el('a', { class: 'tr', href: hrefOf(s) }, [el('div', { class: 'hc' }, [r.flag, r.name, r.sub]), r.st, r.cpu.el, r.ram.el, r.disk.el, r.tx, r.rx, r.tf]);
    r.cells = nodes.map(function (n, i) {
      var c = { node: n, spark: GT.spark(), val: el('b'), loss: el('em') };
      r.el.appendChild(el('div', { class: 'lc' + (i ? '' : ' gs') }, [c.spark.el, el('div', { class: 'lv' }, [c.val, c.loss])]));
      return c;
    });
    return r;
  }

  function updateRow(r, s, now) {
    var online = GT.isOnline(s, now);
    var u = GT.usage(s);
    var quota = quotaOf(s);
    setFlag(r.flag, s);
    GT.setText(r.name, s.name || '-');
    GT.setAttr(r.name, 'title', s.name || '');
    GT.setText(r.sub, [groupOf(s)].concat(GT.tagsOf(s)).filter(Boolean).join(' / '));
    setStatus(r.st, s, online, now);
    GT.setMeter(r.cpu.val, r.cpu.fill, u.cpu);
    GT.setMeter(r.ram.val, r.ram.fill, u.ram);
    GT.setMeter(r.disk.val, r.disk.fill, u.disk);
    GT.setText(r.tx, GT.fmtSpeed(s.net_out_speed));
    GT.setText(r.rx, GT.fmtSpeed(s.net_in_speed));
    GT.setText(r.tf, GT.fmtBytes(GT.trafficUsage(s)));
    setClass(r.tf, 'num rt ' + (quota ? GT.level(quota.pct) : ''));
    r.cells.forEach(function (c) {
      var p = GT.probe(s['ping_' + c.node.key]);
      var l = GT.probe(s['loss_' + c.node.key]);
      var has = GT.nodeHas(s, c.node);
      GT.setText(c.val, has ? GT.probeText(p, '') : '–');
      setClass(c.val, 'num ' + (p.state === 'off' ? 'none' : GT.latLevel(p)));
      GT.setText(c.loss, GT.lossLevel(l) ? GT.lossText(p, l) : '');
      c.spark.el.style.visibility = has ? '' : 'hidden';
      c.spark.set(s.ping, s.loss, c.node.key);
    });
    r.el.classList.toggle('stale', !online);
  }

  GT.views = GT.views || {};
  GT.views.overview = function (head, body) {
    var st = GT.state;
    var items = {};
    var shown = [];
    var tableNodes = [];
    var sum = {
      total: stat('主機總數', 'sp2'), on: stat('線上', 'sp2'), off: stat('離線', 'sp2'),
      up: stat('即時上傳', 'sp3'), down: stat('即時下載', 'sp3'), month: stat('本月流量', 'sp4')
    };
    var map = GT.worldMap(pick);
    var matrix = GT.latMatrix({ onPick: pick, onHover: map.mark });
    var side = { issues: block('需要注意'), groups: block('群組'), expiry: block('即將到期'), usage: block('資源總覽') };
    var calm = el('div', { class: 'calm', text: '目前沒有需要注意的項目' });
    var more = el('div', { class: 'more' });
    var fleet = { cpu: gauge('CPU'), ram: gauge('記憶體'), disk: gauge('磁碟') };
    var summary = el('section', { class: 'summary row' }, [sum.total.el, sum.on.el, sum.off.el, sum.up.el, sum.down.el, sum.month.el]);
    var hero = el('section', { class: 'hero row' }, [map.el, el('div', { class: 'side' }, [side.issues.el, side.groups.el, side.expiry.el, side.usage.el])]);
    var lands = el('div', { class: 'cstrip', role: 'group', 'aria-label': '國家或地區' });
    var landsRow = el('div', { class: 'row' }, [lands]);
    var note = el('div', { class: 'note row', hidden: true, text: '部分站台載入失敗，僅顯示可用的主機。' });
    var count = el('span', { class: 'cnt' });
    var picked = el('span', { class: 'flt' });
    var clear = el('button', { class: 'clr', type: 'button', text: '清除', hidden: true });
    var sparkKey = el('span', { class: 'hk' });
    var viewSeg = el('div', { class: 'seg view', role: 'group', 'aria-label': '檢視方式' });
    var listHead = el('div', { class: 'hh row' }, [
      el('div', { class: 'hl' }, [el('span', { class: 'k', text: '主機清單' }), count, picked, clear]),
      el('div', { class: 'hr' }, [
        GT.keys(el('div', { class: 'keys' }, [el('span', { text: '用量' })]), [['warn', '≥' + GT.USE_STEPS[0] + '%'], ['bad', '≥' + GT.USE_STEPS[1] + '%']]),
        sparkKey, viewSeg
      ])
    ]);
    var listBox = el('div');

    sum.on.ft.className = 'ft ticks';
    side.issues.el.appendChild(calm);
    side.issues.el.appendChild(more);
    [fleet.cpu, fleet.ram, fleet.disk].forEach(function (g) { side.usage.body.appendChild(g.el); });
    [['cards', '卡片'], ['table', '表格']].forEach(function (m) {
      var b = el('button', { type: 'button', 'data-m': m[0], text: m[1] });
      b.addEventListener('click', function () { GT.ls.set(GT.STORE.view, m[0]); buildList(); });
      viewSeg.appendChild(b);
    });
    clear.addEventListener('click', function () { group = null; country = null; refilter(); });
    [summary, hero, landsRow, seam(), matrix.el, note, seam(), listHead, el('div', { class: 'row' }, [listBox])].forEach(function (n) { body.appendChild(n); });

    // The table needs room for its columns, so small screens always get cards.
    function viewMode() {
      return GT.ls.get(GT.STORE.view) === 'table' && !(NARROW && NARROW.matches) ? 'table' : 'cards';
    }

    function groupsOf() {
      var seen = [];
      st.servers.forEach(function (s) { if (seen.indexOf(groupOf(s)) === -1) seen.push(groupOf(s)); });
      // Ungrouped hosts go last.
      return seen.sort(function (a, b) { return (a === '') - (b === ''); });
    }

    // Countries with hosts, the busiest first.
    function landsOf() {
      var by = {};
      var list = [];
      st.servers.forEach(function (s) {
        var code = GT.regionOf(s);
        if (!code) return;
        if (!by[code]) list.push(by[code] = { code: code, hosts: [] });
        by[code].hosts.push(s);
      });
      return list.sort(function (a, b) { return b.hosts.length - a.hosts.length; });
    }

    // The country in the address (#/?cc=jp), so a filtered view can be linked to and survives the back button.
    function hashCountry() {
      var m = /^#\/\?(.*)$/.exec(w.location.hash || '');
      var cc = m ? new URLSearchParams(m[1]).get('cc') : null;
      return cc ? cc.toUpperCase() : null;
    }
    function syncHash() {
      if (hashCountry() === country || !w.history.replaceState) return;
      w.history.replaceState(null, '', w.location.pathname + w.location.search + '#/' + (country ? '?cc=' + country.toLowerCase() : ''));
    }

    function buildStrip() {
      var list = landsOf();
      if (group !== null && groupsOf().indexOf(group) === -1) group = null;
      if (country !== null && !list.some(function (c) { return c.code === country; })) country = null;
      lands.textContent = '';
      landsRow.hidden = list.length < 2;
      [{ code: null, hosts: st.servers }].concat(list).forEach(function (c) {
        var name = c.code ? GT.regionName(c.code) : '全部';
        var b = el('button', { class: 'cty', type: 'button', 'aria-label': name + '，' + c.hosts.length + ' 台' }, [
          c.code ? el('img', { class: 'flag', src: GT.flagUrl(c.code), alt: '' }) : null, el('span', { text: name }), el('i', { class: 'num' })
        ]);
        b._land = c;
        b.addEventListener('click', function () {
          if (c.code) { pick(c.code); return; }
          group = null;
          country = null;
          refilter();
        });
        lands.appendChild(b);
      });
    }

    // Groups and countries act as one choice: picking either clears the other, and picking it again clears both.
    function pick(code) {
      country = country === code ? null : code;
      if (country !== null) group = null;
      refilter();
    }
    function pickGroup(name) {
      group = group === name ? null : name;
      if (group !== null) country = null;
      refilter();
    }

    // The controls stay in place and only change state, so keyboard focus survives a pick.
    function refilter() {
      var now = Date.now();
      buildList();
      renderStrip(now);
      renderSide(now);
      matrix.dim(country === null && group === null ? null : function (s) { return shown.indexOf(s) !== -1; });
      GT.setText(picked, country !== null ? GT.regionName(country) : group !== null ? group || '未分組' : '');
      clear.hidden = country === null && group === null;
      syncHash();
    }

    function renderStrip(now) {
      Array.prototype.forEach.call(lands.children, function (b) {
        var hosts = b._land.hosts;
        var on = hosts.filter(function (s) { return GT.isOnline(s, now); }).length;
        b.setAttribute('aria-pressed', b._land.code === country && (country !== null || group === null) ? 'true' : 'false');
        GT.setText(b.lastChild, String(hosts.length));
        setClass(b.lastChild, 'num ' + (!b._land.code || on === hosts.length ? '' : on ? 'part' : 'off'));
      });
    }

    function renderSummary(now) {
      var tot = GT.store.totals(now);
      var out = [], seen = {}, top = { tx: null, rx: null }, monthTx = 0, monthRx = 0;
      st.servers.forEach(function (s) {
        monthTx += GT.num(s.net_tx_monthly);
        monthRx += GT.num(s.net_rx_monthly);
        if (GT.regionOf(s)) seen[GT.regionOf(s)] = true;
        if (!GT.isOnline(s, now)) { out.push(s.name || '-'); return; }
        if (!top.tx || GT.num(s.net_out_speed) > GT.num(top.tx.net_out_speed)) top.tx = s;
        if (!top.rx || GT.num(s.net_in_speed) > GT.num(top.rx.net_in_speed)) top.rx = s;
      });
      var groups = groupsOf().length;
      var tx = splitUnit(GT.fmtSpeed(tot.speedOut));
      var rx = splitUnit(GT.fmtSpeed(tot.speedIn));
      var month = splitUnit(GT.fmtBytes(monthTx + monthRx));
      setStat(sum.total, String(tot.total), '台');
      GT.setText(sum.total.ft, [Object.keys(seen).length + ' 地區', groups > 1 ? groups + ' 群組' : ''].filter(Boolean).join(' · '));
      setStat(sum.on, String(tot.online), '/ ' + tot.total);
      // Sorted so the offline ticks lead and stay in view when the fleet is larger than the strip is wide.
      GT.ticks(sum.on.ft, tonesOf(st.servers, now).sort());
      setStat(sum.off, String(tot.offline), '');
      setClass(sum.off.val, tot.offline ? 'bad' : 'zero');
      GT.setText(sum.off.ft, out.length ? out.join('、') : '全部線上');
      setStat(sum.up, tx[0], tx[1]);
      GT.setText(sum.up.ft, top.tx ? '最高 ' + (top.tx.name || '-') + ' ' + GT.fmtSpeed(top.tx.net_out_speed) : '');
      setStat(sum.down, rx[0], rx[1]);
      GT.setText(sum.down.ft, top.rx ? '最高 ' + (top.rx.name || '-') + ' ' + GT.fmtSpeed(top.rx.net_in_speed) : '');
      setStat(sum.month, month[0], month[1]);
      GT.setText(sum.month.ft, '↑ ' + GT.fmtBytes(monthTx) + '　↓ ' + GT.fmtBytes(monthRx));
    }

    function issueRow(it) {
      var r = { val: el('b') };
      r.el = el('a', { class: 'al', href: hrefOf(it.host) }, [el('span', { class: 'nm', text: it.host.name || '-' }), el('span', { class: 'why', text: it.why }), r.val]);
      return r;
    }
    function groupRow(name) {
      var r = { name: name, ticks: el('span', { class: 'ticks' }), on: el('b'), total: el('span') };
      r.el = el('button', { class: 'gr', type: 'button' }, [el('span', { class: 'nm', text: name || '未分組' }), r.ticks, el('span', { class: 'num' }, [r.on, r.total])]);
      r.el.addEventListener('click', function () { pickGroup(name); });
      return r;
    }
    function expiryRow(d) {
      var r = { date: el('span', { class: 'num' }), left: el('b') };
      r.el = el('a', { class: 'ex', href: hrefOf(d.host) }, [el('span', { class: 'nm', text: d.host.name || '-' }), r.date, r.left]);
      return r;
    }

    function renderFleet(now) {
      var cores = 0, cpu = 0, ramU = 0, ramT = 0, diskU = 0, diskT = 0;
      st.servers.forEach(function (s) {
        if (!GT.isOnline(s, now)) return;
        var c = GT.num(s.cpu_cores) || 1;
        cores += c;
        cpu += GT.clampPct(s.cpu) * c;
        ramU += GT.num(s.ram_used); ramT += GT.num(s.ram_total);
        diskU += GT.num(s.disk_used); diskT += GT.num(s.disk_total);
      });
      setGauge(fleet.cpu, cores ? cpu / cores : 0, cores ? '共 ' + cores + ' 核' : '');
      setGauge(fleet.ram, ramT ? ramU / ramT * 100 : 0, ramT ? GT.fmtPair(ramU, ramT) : '');
      setGauge(fleet.disk, diskT ? diskU / diskT * 100 : 0, diskT ? GT.fmtPair(diskU, diskT) : '');
    }

    function renderSide(now) {
      var groups = groupsOf();
      var issues = [];
      var due = [];
      st.servers.forEach(function (s) {
        var exp = (st.sysConfig || {}).show_expire === true ? GT.expiry(s) : null;
        GT.issues(s, now).forEach(function (it) { it.host = s; issues.push(it); });
        if (exp) due.push({ host: s, exp: exp });
      });
      issues.sort(function (a, b) { return a.rank - b.rank; });
      due.sort(function (a, b) { return a.exp.days - b.exp.days; });

      GT.setText(side.issues.count, issues.length ? issues.length + ' 項' : '');
      calm.hidden = issues.length > 0;
      more.hidden = issues.length <= ISSUE_ROWS;
      GT.setText(more, '另 ' + (issues.length - ISSUE_ROWS) + ' 項');
      syncList(side.issues.body, issues.slice(0, ISSUE_ROWS), function (it) { return it.host.id + ':' + it.why; }, issueRow, function (r, it) {
        GT.setText(r.val, it.value);
        setClass(r.val, it.level);
      });

      side.groups.el.hidden = groups.length < 2;
      syncList(side.groups.body, groups.length < 2 ? [] : groups, String, groupRow, function (r) {
        var hosts = st.servers.filter(function (s) { return groupOf(s) === r.name; });
        GT.ticks(r.ticks, tonesOf(hosts, now));
        GT.setText(r.on, String(hosts.filter(function (s) { return GT.isOnline(s, now); }).length));
        GT.setText(r.total, ' / ' + hosts.length);
        r.el.setAttribute('aria-pressed', country === null && group === r.name ? 'true' : 'false');
      });

      side.expiry.el.hidden = !due.length;
      GT.setText(side.expiry.count, due.length > EXPIRY_ROWS ? '最近 ' + EXPIRY_ROWS + ' 台' : '');
      syncList(side.expiry.body, due.slice(0, EXPIRY_ROWS), function (d) { return d.host.id; }, expiryRow, function (r, d) {
        GT.setText(r.date, d.exp.date.replace(/-/g, '/'));
        GT.setText(r.left, d.exp.days < 0 ? '已過期' : d.exp.days + ' 天');
        setClass(r.left, d.exp.level);
      });

      // The fleet's own gauges fill the column out when the lists above are short, and give way once those
      // would push it past the map beside it.
      side.usage.el.hidden = side.issues.body.children.length * ROW_PX.issue + side.groups.body.children.length * ROW_PX.group +
        side.expiry.body.children.length * ROW_PX.expiry > SIDE_SPARE;
      renderFleet(now);
    }

    function buildTable(now) {
      var inner = el('div', { class: 'tbl' + (tableNodes.length ? ' nodes' : '') });
      var labels = ['主機', '狀態', 'CPU', '記憶體', '磁碟', '上傳', '下載', '本月流量'].concat(tableNodes.map(GT.nodeLabel));
      inner.style.setProperty('--n', String(tableNodes.length));
      inner.appendChild(el('div', { class: 'tr th' }, labels.map(function (text, i) {
        return el('span', { class: (i >= 5 && i <= 7 ? 'rt' : '') + (i === 2 || i === 5 || i === 8 ? ' gs' : ''), text: text });
      })));
      shown.forEach(function (s) {
        items[s.id] = buildRow(s, tableNodes);
        inner.appendChild(items[s.id].el);
        updateRow(items[s.id], s, now);
      });
      listBox.className = 'tw';
      listBox.appendChild(inner);
    }

    function buildList() {
      var now = Date.now();
      var sc = st.sysConfig || {};
      var mode = viewMode();
      var span = GT.windowText();
      Array.prototype.forEach.call(viewSeg.children, function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-m') === mode ? 'true' : 'false');
      });
      items = {};
      shown = st.servers.filter(function (s) {
        return country !== null ? GT.regionOf(s) === country : group === null || groupOf(s) === group;
      });
      tableNodes = GT.nodesOf(shown);
      GT.setText(count, (shown.length < st.servers.length ? shown.length + ' / ' : '') + st.servers.length + ' 台');
      GT.setText(sparkKey, tableNodes.length && span ? '折線為近 ' + span + '延遲' : '');
      focusMap();
      listBox.textContent = '';
      listBox._mode = mode;
      if (!st.servers.length) {
        listBox.className = 'empty';
        [el('span', { text: '尚無主機，請至' }), el('a', { href: GT.ADMIN_URL, text: '管理後台' }), el('span', { text: '新增。' })]
          .forEach(function (n) { listBox.appendChild(n); });
        return;
      }
      if (mode === 'table') { buildTable(now); return; }
      listBox.className = 'cards';
      shown.forEach(function (s) {
        items[s.id] = buildCard(s);
        listBox.appendChild(items[s.id].el);
        updateCard(items[s.id], s, now, sc);
      });
    }

    // The map dims whatever the list is not showing.
    function focusMap() {
      var codes = null;
      if (country !== null || group !== null) {
        codes = {};
        shown.forEach(function (s) { codes[GT.regionOf(s)] = true; });
      }
      map.focus(codes, country);
    }

    function build() {
      var linked = hashCountry();
      var has = st.servers.length > 0;
      if (linked) { country = linked; group = null; }
      note.hidden = !st.partial;
      summary.hidden = hero.hidden = listHead.hidden = !has;
      map.build(st.servers);
      matrix.build(st.servers);
      buildStrip();
      refilter();
      renderSummary(Date.now());
    }

    function update(changed, now) {
      var sc = st.sysConfig || {};
      // A node reporting for the first time adds a table column; that is rare enough to simply rebuild.
      if (listBox._mode === 'table' && nodeKeys(GT.nodesOf(shown)) !== nodeKeys(tableNodes)) buildList();
      shown.forEach(function (s) {
        if ((changed && !changed[s.id]) || !items[s.id]) return;
        if (listBox._mode === 'table') updateRow(items[s.id], s, now); else updateCard(items[s.id], s, now, sc);
      });
      renderSummary(now);
      renderStrip(now);
      renderSide(now);
      map.update(now);
      matrix.update(now);
    }

    function onResize() { if (viewMode() !== listBox._mode) buildList(); }
    if (NARROW && NARROW.addEventListener) NARROW.addEventListener('change', onResize);

    build();
    return {
      update: update,
      reload: build,
      destroy: function () {
        map.destroy();
        if (NARROW && NARROW.removeEventListener) NARROW.removeEventListener('change', onResize);
        head.textContent = '';
        body.textContent = '';
      }
    };
  };
})(window);
