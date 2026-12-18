<?php
declare(strict_types=1);

require_once __DIR__ . '/tiendas.php';
require_once __DIR__ . '/tablon.php';
require_once __DIR__ . '/versiones.php';
require_once __DIR__ . '/biblioteca.php';

/*
 * Caza de Pieles · Mathius «el Curtidor».
 *
 * Además del mostrador (productos.json, compras con el motor común de
 * includes/tiendas.php), Mathius tiene dos cosas propias:
 *
 *  1. Carteles de caza (tiendas/cazadepieles/data/carteles.json, dato vivo;
 *     semilla carteles.semilla.json). Aceptar un cartel crea una misión REAL
 *     del Tablón (tablas Mision y MisionPersonaje, Tipo «Encargo de Mathius»,
 *     clase «caza», recompensa en monedas «total a repartir»). La verdad del
 *     encargo es esa misión: el DM la termina aquí o en el Tablón y la
 *     recompensa se paga con includes/recompensas.php (MisionPago, sin pagar
 *     dos veces). Aquí solo se guarda qué misión salió de qué cartel.
 *
 *  2. Compra de pieles: el jugador lleva una pieza de su Inventario a tasar;
 *     el DM pone el precio y, al pagar, en UNA transacción sale la pieza del
 *     Inventario y entra el oro a la Banca. Se puede deshacer.
 *
 * Encargos y pieles: tiendas/cazadepieles/data/encargos.json (dato vivo), con
 * candado + archivo temporal + rename. Nginx ya niega *.json y *.lock.
 */

const FAVOR_CAZA_SHOP = 'caza-de-pieles';
const FAVOR_CAZA_DIR = __DIR__ . '/../tiendas/cazadepieles';
const FAVOR_CAZA_CARTELES = FAVOR_CAZA_DIR . '/data/carteles.json';
const FAVOR_CAZA_ENCARGOS = FAVOR_CAZA_DIR . '/data/encargos.json';
/** Imágenes de carteles nuevos que sube el admin (dato vivo dentro de media/, va en el respaldo). */
const FAVOR_CAZA_IMAGENES = 'media/tiendas/cazadepieles/carteles';
/** Tipo de las misiones que salen de los carteles (así se reconocen en el Tablón y en Archivos). */
const FAVOR_CAZA_TIPO = 'Encargo de Mathius';
/** Calidad de una piel: [nombre, multiplicador del precio de Mathius]. */
const FAVOR_CAZA_CALIDADES = [
    'destrozada' => ['Destrozada', 0.25],
    'danada' => ['Dañada', 0.5],
    'normal' => ['Normal', 1.0],
    'buena' => ['Buena', 1.25],
    'excelente' => ['Excelente', 1.5],
];
/** Una piel curtida (Kit de curtiduría) vale un 25 % más. */
const FAVOR_CAZA_CURTIDA = 1.25;
const FAVOR_CAZA_PELIGROS = [1 => 'Presa menor', 2 => 'Presa mayor', 3 => 'Bestia peligrosa', 4 => 'Monstruo', 5 => 'Leyenda'];
const FAVOR_CAZA_ESTADOS = ['abierto' => 'Abierto', 'cerrado' => 'Temporada cerrada', 'oculto' => 'Oculto (solo el DM)'];
const FAVOR_CAZA_MAX_GRUPO = 12;
const FAVOR_CAZA_MAX_PO = 1000000;
const FAVOR_CAZA_REGISTRO_MAX = 400;
const FAVOR_CAZA_PIELES_MAX = 600;

/* ------------------------------------------------------------------
 * Archivos JSON con candado
 * ------------------------------------------------------------------ */

function favor_caza_leer(string $file): array
{
    if ($file === FAVOR_CAZA_CARTELES) {
        favor_dato_vivo($file);
        // Si la carpeta data/ aún no se puede escribir, se muestra la semilla (solo lectura).
        if (!is_file($file)) $file = preg_replace('/\.json$/', '.semilla.json', $file);
    }
    $data = is_file($file) ? json_decode((string)file_get_contents($file), true) : null;
    return is_array($data) ? $data : [];
}

/** Lee, cambia y guarda un JSON de la tienda con candado. $change($data, &$result) devuelve los datos nuevos. */
function favor_caza_actualizar(string $file, callable $change): mixed
{
    $dir = dirname($file);
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) throw new RuntimeException('No pude crear tiendas/cazadepieles/data/. Revisa los permisos (755, dueño www).');
    $lock = @fopen($file . '.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude abrir el candado de los datos de Mathius. En aaPanel, la carpeta tiendas/cazadepieles/data/ necesita permiso 755 y dueño www.');
    try {
        flock($lock, LOCK_EX);
        // Antes de tocar la base: si luego no se pudiera guardar, quedaría una misión sin su cartel.
        if (!is_writable($dir)) throw new RuntimeException('No puedo escribir en tiendas/cazadepieles/data/. En aaPanel: permiso 755 y dueño www.');
        $data = favor_caza_leer($file);
        $result = null;
        $data = $change($data, $result);
        $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
        $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || @file_put_contents($tmp, $json . "\n") === false || !@rename($tmp, $file)) {
            @unlink($tmp);
            throw new RuntimeException('No pude guardar los datos de Mathius. Revisa los permisos de tiendas/cazadepieles/data/.');
        }
        return $result;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function favor_caza_encargos_datos(): array
{
    $d = favor_caza_leer(FAVOR_CAZA_ENCARGOS);
    foreach (['encargos', 'pieles', 'registro'] as $k) {
        $d[$k] = array_values(array_filter(is_array($d[$k] ?? null) ? $d[$k] : [], 'is_array'));
    }
    return $d;
}

/** Anota en el registro de Mathius (lo ve el DM). */
function favor_caza_anotar(array &$data, string $tipo, string $texto, string $por): void
{
    $data['registro'] = array_values(array_filter(is_array($data['registro'] ?? null) ? $data['registro'] : [], 'is_array'));
    $data['registro'][] = ['at' => date('c'), 'tipo' => $tipo, 'texto' => mb_substr($texto, 0, 400, 'UTF-8'), 'por' => mb_substr($por, 0, 100, 'UTF-8')];
    $data['registro'] = array_slice($data['registro'], -FAVOR_CAZA_REGISTRO_MAX);
}

function favor_caza_autor(array $user): string
{
    return mb_substr((string)($user['displayName'] ?? $user['username'] ?? 'Mathius'), 0, 100, 'UTF-8');
}

function favor_caza_es_admin(?array $user): bool
{
    return favor_discount_is_admin($user);
}

function favor_caza_requiere_admin(?array $user): void
{
    if (!favor_caza_es_admin($user)) throw new RuntimeException('Solo el DM puede hacer eso.');
}

/* ------------------------------------------------------------------
 * Carteles
 * ------------------------------------------------------------------ */

function favor_caza_texto(mixed $v, int $max): string
{
    $v = trim(str_replace("\r", '', (string)$v));
    return mb_substr($v, 0, $max, 'UTF-8');
}

