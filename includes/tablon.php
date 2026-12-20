<?php
declare(strict_types=1);

require_once __DIR__ . '/assets.php';
require_once __DIR__ . '/imagenes.php';
require_once __DIR__ . '/recompensas.php';
require_once __DIR__ . '/personaje.php';

/*
 * Tablón de misiones.
 *
 * Usa las mismas misiones que Archivos del Gremio (tablas Mision y
 * MisionPersonaje) y les agrega cómo se ven en el tablón:
 *   EnTablon        1 = clavada en el tablón (0 = solo en Archivos)
 *   Papel, Tamano   cuál de los papeles y de qué tamaño (1 chico · 2 normal · 3 grande)
 *   Letra, Tinta    tipo de letra y color del texto
 *   PosX, PosY      centro del papel, en % del tablón
 *   Giro, Capa      inclinación en grados y cuál va encima
 *   Detalles        texto largo que se ve al abrir la misión (no va en el papel)
 *   MotivoFin       por qué se rompió (o nota al terminarla)
 *   Clase           'aviso' (texto) o 'caza' (caza de cabezas: imagen + estrellas)
 *   Imagen          la criatura (media/cazas/…); con Papel 0 es el cartel completo
 *   ImagenRatio     ancho/alto de esa imagen
 *   Estrellas       dificultad de la caza, 1 a 5
 *
 * Estados: Publicada (recién clavada) → En curso (al iniciarla) → Completada o
 * Fallida. Cancelada = papel roto.
 */

/*
 * Misiones Excepcionales (migración 011; sin ella el tablón funciona igual que antes):
 *   Categoria  'normal' (todas las antiguas) o 'excepcional'
 *   Cartel     JSON con el diseño y los datos extra (tablon_cartel_limpiar)
 *   Escala     tamaño individual del cartel en el tablón (1 = 30 % más grande que un papel normal)
 * Dos modos: 'auto' (plantilla de tablon/excepcionales/ + título, ilustración,
 * recompensa y sello que pone la web) y 'propio' (PNG/WebP transparente que ya es
 * el cartel completo; se muestra tal cual, sin papel ni textos encima).
 */

/*
 * Papeles de Cal: tablon/papeles/papel-N.webp y su versión rota roto-N.webp.
 * «ratio» = ancho/alto de la imagen, «texto» = margen del recuadro del texto en %
 * [arriba, derecha, abajo, izquierda] (deja libres clavos, rollos y el sello) y
 * «escala» = ancho relativo en el tablón (el rollo largo es más angosto).
 * «roto» = [ratio, recuadro del texto] de la versión rota, que tiene otra forma.
 */
const TABLON_PAPELES = [
    1 => ['nombre' => 'Pergamino', 'ratio' => 1000 / 1400, 'texto' => [9, 12, 12, 12], 'escala' => 1, 'roto' => [1000 / 900, [14, 12, 26, 12]]],
    2 => ['nombre' => 'Con sello', 'ratio' => 1000 / 1400, 'texto' => [9, 12, 38, 12], 'escala' => 1.05, 'roto' => [1000 / 900, [20, 10, 26, 10]]],
    3 => ['nombre' => 'Rollo largo', 'ratio' => 601 / 1400, 'texto' => [10, 14, 10, 14], 'escala' => 0.72, 'roto' => [1000 / 1025, [15, 12, 32, 12]]],
    4 => ['nombre' => 'Clavado', 'ratio' => 1000 / 980, 'texto' => [13, 11, 14, 11], 'escala' => 1.1, 'roto' => [1000 / 980, [16, 10, 22, 10]]],
    5 => ['nombre' => 'Nota', 'ratio' => 600 / 675, 'texto' => [18, 13, 20, 13], 'escala' => 0.95, 'roto' => [600 / 675, [22, 14, 30, 13]]],
    6 => ['nombre' => 'Rollo', 'ratio' => 600 / 800, 'texto' => [16, 14, 13, 14], 'escala' => 0.9, 'roto' => [600 / 548, [24, 12, 22, 14]]],
];
/** Ancho del papel en % del tablón según el tamaño. */
const TABLON_TAMANOS = [1 => ['Chico', 12], 2 => ['Normal', 16], 3 => ['Grande', 21]];
const TABLON_LETRAS = [
    'pluma' => ['Pluma', "'IM Fell English',Georgia,serif"],
    'caligrafia' => ['Caligrafía', "'Tangerine',cursive"],
    'mano' => ['A mano', "'Caveat',cursive"],
    'cartel' => ['Cartel', "'Amatic SC',cursive"],
];
const TABLON_TINTAS = ['negra' => ['Negra', '#24160c'], 'roja' => ['Roja', '#8e1d16'], 'sepia' => ['Sepia', '#5b3416']];
const TABLON_ESTADOS = ['Publicada', 'En curso', 'Completada', 'Fallida', 'Cancelada'];
/** Estados que ya pasaron (van a la Historia). */
const TABLON_TERMINADAS = ['Completada', 'Fallida', 'Cancelada'];
const TABLON_MAX_ESTRELLAS = 5;
/** Carpeta de las imágenes de las cazas (viaja en el respaldo con el resto de media/). */
const TABLON_CAZAS_DIR = 'media/cazas';
/** Imágenes de los carteles excepcionales (ilustraciones y carteles propios). Van en el respaldo con media/. */
const TABLON_CARTELES_DIR = 'media/carteles';
/** Ancho base del cartel excepcional: 30 % más que el papel normal (16 % del tablón). */
const TABLON_EXC_ANCHO = 16 * 1.3;
const TABLON_EXC_ESCALA = [0.6, 2.0];
/** Recompensas habituales (en PO); el DM las cambia desde el formulario. Se guardan en FavorMeta. */
const TABLON_RECOMPENSAS = ['normal' => 200, 'excepcional' => 1000];

