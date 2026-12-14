<?php
declare(strict_types=1);

/*
 * Mapa comercial · posiciones de los sellos sobre el plano.
 *
 * Las coordenadas viven en data/posiciones.json (dato vivo: lo escribe el admin
 * desde el editor del mapa y nunca se sube en un paquete). La primera vez se
 * copia de data/posiciones.semilla.json. Si una tienda no tiene posición
 * guardada se usa la de tiendas.json.
 */

require_once dirname(__DIR__) . '/includes/paths.php';

const MAPA_POSICIONES = __DIR__ . '/data/posiciones.json';
const MAPA_TIENDAS = __DIR__ . '/tiendas.json';

/** @return array<string, array{x: float, y: float}> */
function mapa_posiciones(): array
{
    favor_dato_vivo(MAPA_POSICIONES);
    $file = is_file(MAPA_POSICIONES) ? MAPA_POSICIONES : preg_replace('/\.json$/', '.semilla.json', MAPA_POSICIONES);
    $data = is_string($file) && is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
    $out = [];
    foreach ((array)($data['tiendas'] ?? []) as $id => $pos) {
        if (!is_array($pos) || !isset($pos['x'], $pos['y']) || !is_numeric($pos['x']) || !is_numeric($pos['y'])) continue;
        $out[(string)$id] = ['x' => mapa_pct($pos['x']), 'y' => mapa_pct($pos['y'])];
    }
    return $out;
}

function mapa_pct(mixed $v): float
{
    return round(max(0.0, min(100.0, (float)$v)), 2);
}

/** IDs de las tiendas de tiendas.json (para validar lo que llega del editor). */
function mapa_ids_tiendas(): array
{
    $list = is_file(MAPA_TIENDAS) ? json_decode((string)file_get_contents(MAPA_TIENDAS), true) : null;
    $ids = [];
    foreach ((array)$list as $shop) {
        if (is_array($shop) && !empty($shop['id'])) $ids[] = (string)$shop['id'];
    }
    return $ids;
}

/** Guarda posiciones (solo las tiendas indicadas; el resto se conserva). Con candado y reemplazo atómico. */
function mapa_guardar_posiciones(array $nuevas): int
{
    $dir = dirname(MAPA_POSICIONES);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) throw new RuntimeException('No pude crear mapa/data/. Revisa los permisos.');
    $lock = @fopen(MAPA_POSICIONES . '.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude abrir el candado del mapa. Revisa los permisos de mapa/data/.');
    try {
        flock($lock, LOCK_EX);
        $actual = is_file(MAPA_POSICIONES) ? json_decode((string)file_get_contents(MAPA_POSICIONES), true) : null;
        if (!is_array($actual)) {
            $semilla = preg_replace('/\.json$/', '.semilla.json', MAPA_POSICIONES);
            $actual = is_string($semilla) && is_file($semilla) ? (json_decode((string)file_get_contents($semilla), true) ?: []) : [];
        }
        $actual['tiendas'] = is_array($actual['tiendas'] ?? null) ? $actual['tiendas'] : [];
        $validos = mapa_ids_tiendas();
        $n = 0;
        foreach ($nuevas as $id => $pos) {
            $id = (string)$id;
            if (!in_array($id, $validos, true) || !is_array($pos) || !is_numeric($pos['x'] ?? null) || !is_numeric($pos['y'] ?? null)) continue;
            $actual['tiendas'][$id] = ['x' => mapa_pct($pos['x']), 'y' => mapa_pct($pos['y'])];
            $n++;
        }
        if ($n === 0) throw new RuntimeException('No llegó ninguna posición válida.');
        $actual['actualizado'] = date('Y-m-d H:i');
        $json = json_encode($actual, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
        $tmp = MAPA_POSICIONES . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if ($json === false || @file_put_contents($tmp, $json . "\n") === false || !@rename($tmp, MAPA_POSICIONES)) {
            @unlink($tmp);
            throw new RuntimeException('No pude guardar las posiciones. Revisa los permisos de mapa/data/.');
        }
        return $n;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}
