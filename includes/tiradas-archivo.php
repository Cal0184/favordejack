<?php
declare(strict_types=1);

/*
 * Archivo de Tiradas · lectura para la página del jugador (tiradas/).
 *
 * Solo LEE la tabla TiradaEstadistica (migración 012). La escriben el registro
 * automático de la tirada diaria y el importador del Panel del DM
 * (includes/tiradas-estadistica.php); esta capa nunca la cambia.
 *
 * Privacidad:
 *   - Un jugador solo ve sus propias generaciones (JugadorID de su cuenta).
 *   - El DM puede abrir el archivo de cualquier jugador.
 *   - Las filas con Vinculo='revisar' (sin dueño o ambiguas) no salen nunca aquí.
 *   - Las comparativas con el gremio solo dan promedios y puntos anónimos.
 */

require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/assets.php';
require_once __DIR__ . '/tiradas-mate.php';

const FAVOR_ARCHIVO_TABLA = 'TiradaEstadistica';
const FAVOR_ARCHIVO_SERIE_MAX = 5000;
const FAVOR_ARCHIVO_POR_PAGINA = 12;
const FAVOR_ARCHIVO_SELECCION = 10;      // «Mejores» / «Peores» = las 10 de cada extremo
const FAVOR_ARCHIVO_ALTO = 16;           // resultado alto: 16 o más (modificador +3)
const FAVOR_ARCHIVO_BAJO = 9;            // resultado bajo: 9 o menos (modificador −1)
const FAVOR_ARCHIVO_ESTADOS = ['completa', 'pendiente', 'incompleta'];

/** ¿Existe ya la tabla? (antes de aplicar la migración 012 la página sale vacía). */
function favor_archivo_lista(mysqli $db): bool
{
    static $lista = null;
    if ($lista !== null) return $lista;
    $nombre = FAVOR_ARCHIVO_TABLA;
    $st = $db->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? LIMIT 1');
    $st->bind_param('s', $nombre);
    $st->execute();
    $lista = (bool)$st->get_result()->fetch_row();
    $st->close();
    return $lista;
}

/** Datos públicos de un jugador (nombre e icono). */
function favor_archivo_jugador(mysqli $db, string $id): ?array
{
    $st = $db->prepare('SELECT ID, Nombre, IconUrl, IconBg, Emoji, Activo FROM Jugador WHERE ID = ? LIMIT 1');
    $st->bind_param('s', $id);
    $st->execute();
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$r) return null;
    $bg = trim((string)($r['IconBg'] ?? ''));
    return [
        'id' => (string)$r['ID'],
        'nombre' => (string)$r['Nombre'],
        'icono' => favor_asset_url(favor_asset_existing((string)($r['IconUrl'] ?? ''))),
        'fondo' => preg_match('/^#[0-9A-Fa-f]{6}$/', $bg) ? $bg : '',
        'emoji' => mb_substr(trim((string)($r['Emoji'] ?? '')), 0, 16, 'UTF-8'),
        'activo' => (int)$r['Activo'] === 1,
    ];
}

/**
 * A quién se mira: el propio jugador, o (solo el DM) el que pida ?jugador=.
 * Devuelve el ID de Jugador o lanza RuntimeException con un mensaje claro.
 */
function favor_archivo_objetivo(array $user, ?string $pedido): string
{
    $propio = (string)($user['playerId'] ?? '');
    $pedido = trim((string)$pedido);
    if ($pedido === '' || $pedido === $propio) return $propio;
    if (($user['role'] ?? '') !== 'admin') throw new RuntimeException('Solo puedes abrir tu propio Archivo de Tiradas.');
    if (!preg_match('/^[A-Za-z0-9_-]{1,5}$/', $pedido)) throw new RuntimeException('Jugador no válido.');
    return $pedido;
}

