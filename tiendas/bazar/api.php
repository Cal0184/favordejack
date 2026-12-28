<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/includes/bazar.php';

/*
 * API de El Bazar de Scrachy (JSON {ok, …} o {ok:false, error}).
 *
 *   GET  ?action=catalogo            → productos (por si la página no pudo traerlos)
 *   GET  ?action=compradores         → personajes con los que puedes pagar y su saldo
 *   GET  ?action=recibo&id=c…        → recibo de una compra tuya (o de cualquiera, si eres admin)
 *   POST ?action=comprar  (JSON)     → {character, items:[{item, qty}], token, esperado, discount}
 *
 * Toda escritura pide sesión y CSRF (cabecera X-CSRF-Token). El precio, los
 * nombres y lo que se entrega salen siempre del servidor.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function bazar_out(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$action = (string)($_GET['action'] ?? '');

if ($action === 'catalogo') {
    favor_session_start();
    favor_session_close();
    $productos = favor_bazar_productos();
    if (!$productos) bazar_out(['ok' => false, 'error' => 'No pude leer el catálogo del bazar.'], 503);
    bazar_out(['ok' => true, 'productos' => $productos]);
}

try {
    // Cuenta releída de la base de datos: una cuenta desactivada no compra con permisos viejos.
    $user = favor_current_user(true);
} catch (Throwable $e) {
    bazar_out(['ok' => false, 'error' => 'No se pudo comprobar tu cuenta. Inténtalo otra vez.'], 503);
}
if (!$user) bazar_out(['ok' => false, 'error' => 'Inicia sesión para comprar.', 'login' => true], 401);

if ($action === 'compradores' || $action === 'recibo') {
    favor_session_close();
    try {
        if ($action === 'compradores') bazar_out(['ok' => true, 'compradores' => favor_tienda_buyers($user, FAVOR_BAZAR_SHOP)]);
        $recibo = favor_bazar_buscar_recibo($user, (string)($_GET['id'] ?? ''));
        if (!$recibo) bazar_out(['ok' => false, 'error' => 'No encontré ese recibo.'], 404);
        bazar_out(['ok' => true, 'recibo' => $recibo]);
    } catch (Throwable $e) {
        error_log('Bazar (' . $action . '): ' . $e->getMessage());
        bazar_out(['ok' => false, 'error' => 'No pude leer los datos. Inténtalo en un momento.'], 503);
    }
}

if ($action !== 'comprar') bazar_out(['ok' => false, 'error' => 'Acción desconocida.'], 404);
if ($_SERVER['REQUEST_METHOD'] !== 'POST') bazar_out(['ok' => false, 'error' => 'Método no permitido.'], 405);
try {
    favor_verify_csrf((string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
} catch (Throwable $e) {
    bazar_out(['ok' => false, 'error' => $e->getMessage()], 403);
}
favor_session_close();

$input = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($input)) bazar_out(['ok' => false, 'error' => 'Datos no válidos.'], 400);

try {
    $hecho = favor_bazar_comprar($user, $input);
} catch (FavorBazarPrecio $e) {
    bazar_out(['ok' => false, 'code' => 'precio', 'error' => $e->getMessage(), 'precios' => $e->precios, 'total' => $e->total], 409);
} catch (mysqli_sql_exception $e) {
    // Va antes que RuntimeException (es hija suya): el texto de la base de datos no se enseña.
    error_log('Bazar (comprar): ' . $e->getMessage());
    bazar_out(['ok' => false, 'error' => 'No pude dejar la mercancía en el Inventario, así que no se cobró nada. Inténtalo en un momento; si vuelve a pasar, avisa al DM.'], 500);
} catch (RuntimeException $e) {
    bazar_out(['ok' => false, 'error' => $e->getMessage()], 400);
} catch (Throwable $e) {
    // Cualquier otro fallo al cobrar o entregar: la transacción se deshizo.
    error_log('Bazar (comprar): ' . $e->getMessage());
    bazar_out(['ok' => false, 'error' => 'No pude dejar la mercancía en el Inventario, así que no se cobró nada. Inténtalo en un momento; si vuelve a pasar, avisa al DM.'], 500);
}

try {
    $compradores = favor_tienda_buyers($user, FAVOR_BAZAR_SHOP);
} catch (Throwable) {
    $compradores = null;
}
bazar_out([
    'ok' => true,
    'repetida' => $hecho['repetida'],
    'recibo' => favor_bazar_recibo($hecho['record']),
    'compradores' => $compradores,
    'inventario' => favor_url('inventario/?character=' . rawurlencode((string)$hecho['record']['characterId'])),
]);
