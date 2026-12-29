<?php
declare(strict_types=1);

/*
 * Admin · Identidad de personajes (fase 2 del plan).
 *
 * Diagnóstico de solo lectura: pares de filas de Personaje que podrían ser el
 * mismo personaje, con todo lo que apunta a cada una. El DM marca cada par
 * como «Es el mismo» o «Son distintos» (y qué ID conservaría). Eso solo se
 * anota en PersonajeFusionPropuesta: no une, no mueve y no cambia nada.
 * ?csv=1 descarga el informe.
 */
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/auth-widget.php';
require_once dirname(__DIR__) . '/includes/identidad.php';

favor_session_start();
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Robots-Tag: noindex, nofollow');

$user = favor_current_user(true);
if (!$user) {
    header('Location: ' . favor_url('login.php?next=' . rawurlencode(favor_url('admin/identidad.php'))), true, 303);
    exit;
}
if (($user['role'] ?? '') !== 'admin') {
    http_response_code(403);
    exit('Esta página es solo para administradores.');
}
$csrf = favor_csrf();
favor_session_close();

function id_h(string $v): string { return htmlspecialchars($v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); }
function id_saldo(array $s): string
{
    $p = [];
    foreach (['ppt' => 'ppt', 'po' => 'po', 'pl' => 'pp', 'pc' => 'pc'] as $k => $u) if ((int)$s[$k] !== 0) $p[] = (int)$s[$k] . ' ' . $u;
    return $p ? implode(' · ', $p) : '0';
}

$aviso = '';
$error = '';
try {
    $db = favor_db();
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        favor_verify_csrf((string)($_POST['csrf'] ?? ''));
        // Par añadido a mano: «conservar» llega como «a» o «b» (el ID elegido en esa lista).
        if (($_POST['manual'] ?? '') === '1') {
            if (($_POST['a'] ?? '') === '' || ($_POST['b'] ?? '') === '' || ($_POST['a'] ?? '') === ($_POST['b'] ?? '')) throw new RuntimeException('Elige dos personajes distintos.');
            $_POST['conservar'] = ($_POST['conservar'] ?? '') === 'b' ? (string)$_POST['b'] : (string)$_POST['a'];
        }
        favor_identidad_guardar(
            $db,
            (string)($_POST['a'] ?? ''),
            (string)($_POST['b'] ?? ''),
            (string)($_POST['decision'] ?? ''),
            (string)($_POST['conservar'] ?? ''),
            (string)($_POST['nota'] ?? ''),
            (string)($user['username'] ?? 'admin')
        );
        $db->close();
        header('Location: ' . favor_url('admin/identidad.php?guardado=1') . '#par-' . rawurlencode(substr(sha1((string)($_POST['a'] ?? '') . (string)($_POST['b'] ?? '')), 0, 10)), true, 303);
        exit;
    }
    $filas = favor_identidad_filas($db);
    $pares = favor_identidad_pares($db, $filas);
    $puedeGuardar = favor_identidad_puede_guardar($db);
    $db->close();
} catch (Throwable $e) {
    error_log('Identidad: ' . $e->getMessage());
    $error = $e instanceof RuntimeException ? $e->getMessage() : 'No se pudo leer la base de datos.';
    $filas = [];
    $pares = [];
    $puedeGuardar = false;
}
if (isset($_GET['guardado'])) $aviso = 'Decisión guardada. No se cambió ningún personaje.';

$etiquetas = [
    'movimientos' => 'Movimientos', 'objetos' => 'Objetos', 'relaciones' => 'Relaciones', 'misiones' => 'Misiones',
    'pagos' => 'Pagos de misión', 'ficha' => 'Ficha importada', 'perfil' => 'Expediente', 'gremio' => 'Gremio',
    'compras' => 'Compras (JSON)', 'pedidos' => 'Pedidos Emporio', 'descuentos' => 'Descuentos', 'cronicas' => 'Crónicas',
];

