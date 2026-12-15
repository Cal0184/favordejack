<?php
declare(strict_types=1);

/* Mapa comercial · API del editor de posiciones (solo admin). Responde {ok, …} o {ok:false, error}. */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/includes/auth.php';
require_once __DIR__ . '/lib.php';

function mapa_respond(bool $ok, array $data = [], int $status = 200): never
{
    http_response_code($status);
    echo json_encode(['ok' => $ok] + $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

try {
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') mapa_respond(false, ['error' => 'Método no permitido.'], 405);
    $data = json_decode((string)file_get_contents('php://input'), true);
    if (!is_array($data)) throw new RuntimeException('Pedido no válido.');
    favor_verify_csrf((string)($data['csrf'] ?? ''));
    favor_require_admin();
    favor_session_close();

    if (($data['action'] ?? '') === 'guardar_posiciones') {
        $n = mapa_guardar_posiciones(
            is_array($data['posiciones'] ?? null) ? $data['posiciones'] : [],
            is_array($data['lugares'] ?? null) ? $data['lugares'] : [],
            is_array($data['simples'] ?? null) ? $data['simples'] : []
        );
        mapa_respond(true, ['guardadas' => $n]);
    }
    mapa_respond(false, ['error' => 'Acción desconocida.'], 400);
} catch (Throwable $e) {
    mapa_respond(false, ['error' => $e instanceof RuntimeException ? $e->getMessage() : 'No se pudo completar la acción.'], 400);
}
