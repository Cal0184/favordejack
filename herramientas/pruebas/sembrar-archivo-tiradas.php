<?php
declare(strict_types=1);

/*
 * SOLO PARA EL ENTORNO DE PRUEBAS LOCAL (base «bonfyr_pruebas»).
 *
 * Rellena TiradaEstadistica con generaciones de prueba (Fuente = 'prueba-local')
 * para ver y probar el Archivo de Tiradas con gráficos llenos. Los dados son
 * azar de verdad (random_int, las mismas funciones de la tirada diaria), pero
 * las tiradas NO las hizo nadie: nunca ejecutar en el servidor.
 *
 *   php herramientas/pruebas/sembrar-archivo-tiradas.php [generaciones-por-jugador=60] [--borrar]
 *
 * --borrar quita solo las filas con Fuente = 'prueba-local'.
 */

require_once dirname(__DIR__, 2) . '/includes/config.php';
require_once dirname(__DIR__, 2) . '/includes/auth.php';
require_once dirname(__DIR__, 2) . '/includes/tirada-diaria.php';
require_once dirname(__DIR__, 2) . '/includes/tiradas-mate.php';

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
$db = favor_db();
$base = (string)($db->query('SELECT DATABASE()')->fetch_row()[0] ?? '');
if ($base !== 'bonfyr_pruebas') {
    fwrite(STDERR, "Me niego: la base es «{$base}», no «bonfyr_pruebas». Esto solo va en el entorno local.\n");
    exit(1);
}

$args = array_slice($argv, 1);
if (in_array('--borrar', $args, true)) {
    $db->query("DELETE FROM TiradaEstadistica WHERE Fuente = 'prueba-local'");
    echo "Borradas {$db->affected_rows} generaciones de prueba.\n";
    exit(0);
}
$n = max(1, (int)($args[0] ?? 60));

// Jugadores de prueba con cuenta; NPC/Muertos/Fuera no tiran.
$cuentas = $db->query("SELECT u.ID, u.Jugador, j.Nombre FROM Usuario u JOIN Jugador j ON j.ID = u.Jugador")->fetch_all(MYSQLI_ASSOC);
// Unos cuantos jugadores anónimos más para que la comparativa del gremio tenga con qué comparar.
for ($k = 1; $k <= 4; $k++) {
    $id = 'JP' . $k;
    $nombre = 'Aventurero de prueba ' . $k;
    $st = $db->prepare('INSERT IGNORE INTO Jugador (ID, Nombre, Activo) VALUES (?, ?, 1)');
    $st->bind_param('ss', $id, $nombre);
    $st->execute();
    $cuentas[] = ['ID' => null, 'Jugador' => $id, 'Nombre' => $nombre];
}
$pjs = [];
foreach ($db->query('SELECT ID, Jugador FROM Personaje')->fetch_all(MYSQLI_ASSOC) as $p) $pjs[$p['Jugador']][] = $p['ID'];

$ins = $db->prepare('INSERT INTO TiradaEstadistica (Fuente, OrigenID, UsuarioID, JugadorID, PersonajeID, Metodo, Estado, Vinculo, LanzadaEn, ElegidaEn, DiaChile, NombreVisible, Dados, Reroll, Cambiado, V1, V2, V3, V4, V5, V6, Total, Promedio, Maximo, Minimo, SumaMods, Original, Nota) '
    . "VALUES ('prueba-local', ?, ?, ?, ?, ?, ?, 'auto', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'Dato de prueba local')");
$total = 0;
foreach ($cuentas as $c) {
    $ts = time() - 86400 * (int)ceil($n * 1.6) - random_int(0, 86400 * 10);
    for ($i = 0; $i < $n; $i++) {
        $ts += 86400 * random_int(1, 2) + random_int(-3000, 3000);
        if ($ts > time() - 600) break;
        $metodo = random_int(1, 10) === 1 ? '4d6-menor' : '4d6-menor-min8-reroll';
        $stats = [];
        for ($s = 0; $s < 6; $s++) {
            $x = favor_diaria_tirar();
            if ($metodo === '4d6-menor') { $x['valor'] = $x['suma']; $x['subido'] = false; }
            $stats[] = $x;
        }
        $reroll = $metodo === '4d6-menor' ? null : favor_diaria_tirar();
        $finales = array_map(static fn($x) => (int)$x['valor'], $stats);
        $cambiado = null;
        $estado = 'completa';
        if ($reroll) {
            $menor = array_keys($finales, min($finales))[0];
            // Casi siempre cambia el menor si mejora; a veces se queda o elige otro.
            if ($reroll['valor'] > $finales[$menor] && random_int(1, 8) > 1) $cambiado = $menor;
            if ($i === $n - 1 && random_int(0, 1)) $estado = 'pendiente';
            if ($cambiado !== null && $estado === 'completa') $finales[$cambiado] = (int)$reroll['valor'];
        }
        $mods = array_sum(array_map('favor_mate_mod', $finales));
        $origen = bin2hex(random_bytes(8));
        $uid = $c['ID'] === null ? null : (int)$c['ID'];
        $pj = ($pjs[$c['Jugador']] ?? []) && random_int(0, 2) ? $pjs[$c['Jugador']][array_rand($pjs[$c['Jugador']])] : null;
        $lanzada = gmdate('Y-m-d H:i:s', $ts);
        $elegida = $estado === 'completa' ? gmdate('Y-m-d H:i:s', $ts + random_int(5, 90)) : null;
        $dia = favor_diaria_fecha($ts);
        $dadosJson = json_encode($stats);
        $rerollJson = $reroll ? json_encode($reroll) : null;
        $sum = array_sum($finales);
        $prom = round($sum / 6, 2);
        $max = max($finales);
        $min = min($finales);
        $cambiadoDb = $estado === 'completa' ? $cambiado : null;
        [$v1, $v2, $v3, $v4, $v5, $v6] = $finales;
        $ins->bind_param('sissssssssss' . 'iiiiiiii' . 'd' . 'iii',
            $origen, $uid, $c['Jugador'], $pj, $metodo, $estado, $lanzada, $elegida, $dia, $c['Nombre'],
            $dadosJson, $rerollJson, $cambiadoDb, $v1, $v2, $v3, $v4, $v5, $v6, $sum, $prom, $max, $min, $mods);
        $ins->execute();
        $total++;
    }
}
echo "Listas {$total} generaciones de prueba (solo en bonfyr_pruebas).\n";
