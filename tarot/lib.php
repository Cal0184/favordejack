<?php
declare(strict_types=1);

/*
 * Tarot de Per-Favore · almacén del servidor.
 *
 * Por qué archivos y no tablas: las migraciones de Bonfyr son lineales (se
 * aplican las de número mayor que la versión de la base). Hay migraciones
 * 007–011 en otros paquetes que aún no están en el servidor; una 012 subida
 * antes las dejaría saltadas para siempre. Por eso el Tarot no toca la base:
 * guarda un archivo por cuenta en admin/data/tarot/ (carpeta privada que ya
 * viaja en «Exportar todo» y ya tiene su regla de Nginx).
 *
 * Cada archivo es u<ID>.php y empieza con una línea PHP que corta la ejecución:
 * aunque una regla de Nginx fallara, abrirlo en el navegador no muestra nada.
 * Escritura con flock + archivo temporal + rename, como el resto de JSON vivos.
 */

const TAROT_MAX_LECTURAS = 400;          // por cuenta
const TAROT_MAX_LECTURA_BYTES = 120000;  // instantánea de una lectura
const TAROT_MAX_NOTAS = 4000;            // caracteres
const TAROT_MAX_PREGUNTA = 300;
const TAROT_ZONA = 'America/Santiago';
const TAROT_CABECERA = "<?php http_response_code(404); exit; ?>\n";

function tarot_dir(): string
{
    $dir = dirname(__DIR__) . '/admin/data/tarot';
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('No pude crear admin/data/tarot/. Revisa los permisos de admin/data/.');
    }
    return $dir;
}

/** Fecha de hoy en Bonfyr (America/Santiago), AAAA-MM-DD. */
function tarot_hoy(?int $ts = null): string
{
    $d = new DateTimeImmutable('@' . ($ts ?? time()));
    return $d->setTimezone(new DateTimeZone(TAROT_ZONA))->format('Y-m-d');
}

function tarot_vacio(): array
{
    return ['version' => 1, 'contador' => 0, 'lecturas' => [], 'dias' => []];
}

function tarot_leer_archivo(string $file): array
{
    if (!is_file($file)) return tarot_vacio();
    $raw = (string)file_get_contents($file);
    if (str_starts_with($raw, '<?php')) $raw = substr($raw, (int)strpos($raw, "\n") + 1);
    $data = json_decode($raw, true);
    if (!is_array($data)) throw new RuntimeException('El diario del Tarot está dañado; no se modificó nada.');
    return $data + tarot_vacio();
}

/** Lee el almacén de una cuenta (sin bloquear). */
function tarot_cargar(int $uid): array
{
    return tarot_leer_archivo(tarot_dir() . '/u' . $uid . '.php');
}

/**
 * Cambia el almacén de una cuenta bajo bloqueo exclusivo.
 * $cambio recibe el arreglo por referencia y devuelve lo que se responde.
 */
