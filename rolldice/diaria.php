<?php
declare(strict_types=1);

/*
 * API de la tirada diaria de stats (ver includes/tirada-diaria.php).
 *   GET                       → estado de hoy para la cuenta
 *   POST {accion:"lanzar"}    → el servidor tira 6 × 4d6 + reroll y lo guarda
 *   POST {accion:"elegir", cambiar: 0-5 | null} → cierra la tirada y avisa en Discord
 * Cada paso queda además en el Archivo de Tiradas (includes/tiradas-estadistica.php).
 * Solo con sesión; los POST con la cabecera X-CSRF-Token.
 */
require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/tirada-diaria.php';
require_once dirname(__DIR__) . '/includes/tiradas-estadistica.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function diaria_out(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($metodo !== 'GET' && $metodo !== 'POST') diaria_out(['ok' => false, 'error' => 'Método no permitido.'], 405);

favor_session_start();
try {
    $user = favor_current_user();
} catch (Throwable $e) {
    diaria_out(['ok' => false, 'error' => 'No se pudo comprobar tu cuenta.'], 503);
}
if (!$user) diaria_out(['ok' => false, 'error' => 'Entra con tu cuenta para hacer tu tirada diaria.'], 401);
if ($metodo === 'POST') {
    try {
        favor_verify_csrf((string)($_SERVER['HTTP_X_CSRF_TOKEN'] ?? ''));
    } catch (Throwable $e) {
        diaria_out(['ok' => false, 'error' => $e->getMessage()], 403);
    }
}
favor_session_close();

$userId = (int)$user['id'];
$nombre = (string)(($user['displayName'] ?? '') !== '' ? $user['displayName'] : $user['username']);

if ($metodo === 'GET') diaria_out(['ok' => true] + favor_diaria_estado($userId));

$input = json_decode((string)file_get_contents('php://input'), true);
$input = is_array($input) ? $input : [];
$accion = (string)($input['accion'] ?? '');

try {
    if ($accion === 'lanzar') {
        $tirada = favor_diaria_lanzar($userId, $nombre);
        // Archivo de Tiradas: se registra en el servidor en el mismo momento (si falla, la recupera la próxima sincronización).
        favor_tiradas_registrar_diaria($tirada, 'pendiente');
        diaria_out(['ok' => true, 'tirada' => $tirada, 'proxima' => favor_diaria_proxima()]);
    }
    if ($accion === 'elegir') {
        $cambiar = $input['cambiar'] ?? null;
        $cambiar = $cambiar === null || $cambiar === '' ? null : (int)$cambiar;
        $tirada = favor_diaria_elegir($userId, $cambiar);
        favor_tiradas_registrar_diaria($tirada, 'completa');
        $aviso = favor_diaria_discord($tirada);
        diaria_out(['ok' => true, 'tirada' => $tirada, 'discord' => $aviso === '', 'proxima' => favor_diaria_proxima()]);
    }
} catch (RuntimeException $e) {
    diaria_out(['ok' => false, 'error' => $e->getMessage()] + favor_diaria_estado($userId), 409);
}
diaria_out(['ok' => false, 'error' => 'Acción desconocida.'], 400);
