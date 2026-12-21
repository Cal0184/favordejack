<?php
declare(strict_types=1);

/*
 * Tarot de Per-Favore · pruebas del almacén del servidor (sin base de datos).
 * Uso: php tarot/pruebas/servidor.php
 * Escribe archivos de prueba en admin/data/tarot/ con cuentas inventadas
 * (u99xxxx) y los borra al terminar.
 */

// Solo desde la terminal: desde el navegador no hace nada (escribe archivos y lanza procesos).
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require dirname(__DIR__) . '/lib.php';

$pasadas = 0;
$fallos = 0;
function prueba(string $nombre, callable $fn): void
{
    global $pasadas, $fallos;
    try {
        $fn();
        $pasadas++;
        echo "  ✓ $nombre\n";
    } catch (Throwable $e) {
        $fallos++;
        echo "  ✗ $nombre — {$e->getMessage()}\n";
    }
}
function ok(bool $c, string $msg = 'falló la comprobación'): void
{
    if (!$c) throw new RuntimeException($msg);
}
function lanza(callable $fn): bool
{
    try { $fn(); } catch (InvalidArgumentException) { return true; }
    return false;
}

$uid = 990000 + random_int(0, 9999);
$dir = tarot_dir();
$limpiar = static function () use ($dir, $uid): void {
    foreach (glob($dir . '/u' . $uid . '*') ?: [] as $f) @unlink($f);
    foreach (glob($dir . '/u' . ($uid + 1) . '*') ?: [] as $f) @unlink($f);
};
$snap = static fn(array $ids): array => [
    'tirada' => 'tres-tiempo', 'tiradaNombre' => 'Pasado, presente y futuro', 'pregunta' => '¿Qué viene?',
    'mazo' => 'completo', 'cartas' => array_map(static fn($id, $i) => ['id' => $id, 'nombre' => $id, 'invertida' => $i % 2 === 1,
        'arte' => 'x.webp', 'mini' => 'x.jpg', 'posicion' => "Puesto $i", 'x' => $i, 'y' => 0], $ids, array_keys($ids)),
    'interpretacion' => ['modo' => 'normal'], 'motor' => 'motor-1',
];

echo "Tarot · almacén del servidor\n";

prueba('la fecha de Bonfyr es la de Chile cerca de medianoche (verano e invierno)', static function (): void {
    ok(tarot_hoy(strtotime('2026-12-21T02:59:00Z')) === '2026-12-20');
    ok(tarot_hoy(strtotime('2026-12-21T03:00:00Z')) === '2026-12-21');
    ok(tarot_hoy(strtotime('2026-07-15T03:59:00Z')) === '2026-07-14');
    ok(tarot_hoy(strtotime('2026-07-15T04:00:00Z')) === '2026-07-15');
});

prueba('solo valen los 78 IDs del catálogo (con «ñ» incluida); nunca una alternativa', static function (): void {
    ok(count(tarot_ids_validos()) === 78, 'el catálogo no tiene 78 cartas');
    ok(tarot_id_carta('mayores-09-el-ermitaño') === 'mayores-09-el-ermitaño', 'rechaza El Ermitaño');
    ok(tarot_id_carta('bastos-01-as-de-bastos-alt') === '', 'acepta una alternativa');
    ok(tarot_id_carta('../../config.local') === '' && tarot_id_carta(['x']) === '', 'acepta basura');
});

prueba('una instantánea con una carta desconocida se rechaza entera (no se guarda a medias)', static function () use ($snap): void {
    $l = tarot_limpiar_lectura($snap(['mayores-09-el-ermitaño', 'copas-01-as-de-copas', 'oros-10-diez-de-oros']));
    ok(count($l['cartas']) === 3 && $l['cartas'][0]['id'] === 'mayores-09-el-ermitaño', 'perdió cartas');
    ok($l['cartas'][1]['invertida'] === true && $l['pregunta'] === '¿Qué viene?', 'cambió datos');
    ok(lanza(static fn() => tarot_limpiar_lectura($snap(['mayores-09-el-ermitaño', 'inventada-01-x']))), 'aceptó una carta inventada');
    $grande = $snap(['copas-01-as-de-copas']);
    $grande['interpretacion'] = ['texto' => str_repeat('a', TAROT_MAX_LECTURA_BYTES + 10)];
    ok(lanza(static fn() => tarot_limpiar_lectura($grande)), 'aceptó una interpretación enorme');
});

prueba('el archivo empieza con la línea PHP que corta la ejecución y se relee igual', static function () use ($uid, $dir, $snap): void {
    tarot_modificar($uid, static function (array &$d) use ($snap): void {
        $d['lecturas'][] = ['id' => ++$d['contador'], 'creada' => date('c'), 'personaje' => '', 'favorita' => false, 'notas' => 'ñandú «»', 'datos' => tarot_limpiar_lectura($snap(['mayores-09-el-ermitaño']))];
    });
    $raw = (string)file_get_contents($dir . "/u$uid.php");
    ok(str_starts_with($raw, TAROT_CABECERA), 'falta la cabecera de protección');
    $salida = shell_exec(escapeshellarg(PHP_BINARY) . ' ' . escapeshellarg($dir . "/u$uid.php") . ' 2>&1');
    ok(trim((string)$salida) === '', 'ejecutar el archivo muestra su contenido');
    $d = tarot_cargar($uid);
    ok($d['lecturas'][0]['notas'] === 'ñandú «»' && $d['lecturas'][0]['datos']['cartas'][0]['id'] === 'mayores-09-el-ermitaño', 'no se releyó igual');
});

prueba('un archivo dañado no se sobrescribe', static function () use ($uid, $dir): void {
    $f = $dir . '/u' . ($uid + 1) . '.php';
    file_put_contents($f, TAROT_CABECERA . '{roto');
    $error = false;
    try { tarot_modificar($uid + 1, static function (array &$d): void { $d['lecturas'] = []; }); } catch (RuntimeException) { $error = true; }
    ok($error && file_get_contents($f) === TAROT_CABECERA . '{roto', 'se pisó un archivo dañado');
});

prueba('8 procesos escribiendo a la vez no pierden ninguna lectura (flock)', static function () use ($uid): void {
    $codigo = 'require ' . var_export(dirname(__DIR__) . '/lib.php', true) . ';'
        . 'for ($i = 0; $i < 25; $i++) tarot_modificar(' . $uid . ', static function (array &$d): void { $d["lecturas"][] = ["id" => ++$d["contador"]]; });';
    $procs = [];
    for ($p = 0; $p < 8; $p++) {
        $procs[] = proc_open([PHP_BINARY, '-r', $codigo], [1 => ['pipe', 'w'], 2 => ['pipe', 'w']], $tuberias);
    }
    foreach ($procs as $pr) proc_close($pr);
    $d = tarot_cargar($uid);
    ok(count($d['lecturas']) === 201 && $d['contador'] === 201, 'hay ' . count($d['lecturas']) . ' lecturas y contador ' . $d['contador']);
    $ids = array_column($d['lecturas'], 'id');
    ok(count(array_unique($ids)) === 201, 'IDs repetidos');
});

$limpiar();
echo "\nResultado: $pasadas correctas, $fallos con fallo.\n";
exit($fallos ? 1 : 0);