/** Ruta de la imagen del cartel desde la raíz de la web, o '' si no es válida o no existe. */
function favor_caza_imagen_rel(string $img): string
{
    $img = trim($img);
    if (preg_match('#^assets/bestias/[a-z0-9-]{1,80}\.webp$#', $img)) $img = 'tiendas/cazadepieles/' . $img;
    if (!preg_match('#^(tiendas/cazadepieles/assets/bestias|' . preg_quote(FAVOR_CAZA_IMAGENES, '#') . ')/[a-z0-9-]{1,80}\.webp$#', $img)) return '';
    return is_file(__DIR__ . '/../' . $img) ? $img : '';
}

/** Miniatura (360 px) de la imagen, si existe; si no, la misma imagen. */
function favor_caza_mini_rel(string $rel): string
{
    if ($rel === '') return '';
    $mini = dirname($rel) . '/mini/' . basename($rel);
    return is_file(__DIR__ . '/../' . $mini) ? $mini : $rel;
}

/** Deja un cartel con tipos y límites seguros (lo que venga de la semilla, del archivo o del admin). */
function favor_caza_cartel_limpio(array $c, array $productIds): ?array
{
    $id = strtolower(trim((string)($c['id'] ?? '')));
    if (!preg_match('/^[a-z0-9][a-z0-9-]{0,59}$/', $id)) return null;
    $nombre = favor_caza_texto($c['nombre'] ?? '', 80);
    if ($nombre === '') return null;
    $vd = favor_caza_texto($c['vd'] ?? '', 8);
    if ($vd !== '' && !preg_match('#^(\d{1,2}|1/2|1/4|1/8)$#', $vd)) $vd = '';
    $peligro = max(1, min(5, (int)($c['peligro'] ?? 1)));
    $estado = isset(FAVOR_CAZA_ESTADOS[(string)($c['estado'] ?? '')]) ? (string)$c['estado'] : 'abierto';
    $equipo = [];
    foreach ((array)($c['equipo'] ?? []) as $p) {
        $p = (string)$p;
        if (isset($productIds[$p]) && !in_array($p, $equipo, true)) $equipo[] = $p;
        if (count($equipo) >= 6) break;
    }
    return [
        'id' => $id,
        'nombre' => $nombre,
        'imagen' => (string)($c['imagen'] ?? ''),
        'tipo' => favor_caza_texto($c['tipo'] ?? '', 40),
        'vd' => $vd,
        'peligro' => $peligro,
        'recompensa' => max(0, min(FAVOR_CAZA_MAX_PO, (int)($c['recompensa'] ?? 0))),
        'piel' => max(0, min(FAVOR_CAZA_MAX_PO, (int)($c['piel'] ?? 0))),
        'pide' => favor_caza_texto($c['pide'] ?? '', 300),
        'zona' => favor_caza_texto($c['zona'] ?? '', 200),
        'texto' => favor_caza_texto($c['texto'] ?? '', 600),
        'consejo' => favor_caza_texto($c['consejo'] ?? '', 400),
        'secreto' => favor_caza_texto($c['secreto'] ?? '', 1200),
        'equipo' => $equipo,
        'estado' => $estado,
        'unico' => !empty($c['unico']),
        'urgente' => !empty($c['urgente']),
    ];
}

/** Ids de los productos del mostrador (para «equipo recomendado»). */
function favor_caza_producto_ids(): array
{
    $ids = [];
    foreach (array_keys(favor_tienda_products(FAVOR_CAZA_SHOP)) as $id) $ids[(string)$id] = true;
    return $ids;
}

/** Todos los carteles (con los ocultos), en el orden guardado. [id => cartel] */
function favor_caza_carteles(): array
{
    $productIds = favor_caza_producto_ids();
    $out = [];
    foreach ((array)(favor_caza_leer(FAVOR_CAZA_CARTELES)['carteles'] ?? []) as $c) {
        if (!is_array($c)) continue;
        $c = favor_caza_cartel_limpio($c, $productIds);
        if ($c && !isset($out[$c['id']])) $out[$c['id']] = $c;
    }
    return $out;
}

function favor_caza_cartel(string $id): array
{
    $c = favor_caza_carteles()[$id] ?? null;
    if (!$c) throw new RuntimeException('Ese cartel ya no está en el tablón de Mathius.');
    return $c;
}

/** «clave-de-cartel» a partir del nombre. */
function favor_caza_slug(string $name): string
{
    $s = strtolower((string)(function_exists('iconv') ? @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $name) : $name));
    $s = trim((string)preg_replace('/[^a-z0-9]+/', '-', $s), '-');
    return substr($s !== '' ? $s : 'presa', 0, 40);
}

/** El admin crea o edita un cartel. Devuelve el cartel guardado. */
function favor_caza_guardar_cartel(array $user, array $in): array
{
    favor_caza_requiere_admin($user);
    $productIds = favor_caza_producto_ids();
    $by = favor_caza_autor($user);
    return favor_caza_actualizar(FAVOR_CAZA_CARTELES, static function (array $data, &$result) use ($in, $productIds, $by): array {
        $list = array_values(array_filter((array)($data['carteles'] ?? []), 'is_array'));
        $id = strtolower(trim((string)($in['id'] ?? '')));
        $pos = null;
        foreach ($list as $i => $c) if (($c['id'] ?? '') === $id) $pos = $i;
        if ($pos === null) {
            // Cartel nuevo: clave a partir del nombre, sin pisar otra.
            $base = favor_caza_slug((string)($in['nombre'] ?? ''));
            $taken = array_column($list, 'id');
            $id = $base;
            for ($n = 2; in_array($id, $taken, true); $n++) $id = $base . '-' . $n;
        }
        $old = $pos !== null ? $list[$pos] : [];
        $merged = array_merge($old, array_intersect_key($in, array_flip([
            'nombre', 'imagen', 'tipo', 'vd', 'peligro', 'recompensa', 'piel', 'pide', 'zona', 'texto', 'consejo', 'secreto', 'equipo', 'estado', 'unico', 'urgente',
        ])), ['id' => $id]);
        if (isset($in['imagen']) && (string)$in['imagen'] !== '' && favor_caza_imagen_rel((string)$in['imagen']) === '') throw new RuntimeException('Esa imagen no está en el servidor. Súbela otra vez.');
        $clean = favor_caza_cartel_limpio($merged, $productIds);
        if (!$clean) throw new RuntimeException('El cartel necesita al menos el nombre de la presa.');
        if ($pos === null) $list[] = $clean; else $list[$pos] = $clean;
        $data['carteles'] = $list;
        unset($data['_nota']);
        $data['actualizado'] = ['at' => date('c'), 'por' => $by];
        $result = $clean;
        return $data;
    });
}