/*
 * Plantillas de los carteles excepcionales: tablon/excepcionales/plantilla-N.webp
 * (800 × 1160, fondo transparente, SIN texto). Zonas en % del cartel:
 *   cat    [arriba, abajo]                     línea «Misión excepcional»
 *   title  [arriba, abajo, izquierda, derecha] título
 *   ill    [arriba, abajo, izquierda, derecha] ventana de la ilustración
 *   reward [arriba, abajo, izquierda, derecha] recompensa
 *   seal   [centro vertical, ancho]            sello de lacre
 * «oscura» = letras doradas (si no, tinta) y la ilustración no se funde por defecto.
 */
const TABLON_PLANTILLAS = [
    1 => ['nombre' => 'Decreto excepcional', 'oscura' => true, 'arco' => true,
        'cat' => [15.6, 18.4], 'title' => [18.8, 27.4, 15, 15], 'ill' => [29.4, 67.8, 19.5, 19.5], 'reward' => [74.2, 80.6, 16, 16], 'seal' => [84.6, 17]],
    2 => ['nombre' => 'Plano del artesano', 'oscura' => false, 'arco' => false,
        'cat' => [8.6, 11.2], 'title' => [12, 27.4, 14, 14], 'ill' => [29.8, 68.6, 19.4, 19.4], 'reward' => [71.8, 79.4, 16, 16], 'seal' => [86.4, 17]],
    3 => ['nombre' => 'Contrato de hierro', 'oscura' => true, 'arco' => false,
        'cat' => [11.4, 14.4], 'title' => [14.8, 21.2, 14, 14], 'ill' => [28, 67.8, 19.2, 19.2], 'reward' => [72.4, 79.4, 24.5, 24.5], 'seal' => [86.2, 16]],
    4 => ['nombre' => 'Pergamino de las brasas', 'oscura' => false, 'arco' => false,
        'cat' => [10.4, 13], 'title' => [13.4, 21.2, 16, 16], 'ill' => [29.4, 68.6, 21.8, 21.8], 'reward' => [73.4, 80.8, 18, 18], 'seal' => [87, 16]],
    5 => ['nombre' => 'Decreto ceremonial', 'oscura' => false, 'arco' => true,
        'cat' => [12.8, 15.4], 'title' => [15.8, 26.4, 16, 16], 'ill' => [29, 67.8, 19.5, 19.5], 'reward' => [74.2, 80.6, 18, 18], 'seal' => [83.6, 17]],
    6 => ['nombre' => 'Pergamino negro y oro', 'oscura' => true, 'arco' => true,
        'cat' => [16.8, 19.4], 'title' => [19.8, 29.2, 16, 16], 'ill' => [30.4, 68.4, 20.6, 20.6], 'reward' => [74.6, 81.6, 18, 18], 'seal' => [85.2, 16]],
];
const TABLON_PLANTILLA_PREDETERMINADA = 6;
const TABLON_PLANTILLA_RATIO = 800 / 1160;
const TABLON_EFECTOS = [
    'ninguno' => ['Sin efectos', '#e9b44c'],
    'oro' => ['Resplandor dorado', '#f0c060'],
    'brasas' => ['Brasas', '#ff8a2a'],
    'cenizas' => ['Cenizas', '#bdb3a6'],
    'arcano' => ['Partículas arcanas', '#8fb8ff'],
    'metal' => ['Brillo metálico', '#fff1c8'],
    'runas' => ['Runas luminosas', '#7fe0ff'],
];
/** Cómo se mezcla la ilustración con la plantilla. */
const TABLON_MEZCLAS = ['auto' => 'Automática', 'normal' => 'Normal', 'fundir' => 'Fundir con el papel', 'dorado' => 'Grabado dorado'];

