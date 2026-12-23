<?php
declare(strict_types=1);

/*
 * Alta de cuentas nuevas desde «Mi cuenta» (solo el DM).
 *
 * La cuenta nace con una contraseña temporal (la de includes/clave.php): el DM
 * se la pasa al jugador y, al entrar, la web le pide ponerse una propia.
 * No crea tablas: usa Usuario, Jugador y ClaveSolicitud, que ya existen.
 */
require_once __DIR__ . '/clave.php';
require_once __DIR__ . '/estado.php';

/** Usuario válido: minúsculas, números, punto, guion o guion bajo (3 a 30). */
function favor_cuenta_usuario_limpio(string $usuario): string
{
    $usuario = mb_strtolower(trim($usuario), 'UTF-8');
    if (!preg_match('/^[a-z0-9._-]{3,30}$/', $usuario)) {
        throw new RuntimeException('El usuario debe tener de 3 a 30 caracteres: letras sin tildes, números, punto o guion.');
    }
    return $usuario;
}

/** Jugadores a los que se les puede dar una cuenta (sin los grupos NPC, Muertos…). */
function favor_cuenta_jugadores(mysqli $db): array
{
    $res = $db->query('SELECT j.ID, j.Nombre, COUNT(u.ID) AS Cuentas FROM Jugador j '
        . 'LEFT JOIN Usuario u ON u.Jugador=j.ID AND u.Activo=1 WHERE j.Activo=1 '
        . 'GROUP BY j.ID, j.Nombre ORDER BY j.Nombre');
    $filas = $res ? $res->fetch_all(MYSQLI_ASSOC) : [];
    return array_values(array_filter($filas, static fn(array $j): bool
        => !in_array(favor_estado_clave((string)$j['Nombre']), FAVOR_ESTADO_GRUPOS, true)));
}

/**
 * Crea la cuenta y devuelve la contraseña temporal.
 * $jugadorId vacío + $nombreNuevo = crea también el jugador (aparece en la Banca).
 */
function favor_cuenta_crear(mysqli $db, string $usuario, string $jugadorId, string $nombreNuevo, string $rol, string $autor): string
{
    $usuario = favor_cuenta_usuario_limpio($usuario);
    $rol = $rol === 'admin' ? 'admin' : 'player';
    $nombreNuevo = trim($nombreNuevo);
    if ($jugadorId === '' && $nombreNuevo === '') throw new RuntimeException('Elige un jugador o escribe el nombre del jugador nuevo.');
    if (mb_strlen($nombreNuevo, 'UTF-8') > 60) throw new RuntimeException('El nombre del jugador es demasiado largo (máximo 60).');

    $db->begin_transaction();
    try {
        $st = $db->prepare('SELECT 1 FROM Usuario WHERE LOWER(Username)=LOWER(?) LIMIT 1');
        $st->bind_param('s', $usuario);
        $st->execute();
        $existe = (bool)$st->get_result()->fetch_row();
        $st->close();
        if ($existe) throw new RuntimeException('Ya existe una cuenta con el usuario «' . $usuario . '».');

        if ($jugadorId === '') {
            if (in_array(favor_estado_clave($nombreNuevo), FAVOR_ESTADO_GRUPOS, true)) {
                throw new RuntimeException('Ese nombre está reservado para un grupo de la Banca.');
            }
            // Mismo formato que la Banca: J001, J002… (bloqueo para no repetir ID).
            $max = 0; $orden = 0;
            $res = $db->query('SELECT ID, Orden FROM Jugador FOR UPDATE');
            foreach ($res ? $res->fetch_all(MYSQLI_ASSOC) : [] as $j) {
                if (preg_match('/^J(\d{3})$/i', (string)$j['ID'], $m)) $max = max($max, (int)$m[1]);
                $orden = max($orden, (int)$j['Orden'] + 1);
            }
            if ($max >= 999) throw new RuntimeException('Se alcanzó el límite de IDs J999.');
            $jugadorId = sprintf('J%03d', $max + 1);
            $emojis = ['🛡️', '⚔️', '🗡️', '🏹', '🪄', '🔮', '🧙', '🧝', '🧚'];
            $emoji = $emojis[$max % count($emojis)];
            $orden = min(65535, $orden);
            $st = $db->prepare("INSERT INTO Jugador (ID, Nombre, Handle, Emoji, IconBg, IconUrl, Orden, Activo) VALUES (?,?,'',?,'#22402F','',?,1)");
            $st->bind_param('sssi', $jugadorId, $nombreNuevo, $emoji, $orden);
            $st->execute();
            $st->close();
        } else {
            $valido = false;
            foreach (favor_cuenta_jugadores($db) as $j) if ((string)$j['ID'] === $jugadorId) $valido = true;
            if (!$valido) throw new RuntimeException('Ese jugador no existe, está desactivado o es un grupo.');
        }

        // Relleno al azar: nadie puede entrar hasta que se ponga la temporal.
        $salt = bin2hex(random_bytes(16));
        $hash = bin2hex(random_bytes(32));
        $st = $db->prepare('INSERT INTO Usuario (Username, PasswordHash, Salt, PasswordIterations, Jugador, Rol, Activo) VALUES (?,?,?,200000,?,?,1)');
        $st->bind_param('sssss', $usuario, $hash, $salt, $jugadorId, $rol);
        $st->execute();
        $nuevoId = (int)$st->insert_id;
        $st->close();
        $db->commit();
    } catch (Throwable $e) {
        $db->rollback();
        throw $e;
    }
    return favor_reset_issue($db, $nuevoId, $autor);
}