/** Lista de jugadores con generaciones (para el selector del DM). */
function favor_archivo_jugadores(mysqli $db): array
{
    $t = FAVOR_ARCHIVO_TABLA;
    $res = $db->query("SELECT j.ID, j.Nombre, COUNT(t.ID) AS N FROM Jugador j "
        . "LEFT JOIN $t t ON t.JugadorID = j.ID AND t.Vinculo <> 'revisar' "
        . "WHERE j.Activo = 1 GROUP BY j.ID, j.Nombre ORDER BY N DESC, j.Nombre");
    $o = [];
    while ($r = $res->fetch_assoc()) if ((int)$r['N'] > 0) $o[] = ['id' => (string)$r['ID'], 'nombre' => (string)$r['Nombre'], 'n' => (int)$r['N']];
    return $o;
}

/** Filtros de la petición, ya validados. */
function favor_archivo_filtros(array $q): array
{
    $fecha = static fn($v) => is_string($v) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $v) ? $v : '';
    $entero = static fn($v) => is_numeric($v ?? null) ? (int)$v : null;
    $estado = (string)($q['estado'] ?? 'completa');
    if ($estado !== 'todas' && !in_array($estado, FAVOR_ARCHIVO_ESTADOS, true)) $estado = 'completa';
    $sel = (string)($q['seleccion'] ?? '');
    $orden = (string)($q['orden'] ?? 'recientes');
    $pj = (string)($q['personaje'] ?? '');
    return [
        'desde' => $fecha($q['desde'] ?? ''),
        'hasta' => $fecha($q['hasta'] ?? ''),
        'personaje' => preg_match('/^[A-Za-z0-9_.:-]{0,100}$/', $pj) ? $pj : '',
        'metodo' => preg_match('/^[a-z0-9-]{0,40}$/', (string)($q['metodo'] ?? '')) ? (string)($q['metodo'] ?? '') : '',
        'estado' => $estado,
        'totalMin' => $entero($q['totalMin'] ?? null),
        'totalMax' => $entero($q['totalMax'] ?? null),
        'modsMin' => $entero($q['modsMin'] ?? null),
        'modsMax' => $entero($q['modsMax'] ?? null),
        'seleccion' => in_array($sel, ['mejores', 'peores'], true) ? $sel : '',
        'orden' => in_array($orden, ['recientes', 'antiguas', 'mejores', 'peores'], true) ? $orden : 'recientes',
    ];
}

/** WHERE común: [sql, tipos, valores]. Siempre limita al jugador y quita 'revisar'. */
function favor_archivo_where(string $jugador, array $f): array
{
    $w = ["JugadorID = ?", "Vinculo <> 'revisar'"];
    $tipos = 's';
    $vals = [$jugador];
    $add = static function (string $sql, string $t, $v) use (&$w, &$tipos, &$vals): void { $w[] = $sql; $tipos .= $t; $vals[] = $v; };
    if ($f['desde'] !== '') $add('DiaChile >= ?', 's', $f['desde']);
    if ($f['hasta'] !== '') $add('DiaChile <= ?', 's', $f['hasta']);
    if ($f['personaje'] === '-') $w[] = "(PersonajeID IS NULL OR PersonajeID = '')";
    elseif ($f['personaje'] !== '') $add('PersonajeID = ?', 's', $f['personaje']);
    if ($f['metodo'] !== '') $add('Metodo = ?', 's', $f['metodo']);
    if ($f['estado'] !== 'todas') $add('Estado = ?', 's', $f['estado']);
    if ($f['totalMin'] !== null) $add('Total >= ?', 'i', $f['totalMin']);
    if ($f['totalMax'] !== null) $add('Total <= ?', 'i', $f['totalMax']);
    if ($f['modsMin'] !== null) $add('SumaMods >= ?', 'i', $f['modsMin']);
    if ($f['modsMax'] !== null) $add('SumaMods <= ?', 'i', $f['modsMax']);
    return [implode(' AND ', $w), $tipos, $vals];
}

function favor_archivo_consulta(mysqli $db, string $sql, string $tipos, array $vals): array
{
    $st = $db->prepare($sql);
    if ($tipos !== '') $st->bind_param($tipos, ...$vals);
    $st->execute();
    $res = $st->get_result();
    $o = $res ? $res->fetch_all(MYSQLI_ASSOC) : [];
    $st->close();
    return $o;
}

