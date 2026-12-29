<?php
declare(strict_types=1);

/*
 * Diagnóstico de identidad de personajes (fase 2 del plan). SOLO LECTURA.
 *
 * Busca filas de Personaje que podrían ser el mismo personaje de la campaña
 * («gemelos» de Banca y Archivos, nombres escritos distinto…) y reúne, por
 * cada fila, todo lo que apunta a su ID: saldo, movimientos, inventario,
 * relaciones, misiones, ficha, Gremio y los JSON (compras, pedidos,
 * descuentos, crónicas).
 *
 * El parecido de nombres SOLO sirve para proponer pares al DM: nada se une
 * por nombre. La única escritura es la decisión del DM en
 * PersonajeFusionPropuesta (migración 002), en favor_identidad_guardar().
 * Los JSON se leen directamente (sin cargar los módulos, que podrían crear
 * archivos) y nunca se escriben.
 */

require_once __DIR__ . '/estado.php';

const FAVOR_IDENTIDAD_JSON = [
    'compras' => '/tiendas/compras.json',
    'pedidos' => '/tiendas/emporio/data/pedidos.json',
    'descuentos' => '/tiendas/descuentos.json',
    'cronicas' => '/cronicas/data/cronicas.json',
];

/** Nombre comparable: minúsculas, sin tildes, sin signos ni espacios repetidos. */
function favor_identidad_clave(string $v): string
{
    $v = favor_estado_clave($v);
    $v = strtr($v, ['à' => 'a', 'è' => 'e', 'ì' => 'i', 'ò' => 'o', 'ù' => 'u', 'ä' => 'a', 'ë' => 'e', 'ï' => 'i', 'â' => 'a', 'ê' => 'e', 'î' => 'i', 'ô' => 'o', 'û' => 'u', 'ç' => 'c']);
    $v = (string)preg_replace('/[^\p{L}\p{N}]+/u', ' ', $v);
    return trim((string)preg_replace('/\s+/', ' ', $v));
}

