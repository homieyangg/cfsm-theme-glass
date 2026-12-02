/* Dot-grid world map with one pin per region. Land comes from a packed bitmask (Natural Earth 110m land, public
   domain, sampled on a 3-degree grid), so there is no map file to fetch and the dots stay crisp at any size. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var el = GT.el;
  var COLS = 120;
  var ROWS = 49;
  var LAT_TOP = 76;
  var LAT_STEP = 2.598;
  var MAX_NAMES = 3;
  var BAND = 4; // blank rows kept above and below the dots while labels are compact, which go over and under flags
  var LABEL_FLIP_AT = 60; // pins east of this percentage prefer their label on the left
  // Pixel geometry of a pin: the flag's box, and how far a label sits from the flag's centre.
  var FLAG_W = 18;
  var FLAG_H = 14;
  var LABEL_GAP = 14;
  var LABEL_RISE = 10;
  var STACK_GAP = 10;
  var CLEARANCE = 2;
  var SEARCH_BUDGET = 4000;
  var MASK = 'AAACD4B/+AAAAQB/gAAAAAA/q+A/8AAAAhf//jwAA/333bg/8AA+ALf////24////44/gAB/3/f/////A////zwcBgHv////////B///+DAMAAPf///////8A4P/8DoAAAPP//////JAAAD//j4AAC' +
    'Gf/////8DAAAB//7+AAFH//////+CAAAB///+AAD////////AAAAAf//zAAB////////AAAAAf//8AAA/9d////8AAAAAf//gAAF34d////5AAAAAf//AAAHBb8////gAAAAAf/+AAAHAX8///4iAA' +
    'AAAP/+AAAA8A////8mAAAAAH/8AAAH8A////8QAAAAAH/4AAAH/f////+AAAAAAB8IAAAP/+9///8AAAAAAA8AAAAf//+P//8AAAAAAAYIAAAf//fx//wAAAAAAAciAAAf//fg+eAAAAAAAAPgAAAf' +
    '//vA8fCAAAAAAABwAAA///+AYHCAAAAAAAAQAAA///wAYDAAAAAAAAAB8AAf//+AQBAAAAAAAAAD+AAP//+AAEBAAAAAAAAD/gAEP/8AAIMAAAAAAAAD/gAAH/4AAGYAAAAAAAAH/wAAH/wAAG4AAA' +
    'AAAAAH/+AAH/gAACKHAAAAAAAH//AAD/gAAAADgAAAAAAD//AAD/gAAAABAAAAAAAD//AAB/gAAAAAAAAAAAAB/+AAD/yAAAAZAAAAAAAB/+AAD/mAAAB9AAAAAAAAf+AAD/EAAAB/gAAAAAAAf8AA' +
    'B/MAAAH/wAAAAAAAf4AAB/EAAAP/4AAAAAAA/wAAB+AAAAP/4AAAAAAA/gAAA+AAAAP/4AAAAAAA/gAAA8AAAAHv4AAAAAAA/AAAAgAAAAEDwAAAAAAA+AAAAAAAAAABwCAAAAAA4AAAAAAAAAAAAC' +
    'AAAAABwAAAAAAAAAAAgEAAAAABwAAAAAAAAAAAAIAAAAABwAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAA';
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

  // Each land cell is a zero-length segment; the round line cap turns it into a dot.
  function landPath() {
    var bits = w.atob(MASK);
    var d = '';
    for (var i = 0; i < COLS * ROWS; i++) {
      if (bits.charCodeAt(i >> 3) & (0x80 >> (i & 7))) d += 'M' + (i % COLS + 0.5) + ' ' + (Math.floor(i / COLS) + 0.5) + 'h.01';
    }
    return d;
  }

  function overlaps(a, b) {
    return a.l < b.r + CLEARANCE && a.r > b.l - CLEARANCE && a.t < b.b + CLEARANCE && a.b > b.t - CLEARANCE;
  }

  GT.worldMap = function () {
    var svg = GT.svgEl('svg', { 'aria-hidden': 'true' });
    svg.appendChild(GT.svgEl('path', { d: landPath() }));
    var box = el('div', { class: 'map' }, [svg]);
    var pins = [];
    var watcher = w.ResizeObserver ? new w.ResizeObserver(function () { layout(); }) : null;
    if (watcher) watcher.observe(box);
    frame(false);

    // Sets the drawing up for labels with names or compact ones; the viewBox gives the box its height.
    function frame(compact) {
      var band = compact ? BAND : 0;
      var rows = ROWS + 2 * band;
      box.classList.toggle('compact', compact);
      svg.setAttribute('viewBox', '0 ' + -band + ' ' + COLS + ' ' + rows);
      pins.forEach(function (p) { p.top = (band + p.row) / rows; p.el.style.top = (p.top * 100).toFixed(2) + '%'; });
    }

    // The places a label can go, most wanted first. With names it reads best beside the flag: on its own side with
    // the name level with the flag, then with the last line level, then the same on the other side, and centred
    // under or over the flag only when those are taken. A compact label is two short lines and goes centred first.
    function spotsFor(p, x, y, bw, compact) {
      var lw = p.label.offsetWidth;
      var lh = p.label.offsetHeight;
      var east = p.x > LABEL_FLIP_AT;
      var spot = function (l, t, align) { return { l: Math.round(l), r: Math.round(l) + lw, t: Math.round(t), b: Math.round(t) + lh, align: align }; };
      var beside = function (left, up) {
        return spot(left ? x - LABEL_GAP - lw : x + LABEL_GAP, up ? y + LABEL_RISE - lh : y - LABEL_RISE, left ? ' l' : '');
      };
      // A centred label slides sideways rather than leave the map.
      var cx = Math.max(0, Math.min(bw - lw, x - lw / 2));
      var beside4 = [beside(east, false), beside(east, true), beside(!east, false), beside(!east, true)];
      var centred = [spot(cx, y + STACK_GAP, ' c'), spot(cx, y - STACK_GAP - lh, ' c')];
      return compact ? centred.concat(beside4) : beside4.concat(centred);
    }

    // Picks one spot per label so that none leaves the map or touches a flag or another label. Taking the first
    // free spot in turn is not enough on a phone-width map, where one label can box in its neighbours, so this
    // backtracks, within a budget that keeps a crowded map from stalling.
    function arrange(compact) {
      frame(compact);
      var bw = box.clientWidth;
      var bh = box.clientHeight;
      var at = pins.map(function (p) { return { x: p.x / 100 * bw, y: p.top * bh }; });
      var flags = at.map(function (c) {
        return { l: c.x - FLAG_W / 2, r: c.x + FLAG_W / 2, t: c.y - FLAG_H / 2, b: c.y + FLAG_H / 2 };
      });
      var open = pins.map(function (p, i) {
        return spotsFor(p, at[i].x, at[i].y, bw, compact).filter(function (r) {
          return r.l >= 0 && r.r <= bw && r.t >= 0 && r.b <= bh && !flags.some(function (f) { return overlaps(r, f); });
        });
      });
      // Pins near the left and right edges have the fewest usable spots, so the search settles them first.
      var edge = function (i) { return Math.min(pins[i].x, 100 - pins[i].x); };
      var order = pins.map(function (p, i) { return i; }).sort(function (a, b) { return edge(a) - edge(b); });
      var picked = [];
      var budget = SEARCH_BUDGET;
      var clear = function (r) { return !picked.some(function (q) { return q && overlaps(r, q); }); };
      var solve = function (n) {
        if (n === order.length) return true;
        var i = order[n];
        return open[i].some(function (r) {
          if (budget-- <= 0 || !clear(r)) return false;
          picked[i] = r;
          if (solve(n + 1)) return true;
          picked[i] = null;
          return false;
        });
      };
      var all = solve(0);
      // When not every label fits, they are handed out in the site's own host order and the other flags stay bare.
      if (!all) {
        picked = [];
        open.forEach(function (spots, i) { picked[i] = spots.filter(clear)[0] || null; });
      }
      return { all: all, at: at, picked: picked };
    }

    // Labels carry the host names when every one of them fits that way, and only the speeds when not.
    function layout() {
      if (!box.clientWidth) return;
      // A bare pin's label is not rendered, so it comes back first to be measured.
      pins.forEach(function (p) { p.el.classList.remove('bare'); });
      var fit = arrange(false);
      if (!fit.all) fit = arrange(true);
      pins.forEach(function (p, i) {
        var r = fit.picked[i];
        p.el.className = 'pin' + (r ? r.align : ' bare');
        if (!r) return;
        p.label.style.left = (r.l - fit.at[i].x).toFixed(2) + 'px';
        p.label.style.top = (r.t - fit.at[i].y).toFixed(2) + 'px';
      });
      pins.forEach(function (p) { p.size = sizeOf(p); });
    }

    function sizeOf(p) { return p.label.offsetWidth + 'x' + p.label.offsetHeight; }

    function build(servers) {
      pins.forEach(function (p) { p.el.remove(); });
      pins = [];
      var byRegion = {};
      servers.forEach(function (s) {
        var code = String(s.region || '').toUpperCase();
        if (place(code)) (byRegion[code] = byRegion[code] || []).push(s);
      });
      Object.keys(byRegion).forEach(function (code) {
        var geo = place(code);
        var list = byRegion[code];
        var title = list.map(function (s) { return s.name || s.id; }).join('、');
        var names = list.slice(0, MAX_NAMES).map(function (s) {
          var n = { s: s, name: el('span'), off: el('span', { class: 'bad' }) };
          n.a = el('a', { class: 'pin-n', href: '#/server/' + encodeURIComponent(s.id) }, [n.name, n.off]);
          return n;
        });
        var p = {
          list: list, names: names, size: '', up: el('span'), down: el('span'),
          x: (geo[1] + 180) / 360 * 100, row: (LAT_TOP - geo[0]) / LAT_STEP
        };
        p.speed = el('span', { class: 'pin-s sp' }, [p.up, p.down]);
        // A compact label has no names, so the pin itself has to say when nothing there is reporting.
        p.out = el('span', { class: 'pin-s out bad', text: '離線', hidden: true });
        p.label = el('div', { class: 'pin-l' }, names.map(function (n) { return n.a; }).concat([
          list.length > MAX_NAMES ? el('span', { class: 'pin-s more', text: '另 ' + (list.length - MAX_NAMES) + ' 台' }) : null, p.speed, p.out
        ]));
        p.el = el('div', { class: 'pin' }, [
          el('a', { class: 'pin-f', href: '#/server/' + encodeURIComponent(list[0].id), title: title, 'aria-label': title }, [
            el('img', { class: 'flag', src: GT.flagUrl(code), alt: '' })
          ]),
          p.label
        ]);
        p.el.style.left = p.x.toFixed(2) + '%';
        box.appendChild(p.el);
        pins.push(p);
      });
      frame(false);
    }

    function update(now) {
      pins.forEach(function (p) {
        var up = 0, down = 0, online = 0;
        p.list.forEach(function (s) {
          if (!GT.isOnline(s, now)) return;
          online++;
          up += GT.num(s.net_out_speed);
          down += GT.num(s.net_in_speed);
        });
        p.names.forEach(function (n) {
          var on = GT.isOnline(n.s, now);
          GT.setText(n.name, n.s.name || '-');
          GT.setText(n.off, on ? '' : '離線');
          n.a.classList.toggle('off', !on);
        });
        GT.setText(p.up, '↑ ' + GT.fmtSpeed(up));
        GT.setText(p.down, '↓ ' + GT.fmtSpeed(down));
        p.speed.hidden = !online;
        p.out.hidden = online > 0;
      });
      // A label that changed size may no longer fit where it is, so the spots are picked again.
      if (pins.some(function (p) { return p.size !== sizeOf(p); })) layout();
    }

    return { el: box, build: build, update: update, destroy: function () { if (watcher) watcher.disconnect(); } };
  };
})(window);
