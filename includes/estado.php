<?php
declare(strict_types=1);

require_once __DIR__ . '/personaje.php';

require_once __DIR__ . '/auth.php';

/*
 * Estado del personaje (Activo, Retirado, Muerto…) igual en toda la web.
 *
 * Cada sección lo guardaba a su manera:
 *  - Banca: mueve al personaje al «jugador» especial Muertos o Personajes Fuera.
 *  - Archivos: PersonajePerfil.Estado, a menudo en una ficha aparte (arch-…)
 *    con el mismo nombre que el personaje de la Banca.
 *  - Inventario y Relaciones: solo miraban Personaje.Activo.
 *
 * Desde ahora manda Archivos (PersonajePerfil.Estado). Al cambiarlo en Archivos
 * se coloca igual en la Banca, y al moverlo en la Banca se anota en Archivos.
 * Las fichas «gemelas» se reconocen por el mismo nombre, solo si no hay dudas.
 * Al mandar un personaje a Muertos o Personajes Fuera se recuerda su dueño
 * (Personaje.JugadorOriginal) para poder devolverlo si vuelve a estar activo.
 */

const FAVOR_ESTADOS = [
    'Activo' => ['color' => '#6d9f4a', 'icono' => '●'],
    'Retirado' => ['color' => '#b08a4a', 'icono' => '◐'],
    'Desaparecido' => ['color' => '#7d8fa8', 'icono' => '?'],
    'Schrödinger' => ['color' => '#9a7ac0', 'icono' => '◇'],
    'Muerto' => ['color' => '#b0504a', 'icono' => '✝'],
];
const FAVOR_ESTADO_GRUPO_MUERTOS = 'muertos';
const FAVOR_ESTADO_GRUPOS_FUERA = ['personajes fuera', 'retirados'];
const FAVOR_ESTADO_GRUPOS = ['npc', 'npcs', 'muertos', 'personajes fuera', 'retirados'];

