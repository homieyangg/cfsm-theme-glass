/* Overview: one sentence of fleet status, then two lists (resources, latency) with a row per host. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var SPARK_W = 76;
  var SPARK_H = 24;

  var HOST_HTML = '<div class="c-host"><img class="flag" data-f="flag" alt="" hidden>' +
    '<div class="hn"><div class="nm" data-f="name"></div><div class="sub" data-f="sub"></div></div></div>';
  var RES_HTML = HOST_HTML + meter('cpu', 'CPU') + meter('ram', '記憶體') + meter('disk', '磁碟') +
    '<div class="c-net"><span class="lbl">網路</span><span class="nt"><i>↑</i><b data-f="up"></b></span>' +
    '<span class="nt"><i>↓</i><b data-f="down"></b></span></div>';

  function meter(id, label) {
    return '<div class="c-m"><div class="m-top"><span class="lbl">' + label + '</span><b class="m-v" data-f="' + id + 'V"></b>' +
      '<span class="m-d" data-f="' + id + 'D"></span></div><div class="bar"><i data-f="' + id + 'B"></i></div></div>';
  }

  function refsOf(root) {
    var r = {};
    Array.prototype.forEach.call(root.querySelectorAll('[data-f]'), function (n) { r[n.getAttribute('data-f')] = n; });
    return r;
  }

  function setClass(node, cls) { if (node.className !== cls) node.className = cls; }

  function setHost(r, row, s, now, sub) {
    var online = GT.isOnline(s, now);
    var flag = GT.flagUrl(s.region);
    if (flag && r.flag.getAttribute('src') !== flag) r.flag.setAttribute('src', flag);
    r.flag.hidden = !flag;
    GT.setText(r.name, s.name || '-');
    GT.setText(r.sub, online ? sub : '離線 · 最後回報 ' + GT.fmtAgo(s.last_updated, now));
    setClass(r.sub, online ? 'sub' : 'sub bad');
    row.classList.toggle('off', !online);
  }

  function updateRes(row, s, now) {
    var r = row._r;
    var u = GT.usage(s);
    var cores = GT.num(s.cpu_cores);
    setHost(r, row, s, now, GT.tagsOf(s).join(' · ') || s.os || '');
    GT.setMeter(r.cpuV, r.cpuB, u.cpu);
    GT.setText(r.cpuD, cores ? cores + ' 核' : '');
    GT.setMeter(r.ramV, r.ramB, u.ram);
    GT.setText(r.ramD, GT.num(s.ram_total) > 0 ? GT.fmtPair(s.ram_used, s.ram_total) : '');
    GT.setMeter(r.diskV, r.diskB, u.disk);
    GT.setText(r.diskD, GT.num(s.disk_total) > 0 ? GT.fmtPair(s.disk_used, s.disk_total) : '');
    GT.setText(r.up, GT.fmtSpeed(s.net_out_speed));
    GT.setText(r.down, GT.fmtSpeed(s.net_in_speed));
  }

  function buildRes(s) {
    var a = el('a', { class: 'tr', href: '#/server/' + encodeURIComponent(s.id) });
    a.innerHTML = RES_HTML; // static markup only; every dynamic value goes through textContent
    a._r = refsOf(a);
    return a;
  }

  function nodeHas(s, n) {
    return GT.probe(s['ping_' + n.key]).state !== 'off' || GT.probe(s['loss_' + n.key]).state !== 'off';
  }

  function buildLat(s, nodes) {
    var a = el('a', { class: 'tr', href: '#/server/' + encodeURIComponent(s.id) });
    a.innerHTML = HOST_HTML;
    a._r = refsOf(a);
    a._cells = nodes.map(function (n) {
      var spark = GT.spark(SPARK_W, SPARK_H);
      var val = el('b');
      var loss = el('span', { class: 'nl' });
      var none = el('span', { class: 'none', text: '–' });
      var body = el('div', { class: 'nb' }, [spark.el, el('div', { class: 'nv' }, [val, loss])]);
      a.appendChild(el('div', { class: 'c-node' }, [el('span', { class: 'lbl', text: GT.nodeLabel(n) }), body, none]));
      return { node: n, spark: spark, val: val, loss: loss, body: body, none: none };
    });
    return a;
  }

  function updateLat(row, s, now) {
    setHost(row._r, row, s, now, s.server_group || '');
    row._cells.forEach(function (c) {
      var has = nodeHas(s, c.node);
      c.body.hidden = !has;
      c.none.hidden = has;
      if (!has) return;
      var p = GT.probe(s['ping_' + c.node.key]);
      var l = GT.probe(s['loss_' + c.node.key]);
      GT.setText(c.val, GT.probeText(p, ' ms'));
      setClass(c.val, p.state === 'timeout' ? 'bad' : '');
      GT.setText(c.loss, GT.lossText(p, l));
      setClass(c.loss, 'nl ' + GT.lossLevel(l));
      c.spark.set(s.ping, c.node.key);
    });
  }

  GT.views = GT.views || {};
  GT.views.overview = function (head, body) {
    var st = GT.state;
    var resRows = {};
    var latRows = {};
    var sum = { main: el('span'), off: el('span', { class: 'bad' }), att: el('span', { class: 'warn' }), up: el('span'), down: el('span') };
    var note = el('div', { class: 'note', hidden: true, text: '部分站台載入失敗，僅顯示可用的主機。' });
    var resBox = el('div', { class: 'panel res' });
    var latBox = el('div', { class: 'panel lat' });
    var latSec = el('section', { class: 'sec' }, [
      el('div', { class: 'sec-h' }, [el('h2', { class: 'sec-t', text: '延遲' }), el('span', { class: 'sec-n', text: windowNote() })]),
      latBox
    ]);

    head.appendChild(el('h1', { class: 'ph-title', text: '總覽' }));
    head.appendChild(el('p', { class: 'ph-sub' }, [sum.main, sum.off, sum.att, sum.up, sum.down]));
    body.appendChild(note);
    body.appendChild(el('section', { class: 'sec' }, [el('div', { class: 'sec-h' }, [el('h2', { class: 'sec-t', text: '資源' })]), resBox]));
    body.appendChild(latSec);

    function windowNote() {
      var h = st.config.latency_window && GT.num(st.config.latency_window.hours);
      return h ? '走勢為最近 ' + h + ' 小時' : '';
    }

    function renderSum(now) {
      var t = GT.store.totals(now);
      var att = st.servers.filter(function (s) { var a = GT.attention(s, now); return a && GT.isOnline(s, now); }).length;
      GT.setText(sum.main, t.total + ' 台主機' + (t.offline || !t.total ? '' : '全部線上'));
      GT.setText(sum.off, t.offline ? t.offline + ' 台離線' : '');
      GT.setText(sum.att, att ? att + ' 台需要留意' : '');
      GT.setText(sum.up, '上傳 ' + GT.fmtSpeed(t.speedOut));
      GT.setText(sum.down, '下載 ' + GT.fmtSpeed(t.speedIn));
    }

    function latNodes() {
      if (!st.sysConfig || st.sysConfig.show_three_net_details !== true) return [];
      return GT.NODES.filter(function (n) { return st.servers.some(function (s) { return nodeHas(s, n); }); });
    }

    function build() {
      var now = Date.now();
      resBox.textContent = '';
      latBox.textContent = '';
      resRows = {};
      latRows = {};
      note.hidden = !st.partial;
      if (!st.servers.length) {
        resBox.appendChild(el('div', { class: 'empty' }, [
          el('span', { text: '尚無主機，請至' }), el('a', { href: GT.ADMIN_URL, text: '管理後台' }), el('span', { text: '新增。' })
        ]));
        latSec.hidden = true;
        renderSum(now);
        return;
      }
      resBox.appendChild(el('div', { class: 'tr th' }, ['主機', 'CPU', '記憶體', '磁碟', '網路'].map(function (t) { return el('span', { text: t }); })));
      var nodes = latNodes();
      latSec.hidden = !nodes.length;
      latBox._sig = nodes.map(function (n) { return n.key; }).join(',');
      latBox.style.setProperty('--n', String(nodes.length || 1));
      latBox.classList.toggle('many', nodes.length > 4);
      latBox.appendChild(el('div', { class: 'tr th' }, [el('span', { text: '主機' })].concat(nodes.map(function (n) { return el('span', { text: GT.nodeLabel(n) }); }))));
      st.servers.forEach(function (s) {
        resBox.appendChild(resRows[s.id] = buildRes(s));
        updateRes(resRows[s.id], s, now);
        if (!nodes.length) return;
        latBox.appendChild(latRows[s.id] = buildLat(s, nodes));
        updateLat(latRows[s.id], s, now);
      });
      renderSum(now);
    }

    function update(changed, now) {
      // A node reporting for the first time adds a column; that is rare enough to simply rebuild.
      if (latNodes().map(function (n) { return n.key; }).join(',') !== (latBox._sig || '')) { build(); return; }
      st.servers.forEach(function (s) {
        if (changed && !changed[s.id]) return;
        if (resRows[s.id]) updateRes(resRows[s.id], s, now);
        if (latRows[s.id]) updateLat(latRows[s.id], s, now);
      });
      renderSum(now);
    }

    build();
    return { update: update, reload: build, destroy: function () { head.textContent = ''; body.textContent = ''; } };
  };
})(window);