/** Un valor del JSON de dados → [[d1..d4], descartado, subido, suma, valor] (o null si no está). */
function favor_archivo_dado(mixed $s): ?array
{
    if (!is_array($s) || !is_array($s['dados'] ?? null)) return null;
    $d = array_values(array_map('intval', $s['dados']));
    foreach ($d as $x) if ($x < 1 || $x > 20) return null;
    $desc = isset($s['descartado']) && is_numeric($s['descartado']) ? (int)$s['descartado'] : -1;
    return [$d, $desc, !empty($s['subido']) ? 1 : 0, isset($s['suma']) ? (int)$s['suma'] : null, isset($s['valor']) && is_numeric($s['valor']) ? (int)$s['valor'] : null];
}

/** Fila de la tabla → registro compacto para la página (sin el campo Original). */
function favor_archivo_fila(array $r): array
{
    $v = [];
    for ($i = 1; $i <= 6; $i++) $v[] = $r['V' . $i] === null ? null : (int)$r['V' . $i];
    $completos = !in_array(null, $v, true);
    $dados = null;
    $json = json_decode((string)($r['Dados'] ?? ''), true);
    if (is_array($json)) {
        $dados = array_map('favor_archivo_dado', array_values($json));
        if (in_array(null, $dados, true)) $dados = null;
    }
    $reroll = favor_archivo_dado(json_decode((string)($r['Reroll'] ?? ''), true));
    $mods = $r['SumaMods'] !== null ? (int)$r['SumaMods'] : ($completos ? array_sum(array_map('favor_mate_mod', $v)) : null);
    $en = static fn($x) => $x ? str_replace(' ', 'T', (string)$x) . 'Z' : null;
    return [
        'id' => (int)$r['ID'],
        'dia' => $r['DiaChile'] ? (string)$r['DiaChile'] : ($r['LanzadaEn'] ? substr((string)$r['LanzadaEn'], 0, 10) : null),
        'en' => $en($r['LanzadaEn']),
        'elegida' => $en($r['ElegidaEn'] ?? null),
        'metodo' => favor_mate_metodo_codigo((string)$r['Metodo']),
        'estado' => (string)$r['Estado'],
        'pj' => (string)($r['PersonajeID'] ?? ''),
        'v' => $v,
        'total' => $r['Total'] !== null ? (int)$r['Total'] : ($completos ? array_sum($v) : null),
        'mods' => $mods,
        'cambiado' => $r['Cambiado'] === null ? null : (int)$r['Cambiado'],
        'd' => $dados,
        'r' => $reroll,
        'fuente' => (string)$r['Fuente'],
    ];
}

const FAVOR_ARCHIVO_COLUMNAS = 'ID, Fuente, PersonajeID, Metodo, Estado, LanzadaEn, ElegidaEn, DiaChile, Dados, Reroll, Cambiado, V1, V2, V3, V4, V5, V6, Total, SumaMods';

/** Todas las generaciones del jugador en forma compacta (para los gráficos; el filtro se aplica en el navegador). */
function favor_archivo_serie(mysqli $db, string $jugador): array
{
    $t = FAVOR_ARCHIVO_TABLA;
    $max = FAVOR_ARCHIVO_SERIE_MAX + 1;
    $filas = favor_archivo_consulta($db,
        "SELECT " . FAVOR_ARCHIVO_COLUMNAS . " FROM $t WHERE JugadorID = ? AND Vinculo <> 'revisar' "
        . "ORDER BY COALESCE(LanzadaEn, DiaChile) ASC, ID ASC LIMIT $max", 's', [$jugador]);
    $cortado = count($filas) > FAVOR_ARCHIVO_SERIE_MAX;
    if ($cortado) array_pop($filas);
    return ['registros' => array_map('favor_archivo_fila', $filas), 'cortado' => $cortado];
}

