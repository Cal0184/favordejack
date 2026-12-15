<?php
declare(strict_types=1);

/*
 * Quién puede VER un inventario (y sus diarios públicos).
 *
 * - El DM (admin): todos.
 * - El dueño del personaje: el suyo (misma regla que para editar,
 *   favor_personaje_puede_editar).
 * - Otra cuenta: solo si el dueño aceptó su solicitud (tabla InventarioAcceso,
 *   migración 010). Sin sesión: ninguno.
 * Las solicitudes son por personaje y por cuenta. El dueño puede aceptar,
 * rechazar o quitar el acceso más tarde.
 */

require_once __DIR__ . '/personaje.php';
require_once __DIR__ . '/esquema.php';

function favor_acceso_listo(mysqli $db): bool
{
    static $listo = null;
    if ($listo === null) $listo = favor_mig_tabla_existe($db, 'InventarioAcceso');
    return $listo;
}

/** Clave estable de la cuenta que pide (su nombre de usuario). */
function favor_acceso_cuenta(?array $user): string
{
    return mb_substr(trim((string)($user['username'] ?? '')), 0, 100, 'UTF-8');
}

/** Fila de solicitud de esta cuenta para este personaje (o null). */
function favor_acceso_fila(mysqli $db, string $personajeId, string $cuenta): ?array
{
    if ($cuenta === '' || !favor_acceso_listo($db)) return null;
    $st = $db->prepare('SELECT * FROM InventarioAcceso WHERE PersonajeID=? AND Solicitante=? LIMIT 1');
    $st->bind_param('ss', $personajeId, $cuenta);
    $st->execute();
    $r = $st->get_result()->fetch_assoc() ?: null;
    $st->close();
    return $r;
}

/**
 * Estado de acceso de $user al inventario de $personaje:
 * 'propio' (dueño o DM), 'aceptada', 'pendiente', 'rechazada', 'ninguna' o 'sin-sesion'.
 */
function favor_acceso_estado(mysqli $db, ?array $user, array $personaje): string
{
    if (!$user) return 'sin-sesion';
    if (favor_personaje_puede_editar($user, $personaje)) return 'propio';
    $fila = favor_acceso_fila($db, (string)($personaje['ID'] ?? $personaje['id'] ?? ''), favor_acceso_cuenta($user));
    if (!$fila) return 'ninguna';
    $estado = (string)$fila['Estado'];
    return in_array($estado, ['aceptada', 'pendiente', 'rechazada'], true) ? $estado : 'ninguna';
}

function favor_acceso_puede_ver(mysqli $db, ?array $user, array $personaje): bool
{
    return in_array(favor_acceso_estado($db, $user, $personaje), ['propio', 'aceptada'], true);
}

