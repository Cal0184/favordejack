<?php
declare(strict_types=1);

/*
 * Admin · Migraciones (fase 1 del plan).
 *
 * Único sitio de la web que cambia la estructura de la base. Muestra la
 * versión del esquema, las migraciones pendientes y el registro. Para aplicar
 * exige un respaldo «Exportar todo» de menos de una hora, ejecuta con bloqueo
 * (una sola a la vez) y deja constancia en la tabla FavorMigracion.
 * Las visitas normales nunca crean ni alteran tablas.
 */
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once dirname(__DIR__) . '/includes/esquema.php';

favor_session_start();
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Robots-Tag: noindex, nofollow');

$user = favor_current_user(true);
if (!$user) {
    header('Location: ' . favor_url('login.php?next=' . rawurlencode(favor_url('admin/migraciones.php'))), true, 303);
    exit;
}
if (($user['role'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Esta página es solo para administradores.');
}
$csrf = favor_csrf();
favor_session_close();

function mg_h(string $v): string { return htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

$aviso = '';
$error = '';
$resultado = null;
try {
    $db = favor_db();
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        favor_verify_csrf((string)($_POST['csrf'] ?? ''));
        if (favor_migraciones_ultimo_respaldo() < time() - FAVOR_MIGRACIONES_RESPALDO_MAX) {
            $error = 'Primero haz un respaldo con «Exportar todo» (Panel del DM → Respaldo). Vale durante una hora.';
        } elseif (!favor_migraciones_pendientes($db)) {
            $aviso = 'No había migraciones pendientes.';
        } else {
            $resultado = favor_migrar($db, (string)($user['username'] ?? 'admin'));
            if ($resultado['error']) $error = $resultado['error'];
            else $aviso = 'Listo. La base está en la versión ' . $resultado['version'] . '.';
        }
    }
    $version = favor_esquema_version($db, true);
    $objetivo = favor_esquema_objetivo();
    $pendientes = favor_migraciones_pendientes($db);
    $registro = favor_migraciones_registro($db);
    $db->close();
} catch (Throwable $e) {
    error_log('Migraciones: ' . $e->getMessage());
    $error = $error ?: 'No se pudo leer el estado de la base: ' . $e->getMessage();
    $version = 0; $objetivo = favor_esquema_objetivo(); $pendientes = []; $registro = [];
}
$ultimo = favor_migraciones_ultimo_respaldo();
$respaldoOk = $ultimo >= time() - FAVOR_MIGRACIONES_RESPALDO_MAX;
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Migraciones · Favor de Jack</title>
<link rel="icon" href="<?= favor_url_html('favicon.ico') ?>">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;padding:24px 16px;color:#eadcb9;font:17px/1.5 Georgia,'EB Garamond',serif;background:#120c08 radial-gradient(circle at 50% 0,#2b1b10,#120c08 70%)}
main{max-width:860px;margin:0 auto}
h1{margin:.2em 0 .1em;font:600 1.9rem Georgia,serif;color:#f0cf8a}
h2{margin:0 0 .4em;font-size:1.2rem;color:#e8c785}
.sub,.note{color:#bba98a}
.card{margin:0 0 18px;padding:18px;border:1px solid #6b4d2c;border-radius:12px;background:#1b130dcc}
a.btn,button.btn{display:inline-block;min-height:42px;padding:9px 16px;border:1px solid #a87b3f;border-radius:8px;background:#3a2414;color:#f3d79f;text-decoration:none;font:inherit;cursor:pointer}
button.btn:disabled{opacity:.5;cursor:not-allowed}
table{width:100%;border-collapse:collapse;font-size:.95rem}
td,th{padding:5px 8px;border-bottom:1px solid #3d2c1d;text-align:left;vertical-align:top}
th{color:#e0b26a;font-weight:600}
pre{margin:0;white-space:pre-wrap;font:.85rem/1.4 ui-monospace,monospace;color:#d8c9a6}
.ok{color:#bfe3a0}.falta{color:#f2b0a5}
.msg{padding:12px 14px;border-radius:9px;margin:0 0 16px}
.msg.ok{border:1px solid #5c7a44;background:#18200f}
.msg.err{border:1px solid #8e4a44;background:#2a1412;color:#efbbb5}
</style>
<?php favor_head('Migraciones · Favor de Jack'); ?>
</head>
<body class="favor-plain">
<?php favor_site_bar(); ?><div class="favor-pad">
<main>
    <h1>Migraciones</h1>
    <p class="sub">Aquí, y solo aquí, se cambia la estructura de la base de datos. Las visitas de los jugadores nunca crean ni alteran tablas.</p>

    <?php if ($aviso): ?><div class="msg ok" role="status"><?= mg_h($aviso) ?></div><?php endif; ?>
    <?php if ($error): ?><div class="msg err" role="alert"><?= mg_h($error) ?></div><?php endif; ?>

    <section class="card">
        <h2>Estado</h2>
        <p>Versión de la base: <b><?= (int)$version ?></b> · versión que espera el código: <b><?= (int)$objetivo ?></b></p>
        <?php if (!$pendientes): ?>
            <p class="ok">✓ La base está al día. No hay nada que hacer.</p>
        <?php else: ?>
            <p class="falta">Hay <?= count($pendientes) ?> migración<?= count($pendientes) === 1 ? '' : 'es' ?> pendiente<?= count($pendientes) === 1 ? '' : 's' ?>:</p>
            <ul><?php foreach ($pendientes as $m): ?><li><?= sprintf('%03d', $m['numero']) ?> · <?= mg_h($m['nombre']) ?></li><?php endforeach; ?></ul>
            <p class="note">Son cambios solo aditivos: no borran ni cambian datos existentes. Si se cortan a medias, se pueden volver a ejecutar sin problema.</p>
            <p>Último respaldo «Exportar todo»:
                <b class="<?= $respaldoOk ? 'ok' : 'falta' ?>"><?= $ultimo ? mg_h(date('Y-m-d H:i', $ultimo)) : 'ninguno' ?></b>
                <?php if (!$respaldoOk): ?> — <a href="<?= mg_h(favor_url('admin/respaldo.php')) ?>">haz uno ahora</a> y vuelve aquí.<?php endif; ?>
            </p>
            <form method="post">
                <input type="hidden" name="csrf" value="<?= mg_h($csrf) ?>">
                <button class="btn" type="submit"<?= $respaldoOk ? '' : ' disabled' ?>>Aplicar migraciones pendientes</button>
            </form>
        <?php endif; ?>
    </section>

    <?php if ($resultado && $resultado['aplicadas']): ?>
    <section class="card">
        <h2>Resultado</h2>
        <?php foreach ($resultado['aplicadas'] as $m): ?>
            <p><b><?= sprintf('%03d', $m['numero']) ?> · <?= mg_h($m['nombre']) ?></b></p>
            <pre><?= mg_h(implode("\n", array_map('strval', $m['pasos']))) ?></pre>
        <?php endforeach; ?>
    </section>
    <?php endif; ?>

    <section class="card">
        <h2>Registro</h2>
        <?php if (!$registro): ?><p class="note">Todavía no se ha ejecutado ninguna migración.</p><?php else: ?>
        <table><tr><th>Fecha</th><th>Migración</th><th>Resultado</th><th>Quién</th></tr>
        <?php foreach ($registro as $r): ?>
            <tr>
                <td><?= mg_h((string)$r['Inicio']) ?></td>
                <td><?= sprintf('%03d', (int)$r['Numero']) ?> · <?= mg_h((string)$r['Nombre']) ?></td>
                <td class="<?= $r['Resultado'] === 'ok' ? 'ok' : 'falta' ?>"><?= $r['Resultado'] === 'ok' ? '✓ correcta' : 'error' ?> (<?= (int)$r['Duracion'] ?> ms)<?php if ((string)$r['Detalle'] !== ''): ?><pre><?= mg_h((string)$r['Detalle']) ?></pre><?php endif; ?></td>
                <td><?= mg_h((string)$r['Autor']) ?></td>
            </tr>
        <?php endforeach; ?>
        </table>
        <?php endif; ?>
    </section>
</main>
</div></body>
</html>
