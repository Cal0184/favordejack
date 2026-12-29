<?php
declare(strict_types=1);

/*
 * Admin · Archivo de Tiradas (historial de tiradas de estadísticas).
 *
 * Simular y ejecutar la recuperación histórica, sincronizar lo que falte,
 * ver el avance y los informes, revisar tiradas sin dueño y corregir
 * vinculaciones. Trabaja por lotes desde el navegador (cada lote es una
 * petición corta a tiradas-api.php, sin sesión abierta).
 */
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';

favor_session_start();
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Robots-Tag: noindex, nofollow');

$user = favor_current_user(true);
if (!$user) {
    header('Location: ' . favor_url('login.php?next=' . rawurlencode(favor_url('admin/tiradas.php'))), true, 303);
    exit;
}
if (($user['role'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Esta página es solo para administradores.');
}
$csrf = favor_csrf();
favor_session_close();
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Archivo de Tiradas · Favor de Jack</title>
<link rel="icon" href="<?= favor_url_html('favicon.ico') ?>">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;padding:24px 16px;color:#eadcb9;font:17px/1.5 Georgia,'EB Garamond',serif;background:#120c08 radial-gradient(circle at 50% 0,#2b1b10,#120c08 70%)}
main{max-width:1060px;margin:0 auto}
h1{margin:.2em 0 .1em;font:600 1.9rem Georgia,serif;color:#f0cf8a}
h2{margin:0 0 .4em;font-size:1.2rem;color:#e8c785}
.sub,.note{color:#bba98a}
.card{margin:0 0 18px;padding:18px;border:1px solid #6b4d2c;border-radius:12px;background:#1b130dcc}
button.btn{min-height:42px;padding:9px 16px;border:1px solid #a87b3f;border-radius:8px;background:#3a2414;color:#f3d79f;font:inherit;cursor:pointer;margin:0 8px 8px 0}
button.btn.sec{background:transparent}
button.btn:disabled{opacity:.5;cursor:not-allowed}
table{width:100%;border-collapse:collapse;font-size:.92rem}
td,th{padding:5px 8px;border-bottom:1px solid #3d2c1d;text-align:left;vertical-align:top}
th{color:#e0b26a;font-weight:600}
.cifras{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:0 0 12px}
.cifra{padding:10px;border:1px solid #4d3720;border-radius:9px;background:#140e09}
.cifra b{display:block;font-size:1.5rem;color:#f0cf8a}
.ok{color:#bfe3a0}.falta{color:#f2b0a5}
.msg{padding:12px 14px;border-radius:9px;margin:0 0 16px}
.msg.ok{border:1px solid #5c7a44;background:#18200f}
.msg.err{border:1px solid #8e4a44;background:#2a1412;color:#efbbb5}
.barra{height:12px;border:1px solid #6b4d2c;border-radius:7px;background:#140e09;overflow:hidden;margin:8px 0}
.barra i{display:block;height:100%;width:0;background:linear-gradient(90deg,#8a5a24,#e0b26a);transition:width .2s}
.dados{font:.85rem ui-monospace,monospace;color:#d8c9a6;white-space:nowrap}
.dados s{color:#8f7b5c}
.filtros button{margin-bottom:6px}
.filtros button[aria-pressed="true"]{background:#6b4423}
select,input{font:inherit;background:#140e09;color:#eadcb9;border:1px solid #6b4d2c;border-radius:6px;padding:4px 6px;max-width:100%}
.vinc{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
details summary{cursor:pointer;color:#e0b26a}
</style>
<?php favor_head('Archivo de Tiradas · Favor de Jack'); ?>
</head>
<body class="favor-plain">
<?php favor_site_bar(); ?><div class="favor-pad">
<main>
    <h1>Archivo de Tiradas</h1>
    <p class="sub">Historial de las generaciones de estadísticas de cada jugador. Cada tirada nueva se guarda sola al momento de hacerla; aquí se recupera lo anterior y se revisa lo que no tiene dueño claro.</p>
    <div id="msg"></div>

    <section class="card">
        <h2>Estado</h2>
        <div class="cifras" id="cifras"><div class="cifra">Cargando…</div></div>
        <p id="fuente" class="note"></p>
        <p id="ultima" class="note"></p>
    </section>

    <section class="card">
        <h2>Recuperar y sincronizar</h2>
        <p class="note"><b>Simular</b> recorre todo y cuenta qué pasaría, sin guardar nada. <b>Recuperar historial</b> recorre todas las tiradas guardadas en el servidor y añade las que falten. <b>Sincronizar pendientes</b> hace lo mismo, pensado para después de un fallo del registro automático. Se pueden repetir las veces que quieras: nunca duplica.</p>
        <button class="btn sec" type="button" data-modo="simulacion">Simular importación</button>
        <button class="btn" type="button" data-modo="recuperacion">Recuperar historial</button>
        <button class="btn" type="button" data-modo="sincronizacion">Sincronizar pendientes</button>
        <div id="progreso" hidden>
            <div class="barra"><i id="barra"></i></div>
            <p id="progreso-texto" class="note" aria-live="polite"></p>
        </div>
        <div id="informe"></div>
    </section>

    <section class="card">
        <h2>Ejecuciones</h2>
        <div id="ejecuciones"><p class="note">Cargando…</p></div>
    </section>

    <section class="card">
        <h2>Revisión</h2>
        <div class="filtros" id="filtros">
            <button class="btn sec" type="button" data-filtro="revisar" aria-pressed="true">Sin dueño o ambiguas</button>
            <button class="btn sec" type="button" data-filtro="incompletas" aria-pressed="false">Incompletas</button>
            <button class="btn sec" type="button" data-filtro="pendientes" aria-pressed="false">Esperando el reroll</button>
            <button class="btn sec" type="button" data-filtro="manuales" aria-pressed="false">Corregidas a mano</button>
            <button class="btn sec" type="button" data-filtro="todas" aria-pressed="false">Todas</button>
        </div>
        <div id="filas"><p class="note">Cargando…</p></div>
    </section>
</main>
</div>
<script>
(function () {
  'use strict';
  var API = <?= json_encode(favor_url('admin/tiradas-api.php'), JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;
  var CSRF = <?= json_encode($csrf, JSON_HEX_TAG) ?>;
  var filtro = 'revisar', pagina = 1, cuentas = [], ocupado = false;
  var $ = function (id) { return document.getElementById(id); };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function aviso(texto, error) { $('msg').innerHTML = texto ? '<div class="msg ' + (error ? 'err' : 'ok') + '" role="status">' + esc(texto) + '</div>' : ''; }
  function pedir(params, cuerpo) {
    var op = cuerpo ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': CSRF }, body: JSON.stringify(cuerpo) } : {};
    op.credentials = 'same-origin';
    return fetch(API + (params ? '?' + params : ''), op).then(function (r) { return r.json().catch(function () { return { ok: false, error: 'Respuesta no válida (' + r.status + ').' }; }); });
  }
  var MODOS = { simulacion: 'Simulación', recuperacion: 'Recuperación histórica', sincronizacion: 'Sincronización' };
  var ESTADOS = { completa: 'Completa', pendiente: 'Esperando el reroll', incompleta: 'Incompleta' };

  function estado() {
    return pedir('accion=estado').then(function (d) {
      if (!d.ok) {
        $('cifras').innerHTML = '';
        aviso(d.error, true);
        document.querySelectorAll('[data-modo]').forEach(function (b) { b.disabled = !!d.sinMigrar; });
        return;
      }
      var t = d.totales;
      var c = [['Tiradas en el Archivo', t.filas], ['Completas', t.completas], ['Esperando el reroll', t.pendientes], ['Incompletas', t.incompletas], ['Sin dueño / revisar', t.revisar], ['Jugadores con tiradas', t.jugadores], ['Por sincronizar', d.sinSincronizar]];
      $('cifras').innerHTML = c.map(function (x) { return '<div class="cifra"><b>' + esc(x[1] || 0) + '</b>' + esc(x[0]) + '</div>'; }).join('');
      var f = d.fuente;
      $('fuente').innerHTML = f.error ? '<span class="falta">' + esc(f.error) + '</span>'
        : (f.existe ? 'Fuente: <code>' + esc(f.archivo) + '</code> con ' + esc(f.tiradas) + ' tiradas (guarda como máximo las ' + esc(f.tope) + ' más recientes; el Archivo las conserva todas).' : 'Todavía no existe <code>' + esc(f.archivo) + '</code>: nadie ha hecho la tirada diaria.');
      $('ultima').textContent = d.ultima ? 'Última sincronización: ' + d.ultima.Fin + ' (UTC del servidor) · ' + (MODOS[d.ultima.Modo] || d.ultima.Modo) + '.' : 'Aún no se ha hecho ninguna sincronización.';
      var e = d.ejecuciones || [];
      $('ejecuciones').innerHTML = !e.length ? '<p class="note">Ninguna todavía.</p>' :
        '<table><tr><th>N.º</th><th>Tipo</th><th>Estado</th><th>Inicio</th><th>Encontradas</th><th>Nuevas</th><th>Completadas</th><th>Ya estaban</th><th>Sin dueño</th><th>Incompletas</th><th>Errores</th><th></th></tr>' +
        e.map(function (r) {
          var accion = r.Estado === 'interrumpida' ? '<button class="btn sec" type="button" data-reanudar="' + esc(r.ID) + '">Reanudar</button>' : '';
          return '<tr><td>' + esc(r.ID) + '</td><td>' + esc(MODOS[r.Modo] || r.Modo) + '</td><td>' + esc(r.Estado) + ' (' + esc(r.Avance) + '/' + esc(r.TotalFuente) + ')</td><td>' + esc(r.Inicio) + '</td><td>' + esc(r.Encontrados) + '</td><td>' + esc(r.Importados) + '</td><td>' + esc(r.Actualizados) + '</td><td>' + esc(r.Existentes) + '</td><td>' + esc(r.Ambiguos) + '</td><td>' + esc(r.Incompletos) + '</td><td>' + esc(r.Errores) + '</td><td><button class="btn sec" type="button" data-informe="' + esc(r.ID) + '">Informe</button>' + accion + '</td></tr>';
        }).join('') + '</table>';
    });
  }

  function informe(run) {
    var det = run.Detalle || [];
    var nombres = { 'sin-dueno': 'Sin dueño', incompleta: 'Incompleta', error: 'Error', aviso: 'Aviso' };
    $('informe').innerHTML = '<h3>' + esc(MODOS[run.Modo] || run.Modo) + ' n.º ' + esc(run.ID) + (run.Modo === 'simulacion' ? ' (no se guardó nada)' : '') + '</h3>' +
      '<table><tr><th>Encontradas</th><th>' + (run.Modo === 'simulacion' ? 'Se importarían' : 'Importadas') + '</th><th>Completadas (reroll decidido)</th><th>Ya existían</th><th>Ambiguas / sin dueño</th><th>Incompletas</th><th>Errores</th></tr>' +
      '<tr><td>' + esc(run.Encontrados) + '</td><td>' + esc(run.Importados) + '</td><td>' + esc(run.Actualizados) + '</td><td>' + esc(run.Existentes) + '</td><td>' + esc(run.Ambiguos) + '</td><td>' + esc(run.Incompletos) + '</td><td>' + esc(run.Errores) + '</td></tr></table>' +
      (det.length ? '<details open><summary>Detalle (' + det.length + ')</summary><table><tr><th>Tipo</th><th>Dónde</th><th>Qué pasa</th></tr>' + det.map(function (x) { return '<tr><td>' + esc(nombres[x.tipo] || x.tipo) + '</td><td><code>' + esc(x.donde) + '</code></td><td>' + esc(x.texto) + '</td></tr>'; }).join('') + '</table></details>' : '<p class="ok">Sin problemas.</p>');
  }

  function seguir(run) {
    $('progreso').hidden = false;
    var total = Math.max(1, +run.TotalFuente);
    $('barra').style.width = Math.min(100, Math.round(+run.Avance * 100 / total)) + '%';
    $('progreso-texto').textContent = (MODOS[run.Modo] || run.Modo) + ': ' + run.Avance + ' de ' + run.TotalFuente + ' tiradas revisadas.';
    if (run.Estado === 'terminada') { ocupado = false; informe(run); estado(); cargarFilas(); return; }
    pedir('', { accion: 'lote', id: run.ID }).then(function (d) {
      if (!d.ok) { ocupado = false; aviso(d.error + ' Puedes reanudarla desde «Ejecuciones».', true); estado(); return; }
      seguir(d.ejecucion);
    }).catch(function () { ocupado = false; aviso('Se cortó la conexión. Puedes reanudarla desde «Ejecuciones» cuando aparezca como interrumpida.', true); });
  }

  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.modo && !ocupado) {
      ocupado = true; aviso('');
      pedir('', { accion: 'iniciar', modo: b.dataset.modo }).then(function (d) { if (!d.ok) { ocupado = false; aviso(d.error, true); return; } seguir(d.ejecucion); });
    } else if (b.dataset.reanudar && !ocupado) {
      ocupado = true; aviso('');
      pedir('', { accion: 'lote', id: +b.dataset.reanudar }).then(function (d) { if (!d.ok) { ocupado = false; aviso(d.error, true); return; } seguir(d.ejecucion); });
    } else if (b.dataset.informe) {
      pedir('accion=ejecucion&id=' + encodeURIComponent(b.dataset.informe)).then(function (d) { if (d.ok) informe(d.ejecucion); else aviso(d.error, true); });
    } else if (b.dataset.filtro) {
      filtro = b.dataset.filtro; pagina = 1;
      document.querySelectorAll('[data-filtro]').forEach(function (x) { x.setAttribute('aria-pressed', x === b ? 'true' : 'false'); });
      cargarFilas();
    } else if (b.dataset.pagina) {
      pagina = +b.dataset.pagina; cargarFilas();
    } else if (b.dataset.vincular) {
      var fila = b.closest('tr');
      var usuario = fila.querySelector('select').value, personaje = fila.querySelector('input').value.trim();
      if (!usuario) { aviso('Elige la cuenta del jugador.', true); return; }
      pedir('', { accion: 'vincular', fila: +b.dataset.vincular, usuario: +usuario, personaje: personaje }).then(function (d) {
        if (!d.ok) { aviso(d.error, true); return; }
        aviso('Vinculación guardada.' + (d.aviso ? ' ' + d.aviso : ''), false); estado(); cargarFilas();
      });
    }
  });

  function dadosTexto(f) {
    if (!Array.isArray(f.Dados)) return '';
    return f.Dados.map(function (s, i) {
      if (!s || !Array.isArray(s.dados)) return '?';
      var d = s.dados.map(function (x, k) { return k === +s.descartado ? '<s>' + esc(x) + '</s>' : esc(x); }).join(' ');
      return d + ' → ' + esc(s.valor) + (s.subido ? '↑' : '') + (f.Cambiado !== null && +f.Cambiado === i ? ' (cambiado)' : '');
    }).join('<br>') + (f.Reroll && Array.isArray(f.Reroll.dados) ? '<br>Reroll: ' + f.Reroll.dados.map(function (x, k) { return k === +f.Reroll.descartado ? '<s>' + esc(x) + '</s>' : esc(x); }).join(' ') + ' → ' + esc(f.Reroll.valor) : '');
  }

  function cargarFilas() {
    return pedir('accion=filas&filtro=' + encodeURIComponent(filtro) + '&pagina=' + pagina).then(function (d) {
      if (!d.ok) { $('filas').innerHTML = '<p class="falta">' + esc(d.error) + '</p>'; return; }
      if (d.cuentas && d.cuentas.length) cuentas = d.cuentas;
      if (!d.filas.length) { $('filas').innerHTML = '<p class="ok">Nada en esta lista.</p>'; return; }
      var opciones = '<option value="">— cuenta —</option>' + cuentas.map(function (c) { return '<option value="' + esc(c.ID) + '">' + esc((c.JugadorNombre || '¿sin jugador?') + ' · ' + c.Username + (+c.Activo ? '' : ' (inactiva)')) + '</option>'; }).join('');
      var paginas = Math.ceil(d.total / d.porPagina);
      $('filas').innerHTML = '<p class="note">' + esc(d.total) + ' tiradas.</p><table><tr><th>Lanzada (UTC)</th><th>Jugador</th><th>Valores finales</th><th>Total · prom. · mods</th><th>Dados (tachado = descartado)</th><th>Estado</th><th>Corregir vinculación</th></tr>' +
        d.filas.map(function (f) {
          var v = [f.V1, f.V2, f.V3, f.V4, f.V5, f.V6].map(function (x) { return x == null ? '?' : x; }).join(' · ');
          var quien = f.JugadorNombre ? esc(f.JugadorNombre) + ' <span class="note">(' + esc(f.Username || ('cuenta ' + f.UsuarioID)) + ')</span>' : '<span class="falta">Sin dueño</span> <span class="note">' + esc(f.NombreVisible) + (f.UsuarioID ? ' · cuenta ' + esc(f.UsuarioID) : '') + '</span>';
          if (f.PersonajeNombre) quien += '<br>PJ: ' + esc(f.PersonajeNombre);
          var sel = opciones.replace('value="' + esc(f.UsuarioID) + '"', 'value="' + esc(f.UsuarioID) + '" selected');
          return '<tr><td>' + esc(f.LanzadaEn || '¿?') + '<br><span class="note">día ' + esc(f.DiaChile || '¿?') + '</span></td><td>' + quien + '</td><td><b>' + esc(v) + '</b></td><td>' + esc(f.Total == null ? '?' : f.Total) + ' · ' + esc(f.Promedio == null ? '?' : f.Promedio) + ' · ' + (f.SumaMods == null ? '?' : (f.SumaMods >= 0 ? '+' : '') + esc(f.SumaMods)) + '</td><td class="dados">' + dadosTexto(f) + '</td><td>' + esc(ESTADOS[f.Estado] || f.Estado) + (f.Nota ? '<br><span class="note">' + esc(f.Nota) + '</span>' : '') + '</td>' +
            '<td><div class="vinc"><select aria-label="Cuenta del jugador">' + sel + '</select><input type="text" placeholder="ID del personaje (opcional)" value="' + esc(f.PersonajeID || '') + '" aria-label="ID del personaje"><button class="btn sec" type="button" data-vincular="' + esc(f.ID) + '">Guardar</button></div></td></tr>';
        }).join('') + '</table>' +
        (paginas > 1 ? '<p>' + Array.from({ length: paginas }, function (_, i) { return '<button class="btn sec" type="button" data-pagina="' + (i + 1) + '"' + (i + 1 === d.pagina ? ' aria-pressed="true"' : '') + '>' + (i + 1) + '</button>'; }).join('') + '</p>' : '');
    });
  }

  estado().then(cargarFilas);
})();
</script>
</body>
</html>
