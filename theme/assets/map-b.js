/* Map variant B: a dot matrix where the dots of every country that has hosts light up in the state of those
   hosts, and each flag carries the host count. Cells are Natural Earth 110m countries (public domain) sampled on
   the map grid and packed as (run length, country index) byte pairs, row by row; index 0 is sea. */
(function (w) {
  'use strict';

  var GT = w.GT;
  var CODES =
    'CA GL RU US NO FI SE IS EE GB DK LV IE DE PL BY KZ NL UA MN CN FR AT SK CH IT HR RS RO MD ES BA BG UZ JP PT GR TR AZ TM KG KP IR TJ DZ TN SY IQ AF PK KR MA IN MX LY EG SA NP MM MR BD CU EH ML NE TD OM VN SD TH LA BZ YE PH GT HN SN' +
    ' ER NI GW GN BF NG ET KH CO VE CI GH BJ CM CF SS -- SO GY LR TG SR CD KE ID MY BR GQ CG UG EC GA PE TZ PG AO BO ZM MW MZ MG AU ZW NA BW PY CL AR ZA SZ LS UY NZ';
  var RUNS =
    'FgABAQUABQEIAAwCGgABAwkACAMpAAcBAQABAQEAAQEBAAUBBwAKAhoAAQMEAAEDAQASAwMABAMQAAcEAQEBAAUBAQAFAQEAAwEBAAIBAQADAQUACgIOAAMFAQYBAwkAAQMBAAIDAQAfAwEAAgMBAAMDAwAHBBQBAwADAQMABwIQAAMHAgYEAwEACQMBACMDBgAHBBMBAgAEAQUAAwIHAAIICAACBQIHAQACBj' +
    'IDBQAIBBABBQACAQgAAgIQAAIFAgcBAAMGMAMIAAMEBQABBA0BBgADAQEAAQEXAAIFAgcCAAEJJwMCAAEDAgABAxYADwEDAAUBEwABCgQAAQsBBwIAAgwlAwYAAgMXABABAQAHARAAAQ0BAAEKAwACDgMPAhALAwMRAQMBERUDBQABAxgAGAERAAMKARIDDgMPAxMGAwERAgMHEQYDARQGAwIVBgMfAAoECQEC' +
    'AAIBEQAEFgEOAhcBGAYTAwMNEQoUBRUEAx8ADQQIARQAAhYBGQIaARsBHAIdAR4BAAETAQADAwEACxECFQkUBhUBAyEADgQBAQMEFAABHwEAAxYBAAIaASACHAEhBAADAwEAAhEDIgURBRUFFAcVAQMCAAEjHwARBBUAASQCHwUAARoBAAIlAQAFJgEnAgADKAMiAikQFQEqJAAQBBYAASQCHwcAASUBAAYmAS' +
    'sCAAQoASICLA4VAwABKgMAASMhAA8EGQADLQEuCAACLwEwBSsBKAMxAjIOFQIAATMCAAIjIgANBBcAAzQDLQEuCAABLwIwBSsDMQIyATUOFQMAASMlAAQ2CAQYAAE0BS0DNwEAATcEOAI5AjAFKwExAzICNQ4VKgAENgEEBAABBBcAATQGLQU3AzgBAAQ5AQAEKwMyAzUCOgE1ARUBNQE7BxUsAAQ2GwABNAI8' +
    'BS0FNwQ4BTkDAAErAzIFNQE9AjUBOwcVLQACNgUAAT4WAAE/AjwCQAQtAUEBQgI3BDgBAAU5AkMDAAc1AT0COwIVAUQCFS8AAzYCAAE2AwABPhQAAzwDQAEtA0EDQgRFAQAFOQFDBQAFNQIAAjsBRgFHMwAENgFIGAADPANABEEDQgVFAQACOQJJBgAENQMAAjsCRgFEBAABSjAAAUsCTBYAAk0EQAVBA0IERQ' +
    'JOA0kIAAI1BgACRgFHBAABSjIAAU8WAAFQAVECQANSBFMCQgVFAlQLAAI1BwACVTsAAVYEVw8AAlECWAFZAVoDUwFbAkIBXAJFAV0DVAJeAV8IAAE1CQABRDoAAlYEVwFgDwABYQJYAVkBYgNTAVsEXAJdBVQBXxAAAUYHAAFKNAADVgNXAWABYwEWDgABWAQAAVMCWwFcAWQBXAFkAl0BZQJUAl8QAAFmBQAC' +
    'ZzYAA1YBaAFXAWgBYAJoFAABaQJqBGQCawJlAV8SAAFmAWcCAAFnAWY2AAJsAlYHaBMAAm0BagRkAWsDZRMAAmYBAANmNgABbANuCmgQAAFtAWoFZANvFQABZgMAAWYBAAFmBAACZgFwLQADbgxoEAAGZANvIQABZgJwLQABbg1oEAADcQNkA28iAAFwLgADbgFyCmgRAANxAWQCcwJvUgACbgNyB2gRAANxBH' +
    'MBdAJ1AgABdhoAAncCAAF3LwACbgNyB2gRAANxA3MBeAJ1AgACdhgABXcBAAF3MQAEcgZoEQADeQJ6AngBdQMAAXYZAAh3MAACcgJ7BWgTAAJ5AnoCeAF1AgACdhcAC3cvAAF8An0CewNoFAACeQJ6An4BdQMAAXYWAA13LQABfAR9AXsCaBUAAnkDfgF/GwANdy0AAXwEfQJoFwADfgGAAX4bAA13LQABfAR9' +
    'AYEBaBcABH4dAAR3AQAHdy0AAXwEfQGBGAABfiAAAXcGAAR3LgAFfUIAA3cIAAGCJQADfU8AAYIkAAF8An1GAAF3CAABgiUAAXwCfU4AAYImAAF8An11AAF8AX1TAA==';

  function dot(col, row) { return 'M' + (col + 0.5) + ' ' + (row + 0.5) + 'h.01'; }

  GT.mapKinds.b = function (svg, legend) {
    var codes = CODES.split(' ');
    var bytes = w.atob(RUNS);
    var cells = {};
    var land = '';
    var marks = [];
    var cell = 0;
    for (var i = 0; i < bytes.length; i += 2) {
      var owner = bytes.charCodeAt(i + 1);
      for (var n = bytes.charCodeAt(i); n > 0; n--, cell++) {
        if (!owner) continue;
        var d = dot(cell % GT.mapGrid.cols, Math.floor(cell / GT.mapGrid.cols));
        land += d;
        cells[codes[owner - 1]] = (cells[codes[owner - 1]] || '') + d;
      }
    }
    var lit = GT.svgEl('g');
    svg.appendChild(GT.svgEl('path', { class: 'dots', d: land }));
    svg.appendChild(lit);
    GT.keys(legend, [['ok', '全部線上'], ['part', '部分離線'], ['off', '全部離線']]);

    return {
      counts: true,
      // A country too small to own a cell lights the one its pin stands on.
      bind: function (groups) {
        lit.textContent = '';
        marks = groups.map(function (g) {
          return lit.appendChild(GT.svgEl('path', { d: cells[g.code] || dot(Math.floor(g.x), Math.floor(g.y)) }));
        });
      },
      paint: function (groups) {
        groups.forEach(function (g, i) { GT.setAttr(marks[i], 'class', 'dots ' + g.state + (g.dim ? ' dim' : '')); });
      }
    };
  };
})(window);
