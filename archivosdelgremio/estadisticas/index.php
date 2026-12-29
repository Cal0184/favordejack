<?php
declare(strict_types=1);

/*
 * Archivos del Gremio · Estadísticas del Gremio.
 * Página de solo lectura: los datos llegan por api.php, sección a sección.
 */

header('Content-Type: text/html; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');

require_once dirname(__DIR__, 2) . '/includes/auth.php';
require_once dirname(__DIR__, 2) . '/includes/site.php';
require_once dirname(__DIR__, 2) . '/includes/auth-widget.php';

favor_session_start();
$user = favor_current_user();
$isAdmin = $user && ($user['role'] ?? '') === 'admin';
$csrf = $isAdmin ? favor_csrf() : '';
favor_session_close();
$GLOBALS['favor_back'] = ['archivosdelgremio/', 'a Archivos'];

/** ?v= con la fecha del archivo: Cloudflare guarda los estáticos hasta 4 h. */
function est_v(string $file): string
{
    $p = __DIR__ . '/' . $file;
    return $file . '?v=' . (is_file($p) ? filemtime($p) : '1');
}
$secciones = [
    'panorama' => ['Panorama', '❦'],
    'demografia' => ['Demografía', '⚘'],
    'atributos' => ['Atributos', '✊'],
    'combate' => ['Combate y magia', '⚔'],
    'habilidades' => ['Habilidades', '🎓'],
    'economia' => ['Economía', '💰'],
    'inventario' => ['Inventario', '🗝'],
    'misiones' => ['Misiones', '📜'],
    'relaciones' => ['Relaciones', '⌁'],
    'jugadores' => ['Jugadores', '☗'],
    'historia' => ['Historia', '⌛'],
    'comparador' => ['Comparador', '⚖'],
    'salon' => ['Salón de la Fama', '🏆'],
    'curiosidades' => ['Curiosidades', '✶'],
];
?>
<!doctype html>
<html lang="es">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="theme-color" content="#2b1a10">
    <title>Estadísticas del Gremio · Archivos del Gremio</title>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&family=EB+Garamond:ital,wght@0,400;0,500;0,600;1,400;1,600&display=swap" rel="stylesheet">
    <link rel="stylesheet" href="<?= favor_h(est_v('../style.css')) ?>">
    <link rel="stylesheet" href="<?= favor_h(est_v('style.css')) ?>">
<?php favor_head('Estadísticas del Gremio · Favor de Jack', 'Censo, récords, comparativas y curiosidades de los aventureros del Favor de Jack.'); ?>
</head>
<body class="est-body">
<?php favor_site_bar(); ?>
<div class="wood-backdrop" aria-hidden="true"></div>

<header class="guild-header est-header">
    <div class="header-beam">
        <div class="guild-brand">
            <span class="brand-ornament" aria-hidden="true">❦</span>
            <div>
                <p>Biblioteca y Archivo Mayor</p>
                <h1>Estadísticas del Gremio</h1>
            </div>
            <span class="brand-ornament mirror" aria-hidden="true">❦</span>
        </div>
    </div>
    <nav class="book-tabs" aria-label="Secciones de los archivos">
        <!-- Los mismos marcapáginas que Archivos, en el mismo orden. -->
        <a class="book-tab relation-link" href="../">Personajes</a>
        <a class="book-tab relation-link" href="../?view=charts">Gráficos</a>
        <a class="book-tab active" href="./" aria-current="page">Estadísticas</a>
        <a class="book-tab relation-link" href="../?view=missions">Registro de Misiones</a>
        <a class="book-tab relation-link" href="../memorial.php">Memorial de los Caídos</a>
        <a class="book-tab relation-link" href="../relaciones.php">Relaciones</a>
        <?php if ($user): ?><a class="book-tab relation-link" href="../importar-ficha.php">Importar ficha</a><?php endif; ?>
        <?php if ($isAdmin): ?><a class="book-tab admin-tab" href="../?view=admin">Mesa del Archivero</a><?php endif; ?>
    </nav>
</header>

