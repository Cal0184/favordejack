<?php
declare(strict_types=1);

require_once __DIR__ . '/esquema.php';

/*
 * Servicio único de personaje (fase 3 del plan).
 *
 * Un solo camino para lo que todos los módulos necesitan de un personaje:
 *   - favor_personaje_resolver(): el ID canónico. Sigue PersonajeAlias (IDs
 *     antiguos que, tras una fusión de la fase 4, apuntan al que se conservó).
 *     Hoy la tabla está vacía: devuelve el mismo ID.
 *   - favor_personaje_obtener(): la fila del personaje (ya resuelta).
 *   - favor_personaje_puede_editar(): la única regla de permiso
 *     («admin, o el jugador dueño de la fila»). Sustituye a
 *     can_access_character, inv_can_edit, ficha_can_edit y rel_can_edit,
 *     que ahora solo la llaman.
 *   - favor_personaje_nuevo_id(): los IDs nuevos los genera el servidor.
 *
 * Esta fase NO cambia datos ni comportamiento: el dueño sigue siendo
 * Personaje.Jugador (separar estado y dueño es la fase 5).
 */

/** ID nuevo generado por el servidor: «p-» + 24 hex (la Banca); Archivos usa «arch-» + 28 hex. */
function favor_personaje_nuevo_id(string $prefijo = 'p', int $bytes = 12): string
{
    return $prefijo . '-' . bin2hex(random_bytes($bytes));
}

/** Formato aceptado para un ID de personaje que llega en una petición. */
function favor_personaje_id_valido(string $id): bool
{
    return (bool)preg_match('/^[A-Za-z0-9_-]{1,100}$/', $id);
}

/**
 * ID canónico: si $id es un alias (ID de una fila fusionada), el del
 * personaje que se conservó. Si no, el mismo. Sin la tabla PersonajeAlias
 * (migración 003 sin aplicar), también el mismo.
 */
function favor_personaje_resolver(mysqli $db, string $id): string
{
    $id = trim($id);
    if ($id === '' || !favor_personaje_id_valido($id)) return $id;
    $cache = &favor_personaje_cache_alias();
    if (array_key_exists($id, $cache)) return $cache[$id];
    $destino = $id;
    try {
        // Una cadena de alias corta (A→B→C) se sigue hasta el final; nunca en bucle.
        for ($i = 0; $i < 5; $i++) {
            $stmt = $db->prepare('SELECT PersonajeID FROM PersonajeAlias WHERE AliasID=? LIMIT 1');
            $stmt->bind_param('s', $destino);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_row();
            $stmt->close();
            if (!$row || (string)$row[0] === $destino) break;
            $destino = (string)$row[0];
        }
    } catch (mysqli_sql_exception) {
        $destino = $id; // tabla aún no creada
    }
    return $cache[$id] = $destino;
}

/**
 * Condición SQL «la fila no está fusionada en otra» para las listas de
 * personajes (fase 4). Una fila fusionada nunca se borra, pero deja de
 * aparecer: el personaje se ve una sola vez. Antes de la migración 004 la
 * columna no existe y la condición es siempre verdadera.
 */
function favor_personaje_sql_vigente(mysqli $db, string $alias = ''): string
{
    if (favor_esquema_version($db) < 4) return '1=1';
    return ($alias !== '' ? $alias . '.' : '') . 'FusionadoEn IS NULL';
}

/** Máximo de personajes activos por jugador real (regla de la Banca; el admin puede pasarlo). */
const FAVOR_PERSONAJE_MAX_ACTIVOS = 5;

/**
 * Personajes activos de un jugador que cuentan para el límite: visibles en la
 * Banca, sin fusionar y que no son NPC. La misma cuenta para la Banca y para
 * «Importar ficha» (fase 3, paso 4).
 */
function favor_personaje_activos(mysqli $db, string $jugadorId): int
{
    require_once __DIR__ . '/estado.php';
    $npc = favor_npc_ids($db); // antes de la consulta: evita «Commands out of sync»
    $stmt = $db->prepare('SELECT ID FROM Personaje WHERE Jugador=? AND Activo=1 AND ' . favor_personaje_sql_vigente($db));
    $stmt->bind_param('s', $jugadorId);
    $stmt->execute();
    $n = 0;
    foreach ($stmt->get_result()->fetch_all() as $r) if (!isset($npc[(string)$r[0]])) $n++;
    $stmt->close();
    return $n;
}

/** Caché de alias de esta petición. La fusión la vacía al crear o quitar un alias. */
function &favor_personaje_cache_alias(bool $vaciar = false): array
{
    static $cache = [];
    if ($vaciar) $cache = [];
    return $cache;
}

/** La fila del personaje (con el nombre de su jugador), siguiendo alias. null si no existe. */
function favor_personaje_obtener(mysqli $db, string $id): ?array
{
    $id = favor_personaje_resolver($db, $id);
    if (!favor_personaje_id_valido($id)) return null;
    $stmt = $db->prepare(
        'SELECT p.ID, p.Jugador, p.Nombre, p.Platino, p.Oro, p.Plata, p.Cobre, p.Descripcion, p.Notas, p.IconUrl, p.PortraitUrl, '
        . 'p.Orden, p.Activo, p.JugadorOriginal, j.Nombre AS JugadorNombre '
        . 'FROM Personaje p LEFT JOIN Jugador j ON j.ID = p.Jugador WHERE p.ID = ? LIMIT 1'
    );
    $stmt->bind_param('s', $id);
    $stmt->execute();
    $row = $stmt->get_result()->fetch_assoc() ?: null;
    $stmt->close();
    return $row;
}

/** Jugador dueño de la fila. Acepta una fila de la base (Jugador) o una de la API (playerId). */
function favor_personaje_jugador(array $personaje): string
{
    return (string)($personaje['Jugador'] ?? $personaje['playerId'] ?? '');
}

/**
 * ¿Puede $user modificar este personaje? Admin: siempre. Jugador: si la fila
 * es suya (Personaje.Jugador = su jugador). Un personaje en «Muertos» o
 * «Personajes Fuera» pertenece a ese grupo, así que solo lo cambia el admin
 * (como hasta ahora; cambiará en la fase 5).
 */
function favor_personaje_puede_editar(?array $user, array $personaje): bool
{
    if (!$user) return false;
    if ((string)($user['role'] ?? '') === 'admin') return true;
    $jugador = (string)($user['playerId'] ?? '');
    return $jugador !== '' && $jugador === favor_personaje_jugador($personaje);
}
