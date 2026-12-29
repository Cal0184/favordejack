<?php
declare(strict_types=1);

/*
 * «Los designios del destino»: matemática EXACTA de los métodos de generación
 * de estadísticas (sin simulaciones ni números inventados).
 *
 * Cada método se describe por:
 *   - la distribución de UN valor (p. ej. 4d6 sin el menor: 1296 casos exactos);
 *   - un mínimo opcional (regla de la mesa: «si da menos de 8, vale 8»);
 *   - cuántos valores forman una generación (6);
 *   - si hay una séptima tirada de reroll que puede cambiar UN valor.
 *
 * Para el reroll se supone la decisión que más suma: cambiarlo por el valor
 * más bajo si el reroll es mayor. Es el mejor caso posible; el jugador puede
 * decidir otra cosa (p. ej. guardar un 15 para un atributo concreto), y por eso
 * la página lo dice junto a la cifra.
 *
 * La generación completa se calcula recorriendo todos los multiconjuntos de
 * seis valores (8 008 para 11 valores posibles) por las 11 posibilidades del
 * reroll, con su peso multinomial: es exacto y tarda unos milisegundos.
 */

/** Métodos conocidos. Clave = código estable guardado con cada generación. */
function favor_mate_metodos(): array
{
    return [
        '4d6-menor-min8-reroll' => [
            'nombre' => 'Tirada diaria del gremio',
            'regla' => '4d6 sin el dado más bajo; si da menos de 8 vale 8; 6 valores y un reroll que puede cambiar uno.',
            'dados' => 4, 'caras' => 6, 'quitar' => 1, 'minimo' => 8, 'valores' => 6, 'reroll' => true,
        ],
        '4d6-menor-min8' => [
            'nombre' => '4d6 sin el menor (mínimo 8)',
            'regla' => '4d6 sin el dado más bajo; si da menos de 8 vale 8; 6 valores.',
            'dados' => 4, 'caras' => 6, 'quitar' => 1, 'minimo' => 8, 'valores' => 6, 'reroll' => false,
        ],
        '4d6-menor' => [
            'nombre' => '4d6 sin el menor (clásico)',
            'regla' => '4d6 sin el dado más bajo; 6 valores.',
            'dados' => 4, 'caras' => 6, 'quitar' => 1, 'minimo' => null, 'valores' => 6, 'reroll' => false,
        ],
        '3d6' => [
            'nombre' => '3d6 en orden',
            'regla' => '3d6 sumados; 6 valores.',
            'dados' => 3, 'caras' => 6, 'quitar' => 0, 'minimo' => null, 'valores' => 6, 'reroll' => false,
        ],
    ];
}

/** Alias que pueden venir de otras fuentes o versiones del registro. */
function favor_mate_metodo_codigo(string $codigo): string
{
    $codigo = strtolower(trim($codigo));
    $alias = [
        'diaria' => '4d6-menor-min8-reroll',
        'tirada-diaria' => '4d6-menor-min8-reroll',
        '4d6dl-min8-reroll' => '4d6-menor-min8-reroll',
        '4d6dl' => '4d6-menor',
        '4d6kh3' => '4d6-menor',
        '4d6-drop-lowest' => '4d6-menor',
    ];
    return $alias[$codigo] ?? $codigo;
}

function favor_mate_metodo(string $codigo): ?array
{
    $m = favor_mate_metodos()[favor_mate_metodo_codigo($codigo)] ?? null;
    return $m ? $m + ['codigo' => favor_mate_metodo_codigo($codigo)] : null;
}

/** Modificador de D&D 5e para una puntuación. */
function favor_mate_mod(int $v): int
{
    return intdiv($v - 10 - (($v - 10) < 0 && ($v - 10) % 2 !== 0 ? 1 : 0), 2);
}

/**
 * Distribución exacta de UN valor: [valor => probabilidad], ordenada.
 * Recorre todas las combinaciones de dados (6^4 = 1296 para 4d6).
 */
