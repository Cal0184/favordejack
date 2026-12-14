<?php
declare(strict_types=1);

/*
 * Pruebas de la fase 3, paso 4: «Importar ficha» sigue la misma regla que la
 * Banca (máximo 5 personajes activos por jugador; los NPC no cuentan; el admin
 * puede pasarlo). SOLO para la base de PRUEBAS (herramientas/entorno-local.sh).
 *
 *   php herramientas/pruebas/limite-personajes.php
 *
 * Crea filas de prueba «Límite N» para la jugadora de pruebas y las borra al
 * terminar (solo en la base de pruebas).
 */

if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
chdir(dirname(__DIR__, 2));
$cfg = require 'config.local.php';
if (($cfg['db']['database'] ?? '') !== 'bonfyr_pruebas') { fwrite(STDERR, "config.local.php no es del entorno de pruebas.\n"); exit(1); }

require_once 'includes/auth.php';
require_once 'includes/ficha-import.php';
require_once 'includes/estado.php';

$fallos = 0;
function cmp(bool $c, string $m): void { global $fallos; echo ($c ? '  ✓ ' : '  ✗ ') . $m . "\n"; if (!$c) $fallos++; }

$db = favor_db();
$u = $db->query("SELECT Jugador FROM Usuario WHERE Username='jugadora' LIMIT 1")->fetch_row();
if (!$u) { fwrite(STDERR, "Falta la cuenta de pruebas «jugadora».\n"); exit(1); }
$jugador = (string)$u[0];
$jugadora = ['username' => 'jugadora', 'displayName' => 'Jugadora', 'role' => 'player', 'playerId' => $jugador];
$dm = ['username' => 'dm', 'displayName' => 'DM', 'role' => 'admin', 'playerId' => ''];
$creados = [];

/** Importa una ficha nueva (sin PDF real: el archivo de prueba basta para la regla). */
function importar(mysqli $db, array $user, string $jugador, string $nombre): array
{
    $tmp = tempnam(sys_get_temp_dir(), 'ficha');
    file_put_contents($tmp, "%PDF-1.4\n% prueba\n");
    try {
        return ficha_apply($db, $user, ['name' => $nombre, 'profile' => [], 'items' => [], 'sheet' => []], ['target' => 'new', 'playerId' => $jugador, 'fields' => [], 'items' => [], 'itemActions' => []], $tmp);
    } finally {
        @unlink($tmp);
    }
}

try {
    echo "Límite de personajes al importar ficha\n";
    $antes = favor_personaje_activos($db, $jugador);
    $i = 0;
    while (favor_personaje_activos($db, $jugador) < FAVOR_PERSONAJE_MAX_ACTIVOS) {
        $id = favor_personaje_nuevo_id('p');
        $st = $db->prepare("INSERT INTO Personaje (ID,Jugador,Nombre,Descripcion,Notas,Orden,Activo) VALUES (?,?,?,'','',99,1)");
        $nombre = 'Límite ' . (++$i);
        $st->bind_param('sss', $id, $jugador, $nombre);
        $st->execute();
        $st->close();
        $creados[] = $id;
    }
    cmp(favor_personaje_activos($db, $jugador) === FAVOR_PERSONAJE_MAX_ACTIVOS, "la jugadora tiene {$antes} activos; se completan hasta 5");

    try {
        $r = importar($db, $jugadora, $jugador, 'Límite sexto');
        $creados[] = (string)($r['characterId'] ?? $r['id'] ?? '');
        cmp(false, 'con 5 activos, la jugadora NO puede importar un personaje nuevo');
    } catch (RuntimeException $e) {
        cmp(str_contains($e->getMessage(), 'máximo'), 'con 5 activos, la jugadora no puede importar uno nuevo: «' . mb_substr($e->getMessage(), 0, 50) . '…»');
        if ($db->errno === 0) { try { $db->rollback(); } catch (Throwable) {} }
    }
    $hay = $db->query("SELECT COUNT(*) FROM Personaje WHERE Nombre='Límite sexto'")->fetch_row()[0];
    cmp((int)$hay === 0, 'no quedó ninguna fila a medias');

    // Un NPC no cuenta: con uno de los cinco marcado NPC, ya puede.
    $npc = $creados[0];
    $db->query("INSERT INTO PersonajePerfil (ID, NombreCompleto, Estado, Categoria) VALUES ('" . $db->real_escape_string($npc) . "', 'Límite 1', 'Activo', 'NPC')");
    // Desde la migración 005 el tipo vive en Personaje.Tipo (lo escribe el servicio de estado).
    if (favor_estado_v5($db)) $db->query("UPDATE Personaje SET Tipo='NPC' WHERE ID='" . $db->real_escape_string($npc) . "'");
    // En otro proceso: la lista de NPC se guarda en caché durante cada petición.
    $n = (int)shell_exec(escapeshellarg(PHP_BINARY) . ' -r ' . escapeshellarg('chdir(' . var_export(getcwd(), true) . '); require "includes/auth.php"; require "includes/estado.php"; echo favor_personaje_activos(favor_db(), ' . var_export($jugador, true) . ');'));
    cmp($n === FAVOR_PERSONAJE_MAX_ACTIVOS - 1, 'un NPC no cuenta para el límite (la Banca usa la misma cuenta)');
    $db->query("DELETE FROM PersonajePerfil WHERE ID='" . $db->real_escape_string($npc) . "'");

    try {
        $r = importar($db, $dm, $jugador, 'Límite del DM');
        $nuevo = (string)$db->query("SELECT ID FROM Personaje WHERE Nombre='Límite del DM' LIMIT 1")->fetch_row()[0];
        $creados[] = $nuevo;
        cmp(str_starts_with($nuevo, 'arch-'), 'el DM sí puede pasar el límite (ID ' . substr($nuevo, 0, 10) . '…)');
    } catch (Throwable $e) {
        cmp(false, 'el DM debía poder pasar el límite: ' . $e->getMessage());
    }
} finally {
    foreach ($creados as $id) {
        if ($id === '') continue;
        foreach (['DELETE FROM InventarioItem WHERE PersonajeID=?', 'DELETE FROM PersonajeFicha WHERE PersonajeID=?', 'DELETE FROM PersonajePerfil WHERE ID=?', 'DELETE FROM Personaje WHERE ID=?'] as $q) {
            try { $st = $db->prepare($q); $st->bind_param('s', $id); $st->execute(); $st->close(); } catch (Throwable) {}
        }
        foreach (glob('archivosdelgremio/fichas/' . preg_replace('~[^A-Za-z0-9_-]~', '_', $id) . '*') ?: [] as $f) @unlink($f);
    }
}
echo $fallos ? "\n$fallos prueba(s) fallaron.\n" : "\nLímite de personajes: todo correcto.\n";
exit($fallos ? 1 : 0);
