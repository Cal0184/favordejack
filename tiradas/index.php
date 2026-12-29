<?php
declare(strict_types=1);

/*
 * Archivo de Tiradas: el historial de suerte de cada jugador en las
 * generaciones de estadísticas (tirada diaria y lo que importe el DM).
 * Solo lectura. Los datos llegan por tiradas/api.php; esta página es el marco.
 */
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once dirname(__DIR__) . '/includes/site.php';
favor_session_start();
$user = favor_current_user();
favor_session_close();

header('Content-Type: text/html; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');

function tiradas_asset(string $file): string
{
    $path = __DIR__ . '/' . $file;
    return favor_h($file . '?v=' . (is_file($path) ? (string)filemtime($path) : '1'));
}
$jugadorPedido = isset($_GET['jugador']) && preg_match('/^[A-Za-z0-9_-]{1,5}$/', (string)$_GET['jugador']) ? (string)$_GET['jugador'] : '';
$base = favor_base_path();
// «Volver a Dados» en la barra común (sin tocar includes/site.php).
$GLOBALS['favor_back'] = ['rolldice/', 'a Dados'];
?>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Archivo de Tiradas · Favor de Jack</title>
<?php favor_head('Archivo de Tiradas · Favor de Jack', 'El historial de suerte de cada aventurero en sus tiradas de estadísticas.'); ?>
<link rel="stylesheet" href="<?= tiradas_asset('tiradas.css') ?>">
<script src="<?= tiradas_asset('graficos.js') ?>" defer></script>
<script src="<?= tiradas_asset('tiradas.js') ?>" defer></script>
</head>
<body class="favor-page ta-pagina">
<?php favor_site_bar(); ?>
<main id="favor-contenido" class="ta-marco" data-jugador="<?= favor_h($jugadorPedido) ?>" data-base="<?= favor_h($base) ?>" data-sesion="<?= $user ? '1' : '0' ?>">
  <div class="ta-velas" aria-hidden="true"><i></i><i></i><i></i></div>

  <?php if (!$user): ?>
  <section class="ta-vacio ta-vacio-grande">
    <div class="ta-sello" aria-hidden="true">⚄</div>
    <h1>Archivo de Tiradas</h1>
    <p>Cada aventurero guarda aquí la memoria de su suerte. Entra con tu cuenta para abrir la tuya.</p>
    <a class="favor-btn favor-btn-primary" href="<?= favor_h($base . 'login.php?next=' . rawurlencode($base . 'tiradas/')) ?>">Entrar</a>
  </section>
  <?php else: ?>

  <header class="ta-cabecera" id="ta-cabecera">
    <div class="ta-retrato" id="ta-retrato" aria-hidden="true"><span>⚄</span></div>
    <div class="ta-titulo">
      <p class="ta-eyebrow">Archivo de Tiradas</p>
      <h1 id="ta-nombre">Abriendo el archivo…</h1>
      <p class="ta-sub" id="ta-sub">Desempolvando los pergaminos de tu suerte.</p>
    </div>
    <div class="ta-dm" id="ta-dm" hidden>
      <label for="ta-jugador">Archivo de</label>
      <select id="ta-jugador"></select>
    </div>
  </header>

  <section class="ta-fichas" id="ta-fichas" aria-label="Resumen de la suerte"></section>

  <nav class="ta-pestanas" role="tablist" aria-label="Secciones del archivo" id="ta-pestanas">
    <button role="tab" id="tab-resumen" aria-controls="panel-resumen" aria-selected="true" data-tab="resumen"><span aria-hidden="true">✦</span> Resumen</button>
    <button role="tab" id="tab-generaciones" aria-controls="panel-generaciones" aria-selected="false" tabindex="-1" data-tab="generaciones"><span aria-hidden="true">⚅</span> Generaciones</button>
    <button role="tab" id="tab-analisis" aria-controls="panel-analisis" aria-selected="false" tabindex="-1" data-tab="analisis"><span aria-hidden="true">⚖</span> Análisis</button>
    <button role="tab" id="tab-destino" aria-controls="panel-destino" aria-selected="false" tabindex="-1" data-tab="destino"><span aria-hidden="true">☾</span> Los designios del destino</button>
    <button role="tab" id="tab-comparativas" aria-controls="panel-comparativas" aria-selected="false" tabindex="-1" data-tab="comparativas"><span aria-hidden="true">⚔</span> Comparativas</button>
    <button role="tab" id="tab-historial" aria-controls="panel-historial" aria-selected="false" tabindex="-1" data-tab="historial"><span aria-hidden="true">📜</span> Historial</button>
  </nav>

  <details class="ta-filtros" id="ta-filtros" hidden>
    <summary><span class="ta-filtros-titulo">Filtros</span> <span class="ta-cuenta" id="ta-cuenta" aria-live="polite"></span></summary>
    <form class="ta-filtros-forma" id="ta-filtros-forma" autocomplete="off">
      <label>Desde<input type="date" name="desde"></label>
      <label>Hasta<input type="date" name="hasta"></label>
      <label>Personaje<select name="personaje"><option value="">Todos</option></select></label>
      <label>Método<select name="metodo"></select></label>
      <label>Estado<select name="estado">
        <option value="completa">Terminadas</option>
        <option value="pendiente">Esperando el reroll</option>
        <option value="incompleta">Incompletas</option>
        <option value="todas">Todas</option>
      </select></label>
      <fieldset><legend>Total</legend><input type="number" name="totalMin" placeholder="mín." inputmode="numeric" aria-label="Total mínimo"><span>–</span><input type="number" name="totalMax" placeholder="máx." inputmode="numeric" aria-label="Total máximo"></fieldset>
      <fieldset><legend>Modificadores</legend><input type="number" name="modsMin" placeholder="mín." inputmode="numeric" aria-label="Suma de modificadores mínima"><span>–</span><input type="number" name="modsMax" placeholder="máx." inputmode="numeric" aria-label="Suma de modificadores máxima"></fieldset>
      <label>Mostrar<select name="seleccion">
        <option value="">Todas las generaciones</option>
        <option value="mejores">Las 10 mejores</option>
        <option value="peores">Las 10 peores</option>
      </select></label>
      <button type="reset" class="favor-btn ta-restablecer">Restablecer filtros</button>
    </form>
  </details>

  <section class="ta-panel" role="tabpanel" id="panel-resumen" aria-labelledby="tab-resumen"></section>
  <section class="ta-panel" role="tabpanel" id="panel-generaciones" aria-labelledby="tab-generaciones" hidden></section>
  <section class="ta-panel" role="tabpanel" id="panel-analisis" aria-labelledby="tab-analisis" hidden></section>
  <section class="ta-panel" role="tabpanel" id="panel-destino" aria-labelledby="tab-destino" hidden></section>
  <section class="ta-panel" role="tabpanel" id="panel-comparativas" aria-labelledby="tab-comparativas" hidden></section>
  <section class="ta-panel" role="tabpanel" id="panel-historial" aria-labelledby="tab-historial" hidden></section>

  <div class="ta-comparar-barra" id="ta-comparar-barra" hidden>
    <span id="ta-comparar-texto"></span>
    <button type="button" class="favor-btn favor-btn-primary" id="ta-comparar-ver">Comparar</button>
    <button type="button" class="favor-btn" id="ta-comparar-limpiar">Quitar</button>
  </div>
  <dialog class="ta-dialogo" id="ta-dialogo" aria-labelledby="ta-dialogo-titulo">
    <button type="button" class="ta-cerrar" id="ta-dialogo-cerrar" aria-label="Cerrar">×</button>
    <h2 id="ta-dialogo-titulo"></h2>
    <div id="ta-dialogo-cuerpo"></div>
  </dialog>
  <div class="ta-tip" id="ta-tip" role="status" aria-live="polite" hidden></div>
  <?php endif; ?>
</main>
</body>
</html>