function favor_mate_valor(array $m): array
{
    $dados = (int)$m['dados'];
    $caras = (int)$m['caras'];
    $quitar = (int)$m['quitar'];
    $total = $caras ** $dados;
    $cuenta = [];
    for ($i = 0; $i < $total; $i++) {
        $n = $i;
        $tirada = [];
        for ($d = 0; $d < $dados; $d++) { $tirada[] = $n % $caras + 1; $n = intdiv($n, $caras); }
        sort($tirada);
        $suma = array_sum(array_slice($tirada, $quitar));
        if ($m['minimo'] !== null) $suma = max($suma, (int)$m['minimo']);
        $cuenta[$suma] = ($cuenta[$suma] ?? 0) + 1;
    }
    ksort($cuenta);
    $p = [];
    foreach ($cuenta as $v => $c) $p[$v] = $c / $total;
    return $p;
}

/** Distribución exacta del valor ANTES del mínimo de la mesa (para «subido a 8»). */
function favor_mate_valor_bruto(array $m): array
{
    return favor_mate_valor(['minimo' => null] + $m);
}

/**
 * Distribución exacta de la generación completa.
 * Devuelve: total, mods (suma de modificadores), conteo esperado de cada valor
 * entre los finales, máximo, mínimo, y el reparto del reroll.
 */
function favor_mate_generacion(array $m): array
{
    static $cache = [];
    $clave = md5(json_encode($m));
    if (isset($cache[$clave])) return $cache[$clave];

    $pv = favor_mate_valor($m);
    $valores = array_keys($pv);
    $k = count($valores);
    $n = (int)$m['valores'];
    $reroll = !empty($m['reroll']);
    $fact = [1];
    for ($i = 1; $i <= $n; $i++) $fact[$i] = $fact[$i - 1] * $i;

    $total = $mods = $max = $min = $esperado = [];
    $cambio = 0.0;
    $cuentas = array_fill(0, $k, 0);
    $acumular = static function (array $finales, float $peso) use (&$total, &$mods, &$max, &$min, &$esperado): void {
        $t = array_sum($finales);
        $s = 0;
        foreach ($finales as $v) { $s += favor_mate_mod($v); $esperado[$v] = ($esperado[$v] ?? 0) + $peso; }
        $total[$t] = ($total[$t] ?? 0) + $peso;
        $mods[$s] = ($mods[$s] ?? 0) + $peso;
        $hi = max($finales); $lo = min($finales);
        $max[$hi] = ($max[$hi] ?? 0) + $peso;
        $min[$lo] = ($min[$lo] ?? 0) + $peso;
    };
    // Recorre los multiconjuntos de n valores (cuentas por valor).
    $recorrer = static function (int $i, int $resto) use (&$recorrer, &$cuentas, $k, $n, $fact, $pv, $valores, $reroll, $acumular, &$cambio): void {
        if ($i === $k - 1) {
            $cuentas[$i] = $resto;
            $peso = $fact[$n];
            $finales = [];
            for ($j = 0; $j < $k; $j++) {
                $c = $cuentas[$j];
                if ($c === 0) continue;
                $peso = $peso / $fact[$c] * ($pv[$valores[$j]] ** $c);
                for ($r = 0; $r < $c; $r++) $finales[] = $valores[$j];
            }
            if (!$reroll) { $acumular($finales, $peso); return; }
            $menor = $finales[0]; // ya vienen de menor a mayor
            foreach ($pv as $rv => $rp) {
                $f = $finales;
                if ($rv > $menor) { $f[0] = $rv; $cambio += $peso * $rp; }
                $acumular($f, $peso * $rp);
            }
            return;
        }
        for ($c = $resto; $c >= 0; $c--) {
            $cuentas[$i] = $c;
            $recorrer($i + 1, $resto - $c);
        }
    };
    $recorrer(0, $n);

    foreach ([&$total, &$mods, &$max, &$min, &$esperado] as &$dist) ksort($dist);
    unset($dist);
    $marginal = [];
    foreach ($esperado as $v => $e) $marginal[$v] = $e / $n;

    $media = 0.0;
    foreach ($total as $t => $p) $media += $t * $p;
    $var = 0.0;
    foreach ($total as $t => $p) $var += ($t - $media) ** 2 * $p;
    $mediaMods = 0.0;
    foreach ($mods as $s => $p) $mediaMods += $s * $p;
    $mediaValor = 0.0;
    foreach ($marginal as $v => $p) $mediaValor += $v * $p;
    $varValor = 0.0;
    foreach ($marginal as $v => $p) $varValor += ($v - $mediaValor) ** 2 * $p;

    return $cache[$clave] = [
        'valor' => $pv,
        'valorBruto' => favor_mate_valor_bruto($m),
        'valorFinal' => $marginal,
        'total' => $total,
        'mods' => $mods,
        'maximo' => $max,
        'minimo' => $min,
        'mediaTotal' => $media,
        'desvTotal' => sqrt($var),
        'mediaValor' => $mediaValor,
        'desvValor' => sqrt($varValor),
        'mediaMods' => $mediaMods,
        'probCambio' => $reroll ? $cambio : null,
    ];
}

