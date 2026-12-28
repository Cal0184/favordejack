<?php
declare(strict_types=1);

require_once __DIR__ . '/compras.php';
require_once __DIR__ . '/descuentos.php';
require_once __DIR__ . '/discord.php';

/*
 * Compras al instante en las tiendas temáticas (Balas y Sangre, La Dama de
 * las Llamas, La Poción Picante, La Varita Económica y Caza de Pieles).
 *
 * Al pulsar «Comprar» se cobra en la Banca y el objeto entra al Inventario del
 * personaje (includes/compras.php). Cada compra queda en tiendas/compras.json
 * para que el DM la pueda anular desde su panel: se devuelve el oro, se quita
 * del Inventario y, si usó el descuento de la tienda, lo recupera.
 */

// Nombre de El Bazar de Scrachy: se cambia solo en includes/bazar-nombre.php.
require_once __DIR__ . '/bazar-nombre.php';

const FAVOR_TIENDAS = [
    'balas-y-sangre' => ['dir' => 'balas-y-sangre', 'name' => 'Balas y Sangre'],
    // «armeria»: además de su productos.json vende las armas, armaduras y escudos de Armas y Armaduras.
    'dama-de-las-llamas' => ['dir' => 'ladamadelasllamas', 'name' => 'La Dama de las Llamas', 'armeria' => true],
    'pocion-picante' => ['dir' => 'lapocionpicante', 'name' => 'La Poción Picante'],
    'varita-economica' => ['dir' => 'lavaritaeconomica', 'name' => 'La Varita Económica'],
    // Mathius «el Curtidor»: además del mostrador, carteles de caza y compra de pieles (includes/caza.php).
    'caza-de-pieles' => ['dir' => 'cazadepieles', 'name' => 'Caza de Pieles'],
    // Suministros de aventura (equipo de 5e 2014): paquetes que entregan su contenido, peso y recibo (includes/bazar.php).
    // El bazar cobra desde su propia API (tiendas/bazar/api.php: token, candado y precio esperado), no desde tiendas/comprar.php.
    'bazar' => ['dir' => 'bazar', 'name' => FAVOR_BAZAR_NOMBRE, 'api' => 'tiendas/bazar/api.php'],
];
const FAVOR_COMPRAS_FILE = __DIR__ . '/../tiendas/compras.json';
/** Fotos de productos que sube el admin desde la ficha: media/tiendas/<carpeta>/<id>.webp (dato vivo, va en el respaldo). */
const FAVOR_TIENDAS_FOTOS = 'media/tiendas';
const FAVOR_COMPRAS_MAX = 2000;

/**
 * «50 Oro», «25 Po», «6 Plata / 2 Oro», «20 gp X Frasco», «1 de oro» → cobre.
 * Se toma el primer precio. null si no hay número.
 */
function favor_price_copper(string $price): ?int
{
    if (!preg_match('/(\d+(?:[.,]\d+)?)\s*(?:de\s+)?(oro|po|gp|g|plata|pl|sp|cobre|pc|cp)?/iu', $price, $m)) return null;
    $number = str_replace(',', '.', preg_replace('/\.(?=\d{3}\b)/', '', $m[1]));
    $unit = mb_strtolower($m[2] ?? '', 'UTF-8');
    $factor = match (true) {
        in_array($unit, ['plata', 'pl', 'sp'], true) => 10,
        in_array($unit, ['cobre', 'pc', 'cp'], true) => 1,
        default => 100,
    };
    $copper = (int)round((float)$number * $factor);
    return $copper > 0 ? $copper : null;
}

function favor_tienda_products(string $shop): array
{
    $dir = FAVOR_TIENDAS[$shop]['dir'] ?? null;
    if ($dir === null) throw new RuntimeException('Tienda desconocida.');
    $raw = json_decode((string)@file_get_contents(__DIR__ . '/../tiendas/' . $dir . '/productos.json'), true);
    $out = [];
    foreach (is_array($raw) ? $raw : [] as $p) {
        if (is_array($p) && !empty($p['id'])) $out[(string)$p['id']] = $p;
    }
    if (!empty(FAVOR_TIENDAS[$shop]['armeria'])) {
        foreach (favor_tienda_armeria() as $p) $out[$p['id']] = $p;
    }
    return $out;
}