/** Jugadores que no son personas (contenedores de la Banca). */
const TABLON_JUGADORES_OCULTOS = ['J011', 'J012', 'J013'];

function tablon_papel_url(int $papel, bool $roto): string
{
    $papel = isset(TABLON_PAPELES[$papel]) ? $papel : 1;
    $base = ($roto ? 'roto-' : 'papel-') . $papel;
    $dir = dirname(__DIR__) . '/tablon/papeles/';
    foreach (['webp', 'png', 'jpg'] as $ext) {
        if (is_file($dir . $base . '.' . $ext)) return favor_static('tablon/papeles/' . $base . '.' . $ext);
    }
    return favor_static('tablon/papeles/' . $base . '.webp');
}

/** Lista de papeles para el navegador. */
function tablon_papeles(): array
{
    $out = [];
    foreach (TABLON_PAPELES as $id => $p) {
        $out[] = ['id' => $id, 'name' => $p['nombre'], 'ratio' => round($p['ratio'], 4), 'box' => $p['texto'], 'scale' => $p['escala'],
            'brokenRatio' => round($p['roto'][0], 4), 'brokenBox' => $p['roto'][1],
            'img' => tablon_papel_url($id, false), 'broken' => tablon_papel_url($id, true)];
    }
    return $out;
}

/** Plantillas de carteles excepcionales para el navegador. */
function tablon_plantillas(): array
{
    $out = [];
    $dir = dirname(__DIR__) . '/tablon/excepcionales/';
    foreach (TABLON_PLANTILLAS as $id => $p) {
        $img = '';
        foreach (['webp', 'png'] as $ext) {
            if (is_file($dir . 'plantilla-' . $id . '.' . $ext)) { $img = favor_static('tablon/excepcionales/plantilla-' . $id . '.' . $ext); break; }
        }
        $out[] = ['id' => $id, 'name' => $p['nombre'], 'dark' => $p['oscura'], 'arch' => $p['arco'], 'img' => $img,
            'cat' => $p['cat'], 'title' => $p['title'], 'ill' => $p['ill'], 'reward' => $p['reward'], 'seal' => $p['seal']];
    }
    return $out;
}

/** ¿Ya se aplicó la migración 011 (columnas Categoria, Cartel y Escala)? Una consulta por petición. */
function tablon_excepcional_disponible(mysqli $db): bool
{
    static $cache = null;
    if ($cache !== null) return $cache;
    try {
        $res = $db->query("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='Mision' AND COLUMN_NAME IN ('Categoria','Cartel','Escala')");
        $cache = (int)$res->fetch_row()[0] === 3;
        $res->free();
    } catch (mysqli_sql_exception) {
        $cache = false;
    }
    return $cache;
}

/** Recompensas habituales en PO (FavorMeta tablon_recompensa_normal / _excepcional). */
function tablon_recompensas(mysqli $db): array
{
    $out = TABLON_RECOMPENSAS;
    try {
        $res = $db->query("SELECT Clave,Valor FROM FavorMeta WHERE Clave IN ('tablon_recompensa_normal','tablon_recompensa_excepcional')");
        while ($r = $res->fetch_row()) $out[substr((string)$r[0], strlen('tablon_recompensa_'))] = max(0, (int)$r[1]);
        $res->free();
    } catch (mysqli_sql_exception) {
        // Sin FavorMeta: valores de fábrica.
    }
    return $out;
}

