<?php
declare(strict_types=1);

/*
 * Tirada diaria de stats (página Dados).
 *
 * Reglas de la mesa:
 *   - Cada valor = 4d6 sin el dado más bajo. Si da menos de 8, vale 8.
 *   - Seis valores y una séptima tirada de «reroll»: el jugador puede cambiar
 *     UNO de sus seis valores por el reroll, o quedarse como está.
 *   - Una sola tirada por cuenta y por día de calendario en Chile
 *     (America/Santiago). El día cambia a medianoche de Chile.
 *
 * Todos los dados los tira el SERVIDOR (random_int) y se guardan antes de
 * enseñarlos: recargar la página o abrir otra pestaña no da otra tirada.
 *
 * Dato vivo: admin/data/tirada-diaria.json (carpeta ya protegida por Nginx,
 * fuera de Git y del paquete). Se escribe con candado + temporal + rename.
 *   usuarios: { "<id>": { "ultimaFecha": "AAAA-MM-DD", "pendiente": {…}|null } }
 *   historial: [ tiradas terminadas, la más nueva primero ]
 */

const FAVOR_DIARIA_FILE = __DIR__ . '/../admin/data/tirada-diaria.json';
const FAVOR_DIARIA_ZONA = 'America/Santiago';
const FAVOR_DIARIA_MINIMO = 8;
const FAVOR_DIARIA_HISTORIAL_MAX = 500;
const FAVOR_DIARIA_STATS = 6;

/** Día de calendario en Chile para un instante dado (por defecto, ahora). */
function favor_diaria_fecha(?int $ts = null): string
{
    return (new DateTimeImmutable('@' . ($ts ?? time())))
        ->setTimezone(new DateTimeZone(FAVOR_DIARIA_ZONA))
        ->format('Y-m-d');
}

/** Instante (Unix) de la próxima medianoche de Chile. */
function favor_diaria_proxima(?int $ts = null): int
{
    $zona = new DateTimeZone(FAVOR_DIARIA_ZONA);
    $ahora = (new DateTimeImmutable('@' . ($ts ?? time())))->setTimezone($zona);
    return (new DateTimeImmutable($ahora->format('Y-m-d') . ' 00:00:00', $zona))->modify('+1 day')->getTimestamp();
}

/**
 * Calcula un valor a partir de 4 dados. Devuelve
 * ['dados' => [4], 'descartado' => índice, 'suma' => 3 mayores, 'valor' => max(suma, 8), 'subido' => bool].
 */
function favor_diaria_calcular(array $dados): array
{
    $dados = array_values(array_map('intval', $dados));
    if (count($dados) !== 4) throw new InvalidArgumentException('Hacen falta 4 dados.');
    foreach ($dados as $d) if ($d < 1 || $d > 6) throw new InvalidArgumentException('Un d6 va de 1 a 6.');
    $descartado = 0;
    foreach ($dados as $i => $d) if ($d < $dados[$descartado]) $descartado = $i;
    $suma = array_sum($dados) - $dados[$descartado];
    return [
        'dados' => $dados,
        'descartado' => $descartado,
        'suma' => $suma,
        'valor' => max($suma, FAVOR_DIARIA_MINIMO),
        'subido' => $suma < FAVOR_DIARIA_MINIMO,
    ];
}

/** 4d6 con azar del servidor. $azar se puede cambiar en las pruebas. */
function favor_diaria_tirar(?callable $azar = null): array
{
    $azar ??= static fn(): int => random_int(1, 6);
    return favor_diaria_calcular([$azar(), $azar(), $azar(), $azar()]);
}

function favor_diaria_leer(string $file): array
{
    $raw = is_file($file) ? json_decode((string)@file_get_contents($file), true) : null;
    $raw = is_array($raw) ? $raw : [];
    return [
        'usuarios' => is_array($raw['usuarios'] ?? null) ? $raw['usuarios'] : [],
        'historial' => array_values(array_filter((array)($raw['historial'] ?? []), 'is_array')),
    ];
}

