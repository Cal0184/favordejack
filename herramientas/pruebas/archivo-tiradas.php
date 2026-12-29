<?php
declare(strict_types=1);

/*
 * Pruebas del Archivo de Tiradas (includes/tiradas-estadistica.php).
 * Necesita la base LOCAL de pruebas (herramientas/entorno-local.sh) con la
 * migración 012. Se niega a correr contra otra base: vacía las dos tablas
 * del Archivo antes de empezar. La fuente es un JSON temporal.
 *
 *   php herramientas/pruebas/archivo-tiradas.php
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
chdir(dirname(__DIR__, 2));
require_once 'includes/auth.php';
require_once 'includes/tiradas-estadistica.php';

$fallos = 0;
function ok(bool $c, string $m): void { global $fallos; echo ($c ? '  ✓ ' : '  ✗ ') . $m . "\n"; if (!$c) $fallos++; }
function secuencia(array $v): callable { return static function () use (&$v): int { return (int)array_shift($v); }; }
function chile(string $cuando): int { return (new DateTimeImmutable($cuando, new DateTimeZone('America/Santiago')))->getTimestamp(); }
function uno(mysqli $db, string $sql): mixed { $r = $db->query($sql)->fetch_row(); return $r[0] ?? null; }

$db = favor_db();
if (uno($db, 'SELECT DATABASE()') !== 'bonfyr_pruebas') { fwrite(STDERR, "Solo corre contra la base local bonfyr_pruebas.\n"); exit(2); }
if (!favor_tiradas_lista($db)) { fwrite(STDERR, "Falta la migración 012 en la base de pruebas.\n"); exit(2); }
$db->query('DELETE FROM TiradaEstadistica');
$db->query('DELETE FROM TiradaSincronizacion');

$jug = (int)uno($db, "SELECT ID FROM Usuario WHERE Username='jugadora'");
$dm = (int)uno($db, "SELECT ID FROM Usuario WHERE Username='dm'");
$jugJ = (string)uno($db, "SELECT Jugador FROM Usuario WHERE Username='jugadora'");
$dmJ = (string)uno($db, "SELECT Jugador FROM Usuario WHERE Username='dm'");
$file = sys_get_temp_dir() . '/archivo-tiradas-' . bin2hex(random_bytes(4)) . '.json';

// Dados fijos: 7 grupos de 4 (6 valores + reroll).
$mismos = [6,5,3,1, 2,1,2,3, 6,6,6,6, 4,4,4,1, 5,5,2,2, 3,3,3,3, 6,5,5,1];

echo "Fuente de prueba\n";
// jugadora: día 1 se queda con todo; día 2 los MISMOS dados y cambia el valor 1 (8) por el reroll (16).
favor_diaria_lanzar($jug, 'Jugadora', chile('2026-12-20 10:00'), secuencia($mismos), $file);
favor_diaria_elegir($jug, null, chile('2026-12-20 10:01'), $file);
favor_diaria_lanzar($jug, 'Jugadora', chile('2026-12-21 10:00'), secuencia($mismos), $file);
favor_diaria_elegir($jug, 1, chile('2026-12-21 10:01'), $file);
// misma tirada idéntica OTRA vez (día 3), quedándose: idéntica a la del día 1.
favor_diaria_lanzar($jug, 'Jugadora', chile('2026-12-22 10:00'), secuencia($mismos), $file);
favor_diaria_elegir($jug, null, chile('2026-12-22 10:01'), $file);
// dm: una terminada y otra que queda esperando el reroll.
favor_diaria_lanzar($dm, 'DM', chile('2026-12-20 12:00'), secuencia(array_reverse($mismos)), $file);
favor_diaria_elegir($dm, 3, chile('2026-12-20 12:05'), $file);
$pendienteDm = favor_diaria_lanzar($dm, 'DM', chile('2026-12-23 09:00'), secuencia($mismos), $file);

// Registros raros añadidos a mano a la fuente: cuenta borrada, dados rotos y sin id.
$raw = json_decode((string)file_get_contents($file), true);
$copia = $raw['historial'][0];   // la más reciente terminada: la del DM
$borrada = $copia; $borrada['id'] = 'cuenta-borrada'; $borrada['usuario'] = 99999; $borrada['nombre'] = 'Alguien que ya no está';
$rota = $copia; $rota['id'] = 'dados-rotos'; $rota['stats'][2]['dados'] = [7, 1]; unset($rota['lanzada']);
$sinId = $copia; unset($sinId['id']);
array_push($raw['historial'], $borrada, $rota, $sinId);
file_put_contents($file, json_encode($raw));
$fuente = favor_tiradas_fuente_diaria($file);
ok(count($fuente) === 8, 'La fuente tiene 8 registros (4 completas válidas + 1 pendiente + 3 raros): ' . count($fuente));
$antes = hash_file('sha256', $file);

echo "Simulación\n";
$sim = favor_tiradas_sincronizar($db, 'simulacion', 'pruebas', $file, 4);
ok((int)uno($db, 'SELECT COUNT(*) FROM TiradaEstadistica') === 0, 'La simulación no guarda nada');
ok((int)$sim['Encontrados'] === 8 && (int)$sim['Importados'] === 7, 'Simulación: 8 encontradas, 7 se importarían (' . $sim['Encontrados'] . '/' . $sim['Importados'] . ')');

echo "Recuperación histórica (lotes de 3)\n";
$run = favor_tiradas_sincronizar($db, 'recuperacion', 'pruebas', $file, 3);
$filas = (int)uno($db, 'SELECT COUNT(*) FROM TiradaEstadistica');
ok($filas === 7, '7 filas importadas (la que no tiene id no se puede importar sin riesgo): ' . $filas);
ok((int)$run['Importados'] === 7 && (int)$run['Ambiguos'] === 1 && (int)$run['Incompletos'] === 2 && (int)$run['Errores'] === 0,
    'Informe: 7 nuevas, 1 sin dueño, 2 incompletas, 0 errores (' . "{$run['Importados']}/{$run['Ambiguos']}/{$run['Incompletos']}/{$run['Errores']})");
ok(hash_file('sha256', $file) === $antes, 'La fuente original no se modificó');

echo "Cada jugador recibe sus tiradas\n";
ok((int)uno($db, "SELECT COUNT(*) FROM TiradaEstadistica WHERE JugadorID='" . $db->real_escape_string($jugJ) . "'") === 3, 'Jugadora: sus 3 tiradas');
ok((int)uno($db, "SELECT COUNT(*) FROM TiradaEstadistica WHERE JugadorID='" . $db->real_escape_string($dmJ) . "'") === 3, 'DM: 3 (una completa, la de dados rotos copiada de ella y una esperando el reroll)');
ok((int)uno($db, "SELECT COUNT(*) FROM TiradaEstadistica WHERE Vinculo='revisar' AND OrigenID='cuenta-borrada' AND JugadorID IS NULL") === 1, 'La de la cuenta borrada queda para revisión, sin dueño');
ok(uno($db, "SELECT Estado FROM TiradaEstadistica WHERE OrigenID='dados-rotos'") === 'incompleta', 'Los dados rotos quedan como «incompleta» sin romper nada');

echo "Tiradas idénticas legítimas\n";
$identicas = (int)uno($db, "SELECT COUNT(*) FROM TiradaEstadistica WHERE UsuarioID=$jug AND Estado='completa' AND V1=14 AND V2=8 AND V3=18 AND V4=12 AND V5=12 AND V6=9");
ok($identicas === 2, 'Las dos tiradas con los mismos números (días 1 y 3) son dos filas: ' . $identicas);

echo "Cálculos\n";
$r = $db->query("SELECT * FROM TiradaEstadistica WHERE UsuarioID=$jug AND DiaChile='2026-12-21'")->fetch_assoc();
ok([(int)$r['V1'], (int)$r['V2'], (int)$r['V3'], (int)$r['V4'], (int)$r['V5'], (int)$r['V6']] === [14, 16, 18, 12, 12, 9], 'Día 2: el 8 cambiado por el reroll 16 → 14 16 18 12 12 9');
ok((int)$r['Total'] === 81 && (float)$r['Promedio'] === 13.5 && (int)$r['Maximo'] === 18 && (int)$r['Minimo'] === 9, 'Total 81, promedio 13.5, mayor 18, menor 9');
ok((int)$r['SumaMods'] === (2 + 3 + 4 + 1 + 1 - 1), 'Suma de modificadores +10');
ok((int)$r['Cambiado'] === 1, 'Guarda qué valor se cambió');
$d = json_decode((string)$r['Dados'], true);
ok($d[1]['dados'] === [2, 1, 2, 3] && $d[1]['descartado'] === 1 && $d[1]['suma'] === 7 && $d[1]['subido'] === true, 'Conserva los 4 dados, el descartado, la suma 7 y que subió a 8');
ok(json_decode((string)$r['Original'], true)['id'] === $r['OrigenID'], 'Conserva el registro original completo');
ok(favor_tiradas_mod(9) === -1 && favor_tiradas_mod(8) === -1 && favor_tiradas_mod(10) === 0 && favor_tiradas_mod(18) === 4 && favor_tiradas_mod(3) === -4, 'Modificadores 5e (9→−1, 8→−1, 10→0, 18→+4, 3→−4)');

echo "Segunda importación\n";
$run2 = favor_tiradas_sincronizar($db, 'recuperacion', 'pruebas', $file, 100);
ok((int)uno($db, 'SELECT COUNT(*) FROM TiradaEstadistica') === 7, 'Sigue habiendo 7 filas');
ok((int)$run2['Importados'] === 0 && (int)$run2['Existentes'] === 7, 'Informe: 0 nuevas, 7 ya existían');
ok(favor_tiradas_sin_sincronizar($db, $file) === 0, 'Nada por sincronizar');

echo "La pendiente se completa\n";
favor_diaria_elegir($dm, 0, chile('2026-12-23 09:10'), $file);
ok(favor_tiradas_sin_sincronizar($db, $file) === 1, 'Se detecta 1 por sincronizar (el reroll ya se decidió)');
$run3 = favor_tiradas_sincronizar($db, 'sincronizacion', 'pruebas', $file);
$p = $db->query("SELECT * FROM TiradaEstadistica WHERE OrigenID='" . $db->real_escape_string($pendienteDm['id']) . "'")->fetch_assoc();
ok((int)$run3['Actualizados'] === 1 && $p['Estado'] === 'completa' && (int)$p['Cambiado'] === 0 && (int)$p['V1'] === 16, 'Pasa a completa con el reroll aplicado, sin crear otra fila');
ok((int)uno($db, 'SELECT COUNT(*) FROM TiradaEstadistica') === 7, 'Sigue habiendo 7 filas');

echo "Corregir vinculación a mano\n";
$idBorrada = (int)uno($db, "SELECT ID FROM TiradaEstadistica WHERE OrigenID='cuenta-borrada'");
favor_tiradas_vincular($db, $idBorrada, $dm, '', 'pruebas');
ok(uno($db, "SELECT CONCAT(Vinculo,'|',JugadorID) FROM TiradaEstadistica WHERE ID=$idBorrada") === 'manual|' . $dmJ, 'Queda vinculada al DM y marcada «manual»');
favor_tiradas_sincronizar($db, 'recuperacion', 'pruebas', $file);
ok(uno($db, "SELECT CONCAT(Vinculo,'|',JugadorID) FROM TiradaEstadistica WHERE ID=$idBorrada") === 'manual|' . $dmJ, 'Otra importación no pisa la corrección');
$err = '';
try { favor_tiradas_vincular($db, $idBorrada, 99999, '', 'pruebas'); } catch (RuntimeException $e) { $err = $e->getMessage(); }
ok($err !== '', 'No deja vincular a una cuenta inexistente');

echo "Importación interrumpida\n";
$db->query('DELETE FROM TiradaEstadistica');
$id = favor_tiradas_iniciar($db, 'recuperacion', 'pruebas', count(favor_tiradas_fuente_diaria($file)));
favor_tiradas_lote($db, $id, 4, $file);          // primer lote y… se corta
$db->query("UPDATE TiradaSincronizacion SET Actualizado = NOW() - INTERVAL 1 HOUR WHERE ID=$id");
favor_tiradas_marcar_interrumpidas($db);
ok(uno($db, "SELECT Estado FROM TiradaSincronizacion WHERE ID=$id") === 'interrumpida', 'Se marca como interrumpida');
do { $rr = favor_tiradas_lote($db, $id, 4, $file); } while ($rr['Estado'] !== 'terminada');   // reanudar
ok((int)uno($db, 'SELECT COUNT(*) FROM TiradaEstadistica') === 7 && (int)$rr['Importados'] === 7, 'Al reanudar termina con 7 filas, sin duplicados');
// Repetir un lote ya hecho (p. ej. el navegador reenvía la petición) tampoco duplica.
$db->query("UPDATE TiradaSincronizacion SET Avance=0, Estado='en-curso' WHERE ID=$id");
favor_tiradas_lote($db, $id, 100, $file);
ok((int)uno($db, 'SELECT COUNT(*) FROM TiradaEstadistica') === 7, 'Reprocesar desde el principio no duplica');

echo "Registro automático\n";
$db->query('DELETE FROM TiradaEstadistica');
$t = favor_diaria_lanzar($jug, 'Jugadora', chile('2026-12-24 10:00'), secuencia($mismos), $file);
// favor_tiradas_registrar_diaria usa la base configurada; aquí se llama igual que lo hace rolldice/diaria.php.
ok(favor_tiradas_registrar_diaria($t, 'pendiente'), 'Al lanzar queda registrada');
$t = favor_diaria_elegir($jug, null, chile('2026-12-24 10:02'), $file);
ok(favor_tiradas_registrar_diaria($t, 'completa'), 'Al decidir se completa');
ok(uno($db, "SELECT CONCAT(COUNT(*),'|',MAX(Estado)) FROM TiradaEstadistica WHERE OrigenID='" . $db->real_escape_string($t['id']) . "'") === '1|completa', 'Una sola fila, completa');
ok(favor_tiradas_registrar_diaria(['basura' => true], 'completa') === false, 'Un registro sin id no rompe nada (devuelve false)');

@unlink($file); @unlink($file . '.lock');
$db->query('DELETE FROM TiradaEstadistica');
$db->query('DELETE FROM TiradaSincronizacion');
echo $fallos ? "\n$fallos fallos.\n" : "\nTodo bien.\n";
exit($fallos ? 1 : 0);
