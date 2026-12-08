<?php
declare(strict_types=1);

/*
 * Admin · Verificar versión (solo lectura).
 *
 * Sirve para comparar el servidor con GitHub sin tocar nada:
 *  - «Descargar huellas»: un .json con el SHA-256 de cada archivo de código
 *    (sin datos vivos, sin subidas). herramientas/comparar-servidor.py lo
 *    compara con un commit de GitHub y dice qué archivos difieren.
 *  - Estado de la base: versión, filas por tabla, claves foráneas y banderas
 *    de FavorMeta. Solo consultas SELECT / information_schema.
 * No escribe en la base ni en el disco.
 */
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';

favor_session_start();
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Robots-Tag: noindex, nofollow');

$user = favor_current_user(true);
if (!$user) {
    header('Location: ' . favor_url('login.php?next=' . rawurlencode(favor_url('admin/verificar.php'))), true, 303);
    exit;
}
if (($user['role'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Esta página es solo para administradores.');
}
favor_session_close();

function vf_h(string $v): string { return htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

/** Rutas que no se miran: datos vivos (herramientas/datos-vivos.txt) y carpetas internas. */
function vf_excluidas(string $root): array
{
    $out = ['.git/', 'respaldos/', 'media/', 'admin/data/', 'archivosdelgremio/fichas/'];
    $lista = $root . '/herramientas/datos-vivos.txt';
    if (is_file($lista)) {
        foreach (file($lista, FILE_IGNORE_NEW_LINES) ?: [] as $linea) {
            $ruta = trim((string)preg_split('/\s+/', trim($linea))[0]);
            if ($ruta !== '' && $ruta[0] !== '#') $out[] = $ruta;
        }
    }
    return array_values(array_unique($out));
}

/** [ruta relativa => sha256] de los archivos del sitio. */
function vf_huellas(string $root): array
{
    $excluidas = vf_excluidas($root);
    $out = [];
    $it = new RecursiveIteratorIterator(
        new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS | FilesystemIterator::UNIX_PATHS),
        RecursiveIteratorIterator::LEAVES_ONLY
    );
    foreach ($it as $file) {
        if (!$file->isFile()) continue;
        $rel = ltrim(substr($file->getPathname(), strlen($root)), '/');
        foreach ($excluidas as $x) {
            if ($rel === rtrim($x, '/') || str_starts_with($rel, rtrim($x, '/') . '/')) continue 2;
        }
        // media/shops (vendedores) sí es código del repositorio.
        $out[$rel] = (string)hash_file('sha256', $file->getPathname());
    }
    $shops = $root . '/media/shops';
    if (is_dir($shops)) {
        $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($shops, FilesystemIterator::SKIP_DOTS | FilesystemIterator::UNIX_PATHS));
        foreach ($it as $file) {
            if ($file->isFile()) $out[ltrim(substr($file->getPathname(), strlen($root)), '/')] = (string)hash_file('sha256', $file->getPathname());
        }
    }
    foreach (glob($root . '/media/{,.}*', GLOB_BRACE) ?: [] as $f) {
        if (is_file($f)) $out['media/' . basename($f)] = (string)hash_file('sha256', $f);
    }
    ksort($out, SORT_STRING);
    return $out;
}

/** Estado de la base (solo lectura): [motor, tablas, claves, banderas, error]. */
function vf_estado_base(): array
{
    $db = null;
    $tablas = [];
    $claves = [];
    $banderas = [];
    $motor = '';
    $errorDb = '';
    try {
        $db = favor_db();
        $motor = (string)($db->query('SELECT VERSION()')->fetch_row()[0] ?? '');
        $res = $db->query("SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_TYPE = 'BASE TABLE' ORDER BY TABLE_NAME");
        $nombres = [];
        while ($r = $res->fetch_row()) $nombres[] = (string)$r[0];
        foreach ($nombres as $nombre) {
            $tablas[$nombre] = (int)($db->query('SELECT COUNT(*) FROM `' . str_replace('`', '', $nombre) . '`')->fetch_row()[0] ?? 0);
        }
        $res = $db->query("SELECT TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME, CONSTRAINT_NAME
            FROM information_schema.KEY_COLUMN_USAGE
            WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IS NOT NULL ORDER BY TABLE_NAME, COLUMN_NAME");
        while ($r = $res->fetch_assoc()) $claves[] = $r;
        if (isset($tablas['FavorMeta'])) {
            $res = $db->query('SELECT Clave, LEFT(Valor, 60) AS Valor, Actualizado FROM FavorMeta ORDER BY Clave');
            while ($r = $res->fetch_assoc()) $banderas[] = $r;
        }
    } catch (Throwable $e) {
        error_log('verificar: ' . $e->getMessage());
        $errorDb = 'No se pudo leer la base de datos.';
    } finally {
        if ($db) $db->close();
    }
    return [$motor, $tablas, $claves, $banderas, $errorDb];
}

$root = dirname(__DIR__);
$version = is_file($root . '/version.txt') ? trim((string)file_get_contents($root . '/version.txt')) : '';

if (isset($_GET['descargar'])) {
    @set_time_limit(120);
    $data = [
        'sitio' => 'bonfyr',
        'generado' => gmdate('c'),
        'version' => $version,
        'php' => PHP_VERSION,
        'archivos' => vf_huellas($root),
        'base' => (static function (): array {
            [$motor, $tablas, $claves, $banderas, $error] = vf_estado_base();
            return ['motor' => $motor, 'filas' => $tablas, 'claves_foraneas' => $claves, 'favormeta' => $banderas, 'error' => $error];
        })(),
    ];
    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="huellas-servidor-' . gmdate('Ymd-His') . '.json"');
    echo json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

[$motor, $tablas, $claves, $banderas, $errorDb] = vf_estado_base();
// Relaciones que deberían tener clave foránea (instalar/esquema.sql).
$esperadas = [
    'InventarioItem.PersonajeID', 'MisionPersonaje.MisionID', 'MisionPersonaje.PersonajeID', 'Movimiento.Personaje',
    'Personaje.Jugador', 'PersonajeFicha.PersonajeID', 'PersonajePerfil.ID', 'PersonajeRelacion.PersonajeA',
    'PersonajeRelacion.PersonajeB', 'Usuario.Jugador',
];
$tiene = array_map(static fn(array $c): string => $c['TABLE_NAME'] . '.' . $c['COLUMN_NAME'], $claves);
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Verificar versión · Favor de Jack</title>
<link rel="icon" href="<?= favor_url_html('favicon.ico') ?>">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;padding:24px 16px;color:#eadcb9;font:17px/1.5 Georgia,'EB Garamond',serif;background:#120c08 radial-gradient(circle at 50% 0,#2b1b10,#120c08 70%)}
main{max-width:860px;margin:0 auto}
h1{margin:.2em 0 .1em;font:600 1.9rem Georgia,serif;color:#f0cf8a}
h2{margin:0 0 .4em;font-size:1.2rem;color:#e8c785}
.sub,.note{color:#bba98a}
.card{margin:0 0 18px;padding:18px;border:1px solid #6b4d2c;border-radius:12px;background:#1b130dcc}
a.btn{display:inline-block;min-height:42px;padding:9px 16px;border:1px solid #a87b3f;border-radius:8px;background:#3a2414;color:#f3d79f;text-decoration:none}
table{width:100%;border-collapse:collapse;font-size:.95rem}
td,th{padding:5px 8px;border-bottom:1px solid #3d2c1d;text-align:left;vertical-align:top}
th{color:#e0b26a;font-weight:600}
.ok{color:#bfe3a0}.falta{color:#f2b0a5}
.err{padding:12px 14px;border:1px solid #8e4a44;border-radius:9px;background:#2a1412;color:#efbbb5}
</style>
<?php favor_head('Verificar versión · Favor de Jack'); ?>
</head>
<body class="favor-plain">
<?php favor_site_bar(); ?><div class="favor-pad">
<main>
    <h1>Verificar versión</h1>
    <p class="sub">Página de solo lectura: no cambia nada en la web ni en la base de datos.</p>

    <section class="card">
        <h2>Archivos del servidor</h2>
        <p>Versión subida por última vez: <b><?= $version !== '' ? vf_h($version) : 'sin registrar' ?></b> · PHP <?= vf_h(PHP_VERSION) ?></p>
        <p class="note">El botón descarga un archivo con la huella de cada archivo de código y el resumen de la base de abajo (no incluye datos de personajes, imágenes subidas ni contraseñas). Mándaselo al desarrollador para comparar el servidor con GitHub.</p>
        <a class="btn" href="?descargar=1">Descargar huellas (.json)</a>
    </section>

    <section class="card">
        <h2>Base de datos</h2>
        <?php if ($errorDb): ?><p class="err"><?= vf_h($errorDb) ?></p><?php else: ?>
        <p>Motor: <b><?= vf_h($motor) ?></b> · <?= count($tablas) ?> tablas</p>
        <h3>Claves foráneas (protección contra datos huérfanos)</h3>
        <table><tr><th>Relación</th><th>Estado</th></tr>
        <?php foreach ($esperadas as $e): ?>
            <tr><td><?= vf_h($e) ?></td><td class="<?= in_array($e, $tiene, true) ? 'ok' : 'falta' ?>"><?= in_array($e, $tiene, true) ? '✓ existe' : 'falta' ?></td></tr>
        <?php endforeach; ?>
        </table>
        <p class="note">Otras claves foráneas encontradas: <?= vf_h(implode(', ', array_diff($tiene, $esperadas)) ?: 'ninguna') ?></p>
        <h3>Filas por tabla</h3>
        <table><tr><th>Tabla</th><th>Filas</th></tr>
        <?php foreach ($tablas as $t => $n): ?><tr><td><?= vf_h($t) ?></td><td><?= (int)$n ?></td></tr><?php endforeach; ?>
        </table>
        <h3>Banderas de migración (FavorMeta)</h3>
        <table><tr><th>Clave</th><th>Valor</th><th>Actualizado</th></tr>
        <?php foreach ($banderas as $b): ?><tr><td><?= vf_h((string)$b['Clave']) ?></td><td><?= vf_h((string)$b['Valor']) ?></td><td><?= vf_h((string)$b['Actualizado']) ?></td></tr><?php endforeach; ?>
        </table>
        <?php endif; ?>
    </section>
</main>
</div></body>
</html>