function favor_estado_clave(string $v): string
{
    $v = mb_strtolower(trim($v), 'UTF-8');
    return strtr($v, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ö' => 'o', 'ü' => 'u', 'ñ' => 'n']);
}

/** «muerta», «RETIRADO», «schrodinger» → nombre canónico ('' si no se reconoce). */
function favor_estado_normalizar(?string $estado): string
{
    $k = favor_estado_clave((string)$estado);
    if ($k === '') return '';
    if (str_starts_with($k, 'activ')) return 'Activo';
    if (str_starts_with($k, 'retir') || $k === 'fuera') return 'Retirado';
    if (str_starts_with($k, 'muert') || str_starts_with($k, 'fallec')) return 'Muerto';
    if (str_starts_with($k, 'desapare')) return 'Desaparecido';
    if (str_starts_with($k, 'schr')) return 'Schrödinger';
    return '';
}

/** Estado que se deduce de dónde está el personaje en la Banca. */
function favor_estado_banca(string $jugadorNombre, int $activo): string
{
    $g = favor_estado_clave($jugadorNombre);
    if ($g === FAVOR_ESTADO_GRUPO_MUERTOS) return 'Muerto';
    if (in_array($g, FAVOR_ESTADO_GRUPOS_FUERA, true)) return 'Retirado';
    return $activo === 1 ? 'Activo' : 'Retirado';
}

function favor_estado_ensure(mysqli $db): void
{
    // Fase 1: la estructura la crea instalar/migraciones/001-esquema-inicial.php
    // (Panel del DM → Migraciones). Las visitas ya no crean ni alteran tablas.
}

/** Fase 5 (transición): propietario y estado canónicos, grupo bancario compatible. */
function favor_estado_v5(mysqli $db): bool
{
    return favor_esquema_version($db) >= 5;
}

/** No deduce propietarios a partir de nombres de personajes. */
function favor_estado_identidad_legacy(array $r): array
{
    $grupo = favor_estado_clave((string)($r['JugadorNombre'] ?? ''));
    $especial = in_array($grupo, FAVOR_ESTADO_GRUPOS, true);
    $original = favor_estado_clave((string)($r['OriginalNombre'] ?? ''));
    $dueno = !$especial && $grupo !== '' ? (string)$r['Jugador'] :
        ($original !== '' && !in_array($original, FAVOR_ESTADO_GRUPOS, true) ? (string)($r['JugadorOriginal'] ?? '') : '');
    $tipo = in_array($grupo, ['npc', 'npcs'], true) || favor_estado_clave((string)($r['Categoria'] ?? '')) === 'npc' ? 'NPC' : 'PJ';
    $estado = favor_estado_normalizar($r['EstadoPerfil'] ?? '');
    if ($estado === '') $estado = favor_estado_banca((string)($r['JugadorNombre'] ?? ''), (int)$r['Activo']);
    return ['dueno' => $dueno, 'estado' => $estado, 'tipo' => $tipo];
}

function favor_estado_fila_v5(mysqli $db, string $id, bool $bloquear = false): ?array
{
    $st = $db->prepare('SELECT p.ID,p.Jugador,p.JugadorOriginal,p.Activo,p.Estado,p.Tipo,p.DuenoReal,p.FusionadoEn,j.Nombre AS JugadorNombre,jo.Nombre AS OriginalNombre,pp.Estado AS EstadoPerfil,pp.Categoria FROM Personaje p LEFT JOIN Jugador j ON j.ID=p.Jugador LEFT JOIN Jugador jo ON jo.ID=p.JugadorOriginal LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID WHERE p.ID=? LIMIT 1' . ($bloquear ? ' FOR UPDATE' : ''));
    $st->bind_param('s', $id); $st->execute();
    $r = $st->get_result()->fetch_assoc(); $st->close();
    return $r ?: null;
}

/** Inicialización / reconciliación explícita de una fila (creación y diario de fusiones). */
function favor_estado_refrescar_identidad(mysqli $db, string $id, bool $desdeLegacy = false): void
{
    if (!favor_estado_v5($db)) return;
    $r = favor_estado_fila_v5($db, $id, true);
    if (!$r) return;
    $v = favor_estado_identidad_legacy($r);
    if ($desdeLegacy && favor_estado_normalizar($r['EstadoPerfil'] ?? '') === '') {
        $anterior = favor_estado_normalizar($r['Estado'] ?? '');
        if ($anterior !== '' && favor_estado_lugar($anterior) === favor_estado_lugar($v['estado'])) $v['estado'] = $anterior;
    }
    if (!$desdeLegacy) {
        $v['dueno'] = (string)($r['DuenoReal'] ?? $v['dueno']);
        $v['estado'] = favor_estado_normalizar($r['Estado'] ?? '') ?: $v['estado'];
        $v['tipo'] = (string)($r['Tipo'] ?? $v['tipo']);
    }
    $dueno = $v['dueno'] !== '' ? $v['dueno'] : null;
    $st = $db->prepare('UPDATE Personaje SET DuenoReal=?,Estado=?,Tipo=? WHERE ID=?');
    $st->bind_param('ssss', $dueno, $v['estado'], $v['tipo'], $id); $st->execute(); $st->close();
}

/** Guarda estado y su copia antigua sin cambiar el dueño real. El llamante abre la transacción. */
function favor_estado_aplicar_v5(mysqli $db, string $id, string $estado, ?string $tipoExplicito = null): string
{
    $id = favor_personaje_resolver($db, $id);
    $r = favor_estado_fila_v5($db, $id, true);
    if (!$r || $r['FusionadoEn'] !== null) throw new RuntimeException('Personaje no encontrado.');
    $v = favor_estado_identidad_legacy($r);
    $owner = (string)($r['DuenoReal'] ?? $v['dueno']);
    $tipo = $tipoExplicito ?? (string)($r['Tipo'] ?? $v['tipo']);
    // El grupo NPC histórico sigue protegido por las reglas de Banca.
    if (in_array(favor_estado_clave((string)$r['JugadorNombre']), ['npc','npcs'], true)) $tipo = 'NPC';
    $visible = (int)$r['Activo'];
    $grupo = (string)$r['Jugador'];
    $original = $r['JugadorOriginal'];
    $nota = '';
    if ($tipo !== 'NPC') {
        if ($estado === 'Activo') {
            if ($owner === '') throw new RuntimeException('El personaje no tiene propietario real registrado. No se puede reactivar sin comprobarlo.');
            $grupo = $owner; $original = null; $visible = 1;
        } elseif ($visible === 1) {
            $g = favor_estado_grupo_id($db, favor_estado_lugar($estado));
            if ($g === '') throw new RuntimeException('Falta el grupo bancario correspondiente. No se cambió el estado.');
            $grupo = $g; $original = $owner !== '' ? $owner : null;
        }
    }
    $ownerDb = $owner !== '' ? $owner : null;
    $st = $db->prepare('UPDATE Personaje SET Estado=?,Tipo=?,DuenoReal=?,Jugador=?,JugadorOriginal=?,Activo=? WHERE ID=?');
    $st->bind_param('sssssis', $estado, $tipo, $ownerDb, $grupo, $original, $visible, $id); $st->execute(); $st->close();
    $categoria = $tipo === 'NPC' ? 'NPC' : 'Personaje';
    $st = $db->prepare('UPDATE PersonajePerfil SET Estado=?,Categoria=? WHERE ID=?');
    $st->bind_param('sss', $estado, $categoria, $id); $st->execute(); $st->close();
    return $nota;
}

/**
 * Todos los personajes con su estado unificado:
 * id => [id, nombre, jugador, jugadorNombre, enBanca, estadoBanca, estadoArchivos, estado, gemelos[]].
 */
function favor_estado_todos(mysqli $db): array
{
    favor_estado_ensure($db);
    $v5 = favor_estado_v5($db);
    $extra = $v5 ? ', p.Estado AS EstadoCanonico, p.Tipo, p.DuenoReal, jd.Nombre AS DuenoNombre ' : ' ';
    $join = $v5 ? ' LEFT JOIN Jugador jd ON jd.ID=p.DuenoReal ' : ' ';
    $rows = $db->query(
        'SELECT p.ID, p.Nombre, p.Jugador, p.Activo, p.JugadorOriginal, j.Nombre AS JugadorNombre, pp.Estado, pp.Categoria ' . $extra
        . 'FROM Personaje p LEFT JOIN Jugador j ON j.ID = p.Jugador LEFT JOIN PersonajePerfil pp ON pp.ID = p.ID ' . $join
        . 'WHERE ' . favor_personaje_sql_vigente($db, 'p') // una fila fusionada (fase 4) ya no cuenta
    )->fetch_all(MYSQLI_ASSOC);

    $out = [];
    $byName = [];
    foreach ($rows as $r) {
        $grupo = favor_estado_clave((string)$r['JugadorNombre']);
        $npc = in_array($grupo, ['npc', 'npcs'], true) || favor_estado_clave((string)$r['Categoria']) === 'npc';
        if ($v5 && $r['Tipo'] !== null) $npc = $r['Tipo'] === 'NPC';
        $enBanca = (int)$r['Activo'] === 1;
        $id = (string)$r['ID'];
        $out[$id] = [
            'id' => $id,
            'nombre' => (string)$r['Nombre'],
            'jugador' => (string)$r['Jugador'],
            'jugadorNombre' => (string)$r['JugadorNombre'],
            'jugadorOriginal' => (string)($r['JugadorOriginal'] ?? ''),
            'especial' => in_array($grupo, FAVOR_ESTADO_GRUPOS, true),
            'npc' => $npc,
            'enBanca' => $enBanca,
            'estadoBanca' => $enBanca ? favor_estado_banca((string)$r['JugadorNombre'], 1) : '',
            'estadoArchivos' => favor_estado_normalizar($r['Estado'] ?? ''),
            'tienePerfil' => $r['Estado'] !== null,
            'gemelos' => [],
            'duenoReal' => $v5 ? (string)($r['DuenoReal'] ?? '') : '',
            'duenoNombre' => $v5 ? (string)($r['DuenoNombre'] ?? '') : '',
            'estadoCanonico' => $v5 ? favor_estado_normalizar($r['EstadoCanonico'] ?? '') : '',
            'canonico' => $v5,
        ];
        if (!$v5 && !$npc) $byName[favor_estado_clave((string)$r['Nombre'])][] = $id;
    }
    // Gemelos: una ficha de la Banca y una de Archivos con el mismo nombre.
    foreach ($byName as $ids) {
        if (count($ids) < 2) continue;
        $banca = array_values(array_filter($ids, static fn(string $id): bool => $out[$id]['enBanca']));
        $archivo = array_values(array_filter($ids, static fn(string $id): bool => !$out[$id]['enBanca'] && $out[$id]['tienePerfil']));
        if (count($banca) !== 1 || count($archivo) !== 1) continue; // nombre repetido: no adivinamos
        $out[$banca[0]]['gemelos'][] = $archivo[0];
        $out[$archivo[0]]['gemelos'][] = $banca[0];
    }
    foreach ($out as $id => &$c) {
        $archivos = $c['estadoArchivos'];
        foreach ($c['gemelos'] as $g) if ($archivos === '') $archivos = $out[$g]['estadoArchivos'];
        $banca = $c['estadoBanca'];
        foreach ($c['gemelos'] as $g) if ($banca === '') $banca = $out[$g]['estadoBanca'];
        $c['estadoArchivos'] = $archivos;
        $c['estadoBanca'] = $banca;
        // Manda Archivos; si no tiene ficha, la Banca; si no está en ninguna, Retirado.
        $c['estado'] = $c['estadoCanonico'] ?: ($archivos !== '' ? $archivos : ($banca !== '' ? $banca : 'Retirado'));
        if ($v5) $archivos = $c['estado'];
        // Retirado, Desaparecido y Schrödinger viven juntos en Personajes Fuera.
        // Fuera de la Banca (archivado) vale para cualquier estado menos Activo.
        $c['coincide'] = $c['npc'] || $archivos === ''
            || ($banca === '' ? $archivos !== 'Activo' : favor_estado_lugar($archivos) === favor_estado_lugar($banca));
    }
    unset($c);
    return $out;
}

/** Dónde va en la Banca: 'activo', 'muertos' o 'fuera'. */
function favor_estado_lugar(string $estado): string
{
    return match ($estado) {
        'Activo' => 'activo',
        'Muerto' => 'muertos',
        default => 'fuera',
    };
}

/** ID del «jugador» especial de la Banca ('' si no existe). */
function favor_estado_grupo_id(mysqli $db, string $lugar): string
{
    $wanted = $lugar === 'muertos' ? [FAVOR_ESTADO_GRUPO_MUERTOS] : FAVOR_ESTADO_GRUPOS_FUERA;
    foreach ($db->query('SELECT ID, Nombre FROM Jugador ORDER BY Activo DESC, Orden')->fetch_all(MYSQLI_ASSOC) as $j) {
        if (in_array(favor_estado_clave((string)$j['Nombre']), $wanted, true)) return (string)$j['ID'];
    }
    return '';
}

/**
 * Pone $estado a un personaje y a su gemelo: en Archivos (si tiene ficha) y en
 * la Banca (lo mueve a Muertos, a Personajes Fuera o de vuelta a su jugador).
 * Devuelve un aviso con lo que hizo o no pudo hacer.
 */
function favor_estado_aplicar(mysqli $db, string $id, string $estado): string
{
    $estado = favor_estado_normalizar($estado);
    if ($estado === '') throw new RuntimeException('Estado no válido.');
    if (favor_estado_v5($db)) {
        $db->begin_transaction();
        try { $note = favor_estado_aplicar_v5($db, $id, $estado); $db->commit(); return $note; }
        catch (Throwable $e) { $db->rollback(); throw $e; }
    }
    $todos = favor_estado_todos($db);
    if (!isset($todos[$id])) throw new RuntimeException('Personaje no encontrado.');
    $ids = array_merge([$id], $todos[$id]['gemelos']);
    $notes = [];

    $st = $db->prepare('UPDATE PersonajePerfil SET Estado=? WHERE ID=?');
    foreach ($ids as $cid) {
        if (!$todos[$cid]['tienePerfil']) continue;
        $st->bind_param('ss', $estado, $cid);
        $st->execute();
    }
    $st->close();

    // Una ficha archivada sin gemelo en la Banca vuelve a la Banca si pasa a Activo.
    if (!$todos[$id]['gemelos'] && !$todos[$id]['npc'] && !$todos[$id]['enBanca'] && $estado === 'Activo') {
        $st = $db->prepare('UPDATE Personaje SET Activo=1 WHERE ID=?');
        $st->bind_param('s', $id);
        $st->execute();
        $st->close();
        return '';
    }

    foreach ($ids as $cid) {
        $c = $todos[$cid];
        if (!$c['enBanca'] || $c['npc']) continue;
        $lugar = favor_estado_lugar($estado);
        if (favor_estado_lugar($c['estadoBanca'] ?: 'Activo') === $lugar && !($lugar === 'activo' && $c['especial'])) continue;
        if ($lugar === 'activo') {
            $owner = $c['jugadorOriginal'];
            foreach ($c['gemelos'] as $g) if ($owner === '' && !$todos[$g]['especial']) $owner = $todos[$g]['jugador'];
            if ($owner === '') {
                $notes[] = 'No sé de qué jugador es ' . $c['nombre'] . ': muévelo en la Banca.';
                continue;
            }
            $st = $db->prepare('UPDATE Personaje SET Jugador=?, JugadorOriginal=NULL WHERE ID=?');
            $st->bind_param('ss', $owner, $cid);
        } else {
            $grupo = favor_estado_grupo_id($db, $lugar);
            if ($grupo === '') {
                $notes[] = 'Falta el grupo «' . ($lugar === 'muertos' ? 'Muertos' : 'Personajes Fuera') . '» en la Banca.';
                continue;
            }
            $original = $c['especial'] ? ($c['jugadorOriginal'] ?: null) : $c['jugador'];
            $st = $db->prepare('UPDATE Personaje SET Jugador=?, JugadorOriginal=? WHERE ID=?');
            $st->bind_param('sss', $grupo, $original, $cid);
        }
        $st->execute();
        $st->close();
    }
    return implode(' ', $notes);
}

/** Estado que se muestra al jugador, listo para JSON. */
function favor_estado_publico(string $estado): array
{
    $e = FAVOR_ESTADOS[$estado] ?? FAVOR_ESTADOS['Retirado'];
    return ['label' => $estado, 'color' => $e['color'], 'icon' => $e['icono']];
}

/**
 * Después de un cambio hecho en la Banca (archivar, mover a Muertos…): anota en
 * Archivos el estado que se deduce, si no encaja con el que tenía.
 */
function favor_estado_desde_banca(mysqli $db, string $id): void
{
    if (favor_estado_v5($db)) {
        $r = favor_estado_fila_v5($db, $id, true);
        if (!$r || $r['FusionadoEn'] !== null) return;
        $v = favor_estado_identidad_legacy($r);
        $owner = (string)($r['DuenoReal'] ?? $v['dueno']);
        $tipo = (string)($r['Tipo'] ?? $v['tipo']);
        if ($tipo === 'NPC') { favor_estado_refrescar_identidad($db, $id); return; }
        $estado = favor_estado_banca((string)$r['JugadorNombre'], (int)$r['Activo']);
        $anterior = favor_estado_normalizar($r['Estado'] ?? '');
        // Mantiene Desaparecido/Schrödinger si sigue en la misma sección.
        if ($anterior !== '' && favor_estado_lugar($anterior) === favor_estado_lugar($estado)) $estado = $anterior;
        $ownerDb = $owner !== '' ? $owner : null;
        $original = in_array(favor_estado_clave((string)$r['JugadorNombre']), FAVOR_ESTADO_GRUPOS, true) ? $ownerDb : $r['JugadorOriginal'];
        $st = $db->prepare('UPDATE Personaje SET Estado=?,Tipo=?,DuenoReal=?,JugadorOriginal=? WHERE ID=?');
        $st->bind_param('sssss', $estado, $tipo, $ownerDb, $original, $id); $st->execute(); $st->close();
        $st = $db->prepare('UPDATE PersonajePerfil SET Estado=? WHERE ID=?');
        $st->bind_param('ss', $estado, $id); $st->execute(); $st->close();
        return;
    }
    $todos = favor_estado_todos($db);
    $c = $todos[$id] ?? null;
    if (!$c || $c['npc'] || $c['coincide']) return;
    $estado = $c['enBanca'] ? favor_estado_banca($c['jugadorNombre'], 1) : 'Retirado';
    $st = $db->prepare('UPDATE PersonajePerfil SET Estado=? WHERE ID=?');
    foreach (array_merge([$id], $c['gemelos']) as $cid) {
        $st->bind_param('ss', $estado, $cid);
        $st->execute();
    }
    $st->close();
}

/** Estado unificado de un personaje (con caché por petición). */
function favor_estado_de(string $id): string
{
    static $mapa = null;
    if ($mapa === null) {
        try {
            $db = favor_db();
            try { $mapa = favor_estado_todos($db); } finally { $db->close(); }
        } catch (Throwable) {
            $mapa = [];
        }
    }
    return $mapa[$id]['estado'] ?? 'Activo';
}

/**
 * NPC: no usan la Banca ni compran (Cal, 29-10-2026); solo viven en Archivos y
 * Relaciones. Son NPC los personajes del grupo «NPC» de la Banca y los que
 * Archivos marca con la categoría NPC. Sus datos (y el oro que tuvieran)
 * siguen en la base: solo no se muestran. Devuelve [id => true].
 */
function favor_npc_ids(mysqli $db): array
{
    $ids = [];
    if (favor_estado_v5($db)) {
        $result = $db->query("SELECT ID FROM Personaje WHERE Tipo='NPC' AND FusionadoEn IS NULL");
        while ($r = $result->fetch_row()) $ids[(string)$r[0]] = true;
        $result->free();
        return $ids;
    }
    $result = $db->query('SELECT p.ID, j.Nombre FROM Personaje p INNER JOIN Jugador j ON j.ID = p.Jugador');
    while ($row = $result->fetch_assoc()) {
        if (in_array(favor_estado_clave((string)$row['Nombre']), ['npc', 'npcs'], true)) $ids[(string)$row['ID']] = true;
    }
    $result->free();
    try {
        $result = $db->query("SELECT ID FROM PersonajePerfil WHERE Categoria = 'NPC'");
        while ($row = $result->fetch_row()) $ids[(string)$row[0]] = true;
        $result->free();
    } catch (mysqli_sql_exception) {
        // Instalación sin la columna Categoria todavía: solo cuenta el grupo NPC.
    }
    return $ids;
}
