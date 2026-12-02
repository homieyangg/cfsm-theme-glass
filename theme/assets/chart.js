/* Minimal SVG line chart: multi-series, gaps on null values, hover tooltip, legend with latest value. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var H = 168;
  var M = { l: 46, r: 10, t: 8, b: 20 };
  var CHAR_W = 5.8; // approximate glyph width of the 10px axis font

  function niceMax(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10));
    var f = v / p;
    var n = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
    return n * p;
  }

  function median(arr) {
    if (!arr.length) return 0;
    var s = arr.slice().sort(function (a, b) { return a - b; });
    return s[Math.floor(s.length / 2)];
  }

  function fmtX(ts, longRange) {
    var d = new Date(ts);
    if (longRange) return GT.pad(d.getMonth() + 1) + '/' + GT.pad(d.getDate()) + ' ' + GT.pad(d.getHours()) + ':00';
    return GT.pad(d.getHours()) + ':' + GT.pad(d.getMinutes());
  }

  // opts: {title, series:[{name, points:[[ts, v|null]], timeoutLabel?}], fmt(v), yMax?, area?, hours}
  GT.Chart = function (host, opts) {
    var self = this;
    var box = GT.el('div', { class: 'chart' });
    var head = GT.el('div', { class: 'chart-head' });
    var title = GT.el('div', { class: 'chart-title', text: opts.title });
    var legend = GT.el('div', { class: 'legend' });
    var stage = GT.el('div', { class: 'stage' });
    var tip = GT.el('div', { class: 'tip', hidden: true });
    head.appendChild(title);
    head.appendChild(legend);
    box.appendChild(head);
    box.appendChild(stage);
    box.appendChild(tip);
    host.appendChild(box);

    var svg = null;
    var width = 0;
    var geo = null;

    function allPoints() {
      var out = [];
      opts.series.forEach(function (s) { s.points.forEach(function (p) { out.push(p); }); });
      return out;
    }

    function buildLegend() {
      legend.textContent = '';
      opts.series.forEach(function (s, i) {
        var last = null;
        for (var k = s.points.length - 1; k >= 0; k--) { last = s.points[k]; break; }
        var text;
        if (!last) text = '--';
        else if (last[1] === null) text = s.timeoutLabel || '--';
        else text = opts.fmt(last[1]);
        legend.appendChild(GT.el('span', { class: 'lg' }, [
          GT.el('i', { class: 's' + (s.color === undefined ? i : s.color) }),
          GT.el('span', { class: 'lg-name', text: s.name }),
          GT.el('b', { text: text })
        ]));
      });
    }

    function draw() {
      width = Math.max(240, stage.clientWidth || 320);
      stage.textContent = '';
      var pts = allPoints();
      var vals = pts.filter(function (p) { return p[1] !== null; });
      svg = GT.svgEl('svg', { viewBox: '0 0 ' + width + ' ' + H, width: width, height: H, role: 'img', 'aria-label': opts.title });
      stage.appendChild(svg);
      if (!vals.length) {
        var empty = GT.svgEl('text', { x: width / 2, y: H / 2, 'text-anchor': 'middle', class: 'ax' });
        empty.textContent = pts.length ? '全部逾時' : '尚無資料';
        svg.appendChild(empty);
        geo = null;
        return;
      }
      var i, tMin = Infinity, tMax = -Infinity, vMax = 0;
      pts.forEach(function (p) {
        if (p[0] < tMin) tMin = p[0];
        if (p[0] > tMax) tMax = p[0];
      });
      vals.forEach(function (p) { if (p[1] > vMax) vMax = p[1]; });
      var yMax = opts.yMax || niceMax(vMax * 1.08);
      if (tMax === tMin) tMax = tMin + 1;
      var labels = [];
      for (i = 0; i <= 4; i++) labels.push(opts.fmtAxis ? opts.fmtAxis(yMax * i / 4) : opts.fmt(yMax * i / 4));
      var ml = Math.max(34, Math.ceil(Math.max.apply(null, labels.map(function (t) { return t.length; })) * CHAR_W) + 12);
      var pw = width - ml - M.r;
      var ph = H - M.t - M.b;
      var X = function (t) { return ml + (t - tMin) / (tMax - tMin) * pw; };
      var Y = function (v) { return M.t + ph - Math.min(v, yMax) / yMax * ph; };
      geo = { tMin: tMin, tMax: tMax, X: X, Y: Y };

      var g;
      for (i = 0; i <= 4; i++) {
        var gy = M.t + ph - i / 4 * ph;
        svg.appendChild(GT.svgEl('line', { x1: ml, x2: width - M.r, y1: gy, y2: gy, class: 'gl' }));
        var lb = GT.svgEl('text', { x: ml - 6, y: gy + 3, 'text-anchor': 'end', class: 'ax' });
        lb.textContent = labels[i];
        svg.appendChild(lb);
      }
      var longRange = (opts.hours || 0) >= 48;
      var nx = width < 420 ? 3 : 5;
      for (i = 0; i < nx; i++) {
        var tt = tMin + (tMax - tMin) * i / (nx - 1);
        var xl = GT.svgEl('text', { x: X(tt), y: H - 5, 'text-anchor': i === 0 ? 'start' : i === nx - 1 ? 'end' : 'middle', class: 'ax' });
        xl.textContent = fmtX(tt, longRange);
        svg.appendChild(xl);
      }

      opts.series.forEach(function (s, si) {
        var cls = 's' + (s.color === undefined ? si : s.color);
        var dts = [];
        for (var k = 1; k < s.points.length; k++) dts.push(s.points[k][0] - s.points[k - 1][0]);
        var gap = median(dts) * 3.5;
        var d = '';
        var area = '';
        var seg = [];
        var flush = function () {
          if (seg.length === 1) {
            svg.appendChild(GT.svgEl('circle', { cx: X(seg[0][0]), cy: Y(seg[0][1]), r: 1.6, class: 'pt ' + cls }));
          } else if (seg.length > 1) {
            seg.forEach(function (p, idx) { d += (idx ? 'L' : 'M') + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); });
            if (opts.area && opts.series.length === 1) {
              area += 'M' + X(seg[0][0]).toFixed(1) + ',' + (M.t + ph);
              seg.forEach(function (p) { area += 'L' + X(p[0]).toFixed(1) + ',' + Y(p[1]).toFixed(1); });
              area += 'L' + X(seg[seg.length - 1][0]).toFixed(1) + ',' + (M.t + ph) + 'Z';
            }
          }
          seg = [];
        };
        s.points.forEach(function (p, idx) {
          if (p[1] === null) {
            flush();
            svg.appendChild(GT.svgEl('line', { x1: X(p[0]), x2: X(p[0]), y1: M.t + ph - 5, y2: M.t + ph, class: 'miss' }));
            return;
          }
          if (idx > 0 && seg.length && gap > 0 && p[0] - seg[seg.length - 1][0] > gap) flush();
          seg.push(p);
        });
        flush();
        if (area) svg.appendChild(GT.svgEl('path', { d: area, class: 'area ' + cls }));
        if (d) svg.appendChild(GT.svgEl('path', { d: d, class: 'pl ' + cls }));
      });

      g = GT.svgEl('line', { class: 'cursor', y1: M.t, y2: M.t + ph, x1: -10, x2: -10 });
      svg.appendChild(g);
      var hit = GT.svgEl('rect', { x: ml, y: M.t, width: pw, height: ph, fill: 'transparent' });
      svg.appendChild(hit);
      hit.addEventListener('pointermove', function (ev) {
        var r = svg.getBoundingClientRect();
        var px = (ev.clientX - r.left) * (width / r.width);
        var t = tMin + (px - ml) / pw * (tMax - tMin);
        showTip(t, g, ev);
      });
      hit.addEventListener('pointerleave', function () { tip.hidden = true; g.setAttribute('x1', -10); g.setAttribute('x2', -10); });
    }

    function nearest(points, t) {
      var best = null, bd = Infinity;
      for (var i = 0; i < points.length; i++) {
        var dd = Math.abs(points[i][0] - t);
        if (dd < bd) { bd = dd; best = points[i]; }
      }
      return best;
    }

    function showTip(t, cursor, ev) {
      if (!geo) return;
      var ref = null;
      opts.series.forEach(function (s) { var n = nearest(s.points, t); if (n && (!ref || Math.abs(n[0] - t) < Math.abs(ref[0] - t))) ref = n; });
      if (!ref) return;
      var x = geo.X(ref[0]);
      cursor.setAttribute('x1', x);
      cursor.setAttribute('x2', x);
      tip.textContent = '';
      tip.appendChild(GT.el('div', { class: 'tip-time', text: GT.fmtDateTime(ref[0]) }));
      opts.series.forEach(function (s, i) {
        var n = nearest(s.points, ref[0]);
        var v = !n ? '--' : n[1] === null ? (s.timeoutLabel || '--') : opts.fmt(n[1]);
        tip.appendChild(GT.el('div', { class: 'tip-row' }, [
          GT.el('i', { class: 's' + (s.color === undefined ? i : s.color) }),
          GT.el('span', { text: s.name }),
          GT.el('b', { text: v })
        ]));
      });
      tip.hidden = false;
      var br = box.getBoundingClientRect();
      var left = ev.clientX - br.left + 12;
      if (left + tip.offsetWidth > br.width - 4) left = ev.clientX - br.left - tip.offsetWidth - 12;
      tip.style.left = Math.max(4, left) + 'px';
      tip.style.top = (ev.clientY - br.top + 12) + 'px';
    }

    self.set = function (next) {
      for (var k in next) opts[k] = next[k];
      buildLegend();
      draw();
    };
    // Redraw only when the container width actually changed.
    var ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(function () {
        var cw = stage.clientWidth;
        if (cw && Math.abs(cw - width) > 1) draw();
      });
      ro.observe(stage);
    }
    self.destroy = function () { if (ro) ro.disconnect(); box.remove(); };
    self.box = box;
    buildLegend();
    draw();
  };
})(window);