/** Pide (o vuelve a pedir) ver un inventario. Devuelve el estado nuevo. */
function favor_acceso_pedir(mysqli $db, array $user, array $personaje, string $mensaje): string
{
    if (!favor_acceso_listo($db)) throw new DomainException('Las solicitudes aún no están activadas: el DM debe aplicar la migración 010.');
    $estado = favor_acceso_estado($db, $user, $personaje);
    if ($estado === 'propio' || $estado === 'aceptada') return $estado;
    if ($estado === 'pendiente') return 'pendiente';
    $cuenta = favor_acceso_cuenta($user);
    if ($cuenta === '') throw new DomainException('Tu cuenta no tiene nombre de usuario.');
    $id = (string)$personaje['ID'];
    $jugador = mb_substr((string)($user['playerId'] ?? ''), 0, 100, 'UTF-8');
    $mensaje = mb_substr(trim(preg_replace('/\s+/u', ' ', $mensaje) ?? ''), 0, 300, 'UTF-8');
    $st = $db->prepare("INSERT INTO InventarioAcceso (PersonajeID, Solicitante, SolicitanteJugador, Estado, Mensaje) VALUES (?,?,?,'pendiente',?)
        ON DUPLICATE KEY UPDATE Estado='pendiente', Mensaje=VALUES(Mensaje), SolicitanteJugador=VALUES(SolicitanteJugador), Creado=NOW(), Respondido=NULL, RespondidoPor=''");
    $st->bind_param('ssss', $id, $cuenta, $jugador, $mensaje);
    $st->execute();
    $st->close();
    return 'pendiente';
}

/** Retira una solicitud propia (pendiente o aceptada). */
function favor_acceso_retirar(mysqli $db, array $user, string $personajeId): void
{
    if (!favor_acceso_listo($db)) return;
    $cuenta = favor_acceso_cuenta($user);
    $st = $db->prepare("UPDATE InventarioAcceso SET Estado='revocada', Respondido=NOW(), RespondidoPor=? WHERE PersonajeID=? AND Solicitante=? AND Estado IN ('pendiente','aceptada')");
    $st->bind_param('sss', $cuenta, $personajeId, $cuenta);
    $st->execute();
    $st->close();
}

/**
 * Solicitudes que le tocan a $user: las que recibe (sobre sus personajes; el DM
 * ve todas) y las que hizo. Solo pendientes y aceptadas (las vivas).
 */
function favor_acceso_bandeja(mysqli $db, array $user): array
{
    $vacio = ['ready' => favor_acceso_listo($db), 'incoming' => [], 'outgoing' => [], 'pending' => 0];
    if (!$vacio['ready']) return $vacio;
    $esAdmin = (string)($user['role'] ?? '') === 'admin';
    $jugador = (string)($user['playerId'] ?? '');
    $cuenta = favor_acceso_cuenta($user);
    $sql = "SELECT a.*, p.Nombre AS PersonajeNombre, p.IconUrl, p.PortraitUrl, p.Jugador, j.Nombre AS SolicitanteNombre
        FROM InventarioAcceso a JOIN Personaje p ON p.ID=a.PersonajeID
        LEFT JOIN Jugador j ON j.ID=a.SolicitanteJugador
        WHERE a.Estado IN ('pendiente','aceptada') AND ";
    $mapa = static function (array $r): array {
        return [
            'id' => (int)$r['ID'],
            'characterId' => (string)$r['PersonajeID'],
            'characterName' => (string)$r['PersonajeNombre'],
            'iconUrl' => favor_asset_url((string)(($r['IconUrl'] ?? '') ?: ($r['PortraitUrl'] ?? ''))),
            'requester' => (string)(($r['SolicitanteNombre'] ?? '') ?: $r['Solicitante']),
            'state' => (string)$r['Estado'],
            'message' => (string)$r['Mensaje'],
            'date' => (string)$r['Creado'],
        ];
    };
    if ($esAdmin || $jugador !== '') {
        $where = $esAdmin ? '1=1' : 'p.Jugador=?';
        $st = $db->prepare($sql . $where . " AND a.Solicitante<>? ORDER BY a.Estado='pendiente' DESC, a.Creado DESC LIMIT 200");
        if ($esAdmin) $st->bind_param('s', $cuenta); else $st->bind_param('ss', $jugador, $cuenta);
        $st->execute();
        $res = $st->get_result();
        while ($r = $res->fetch_assoc()) $vacio['incoming'][] = $mapa($r);
        $st->close();
    }
    $st = $db->prepare($sql . "a.Solicitante=? ORDER BY a.Creado DESC LIMIT 200");
    $st->bind_param('s', $cuenta);
    $st->execute();
    $res = $st->get_result();
    while ($r = $res->fetch_assoc()) $vacio['outgoing'][] = $mapa($r);
    $st->close();
    foreach ($vacio['incoming'] as $s) if ($s['state'] === 'pendiente') $vacio['pending']++;
    return $vacio;
}

/** El dueño (o el DM) acepta, rechaza o quita un acceso. */
function favor_acceso_responder(mysqli $db, array $user, int $solicitudId, string $decision): void
{
    if (!favor_acceso_listo($db)) throw new DomainException('Las solicitudes aún no están activadas.');
    $nuevo = ['aceptar' => 'aceptada', 'rechazar' => 'rechazada', 'quitar' => 'revocada'][$decision] ?? '';
    if ($nuevo === '') throw new InvalidArgumentException('Respuesta no válida.');
    $st = $db->prepare('SELECT a.ID, a.Estado, p.ID AS PID, p.Jugador FROM InventarioAcceso a JOIN Personaje p ON p.ID=a.PersonajeID WHERE a.ID=? LIMIT 1');
    $st->bind_param('i', $solicitudId);
    $st->execute();
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$r) throw new DomainException('Esa solicitud ya no existe.');
    if (!favor_personaje_puede_editar($user, ['ID' => $r['PID'], 'Jugador' => $r['Jugador']])) {
        throw new DomainException('Solo el dueño del personaje o el DM pueden responder.');
    }
    $permitido = $nuevo === 'revocada' ? ['aceptada', 'pendiente'] : ['pendiente', 'aceptada', 'rechazada'];
    if (!in_array((string)$r['Estado'], $permitido, true)) throw new DomainException('Esa solicitud ya fue respondida.');
    $por = favor_acceso_cuenta($user);
    $st = $db->prepare('UPDATE InventarioAcceso SET Estado=?, Respondido=NOW(), RespondidoPor=? WHERE ID=?');
    $st->bind_param('ssi', $nuevo, $por, $solicitudId);
    $st->execute();
    $st->close();
}
