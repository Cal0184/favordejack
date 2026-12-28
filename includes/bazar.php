<?php
declare(strict_types=1);

require_once __DIR__ . '/tiendas.php';

/*
 * El Bazar de Scrachy: suministros de aventura (equipo de 5e 2014).
 *
 * Usa el motor común de las tiendas (includes/tiendas.php → compras.php): el
 * mismo personaje, la misma Banca, el mismo Inventario y el mismo registro
 * tiendas/compras.json (el DM anula desde su panel como en las demás). Lo
 * propio del bazar es lo que pide una «lista de expedición»:
 *
 *  - Validación estricta: cantidades enteras de 1 a 50, como mucho 30 líneas.
 *  - Precio vigente: el navegador manda el total que vio («esperado»); si el
 *    catálogo cambió, no se cobra y se pide reconfirmar (FavorBazarPrecio).
 *  - Sin compras dobles: cada confirmación lleva un «token». Un reintento,
 *    un doble clic o un reenvío con el mismo token devuelve el recibo de la
 *    compra ya hecha. Un candado por cuenta (GET_LOCK de MariaDB) hace que dos
 *    compras simultáneas de la misma cuenta vayan de una en una.
 *  - Paquetes: se cobran una vez y entregan su contenido (favor_tienda_entregas).
 *  - Recibo: líneas, lo entregado y el peso, guardado en la propia compra.
 *
 * El catálogo es tiendas/bazar/productos.json (lo genera herramientas/bazar/catalogo.py).
 */

const FAVOR_BAZAR_SHOP = 'bazar';
const FAVOR_BAZAR_MAX_LINEAS = 30;
const FAVOR_BAZAR_MAX_CANTIDAD = 50;

/** El catálogo cambió entre lo que vio el jugador y el servidor: no se cobra. */
final class FavorBazarPrecio extends RuntimeException
{
    public function __construct(string $message, public readonly array $precios, public readonly int $total)
    {
        parent::__construct($message);
    }
}

/** Catálogo con las fotos que subió el admin (si hay). [] si productos.json no se puede leer. */
function favor_bazar_productos(): array
{
    $raw = json_decode((string)@file_get_contents(dirname(__DIR__) . '/tiendas/bazar/productos.json'), true);
    if (!is_array($raw)) return [];
    return array_values(favor_tienda_con_fotos(array_values(array_filter($raw, static fn($p): bool => is_array($p) && !empty($p['id']))), FAVOR_BAZAR_SHOP));
}

/**
 * Comprueba la petición del navegador. Devuelve [personaje, líneas, token, esperado, descuento].
 * Nada de redondear ni recortar: si algo no es válido, se rechaza.
 */
function favor_bazar_validar(array $input): array
{
    $character = $input['character'] ?? null;
    if (!is_string($character) || $character === '' || strlen($character) > 100) throw new RuntimeException('Elige con qué personaje pagas.');
    $token = $input['token'] ?? null;
    if (!is_string($token) || !preg_match('/^[A-Za-z0-9_-]{16,80}$/', $token)) throw new RuntimeException('Falta el código de la compra. Recarga la página y vuelve a intentarlo.');
    $esperado = $input['esperado'] ?? null;
    if (!is_int($esperado) || $esperado < 0) throw new RuntimeException('Falta el total que viste. Recarga la página y vuelve a intentarlo.');
    $items = $input['items'] ?? null;
    if (!is_array($items) || !array_is_list($items) || !$items) throw new RuntimeException('La lista de expedición está vacía.');
    if (count($items) > FAVOR_BAZAR_MAX_LINEAS) throw new RuntimeException('Como mucho ' . FAVOR_BAZAR_MAX_LINEAS . ' cosas distintas por compra.');
    $lineas = [];
    foreach ($items as $line) {
        $id = is_array($line) ? ($line['item'] ?? null) : null;
        $qty = is_array($line) ? ($line['qty'] ?? null) : null;
        if (!is_string($id) || !preg_match('/^[A-Za-z0-9_-]{1,120}$/', $id)) throw new RuntimeException('Hay una línea que no es de este bazar.');
        if (!is_int($qty) || $qty < 1) throw new RuntimeException('Las cantidades tienen que ser números enteros mayores que cero.');
        $lineas[$id] = ($lineas[$id] ?? 0) + $qty;
        if ($lineas[$id] > FAVOR_BAZAR_MAX_CANTIDAD) throw new RuntimeException('Como mucho ' . FAVOR_BAZAR_MAX_CANTIDAD . ' unidades de cada cosa por compra.');
    }
    $lines = [];
    foreach ($lineas as $id => $qty) $lines[] = ['item' => (string)$id, 'qty' => $qty];
    return [$character, $lines, $token, $esperado, !empty($input['discount'])];
}

/** Líneas del recibo con precio, subtotal y peso (peso null = sin dato). */
function favor_bazar_lineas_recibo(array $rows): array
{
    $out = [];
    $peso = 0.0;
    $parcial = false;
    foreach ($rows as $r) {
        $p = $r['product'];
        $unidad = $p['peso'] ?? null;
        $linea = is_int($unidad) || is_float($unidad) ? round((float)$unidad * $r['qty'], 2) : null;
        if ($linea === null || !empty($p['pesoParcial'])) $parcial = true;
        $peso += (float)$linea;
        $out[] = [
            'id' => $r['id'],
            'nombre' => $r['name'],
            'unidad' => (string)($p['unidad'] ?? ''),
            'cantidad' => $r['qty'],
            'precio' => $r['unit'],
            'subtotal' => $r['unit'] * $r['qty'],
            'peso' => $linea,
        ];
    }
    return ['lineas' => $out, 'peso' => round($peso, 2), 'pesoParcial' => $parcial];
}