/**
 * Armas, armaduras y escudos activos de Armas y Armaduras (tabla ArmaObjeto),
 * en el formato de los productos de las tiendas. El precio es el del
 * compendio: si el admin lo cambia allí, cambia en la tienda.
 * Id «arm-<clave>». Las imágenes («siteImage», «siteThumb») van relativas a la
 * raíz del sitio. Si la base de datos no responde, devuelve [] y la tienda
 * sigue con su catálogo propio.
 */
function favor_tienda_armeria(): array
{
    static $cache = null;
    if ($cache !== null) return $cache;
    $cache = [];
    try {
        $db = favor_db();
    } catch (Throwable) {
        return $cache;
    }
    try {
        $rows = $db->query('SELECT o.Clave, o.Tipo, o.Categoria, o.Nombre, o.Coste, o.CosteCobre, o.Dano, o.DanoDados, o.DanoPromedio, o.TiposDano,
                o.PropiedadesTexto, o.Alcance, o.CA, o.CABase, o.CABono, o.Fuerza, o.FuerzaMin, o.Sigilo, o.SigiloDesventaja, o.AtaqueAtributo,
                o.Descripcion, c.Nombre AS Grupo
            FROM ArmaObjeto o LEFT JOIN ArmaCategoria c ON c.Clave = o.Categoria
            WHERE o.Activo = 1 AND o.CosteCobre > 0
            ORDER BY c.Orden, o.Orden, o.Nombre')->fetch_all(MYSQLI_ASSOC);
    } catch (Throwable) {
        $rows = [];
    } finally {
        $db->close();
    }
    $root = dirname(__DIR__);
    $guion = static fn($v): string => in_array(trim((string)$v), ['', '—', '-'], true) ? '' : trim((string)$v);
    foreach ($rows as $r) {
        $clave = (string)$r['Clave'];
        if (!preg_match('/^[a-z0-9-]+$/', $clave)) continue;
        $arma = $r['Tipo'] === 'arma';
        $props = [];
        $lineas = [];
        if ($arma) {
            if ($guion($r['Dano']) !== '') { $props[] = $guion($r['Dano']); $lineas[] = 'Daño: ' . $guion($r['Dano']) . '.'; }
            if ($guion($r['PropiedadesTexto']) !== '') { $props[] = $guion($r['PropiedadesTexto']); $lineas[] = 'Propiedades: ' . $guion($r['PropiedadesTexto']) . '.'; }
            if ($guion($r['Alcance']) !== '') $lineas[] = 'Alcance: ' . $guion($r['Alcance']) . '.';
        } else {
            if ($guion($r['CA']) !== '') { $props[] = 'CA ' . $guion($r['CA']); $lineas[] = 'Clase de Armadura: ' . $guion($r['CA']) . '.'; }
            if ($guion($r['Fuerza']) !== '') { $props[] = 'Fuerza ' . $guion($r['Fuerza']); $lineas[] = 'Fuerza necesaria: ' . $guion($r['Fuerza']) . '.'; }
            if ($guion($r['Sigilo']) !== '') { $props[] = 'Sigilo: ' . $guion($r['Sigilo']); $lineas[] = 'Sigilo: ' . $guion($r['Sigilo']) . '.'; }
            if ($r['Tipo'] === 'escudo' && $guion($r['PropiedadesTexto']) !== '') $lineas[] = 'Propiedades: ' . $guion($r['PropiedadesTexto']) . '.';
        }
        if (trim((string)$r['Descripcion']) !== '') $lineas[] = trim((string)$r['Descripcion']);
        $p = [
            'id' => 'arm-' . $clave,
            'armeria' => $clave,
            'name' => (string)$r['Nombre'],
            'category' => $arma ? 'Armas' : 'Armaduras y escudos',
            'inventoryCategory' => 'Arma / Armadura',
            'group' => (string)($r['Grupo'] ?? ''),
            'price' => (string)$r['Coste'],
            'copper' => (int)$r['CosteCobre'],
            'tags' => $props,
            'description' => implode("\n", $lineas),
            // Datos para los filtros y la comparación de la tienda (no van al Inventario).
            'sub' => (string)$r['Categoria'],
            'kind' => (string)$r['Tipo'],
        ] + favor_tienda_armeria_datos($r, $guion);
        if (is_file("$root/armeria/img/armas/$clave.webp")) {
            $p['siteImage'] = "armeria/img/armas/$clave.webp";
            $p['siteThumb'] = is_file("$root/armeria/img/armas/mini/$clave.webp") ? "armeria/img/armas/mini/$clave.webp" : $p['siteImage'];
        }
        $cache[] = $p;
    }
    return $cache;
}

/**
 * Datos ordenables de una pieza de Armas y Armaduras: dado y daño medio, tipos de
 * daño, propiedades con nombre único («a 2 manos» = «A dos manos»), atributo de
 * ataque, CA, Fuerza mínima y si da desventaja en Sigilo.
 */
function favor_tienda_armeria_datos(array $r, callable $guion): array
{
    $norm = static function (string $v): string {
        $v = mb_strtolower($v, 'UTF-8');
        return strtr($v, ['á' => 'a', 'é' => 'e', 'í' => 'i', 'ó' => 'o', 'ú' => 'u', 'ü' => 'u', 'ñ' => 'n']);
    };
    $props = [];
    if ($r['Tipo'] === 'arma') {
        $texto = $norm(preg_replace('/\([^)]*\)/u', ' ', (string)$r['PropiedadesTexto']) ?? '');
        $mapa = [
            'Ligera' => '/\bligera\b/', 'Sutil' => '/\bsutil\b/', 'Pesada' => '/\bpesada\b/',
            'A dos manos' => '/\b(a|de) (2|dos) manos\b/', 'Versátil' => '/\bversatil\b/',
            'Arrojadiza' => '/\barroja(diza|ble)\b/', 'Alcance' => '/\balcance\b/', 'Rango' => '/\brango\b/',
            'Munición' => '/\bmunicion\b/', 'Recarga' => '/\brecarga\b/', 'Retornable' => '/\bretornable\b/',
            'Oculta' => '/\boculta\b/', 'Incómoda' => '/\bincomoda\b/', 'Costosa' => '/\bcostosa\b/',
            'Guante' => '/\bguantes?\b/', 'Desarme' => '/\bdesarm\w*/', 'Destrucción' => '/\bdestruccion\b/',
            'Especial' => '/\bespecial\b/',
        ];
        foreach ($mapa as $nombre => $re) {
            if (preg_match($re, $texto)) $props[] = $nombre;
        }
    }
    $tipos = array_values(array_filter(array_map('trim', explode(',', (string)$r['TiposDano']))));
    $ca = $r['Tipo'] === 'escudo' ? $r['CABono'] : $r['CABase'];
    $ataque = strtoupper(trim((string)$r['AtaqueAtributo']));
    return [
        'dice' => $guion($r['DanoDados']),
        'avg' => is_numeric($r['DanoPromedio']) ? round((float)$r['DanoPromedio'], 2) : null,
        'dmg' => $tipos,
        'props' => $props,
        'attack' => in_array($ataque, ['FUE', 'DES', 'FUE/DES', 'MODOS'], true) ? $ataque : '',
        'alcance' => $guion($r['Alcance']),
        'ca' => $guion($r['CA']),
        'caNum' => is_numeric($ca) ? (int)$ca : null,
        'str' => is_numeric($r['FuerzaMin']) ? (int)$r['FuerzaMin'] : null,
        'stealth' => (int)$r['SigiloDesventaja'] === 1,
    ];
}

/** Ruta (desde la raíz) de la foto subida para un producto, o null si no tiene. */
function favor_tienda_foto(string $shop, string $id): ?string
{
    $dir = FAVOR_TIENDAS[$shop]['dir'] ?? null;
    if ($dir === null || !preg_match('/^[A-Za-z0-9_-]{1,120}$/', $id)) return null;
    $rel = FAVOR_TIENDAS_FOTOS . "/$dir/$id.webp";
    return is_file(__DIR__ . '/../' . $rel) ? $rel : null;
}

/** Pone en cada producto la foto que subió el admin (ruta para una página de tiendas/<carpeta>/). */
function favor_tienda_con_fotos(array $products, string $shop): array
{
    foreach ($products as $i => $p) {
        if (!is_array($p) || empty($p['id'])) continue;
        $foto = favor_tienda_foto($shop, (string)$p['id']);
        if ($foto === null) continue;
        $products[$i]['image'] = '../../' . $foto . '?v=' . (int)@filemtime(__DIR__ . '/../' . $foto);
        $products[$i]['photo'] = true;
    }
    return $products;
}

/**
 * El admin sube (o quita, con $file = null) la foto de un producto.
 * Se guarda en webp de hasta 900 × 900 px. Devuelve la ruta nueva o null.
 */
function favor_tienda_guardar_foto(string $shop, string $id, ?string $file): ?string
{
    $dir = FAVOR_TIENDAS[$shop]['dir'] ?? null;
    if ($dir === null) throw new RuntimeException('Tienda desconocida.');
    if (!isset(favor_tienda_products($shop)[$id]) || str_starts_with($id, 'arm-')) throw new RuntimeException('Ese producto no está en la tienda (las armas usan la imagen de Armas y Armaduras).');
    if (!preg_match('/^[A-Za-z0-9_-]{1,120}$/', $id)) throw new RuntimeException('Producto no válido.');
    $folder = __DIR__ . '/../' . FAVOR_TIENDAS_FOTOS . "/$dir";
    $target = "$folder/$id.webp";
    if ($file === null) {
        if (is_file($target) && !@unlink($target)) throw new RuntimeException('No pude quitar la foto. Revisa los permisos de media/tiendas/.');
        return null;
    }
    require_once __DIR__ . '/imagenes.php';
    if (!favor_image_gd_ready()) throw new RuntimeException('El servidor no puede procesar imágenes (falta GD con WebP).');
    $info = @getimagesize($file);
    if (!$info || !in_array($info[2] ?? 0, [IMAGETYPE_JPEG, IMAGETYPE_PNG, IMAGETYPE_WEBP, IMAGETYPE_GIF], true)) throw new RuntimeException('El archivo no es una imagen (usa JPG, PNG, WebP o GIF).');
    $img = favor_image_open($file);
    if (!$img) throw new RuntimeException('No pude leer esa imagen.');
    if (!is_dir($folder) && !@mkdir($folder, 0775, true) && !is_dir($folder)) throw new RuntimeException('No pude crear media/tiendas/. Revisa los permisos de media/.');
    $img = favor_image_fit($img, 900, 900);
    imagealphablending($img, false);
    imagesavealpha($img, true);
    $ok = favor_image_save($img, $target, 84); // escribe en un temporal y lo cambia de nombre
    imagedestroy($img);
    if (!$ok) throw new RuntimeException('No pude guardar la foto. Revisa los permisos de media/tiendas/.');
    return FAVOR_TIENDAS_FOTOS . "/$dir/$id.webp";
}

/** Personajes con los que la persona puede comprar (los suyos; el admin, todos) y su oro. */
function favor_tienda_buyers(?array $user, string $shop): array
{
    if (!$user) return [];
    $isAdmin = favor_discount_is_admin($user);
    $chars = favor_discount_characters($isAdmin ? null : (string)$user['playerId']);
    if (!$chars) return [];
    $data = favor_discounts_load();
    $db = favor_db();
    try {
        $gold = [];
        foreach ($db->query('SELECT ID, Platino, Oro, Plata, Cobre FROM Personaje WHERE Activo = 1 AND ' . favor_personaje_sql_vigente($db))->fetch_all(MYSQLI_ASSOC) as $r) {
            $gold[(string)$r['ID']] = (int)$r['Platino'] * 1000 + (int)$r['Oro'] * 100 + (int)$r['Plata'] * 10 + (int)$r['Cobre'];
        }
    } finally {
        $db->close();
    }
    $out = [];
    foreach ($chars as $c) {
        $out[] = [
            'id' => $c['id'],
            'name' => $c['name'],
            'playerName' => $c['playerName'],
            'copper' => $gold[$c['id']] ?? 0,
            'discount' => !isset($data['used'][$shop][$c['id']]),
        ];
    }
    return $out;
}

/** Lo que necesita tiendas/compra.js en la página de la tienda. */
function favor_tienda_client(?array $user, string $shop): array
{
    $settings = favor_discount_settings(favor_discounts_load(), $shop);
    try {
        $buyers = favor_tienda_buyers($user, $shop);
    } catch (Throwable) {
        $buyers = [];
    }
    return [
        'shop' => $shop,
        'url' => favor_url('tiendas/comprar.php'),
        'login' => favor_url('login.php?next=' . rawurlencode((string)($_SERVER['REQUEST_URI'] ?? ''))),
        'csrf' => $user ? favor_csrf() : '',
        'user' => (bool)$user,
        'buyers' => $buyers,
        'discount' => $settings['active'] ? ['percent' => $settings['percent'], 'rule' => $settings['rule']] : null,
        // Carrito: solo en las tiendas temáticas (tiendas/comprar.php sabe cobrar varias piezas juntas).
        'cart' => isset(FAVOR_TIENDAS[$shop]),
        'inventory' => favor_url('inventario/'),
    ] + (isset(FAVOR_TIENDAS[$shop]) && favor_discount_is_admin($user) ? ['photoUrl' => favor_url('tiendas/imagen.php')] : []);
}

/** Lee, cambia y guarda tiendas/compras.json con candado. */
function favor_compras_update(callable $change): mixed
{
    $lock = @fopen(FAVOR_COMPRAS_FILE . '.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude abrir el candado de tiendas/compras.json. Revisa los permisos de tiendas/.');
    try {
        flock($lock, LOCK_EX);
        $list = is_file(FAVOR_COMPRAS_FILE) ? json_decode((string)file_get_contents(FAVOR_COMPRAS_FILE), true) : [];
        $list = is_array($list) ? $list : [];
        $result = null;
        $list = array_slice(array_values($change($list, $result)), -FAVOR_COMPRAS_MAX);
        $tmp = FAVOR_COMPRAS_FILE . '.' . bin2hex(random_bytes(4)) . '.tmp';
        $json = json_encode($list, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || @file_put_contents($tmp, $json) === false || !@rename($tmp, FAVOR_COMPRAS_FILE)) {
            @unlink($tmp);
            throw new RuntimeException('No pude guardar tiendas/compras.json. Revisa los permisos de tiendas/.');
        }
        return $result;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function favor_compras_all(): array
{
    $list = is_file(FAVOR_COMPRAS_FILE) ? json_decode((string)file_get_contents(FAVOR_COMPRAS_FILE), true) : [];
    return array_values(array_filter(is_array($list) ? $list : [], 'is_array'));
}

/**
 * Compra al instante. Devuelve el registro de la compra. Lanza si no le
 * alcanza, si el objeto no tiene precio o si el descuento ya estaba usado.
 */
function favor_tienda_buy(array $user, string $shop, string $itemId, int $qty, string $characterId, bool $useDiscount): array
{
    return favor_tienda_buy_lines($user, $shop, [['item' => $itemId, 'qty' => $qty]], $characterId, $useDiscount);
}

/** Precio de una unidad en cobre (null si no tiene precio). */
function favor_tienda_unit(array $product): ?int
{
    return isset($product['copper']) && is_int($product['copper']) && $product['copper'] > 0
        ? $product['copper']
        : favor_price_copper((string)($product['price'] ?? ''));
}

/** Lo que entra al Inventario por un producto: nombre, categoría, cantidad, descripción e imagen. */
function favor_tienda_item_inventario(string $shop, string $itemId, array $product, int $qty): array
{
    $dir = 'tiendas/' . FAVOR_TIENDAS[$shop]['dir'] . '/';
    // La foto del producto o, si no está en el servidor, su dibujo de reserva.
    $image = '';
    $siteImage = favor_tienda_foto($shop, $itemId) ?? (string)($product['siteImage'] ?? '');
    if ($siteImage !== '' && !str_contains($siteImage, '..') && is_file(__DIR__ . '/../' . $siteImage)) $image = $siteImage;
    foreach ($image !== '' ? [] : [(string)($product['image'] ?? ''), (string)($product['fallback'] ?? '')] as $candidate) {
        if ($candidate !== '' && !str_contains($candidate, '..') && is_file(__DIR__ . '/../' . $dir . $candidate)) {
            $image = $dir . $candidate;
            break;
        }
    }
    $description = trim(implode("\n", array_filter([
        (string)($product['description'] ?? $product['effect'] ?? ''),
        !empty($product['damage']) ? 'Daño: ' . $product['damage'] : '',
        !empty($product['range']) ? 'Alcance: ' . $product['range'] : '',
        !empty($product['properties']) && is_array($product['properties']) ? 'Propiedades: ' . implode(', ', $product['properties']) : '',
        !empty($product['duration']) ? 'Duración: ' . $product['duration'] : '',
    ])));
    return [
        'name' => (string)($product['name'] ?? 'Objeto'),
        'category' => (string)($product['inventoryCategory'] ?? $product['category'] ?? $product['majorCategory'] ?? 'Objeto'),
        'qty' => $qty,
        'description' => $description,
        'image' => $image,
    ];
}

/**
 * Valida las líneas de un carrito contra el catálogo del servidor: junta las
 * repetidas (máximo 50 por pieza y 30 piezas distintas) y devuelve
 * [['id', 'product', 'name', 'qty', 'unit'], …]. Lanza si algo no se vende.
 */
function favor_tienda_lineas(string $shop, array $lines): array
{
    $catalog = favor_tienda_products($shop);
    // Junta líneas repetidas y valida cada pieza.
    $want = [];
    foreach ($lines as $line) {
        if (!is_array($line)) continue;
        $itemId = (string)($line['item'] ?? '');
        if ($itemId === '') continue;
        $want[$itemId] = min(50, ($want[$itemId] ?? 0) + max(1, min(50, (int)($line['qty'] ?? 1))));
    }
    if (!$want) throw new RuntimeException('El carrito está vacío.');
    if (count($want) > 30) throw new RuntimeException('Como mucho 30 piezas distintas por compra.');
    $rows = [];
    foreach ($want as $itemId => $qty) {
        $product = $catalog[$itemId] ?? null;
        if (!$product) throw new RuntimeException(count($want) > 1 ? 'Una de las piezas del carrito ya no está en la tienda. Quítala y vuelve a intentarlo.' : 'Ese objeto ya no está en la tienda.');
        $name = (string)($product['name'] ?? 'Objeto');
        if (array_key_exists('available', $product) && $product['available'] === false) throw new RuntimeException($name . ' no está disponible ahora.');
        $unit = favor_tienda_unit($product);
        if ($unit === null) throw new RuntimeException($name . ' no tiene precio: pregúntale al DM.');
        $rows[] = ['id' => (string)$itemId, 'product' => $product, 'name' => $name, 'qty' => $qty, 'unit' => $unit];
    }
    return $rows;
}

/**
 * Total en cobre de unas líneas ya validadas. Con descuento, rebaja una sola
 * unidad de la pieza más cara. Devuelve ['copper', 'off', 'percent', 'top'].
 */
function favor_tienda_total(string $shop, array $rows, bool $useDiscount): array
{
    $copper = array_sum(array_map(static fn(array $r): int => $r['unit'] * $r['qty'], $rows));
    if (!$useDiscount || !$rows) return ['copper' => $copper, 'off' => 0, 'percent' => 0, 'top' => null];
    $top = $rows[0];
    foreach ($rows as $r) if ($r['unit'] > $top['unit']) $top = $r;
    $settings = favor_discount_settings(favor_discounts_load(), $shop);
    $off = (int)round($top['unit'] * $settings['percent'] / 100);
    return ['copper' => $copper - $off, 'off' => $off, 'percent' => $settings['percent'], 'top' => $top];
}

/**
 * Lo que entra al Inventario por unas líneas. Un producto con «contenido»
 * (paquete) entrega sus componentes y no el paquete; uno con «entrega» (lotes,
 * p. ej. «Flechas (20)» → 20 × Flecha) entrega esa pieza. Lo de esas dos
 * clases se junta por nombre (10 + 10 antorchas = una fila de 20). El resto,
 * como siempre: una fila por producto.
 */
function favor_tienda_entregas(string $shop, array $rows): array
{
    $root = dirname(__DIR__);
    $items = [];
    $merge = [];
    $add = static function (array $item, bool $junta) use (&$items, &$merge): void {
        if (!$junta) { $items[] = $item; return; }
        $key = mb_strtolower($item['name'] . '|' . $item['category'], 'UTF-8');
        if (isset($merge[$key])) { $items[$merge[$key]]['qty'] += $item['qty']; return; }
        $merge[$key] = count($items);
        $items[] = $item;
    };
    $imagen = static function (string $shop, string $id, string $fallback) use ($root): string {
        $foto = favor_tienda_foto($shop, $id);
        if ($foto !== null) return $foto;
        return $fallback !== '' && !str_contains($fallback, '..') && is_file("$root/$fallback") ? $fallback : '';
    };
    foreach ($rows as $r) {
        $p = $r['product'];
        if (is_array($p['contenido'] ?? null)) {
            foreach ($p['contenido'] as $c) {
                if (!is_array($c) || empty($c['nombre']) || (int)($c['cantidad'] ?? 0) < 1) continue;
                $add([
                    'name' => (string)$c['nombre'],
                    'category' => (string)($c['inventoryCategory'] ?? 'Utilidad'),
                    'qty' => (int)$c['cantidad'] * $r['qty'],
                    'description' => (string)($c['descripcion'] ?? ''),
                    'image' => $imagen(empty($c['tienda']) ? $shop : (string)$c['tienda'], (string)($c['id'] ?? ''), (string)($c['imagen'] ?? '')),
                ], true);
            }
        } elseif (is_array($p['entrega'] ?? null) && !empty($p['entrega']['nombre'])) {
            $base = favor_tienda_item_inventario($shop, $r['id'], $p, $r['qty']);
            $add([
                'name' => (string)$p['entrega']['nombre'],
                'qty' => max(1, (int)($p['entrega']['cantidad'] ?? 1)) * $r['qty'],
                'description' => (string)($p['entrega']['descripcion'] ?? $base['description']),
            ] + $base, true);
        } else {
            $add(favor_tienda_item_inventario($shop, $r['id'], $p, $r['qty']), false);
        }
    }
    return $items;
}

/**
 * Compra una o varias piezas (carrito) con un personaje, en UNA sola
 * transacción: o se cobra todo y todo entra al Inventario, o no se cobra nada.
 * $lines: [['item' => id, 'qty' => n], …]. Precios y nombres salen del
 * servidor. El descuento (si se pide) rebaja una unidad de la pieza más cara.
 * Con una sola línea el registro es igual que el de siempre; con varias,
 * «item» resume el carrito y «items» trae el detalle. $extra se guarda tal cual
 * en el registro (p. ej. el «token» y el «recibo» de El Bazar de Scrachy).
 */
function favor_tienda_buy_lines(array $user, string $shop, array $lines, string $characterId, bool $useDiscount, array $extra = []): array
{
    $shopInfo = FAVOR_TIENDAS[$shop] ?? null;
    if (!$shopInfo) throw new RuntimeException('Tienda desconocida.');
    $character = favor_discount_buyer($user, $characterId);
    $rows = favor_tienda_lineas($shop, $lines);

    $by = (string)($user['displayName'] ?? $user['username']);
    $id = 'c' . date('ymd') . '-' . bin2hex(random_bytes(3));
    $summary = implode(', ', array_map(static fn(array $r): string => ($r['qty'] > 1 ? $r['qty'] . ' × ' : '') . $r['name'], $rows));
    $single = count($rows) === 1;
    $total = favor_tienda_total($shop, $rows, $useDiscount);
    $copper = $total['copper'];

    $discount = null;
    if ($useDiscount) {
        // El descuento rebaja una sola unidad (la más cara) y se gasta para siempre (hasta que el DM lo devuelva).
        $top = $total['top'];
        $off = $total['off'];
        favor_discount_use($shop, $character, ['item' => $top['name'], 'price' => (string)$top['product']['price'], 'paid' => favor_discount_coins($top['unit'] - $off), 'order' => $id], (string)$user['username']);
        $discount = ['percent' => $total['percent'], 'copper' => $off] + ($single ? [] : ['item' => $top['name']]);
    }

    try {
        $charge = favor_purchase_charge(
            $character['id'],
            $copper,
            favor_tienda_entregas($shop, $rows),
            'Compra en ' . $shopInfo['name'] . ': ' . mb_substr($summary, 0, 200, 'UTF-8'),
            $by,
            'Comprado en ' . $shopInfo['name'] . ' el ' . date('d-m-Y') . '.'
        );
    } catch (Throwable $e) {
        if ($discount) favor_discount_restore($shop, $character, (string)$user['username'], $id, 'compra fallida');
        throw $e;
    }

    $record = [
        'id' => $id,
        'at' => date('c'),
        'shop' => $shop,
        'shopName' => $shopInfo['name'],
        'userId' => (int)$user['id'],
        'username' => (string)$user['username'],
        'playerName' => $character['playerName'],
        'characterId' => $character['id'],
        'characterName' => $character['name'],
        'itemId' => $single ? $rows[0]['id'] : 'carrito',
        'item' => $single ? $rows[0]['name'] : mb_substr($summary, 0, 300, 'UTF-8'),
        'qty' => $single ? $rows[0]['qty'] : 1,
        'price' => $single ? (string)$rows[0]['product']['price'] : favor_copper_label($copper),
        'copper' => $copper,
        'state' => 'hecha',
        'charge' => $charge,
    ] + ($single ? [] : ['items' => array_map(static fn(array $r): array => ['id' => $r['id'], 'name' => $r['name'], 'qty' => $r['qty'], 'copper' => $r['unit'] * $r['qty']], $rows)])
      + ($discount ? ['discount' => $discount] : [])
      + $extra;
    try {
        favor_compras_update(static function (array $list) use ($record): array {
            $list[] = $record;
            return $list;
        });
    } catch (Throwable $e) {
        // Sin registro no se podría anular: se deshace la compra.
        favor_purchase_refund($character['id'], $charge, 'Compra deshecha (no se pudo registrar)', $by);
        if ($discount) favor_discount_restore($shop, $character, (string)$user['username'], $id, 'compra fallida');
        throw $e;
    }

    favor_discord_send(
        'compras',
        '🛒 ' . $character['name'] . ' compró en ' . $shopInfo['name'],
        implode("\n", array_map(static fn(array $r): string => '• ' . ($r['qty'] > 1 ? $r['qty'] . ' × ' : '') . $r['name'], $rows)),
        [['Jugador', $character['playerName']], ['Pagó', favor_copper_label($copper)], ['Descuento', $discount ? $discount['percent'] . ' %' : '']]
    );
    return $record;
}

/** El DM anula una compra de las tiendas: devuelve oro, quita el objeto y el descuento vuelve. */
function favor_tienda_undo(string $id, array $user): string
{
    $by = (string)($user['displayName'] ?? $user['username']);
    $note = '';
    favor_compras_update(static function (array $list) use ($id, $by, $user, &$note): array {
        foreach ($list as &$c) {
            if (!is_array($c) || ($c['id'] ?? '') !== $id) continue;
            if (($c['state'] ?? '') !== 'hecha') throw new RuntimeException('Esa compra ya estaba anulada.');
            $removed = favor_purchase_refund((string)$c['characterId'], (array)$c['charge'], 'Compra anulada por el DM: ' . $c['item'] . ' (' . $c['shopName'] . ')', $by);
            $c['state'] = 'anulada';
            $c['undoneAt'] = date('c');
            $c['undoneBy'] = $by;
            $note = 'Devuelto ' . favor_copper_label((int)$c['copper']) . ' a ' . $c['characterName'] . ($removed ? ' y quitado del Inventario.' : '. El objeto ya no estaba en su Inventario.');
            if (!empty($c['discount'])) {
                $char = ['id' => (string)$c['characterId'], 'name' => (string)$c['characterName'], 'playerName' => (string)$c['playerName']];
                if (favor_discount_restore((string)$c['shop'], $char, (string)$user['username'], $id, 'compra anulada')) $note .= ' Recupera su descuento.';
            }
            return $list;
        }
        throw new RuntimeException('No encontré esa compra.');
    });
    return $note;
}
