<?php
declare(strict_types=1);

/*
 * Pruebas de la tirada diaria de stats (includes/tirada-diaria.php).
 * No usa la base de datos: trabaja con un archivo temporal.
 *
 *   php herramientas/pruebas/tirada-diaria.php
 *
 * Comprueba el cálculo 4d6 (sin el menor, mínimo 8), el reroll y el límite de
 * una tirada por cuenta y por día de Chile (también justo antes y después de
 * medianoche, y con cambio de horario).
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
chdir(dirname(__DIR__, 2));
require_once 'includes/tirada-diaria.php';

$fallos = 0;
function cmp(bool $c, string $m): void { global $fallos; echo ($c ? '  ✓ ' : '  ✗ ') . $m . "\n"; if (!$c) $fallos++; }
function lanza(callable $f): string { try { $f(); return ''; } catch (RuntimeException $e) { return $e->getMessage(); } }
/** Instante Unix de una hora de Chile. */
function chile(string $cuando): int { return (new DateTimeImmutable($cuando, new DateTimeZone('America/Santiago')))->getTimestamp(); }
/** Dados fijos para las pruebas. */
function secuencia(array $v): callable { return static function () use (&$v): int { return (int)array_shift($v); }; }

echo "Cálculo 4d6\n";
$c = favor_diaria_calcular([6, 5, 3, 1]);
cmp($c['suma'] === 14 && $c['valor'] === 14 && $c['descartado'] === 3 && !$c['subido'], '6 5 3 1 → descarta el 1 → 14');
$c = favor_diaria_calcular([2, 1, 2, 3]);
cmp($c['suma'] === 7 && $c['valor'] === 8 && $c['subido'], '2 1 2 3 → 7 → sube a 8');
$c = favor_diaria_calcular([1, 1, 1, 1]);
cmp($c['suma'] === 3 && $c['valor'] === 8 && $c['descartado'] === 0, '1 1 1 1 → 3 → 8 (descarta solo un dado)');
$c = favor_diaria_calcular([6, 6, 6, 6]);
cmp($c['valor'] === 18, '6 6 6 6 → 18');
$c = favor_diaria_calcular([4, 2, 2, 5]);
cmp($c['descartado'] === 1 && $c['suma'] === 11, 'con dos menores iguales descarta solo el primero');
$c = favor_diaria_calcular([3, 3, 2, 1]);
cmp($c['suma'] === 8 && $c['valor'] === 8 && !$c['subido'], '8 justo no se marca como subido');
cmp(favor_diaria_calculo(favor_diaria_calcular([2, 1, 2, 3])) === '2 + 2 + 3 (1 fuera) = 7 → 8', 'texto del cálculo con mínimo');
try { favor_diaria_calcular([0, 1, 2, 3]); $rechaza = false; } catch (InvalidArgumentException) { $rechaza = true; }
cmp($rechaza, 'rechaza un d6 fuera de 1–6');
$todos = true;
for ($a = 1; $a <= 6; $a++) for ($b = 1; $b <= 6; $b++) for ($x = 1; $x <= 6; $x++) for ($d = 1; $d <= 6; $d++) {
    $r = favor_diaria_calcular([$a, $b, $x, $d]);
    $l = [$a, $b, $x, $d]; sort($l);
    if ($r['valor'] !== max(8, $l[1] + $l[2] + $l[3])) $todos = false;
}
cmp($todos, 'las 1296 combinaciones dan max(8, 3 mayores)');
$min = 99; $max = 0;
for ($i = 0; $i < 3000; $i++) { $v = favor_diaria_tirar()['valor']; $min = min($min, $v); $max = max($max, $v); }
cmp($min >= 8 && $max <= 18, "3000 tiradas reales entre 8 y 18 (salió {$min}–{$max})");

echo "Fecha de Chile\n";
cmp(favor_diaria_fecha(chile('2026-12-20 23:59:59')) === '2026-12-20', '23:59:59 es aún el día 20');
cmp(favor_diaria_fecha(chile('2026-12-21 00:00:00')) === '2026-12-21', '00:00:00 ya es el día 21');
cmp(favor_diaria_fecha(chile('2026-12-20 11:59:00')) === favor_diaria_fecha(chile('2026-12-20 12:00:00')), '11:59 y 12:00 del mismo día son el mismo día');
cmp(favor_diaria_proxima(chile('2026-12-20 15:00')) === chile('2026-12-21 00:00'), 'próxima medianoche correcta');
// Chile cambia de horario en abril y septiembre; el día se sigue calculando bien.
cmp(favor_diaria_fecha(chile('2026-04-04 23:30')) === '2026-04-04' && favor_diaria_fecha(chile('2026-04-05 00:30')) === '2026-04-05', 'cambio de horario de abril');
cmp(favor_diaria_fecha(chile('2026-09-05 23:30')) === '2026-09-05' && favor_diaria_fecha(chile('2026-09-06 01:30')) === '2026-09-06', 'cambio de horario de septiembre');