/** Cambia el archivo con candado exclusivo; $cambio recibe los datos y devuelve [datos, resultado]. */
function favor_diaria_actualizar(callable $cambio, string $file = FAVOR_DIARIA_FILE): mixed
{
    $dir = dirname($file);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) throw new RuntimeException('No pude crear la carpeta de datos.');
    $lock = @fopen($file . '.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude abrir el candado de la tirada diaria. Revisa los permisos de admin/data/.');
    try {
        flock($lock, LOCK_EX);
        [$datos, $resultado] = $cambio(favor_diaria_leer($file));
        $datos['historial'] = array_slice(array_values($datos['historial']), 0, FAVOR_DIARIA_HISTORIAL_MAX);
        $json = json_encode($datos, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if ($json === false || @file_put_contents($tmp, $json) === false || !@rename($tmp, $file)) {
            @unlink($tmp);
            throw new RuntimeException('No pude guardar la tirada diaria. Revisa los permisos de admin/data/.');
        }
        return $resultado;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/**
 * Estado para la página: ['disponible' => bool, 'pendiente' => tirada|null,
 * 'hoy' => tirada terminada hoy|null, 'fecha', 'proxima' (Unix)].
 */
function favor_diaria_estado(int $userId, ?int $ts = null, string $file = FAVOR_DIARIA_FILE): array
{
    $ts ??= time();
    $hoy = favor_diaria_fecha($ts);
    $datos = favor_diaria_leer($file);
    $u = (array)($datos['usuarios'][(string)$userId] ?? []);
    $pendiente = is_array($u['pendiente'] ?? null) ? $u['pendiente'] : null;
    $terminadaHoy = null;
    if (($u['ultimaFecha'] ?? '') === $hoy && !$pendiente) {
        foreach ($datos['historial'] as $h) {
            if ((int)($h['usuario'] ?? 0) === $userId && ($h['fecha'] ?? '') === $hoy) { $terminadaHoy = $h; break; }
        }
    }
    return [
        'disponible' => ($u['ultimaFecha'] ?? '') !== $hoy && !$pendiente,
        'pendiente' => $pendiente,
        'hoy' => $terminadaHoy,
        'fecha' => $hoy,
        'proxima' => favor_diaria_proxima($ts),
    ];
}

/**
 * Lanza la tirada del día. Lanza RuntimeException si ya se usó hoy o si queda
 * una tirada anterior sin decidir el reroll. Devuelve la tirada pendiente.
 */
function favor_diaria_lanzar(int $userId, string $nombre, ?int $ts = null, ?callable $azar = null, string $file = FAVOR_DIARIA_FILE): array
{
    $ts ??= time();
    return favor_diaria_actualizar(static function (array $datos) use ($userId, $nombre, $ts, $azar): array {
        $clave = (string)$userId;
        $hoy = favor_diaria_fecha($ts);
        $u = (array)($datos['usuarios'][$clave] ?? []);
        if (is_array($u['pendiente'] ?? null)) throw new RuntimeException('Primero decide qué hacer con el reroll de tu tirada.');
        if (($u['ultimaFecha'] ?? '') === $hoy) throw new RuntimeException('Ya hiciste tu tirada de hoy. Vuelve mañana.');

        $stats = [];
        for ($i = 0; $i < FAVOR_DIARIA_STATS; $i++) $stats[] = favor_diaria_tirar($azar);
        $tirada = [
            'id' => bin2hex(random_bytes(6)),
            'usuario' => $userId,
            'nombre' => $nombre,
            'fecha' => $hoy,
            'lanzada' => gmdate('c', $ts),
            'stats' => $stats,
            'reroll' => favor_diaria_tirar($azar),
        ];
        $datos['usuarios'][$clave] = ['ultimaFecha' => $hoy, 'pendiente' => $tirada];
        return [$datos, $tirada];
    }, $file);
}

/**
 * Cierra la tirada pendiente. $cambiar = índice (0-5) del valor que se cambia
 * por el reroll, o null para quedarse como está. Devuelve la tirada terminada.
 */
function favor_diaria_elegir(int $userId, ?int $cambiar, ?int $ts = null, string $file = FAVOR_DIARIA_FILE): array
{
    $ts ??= time();
    if ($cambiar !== null && ($cambiar < 0 || $cambiar >= FAVOR_DIARIA_STATS)) throw new RuntimeException('Elige uno de los seis valores.');
    return favor_diaria_actualizar(static function (array $datos) use ($userId, $cambiar, $ts): array {
        $clave = (string)$userId;
        $u = (array)($datos['usuarios'][$clave] ?? []);
        $tirada = $u['pendiente'] ?? null;
        if (!is_array($tirada)) throw new RuntimeException('No tienes una tirada esperando el reroll.');

        $finales = array_map(static fn(array $s): int => (int)$s['valor'], $tirada['stats']);
        if ($cambiar !== null) $finales[$cambiar] = (int)$tirada['reroll']['valor'];
        $tirada['cambiado'] = $cambiar;
        $tirada['finales'] = $finales;
        $tirada['total'] = array_sum($finales);
        $tirada['elegida'] = gmdate('c', $ts);

        $u['pendiente'] = null;
        $datos['usuarios'][$clave] = $u;
        array_unshift($datos['historial'], $tirada);
        return [$datos, $tirada];
    }, $file);
}

/** Texto de un valor: «6 + 5 + 3 (1 fuera) = 14» o «… = 5 → 8». */
function favor_diaria_calculo(array $s): string
{
    $partes = [];
    foreach ($s['dados'] as $i => $d) if ($i !== (int)$s['descartado']) $partes[] = (string)$d;
    $texto = implode(' + ', $partes) . ' (' . $s['dados'][(int)$s['descartado']] . ' fuera) = ' . $s['suma'];
    return $s['subido'] ? $texto . ' → ' . FAVOR_DIARIA_MINIMO : $texto;
}

/** Aviso a Discord con el resultado final (canal «stats» del Panel del DM). */
function favor_diaria_discord(array $t): string
{
    require_once __DIR__ . '/discord.php';
    $lineas = [];
    foreach ($t['stats'] as $i => $s) {
        $final = (int)$t['finales'][$i];
        $linea = '**' . $final . '**  ·  ' . favor_diaria_calculo($s);
        if ($t['cambiado'] === $i) $linea = '**' . $final . '**  ·  ~~' . $s['valor'] . '~~ cambiado por el reroll';
        $lineas[] = $linea;
    }
    $reroll = (int)$t['reroll']['valor'];
    $decision = $t['cambiado'] === null
        ? 'Se quedó con sus valores (reroll ' . $reroll . ' descartado).'
        : 'Cambió un ' . (int)$t['stats'][$t['cambiado']]['valor'] . ' por el reroll ' . $reroll . '.';
    return favor_discord_send(
        'stats',
        '🎲 Tirada diaria de ' . $t['nombre'] . ': ' . implode(' · ', $t['finales']),
        implode("\n", $lineas),
        [['Reroll', favor_diaria_calculo($t['reroll'])], ['Decisión', $decision], ['Total', (string)$t['total']], ['Día (Chile)', (string)$t['fecha']]]
    );
}
