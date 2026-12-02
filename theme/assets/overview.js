/* Home: fleet tiles and a world map on top, group and country filters, then one dense card (or table row) per host. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var STRIP_CELLS = 20;
  var NARROW = w.matchMedia ? w.matchMedia('(max-width: 880px)') : null;
  // Chosen group tab and country (null = all), one at a time; kept at module level so they survive a round trip
  // to a host page.
  var group = null;
  var country = null;

  function refsOf(root) {
    var r = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-f]'), function (n) { r[n.getAttribute('data-f')] = n; });
    return r;
  }
  function setClass(node, cls) { if (node.className !== cls) node.className = cls; }
  function nodeHas(s, n) {
    return GT.probe(s['ping_' + n.key]).state !== 'off' || GT.probe(s['loss_' + n.key]).state !== 'off';
  }
  // Per-node latency only belongs on the list when the site has it switched on; that switch is also what makes
  // the server send the sample windows the strips are drawn from.
  function nodesOf(list) {
    if ((GT.state.sysConfig || {}).show_three_net_details !== true) return [];
    return GT.NODES.filter(function (n) { return list.some(function (s) { return nodeHas(s, n); }); });
  }
  function nodeKeys(nodes) { return nodes.map(function (n) { return n.key; }).join(','); }
  function splitUnit(text) {
    var i = text.indexOf(' ');
    return i === -1 ? [text, ''] : [text.slice(0, i), text.slice(i + 1)];
  }

  function meter(id, label) {
    return '<div class="met"><div class="met-t"><span>' + label + '</span><b data-f="' + id + 'V"></b></div>' +
      '<div class="bar" data-f="' + id + 'T"><i data-f="' + id + 'B"></i></div><div class="met-d" data-f="' + id + 'D"></div></div>';
  }
  function cell(id) {
    return '<div class="c-m"><div class="m-top"><b data-f="' + id + 'V"></b><span class="m-d" data-f="' + id + 'D"></span></div>' +
      '<div class="bar"><i data-f="' + id + 'B"></i></div></div>';
  }

  // Static markup only; every dynamic value goes through textContent.
  var CARD_HTML = '<div class="card-h"><img class="flag" data-f="flag" alt="" hidden><span class="nm" data-f="name"></span>' +
    '<img class="osi" data-f="os" alt="" hidden></div>' +
    '<div class="mets">' + meter('cpu', 'CPU') + meter('ram', '記憶體') + meter('disk', '磁碟') + meter('tf', '本月流量') + '</div>' +
    '<div class="card-b"><div class="rows" data-f="rows"></div><div class="lats" data-f="lats"></div>' +
    '<div class="off-note"><b>離線</b><span data-f="ago"></span></div></div>';
  var ROW_HTML = '<div class="c-host"><img class="flag" data-f="flag" alt="" hidden>' +
    '<div class="hn"><div class="nm" data-f="name"></div><div class="sub" data-f="sub"></div></div></div>' +
    cell('cpu') + cell('ram') + cell('disk') +
    '<div class="c-net"><span><i>↑</i><b data-f="up"></b></span><span><i>↓</i><b data-f="down"></b></span></div>' +
    '<div class="c-tf" data-f="tf"></div>';

  function setIdentity(r, s) {
    var flag = GT.flagUrl(s.region);
    if (flag && r.flag.getAttribute('src') !== flag) r.flag.setAttribute('src', flag);
    r.flag.hidden = !flag;
    GT.setText(r.name, s.name || '-');
  }

  function setUsage(r, s) {
    var u = GT.usage(s);
    GT.setMeter(r.cpuV, r.cpuB, u.cpu);
    GT.setMeter(r.ramV, r.ramB, u.ram);
    GT.setText(r.ramD, GT.num(s.ram_total) > 0 ? GT.fmtPair(s.ram_used, s.ram_total) : '');
    GT.setMeter(r.diskV, r.diskB, u.disk);
    GT.setText(r.diskD, GT.num(s.disk_total) > 0 ? GT.fmtPair(s.disk_used, s.disk_total) : '');
  }

  // This month's traffic as a share of the plan's quota, or null when the host has none or the site hides it.
  function quotaOf(s) {
    var limit = GT.num(s.traffic_limit) * 1073741824;
    if (!(limit > 0) || (GT.state.sysConfig || {}).show_tf === false) return null;
    return { limit: limit, pct: GT.clampPct(GT.trafficUsage(s) / limit * 100) };
  }

  // With a quota the fourth meter is a real gauge; without one it only states the month's volume.
  function setTraffic(r, s) {
    var used = GT.trafficUsage(s);
    var quota = quotaOf(s);
    setClass(r.tfT, quota ? 'bar' : 'bar none');
    if (quota) {
      GT.setMeter(r.tfV, r.tfB, quota.pct);
      GT.setText(r.tfD, GT.fmtBytes(used) + ' / ' + GT.fmtBytes(quota.limit));
    } else {
      GT.setText(r.tfV, GT.fmtBytes(used));
      setClass(r.tfV, '');
      GT.setText(r.tfD, '↑ ' + GT.fmtBytes(s.net_tx_monthly) + ' ↓ ' + GT.fmtBytes(s.net_rx_monthly));
    }
  }

  function syncLats(box, s) {
    var nodes = nodesOf([s]);
    var sig = nodeKeys(nodes);
    if (box._sig !== sig) {
      box._sig = sig;
      box.textContent = '';
      box._rows = nodes.map(function (n) {
        var r = { node: n, strip: GT.strip(STRIP_CELLS), loss: el('span', { class: 'll' }), val: el('b') };
        box.appendChild(el('div', { class: 'lat' }, [el('span', { class: 'k', text: GT.nodeLabel(n) }), r.strip.el, r.loss, r.val]));
        return r;
      });
    }
    box.hidden = !nodes.length;
    box._rows.forEach(function (r) {
      var p = GT.probe(s['ping_' + r.node.key]);
      var l = GT.probe(s['loss_' + r.node.key]);
      var level = GT.lossLevel(l);
      GT.setText(r.val, GT.probeText(p, ' ms'));
      setClass(r.val, GT.latLevel(p));
      // Loss is only spelled out when there is some; a clean route shows just its latency.
      GT.setText(r.loss, level ? GT.lossText(p, l) : '');
      setClass(r.loss, 'll ' + level);
      r.strip.set(s.ping, s.loss, r.node.key);
    });
  }

  function buildCard(s) {
    var a = el('a', { class: 'panel card', href: '#/server/' + encodeURIComponent(s.id) });
    a.innerHTML = CARD_HTML;
    a._r = refsOf(a);
    return a;
  }

  function updateCard(card, s, now, sc) {
    var r = card._r;
    var cores = GT.num(s.cpu_cores);
    var icon = GT.osIcon(s.os);
    var price = sc.show_price === true ? GT.priceText(s) : '';
    var exp = sc.show_expire === true ? GT.expiry(s) : null;
    setIdentity(r, s);
    if (icon && r.os.getAttribute('src') !== icon) r.os.setAttribute('src', icon);
    r.os.hidden = !icon;
    setUsage(r, s);
    GT.setText(r.cpuD, [cores ? cores + ' 核' : '', s.load_avg ? '負載 ' + GT.parseLoad(s.load_avg)[0].toFixed(2) : ''].filter(Boolean).join(' · '));
    setTraffic(r, s);
    GT.syncRows(r.rows, [
      ['速率', '↑ ' + GT.fmtSpeed(s.net_out_speed) + ' ↓ ' + GT.fmtSpeed(s.net_in_speed)],
      ['運作', GT.bootMs(s.boot_time) ? GT.fmtUptime(s.boot_time, now) : ''],
      [price ? '費用' : '到期', [price, exp ? exp.left : ''].filter(Boolean).join(' · '), exp ? exp.level : ''],
      ['標籤', GT.tagsOf(s).join('、')]
    ], 'row');
    syncLats(r.lats, s);
    GT.setText(r.ago, '最後回報 ' + GT.fmtAgo(s.last_updated, now));
    card.classList.toggle('off', !GT.isOnline(s, now));
  }

  function buildRow(s, nodes) {
    var a = el('a', { class: 'tr', href: '#/server/' + encodeURIComponent(s.id) });
    a.innerHTML = ROW_HTML;
    a._r = refsOf(a);
    a._cells = nodes.map(function (n) {
      var c = { node: n, val: el('b'), loss: el('span', { class: 'll' }) };
      a.appendChild(el('div', { class: 'c-node' }, [c.val, c.loss]));
      return c;
    });
    return a;
  }

  function updateRow(row, s, now) {
    var r = row._r;
    var cores = GT.num(s.cpu_cores);
    var online = GT.isOnline(s, now);
    var quota = quotaOf(s);
    setIdentity(r, s);
    GT.setText(r.sub, online ? [s.server_group].concat(GT.tagsOf(s)).filter(Boolean).join(' · ') : '離線 · 最後回報 ' + GT.fmtAgo(s.last_updated, now));
    setClass(r.sub, online ? 'sub' : 'sub bad');
    setUsage(r, s);
    GT.setText(r.cpuD, cores ? cores + ' 核' : '');
    GT.setText(r.up, GT.fmtSpeed(s.net_out_speed));
    GT.setText(r.down, GT.fmtSpeed(s.net_in_speed));
    GT.setText(r.tf, GT.fmtBytes(GT.trafficUsage(s)));
    setClass(r.tf, 'c-tf ' + (quota ? GT.level(quota.pct) : ''));
    row._cells.forEach(function (c) {
      var p = GT.probe(s['ping_' + c.node.key]);
      var l = GT.probe(s['loss_' + c.node.key]);
      var level = GT.lossLevel(l);
      GT.setText(c.val, nodeHas(s, c.node) ? GT.probeText(p, ' ms') : '–');
      setClass(c.val, p.state === 'off' ? 'none' : GT.latLevel(p));
      GT.setText(c.loss, level ? GT.lossText(p, l) : '');
      setClass(c.loss, 'll ' + level);
    });
    row.classList.toggle('off', !online);
  }

  function tile(label) {
    var t = { val: el('b'), unit: el('span', { class: 'u' }), sub: el('div', { class: 'tile-d' }) };
    t.el = el('div', { class: 'panel tile' }, [el('div', { class: 'tile-l', text: label }), el('div', { class: 'tile-v' }, [t.val, t.unit]), t.sub]);
    return t;
  }
  function setTile(t, text, sub, level) {
    var parts = splitUnit(text);
    GT.setText(t.val, parts[0]);
    GT.setText(t.unit, parts[1]);
    setClass(t.val, level || '');
    if (sub !== undefined) GT.setText(t.sub, sub);
  }

  GT.views = GT.views || {};
  GT.views.overview = function (head, body) {
    var st = GT.state;
    var items = {};
    var shown = [];
    var tableNodes = [];
    var t = { hosts: tile('主機'), up: tile('即時上傳'), down: tile('即時下載'), cpu: tile('CPU'), ram: tile('記憶體'), disk: tile('磁碟') };
    var hostSub = { ok: el('span'), off: el('span', { class: 'bad' }), att: el('span', { class: 'warn' }) };
    var map = GT.worldMap(pick);
    var hero = el('div', { class: 'hero' }, [
      el('div', { class: 'tiles' }, [t.hosts.el, t.up.el, t.down.el, t.cpu.el, t.ram.el, t.disk.el]), map.el
    ]);
    var note = el('div', { class: 'note', hidden: true, text: '部分站台載入失敗，僅顯示可用的主機。' });
    var tabs = el('div', { class: 'seg scroll', role: 'group', 'aria-label': '群組' });
    var lands = el('div', { class: 'seg multi', role: 'group', 'aria-label': '國家或地區' });
    var viewSeg = el('div', { class: 'seg view', role: 'group', 'aria-label': '檢視方式' });
    var tools = el('div', { class: 'tools' }, [tabs, viewSeg, lands]);
    var listBox = el('div');

    t.hosts.sub.className = 'tile-d sep';
    [hostSub.ok, hostSub.off, hostSub.att].forEach(function (n) { t.hosts.sub.appendChild(n); });
    [['cards', '卡片'], ['table', '表格']].forEach(function (m) {
      var b = el('button', { type: 'button', 'data-m': m[0], text: m[1] });
      b.addEventListener('click', function () { GT.ls.set(GT.STORE.view, m[0]); buildList(); });
      viewSeg.appendChild(b);
    });
    body.appendChild(hero);
    body.appendChild(note);
    body.appendChild(tools);
    body.appendChild(listBox);

    // The table needs room for its columns, so small screens always get cards.
    function viewMode() {
      return GT.ls.get(GT.STORE.view) === 'table' && !(NARROW && NARROW.matches) ? 'table' : 'cards';
    }

    function groupsOf() {
      var seen = [];
      st.servers.forEach(function (s) {
        var g = String(s.server_group || '').trim();
        if (seen.indexOf(g) === -1) seen.push(g);
      });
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
        if (!by[code]) list.push(by[code] = { code: code, n: 0 });
        by[code].n++;
      });
      return list.sort(function (a, b) { return b.n - a.n; });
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

    // Groups and countries act as one choice: picking either clears the other, and 全部 clears both.
    function buildFilters() {
      var groups = groupsOf();
      var list = landsOf();
      if (group !== null && groups.indexOf(group) === -1) group = null;
      if (country !== null && !list.some(function (c) { return c.code === country; })) country = null;
      tabs.textContent = '';
      tabs.hidden = groups.length < 2 && list.length < 2;
      [null].concat(groups.length < 2 ? [] : groups).forEach(function (g) {
        var b = el('button', { type: 'button', text: g === null ? '全部' : g || '未分組' });
        b._v = g;
        b.addEventListener('click', function () { group = g; country = null; refilter(); });
        tabs.appendChild(b);
      });
      lands.textContent = '';
      lands.hidden = list.length < 2;
      list.forEach(function (c) {
        var name = GT.regionName(c.code);
        var b = el('button', { type: 'button', 'aria-label': name + '，' + c.n + ' 台' }, [
          el('img', { class: 'flag', src: GT.flagUrl(c.code), alt: '' }), el('span', { text: name }), el('i', { text: String(c.n) })
        ]);
        b._v = c.code;
        b.addEventListener('click', function () { pick(c.code); });
        lands.appendChild(b);
      });
    }

    // Picking the country that is already chosen goes back to every host.
    function pick(code) {
      country = country === code ? null : code;
      if (country !== null) group = null;
      refilter();
    }

    // The buttons stay in place and only change state, so keyboard focus survives a pick.
    function refilter() {
      Array.prototype.forEach.call(tabs.children, function (b) {
        b.setAttribute('aria-pressed', country === null && b._v === group ? 'true' : 'false');
      });
      Array.prototype.forEach.call(lands.children, function (b) {
        b.setAttribute('aria-pressed', b._v === country ? 'true' : 'false');
      });
      buildList();
      syncHash();
    }

    function renderTiles(now) {
      var tot = GT.store.totals(now);
      var att = 0, cores = 0, cpu = 0, ramU = 0, ramT = 0, diskU = 0, diskT = 0, monthUp = 0, monthDown = 0;
      st.servers.forEach(function (s) {
        monthUp += GT.num(s.net_tx_monthly);
        monthDown += GT.num(s.net_rx_monthly);
        if (!GT.isOnline(s, now)) return;
        if (GT.attention(s, now)) att++;
        var c = GT.num(s.cpu_cores) || 1;
        cores += c;
        cpu += GT.clampPct(s.cpu) * c;
        ramU += GT.num(s.ram_used); ramT += GT.num(s.ram_total);
        diskU += GT.num(s.disk_used); diskT += GT.num(s.disk_total);
      });
      var cpuPct = cores ? cpu / cores : 0;
      var ramPct = ramT ? ramU / ramT * 100 : 0;
      var diskPct = diskT ? diskU / diskT * 100 : 0;
      setTile(t.hosts, tot.total + ' 台');
      GT.setText(hostSub.ok, tot.total && !tot.offline && !att ? '全部線上' : '');
      GT.setText(hostSub.off, tot.offline ? tot.offline + ' 台離線' : '');
      GT.setText(hostSub.att, att ? att + ' 台需要留意' : '');
      setTile(t.up, GT.fmtSpeed(tot.speedOut), '本月 ' + GT.fmtBytes(monthUp));
      setTile(t.down, GT.fmtSpeed(tot.speedIn), '本月 ' + GT.fmtBytes(monthDown));
      setTile(t.cpu, GT.fmtPct(cpuPct, 1), cores ? '共 ' + cores + ' 核' : '', GT.level(cpuPct));
      setTile(t.ram, GT.fmtPair(ramU, ramT), ramT ? '使用 ' + GT.fmtPct(ramPct, 1) : '', GT.level(ramPct));
      setTile(t.disk, GT.fmtPair(diskU, diskT), diskT ? '使用 ' + GT.fmtPct(diskPct, 1) : '', GT.level(diskPct));
    }

    function buildList() {
      var now = Date.now();
      var sc = st.sysConfig || {};
      var mode = viewMode();
      Array.prototype.forEach.call(viewSeg.children, function (b) {
        b.setAttribute('aria-pressed', b.getAttribute('data-m') === mode ? 'true' : 'false');
      });
      items = {};
      shown = st.servers.filter(function (s) {
        return country !== null ? GT.regionOf(s) === country : group === null || String(s.server_group || '').trim() === group;
      });
      focusMap();
      listBox.textContent = '';
      listBox._mode = mode;
      if (!st.servers.length) {
        listBox.className = 'panel empty';
        [el('span', { text: '尚無主機，請至' }), el('a', { href: GT.ADMIN_URL, text: '管理後台' }), el('span', { text: '新增。' })]
          .forEach(function (n) { listBox.appendChild(n); });
        return;
      }
      if (mode === 'cards') {
        listBox.className = 'grid';
        shown.forEach(function (s) {
          listBox.appendChild(items[s.id] = buildCard(s));
          updateCard(items[s.id], s, now, sc);
        });
        return;
      }
      tableNodes = nodesOf(shown);
      var inner = el('div', { class: 'tbl-in' + (tableNodes.length ? ' nodes' : '') });
      inner.style.setProperty('--n', String(tableNodes.length));
      inner.appendChild(el('div', { class: 'tr th' }, ['主機', 'CPU', '記憶體', '磁碟', '速率', '本月流量']
        .concat(tableNodes.map(GT.nodeLabel)).map(function (text) { return el('span', { text: text }); })));
      shown.forEach(function (s) {
        inner.appendChild(items[s.id] = buildRow(s, tableNodes));
        updateRow(items[s.id], s, now);
      });
      listBox.className = 'panel tbl';
      listBox.appendChild(inner);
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
      if (linked) { country = linked; group = null; }
      note.hidden = !st.partial;
      hero.hidden = tools.hidden = !st.servers.length;
      map.build(st.servers);
      buildFilters();
      refilter();
      renderTiles(Date.now());
    }

    function update(changed, now) {
      var sc = st.sysConfig || {};
      // A node reporting for the first time adds a table column; that is rare enough to simply rebuild.
      if (listBox._mode === 'table' && nodeKeys(nodesOf(shown)) !== nodeKeys(tableNodes)) buildList();
      shown.forEach(function (s) {
        if ((changed && !changed[s.id]) || !items[s.id]) return;
        if (listBox._mode === 'table') updateRow(items[s.id], s, now); else updateCard(items[s.id], s, now, sc);
      });
      renderTiles(now);
      map.update(now);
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