<main class="est-shell" id="contenido">
    <nav class="est-indice" aria-label="Secciones de las estadísticas">
        <ul role="tablist">
            <?php foreach ($secciones as $k => [$t, $i]): ?>
                <li role="presentation"><a role="tab" href="#<?= $k ?>" data-sec="<?= $k ?>" id="tab-<?= $k ?>" aria-controls="sec-<?= $k ?>"><span aria-hidden="true"><?= $i ?></span><?= favor_h($t) ?></a></li>
            <?php endforeach; ?>
        </ul>
    </nav>

    <section class="est-filtros" id="filtros" aria-label="Filtros globales">
        <div class="est-filtros-linea">
            <label class="est-buscar"><span aria-hidden="true">⌕</span><input id="fBuscar" type="search" placeholder="Buscar personaje…" autocomplete="off" aria-label="Buscar personaje"></label>
            <select id="fJugador" aria-label="Jugador"><option value="">Todos los jugadores</option></select>
            <select id="fClase" aria-label="Clase"><option value="">Todas las clases</option></select>
            <select id="fRaza" aria-label="Raza"><option value="">Todas las razas</option></select>
            <div class="est-chips" id="fEstados" role="group" aria-label="Estados incluidos"></div>
            <label class="est-chk"><input type="checkbox" id="fNpc"> Incluir NPC</label>
            <button type="button" class="est-mas" id="fMas" aria-expanded="false" aria-controls="fAvanzados">Más filtros</button>
            <button type="button" class="est-modo" id="fModo" aria-pressed="false">🗺️ Modo aventurero</button>
            <button type="button" class="ink-button subtle est-reset" id="fReset">Restablecer</button>
        </div>
        <div class="est-filtros-avanzados" id="fAvanzados" hidden>
            <label>Linaje <select id="fLinaje"><option value="">Todos</option></select></label>
            <label>Sexo <select id="fSexo"><option value="">Todos</option></select></label>
            <label>Nivel <input id="fNivelMin" type="number" min="1" max="20" inputmode="numeric" placeholder="mín"> – <input id="fNivelMax" type="number" min="1" max="20" inputmode="numeric" placeholder="máx"></label>
            <label>Multiclase <select id="fMulti"><option value="">Da igual</option><option value="si">Solo multiclase</option><option value="no">Sin multiclase</option></select></label>
            <label>Hoja importada <select id="fHoja"><option value="">Da igual</option><option value="si">Solo con hoja</option></select></label>
            <label>Registrado desde <input id="fDesde" type="date"></label>
            <label>hasta <input id="fHasta" type="date"></label>
            <p class="est-nota-filtro">Gremio y facción todavía no se registran en los expedientes: por eso no hay filtro para ellos (ver «Historia → Lo que falta registrar»).</p>
        </div>
        <p class="est-cuenta" id="fCuenta" aria-live="polite">Cargando el censo…</p>
    </section>

    <div class="est-cargando" id="cargando" role="status">
        <span class="est-vela" aria-hidden="true"></span>
        <p>El archivero está sumando los registros…</p>
    </div>

    <?php foreach ($secciones as $k => [$t, $i]): ?>
        <section class="est-sec" id="sec-<?= $k ?>" role="tabpanel" aria-labelledby="tab-<?= $k ?>" data-sec="<?= $k ?>" hidden></section>
    <?php endforeach; ?>
</main>

<dialog class="est-cajon" id="cajon" aria-labelledby="cajonTitulo">
    <div class="est-cajon-cab">
        <div><p class="overline" id="cajonSub"></p><h2 id="cajonTitulo">Personajes</h2></div>
        <button type="button" class="est-cerrar" data-cerrar aria-label="Cerrar">×</button>
    </div>
    <div class="est-cajon-lista" id="cajonLista"></div>
    <div class="est-cajon-pie"><button type="button" class="ink-button subtle" id="cajonComparar">Comparar estos personajes</button></div>
</dialog>

<dialog class="est-cajon est-criterios" id="criterios" aria-labelledby="critTitulo">
    <div class="est-cajon-cab">
        <div><p class="overline">Transparencia</p><h2 id="critTitulo">Cómo se calcula</h2></div>
        <button type="button" class="est-cerrar" data-cerrar aria-label="Cerrar">×</button>
    </div>
    <div class="est-crit-cuerpo" id="critCuerpo"></div>
</dialog>

<script>
window.EST = <?= json_encode([
    'api' => 'api.php',
    'archivos' => favor_base_path() . 'archivosdelgremio/',
    'base' => favor_base_path(),
    'admin' => $isAdmin,
    'logueado' => (bool)$user,
    'jugador' => $user ? (string)($user['playerId'] ?? '') : '',
    'csrf' => $csrf,
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?>;
</script>
<script src="<?= favor_h(est_v('motor.js')) ?>"></script>
<script src="<?= favor_h(est_v('graficos.js')) ?>"></script>
<script src="<?= favor_h(est_v('app.js')) ?>"></script>
</body>
</html>
