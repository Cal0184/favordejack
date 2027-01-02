<?php
declare(strict_types=1);

/**
 * Importación de fichas PDF: compara la ficha con lo que hay en la web
 * y aplica los cambios elegidos en Archivo e Inventario.
 * El dinero de la ficha no se toca: cada jugador lo lleva en la Banca Digital.
 */

require_once __DIR__ . '/ficha-pdf.php';
require_once __DIR__ . '/ficha-revision.php';
require_once __DIR__ . '/personaje.php';
require_once __DIR__ . '/estado.php';
require_once __DIR__ . '/versiones.php';

const FICHA_MAX_BYTES = 15 * 1024 * 1024;

function ficha_ensure_schema(mysqli $db): void
{
    // Fase 1: la estructura la crea instalar/migraciones/001-esquema-inicial.php
    // (Panel del DM → Migraciones). Las visitas ya no crean ni alteran tablas.
}

/** Carpeta privada donde se guardan los PDF (el .htaccess impide abrirlos desde el navegador). */
function ficha_storage_dir(): string
{
    $dir = dirname(__DIR__) . '/archivosdelgremio/fichas';
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) {
        throw new RuntimeException('El servidor no pudo crear la carpeta archivosdelgremio/fichas/.');
    }
    if (!is_file($dir . '/.htaccess')) {
        @file_put_contents($dir . '/.htaccess', "Require all denied\n");
    }
    if (!is_writable($dir)) {
        throw new RuntimeException('La carpeta archivosdelgremio/fichas/ no tiene permiso de escritura para PHP.');
    }
    return $dir;
}

/*
 * Cada PDF se guarda como <ID>-<clave al azar>.pdf. En Hestia, Nginx entrega
 * los .pdf directamente sin pasar por Apache, así que el .htaccess de fichas/
 * podría no aplicarse: con la clave nadie adivina la dirección (antes era
 * fichas/<ID>.pdf). La web los entrega solo desde hoja.php, con permiso.
 */
function ficha_pdf_safe_id(string $characterId): string
{
    return (string)preg_replace('~[^A-Za-z0-9_-]~', '_', $characterId);
}

/** PDF guardado de un personaje, o null si no tiene. */
function ficha_pdf_find(string $characterId): ?string
{
    $dir = ficha_storage_dir();
    $safe = ficha_pdf_safe_id($characterId);
    foreach (glob($dir . '/' . $safe . '-*.pdf') ?: [] as $file) {
        if (preg_match('~^' . preg_quote($safe, '~') . '-[a-f0-9]{24}\.pdf$~', basename($file))) return $file;
    }
    $legacy = $dir . '/' . $safe . '.pdf';
    if (!is_file($legacy)) return null;
    $secret = ficha_pdf_new_path($characterId);
    return @rename($legacy, $secret) ? $secret : $legacy;
}

/** Dirección nueva (con clave) para guardar el PDF de un personaje. */
function ficha_pdf_new_path(string $characterId): string
{
    return ficha_storage_dir() . '/' . ficha_pdf_safe_id($characterId) . '-' . bin2hex(random_bytes(12)) . '.pdf';
}

/** Pone clave a los PDF con el nombre antiguo (<ID>.pdf), p. ej. tras restaurar un respaldo viejo. */
function ficha_pdf_secure_all(): int
{
    $renamed = 0;
    foreach (glob(ficha_storage_dir() . '/*.pdf') ?: [] as $file) {
        $name = basename($file, '.pdf');
        if (str_starts_with($name, 'tmp-') || preg_match('~-[a-f0-9]{24}$~', $name)) continue;
        if (@rename($file, ficha_pdf_new_path($name))) $renamed++;
    }
    return $renamed;
}

/** Borra las subidas pendientes que nadie confirmó en 24 h. */
function ficha_cleanup_pending(): void
{
    ficha_pdf_secure_all();
    foreach (glob(ficha_storage_dir() . '/tmp-*.pdf') ?: [] as $file) {
        if (@filemtime($file) < time() - 86400) @unlink($file);
    }
}

/** Fase 3: una sola regla de permiso para todos los módulos (includes/personaje.php). */
function ficha_can_edit(array $user, array $character): bool
{
    return favor_personaje_puede_editar($user, $character);
}