function tarot_modificar(int $uid, callable $cambio): mixed
{
    $dir = tarot_dir();
    $file = $dir . '/u' . $uid . '.php';
    $lock = fopen($dir . '/u' . $uid . '.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude bloquear el diario del Tarot.');
    try {
        if (!flock($lock, LOCK_EX)) throw new RuntimeException('No pude bloquear el diario del Tarot.');
        $data = tarot_leer_archivo($file);
        $resultado = $cambio($data);
        $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false) throw new RuntimeException('No pude preparar el diario para guardarlo.');
        $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
        if (file_put_contents($tmp, TAROT_CABECERA . $json, LOCK_EX) === false || !rename($tmp, $file)) {
            @unlink($tmp);
            throw new RuntimeException('No pude guardar el diario del Tarot.');
        }
        return $resultado;
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/** Texto limpio de longitud acotada. */
function tarot_texto(mixed $v, int $max): string
{
    $s = trim(str_replace("\0", '', (string)(is_scalar($v) ? $v : '')));
    return mb_substr($s, 0, $max, 'UTF-8');
}

/**
 * IDs de carta válidos: los 78 del catálogo (mazo/mazo.json), que es la fuente
 * de verdad. Ojo: hay IDs con «ñ» (mayores-09-el-ermitaño), por eso no se valida
 * con una expresión regular ASCII.
 */
function tarot_ids_validos(): array
{
    static $ids = null;
    if ($ids !== null) return $ids;
    $mazo = json_decode((string)@file_get_contents(__DIR__ . '/mazo/mazo.json'), true);
    $ids = [];
    foreach ((is_array($mazo['cartas'] ?? null) ? $mazo['cartas'] : []) as $c) {
        if (is_array($c) && is_string($c['id'] ?? null)) $ids[$c['id']] = true;
    }
    if (!$ids) throw new RuntimeException('No se pudo leer tarot/mazo/mazo.json.');
    return $ids;
}

function tarot_id_carta(mixed $v): string
{
    $s = (string)(is_scalar($v) ? $v : '');
    return isset(tarot_ids_validos()[$s]) ? $s : '';
}

/**
 * Valida la instantánea de una lectura que manda el navegador. Se guarda tal
 * cual (es lo que el jugador vio: cartas, orientación, arte e interpretación),
 * pero con campos conocidos, tipos correctos y tamaño acotado.
 */
function tarot_limpiar_lectura(mixed $in): array
{
    if (!is_array($in)) throw new InvalidArgumentException('La lectura no es válida.');
    $cartas = [];
    foreach (array_slice(is_array($in['cartas'] ?? null) ? $in['cartas'] : [], 0, 16) as $c) {
        if (!is_array($c)) continue;
        $id = tarot_id_carta($c['id'] ?? '');
        // Nunca se guarda una instantánea a medias: una carta desconocida invalida la lectura.
        if ($id === '') throw new InvalidArgumentException('La lectura tiene una carta que no está en el mazo.');
        $cartas[] = [
            'id' => $id,
            'nombre' => tarot_texto($c['nombre'] ?? '', 80),
            'invertida' => !empty($c['invertida']),
            'arte' => tarot_texto($c['arte'] ?? '', 160),
            'mini' => tarot_texto($c['mini'] ?? '', 160),
            'posicion' => tarot_texto($c['posicion'] ?? '', 80),
            'posicionId' => tarot_texto($c['posicionId'] ?? '', 40),
            'rol' => tarot_texto($c['rol'] ?? '', 20),
            'x' => is_numeric($c['x'] ?? null) ? (float)$c['x'] : 0.0,
            'y' => is_numeric($c['y'] ?? null) ? (float)$c['y'] : 0.0,
            'rot' => is_numeric($c['rot'] ?? null) ? (int)$c['rot'] : 0,
            'aclara' => tarot_texto($c['aclara'] ?? '', 40),
        ];
    }
    if (!$cartas) throw new InvalidArgumentException('La lectura no tiene cartas.');
    $interp = $in['interpretacion'] ?? null;
    $interpJson = is_array($interp) ? json_encode($interp, JSON_UNESCAPED_UNICODE) : '';
    if ($interpJson === false || strlen((string)$interpJson) > TAROT_MAX_LECTURA_BYTES) {
        throw new InvalidArgumentException('La interpretación es demasiado larga para guardarla.');
    }
    return [
        'tirada' => tarot_texto($in['tirada'] ?? '', 40),
        'tiradaNombre' => tarot_texto($in['tiradaNombre'] ?? '', 80),
        'pregunta' => tarot_texto($in['pregunta'] ?? '', TAROT_MAX_PREGUNTA),
        'etiquetas' => array_map(static fn($v) => tarot_texto($v, 60), array_slice(is_array($in['etiquetas'] ?? null) ? $in['etiquetas'] : [], 0, 4)),
        'mazo' => ($in['mazo'] ?? '') === 'mayores' ? 'mayores' : 'completo',
        'sinInterpretacion' => !empty($in['sinInterpretacion']),
        'cartas' => $cartas,
        'interpretacion' => is_array($interp) ? $interp : null,
        'motor' => tarot_texto($in['motor'] ?? '', 20),
        'fechaLectura' => tarot_texto($in['fechaLectura'] ?? '', 40),
    ];
}

/** Resumen para la lista del diario (sin la interpretación completa). */
function tarot_resumen(array $l): array
{
    return [
        'id' => $l['id'],
        'creada' => $l['creada'],
        'personaje' => $l['personaje'],
        'personajeNombre' => $l['personajeNombre'] ?? '',
        'tirada' => $l['datos']['tirada'] ?? '',
        'tiradaNombre' => $l['datos']['tiradaNombre'] ?? '',
        'pregunta' => $l['datos']['pregunta'] ?? '',
        'favorita' => !empty($l['favorita']),
        'notas' => mb_substr((string)($l['notas'] ?? ''), 0, 160, 'UTF-8'),
        'cartas' => array_map(static fn($c) => ['id' => $c['id'], 'nombre' => $c['nombre'], 'invertida' => $c['invertida'], 'mini' => $c['mini'], 'posicion' => $c['posicion']], $l['datos']['cartas'] ?? []),
    ];
}
