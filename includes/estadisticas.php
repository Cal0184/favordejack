<?php
declare(strict_types=1);

/*
 * Estadísticas del Gremio (Archivos del Gremio → Estadísticas).
 *
 * Solo LEE. Junta en un único censo lo que ya guardan los demás módulos y lo
 * devuelve por «partes» (base, economia, inventario, misiones, relaciones,
 * historia) para que la página cargue cada sección cuando se abre.
 *
 *  - Censo único: los mismos personajes que muestra Archivos (filas vigentes,
 *    sin fusionadas, sin grupos especiales ni gemelos de la Banca sin
 *    expediente, sin los retirados de Archivos a propósito). Un personaje con
 *    dos filas históricas cuenta UNA vez: las fusiones ya movieron sus
 *    movimientos, objetos, misiones y relaciones a la fila que vale.
 *  - Jugadores = filas reales de Jugador. «NPC», «Muertos», «Personajes
 *    Fuera» y «Retirados» son grupos técnicos y no cuentan como jugadores.
 *  - Nada se inventa: un dato vacío, «?» o ilegible queda en null («sin
 *    dato»), nunca en 0. Las conversiones (alias de razas, clases y sexo) son
 *    solo para agrupar y están a la vista en criterios.semilla.json.
 *  - Caché: cada parte se guarda en admin/data/estadisticas/ con una huella
 *    de los datos (CHECKSUM de las tablas + fechas de los JSON). Si cualquier
 *    módulo cambia algo, la huella cambia y la parte se recalcula sola en la
 *    siguiente visita. Si la carpeta no se puede escribir, se calcula igual.
 *  - Permisos: Archivos, Hojas, Banca, Misiones y Relaciones ya son públicos
 *    en la web. El Inventario es privado (se filtra por quien mira) y el
 *    Archivo de Tiradas solo lo ve su jugador o el DM.
 */

require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/personaje.php';
require_once __DIR__ . '/estado.php';
require_once __DIR__ . '/esquema.php';
require_once __DIR__ . '/imagenes.php';
require_once __DIR__ . '/assets.php';

const FAVOR_STATS_VERSION = 1;
const FAVOR_STATS_PARTES = ['base', 'economia', 'inventario', 'misiones', 'relaciones', 'historia'];
const FAVOR_STATS_ATRIBUTOS = ['fue' => 'Fuerza', 'des' => 'Destreza', 'con' => 'Constitucion', 'int' => 'Inteligencia', 'sab' => 'Sabiduria', 'car' => 'Carisma'];
/** Las 18 habilidades: nombre visible => [atributo, alias que usan las hojas]. */
const FAVOR_STATS_HABILIDADES = [
    'Acrobacias' => ['des', ['acrobacias', 'acrobatics']],
    'Atletismo' => ['fue', ['atletismo', 'athletics']],
    'Arcano' => ['int', ['c. arcano', 'arcano', 'conocimiento arcano', 'arcana']],
    'Engaño' => ['car', ['engano', 'deception']],
    'Historia' => ['int', ['historia', 'history']],
    'Interpretación' => ['car', ['interpretacion', 'performance']],
    'Intimidación' => ['car', ['intimidacion', 'intimidation']],
    'Investigación' => ['int', ['investigacion', 'investigation']],
    'Juego de Manos' => ['des', ['juego de manos', 'sleight of hand', 'sleightofhand']],
    'Medicina' => ['sab', ['medicina', 'medicine']],
    'Naturaleza' => ['int', ['naturaleza', 'nature']],
    'Percepción' => ['sab', ['percepcion', 'perception']],
    'Perspicacia' => ['sab', ['perspicacia', 'insight']],
    'Persuasión' => ['car', ['persuasion']],
    'Religión' => ['int', ['religion']],
    'Sigilo' => ['des', ['sigilo', 'stealth']],
    'Supervivencia' => ['sab', ['supervivencia', 'survival']],
    'Trato con Animales' => ['sab', ['t. con animales', 'trato con animales', 'animal handling', 'anhan']],
];
/** Idiomas que se reconocen dentro del texto libre «Competencias e idiomas». */
const FAVOR_STATS_IDIOMAS = [
    'Común' => ['comun', 'common'], 'Élfico' => ['elfico', 'elvish', 'elfo'], 'Enano' => ['enano', 'dwarvish'],
    'Gigante' => ['gigante', 'giant'], 'Gnomo' => ['gnomo', 'gnomish', 'gnomico'], 'Goblin' => ['goblin', 'trasgo'],
    'Mediano' => ['mediano', 'halfling'], 'Orco' => ['orco', 'orcish'], 'Abisal' => ['abisal', 'abyssal'],
    'Celestial' => ['celestial'], 'Dracónico' => ['draconico', 'draconic'], 'Habla profunda' => ['habla profunda', 'deep speech'],
    'Infernal' => ['infernal'], 'Primordial' => ['primordial', 'primigenio'], 'Silvano' => ['silvano', 'sylvan'],
    'Infracomún' => ['infracomun', 'undercommon'], 'Druídico' => ['druidico', 'druidic'], 'Jerga de ladrones' => ['jerga de ladrones', "thieves' cant", 'thieves cant'],
    'Acuano' => ['acuano', 'aquan'], 'Ígneo' => ['igneo', 'ignan'], 'Aurano' => ['aurano', 'auran'], 'Terrano' => ['terrano', 'terran'],
    'Gith' => ['gith'], 'Infernal (Tiefling)' => [],
];
const FAVOR_STATS_COMPETENCIAS = [
    'Armaduras ligeras' => ['armadura ligera', 'armaduras ligeras', 'light armor'],
    'Armaduras medias' => ['armadura media', 'armaduras medias', 'armadura intermedia', 'armaduras intermedias', 'medium armor'],
    'Armaduras pesadas' => ['armadura pesada', 'armaduras pesadas', 'heavy armor'],
    'Escudos' => ['escudo', 'escudos', 'shield'],
    'Armas sencillas' => ['armas sencillas', 'armas simples', 'simple weapons'],
    'Armas marciales' => ['armas marciales', 'martial weapons'],
    'Herramientas de ladrón' => ['herramientas de ladron', "thieves' tools", 'thieves tools'],
    'Útiles de herbolario' => ['herbolario', 'herbalism'],
    'Útiles de alquimista' => ['alquimista', 'alchemist'],
    'Útiles de envenenador' => ['envenenador', 'poisoner'],
    'Herramientas de herrero' => ['herrero', 'smith'],
    'Útiles de disfraz' => ['disfraz', 'disguise'],
    'Útiles de falsificación' => ['falsificacion', 'forgery'],
    'Herramientas de navegante' => ['navegante', 'navigator'],
    'Instrumento musical' => ['instrumento', 'laud', 'flauta', 'lira', 'tambor', 'violin', 'musical instrument'],
    'Juegos' => ['juego de dados', 'juego de cartas', 'ajedrez', 'gaming set', 'baraja'],
    'Vehículos' => ['vehiculos', 'vehicles'],
    'Útiles de cocinero' => ['cocinero', 'cook'],
    'Herramientas de carpintero' => ['carpintero', 'carpenter'],
    'Útiles de cartógrafo' => ['cartografo', 'cartographer'],
];

/* ------------------------------------------------------------------ util */