echo "Límite diario\n";
$dir = sys_get_temp_dir() . '/tirada-diaria-' . bin2hex(random_bytes(4));
$file = $dir . '/tirada-diaria.json';
$t0 = chile('2026-12-20 11:59:00');
$st = favor_diaria_estado(7, $t0, $file);
cmp($st['disponible'] && $st['pendiente'] === null, 'cuenta nueva: disponible');

$dados = array_merge([6, 5, 3, 1], [1, 1, 1, 2], [4, 4, 4, 4], [6, 6, 6, 1], [3, 3, 3, 3], [5, 2, 2, 2], [6, 6, 5, 1]);
$t = favor_diaria_lanzar(7, 'Prueba', $t0, secuencia($dados), $file);
cmp(count($t['stats']) === 6 && isset($t['reroll']), 'lanza 6 valores + reroll');
cmp(array_column($t['stats'], 'valor') === [14, 8, 12, 18, 9, 9] && $t['reroll']['valor'] === 17, 'valores calculados: 14 8 12 18 9 9, reroll 17');
cmp(!favor_diaria_estado(7, $t0, $file)['disponible'], 'tras lanzar: no disponible');
cmp(lanza(static fn() => favor_diaria_lanzar(7, 'Prueba', $t0 + 60, null, $file)) !== '', '12:00 del mismo día: rechazada (falta decidir el reroll)');

$fin = favor_diaria_elegir(7, 1, $t0 + 90, $file);
cmp($fin['finales'] === [14, 17, 12, 18, 9, 9] && $fin['total'] === 79 && $fin['cambiado'] === 1, 'cambiar el 8 por el reroll 17');
cmp(lanza(static fn() => favor_diaria_elegir(7, null, $t0 + 95, $file)) !== '', 'no se puede volver a elegir');
cmp(lanza(static fn() => favor_diaria_lanzar(7, 'Prueba', chile('2026-12-20 12:00:00'), null, $file)) === 'Ya hiciste tu tirada de hoy. Vuelve mañana.', '12:00 del mismo día: rechazada');
cmp(lanza(static fn() => favor_diaria_lanzar(7, 'Prueba', chile('2026-12-20 23:59:59'), null, $file)) !== '', '23:59:59 del mismo día: rechazada');
$st = favor_diaria_estado(7, chile('2026-12-20 18:00'), $file);
cmp(!$st['disponible'] && ($st['hoy']['id'] ?? '') === $t['id'], 'el estado del día muestra la tirada terminada');
cmp(favor_diaria_estado(8, $t0, $file)['disponible'], 'otra cuenta sigue disponible el mismo día');
cmp(favor_diaria_estado(7, chile('2026-12-21 00:00:00'), $file)['disponible'], 'a medianoche de Chile vuelve a estar disponible');

$t2 = favor_diaria_lanzar(7, 'Prueba', chile('2026-12-21 00:00:05'), null, $file);
cmp($t2['fecha'] === '2026-12-21', 'día 21: nueva tirada permitida');
$fin2 = favor_diaria_elegir(7, null, chile('2026-12-21 00:01'), $file);
cmp($fin2['finales'] === array_column($t2['stats'], 'valor') && $fin2['cambiado'] === null, 'quedarse con sus valores no cambia nada');
cmp(lanza(static fn() => favor_diaria_elegir(7, 6, null, $file)) !== '', 'índice fuera de 0–5: rechazado');

// Tirada sin decidir de ayer: hoy primero se decide, no se pierde ni se repite.
favor_diaria_lanzar(9, 'Otra', chile('2026-12-21 23:50'), null, $file);
cmp(lanza(static fn() => favor_diaria_lanzar(9, 'Otra', chile('2026-12-22 10:00'), null, $file)) !== '', 'reroll sin decidir de ayer: no deja lanzar otra hasta decidir');
$st = favor_diaria_estado(9, chile('2026-12-22 10:00'), $file);
cmp(!$st['disponible'] && $st['pendiente'] !== null, 'y el estado ofrece terminar la pendiente');

// Muchas peticiones a la vez (dos pestañas, doble clic…): solo una lanza.
$ok = 0;
if (function_exists('pcntl_fork')) {
    $hijos = [];
    for ($i = 0; $i < 8; $i++) {
        $pid = pcntl_fork();
        if ($pid === 0) { exit(lanza(static fn() => favor_diaria_lanzar(42, 'Carrera', $t0, null, $file)) === '' ? 0 : 1); }
        $hijos[] = $pid;
    }
    foreach ($hijos as $pid) { pcntl_waitpid($pid, $s); if (pcntl_wexitstatus($s) === 0) $ok++; }
    cmp($ok === 1, "8 lanzamientos simultáneos: solo 1 pasa ($ok)");
} else {
    echo "  · (sin pcntl: prueba de concurrencia omitida)\n";
}
$datos = json_decode((string)file_get_contents($file), true);
cmp(count($datos['historial']) === 2, 'historial con las 2 tiradas terminadas');

array_map('unlink', glob($dir . '/*') ?: []);
@rmdir($dir);
echo $fallos ? "\n$fallos fallo(s).\n" : "\nTodo bien.\n";
exit($fallos ? 1 : 0);