/** Historial paginado con los filtros aplicados en SQL. */
function favor_archivo_historial(mysqli $db, string $jugador, array $f, int $pagina): array
{
    $t = FAVOR_ARCHIVO_TABLA;
    [$where, $tipos, $vals] = favor_archivo_where($jugador, $f);
    $orden = [
        'recientes' => 'COALESCE(LanzadaEn, DiaChile) DESC, ID DESC',
        'antiguas' => 'COALESCE(LanzadaEn, DiaChile) ASC, ID ASC',
        'mejores' => 'Total DESC, COALESCE(LanzadaEn, DiaChile) ASC, ID ASC',
        'peores' => 'Total IS NULL, Total ASC, COALESCE(LanzadaEn, DiaChile) ASC, ID ASC',
    ][$f['orden']];
    $base = "FROM $t WHERE $where";
    if ($f['seleccion'] !== '') {
        // Las N mejores/peores (por total) dentro de los demás filtros.
        $dir = $f['seleccion'] === 'mejores' ? 'DESC' : 'ASC';
        $n = FAVOR_ARCHIVO_SELECCION;
        $base = "FROM (SELECT * $base AND Total IS NOT NULL ORDER BY Total $dir, ID ASC LIMIT $n) sel";
    }
    $total = (int)(favor_archivo_consulta($db, "SELECT COUNT(*) AS N $base", $tipos, $vals)[0]['N'] ?? 0);
    $paginas = max(1, (int)ceil($total / FAVOR_ARCHIVO_POR_PAGINA));
    $pagina = max(1, min($pagina, $paginas));
    $desde = ($pagina - 1) * FAVOR_ARCHIVO_POR_PAGINA;
    $por = FAVOR_ARCHIVO_POR_PAGINA;
    $filas = favor_archivo_consulta($db, "SELECT " . FAVOR_ARCHIVO_COLUMNAS . ", NombreVisible, Nota $base ORDER BY $orden LIMIT $desde, $por", $tipos, $vals);
    $out = [];
    foreach ($filas as $r) {
        $o = favor_archivo_fila($r);
        $o['nota'] = (string)($r['Nota'] ?? '');
        $out[] = $o;
    }
    return ['registros' => $out, 'total' => $total, 'pagina' => $pagina, 'paginas' => $paginas, 'porPagina' => $por];
}

