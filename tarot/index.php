<?php
declare(strict_types=1);

/*
 * Tarot de Per-Favore · página.
 * Todo el contenido se dibuja con JavaScript a partir de mazo/mazo.json,
 * datos/tiradas.json y datos/interpretaciones.json (un solo catálogo), que el
 * navegador recibe por datos.php porque Nginx bloquea los .json directos.
 * Funciona con o sin sesión: sin sesión, el diario vive en este navegador.
 */
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once dirname(__DIR__) . '/includes/site.php';

// La barra de Bonfyr ya leyó la cuenta (null = invitado): se reutiliza y la sesión se libera.
$tarotUser = $GLOBALS['__favor_auth_widget_user'] ?? null;
favor_session_close();

header('Content-Type: text/html; charset=UTF-8');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');

$dir = __DIR__;
$v = static fn(string $rel): string => favor_h($rel . '?v=' . (is_file($dir . '/' . $rel) ? (string)filemtime($dir . '/' . $rel) : '1'));
$version = (string)max(array_map(static fn($f) => (int)@filemtime($f), array_merge([$dir . '/mazo/mazo.json'], glob($dir . '/datos/*.json') ?: [], glob($dir . '/js/*.js') ?: [])));
?>
<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#140e0a">
<title>Tarot de Per-Favore · Favor de Jack</title>
<?php favor_head('Tarot de Per-Favore · Favor de Jack', 'Lecturas de tarot con el mazo ilustrado de Per-Favore: tiradas guiadas, mesa de rol, biblioteca y diario.'); ?>
<link rel="stylesheet" href="<?= $v('css/tarot.css') ?>">
<link rel="preload" as="image" href="mazo/reverso.webp" fetchpriority="high">
<script type="importmap"><?= json_encode(['imports' => array_combine(
    array_map(static fn($f) => './js/' . basename($f), glob($dir . '/js/*.js') ?: []),
    array_map(static fn($f) => './js/' . basename($f) . '?v=' . filemtime($f), glob($dir . '/js/*.js') ?: [])
)], JSON_UNESCAPED_SLASHES) ?></script>
<link rel="modulepreload" href="<?= $v('js/app.js') ?>">
</head>
<body class="tarot-pagina">
<?php favor_site_bar(); ?>
<main id="tarot" class="tarot" data-version="<?= favor_h($version) ?>" data-hub="<?= favor_h(favor_base_path()) ?>" data-sesion="<?= $tarotUser ? '1' : '0' ?>">
  <header class="tarot-cabecera">
    <div class="tarot-marca">
      <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M32 8 35.5 28.5 56 32 35.5 35.5 32 56 28.5 35.5 8 32 28.5 28.5Z"/><path d="M13 24a8 8 0 1 0 0 16 10 10 0 0 1 0-16ZM51 24a8 8 0 1 1 0 16 10 10 0 0 0 0-16Z"/></svg>
      <h1>Tarot de Per-Favore</h1>
    </div>
    <nav class="tarot-pestanas" role="tablist" aria-label="Secciones del Tarot">
      <button type="button" role="tab" id="tab-mesa" aria-controls="vista-mesa" aria-selected="true" data-vista="mesa">Mesa</button>
      <button type="button" role="tab" id="tab-tiradas" aria-controls="vista-tiradas" aria-selected="false" data-vista="tiradas">Tiradas</button>
      <button type="button" role="tab" id="tab-biblioteca" aria-controls="vista-biblioteca" aria-selected="false" data-vista="biblioteca">Biblioteca</button>
      <button type="button" role="tab" id="tab-diario" aria-controls="vista-diario" aria-selected="false" data-vista="diario">Diario</button>
    </nav>
    <div class="tarot-herr">
      <label class="sr" for="sel-personaje">Personaje</label>
      <select id="sel-personaje" hidden></select>
      <button type="button" class="t-icono" id="btn-sonido" aria-pressed="false" title="Sonido de la mesa"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path class="onda" d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/></svg><span class="sr">Sonido</span></button>
      <button type="button" class="t-icono" id="btn-ajustes" title="Ajustes del Tarot"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1 7 17M17 7l2.1-2.1"/></svg><span class="sr">Ajustes</span></button>
      <a class="tarot-hub" id="btn-hub" href="<?= favor_h(favor_base_path()) ?>">‹ <span>Volver al Hub</span></a>
    </div>
  </header>

  <section id="vista-mesa" class="vista activa" role="tabpanel" aria-labelledby="tab-mesa">
    <div class="mesa-barra">
      <button type="button" class="chip chip-tirada" id="btn-tirada" aria-haspopup="true">Tirada: <b id="nombre-tirada">…</b> ▾</button>
      <div class="pregunta-campo"><label class="sr" for="pregunta">Pregunta (opcional)</label><input id="pregunta" maxlength="300" autocomplete="off" placeholder="Pregunta (opcional, puedes escribirla después)"></div>
      <div class="rapidos" id="rapidos" aria-label="Ajustes rápidos"></div>
    </div>
    <div class="vista-mesa-grid">
      <div class="mesa" id="mesa">
        <svg class="mesa-adorno" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".6"><circle cx="50" cy="50" r="46"/><circle cx="50" cy="50" r="40"/><path d="M50 14 54 46 86 50 54 54 50 86 46 54 14 50 46 46Z"/><path d="M28 28a10 10 0 1 0 0 14 13 13 0 0 1 0-14ZM72 28a10 10 0 1 1 0 14 13 13 0 0 0 0-14Z"/></g></svg>
        <div class="mesa-luz"></div>
        <p class="instruccion" id="instruccion" aria-live="polite"></p>
        <div class="tablero-zona"><div class="tablero" id="tablero"></div></div>
        <div class="corte" id="corte" hidden>
          <p id="corte-texto">Corta el mazo: desliza por el canto y elige por dónde partirlo.</p>
          <input type="range" class="canto" id="canto" min="1" max="77" value="39" aria-label="Punto de corte del mazo">
          <div class="corte-botones"><button type="button" class="boton boton-principal" id="btn-cortar">Cortar aquí</button><button type="button" class="boton" id="btn-sin-cortar">Seguir sin cortar</button></div>
        </div>
        <div class="abanico" id="abanico" hidden tabindex="-1"><div class="pista"></div></div>
        <p class="leyenda" id="leyenda" hidden aria-hidden="true"></p>
        <p class="abanico-ayuda" id="abanico-ayuda" hidden>Desliza para recorrer el abanico · toca o pulsa Intro para elegir</p>
        <div class="acciones-mesa" id="acciones-mesa"></div>
        <div class="mazo-zona"><button type="button" class="mazo" id="mazo" aria-label="Mazo"></button><span class="mazo-cuenta"></span></div>
        <div class="capa-anim" aria-hidden="true"></div>
        <div class="carga-mesa" id="carga-mesa">Preparando la mesa…</div>
      </div>
      <section class="lectura" id="lectura" hidden aria-live="polite"></section>
    </div>
  </section>

  <section id="vista-tiradas" class="vista" role="tabpanel" aria-labelledby="tab-tiradas"><div class="contenedor" id="guia"></div></section>
  <section id="vista-biblioteca" class="vista" role="tabpanel" aria-labelledby="tab-biblioteca"><div class="contenedor" id="biblioteca"></div></section>
  <section id="vista-diario" class="vista" role="tabpanel" aria-labelledby="tab-diario"><div class="contenedor" id="diario"></div></section>

  <dialog id="dlg-carta" aria-labelledby="dlg-carta-titulo"><div class="dlg-cuerpo" id="dlg-carta-cuerpo"></div></dialog>
  <dialog id="dlg-general" aria-labelledby="dlg-general-titulo"><div class="dlg-cuerpo" id="dlg-general-cuerpo"></div></dialog>
  <dialog id="dlg-confirmar" aria-labelledby="dlg-confirmar-titulo" style="max-width:440px"><div class="dlg-cuerpo"><h2 id="dlg-confirmar-titulo" style="font-family:var(--titulo);margin:.2rem 0 .6rem">¿Seguro?</h2><p id="dlg-confirmar-texto"></p><div class="dlg-pie"><button type="button" class="boton" value="no" id="conf-no">Cancelar</button><button type="button" class="boton boton-principal" value="si" id="conf-si">Sí</button></div></div></dialog>
  <noscript><p style="padding:1rem">El Tarot necesita JavaScript activado.</p></noscript>
</main>
<script type="module" src="<?= $v('js/app.js') ?>"></script>
</body>
</html>