function ficha_q(mysqli $db, string $sql, array $params = []): mysqli_stmt
{
    $stmt = $db->prepare($sql);
    if ($params) {
        $types = '';
        foreach ($params as $p) $types .= is_int($p) ? 'i' : 's';
        $stmt->bind_param($types, ...$params);
    }
    $stmt->execute();
    return $stmt;
}

/** Personajes que este usuario puede actualizar con una ficha. */
function ficha_editable_characters(mysqli $db, array $user): array
{
    // «Muertos», «Personajes Fuera» y «NPC» son filas de Jugador que hacen de grupos:
    // el dueño real está en JugadorOriginal (OriginalNombre) y la lista lo muestra.
    $sql = 'SELECT p.ID,p.Jugador,p.Nombre,p.Activo,j.Nombre AS JugadorNombre,jo.Nombre AS OriginalNombre,pp.NombreCompleto '
        . 'FROM Personaje p LEFT JOIN Jugador j ON j.ID=p.Jugador LEFT JOIN Jugador jo ON jo.ID=p.JugadorOriginal LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID '
        . 'WHERE ' . favor_personaje_sql_vigente($db, 'p') . ' ';
    $params = [];
    if (($user['role'] ?? '') !== 'admin') {
        $sql .= 'AND p.Jugador=? ';
        $params[] = (string)$user['playerId'];
    }
    $sql .= 'ORDER BY COALESCE(jo.Orden,j.Orden,9999), COALESCE(jo.Nombre,j.Nombre), p.Nombre';
    $stmt = ficha_q($db, $sql, $params);
    $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
    $stmt->close();
    return $rows;
}

/** Texto de la lista «Actualizar un personaje»: «Hernan · Lordo (Muertos)». */
function ficha_character_label(array $c): string
{
    $grupo = trim((string)($c['JugadorNombre'] ?? '')) ?: (string)($c['Jugador'] ?? '');
    $dueno = trim((string)($c['OriginalNombre'] ?? ''));
    $label = ($dueno !== '' ? $dueno : $grupo) . ' · ' . (string)$c['Nombre'];
    if ($dueno !== '' && $dueno !== $grupo) $label .= ' (' . $grupo . ')';
    elseif ((int)($c['Activo'] ?? 1) !== 1) $label .= ' (inactivo)';
    return $label;
}

/**
 * Correcciones de lectura por contexto que se guardaron con la última ficha del personaje
 * («en esta casilla, este trozo era…»). Se aplican solas en la siguiente importación.
 */
function ficha_ctx_reglas_previas(mysqli $db, ?string $characterId): array
{
    if ($characterId === null || $characterId === '') return [];
    $characterId = favor_personaje_resolver($db, $characterId);
    $stmt = ficha_q($db, 'SELECT Datos FROM PersonajeFicha WHERE PersonajeID=?', [$characterId]);
    $row = $stmt->get_result()->fetch_row();
    $stmt->close();
    $data = $row ? json_decode((string)$row[0], true) : null;
    $rules = is_array($data['hoja']['lecturaReglas'] ?? null) ? $data['hoja']['lecturaReglas'] : [];
    $tipos = ficha_ctx_tipos();
    return array_filter($rules, static fn($v, $k) => is_string($k) && is_string($v) && isset($tipos[$v]), ARRAY_FILTER_USE_BOTH);
}

/** Tipos elegidos a mano en la vista previa: lectura[<id>] = tipo. */
function ficha_ctx_forzar_post(mixed $raw): array
{
    $out = [];
    $tipos = ficha_ctx_tipos();
    foreach (is_array($raw) ? $raw : [] as $id => $tipo) {
        if (is_string($id) && preg_match('~^[a-f0-9]{6}-\d{1,4}$~', $id) && is_string($tipo) && isset($tipos[$tipo])) $out[$id] = $tipo;
        if (count($out) >= 600) break;
    }
    return $out;
}

function ficha_players(mysqli $db, array $user): array
{
    if (($user['role'] ?? '') === 'admin') {
        $res = $db->query('SELECT ID,Nombre,Activo FROM Jugador ORDER BY Activo DESC, COALESCE(Orden,9999), Nombre');
    } else {
        $res = ficha_q($db, 'SELECT ID,Nombre,Activo FROM Jugador WHERE ID=?', [(string)$user['playerId']])->get_result();
    }
    return $res->fetch_all(MYSQLI_ASSOC);
}