function favor_stats_fold(?string $s): string
{
    $s = mb_strtolower(trim((string)$s), 'UTF-8');
    $s = strtr($s, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n', 'ö' => 'o']);
    return preg_replace('~\s+~u', ' ', $s) ?? $s;
}

function favor_stats_dir(): string
{
    return dirname(__DIR__) . '/admin/data/estadisticas';
}

function favor_stats_criterios_semilla_ruta(): string
{
    return dirname(__DIR__) . '/archivosdelgremio/estadisticas/criterios.semilla.json';
}

function favor_stats_criterios_ruta(): string
{
    return favor_stats_dir() . '/criterios.json';
}

/** Criterios vivos (los que guardó el DM) o, si no hay, la semilla. */
function favor_stats_criterios(): array
{
    static $cache = null;
    if ($cache !== null) return $cache;
    $semilla = json_decode((string)@file_get_contents(favor_stats_criterios_semilla_ruta()), true);
    if (!is_array($semilla)) $semilla = [];
    $vivo = is_file(favor_stats_criterios_ruta()) ? json_decode((string)@file_get_contents(favor_stats_criterios_ruta()), true) : null;
    $c = is_array($vivo) ? array_replace($semilla, $vivo) : $semilla;
    $c['_origen'] = is_array($vivo) ? 'editado' : 'semilla';
    return $cache = $c;
}

/** Valida y guarda los criterios del DM (JSON con bloqueo + rename). */
function favor_stats_criterios_guardar(array $nuevo): void
{
    foreach (['alias', 'clases', 'roles'] as $k) {
        if (isset($nuevo[$k]) && !is_array($nuevo[$k])) throw new RuntimeException("«$k» debe ser una lista u objeto.");
    }
    foreach (($nuevo['roles'] ?? []) as $i => $r) {
        if (!is_array($r) || empty($r['id']) || empty($r['nombre']) || !isset($r['reglas']) || !is_array($r['reglas'])) {
            throw new RuntimeException('El rol #' . ($i + 1) . ' necesita id, nombre y reglas.');
        }
    }
    unset($nuevo['_origen']);
    $dir = favor_stats_dir();
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) throw new RuntimeException('No pude crear admin/data/estadisticas/. Revisa los permisos.');
    $ruta = favor_stats_criterios_ruta();
    $lock = @fopen($ruta . '.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude abrir el candado de los criterios.');
    try {
        flock($lock, LOCK_EX);
        $tmp = $ruta . '.tmp' . bin2hex(random_bytes(3));
        $json = json_encode($nuevo, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || @file_put_contents($tmp, $json) === false || !@rename($tmp, $ruta)) {
            @unlink($tmp);
            throw new RuntimeException('No pude guardar los criterios.');
        }
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function favor_stats_desconocido(?string $v, array $crit): bool
{
    $k = favor_stats_fold($v);
    if ($k === '') return true;
    foreach (($crit['desconocidos'] ?? []) as $d) if ($k === favor_stats_fold((string)$d)) return true;
    return (bool)preg_match('~^[?¿!.\-—\s]+$~u', $k);
}

/** Valor canónico para agrupar (raza, sexo, clase), o null si es desconocido. */
function favor_stats_canon(string $tipo, ?string $v, array $crit): ?string
{
    $v = trim((string)$v);
    if (favor_stats_desconocido($v, $crit)) return null;
    $alias = $crit['alias'][$tipo] ?? [];
    $k = favor_stats_fold($v);
    foreach ($alias as $from => $to) if (favor_stats_fold((string)$from) === $k) return (string)$to;
    // Misma palabra con otra mayúscula: «semi elfo» y «Semi Elfo» van juntos.
    return mb_strtoupper(mb_substr($v, 0, 1, 'UTF-8'), 'UTF-8') . mb_substr($v, 1, null, 'UTF-8');
}

function favor_stats_int(mixed $v, int $min = -1000000, int $max = 1000000): ?int
{
    if ($v === null) return null;
    if (is_int($v)) return $v >= $min && $v <= $max ? $v : null;
    if (!preg_match('~[-+−]?\s?\d+~u', (string)$v, $m)) return null;
    $n = (int)str_replace(['−', ' ', '+'], ['-', '', ''], $m[0]);
    return $n >= $min && $n <= $max ? $n : null;
}

function favor_stats_num(mixed $v): ?float
{
    if ($v === null) return null;
    if (!preg_match('~\d+(?:[.,]\d+)?~', (string)$v, $m)) return null;
    return (float)str_replace(',', '.', $m[0]);
}

function favor_stats_tabla_existe(mysqli $db, string $tabla): bool
{
    static $memo = [];
    if (!array_key_exists($tabla, $memo)) $memo[$tabla] = favor_mig_tabla_existe($db, $tabla);
    return $memo[$tabla];
}

function favor_stats_columna_existe(mysqli $db, string $tabla, string $col): bool
{
    static $memo = [];
    $k = "$tabla.$col";
    if (!array_key_exists($k, $memo)) $memo[$k] = favor_stats_tabla_existe($db, $tabla) && favor_mig_columna_existe($db, $tabla, $col);
    return $memo[$k];
}

/* ---------------------------------------------------------------- caché */

/**
 * Huella de todo lo que usan las estadísticas. Cambia en cuanto cualquier
 * módulo escribe algo, así que la caché nunca muestra datos viejos.
 */
function favor_stats_huella(mysqli $db): string
{
    $tablas = ['Personaje', 'PersonajePerfil', 'PersonajeFicha', 'Jugador', 'Movimiento', 'InventarioItem', 'Mision', 'MisionPersonaje',
        'MisionPago', 'PersonajeRelacion', 'PersonajeAlias', 'FavorMeta', 'TiradaEstadistica', 'InventarioAcceso'];
    $existentes = array_values(array_filter($tablas, static fn(string $t): bool => favor_stats_tabla_existe($db, $t)));
    $partes = [FAVOR_STATS_VERSION, favor_esquema_version($db)];
    if ($existentes) {
        $res = $db->query('CHECKSUM TABLE `' . implode('`,`', $existentes) . '`');
        while ($r = $res->fetch_row()) $partes[] = $r[0] . '=' . ($r[1] ?? 'x');
        $res->free();
    }
    if (favor_stats_tabla_existe($db, 'PersonajeVersion')) {
        $r = $db->query('SELECT COUNT(*), MAX(Fecha), MAX(ID) FROM PersonajeVersion')->fetch_row();
        $partes[] = 'v=' . implode('/', array_map('strval', $r));
    }
    $root = dirname(__DIR__);
    foreach (['tiendas/compras.json', 'wikidot/data/objetos.json', 'tiendas/lapocionpicante/productos.json', 'tiendas/ladamadelasllamas/productos.json',
        'tiendas/balas-y-sangre/productos.json', 'tiendas/lavaritaeconomica/productos.json', 'admin/data/estadisticas/criterios.json',
        'archivosdelgremio/estadisticas/criterios.semilla.json', 'includes/estadisticas.php'] as $f) {
        $p = $root . '/' . $f;
        $partes[] = $f . '@' . (is_file($p) ? filemtime($p) . ':' . filesize($p) : '-');
    }
    return substr(hash('sha256', implode('|', $partes)), 0, 24);
}

function favor_stats_parte(mysqli $db, string $parte, ?string $huella = null): array
{
    if (!in_array($parte, FAVOR_STATS_PARTES, true)) throw new InvalidArgumentException('Parte desconocida.');
    $huella ??= favor_stats_huella($db);
    $ruta = favor_stats_dir() . '/cache-' . $parte . '.json';
    if (is_file($ruta)) {
        $guardado = json_decode((string)@file_get_contents($ruta), true);
        if (is_array($guardado) && ($guardado['huella'] ?? '') === $huella && isset($guardado['datos'])) {
            $guardado['datos']['_cache'] = ['huella' => $huella, 'calculado' => $guardado['calculado'] ?? '', 'desdeCache' => true];
            return $guardado['datos'];
        }
    }
    $t0 = microtime(true);
    $datos = match ($parte) {
        'base' => favor_stats_base($db),
        'economia' => favor_stats_economia($db),
        'inventario' => favor_stats_inventario($db),
        'misiones' => favor_stats_misiones($db),
        'relaciones' => favor_stats_relaciones($db),
        'historia' => favor_stats_historia($db),
    };
    $calculado = gmdate('c');
    $dir = favor_stats_dir();
    if (is_dir($dir) || @mkdir($dir, 0755, true)) {
        $tmp = $ruta . '.tmp' . bin2hex(random_bytes(3));
        $json = json_encode(['huella' => $huella, 'calculado' => $calculado, 'ms' => (int)round((microtime(true) - $t0) * 1000), 'datos' => $datos],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
        if ($json !== false && @file_put_contents($tmp, $json, LOCK_EX) !== false) @rename($tmp, $ruta); else @unlink($tmp);
    }
    $datos['_cache'] = ['huella' => $huella, 'calculado' => $calculado, 'desdeCache' => false, 'ms' => (int)round((microtime(true) - $t0) * 1000)];
    return $datos;
}

/* ---------------------------------------------------------------- censo */

/**
 * Los personajes que muestra Archivos, con la misma regla que
 * archivosdelgremio/index.php. Devuelve [id => fila cruda + estado].
 */
function favor_stats_censo(mysqli $db): array
{
    static $memo = null;
    if ($memo !== null) return $memo;
    $estados = favor_estado_todos($db);
    $retirados = [];
    $row = $db->query("SELECT Valor FROM FavorMeta WHERE Clave='archivos_retirados' LIMIT 1")->fetch_assoc();
    foreach ((array)json_decode((string)($row['Valor'] ?? '[]'), true) as $id) $retirados[(string)$id] = true;

    $sql = 'SELECT p.ID, p.Jugador, p.Nombre, p.Descripcion, p.IconUrl, p.PortraitUrl, p.Platino, p.Oro, p.Plata, p.Cobre, '
        . 'j.Nombre AS JugadorNombre, jo.Nombre AS OriginalNombre, pp.ID AS PerfilID, pp.NombreCompleto, pp.Altura, pp.Edad, pp.Sexo, '
        . 'pp.Raza, pp.TipoRaza, pp.Clase, pp.Nivel, pp.Fuerza, pp.Destreza, pp.Constitucion, pp.Inteligencia, pp.Sabiduria, pp.Carisma, '
        . 'pp.Dotes, pp.NivelAmenaza, pp.Estado, pp.Categoria, pp.Creado AS PerfilCreado '
        . 'FROM Personaje p LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID LEFT JOIN Jugador j ON j.ID=p.Jugador '
        . 'LEFT JOIN Jugador jo ON jo.ID=p.JugadorOriginal WHERE ' . favor_personaje_sql_vigente($db, 'p');
    $out = [];
    $res = $db->query($sql);
    while ($r = $res->fetch_assoc()) {
        $id = (string)$r['ID'];
        $est = $estados[$id] ?? null;
        $pendiente = $r['PerfilID'] === null;
        if ($pendiente && (!$est || $est['especial'] || $est['npc'] || $est['gemelos'] || str_starts_with($id, 'arch-') || isset($retirados[$id]))) continue;
        $estado = trim((string)($r['Estado'] ?? ''));
        if ($pendiente || !empty($est['canonico'])) $estado = (string)($est['estado'] ?? $estado);
        $estado = favor_estado_normalizar($estado) ?: 'Activo';
        $npc = !empty($est['canonico']) ? (bool)$est['npc'] : favor_estado_clave((string)($r['Categoria'] ?? '')) === 'npc';
        if (!empty($est['canonico'])) {
            $duenoId = (string)$est['duenoReal'];
        } else {
            $duenoId = ($est && $est['especial']) ? '' : (string)$r['Jugador'];
        }
        $r['_estado'] = $estado;
        $r['_npc'] = $npc;
        $r['_dueno'] = $npc ? '' : $duenoId;
        $r['_pendiente'] = $pendiente;
        $out[$id] = $r;
    }
    $res->free();
    return $memo = $out;
}

/** Jugadores reales: sin los grupos técnicos de la Banca. */
function favor_stats_jugadores(mysqli $db): array
{
    $out = [];
    $cols = 'ID, Nombre, Handle, Emoji, IconBg, IconUrl, Orden, Activo';
    $res = $db->query("SELECT $cols FROM Jugador ORDER BY COALESCE(Orden,9999), Nombre");
    while ($r = $res->fetch_assoc()) {
        if (in_array(favor_estado_clave((string)$r['Nombre']), FAVOR_ESTADO_GRUPOS, true)) continue;
        $icon = trim((string)$r['IconUrl']);
        $out[(string)$r['ID']] = [
            'id' => (string)$r['ID'],
            'nombre' => (string)$r['Nombre'],
            'emoji' => (string)$r['Emoji'],
            'fondo' => (string)$r['IconBg'],
            'icono' => $icon !== '' ? favor_thumb_url($icon) : '',
            'activo' => (int)$r['Activo'] === 1,
        ];
    }
    $res->free();
    return $out;
}

/* ------------------------------------------------------- hoja importada */

/** «Guerrero 3 / Pícaro 2» → [['clase'=>'Guerrero','nivel'=>3], …] */
function favor_stats_clases_niveles(string $raw, array $crit): array
{
    $alias = $crit['alias']['clase'] ?? [];
    $keys = [];
    foreach ($alias as $k => $v) $keys[favor_stats_fold((string)$k)] = (string)$v;
    uksort($keys, static fn($a, $b) => mb_strlen((string)$b) <=> mb_strlen((string)$a));
    $folded = favor_stats_fold($raw);
    $found = [];
    foreach ($keys as $k => $label) {
        $off = 0;
        while (preg_match('~(?<![a-z])' . preg_quote((string)$k, '~') . '(?![a-z])~u', $folded, $m, PREG_OFFSET_CAPTURE, $off)) {
            $pos = $m[0][1];
            $taken = false;
            foreach ($found as $f) if ($pos >= $f['pos'] && $pos < $f['pos'] + $f['len']) $taken = true;
            if (!$taken) $found[] = ['pos' => $pos, 'len' => strlen($m[0][0]), 'clase' => $label];
            $off = $pos + strlen($m[0][0]);
        }
    }
    usort($found, static fn($a, $b) => $a['pos'] <=> $b['pos']);
    $out = [];
    foreach ($found as $i => $f) {
        $fin = $found[$i + 1]['pos'] ?? strlen($folded);
        $trozo = substr($folded, $f['pos'] + $f['len'], $fin - $f['pos'] - $f['len']);
        $nivel = preg_match('~\d+~', $trozo, $mm) ? (int)$mm[0] : null;
        if (isset($out[$f['clase']])) continue;
        $out[$f['clase']] = ['clase' => $f['clase'], 'nivel' => $nivel !== null && $nivel >= 1 && $nivel <= 20 ? $nivel : null];
    }
    return array_values($out);
}

function favor_stats_contiene(string $texto, array $claves): bool
{
    foreach ($claves as $c) {
        if ($c !== '' && preg_match('~(?<![a-z])' . preg_quote(favor_stats_fold($c), '~') . '(?![a-z])~u', $texto)) return true;
    }
    return false;
}

/** Datos de combate, habilidades e idiomas de una hoja importada (o null). */
function favor_stats_hoja(?string $json, array $crit): ?array
{
    if ($json === null || $json === '') return null;
    $d = json_decode($json, true);
    if (!is_array($d)) return null;
    $h = is_array($d['hoja'] ?? null) ? $d['hoja'] : [];
    $out = [];
    $out['ca'] = favor_stats_int($h['ca'] ?? null, 1, 40);
    $out['ini'] = favor_stats_int($h['iniciativa'] ?? null, -10, 30);
    $vel = (string)($h['velocidad'] ?? '');
    $velN = favor_stats_num($vel);
    if ($velN !== null && preg_match('~\bm\b|metro~iu', $vel) && !preg_match('~pie|ft|feet~iu', $vel)) $velN = round($velN / 1.5) * 5;
    $out['vel'] = $velN !== null && $velN > 0 && $velN <= 200 ? (int)$velN : null;
    $out['pg'] = favor_stats_int($h['pgMax'] ?? null, 1, 999);
    $out['pp'] = favor_stats_int($h['percepcionPasiva'] ?? null, 1, 40);
    $out['bc'] = favor_stats_int($h['competencia'] ?? null, 1, 10);
    $out['xp'] = favor_stats_int($h['experiencia'] ?? null, 0, 10000000);
    $out['dg'] = trim((string)($h['dadosGolpe'] ?? '')) ?: null;
    $out['alin'] = favor_stats_desconocido((string)($h['alineamiento'] ?? ''), $crit) ? null : trim((string)$h['alineamiento']);
    $out['tras'] = favor_stats_desconocido((string)($h['trasfondo'] ?? ''), $crit) ? null : trim((string)$h['trasfondo']);
    $peso = (string)($h['aspecto']['Peso'] ?? '');
    $pesoN = favor_stats_num($peso);
    if ($pesoN !== null && preg_match('~lb|libra~iu', $peso)) $pesoN = round($pesoN * 0.4536, 1);
    $out['peso'] = $pesoN !== null && $pesoN > 0 && $pesoN < 5000 ? $pesoN : null;
    $out['claseNivel'] = trim((string)($h['claseNivel'] ?? '')) ?: null;
    $out['clases'] = $out['claseNivel'] ? favor_stats_clases_niveles($out['claseNivel'], $crit) : [];

    $sal = [];
    $mapSal = ['fuerza' => 'fue', 'destreza' => 'des', 'constitucion' => 'con', 'inteligencia' => 'int', 'sabiduria' => 'sab', 'carisma' => 'car'];
    foreach ((array)($h['salvaciones'] ?? []) as $s) {
        $k = $mapSal[favor_stats_fold((string)($s['name'] ?? ''))] ?? null;
        if ($k === null) continue;
        $sal[$k] = ['v' => favor_stats_int($s['value'] ?? null, -10, 30), 'c' => !empty($s['proficient'])];
    }
    $out['sal'] = $sal ?: null;
    $hab = [];
    foreach ((array)($h['habilidades'] ?? []) as $s) {
        $n = favor_stats_fold((string)($s['name'] ?? ''));
        foreach (FAVOR_STATS_HABILIDADES as $nombre => [, $alias]) {
            if (in_array($n, $alias, true) || $n === favor_stats_fold($nombre)) {
                $hab[$nombre] = ['v' => favor_stats_int($s['value'] ?? null, -10, 30), 'c' => !empty($s['proficient'])];
                break;
            }
        }
    }
    $out['hab'] = $hab ?: null;

    $texto = favor_stats_fold((string)($h['competenciasIdiomas'] ?? ''));
    $out['idiomas'] = [];
    $out['comp'] = [];
    if ($texto !== '') {
        foreach (FAVOR_STATS_IDIOMAS as $nombre => $claves) if ($claves && favor_stats_contiene($texto, $claves)) $out['idiomas'][] = $nombre;
        foreach (FAVOR_STATS_COMPETENCIAS as $nombre => $claves) if (favor_stats_contiene($texto, $claves)) $out['comp'][] = $nombre;
        // «Élfico» y «elfo» (raza) se confunden: solo cuenta si aparece como idioma.
    }
    $out['textoCompetencias'] = $texto !== '';

    $atq = [];
    foreach ((array)($h['ataques'] ?? []) as $a) {
        $nombre = trim((string)($a['name'] ?? ''));
        if ($nombre === '') continue;
        $atq[] = ['n' => mb_substr($nombre, 0, 80, 'UTF-8'), 'b' => favor_stats_int($a['bonus'] ?? null, -10, 30), 'd' => mb_substr(trim((string)($a['damage'] ?? '')), 0, 60, 'UTF-8')];
    }
    $out['atq'] = $atq;
    $conj = is_array($h['conjuros'] ?? null) ? $h['conjuros'] : [];
    $lista = array_values(array_filter(array_map(static fn($x) => trim((string)$x), (array)($conj['lista'] ?? []))));
    $out['magia'] = $conj ? [
        'aptitud' => trim((string)($conj['aptitud'] ?? '')) ?: null,
        'cd' => favor_stats_int($conj['cd'] ?? null, 1, 40),
        'ataque' => favor_stats_int($conj['ataque'] ?? null, -10, 30),
        'n' => count($lista),
        'lista' => array_slice(array_map(static fn($x) => mb_substr($x, 0, 60, 'UTF-8'), $lista), 0, 80),
    ] : null;
    return $out;
}

/* ----------------------------------------------------------------- base */

function favor_stats_base(mysqli $db): array
{
    $crit = favor_stats_criterios();
    $censo = favor_stats_censo($db);
    $jugadores = favor_stats_jugadores($db);
    $ids = array_keys($censo);

    $hojas = [];
    if (favor_stats_tabla_existe($db, 'PersonajeFicha')) {
        $res = $db->query('SELECT PersonajeID, Datos, Importado FROM PersonajeFicha');
        while ($r = $res->fetch_assoc()) $hojas[(string)$r['PersonajeID']] = $r;
        $res->free();
    }
    // Primera aparición documentada en la web (no es la fecha del mundo de campaña).
    $primera = [];
    $anota = static function (string $id, ?string $fecha, string $fuente) use (&$primera): void {
        if ($fecha === null || $fecha === '' || str_starts_with($fecha, '0000')) return;
        $f = substr($fecha, 0, 10);
        if (!isset($primera[$id]) || $f < $primera[$id]['f']) $primera[$id] = ['f' => $f, 'fuente' => $fuente];
    };
    $res = $db->query('SELECT Personaje, MIN(Fecha) FROM Movimiento GROUP BY Personaje');
    while ($r = $res->fetch_row()) $anota((string)$r[0], (string)$r[1], 'Banca (primer movimiento)');
    $res->free();
    if (favor_stats_tabla_existe($db, 'MisionPersonaje')) {
        $res = $db->query('SELECT mp.PersonajeID, MIN(COALESCE(m.Fecha, DATE(m.Creado))) FROM MisionPersonaje mp JOIN Mision m ON m.ID=mp.MisionID GROUP BY mp.PersonajeID');
        while ($r = $res->fetch_row()) $anota((string)$r[0], (string)$r[1], 'Primera misión');
        $res->free();
    }
    $generaciones = [];
    foreach ($censo as $id => $r) $anota($id, (string)($r['PerfilCreado'] ?? ''), 'Expediente de Archivos');

    $personajes = [];
    foreach ($censo as $id => $r) {
        $hoja = isset($hojas[$id]) ? favor_stats_hoja((string)$hojas[$id]['Datos'], $crit) : null;
        $clase = favor_stats_canon('clase', (string)$r['Clase'], $crit);
        $clases = [];
        if ($hoja && $hoja['clases']) $clases = $hoja['clases'];
        elseif ($clase !== null && favor_stats_fold($clase) !== 'multiclase') {
            $cl = favor_stats_clases_niveles((string)$r['Clase'], $crit);
            $clases = $cl ?: [['clase' => $clase, 'nivel' => null]];
        }
        $multi = count($clases) > 1 || ($clase !== null && favor_stats_fold($clase) === 'multiclase');
        if (count($clases) === 1 && $clases[0]['nivel'] === null && $r['Nivel'] !== null) $clases[0]['nivel'] = (int)$r['Nivel'];
        $raza = favor_stats_canon('raza', (string)$r['Raza'], $crit);
        $altura = $r['Altura'] !== null ? (float)$r['Altura'] : null;
        if ($altura !== null && $altura > 20) $altura /= 100;
        if ($altura !== null && ($altura < 0.2 || $altura > 15)) $altura = null;
        $edadRaw = trim((string)$r['Edad']);
        $edad = favor_stats_desconocido($edadRaw, $crit) ? null : favor_stats_num($edadRaw);
        if ($edad !== null && $edad <= 0) $edad = null; // «0» no es una edad real
        $ab = [];
        foreach (FAVOR_STATS_ATRIBUTOS as $k => $col) $ab[$k] = $r[$col] !== null && (int)$r[$col] > 0 ? (int)$r[$col] : null;
        $icon = (string)(($r['PortraitUrl'] ?? '') ?: ($r['IconUrl'] ?? ''));
        $nivel = $r['Nivel'] !== null && (int)$r['Nivel'] > 0 ? (int)$r['Nivel'] : null;
        $personajes[] = [
            'id' => $id,
            'nombre' => trim((string)$r['NombreCompleto']) ?: (string)$r['Nombre'],
            'corto' => (string)$r['Nombre'],
            'jugador' => $r['_dueno'],
            'estado' => $r['_estado'],
            'npc' => $r['_npc'],
            'pendiente' => $r['_pendiente'],
            'mini' => $icon !== '' ? favor_thumb_url($icon) : '',
            'retrato' => trim((string)$r['PortraitUrl']) !== '' ? favor_asset_url((string)$r['PortraitUrl']) : '',
            'raza' => $raza,
            'linaje' => $raza !== null ? (string)($crit['linajes'][$raza] ?? $raza) : null,
            'razaTexto' => trim((string)$r['Raza']) ?: null,
            'tipoCriatura' => favor_stats_canon('tipo', (string)$r['TipoRaza'], $crit),
            'clase' => $clase,
            'clases' => $clases,
            'multiclase' => $multi,
            'nivel' => $nivel ?? (($hoja && $hoja['clases']) ? (array_sum(array_map(static fn($c) => (int)$c['nivel'], $hoja['clases'])) ?: null) : null),
            'nivelFuente' => $nivel !== null ? 'expediente' : (($hoja && $hoja['clases']) ? 'hoja' : null),
            'sexo' => favor_stats_canon('sexo', (string)$r['Sexo'], $crit),
            'edad' => $edad,
            'edadTexto' => $edadRaw !== '' ? $edadRaw : null,
            'altura' => $altura !== null ? round($altura, 2) : null,
            'peso' => $hoja['peso'] ?? null,
            'ab' => $ab,
            'dotes' => $r['Dotes'] !== null ? (int)$r['Dotes'] : null,
            'amenaza' => favor_stats_canon('amenaza', (string)$r['NivelAmenaza'], $crit),
            'hoja' => $hoja,
            'hojaFecha' => isset($hojas[$id]) ? substr((string)$hojas[$id]['Importado'], 0, 10) : null,
            'primera' => $primera[$id] ?? null,
        ];
    }

    return [
        'version' => FAVOR_STATS_VERSION,
        'generado' => gmdate('c'),
        'personajes' => $personajes,
        'jugadores' => array_values($jugadores),
        'estados' => array_map(static fn($v) => $v['color'], FAVOR_ESTADOS),
        'habilidades' => array_map(static fn($v) => $v[0], FAVOR_STATS_HABILIDADES),
        'criterios' => favor_stats_criterios_publicos($crit),
        'fuentes' => [
            'hojas' => count(array_intersect_key($hojas, $censo)),
            'grupos' => 'NPC, Muertos, Personajes Fuera y Retirados son grupos de la Banca, no jugadores.',
        ],
    ];
}

function favor_stats_criterios_publicos(array $crit): array
{
    return [
        'clases' => $crit['clases'] ?? [],
        'roles' => $crit['roles'] ?? [],
        'linajes' => $crit['linajes'] ?? [],
        'alias' => $crit['alias'] ?? [],
        'desconocidos' => $crit['desconocidos'] ?? [],
        'salon' => $crit['salon'] ?? [],
        'origen' => $crit['_origen'] ?? 'semilla',
    ];
}

/* ------------------------------------------------------------- economía */

/** Clase de un movimiento según su motivo (los textos los escribe la web). */
function favor_stats_mov_tipo(string $tipo, string $motivo): string
{
    $m = favor_stats_fold($motivo);
    if ($tipo === 'initial') return 'inicial';
    if ($tipo === 'exchange') return 'cambio';
    if (str_starts_with($m, 'fusion #') || str_starts_with($m, 'prueba de fusion')) return 'fusion';
    if (str_starts_with($m, 'transferencia a ') || str_starts_with($m, 'transferencia de ')) return 'transferencia';
    if ($tipo === 'correction') return 'correccion';
    if (str_starts_with($m, 'recompensa de mision')) return 'mision';
    if (str_starts_with($m, 'compra anulada')) return 'reembolso';
    if (str_starts_with($m, 'compra en ') || str_starts_with($m, 'compra:') || str_starts_with($m, 'pedido ')) return 'tienda';
    if (str_starts_with($m, 'venta al gremio') || str_starts_with($m, 'venta de ')) return 'venta';
    return $tipo === 'add' ? 'ingreso' : 'gasto';
}

function favor_stats_cobre(array $r, string $pref = ''): int
{
    return (int)$r[$pref . 'Platino'] * 1000 + (int)$r[$pref . 'Oro'] * 100 + (int)$r[$pref . 'Plata'] * 10 + (int)$r[$pref . 'Cobre'];
}

function favor_stats_economia(mysqli $db): array
{
    $censo = favor_stats_censo($db);
    $saldos = [];
    foreach ($censo as $id => $r) if (!$r['_npc']) $saldos[$id] = favor_stats_cobre($r);

    $porPj = [];
    $mensual = [];
    $grandes = [];
    $transfer = [];
    $tiendas = [];
    $objetos = [];
    $res = $db->query('SELECT ID, Personaje, Fecha, Tipo, DeltaPlatino, DeltaOro, DeltaPlata, DeltaCobre, Motivo FROM Movimiento ORDER BY Fecha, ID');
    $pendTransfer = [];
    while ($r = $res->fetch_assoc()) {
        $id = (string)$r['Personaje'];
        if (!isset($saldos[$id])) continue; // NPC o fila fuera del censo
        $delta = favor_stats_cobre($r, 'Delta');
        $clase = favor_stats_mov_tipo((string)$r['Tipo'], (string)$r['Motivo']);
        $mes = substr((string)$r['Fecha'], 0, 7);
        $p = &$porPj[$id];
        $p ??= ['n' => 0, 'primero' => null, 'ultimo' => null, 'suma' => 0, 'por' => []];
        $p['n']++;
        $p['primero'] ??= substr((string)$r['Fecha'], 0, 10);
        $p['ultimo'] = substr((string)$r['Fecha'], 0, 10);
        $p['suma'] += $delta;
        $p['por'][$clase] = ($p['por'][$clase] ?? 0) + $delta;
        unset($p);
        $mensual[$mes][$clase] = ($mensual[$mes][$clase] ?? 0) + $delta;
        if (in_array($clase, ['ingreso', 'gasto', 'mision', 'tienda', 'venta'], true) && $delta !== 0) {
            $grandes[] = ['id' => $id, 'f' => substr((string)$r['Fecha'], 0, 10), 'c' => $delta, 'clase' => $clase, 'motivo' => mb_substr((string)$r['Motivo'], 0, 120, 'UTF-8')];
        }
        if ($clase === 'tienda' && $delta < 0 && preg_match('~^compra en (?:la |el )?(.+?)(?::\s*(.+))?$~iu', trim((string)$r['Motivo']), $mm)) {
            $t = trim($mm[1]);
            $tiendas[$t]['c'] = ($tiendas[$t]['c'] ?? 0) - $delta;
            $tiendas[$t]['n'] = ($tiendas[$t]['n'] ?? 0) + 1;
            if (!empty($mm[2])) {
                $o = preg_replace('~^\d+\s*×\s*~u', '', trim($mm[2]));
                $objetos[$o] = ($objetos[$o] ?? 0) + 1;
            }
        }
        if ($clase === 'transferencia') {
            // Las dos mitades de una transferencia se guardan con la misma hora exacta.
            $k = (string)$r['Fecha'] . '|' . abs($delta);
            if (isset($pendTransfer[$k]) && $pendTransfer[$k]['c'] === -$delta) {
                $o = $pendTransfer[$k];
                unset($pendTransfer[$k]);
                [$de, $a] = $delta > 0 ? [$o['id'], $id] : [$id, $o['id']];
                $transfer[] = ['de' => $de, 'a' => $a, 'c' => abs($delta), 'f' => substr((string)$r['Fecha'], 0, 10)];
            } else {
                $pendTransfer[$k] = ['id' => $id, 'c' => $delta];
            }
        }
    }
    $res->free();

    // Compras al instante de las tiendas temáticas (tiendas/compras.json).
    $compras = is_file(dirname(__DIR__) . '/tiendas/compras.json') ? json_decode((string)@file_get_contents(dirname(__DIR__) . '/tiendas/compras.json'), true) : [];
    foreach ((array)$compras as $c) {
        if (!is_array($c) || empty($c['charge']) || !empty($c['refund']) || in_array((string)($c['state'] ?? ''), ['anulada', 'anulado', 'devuelta'], true)) continue;
        $id = (string)($c['characterId'] ?? '');
        $t = (string)($c['shopName'] ?? $c['shop'] ?? 'Tienda');
        $tiendas[$t]['c'] = ($tiendas[$t]['c'] ?? 0) + (int)($c['charge']['copper'] ?? $c['copper'] ?? 0);
        $tiendas[$t]['n'] = ($tiendas[$t]['n'] ?? 0) + 1;
        $o = (string)($c['item'] ?? '');
        if ($o !== '') $objetos[$o] = ($objetos[$o] ?? 0) + max(1, (int)($c['qty'] ?? 1));
        unset($id);
    }

    usort($grandes, static fn($a, $b) => abs($b['c']) <=> abs($a['c']));
    $mayIngresos = array_slice(array_values(array_filter($grandes, static fn($g) => $g['c'] > 0)), 0, 12);
    $mayGastos = array_slice(array_values(array_filter($grandes, static fn($g) => $g['c'] < 0)), 0, 12);
    arsort($objetos);
    ksort($mensual);
    // Comprobación: la suma de movimientos de cada personaje debería dar su saldo.
    $cuadran = 0;
    $conMov = 0;
    foreach ($saldos as $id => $s) {
        if (!isset($porPj[$id])) continue;
        $conMov++;
        if ($porPj[$id]['suma'] === $s) $cuadran++;
    }
    $tiendasL = [];
    foreach ($tiendas as $n => $t) $tiendasL[] = ['tienda' => $n, 'c' => $t['c'], 'n' => $t['n']];
    usort($tiendasL, static fn($a, $b) => $b['c'] <=> $a['c']);
    $objL = [];
    foreach (array_slice($objetos, 0, 20, true) as $n => $k) $objL[] = ['objeto' => (string)$n, 'n' => $k];

    return [
        'saldos' => $saldos,
        'movimientos' => $porPj,
        'mensual' => $mensual,
        'mayoresIngresos' => $mayIngresos,
        'mayoresGastos' => $mayGastos,
        'transferencias' => $transfer,
        'tiendas' => $tiendasL,
        'objetosComprados' => $objL,
        'cuadre' => ['conMovimientos' => $conMov, 'cuadran' => $cuadran],
        'monedas' => ['ppt' => 1000, 'po' => 100, 'pl' => 10, 'pc' => 1],
        'nota' => 'Valores en cobre (1 po = 100 pc). Las transferencias entre personajes, los cambios de moneda y los ajustes de fusiones no crean dinero.',
    ];
}

/* ----------------------------------------------------------- inventario */

function favor_stats_catalogo_precios(mysqli $db): array
{
    $precios = [];
    $root = dirname(__DIR__);
    if (function_exists('favor_price_copper') || is_file(__DIR__ . '/tiendas.php')) require_once __DIR__ . '/tiendas.php';
    foreach (['lapocionpicante', 'ladamadelasllamas', 'balas-y-sangre', 'lavaritaeconomica'] as $dir) {
        $raw = json_decode((string)@file_get_contents("$root/tiendas/$dir/productos.json"), true);
        foreach ((array)$raw as $p) {
            if (!is_array($p) || empty($p['name'])) continue;
            $c = function_exists('favor_price_copper') ? favor_price_copper((string)($p['price'] ?? '')) : null;
            if ($c !== null) $precios[favor_stats_fold((string)$p['name'])] ??= ['c' => $c, 'fuente' => 'Tienda'];
        }
    }
    if (favor_stats_tabla_existe($db, 'ArmaObjeto')) {
        $res = $db->query('SELECT Nombre, CosteCobre, Tipo, TiposDano FROM ArmaObjeto');
        while ($r = $res->fetch_assoc()) {
            if ($r['CosteCobre'] !== null) $precios[favor_stats_fold((string)$r['Nombre'])] ??= ['c' => (int)$r['CosteCobre'], 'fuente' => 'Armas y Armaduras'];
        }
        $res->free();
    }
    return $precios;
}

function favor_stats_rarezas(): array
{
    $ruta = dirname(__DIR__) . '/wikidot/data/objetos.json';
    $d = is_file($ruta) ? json_decode((string)@file_get_contents($ruta), true) : null;
    $out = [];
    foreach ((array)($d['srd'] ?? []) as $o) {
        if (!is_array($o) || empty($o['rareza'])) continue;
        foreach ([(string)($o['n'] ?? ''), (string)($o['en'] ?? '')] as $n) if ($n !== '') $out[favor_stats_fold($n)] = (string)$o['rareza'];
    }
    return $out;
}

function favor_stats_inventario(mysqli $db): array
{
    $censo = favor_stats_censo($db);
    $precios = favor_stats_catalogo_precios($db);
    $rarezas = favor_stats_rarezas();
    $pociones = ['pocion', 'potion', 'heridas leves', 'heridas graves', 'curacion'];
    $consumibles = ['pocion', 'potion', 'pergamino', 'scroll', 'flecha', 'virote', 'bala', 'racion', 'antorcha', 'aceite', 'elixir', 'veneno', 'antidoto', 'municion'];
    $items = [];
    $res = $db->query('SELECT ID, PersonajeID, Nombre, Categoria, Cantidad, Equipado, Creado FROM InventarioItem');
    while ($r = $res->fetch_assoc()) {
        $id = (string)$r['PersonajeID'];
        if (!isset($censo[$id])) continue;
        $nombre = trim((string)$r['Nombre']);
        $k = favor_stats_fold($nombre);
        $cat = trim((string)$r['Categoria']) ?: 'Objeto';
        $rareza = $rarezas[$k] ?? null;
        $magico = favor_stats_fold($cat) === 'objeto magico' || ($rareza !== null && favor_stats_fold($rareza) !== 'comun') || (bool)preg_match('~\+[1-3]\b~', $nombre);
        $items[] = [
            'p' => $id,
            'n' => mb_substr($nombre, 0, 120, 'UTF-8'),
            'k' => $k,
            'cat' => $cat,
            'q' => max(1, (int)$r['Cantidad']),
            'eq' => (int)$r['Equipado'] === 1,
            'mag' => $magico,
            'rar' => $rareza,
            'poc' => favor_stats_contiene($k, $pociones),
            'cons' => favor_stats_contiene($k, $consumibles),
            'val' => $precios[$k]['c'] ?? null,
            'valF' => $precios[$k]['fuente'] ?? null,
            'f' => substr((string)$r['Creado'], 0, 10),
        ];
    }
    $res->free();
    return ['items' => $items, 'rarezasDisponibles' => (bool)$rarezas, 'preciosConocidos' => count($precios)];
}

/**
 * Lo que cada quien puede ver del Inventario: el total del gremio sin
 * nombres para todos los que entran; el detalle por personaje solo de los
 * propios, de los que tienen acceso aceptado, o todos si es el DM.
 */
function favor_stats_inventario_para(mysqli $db, ?array $user, array $inv): array
{
    if (!$user) return ['bloqueado' => true, 'motivo' => 'El Inventario es privado: entra con tu cuenta para ver sus estadísticas.'];
    $admin = ($user['role'] ?? '') === 'admin';
    $censo = favor_stats_censo($db);
    $acceso = is_file(__DIR__ . '/inventario-acceso.php');
    if ($acceso) require_once __DIR__ . '/inventario-acceso.php';
    $visibles = [];
    foreach ($censo as $id => $r) {
        $pj = ['ID' => $id, 'Jugador' => (string)$r['Jugador'], 'DuenoReal' => $r['_dueno'] ?: null];
        if ($admin) $visibles[$id] = true;
        elseif ($acceso && function_exists('favor_acceso_puede_ver')) {
            try { if (favor_acceso_puede_ver($db, $user, $pj)) $visibles[$id] = true; } catch (Throwable) {}
        } elseif (favor_personaje_puede_editar($user, $pj)) $visibles[$id] = true;
    }
    $detalle = [];
    // Totales del gremio SIN dueños: así nadie deduce el inventario ajeno.
    $g = ['filas' => 0, 'unidades' => 0, 'magicos' => 0, 'pociones' => 0, 'consumibles' => 0, 'equipados' => 0,
        'conValor' => 0, 'sinValor' => 0, 'valor' => 0, 'categorias' => [], 'rarezas' => [], 'nombres' => [], 'personajes' => 0];
    $conObjetos = [];
    foreach ($inv['items'] as $it) {
        if (isset($visibles[$it['p']])) $detalle[] = $it;
        $conObjetos[$it['p']] = true;
        $g['filas']++;
        $g['unidades'] += $it['q'];
        if ($it['mag']) $g['magicos'] += $it['q'];
        if ($it['poc']) $g['pociones'] += $it['q'];
        if ($it['cons']) $g['consumibles'] += $it['q'];
        if ($it['eq']) $g['equipados']++;
        if ($it['val'] !== null) { $g['conValor']++; $g['valor'] += $it['val'] * $it['q']; } else $g['sinValor']++;
        $g['categorias'][$it['cat']] = ($g['categorias'][$it['cat']] ?? 0) + $it['q'];
        $r = $it['rar'] ?? ($it['mag'] ? 'Mágico, rareza sin registrar' : null);
        if ($r !== null) $g['rarezas'][$r] = ($g['rarezas'][$r] ?? 0) + $it['q'];
        $n = &$g['nombres'][$it['k']];
        $n ??= ['n' => $it['n'], 'q' => 0, 'pj' => [], 'mag' => $it['mag'], 'cat' => $it['cat']];
        $n['q'] += $it['q'];
        $n['pj'][$it['p']] = true;
        unset($n);
    }
    $g['personajes'] = count($conObjetos);
    $nombres = [];
    $unicos = 0;
    foreach ($g['nombres'] as $n) {
        $tenedores = count($n['pj']);
        if ($tenedores === 1) $unicos++;
        // Un objeto que solo tiene un personaje no se nombra (diría de quién es).
        if ($tenedores >= 2) $nombres[] = ['n' => $n['n'], 'q' => $n['q'], 'pj' => $tenedores, 'mag' => $n['mag'], 'cat' => $n['cat']];
    }
    usort($nombres, static fn($a, $b) => $b['pj'] <=> $a['pj'] ?: $b['q'] <=> $a['q']);
    $g['distintos'] = count($g['nombres']);
    $g['exclusivos'] = $unicos;
    $g['nombres'] = array_slice($nombres, 0, 40);
    arsort($g['categorias']);
    arsort($g['rarezas']);
    return [
        'bloqueado' => false,
        'admin' => $admin,
        'visibles' => array_keys($visibles),
        'detalle' => $detalle,
        'gremio' => $g,
        'rarezasDisponibles' => $inv['rarezasDisponibles'],
        'preciosConocidos' => $inv['preciosConocidos'],
    ];
}

/* -------------------------------------------------------------- misiones */

function favor_stats_misiones(mysqli $db): array
{
    if (!favor_stats_tabla_existe($db, 'Mision') || !favor_stats_tabla_existe($db, 'MisionPersonaje')) return ['instaladas' => false, 'misiones' => []];
    $censo = favor_stats_censo($db);
    $cols = 'ID, Nombre, Fecha, Tipo, Estado, RecompensaGeneral, Creado, Actualizado';
    $conRec = favor_stats_columna_existe($db, 'Mision', 'RecompensaCantidad');
    if ($conRec) $cols .= ', RecompensaCantidad, RecompensaMoneda, RecompensaModo';
    $mis = [];
    $res = $db->query("SELECT $cols FROM Mision ORDER BY COALESCE(Fecha, DATE(Creado)), ID");
    while ($r = $res->fetch_assoc()) {
        $mis[(int)$r['ID']] = [
            'id' => (int)$r['ID'],
            'nombre' => (string)$r['Nombre'],
            'fecha' => $r['Fecha'] !== null ? (string)$r['Fecha'] : null,
            'creada' => substr((string)$r['Creado'], 0, 10),
            'cerrada' => in_array((string)$r['Estado'], ['Completada', 'Fallida', 'Cancelada'], true) ? substr((string)$r['Actualizado'], 0, 10) : null,
            'tipo' => trim((string)$r['Tipo']) ?: null,
            'estado' => (string)$r['Estado'],
            'recompensa' => $conRec && $r['RecompensaCantidad'] !== null ? ['cant' => (int)$r['RecompensaCantidad'], 'mon' => (string)$r['RecompensaMoneda'], 'modo' => (string)$r['RecompensaModo']] : null,
            'recompensaTexto' => (string)$r['RecompensaGeneral'],
            'p' => [],
        ];
    }
    $res->free();
    $res = $db->query('SELECT MisionID, PersonajeID, NombreSnapshot, ClaseSnapshot, NivelSnapshot, Recompensa FROM MisionPersonaje');
    while ($r = $res->fetch_assoc()) {
        $m = (int)$r['MisionID'];
        if (!isset($mis[$m])) continue;
        $id = favor_personaje_resolver($db, (string)$r['PersonajeID']);
        $mis[$m]['p'][] = [
            'id' => isset($censo[$id]) ? $id : null,
            'nombre' => (string)$r['NombreSnapshot'],
            'clase' => trim((string)$r['ClaseSnapshot']) ?: null,
            'nivel' => $r['NivelSnapshot'] !== null ? (int)$r['NivelSnapshot'] : null,
            'rec' => trim((string)$r['Recompensa']) !== '' ? favor_stats_num((string)$r['Recompensa']) : null,
            'recTexto' => (string)$r['Recompensa'],
        ];
    }
    $res->free();
    $pagos = [];
    if (favor_stats_tabla_existe($db, 'MisionPago')) {
        $cols = favor_stats_columna_existe($db, 'MisionPago', 'Cobre') ? 'MisionID, PersonajeID, Cobre' : null;
        if ($cols) {
            $res = $db->query("SELECT $cols FROM MisionPago");
            while ($r = $res->fetch_assoc()) $pagos[] = ['m' => (int)$r['MisionID'], 'id' => favor_personaje_resolver($db, (string)$r['PersonajeID']), 'c' => (int)$r['Cobre']];
            $res->free();
        }
    }
    return ['instaladas' => true, 'misiones' => array_values($mis), 'pagos' => $pagos];
}

/* ------------------------------------------------------------ relaciones */

const FAVOR_STATS_VINCULOS = [
    'familia' => ['Familia', '#c9982b'], 'amistad' => ['Amistad', '#4f9a4c'], 'amor' => ['Amor', '#c8558f'], 'aliados' => ['Aliados', '#4a83bd'],
    'mentor' => ['Mentor y alumno', '#8a68c4'], 'rivalidad' => ['Rivalidad', '#d47b2c'], 'enemistad' => ['Enemistad', '#b83a33'], 'otro' => ['Otro', '#8c7d68'],
];

function favor_stats_vinculo_adivinar(string $tipo): string
{
    // La misma idea que rel_guess_vinculo() de relaciones.php (solo si falta la columna Vinculo).
    $t = favor_stats_fold($tipo);
    foreach ([
        'familia' => ['herman', 'padre', 'madre', 'hij', 'prim', 'tio', 'tia', 'abuel', 'famil', 'sobrin', 'espos', 'gemel'],
        'amor' => ['amor', 'novi', 'pareja', 'amante', 'romance', 'follaron', 'enamor', 'beso'],
        'enemistad' => ['enemig', 'odio', 'nemesis'],
        'rivalidad' => ['rival', 'compet'],
        'mentor' => ['mentor', 'maestr', 'alumn', 'tutor', 'aprendiz', 'recluta', 'comandante'],
        'amistad' => ['amig', 'amistad'],
        'aliados' => ['alia', 'compa', 'unidos', 'socio', 'equipo'],
    ] as $k => $claves) foreach ($claves as $c) if (str_contains($t, $c)) return $k;
    return 'otro';
}

function favor_stats_relaciones(mysqli $db): array
{
    if (!favor_stats_tabla_existe($db, 'PersonajeRelacion')) return ['relaciones' => [], 'vinculos' => FAVOR_STATS_VINCULOS];
    $censo = favor_stats_censo($db);
    $conV = favor_stats_columna_existe($db, 'PersonajeRelacion', 'Vinculo');
    $res = $db->query('SELECT ID, PersonajeA, PersonajeB, Tipo, ' . ($conV ? 'Vinculo' : "'' AS Vinculo") . ', Creado FROM PersonajeRelacion');
    $out = [];
    $vistos = [];
    while ($r = $res->fetch_assoc()) {
        $a = favor_personaje_resolver($db, (string)$r['PersonajeA']);
        $b = favor_personaje_resolver($db, (string)$r['PersonajeB']);
        if (!isset($censo[$a], $censo[$b]) || $a === $b) continue;
        $par = $a < $b ? "$a|$b" : "$b|$a";
        if (isset($vistos[$par])) continue; // el par ya cuenta (es una relación mutua)
        $vistos[$par] = true;
        $v = (string)$r['Vinculo'];
        if (!isset(FAVOR_STATS_VINCULOS[$v])) $v = favor_stats_vinculo_adivinar((string)$r['Tipo']);
        $out[] = ['a' => $a, 'b' => $b, 'tipo' => (string)$r['Tipo'], 'v' => $v, 'f' => substr((string)$r['Creado'], 0, 10)];
    }
    $res->free();
    return ['relaciones' => $out, 'vinculos' => FAVOR_STATS_VINCULOS, 'dirigidas' => false];
}

/* --------------------------------------------------------------- historia */

function favor_stats_historia(mysqli $db): array
{
    $censo = favor_stats_censo($db);
    $niveles = [];
    if (favor_stats_tabla_existe($db, 'PersonajeVersion')) {
        // Cada versión guarda el expediente de ese momento: es historia real (desde el esquema 6).
        $res = $db->query("SELECT PersonajeID, Fecha, Origen, Perfil FROM PersonajeVersion ORDER BY Fecha, ID");
        while ($r = $res->fetch_assoc()) {
            $id = (string)$r['PersonajeID'];
            if (!isset($censo[$id])) continue;
            $p = json_decode((string)$r['Perfil'], true);
            $n = is_array($p) && isset($p['Nivel']) && (int)$p['Nivel'] > 0 ? (int)$p['Nivel'] : null;
            if ($n === null) continue;
            $niveles[] = ['id' => $id, 'f' => substr((string)$r['Fecha'], 0, 10), 'n' => $n, 'fuente' => (string)$r['Origen'] === 'migracion' ? 'Estado al activar el historial' : 'Versión del expediente'];
        }
        $res->free();
    }
    if (favor_stats_tabla_existe($db, 'MisionPersonaje')) {
        $res = $db->query('SELECT mp.PersonajeID, COALESCE(m.Fecha, DATE(m.Creado)) AS F, mp.NivelSnapshot FROM MisionPersonaje mp JOIN Mision m ON m.ID=mp.MisionID WHERE mp.NivelSnapshot IS NOT NULL AND mp.NivelSnapshot>0');
        while ($r = $res->fetch_assoc()) {
            $id = favor_personaje_resolver($db, (string)$r['PersonajeID']);
            if (isset($censo[$id])) $niveles[] = ['id' => $id, 'f' => (string)$r['F'], 'n' => (int)$r['NivelSnapshot'], 'fuente' => 'Nivel anotado en una misión'];
        }
        $res->free();
    }
    usort($niveles, static fn($a, $b) => strcmp($a['f'], $b['f']));
    $magicos = [];
    $res = $db->query("SELECT PersonajeID, DATE(Creado) AS F, Cantidad FROM InventarioItem WHERE Categoria='Objeto mágico'");
    while ($r = $res->fetch_assoc()) if (isset($censo[(string)$r['PersonajeID']])) $magicos[] = ['f' => (string)$r['F'], 'q' => (int)$r['Cantidad']];
    $res->free();
    $tiradas = [];
    if (favor_stats_tabla_existe($db, 'TiradaEstadistica')) {
        $res = $db->query("SELECT DATE_FORMAT(COALESCE(LanzadaEn, CreadoEn),'%Y-%m') AS M, COUNT(*) AS N, AVG(Total) AS T FROM TiradaEstadistica WHERE Estado='completa' GROUP BY M ORDER BY M");
        while ($r = $res->fetch_assoc()) $tiradas[] = ['m' => (string)$r['M'], 'n' => (int)$r['N'], 'total' => $r['T'] !== null ? round((float)$r['T'], 2) : null];
        $res->free();
    }
    return [
        'niveles' => $niveles,
        'magicos' => $magicos,
        'tiradas' => $tiradas,
        'notas' => [
            'Las fechas son de la web (cuándo se registró algo), no del calendario del mundo de campaña.',
            'La web empezó a guardar datos el 9 de agosto de 2026; lo anterior no está registrado.',
            'Muertes y retiros no guardan fecha: solo se sabe el estado actual.',
            'Objetos mágicos: solo los que siguen en algún inventario (los gastados o vendidos no dejan rastro).',
        ],
    ];
}

/* --------------------------------------------- tiradas (solo dueño o DM) */

/** Generaciones de estadísticas del Archivo de Tiradas que la persona puede ver. */
function favor_stats_tiradas_para(mysqli $db, ?array $user): array
{
    if (!$user || !favor_stats_tabla_existe($db, 'TiradaEstadistica')) return ['disponible' => favor_stats_tabla_existe($db, 'TiradaEstadistica'), 'porPersonaje' => [], 'porJugador' => []];
    $admin = ($user['role'] ?? '') === 'admin';
    $where = "Estado='completa'" . ($admin ? '' : ' AND JugadorID=?');
    $st = $db->prepare("SELECT JugadorID, PersonajeID, V1,V2,V3,V4,V5,V6, Total, COALESCE(ElegidaEn, LanzadaEn, CreadoEn) AS F FROM TiradaEstadistica WHERE $where ORDER BY F");
    if (!$admin) { $pid = (string)($user['playerId'] ?? ''); $st->bind_param('s', $pid); }
    $st->execute();
    $res = $st->get_result();
    $pp = [];
    $pj = [];
    while ($r = $res->fetch_assoc()) {
        $j = (string)$r['JugadorID'];
        $pj[$j]['n'] = ($pj[$j]['n'] ?? 0) + 1;
        $pj[$j]['suma'] = ($pj[$j]['suma'] ?? 0) + (int)$r['Total'];
        if ($r['PersonajeID'] !== null && $r['PersonajeID'] !== '') {
            $id = favor_personaje_resolver($db, (string)$r['PersonajeID']);
            $pp[$id] = ['v' => array_map('intval', [$r['V1'], $r['V2'], $r['V3'], $r['V4'], $r['V5'], $r['V6']]), 'total' => (int)$r['Total'], 'f' => substr((string)$r['F'], 0, 10)];
        }
    }
    $st->close();
    foreach ($pj as &$x) $x['media'] = $x['n'] ? round($x['suma'] / $x['n'], 1) : null;
    unset($x);
    return ['disponible' => true, 'porPersonaje' => $pp, 'porJugador' => $pj, 'pagina' => is_file(dirname(__DIR__) . '/tiradas/index.php')];
}
