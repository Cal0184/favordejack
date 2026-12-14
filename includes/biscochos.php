<?php
declare(strict_types=1);

/*
 * «Las notas de Biscochos»: el personaje Biscochos (lo lleva el DM) deja
 * comentarios y observaciones sobre los personajes de los jugadores.
 *
 * - Escriben el admin y los «escribas» de Biscochos (BISCOCHOS_ESCRIBAS):
 *   ven a todos los personajes y todas las notas, y pueden escribir.
 * - Cada nota tiene una visibilidad:
 *     todos   → la lee cualquier miembro con sesión.
 *     dueno   → solo el dueño real del personaje (y el admin).
 *     secreta → solo el admin y los escribas (borradores de Biscochos).
 * - Borrar no elimina la fila: marca Borrada (se puede recuperar a mano).
 * - La tabla BiscochosNota la crea la migración 008 (Panel del DM → Migraciones).
 */

require_once __DIR__ . '/auth.php';
require_once __DIR__ . '/assets.php';
require_once __DIR__ . '/esquema.php';
require_once __DIR__ . '/personaje.php';
require_once __DIR__ . '/estado.php';

const BISCOCHOS_TIPOS = [
    'observacion' => ['Observación', '🔍'],
    'comentario' => ['Comentario', '✒'],
    'sospecha' => ['Sospecha', '❓'],
    'elogio' => ['Elogio', '★'],
    'advertencia' => ['Advertencia', '⚠'],
];
const BISCOCHOS_VISIBILIDADES = [
    'todos' => 'Todo el gremio',
    'dueno' => 'Solo su jugador',
    'secreta' => 'Secreta (Biscochos y el DM)',
];
/**
 * Jugadores (Jugador.ID) que, además del admin, llevan el cuaderno de Biscochos:
 * ven a todos los personajes y todas las notas, y pueden escribir y corregir.
 * Cal, 14-12-2026: dar acceso a Drive (J008). Para añadir a otro, sumar su ID aquí.
 */
const BISCOCHOS_ESCRIBAS = ['J008'];
const BISCOCHOS_TITULO_MAX = 150;
const BISCOCHOS_TEXTO_MAX = 6000;

/** ¿Está aplicada la migración 008? */
function biscochos_lista(mysqli $db): bool
{
    return favor_mig_tabla_existe($db, 'BiscochosNota');
}

/**
 * Personajes vigentes que no son NPC: [id => [id, nombre, estado, dueno, duenoNombre, imagen]].
 * Dueño = el dueño real (fase 5); sin él, el jugador de la fila si no es un grupo.
 */
function biscochos_personajes(mysqli $db): array
{
    $estados = favor_estado_todos($db);
    $imgs = [];
    $res = $db->query('SELECT ID, IconUrl, PortraitUrl FROM Personaje WHERE ' . favor_personaje_sql_vigente($db));
    while ($r = $res->fetch_assoc()) {
        $img = favor_asset_existing((string)($r['IconUrl'] ?? '')) ?: favor_asset_existing((string)($r['PortraitUrl'] ?? ''));
        $imgs[(string)$r['ID']] = $img !== '' ? favor_asset_url($img) : '';
    }
    $res->free();

    $out = [];
    foreach ($estados as $id => $c) {
        if ($c['npc']) continue;
        $dueno = $c['duenoReal'];
        $duenoNombre = $c['duenoNombre'];
        if ($dueno === '' && !$c['especial']) { $dueno = $c['jugador']; $duenoNombre = $c['jugadorNombre']; }
        $out[$id] = [
            'id' => $id,
            'nombre' => $c['nombre'],
            'estado' => $c['estado'],
            'dueno' => $dueno,
            'duenoNombre' => $duenoNombre,
            'imagen' => $imgs[$id] ?? '',
        ];
    }
    uasort($out, static function (array $a, array $b): int {
        $va = $a['estado'] === 'Activo' ? 0 : 1;
        $vb = $b['estado'] === 'Activo' ? 0 : 1;
        return $va <=> $vb ?: strcasecmp($a['nombre'], $b['nombre']);
    });
    return $out;
}

/** ¿Lleva $user el cuaderno? (admin o jugador en BISCOCHOS_ESCRIBAS) */
function biscochos_es_escriba(?array $user): bool
{
    if (!$user) return false;
    if (($user['role'] ?? '') === 'admin') return true;
    return in_array((string)($user['playerId'] ?? ''), BISCOCHOS_ESCRIBAS, true);
}

/** ¿Puede $user leer esta nota? $personaje es la fila de biscochos_personajes() (o null). */
function biscochos_puede_leer(?array $user, array $nota, ?array $personaje): bool
{
    if (!$user) return false;
    if (biscochos_es_escriba($user)) return true;
    if ($nota['visibilidad'] === 'todos') return true;
    if ($nota['visibilidad'] !== 'dueno' || !$personaje) return false;
    $jugador = (string)($user['playerId'] ?? '');
    return $jugador !== '' && $jugador === $personaje['dueno'];
}

/**
 * Notas que $user puede leer, de la más nueva a la más vieja. Cada PersonajeID
 * pasa por favor_personaje_resolver(): si el personaje se fusionó, la nota
 * sigue al personaje que se conservó.
 */
function biscochos_notas(mysqli $db, ?array $user, array $personajes): array
{
    $rows = $db->query('SELECT ID, PersonajeID, Tipo, Visibilidad, Titulo, Texto, Autor, Creada, Editada FROM BiscochosNota WHERE Borrada IS NULL ORDER BY Creada DESC, ID DESC')->fetch_all(MYSQLI_ASSOC);
    $out = [];
    foreach ($rows as $r) {
        $pid = favor_personaje_resolver($db, (string)$r['PersonajeID']);
        $nota = [
            'id' => (int)$r['ID'],
            'personaje' => $pid,
            'tipo' => isset(BISCOCHOS_TIPOS[$r['Tipo']]) ? (string)$r['Tipo'] : 'observacion',
            'visibilidad' => isset(BISCOCHOS_VISIBILIDADES[$r['Visibilidad']]) ? (string)$r['Visibilidad'] : 'secreta',
            'titulo' => (string)$r['Titulo'],
            'texto' => (string)$r['Texto'],
            'autor' => (string)$r['Autor'],
            'creada' => (string)$r['Creada'],
            'editada' => (string)($r['Editada'] ?? ''),
        ];
        if (biscochos_puede_leer($user, $nota, $personajes[$pid] ?? null)) $out[] = $nota;
    }
    return $out;
}
