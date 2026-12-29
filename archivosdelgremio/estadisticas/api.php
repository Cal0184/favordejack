<?php
declare(strict_types=1);

/*
 * Estadísticas del Gremio · API de solo lectura (más guardar criterios, DM).
 *
 *   GET  api.php?parte=base|economia|inventario|misiones|relaciones|historia
 *   GET  api.php?parte=tiradas            (solo lo del propio jugador; el DM, todo)
 *   POST api.php  accion=criterios        (DM: guarda los criterios editables)
 *
 * Respuesta: {ok:true, parte, huella, datos} o {ok:false, error}.
 * Cada parte sale de la caché de includes/estadisticas.php; con la huella
 * como ETag el navegador recibe 304 si nada cambió.
 */

require_once dirname(__DIR__, 2) . '/includes/estadisticas.php';

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function stats_out(array $data, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

favor_session_start();
try {
    $user = favor_current_user();
} catch (Throwable $e) {
    $user = null;
}
$metodo = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($metodo === 'POST') {
    // Guardar criterios: DM + CSRF. La sesión se cierra después de comprobarla.
    try {
        if (!$user || ($user['role'] ?? '') !== 'admin') stats_out(['ok' => false, 'error' => 'Solo el DM puede cambiar los criterios.'], 403);
        $body = json_decode((string)file_get_contents('php://input'), true);
        if (!is_array($body)) $body = $_POST;
        favor_verify_csrf((string)($body['csrf'] ?? ($_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')));
        favor_session_close();
        if (($body['accion'] ?? '') !== 'criterios') stats_out(['ok' => false, 'error' => 'Acción desconocida.'], 400);
        if (!empty($body['restablecer'])) {
            if (is_file(favor_stats_criterios_ruta())) @unlink(favor_stats_criterios_ruta());
            stats_out(['ok' => true, 'restablecido' => true]);
        }
        $nuevo = $body['criterios'] ?? null;
        if (is_string($nuevo)) $nuevo = json_decode($nuevo, true);
        if (!is_array($nuevo)) stats_out(['ok' => false, 'error' => 'El texto no es un JSON válido.'], 400);
        favor_stats_criterios_guardar($nuevo);
        stats_out(['ok' => true]);
    } catch (Throwable $e) {
        stats_out(['ok' => false, 'error' => $e->getMessage()], 400);
    }
}
favor_session_close(); // solo lectura: no retener la sesión mientras se calcula
if ($metodo !== 'GET') stats_out(['ok' => false, 'error' => 'Método no permitido.'], 405);

$parte = (string)($_GET['parte'] ?? 'base');
try {
    $db = favor_db();
    $huella = favor_stats_huella($db);
    $quien = $user ? (($user['role'] ?? '') === 'admin' ? 'dm' : 'u' . (int)$user['id']) : 'anon';
    $etag = '"' . $huella . '-' . $parte . '-' . substr(hash('sha256', $quien), 0, 8) . '"';
    header('ETag: ' . $etag);
    header('Cache-Control: private, no-cache');
    if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
        http_response_code(304);
        exit;
    }
    if ($parte === 'tiradas') {
        stats_out(['ok' => true, 'parte' => $parte, 'huella' => $huella, 'datos' => favor_stats_tiradas_para($db, $user)]);
    }
    if (!in_array($parte, FAVOR_STATS_PARTES, true)) stats_out(['ok' => false, 'error' => 'Esa sección no existe.'], 404);
    $datos = favor_stats_parte($db, $parte, $huella);
    if ($parte === 'inventario') {
        $cache = $datos['_cache'] ?? null;
        $datos = favor_stats_inventario_para($db, $user, $datos);
        $datos['_cache'] = $cache;
    }
    if ($parte === 'base') {
        $datos['yo'] = $user ? ['jugador' => (string)($user['playerId'] ?? ''), 'admin' => ($user['role'] ?? '') === 'admin', 'nombre' => (string)($user['displayName'] ?? '')] : null;
    }
    stats_out(['ok' => true, 'parte' => $parte, 'huella' => $huella, 'datos' => $datos]);
} catch (Throwable $e) {
    error_log('estadisticas: ' . $e);
    stats_out(['ok' => false, 'error' => 'No se pudieron calcular las estadísticas. ' . ($user && ($user['role'] ?? '') === 'admin' ? $e->getMessage() : '')], 500);
}