/** El admin sube la imagen de una presa (PNG con transparencia, JPG o WebP). Devuelve la ruta. */
function favor_caza_subir_imagen(array $user, array $file, string $name): string
{
    favor_caza_requiere_admin($user);
    $error = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error === UPLOAD_ERR_NO_FILE) throw new RuntimeException('Elige una imagen.');
    if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE) throw new RuntimeException('La imagen pesa demasiado para el servidor.');
    if ($error !== UPLOAD_ERR_OK) throw new RuntimeException('No se pudo subir la imagen (código ' . $error . ').');
    $tmp = (string)($file['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp)) throw new RuntimeException('La imagen no es válida.');
    if ((int)($file['size'] ?? 0) > 15 * 1024 * 1024) throw new RuntimeException('La imagen debe pesar menos de 15 MB.');
    $info = @getimagesize($tmp);
    if (!$info || !in_array($info[2] ?? 0, [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP], true)) throw new RuntimeException('Usa una imagen PNG, JPG o WebP.');
    require_once __DIR__ . '/imagenes.php';
    if (!favor_image_gd_ready()) throw new RuntimeException('El servidor no puede procesar imágenes (falta GD con WebP).');
    $img = favor_image_open($tmp);
    if (!$img) throw new RuntimeException('No pude leer esa imagen.');
    $folder = __DIR__ . '/../' . FAVOR_CAZA_IMAGENES;
    if (!is_dir($folder . '/mini') && !@mkdir($folder . '/mini', 0775, true) && !is_dir($folder . '/mini')) throw new RuntimeException('No pude crear ' . FAVOR_CAZA_IMAGENES . '/. Revisa los permisos de media/.');
    $slug = favor_caza_slug($name) . '-' . bin2hex(random_bytes(3));
    $rel = FAVOR_CAZA_IMAGENES . '/' . $slug . '.webp';
    imagealphablending($img, false);
    imagesavealpha($img, true);
    $big = favor_image_fit($img, 900, 900);
    $ok = favor_image_save($big, __DIR__ . '/../' . $rel, 84);
    $mini = favor_image_fit($big, 360, 360);
    if ($ok) favor_image_save($mini, __DIR__ . '/../' . FAVOR_CAZA_IMAGENES . '/mini/' . $slug . '.webp', 80);
    if ($mini !== $big) imagedestroy($mini);
    if ($big !== $img) imagedestroy($big);
    imagedestroy($img);
    if (!$ok) throw new RuntimeException('No pude guardar la imagen. Revisa los permisos de media/tiendas/.');
    return $rel;
}

/* ------------------------------------------------------------------
 * Encargos = misiones del Tablón
 * ------------------------------------------------------------------ */

/** Misiones de los encargos (con su grupo), por ID. Si la base falla, []. */
function favor_caza_misiones(mysqli $db, array $ids): array
{
    $ids = array_values(array_unique(array_filter(array_map('intval', $ids))));
    if (!$ids) return [];
    try {
        return array_column(tablon_cargar($db, 'ID IN (' . implode(',', $ids) . ')', 'ID'), null, 'id');
    } catch (Throwable $e) {
        error_log('caza: ' . $e->getMessage());
        return [];
    }
}

function favor_caza_activa(?array $m): bool
{
    return $m !== null && in_array($m['state'], ['Publicada', 'En curso'], true);
}

/** Copia la imagen de la presa a media/cazas/ (donde el Tablón acepta imágenes de caza). '' si no se pudo. */
function favor_caza_imagen_tablon(string $rel): string
{
    if ($rel === '') return '';
    $src = __DIR__ . '/../' . $rel;
    $hash = substr((string)@md5_file($src), 0, 8);
    if ($hash === '') return '';
    $dest = TABLON_CAZAS_DIR . '/mathius-' . favor_caza_slug(pathinfo($rel, PATHINFO_FILENAME)) . '-' . $hash . '.webp';
    $abs = __DIR__ . '/../' . $dest;
    if (is_file($abs)) return $dest;
    $dir = dirname($abs);
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) return '';
    $tmp = $abs . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if (!@copy($src, $tmp) || !@rename($tmp, $abs)) {
        @unlink($tmp);
        return '';
    }
    return $dest;
}

/** Nombre, clase y nivel del personaje para el registro de la misión (igual que el Tablón). */
function favor_caza_snapshot(mysqli $db, string $charId): array
{
    $st = $db->prepare("SELECT p.ID, COALESCE(NULLIF(pp.NombreCompleto,''),p.Nombre) AS Nombre, pp.Clase, pp.Nivel FROM Personaje p LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID WHERE p.ID=? AND " . favor_personaje_sql_vigente($db, 'p') . ' LIMIT 1');
    $st->bind_param('s', $charId);
    $st->execute();
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$r) throw new RuntimeException('Ese personaje ya no está en la Banca.');
    return $r;
}

/** Mete un personaje en la misión (con su versión histórica si el esquema la tiene). */
function favor_caza_sumar(mysqli $db, int $missionId, string $charId, string $author): void
{
    $c = favor_caza_snapshot($db, $charId);
    $name = mb_substr((string)$c['Nombre'], 0, 150, 'UTF-8');
    $class = mb_substr((string)($c['Clase'] ?? ''), 0, 150, 'UTF-8');
    $level = $c['Nivel'] !== null && is_numeric($c['Nivel']) ? (int)$c['Nivel'] : null;
    if (favor_versiones_disponibles($db)) {
        $version = favor_version_para_mision($db, $charId, $author);
        $st = $db->prepare('INSERT IGNORE INTO MisionPersonaje (MisionID,PersonajeID,NombreSnapshot,ClaseSnapshot,NivelSnapshot,VersionID) VALUES (?,?,?,?,?,?)');
        $st->bind_param('isssis', $missionId, $charId, $name, $class, $level, $version);
    } else {
        $st = $db->prepare('INSERT IGNORE INTO MisionPersonaje (MisionID,PersonajeID,NombreSnapshot,ClaseSnapshot,NivelSnapshot) VALUES (?,?,?,?,?)');
        $st->bind_param('isssi', $missionId, $charId, $name, $class, $level);
    }
    $st->execute();
    $st->close();
}

/** Hueco libre en el Tablón para clavar el encargo (como tablon/api.php). */
function favor_caza_hueco(mysqli $db): array
{
    $taken = [];
    $res = $db->query('SELECT PosX,PosY FROM Mision WHERE EnTablon=1');
    while ($r = $res->fetch_row()) $taken[] = [(float)$r[0], (float)$r[1]];
    $res->free();
    $half = TABLON_TAMANOS[2][1] / TABLON_PAPELES[1]['ratio'] * 1.5 / 2;
    $best = [50.0, 50.0];
    $bestScore = -1.0;
    for ($i = 0; $i < 60; $i++) {
        $x = random_int(1200, 8800) / 100;
        $y = min(max(random_int(2600, 7400) / 100, $half + 2), max($half + 2, 98 - $half));
        $score = 1000.0;
        foreach ($taken as [$tx, $ty]) $score = min($score, hypot($x - $tx, ($y - $ty) * 2 / 3));
        if ($score > $bestScore) { $bestScore = $score; $best = [$x, $y]; }
    }
    return $best;
}

function favor_caza_discord(string $title, string $text, array $fields): void
{
    try {
        favor_discord_send('misiones', $title, mb_substr($text, 0, 600, 'UTF-8'), $fields);
    } catch (Throwable $e) {
        error_log('caza discord: ' . $e->getMessage());
    }
}

/**
 * Un jugador acepta un cartel con uno de sus personajes: se crea la misión en
 * el Tablón (en curso, con ese personaje) y queda enlazada al cartel. Solo un
 * grupo a la vez por cartel; los demás se unen a ese grupo.
 */
