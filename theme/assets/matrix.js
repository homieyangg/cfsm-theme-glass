/* Latency matrix on the home page: one row per host, one column per probe route. Each cell runs the sample window
   from old to new into a solid readout of the current value, so a row reads as the recent history of a route. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var GRADES = ['q1', 'q2', 'q3', 'q4', 'to'];

  function setClass(node, cls) { if (node.className !== cls) node.className = cls; }
  function nodeKeys(nodes) { return nodes.map(function (n) { return n.key; }).join(','); }
  function mean(vals) { return vals.reduce(function (a, b) { return a + b; }, 0) / vals.length; }
  function median(vals) { return vals.slice().sort(function (a, b) { return a - b; })[Math.floor(vals.length / 2)]; }
  function order(a, b) { return a === b ? 0 : a < b ? -1 : 1; }

  // A host's usual latency: the mean over its sample window, or over its current readings when the window is empty.
  function usual(s, nodes) {
    var vals = [];
    var take = function (row, prefix) {
      nodes.forEach(function (n) {
        var p = GT.probe(row[prefix + n.key]);
        if (p.state === 'ok') vals.push(p.value);
      });
    };
    (Array.isArray(s.ping) ? s.ping : []).forEach(function (pt) { take(pt, ''); });
    if (!vals.length) take(s, 'ping_');
    return vals.length ? mean(vals) : Infinity;
  }

  // Fastest first, both between groups and inside one; an offline host sinks to the end of its group.
  function arrange(servers, nodes, now) {
    var by = {};
    var groups = [];
    servers.forEach(function (s) {
      var name = String(s.server_group || '').trim();
      if (!by[name]) groups.push(by[name] = { name: name, hosts: [] });
      by[name].hosts.push({ s: s, avg: usual(s, nodes), on: GT.isOnline(s, now) });
    });
    groups.forEach(function (g) {
      var live = g.hosts.filter(function (h) { return h.on && isFinite(h.avg); }).map(function (h) { return h.avg; });
      g.hosts.sort(function (a, b) { return order(b.on, a.on) || order(a.avg, b.avg); });
      g.avg = live.length ? mean(live) : Infinity;
    });
    return groups.sort(function (a, b) { return order(a.avg, b.avg); });
  }

  // opts: onPick(code) when a row is chosen, onHover(code | null) while the pointer rests on one.
  GT.latMatrix = function (opts) {
    var count = el('span', { class: 'cnt' });
    var body = el('div', { class: 'mxb' });
    var box = el('section', { class: 'mx row', hidden: true }, [
      el('div', { class: 'mxh' }, [
        el('div', { class: 'mxl' }, [el('span', { class: 'k', text: '線路延遲' }), count, el('span', { class: 'nt', text: '由快到慢排列' })]),
        GT.keys(el('div', { class: 'keys' }), GT.latKeys().concat([['ls', '封包遺失']]))
      ]),
      body
    ]);
    var cells = GT.num(((GT.state.config || {}).latency_window || {}).points) || 20;
    var servers = [];
    var nodes = [];
    var rows = [];
    var heads = [];
    var spread = el('span', { class: 'bc' });
    var shown = null;

    function buildRow(s) {
      var code = GT.regionOf(s);
      var flag = GT.flagUrl(s.region);
      var r = { s: s, note: el('span', { class: 'mnote' }), cells: [] };
      r.el = el('div', { class: 'mr' }, [el('div', { class: 'mhost' }, [
        flag ? el('img', { class: 'flag', src: flag, alt: '' }) : null, el('span', { class: 'nm', text: s.name || '-' }), r.note
      ])]);
      nodes.forEach(function (n) {
        var c = { node: n, strip: GT.strip(cells), val: el('b') };
        r.el.appendChild(el('div', { class: 'mi' }, [c.strip.el, c.val]));
        r.cells.push(c);
      });
      if (!code) return r;
      r.el.setAttribute('role', 'button');
      r.el.setAttribute('tabindex', '0');
      r.el.setAttribute('title', '只看' + GT.regionName(code) + '的主機');
      r.el.addEventListener('click', function () { opts.onPick(code); });
      r.el.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        e.preventDefault();
        opts.onPick(code);
      });
      r.el.addEventListener('pointerenter', function () { opts.onHover(code); });
      r.el.addEventListener('pointerleave', function () { opts.onHover(null); });
      return r;
    }

    function buildHead() {
      var past = GT.windowText();
      var row = el('div', { class: 'mr' }, [el('div', { class: 'mhost' })]);
      nodes.forEach(function (n) {
        var h = { node: n, mid: el('span', { class: 'mid' }), ticks: el('div', { class: 'ticks' }), counts: GRADES.map(function () { return el('b'); }) };
        row.appendChild(el('div', { class: 'mi mih' }, [
          el('div', { class: 'mit' }, [el('b', { text: GT.nodeLabel(n) }), h.mid]),
          el('div', { class: 'mxa' }, [el('span', { text: past ? past + '前' : '較早' }), el('i'), el('span', { text: '現在' })])
        ]));
        heads.push(h);
      });
      return el('div', { class: 'mg mhead' }, [el('div', { class: 'mgl' }), row]);
    }

    function buildFoot() {
      var row = el('div', { class: 'mr' }, [el('div', { class: 'mhost' }, [el('span', { class: 'k', text: '線上主機分布' }), spread])]);
      heads.forEach(function (h) {
        row.appendChild(el('div', { class: 'mi mdist' }, [h.ticks, el('div', { class: 'cn num' }, h.counts)]));
      });
      return el('div', { class: 'mg mfoot' }, [el('div', { class: 'mgl' }), row]);
    }

    function paintRow(r, now) {
      var s = r.s;
      var on = GT.isOnline(s, now);
      var worst = null;
      r.cells.forEach(function (c) {
        var p = GT.probe(s['ping_' + c.node.key]);
        var l = GT.probe(s['loss_' + c.node.key]);
        var lossy = on && p.state === 'ok' && l.state === 'ok' && l.value > 0;
        GT.setText(c.val, p.state === 'ok' ? String(Math.round(p.value)) : p.state === 'timeout' ? '逾時' : '–');
        setClass(c.val, 'mv num ' + (p.state === 'off' ? 'none' : GT.latLevel(p)) + (lossy ? ' ls' : ''));
        c.strip.set(s.ping, s.loss, c.node.key);
        if (lossy && (!worst || l.value > worst.loss.value)) worst = { node: c.node, loss: l };
      });
      GT.setText(r.note, !on ? '離線 · ' + GT.fmtAgo(s.last_updated, now) : worst ? GT.nodeLabel(worst.node) + ' 遺失 ' + GT.probeText(worst.loss, '%') : '');
      setClass(r.note, 'mnote ' + (on ? 'loss' : 'bad'));
      r.el.classList.toggle('stale', !on);
    }

    // Column summaries count online hosts only; an offline host's last readings say nothing about the route now.
    function paintTotals(now) {
      var live = rows.filter(function (r) { return GT.isOnline(r.s, now); });
      heads.forEach(function (h) {
        var vals = [];
        var tones = [];
        live.forEach(function (r) {
          var p = GT.probe(r.s['ping_' + h.node.key]);
          if (p.state === 'ok') vals.push(p.value);
          if (p.state !== 'off') tones.push(GT.latLevel(p));
        });
        tones.sort(function (a, b) { return GRADES.indexOf(a) - GRADES.indexOf(b); });
        GT.setText(h.mid, vals.length ? '中位 ' + Math.round(median(vals)) + ' ms' : '');
        GT.ticks(h.ticks, tones);
        GRADES.forEach(function (g, i) {
          var n = tones.filter(function (t) { return t === g; }).length;
          GT.setText(h.counts[i], String(n));
          setClass(h.counts[i], n ? g : 'z');
          if (g === 'to') h.counts[i].hidden = !n;
        });
      });
      GT.setText(spread, live.length + ' 台');
    }

    function build(list) {
      var now = Date.now();
      servers = list;
      nodes = GT.nodesOf(list);
      rows = [];
      heads = [];
      body.textContent = '';
      box.hidden = !nodes.length;
      if (!nodes.length) return;
      var groups = arrange(list, nodes, now);
      box.classList.toggle('flat', groups.length < 2);
      body.style.setProperty('--n', String(nodes.length));
      body.appendChild(buildHead());
      groups.forEach(function (g) {
        var holder = el('div');
        g.hosts.forEach(function (h) {
          var r = buildRow(h.s);
          rows.push(r);
          holder.appendChild(r.el);
        });
        body.appendChild(el('div', { class: 'mg' }, [
          el('div', { class: 'mgl' }, [el('b', { text: g.name || '未分組' }), el('span', { class: 'num', text: String(g.hosts.length) })]), holder
        ]));
      });
      body.appendChild(buildFoot());
      GT.setText(count, list.length + ' 台 × ' + nodes.length + ' 條線路');
      dim(shown);
      update(now);
    }

    function update(now) {
      // A route reporting for the first time adds a column; that is rare enough to simply rebuild.
      if (nodeKeys(GT.nodesOf(servers)) !== nodeKeys(nodes)) { build(servers); return; }
      rows.forEach(function (r) { paintRow(r, now); });
      paintTotals(now);
    }

    // Fades the rows of hosts outside `keep` (a predicate; null keeps every row lit).
    function dim(keep) {
      shown = keep;
      rows.forEach(function (r) { r.el.classList.toggle('dim', !!keep && !keep(r.s)); });
    }

    return { el: box, build: build, update: update, dim: dim };
  };
})(window);