/** Compra ya hecha con este token por esta cuenta (reintento o doble clic), o null. */
function favor_bazar_compra_por_token(int $userId, string $token): ?array
{
    foreach (array_reverse(favor_compras_all()) as $c) {
        if (($c['shop'] ?? '') === FAVOR_BAZAR_SHOP && (int)($c['userId'] ?? 0) === $userId && ($c['token'] ?? '') === $token) return $c;
    }
    return null;
}

/**
 * Candado por cuenta: dos compras a la vez de la misma cuenta esperan su turno
 * (máximo 15 s). Devuelve la conexión que lo tiene; se suelta con favor_bazar_soltar().
 */
function favor_bazar_candado(int $userId): mysqli
{
    $db = favor_db();
    $name = 'bonfyr_compra_' . $userId;
    $st = $db->prepare('SELECT GET_LOCK(?, 15)');
    $st->bind_param('s', $name);
    $st->execute();
    $ok = (int)($st->get_result()->fetch_row()[0] ?? 0);
    $st->close();
    if ($ok !== 1) {
        $db->close();
        throw new RuntimeException('Tu cuenta tiene otra compra en marcha. Espera un momento y vuelve a intentarlo.');
    }
    return $db;
}

function favor_bazar_soltar(mysqli $db, int $userId): void
{
    try {
        $name = 'bonfyr_compra_' . $userId;
        $st = $db->prepare('SELECT RELEASE_LOCK(?)');
        $st->bind_param('s', $name);
        $st->execute();
        $st->close();
    } catch (Throwable) {
        // Al cerrar la conexión el candado se suelta igual.
    } finally {
        $db->close();
    }
}

/**
 * Compra la lista de expedición. Devuelve ['record' => registro, 'repetida' => bool].
 * Lanza FavorBazarPrecio si cambió el precio, RuntimeException con un motivo
 * legible (saldo, permisos, datos) y cualquier otra excepción si falla la base
 * de datos (en ese caso la transacción se deshace y no se cobra nada).
 */
function favor_bazar_comprar(array $user, array $input): array
{
    [$character, $lines, $token, $esperado, $useDiscount] = favor_bazar_validar($input);
    $userId = (int)$user['id'];
    $lock = favor_bazar_candado($userId);
    try {
        $hecha = favor_bazar_compra_por_token($userId, $token);
        if ($hecha) return ['record' => $hecha, 'repetida' => true];

        // Autorización (personaje propio o admin) antes de mirar precios.
        favor_discount_buyer($user, $character);
        $rows = favor_tienda_lineas(FAVOR_BAZAR_SHOP, $lines);
        $total = favor_tienda_total(FAVOR_BAZAR_SHOP, $rows, $useDiscount);
        if ($total['copper'] !== $esperado) {
            $precios = [];
            foreach ($rows as $r) $precios[$r['id']] = $r['unit'];
            throw new FavorBazarPrecio(
                'Scrachy revisó la lista y el total cambió: viste ' . favor_copper_label($esperado) . ' y ahora son ' . favor_copper_label($total['copper']) . '. Revisa los precios y confirma de nuevo.',
                $precios,
                $total['copper']
            );
        }
        $recibo = favor_bazar_lineas_recibo($rows);
        $recibo['entregado'] = array_map(static fn(array $i): array => ['nombre' => $i['name'], 'cantidad' => $i['qty']], favor_tienda_entregas(FAVOR_BAZAR_SHOP, $rows));
        $recibo['subtotal'] = array_sum(array_column($recibo['lineas'], 'subtotal'));
        $record = favor_tienda_buy_lines($user, FAVOR_BAZAR_SHOP, $lines, $character, $useDiscount, ['token' => $token, 'recibo' => $recibo]);
        return ['record' => $record, 'repetida' => false];
    } finally {
        favor_bazar_soltar($lock, $userId);
    }
}

/** Lo que ve el jugador en el recibo. */
function favor_bazar_recibo(array $c): array
{
    $r = is_array($c['recibo'] ?? null) ? $c['recibo'] : [];
    return [
        'id' => (string)$c['id'],
        'fecha' => (string)($c['at'] ?? ''),
        'estado' => (string)($c['state'] ?? 'hecha'),
        'personaje' => (string)($c['characterName'] ?? ''),
        'personajeId' => (string)($c['characterId'] ?? ''),
        'jugador' => (string)($c['playerName'] ?? ''),
        'total' => (int)($c['copper'] ?? 0),
        'pagado' => favor_copper_label((int)($c['copper'] ?? 0)),
        'subtotal' => (int)($r['subtotal'] ?? $c['copper'] ?? 0),
        'descuento' => is_array($c['discount'] ?? null) ? ['percent' => (int)$c['discount']['percent'], 'copper' => (int)$c['discount']['copper']] : null,
        'lineas' => array_values((array)($r['lineas'] ?? [])),
        'entregado' => array_values((array)($r['entregado'] ?? [])),
        'peso' => (float)($r['peso'] ?? 0),
        'pesoParcial' => !empty($r['pesoParcial']),
    ];
}

/** Recibo de una compra del bazar: solo para quien la hizo o el admin. */
function favor_bazar_buscar_recibo(array $user, string $id): ?array
{
    if (!preg_match('/^c\d{6}-[0-9a-f]{6}$/', $id)) return null;
    $admin = favor_discount_is_admin($user);
    foreach (favor_compras_all() as $c) {
        if (($c['id'] ?? '') !== $id || ($c['shop'] ?? '') !== FAVOR_BAZAR_SHOP) continue;
        if (!$admin && (int)($c['userId'] ?? 0) !== (int)$user['id']) return null;
        return favor_bazar_recibo($c);
    }
    return null;
}