function tablon_recompensas_guardar(mysqli $db, int $normal, int $excepcional): void
{
    $stmt = $db->prepare('INSERT INTO FavorMeta (Clave,Valor) VALUES (?,?) ON DUPLICATE KEY UPDATE Valor=VALUES(Valor)');
    foreach (['tablon_recompensa_normal' => $normal, 'tablon_recompensa_excepcional' => $excepcional] as $k => $v) {
        $v = (string)max(0, min(10000000, $v));
        $stmt->bind_param('ss', $k, $v);
        $stmt->execute();
    }
    $stmt->close();
}

/**
 * Datos del cartel excepcional, siempre completos y validados (sirve para lo
 * que llega del navegador y para lo guardado). Nunca confía en rutas o colores.
 */
function tablon_cartel_limpiar(array $in): array
{
    $str = static fn(string $k, int $max): string => mb_substr(trim((string)($in[$k] ?? '')), 0, $max, 'UTF-8');
    $num = static function (string $k, float $min, float $max, float $def) use ($in): float {
        $v = $in[$k] ?? null;
        return is_numeric($v) ? max($min, min($max, round((float)$v, 2))) : $def;
    };
    $int = static function (string $k, int $min, int $max) use ($in): ?int {
        $v = $in[$k] ?? null;
        if ($v === null || $v === '' || !is_numeric($v)) return null;
        return max($min, min($max, (int)$v));
    };
    $bool = static fn(string $k, bool $def): bool => array_key_exists($k, $in) ? filter_var($in[$k], FILTER_VALIDATE_BOOLEAN) : $def;
    $style = (int)($in['style'] ?? TABLON_PLANTILLA_PREDETERMINADA);
    $effect = (string)($in['effect'] ?? 'ninguno');
    if (!isset(TABLON_EFECTOS[$effect])) $effect = 'ninguno';
    $color = strtolower((string)($in['effectColor'] ?? ''));
    if (!preg_match('/^#[0-9a-f]{6}$/', $color)) $color = TABLON_EFECTOS[$effect][1];
    $blend = (string)($in['blend'] ?? 'auto');
    $min = $int('minPlayers', 1, 30);
    $max = $int('maxPlayers', 1, 30);
    if ($min !== null && $max !== null && $max < $min) [$min, $max] = [$max, $min];
    $art = tablon_imagen_valida((string)($in['art'] ?? ''));
    $own = tablon_imagen_valida((string)($in['own'] ?? ''));
    return [
        'mode' => ($in['mode'] ?? '') === 'propio' ? 'propio' : 'auto',
        'style' => isset(TABLON_PLANTILLAS[$style]) ? $style : TABLON_PLANTILLA_PREDETERMINADA,
        'requester' => $str('requester', 160),
        'destination' => $str('destination', 200),
        'minPlayers' => $min,
        'maxPlayers' => $max,
        'duration' => $str('duration', 80),
        'requirements' => $str('requirements', 4000),
        'warnings' => $str('warnings', 4000),
        'art' => $art,
        'artRatio' => $art !== '' ? $num('artRatio', 0.05, 20, 1) : 1.0,
        'artSize' => $num('artSize', 30, 250, 100),
        'artX' => $num('artX', -60, 60, 0),
        'artY' => $num('artY', -60, 60, 0),
        'blend' => isset(TABLON_MEZCLAS[$blend]) ? $blend : 'auto',
        'titleSize' => $num('titleSize', 50, 180, 100),
        'showReward' => $bool('showReward', true),
        'showCategory' => $bool('showCategory', true),
        'showSeal' => $bool('showSeal', true),
        'own' => $own,
        'ownRatio' => $own !== '' ? $num('ownRatio', 0.05, 20, 0.7) : 0.7,
        'effect' => $effect,
        'effectColor' => $color,
        'effectLevel' => (int)$num('effectLevel', 1, 3, 1),
    ];
}

/** Cartel guardado (JSON) → datos limpios + URLs de sus imágenes. */
function tablon_cartel_cargar(?string $json): array
{
    $data = json_decode((string)$json, true);
    $c = tablon_cartel_limpiar(is_array($data) ? $data : []);
    $c['artUrl'] = $c['art'] !== '' ? favor_asset_url($c['art']) : '';
    $c['ownUrl'] = $c['own'] !== '' ? favor_asset_url($c['own']) : '';
    // Modo propio sin imagen (borrada a mano): se muestra con la plantilla para no dejar un hueco.
    if ($c['mode'] === 'propio' && $c['own'] === '') $c['mode'] = 'auto';
    return $c;
}

