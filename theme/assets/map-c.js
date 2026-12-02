/* Map variant C: a dot matrix with one arc per country, drawn from where the latency probes sit and coloured by
   the current latency to that country's hosts. Land is a packed bitmask of Natural Earth 110m land (public
   domain) on the map grid. */
(function (w) {
  'use strict';

  var GT = w.GT;
  // The probes are Taiwanese carriers, so that is where every arc starts.
  var ORIGIN = 'TW';
  var BULGE = 0.22;
  var MASK = 'AAACD4B/+AAAAQB/gAAAAAA/q+A/8AAAAhf//jwAA/333bg/8AA+ALf////24////44/gAB/3/f/////A////zwcBgHv////////B///+DAMAAPf///////8A4P/8DoAAAPP//////JAAAD//j4AAC' +
    'Gf/////8DAAAB//7+AAFH//////+CAAAB///+AAD////////AAAAAf//zAAB////////AAAAAf//8AAA/9d////8AAAAAf//gAAF34d////5AAAAAf//AAAHBb8////gAAAAAf/+AAAHAX8///4iAA' +
    'AAAP/+AAAA8A////8mAAAAAH/8AAAH8A////8QAAAAAH/4AAAH/f////+AAAAAAB8IAAAP/+9///8AAAAAAA8AAAAf//+P//8AAAAAAAYIAAAf//fx//wAAAAAAAciAAAf//fg+eAAAAAAAAPgAAAf' +
    '//vA8fCAAAAAAABwAAA///+AYHCAAAAAAAAQAAA///wAYDAAAAAAAAAB8AAf//+AQBAAAAAAAAAD+AAP//+AAEBAAAAAAAAD/gAEP/8AAIMAAAAAAAAD/gAAH/4AAGYAAAAAAAAH/wAAH/wAAG4AAA' +
    'AAAAAH/+AAH/gAACKHAAAAAAAH//AAD/gAAAADgAAAAAAD//AAD/gAAAABAAAAAAAD//AAB/gAAAAAAAAAAAAB/+AAD/yAAAAZAAAAAAAB/+AAD/mAAAB9AAAAAAAAf+AAD/EAAAB/gAAAAAAAf8AA' +
    'B/MAAAH/wAAAAAAAf4AAB/EAAAP/4AAAAAAA/wAAB+AAAAP/4AAAAAAA/gAAA+AAAAP/4AAAAAAA/gAAA8AAAAHv4AAAAAAA/AAAAgAAAAEDwAAAAAAA+AAAAAAAAAABwCAAAAAA4AAAAAAAAAAAAC' +
    'AAAAABwAAAAAAAAAAAgEAAAAABwAAAAAAAAAAAAIAAAAABwAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAA';

  // Each land cell is a zero-length segment; the round line cap turns it into a dot.
  function landPath() {
    var bits = w.atob(MASK);
    var cols = GT.mapGrid.cols;
    var d = '';
    for (var i = 0; i < cols * GT.mapGrid.rows; i++) {
      if (bits.charCodeAt(i >> 3) & (0x80 >> (i & 7))) d += 'M' + (i % cols + 0.5) + ' ' + (Math.floor(i / cols) + 0.5) + 'h.01';
    }
    return d;
  }

  // An arc takes the shorter way round the globe; one that crosses the date line is drawn twice, a map width
  // apart, so that it leaves one edge and comes back in at the other.
  function arcPath(from, to) {
    var cols = GT.mapGrid.cols;
    var dx = to.x - from.x;
    if (Math.abs(dx) > cols / 2) dx -= (dx < 0 ? -1 : 1) * cols;
    var dy = to.y - from.y;
    var len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.5) return '';
    // The control point sits off the midpoint, on the northern side of the chord.
    var side = dx < 0 ? -1 : 1;
    // Neighbouring countries would share one line, so the height of the arc varies a little with the target.
    var bulge = BULGE * (0.75 + 0.5 * ((to.x * 0.37 + to.y * 0.61) % 1));
    var cx = dx / 2 + side * dy * bulge;
    var cy = dy / 2 - side * dx * bulge;
    var d = '';
    [0, dx === to.x - from.x ? null : (dx < 0 ? cols : -cols)].forEach(function (shift) {
      if (shift === null) return;
      var x = from.x + shift;
      d += 'M' + x.toFixed(2) + ' ' + from.y.toFixed(2) + 'q' + cx.toFixed(2) + ' ' + cy.toFixed(2) + ' ' + dx.toFixed(2) + ' ' + dy.toFixed(2);
    });
    return d;
  }

  // Mean of the latest probe values over a country's online hosts; a timeout when every probe timed out.
  function latencyOf(g, now) {
    var sum = 0, n = 0, timeouts = 0;
    g.hosts.forEach(function (s) {
      if (!GT.isOnline(s, now)) return;
      GT.NODES.forEach(function (node) {
        var p = GT.probe(s['ping_' + node.key]);
        if (p.state === 'ok') { sum += p.value; n++; } else if (p.state === 'timeout') timeouts++;
      });
    });
    return n ? { state: 'ok', value: Math.round(sum / n) } : { state: timeouts ? 'timeout' : 'off' };
  }

  GT.mapKinds.c = function (svg, legend) {
    var from = GT.mapGrid.at(ORIGIN);
    var arcs = GT.svgEl('g');
    var marks = [];
    svg.appendChild(GT.svgEl('path', { class: 'dots', d: landPath() }));
    svg.appendChild(arcs);
    svg.appendChild(GT.svgEl('circle', { class: 'hub', cx: from.x.toFixed(2), cy: from.y.toFixed(2), r: 1.1 }));
    legend.appendChild(GT.el('span', { text: '自' + GT.regionName(ORIGIN) + '量測的延遲' }));
    GT.keys(legend, GT.latKeys());

    return {
      bind: function (groups) {
        arcs.textContent = '';
        marks = groups.map(function (g) { return arcs.appendChild(GT.svgEl('path', { d: arcPath(from, g) })); });
      },
      // Latency is only shown where the site has its per-node latency switched on, as on the cards.
      paint: function (groups) {
        var now = Date.now();
        var on = (GT.state.sysConfig || {}).show_three_net_details === true;
        legend.hidden = !on;
        groups.forEach(function (g, i) {
          var p = on ? latencyOf(g, now) : { state: 'off' };
          var level = GT.latLevel(p);
          if (level) { g.tone = level; g.note = p.state === 'ok' ? '平均 ' + p.value + ' ms' : '延遲逾時'; }
          GT.setAttr(marks[i], 'class', 'arc ' + (level || 'idle') + (g.dim ? ' dim' : ''));
        });
      }
    };
  };
})(window);
