<?php
declare(strict_types=1);
require_once dirname(__DIR__) . '/includes/tiendas.php';

/*
 * Foto de un producto de las tiendas temáticas (solo admin).
 *   POST multipart: shop, id, foto (archivo)        → sube o reemplaza
 *   POST multipart: shop, id, quitar=1              → vuelve al dibujo de reserva
 * La foto va a media/tiendas/<carpeta>/<id>.webp; productos.json no cambia.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function out(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') out(['ok' => false, 'error' => 'Método no permitido.'], 405);
try {
    favor_verify_csrf((string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_POST['csrf'] ?? ''));
    favor_require_admin();
} catch (Throwable $e) {
    out(['ok' => false, 'error' => $e->getMessage()], 403);
}
favor_session_close();

try {
    $shop = (string)($_POST['shop'] ?? '');
    $id = (string)($_POST['id'] ?? '');
    if (!empty($_POST['quitar'])) {
        favor_tienda_guardar_foto($shop, $id, null);
        out(['ok' => true, 'image' => null]);
    }
    $f = $_FILES['foto'] ?? null;
    if (!is_array($f) || ($f['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
        $err = (int)($f['error'] ?? UPLOAD_ERR_NO_FILE);
        out(['ok' => false, 'error' => in_array($err, [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true) ? 'La imagen pesa demasiado para el servidor.' : 'No llegó ninguna imagen.'], 400);
    }
    if ((int)$f['size'] > 12 * 1024 * 1024) out(['ok' => false, 'error' => 'La imagen pesa más de 12 MB.'], 400);
    if (!is_uploaded_file((string)$f['tmp_name'])) out(['ok' => false, 'error' => 'Subida no válida.'], 400);
    $rel = favor_tienda_guardar_foto($shop, $id, (string)$f['tmp_name']);
    out(['ok' => true, 'image' => favor_url($rel) . '?v=' . time()]);
} catch (Throwable $e) {
    out(['ok' => false, 'error' => $e->getMessage()], 400);
}