/** Cabecera: totales del jugador sobre sus generaciones completas (sin filtros). */
function favor_archivo_resumen(mysqli $db, string $jugador): array
{
    $t = FAVOR_ARCHIVO_TABLA;
    $donde = "JugadorID = ? AND Vinculo <> 'revisar' AND Estado = 'completa' AND Total IS NOT NULL";
    $a = favor_archivo_consulta($db,
        "SELECT COUNT(*) AS N, AVG(Total) AS MediaTotal, AVG((V1+V2+V3+V4+V5+V6)/6) AS MediaValor, AVG(SumaMods) AS MediaMods, "
        . "MAX(GREATEST(V1,V2,V3,V4,V5,V6)) AS Alto, MIN(LEAST(V1,V2,V3,V4,V5,V6)) AS Bajo, "
        . "MIN(COALESCE(LanzadaEn, DiaChile)) AS Primera, MAX(COALESCE(LanzadaEn, DiaChile)) AS Ultima, "
        . "SUM(Dados IS NOT NULL) AS ConDados, SUM((V1=18)+(V2=18)+(V3=18)+(V4=18)+(V5=18)+(V6=18)) AS Dieciochos, "
        . "SUM(LEAST(V1,V2,V3,V4,V5,V6) >= 10) AS SinDebilidad, SUM(Cambiado IS NOT NULL) AS Rerolls "
        . "FROM $t WHERE $donde", 's', [$jugador])[0] ?? [];
    $porMetodo = [];
    foreach (favor_archivo_consulta($db, "SELECT Metodo, COUNT(*) AS N, AVG(Total) AS Media FROM $t WHERE $donde GROUP BY Metodo", 's', [$jugador]) as $pm) {
        $codigo = favor_mate_metodo_codigo((string)$pm['Metodo']);
        $paq = favor_mate_metodo($codigo) ? favor_mate_generacion(favor_mate_metodo($codigo)) : null;
        $porMetodo[] = ['codigo' => $codigo, 'n' => (int)$pm['N'], 'mediaTotal' => round((float)$pm['Media'], 3), 'esperado' => $paq ? round($paq['mediaTotal'], 4) : null];
    }
    $todas = (int)(favor_archivo_consulta($db, "SELECT COUNT(*) AS N FROM $t WHERE JugadorID = ? AND Vinculo <> 'revisar'", 's', [$jugador])[0]['N'] ?? 0);
    $n = (int)($a['N'] ?? 0);
    $una = static function (string $orden) use ($db, $t, $donde, $jugador): ?array {
        $r = favor_archivo_consulta($db, "SELECT " . FAVOR_ARCHIVO_COLUMNAS . " FROM $t WHERE $donde ORDER BY $orden LIMIT 1", 's', [$jugador]);
        return $r ? favor_archivo_fila($r[0]) : null;
    };
    // Dados lanzados: solo donde se guardaron los dados (por método: valores × dados + reroll).
    $dados = 0;
    $conDados = favor_archivo_consulta($db, "SELECT Metodo, COUNT(*) AS N FROM $t WHERE $donde AND Dados IS NOT NULL GROUP BY Metodo", 's', [$jugador]);
    $dadosCalculables = true;
    foreach ($conDados as $pm) {
        $m = favor_mate_metodo((string)$pm['Metodo']);
        if (!$m) { $dadosCalculables = false; continue; }
        $dados += (int)$pm['N'] * ((int)$m['valores'] + ($m['reroll'] ? 1 : 0)) * (int)$m['dados'];
    }
    $fecha = static fn($x) => $x ? str_replace(' ', 'T', (string)$x) . (strlen((string)$x) > 10 ? 'Z' : '') : null;
    return [
        'generaciones' => $n,
        'registros' => $todas,
        'dados' => $n > 0 && (int)($a['ConDados'] ?? 0) > 0 ? $dados : null,
        'dadosParcial' => !$dadosCalculables || (int)($a['ConDados'] ?? 0) < $n,
        'mediaTotal' => $n ? round((float)$a['MediaTotal'], 2) : null,
        'mediaValor' => $n ? round((float)$a['MediaValor'], 2) : null,
        'mediaMods' => $n ? round((float)$a['MediaMods'], 2) : null,
        'alto' => $n ? (int)$a['Alto'] : null,
        'bajo' => $n ? (int)$a['Bajo'] : null,
        'mejor' => $n ? $una('Total DESC, COALESCE(LanzadaEn, DiaChile) ASC, ID ASC') : null,
        'peor' => $n ? $una('Total ASC, COALESCE(LanzadaEn, DiaChile) ASC, ID ASC') : null,
        'ultimaGen' => $n ? $una('COALESCE(LanzadaEn, DiaChile) DESC, ID DESC') : null,
        'dieciochos' => (int)($a['Dieciochos'] ?? 0),
        'sinDebilidad' => (int)($a['SinDebilidad'] ?? 0),
        'rerolls' => (int)($a['Rerolls'] ?? 0),
        'porMetodo' => $porMetodo,
        'primera' => $n ? $fecha($a['Primera']) : null,
        'ultima' => $n ? $fecha($a['Ultima']) : null,
    ];
}

/** Métodos y personajes presentes en el archivo del jugador (para los filtros). */
function favor_archivo_opciones(mysqli $db, string $jugador): array
{
    $t = FAVOR_ARCHIVO_TABLA;
    $met = favor_archivo_consulta($db, "SELECT Metodo, COUNT(*) AS N FROM $t WHERE JugadorID = ? AND Vinculo <> 'revisar' GROUP BY Metodo ORDER BY N DESC", 's', [$jugador]);
    $metodos = [];
    foreach ($met as $m) {
        $codigo = favor_mate_metodo_codigo((string)$m['Metodo']);
        $info = favor_mate_metodo($codigo);
        $metodos[] = ['codigo' => $codigo, 'nombre' => $info['nombre'] ?? $codigo, 'n' => (int)$m['N'], 'conocido' => (bool)$info];
    }
    $pjs = favor_archivo_consulta($db,
        "SELECT t.PersonajeID AS ID, COALESCE(p.Nombre, t.PersonajeID) AS Nombre, COUNT(*) AS N FROM $t t "
        . "LEFT JOIN Personaje p ON p.ID = t.PersonajeID "
        . "WHERE t.JugadorID = ? AND t.Vinculo <> 'revisar' AND t.PersonajeID IS NOT NULL AND t.PersonajeID <> '' "
        . "GROUP BY t.PersonajeID, p.Nombre ORDER BY Nombre", 's', [$jugador]);
    $sinPj = (int)(favor_archivo_consulta($db, "SELECT COUNT(*) AS N FROM $t WHERE JugadorID = ? AND Vinculo <> 'revisar' AND (PersonajeID IS NULL OR PersonajeID = '')", 's', [$jugador])[0]['N'] ?? 0);
    return [
        'metodos' => $metodos,
        'personajes' => array_map(static fn($p) => ['id' => (string)$p['ID'], 'nombre' => (string)$p['Nombre'], 'n' => (int)$p['N']], $pjs),
        'sinPersonaje' => $sinPj,
    ];
}