/** Ancho (en % del tablón) y medio alto de un cartel excepcional, para elegir dónde clavarlo. */
function tablon_cartel_medidas(array $c, float $escala): array
{
    $ratio = $c['mode'] === 'propio' ? $c['ownRatio'] : TABLON_PLANTILLA_RATIO;
    $w = TABLON_EXC_ANCHO * $escala;
    return [$w, $w / max(0.05, $ratio) * 1.5 / 2];
}

/** Agrega las columnas del tablón a Mision (una sola vez). */
function tablon_ensure_schema(mysqli $db): void
{
    // Fase 1: la estructura la crea instalar/migraciones/001-esquema-inicial.php
    // (Panel del DM → Migraciones). Las visitas ya no crean ni alteran tablas.
}

/** Misiones clavadas en el tablón, con su grupo. */
function tablon_misiones(mysqli $db): array
{
    return tablon_cargar($db, 'EnTablon=1', 'Capa, ID');
}

/** Misiones que ya pasaron (terminadas o eliminadas), estén o no en el tablón. */
function tablon_historia(mysqli $db): array
{
    $states = "'" . implode("','", TABLON_TERMINADAS) . "'";
    return tablon_cargar($db, "Estado IN ($states)", 'COALESCE(Fecha, DATE(Actualizado)) DESC, ID DESC LIMIT 400');
}

/** $where y $order son texto fijo del código, nunca del navegador. */
function tablon_cargar(mysqli $db, string $where, string $order): array
{
    $missions = [];
    $exc = tablon_excepcional_disponible($db);
    $res = $db->query(
        'SELECT ID,Nombre,Fecha,Tipo,Estado,Descripcion,RecompensaGeneral,RecompensaCantidad,RecompensaMoneda,RecompensaModo,CreadoPor,Creado,Actualizado,EnTablon,Papel,Tamano,Letra,Tinta,PosX,PosY,Giro,Capa,Detalles,MotivoFin,Clase,Imagen,ImagenRatio,Estrellas'
        . ($exc ? ',Categoria,Cartel,Escala ' : ' ')
        . "FROM Mision WHERE $where ORDER BY $order"
    );
    while ($r = $res->fetch_assoc()) {
        $id = (int)$r['ID'];
        $hunt = $r['Clase'] === 'caza' && $r['Imagen'] !== '';
        $paper = (int)$r['Papel'];
        if (!isset(TABLON_PAPELES[$paper]) && !($hunt && $paper === 0)) $paper = 1;
        $missions[$id] = [
            'id' => $id,
            'name' => (string)$r['Nombre'],
            'date' => (string)($r['Fecha'] ?? ''),
            'type' => (string)$r['Tipo'],
            'state' => (string)$r['Estado'],
            'text' => (string)($r['Descripcion'] ?? ''),
            'reward' => (string)$r['RecompensaGeneral'],
            'rewardAmount' => $r['RecompensaCantidad'] !== null ? (int)$r['RecompensaCantidad'] : null,
            'rewardCoin' => (string)$r['RecompensaMoneda'],
            'rewardMode' => (string)$r['RecompensaModo'],
            'details' => (string)($r['Detalles'] ?? ''),
            'reason' => (string)$r['MotivoFin'],
            'createdBy' => (string)$r['CreadoPor'],
            'created' => (string)$r['Creado'],
            'updated' => (string)$r['Actualizado'],
            'onBoard' => (bool)$r['EnTablon'],
            'kind' => $hunt ? 'caza' : 'aviso',
            'image' => $hunt ? favor_asset_url((string)$r['Imagen']) : '',
            'imagePath' => $hunt ? (string)$r['Imagen'] : '',
            'imageRatio' => (float)$r['ImagenRatio'] ?: 1.0,
            'stars' => max(0, min(TABLON_MAX_ESTRELLAS, (int)$r['Estrellas'])),
            'paper' => $paper,
            'size' => isset(TABLON_TAMANOS[(int)$r['Tamano']]) ? (int)$r['Tamano'] : 2,
            'font' => isset(TABLON_LETRAS[(string)$r['Letra']]) ? (string)$r['Letra'] : 'pluma',
            'ink' => isset(TABLON_TINTAS[(string)$r['Tinta']]) ? (string)$r['Tinta'] : 'negra',
            'x' => (float)$r['PosX'],
            'y' => (float)$r['PosY'],
            'rot' => (float)$r['Giro'],
            'layer' => (int)$r['Capa'],
            'category' => 'normal',
            'party' => [],
        ];
        if ($exc && $r['Categoria'] === 'excepcional') {
            $missions[$id]['category'] = 'excepcional';
            $missions[$id]['poster'] = tablon_cartel_cargar($r['Cartel']);
            $missions[$id]['scale'] = max(TABLON_EXC_ESCALA[0], min(TABLON_EXC_ESCALA[1], (float)$r['Escala'] ?: 1.0));
        }
    }
    $res->free();
    if (!$missions) return [];

    $ids = implode(',', array_keys($missions));
    $ownerJoin = favor_esquema_version($db) >= 5 ? 'p.DuenoReal' : 'p.Jugador';
    $res = $db->query(
        'SELECT mp.MisionID,mp.PersonajeID,COALESCE(NULLIF(pp.NombreCompleto,\'\'),p.Nombre,mp.NombreSnapshot) AS Nombre,p.Nombre AS Corto,p.PortraitUrl,p.IconUrl,j.Nombre AS Jugador '
        . 'FROM MisionPersonaje mp LEFT JOIN Personaje p ON p.ID=mp.PersonajeID LEFT JOIN PersonajePerfil pp ON pp.ID=mp.PersonajeID LEFT JOIN Jugador j ON j.ID=' . $ownerJoin . ' '
        . "WHERE mp.MisionID IN ($ids) ORDER BY mp.MisionID, Nombre"
    );
    while ($r = $res->fetch_assoc()) {
        $missions[(int)$r['MisionID']]['party'][] = [
            'id' => (string)$r['PersonajeID'],
            'name' => (string)$r['Nombre'],
            'short' => (string)($r['Corto'] ?? $r['Nombre']),
            'player' => (string)($r['Jugador'] ?? ''),
            'portrait' => favor_thumb_url((string)(($r['PortraitUrl'] ?? '') ?: ($r['IconUrl'] ?? ''))),
        ];
    }
    $res->free();
    return array_values($missions);
}