/** El personaje que mejor coincide con el nombre de la ficha (o null). */
function ficha_guess_character(array $characters, string $name): ?string
{
    $target = ficha_fold($name);
    if ($target === '') return null;
    foreach ($characters as $c) {
        if (ficha_fold((string)$c['Nombre']) === $target || ficha_fold((string)($c['NombreCompleto'] ?? '')) === $target) return (string)$c['ID'];
    }
    foreach ($characters as $c) {
        $short = ficha_fold((string)$c['Nombre']);
        if ($short !== '' && (str_starts_with($target, $short . ' ') || str_starts_with($short, $target . ' '))) return (string)$c['ID'];
    }
    return null;
}

function ficha_profile_labels(): array
{
    return [
        'NombreCompleto' => 'Nombre completo', 'Raza' => 'Raza', 'Clase' => 'Clase', 'Nivel' => 'Nivel',
        'Edad' => 'Edad', 'Altura' => 'Altura (m)',
        'Fuerza' => 'Fuerza', 'Destreza' => 'Destreza', 'Constitucion' => 'Constitución',
        'Inteligencia' => 'Inteligencia', 'Sabiduria' => 'Sabiduría', 'Carisma' => 'Carisma',
        'Biografia' => 'Historia / biografía',
    ];
}

/**
 * Calcula qué cambiaría al aplicar la ficha a un personaje (o a uno nuevo si $characterId es null).
 */
function ficha_plan(mysqli $db, array $parsed, ?string $characterId): array
{
    $current = null;
    $profile = null;
    $existingItems = [];
    if ($characterId !== null) {
        $characterId = favor_personaje_resolver($db, $characterId); // fase 3: alias → ID que vale
        $stmt = ficha_q($db, 'SELECT p.*, j.Nombre AS JugadorNombre FROM Personaje p LEFT JOIN Jugador j ON j.ID=p.Jugador WHERE p.ID=?', [$characterId]);
        $current = $stmt->get_result()->fetch_assoc();
        $stmt->close();
        if (!$current) throw new RuntimeException('Ese personaje ya no existe.');
        $stmt = ficha_q($db, 'SELECT * FROM PersonajePerfil WHERE ID=?', [$characterId]);
        $profile = $stmt->get_result()->fetch_assoc() ?: null;
        $stmt->close();
        $existingItems = ficha_existing_items($db, $characterId);
    }

    $fields = [];
    foreach (ficha_profile_labels() as $col => $label) {
        $new = $parsed['profile'][$col] ?? null;
        if ($new === null || $new === '') continue;
        $old = $profile[$col] ?? null;
        $oldText = $old === null ? '' : (string)$old;
        $newText = (string)$new;
        if ($col === 'Altura' && $old !== null) $oldText = rtrim(rtrim(number_format((float)$old, 2, '.', ''), '0'), '.');
        if ($col === 'Altura') $newText = rtrim(rtrim(number_format((float)$new, 2, '.', ''), '0'), '.');
        if ($oldText === $newText) continue;
        $fields[] = [
            'col' => $col, 'label' => $label, 'old' => $oldText, 'new' => $newText,
            'isNew' => trim($oldText) === '',
            // Por defecto se queda lo que ya está escrito cuando es más completo:
            // una biografía existente, o un nombre como "Agni Vaelthorne" frente a "Agni".
            'useSheet' => ficha_default_use_sheet($col, $oldText, $newText),
        ];
    }

    $items = [];
    foreach ($parsed['items'] as $i => $item) {
        $existing = $existingItems[ficha_fold($item['name'])] ?? null;
        $diffs = $existing ? ficha_item_diffs($existing, $item) : [];
        $kind = $item['kind'] ?? 'item';
        $items[] = $item + [
            'index' => $i,
            // nuevo = se añade; igual = ya está tal cual; distinto = ya existe con diferencias (se pregunta);
            // conjuro / dinero = no es un objeto: no se propone salvo que se marque a mano.
            'status' => $existing !== null ? ($diffs ? 'distinto' : 'igual') : ($kind === 'spell' ? 'conjuro' : ($kind === 'money' ? 'dinero' : 'nuevo')),
            'diffs' => $diffs,
        ];
    }

    return [
        'character' => $current,
        'hasProfile' => $profile !== null,
        'fields' => $fields,
        'items' => $items,
    ];
}

