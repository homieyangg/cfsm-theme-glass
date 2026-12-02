/* Dark-theme backdrop and map effects, all behind or between the data and never on it: the artwork with a dial
   registered on its painted circle, stars, pointer parallax, and on the map the routes from the measuring origin,
   each with a light that takes as long to arrive as that country's latency.
   One loop held to about 30 fps drives the canvases. It stops while the tab is hidden, everything is static under
   prefers-reduced-motion, and theme_options.backdrop can hold it still or switch it off. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var doc = w.document;
  var root = doc.documentElement;
  var el = GT.el;
  var svgEl = GT.svgEl;
  var TAU = Math.PI * 2;
  var MODES = ['on', 'still', 'off'];
  var ORIGIN = 'TW'; // the country the latency probes measure from
  var NAP_MS = 26; // sleep after each frame; the next display tick after it makes 30 fps at 60 Hz and 120 Hz
  var SKY_EVERY = 3; // the twinkle is slow enough to redraw on every third frame
  // The circle painted into the artwork, fitted as an ellipse in image pixels. The dial and the rim light turn
  // inside a box that carries its tilt and squash, so they appear to turn in the circle's own plane.
  var ART = { w: 2560, h: 1429, cx: 272.9, cy: 820.6, rim: 460.4, tilt: 43.6, squash: 0.6093 };
  var STARS = 150;
  var STARS_SMALL = 46;
  var TINTS = ['#ffffff', '#ffe2a6', '#cdbcff'];
  var GOLD = '241,197,108';
  var CORE = '255,244,216';
  var DRIFT = { art: 8, sky: 16 }; // px each layer moves against the pointer; app.css oversizes the layers to match
  var CYCLE = 7200; // ms between bursts from the origin
  var REST = 5200; // every light has landed and faded by now, so the map canvas is left alone until the next burst
  var LAUNCH_MS = 1100;
  var RIPPLE_MS = 1200;
  var TRAVEL_MIN = 700;
  var TRAVEL_MAX = 3800;
  var MS_PER_LATENCY = 14; // flight time per ms of measured latency
  var MS_PER_CELL = 60; // flight time per grid cell, for a country with no latency reading

  var mode = 'off'; // one of MODES, from theme_options.backdrop
  var wall = false; // the admin's own background image is showing, so the artwork and its dial stay out
  var open = false; // the backdrop is showing: dark theme and not switched off
  var art = null;
  var reg = null;
  var sky = null;
  var sctx = null;
  var asked = false;
  var stars = [];
  var skyW = 0;
  var skyH = 0;
  var layer = null; // the map's effect layer while the home page is up
  var raf = 0;
  var timer = 0;
  var beat = 0;
  var aim = { x: 0, y: 0 };
  var at = { x: 0, y: 0 };
  var drift = 0;

  function media(q) { return w.matchMedia ? w.matchMedia(q) : { matches: false }; }
  var reduce = media('(prefers-reduced-motion: reduce)');
  var small = media('(max-width: 760px)');
  var fine = media('(hover: hover) and (pointer: fine)');

  function animated() { return open && mode === 'on' && !reduce.matches; }

  // Matches a canvas's bitmap to its laid-out size and returns that size in CSS pixels.
  function fit(canvas, ctx) {
    var k = Math.min(w.devicePixelRatio || 1, 2);
    var cw = canvas.offsetWidth;
    var ch = canvas.offsetHeight;
    canvas.width = Math.round(cw * k);
    canvas.height = Math.round(ch * k);
    ctx.setTransform(k, 0, 0, k, 0, 0);
    return [cw, ch];
  }

  // Seeded, so the sky is the same on every visit.
  function seedStars() {
    var seed = 20261202;
    var rnd = function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
    var n = small.matches ? STARS_SMALL : STARS;
    stars = [];
    for (var i = 0; i < n; i++) {
      var tint = rnd();
      stars.push({
        // Denser towards the top, where the open bands are.
        x: rnd(), y: Math.pow(rnd(), 1.7), r: 0.5 + rnd() * 0.9, a: 0.35 + rnd() * 0.6,
        w: 0.5 + rnd() * 1.6, p: rnd() * TAU, c: TINTS[tint < 0.6 ? 0 : tint < 0.85 ? 1 : 2], flare: rnd() < 0.1
      });
    }
  }

  // t is the clock in seconds; null draws the sky at rest.
  function drawSky(t) {
    sctx.clearRect(0, 0, skyW, skyH);
    stars.forEach(function (s) {
      var k = t === null ? 0.7 : 0.5 + 0.5 * Math.sin(t * s.w + s.p);
      var x = s.x * skyW;
      var y = s.y * skyH;
      var a = s.a * (0.2 + 0.8 * k);
      sctx.globalAlpha = a;
      sctx.fillStyle = s.c;
      sctx.beginPath();
      sctx.arc(x, y, s.r, 0, TAU);
      sctx.fill();
      if (!s.flare || k <= 0.55) return;
      var len = s.r * 6 * (k - 0.55) / 0.45;
      sctx.globalAlpha = a * 0.55;
      sctx.fillRect(x - len, y - 0.3, len * 2, 0.6);
      sctx.fillRect(x - 0.3, y - len, 0.6, len * 2);
    });
    sctx.globalAlpha = 1;
  }

  function polar(r, deg) {
    var a = deg * Math.PI / 180;
    return (Math.cos(a) * r).toFixed(1) + ' ' + (Math.sin(a) * r).toFixed(1);
  }
  function plate(cls, parts) {
    var S = 560;
    var svg = svgEl('svg', { class: cls, width: S * 2, height: S * 2, viewBox: [-S, -S, S * 2, S * 2].join(' '), style: 'left:' + -S + 'px;top:' + -S + 'px' });
    parts.forEach(function (p) { svg.appendChild(p); });
    return svg;
  }

  // A graduated dial just outside the painted rim, and a light that runs along the rim itself: 5-degree segments
  // fading away from the head.
  function buildRing() {
    var r1 = ART.rim * 1.07;
    var dial = [svgEl('circle', { r: r1, opacity: 0.4 })];
    var sweep = [];
    var i, fade, d;
    for (i = 0; i < 120; i++) {
      dial.push(svgEl('line', { x1: r1, y1: 0, x2: r1 + (i % 5 ? 9 : 20), y2: 0, transform: 'rotate(' + i * 3 + ')', opacity: i % 5 ? 0.4 : 0.8 }));
    }
    for (i = 0; i < 16; i++) {
      fade = (1 - i / 16) * (1 - i / 16);
      d = 'M' + polar(ART.rim, i * 5) + 'A' + ART.rim + ' ' + ART.rim + ' 0 0 1 ' + polar(ART.rim, i * 5 + 5);
      sweep.push(svgEl('path', { class: 'halo', d: d, opacity: (fade * 0.26).toFixed(3) }));
      sweep.push(svgEl('path', { d: d, opacity: fade.toFixed(3) }));
    }
    sweep.push(svgEl('path', { class: 'head', d: 'M' + polar(ART.rim, 0) + 'l0 0' }));
    reg.appendChild(el('div', {
      class: 'plane',
      style: 'left:' + ART.cx + 'px;top:' + ART.cy + 'px;transform:rotate(' + ART.tilt + 'deg) scaleY(' + ART.squash + ')'
    }, [plate('dial', dial), plate('sweep', sweep)]));
  }

  // Same arithmetic as background-size: cover, with the horizontal focal point the stylesheet keeps in --art-x.
  function placeRing() {
    var aw = art.offsetWidth;
    var ah = art.offsetHeight;
    var k = Math.max(aw / ART.w, ah / ART.h);
    var focal = parseFloat(w.getComputedStyle(art).getPropertyValue('--art-x'));
    if (!isFinite(focal)) focal = 0.5;
    reg.style.transform = 'translate(' + ((aw - ART.w * k) * focal).toFixed(2) + 'px,' + ((ah - ART.h * k) * 0.5).toFixed(2) + 'px) scale(' + k.toFixed(5) + ')';
  }

  // The artwork fades in once its file has arrived, rather than popping in over the flat backdrop colour.
  function reveal() {
    var m = /url\(["']?(.+?)["']?\)/.exec(w.getComputedStyle(art).backgroundImage || '');
    var img = new w.Image();
    var show = function () { art.classList.add('in'); };
    asked = true;
    if (!m) { show(); return; }
    img.onload = show;
    img.onerror = show;
    img.src = m[1];
  }

  function buildBackdrop() {
    sky = el('canvas', { class: 'bd-sky' });
    sctx = sky.getContext('2d');
    var box = el('div', { class: 'backdrop', 'aria-hidden': 'true' });
    if (!wall) {
      reg = el('div', { class: 'bd-reg' });
      art = el('div', { class: 'bd-art' }, [reg]);
      buildRing();
      box.appendChild(art);
    }
    box.appendChild(sky);
    doc.body.insertBefore(box, doc.body.firstChild);
    seedStars();
  }

  function layout() {
    if (!open) return;
    var size = fit(sky, sctx);
    skyW = size[0];
    skyH = size[1];
    if (art) placeRing();
    drawSky(animated() ? 0 : null);
  }

  function shift(node, depth) {
    if (node) node.style.transform = 'translate3d(' + (-at.x * depth).toFixed(2) + 'px,' + (-at.y * depth * 0.7).toFixed(2) + 'px,0)';
  }
  // Parallax has its own short-lived loop, which ends as soon as the layers have settled.
  function settle() {
    at.x += (aim.x - at.x) * 0.06;
    at.y += (aim.y - at.y) * 0.06;
    shift(art, DRIFT.art);
    shift(sky, DRIFT.sky);
    drift = Math.abs(aim.x - at.x) + Math.abs(aim.y - at.y) > 0.002 ? w.requestAnimationFrame(settle) : 0;
  }
  function onPointer(e) {
    if (!animated() || small.matches) return;
    aim.x = e.clientX / w.innerWidth * 2 - 1;
    aim.y = e.clientY / w.innerHeight * 2 - 1;
    if (!drift) drift = w.requestAnimationFrame(settle);
  }

  // Mean latency over a country's online hosts and the routes they probe, or null when none has a reading.
  function latencyOf(g, now) {
    var sum = 0;
    var n = 0;
    g.hosts.forEach(function (s) {
      if (!GT.isOnline(s, now)) return;
      GT.NODES.forEach(function (node) {
        var p = GT.probe(s['ping_' + node.key]);
        if (p.state === 'ok') { sum += p.value; n++; }
      });
    });
    return n ? sum / n : null;
  }

  // One route per country from the origin, bowed north. A route that is shorter across the Pacific leaves the right
  // edge and comes back in on the left, so its end point lies outside the grid.
  function routeOf(o, g, i, now) {
    var cols = GT.mapGrid.cols;
    var ex = g.x;
    if (Math.abs(g.x - o.x) > cols / 2) ex += g.x < o.x ? cols : -cols;
    var dx = ex - o.x;
    var dy = g.y - o.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.5) return null;
    var nx = dy / len;
    var ny = -dx / len;
    if (ny > 0) { nx = -nx; ny = -ny; }
    var bow = Math.min(len * (0.15 + (i % 4) * 0.04), 10);
    var ms = latencyOf(g, now);
    return {
      sx: o.x, sy: o.y, ex: ex, ey: g.y, cx: (o.x + ex) / 2 + nx * bow, cy: (o.y + g.y) / 2 + ny * bow,
      wrap: ex === g.x ? 0 : ex > g.x ? -cols : cols, on: g.on > 0, dim: !!g.dim,
      travel: Math.max(TRAVEL_MIN, Math.min(TRAVEL_MAX, ms === null ? len * MS_PER_CELL : ms * MS_PER_LATENCY))
    };
  }

  function along(m, r, t) {
    var cols = GT.mapGrid.cols;
    var u = 1 - t;
    var x = u * u * r.sx + 2 * u * t * r.cx + t * t * r.ex;
    var y = u * u * r.sy + 2 * u * t * r.cy + t * t * r.ey;
    return [((x % cols) + cols) % cols / cols * m.w, y / GT.mapGrid.rows * m.h];
  }
  function dot(ctx, p, r, alpha, rgb) {
    ctx.fillStyle = 'rgba(' + rgb + ',' + alpha.toFixed(3) + ')';
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, TAU);
    ctx.fill();
  }
  function ripple(ctx, p, e, reach) {
    ctx.strokeStyle = 'rgba(' + GOLD + ',' + (0.75 * (1 - e)).toFixed(3) + ')';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(p[0], p[1], 2.5 + reach * (1 - (1 - e) * (1 - e)), 0, TAU);
    ctx.stroke();
    dot(ctx, p, 2.2, 0.8 * (1 - e), CORE);
  }
  function comet(ctx, m, r, p, k) {
    for (var j = 9; j >= 1; j--) {
      if (p - j * 0.013 > 0) dot(ctx, along(m, r, p - j * 0.013), 1.3 - j * 0.09, 0.5 * (1 - j / 10), GOLD);
    }
    var head = along(m, r, p);
    dot(ctx, head, 5 * k, 0.16, GOLD);
    dot(ctx, head, 3 * k, 0.3, GOLD);
    dot(ctx, head, 1.6, 1, CORE);
  }

  // One burst leaves the origin per cycle. Each light flies for its route's travel time, then rings once where it
  // lands. Offline and filtered-out countries get no light.
  function drawMap(m, now) {
    var t = now % CYCLE;
    var k = small.matches ? 0.6 : 1;
    var flying = false;
    if (t > REST && m.blank) return;
    m.ctx.clearRect(0, 0, m.w, m.h);
    m.blank = t > REST;
    if (m.blank) return;
    m.routes.forEach(function (r) {
      if (!r.on || r.dim) return;
      flying = true;
      if (t <= r.travel) comet(m.ctx, m, r, t / r.travel, k);
      else if (t - r.travel < RIPPLE_MS) ripple(m.ctx, along(m, r, 1), (t - r.travel) / RIPPLE_MS, 13 * k);
    });
    if (flying && t < LAUNCH_MS) ripple(m.ctx, [m.o.x / GT.mapGrid.cols * m.w, m.o.y / GT.mapGrid.rows * m.h], t / LAUNCH_MS, 12 * k);
  }

  function reticle(o) {
    var svg = svgEl('svg', {
      class: 'reticle', viewBox: '-17 -17 34 34', 'aria-hidden': 'true',
      style: 'left:' + (o.x / GT.mapGrid.cols * 100).toFixed(2) + '%;top:' + (o.y / GT.mapGrid.rows * 100).toFixed(2) + '%'
    });
    svg.appendChild(svgEl('circle', { r: 11 }));
    svg.appendChild(svgEl('circle', { class: 'in', r: 7.5 }));
    for (var i = 0; i < 12; i++) svg.appendChild(svgEl('line', { x1: 11, y1: 0, x2: i % 3 ? 13 : 15.5, y2: 0, transform: 'rotate(' + i * 30 + ')' }));
    return svg;
  }

  // The map's own layers, slotted between the land and the labels: static routes, a canvas for the travelling
  // lights, and a reticle on the origin. Returns null when the backdrop is switched off.
  function mapLayer(stage, svg, legend) {
    var o = GT.mapGrid.at(ORIGIN);
    if (mode === 'off' || !o) return null;
    var lines = svgEl('svg', { class: 'arcs', viewBox: '0 0 ' + GT.mapGrid.cols + ' ' + GT.mapGrid.rows, 'aria-hidden': 'true' });
    var canvas = el('canvas', { class: 'fxc', 'aria-hidden': 'true' });
    var m = { ctx: canvas.getContext('2d'), w: 0, h: 0, o: o, routes: [], seen: true, blank: false };
    var sig = '';
    var next = svg.nextSibling;
    var size = function () { var s = fit(canvas, m.ctx); m.w = s[0]; m.h = s[1]; m.blank = false; };
    var sizer = w.ResizeObserver ? new w.ResizeObserver(size) : null;
    var seer = w.IntersectionObserver ? new w.IntersectionObserver(function (e) { m.seen = e[e.length - 1].isIntersecting; }) : null;

    [lines, canvas, reticle(o)].forEach(function (n) { stage.insertBefore(n, next); });
    legend.appendChild(el('span', { class: 'org' }, [el('i'), el('span', { text: '量測起點 ' + GT.regionName(ORIGIN) })]));
    if (sizer) sizer.observe(canvas);
    if (seer) seer.observe(canvas);
    layer = m;

    function drawLines() {
      lines.textContent = '';
      m.routes.forEach(function (r) {
        var attrs = { class: 'arc' + (r.on ? '' : ' off') + (r.dim ? ' dim' : ''), d: 'M' + r.sx.toFixed(2) + ' ' + r.sy.toFixed(2) + 'Q' + r.cx.toFixed(2) + ' ' + r.cy.toFixed(2) + ' ' + r.ex.toFixed(2) + ' ' + r.ey.toFixed(2) };
        lines.appendChild(svgEl('path', attrs));
        if (!r.wrap) return;
        attrs.transform = 'translate(' + r.wrap + ')';
        lines.appendChild(svgEl('path', attrs));
      });
    }

    return {
      // groups are the map's own: one per country, with its grid position, hosts, online count and dim flag.
      set: function (groups, now) {
        var was = sig;
        sig = groups.map(function (g) { return g.code + (g.on ? '' : '!') + (g.dim ? '~' : ''); }).join(' ');
        m.routes = groups.map(function (g, i) { return routeOf(o, g, i, now); }).filter(Boolean);
        if (sig !== was) drawLines();
        if (!sizer && !m.w) size();
      },
      destroy: function () {
        if (sizer) sizer.disconnect();
        if (seer) seer.disconnect();
        if (layer === m) layer = null;
      }
    };
  }

  // After a frame the loop sleeps before asking for the next one, so the browser is not woken at the display's
  // full rate just to be told there is nothing to draw yet.
  function ask() {
    timer = 0;
    raf = w.requestAnimationFrame(frame);
  }
  function frame(now) {
    raf = 0;
    timer = w.setTimeout(ask, NAP_MS);
    if (++beat % SKY_EVERY === 0) drawSky(now / 1000);
    if (layer && layer.seen && layer.w) drawMap(layer, now);
  }
  function run() {
    var go = animated() && !doc.hidden;
    if (go === !!(raf || timer)) return;
    if (go) { ask(); return; }
    w.cancelAnimationFrame(raf);
    w.clearTimeout(timer);
    raf = timer = 0;
  }

  // Re-read the state the backdrop depends on: called once the config is in, and whenever light or dark changes.
  function sync() {
    if (mode === 'off') return;
    open = root.getAttribute('data-theme') === 'dark';
    root.classList.toggle('open', open);
    root.classList.toggle('art', open && !wall);
    if (open && art && !asked) reveal();
    layout();
    if (!animated() && layer) layer.ctx.clearRect(0, 0, layer.w, layer.h);
    run();
  }

  GT.fx = {
    // option is theme_options.backdrop; hasWall says the admin has set a background image of their own.
    init: function (option, hasWall) {
      mode = MODES.indexOf(option) === -1 ? 'on' : option;
      wall = hasWall;
      if (mode === 'off') return;
      root.classList.toggle('still', mode === 'still');
      buildBackdrop();
      w.addEventListener('resize', layout);
      w.addEventListener('scroll', function () { root.classList.toggle('scrolled', w.scrollY > 2); }, { passive: true });
      doc.addEventListener('visibilitychange', run);
      if (fine.matches) w.addEventListener('mousemove', onPointer, { passive: true });
      if (reduce.addEventListener) reduce.addEventListener('change', sync);
      if (small.addEventListener) small.addEventListener('change', function () { seedStars(); layout(); });
      sync();
    },
    sync: sync,
    mapLayer: mapLayer
  };
})(window);
