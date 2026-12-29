<?php
declare(strict_types=1);

require_once __DIR__ . '/includes/auth.php';
require_once __DIR__ . '/includes/assets.php';
require_once __DIR__ . '/includes/auth-widget.php';
require_once __DIR__ . '/includes/tiendas-directorio.php';

favor_session_start();
$sessionUser = favor_current_user();
favor_session_close();

function h(string $value): string
{
    return htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/*
 * Configuración del Hub: secciones (pestañas) y sus accesos, en un solo lugar.
 * Para añadir un módulo basta una línea aquí. «carpeta» es la carpeta del
 * módulo: el botón solo aparece si existe su index.php o index.html, así nunca
 * hay botones rotos (p. ej. el Creador de Personajes aparece solo cuando se sube).
 * «modal» abre una ventana del propio Hub en vez de navegar.
 */
$hubSecciones = [
    'personaje' => ['Personaje', [
        ['Banca', 'bancadigital/', 'banca'],
        ['Inventario', 'inventario/', 'inventario'],
        ['Tiendas', 'modal:tiendas', 'tiendas'],
        ['Armas y Armaduras', 'armeria/', 'armas'],
    ]],
    'gremio' => ['Gremio', [
        ['Archivos del Gremio', 'archivosdelgremio/', 'archivos'],
        ['Tablón de Misiones', 'tablon/', 'misiones'],
        ['Línea de Tiempo', 'cronicas/', 'tiempo'],
        // Las estadísticas son parte de Archivos del Gremio: acceso directo a su sección.
        ['Estadísticas', 'archivosdelgremio/estadisticas/', 'estadisticas'],
    ]],
    'biblioteca' => ['Biblioteca', [
        ['Wikidot', 'wikidot/', 'wikidot'],
        ['Regulaciones', 'regulaciones/', 'regulaciones'],
        ['Creador de Personajes', 'creador/', 'creador'],
        // Ya existía en el servidor sin acceso desde el Hub: elegir estadísticas para un personaje.
        ['Forja de Héroes', 'selector-estadisticas/', 'forja'],
    ]],
    'taberna' => ['Taberna', [
        ['Dragonchest', 'tresalturas/', 'dragonchest'],
        ['El Ante de los Dragones', 'dragones/', 'ante'],
        ['Tarot de Per-Favore', 'tarot/', 'tarot'],
        ['Dados', 'rolldice/', 'dados'],
    ]],
];

/** ¿Está subido el módulo? (carpeta con index.php o index.html) */
function hub_modulo_existe(string $carpeta): bool
{
    $dir = __DIR__ . '/' . trim($carpeta, '/');
    return is_file($dir . '/index.php') || is_file($dir . '/index.html');
}

foreach ($hubSecciones as $clave => [$titulo, $items]) {
    $hubSecciones[$clave][1] = array_values(array_filter($items, static fn(array $i): bool => str_starts_with($i[1], 'modal:') || hub_modulo_existe($i[1])));
}

$tiendas = favor_tiendas_directorio();

/*
 * Iconos de los módulos: un solo lenguaje (48×48, trazo 1.6, extremos redondos).
 * Se dibujan una vez como <symbol> y cada botón los usa con <use>.
 */
$hubIconos = [
    'banca' => '<ellipse cx="17" cy="30" rx="9" ry="3.2"/><path d="M8 30v6c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2v-6M8 33c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2"/><ellipse cx="31" cy="17" rx="9" ry="3.2"/><path d="M22 17v12c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2V17M22 21c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2M22 25c0 1.8 4 3.2 9 3.2s9-1.4 9-3.2"/>',
    'inventario' => '<path d="M18 14v-2a6 6 0 0 1 12 0v2"/><rect x="11" y="14" width="26" height="26" rx="6"/><path d="M11 22c5 3.5 21 3.5 26 0"/><path d="M24 24.6v4"/><rect x="19" y="29" width="10" height="6" rx="1.5"/>',
    'tiendas' => '<path d="M9 18 12 10h24l3 8M18.5 10 16.5 18M24 10v8M29.5 10l2 8"/><path d="M9 18h30a3.75 3.75 0 0 1-7.5 0 3.75 3.75 0 0 1-7.5 0 3.75 3.75 0 0 1-7.5 0 3.75 3.75 0 0 1-7.5 0z"/><path d="M11 23v15h26V23M18 38v-8h12v8M8 38h32"/>',
    'armas' => '<path d="M38 10l-1.6 6.4L19 33.8 14.2 29 31.6 11.6z"/><path d="M13 26.5l8.5 8.5M15.5 32.5 10 38"/><circle cx="9" cy="39" r="1.4"/><path d="M10 10l1.6 6.4L29 33.8l4.8-4.8L16.4 11.6z"/><path d="M35 26.5 26.5 35M32.5 32.5 38 38"/><circle cx="39" cy="39" r="1.4"/>',
    'archivos' => '<path d="M13 12a3 3 0 0 1 3-3h20v27H16a3 3 0 0 0-3 3z"/><path d="M13 39a3 3 0 0 0 3 3h20v-6"/><path d="M19 16h11M19 21h8"/><path d="M28 36v8l2.5-2 2.5 2v-8"/>',
    'misiones' => '<rect x="10" y="9" width="28" height="6" rx="3"/><rect x="10" y="33" width="28" height="6" rx="3"/><path d="M13.5 15v18M34.5 15v18M19 21h10M19 26h7"/>',
    'tiempo' => '<path d="M14 8h20M14 40h20M16 8c0 9 8 11 8 16s-8 7-8 16M32 8c0 9-8 11-8 16s8 7 8 16"/><path d="M19.5 15h9M19.5 37c1.6-2.6 3.1-3.5 4.5-3.5s2.9.9 4.5 3.5z"/>',
    'estadisticas' => '<path d="M9 8v31h31"/><rect x="14" y="27" width="4.5" height="8"/><rect x="21.5" y="19" width="4.5" height="16"/><rect x="29" y="23" width="4.5" height="12"/><path d="M14 20l8-7 7 4 9-7"/>',
    'wikidot' => '<path d="M24 14c-4-3-9-4-15-3.5v25c6-.5 11 .5 15 3.5 4-3 9-4 15-3.5v-25c-6-.5-11 .5-15 3.5z"/><path d="M24 14v25M13 17c3 0 5.5.5 7.5 1.5M13 22.5c3 0 5.5.5 7.5 1.5M13 28c3 0 5.5.5 7.5 1.5M35 17c-3 0-5.5.5-7.5 1.5M35 22.5c-3 0-5.5.5-7.5 1.5M35 28c-3 0-5.5.5-7.5 1.5"/>',
    'regulaciones' => '<circle cx="24" cy="8.5" r="1.6"/><path d="M24 10v29M16 40h16M11 14h26M11 14 6 26M11 14l5 12M37 14l-5 12M37 14l5 12"/><path d="M5 26a6 3.2 0 0 0 12 0zM31 26a6 3.2 0 0 0 12 0z"/>',
    'creador' => '<path d="M15 20c0-7 4-12 9-12s9 5 9 12c0 2-.5 3.5-1.5 5h-15C15.5 23.5 15 22 15 20z"/><circle cx="24" cy="18" r="4.5"/><path d="M12 41c0-8 4-14 12-14s12 6 12 14M24 31v10"/>',
    'forja' => '<path d="M8 20h26c2.5 0 4.5-1 6-3 0 5-3.5 8.5-9 9.5V31H19v-4.5C12 25.5 8 23 8 20z"/><path d="M15 39h20M19 39l1.5-8M31 39l-1.5-8"/><path d="M19 13l-2-4M25 12V8M31 13l2-4"/>',
    'dragonchest' => '<path d="M15 41h20M17 37h16"/><path d="M18 37c0-5 1.5-8 5-11l-6.5-1c-1.5-3 .5-6.5 4-8.5l1.5-5.5 3.5 3.5c6.5.5 10.5 5.5 10.5 12.5 0 4-1 7-2 10"/><circle cx="23.5" cy="18" r="1"/><path d="M27 12.5l3.5-4.5"/>',
    'ante' => '<rect x="9" y="12" width="17" height="24" rx="2" transform="rotate(-10 17.5 24)"/><rect x="21" y="10" width="17" height="24" rx="2" transform="rotate(8 29.5 22)"/><path d="M29.5 16.5v11M24 22h11"/><circle cx="34" cy="38" r="5"/>',
    'tarot' => '<rect x="14" y="7" width="20" height="34" rx="2"/><rect x="17" y="10" width="14" height="28" rx="1"/><path d="M24 16l1.8 5.2L31 23l-5.2 1.8L24 30l-1.8-5.2L17 23l5.2-1.8z"/>',
    'dados' => '<path d="M24 6 39 15v18L24 42 9 33V15z"/><path d="M24 14 14 30h20zM24 6v8M9 15l15-1M39 15l-15-1M9 15l5 15M9 33l5-3M24 42 14 30M39 15l-5 15M39 33l-5-3M24 42l10-12"/>',
];

?>
<!DOCTYPE html>
<html lang="es" class="hub-html">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<meta name="theme-color" content="#050403">
<title>Favor de Jack — Gremio de Aventureros</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=Cinzel+Decorative:wght@700&family=EB+Garamond:wght@400;500;600&display=swap" rel="stylesheet">
<?php favor_head('Favor de Jack · Gremio de Aventureros'); ?>
<link rel="stylesheet" href="<?= h(favor_static('assets/hub.css')) ?>">
<script src="<?= h(favor_static('assets/hub.js')) ?>" defer></script>
</head>
<body class="hub-page">
<?php favor_site_bar(); ?>

<!-- Reproductor de música: se coloca dentro de la barra superior (ver el script de abajo). -->
<div class="hub-musica" id="hub-musica" role="group" aria-label="Música del gremio">
    <audio id="guild-track" src="./audio/wings-of-kynareth.mp3" preload="none" loop></audio>
    <button class="hub-musica-nota" id="guild-mute" type="button" aria-label="Silenciar" title="Silenciar">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/><path class="hub-musica-tachado" d="M4 4l16 16"/></svg>
    </button>
    <button class="hub-musica-play" id="guild-music" type="button" aria-label="Reproducir música" aria-pressed="false">
        <svg class="ico-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z"/></svg>
        <svg class="ico-pausa" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13M16 5.5v13"/></svg>
    </button>
    <input type="range" id="guild-volume" min="0" max="100" step="1" value="22" aria-label="Volumen de la música">
    <output id="guild-volume-n" for="guild-volume">22%</output>
    <span id="guild-audio-status" class="hub-sr" role="status"></span>
</div>
<script>
// Antes de pintar: la música va a la derecha de la barra, junto al perfil.
(function () {
    var m = document.getElementById('hub-musica');
    var bar = document.querySelector('.favor-bar-inner');
    if (m && bar) bar.insertBefore(m, bar.querySelector('.favor-account'));
})();
</script>

<svg class="hub-sprite" aria-hidden="true" focusable="false">
<?php foreach ($hubIconos as $id => $paths): ?>
    <symbol id="hi-<?= h($id) ?>" viewBox="0 0 48 48"><?= $paths ?></symbol>
<?php endforeach; ?>
</svg>

<span id="favor-contenido" tabindex="-1"></span>
<main class="hub">
    <header class="hub-cabecera">
        <h1 class="hub-titulo">Favor de Jack</h1>
        <p class="hub-subtitulo"><span>Gremio de Aventureros</span></p>
    </header>

    <section class="hub-portales" aria-label="Accesos principales">
        <a class="hub-portal" href="https://app.roll20.net/campaigns/details/20586133/-" target="_blank" rel="noopener noreferrer" aria-label="Sede del Gremio: abrir en Roll20">
            <img src="<?= h(favor_static('assets/sede-gremio.webp')) ?>" alt="" width="1100" height="682" fetchpriority="high">
            <span class="hub-portal-texto">
                <span class="hub-portal-titulo">Sede del Gremio</span>
                <span class="hub-portal-sub">Nuestro hogar, siempre abierto.</span>
            </span>
            <span class="hub-portal-entrar" aria-hidden="true">Entrar <span>›</span></span>
        </a>

        <span class="hub-emblema" aria-hidden="true"><img src="<?= h(favor_static('assets/emblema-dorado.webp')) ?>" alt="" width="256" height="256"></span>

        <a class="hub-portal" href="<?= favor_url_html('mapa/') ?>" aria-label="Waterdeep: abrir el mapa de la ciudad">
            <img src="<?= h(favor_static('assets/waterdeep.webp')) ?>" alt="" width="1000" height="652" fetchpriority="high">
            <span class="hub-portal-texto">
                <span class="hub-portal-titulo">Waterdeep</span>
                <span class="hub-portal-sub">Intrigas, oportunidades, aventuras.</span>
            </span>
            <span class="hub-portal-entrar" aria-hidden="true">Entrar <span>›</span></span>
        </a>
    </section>

    <nav class="hub-pestanas" aria-label="Secciones del gremio">
        <div class="hub-pestanas-lista" role="tablist" aria-label="Secciones">
            <?php $primera = true; foreach ($hubSecciones as $clave => [$titulo]): ?>
                <button type="button" role="tab" class="hub-pestana" id="tab-<?= h($clave) ?>" data-seccion="<?= h($clave) ?>"
                    aria-controls="panel-<?= h($clave) ?>" aria-selected="<?= $primera ? 'true' : 'false' ?>" tabindex="<?= $primera ? '0' : '-1' ?>"><?= h($titulo) ?></button>
            <?php $primera = false; endforeach; ?>
            <span class="hub-pestanas-indicador" aria-hidden="true"></span>
        </div>
    </nav>

    <div class="hub-paneles">
        <?php $primera = true; foreach ($hubSecciones as $clave => [$titulo, $items]): ?>
            <section class="hub-panel<?= $primera ? ' is-activo' : '' ?>" role="tabpanel" id="panel-<?= h($clave) ?>" data-seccion="<?= h($clave) ?>" aria-labelledby="tab-<?= h($clave) ?>">
                <ul class="hub-botones" data-n="<?= count($items) ?>">
                    <?php foreach ($items as $n => [$nombre, $ruta, $icono]): ?>
                        <li style="--i:<?= (int)$n ?>">
                            <?php if (str_starts_with($ruta, 'modal:')): ?>
                                <button type="button" class="hub-boton" data-modal="<?= h(substr($ruta, 6)) ?>" aria-haspopup="dialog">
                            <?php else: ?>
                                <a class="hub-boton" href="<?= favor_url_html($ruta) ?>">
                            <?php endif; ?>
                                <svg class="hub-boton-icono" aria-hidden="true" focusable="false"><use href="#hi-<?= h($icono) ?>"/></svg>
                                <span class="hub-boton-nombre"><?= h($nombre) ?></span>
                            <?= str_starts_with($ruta, 'modal:') ? '</button>' : '</a>' ?>
                        </li>
                    <?php endforeach; ?>
                </ul>
            </section>
        <?php $primera = false; endforeach; ?>
    </div>
    <script>
    // Antes de pintar: la última pestaña usada en esta sesión (o la del enlace #gremio…).
    (function () {
        var s = (location.hash || '').slice(1);
        try { if (!document.getElementById('tab-' + s)) s = sessionStorage.getItem('bonfyr.hub.seccion') || ''; } catch (e) {}
        var t = s && document.getElementById('tab-' + s);
        if (!t) return;
        document.querySelectorAll('.hub-pestana').forEach(function (b) {
            var on = b === t;
            b.setAttribute('aria-selected', on ? 'true' : 'false');
            b.tabIndex = on ? 0 : -1;
            var p = document.getElementById(b.getAttribute('aria-controls'));
            if (p) p.classList.toggle('is-activo', on);
        });
    })();
    </script>

    <?php if (is_dir(__DIR__ . '/biscochos')): ?>
    <!-- Acceso discreto (no está en el menú): «Las notas de Biscochos». -->
    <p class="hidden-note"><a href="<?= favor_url_html('biscochos/') ?>" title="Un cuaderno olvidado bajo la mesa">· las notas de Biscochos ·</a></p>
    <?php endif; ?>
</main>

<dialog class="hub-modal" id="hub-tiendas" aria-labelledby="hub-tiendas-titulo">
    <div class="hub-modal-caja">
        <button type="button" class="hub-modal-cerrar" data-cerrar aria-label="Cerrar">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
        <h2 class="hub-modal-titulo" id="hub-tiendas-titulo">Tiendas</h2>
        <div class="hub-modal-separador" aria-hidden="true"><span></span></div>
        <label class="hub-buscador">
            <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="M15 15l5 5"/></svg>
            <span class="hub-sr">Buscar tienda</span>
            <input type="search" id="hub-tiendas-buscar" placeholder="Buscar tienda, comerciante o especialidad…" autocomplete="off" spellcheck="false">
        </label>
        <p class="hub-tiendas-cuenta" id="hub-tiendas-cuenta" aria-live="polite"></p>
        <ul class="hub-tiendas-lista" id="hub-tiendas-lista"></ul>
        <p class="hub-tiendas-vacio" id="hub-tiendas-vacio" hidden>No hay tiendas que coincidan con la búsqueda.</p>
        <p class="hub-tiendas-pie"><a href="<?= favor_url_html('mapa/') ?>">Ver las tiendas en el mapa de Waterdeep <span aria-hidden="true">›</span></a></p>
    </div>
</dialog>
<script type="application/json" id="hub-tiendas-datos"><?= json_encode($tiendas, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
</body>
</html>