/**
 * Guarda la imagen subida de una caza en media/cazas/ (WebP, con transparencia).
 * $destino 'cartel' = imágenes de misiones excepcionales en media/carteles/
 * (más grandes); $soloTransparente = cartel propio: solo PNG o WebP.
 */
function tablon_guardar_imagen(array $file, string $name, string $destino = 'caza', bool $soloTransparente = false): array
{
    $error = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($error === UPLOAD_ERR_NO_FILE) throw new RuntimeException('Elige una imagen.');
    if ($error === UPLOAD_ERR_INI_SIZE || $error === UPLOAD_ERR_FORM_SIZE) throw new RuntimeException('La imagen pesa demasiado para el servidor. Prueba con una más liviana.');
    if ($error !== UPLOAD_ERR_OK) throw new RuntimeException('No se pudo subir la imagen (código ' . $error . ').');
    $tmp = (string)($file['tmp_name'] ?? '');
    if ($tmp === '' || !is_uploaded_file($tmp)) throw new RuntimeException('La imagen no es válida.');
    if ((int)($file['size'] ?? 0) > 15 * 1024 * 1024) throw new RuntimeException('La imagen debe pesar menos de 15 MB.');
    $info = @getimagesize($tmp);
    $types = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
    if ($info === false || !isset($types[(string)$info['mime']])) throw new RuntimeException('Usa una imagen JPG, PNG o WebP.');
    if ($soloTransparente && $info['mime'] === 'image/jpeg') throw new RuntimeException('El cartel propio debe ser PNG o WebP (con transparencia).');
    if ((int)$info[0] < 16 || (int)$info[1] < 16 || (int)$info[0] > 12000 || (int)$info[1] > 12000) throw new RuntimeException('La imagen tiene una medida no válida.');

    $folder = $destino === 'cartel' ? TABLON_CARTELES_DIR : TABLON_CAZAS_DIR;
    [$maxW, $maxH] = $destino === 'cartel' ? [1400, 2000] : [1000, 1500];
    $dir = dirname(__DIR__) . '/' . $folder;
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) throw new RuntimeException('No pude crear la carpeta ' . $folder . '/.');
    if (!is_writable($dir)) throw new RuntimeException('La carpeta ' . $folder . '/ no tiene permiso de escritura.');

    $slug = strtolower((string)(function_exists('iconv') ? @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $name) : $name));
    $slug = trim((string)preg_replace('/[^a-z0-9]+/', '-', $slug), '-') ?: ($destino === 'cartel' ? 'cartel' : 'caza');
    $slug = substr($slug, 0, 40) . '-' . bin2hex(random_bytes(3));

    if (favor_image_gd_ready() && ($img = favor_image_open($tmp)) !== null) {
        $img = favor_image_fit($img, $maxW, $maxH);
        $w = imagesx($img);
        $h = imagesy($img);
        $rel = $folder . '/' . $slug . '.webp';
        if (!favor_image_save($img, dirname(__DIR__) . '/' . $rel, $destino === 'cartel' ? 90 : 86)) throw new RuntimeException('No pude guardar la imagen.');
        imagedestroy($img);
    } else {
        // Sin GD se guarda tal cual.
        [$w, $h] = [(int)$info[0], (int)$info[1]];
        $rel = $folder . '/' . $slug . '.' . $types[(string)$info['mime']];
        if (!@move_uploaded_file($tmp, dirname(__DIR__) . '/' . $rel)) throw new RuntimeException('No pude guardar la imagen.');
        @chmod(dirname(__DIR__) . '/' . $rel, 0644);
    }
    return ['path' => $rel, 'url' => favor_asset_url($rel), 'ratio' => round($w / max(1, $h), 4)];
}

