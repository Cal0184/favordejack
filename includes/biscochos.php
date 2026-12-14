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
require_once __DIR__ . '/imagenes.php';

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
const BISCOCHOS_POSICIONES = ['izquierda', 'centro', 'derecha'];
/** Imágenes y dibujos de las notas (datos vivos: nunca en Git ni en un paquete). */
const BISCOCHOS_MEDIA_DIR = 'media/biscochos';
const BISCOCHOS_MAX_IMAGENES = 6;
const BISCOCHOS_TITULO_MAX = 150;
const BISCOCHOS_TEXTO_MAX = 6000;

/** ¿Están aplicadas las migraciones 008 y 009 (tabla + posición e imágenes)? */
function biscochos_lista(mysqli $db): bool
{
    return favor_mig_tabla_existe($db, 'BiscochosNota') && favor_mig_columna_existe($db, 'BiscochosNota', 'Imagenes');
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
    $rows = $db->query('SELECT ID, PersonajeID, Tipo, Visibilidad, Titulo, Texto, Posicion, Imagenes, Autor, Creada, Editada FROM BiscochosNota WHERE Borrada IS NULL ORDER BY Creada DESC, ID DESC')->fetch_all(MYSQLI_ASSOC);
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
            'posicion' => in_array($r['Posicion'], BISCOCHOS_POSICIONES, true) ? (string)$r['Posicion'] : 'centro',
            'imagenes' => biscochos_imagenes_leer((string)($r['Imagenes'] ?? '')),
            'autor' => (string)$r['Autor'],
            'creada' => (string)$r['Creada'],
            'editada' => (string)($r['Editada'] ?? ''),
        ];
        if (biscochos_puede_leer($user, $nota, $personajes[$pid] ?? null)) $out[] = $nota;
    }
    return $out;
}

/** Lista de imágenes guardada en la nota: [{path, url, ratio, dibujo}], solo las que siguen existiendo. */
function biscochos_imagenes_leer(string $json): array
{
    $lista = json_decode($json, true);
    if (!is_array($lista)) return [];
    $out = [];
    foreach ($lista as $im) {
        if (!is_array($im)) continue;
        $path = biscochos_imagen_valida((string)($im['path'] ?? ''));
        if ($path === '') continue;
        $out[] = ['path' => $path, 'url' => favor_asset_url($path), 'ratio' => (float)($im['ratio'] ?? 1), 'dibujo' => !empty($im['dibujo'])];
    }
    return $out;
}

/** Ruta que viene del navegador: solo archivos de media/biscochos/ que existen. */
function biscochos_imagen_valida(string $path): string
{
    $path = trim($path);
    if (!preg_match('#^media/biscochos/[a-z0-9\-]+\.(?:webp|png|jpg)$#', $path)) return '';
    return is_file(dirname(__DIR__) . '/' . $path) ? $path : '';
}

/** Lista que llega al guardar → JSON limpio (máximo BISCOCHOS_MAX_IMAGENES). null si no hay. */
function biscochos_imagenes_json(mixed $lista): ?string
{
    if (is_string($lista)) $lista = json_decode($lista, true);
    if (!is_array($lista)) return null;
    $out = [];
    foreach ($lista as $im) {
        if (!is_array($im)) continue;
        $path = biscochos_imagen_valida((string)($im['path'] ?? ''));
        if ($path === '') continue;
        $ratio = max(0.1, min(10.0, round((float)($im['ratio'] ?? 1), 4)));
        $out[] = ['path' => $path, 'ratio' => $ratio, 'dibujo' => !empty($im['dibujo'])];
        if (count($out) >= BISCOCHOS_MAX_IMAGENES) break;
    }
    return $out ? json_encode($out, JSON_UNESCAPED_SLASHES) : null;
}

/**
 * Guarda una imagen subida (foto o dibujo) en media/biscochos/. Las fotos se
 * reducen a 1400 px como máximo; un dibujo conserva su transparencia.
 */
function biscochos_guardar_imagen(array $file, bool $dibujo): array
{
    $error = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error === UPLOAD_ERR_NO_FILE) throw new RuntimeException('Elige una imagen.');
    if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE) throw new RuntimeException('La imagen pesa demasiado para el servidor. Prueba con una más liviana.');
    if ($error !== UPLOAD_ERR_OK) throw new RuntimeException('No se pudo subir la imagen (código ' . $error . ').');
    $tmp = (string)($file['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp)) throw new RuntimeException('La imagen no es válida.');
    if ((int)($file['size'] ?? 0) > 15 * 1024 * 1024) throw new RuntimeException('La imagen debe pesar menos de 15 MB.');
    $info = @getimagesize($tmp);
    $tipos = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if ($info === false || !isset($tipos[(string)$info['mime']])) throw new RuntimeException('Usa una imagen JPG, PNG o WebP.');

    $dir = dirname(__DIR__) . '/' . BISCOCHOS_MEDIA_DIR;
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) throw new RuntimeException('No pude crear la carpeta ' . BISCOCHOS_MEDIA_DIR . '/.');
    if (!is_writable($dir)) throw new RuntimeException('La carpeta ' . BISCOCHOS_MEDIA_DIR . '/ no tiene permiso de escritura.');
    $nombre = ($dibujo ? 'dibujo-' : 'nota-') . date('Ymd') . '-' . bin2hex(random_bytes(5));

    if (favor_image_gd_ready() && ($img = favor_image_open($tmp)) !== null) {
        $img = favor_image_fit($img, 1400, 1400);
        $w = imagesx($img);
        $h = imagesy($img);
        $rel = BISCOCHOS_MEDIA_DIR . '/' . $nombre . '.webp';
        if (!favor_image_save($img, dirname(__DIR__) . '/' . $rel, 86)) throw new RuntimeException('No pude guardar la imagen.');
        imagedestroy($img);
    } else {
        [$w, $h] = [(int)$info[0], (int)$info[1]];
        $rel = BISCOCHOS_MEDIA_DIR . '/' . $nombre . '.' . $tipos[(string)$info['mime']];
        if (!@move_uploaded_file($tmp, dirname(__DIR__) . '/' . $rel)) throw new RuntimeException('No pude guardar la imagen.');
        @chmod(dirname(__DIR__) . '/' . $rel, 0644);
    }
    return ['path' => $rel, 'url' => favor_asset_url($rel), 'ratio' => round($w / max(1, $h), 4), 'dibujo' => $dibujo];
}
