<?php
declare(strict_types=1);

/*
 * Archivo de Tiradas: historial de generaciones de estadísticas.
 *
 * Una fila de TiradaEstadistica (migración 012) = una generación completa de
 * seis valores, con sus dados originales, antes de bonos raciales, dotes u
 * objetos. La clave única (Fuente, OrigenID) hace que importar o sincronizar
 * varias veces no duplique nada; dos tiradas con los mismos números tienen
 * distinto OrigenID y siguen siendo dos filas.
 *
 * Fuentes conocidas (auditoría 2026-12-28):
 *   'tirada-diaria'  admin/data/tirada-diaria.json · método 4d6-menor-min8-reroll.
 *                    «historial» = tiradas terminadas; «usuarios[id].pendiente»
 *                    = tirada lanzada que aún espera la decisión del reroll.
 * No hay otras tiradas de estadísticas guardadas en el servidor (ver
 * docs/ARCHIVO-TIRADAS.md: Forja de Héroes y el historial de Dados viven en
 * el navegador de cada jugador; Discord solo recibe avisos).
 *
 * El dueño se fija con identificadores internos: Usuario.ID (guardado en la
 * tirada) → Usuario.Jugador. El nombre visible solo se guarda como dato
 * informativo. Si la cuenta o su jugador no existen, la fila queda en
 * Vinculo='revisar' para el panel de administración.
 *
 * La fuente original nunca se modifica.
 */

require_once __DIR__ . '/tirada-diaria.php';

const FAVOR_TIRADAS_FUENTE_DIARIA = 'tirada-diaria';
const FAVOR_TIRADAS_METODO_DIARIA = '4d6-menor-min8-reroll';
const FAVOR_TIRADAS_LOTE = 100;
const FAVOR_TIRADAS_DETALLE_MAX = 300;
/** Una sincronización «en curso» sin avance durante este tiempo se considera interrumpida. */
const FAVOR_TIRADAS_INTERRUMPIDA = 600;

/** Métodos conocidos: código estable → descripción para la interfaz. */
function favor_tiradas_metodos(): array
{
    return [
        FAVOR_TIRADAS_METODO_DIARIA => 'Tirada diaria: 4d6 sin el menor, mínimo 8, con un reroll opcional',
    ];
}

/** ¿Existe ya la tabla (migración 012 aplicada)? */
function favor_tiradas_lista(mysqli $db): bool
{
    static $cache = [];
    $k = spl_object_id($db);
    if (isset($cache[$k])) return $cache[$k];
    try {
        $res = $db->query("SHOW TABLES LIKE 'TiradaEstadistica'");
        return $cache[$k] = (bool)($res && $res->num_rows > 0);
    } catch (mysqli_sql_exception) {
        return $cache[$k] = false;
    }
}

/** Modificador 5e de un valor. */
function favor_tiradas_mod(int $v): int
{
    return (int)floor(($v - 10) / 2);
}

/** Suma, promedio, mayor, menor y modificadores de seis valores. */
function favor_tiradas_resumen(array $valores): array
{
    $valores = array_map('intval', array_values($valores));
    $mods = array_map('favor_tiradas_mod', $valores);
    return [
        'total' => array_sum($valores),
        'promedio' => round(array_sum($valores) / max(1, count($valores)), 2),
        'maximo' => $valores ? max($valores) : null,
        'minimo' => $valores ? min($valores) : null,
        'mods' => $mods,
        'sumaMods' => array_sum($mods),
    ];
}

/** Fecha ISO → 'Y-m-d H:i:s' UTC, o null si no se puede leer. */
function favor_tiradas_fecha_utc(mixed $iso): ?string
{
    if (!is_string($iso) || trim($iso) === '') return null;
    try {
        return (new DateTimeImmutable($iso))->setTimezone(new DateTimeZone('UTC'))->format('Y-m-d H:i:s');
    } catch (Throwable) {
        return null;
    }
}

/**
 * Convierte una tirada de admin/data/tirada-diaria.json en una fila.
 * No inventa nada: lo que falta queda NULL y se anota en 'problemas'.
 * Devuelve ['fila' => array|null, 'problemas' => string[], 'incompleta' => bool].
 * fila = null solo si no hay ni identificador original (no se puede guardar sin duplicar).
 */
