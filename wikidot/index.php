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

// Consulta abierta; la biblioteca privada solo existe para el admin.
favor_session_start();
try {
    $user = favor_current_user();
} catch (Throwable $e) {
    $user = null;
}
$isAdmin = ($user['role'] ?? '') === 'admin';
$csrf = $isAdmin ? favor_csrf() : '';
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
    'api' => 'api.php',
    'admin' => $isAdmin,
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
<script src="assets/wikidot.js<?= favor_v(__DIR__ . '/assets/wikidot.js') ?>" defer></script>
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

    <footer class="wd-pie">
        <p>Esta obra incluye materiales extraídos del Documento de referencia del sistema 5.1 (“SRD 5.1”) de Wizards of the Coast LLC,
        que está disponible en <a href="https://dnd.wizards.com/es/resources/systems-reference-document" rel="noopener" target="_blank">https://dnd.wizards.com/es/resources/systems-reference-document</a>.
        El SRD 5.1 tiene la licencia Creative Commons Atribución/Reconocimiento 4.0 Licencia Pública Internacional, que está disponible en
        <a href="https://creativecommons.org/licenses/by/4.0/legalcode.es" rel="noopener" target="_blank">https://creativecommons.org/licenses/by/4.0/legalcode.es</a>.</p>
        <p>El bestiario usa la traducción oficial del SRD 5.1 al español, con las distancias pasadas de metros a pies.
        El resto usa la traducción de la comunidad de Foundry VTT
        (<a href="https://github.com/HonzoNebro/dnd5e-es-compendium" rel="noopener" target="_blank">dnd5e-es-compendium</a>), con cambios de formato.
        Lo que no forma parte del SRD aparece solo como índice con enlace a
        <a href="https://dnd5e.wikidot.com/" rel="noopener" target="_blank">dnd5e.wikidot.com</a>.
        Proyecto sin fines de lucro, sin relación con Wizards of the Coast.</p>
    </footer>
</main>

<div class="wd-toast" id="wd-toast" role="status" hidden></div>
<script type="application/json" id="wd-boot"><?= json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
</body>
</html>
