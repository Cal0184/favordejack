<?php
declare(strict_types=1);

/*
 * Wikidot · API.
 *
 *  GET  ?datos=<categoria>  → el JSON público del SRD (data/<categoria>.json, o indice.json de la
 *                             consulta rápida). Pasa por PHP porque Nginx bloquea los .json.
 *  POST {action, csrf, …}   → biblioteca privada, solo admin:
 *                             lista · leer {cat,id} · guardar {cat,id,entrada} · borrar {cat,id}
 */

require_once dirname(__DIR__) . '/includes/auth.php';
require_once __DIR__ . '/lib.php';

function wd_responder(bool $ok, array $data = [], int $status = 200): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode(['ok' => $ok] + $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

$metodo = $_SERVER['REQUEST_METHOD'] ?? '';

if ($metodo === 'GET' && isset($_GET['datos'])) {
    $cat = (string)$_GET['datos'];
    $ruta = WD_DATOS . '/' . $cat . '.json';
    if (!wd_dato_publico($cat) || !is_file($ruta)) wd_responder(false, ['error' => 'Categoría no encontrada.'], 404);
    $etag = '"' . substr(sha1_file($ruta) ?: '', 0, 16) . '"';
    header('Content-Type: application/json; charset=utf-8');
    header('ETag: ' . $etag);
    // La página pide ?datos=…&v=<fecha>: si el archivo cambia, cambia la dirección.
    header(isset($_GET['v']) ? 'Cache-Control: public, max-age=604800' : 'Cache-Control: no-cache');
    if (trim((string)($_SERVER['HTTP_IF_NONE_MATCH'] ?? '')) === $etag) {
        http_response_code(304);
        exit;
    }
    readfile($ruta);
    exit;
}

try {
    if ($metodo !== 'POST') wd_responder(false, ['error' => 'Método no permitido.'], 405);
    $data = json_decode((string)file_get_contents('php://input'), true);
    if (!is_array($data)) throw new RuntimeException('Pedido no válido.');
    favor_verify_csrf((string)($data['csrf'] ?? ''));
    $admin = favor_require_admin();
    favor_session_close();

    $accion = (string)($data['action'] ?? '');
    $cat = (string)($data['cat'] ?? '');
    $id = (string)($data['id'] ?? '');

    if ($accion === 'lista') {
        wd_responder(true, ['entradas' => wd_lista()]);
    }
    if ($accion === 'leer') {
        $e = wd_leer($cat, $id);
        wd_responder(true, ['entrada' => $e]);
    }
    if ($accion === 'guardar') {
        if ($id !== '' && !wd_id_valido($id)) throw new RuntimeException('Entrada no válida.');
        $entrada = wd_guardar($cat, $id, is_array($data['entrada'] ?? null) ? $data['entrada'] : [], (string)($admin['displayName'] ?? $admin['username'] ?? 'admin'));
        wd_responder(true, ['entrada' => $entrada]);
    }
    if ($accion === 'borrar') {
        wd_borrar($cat, $id);
        wd_responder(true);
    }
    wd_responder(false, ['error' => 'Acción desconocida.'], 400);
} catch (Throwable $e) {
    $msg = $e instanceof RuntimeException ? $e->getMessage() : 'No pude completar la acción.';
    if (!($e instanceof RuntimeException)) error_log('wikidot api: ' . $e->getMessage());
    wd_responder(false, ['error' => $msg], $e instanceof RuntimeException ? 400 : 500);
}