function favor_tiradas_desde_diaria(array $t, string $estado): array
{
    $problemas = [];
    $origen = is_scalar($t['id'] ?? null) ? trim((string)$t['id']) : '';
    if ($origen === '' || strlen($origen) > 64) {
        return ['fila' => null, 'problemas' => ['Sin identificador original: no se puede importar sin riesgo de duplicarla.'], 'incompleta' => true];
    }

    // Seis valores con sus cuatro dados. Se recalcula cada uno para comprobar
    // que el valor guardado coincide con los dados (no se corrige: se avisa).
    $stats = [];
    $valores = [];
    $statsCrudos = is_array($t['stats'] ?? null) ? array_values($t['stats']) : [];
    if (count($statsCrudos) !== FAVOR_DIARIA_STATS) $problemas[] = 'Tiene ' . count($statsCrudos) . ' valores en vez de 6.';
    foreach ($statsCrudos as $i => $s) {
        if (!is_array($s)) { $problemas[] = 'El valor ' . ($i + 1) . ' no se puede leer.'; $valores[] = null; continue; }
        try {
            $calc = favor_diaria_calcular((array)($s['dados'] ?? []));
        } catch (Throwable $e) {
            $problemas[] = 'Valor ' . ($i + 1) . ': ' . $e->getMessage();
            $stats[] = $s;
            $valores[] = isset($s['valor']) && is_numeric($s['valor']) ? (int)$s['valor'] : null;
            continue;
        }
        if (isset($s['valor']) && (int)$s['valor'] !== $calc['valor']) {
            $problemas[] = 'Valor ' . ($i + 1) . ': guardado ' . (int)$s['valor'] . ', los dados dan ' . $calc['valor'] . ' (se conserva el guardado).';
            $calc['valor'] = (int)$s['valor'];
        }
        $stats[] = $calc;
        $valores[] = $calc['valor'];
    }

    $reroll = null;
    if (is_array($t['reroll'] ?? null)) {
        try {
            $reroll = favor_diaria_calcular((array)($t['reroll']['dados'] ?? []));
            if (isset($t['reroll']['valor']) && (int)$t['reroll']['valor'] !== $reroll['valor']) {
                $problemas[] = 'Reroll: guardado ' . (int)$t['reroll']['valor'] . ', los dados dan ' . $reroll['valor'] . '.';
                $reroll['valor'] = (int)$t['reroll']['valor'];
            }
        } catch (Throwable $e) {
            $problemas[] = 'Reroll: ' . $e->getMessage();
            $reroll = $t['reroll'];
        }
    } else {
        $problemas[] = 'Sin reroll guardado.';
    }

    // Valores finales: los de la decisión del jugador (completa) o los
    // originales sin reroll mientras está pendiente.
    $cambiado = null;
    if ($estado === 'completa') {
        $cambiado = array_key_exists('cambiado', $t) && $t['cambiado'] !== null ? (int)$t['cambiado'] : null;
        if ($cambiado !== null && ($cambiado < 0 || $cambiado >= FAVOR_DIARIA_STATS)) { $problemas[] = 'Índice de reroll fuera de rango.'; $cambiado = null; }
        if (is_array($t['finales'] ?? null) && count($t['finales']) === FAVOR_DIARIA_STATS) {
            $finales = array_map('intval', array_values($t['finales']));
            $esperado = $valores;
            if ($cambiado !== null && is_array($reroll) && isset($reroll['valor'])) $esperado[$cambiado] = (int)$reroll['valor'];
            if (!in_array(null, $esperado, true) && $esperado !== $finales) $problemas[] = 'Los valores finales no coinciden con los dados y el reroll (se conservan los guardados).';
            $valores = $finales;
        } else {
            $problemas[] = 'Sin valores finales guardados.';
        }
    }

    $lanzada = favor_tiradas_fecha_utc($t['lanzada'] ?? null);
    if ($lanzada === null) $problemas[] = 'Sin fecha y hora de lanzamiento.';
    $dia = is_string($t['fecha'] ?? null) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $t['fecha']) ? $t['fecha'] : null;
    if ($dia === null && $lanzada !== null) $dia = favor_diaria_fecha(strtotime($lanzada . ' UTC'));

    $completos = count($valores) === FAVOR_DIARIA_STATS && !in_array(null, $valores, true);
    $incompleta = !$completos || $lanzada === null || count($stats) !== FAVOR_DIARIA_STATS;
    $resumen = $completos ? favor_tiradas_resumen($valores) : null;
    $v = array_pad(array_slice($valores, 0, 6), 6, null);

    $usuario = isset($t['usuario']) && is_numeric($t['usuario']) && (int)$t['usuario'] > 0 ? (int)$t['usuario'] : null;
    if ($usuario === null) $problemas[] = 'Sin cuenta de usuario en el registro original.';

    return [
        'fila' => [
            'Fuente' => FAVOR_TIRADAS_FUENTE_DIARIA,
            'OrigenID' => $origen,
            'UsuarioID' => $usuario,
            'Metodo' => FAVOR_TIRADAS_METODO_DIARIA,
            'Estado' => $incompleta ? 'incompleta' : $estado,
            'LanzadaEn' => $lanzada,
            'ElegidaEn' => $estado === 'completa' ? favor_tiradas_fecha_utc($t['elegida'] ?? null) : null,
            'DiaChile' => $dia,
            'NombreVisible' => mb_substr(is_scalar($t['nombre'] ?? null) ? (string)$t['nombre'] : '', 0, 100),
            'Dados' => json_encode($stats, JSON_UNESCAPED_UNICODE),
            'Reroll' => $reroll === null ? null : json_encode($reroll, JSON_UNESCAPED_UNICODE),
            'Cambiado' => $cambiado,
            'V1' => $v[0], 'V2' => $v[1], 'V3' => $v[2], 'V4' => $v[3], 'V5' => $v[4], 'V6' => $v[5],
            'Total' => $resumen['total'] ?? null,
            'Promedio' => $resumen['promedio'] ?? null,
            'Maximo' => $resumen['maximo'] ?? null,
            'Minimo' => $resumen['minimo'] ?? null,
            'SumaMods' => $resumen['sumaMods'] ?? null,
            'Original' => json_encode($t, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ],
        'problemas' => $problemas,
        'incompleta' => $incompleta,
    ];
}