function favor_caza_aceptar(array $user, string $cartelId, string $characterId): array
{
    $cartel = favor_caza_cartel($cartelId);
    $char = favor_discount_buyer($user, $characterId);
    if ($cartel['estado'] !== 'abierto') throw new RuntimeException('Mathius no acepta cazadores para ese cartel ahora.');
    $by = favor_caza_autor($user);
    $rel = favor_caza_imagen_rel($cartel['imagen']);

    return favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data, &$result) use ($cartel, $char, $user, $by, $rel): array {
        $data['encargos'] = array_values(array_filter((array)($data['encargos'] ?? []), 'is_array'));
        $mine = array_filter($data['encargos'], static fn(array $e): bool => ($e['cartel'] ?? '') === $cartel['id']);
        $db = favor_db();
        try {
            $missions = favor_caza_misiones($db, array_column($mine, 'mision'));
            foreach ($missions as $m) {
                if (favor_caza_activa($m)) throw new RuntimeException('Ya hay un grupo tras esta presa. Únete a él desde el cartel.');
                if ($cartel['unico'] && $m['state'] === 'Completada') throw new RuntimeException('Esta presa ya fue cazada: Mathius no busca otra.');
            }
            $image = favor_caza_imagen_tablon($rel);
            $ratio = 1.0;
            if ($image !== '' && ($info = @getimagesize(__DIR__ . '/../' . $image))) $ratio = round($info[0] / max(1, $info[1]), 4);
            $name = mb_substr('Caza: ' . $cartel['nombre'], 0, 160, 'UTF-8');
            $text = mb_substr(trim('Mathius quiere: ' . ($cartel['pide'] ?: 'la piel de la presa.') . ($cartel['zona'] !== '' ? "\nSe la ha visto en: " . $cartel['zona'] : '')), 0, 1200, 'UTF-8');
            $reward = $cartel['recompensa'] > 0 ? number_format($cartel['recompensa'], 0, ',', '.') . ' po a repartir (Mathius, Caza de Pieles)' : 'A convenir con Mathius';
            $details = trim(implode("\n\n", array_filter([
                $cartel['texto'],
                $cartel['consejo'] !== '' ? 'Consejo del curtidor: ' . $cartel['consejo'] : '',
                'Encargo aceptado en Caza de Pieles por ' . $char['name'] . ' (' . $char['playerName'] . ') el ' . date('d-m-Y') . '.',
            ])));
            $kind = $image !== '' ? 'caza' : 'aviso';
            $stars = $cartel['peligro'];
            $username = (string)$user['username'];
            $tipo = FAVOR_CAZA_TIPO;
            [$x, $y] = favor_caza_hueco($db);
            $rot = random_int(-40, 40) / 10;
            $res = $db->query('SELECT COALESCE(MAX(Capa),0)+1 FROM Mision WHERE EnTablon=1');
            $layer = (int)$res->fetch_row()[0];
            $res->free();
            $amount = $cartel['recompensa'] > 0 ? $cartel['recompensa'] : null;

            $db->begin_transaction();
            try {
                $st = $db->prepare("INSERT INTO Mision (Nombre,Tipo,Estado,Fecha,Descripcion,RecompensaGeneral,RecompensaCantidad,RecompensaMoneda,RecompensaModo,CreadoPor,EnTablon,Papel,Tamano,Letra,Tinta,PosX,PosY,Giro,Capa,Detalles,Clase,Imagen,ImagenRatio,Estrellas) VALUES (?,?,'En curso',CURDATE(),?,?,?,'po','total',?,1,1,2,'cartel','negra',?,?,?,?,?,?,?,?,?)");
                $st->bind_param('ssssisdddisssdi', $name, $tipo, $text, $reward, $amount, $username, $x, $y, $rot, $layer, $details, $kind, $image, $ratio, $stars);
                $st->execute();
                $missionId = (int)$db->insert_id;
                $st->close();
                favor_caza_sumar($db, $missionId, $char['id'], $by);
                $db->commit();
            } catch (Throwable $e) {
                $db->rollback();
                throw $e;
            }
        } finally {
            $db->close();
        }
        $data['encargos'][] = [
            'id' => 'e' . date('ymd') . '-' . bin2hex(random_bytes(3)),
            'cartel' => $cartel['id'],
            'nombre' => $cartel['nombre'],
            'mision' => $missionId,
            'at' => date('c'),
            'por' => (string)$user['username'],
            'personaje' => $char['id'],
            'personajeNombre' => $char['name'],
        ];
        favor_caza_anotar($data, 'encargo', $char['name'] . ' aceptó el cartel «' . $cartel['nombre'] . '» (misión #' . $missionId . ').', $by);
        $result = ['mision' => $missionId, 'nombre' => $cartel['nombre'], 'personaje' => $char['name']];
        return $data;
    });
}

/** Misión de un encargo (debe salir de un cartel de Mathius). */
function favor_caza_encargo_de(int $missionId): array
{
    foreach (favor_caza_encargos_datos()['encargos'] as $e) {
        if ((int)($e['mision'] ?? 0) === $missionId) return $e;
    }
    throw new RuntimeException('Esa misión no es un encargo de Mathius.');
}

/** Otro personaje se suma a la cacería en curso. */
function favor_caza_unirse(array $user, int $missionId, string $characterId): array
{
    $encargo = favor_caza_encargo_de($missionId);
    $char = favor_discount_buyer($user, $characterId);
    $by = favor_caza_autor($user);
    $db = favor_db();
    try {
        $m = favor_caza_misiones($db, [$missionId])[$missionId] ?? null;
        if (!favor_caza_activa($m)) throw new RuntimeException('Esa cacería ya terminó.');
        if (in_array($char['id'], array_column($m['party'], 'id'), true)) throw new RuntimeException($char['name'] . ' ya está en la cacería.');
        if (count($m['party']) >= FAVOR_CAZA_MAX_GRUPO) throw new RuntimeException('El grupo ya está completo.');
        $db->begin_transaction();
        try {
            favor_caza_sumar($db, $missionId, $char['id'], $by);
            $db->commit();
        } catch (Throwable $e) {
            $db->rollback();
            throw $e;
        }
    } finally {
        $db->close();
    }
    favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data) use ($char, $encargo, $by): array {
        favor_caza_anotar($data, 'grupo', $char['name'] . ' se unió a la caza de «' . ($encargo['nombre'] ?? '') . '».', $by);
        return $data;
    });
    return ['personaje' => $char['name']];
}

/**
 * Un personaje deja la cacería. Si era el último, el encargo se anula y el
 * cartel vuelve a estar libre. No se puede salir de lo ya pagado.
 */
