<?php
declare(strict_types=1);

/*
 * Pruebas de la fase 4 (fusión de personajes). SOLO para la base de PRUEBAS
 * (herramientas/entorno-local.sh). Nunca en el servidor.
 *
 *   php herramientas/pruebas/fusion.php                     # par de prueba (Aria)
 *   php herramientas/pruebas/fusion.php <origen> <destino>  # otro par (p. ej. con el volcado)
 *
 * Ensaya, sobre una copia de los JSON creada para la prueba:
 *   1. Impedimentos: sin decisión «mismo» no se fusiona.
 *   2. Fallo simulado entre la base y los archivos → «pendiente»; Reanudar la termina.
 *   3. La fila fusionada desaparece de las listas y su ID lleva al destino.
 *   4. Deshacer sin cambios posteriores deja todo exactamente como estaba.
 *   5. Deshacer CON cambios posteriores no los pisa y los informa.
 *   6. Un fallo dentro de la transacción no cambia nada («fallida»).
 *   7. (Esquema 6) Una fusión anterior al historial de versiones no se deshace.
 * Al terminar deshace sus fusiones y devuelve los JSON a como estaban.
 */

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
chdir(dirname(__DIR__, 2));
$cfg = require 'config.local.php';
if (($cfg['db']['database'] ?? '') !== 'bonfyr_pruebas') { fwrite(STDERR, "config.local.php no es del entorno de pruebas.\n"); exit(1); }

require_once 'includes/auth.php';
require_once 'includes/identidad.php';
require_once 'includes/fusion.php';
require_once 'includes/estado.php';

$origen = $argv[1] ?? 'arch-0000000000000000000000000001';
$destino = $argv[2] ?? 'char-j913-aria';
$fallos = 0;
function ok(string $m): void { echo "  ✓ $m\n"; }
function mal(string $m): void { global $fallos; echo "  ✗ $m\n"; $fallos++; }
function cmp(bool $c, string $m): void { $c ? ok($m) : mal($m); }

$db = favor_db();
if (!favor_fusion_disponible($db)) { fwrite(STDERR, "Falta la migración 004.\n"); exit(1); }
// Con la versión 6 (historial de versiones) la prueba se hace tal cual, con las
// comprobaciones propias de las versiones (pasos 1, 3 y 7).
$conVersiones = favor_versiones_disponibles($db);
if (!favor_fusion_personaje($db, $origen) || !favor_fusion_personaje($db, $destino)) { fwrite(STDERR, "No existe $origen o $destino.\n"); exit(1); }

/* --- JSON de prueba: se guardan los que hubiera y se devuelven al final --- */
$guardados = [];
foreach (FAVOR_FUSION_JSON as $clave => $rel) {
    $f = favor_fusion_json_ruta($clave);
    $guardados[$clave] = is_file($f) ? file_get_contents($f) : null;
    if (!is_dir(dirname($f))) mkdir(dirname($f), 0775, true);
}
$ahora = date('c');
file_put_contents(favor_fusion_json_ruta('compras'), json_encode([
    ['id' => 'c1', 'characterId' => $origen, 'item' => 'Poción', 'at' => $ahora],
    ['id' => 'c2', 'characterId' => $destino, 'item' => 'Cuerda', 'at' => $ahora],
    ['id' => 'c3', 'characterId' => $origen, 'item' => 'Antorcha', 'at' => $ahora],
], JSON_PRETTY_PRINT));
file_put_contents(favor_fusion_json_ruta('pedidos'), json_encode([['id' => 'o1', 'characterId' => $origen, 'state' => 'entregado']], JSON_PRETTY_PRINT));
file_put_contents(favor_fusion_json_ruta('descuentos'), json_encode([
    'used' => ['varita' => [$origen => '2026-11-01'], 'pocion' => [$origen => '2026-11-02', $destino => '2026-11-03']],
    'log' => [['at' => $ahora, 'action' => 'use', 'shop' => 'varita', 'characterId' => $origen]],
], JSON_PRETTY_PRINT));
file_put_contents(favor_fusion_json_ruta('cronicas'), json_encode([
    'events' => [
        ['id' => 'e1', 'title' => 'Uno', 'characters' => [['id' => $origen]]],
        ['id' => 'e2', 'title' => 'Dos', 'characters' => [['id' => $origen], ['id' => $destino]]],
        ['id' => 'e3', 'title' => 'Tres', 'characters' => [['id' => $origen]]],
    ],
], JSON_PRETTY_PRINT) . "\n");