/** Dueño de una cuenta: ['jugador' => Jugador.ID|null, 'problema' => texto|null]. */
function favor_tiradas_dueno(mysqli $db, ?int $usuarioId): array
{
    static $cache = [];
    if ($usuarioId === null) return ['jugador' => null, 'problema' => 'Sin cuenta: no se sabe de quién es.'];
    if (array_key_exists($usuarioId, $cache)) return $cache[$usuarioId];
    $stmt = $db->prepare('SELECT u.Jugador, j.ID FROM Usuario u LEFT JOIN Jugador j ON j.ID = u.Jugador WHERE u.ID = ? LIMIT 1');
    $stmt->bind_param('i', $usuarioId);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_row();
    $stmt->close();
    if (!$row) return $cache[$usuarioId] = ['jugador' => null, 'problema' => 'La cuenta ' . $usuarioId . ' ya no existe.'];
    if ($row[1] === null) return $cache[$usuarioId] = ['jugador' => null, 'problema' => 'La cuenta ' . $usuarioId . ' apunta a un jugador que no existe (' . $row[0] . ').'];
    return $cache[$usuarioId] = ['jugador' => (string)$row[1], 'problema' => null];
}

/**
 * Guarda (o deja como está) una fila. Devuelve 'nueva', 'actualizada' o 'existente'.
 * - Nunca duplica: (Fuente, OrigenID) es único.
 * - Una fila 'pendiente' pasa a 'completa' cuando el jugador decide el reroll.
 * - Nunca pisa una vinculación hecha a mano por el admin.
 * Con $simular = true no escribe nada, solo dice qué haría.
 */