function favor_caza_salir(array $user, int $missionId, string $characterId): array
{
    $encargo = favor_caza_encargo_de($missionId);
    $char = favor_discount_buyer($user, $characterId);
    $by = favor_caza_autor($user);
    $vacia = false;
    $db = favor_db();
    try {
        $db->begin_transaction();
        try {
            $st = $db->prepare('SELECT Estado FROM Mision WHERE ID=? FOR UPDATE');
            $st->bind_param('i', $missionId);
            $st->execute();
            $row = $st->get_result()->fetch_assoc();
            $st->close();
            if (!$row || !in_array($row['Estado'], ['Publicada', 'En curso'], true)) throw new RuntimeException('Esa cacería ya terminó.');
            $st = $db->prepare('DELETE mp FROM MisionPersonaje mp LEFT JOIN MisionPago pg ON pg.MisionID=mp.MisionID AND pg.PersonajeID=mp.PersonajeID WHERE mp.MisionID=? AND mp.PersonajeID=? AND pg.ID IS NULL');
            $st->bind_param('is', $missionId, $char['id']);
            $st->execute();
            $gone = $st->affected_rows;
            $st->close();
            if ($gone !== 1) throw new RuntimeException($char['name'] . ' no está en esa cacería.');
            $st = $db->prepare('SELECT COUNT(*) FROM MisionPersonaje WHERE MisionID=?');
            $st->bind_param('i', $missionId);
            $st->execute();
            $vacia = (int)$st->get_result()->fetch_row()[0] === 0;
            $st->close();
            if ($vacia) {
                $note = $char['name'] . ' dejó el encargo y nadie más lo siguió: el cartel volvió a quedar libre.';
                $st = $db->prepare("UPDATE Mision SET Estado='Cancelada', EnTablon=0, MotivoFin=? WHERE ID=?");
                $st->bind_param('si', $note, $missionId);
                $st->execute();
                $st->close();
            }
            $db->commit();
        } catch (Throwable $e) {
            $db->rollback();
            throw $e;
        }
    } finally {
        $db->close();
    }
    favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data) use ($char, $encargo, $by, $vacia): array {
        favor_caza_anotar($data, 'grupo', $char['name'] . ' dejó la caza de «' . ($encargo['nombre'] ?? '') . '»' . ($vacia ? '; el encargo quedó libre.' : '.'), $by);
        return $data;
    });
    return ['personaje' => $char['name'], 'libre' => $vacia];
}

/**
 * El DM termina un encargo: «Completada» (paga la recompensa, una sola vez,
 * con includes/recompensas.php), «Fallida», o «Cancelada» (anulado). Igual que
 * hacerlo desde el Tablón. $recompensaPo cambia antes lo que se reparte.
 */
function favor_caza_terminar(array $user, int $missionId, string $estado, string $nota, ?int $recompensaPo): string
{
    favor_caza_requiere_admin($user);
    $encargo = favor_caza_encargo_de($missionId);
    if (!in_array($estado, ['Completada', 'Fallida', 'Cancelada'], true)) throw new RuntimeException('Estado no válido.');
    $nota = favor_caza_texto($nota, 500);
    $by = favor_caza_autor($user);
    $db = favor_db();
    try {
        $m = favor_caza_misiones($db, [$missionId])[$missionId] ?? null;
        if (!$m) throw new RuntimeException('La misión ya no existe.');
        if (!favor_caza_activa($m)) throw new RuntimeException('Ese encargo ya estaba terminado (' . mb_strtolower($m['state'], 'UTF-8') . ').');
        if ($estado === 'Completada' && !$m['party']) throw new RuntimeException('El encargo no tiene cazadores: no hay a quién pagar.');
        if ($estado === 'Completada' && $recompensaPo !== null) {
            if ($recompensaPo < 0 || $recompensaPo > FAVOR_CAZA_MAX_PO) throw new RuntimeException('Esa recompensa no es válida.');
            $amount = $recompensaPo > 0 ? $recompensaPo : null;
            $txt = $recompensaPo > 0 ? number_format($recompensaPo, 0, ',', '.') . ' po a repartir (Mathius, Caza de Pieles)' : 'Sin recompensa en monedas';
            $st = $db->prepare("UPDATE Mision SET RecompensaCantidad=?, RecompensaMoneda='po', RecompensaModo='total', RecompensaGeneral=? WHERE ID=?");
            $st->bind_param('isi', $amount, $txt, $missionId);
            $st->execute();
            $st->close();
        }
        $st = $db->prepare('UPDATE Mision SET Estado=?, MotivoFin=?, Fecha=COALESCE(Fecha,CURDATE()) WHERE ID=?');
        $st->bind_param('ssi', $estado, $nota, $missionId);
        $st->execute();
        $st->close();
        $party = implode(', ', array_map(static fn(array $p): string => $p['name'], $m['party']));
        $msg = match ($estado) {
            'Completada' => 'Encargo cumplido.',
            'Fallida' => 'Encargo marcado como fallido.',
            default => 'Encargo anulado.',
        };
        if ($estado === 'Completada') {
            $pay = favor_recompensa_pagar_seguro($db, $missionId, $by);
            if ($pay !== '') $msg .= ' ' . $pay;
            favor_biblioteca_sync_seguro($db);
        }
    } finally {
        $db->close();
    }
    favor_caza_discord(
        match ($estado) { 'Completada' => '🏆 Caza cumplida: ', 'Fallida' => '💀 Caza fallida: ', default => '✖️ Encargo anulado: ' } . ($encargo['nombre'] ?? $m['name']),
        $nota,
        [['Grupo', $party], ['Recompensa', $m['reward']]]
    );
    favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data) use ($encargo, $estado, $nota, $by, $missionId): array {
        favor_caza_anotar($data, 'fin', '«' . ($encargo['nombre'] ?? '') . '» (misión #' . $missionId . '): ' . mb_strtolower($estado, 'UTF-8') . ($nota !== '' ? ' · ' . $nota : ''), $by);
        return $data;
    });
    return $msg;
}

/* ------------------------------------------------------------------
 * Compra de pieles
 * ------------------------------------------------------------------ */

/** Palabras que hacen que una pieza del Inventario se sugiera primero. */
function favor_caza_parece_piel(string $name): bool
{
    $n = mb_strtolower($name, 'UTF-8');
    return (bool)preg_match('/piel|pelaje|cuero|pluma|colmillo|cuerno|escama|garra|aguij|caparaz|trofeo|zarpa|membrana|pezu|púa|pua|cabeza de/u', $n);
}

/** Precio que sugiere Mathius (en cobre) para una pieza: piel del cartel × calidad × curtida. */
function favor_caza_precio_sugerido(?array $cartel, string $calidad, bool $curtida): int
{
    if (!$cartel || $cartel['piel'] <= 0) return 0;
    $mult = (FAVOR_CAZA_CALIDADES[$calidad] ?? FAVOR_CAZA_CALIDADES['normal'])[1] * ($curtida ? FAVOR_CAZA_CURTIDA : 1.0);
    return (int)round($cartel['piel'] * 100 * $mult);
}

/** Piezas del Inventario de un personaje propio que se pueden llevar a Mathius. */
function favor_caza_piezas(array $user, string $characterId): array
{
    $char = favor_discount_buyer($user, $characterId);
    $data = favor_caza_encargos_datos();
    $pending = [];
    foreach ($data['pieles'] as $o) {
        if (($o['estado'] ?? '') === 'pendiente') $pending[(int)($o['item']['id'] ?? 0)] = true;
    }
    $db = favor_db();
    try {
        $st = $db->prepare('SELECT ID, Nombre, Categoria, Cantidad, Equipado FROM InventarioItem WHERE PersonajeID = ? ORDER BY Nombre');
        $st->bind_param('s', $char['id']);
        $st->execute();
        $rows = $st->get_result()->fetch_all(MYSQLI_ASSOC);
        $st->close();
    } finally {
        $db->close();
    }
    $items = [];
    foreach ($rows as $r) {
        $items[] = [
            'id' => (int)$r['ID'],
            'name' => (string)$r['Nombre'],
            'category' => (string)$r['Categoria'],
            'qty' => (int)$r['Cantidad'],
            'equipped' => (bool)$r['Equipado'],
            'pending' => isset($pending[(int)$r['ID']]),
            'pelt' => favor_caza_parece_piel((string)$r['Nombre']),
        ];
    }
    usort($items, static fn(array $a, array $b): int => [$b['pelt'], $a['name']] <=> [$a['pelt'], $b['name']]);
    return ['character' => ['id' => $char['id'], 'name' => $char['name']], 'items' => $items];
}

