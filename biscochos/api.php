<?php
declare(strict_types=1);

/*
 * API de «Las notas de Biscochos».
 *   GET  ?action=notas           → personajes + notas que el usuario puede leer.
 *   POST {action:'guardar', …}   → crear o editar una nota (admin o escriba).
 *   POST multipart {action:'imagen', imagen, dibujo} → sube una foto o un dibujo (admin o escriba).
 *   POST {action:'borrar', id}   → ocultar una nota (admin o escriba; la fila se conserva).
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

require_once dirname(__DIR__) . '/includes/biscochos.php';

function biscochos_respond(bool $ok, array $data = [], int $status = 200): never
{
    http_response_code($status);
    echo json_encode(['ok' => $ok] + $data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function biscochos_str(array $data, string $key, int $max): string
{
    $v = str_replace("\r\n", "\n", trim((string)($data[$key] ?? '')));
    return mb_substr($v, 0, $max, 'UTF-8');
}

$db = null;
try {
    favor_session_start();
    $user = favor_current_user();
    if (!$user) biscochos_respond(false, ['error' => 'Entra con tu cuenta para leer las notas.'], 401);

    if (!favor_request_writes()) {
        favor_session_close();
        $db = favor_db();
        if (!biscochos_lista($db)) biscochos_respond(false, ['error' => 'El cuaderno aún no está listo: faltan migraciones: Panel del DM → Migraciones → Aplicar.'], 503);
        $personajes = biscochos_personajes($db);
        $notas = biscochos_notas($db, $user, $personajes);
        $esEscriba = biscochos_es_escriba($user);
        // Un jugador no necesita saber quién es dueño de cada personaje ajeno.
        $lista = array_map(static fn(array $p): array => [
            'id' => $p['id'], 'nombre' => $p['nombre'], 'estado' => $p['estado'], 'imagen' => $p['imagen'],
            'mio' => $p['dueno'] !== '' && $p['dueno'] === (string)($user['playerId'] ?? ''),
        ] + ($esEscriba ? ['duenoNombre' => $p['duenoNombre']] : []), array_values($personajes));
        biscochos_respond(true, ['personajes' => $lista, 'notas' => $notas]);
    }

    $data = json_decode((string)file_get_contents('php://input'), true);
    if (!is_array($data) && $_POST) $data = $_POST; // también acepta un formulario normal
    if (!is_array($data)) throw new RuntimeException('Pedido no válido.');
    favor_verify_csrf((string)($data['csrf'] ?? ''));
    $admin = favor_require_login();
    if (!biscochos_es_escriba($admin)) throw new RuntimeException('Solo Biscochos (y el DM) escribe en este cuaderno.');
    favor_session_close();

    $db = favor_db();
    if (!biscochos_lista($db)) throw new RuntimeException('Faltan migraciones: Panel del DM → Migraciones → Aplicar.');
    $action = (string)($data['action'] ?? '');
    $autor = (string)($admin['displayName'] ?? $admin['username'] ?? 'DM');

    if ($action === 'imagen') {
        biscochos_respond(true, ['imagen' => biscochos_guardar_imagen($_FILES['imagen'] ?? [], !empty($data['dibujo']))]);
    }

    if ($action === 'guardar') {
        $id = (int)($data['id'] ?? 0);
        $pid = favor_personaje_resolver($db, (string)($data['personaje'] ?? ''));
        $personajes = biscochos_personajes($db);
        if (!isset($personajes[$pid])) throw new RuntimeException('Elige un personaje de la lista.');
        $tipo = (string)($data['tipo'] ?? '');
        if (!isset(BISCOCHOS_TIPOS[$tipo])) $tipo = 'observacion';
        $vis = (string)($data['visibilidad'] ?? '');
        if (!isset(BISCOCHOS_VISIBILIDADES[$vis])) $vis = 'todos';
        $titulo = biscochos_str($data, 'titulo', BISCOCHOS_TITULO_MAX);
        $texto = biscochos_str($data, 'texto', BISCOCHOS_TEXTO_MAX);
        $pos = (string)($data['posicion'] ?? '');
        if (!in_array($pos, BISCOCHOS_POSICIONES, true)) $pos = 'centro';
        $imgs = biscochos_imagenes_json($data['imagenes'] ?? null);
        if ($texto === '' && $imgs === null) throw new RuntimeException('La nota está vacía: escribe algo, sube una imagen o dibuja.');

        if ($id > 0) {
            $st = $db->prepare('UPDATE BiscochosNota SET PersonajeID=?, Tipo=?, Visibilidad=?, Titulo=?, Texto=?, Posicion=?, Imagenes=?, Editada=NOW() WHERE ID=? AND Borrada IS NULL');
            $st->bind_param('sssssssi', $pid, $tipo, $vis, $titulo, $texto, $pos, $imgs, $id);
            $st->execute();
            $st->close();
            $chk = $db->prepare('SELECT 1 FROM BiscochosNota WHERE ID=? AND Borrada IS NULL');
            $chk->bind_param('i', $id);
            $chk->execute();
            $existe = (bool)$chk->get_result()->fetch_row();
            $chk->close();
            if (!$existe) throw new RuntimeException('Esa nota ya no existe. Recarga la página.');
        } else {
            $st = $db->prepare('INSERT INTO BiscochosNota (PersonajeID, Tipo, Visibilidad, Titulo, Texto, Posicion, Imagenes, Autor) VALUES (?,?,?,?,?,?,?,?)');
            $st->bind_param('ssssssss', $pid, $tipo, $vis, $titulo, $texto, $pos, $imgs, $autor);
            $st->execute();
            $id = (int)$st->insert_id;
            $st->close();
        }
        biscochos_respond(true, ['id' => $id]);
    }

    if ($action === 'borrar') {
        $id = (int)($data['id'] ?? 0);
        $st = $db->prepare('UPDATE BiscochosNota SET Borrada=NOW() WHERE ID=? AND Borrada IS NULL');
        $st->bind_param('i', $id);
        $st->execute();
        $n = $st->affected_rows;
        $st->close();
        if ($n < 1) throw new RuntimeException('Esa nota ya no existe. Recarga la página.');
        biscochos_respond(true);
    }

    throw new RuntimeException('Acción desconocida.');
} catch (Throwable $e) {
    $status = 400;
    if ($e instanceof mysqli_sql_exception) $status = 500;
    biscochos_respond(false, ['error' => $e instanceof mysqli_sql_exception ? 'Error de la base de datos.' : $e->getMessage()], $status);
} finally {
    if ($db instanceof mysqli) { try { $db->close(); } catch (Throwable) {} }
}