/** Ruta de imagen que viene del navegador: solo archivos de media/cazas/ o media/carteles/ que existen. */
function tablon_imagen_valida(string $path): string
{
    $path = trim($path);
    if (!preg_match('#^media/(?:cazas|carteles)/[a-z0-9\-]+\.(?:webp|png|jpg)$#', $path)) return '';
    return is_file(dirname(__DIR__) . '/' . $path) ? $path : '';
}

/** Jugadores con sus personajes, para armar el grupo al iniciar una misión. */
function tablon_jugadores(mysqli $db): array
{
    $players = [];
    $res = $db->query('SELECT ID,Nombre,Emoji,IconBg,IconUrl FROM Jugador WHERE Activo=1 ORDER BY Orden, Nombre');
    while ($r = $res->fetch_assoc()) {
        if (in_array((string)$r['ID'], TABLON_JUGADORES_OCULTOS, true)) continue;
        $players[(string)$r['ID']] = [
            'id' => (string)$r['ID'],
            'name' => (string)$r['Nombre'],
            'emoji' => (string)$r['Emoji'],
            'bg' => (string)$r['IconBg'],
            'icon' => favor_asset_url(favor_asset_existing((string)$r['IconUrl'])),
            'characters' => [],
        ];
    }
    $res->free();

    $res = $db->query(
        "SELECT p.ID,p.Jugador,p.Nombre,COALESCE(NULLIF(pp.NombreCompleto,''),p.Nombre) AS NombreCompleto,p.PortraitUrl,p.IconUrl,pp.Clase,pp.Nivel,"
        . "COALESCE(NULLIF(pp.Estado,''),'Activo') AS Estado,COALESCE(NULLIF(pp.Categoria,''),'Personaje') AS Categoria "
        . 'FROM Personaje p LEFT JOIN PersonajePerfil pp ON pp.ID=p.ID WHERE ' . favor_personaje_sql_vigente($db, 'p') . ' ORDER BY COALESCE(p.Orden,9999), p.Nombre'
    );
    while ($r = $res->fetch_assoc()) {
        $pid = (string)$r['Jugador'];
        if (!isset($players[$pid]) || $r['Categoria'] === 'NPC') continue;
        $players[$pid]['characters'][] = [
            'id' => (string)$r['ID'],
            'name' => (string)$r['NombreCompleto'],
            'short' => (string)$r['Nombre'],
            'class' => trim((string)($r['Clase'] ?? '') . ($r['Nivel'] !== null ? ' · Nv ' . $r['Nivel'] : ''), ' ·'),
            'state' => (string)$r['Estado'],
            'portrait' => favor_thumb_url((string)(($r['PortraitUrl'] ?? '') ?: ($r['IconUrl'] ?? ''))),
        ];
    }
    $res->free();
    return array_values(array_filter($players, static fn(array $p): bool => $p['characters'] !== []));
}