/** El jugador lleva una pieza a tasar. No se mueve nada hasta que el DM paga. */
function favor_caza_ofrecer(array $user, string $characterId, int $inventoryId, string $cartelId, string $calidad, bool $curtida, bool $preservada, string $nota): array
{
    $char = favor_discount_buyer($user, $characterId);
    if (!isset(FAVOR_CAZA_CALIDADES[$calidad])) $calidad = 'normal';
    $cartel = $cartelId !== '' ? (favor_caza_carteles()[$cartelId] ?? null) : null;
    $nota = favor_caza_texto($nota, 300);
    $by = favor_caza_autor($user);
    $db = favor_db();
    try {
        $st = $db->prepare('SELECT ID, Nombre, Categoria, Cantidad, Equipado, Descripcion, Notas, ImageUrl FROM InventarioItem WHERE ID = ? AND PersonajeID = ? LIMIT 1');
        $st->bind_param('is', $inventoryId, $char['id']);
        $st->execute();
        $item = $st->get_result()->fetch_assoc();
        $st->close();
    } finally {
        $db->close();
    }
    if (!$item) throw new RuntimeException('Esa pieza ya no está en el Inventario de ' . $char['name'] . '.');
    if ((int)$item['Cantidad'] < 1) throw new RuntimeException('No le queda ninguna unidad de esa pieza.');
    if ((int)$item['Equipado'] === 1) throw new RuntimeException('Esa pieza está equipada. Quítasela en el Inventario antes de venderla.');

    $offer = favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data, &$result) use ($char, $item, $cartel, $calidad, $curtida, $preservada, $nota, $user, $by): array {
        foreach ($data['pieles'] ?? [] as $o) {
            if (is_array($o) && ($o['estado'] ?? '') === 'pendiente' && (int)($o['item']['id'] ?? 0) === (int)$item['ID']) throw new RuntimeException('Mathius ya está mirando esa pieza.');
        }
        $o = [
            'id' => 'p' . date('ymd') . '-' . bin2hex(random_bytes(3)),
            'at' => date('c'),
            'estado' => 'pendiente',
            'userId' => (int)$user['id'],
            'username' => (string)$user['username'],
            'characterId' => $char['id'],
            'characterName' => $char['name'],
            'playerName' => $char['playerName'],
            'item' => [
                'id' => (int)$item['ID'],
                'name' => (string)$item['Nombre'],
                'category' => (string)$item['Categoria'],
                'description' => mb_substr((string)($item['Descripcion'] ?? ''), 0, 2000, 'UTF-8'),
                'notes' => mb_substr((string)($item['Notas'] ?? ''), 0, 1000, 'UTF-8'),
                'image' => (string)($item['ImageUrl'] ?? ''),
            ],
            'cartel' => $cartel['id'] ?? '',
            'cartelNombre' => $cartel['nombre'] ?? '',
            'calidad' => $calidad,
            'curtida' => $curtida,
            'preservada' => $preservada,
            'nota' => $nota,
            'sugerido' => favor_caza_precio_sugerido($cartel, $calidad, $curtida),
        ];
        $data['pieles'] = array_values(array_filter((array)($data['pieles'] ?? []), 'is_array'));
        $data['pieles'][] = $o;
        $data['pieles'] = array_slice($data['pieles'], -FAVOR_CAZA_PIELES_MAX);
        favor_caza_anotar($data, 'piel', $char['name'] . ' llevó «' . $o['item']['name'] . '» a tasar.', $by);
        $result = $o;
        return $data;
    });
    try {
        favor_discord_send('compras', '🦌 ' . $char['name'] . ' lleva una pieza a Mathius', '• ' . $offer['item']['name'], [
            ['Jugador', $char['playerName']],
            ['Calidad', FAVOR_CAZA_CALIDADES[$calidad][0] . ($curtida ? ', curtida' : '') . ($preservada ? ', preservada' : '')],
            ['Sugerido', $offer['sugerido'] > 0 ? favor_copper_label($offer['sugerido']) : ''],
        ]);
    } catch (Throwable $e) {
        error_log('caza discord: ' . $e->getMessage());
    }
    return $offer;
}

/** El jugador se lleva su pieza antes de que Mathius la tase. */
function favor_caza_retirar(array $user, string $offerId): void
{
    $isAdmin = favor_caza_es_admin($user);
    $mine = $isAdmin ? null : favor_discount_characters((string)$user['playerId']);
    $by = favor_caza_autor($user);
    favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data) use ($offerId, $mine, $by): array {
        foreach ($data['pieles'] as &$o) {
            if (($o['id'] ?? '') !== $offerId) continue;
            if ($mine !== null && !isset($mine[(string)$o['characterId']])) throw new RuntimeException('Esa pieza no es de tus personajes.');
            if (($o['estado'] ?? '') !== 'pendiente') throw new RuntimeException('Mathius ya resolvió esa pieza.');
            $o['estado'] = 'retirada';
            $o['cerrado'] = date('c');
            $o['cerradoPor'] = $by;
            favor_caza_anotar($data, 'piel', $o['characterName'] . ' retiró «' . $o['item']['name'] . '».', $by);
            return $data;
        }
        throw new RuntimeException('No encontré esa pieza.');
    });
}

/**
 * El DM paga una pieza: en una transacción sale una unidad del Inventario y
 * entra el oro a la Banca. $precio en cobre.
 */
