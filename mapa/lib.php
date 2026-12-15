<?php
declare(strict_types=1);

/*
 * Mapa comercial · posiciones de los sellos sobre el plano.
 *
 * Las coordenadas viven en data/posiciones.json (dato vivo: lo escribe el admin
 * desde el editor del mapa y nunca se sube en un paquete). La primera vez se
 * copia de data/posiciones.semilla.json. Si una tienda no tiene posición
 * guardada se usa la de tiendas.json.
 *
 * Grupos: «tiendas» (plano completo), «lugares» (guía de la ciudad) y
 * «simple» (las tiendas sobre el mapa anterior de la «Vista simple»).
 */

require_once dirname(__DIR__) . '/includes/paths.php';

const MAPA_POSICIONES = __DIR__ . '/data/posiciones.json';
const MAPA_TIENDAS = __DIR__ . '/tiendas.json';
const MAPA_GUIA = __DIR__ . '/waterdeep.json';

/** @return array<string, array{x: float, y: float}> Posiciones guardadas de «tiendas», «lugares» (guía de la ciudad) o «simple» (vista simple). */
function mapa_posiciones(string $grupo = 'tiendas'): array
{
    favor_dato_vivo(MAPA_POSICIONES);
    $file = is_file(MAPA_POSICIONES) ? MAPA_POSICIONES : preg_replace('/\.json$/', '.semilla.json', MAPA_POSICIONES);
    $data = is_string($file) && is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
    $out = [];
    foreach ((array)($data[$grupo] ?? []) as $id => $pos) {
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

/** IDs de los lugares de la guía (waterdeep.json). */
function mapa_ids_lugares(): array
{
    $guia = is_file(MAPA_GUIA) ? json_decode((string)file_get_contents(MAPA_GUIA), true) : null;
    $ids = [];
    foreach ((array)($guia['lugares'] ?? []) as $lugar) {
        if (is_array($lugar) && !empty($lugar['id'])) $ids[] = (string)$lugar['id'];
    }
    return $ids;
}

/** ¿El punto (x, y) cae dentro del polígono [[x, y], …]? (todo en % del plano) */
function mapa_punto_en_zona(float $x, float $y, array $zona): bool
{
    $dentro = false;
    $n = count($zona);
    for ($i = 0, $j = $n - 1; $i < $n; $j = $i++) {
        [$xi, $yi] = [(float)($zona[$i][0] ?? 0), (float)($zona[$i][1] ?? 0)];
        [$xj, $yj] = [(float)($zona[$j][0] ?? 0), (float)($zona[$j][1] ?? 0)];
        if ((($yi > $y) !== ($yj > $y)) && ($x < ($xj - $xi) * ($y - $yi) / (($yj - $yi) ?: 1e-9) + $xi)) $dentro = !$dentro;
    }
    return $dentro;
}

/**
 * Guarda posiciones de tiendas, de lugares y de las tiendas en la vista simple
 * (solo las indicadas; el resto se conserva). Con candado y reemplazo atómico.
 */
function mapa_guardar_posiciones(array $nuevas, array $lugares = [], array $simples = []): int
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
        $n = 0;
        $idsTiendas = mapa_ids_tiendas();
        $grupos = ['tiendas' => [$nuevas, $idsTiendas], 'lugares' => [$lugares, mapa_ids_lugares()], 'simple' => [$simples, $idsTiendas]];
        foreach ($grupos as $grupo => [$lista, $validos]) {
            $actual[$grupo] = is_array($actual[$grupo] ?? null) ? $actual[$grupo] : [];
            foreach ($lista as $id => $pos) {
                $id = (string)$id;
                if (!in_array($id, $validos, true) || !is_array($pos) || !is_numeric($pos['x'] ?? null) || !is_numeric($pos['y'] ?? null)) continue;
                $actual[$grupo][$id] = ['x' => mapa_pct($pos['x']), 'y' => mapa_pct($pos['y'])];
                $n++;
            }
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
