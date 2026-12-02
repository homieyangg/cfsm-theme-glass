/* World map on the home page: one flag per country that has hosts, each a button that filters the list below.
   The land, and what the colours stand for, come from the variant registered in GT.mapKinds. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  // Equirectangular grid shared with the variants: 3 degrees of longitude per column.
  var COLS = 120;
  var ROWS = 49;
  var LAT_TOP = 76;
  var LAT_STEP = 2.598;
  var STEM = 7; // px between a flag and its anchor dot while nothing is in the way
  var DOT = 4.5; // half the space kept clear around an anchor dot
  var GAP = 4;
  var NEAR = 30; // anchors closer than this many px count as one cluster
  var TURNS = 16; // directions tried around an anchor
  var RINGS = 16;
  var RING_STEP = 5;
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

  function free(a, x, y, seated, boxes, width, height) {
    if (x < a.w / 2 || x > width - a.w / 2 || y < a.h / 2 || y > height - a.h / 2) return false;
    return !boxes.some(function (b) { return Math.abs(b.ax - x) < a.w / 2 + DOT && Math.abs(b.ay - y) < a.h / 2 + DOT; }) &&
      !seated.some(function (b) { return Math.abs(b.x - x) < (a.w + b.w) / 2 + GAP && Math.abs(b.y - y) < (a.h + b.h) / 2 + GAP; });
  }

  // The side a flag would rather sit on: straight above a lone anchor, away from its neighbours in a cluster.
  function aim(a, boxes) {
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
    a.turn = Math.abs(ux) + Math.abs(uy) < 0.01 ? -Math.PI / 2 : Math.atan2(uy, ux);
  }

  // Flags are seated one at a time, those in the thickest clusters first. Each takes the free spot nearest its
  // anchor, trying its preferred side before swinging round to the others, and never covers a flag or any dot.
  function spread(boxes, width, height) {
    var seated = [];
    boxes.forEach(function (a) { aim(a, boxes); });
    boxes.slice().sort(function (a, b) { return b.crowd - a.crowd; }).forEach(function (a) {
      var found = false;
      for (var ring = 0; ring < RINGS && !found; ring++) {
        for (var t = 0; t < TURNS && !found; t++) {
          var angle = a.turn + (t % 2 ? 1 : -1) * Math.ceil(t / 2) * 2 * Math.PI / TURNS;
          var ux = Math.cos(angle), uy = Math.sin(angle);
          // Far enough that the flag's edge clears the dot by the stem, plus one step per ring.
          var reach = Math.min(a.w / 2 / Math.abs(ux || 1e-6), a.h / 2 / Math.abs(uy || 1e-6)) + STEM + ring * RING_STEP;
          a.x = a.ax + ux * reach;
          a.y = a.ay + uy * reach;
          found = free(a, a.x, a.y, seated, boxes, width, height);
        }
      }
      a.x = clamp(a.x, a.w / 2, width - a.w / 2);
      a.y = clamp(a.y, a.h / 2, height - a.h / 2);
      seated.push(a);
    });
  }

  GT.worldMap = function (onPick) {
    var svg = GT.svgEl('svg', { viewBox: '0 0 ' + COLS + ' ' + ROWS, 'aria-hidden': 'true' });
    var stems = GT.svgEl('g', { class: 'stems' });
    var tip = el('div', { class: 'tip', hidden: true });
    var stage = el('div', { class: 'map-s', role: 'group', 'aria-label': '有主機的國家' }, [svg, tip]);
    var legend = el('div', { class: 'map-k' });
    var box = el('div', { class: 'panel map' }, [el('div', { class: 'map-h' }, [el('span', { text: '地區分布' }), legend]), stage]);
    var kind = (GT.mapKinds[GT.mapKind] || GT.mapKinds[Object.keys(GT.mapKinds)[0]])(svg, legend);
    var groups = [];
    var pins = [];
    var active = null;
    var picked = null;
    var tipPin = null;
    var watcher = w.ResizeObserver ? new w.ResizeObserver(function () { layout(); }) : null;
    svg.appendChild(stems);
    if (watcher) watcher.observe(stage);

    function layout() {
      var width = stage.clientWidth;
      if (!width || !pins.length) return;
      var k = width / COLS;
      var boxes = pins.map(function (p) {
        var bw = p.btn.offsetWidth, bh = p.btn.offsetHeight;
        return { ax: p.g.x * k, ay: p.g.y * k, w: bw, h: bh, fw: p.flag.offsetWidth };
      });
      spread(boxes, width, ROWS * k);
      pins.forEach(function (p, i) {
        var b = boxes[i];
        p.box = b;
        p.btn.style.left = b.x.toFixed(1) + 'px';
        p.btn.style.top = b.y.toFixed(1) + 'px';
        p.stem.setAttribute('x2', ((b.x - b.w / 2 + b.fw / 2) / k).toFixed(2));
        p.stem.setAttribute('y2', (b.y / k).toFixed(2));
      });
      if (tipPin) placeTip();
    }

    function tipRow(s, now) {
      var on = GT.isOnline(s, now);
      return el('div', { class: 'tip-r' + (on ? '' : ' out') }, [
        el('span', { text: s.name || '-' }),
        el('span', { class: on ? '' : 'bad', text: on ? '↑ ' + GT.fmtSpeed(s.net_out_speed) + '　↓ ' + GT.fmtSpeed(s.net_in_speed) : '離線' })
      ]);
    }

    function fillTip(now) {
      var g = tipPin.g;
      var head = el('div', { class: 'tip-h sep' }, [el('span', {}, [el('b', { text: GT.regionName(g.code) })]), el('span', { text: g.hosts.length + ' 台' })]);
      if (g.note) head.appendChild(el('span', {}, [el('b', { class: g.tone, text: g.note })]));
      tip.textContent = '';
      tip.appendChild(head);
      g.hosts.slice(0, TIP_HOSTS).forEach(function (s) { tip.appendChild(tipRow(s, now)); });
      if (g.hosts.length > TIP_HOSTS) tip.appendChild(el('div', { class: 'tip-m', text: '另 ' + (g.hosts.length - TIP_HOSTS) + ' 台' }));
    }

    // Above the flag when there is room, below the anchor when not, and never past the sides of the map.
    function placeTip() {
      var b = tipPin.box;
      if (!b) return;
      var tw = tip.offsetWidth, th = tip.offsetHeight;
      var top = b.y - b.h / 2 - 8 - th;
      if (top < -stage.offsetTop) top = Math.max(b.y + b.h / 2, b.ay + DOT) + 8;
      tip.style.left = clamp(b.x - tw / 2, 0, Math.max(0, stage.clientWidth - tw)).toFixed(1) + 'px';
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

    function buildPin(g) {
      var p = { g: g, flag: el('img', { class: 'flag', src: GT.flagUrl(g.code), alt: '' }), count: el('span', { class: 'pin-c' }) };
      p.btn = el('button', { class: 'pin', type: 'button' }, [p.flag, kind.counts ? p.count : null]);
      p.dot = el('i', { class: 'pin-a' });
      p.dot.style.left = (g.x / COLS * 100).toFixed(2) + '%';
      p.dot.style.top = (g.y / ROWS * 100).toFixed(2) + '%';
      p.stem = GT.svgEl('line', { x1: g.x.toFixed(2), y1: g.y.toFixed(2), x2: g.x.toFixed(2), y2: g.y.toFixed(2) });
      p.btn.addEventListener('click', function () { onPick(g.code); });
      // A tap would leave the tooltip stuck open, so it is for pointers that hover and for keyboard focus.
      p.btn.addEventListener('pointerenter', function (e) { if (e.pointerType !== 'touch') showTip(p); });
      p.btn.addEventListener('pointerleave', function () { hideTip(p); });
      p.btn.addEventListener('focus', function () { if (p.btn.matches(':focus-visible')) showTip(p); });
      p.btn.addEventListener('blur', function () { hideTip(p); });
      stems.appendChild(p.stem);
      stage.insertBefore(p.dot, tip);
      return p;
    }

    function build(servers) {
      pins.forEach(function (p) { p.btn.remove(); p.dot.remove(); });
      stems.textContent = '';
      tipPin = null;
      tip.hidden = true;
      groups = groupsOf(servers);
      pins = groups.map(buildPin);
      pins.forEach(function (p) { stage.insertBefore(p.btn, tip); });
      kind.bind(groups);
    }

    function paint() {
      kind.paint(groups);
      pins.forEach(function (p) {
        var g = p.g;
        var off = g.hosts.length - g.on;
        var dim = g.dim ? ' dim' : '';
        GT.setAttr(p.dot, 'class', 'pin-a ' + g.tone + dim);
        GT.setAttr(p.btn, 'class', 'pin' + dim);
        GT.setAttr(p.stem, 'class', dim.trim());
        GT.setAttr(p.btn, 'aria-pressed', g.code === picked ? 'true' : 'false');
        GT.setAttr(p.btn, 'aria-label', GT.regionName(g.code) + '，' + g.hosts.length + ' 台' + (off ? '，' + off + ' 台離線' : ''));
      });
    }

    function update(now) {
      var resized = false;
      groups.forEach(function (g) {
        g.on = g.hosts.filter(function (s) { return GT.isOnline(s, now); }).length;
        g.state = g.on === g.hosts.length ? 'ok' : g.on ? 'part' : 'off';
        g.tone = g.state;
        g.note = '';
        g.dim = !!active && !active[g.code];
      });
      pins.forEach(function (p) {
        var text = p.g.hosts.length > 1 ? String(p.g.hosts.length) : '';
        if (p.count.textContent !== text) { p.count.textContent = text; resized = true; }
      });
      paint();
      if (resized || !pins.every(function (p) { return p.box; })) layout();
      if (tipPin) { fillTip(now); placeTip(); }
    }

    // Dims every country outside `codes` (null lights them all) and marks the one the list is filtered to.
    function focus(codes, code) {
      active = codes;
      picked = code;
      update(Date.now());
    }

    return { el: box, build: build, update: update, focus: focus, destroy: function () { if (watcher) watcher.disconnect(); } };
  };
})(window);
