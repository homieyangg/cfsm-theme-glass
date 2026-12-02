/* SVG line chart (multi-series, gaps on null, hover tooltip, legend with latest value), the latency sample strip and the latency sparkline. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var HEIGHT = 176;
  var M = { l: 46, r: 10, t: 8, b: 20 };
  var CHAR_W = 6.3; // glyph width of the 10.5px monospace axis font

  var STEPS = [1, 2, 2.5, 4, 5, 10];
  var BIN_STEPS = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
  var SPARK_H = 14;
  var SPARK_FLOOR = 0.45; // smallest vertical span of a sparkline, as a share of the route's own latency
  var SPARK_MIN_MS = 12;

  // Top of the y-axis as four equal round steps, so every gridline lands on a readable label.
  // Byte scales step in powers of two within their unit (64 / 128 / 192 / 256 KB).
  function axisTop(vMax, o) {
    var q = vMax * 1.08 / 4;
    var step = 1;
    if (q > 0 && o.bytes) {
      var unit = 1;
      while (q / unit >= 1024) unit *= 1024;
      step = BIN_STEPS.filter(function (x) { return x >= q / unit; })[0] * unit;
    } else if (q > 0) {
      var p = Math.pow(10, Math.floor(Math.log(q) / Math.LN10));
      step = STEPS.filter(function (x) { return x >= q / p - 1e-9; })[0] * p;
    }
    if (o.integer) step = Math.max(1, Math.ceil(step));
    return Math.max(step * 4, o.yFloor || 0);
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

  // opts: {title, series:[{name, points:[[ts, v|null]], timeoutLabel?}], fmt(v), fmtAxis?(v), yMax?, yFloor?, bytes?, integer?, area?, hours, height?}
  GT.Chart = function (host, opts) {
    var self = this;
    var H = opts.height || HEIGHT;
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
      // A lone series is drawn in the neutral ink; hues are kept for telling several apart.
      box.classList.toggle('solo', opts.series.length === 1);
      opts.series.forEach(function (s, i) {
        var last = s.points.length ? s.points[s.points.length - 1] : null;
        var text;
        if (!last) text = '--';
        else if (last[1] === null) text = s.timeoutLabel || '--';
        else text = opts.fmt(last[1]);
        // A lone series is already named by the chart title, so only its latest value is shown.
        legend.appendChild(GT.el('span', { class: 'lg' }, opts.series.length === 1 ? [GT.el('b', { text: text })] : [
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
      var yMax = opts.yMax || axisTop(vMax, opts);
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
            svg.appendChild(GT.svgEl('circle', { cx: X(seg[0][0]), cy: Y(seg[0][1]), r: 2, class: 'pt ' + cls }));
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

  // Latency strip over the window: one slot per sample, newest on the right, tinted by latency grade. A sample
  // taken while the route was dropping packets takes the loss colour instead.
  GT.strip = function (cells) {
    var box = GT.el('div', { class: 'strip' });
    var list = [];
    for (var i = 0; i < cells; i++) { list.push(GT.el('i')); box.appendChild(list[i]); }
    var sig = '';

    function set(pingWin, lossWin, key) {
      var pings = Array.isArray(pingWin) ? pingWin : [];
      var losses = Array.isArray(lossWin) ? lossWin : [];
      var next = [];
      for (var c = 0; c < cells; c++) {
        var p = pings[pings.length - cells + c];
        var l = losses[losses.length - cells + c];
        var pv = GT.probe(p ? p[key] : false);
        var lv = GT.probe(l ? l[key] : false);
        if (pv.state === 'off') { next.push(['', '']); continue; }
        var d = new Date(GT.normTs(p.ts));
        var loss = GT.lossText(pv, lv);
        next.push([
          GT.latLevel(pv) + (GT.lossLevel(lv) && pv.state === 'ok' ? ' ls' : ''),
          GT.pad(d.getHours()) + ':' + GT.pad(d.getMinutes()) + ' · ' + GT.probeText(pv, ' ms') + (loss ? ' · ' + loss : '')
        ]);
      }
      var s = next.join(';');
      if (s === sig) return;
      sig = s;
      next.forEach(function (n, idx) {
        if (list[idx].className !== n[0]) list[idx].className = n[0];
        if (n[1]) list[idx].setAttribute('title', n[1]); else list[idx].removeAttribute('title');
      });
    }

    return { el: box, set: set };
  };

  // Latency sparkline over the window. The scale has a floor so a steady route reads as flat and only real
  // excursions move the line. A timeout breaks the line and leaves a tick at the baseline, a lossy sample a
  // shorter one.
  GT.spark = function () {
    var svg = GT.svgEl('svg', { class: 'spark', viewBox: '0 0 100 ' + SPARK_H, preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    var line = svg.appendChild(GT.svgEl('path', { class: 'sp-l' }));
    var miss = svg.appendChild(GT.svgEl('path', { class: 'sp-to' }));
    var lost = svg.appendChild(GT.svgEl('path', { class: 'sp-ls' }));
    var sig = '';

    function set(pingWin, lossWin, key) {
      var pings = Array.isArray(pingWin) ? pingWin : [];
      var losses = Array.isArray(lossWin) ? lossWin : [];
      var vals = pings.map(function (p) { var v = GT.probe(p[key]); return v.state === 'ok' ? v.value : v.state === 'timeout' ? null : undefined; });
      var drops = losses.map(function (l) { var v = GT.probe(l[key]); return v.state === 'ok' && v.value > 0; });
      var s = vals.join(',') + '|' + drops.join(',');
      if (s === sig) return;
      sig = s;
      var nums = vals.filter(function (v) { return typeof v === 'number'; });
      var lo = Math.min.apply(null, nums);
      var hi = Math.max.apply(null, nums);
      var mid = (lo + hi) / 2;
      var span = Math.max(hi - lo, mid * SPARK_FLOOR, SPARK_MIN_MS);
      var n = vals.length;
      var X = function (i) { return (n > 1 ? i / (n - 1) * 100 : 50).toFixed(1); };
      var d = '', dm = '', dl = '', pen = false;
      vals.forEach(function (v, i) {
        if (typeof v !== 'number') {
          pen = false;
          if (v === null) dm += 'M' + X(i) + ' ' + (SPARK_H - 5) + 'V' + SPARK_H;
          return;
        }
        d += (pen ? 'L' : 'M') + X(i) + ' ' + (1.5 + (1 - (v - (mid - span / 2)) / span) * (SPARK_H - 3)).toFixed(1);
        pen = true;
      });
      // The two windows are sampled together but may differ in length, so they are lined up from the newest end.
      drops.forEach(function (on, i) {
        var at = i + n - drops.length;
        if (on && at >= 0) dl += 'M' + X(at) + ' ' + (SPARK_H - 3) + 'V' + SPARK_H;
      });
      line.setAttribute('d', d);
      miss.setAttribute('d', dm);
      lost.setAttribute('d', dl);
    }

    return { el: svg, set: set };
  };
})(window);