function favor_caza_pagar_piel(array $user, string $offerId, int $precio, string $nota): string
{
    favor_caza_requiere_admin($user);
    if ($precio <= 0 || $precio > FAVOR_CAZA_MAX_PO * 100) throw new RuntimeException('Pon un precio mayor que cero.');
    $nota = favor_caza_texto($nota, 300);
    $by = favor_caza_autor($user);
    $done = favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data, &$result) use ($offerId, $precio, $nota, $by): array {
        foreach ($data['pieles'] as &$o) {
            if (($o['id'] ?? '') !== $offerId) continue;
            if (($o['estado'] ?? '') !== 'pendiente') throw new RuntimeException('Esa pieza ya estaba resuelta.');
            $charId = (string)$o['characterId'];
            $invId = (int)$o['item']['id'];
            $db = favor_db();
            $db->begin_transaction();
            try {
                $st = $db->prepare('SELECT ID, Cantidad, Equipado FROM InventarioItem WHERE ID = ? AND PersonajeID = ? LIMIT 1 FOR UPDATE');
                $st->bind_param('is', $invId, $charId);
                $st->execute();
                $item = $st->get_result()->fetch_assoc();
                $st->close();
                if (!$item || (int)$item['Cantidad'] < 1) throw new RuntimeException('La pieza ya no está en el Inventario de ' . $o['characterName'] . '. Recházala.');
                if ((int)$item['Equipado'] === 1) throw new RuntimeException($o['characterName'] . ' tiene esa pieza equipada.');
                $borrada = (int)$item['Cantidad'] === 1;
                $st = $db->prepare($borrada
                    ? 'DELETE FROM InventarioItem WHERE ID = ? AND PersonajeID = ? AND Cantidad = 1'
                    : 'UPDATE InventarioItem SET Cantidad = Cantidad - 1 WHERE ID = ? AND PersonajeID = ? AND Cantidad > 1');
                $st->bind_param('is', $invId, $charId);
                $st->execute();
                if ($st->affected_rows !== 1) throw new RuntimeException('La pieza cambió mientras se pagaba. Inténtalo otra vez.');
                $st->close();
                $old = favor_bank_lock($db, $charId);
                $new = $old;
                $new['po'] += intdiv($precio, 100);
                $new['pl'] += intdiv($precio % 100, 10);
                $new['pc'] += $precio % 10;
                $movement = favor_bank_movement($db, $charId, $old, $new, 'add', 'Venta a Mathius (Caza de Pieles): ' . $o['item']['name'], $by);
                $db->commit();
            } catch (Throwable $e) {
                $db->rollback();
                throw $e;
            } finally {
                $db->close();
            }
            $o['estado'] = 'pagada';
            $o['precio'] = $precio;
            $o['movimiento'] = $movement;
            $o['borrada'] = $borrada;
            $o['notaDM'] = $nota;
            $o['cerrado'] = date('c');
            $o['cerradoPor'] = $by;
            favor_caza_anotar($data, 'venta', 'Pagado ' . favor_copper_label($precio) . ' a ' . $o['characterName'] . ' por «' . $o['item']['name'] . '».', $by);
            $result = $o;
            return $data;
        }
        throw new RuntimeException('No encontré esa pieza.');
    });
    try {
        favor_discord_send('compras', '💰 Mathius compró una pieza a ' . $done['characterName'], '• ' . $done['item']['name'], [['Jugador', $done['playerName']], ['Pagó', favor_copper_label($precio)]]);
    } catch (Throwable $e) {
        error_log('caza discord: ' . $e->getMessage());
    }
    return 'Pagado ' . favor_copper_label($precio) . ' a ' . $done['characterName'] . '. La pieza salió de su Inventario.';
}

/** El DM no compra la pieza (se queda en el Inventario del jugador). */
function favor_caza_rechazar_piel(array $user, string $offerId, string $nota): void
{
    favor_caza_requiere_admin($user);
    $nota = favor_caza_texto($nota, 300);
    $by = favor_caza_autor($user);
    favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data) use ($offerId, $nota, $by): array {
        foreach ($data['pieles'] as &$o) {
            if (($o['id'] ?? '') !== $offerId) continue;
            if (($o['estado'] ?? '') !== 'pendiente') throw new RuntimeException('Esa pieza ya estaba resuelta.');
            $o['estado'] = 'rechazada';
            $o['notaDM'] = $nota;
            $o['cerrado'] = date('c');
            $o['cerradoPor'] = $by;
            favor_caza_anotar($data, 'piel', 'Mathius no compró «' . $o['item']['name'] . '» de ' . $o['characterName'] . ($nota !== '' ? ': ' . $nota : '.'), $by);
            return $data;
        }
        throw new RuntimeException('No encontré esa pieza.');
    });
}

/**
 * El DM deshace una venta: se quita el oro (si aún lo tiene) y la pieza vuelve
 * al Inventario (a su fila si sigue existiendo; si no, una fila nueva igual).
 */
function favor_caza_deshacer_piel(array $user, string $offerId): string
{
    favor_caza_requiere_admin($user);
    $by = favor_caza_autor($user);
    return favor_caza_actualizar(FAVOR_CAZA_ENCARGOS, static function (array $data, &$result) use ($offerId, $by): array {
        foreach ($data['pieles'] as &$o) {
            if (($o['id'] ?? '') !== $offerId) continue;
            if (($o['estado'] ?? '') !== 'pagada') throw new RuntimeException('Solo se puede deshacer una pieza pagada.');
            $charId = (string)$o['characterId'];
            $precio = (int)$o['precio'];
            $it = (array)$o['item'];
            $db = favor_db();
            $db->begin_transaction();
            try {
                $old = favor_bank_lock($db, $charId);
                $new = favor_coins_pay($old, $precio);
                favor_bank_movement($db, $charId, $old, $new, 'spend', 'Venta a Mathius deshecha por el DM: ' . $it['name'], $by);
                $invId = (int)$it['id'];
                $st = $db->prepare('UPDATE InventarioItem SET Cantidad = Cantidad + 1 WHERE ID = ? AND PersonajeID = ?');
                $st->bind_param('is', $invId, $charId);
                $st->execute();
                $back = $st->affected_rows === 1;
                $st->close();
                if (!$back) {
                    $name = mb_substr((string)$it['name'], 0, 160, 'UTF-8');
                    $cat = mb_substr((string)($it['category'] ?? '') ?: 'Utilidad', 0, 80, 'UTF-8');
                    $desc = (string)($it['description'] ?? '');
                    $notes = (string)($it['notes'] ?? '');
                    $img = (string)($it['image'] ?? '');
                    $author = mb_substr($by, 0, 50, 'UTF-8');
                    $st = $db->prepare('INSERT INTO InventarioItem (PersonajeID,Nombre,Categoria,Cantidad,Equipado,Descripcion,Notas,ImageUrl,CreadoPor) VALUES (?,?,?,1,0,?,?,?,?)');
                    $st->bind_param('sssssss', $charId, $name, $cat, $desc, $notes, $img, $author);
                    $st->execute();
                    $st->close();
                }
                $db->commit();
            } catch (Throwable $e) {
                $db->rollback();
                if ($e instanceof RuntimeException && str_starts_with($e->getMessage(), 'No le alcanza')) throw new RuntimeException($o['characterName'] . ' ya no tiene ' . favor_copper_label($precio) . ' para devolver: ' . $e->getMessage());
                throw $e;
            } finally {
                $db->close();
            }
            $o['estado'] = 'anulada';
            $o['anulada'] = date('c');
            $o['anuladaPor'] = $by;
            favor_caza_anotar($data, 'venta', 'Deshecha la venta de «' . $it['name'] . '» (' . $o['characterName'] . '): devuelto ' . favor_copper_label($precio) . '.', $by);
            $result = 'Venta deshecha: ' . $o['characterName'] . ' devolvió ' . favor_copper_label($precio) . ' y recuperó «' . $it['name'] . '».';
            return $data;
        }
        throw new RuntimeException('No encontré esa pieza.');
    });
}

/* ------------------------------------------------------------------
 * Datos para la página
 * ------------------------------------------------------------------ */

function favor_caza_fecha(string $iso): string
{
    $t = strtotime($iso);
    return $t ? date('d-m-Y', $t) : '';
}