if (isset($_GET['csv']) && !$error) {
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="identidad-personajes-' . date('Ymd-His') . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    $cab = ['par', 'motivos', 'gemelos_hoy', 'propuesta_conservar', 'conflictos', 'decision', 'conservar_dm', 'nota', 'lado', 'id', 'tipo_id', 'nombre', 'nombre_completo', 'dueno', 'grupo', 'en_banca', 'estado', 'saldo_cobre'];
    foreach (array_keys($etiquetas) as $k) $cab[] = $k;
    fputcsv($out, $cab, ';');
    foreach ($pares as $n => $p) {
        foreach (['a', 'b'] as $lado) {
            $f = $p[$lado];
            $fila = [
                (string)($n + 1), implode(', ', $p['motivos']), $p['gemelosHoy'] ? 'sí' : 'no', $p['propuesta']['id'],
                implode(' | ', $p['conflictos']), (string)($p['decision']['Decision'] ?? ''), (string)($p['decision']['Conservar'] ?? ''),
                (string)($p['decision']['Nota'] ?? ''), strtoupper($lado), $f['id'], $f['tipoId'], $f['nombre'], $f['nombreCompleto'],
                $f['duenoNombre'] ?: $f['dueno'], $f['grupo'], $f['enBanca'] ? 'sí' : 'no', $f['estado'], (string)$f['cobre'],
            ];
            foreach (array_keys($etiquetas) as $k) $fila[] = (string)$f['refs'][$k];
            fputcsv($out, array_map('favor_identidad_csv_celda', $fila), ';');
        }
    }
    fclose($out);
    exit;
}

