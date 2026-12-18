<?php
declare(strict_types=1);
require_once dirname(__DIR__, 2) . '/includes/caza.php';

/*
 * API de Caza de Pieles (JSON {ok, …} o {ok:false, error}).
 * Las compras del mostrador van por tiendas/comprar.php (motor común).
 * Aquí: carteles y encargos (misiones del Tablón), pieles a tasar y el panel del DM.
 * Toda escritura pide sesión + CSRF (cabecera X-CSRF-Token) y se comprueba
 * el dueño del personaje en includes/caza.php.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function caza_out(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    // Cuenta releída de la base: una cuenta desactivada no actúa con permisos viejos.
    $user = favor_current_user(true);
} catch (Throwable $e) {
    caza_out(['ok' => false, 'error' => 'No se pudo comprobar tu cuenta. Inténtalo otra vez.'], 503);
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($method === 'GET') {
    favor_session_close();
    $action = (string)($_GET['action'] ?? 'estado');
    try {
        if ($action === 'estado') caza_out(['ok' => true] + favor_caza_estado($user));
        if ($action === 'piezas') {
            if (!$user) caza_out(['ok' => false, 'error' => 'Inicia sesión.'], 401);
            caza_out(['ok' => true] + favor_caza_piezas($user, (string)($_GET['character'] ?? '')));
        }
        caza_out(['ok' => false, 'error' => 'Acción desconocida.'], 400);
    } catch (Throwable $e) {
        caza_out(['ok' => false, 'error' => $e instanceof RuntimeException ? $e->getMessage() : 'Error del servidor.'], 400);
    }
}
if ($method !== 'POST') caza_out(['ok' => false, 'error' => 'Método no permitido.'], 405);
if (!$user) caza_out(['ok' => false, 'error' => 'Inicia sesión para hablar con Mathius.'], 401);
try {
    favor_verify_csrf((string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
} catch (Throwable $e) {
    caza_out(['ok' => false, 'error' => $e->getMessage()], 403);
}
favor_session_close();

// La imagen de un cartel llega como formulario; lo demás, como JSON (la página)
// o como formulario simple (pruebas de humo).
$tipo = strtolower((string)($_SERVER['CONTENT_TYPE'] ?? ''));
$formulario = str_starts_with($tipo, 'multipart/form-data') || str_starts_with($tipo, 'application/x-www-form-urlencoded');
$in = $formulario ? $_POST : json_decode((string)file_get_contents('php://input'), true);
if (!is_array($in)) caza_out(['ok' => false, 'error' => 'Datos no válidos. Si subías una imagen, puede que pese demasiado.'], 400);
$action = (string)($in['action'] ?? '');

/** Precio que escribe el DM: «12», «12,5» o «12.5» piezas de oro → cobre. */
function caza_po_a_cobre(mixed $v): int
{
    $v = str_replace(',', '.', trim((string)$v));
    if (!preg_match('/^\d{1,7}(\.\d{1,2})?$/', $v)) throw new RuntimeException('Escribe el precio en piezas de oro (por ejemplo 12 o 12,5).');
    return (int)round((float)$v * 100);
}

try {
    $msg = '';
    $extra = [];
    switch ($action) {
        case 'aceptar':
            $r = favor_caza_aceptar($user, (string)($in['cartel'] ?? ''), (string)($in['character'] ?? ''));
            $msg = '¡Encargo aceptado! ' . $r['personaje'] . ' sale tras «' . $r['nombre'] . '». La misión ya está clavada en el Tablón.';
            break;
        case 'unirse':
            $r = favor_caza_unirse($user, (int)($in['mision'] ?? 0), (string)($in['character'] ?? ''));
            $msg = $r['personaje'] . ' se unió a la cacería.';
            break;
        case 'salir':
            $r = favor_caza_salir($user, (int)($in['mision'] ?? 0), (string)($in['character'] ?? ''));
            $msg = $r['personaje'] . ' dejó la cacería.' . ($r['libre'] ? ' El cartel vuelve a estar libre.' : '');
            break;
        case 'ofrecer':
            $o = favor_caza_ofrecer($user, (string)($in['character'] ?? ''), (int)($in['item'] ?? 0), (string)($in['cartel'] ?? ''), (string)($in['calidad'] ?? 'normal'), !empty($in['curtida']), !empty($in['preservada']), (string)($in['nota'] ?? ''));
            $msg = 'Mathius tomó «' . $o['item']['name'] . '» y la mira con una lupa. Cuando el DM la tase, el oro llega a la Banca.';
            break;
        case 'retirar':
            favor_caza_retirar($user, (string)($in['id'] ?? ''));
            $msg = 'Recuperaste tu pieza.';
            break;
        // ---- Solo el DM (se comprueba dentro de cada función) ----
        case 'terminar':
            // Recompensa a repartir en piezas de oro enteras (vacío = la del encargo).
            $po = trim((string)($in['recompensa'] ?? ''));
            if ($po !== '' && !preg_match('/^\d{1,7}$/', $po)) throw new RuntimeException('La recompensa de un encargo va en piezas de oro enteras.');
            $msg = favor_caza_terminar($user, (int)($in['mision'] ?? 0), (string)($in['estado'] ?? ''), (string)($in['nota'] ?? ''), $po === '' ? null : (int)$po);
            break;
        case 'pagar':
            $msg = favor_caza_pagar_piel($user, (string)($in['id'] ?? ''), caza_po_a_cobre($in['precio'] ?? ''), (string)($in['nota'] ?? ''));
            break;
        case 'rechazar':
            favor_caza_rechazar_piel($user, (string)($in['id'] ?? ''), (string)($in['nota'] ?? ''));
            $msg = 'La pieza vuelve con su dueño.';
            break;
        case 'deshacer':
            $msg = favor_caza_deshacer_piel($user, (string)($in['id'] ?? ''));
            break;
        case 'guardar_cartel':
            $c = is_array($in['cartel'] ?? null) ? $in['cartel'] : [];
            $saved = favor_caza_guardar_cartel($user, $c);
            $msg = 'Cartel «' . $saved['nombre'] . '» guardado.';
            $extra['cartel'] = $saved['id'];
            break;
        case 'imagen':
            $extra['imagen'] = favor_caza_subir_imagen($user, $_FILES['imagen'] ?? [], (string)($in['nombre'] ?? 'presa'));
            $extra['url'] = favor_url($extra['imagen']);
            $msg = 'Imagen subida. Guarda el cartel para usarla.';
            break;
        default:
            caza_out(['ok' => false, 'error' => 'Acción desconocida.'], 400);
    }
    caza_out(['ok' => true, 'message' => $msg] + $extra + favor_caza_estado($user) + ['buyers' => favor_tienda_buyers($user, FAVOR_CAZA_SHOP)]);
} catch (Throwable $e) {
    if (!$e instanceof RuntimeException) error_log('caza api: ' . $e->getMessage());
    caza_out(['ok' => false, 'error' => $e instanceof RuntimeException ? $e->getMessage() : 'Error del servidor. No se movió nada.'], 400);
}
