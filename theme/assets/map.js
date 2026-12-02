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
  var LABEL_FLIP_AT = 60; // pins east of this percentage prefer their label on the left
  // Pixel geometry of a pin; keep in step with .pin and .pin-l in app.css.
  var FLAG_W = 18;
  var FLAG_H = 14;
  var LABEL_GAP = 14;
  var LABEL_RISE = 10;
  var MASK = 'AAACD4B/+AAAAQB/gAAAAAA/q+A/8AAAAhf//jwAA/333bg/8AA+ALf////24////44/gAB/3/f/////A////zwcBgHv////////B///+DAMAAPf///////8A4P/8DoAAAPP//////JAAAD//j4AAC' +
    'Gf/////8DAAAB//7+AAFH//////+CAAAB///+AAD////////AAAAAf//zAAB////////AAAAAf//8AAA/9d////8AAAAAf//gAAF34d////5AAAAAf//AAAHBb8////gAAAAAf/+AAAHAX8///4iAA' +
    'AAAP/+AAAA8A////8mAAAAAH/8AAAH8A////8QAAAAAH/4AAAH/f////+AAAAAAB8IAAAP/+9///8AAAAAAA8AAAAf//+P//8AAAAAAAYIAAAf//fx//wAAAAAAAciAAAf//fg+eAAAAAAAAPgAAAf' +
    '//vA8fCAAAAAAABwAAA///+AYHCAAAAAAAAQAAA///wAYDAAAAAAAAAB8AAf//+AQBAAAAAAAAAD+AAP//+AAEBAAAAAAAAD/gAEP/8AAIMAAAAAAAAD/gAAH/4AAGYAAAAAAAAH/wAAH/wAAG4AAA' +
    'AAAAAH/+AAH/gAACKHAAAAAAAH//AAD/gAAAADgAAAAAAD//AAD/gAAAABAAAAAAAD//AAB/gAAAAAAAAAAAAB/+AAD/yAAAAZAAAAAAAB/+AAD/mAAAB9AAAAAAAAf+AAD/EAAAB/gAAAAAAAf8AA' +
    'B/MAAAH/wAAAAAAAf4AAB/EAAAP/4AAAAAAA/wAAB+AAAAP/4AAAAAAA/gAAA+AAAAP/4AAAAAAA/gAAA8AAAAHv4AAAAAAA/AAAAgAAAAEDwAAAAAAA+AAAAAAAAAABwCAAAAAA4AAAAAAAAAAAAC' +
    'AAAAABwAAAAAAAAAAAgEAAAAABwAAAAAAAAAAAAIAAAAABwAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAA';
  // One representative data-centre city per ISO country code: "CC lat lon".
  var PLACES = 'US 39 -98|CA 44 -79|MX 19 -99|BR -23.5 -46.6|AR -34.6 -58.4|CL -33.4 -70.7|CO 4.7 -74.1|PE -12 -77|GB 51.5 -0.1|IE 53.3 -6.3|FR 48.9 2.4|DE 50.1 8.7|' +
    'NL 52.4 4.9|BE 50.8 4.4|LU 49.6 6.1|CH 47.4 8.5|AT 48.2 16.4|IT 45.5 9.2|ES 40.4 -3.7|PT 38.7 -9.1|DK 55.7 12.6|SE 59.3 18.1|NO 59.9 10.8|FI 60.2 24.9|' +
    'IS 64.1 -21.9|PL 52.2 21|CZ 50.1 14.4|SK 48.1 17.1|HU 47.5 19|RO 44.4 26.1|BG 42.7 23.3|GR 38 23.7|TR 41 29|UA 50.5 30.5|RU 55.8 37.6|EE 59.4 24.8|' +
    'LV 56.9 24.1|LT 54.7 25.3|MD 47 28.9|RS 44.8 20.5|HR 45.8 16|SI 46.1 14.5|CY 35.2 33.4|JP 35.7 139.7|KR 37.6 127|CN 31.2 121.5|HK 22.3 114.2|MO 22.2 113.5|' +
    'TW 25 121.5|SG 1.4 103.8|MY 3.1 101.7|TH 13.8 100.5|VN 10.8 106.7|PH 14.6 121|ID -6.2 106.8|IN 19.1 72.9|PK 24.9 67|BD 23.8 90.4|KZ 43.2 76.9|AE 25.2 55.3|' +
    'SA 24.7 46.7|IL 32.1 34.8|QA 25.3 51.5|BH 26.2 50.6|KH 11.6 104.9|MM 16.8 96.2|NP 27.7 85.3|LK 6.9 79.9|MN 47.9 106.9|AU -33.9 151.2|NZ -36.8 174.8|ZA -26.2 28|' +
    'EG 30 31.2|NG 6.5 3.4|KE -1.3 36.8|MA 33.6 -7.6';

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

  function overlaps(a, b) { return a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t; }

  GT.worldMap = function () {
    var svg = GT.svgEl('svg', { viewBox: '0 0 ' + COLS + ' ' + ROWS, 'aria-hidden': 'true' });
    svg.appendChild(GT.svgEl('path', { d: landPath() }));
    var box = el('div', { class: 'map' }, [svg]);
    var pins = [];
    var watcher = w.ResizeObserver ? new w.ResizeObserver(function () { layout(); }) : null;
    if (watcher) watcher.observe(box);

    // A label sits beside its flag, name level with it. Each takes the first of four spots (its own side, then
    // raised so the last line is level, then the same on the other side) that stays inside the map and clear of
    // every flag and of the labels placed before it. Pins near the edges have the fewest spots, so they pick first.
    function layout() {
      var bw = box.clientWidth;
      var bh = box.clientHeight;
      if (!bw) return;
      var at = function (p) { return { x: p.x / 100 * bw, y: p.y / 100 * bh }; };
      var taken = pins.map(function (p) {
        var c = at(p);
        return { l: c.x - FLAG_W / 2, r: c.x + FLAG_W / 2, t: c.y - FLAG_H / 2, b: c.y + FLAG_H / 2 };
      });
      pins.forEach(function (p) {
        var c = at(p);
        var lw = p.label.offsetWidth;
        var lh = p.label.offsetHeight;
        var east = p.x > LABEL_FLIP_AT;
        var spots = [[east, false], [east, true], [!east, false], [!east, true]].map(function (o) {
          var l = o[0] ? c.x - LABEL_GAP - lw : c.x + LABEL_GAP;
          var t = o[1] ? c.y + LABEL_RISE - lh : c.y - LABEL_RISE;
          return { left: o[0], up: o[1], l: l, r: l + lw, t: t, b: t + lh };
        });
        var inside = spots.filter(function (r) { return r.l >= 0 && r.r <= bw; });
        var free = inside.filter(function (r) {
          return r.t >= 0 && r.b <= bh && !taken.some(function (t) { return overlaps(r, t); });
        })[0] || inside[0] || spots[0];
        var cls = 'pin' + (free.left ? ' l' : '') + (free.up ? ' up' : '');
        if (p.el.className !== cls) p.el.className = cls;
        taken.push(free);
      });
    }

    // Returns how many pins were placed, so the caller can drop the map when no host has a known region.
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
        var names = list.slice(0, MAX_NAMES).map(function (s) {
          var n = { s: s, name: el('span'), off: el('span', { class: 'bad' }) };
          n.a = el('a', { class: 'pin-n', href: '#/server/' + encodeURIComponent(s.id) }, [n.name, n.off]);
          return n;
        });
        var more = list.length > MAX_NAMES ? el('span', { class: 'pin-s', text: '另 ' + (list.length - MAX_NAMES) + ' 台' }) : null;
        var speed = el('span', { class: 'pin-s' });
        var label = el('div', { class: 'pin-l' }, names.map(function (n) { return n.a; }).concat([more, speed]));
        var pin = el('div', { class: 'pin' }, [el('img', { class: 'flag', src: GT.flagUrl(code), alt: '' }), label]);
        var p = {
          el: pin, label: label, list: list, names: names, speed: speed, online: -1,
          x: (geo[1] + 180) / 360 * 100, y: (LAT_TOP - geo[0]) / (ROWS * LAT_STEP) * 100
        };
        pin.style.left = p.x.toFixed(2) + '%';
        pin.style.top = p.y.toFixed(2) + '%';
        box.appendChild(pin);
        pins.push(p);
      });
      pins.sort(function (a, b) { return Math.min(a.x, 100 - a.x) - Math.min(b.x, 100 - b.x); });
      return pins.length;
    }

    function update(now) {
      var resized = false;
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
        GT.setText(p.speed, online ? '↑ ' + GT.fmtSpeed(up) + ' ↓ ' + GT.fmtSpeed(down) : '');
        // A host going offline or coming back changes the label's height, so the spots are picked again.
        if (p.online !== online) { p.online = online; resized = true; }
      });
      if (resized) layout();
    }

    return { el: box, build: build, update: update, destroy: function () { if (watcher) watcher.disconnect(); } };
  };
})(window);