function ficha_default_use_sheet(string $col, string $old, string $new): bool
{
    $old = trim($old);
    if ($old === '') return true;
    if ($col === 'Biografia') return false;
    if ($col === 'NombreCompleto' && mb_strlen($old) > mb_strlen($new) && str_starts_with(ficha_fold($old), ficha_fold($new))) return false;
    return true;
}

/** Objetos actuales del personaje, por nombre normalizado. */
function ficha_existing_items(mysqli $db, string $characterId): array
{
    $stmt = ficha_q($db, 'SELECT ID,Nombre,Categoria,Cantidad,Equipado,Descripcion FROM InventarioItem WHERE PersonajeID=? ORDER BY ID', [$characterId]);
    $out = [];
    foreach ($stmt->get_result()->fetch_all(MYSQLI_ASSOC) as $row) {
        $key = ficha_fold((string)$row['Nombre']);
        if (!isset($out[$key])) $out[$key] = $row;
    }
    $stmt->close();
    return $out;
}

/** Diferencias importantes entre un objeto del inventario y el de la ficha. */
function ficha_item_diffs(array $existing, array $item): array
{
    $diffs = [];
    if ((int)$existing['Cantidad'] !== (int)$item['quantity']) {
        $diffs['quantity'] = ['label' => 'Cantidad', 'old' => (string)$existing['Cantidad'], 'new' => (string)$item['quantity']];
    }
    if ((bool)$existing['Equipado'] !== (bool)$item['equipped'] && $item['equipped']) {
        $diffs['equipped'] = ['label' => 'Equipado', 'old' => 'no', 'new' => 'sí'];
    }
    $desc = trim((string)$item['description']);
    if ($desc !== '' && trim((string)$existing['Descripcion']) !== $desc) {
        $diffs['description'] = ['label' => 'Descripción', 'old' => trim((string)$existing['Descripcion']), 'new' => $desc];
    }
    return $diffs;
}

/**
 * Aplica la ficha. $choice: target ('existing'|'new'), characterId, playerId,
 * fields (lista de columnas), items (índices nuevos a añadir),
 * itemActions (índice => keep|update|add para objetos que ya existen).
 * Devuelve el ID del personaje y un resumen.
 */