$decididos = count(array_filter($pares, static fn(array $p): bool => $p['decision'] !== null));
$mismos = count(array_filter($pares, static fn(array $p): bool => ($p['decision']['Decision'] ?? '') === 'mismo'));
?>
<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Identidad de personajes · Favor de Jack</title>
<link rel="icon" href="<?= favor_url_html('favicon.ico') ?>">
<style>
*{box-sizing:border-box}
body{margin:0;min-height:100vh;padding:24px 16px;color:#eadcb9;font:17px/1.5 Georgia,'EB Garamond',serif;background:#120c08 radial-gradient(circle at 50% 0,#2b1b10,#120c08 70%)}
main{max-width:1040px;margin:0 auto}
h1{margin:.2em 0 .1em;font:600 1.9rem Georgia,serif;color:#f0cf8a}
h2{margin:0 0 .4em;font-size:1.2rem;color:#e8c785}
.sub,.note{color:#bba98a}
.card{margin:0 0 18px;padding:18px;border:1px solid #6b4d2c;border-radius:12px;background:#1b130dcc}
.card.hecho{border-color:#4f6b3a}
.card.distintos{opacity:.75}
a.btn,button.btn{display:inline-block;min-height:40px;padding:8px 14px;border:1px solid #a87b3f;border-radius:8px;background:#3a2414;color:#f3d79f;text-decoration:none;font:inherit;cursor:pointer}
table{width:100%;border-collapse:collapse;font-size:.93rem}
td,th{padding:4px 8px;border-bottom:1px solid #3d2c1d;text-align:left;vertical-align:top}
th{color:#e0b26a;font-weight:600;width:22%}
td.cero{color:#7d6c55}
code{font-size:.82rem;color:#d8c9a6;word-break:break-all}
.chips span{display:inline-block;margin:0 6px 4px 0;padding:1px 9px;border-radius:999px;background:#2c2015;border:1px solid #5a4128;font-size:.85rem}
.propuesta{color:#bfe3a0}
.conflictos{margin:.4em 0;padding-left:1.2em;color:#f2c9a0}
.ok{color:#bfe3a0}.falta{color:#f2b0a5}
.msg{padding:12px 14px;border-radius:9px;margin:0 0 16px}
.msg.ok{border:1px solid #5c7a44;background:#18200f}
.msg.err{border:1px solid #8e4a44;background:#2a1412;color:#efbbb5}
form.decidir{display:grid;gap:8px;margin-top:10px;padding-top:10px;border-top:1px dashed #5a4128}
form.decidir fieldset{border:0;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:6px 16px}
form.decidir legend{padding:0;margin-bottom:2px;color:#e0b26a}
form.decidir select{max-width:100%;padding:7px 9px;border-radius:7px;border:1px solid #5a4128;background:#120c08;color:#eadcb9;font:inherit}
form.decidir input[type=text]{width:100%;padding:7px 9px;border-radius:7px;border:1px solid #5a4128;background:#120c08;color:#eadcb9;font:inherit}
.estrella{color:#f0cf8a}
</style>
<?php favor_head('Identidad de personajes · Favor de Jack'); ?>
</head>
<body class="favor-plain">
<?php favor_site_bar(); ?><div class="favor-pad">
<main>
    <h1>Identidad de personajes</h1>
    <p class="sub">Filas que podrían ser el mismo personaje (por ejemplo, la de la Banca y la de Archivos). Marcar un par <b>no une ni cambia nada</b>: solo anota tu decisión. Después, en los pares marcados «Es el mismo», el botón «Fusionar…» abre una vista previa donde eliges el saldo y confirmas.</p>

    <?php if ($aviso): ?><div class="msg ok" role="status"><?= id_h($aviso) ?></div><?php endif; ?>
    <?php if ($error): ?><div class="msg err" role="alert"><?= id_h($error) ?></div><?php endif; ?>

    <section class="card">
        <h2>Resumen</h2>
        <p><?= count($filas) ?> filas de personaje · <b><?= count($pares) ?></b> pares sospechosos · <?= $decididos ?> revisados (<?= $mismos ?> «es el mismo»)</p>
        <p class="note">El parecido de nombres solo sirve para proponer pares: decides tú. La propuesta de ID a conservar es el que tiene más referencias. Ninguna fusión suma saldos.</p>
        <?php if (!$puedeGuardar && !$error): ?><p class="falta">Para guardar decisiones, aplica antes la migración 002 en <a href="<?= id_h(favor_url('admin/migraciones.php')) ?>">Migraciones</a>. Mientras tanto la página se puede consultar.</p><?php endif; ?>
        <a class="btn" href="?csv=1">Descargar informe (.csv)</a>
        <a class="btn" href="<?= id_h(favor_url('admin/fusion.php')) ?>">Diario de fusiones</a>
    </section>

    <?php if ($puedeGuardar && $filas):
        $opciones = '';
        foreach ($filas as $f) {
            $quien = $f['duenoNombre'] ?: ($f['dueno'] ?: ($f['grupo'] ?: 'sin dueño'));
            $opciones .= '<option value="' . id_h($f['id']) . '">' . id_h($f['nombre'] . ' · ' . $quien . ($f['enBanca'] ? ' · Banca' : '') . ' · ' . $f['id']) . '</option>';
        } ?>
    <section class="card" id="par-a-mano">
        <h2>Añadir un par a mano</h2>
        <p class="note">Para dos registros del mismo personaje que la lista no detecta porque los nombres no se parecen (por ejemplo «"Piedra"» y «Piedrita»). Solo anota la decisión: después aparece abajo con su botón «Fusionar…».</p>
        <form class="decidir" method="post">
            <input type="hidden" name="csrf" value="<?= id_h($csrf) ?>">
            <input type="hidden" name="manual" value="1">
            <input type="hidden" name="decision" value="mismo">
            <label>Registro A <select name="a" required><option value="">— elige —</option><?= $opciones ?></select></label>
            <label>Registro B <select name="b" required><option value="">— elige —</option><?= $opciones ?></select></label>
            <fieldset><legend>¿Qué ID conservar?</legend>
                <label><input type="radio" name="conservar" value="a" checked> El de A</label>
                <label><input type="radio" name="conservar" value="b"> El de B</label>
            </fieldset>
            <input type="text" name="nota" maxlength="500" placeholder="Nota (opcional)">
            <div><button class="btn" type="submit">Marcar «Es el mismo»</button></div>
        </form>
    </section>
    <?php endif; ?>

    <?php foreach ($pares as $n => $p):
        $a = $p['a']; $b = $p['b']; $dec = $p['decision'];
        $ancla = 'par-' . substr(sha1($a['id'] . $b['id']), 0, 10);
        $clase = $dec ? ($dec['Decision'] === 'mismo' ? 'hecho' : 'distintos') : ''; ?>
    <section class="card <?= $clase ?>" id="<?= id_h($ancla) ?>">
        <h2><?= $n + 1 ?>. <?= id_h($a['nombre']) ?> / <?= id_h($b['nombre']) ?></h2>
        <p class="chips"><?php foreach ($p['motivos'] as $m): ?><span><?= id_h($m) ?></span><?php endforeach; ?><?php if ($p['gemelosHoy']): ?><span>la web ya los trata como gemelos</span><?php endif; ?><?php if ($a['npc'] || $b['npc']): ?><span>NPC</span><?php endif; ?></p>
        <table>
            <tr><th></th><th>A</th><th>B</th></tr>
            <tr><th>ID</th><?php foreach ([$a, $b] as $f): ?><td><code><?= id_h($f['id']) ?></code><?= $f['id'] === $p['propuesta']['id'] ? ' <span class="estrella" title="Propuesta: conservar este ID">★</span>' : '' ?></td><?php endforeach; ?></tr>
            <tr><th>Nombre completo</th><?php foreach ([$a, $b] as $f): ?><td><?= id_h($f['nombreCompleto'] ?: '—') ?></td><?php endforeach; ?></tr>
            <tr><th>Dueño</th><?php foreach ([$a, $b] as $f): ?><td><?= id_h($f['duenoNombre'] ?: ($f['dueno'] ?: 'sin registrar')) ?><?= $f['grupo'] ? ' <span class="note">(en «' . id_h($f['grupo']) . '»)</span>' : '' ?></td><?php endforeach; ?></tr>
            <tr><th>Estado</th><?php foreach ([$a, $b] as $f): ?><td><?= id_h($f['estado'] ?: '—') ?><?= $f['enBanca'] ? ' · en la Banca' : ' · fuera de la Banca' ?></td><?php endforeach; ?></tr>
            <tr><th>Clase</th><?php foreach ([$a, $b] as $f): ?><td><?= id_h($f['clase'] ?: '—') ?></td><?php endforeach; ?></tr>
            <tr><th>Saldo</th><?php foreach ([$a, $b] as $f): ?><td<?= $f['cobre'] === 0 ? ' class="cero"' : '' ?>><?= id_h(id_saldo($f['saldo'])) ?></td><?php endforeach; ?></tr>
            <?php foreach ($etiquetas as $k => $et): if (!$a['refs'][$k] && !$b['refs'][$k]) continue; ?>
            <tr><th><?= id_h($et) ?></th><?php foreach ([$a, $b] as $f): ?><td<?= $f['refs'][$k] ? '' : ' class="cero"' ?>><?= (int)$f['refs'][$k] ?></td><?php endforeach; ?></tr>
            <?php endforeach; ?>
            <tr><th>Total de referencias</th><?php foreach ([$a, $b] as $f): ?><td><b><?= (int)$f['totalRefs'] ?></b></td><?php endforeach; ?></tr>
        </table>
        <p class="propuesta">Propuesta: conservar <code><?= id_h($p['propuesta']['id']) ?></code> (<?= id_h($p['propuesta']['motivo']) ?>).</p>
        <?php if ($p['conflictos']): ?><ul class="conflictos"><?php foreach ($p['conflictos'] as $c): ?><li><?= id_h($c) ?></li><?php endforeach; ?></ul><?php endif; ?>
        <?php if ($dec): ?><p class="<?= $dec['Decision'] === 'mismo' ? 'ok' : 'note' ?>">Decidido: <b><?= $dec['Decision'] === 'mismo' ? 'Es el mismo' : 'Son distintos' ?></b><?= $dec['Conservar'] ? ', conservar <code>' . id_h((string)$dec['Conservar']) . '</code>' : '' ?> · <?= id_h((string)$dec['Autor']) ?>, <?= id_h((string)$dec['Actualizado']) ?><?= $dec['Nota'] !== '' ? ' · «' . id_h((string)$dec['Nota']) . '»' : '' ?></p><?php endif; ?>
        <?php if (($dec['Decision'] ?? '') === 'mismo' && in_array((string)$dec['Conservar'], [$a['id'], $b['id']], true)): $cons = (string)$dec['Conservar']; $otro = $cons === $a['id'] ? $b['id'] : $a['id']; ?>
        <p><a class="btn" href="<?= id_h(favor_url('admin/fusion.php?origen=' . rawurlencode($otro) . '&destino=' . rawurlencode($cons))) ?>#previa">Fusionar… (vista previa)</a></p>
        <?php endif; ?>
        <?php if ($puedeGuardar): ?>
        <form class="decidir" method="post">
            <input type="hidden" name="csrf" value="<?= id_h($csrf) ?>">
            <input type="hidden" name="a" value="<?= id_h($a['id']) ?>">
            <input type="hidden" name="b" value="<?= id_h($b['id']) ?>">
            <fieldset><legend>¿Son el mismo personaje?</legend>
                <label><input type="radio" name="decision" value="mismo"<?= ($dec['Decision'] ?? '') === 'mismo' ? ' checked' : '' ?> required> Es el mismo</label>
                <label><input type="radio" name="decision" value="distintos"<?= ($dec['Decision'] ?? '') === 'distintos' ? ' checked' : '' ?>> Son distintos</label>
                <?php if ($dec): ?><label><input type="radio" name="decision" value=""> Quitar mi decisión</label><?php endif; ?>
            </fieldset>
            <fieldset><legend>Si es el mismo, ¿qué ID conservarías?</legend>
                <?php $cons = (string)($dec['Conservar'] ?? $p['propuesta']['id']); foreach ([$a, $b] as $f): ?>
                <label><input type="radio" name="conservar" value="<?= id_h($f['id']) ?>"<?= $cons === $f['id'] ? ' checked' : '' ?>> <code><?= id_h($f['id']) ?></code></label>
                <?php endforeach; ?>
            </fieldset>
            <input type="text" name="nota" maxlength="500" placeholder="Nota (opcional)" value="<?= id_h((string)($dec['Nota'] ?? '')) ?>">
            <div><button class="btn" type="submit">Guardar decisión</button></div>
        </form>
        <?php endif; ?>
    </section>
    <?php endforeach; ?>
    <?php if (!$pares && !$error): ?><section class="card"><p class="ok">No se encontraron pares sospechosos.</p></section><?php endif; ?>
</main>
</div></body>
</html>
