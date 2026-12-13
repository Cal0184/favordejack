<?php
declare(strict_types=1);

/*
 * Entorno de pruebas: crea (o reinicia) las dos cuentas de prueba.
 * Uso (solo desde la terminal):  php herramientas/pruebas/crear-usuarios.php
 * Lee la contraseña de BONFYR_CLAVE_PRUEBA o usa la de pruebas por defecto.
 * Se niega a ejecutarse si la base no se llama *prueba*.
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

require dirname(__DIR__, 2) . '/includes/auth.php';

$clave = getenv('BONFYR_CLAVE_PRUEBA') ?: 'prueba-local-123';
$db = favor_db();
$base = (string)$db->query('SELECT DATABASE()')->fetch_row()[0];
if (!str_contains($base, 'prueba')) {
    fwrite(STDERR, "Me niego: la base «{$base}» no parece de pruebas.\n");
    exit(1);
}
$cuentas = [
    ['jugadora', 'J901', 'player'],
    ['dm', 'J902', 'admin'],
];
$st = $db->prepare('INSERT INTO Usuario (Username, PasswordHash, Salt, PasswordIterations, Jugador, Rol, Activo)
    VALUES (?,?,?,?,?,?,1)
    ON DUPLICATE KEY UPDATE PasswordHash=VALUES(PasswordHash), Salt=VALUES(Salt), PasswordIterations=VALUES(PasswordIterations), Jugador=VALUES(Jugador), Rol=VALUES(Rol), Activo=1');
// Con un volcado real no existen J901/J902: se usa el primer jugador de verdad.
$existe = static function (string $id) use ($db): bool {
    $q = $db->prepare('SELECT 1 FROM Jugador WHERE ID=?');
    $q->bind_param('s', $id);
    $q->execute();
    $ok = (bool)$q->get_result()->fetch_row();
    $q->close();
    return $ok;
};
$primero = (string)($db->query("SELECT ID FROM Jugador WHERE Activo=1 AND Nombre NOT IN ('NPC','Muertos','Personajes Fuera') ORDER BY ID LIMIT 1")->fetch_row()[0] ?? '');
foreach ($cuentas as [$usuario, $jugador, $rol]) {
    if (!$existe($jugador) && $primero !== '') $jugador = $primero;
    $salt = bin2hex(random_bytes(16));
    $iter = 1000; // bajo a propósito: solo pruebas
    $hash = hash_pbkdf2('sha256', $clave, $salt, $iter, 64, false);
    $st->bind_param('sssiss', $usuario, $hash, $salt, $iter, $jugador, $rol);
    $st->execute();
    echo "Cuenta de prueba lista: {$usuario} ({$rol})\n";
}
try { $db->query('DELETE FROM LoginIntento'); } catch (mysqli_sql_exception) { /* aún sin migrar */ }
