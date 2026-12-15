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

// Solo presentación: si el esquema no permite resolver nombres, mostramos el ID.
function fu_jugadores($db): array {
    try {
        $r = $db->query('SELECT ID, Nombre FROM Jugador');
        $nombres = [];
        if ($r) {
            while ($fila = $r->fetch_assoc()) $nombres[(string)$fila['ID']] = (string)$fila['Nombre'];
            $r->free();
        }
        return $nombres;
    } catch (Throwable $e) { return []; }
}
function fu_jugador($id, array $nombres): string {
    $id = (string)$id;
    return $id === '' ? 'Sin asignar' : (($nombres[$id] ?? '') !== '' ? $nombres[$id] : $id);
}
function fu_lugar(array $p, array $nombres): string {
    return (int)$p['Activo'] === 1 ? fu_jugador($p['Jugador'], $nombres) . ' · Visible en Banca' : 'No visible en Banca';
}

$nombresJugadores = [];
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
            if (!in_array($_POST['saldo'] ?? '', ['origen', 'destino'], true)) throw new RuntimeException('Elige el saldo que deseas conservar.');
            $id = favor_fusion_ejecutar($db, $origen, $destino, [
                'saldo' => (string)$_POST['saldo'],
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
    if ($disponible && $origen !== '' && $destino !== '') {
        $previa = favor_fusion_vista_previa($db, $origen, $destino);
        $nombresJugadores = fu_jugadores($db);
    }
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
            if ($origen !== '' && $destino !== '' && ($_POST['accion'] ?? '') === 'fusionar') {
                $previa = favor_fusion_vista_previa($db2, $origen, $destino);
                $nombresJugadores = fu_jugadores($db2);
            }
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
.fu{--gold:#e9c88b;--ink:#eadcb9;--muted:#bba98a;--line:#60462e;--panel:#20160f;max-width:920px;margin:0 auto;padding:22px 14px 48px;color:var(--ink);font:16px/1.45 Georgia,'EB Garamond',serif}
body.favor-plain{margin:0;min-height:100vh;background:#120c08 radial-gradient(ellipse at top,#302014,#120c08 75%)}
.fu *{box-sizing:border-box}.fu a{color:var(--gold)}.fu h1{font-size:2rem;margin:10px 0 4px;color:var(--gold)}.fu h2{font-size:1.3rem;color:var(--gold);margin:0 0 8px}.fu h3{font-size:1.05rem;margin:0 0 8px;color:var(--gold)}.fu p{margin:5px 0}.fu .note{color:var(--muted);font-size:.92rem}.fu .panel{border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:18px;margin:16px 0}.fu .cols{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.fu .source{border:1px solid var(--line);border-radius:10px;padding:14px;min-width:0;background:#17100c}.fu .source.keep{border-color:#947044}.fu .tag{font-size:.8rem;color:var(--muted);letter-spacing:.04em;text-transform:uppercase}.fu .money{font-size:1.55rem;color:var(--gold);font-weight:bold;margin:8px 0}.fu .ok{color:#bfe3a0}.fu .warn{color:#f2c39a}.fu .err{color:#efbbb5}.fu .bar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}.fu .msg{border:1px solid var(--line);border-radius:8px;padding:12px 14px;margin:12px 0}.fu .msg.err{background:#301a15;border-color:#92514a}.fu .msg.ok{background:#192314;border-color:#5c7a44}.fu .btn{display:inline-flex;align-items:center;justify-content:center;min-height:42px;padding:9px 16px;border:1px solid #a87b3f;border-radius:8px;background:#3a2414;color:#f3d79f;text-decoration:none;font:inherit;cursor:pointer}.fu .btn.primary{background:#d7b477;color:#24170e;font-weight:bold;border-color:#f0cf8a}.fu .btn.danger{background:#3a1714;border-color:#a8493f}.fu .btn:disabled{opacity:.45;cursor:not-allowed}.fu .btn:focus-visible,.fu summary:focus-visible,.fu input:focus-visible{outline:2px solid #f0cf8a;outline-offset:3px}.fu fieldset{border:0;padding:0;margin:16px 0;min-width:0}.fu legend{font-weight:bold;color:var(--gold);margin-bottom:8px;padding:0}.fu .choice{display:flex;gap:10px;align-items:flex-start;min-height:56px;padding:12px;border:1px solid var(--line);border-radius:9px;background:#17100c;cursor:pointer;overflow-wrap:anywhere}.fu .choice:has(input:checked){border-color:#e1bd7e;background:#332418}.fu input[type=radio],.fu input[type=checkbox]{accent-color:#d7b477;flex:none;margin:4px 0 0;width:18px;height:18px}.fu .choice strong{display:block}.fu .result{margin:18px 0;padding:16px;border:1px solid #8d7046;border-radius:10px;background:#2a2014}.fu dl{margin:0}.fu .result dl div{display:grid;grid-template-columns:minmax(100px, .8fr) minmax(0,1.2fr);gap:10px;padding:7px 0;border-bottom:1px solid #60462e}.fu dt{color:var(--muted)}.fu dd{margin:0;font-weight:bold;overflow-wrap:anywhere}.fu .confirm{display:flex;gap:10px;align-items:flex-start;margin:15px 0}.fu details{margin:10px 0}.fu summary{cursor:pointer;color:var(--gold);overflow-wrap:anywhere}.fu code{font-size:.85rem;overflow-wrap:anywhere}.fu ul{padding-left:20px;margin:6px 0}.fu .history-item{padding:12px 0;border-bottom:1px solid var(--line)}.fu .history-item:last-child{border-bottom:0}.fu .history-item summary{padding:6px 0}.fu .history-item .actions{display:flex;gap:12px;flex-wrap:wrap;margin-top:10px}.fu .history-item .actions form{margin:0}.fu .history-item:target{outline:1px solid var(--gold);outline-offset:4px}.fu .small{font-size:.85rem}.fu .headrow{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.fu .chip{display:inline-block;padding:3px 8px;border-radius:5px;border:1px solid var(--line);font-size:.82rem;white-space:nowrap}.fu .no-margin{margin:0}.fu .source p{overflow-wrap:anywhere}
@media(max-width:580px){.fu{padding:12px 10px 30px}.fu .panel{padding:13px}.fu .cols{grid-template-columns:1fr}.fu .result dl div{grid-template-columns:1fr;gap:2px}.fu .btn.primary{width:100%}.fu h1{font-size:1.65rem}}
</style>
<?php favor_head('Fusión de personajes · Favor de Jack'); ?>
</head>
<body class="favor-plain">
<?php favor_site_bar(); ?><div class="favor-pad">
<main class="fu">
    <a href="<?= fu_h(favor_url('admin/identidad.php')) ?>">← Identidad de personajes</a>
    <h1>Fusión de personajes</h1>
    <p class="note">Une dos registros del mismo personaje sin sumar su dinero. El registro duplicado queda oculto, no se elimina.</p>
    <?php if ($aviso): ?><div class="msg ok" role="status"><?= fu_h($aviso) ?></div><?php endif; ?>
    <?php if ($error): ?><div class="msg err" role="alert"><?= fu_h($error) ?></div><?php endif; ?>
    <?php if (!$disponible): ?><section class="panel"><p class="err">Falta la migración 004. <a href="<?= fu_h(favor_url('admin/migraciones.php')) ?>">Ir a Migraciones</a>.</p></section><?php endif; ?>
    <section class="panel bar">
        <div><strong class="<?= $respaldoOk ? 'ok' : 'warn' ?>"><?= $respaldoOk ? 'Respaldo vigente' : 'Necesitas un respaldo nuevo' ?></strong>
        <p class="note">Último respaldo: <?= $ultimo ? fu_h(date('Y-m-d H:i', $ultimo)) : 'ninguno' ?> · válido por una hora.</p></div>
        <a class="btn" href="<?= fu_h(favor_url('admin/respaldo.php')) ?>"><?= $respaldoOk ? 'Ir a Respaldo' : 'Hacer respaldo' ?></a>
    </section>

    <?php if ($previa):
        $o = $previa['origen']; $d = $previa['destino'];
        $registros = ['origen'=>$o, 'destino'=>$d];
        $saldos = ['origen'=>favor_fusion_saldo_texto($previa['saldo']['origen']), 'destino'=>favor_fusion_saldo_texto($previa['saldo']['destino'])];
        $saldoIgual = $previa['saldo']['origen'] === $previa['saldo']['destino'];
        $bancaOrigen = (int)$o['Activo'] === 1 && (int)$d['Activo'] !== 1;
        $bancaInicial = $bancaOrigen ? 'origen' : 'destino';
        $nombres = [];
        foreach ($registros as $lado=>$p) {
            $b = (int)$p['Activo'] === 1; $a = (bool)$previa['perfil'][$lado];
            $tipo = $b && $a ? 'Banca y Archivos' : ($b ? 'Banca' : ($a ? 'Archivos' : 'Registro'));
            $nombres[$lado] = $tipo . ($lado === 'origen' ? ' (duplicado)' : ' (principal)');
        }
        $ambosPerfil = $previa['perfil']['origen'] && $previa['perfil']['destino'];
        $ambosFicha = $previa['ficha']['origen'] && $previa['ficha']['destino'];
        $transferencias = [];
        foreach ($previa['mover'] as $t=>$n) if ($n) $transferencias[] = (int)$n . ' · ' . ($etiquetasTabla[$t] ?? $t);
        foreach ($previa['json'] as $k=>$n) if ($n) $transferencias[] = (int)$n . ' · referencias en ' . (FAVOR_FUSION_JSON[$k] ?? $k);
    ?>
    <section class="panel" id="previa">
        <h2><?= fu_h((string)$d['Nombre']) ?><?php if ($o['Nombre'] !== $d['Nombre']): ?> · <?= fu_h((string)$o['Nombre']) ?><?php endif; ?></h2>
        <p class="note">Compara los dos registros y elige los datos que quieres conservar.</p>
        <div class="cols">
            <?php foreach ($registros as $lado=>$p): ?>
            <article class="source <?= $lado === 'destino' ? 'keep' : '' ?>">
                <div class="tag"><?= $lado === 'destino' ? 'Registro que se conserva' : 'Registro que se oculta' ?></div>
                <h3><?= fu_h($nombres[$lado]) ?></h3>
                <div class="money"><?= fu_h($saldos[$lado]) ?></div>
                <p><strong><?= fu_h(fu_lugar($p,$nombresJugadores)) ?></strong></p>
                <p class="note">Jugador / grupo: <?= fu_h(fu_jugador($p['Jugador'], $nombresJugadores)) ?></p>
                <?php if (!empty($p['JugadorOriginal'])): ?><p class="note">Dueño registrado: <?= fu_h(fu_jugador($p['JugadorOriginal'],$nombresJugadores)) ?></p><?php endif; ?>
                <p>Expediente: <span class="<?= $previa['perfil'][$lado] ? 'ok' : 'note' ?>"><?= $previa['perfil'][$lado] ? 'Sí' : 'No' ?></span> · Ficha: <span class="<?= $previa['ficha'][$lado] ? 'ok' : 'note' ?>"><?= $previa['ficha'][$lado] ? 'Sí' : 'No' ?></span></p>
            </article>
            <?php endforeach; ?>
        </div>
        <?php if ($transferencias): ?><p class="note">Datos que se trasladarán al registro principal:</p><ul><?php foreach ($transferencias as $t): ?><li><?= fu_h($t) ?></li><?php endforeach; ?></ul><?php else: ?><p class="note">No hay movimientos, objetos ni referencias adicionales que trasladar.</p><?php endif; ?>
        <?php if ($previa['quedan']): ?><div class="msg err"><strong>Atención: estos datos quedarán en el registro oculto.</strong><ul><?php foreach ($previa['quedan'] as $q): ?><li><?= fu_h($q) ?></li><?php endforeach; ?></ul></div><?php endif; ?>
        <?php if ($previa['impedimentos']): ?><div class="msg err"><strong>No se puede fusionar todavía:</strong><ul><?php foreach ($previa['impedimentos'] as $i): ?><li><?= fu_h($i) ?></li><?php endforeach; ?></ul></div>
        <?php else: ?>
        <form method="post" id="fu-form">
            <input type="hidden" name="csrf" value="<?= fu_h($csrf) ?>">
            <input type="hidden" name="accion" value="fusionar">
            <input type="hidden" name="origen" value="<?= fu_h((string)$o['ID']) ?>">
            <input type="hidden" name="destino" value="<?= fu_h((string)$d['ID']) ?>">
            <fieldset><legend>1. ¿Cuánto dinero debe tener?</legend>
                <?php if ($saldoIgual): ?><input type="hidden" name="saldo" value="destino"><p class="ok">Ambos tienen el mismo saldo: <?= fu_h($saldos['destino']) ?>. Se conserva una sola vez.</p>
                <?php else: ?><div class="cols">
                    <?php foreach ($registros as $lado=>$p): ?><label class="choice"><input type="radio" name="saldo" value="<?= $lado ?>" required data-text="<?= fu_h($saldos[$lado]) ?>"><span><strong><?= fu_h($saldos[$lado]) ?></strong><small class="note"><?= fu_h($nombres[$lado]) ?></small></span></label><?php endforeach; ?>
                </div><p class="note">Elige el saldo real. Nunca se sumarán los dos.</p><?php endif; ?>
            </fieldset>
            <fieldset><legend>2. ¿Dónde debe aparecer en la Banca?</legend>
                <div class="cols">
                <?php foreach ($registros as $lado=>$p): ?><label class="choice"><input type="radio" name="banca" value="<?= $lado ?>" <?= $lado === $bancaInicial ? 'checked' : '' ?> data-text="<?= fu_h(fu_lugar($p,$nombresJugadores)) ?>"><span><strong><?= fu_h(fu_lugar($p,$nombresJugadores)) ?></strong><small class="note"><?= fu_h($nombres[$lado]) ?> · <?= fu_h(fu_jugador($p['Jugador'],$nombresJugadores)) ?></small></span></label><?php endforeach; ?>
                </div><p class="note">Si ya aparece en Banca, conserva esa ubicación salvo que quieras cambiarla. Un grupo bancario no debe reemplazar al dueño real en Archivos.</p>
            </fieldset>
            <?php if ($ambosPerfil || $ambosFicha): ?>
            <fieldset><legend>3. ¿Qué información de Archivos debe quedar visible?</legend>
                <?php foreach (['perfil'=>'Expediente', 'ficha'=>'Ficha importada'] as $campo=>$titulo): if (!$previa[$campo]['origen'] || !$previa[$campo]['destino']) continue; ?>
                <p><?= fu_h($titulo) ?>: ambos registros tienen uno.</p><div class="cols">
                <?php foreach ($registros as $lado=>$p): ?><label class="choice"><input type="radio" name="<?= $campo ?>" value="<?= $lado ?>" <?= $lado === 'destino' ? 'checked' : '' ?> data-text="<?= fu_h($nombres[$lado]) ?>"><span><?= fu_h($nombres[$lado]) ?></span></label><?php endforeach; ?>
                </div><?php endforeach; ?>
                <p class="note">La información que no elijas queda guardada según el sistema de fusiones.</p>
            </fieldset><?php endif; ?>
            <div class="result" aria-live="polite">
                <h3>Así quedará el personaje</h3>
                <dl>
                    <div><dt>Nombre</dt><dd><?= fu_h((string)$d['Nombre']) ?></dd></div>
                    <div><dt>Dinero</dt><dd id="fu-r-saldo"><?= $saldoIgual ? fu_h($saldos['destino']) : 'Elige un saldo' ?></dd></div>
                    <div><dt>Banca</dt><dd id="fu-r-banca"><?= fu_h(fu_lugar($registros[$bancaInicial],$nombresJugadores)) ?></dd></div>
                    <div><dt>Expediente</dt><dd id="fu-r-perfil"><?= $ambosPerfil ? fu_h($nombres['destino']) : (($previa['perfil']['origen'] || $previa['perfil']['destino']) ? 'Se conserva el existente' : 'Sin expediente') ?></dd></div>
                    <div><dt>Ficha</dt><dd id="fu-r-ficha"><?= $ambosFicha ? fu_h($nombres['destino']) : (($previa['ficha']['origen'] || $previa['ficha']['destino']) ? 'Se conserva la existente' : 'Sin ficha importada') ?></dd></div>
                </dl>
                <p class="note">Vista previa de tus elecciones. El registro principal mantiene su ID.</p>
            </div>
            <label class="confirm"><input type="checkbox" name="entiendo" value="1" required> <span>Confirmo que ambos registros son del mismo personaje y que he revisado los datos elegidos.</span></label>
            <div class="bar"><a href="<?= fu_h(favor_url('admin/identidad.php')) ?>">Cancelar</a><button class="btn primary" type="submit"<?= $respaldoOk ? '' : ' disabled' ?>>Fusionar personaje</button></div>
        </form>
        <?php endif; ?>
        <details><summary>Detalles técnicos (IDs)</summary><p>Registro duplicado: <code><?= fu_h((string)$o['ID']) ?></code></p><p>Registro principal: <code><?= fu_h((string)$d['ID']) ?></code></p></details>
    </section>
    <?php endif; ?>

    <section class="panel" id="historial">
        <div class="headrow"><h2 class="no-margin">Historial de fusiones</h2><span class="chip"><?= count($diario) ?> registros</span></div>
        <?php if (!$diario): ?><p class="note">Todavía no hay fusiones. Marca un par como «Es el mismo» en <a href="<?= fu_h(favor_url('admin/identidad.php')) ?>">Identidad de personajes</a>.</p><?php endif; ?>
        <?php foreach ($diario as $f): $fid = (int)$f['ID']; $estado = (string)$f['Estado']; $a = (string)($f['OrigenNombre'] ?? $f['Origen']); $b = (string)($f['DestinoNombre'] ?? $f['Destino']); $abrir = $estado === 'pendiente' || $estado === 'fallida' || (int)($_GET['hecho'] ?? 0) === $fid || (int)($_GET['reanudada'] ?? 0) === $fid || (int)($_GET['deshecha'] ?? 0) === $fid; ?>
        <details class="history-item" id="f-<?= $fid ?>"<?= $abrir ? ' open' : '' ?>>
            <summary><strong><?= fu_h($a === $b ? $b : $a . ' → ' . $b) ?></strong> <span class="chip <?= $estado === 'completa' ? 'ok' : ($estado === 'pendiente' || $estado === 'fallida' ? 'warn' : '') ?>"><?= fu_h($estados[$estado] ?? $estado) ?></span> <span class="note small">#<?= $fid ?> · <?= fu_h((string)$f['Creado']) ?></span></summary>
            <p class="note">Realizada por <?= fu_h((string)$f['Autor']) ?><?php if ($f['DeshechoPor'] !== ''): ?> · Deshecha por <?= fu_h((string)$f['DeshechoPor']) ?>, <?= fu_h((string)$f['Actualizado']) ?><?php endif; ?></p>
            <?php if ($f['Error'] !== ''): ?><p class="err"><?= fu_h((string)$f['Error']) ?></p><?php endif; ?>
            <?php if ($f['Informe']): ?><ul><?php foreach ($f['Informe'] as $l): ?><li><?= fu_h((string)$l) ?></li><?php endforeach; ?></ul><?php endif; ?>
            <details><summary>IDs técnicos</summary><p><code><?= fu_h((string)$f['Origen']) ?></code> → <code><?= fu_h((string)$f['Destino']) ?></code></p></details>
            <div class="actions">
            <?php if ($estado === 'pendiente'): ?><form method="post"><input type="hidden" name="csrf" value="<?= fu_h($csrf) ?>"><input type="hidden" name="accion" value="reanudar"><input type="hidden" name="id" value="<?= $fid ?>"><button class="btn" type="submit"<?= $respaldoOk ? '' : ' disabled' ?>>Reanudar fusión</button></form><?php endif; ?>
            <?php if (in_array($estado,['pendiente','completa'],true)): ?><form method="post"><input type="hidden" name="csrf" value="<?= fu_h($csrf) ?>"><input type="hidden" name="accion" value="deshacer"><input type="hidden" name="id" value="<?= $fid ?>"><label class="confirm"><input type="checkbox" name="entiendo" value="1" required> Confirmo deshacer sin sobrescribir cambios posteriores.</label><button class="btn danger" type="submit"<?= $respaldoOk ? '' : ' disabled' ?>>Deshacer fusión</button></form><?php endif; ?>
            </div>
        </details>
        <?php endforeach; ?>
    </section>
</main>
</div>
<script>
(function(){
    const form=document.getElementById('fu-form');
    if(!form)return;
    function actualizar(){
        ['saldo','banca','perfil','ficha'].forEach(function(campo){
            const elegido=form.querySelector('input[type="radio"][name="'+campo+'"]:checked');
            const salida=document.getElementById('fu-r-'+campo);
            if(elegido && salida)salida.textContent=elegido.dataset.text;
        });
    }
    form.addEventListener('change',actualizar);
    actualizar();
})();
</script>
</body>
</html>
