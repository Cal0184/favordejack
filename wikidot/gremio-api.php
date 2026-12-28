<?php
declare(strict_types=1);

/*
 * Wikidot · API.
 *
 *  GET  ?datos=<categoria>  → el JSON público del SRD (data/<categoria>.json, o indice.json de la
 *                             consulta rápida). Pasa por PHP porque Nginx bloquea los .json.
 *  POST {action, csrf, …}   → lectura compartida y administración:
 *                             lista · leer {cat,id} · guardar {cat,id,entrada} · borrar {cat,id}
 *                             llave {grupo} · pedir-llave {grupo} · llave-resolver {grupo,cuenta,modo} (Místico)
 */

require_once dirname(__DIR__) . '/includes/auth.php';
require_once __DIR__ . '/gremio-lib.php';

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
    $accion = (string)($data['action'] ?? '');
    // Leer (lista y fichas compartidas) no necesita sesión: sin cuenta, uid 0 → nada bajo llave ni
    // «solo DM». Todo lo demás (pedir permiso, guardar, compartir…) exige sesión y CSRF.
    $user = null;
    try { $user = favor_current_user(); } catch (Throwable) { $user = null; }
    if (!is_array($user) && in_array($accion, ['lista', 'leer'], true)) {
        $user = ['id' => 0, 'role' => 'visitante'];
    } else {
        favor_verify_csrf((string)($data['csrf'] ?? ''));
        $user = favor_require_login();
    }
    $esAdmin = ($user['role'] ?? '') === 'admin';
    $uid = (int)($user['id'] ?? 0);
    if (!$esAdmin && !in_array($accion, ['lista', 'leer', 'llave', 'pedir-llave'], true)) {
        wd_responder(false, ['error' => 'Solo el administrador puede modificar la biblioteca.'], 403);
    }
    favor_session_close();

    $cat = (string)($data['cat'] ?? '');
    $id = (string)($data['id'] ?? '');

    if ($accion === 'lista') {
        wd_responder(true, ['entradas' => wd_lista($esAdmin, $uid)]);
    }
    if ($accion === 'leer') {
        $e = wd_leer($cat, $id);
        if (!$esAdmin) {
            if (!$e || ($e['cat'] ?? '') !== $cat || ($e['id'] ?? '') !== $id || !wd_visible($e, wd_acceso())
                || !wd_llave_abierta(wd_grupo_llave($e), $uid)) {
                wd_responder(false, ['error' => 'Ficha no disponible.'], 404);
            }
            $e = wd_ficha_lector($e);
        } elseif ($e) {
            $e['compartida'] = wd_visible($e, wd_acceso());
        }
        wd_responder(true, ['entrada' => $e]);
    }
    // Secciones bajo llave (el Místico): el jugador pide permiso y el DM lo da o lo quita.
    $grupo = (string)($data['grupo'] ?? '');
    if ($accion === 'llave') {
        wd_responder(true, $esAdmin ? ['abierta' => true, 'pedida' => false] + wd_llaves_admin($grupo) : wd_llave_estado($grupo, $uid));
    }
    if ($accion === 'pedir-llave') {
        if ($esAdmin) wd_responder(true, ['abierta' => true, 'pedida' => false]);
        wd_responder(true, wd_llave_pedir($grupo, $uid, (string)($user['displayName'] ?? $user['username'] ?? '')));
    }
    if ($accion === 'llave-resolver') {
        wd_responder(true, ['abierta' => true, 'pedida' => false] + wd_llave_resolver($grupo, (int)($data['cuenta'] ?? 0), (string)($data['modo'] ?? '')));
    }
    if ($accion === 'acceso') {
        wd_responder(true, ['total' => wd_publicar((string)($data['modo'] ?? ''), $cat, $id)]);
    }
    if ($accion === 'guardar') {
        if ($id !== '' && !wd_id_valido($id)) throw new RuntimeException('Entrada no válida.');
        $entrada = wd_guardar($cat, $id, is_array($data['entrada'] ?? null) ? $data['entrada'] : [], (string)($user['displayName'] ?? $user['username'] ?? 'admin'));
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