function favor_identidad_tipo_id(string $id): string
{
    if (str_starts_with($id, 'arch-')) return 'arch';
    if (str_starts_with($id, 'char-')) return 'char';
    if (preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i', $id)) return 'uuid';
    return 'otro';
}

function favor_identidad_tabla_existe(mysqli $db, string $tabla): bool
{
    static $cache = [];
    if (isset($cache[$tabla])) return $cache[$tabla];
    $stmt = $db->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? LIMIT 1');
    $stmt->bind_param('s', $tabla);
    $stmt->execute();
    $cache[$tabla] = (bool)$stmt->get_result()->fetch_row();
    $stmt->close();
    return $cache[$tabla];
}

/** [ID => n] para «SELECT col, COUNT(*) FROM tabla GROUP BY col». Vacío si falta la tabla. */
function favor_identidad_contar(mysqli $db, string $tabla, string $col): array
{
    if (!favor_identidad_tabla_existe($db, $tabla)) return [];
    $out = [];
    $res = $db->query("SELECT `$col` AS id, COUNT(*) AS n FROM `$tabla` WHERE `$col` IS NOT NULL GROUP BY `$col`");
    while ($r = $res->fetch_assoc()) $out[(string)$r['id']] = (int)$r['n'];
    $res->free();
    return $out;
}

function favor_identidad_json(string $clave): array
{
    $file = dirname(__DIR__) . FAVOR_IDENTIDAD_JSON[$clave];
    if (!is_file($file)) return [];
    $data = json_decode((string)@file_get_contents($file), true);
    return is_array($data) ? $data : [];
}

/** Referencias en los archivos JSON: [ID => ['compras' => n, 'pedidos' => n, 'descuentos' => n, 'cronicas' => n]]. */
function favor_identidad_refs_json(): array
{
    $out = [];
    $sumar = static function (string $id, string $donde) use (&$out): void {
        if ($id === '') return;
        $out[$id][$donde] = ($out[$id][$donde] ?? 0) + 1;
    };
    foreach (favor_identidad_json('compras') as $c) if (is_array($c)) $sumar((string)($c['characterId'] ?? ''), 'compras');
    foreach (favor_identidad_json('pedidos') as $o) if (is_array($o)) $sumar((string)($o['characterId'] ?? ''), 'pedidos');
    $desc = favor_identidad_json('descuentos');
    foreach ((array)($desc['used'] ?? []) as $lista) foreach ((array)$lista as $id => $_) $sumar((string)$id, 'descuentos');
    foreach ((array)($desc['log'] ?? []) as $l) if (is_array($l)) $sumar((string)($l['characterId'] ?? ''), 'descuentos');
    foreach ((array)(favor_identidad_json('cronicas')['events'] ?? []) as $e) {
        foreach ((array)($e['characters'] ?? []) as $c) if (is_array($c)) $sumar((string)($c['id'] ?? ''), 'cronicas');
    }
    return $out;
}

/** Tiendas en que cada personaje ya gastó su descuento: [ID => [tienda, …]]. */
function favor_identidad_descuentos_usados(): array
{
    $out = [];
    foreach ((array)(favor_identidad_json('descuentos')['used'] ?? []) as $tienda => $lista) {
        foreach ((array)$lista as $id => $_) $out[(string)$id][] = (string)$tienda;
    }
    return $out;
}

/** Ficha completa de cada personaje con todas sus referencias. [ID => fila] */
function favor_identidad_filas(mysqli $db): array
{
    $estados = favor_estado_todos($db);
    $rows = $db->query(
        'SELECT p.ID, p.Nombre, p.Jugador, p.JugadorOriginal, p.Activo, p.Platino, p.Oro, p.Plata, p.Cobre, '
        . 'j.Nombre AS JugadorNombre, jo.Nombre AS OriginalNombre, pp.NombreCompleto, pp.Estado, pp.Categoria, pp.Clase, pp.Nivel '
        . 'FROM Personaje p LEFT JOIN Jugador j ON j.ID = p.Jugador LEFT JOIN Jugador jo ON jo.ID = p.JugadorOriginal '
        . 'LEFT JOIN PersonajePerfil pp ON pp.ID = p.ID '
        . 'WHERE ' . favor_personaje_sql_vigente($db, 'p') . ' ORDER BY p.Nombre, p.ID' // las ya fusionadas no vuelven a salir
    )->fetch_all(MYSQLI_ASSOC);

    $cuentas = [
        'movimientos' => favor_identidad_contar($db, 'Movimiento', 'Personaje'),
        'objetos' => favor_identidad_contar($db, 'InventarioItem', 'PersonajeID'),
        'misiones' => favor_identidad_contar($db, 'MisionPersonaje', 'PersonajeID'),
        'pagos' => favor_identidad_contar($db, 'MisionPago', 'PersonajeID'),
        'ficha' => favor_identidad_contar($db, 'PersonajeFicha', 'PersonajeID'),
        'gremio' => [],
    ];
    foreach ([['GremioOferta', 'PersonajeID'], ['GremioRegistro', 'PersonajeID'], ['GremioAlmacen', 'ProcedenciaPersonaje']] as [$t, $c]) {
        foreach (favor_identidad_contar($db, $t, $c) as $id => $n) $cuentas['gremio'][$id] = ($cuentas['gremio'][$id] ?? 0) + $n;
    }
    $relaciones = [];
    if (favor_identidad_tabla_existe($db, 'PersonajeRelacion')) {
        $res = $db->query('SELECT PersonajeA, PersonajeB FROM PersonajeRelacion');
        while ($r = $res->fetch_row()) {
            $relaciones[(string)$r[0]][] = (string)$r[1];
            $relaciones[(string)$r[1]][] = (string)$r[0];
        }
        $res->free();
    }
    $json = favor_identidad_refs_json();

    $out = [];
    foreach ($rows as $r) {
        $id = (string)$r['ID'];
        $grupo = favor_estado_clave((string)$r['JugadorNombre']);
        $especial = in_array($grupo, FAVOR_ESTADO_GRUPOS, true);
        $refs = [
            'movimientos' => $cuentas['movimientos'][$id] ?? 0,
            'objetos' => $cuentas['objetos'][$id] ?? 0,
            'relaciones' => count($relaciones[$id] ?? []),
            'misiones' => $cuentas['misiones'][$id] ?? 0,
            'pagos' => $cuentas['pagos'][$id] ?? 0,
            'ficha' => $cuentas['ficha'][$id] ?? 0,
            'perfil' => $r['Estado'] !== null ? 1 : 0,
            'gremio' => $cuentas['gremio'][$id] ?? 0,
            'compras' => $json[$id]['compras'] ?? 0,
            'pedidos' => $json[$id]['pedidos'] ?? 0,
            'descuentos' => $json[$id]['descuentos'] ?? 0,
            'cronicas' => $json[$id]['cronicas'] ?? 0,
        ];
        $out[$id] = [
            'id' => $id,
            'tipoId' => favor_identidad_tipo_id($id),
            'nombre' => (string)$r['Nombre'],
            'nombreCompleto' => (string)($r['NombreCompleto'] ?? ''),
            'jugador' => (string)$r['Jugador'],
            'jugadorNombre' => (string)($r['JugadorNombre'] ?? ''),
            // Dueño real: si está en un grupo (Muertos, Fuera, NPC), el de JugadorOriginal ('' si no se sabe).
            'dueno' => !empty($estados[$id]['canonico']) ? $estados[$id]['duenoReal'] : ($especial ? (string)($r['JugadorOriginal'] ?? '') : (string)$r['Jugador']),
            'duenoNombre' => !empty($estados[$id]['canonico']) ? $estados[$id]['duenoNombre'] : ($especial ? (string)($r['OriginalNombre'] ?? '') : (string)($r['JugadorNombre'] ?? '')),
            'grupo' => $especial ? (string)$r['JugadorNombre'] : '',
            'enBanca' => (int)$r['Activo'] === 1,
            'estado' => (string)($estados[$id]['estado'] ?? ''),
            'npc' => (bool)($estados[$id]['npc'] ?? false),
            'clase' => trim((string)($r['Clase'] ?? '') . ((int)($r['Nivel'] ?? 0) > 0 ? ' ' . (int)$r['Nivel'] : '')),
            'saldo' => ['ppt' => (int)$r['Platino'], 'po' => (int)$r['Oro'], 'pl' => (int)$r['Plata'], 'pc' => (int)$r['Cobre']],
            'cobre' => (int)$r['Platino'] * 1000 + (int)$r['Oro'] * 100 + (int)$r['Plata'] * 10 + (int)$r['Cobre'],
            'refs' => $refs,
            'totalRefs' => array_sum($refs),
            'relacionadoCon' => $relaciones[$id] ?? [],
            'gemelos' => $estados[$id]['gemelos'] ?? [],
        ];
    }
    return $out;
}

/**
 * Pares sospechosos de ser el mismo personaje, cada uno con su motivo,
 * el ID que se propone conservar, los conflictos y la decisión del DM.
 */
function favor_identidad_pares(mysqli $db, ?array $filas = null): array
{
    $filas ??= favor_identidad_filas($db);
    $claves = [];
    foreach ($filas as $id => $f) {
        $claves[$id] = [
            'nombre' => favor_identidad_clave($f['nombre']),
            'completo' => favor_identidad_clave($f['nombreCompleto']),
        ];
    }
    $pares = [];
    $anotar = static function (string $a, string $b, string $motivo) use (&$pares): void {
        if ($a === $b) return;
        if (strcmp($a, $b) > 0) [$a, $b] = [$b, $a];
        $k = $a . "\n" . $b;
        $pares[$k] ??= ['a' => $a, 'b' => $b, 'motivos' => []];
        if (!in_array($motivo, $pares[$k]['motivos'], true)) $pares[$k]['motivos'][] = $motivo;
    };

    // 1. Mismo nombre (normalizado).
    $porNombre = [];
    foreach ($claves as $id => $c) if ($c['nombre'] !== '') $porNombre[$c['nombre']][] = $id;
    foreach ($porNombre as $ids) {
        if (count($ids) < 2 || count($ids) > 6) continue; // nombres genéricos repetidos muchas veces: no son pares
        for ($i = 0; $i < count($ids); $i++) for ($j = $i + 1; $j < count($ids); $j++) $anotar($ids[$i], $ids[$j], 'mismo nombre');
    }
    // 2. El nombre de una fila es el nombre completo de la otra, o su primera palabra.
    $porCompleto = [];
    foreach ($claves as $id => $c) {
        if ($c['completo'] === '') continue;
        $porCompleto[$c['completo']][] = $id;
        $primera = explode(' ', $c['completo'])[0];
        if (mb_strlen($primera) >= 3 && $primera !== $c['completo']) $porCompleto[$primera][] = $id;
    }
    foreach ($claves as $id => $c) {
        foreach ($porCompleto[$c['nombre']] ?? [] as $otro) {
            if ($otro !== $id && $claves[$otro]['nombre'] !== $c['nombre']) $anotar($id, $otro, 'nombre completo');
        }
    }
    // 3. Nombres casi iguales (una letra de diferencia, nombres de 5+ letras).
    $lista = array_filter($claves, static fn(array $c): bool => mb_strlen($c['nombre']) >= 5);
    $ids = array_keys($lista);
    for ($i = 0; $i < count($ids); $i++) {
        for ($j = $i + 1; $j < count($ids); $j++) {
            $x = $lista[$ids[$i]]['nombre'];
            $y = $lista[$ids[$j]]['nombre'];
            if ($x === $y || abs(strlen($x) - strlen($y)) > 2) continue;
            if (levenshtein($x, $y) === 1) $anotar($ids[$i], $ids[$j], 'nombre parecido');
        }
    }

    $decisiones = favor_identidad_decisiones($db);
    // 4. Pares que el DM marcó a mano (nombres que no se parecen, como «"Piedra"» y «Piedrita»).
    foreach ($decisiones as $k => $dec) {
        [$da, $db2] = explode("\n", $k, 2) + ['', ''];
        if (isset($filas[$da], $filas[$db2]) && !isset($pares[$k])) $anotar($da, $db2, 'marcado a mano');
    }
    $usados = favor_identidad_descuentos_usados();
    $out = [];
    foreach ($pares as $p) {
        $a = $filas[$p['a']];
        $b = $filas[$p['b']];
        // Pares de NPC con NPC de nombre repetido suelen ser distintos; se muestran igual, al final.
        $conservar = favor_identidad_proponer($a, $b);
        $dec = $decisiones[$p['a'] . "\n" . $p['b']] ?? null;
        $out[] = [
            'a' => $a,
            'b' => $b,
            'motivos' => $p['motivos'],
            'gemelosHoy' => in_array($b['id'], $a['gemelos'], true),
            'propuesta' => $conservar,
            'conflictos' => favor_identidad_conflictos($a, $b, $usados),
            'decision' => $dec,
        ];
    }
    // Primero los de mismo nombre y sin decidir; los NPC al final.
    usort($out, static function (array $x, array $y): int {
        $px = [(int)($x['a']['npc'] || $x['b']['npc']), (int)!in_array('mismo nombre', $x['motivos'], true), mb_strtolower($x['a']['nombre'])];
        $py = [(int)($y['a']['npc'] || $y['b']['npc']), (int)!in_array('mismo nombre', $y['motivos'], true), mb_strtolower($y['a']['nombre'])];
        return $px <=> $py;
    });
    return $out;
}

/** ID que se propone conservar: el que tiene más referencias; a igualdad, el que tiene expediente; luego el más antiguo de formato (char-). */
function favor_identidad_proponer(array $a, array $b): array
{
    $puntos = static fn(array $f): array => [$f['totalRefs'], $f['refs']['perfil'], $f['refs']['ficha'], $f['tipoId'] === 'char' ? 1 : 0];
    $gana = $puntos($a) >= $puntos($b) ? $a : $b;
    $pierde = $gana === $a ? $b : $a;
    $motivo = $gana['totalRefs'] !== $pierde['totalRefs']
        ? sprintf('tiene más referencias (%d frente a %d)', $gana['totalRefs'], $pierde['totalRefs'])
        : 'mismas referencias: se prefiere la que tiene expediente';
    return ['id' => $gana['id'], 'motivo' => $motivo];
}

/** Avisos que el DM debe revisar antes de unir dos filas. */
function favor_identidad_conflictos(array $a, array $b, array $descuentosUsados): array
{
    $c = [];
    if ($a['cobre'] !== 0 && $b['cobre'] !== 0) {
        $c[] = 'Las dos filas tienen saldo. Al unirlas NO se suman: tendrás que elegir cuál es el correcto.';
    }
    if ($a['dueno'] !== '' && $b['dueno'] !== '' && $a['dueno'] !== $b['dueno']) {
        $c[] = sprintf('Dueños distintos: %s / %s.', $a['duenoNombre'] ?: $a['dueno'], $b['duenoNombre'] ?: $b['dueno']);
    }
    if ($a['refs']['ficha'] && $b['refs']['ficha']) $c[] = 'Las dos tienen ficha importada: habrá que elegir una.';
    if ($a['refs']['perfil'] && $b['refs']['perfil']) $c[] = 'Las dos tienen expediente en Archivos: habrá que elegir uno.';
    if (in_array($b['id'], $a['relacionadoCon'], true)) $c[] = 'Hay una relación entre las dos filas (consigo mismo al unirlas).';
    $comunes = array_values(array_diff(array_intersect($a['relacionadoCon'], $b['relacionadoCon']), [$a['id'], $b['id']]));
    if ($comunes) $c[] = 'Las dos tienen relación con ' . count($comunes) . ' personaje(s) en común: se repetirían.';
    $tiendas = array_intersect($descuentosUsados[$a['id']] ?? [], $descuentosUsados[$b['id']] ?? []);
    if ($tiendas) $c[] = 'Las dos ya usaron el descuento en: ' . implode(', ', $tiendas) . '.';
    if ($a['estado'] !== '' && $b['estado'] !== '' && $a['estado'] !== $b['estado']) {
        $c[] = sprintf('Estados distintos: %s / %s.', $a['estado'], $b['estado']);
    }
    return $c;
}

/** Decisiones guardadas: ["A\nB" => fila]. Vacío si la migración 002 no está aplicada. */
function favor_identidad_decisiones(mysqli $db): array
{
    if (!favor_identidad_tabla_existe($db, 'PersonajeFusionPropuesta')) return [];
    $out = [];
    $res = $db->query('SELECT PersonajeA, PersonajeB, Decision, Conservar, Nota, Autor, Actualizado FROM PersonajeFusionPropuesta');
    while ($r = $res->fetch_assoc()) $out[$r['PersonajeA'] . "\n" . $r['PersonajeB']] = $r;
    $res->free();
    return $out;
}

function favor_identidad_puede_guardar(mysqli $db): bool
{
    return favor_identidad_tabla_existe($db, 'PersonajeFusionPropuesta');
}

/**
 * Guarda (o borra, con $decision = '') la decisión del DM sobre un par.
 * Única escritura del diagnóstico. No toca ningún personaje.
 */
function favor_identidad_guardar(mysqli $db, string $a, string $b, string $decision, string $conservar, string $nota, string $autor): void
{
    if (!favor_identidad_puede_guardar($db)) throw new RuntimeException('Primero aplica la migración 002 en Panel del DM → Migraciones.');
    if (strcmp($a, $b) > 0) [$a, $b] = [$b, $a];
    if ($a === $b) throw new RuntimeException('Par no válido.');
    $stmt = $db->prepare('SELECT COUNT(*) FROM Personaje WHERE ID IN (?,?)');
    $stmt->bind_param('ss', $a, $b);
    $stmt->execute();
    $n = (int)$stmt->get_result()->fetch_row()[0];
    $stmt->close();
    if ($n !== 2) throw new RuntimeException('Alguno de los dos personajes ya no existe.');

    if ($decision === '') {
        $stmt = $db->prepare('DELETE FROM PersonajeFusionPropuesta WHERE PersonajeA=? AND PersonajeB=?');
        $stmt->bind_param('ss', $a, $b);
        $stmt->execute();
        $stmt->close();
        return;
    }
    if (!in_array($decision, ['mismo', 'distintos'], true)) throw new RuntimeException('Decisión no válida.');
    $conservar = $decision === 'mismo' && in_array($conservar, [$a, $b], true) ? $conservar : null;
    $nota = mb_substr(trim($nota), 0, 500);
    $stmt = $db->prepare(
        'INSERT INTO PersonajeFusionPropuesta (PersonajeA, PersonajeB, Decision, Conservar, Nota, Autor) VALUES (?,?,?,?,?,?) '
        . 'ON DUPLICATE KEY UPDATE Decision=VALUES(Decision), Conservar=VALUES(Conservar), Nota=VALUES(Nota), Autor=VALUES(Autor)'
    );
    $stmt->bind_param('ssssss', $a, $b, $decision, $conservar, $nota, $autor);
    $stmt->execute();
    $stmt->close();
}

/** Celda CSV segura (evita que Excel ejecute fórmulas). */
function favor_identidad_csv_celda(string $v): string
{
    if ($v !== '' && in_array($v[0], ['=', '+', '-', '@', "\t", "\r"], true)) $v = "'" . $v;
    return $v;
}