/** Foto de todo lo que una fusión puede tocar (sin las correcciones de saldo que deja a propósito). */
function foto(mysqli $db, string $o, string $d): array
{
    $f = [];
    foreach ([$o, $d] as $id) {
        $p = favor_fusion_personaje($db, $id);
        $f["Personaje $id"] = $p;
        $f["Perfil $id"] = favor_fusion_huella(favor_fusion_perfil($db, $id));
        $f["Ficha $id"] = favor_fusion_huella(favor_fusion_ficha($db, $id));
    }
    $sql = [
        'Movimiento' => "SELECT ID, Personaje FROM Movimiento WHERE Personaje IN (?,?) AND NOT (Tipo='correction' AND Motivo LIKE 'Fusión #%') ORDER BY ID",
        'InventarioItem' => 'SELECT ID, PersonajeID FROM InventarioItem WHERE PersonajeID IN (?,?) ORDER BY ID',
        'MisionPersonaje' => 'SELECT MisionID, PersonajeID FROM MisionPersonaje WHERE PersonajeID IN (?,?) ORDER BY MisionID, PersonajeID',
        'MisionPago' => 'SELECT ID, PersonajeID FROM MisionPago WHERE PersonajeID IN (?,?) ORDER BY ID',
        'PersonajeRelacion' => 'SELECT ID, PersonajeA, PersonajeB FROM PersonajeRelacion WHERE PersonajeA IN (?,?) OR PersonajeB IN (?,?) ORDER BY ID',
        'GremioOferta' => 'SELECT ID, PersonajeID FROM GremioOferta WHERE PersonajeID IN (?,?) ORDER BY ID',
        'GremioRegistro' => 'SELECT ID, PersonajeID FROM GremioRegistro WHERE PersonajeID IN (?,?) ORDER BY ID',
        'PersonajeAlias' => 'SELECT AliasID, PersonajeID FROM PersonajeAlias WHERE AliasID IN (?,?) OR PersonajeID IN (?,?)',
    ];
    foreach ($sql as $t => $q) {
        $params = substr_count($q, '?') === 4 ? [$o, $d, $o, $d] : [$o, $d];
        $f[$t] = favor_fusion_todas($db, $q, $params);
    }
    // Contenido (no bytes): el formato del archivo de prueba puede diferir del que escriben los módulos.
    foreach (FAVOR_FUSION_JSON as $clave => $_) $f["json $clave"] = sha1(serialize(json_decode((string)file_get_contents(favor_fusion_json_ruta($clave)), true)));
    return $f;
}
function diferencias(array $a, array $b): array
{
    $d = [];
    foreach ($a as $k => $v) if (($b[$k] ?? null) != $v) $d[] = $k;
    return $d;
}
function ultima(mysqli $db): int { return (int)(favor_fusion_una($db, 'SELECT COALESCE(MAX(ID),0) AS n FROM PersonajeFusion')['n']); }