/** Pieza de piel para el navegador (sin el detalle interno). */
function favor_caza_piel_cliente(array $o, bool $admin): array
{
    $out = [
        'id' => (string)$o['id'],
        'at' => favor_caza_fecha((string)($o['at'] ?? '')),
        'estado' => (string)$o['estado'],
        'characterId' => (string)$o['characterId'],
        'characterName' => (string)$o['characterName'],
        'playerName' => (string)($o['playerName'] ?? ''),
        'item' => (string)($o['item']['name'] ?? ''),
        'cartel' => (string)($o['cartel'] ?? ''),
        'cartelNombre' => (string)($o['cartelNombre'] ?? ''),
        'calidad' => FAVOR_CAZA_CALIDADES[(string)($o['calidad'] ?? 'normal')][0] ?? 'Normal',
        'curtida' => !empty($o['curtida']),
        'preservada' => !empty($o['preservada']),
        'nota' => (string)($o['nota'] ?? ''),
        'notaDM' => (string)($o['notaDM'] ?? ''),
        'precio' => isset($o['precio']) ? favor_copper_label((int)$o['precio']) : '',
        'cerrado' => favor_caza_fecha((string)($o['cerrado'] ?? '')),
    ];
    if ($admin) {
        $out['sugerido'] = (int)($o['sugerido'] ?? 0);
        $out['sugeridoTexto'] = !empty($o['sugerido']) ? favor_copper_label((int)$o['sugerido']) : '';
        $out['descripcion'] = (string)($o['item']['description'] ?? '');
    }
    return $out;
}

/**
 * Todo lo que necesita la página: carteles con su cacería en curso, su
 * historial y el muro de trofeos; las piezas del jugador y, para el DM, las
 * piezas por tasar y su registro.
 */
function favor_caza_estado(?array $user): array
{
    $admin = favor_caza_es_admin($user);
    $carteles = favor_caza_carteles();
    $data = favor_caza_encargos_datos();
    $missions = [];
    if ($data['encargos']) {
        try {
            $db = favor_db();
            try {
                $missions = favor_caza_misiones($db, array_column($data['encargos'], 'mision'));
            } finally {
                $db->close();
            }
        } catch (Throwable $e) {
            error_log('caza: ' . $e->getMessage());
        }
    }

    $porCartel = [];
    $trofeos = [];
    foreach ($data['encargos'] as $e) {
        $m = $missions[(int)($e['mision'] ?? 0)] ?? null;
        if (!$m) continue;
        $cid = (string)($e['cartel'] ?? '');
        $party = array_map(static fn(array $p): array => ['id' => $p['id'], 'name' => $p['short'] !== '' ? $p['short'] : $p['name'], 'player' => $p['player'], 'portrait' => $p['portrait']], $m['party']);
        $porCartel[$cid][] = [
            'mision' => $m['id'],
            'estado' => $m['state'],
            'fecha' => $m['date'] !== '' ? date('d-m-Y', (int)strtotime($m['date'])) : favor_caza_fecha((string)($e['at'] ?? '')),
            'grupo' => $party,
            'nota' => $m['reason'],
            'recompensa' => $m['rewardAmount'] ? number_format((int)$m['rewardAmount'], 0, ',', '.') . ' ' . strtoupper($m['rewardCoin'] ?: 'po') : '',
            'enTablon' => $m['onBoard'],
        ];
        if ($m['state'] === 'Completada') {
            $peligro = $carteles[$cid]['peligro'] ?? 1;
            foreach ($party as $p) {
                $t = &$trofeos[$p['id']];
                $t ??= ['id' => $p['id'], 'name' => $p['name'], 'player' => $p['player'], 'portrait' => $p['portrait'], 'cazas' => 0, 'puntos' => 0, 'pieles' => 0, 'presas' => []];
                $t['cazas']++;
                $t['puntos'] += $peligro;
                $t['presas'][] = $carteles[$cid]['nombre'] ?? (string)($e['nombre'] ?? '');
                unset($t);
            }
        }
    }
    foreach ($data['pieles'] as $o) {
        if (($o['estado'] ?? '') !== 'pagada') continue;
        $id = (string)$o['characterId'];
        $t = &$trofeos[$id];
        $t ??= ['id' => $id, 'name' => (string)$o['characterName'], 'player' => (string)($o['playerName'] ?? ''), 'portrait' => '', 'cazas' => 0, 'puntos' => 0, 'pieles' => 0, 'presas' => []];
        $t['pieles']++;
        unset($t);
    }
    $trofeos = array_values($trofeos);
    usort($trofeos, static fn(array $a, array $b): int => [$b['puntos'], $b['cazas'], $b['pieles'], $a['name']] <=> [$a['puntos'], $a['cazas'], $a['pieles'], $b['name']]);
    $trofeos = array_slice($trofeos, 0, 12);
    foreach ($trofeos as &$t) {
        $counts = array_count_values($t['presas']);
        arsort($counts);
        $t['presas'] = array_map(static fn(string $n, int $c): string => $c > 1 ? "$n ×$c" : $n, array_keys($counts), $counts);
    }
    unset($t);

    $list = [];
    foreach ($carteles as $c) {
        if ($c['estado'] === 'oculto' && !$admin) continue;
        $hist = $porCartel[$c['id']] ?? [];
        $activa = null;
        $hechas = [];
        foreach ($hist as $h) {
            if (in_array($h['estado'], ['Publicada', 'En curso'], true)) $activa = $h;
            elseif ($h['estado'] === 'Completada') $hechas[] = $h;
        }
        $rel = favor_caza_imagen_rel($c['imagen']);
        $item = $c + [
            'imagenUrl' => $rel !== '' ? favor_url($rel) : '',
            'miniUrl' => $rel !== '' ? favor_url(favor_caza_mini_rel($rel)) : '',
            'peligroNombre' => FAVOR_CAZA_PELIGROS[$c['peligro']],
            'activa' => $activa,
            'cazas' => count($hechas),
            'ultimas' => array_slice(array_reverse($hechas), 0, 5),
            'cazado' => $c['unico'] && $hechas,
        ];
        if (!$admin) unset($item['secreto']);
        else $item['historial'] = array_reverse($hist);
        $list[] = $item;
    }

    $mine = [];
    if ($user) {
        $chars = $admin ? null : favor_discount_characters((string)$user['playerId']);
        foreach (array_reverse($data['pieles']) as $o) {
            if ($admin ? (int)($o['userId'] ?? 0) !== (int)$user['id'] : !isset($chars[(string)($o['characterId'] ?? '')])) continue;
            $mine[] = favor_caza_piel_cliente($o, false);
            if (count($mine) >= 20) break;
        }
    }
    $out = [
        'carteles' => $list,
        'trofeos' => $trofeos,
        'misPieles' => $mine,
        'calidades' => array_map(static fn(array $c): array => ['nombre' => $c[0], 'mult' => $c[1]], FAVOR_CAZA_CALIDADES),
        'curtida' => FAVOR_CAZA_CURTIDA,
        'peligros' => FAVOR_CAZA_PELIGROS,
    ];
    if ($admin) {
        $out['admin'] = [
            'pendientes' => array_values(array_map(static fn(array $o): array => favor_caza_piel_cliente($o, true), array_filter($data['pieles'], static fn(array $o): bool => ($o['estado'] ?? '') === 'pendiente'))),
            'resueltas' => array_slice(array_map(static fn(array $o): array => favor_caza_piel_cliente($o, true), array_reverse(array_filter($data['pieles'], static fn(array $o): bool => ($o['estado'] ?? '') !== 'pendiente'))), 0, 30),
            'registro' => array_slice(array_reverse($data['registro']), 0, 40),
            'estados' => FAVOR_CAZA_ESTADOS,
            'tablon' => favor_url('tablon/'),
        ];
    }
    return $out;
}
