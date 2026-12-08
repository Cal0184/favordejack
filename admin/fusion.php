<?php
declare(strict_types=1);

/*
 * Admin · Fusión de personajes (fase 4 del plan).
 *
 * - ?origen=…&destino=…  vista previa de una fusión y elecciones del DM
 *   (saldo, lugar en la Banca, expediente, ficha). Solo pares marcados
 *   «Es el mismo» en Identidad de personajes, con el ID a conservar.
 * - Sin parámetros: el diario de fusiones, con Reanudar y Deshacer.
 * Toda acción: admin, CSRF y respaldo «Exportar todo» de menos de una hora.
 * Lógica en includes/fusion.php.
 */
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once dirname(__DIR__) . '/includes/fusion.php';

favor_session_start();
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Robots-Tag: noindex, nofollow');

$user = favor_current_user(true);
if (!$user) {
    header('Location: ' . favor_url('login.php?next=' . rawurlencode(favor_url('admin/fusion.php'))), true, 303);
    exit;
}
if (($user['role'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Esta página es solo para administradores.');
}
$csrf = favor_csrf();
favor_session_close();

function fu_h(string $v): string { return htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }

$autor = (string)($user['username'] ?? 'admin');
$origen = trim((string)($_REQUEST['origen'] ?? ''));
$destino = trim((string)($_REQUEST['destino'] ?? ''));
$ultimo = favor_migraciones_ultimo_respaldo();
$respaldoOk = $ultimo >= time() - FAVOR_MIGRACIONES_RESPALDO_MAX;
$aviso = '';
$error = '';
$avisos = [];
$previa = null;
$diario = [];
$disponible = false;

try {
    $db = favor_db();
    $disponible = favor_fusion_disponible($db);
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        favor_verify_csrf((string)($_POST['csrf'] ?? ''));
        if (!$respaldoOk) throw new RuntimeException('Primero haz un respaldo con «Exportar todo» (Panel del DM → Respaldo). Vale durante una hora.');
        $accion = (string)($_POST['accion'] ?? '');
        if ($accion === 'fusionar') {
            if (($_POST['entiendo'] ?? '') !== '1') throw new RuntimeException('Marca la casilla de confirmación.');
            $id = favor_fusion_ejecutar($db, $origen, $destino, [
                'saldo' => (string)($_POST['saldo'] ?? 'destino'),
                'banca' => (string)($_POST['banca'] ?? 'destino'),
                'perfil' => (string)($_POST['perfil'] ?? 'destino'),
                'ficha' => (string)($_POST['ficha'] ?? 'destino'),
            ], $autor);
            $db->close();
            header('Location: ' . favor_url('admin/fusion.php?hecho=' . $id) . '#f-' . $id, true, 303);
            exit;
        }
        $id = (int)($_POST['id'] ?? 0);
        if ($accion === 'reanudar') {
            favor_fusion_reanudar($db, $id);
            $db->close();
            header('Location: ' . favor_url('admin/fusion.php?reanudada=' . $id) . '#f-' . $id, true, 303);
            exit;
        }
        if ($accion === 'deshacer') {
            if (($_POST['entiendo'] ?? '') !== '1') throw new RuntimeException('Marca la casilla de confirmación.');
            favor_fusion_deshacer($db, $id, $autor);
            $db->close();
            header('Location: ' . favor_url('admin/fusion.php?deshecha=' . $id) . '#f-' . $id, true, 303);
            exit;
        }
        throw new RuntimeException('Acción desconocida.');
    }
    if ($disponible && $origen !== '' && $destino !== '') $previa = favor_fusion_vista_previa($db, $origen, $destino);
    if ($disponible) {
        $diario = favor_fusion_lista($db);
        foreach ($diario as &$f) {
            $f['Informe'] = favor_fusion_leer($db, (int)$f['ID'])['Informe'] ?? [];
        }
        unset($f);
    }
    $db->close();
} catch (Throwable $e) {
    error_log('Fusión: ' . $e->getMessage());
    $error = $e instanceof RuntimeException ? $e->getMessage() : 'No se pudo completar. Revisa el registro de errores.';
    try {
        $db2 = favor_db();
        if (favor_fusion_disponible($db2)) {
            $diario = favor_fusion_lista($db2);
            foreach ($diario as &$f) $f['Informe'] = favor_fusion_leer($db2, (int)$f['ID'])['Informe'] ?? [];
            unset($f);
            if ($origen !== '' && $destino !== '' && ($_POST['accion'] ?? '') === 'fusionar') $previa = favor_fusion_vista_previa($db2, $origen, $destino);
        }
        $db2->close();
    } catch (Throwable) {
    }
}
if (isset($_GET['hecho'])) $aviso = 'Fusión #' . (int)$_GET['hecho'] . ' completa. Puedes deshacerla desde el diario.';
if (isset($_GET['reanudada'])) $aviso = 'Fusión #' . (int)$_GET['reanudada'] . ' reanudada.';
if (isset($_GET['deshecha'])) $aviso = 'Fusión #' . (int)$_GET['deshecha'] . ' deshecha. Revisa los avisos del informe (lo que cambió después no se tocó).';

$etiquetasTabla = [
    'Movimiento' => 'Movimientos de la Banca', 'InventarioItem' => 'Objetos del inventario', 'GremioOferta' => 'Ofertas al Gremio',
    'GremioRegistro' => 'Registro del Gremio', 'GremioAlmacen' => 'Almacén del Gremio (procedencia)', 'MisionPersonaje' => 'Misiones',
    'MisionPago' => 'Pagos de misión', 'PersonajeRelacion' => 'Relaciones',
];
$estados = ['pendiente' => 'Pendiente', 'completa' => 'Completa', 'deshecha' => 'Deshecha', 'fallida' => 'Fallida (no cambió nada)'];
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Fusión de personajes · Favor de Jack</title>
<link rel="icon" href="<?= favor_url_html('favicon.ico') ?>">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;padding:24px 16px;color:#eadcb9;font:17px/1.5 Georgia,'EB Garamond',serif;background:#120c08 radial-gradient(circle at 50% 0,#2b1b10,#120c08 70%)}
main{max-width:1040px;margin:0 auto}
h1{margin:.2em 0 .1em;font:600 1.9rem Georgia,serif;color:#f0cf8a}
h2{margin:0 0 .4em;font-size:1.2rem;color:#e8c785}
.sub,.note{color:#bba98a}
.card{margin:0 0 18px;padding:18px;border:1px solid #6b4d2c;border-radius:12px;background:#1b130dcc}
.card.completa{border-color:#4f6b3a}.card.pendiente{border-color:#b0803a}.card.deshecha,.card.fallida{opacity:.8}
a.btn,button.btn{display:inline-block;min-height:40px;padding:8px 14px;border:1px solid #a87b3f;border-radius:8px;background:#3a2414;color:#f3d79f;text-decoration:none;font:inherit;cursor:pointer}
button.btn[disabled]{opacity:.5;cursor:not-allowed}
button.peligro{border-color:#a8493f;background:#3a1714}
table{width:100%;border-collapse:collapse;font-size:.93rem}
td,th{padding:4px 8px;border-bottom:1px solid #3d2c1d;text-align:left;vertical-align:top}
th{color:#e0b26a;font-weight:600;width:28%}
code{font-size:.82rem;color:#d8c9a6;word-break:break-all}
.ok{color:#bfe3a0}.falta{color:#f2b0a5}
.msg{padding:12px 14px;border-radius:9px;margin:0 0 16px}
.msg.ok{border:1px solid #5c7a44;background:#18200f}
.msg.err{border:1px solid #8e4a44;background:#2a1412;color:#efbbb5}
form.elegir{display:grid;gap:10px;margin-top:12px}
form.elegir fieldset{border:1px dashed #5a4128;border-radius:9px;margin:0;padding:8px 12px;display:flex;flex-wrap:wrap;gap:6px 18px}
form.elegir legend{padding:0 4px;color:#e0b26a}
ul.inf{margin:.3em 0;padding-left:1.2em}
form.inline{display:inline-flex;gap:10px;align-items:center;flex-wrap:wrap;margin:6px 12px 0 0}
</style>
<?php favor_head('Fusión de personajes · Favor de Jack'); ?>
</head>
<body class="favor-plain">
<?php favor_site_bar(); ?><div class="favor-pad">
<main>
    <p><a href="<?= fu_h(favor_url('admin/identidad.php')) ?>">← Identidad de personajes</a></p>
    <h1>Fusión de personajes</h1>
    <p class="sub">Une dos filas que son el mismo personaje. La fila que no se conserva <b>no se borra</b>: deja de verse y su ID sigue llevando al personaje conservado. Los saldos <b>nunca se suman</b>: eliges cuál vale. Todo queda en el diario y se puede deshacer sin pisar lo que haya cambiado después.</p>

    <?php if ($aviso): ?><div class="msg ok" role="status"><?= fu_h($aviso) ?></div><?php endif; ?>
    <?php if ($error): ?><div class="msg err" role="alert"><?= fu_h($error) ?></div><?php endif; ?>

    <?php if (!$disponible): ?>
    <section class="card"><p class="falta">Para fusionar hay que aplicar antes la migración 004 en <a href="<?= fu_h(favor_url('admin/migraciones.php')) ?>">Migraciones</a>.</p></section>
    <?php endif; ?>

    <section class="card">
        <p>Último respaldo «Exportar todo»: <b class="<?= $respaldoOk ? 'ok' : 'falta' ?>"><?= $ultimo ? fu_h(date('Y-m-d H:i', $ultimo)) : 'ninguno' ?></b>
        <?php if (!$respaldoOk): ?> — para fusionar o deshacer, <a href="<?= fu_h(favor_url('admin/respaldo.php')) ?>">haz uno ahora</a> (vale una hora).<?php endif; ?></p>
    </section>

    <?php if ($previa): $o = $previa['origen']; $d = $previa['destino']; ?>
    <section class="card" id="previa">
        <h2>Fusionar «<?= fu_h((string)$o['Nombre']) ?>» en «<?= fu_h((string)$d['Nombre']) ?>»</h2>
        <table>
            <tr><th></th><th>Se oculta (origen)</th><th>Se conserva (destino)</th></tr>
            <tr><th>ID</th><td><code><?= fu_h((string)$o['ID']) ?></code></td><td><code><?= fu_h((string)$d['ID']) ?></code></td></tr>
            <tr><th>Nombre</th><td><?= fu_h((string)$o['Nombre']) ?></td><td><?= fu_h((string)$d['Nombre']) ?></td></tr>
            <tr><th>Jugador / grupo</th><td><?= fu_h((string)$o['Jugador']) ?><?= $o['JugadorOriginal'] ? ' (dueño ' . fu_h((string)$o['JugadorOriginal']) . ')' : '' ?></td><td><?= fu_h((string)$d['Jugador']) ?><?= $d['JugadorOriginal'] ? ' (dueño ' . fu_h((string)$d['JugadorOriginal']) . ')' : '' ?></td></tr>
            <tr><th>Visible en la Banca</th><td><?= (int)$o['Activo'] ? 'sí' : 'no' ?></td><td><?= (int)$d['Activo'] ? 'sí' : 'no' ?></td></tr>
            <tr><th>Saldo</th><td><?= fu_h(favor_fusion_saldo_texto($previa['saldo']['origen'])) ?></td><td><?= fu_h(favor_fusion_saldo_texto($previa['saldo']['destino'])) ?></td></tr>
            <tr><th>Expediente (Archivos)</th><td><?= $previa['perfil']['origen'] ? 'sí' : 'no' ?></td><td><?= $previa['perfil']['destino'] ? 'sí' : 'no' ?></td></tr>
            <tr><th>Ficha importada</th><td><?= $previa['ficha']['origen'] ? 'sí' : 'no' ?></td><td><?= $previa['ficha']['destino'] ? 'sí' : 'no' ?></td></tr>
        </table>
        <h2 style="margin-top:14px">Pasará al destino</h2>
        <ul class="inf">
            <?php $algo = false; foreach ($previa['mover'] as $t => $n): if (!$n) continue; $algo = true; ?><li><?= (int)$n ?> · <?= fu_h($etiquetasTabla[$t] ?? $t) ?></li><?php endforeach; ?>
            <?php foreach ($previa['json'] as $k => $n): if (!$n) continue; $algo = true; ?><li><?= (int)$n ?> · referencias en <?= fu_h(FAVOR_FUSION_JSON[$k]) ?></li><?php endforeach; ?>
            <?php if (!$algo): ?><li>Nada más que el nombre: el origen no tiene movimientos, objetos ni referencias.</li><?php endif; ?>
        </ul>
        <?php if ($previa['quedan']): ?><p>Se quedará en el origen (no se puede mover sin borrar algo):</p><ul class="inf"><?php foreach ($previa['quedan'] as $q): ?><li><?= fu_h($q) ?></li><?php endforeach; ?></ul><?php endif; ?>

        <?php if ($previa['impedimentos']): ?>
            <ul class="inf falta"><?php foreach ($previa['impedimentos'] as $i): ?><li><?= fu_h($i) ?></li><?php endforeach; ?></ul>
        <?php else: ?>
        <form class="elegir" method="post">
            <input type="hidden" name="csrf" value="<?= fu_h($csrf) ?>">
            <input type="hidden" name="accion" value="fusionar">
            <input type="hidden" name="origen" value="<?= fu_h((string)$o['ID']) ?>">
            <input type="hidden" name="destino" value="<?= fu_h((string)$d['ID']) ?>">
            <fieldset><legend>Saldo que vale (no se suman)</legend>
                <label><input type="radio" name="saldo" value="destino" checked> El del destino: <?= fu_h(favor_fusion_saldo_texto($previa['saldo']['destino'])) ?></label>
                <label><input type="radio" name="saldo" value="origen"> El del origen: <?= fu_h(favor_fusion_saldo_texto($previa['saldo']['origen'])) ?></label>
            </fieldset>
            <fieldset><legend>Lugar en la Banca (jugador o grupo, visible, orden)</legend>
                <?php $bancaOrigen = (int)$o['Activo'] === 1 && (int)$d['Activo'] !== 1; // el que hoy se ve en la Banca ?>
                <label><input type="radio" name="banca" value="destino"<?= $bancaOrigen ? '' : ' checked' ?>> El del destino</label>
                <label><input type="radio" name="banca" value="origen"<?= $bancaOrigen ? ' checked' : '' ?>> El del origen<?= $bancaOrigen ? ' (el que hoy se ve en la Banca)' : '' ?></label>
                <span class="note">Si es un grupo (Muertos, Personajes Fuera…), el dueño real queda anotado y Archivos lo sigue mostrando.</span>
            </fieldset>
            <?php if ($previa['perfil']['origen'] && $previa['perfil']['destino']): ?>
            <fieldset><legend>Los dos tienen expediente en Archivos: ¿cuál queda a la vista?</legend>
                <label><input type="radio" name="perfil" value="destino" checked> El del destino</label>
                <label><input type="radio" name="perfil" value="origen"> El del origen (el otro queda guardado)</label>
            </fieldset>
            <?php endif; ?>
            <?php if ($previa['ficha']['origen'] && $previa['ficha']['destino']): ?>
            <fieldset><legend>Los dos tienen ficha importada: ¿cuál queda a la vista?</legend>
                <label><input type="radio" name="ficha" value="destino" checked> La del destino</label>
                <label><input type="radio" name="ficha" value="origen"> La del origen (la otra queda guardada)</label>
            </fieldset>
            <?php endif; ?>
            <label><input type="checkbox" name="entiendo" value="1" required> Entiendo que «<?= fu_h((string)$o['Nombre']) ?>» (<code><?= fu_h((string)$o['ID']) ?></code>) dejará de verse y todo lo suyo pasará a <code><?= fu_h((string)$d['ID']) ?></code>.</label>
            <div><button class="btn" type="submit"<?= $respaldoOk ? '' : ' disabled' ?>>Fusionar</button></div>
        </form>
        <?php endif; ?>
    </section>
    <?php endif; ?>

    <h2>Diario de fusiones</h2>
    <?php if (!$diario): ?><section class="card"><p class="note">Todavía no hay fusiones. Para empezar, marca un par como «Es el mismo» en <a href="<?= fu_h(favor_url('admin/identidad.php')) ?>">Identidad de personajes</a> y pulsa «Fusionar…».</p></section><?php endif; ?>
    <?php foreach ($diario as $f): $fid = (int)$f['ID']; ?>
    <section class="card <?= fu_h((string)$f['Estado']) ?>" id="f-<?= $fid ?>">
        <h2>#<?= $fid ?> · «<?= fu_h((string)($f['OrigenNombre'] ?? $f['Origen'])) ?>» → «<?= fu_h((string)($f['DestinoNombre'] ?? $f['Destino'])) ?>»</h2>
        <p><b><?= fu_h($estados[$f['Estado']] ?? (string)$f['Estado']) ?></b> · <?= fu_h((string)$f['Autor']) ?>, <?= fu_h((string)$f['Creado']) ?><?= $f['DeshechoPor'] !== '' ? ' · deshecha por ' . fu_h((string)$f['DeshechoPor']) . ', ' . fu_h((string)$f['Actualizado']) : '' ?>
        · <code><?= fu_h((string)$f['Origen']) ?></code> → <code><?= fu_h((string)$f['Destino']) ?></code></p>
        <?php if ($f['Error'] !== ''): ?><p class="falta"><?= fu_h((string)$f['Error']) ?></p><?php endif; ?>
        <?php if ($f['Informe']): ?><ul class="inf"><?php foreach ($f['Informe'] as $l): ?><li><?= fu_h((string)$l) ?></li><?php endforeach; ?></ul><?php endif; ?>
        <?php if ($f['Estado'] === 'pendiente'): ?>
        <form class="inline" method="post">
            <input type="hidden" name="csrf" value="<?= fu_h($csrf) ?>"><input type="hidden" name="accion" value="reanudar"><input type="hidden" name="id" value="<?= $fid ?>">
            <button class="btn" type="submit"<?= $respaldoOk ? '' : ' disabled' ?>>Reanudar (terminar los archivos)</button>
        </form>
        <?php endif; ?>
        <?php if (in_array($f['Estado'], ['pendiente', 'completa'], true)): ?>
        <form class="inline" method="post">
            <input type="hidden" name="csrf" value="<?= fu_h($csrf) ?>"><input type="hidden" name="accion" value="deshacer"><input type="hidden" name="id" value="<?= $fid ?>">
            <label><input type="checkbox" name="entiendo" value="1" required> Deshacer: vuelve lo que no ha cambiado desde la fusión</label>
            <button class="btn peligro" type="submit"<?= $respaldoOk ? '' : ' disabled' ?>>Deshacer</button>
        </form>
        <?php endif; ?>
    </section>
    <?php endforeach; ?>
</main>
</div></body>
</html>