$propAntes = favor_fusion_decision($db, $origen, $destino);
$creadas = [];
try {
    // Un poco de todo en el origen, para que haya algo que mover y algún choque.
    $movPrueba = favor_bank_movement($db, $origen, favor_fusion_saldo(favor_fusion_personaje($db, $origen)), ['ppt' => 0, 'po' => 7, 'pl' => 0, 'pc' => 0], 'correction', 'Prueba de fusión: saldo de ejemplo', 'pruebas');
    favor_fusion_q($db, "INSERT INTO InventarioItem (PersonajeID, Nombre) VALUES (?, 'Objeto de prueba de fusión')", [$origen])->close();
    $itemPrueba = (int)$db->insert_id;
    $foto0 = foto($db, $origen, $destino);
    $saldoO = favor_fusion_saldo(favor_fusion_personaje($db, $origen));
    $saldoD = favor_fusion_saldo(favor_fusion_personaje($db, $destino));

    echo "1. Impedimentos\n";
    favor_identidad_guardar($db, $origen, $destino, '', '', '', 'pruebas');
    cmp((bool)favor_fusion_impedimentos($db, $origen, $destino), 'sin decisión «mismo» no se puede fusionar');
    favor_identidad_guardar($db, $origen, $destino, 'mismo', $origen, '', 'pruebas');
    cmp((bool)favor_fusion_impedimentos($db, $origen, $destino), 'si se eligió conservar el otro ID, tampoco');
    favor_identidad_guardar($db, $origen, $destino, 'mismo', $destino, 'prueba de fusión', 'pruebas');
    cmp(favor_fusion_impedimentos($db, $origen, $destino) === [], 'con «mismo» y destino elegido, sí');
    if ($conVersiones) {
        $mision = favor_fusion_una($db, 'SELECT m.ID FROM Mision m WHERE NOT EXISTS (SELECT 1 FROM MisionPersonaje x WHERE x.MisionID=m.ID AND x.PersonajeID=?) LIMIT 1', [$origen]);
        $vo = (string)(favor_fusion_personaje($db, $origen)['VersionActual'] ?? '');
        if ($mision && $vo !== '') {
            favor_fusion_q($db, 'INSERT INTO MisionPersonaje (MisionID, PersonajeID, VersionID) VALUES (?,?,?)', [$mision['ID'], $origen, $vo])->close();
            cmp((bool)array_filter(favor_fusion_impedimentos($db, $origen, $destino), static fn($m) => str_contains($m, 'versiones históricas')), 'con una misión ligada a una versión del origen, no');
            favor_fusion_q($db, 'DELETE FROM MisionPersonaje WHERE MisionID=? AND PersonajeID=?', [$mision['ID'], $origen])->close();
        } else {
            mal('no hay misión o versión para probar el bloqueo por versión');
        }
    }

    echo "2. Fallo simulado entre la base y los archivos\n";
    define('FAVOR_FUSION_PRUEBA_FALLO', ultima($db) + 1);
    $id1 = 0;
    try {
        favor_fusion_ejecutar($db, $origen, $destino, ['saldo' => 'origen', 'banca' => 'destino'], 'pruebas');
        mal('debía fallar');
    } catch (RuntimeException $e) {
        ok('avisa: ' . mb_substr($e->getMessage(), 0, 70) . '…');
    }
    $id1 = ultima($db);
    $creadas[] = $id1;
    $f1 = favor_fusion_leer($db, $id1);
    cmp($f1['Estado'] === 'pendiente', "queda «pendiente» (#$id1, paso {$f1['Paso']})");
    cmp(favor_fusion_personaje($db, $origen)['FusionadoEn'] !== null && (int)favor_fusion_una($db, 'SELECT COUNT(*) AS n FROM PersonajeAlias WHERE AliasID=? AND PersonajeID=?', [$origen, $destino])['n'] === 1, 'la base ya está fusionada (marca y alias)');
    cmp(foto($db, $origen, $destino)['json compras'] === $foto0['json compras'], 'los JSON aún no se tocaron');
    cmp(is_file(favor_backup_dir() . "/fusiones/$id1/compras.json"), 'hay copia de los JSON en respaldos/fusiones/');
    cmp((bool)favor_fusion_impedimentos($db, $origen, $destino), 'con una fusión pendiente no se puede empezar otra');
    favor_fusion_reanudar($db, $id1);
    $f1 = favor_fusion_leer($db, $id1);
    cmp($f1['Estado'] === 'completa', 'Reanudar la deja «completa»');

    echo "3. Resultado de la fusión\n";
    $compras = json_decode(file_get_contents(favor_fusion_json_ruta('compras')), true);
    cmp(count(array_filter($compras, static fn($c) => $c['characterId'] === $destino)) === 3, 'compras: las del origen pasan al destino');
    $desc = json_decode(file_get_contents(favor_fusion_json_ruta('descuentos')), true);
    cmp(isset($desc['used']['varita'][$destino]) && !isset($desc['used']['varita'][$origen]), 'descuento usado pasa al destino');
    cmp(isset($desc['used']['pocion'][$origen], $desc['used']['pocion'][$destino]), 'descuento usado por los dos: el del origen se queda');
    $cr = json_decode(file_get_contents(favor_fusion_json_ruta('cronicas')), true);
    cmp($cr['events'][0]['characters'][0]['id'] === $destino && count($cr['events'][1]['characters']) === 2, 'crónicas: el destino sustituye al origen (sin duplicar)');
    cmp((int)favor_fusion_una($db, 'SELECT COUNT(*) AS n FROM Movimiento WHERE Personaje=?', [$origen])['n'] === 0, 'el origen no conserva movimientos');
    cmp((int)favor_fusion_una($db, 'SELECT COUNT(*) AS n FROM InventarioItem WHERE ID=? AND PersonajeID=?', [$itemPrueba, $destino])['n'] === 1, 'el objeto pasó al destino');
    cmp(favor_fusion_saldo(favor_fusion_personaje($db, $destino)) == $saldoO, 'el saldo es el elegido (el del origen), sin sumar');
    cmp((bool)favor_fusion_una($db, "SELECT 1 AS x FROM Movimiento WHERE Personaje=? AND Tipo='correction' AND Motivo LIKE ?", [$destino, "Fusión #$id1:%"]) || $saldoO == $saldoD, 'queda un movimiento de corrección');
    cmp(favor_fusion_personaje($db, $origen) !== null, 'la fila del origen NO se borró');
    cmp(favor_personaje_resolver($db, $origen) === $destino, 'el ID del origen lleva al destino (alias)');
    cmp(!isset(favor_estado_todos($db)[$origen]), 'el origen ya no sale en las listas');
    cmp(!array_filter(favor_identidad_pares($db), static fn($p) => in_array($origen, [$p['a']['id'], $p['b']['id']], true)), 'el par ya no sale en Identidad');
    if ($conVersiones) {
        cmp(!empty($f1['Cambios']['versiones']), 'el diario anota que se hizo con versiones');
        $vd = favor_fusion_personaje($db, $destino)['VersionActual'] ?? null;
        cmp($vd !== null && (bool)favor_fusion_una($db, 'SELECT 1 AS x FROM PersonajeVersion WHERE ID=? AND PersonajeID=?', [$vd, $destino]), 'el destino sigue con una versión actual válida');
        $vo = favor_fusion_personaje($db, $origen)['VersionActual'] ?? null;
        cmp($vo === null || (bool)favor_fusion_una($db, 'SELECT 1 AS x FROM PersonajeVersion WHERE ID=? AND PersonajeID=?', [$vo, $origen]), 'las versiones del origen se quedan con su ID');
    }

    echo "4. Deshacer sin cambios posteriores\n";
    $conf = favor_fusion_deshacer($db, $id1, 'pruebas');
    cmp($conf === [], 'sin avisos');
    $dif = diferencias($foto0, foto($db, $origen, $destino));
    cmp($dif === [], 'todo vuelve exactamente a como estaba' . ($dif ? ' (difiere: ' . implode(', ', $dif) . ')' : ''));
    cmp(favor_fusion_leer($db, $id1)['Estado'] === 'deshecha', 'el diario la marca «deshecha»');

    echo "5. Deshacer con cambios posteriores\n";
    $id2 = favor_fusion_ejecutar($db, $origen, $destino, ['saldo' => 'origen'], 'pruebas');
    $creadas[] = $id2;
    cmp(favor_fusion_leer($db, $id2)['Estado'] === 'completa', "fusión #$id2 completa de una vez");
    $saldoTrasFusion = favor_fusion_saldo(favor_fusion_personaje($db, $destino));
    $nuevoSaldo = $saldoTrasFusion; $nuevoSaldo['pc'] += 3;
    favor_bank_movement($db, $destino, $saldoTrasFusion, $nuevoSaldo, 'add', 'Prueba: gasto posterior a la fusión', 'pruebas');
    favor_fusion_q($db, 'UPDATE InventarioItem SET PersonajeID=? WHERE ID=?', [$destino, $itemPrueba])->close(); // sigue igual
    favor_fusion_json_cambiar('compras', static function (array $l) use ($destino): array {
        foreach ($l as $i => $c) if ($c['id'] === 'c1') $l[$i]['item'] = 'Poción (editada después)';
        return $l;
    });
    $conf = favor_fusion_deshacer($db, $id2, 'pruebas');
    cmp(count($conf) >= 2, 'informa ' . count($conf) . ' aviso(s): ' . implode(' | ', array_map(static fn($c) => mb_substr($c, 0, 50), $conf)));
    cmp(favor_fusion_saldo(favor_fusion_personaje($db, $destino)) == $nuevoSaldo, 'el saldo cambiado después NO se pisó');
    $compras = json_decode(file_get_contents(favor_fusion_json_ruta('compras')), true);
    $c1 = array_values(array_filter($compras, static fn($c) => $c['id'] === 'c1'))[0];
    $c3 = array_values(array_filter($compras, static fn($c) => $c['id'] === 'c3'))[0];
    cmp($c1['characterId'] === $destino && $c3['characterId'] === $origen, 'la compra editada después se queda; la otra vuelve');
    cmp((int)favor_fusion_una($db, 'SELECT COUNT(*) AS n FROM InventarioItem WHERE ID=? AND PersonajeID=?', [$itemPrueba, $origen])['n'] === 1, 'lo que no cambió sí vuelve al origen');
    cmp(favor_fusion_personaje($db, $origen)['FusionadoEn'] === null && !favor_fusion_una($db, 'SELECT 1 AS x FROM PersonajeAlias WHERE AliasID=?', [$origen]), 'el origen ya no está marcado ni tiene alias');
    cmp(isset(favor_estado_todos($db)[$origen]), 'el origen vuelve a salir en las listas');
    // Deja el saldo del destino como estaba para el resto de pruebas.
    favor_bank_movement($db, $destino, $nuevoSaldo, $saldoD, 'correction', 'Prueba de fusión: vuelve el saldo', 'pruebas');
    favor_fusion_json_cambiar('compras', static function (array $l) use ($origen): array {
        foreach ($l as $i => $c) if ($c['id'] === 'c1') { $l[$i]['item'] = 'Poción'; $l[$i]['characterId'] = $origen; }
        return $l;
    });

    echo "6. Fallo dentro de la base de datos\n";
    favor_fusion_q($db, "INSERT INTO PersonajeAlias (AliasID, PersonajeID, Origen) VALUES (?, ?, 'prueba')", [$origen, $origen])->close(); // choque a propósito
    $antes = foto($db, $origen, $destino);
    try {
        favor_fusion_ejecutar($db, $origen, $destino, [], 'pruebas');
        mal('debía fallar');
    } catch (RuntimeException $e) {
        ok('avisa: ' . mb_substr($e->getMessage(), 0, 70) . '…');
    }
    $creadas[] = ultima($db);
    cmp(favor_fusion_leer($db, ultima($db))['Estado'] === 'fallida', 'queda «fallida»');
    favor_fusion_q($db, "DELETE FROM PersonajeAlias WHERE AliasID=? AND Origen='prueba'", [$origen])->close();
    $dif = diferencias($antes, foto($db, $origen, $destino));
    cmp($dif === ['PersonajeAlias'] || $dif === [], 'no cambió nada más' . ($dif ? ' (' . implode(', ', $dif) . ')' : ''));

    if ($conVersiones) {
        echo "7. Fusión anterior al historial de versiones\n";
        $id3 = favor_fusion_ejecutar($db, $origen, $destino, [], 'pruebas');
        $creadas[] = $id3;
        $f3 = favor_fusion_leer($db, $id3);
        $sin = $f3['Cambios']; unset($sin['versiones']);
        favor_fusion_guardar($db, $id3, ['Cambios' => $sin]);
        try { favor_fusion_deshacer($db, $id3, 'pruebas'); mal('debía negarse'); }
        catch (RuntimeException $e) { cmp(str_contains($e->getMessage(), 'antes del historial'), 'no se deshace: ' . mb_substr($e->getMessage(), 0, 60) . '…'); }
        favor_fusion_guardar($db, $id3, ['Cambios' => $f3['Cambios']]);
        cmp(favor_fusion_deshacer($db, $id3, 'pruebas') === [], 'con la marca de versiones sí se deshace, sin avisos');
    }
} finally {
    // Limpieza: deshacer lo que quedara, devolver JSON y decisión, quitar datos de prueba.
    foreach ($creadas as $cid) {
        $f = favor_fusion_leer($db, $cid);
        if ($f && in_array($f['Estado'], ['pendiente', 'completa'], true)) { try { favor_fusion_deshacer($db, $cid, 'pruebas'); } catch (Throwable) {} }
    }
    foreach ($guardados as $clave => $contenido) {
        $f = favor_fusion_json_ruta($clave);
        if ($contenido === null) @unlink($f); else file_put_contents($f, $contenido);
        @unlink($f . '.lock');
    }
    if (isset($itemPrueba)) favor_fusion_q($db, 'DELETE FROM InventarioItem WHERE ID=?', [$itemPrueba])->close();
    if ($propAntes) favor_identidad_guardar($db, $origen, $destino, (string)$propAntes['Decision'], (string)$propAntes['Conservar'], (string)$propAntes['Nota'], (string)$propAntes['Autor']);
    else favor_identidad_guardar($db, $origen, $destino, '', '', '', 'pruebas');
}
echo $fallos ? "\n$fallos prueba(s) fallaron.\n" : "\nTodas las pruebas de fusión pasaron.\n";
exit($fallos ? 1 : 0);
