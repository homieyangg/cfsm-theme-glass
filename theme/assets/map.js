/* World map on the home page: every country with hosts is tinted by the state of those hosts and carries a dot at
   its data-centre city plus, where one fits, a name label. Outline, dot and label all filter the list below.
   The land comes from the variant registered in GT.mapKinds. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  // Equirectangular grid shared with the variants: 3 degrees of longitude per column.
  var COLS = 120;
  var ROWS = 49;
  var LAT_TOP = 76;
  var LAT_STEP = 2.598;
  var STEM = 9; // px between a label and its anchor dot while nothing is in the way
  var DOT = 5; // half the space kept clear around an anchor dot
  var GAP = 3;
  var NEAR = 44; // anchors closer than this many px count as one cluster
  var TURNS = 16; // directions tried around an anchor
  var RINGS = 14;
  var RING_STEP = 6;
  var LAND_COST = 8; // px of extra reach a label accepts for each of its sample points it keeps off land
  var TURN_COST = 1.2; // px of reach one step away from the preferred side is worth
  var ROOMY = 520; // narrower maps only try labels for a handful of countries
  var ROOMY_MAX = 5;
  var EDGE = 0.85; // a lone anchor past this share of the width sends its label west
  var TIP_HOSTS = 6;
  // One representative data-centre city per ISO country code, as "CC lat lon". The API only reports the country,
  // so every host in a country shares that city's pin (the United States resolves to Ashburn).
  var PLACES = 'US 39 -77.5|CA 43.7 -79.4|MX 19.4 -99.1|BR -23.5 -46.6|AR -34.6 -58.4|CL -33.4 -70.7|CO 4.7 -74.1|PE -12 -77|EC -0.2 -78.5|VE 10.5 -66.9|UY -34.9 -56.2|PY -25.3 -57.6|' +
    'BO -16.5 -68.1|CR 9.9 -84.1|PA 9 -79.5|GT 14.6 -90.5|DO 18.5 -69.9|PR 18.4 -66.1|GB 51.5 -0.1|IE 53.3 -6.3|FR 48.9 2.4|DE 50.1 8.7|NL 52.4 4.9|BE 50.8 4.4|' +
    'LU 49.6 6.1|CH 47.4 8.5|AT 48.2 16.4|IT 45.5 9.2|ES 40.4 -3.7|PT 38.7 -9.1|DK 55.7 12.6|SE 59.3 18.1|NO 59.9 10.8|FI 60.2 24.9|IS 64.1 -21.9|PL 52.2 21|' +
    'CZ 50.1 14.4|SK 48.1 17.1|HU 47.5 19|RO 44.4 26.1|BG 42.7 23.3|GR 38 23.7|TR 41 29|UA 50.5 30.5|RU 55.8 37.6|BY 53.9 27.6|EE 59.4 24.8|LV 56.9 24.1|' +
    'LT 54.7 25.3|MD 47 28.9|RS 44.8 20.5|HR 45.8 16|SI 46.1 14.5|BA 43.9 18.4|ME 42.4 19.3|MK 42 21.4|AL 41.3 19.8|MT 35.9 14.5|CY 35.2 33.4|LI 47.1 9.5|' +
    'MC 43.7 7.4|JP 35.7 139.7|KR 37.6 127|CN 31.2 121.5|HK 22.3 114.2|MO 22.2 113.5|TW 25 121.5|SG 1.4 103.8|MY 3.1 101.7|TH 13.8 100.5|VN 10.8 106.7|PH 14.6 121|' +
    'ID -6.2 106.8|KH 11.6 104.9|LA 18 102.6|MM 16.8 96.2|BN 4.9 114.9|IN 19.1 72.9|PK 24.9 67|BD 23.8 90.4|NP 27.7 85.3|LK 6.9 79.9|MN 47.9 106.9|KZ 43.2 76.9|' +
    'UZ 41.3 69.2|GE 41.7 44.8|AM 40.2 44.5|AZ 40.4 49.9|AE 25.2 55.3|SA 24.7 46.7|IL 32.1 34.8|QA 25.3 51.5|BH 26.2 50.6|KW 29.4 48|OM 23.6 58.4|JO 31.9 35.9|' +
    'IQ 33.3 44.4|IR 35.7 51.4|AU -33.9 151.2|NZ -36.8 174.8|ZA -26.2 28|EG 30 31.2|NG 6.5 3.4|KE -1.3 36.8|MA 33.6 -7.6|TN 36.8 10.2|DZ 36.7 3.1|GH 5.6 -0.2|' +
    'ET 9 38.7|TZ -6.8 39.3|UG 0.3 32.6|SN 14.7 -17.4|CI 5.3 -4|AO -8.8 13.2|MU -20.2 57.5';

  var places = null;
  function place(code) {
    if (!places) {
      places = {};
      PLACES.split('|').forEach(function (p) { var a = p.split(' '); places[a[0]] = [Number(a[1]), Number(a[2])]; });
    }
    return places[code] || null;
  }

  GT.mapKinds = {};
  GT.mapGrid = {
    cols: COLS,
    rows: ROWS,
    // Grid position of a country's pin, or null for a code without a known city.
    at: function (code) {
      var p = place(code);
      return p ? { x: (p[1] + 180) / 360 * COLS, y: (LAT_TOP - p[0]) / LAT_STEP } : null;
    }
  };

  function groupsOf(servers) {
    var by = {};
    var list = [];
    servers.forEach(function (s) {
      var code = GT.regionOf(s);
      var at = code && GT.mapGrid.at(code);
      if (!at) return;
      if (!by[code]) list.push(by[code] = { code: code, x: at.x, y: at.y, hosts: [] });
      by[code].hosts.push(s);
    });
    return list.sort(function (a, b) { return a.x - b.x; });
  }

  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

  // Where a stem meets its label: the point of the box nearest the anchor.
  function foot(a, x, y) {
    return { x: clamp(a.ax, x - a.w / 2, x + a.w / 2), y: clamp(a.ay, y - a.h / 2, y + a.h / 2) };
  }
  function turn(p, q, r) { return (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x); }
  function crosses(p1, p2, p3, p4) {
    return turn(p1, p2, p3) * turn(p1, p2, p4) < 0 && turn(p3, p4, p1) * turn(p3, p4, p2) < 0;
  }
  // Whether the segment p-q passes through a box centred on (x, y).
  function cuts(p, q, x, y, bw, bh) {
    var l = x - bw / 2, r = x + bw / 2, t = y - bh / 2, b = y + bh / 2;
    var inside = function (pt) { return pt.x > l && pt.x < r && pt.y > t && pt.y < b; };
    var c = [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
    return inside(p) || inside(q) || crosses(p, q, c[0], c[1]) || crosses(p, q, c[1], c[2]) || crosses(p, q, c[2], c[3]) || crosses(p, q, c[3], c[0]);
  }

  // A spot is free when the label stays on the map and neither it nor its stem touches a dot, a seated label or a
  // seated stem.
  function free(a, x, y, seated, boxes, width, height) {
    if (x < a.w / 2 || x > width - a.w / 2 || y < a.h / 2 || y > height - a.h / 2) return false;
    if (boxes.some(function (b) { return Math.abs(b.ax - x) < a.w / 2 + DOT && Math.abs(b.ay - y) < a.h / 2 + DOT; })) return false;
    var from = { x: a.ax, y: a.ay };
    var to = foot(a, x, y);
    return !seated.some(function (b) {
      var bFrom = { x: b.ax, y: b.ay };
      return (Math.abs(b.x - x) < (a.w + b.w) / 2 + GAP && Math.abs(b.y - y) < (a.h + b.h) / 2 + GAP) ||
        cuts(from, to, b.x, b.y, b.w + GAP, b.h + GAP) || cuts(bFrom, b.foot, x, y, a.w + GAP, a.h + GAP) || crosses(from, to, bFrom, b.foot);
    });
  }

  // The side a label would rather sit on: away from its neighbours in a cluster, and for a lone anchor east,
  // towards the middle of the map when it sits near the right edge.
  function aim(a, boxes, width) {
    var ux = 0, uy = 0;
    a.crowd = 0;
    boxes.forEach(function (b) {
      var dx = a.ax - b.ax, dy = a.ay - b.ay;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (b === a || d >= NEAR) return;
      a.crowd++;
      ux += dx / (d || 1);
      uy += dy / (d || 1);
    });
    a.turn = Math.abs(ux) + Math.abs(uy) < 0.01 ? (a.ax > width * EDGE ? Math.PI : 0) : Math.atan2(uy, ux);
  }

  // Share of a label's footprint that would cover land, counted on its centre, corners and side midpoints.
  function landHits(a, x, y, onLand) {
    var n = 0;
    [-1, 0, 1].forEach(function (i) {
      [-1, 0, 1].forEach(function (j) { if ((i || !j) && onLand(x + i * a.w / 2, y + j * a.h / 2)) n++; });
    });
    return n;
  }

  // Labels are seated one at a time, those in the thickest clusters first. Each takes the cheapest free spot:
  // close to its anchor, over open water, on its preferred side. A label with no free spot is marked lost and
  // left off rather than laid over something else.
  function spread(boxes, width, height, onLand) {
    var seated = [];
    boxes.forEach(function (a) { aim(a, boxes, width); });
    boxes.slice().sort(function (a, b) { return b.crowd - a.crowd; }).forEach(function (a) {
      var best = Infinity;
      a.lost = true;
      for (var ring = 0; ring < RINGS; ring++) {
        for (var t = 0; t < TURNS; t++) {
          var angle = a.turn + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 2 * Math.PI / TURNS;
          var ux = Math.cos(angle), uy = Math.sin(angle);
          // Far enough that the label's edge clears the dot by the stem, plus one step per ring.
          var reach = Math.min(a.w / 2 / Math.abs(ux || 1e-6), a.h / 2 / Math.abs(uy || 1e-6)) + STEM + ring * RING_STEP;
          var x = a.ax + ux * reach, y = a.ay + uy * reach;
          var cost = ring * RING_STEP + Math.ceil(t / 2) * TURN_COST;
          if (cost >= best || !free(a, x, y, seated, boxes, width, height)) continue;
          cost += landHits(a, x, y, onLand) * LAND_COST;
          if (cost < best) { best = cost; a.x = x; a.y = y; a.lost = false; }
        }
      }
      if (a.lost) return;
      a.foot = foot(a, a.x, a.y);
      seated.push(a);
    });
  }

  function degree(v, pos, neg) { return v === 0 ? '0°' : Math.abs(v) + '°' + (v > 0 ? pos : neg); }

  GT.worldMap = function (onPick) {
    var svg = GT.svgEl('svg', { viewBox: '0 0 ' + COLS + ' ' + ROWS, 'aria-hidden': 'true' });
    var grat = svg.appendChild(GT.svgEl('g', { class: 'grat' }));
    var stems = GT.svgEl('g', { class: 'stems' });
    var tip = el('div', { class: 'tip', hidden: true });
    var stage = el('div', { class: 'map-s', role: 'group', 'aria-label': '有主機的國家' }, [svg, tip]);
    var legend = el('div', { class: 'keys' });
    var box = el('div', { class: 'mapp' }, [el('div', { class: 'bh' }, [el('span', { class: 'k', text: '節點分布' }), legend]), stage]);
    var kind = (GT.mapKinds[GT.mapKind] || GT.mapKinds[Object.keys(GT.mapKinds)[0]])(svg, legend);
    var groups = [];
    var pins = [];
    var active = null;
    var picked = null;
    var lit = null;
    var tipPin = null;
    var watcher = w.ResizeObserver ? new w.ResizeObserver(function () { layout(); }) : null;
    svg.appendChild(stems);
    var fx = GT.fx.mapLayer(stage, svg, legend);
    if (watcher) watcher.observe(stage);

    // Graticule every 30 degrees, labelled along the left and bottom edges.
    (function () {
      var x, lat;
      for (x = 10; x < COLS; x += 10) {
        grat.appendChild(GT.svgEl('line', { x1: x, x2: x, y1: 0, y2: ROWS }));
        stage.insertBefore(el('span', { class: 'gl lon', style: 'left:' + (x / COLS * 100).toFixed(2) + '%', text: degree(x * 360 / COLS - 180, 'E', 'W') }), tip);
      }
      for (lat = 60; lat >= -30; lat -= 30) {
        var y = (LAT_TOP - lat) / LAT_STEP;
        grat.appendChild(GT.svgEl('line', { x1: 0, x2: COLS, y1: y.toFixed(2), y2: y.toFixed(2) }));
        stage.insertBefore(el('span', { class: 'gl lat', style: 'top:' + (y / ROWS * 100).toFixed(2) + '%', text: degree(lat, 'N', 'S') }), tip);
      }
    })();

    function layout() {
      var width = stage.clientWidth;
      if (!width || !pins.length) return;
      var k = width / COLS;
      var boxes = pins.map(function (p) { return { ax: p.g.x * k, ay: p.g.y * k, w: p.lbl.offsetWidth, h: p.lbl.offsetHeight, lost: true }; });
      if (width >= ROOMY || pins.length <= ROOMY_MAX) spread(boxes, width, ROWS * k, function (x, y) { return kind.land(x / k, y / k); });
      pins.forEach(function (p, i) {
        var b = boxes[i];
        p.box = b;
        if (b.lost) return;
        p.lbl.style.left = b.x.toFixed(1) + 'px';
        p.lbl.style.top = b.y.toFixed(1) + 'px';
        p.stem.setAttribute('x2', (b.foot.x / k).toFixed(2));
        p.stem.setAttribute('y2', (b.foot.y / k).toFixed(2));
      });
      paint();
      if (tipPin) placeTip();
    }

    function tipRow(s, now) {
      var on = GT.isOnline(s, now);
      return el('div', { class: 'tip-r' + (on ? '' : ' out') }, [
        el('span', { text: s.name || '-' }),
        el('span', { class: on ? 'num' : 'bad', text: on ? '↑ ' + GT.fmtSpeed(s.net_out_speed) + '　↓ ' + GT.fmtSpeed(s.net_in_speed) : '離線' })
      ]);
    }

    function fillTip(now) {
      var g = tipPin.g;
      tip.textContent = '';
      tip.appendChild(el('div', { class: 'tip-h' }, [el('b', { text: GT.regionName(g.code) }), el('span', { class: 'num', text: g.hosts.length + ' 台' })]));
      g.hosts.slice(0, TIP_HOSTS).forEach(function (s) { tip.appendChild(tipRow(s, now)); });
      if (g.hosts.length > TIP_HOSTS) tip.appendChild(el('div', { class: 'tip-m', text: '另 ' + (g.hosts.length - TIP_HOSTS) + ' 台' }));
    }

    // Above the dot and its label when there is room, below them when not, and never past the sides of the map.
    function placeTip() {
      var b = tipPin.box;
      if (!b) return;
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      var up = b.lost ? b.ay - DOT : Math.min(b.ay - DOT, b.y - b.h / 2);
      var down = b.lost ? b.ay + DOT : Math.max(b.ay + DOT, b.y + b.h / 2);
      var top = up - 8 - th;
      if (top < -stage.offsetTop) top = down + 8;
      tip.style.left = clamp(b.ax - tw / 2, 0, Math.max(0, stage.clientWidth - tw)).toFixed(1) + 'px';
      tip.style.top = top.toFixed(1) + 'px';
    }

    function showTip(p) {
      tipPin = p;
      fillTip(Date.now());
      tip.hidden = false;
      placeTip();
    }
    function hideTip(p) {
      if (tipPin !== p) return;
      tipPin = null;
      tip.hidden = true;
    }

    // Outline, dot and label all answer the pointer the same way. A tap would leave the tooltip stuck open, so
    // it is for pointers that hover and for keyboard focus on the dot.
    function hook(node, p) {
      node.addEventListener('click', function () { onPick(p.g.code); });
      node.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') showTip(p); });
      node.addEventListener('pointerleave', function () { hideTip(p); });
    }

    function buildPin(g) {
      var p = { g: g, count: el('b') };
      p.btn = el('button', { class: 'pin-a', type: 'button' });
      p.btn.style.left = (g.x / COLS * 100).toFixed(2) + '%';
      p.btn.style.top = (g.y / ROWS * 100).toFixed(2) + '%';
      p.lbl = el('span', { class: 'pin-l', 'aria-hidden': 'true' }, [el('span', { text: GT.regionName(g.code) }), p.count]);
      p.stem = stems.appendChild(GT.svgEl('line', { x1: g.x.toFixed(2), y1: g.y.toFixed(2), x2: g.x.toFixed(2), y2: g.y.toFixed(2) }));
      hook(p.btn, p);
      hook(p.lbl, p);
      p.btn.addEventListener('focus', function () { if (p.btn.matches(':focus-visible')) showTip(p); });
      p.btn.addEventListener('blur', function () { hideTip(p); });
      return p;
    }

    function build(servers) {
      pins.forEach(function (p) { p.btn.remove(); p.lbl.remove(); });
      stems.textContent = '';
      tipPin = null;
      tip.hidden = true;
      groups = groupsOf(servers);
      pins = groups.map(buildPin);
      kind.bind(groups).forEach(function (mark, i) {
        pins[i].mark = mark;
        if (mark) hook(mark, pins[i]);
      });
      pins.forEach(function (p) { stage.insertBefore(p.lbl, tip); });
      pins.forEach(function (p) { stage.insertBefore(p.btn, tip); });
    }

    function paint() {
      pins.forEach(function (p) {
        var g = p.g;
        var off = g.hosts.length - g.on;
        var flags = (g.dim ? ' dim' : '') + (g.code === picked ? ' sel' : '') + (g.code === lit ? ' lit' : '');
        var lost = !p.box || p.box.lost ? ' lost' : '';
        if (p.mark) GT.setAttr(p.mark, 'class', 'ct ' + g.state + flags);
        GT.setAttr(p.btn, 'class', 'pin-a ' + g.state + (p.mark ? '' : ' solo') + flags);
        GT.setAttr(p.lbl, 'class', 'pin-l ' + g.state + flags + lost);
        GT.setAttr(p.stem, 'class', (flags + lost).trim());
        GT.setAttr(p.btn, 'aria-pressed', g.code === picked ? 'true' : 'false');
        GT.setAttr(p.btn, 'aria-label', GT.regionName(g.code) + '，' + g.hosts.length + ' 台' + (off ? '，' + off + ' 台離線' : ''));
      });
    }

    function update(now) {
      var resized = false;
      groups.forEach(function (g) {
        g.on = g.hosts.filter(function (s) { return GT.isOnline(s, now); }).length;
        g.state = g.on === g.hosts.length ? 'ok' : g.on ? 'part' : 'off';
        g.dim = !!active && !active[g.code];
      });
      pins.forEach(function (p) {
        var text = String(p.g.hosts.length);
        if (p.count.textContent !== text) { p.count.textContent = text; resized = true; }
      });
      if (resized || !pins.every(function (p) { return p.box; })) layout(); else paint();
      if (tipPin) { fillTip(now); placeTip(); }
      if (fx) fx.set(groups, now);
    }

    // Dims every country outside `codes` (null lights them all) and marks the one the list is filtered to.
    function focus(codes, code) {
      active = codes;
      picked = code;
      update(Date.now());
    }

    // Outlines one country while something else on the page points at it (null clears).
    function mark(code) {
      if (lit === code) return;
      lit = code;
      paint();
    }

    return { el: box, build: build, update: update, focus: focus, mark: mark, destroy: function () { if (watcher) watcher.disconnect(); if (fx) fx.destroy(); } };
  };
})(window);