/**
 * Comparativa con el gremio para UN método (solo generaciones completas y con dueño).
 * Devuelve el promedio del gremio, el del jugador y la lista anónima de jugadores
 * (sin nombres) para situar al jugador entre ellos.
 */
function favor_archivo_gremio(mysqli $db, string $jugador, string $metodo): array
{
    $t = FAVOR_ARCHIVO_TABLA;
    $alto = FAVOR_ARCHIVO_ALTO;
    $bajo = FAVOR_ARCHIVO_BAJO;
    $cuenta = static fn(string $op, int $x) => "((V1$op$x)+(V2$op$x)+(V3$op$x)+(V4$op$x)+(V5$op$x)+(V6$op$x))";
    $sel = "COUNT(*) AS N, AVG(Total) AS MediaTotal, AVG(Total)/6 AS MediaValor, AVG(SumaMods) AS MediaMods, "
        . "SUM(" . $cuenta('>=', $alto) . ")/(COUNT(*)*6) AS Altos, SUM(" . $cuenta('<=', $bajo) . ")/(COUNT(*)*6) AS Bajos, "
        . "STDDEV_POP(Total) AS Desv";
    $donde = "Vinculo <> 'revisar' AND Estado = 'completa' AND Total IS NOT NULL AND JugadorID IS NOT NULL AND Metodo = ?";
    $forma = static fn(?array $r) => $r && (int)$r['N'] > 0 ? [
        'n' => (int)$r['N'],
        'mediaTotal' => round((float)$r['MediaTotal'], 3),
        'mediaValor' => round((float)$r['MediaValor'], 3),
        'mediaMods' => round((float)$r['MediaMods'], 3),
        'altos' => round((float)$r['Altos'], 4),
        'bajos' => round((float)$r['Bajos'], 4),
        'desv' => round((float)$r['Desv'], 3),
    ] : null;
    $gremio = $forma(favor_archivo_consulta($db, "SELECT $sel FROM $t WHERE $donde", 's', [$metodo])[0] ?? null);
    $filas = favor_archivo_consulta($db, "SELECT JugadorID, $sel FROM $t WHERE $donde GROUP BY JugadorID", 's', [$metodo]);
    $yo = null;
    $otros = [];
    foreach ($filas as $r) {
        $x = $forma($r);
        if ((string)$r['JugadorID'] === $jugador) { $yo = $x; $x['yo'] = true; } else { $x['yo'] = false; }
        $otros[] = $x;
    }
    // Ordenados por promedio y sin nombres ni IDs: los puntos no delatan quién es quién.
    usort($otros, static fn($a, $b) => $a['mediaTotal'] <=> $b['mediaTotal']);
    return ['metodo' => $metodo, 'gremio' => $gremio, 'yo' => $yo, 'jugadores' => $otros, 'nJugadores' => count($otros)];
}

/** Nombres de personajes por ID (para las tarjetas del historial). */
function favor_archivo_nombres_pj(mysqli $db, array $ids): array
{
    $ids = array_values(array_unique(array_filter($ids, static fn($x) => $x !== '')));
    if (!$ids) return [];
    $marcas = implode(',', array_fill(0, count($ids), '?'));
    $o = [];
    foreach (favor_archivo_consulta($db, "SELECT ID, Nombre FROM Personaje WHERE ID IN ($marcas)", str_repeat('s', count($ids)), $ids) as $r) {
        $o[(string)$r['ID']] = (string)$r['Nombre'];
    }
    return $o;
}