function favor_tiradas_guardar(mysqli $db, array $fila, bool $simular = false): string
{
    $dueno = favor_tiradas_dueno($db, $fila['UsuarioID']);
    $fila['JugadorID'] = $dueno['jugador'];
    $fila['Vinculo'] = $dueno['jugador'] === null ? 'revisar' : 'auto';
    $fila['Nota'] = mb_substr((string)($dueno['problema'] ?? ''), 0, 255);

    $stmt = $db->prepare('SELECT ID, Estado FROM TiradaEstadistica WHERE Fuente = ? AND OrigenID = ? LIMIT 1');
    $stmt->bind_param('ss', $fila['Fuente'], $fila['OrigenID']);
    $stmt->execute();
    $prev = $stmt->get_result()->fetch_assoc();
    $stmt->close();

    if ($prev) {
        $mejora = $prev['Estado'] === 'pendiente' && $fila['Estado'] === 'completa';
        if (!$mejora) return 'existente';
        if ($simular) return 'actualizada';
        $stmt = $db->prepare('UPDATE TiradaEstadistica SET Estado=?, ElegidaEn=?, Cambiado=?, V1=?, V2=?, V3=?, V4=?, V5=?, V6=?, Total=?, Promedio=?, Maximo=?, Minimo=?, SumaMods=?, Original=? WHERE ID=? AND Estado=\'pendiente\'');
        $id = (int)$prev['ID'];
        $stmt->bind_param('ssiiiiiiiidiiisi', $fila['Estado'], $fila['ElegidaEn'], $fila['Cambiado'], $fila['V1'], $fila['V2'], $fila['V3'], $fila['V4'], $fila['V5'], $fila['V6'], $fila['Total'], $fila['Promedio'], $fila['Maximo'], $fila['Minimo'], $fila['SumaMods'], $fila['Original'], $id);
        $stmt->execute();
        $n = $stmt->affected_rows;
        $stmt->close();
        return $n > 0 ? 'actualizada' : 'existente';
    }
    if ($simular) return 'nueva';

    $cols = ['Fuente', 'OrigenID', 'UsuarioID', 'JugadorID', 'Metodo', 'Estado', 'Vinculo', 'LanzadaEn', 'ElegidaEn', 'DiaChile', 'NombreVisible', 'Dados', 'Reroll', 'Cambiado', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'Total', 'Promedio', 'Maximo', 'Minimo', 'SumaMods', 'Original', 'Nota'];
    $tipos = 'ssissssssssssiiiiiiiidiiiss';
    $vals = array_map(static fn(string $c) => $fila[$c] ?? null, $cols);
    // INSERT IGNORE: si otra petición la guardó un instante antes, no se duplica.
    $stmt = $db->prepare('INSERT IGNORE INTO TiradaEstadistica (' . implode(',', $cols) . ') VALUES (' . implode(',', array_fill(0, count($cols), '?')) . ')');
    $stmt->bind_param($tipos, ...$vals);
    $stmt->execute();
    $n = $stmt->affected_rows;
    $stmt->close();
    return $n > 0 ? 'nueva' : 'existente';
}

/**
 * Registro automático al momento de tirar (lo llama rolldice/diaria.php).
 * Nunca rompe la tirada: si la base falla o falta la migración, devuelve
 * false y la tirada se recupera en la próxima sincronización desde el JSON.
 */
function favor_tiradas_registrar_diaria(array $tirada, string $estado): bool
{
    try {
        $db = favor_db();
        if (!favor_tiradas_lista($db)) return false;
        $r = favor_tiradas_desde_diaria($tirada, $estado);
        if ($r['fila'] === null) return false;
        favor_tiradas_guardar($db, $r['fila']);
        return true;
    } catch (Throwable $e) {
        error_log('Archivo de Tiradas (registro automático): ' . $e->getMessage());
        return false;
    }
}

/**
 * Todas las tiradas de la fuente diaria, en un orden estable (más antigua
 * primero), cada una como ['estado' => 'completa'|'pendiente', 'tirada' => array, 'donde' => texto].
 * Una tirada que aparece en el historial ya no está pendiente.
 */
function favor_tiradas_fuente_diaria(string $file = FAVOR_DIARIA_FILE): array
{
    if (!is_file($file)) return [];
    $raw = json_decode((string)@file_get_contents($file), true);
    if (!is_array($raw)) throw new RuntimeException('No se puede leer ' . basename($file) . ' (JSON dañado).');
    $out = [];
    $vistos = [];
    foreach ((array)($raw['historial'] ?? []) as $i => $t) {
        if (!is_array($t)) { $out[] = ['estado' => 'completa', 'tirada' => [], 'donde' => 'historial[' . $i . ']']; continue; }
        $out[] = ['estado' => 'completa', 'tirada' => $t, 'donde' => 'historial[' . $i . ']'];
        if (isset($t['id'])) $vistos[(string)$t['id']] = true;
    }
    foreach ((array)($raw['usuarios'] ?? []) as $uid => $u) {
        $p = is_array($u) ? ($u['pendiente'] ?? null) : null;
        if (!is_array($p) || isset($vistos[(string)($p['id'] ?? '')])) continue;
        if (!isset($p['usuario'])) $p['usuario'] = $uid; // la clave del bloque ES la cuenta
        $out[] = ['estado' => 'pendiente', 'tirada' => $p, 'donde' => 'usuarios[' . $uid . '].pendiente'];
    }
    usort($out, static function (array $a, array $b): int {
        return [(string)($a['tirada']['lanzada'] ?? ''), (string)($a['tirada']['id'] ?? '')] <=> [(string)($b['tirada']['lanzada'] ?? ''), (string)($b['tirada']['id'] ?? '')];
    });
    return $out;
}