/**
 * Caras esperadas de los dados (cada dado es justo: 1/caras). Con «quitar»,
 * el descartado es el menor de los dados: P(menor = k) exacto.
 * Devuelve ['todos' => [cara => p], 'usados' => […], 'descartados' => […]].
 */
function favor_mate_caras(array $m): array
{
    $c = (int)$m['caras'];
    $d = (int)$m['dados'];
    $todos = $desc = $usados = [];
    for ($k = 1; $k <= $c; $k++) $todos[$k] = 1 / $c;
    if ((int)$m['quitar'] !== 1) return ['todos' => $todos, 'usados' => $todos, 'descartados' => []];
    for ($k = 1; $k <= $c; $k++) $desc[$k] = (($c - $k + 1) ** $d - ($c - $k) ** $d) / ($c ** $d);
    // Por tirada: d dados, 1 descartado, d-1 usados.
    for ($k = 1; $k <= $c; $k++) $usados[$k] = ($d * $todos[$k] - $desc[$k]) / ($d - 1);
    return ['todos' => $todos, 'usados' => $usados, 'descartados' => $desc];
}

/** P(X >= x) para una distribución [valor => p]. */
function favor_mate_cola(array $dist, int|float $x): float
{
    $p = 0.0;
    foreach ($dist as $v => $q) if ($v >= $x) $p += $q;
    return min(1.0, $p);
}

/** Percentil «a mitad de empate»: % de generaciones posibles por debajo + la mitad de las iguales. */
function favor_mate_percentil(array $dist, int|float $x): float
{
    $menos = $igual = 0.0;
    foreach ($dist as $v => $q) {
        if ($v < $x) $menos += $q;
        elseif ($v == $x) $igual += $q;
    }
    return 100 * ($menos + $igual / 2);
}

/** Todo lo que la página necesita de un método, en listas compactas para JSON. */
function favor_mate_paquete(string $codigo): ?array
{
    $m = favor_mate_metodo($codigo);
    if (!$m) return null;
    // Copia en la carpeta temporal del servidor (se rehace sola si cambia este archivo).
    $cache = rtrim(sys_get_temp_dir(), '/\\') . '/bonfyr-mate-' . md5($m['codigo'] . '|' . (string)@filemtime(__FILE__)) . '.json';
    $guardado = is_file($cache) ? json_decode((string)@file_get_contents($cache), true) : null;
    if (is_array($guardado) && ($guardado['codigo'] ?? '') === $m['codigo']) return $guardado;
    $paquete = favor_mate_paquete_calcular($m);
    $tmp = $cache . '.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, json_encode($paquete)) !== false) @rename($tmp, $cache); else @unlink($tmp);
    return $paquete;
}

function favor_mate_paquete_calcular(array $m): array
{
    $g = favor_mate_generacion($m);
    $lista = static function (array $d): array {
        $o = [];
        foreach ($d as $v => $p) $o[] = [(int)$v, round($p, 12)];
        return $o;
    };
    return [
        'codigo' => $m['codigo'],
        'nombre' => $m['nombre'],
        'regla' => $m['regla'],
        'valores' => (int)$m['valores'],
        'reroll' => (bool)$m['reroll'],
        'minimo' => $m['minimo'],
        'mediaTotal' => round($g['mediaTotal'], 6),
        'desvTotal' => round($g['desvTotal'], 6),
        'mediaValor' => round($g['mediaValor'], 6),
        'desvValor' => round($g['desvValor'], 6),
        'mediaMods' => round($g['mediaMods'], 6),
        'probCambio' => $g['probCambio'] === null ? null : round($g['probCambio'], 8),
        'valor' => $lista($g['valor']),
        'valorBruto' => $lista($g['valorBruto']),
        'valorFinal' => $lista($g['valorFinal']),
        'total' => $lista($g['total']),
        'mods' => $lista($g['mods']),
        'maximo' => $lista($g['maximo']),
        'minimoDist' => $lista($g['minimo']),
        'caras' => array_map($lista, favor_mate_caras($m)),
    ];
}