function ficha_apply(mysqli $db, array $user, array $parsed, array $choice, string $pdfTmpPath): array
{
    $isAdmin = ($user['role'] ?? '') === 'admin';
    $author = mb_substr((string)($user['displayName'] ?? $user['username'] ?? ''), 0, 100, 'UTF-8');
    $summary = [];
    $previous = null;
    $target = null;

    $db->begin_transaction();
    try {
        if ($choice['target'] === 'new') {
            $playerId = (string)$choice['playerId'];
            if (!$isAdmin && $playerId !== (string)$user['playerId']) throw new RuntimeException('Solo puedes crear personajes para tu propio jugador.');
            $stmt = ficha_q($db, 'SELECT ID FROM Jugador WHERE ID=?', [$playerId]);
            $player = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$player) throw new RuntimeException('Selecciona el jugador del personaje.');
            // Fase 3, paso 4: la misma regla que la Banca. Un jugador no pasa de 5
            // personajes activos (los NPC no cuentan); el admin sí puede.
            if (!$isAdmin && favor_personaje_activos($db, $playerId) >= FAVOR_PERSONAJE_MAX_ACTIVOS) {
                throw new RuntimeException('Ya tienes el máximo de ' . FAVOR_PERSONAJE_MAX_ACTIVOS . ' personajes activos. Para un personaje nuevo, pide al DM que archive uno; o elige «Actualizar un personaje existente».');
            }

            $shortName = mb_substr(trim((string)$parsed['name']), 0, 100, 'UTF-8');
            if ($shortName === '') throw new RuntimeException('La ficha no tiene nombre de personaje.');
            $stmt = ficha_q($db, 'SELECT ID FROM Personaje WHERE Jugador=? AND LOWER(TRIM(Nombre))=LOWER(TRIM(?)) AND ' . favor_personaje_sql_vigente($db) . ' LIMIT 1', [$playerId, $shortName]);
            $dup = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if ($dup) throw new RuntimeException('Ese jugador ya tiene un personaje llamado "' . $shortName . '". Elige "Actualizar un personaje existente".');

            do {
                $characterId = favor_personaje_nuevo_id('arch', 14); // fase 3: desde el servicio
                $stmt = ficha_q($db, 'SELECT ID FROM Personaje WHERE ID=?', [$characterId]);
                $taken = (bool)$stmt->get_result()->fetch_assoc();
                $stmt->close();
            } while ($taken);

            $stmt = ficha_q($db, 'SELECT COALESCE(MAX(Orden),-1)+1 AS n FROM Personaje WHERE Jugador=?', [$playerId]);
            $order = (int)$stmt->get_result()->fetch_assoc()['n'];
            $stmt->close();
            ficha_q($db, 'INSERT INTO Personaje (ID,Jugador,Nombre,Platino,Oro,Plata,Cobre,Descripcion,Notas,Orden,Activo) VALUES (?,?,?,0,0,0,0,\'\',\'\',?,1)',
                [$characterId, $playerId, $shortName, $order])->close();
            $summary[] = 'Personaje creado en la Banca.';
            $choice['fields'] = array_keys(ficha_profile_labels());
        } else {
            $characterId = favor_personaje_resolver($db, (string)$choice['characterId']); // fase 3
            $stmt = ficha_q($db, 'SELECT * FROM Personaje WHERE ID=? FOR UPDATE', [$characterId]);
            $character = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$character) throw new RuntimeException('Ese personaje ya no existe.');
            if (!ficha_can_edit($user, $character)) throw new RuntimeException('No puedes modificar ese personaje.');
            favor_version_preparar($db, $characterId, $author);
        }

        // Archivo (PersonajePerfil)
        $stmt = ficha_q($db, 'SELECT ID FROM PersonajePerfil WHERE ID=?', [$characterId]);
        $hasProfile = (bool)$stmt->get_result()->fetch_assoc();
        $stmt->close();
        $propose = !$isAdmin && $choice['target'] !== 'new';
        if ($propose && ($character['DuenoReal']??null)!==$user['playerId']) throw new RuntimeException('Solo el dueño puede importar la ficha.');
        if (!$hasProfile && !$propose) {
            $estadoPerfil = 'Activo'; $categoriaPerfil = 'Personaje';
            if (favor_estado_v5($db)) {
                favor_estado_refrescar_identidad($db, $characterId);
                $ident = favor_estado_fila_v5($db, $characterId);
                $estadoPerfil = (string)$ident['Estado'];
                $categoriaPerfil = $ident['Tipo'] === 'NPC' ? 'NPC' : 'Personaje';
            }
            ficha_q($db, 'INSERT INTO PersonajePerfil (ID,NombreCompleto,Estado,Categoria) VALUES (?,?,?,?)',
                [$characterId, mb_substr((string)$parsed['name'], 0, 150, 'UTF-8'), $estadoPerfil, $categoriaPerfil])->close();
            $summary[] = 'Expediente creado en el Archivo.';
        }
        $allowed = ficha_profile_labels();
        $sets = [];
        $params = [];
        foreach (array_unique($choice['fields']) as $col) {
            if (!isset($allowed[$col])) continue;
            $value = $parsed['profile'][$col] ?? null;
            if ($value === null || $value === '') continue;
            $sets[] = "`$col`=?";
            $params[] = is_float($value) ? number_format($value, 2, '.', '') : (string)$value;
        }
        if ($sets && $propose) {
            if (ficha_propose($db,$user,$characterId,$parsed['profile'],$choice['fields'])) $summary[]='Propuesta enviada al DM. El expediente se conserva hasta su aprobación.';
        } elseif ($sets) {
            $params[] = $characterId;
            ficha_q($db, 'UPDATE PersonajePerfil SET ' . implode(',', $sets) . ' WHERE ID=?', $params)->close();
            $summary[] = count($sets) . ' dato(s) del Archivo actualizados.';
        }

        // Inventario: añade lo nuevo; con los que ya existen hace lo que se eligió en la vista previa.
        $existing = ficha_existing_items($db, $characterId);
        $added = 0;
        $updated = 0;
        $selected = array_flip(array_map('intval', $choice['items']));
        foreach ($parsed['items'] as $i => $item) {
            $key = ficha_fold($item['name']);
            $current = $existing[$key] ?? null;
            $mode = $current === null ? (isset($selected[$i]) ? 'add' : 'skip') : (string)($choice['itemActions'][$i] ?? 'keep');
            if ($mode === 'update' && $current !== null) {
                $diffs = ficha_item_diffs($current, $item);
                if (!$diffs) continue;
                ficha_q($db, 'UPDATE InventarioItem SET Cantidad=?,Equipado=?,Descripcion=? WHERE ID=? AND PersonajeID=?', [
                    isset($diffs['quantity']) ? (int)$item['quantity'] : (int)$current['Cantidad'],
                    isset($diffs['equipped']) ? 1 : (int)$current['Equipado'],
                    isset($diffs['description']) ? mb_substr((string)$item['description'], 0, 10000, 'UTF-8') : (string)$current['Descripcion'],
                    (int)$current['ID'], $characterId,
                ])->close();
                $updated++;
                continue;
            }
            if ($mode !== 'add') continue;
            ficha_q($db, 'INSERT INTO InventarioItem (PersonajeID,Nombre,Categoria,Cantidad,Equipado,Descripcion,Notas,ImageUrl,CreadoPor) VALUES (?,?,?,?,?,?,\'\',\'\',?)', [
                $characterId, $item['name'], $item['category'], (int)$item['quantity'], $item['equipped'] ? 1 : 0,
                mb_substr((string)$item['description'], 0, 10000, 'UTF-8'), mb_substr((string)($user['username'] ?? ''), 0, 50, 'UTF-8'),
            ])->close();
            if ($current === null) $existing[$key] = ['ID' => 0, 'Cantidad' => $item['quantity'], 'Equipado' => $item['equipped'], 'Descripcion' => $item['description']];
            $added++;
        }
        if ($added) $summary[] = $added . ' objeto(s) añadidos al Inventario.';
        if ($updated) $summary[] = $updated . ' objeto(s) del Inventario actualizados.';

        // Hoja completa + copia del PDF
        $data = json_encode([
            'nombre' => $parsed['name'],
            'perfil' => $parsed['profile'],
            'hoja' => $parsed['sheet'],
            'objetos' => $parsed['items'],
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        // El histórico guarda una copia independiente; para eliminar el anterior, usar el PDF actual inequívoco.
        $oldFile = favor_version_fila($db, 'SELECT Archivo FROM PersonajeFicha WHERE PersonajeID=?', [$characterId]);
        $previous = favor_version_pdf_actual($characterId, $oldFile['Archivo'] ?? null);
        $target = ficha_pdf_new_path($characterId);
        ficha_q($db, 'INSERT INTO PersonajeFicha (PersonajeID,Datos,Archivo,ImportadoPor,Importado) VALUES (?,?,?,?,UTC_TIMESTAMP()) '
            . 'ON DUPLICATE KEY UPDATE Datos=VALUES(Datos),Archivo=VALUES(Archivo),ImportadoPor=VALUES(ImportadoPor),Importado=VALUES(Importado)',
            [$characterId, $data, basename($target), $author])->close();
        if (!@copy($pdfTmpPath, $target)) throw new RuntimeException('No se pudo guardar la copia del PDF.');
        $summary[] = 'Hoja completa guardada en el Archivo.';
        $vid = favor_version_registrar($db, $characterId, 'ficha_pdf', $author, 'Ficha importada', $choice['target'] !== 'new');
        if ($vid !== null) $summary[] = 'Versión histórica guardada.';

        $db->commit();
    } catch (Throwable $e) {
        $db->rollback();
        if ($target !== null && is_file($target)) @unlink($target);
        throw $e;
    }
    if ($previous !== null && $previous !== $target) @unlink($previous);
    @unlink($pdfTmpPath);
    return ['id' => $characterId, 'summary' => $summary];
}