/** Inicia una ejecución del importador. $modo: 'simulacion' | 'recuperacion' | 'sincronizacion'. */
function favor_tiradas_iniciar(mysqli $db, string $modo, string $autor, int $total): int
{
    $stmt = $db->prepare('INSERT INTO TiradaSincronizacion (Modo, Autor, TotalFuente, Detalle) VALUES (?, ?, ?, \'[]\')');
    $stmt->bind_param('ssi', $modo, $autor, $total);
    $stmt->execute();
    $id = (int)$db->insert_id;
    $stmt->close();
    return $id;
}

function favor_tiradas_ejecucion(mysqli $db, int $id): ?array
{
    $stmt = $db->prepare('SELECT * FROM TiradaSincronizacion WHERE ID = ? LIMIT 1');
    $stmt->bind_param('i', $id);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc() ?: null;
    $stmt->close();
    return $row;
}

/**
 * Procesa un lote de la ejecución $id desde su avance guardado. Cada fila se
 * guarda por separado (idempotente), así que un corte a mitad no deja nada a
 * medias: al reanudar se sigue desde el avance y lo ya guardado se ve como
 * «existente». Devuelve la ejecución actualizada.
 */
function favor_tiradas_lote(mysqli $db, int $id, int $lote = FAVOR_TIRADAS_LOTE, string $file = FAVOR_DIARIA_FILE): array
{
    $run = favor_tiradas_ejecucion($db, $id);
    if (!$run) throw new RuntimeException('Esa ejecución no existe.');
    if ($run['Estado'] === 'terminada') return $run;
    $simular = $run['Modo'] === 'simulacion';
    $fuente = favor_tiradas_fuente_diaria($file);
    $desde = (int)$run['Avance'];
    $c = ['Encontrados' => 0, 'Importados' => 0, 'Actualizados' => 0, 'Existentes' => 0, 'Ambiguos' => 0, 'Incompletos' => 0, 'Errores' => 0];
    $detalle = json_decode((string)$run['Detalle'], true) ?: [];
    $anota = static function (string $tipo, string $donde, string $texto) use (&$detalle): void {
        if (count($detalle) < FAVOR_TIRADAS_DETALLE_MAX) $detalle[] = ['tipo' => $tipo, 'donde' => $donde, 'texto' => $texto];
    };

    $parte = array_slice($fuente, $desde, max(1, $lote));
    foreach ($parte as $e) {
        $c['Encontrados']++;
        try {
            $r = favor_tiradas_desde_diaria($e['tirada'], $e['estado']);
            if ($r['fila'] === null) { $c['Incompletos']++; $anota('incompleta', $e['donde'], implode(' ', $r['problemas'])); continue; }
            $res = favor_tiradas_guardar($db, $r['fila'], $simular);
            if ($res === 'nueva') $c['Importados']++;
            elseif ($res === 'actualizada') $c['Actualizados']++;
            else $c['Existentes']++;
            if ($res !== 'existente') {
                if ($r['incompleta']) { $c['Incompletos']++; $anota('incompleta', $e['donde'] . ' · ' . $r['fila']['OrigenID'], implode(' ', $r['problemas'])); }
                elseif ($r['problemas']) $anota('aviso', $e['donde'] . ' · ' . $r['fila']['OrigenID'], implode(' ', $r['problemas']));
                $dueno = favor_tiradas_dueno($db, $r['fila']['UsuarioID']);
                if ($dueno['jugador'] === null) { $c['Ambiguos']++; $anota('sin-dueno', $e['donde'] . ' · ' . $r['fila']['OrigenID'], (string)$dueno['problema']); }
            }
        } catch (Throwable $ex) {
            $c['Errores']++;
            $anota('error', $e['donde'], $ex->getMessage());
        }
    }
    $avance = $desde + count($parte);
    $fin = $avance >= count($fuente);
    $estado = $fin ? 'terminada' : 'en-curso';
    $json = json_encode($detalle, JSON_UNESCAPED_UNICODE);
    $total = count($fuente);
    $stmt = $db->prepare('UPDATE TiradaSincronizacion SET Avance=?, TotalFuente=?, Estado=?, Fin=IF(?=1, NOW(), NULL), Actualizado=NOW(),
        Encontrados=Encontrados+?, Importados=Importados+?, Actualizados=Actualizados+?, Existentes=Existentes+?,
        Ambiguos=Ambiguos+?, Incompletos=Incompletos+?, Errores=Errores+?, Detalle=? WHERE ID=?');
    $finInt = $fin ? 1 : 0;
    $stmt->bind_param('iisiiiiiiiisi', $avance, $total, $estado, $finInt, $c['Encontrados'], $c['Importados'], $c['Actualizados'], $c['Existentes'], $c['Ambiguos'], $c['Incompletos'], $c['Errores'], $json, $id);
    $stmt->execute();
    $stmt->close();
    return favor_tiradas_ejecucion($db, $id) ?? $run;
}

/** Ejecuta entera una sincronización (línea de comandos y pruebas). */
function favor_tiradas_sincronizar(mysqli $db, string $modo, string $autor, string $file = FAVOR_DIARIA_FILE, int $lote = FAVOR_TIRADAS_LOTE): array
{
    $id = favor_tiradas_iniciar($db, $modo, $autor, count(favor_tiradas_fuente_diaria($file)));
    do {
        $run = favor_tiradas_lote($db, $id, $lote, $file);
    } while ($run['Estado'] !== 'terminada');
    return $run;
}

/** Cuántas tiradas de la fuente aún no están en el Archivo (o siguen pendientes allí pero ya se decidieron). */
function favor_tiradas_sin_sincronizar(mysqli $db, string $file = FAVOR_DIARIA_FILE): int
{
    $en = [];
    $res = $db->query("SELECT OrigenID, Estado FROM TiradaEstadistica WHERE Fuente='" . FAVOR_TIRADAS_FUENTE_DIARIA . "'");
    while ($r = $res->fetch_row()) $en[(string)$r[0]] = (string)$r[1];
    $n = 0;
    foreach (favor_tiradas_fuente_diaria($file) as $e) {
        $oid = (string)($e['tirada']['id'] ?? '');
        if ($oid === '') continue;
        if (!isset($en[$oid]) || ($en[$oid] === 'pendiente' && $e['estado'] === 'completa')) $n++;
    }
    return $n;
}

/** Ejecuciones «en curso» que llevan tiempo sin avanzar pasan a «interrumpida» (se pueden reanudar). */
function favor_tiradas_marcar_interrumpidas(mysqli $db): void
{
    $seg = FAVOR_TIRADAS_INTERRUMPIDA;
    $db->query("UPDATE TiradaSincronizacion SET Estado='interrumpida' WHERE Estado='en-curso' AND Actualizado < NOW() - INTERVAL $seg SECOND");
}

/**
 * Corrige a mano el dueño (y opcionalmente el personaje) de una fila.
 * El dueño sale de la cuenta elegida (Usuario.ID → Jugador). Queda Vinculo='manual'
 * y ninguna sincronización posterior lo cambia.
 */
function favor_tiradas_vincular(mysqli $db, int $filaId, int $usuarioId, string $personajeId, string $autor): array
{
    $dueno = favor_tiradas_dueno($db, $usuarioId);
    if ($dueno['jugador'] === null) throw new RuntimeException((string)$dueno['problema']);
    $pid = null;
    $aviso = '';
    if (trim($personajeId) !== '') {
        require_once __DIR__ . '/personaje.php';
        $p = favor_personaje_obtener($db, $personajeId);
        if (!$p) throw new RuntimeException('Ese personaje no existe.');
        $pid = (string)$p['ID'];
        $real = (string)(($p['JugadorOriginal'] ?? '') !== '' ? $p['JugadorOriginal'] : $p['Jugador']);
        if ($real !== $dueno['jugador']) $aviso = 'Ojo: ese personaje es de otro jugador (' . $real . ').';
    }
    $nota = mb_substr('Vinculada a mano por ' . $autor . ' el ' . gmdate('Y-m-d') . '.' . ($aviso !== '' ? ' ' . $aviso : ''), 0, 255);
    $stmt = $db->prepare("UPDATE TiradaEstadistica SET UsuarioID=?, JugadorID=?, PersonajeID=?, Vinculo='manual', Nota=? WHERE ID=?");
    $stmt->bind_param('isssi', $usuarioId, $dueno['jugador'], $pid, $nota, $filaId);
    $stmt->execute();
    $n = $stmt->affected_rows;
    $stmt->close();
    if ($n < 0) throw new RuntimeException('No se pudo guardar.');
    return ['ok' => true, 'aviso' => $aviso];
}
