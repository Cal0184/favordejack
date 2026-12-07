/* Web Worker: ejecuta el motor fuera del hilo de la interfaz. La cancelación se hace
 * terminando el worker desde la página (worker.terminate()), lo que detiene el cálculo al instante. */
// La versión llega en la URL del worker (worker.js?v=3.1) y se propaga para evitar archivos antiguos en caché.
var V = (self.location.search || '').replace(/^\?/, '');
function q(f) { return f + (V ? '?' + V : ''); }
importScripts(q('../data/classes.js'), q('../data/sin-decidir.js'), q('../data/races.js'), q('../data/feats.js'), q('../data/playstyles.js'), q('engine.js'));
var DB = { classes: DND_CLASSES, races: DND_RACES, feats: DND_FEATS, playstyles: DND_PLAYSTYLES };
var last = null;
function strip(r) { var o = {}; for (var k in r) if (k !== 'detail') o[k] = r[k]; return o; }
self.onmessage = function (ev) {
  var m = ev.data;
  try {
    if (m.type === 'search') {
      last = StatEngine.search(m.cfg, DB, { progress: function (p, msg) { self.postMessage({ type: 'progress', id: m.id, p: p, msg: msg }); } });
      self.postMessage({ type: 'result', id: m.id, result: strip(last) });
    } else if (m.type === 'detail') {
      var items = (m.keys || []).map(function (k) { return last ? last.detail(k) : null; });
      self.postMessage({ type: 'detail', id: m.id, items: items });
    } else if (m.type === 'compare') {
      var out = StatEngine.compare(m.cfg, DB, m.variants, { progress: function (p, msg) { self.postMessage({ type: 'progress', id: m.id, p: p, msg: msg }); } });
      self.postMessage({ type: 'compare', id: m.id, rows: out });
    }
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, message: e.message });
  }
};
