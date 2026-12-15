<?php
declare(strict_types=1);

require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/assets.php';
require_once dirname(__DIR__) . '/includes/imagenes.php';
require_once dirname(__DIR__) . '/includes/migrations.php';
require_once dirname(__DIR__) . '/includes/estado.php';
require_once dirname(__DIR__) . '/includes/diarios.php';
require_once dirname(__DIR__) . '/includes/inventario-acceso.php';

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

function inv_json(array $payload, int $status = 200): void {
    http_response_code($status);
    echo json_encode($payload, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function inv_fail(string $message, int $status = 400): void {
    inv_json(['ok' => false, 'error' => $message], $status);
}

function inv_close_session(): void {
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_write_close();
    }
}

/** Fase 3: una sola regla de permiso para todos los módulos (includes/personaje.php). */
function inv_can_edit(?array $user, array $character): bool {
    return favor_personaje_puede_editar($user, $character);
}

function inv_character_payload(array $row): array {
    $portraitInput = (string)($row['PortraitUrl'] ?? '');
    return [
        'id' => (string)$row['ID'],
        'playerId' => (string)$row['Jugador'],
        'name' => (string)$row['Nombre'],
        'playerName' => (string)($row['JugadorNombre'] ?? ''),
        'ownerName' => (string)($row['DuenoNombre'] ?? ''),
        'active' => (int)($row['Activo'] ?? 1) === 1,
        'status' => favor_estado_publico(favor_estado_de((string)$row['ID'])),
        'portraitUrl' => favor_thumb_url($portraitInput),
        // El inventario muestra el icono del personaje (cuadrado); el retrato queda de respaldo.
        'iconUrl' => favor_asset_url((string)($row['IconUrl'] ?? '')),
    ];
}

function inv_item_payload(array $row, bool $includePrivateNotes = false): array {
    $rawImage = (string)($row['ImageUrl'] ?? '');
    return [
        'id' => (int)$row['ID'],
        'name' => (string)$row['Nombre'],
        'category' => (string)$row['Categoria'],
        'quantity' => (int)$row['Cantidad'],
        'equipped' => (int)$row['Equipado'] === 1,
        'description' => (string)($row['Descripcion'] ?? ''),
        'notes' => $includePrivateNotes ? (string)($row['Notas'] ?? '') : '',
        'imageInput' => $rawImage,
        'imageUrl' => favor_asset_url($rawImage),
        'created' => (string)($row['Creado'] ?? ''),
        'updated' => (string)($row['Actualizado'] ?? ''),
    ];
}

function inv_character_row(mysqli $db, string $characterId): ?array {
    $extra = favor_estado_v5($db) ? ',jd.Nombre AS DuenoNombre ' : ' ';
    $join = favor_estado_v5($db) ? ' LEFT JOIN Jugador jd ON jd.ID=p.DuenoReal ' : ' ';
    $st = $db->prepare(
        'SELECT p.ID,p.Jugador,p.Nombre,p.PortraitUrl,p.IconUrl,p.Activo,j.Nombre AS JugadorNombre,j.Orden AS JugadorOrden,p.Orden ' . $extra
        . 'FROM Personaje p LEFT JOIN Jugador j ON j.ID=p.Jugador ' . $join . 'WHERE p.ID=? LIMIT 1'
    );
    $st->bind_param('s', $characterId);
    $st->execute();
    $row = $st->get_result()->fetch_assoc() ?: null;
    $st->close();
    return $row;
}

function inv_characters_for_player(mysqli $db, string $playerId): array {
    $extra = favor_estado_v5($db) ? ',jd.Nombre AS DuenoNombre ' : ' ';
    $join = favor_estado_v5($db) ? ' LEFT JOIN Jugador jd ON jd.ID=p.DuenoReal ' : ' ';
    $st = $db->prepare(
        'SELECT p.ID,p.Jugador,p.Nombre,p.PortraitUrl,p.IconUrl,p.Activo,j.Nombre AS JugadorNombre,j.Orden AS JugadorOrden,p.Orden ' . $extra
        . 'FROM Personaje p LEFT JOIN Jugador j ON j.ID=p.Jugador ' . $join . 'WHERE p.Jugador=? AND p.Activo=1 AND ' . favor_personaje_sql_vigente($db, 'p') . ' '
        . 'ORDER BY COALESCE(p.Orden,9999),p.Nombre'
    );
    $st->bind_param('s', $playerId);
    $st->execute();
    $result = $st->get_result();
    $rows = [];
    while ($row = $result->fetch_assoc()) {
        $rows[] = inv_character_payload($row);
    }
    $st->close();
    return $rows;
}

function inv_items_for_character(mysqli $db, string $characterId, bool $includePrivateNotes = false): array {
    $st = $db->prepare(
        'SELECT ID,Nombre,Categoria,Cantidad,Equipado,Descripcion,Notas,ImageUrl,Creado,Actualizado '
        . 'FROM InventarioItem WHERE PersonajeID=? ORDER BY Equipado DESC,Categoria,Nombre'
    );
    $st->bind_param('s', $characterId);
    $st->execute();
    $result = $st->get_result();
    $rows = [];
    while ($row = $result->fetch_assoc()) {
        $rows[] = inv_item_payload($row, $includePrivateNotes);
    }
    $st->close();
    return $rows;
}

function inv_players(mysqli $db, bool $includeGroups = true): array {
    $result = $db->query('SELECT ID,Nombre,Orden FROM Jugador ORDER BY COALESCE(Orden,9999),Nombre');
    $rows = [];
    while ($row = $result->fetch_assoc()) {
        // «Muertos», «NPC», «Personajes Fuera»… son grupos, no personas: solo el DM los ve aquí.
        if (!$includeGroups && in_array(favor_estado_clave((string)$row['Nombre']), FAVOR_ESTADO_GRUPOS, true)) {
            continue;
        }
        $rows[] = [
            'id' => (string)$row['ID'],
            'name' => (string)$row['Nombre'],
        ];
    }
    $result->free();
    return $rows;
}

function inv_inventory_payload(mysqli $db, ?array $user, array $character): array {
    $canEdit = inv_can_edit($user, $character);
    // Cada jugador ve solo sus inventarios; los ajenos, si el dueño aceptó su solicitud.
    $access = favor_acceso_estado($db, $user, $character);
    $canView = in_array($access, ['propio', 'aceptada'], true);
    return [
        'character' => inv_character_payload($character),
        'canEdit' => $canEdit,
        'canView' => $canView,
        'access' => $access,
        'requestsReady' => favor_acceso_listo($db),
        'items' => $canView ? inv_items_for_character($db, (string)$character['ID'], $canEdit) : [],
    ];
}

favor_session_start();
try {
    // En POST se relee la cuenta: permisos al día antes de escribir.
    $user = favor_current_user();
} catch (Throwable $e) {
    inv_close_session();
    inv_fail('No se pudo comprobar tu cuenta. Inténtalo otra vez.', 503);
}
$method = strtoupper((string)($_SERVER['REQUEST_METHOD'] ?? 'GET'));
$action = trim((string)($method === 'POST' ? ($_POST['action'] ?? '') : ($_GET['action'] ?? '')));

if ($method === 'POST' && !$user) {
    inv_close_session();
    inv_fail('Tu sesión terminó. Vuelve a iniciar sesión para modificar el inventario.', 401);
}
if ($method === 'POST') {
    try {
        favor_verify_csrf((string)($_POST['csrf'] ?? ''));
    } catch (Throwable $e) {
        inv_close_session();
        inv_fail('La sesión de edición expiró. Recarga la página e inténtalo de nuevo.', 403);
    }
}
inv_close_session();

$db = null;
try {
    $db = favor_db();
    if (in_array($action, ['bootstrap', 'save', 'delete', 'equip'], true)) {
        favor_ensure_schema($db);
    }

    if ($method === 'GET' && $action === 'bootstrap') {
        if (!$user) {
            // Sin cuenta no se muestra a nadie: primero hay que iniciar sesión.
            inv_json(['ok' => true, 'data' => ['needLogin' => true, 'players' => [], 'selectedPlayerId' => '', 'ownPlayerId' => '', 'characters' => [], 'inventory' => null]]);
        }
        $players = inv_players($db, (string)($user['role'] ?? '') === 'admin');
        $requestedCharacter = favor_personaje_resolver($db, (string)($_GET['characterId'] ?? ''));
        $selectedCharacter = $requestedCharacter !== '' ? inv_character_row($db, $requestedCharacter) : null;
        $selectedPlayerId = $selectedCharacter ? (string)$selectedCharacter['Jugador'] : '';

        if ($selectedPlayerId === '' && $user && (string)($user['playerId'] ?? '') !== '') {
            $candidate = (string)$user['playerId'];
            foreach ($players as $player) {
                if ($player['id'] === $candidate) {
                    $selectedPlayerId = $candidate;
                    break;
                }
            }
        }
        // Ya no se abre el primer jugador de la lista (p. ej. Amelia): sin personaje
        // pedido, se muestran los personajes propios; el DM sin jugador elige.

        $characters = $selectedPlayerId !== '' ? inv_characters_for_player($db, $selectedPlayerId) : [];
        $inventory = $selectedCharacter ? inv_inventory_payload($db, $user, $selectedCharacter) : null;

        inv_json([
            'ok' => true,
            'data' => [
                'needLogin' => false,
                'players' => $players,
                'selectedPlayerId' => $selectedPlayerId,
                'ownPlayerId' => (string)($user['playerId'] ?? ''),
                'characters' => $characters,
                'inventory' => $inventory,
            ],
        ]);
    }

    if ($method === 'GET' && !$user && $action !== 'bootstrap') {
        inv_fail('Inicia sesión para ver los inventarios.', 401);
    }

    /* ---------------- Solicitudes para ver inventarios ajenos ---------------- */
    if ($method === 'GET' && $action === 'access_inbox') {
        inv_json(['ok' => true, 'data' => favor_acceso_bandeja($db, $user)]);
    }
    if ($method === 'POST' && in_array($action, ['access_request', 'access_cancel'], true)) {
        $characterId = favor_personaje_resolver($db, (string)($_POST['characterId'] ?? ''));
        $character = $characterId !== '' ? inv_character_row($db, $characterId) : null;
        if (!$character) {
            inv_fail('El personaje no existe.', 404);
        }
        try {
            if ($action === 'access_request') {
                $state = favor_acceso_pedir($db, $user, $character, (string)($_POST['message'] ?? ''));
                inv_json(['ok' => true, 'message' => $state === 'pendiente' ? 'Solicitud enviada. Verás el inventario cuando el dueño la acepte.' : 'Ya puedes ver este inventario.', 'data' => ['access' => $state]]);
            }
            favor_acceso_retirar($db, $user, $characterId);
            inv_json(['ok' => true, 'message' => 'Solicitud retirada.', 'data' => ['access' => favor_acceso_estado($db, $user, $character)]]);
        } catch (DomainException $e) {
            inv_fail($e->getMessage(), 422);
        }
    }
    if ($method === 'POST' && $action === 'access_respond') {
        try {
            favor_acceso_responder($db, $user, max(0, (int)($_POST['id'] ?? 0)), (string)($_POST['decision'] ?? ''));
        } catch (InvalidArgumentException | DomainException $e) {
            inv_fail($e->getMessage(), 422);
        }
        $labels = ['aceptar' => 'Acceso concedido.', 'rechazar' => 'Solicitud rechazada.', 'quitar' => 'Acceso retirado.'];
        inv_json(['ok' => true, 'message' => $labels[(string)($_POST['decision'] ?? '')] ?? 'Listo.', 'data' => favor_acceso_bandeja($db, $user)]);
    }

    if ($method === 'GET' && $action === 'characters') {
        $playerId = trim((string)($_GET['playerId'] ?? ''));
        if ($playerId === '') {
            inv_fail('Falta el jugador.', 422);
        }
        inv_json(['ok' => true, 'data' => ['characters' => inv_characters_for_player($db, $playerId)]]);
    }

    if ($method === 'GET' && $action === 'context') {
        $characterId = favor_personaje_resolver($db, (string)($_GET['characterId'] ?? ''));
        if ($characterId === '') {
            inv_fail('Falta el personaje.', 422);
        }
        $character = inv_character_row($db, $characterId);
        if (!$character) {
            inv_fail('El personaje no existe.', 404);
        }
        inv_json(['ok' => true, 'data' => ['character' => inv_character_payload($character)]]);
    }

    if ($method === 'GET' && $action === 'inventory') {
        $characterId = favor_personaje_resolver($db, (string)($_GET['characterId'] ?? ''));
        if ($characterId === '') {
            inv_fail('Falta el personaje.', 422);
        }
        $character = inv_character_row($db, $characterId);
        if (!$character) {
            inv_fail('El personaje no existe.', 404);
        }
        inv_json(['ok' => true, 'data' => inv_inventory_payload($db, $user, $character)]);
    }

    if ($method === 'POST' && $action === 'save') {
        $characterId = favor_personaje_resolver($db, (string)($_POST['characterId'] ?? ''));
        if ($characterId === '') {
            inv_fail('Falta el personaje.', 422);
        }
        $character = inv_character_row($db, $characterId);
        if (!$character) {
            inv_fail('El personaje no existe.', 404);
        }
        if (!inv_can_edit($user, $character)) {
            inv_fail('No tienes permiso para modificar este inventario.', 403);
        }

        $id = max(0, (int)($_POST['id'] ?? 0));
        $name = mb_substr(trim((string)($_POST['name'] ?? '')), 0, 160, 'UTF-8');
        if ($name === '') {
            inv_fail('El objeto necesita un nombre.', 422);
        }
        $category = mb_substr(trim((string)($_POST['category'] ?? 'Utilidad')), 0, 80, 'UTF-8');
        if ($category === '') {
            $category = 'Utilidad';
        }
        $quantity = max(1, min(9999, (int)($_POST['quantity'] ?? 1)));
        $equipped = !empty($_POST['equipped']) ? 1 : 0;
        $description = mb_substr(trim((string)($_POST['description'] ?? '')), 0, 10000, 'UTF-8');
        $notes = mb_substr(trim((string)($_POST['notes'] ?? '')), 0, 10000, 'UTF-8');
        $rawImage = trim((string)($_POST['imageUrl'] ?? ''));
        $image = favor_safe_asset_input($rawImage);
        if ($rawImage !== '' && $image === '') {
            inv_fail('La URL de imagen no es válida.', 422);
        }

        if ($id > 0) {
            $check = $db->prepare('SELECT ID FROM InventarioItem WHERE ID=? AND PersonajeID=? LIMIT 1');
            $check->bind_param('is', $id, $characterId);
            $check->execute();
            $exists = $check->get_result()->fetch_assoc();
            $check->close();
            if (!$exists) {
                inv_fail('Ese objeto ya no existe.', 404);
            }

            $st = $db->prepare('UPDATE InventarioItem SET Nombre=?,Categoria=?,Cantidad=?,Equipado=?,Descripcion=?,Notas=?,ImageUrl=? WHERE ID=? AND PersonajeID=?');
            $st->bind_param('ssiisssis', $name, $category, $quantity, $equipped, $description, $notes, $image, $id, $characterId);
            $st->execute();
            $st->close();
            $message = 'Objeto actualizado.';
        } else {
            $author = (string)($user['username'] ?? '');
            $st = $db->prepare('INSERT INTO InventarioItem (PersonajeID,Nombre,Categoria,Cantidad,Equipado,Descripcion,Notas,ImageUrl,CreadoPor) VALUES (?,?,?,?,?,?,?,?,?)');
            $st->bind_param('sssiissss', $characterId, $name, $category, $quantity, $equipped, $description, $notes, $image, $author);
            $st->execute();
            $id = (int)$db->insert_id;
            $st->close();
            $message = 'Objeto añadido al inventario.';
        }

        $st = $db->prepare('SELECT ID,Nombre,Categoria,Cantidad,Equipado,Descripcion,Notas,ImageUrl,Creado,Actualizado FROM InventarioItem WHERE ID=? AND PersonajeID=? LIMIT 1');
        $st->bind_param('is', $id, $characterId);
        $st->execute();
        $saved = $st->get_result()->fetch_assoc();
        $st->close();
        if (!$saved) {
            inv_fail('El objeto se guardó, pero no pudo recargarse.', 500);
        }

        inv_json(['ok' => true, 'message' => $message, 'data' => ['item' => inv_item_payload($saved, true)]]);
    }


    if ($method === 'POST' && $action === 'equip') {
        $characterId = favor_personaje_resolver($db, (string)($_POST['characterId'] ?? ''));
        $id = max(0, (int)($_POST['id'] ?? 0));
        $equipped = ((string)($_POST['equipped'] ?? '0')) === '1' ? 1 : 0;
        if ($characterId === '' || $id < 1) {
            inv_fail('Datos de equipamiento incompletos.', 422);
        }
        $character = inv_character_row($db, $characterId);
        if (!$character) {
            inv_fail('El personaje no existe.', 404);
        }
        if (!inv_can_edit($user, $character)) {
            inv_fail('No tienes permiso para modificar este inventario.', 403);
        }

        $st = $db->prepare('UPDATE InventarioItem SET Equipado=? WHERE ID=? AND PersonajeID=?');
        $st->bind_param('iis', $equipped, $id, $characterId);
        $st->execute();
        $affected = $st->affected_rows;
        $st->close();

        $st = $db->prepare('SELECT ID,Nombre,Categoria,Cantidad,Equipado,Descripcion,Notas,ImageUrl,Creado,Actualizado FROM InventarioItem WHERE ID=? AND PersonajeID=? LIMIT 1');
        $st->bind_param('is', $id, $characterId);
        $st->execute();
        $saved = $st->get_result()->fetch_assoc();
        $st->close();
        if (!$saved) {
            inv_fail('Ese objeto ya no existe.', 404);
        }

        inv_json([
            'ok' => true,
            'message' => $equipped ? 'Objeto equipado.' : 'Objeto guardado en el inventario.',
            'data' => ['item' => inv_item_payload($saved, true)],
        ]);
    }

    if ($method === 'POST' && $action === 'delete') {
        $characterId = favor_personaje_resolver($db, (string)($_POST['characterId'] ?? ''));
        $id = max(0, (int)($_POST['id'] ?? 0));
        if ($characterId === '' || $id < 1) {
            inv_fail('Datos de eliminación incompletos.', 422);
        }
        $character = inv_character_row($db, $characterId);
        if (!$character) {
            inv_fail('El personaje no existe.', 404);
        }
        if (!inv_can_edit($user, $character)) {
            inv_fail('No tienes permiso para modificar este inventario.', 403);
        }

        $st = $db->prepare('DELETE FROM InventarioItem WHERE ID=? AND PersonajeID=?');
        $st->bind_param('is', $id, $characterId);
        $st->execute();
        $affected = $st->affected_rows;
        $st->close();
        if ($affected < 1) {
            inv_fail('Ese objeto ya no existe.', 404);
        }
        inv_json(['ok' => true, 'message' => 'Objeto eliminado.', 'data' => ['id' => $id]]);
    }

    /* ---------------- Diarios del personaje ---------------- */
    $diaryActions = ['diaries', 'diary', 'diary_save', 'diary_delete', 'entry_save', 'entry_delete', 'entry_order', 'diary_image'];
    if (in_array($action, $diaryActions, true)) {
        $src = $method === 'POST' ? $_POST : $_GET;
        $characterId = favor_personaje_resolver($db, (string)($src['characterId'] ?? ''));
        if ($characterId === '') {
            inv_fail('Falta el personaje.', 422);
        }
        $character = inv_character_row($db, $characterId);
        if (!$character) {
            inv_fail('El personaje no existe.', 404);
        }
        if (!favor_diarios_listos($db)) {
            inv_json(['ok' => true, 'data' => ['ready' => false, 'canEdit' => false, 'diaries' => []]]);
        }
        $canEdit = inv_can_edit($user, $character);
        if ($method === 'GET' && !favor_acceso_puede_ver($db, $user, $character)) {
            inv_json(['ok' => true, 'data' => ['ready' => true, 'locked' => true, 'canEdit' => false, 'diaries' => []]]);
        }
        if ($method === 'POST' && !$canEdit) {
            inv_fail('Solo el dueño del personaje o el DM pueden escribir en sus diarios.', 403);
        }
        $author = (string)($user['username'] ?? '');
        $diaryId = max(0, (int)($src['diaryId'] ?? 0));

        try {
            if ($method === 'GET' && $action === 'diaries') {
                inv_json(['ok' => true, 'data' => ['ready' => true, 'canEdit' => $canEdit, 'diaries' => favor_diarios_lista($db, $characterId, $canEdit)]]);
            }
            if ($method === 'GET' && $action === 'diary') {
                $row = favor_diario_fila($db, $characterId, $diaryId, $canEdit);
                if (!$row) {
                    inv_fail('Ese diario no existe o es privado.', 404);
                }
                $entries = favor_diario_entradas($db, $diaryId);
                inv_json(['ok' => true, 'data' => ['canEdit' => $canEdit, 'diary' => favor_diario_payload($row, count($entries)), 'entries' => $entries]]);
            }
            if ($method === 'POST' && $action === 'diary_save') {
                $id = favor_diario_guardar($db, $characterId, $diaryId, [
                    'title' => (string)($_POST['title'] ?? ''),
                    'color' => (string)($_POST['color'] ?? ''),
                    'visibility' => (string)($_POST['visibility'] ?? ''),
                ], $author);
                inv_json(['ok' => true, 'message' => $diaryId ? 'Diario actualizado.' : 'Diario creado.', 'data' => ['id' => $id, 'diaries' => favor_diarios_lista($db, $characterId, true)]]);
            }
            if ($method === 'POST' && $action === 'diary_delete') {
                favor_diario_borrar($db, $characterId, $diaryId);
                inv_json(['ok' => true, 'message' => 'Diario retirado de la estantería.', 'data' => ['diaries' => favor_diarios_lista($db, $characterId, true)]]);
            }
            if ($method === 'POST' && $action === 'diary_image') {
                $rel = favor_diario_guardar_imagen($characterId, $_FILES['image'] ?? []);
                inv_json(['ok' => true, 'data' => ['url' => favor_url($rel)]]);
            }
            // Acciones sobre páginas: el diario debe ser de este personaje.
            if (!favor_diario_fila($db, $characterId, $diaryId, true)) {
                inv_fail('Ese diario ya no existe.', 404);
            }
            if ($method === 'POST' && $action === 'entry_save') {
                $entry = favor_diario_entrada_guardar($db, $diaryId, max(0, (int)($_POST['entryId'] ?? 0)), [
                    'title' => (string)($_POST['title'] ?? ''),
                    'date' => (string)($_POST['date'] ?? ''),
                    'html' => (string)($_POST['html'] ?? ''),
                ], $author);
                inv_json(['ok' => true, 'message' => 'Página guardada.', 'data' => ['entry' => $entry]]);
            }
            if ($method === 'POST' && $action === 'entry_delete') {
                favor_diario_entrada_borrar($db, $diaryId, max(0, (int)($_POST['entryId'] ?? 0)));
                inv_json(['ok' => true, 'message' => 'Página arrancada del diario.', 'data' => ['entries' => favor_diario_entradas($db, $diaryId)]]);
            }
            if ($method === 'POST' && $action === 'entry_order') {
                $ids = array_map('intval', explode(',', (string)($_POST['order'] ?? '')));
                favor_diario_entradas_ordenar($db, $diaryId, $ids);
                inv_json(['ok' => true, 'message' => 'Orden guardado.', 'data' => ['entries' => favor_diario_entradas($db, $diaryId)]]);
            }
        } catch (InvalidArgumentException | DomainException $e) {
            inv_fail($e->getMessage(), 422);
        }
    }

    inv_fail('Acción no válida.', 404);
} catch (Throwable $e) {
    error_log('[Favor de Jack · Inventario] ' . $e->getMessage());
    inv_fail('No fue posible completar la operación del inventario.', 500);
} finally {
    if ($db instanceof mysqli) {
        $db->close();
    }
}
