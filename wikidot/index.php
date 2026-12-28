<?php
declare(strict_types=1);

/*
 * Wikidot · compendio de D&D 5e (reglas de 2014) en español, ordenado como dnd5e.wikidot.com.
 *
 * Contenido: System Reference Document 5.1 de Wizards of the Coast (licencia CC BY 4.0),
 * traducción comunitaria al español. Lo que no está en el SRD solo aparece como índice
 * con enlace a la página original. Los datos son archivos estáticos de solo lectura en
 * data/ (se generan con herramientas/construir.py); esta página no usa la base de datos.
 */

require_once dirname(__DIR__) . '/includes/paths.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/site.php';
require_once __DIR__ . '/lib.php';

// Consulta abierta; biblioteca para miembros, edición y notas para el admin.
favor_session_start();
try {
    $user = favor_current_user();
} catch (Throwable $e) {
    $user = null;
}
$isAdmin = ($user['role'] ?? '') === 'admin';
// Las fichas compartidas se leen sin iniciar sesión (Cal, 24-12-2026); el Místico y lo «solo DM» siguen
// cerrados en el servidor (gremio-api.php).
$lector = is_file(__DIR__.'/assets/wikidot-bonfyr.js') && is_file(__DIR__.'/gremio-api.php') && is_file(__DIR__.'/gremio-lib.php');
header('Cache-Control: private, no-store');
// Un solo guion para todos (con o sin sesión): así cada mejora se ve igual para todos.
$script = is_file(__DIR__.'/assets/wikidot-bonfyr.js') ? 'assets/wikidot-bonfyr.js' : 'assets/wikidot.js';
$csrf = is_array($user) ? favor_csrf() : '';
favor_session_close();

// Los .json no se sirven directo (Nginx los bloquea): pasan por api.php con ?v= para la caché.
$datos = [];
foreach (array_merge(WD_CATEGORIAS, WD_DATOS_EXTRA) as $c) {
    $datos[$c] = wd_datos_url($c);
}
$iconos = 'assets/iconos.svg' . favor_v(__DIR__ . '/assets/iconos.svg');
$boot = [
    'datos' => $datos,
    'iconos' => $iconos,
    'api' => $lector ? 'gremio-api.php' : 'api.php',
    'lector' => $lector,
    'admin' => $isAdmin,
    'sesion' => is_array($user),
    'csrf' => $csrf,
];
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="theme-color" content="#120c08">
<title>Wikidot · Favor de Jack</title>
<?php favor_head('Wikidot · Favor de Jack', 'Compendio de D&D 5e en español: conjuros, clases, razas, objetos mágicos, bestiario y reglas.'); ?>
<link rel="stylesheet" href="assets/wikidot.css<?= favor_v(__DIR__ . '/assets/wikidot.css') ?>">
<script src="<?= favor_h($script) ?><?= favor_v(__DIR__ . '/' . $script) ?>" defer></script>
</head>
<body class="wd-body">
<?php favor_site_bar(); ?>

<main class="wd" id="wd" data-modo="portada">
<script>/* Enlace directo a una sección: cabecera reducida desde el primer pintado (wikidot.js la mantiene al navegar). */
if (/^#\/(conjuros|clases|razas|trasfondos|dotes|objetos|monstruos|reglas|varios|p|nueva|biblioteca|buscar)(\/|$)/.test(location.hash)) document.getElementById('wd').setAttribute('data-modo', 'interior');</script>
    <header class="wd-head">
        <div class="wd-head-txt">
            <a class="wd-title" href="#/" aria-label="Wikidot: inicio del compendio">
                <h1>Wikidot</h1>
            </a>
            <span class="wd-filete" aria-hidden="true"><svg class="wd-ico"><use href="<?= favor_h($iconos) ?>#ico-d20"></use></svg></span>
            <p class="wd-sub">Compendio de D<span class="wd-amp">&amp;</span>D 5e · Reglas de 2014</p>
            <div class="wd-search" role="search">
                <svg class="wd-lupa" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/></svg>
                <label class="wd-sr" for="wd-q">Buscar en todo el compendio</label>
                <input type="search" id="wd-q" placeholder="Buscar en el compendio…" autocomplete="off" spellcheck="false">
                <button type="button" class="wd-atajo" id="wd-atajo" hidden><kbd>Ctrl</kbd> <kbd>K</kbd></button>
            </div>
        </div>
        <div class="wd-grabado" aria-hidden="true"></div>
    </header>

    <nav class="wd-tabs" id="wd-tabs" aria-label="Categorías"></nav>

    <section id="wd-vista" class="wd-vista" aria-live="polite">
        <p class="wd-cargando">Abriendo el compendio…</p>
    </section>
</main>

<div class="wd-toast" id="wd-toast" role="status" hidden></div>
<script type="application/json" id="wd-boot"><?= json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
</body>
</html>
