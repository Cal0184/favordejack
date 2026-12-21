<?php
declare(strict_types=1);

/*
 * Wikidot · biblioteca privada del DM.
 *
 * Cada entrada es un archivo JSON en wikidot/privado/<categoria>/<id>.json, escrito
 * por la web (dato vivo: nunca va en Git ni en un paquete; sí viaja en «Exportar todo»).
 * Solo el admin edita. Las cuentas activas leen únicamente las versiones compartidas. La carpeta se bloquea al
 * navegador con .htaccess (Apache) y con la regla de Nginx de COMO-SUBIR.md.
 */

const WD_PRIVADO = __DIR__ . '/privado';
const WD_CATEGORIAS = ['conjuros', 'clases', 'razas', 'trasfondos', 'dotes', 'objetos', 'monstruos', 'reglas', 'varios'];
/** Archivos públicos de data/ que no son una categoría: el índice de la consulta rápida. */
const WD_DATOS_EXTRA = ['indice'];
const WD_DATOS = __DIR__ . '/data';
/** Tamaño máximo de cada texto (original o traducción): 400 KB, de sobra para un capítulo. */
const WD_TEXTO_MAX = 400000;

function wd_id_valido(string $id): bool
{
    return (bool)preg_match('/^[a-z0-9][a-z0-9-]{0,119}$/', $id);
}

function wd_cat_valida(string $cat): bool
{
    return in_array($cat, WD_CATEGORIAS, true);
}

/** ¿Se puede pedir data/<nombre>.json por api.php? */
function wd_dato_publico(string $nombre): bool
{
    return wd_cat_valida($nombre) || in_array($nombre, WD_DATOS_EXTRA, true);
}

/**
 * Dirección de data/<nombre>.json con ?v=<fecha del archivo> (la misma que arma
 * includes/site.php para la consulta rápida, así el navegador lo descarga una sola vez).
 */
function wd_datos_url(string $nombre): string
{
    $t = @filemtime(WD_DATOS . '/' . $nombre . '.json');
    return 'api.php?datos=' . rawurlencode($nombre) . '&v=' . ($t !== false ? $t : '0');
}

function wd_slug(string $texto): string
{
    $t = iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $texto);
    $t = strtolower(is_string($t) ? $t : $texto);
    $t = trim((string)preg_replace('/[^a-z0-9]+/', '-', $t), '-');
    return substr($t, 0, 110) ?: 'entrada';
}

/** Crea la carpeta privada (y su .htaccess) si falta. */
function wd_privado_dir(string $sub = ''): string
{
    $dir = WD_PRIVADO . ($sub !== '' ? '/' . $sub : '');
    if (!is_dir($dir) && !@mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('No pude crear la carpeta wikidot/privado/. Revisa sus permisos en aaPanel (755, dueño www).');
    }
    $ht = WD_PRIVADO . '/.htaccess';
    if (!is_file($ht)) {
        @file_put_contents($ht, "Require all denied\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n");
    }
    return $dir;
}

function wd_ruta(string $cat, string $id): string
{
    if (!wd_cat_valida($cat) || !wd_id_valido($id)) throw new RuntimeException('Entrada no válida.');
    return WD_PRIVADO . '/' . $cat . '/' . $id . '.json';
}

function wd_leer(string $cat, string $id): ?array
{
    $ruta = wd_ruta($cat, $id);
    if (!is_file($ruta)) return null;
    $data = json_decode((string)file_get_contents($ruta), true);
    return is_array($data) ? $data : null;
}

/** Ejecuta $fn con el candado de la biblioteca (una escritura a la vez). */
function wd_con_candado(callable $fn): mixed
{
    wd_privado_dir();
    $lock = @fopen(WD_PRIVADO . '/.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude abrir el candado de la biblioteca. Revisa los permisos de wikidot/privado/.');
    try {
        flock($lock, LOCK_EX);
        return $fn();
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

function wd_escribir_json(string $ruta, array $data): void
{
    $json = json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT);
    $tmp = $ruta . '.' . bin2hex(random_bytes(4)) . '.tmp';
    if ($json === false || @file_put_contents($tmp, $json . "\n") === false || !@rename($tmp, $ruta)) {
        @unlink($tmp);
        throw new RuntimeException('No pude guardar la entrada. Revisa los permisos de wikidot/privado/.');
    }
}

function wd_texto(mixed $v, int $max = WD_TEXTO_MAX): string
{
    $t = str_replace(["\r\n", "\r"], "\n", (string)$v);
    $t = (string)preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $t);
    if (strlen($t) > $max) throw new RuntimeException('El texto es demasiado largo (máximo ' . intdiv($max, 1000) . ' KB por campo). Divídelo en varias entradas.');
    return $t;
}

function wd_linea(mixed $v, int $max = 200): string
{
    return mb_substr(trim((string)preg_replace('/\s+/u', ' ', (string)$v)), 0, $max, 'UTF-8');
}

/**
 * Guarda una entrada. Si $id viene vacío se crea una nueva con id a partir del nombre.
 * Devuelve la entrada guardada.
 */
function wd_guardar(string $cat, string $id, array $in, string $autor): array
{
    if (!wd_cat_valida($cat)) throw new RuntimeException('Categoría no válida.');
    $nombre = wd_linea($in['n'] ?? '', 160);
    if ($nombre === '') throw new RuntimeException('Escribe el nombre de la entrada.');
    $entrada = [
        'cat' => $cat,
        'n' => $nombre,
        'en' => wd_linea($in['en'] ?? '', 160),
        'grupo' => wd_linea($in['grupo'] ?? '', 80),
        'libro' => wd_linea($in['libro'] ?? '', 120),
        'pagina' => wd_linea($in['pagina'] ?? '', 20),
        'url' => '',
        'original' => wd_texto($in['original'] ?? ''),
        'traduccion' => wd_texto($in['traduccion'] ?? ''),
        'notas' => wd_texto($in['notas'] ?? '', 20000),
    ];
    $url = trim((string)($in['url'] ?? ''));
    if ($url !== '' && preg_match('~^https://dnd5e\.wikidot\.com/[A-Za-z0-9:_\-/#]*$~', $url)) $entrada['url'] = $url;

    return wd_con_candado(static function () use ($cat, $id, $entrada, $autor): array {
        wd_privado_dir($cat);
        if ($id === '') {
            $base = wd_slug($entrada['n']);
            $id = $base;
            for ($n = 2; is_file(wd_ruta($cat, $id)); $n++) $id = $base . '-' . $n;
        }
        $ruta = wd_ruta($cat, $id);
        $antes = is_file($ruta) ? (json_decode((string)file_get_contents($ruta), true) ?: []) : [];
        $entrada = ['id' => $id] + $entrada + [
            'creado' => $antes['creado'] ?? date('c'),
            'actualizado' => date('c'),
            'autor' => $autor,
            'importadaBonfyr' => wd_importada($antes),
        ];
        wd_escribir_json($ruta, $entrada);
        return $entrada;
    });
}

/** Mueve la entrada a la papelera (se puede recuperar a mano desde el administrador de archivos). */
function wd_borrar(string $cat, string $id): void
{
    wd_con_candado(static function () use ($cat, $id): void {
        $ruta = wd_ruta($cat, $id);
        if (!is_file($ruta)) throw new RuntimeException('Esa entrada ya no existe. Recarga la página.');
        $papelera = wd_privado_dir('_papelera');
        if (!@rename($ruta, $papelera . '/' . $cat . '--' . $id . '--' . date('Ymd-His') . '.json')) {
            throw new RuntimeException('No pude mover la entrada a la papelera.');
        }
    });
}

/** Lista liviana (sin los textos) de todas las entradas privadas. */
function wd_lista(bool $admin = true): array
{
    $out = [];
    if (!is_dir(WD_PRIVADO)) return $out;
    $acceso = wd_acceso();
    foreach (WD_CATEGORIAS as $cat) {
        foreach (glob(WD_PRIVADO . '/' . $cat . '/*.json') ?: [] as $archivo) {
            $e = json_decode((string)file_get_contents($archivo), true);
            if (!is_array($e) || !wd_id_valido((string)($e['id'] ?? ''))) continue;
            if (($e['cat'] ?? '') !== $cat || basename($archivo) !== $e['id'] . '.json') continue;
            $visible = wd_visible($e, $acceso);
            if (!$admin && !$visible) continue;
            $out[] = [
                'cat' => $cat, 'id' => $e['id'], 'n' => (string)($e['n'] ?? ''), 'en' => (string)($e['en'] ?? ''),
                'grupo' => (string)($e['grupo'] ?? ''), 'libro' => (string)($e['libro'] ?? ''), 'pagina' => (string)($e['pagina'] ?? ''),
                'traducida' => trim((string)($e['traduccion'] ?? '')) !== '', 'actualizado' => (string)($e['actualizado'] ?? ''),
                'compartida' => $visible,
                'importada' => $admin && wd_importada($e),
            ];
        }
    }
    usort($out, static fn(array $a, array $b): int => strcmp($a['cat'], $b['cat']) ?: strnatcasecmp($a['n'], $b['n']));
    return $out;
}


// El manifiesto se mantiene fuera del ZIP de importación. Un cambio de contenido
// invalida el permiso previo. Las notas y el autor nunca forman parte de la vista.
const WD_ACCESO = WD_PRIVADO . '/_lectura.json';

function wd_acceso(): array
{
    if (!is_file(WD_ACCESO)) return [];
    $m = json_decode((string)@file_get_contents(WD_ACCESO), true);
    return is_array($m) ? $m : ['_cerrada' => true];
}

function wd_ficha_lector(array $e): array
{
    $out = [];
    foreach (['cat','id','n','en','grupo','libro','pagina','original','traduccion'] as $k) {
        $out[$k] = is_string($e[$k] ?? null) ? $e[$k] : '';
    }
    return $out;
}

function wd_version(array $e): string
{
    return hash('sha256', json_encode(wd_ficha_lector($e), JSON_THROW_ON_ERROR) . '|' . ($e['creado'] ?? ''));
}

function wd_visible(array $e, array $m): bool
{
    $clave = $e['cat'] . '/' . $e['id'];
    if (array_key_exists($clave, $m)) return $m[$clave] === wd_version($e);
    return empty($m['_cerrada']) && wd_importada($e);
}

function wd_importada(array $e): bool
{
    return ($e['importadaBonfyr'] ?? false) === true || (str_starts_with((string)($e['notas'] ?? ''), 'Importado con Biblioteca D&D ')
        && str_starts_with((string)($e['autor'] ?? ''), 'Biblioteca D&D'));
}

function wd_publicar(string $modo, string $cat, string $id): int
{
    return wd_con_candado(static function () use ($modo, $cat, $id): int {
        $m = wd_acceso();
        if ($modo === 'retirar-todo') {
            $m = ['_cerrada' => true];
        } elseif ($modo === 'importadas') {
            unset($m['_cerrada']);
            foreach (array_keys($m) as $clave) {
                $partes = explode('/', (string)$clave, 2);
                if (count($partes) !== 2 || !wd_cat_valida($partes[0]) || !wd_id_valido($partes[1])) continue;
                $e = wd_leer(...$partes);
                if ($e && wd_importada($e)) unset($m[$clave]);
            }
        } elseif ($modo === 'compartir' || $modo === 'retirar') {
            $e = wd_leer($cat, $id);
            if (!$e || ($e['id'] ?? '') !== $id || ($e['cat'] ?? '') !== $cat) throw new RuntimeException('Ficha no disponible.');
            if ($modo === 'compartir' && wd_importada($e) && empty($m['_cerrada'])) unset($m[$cat . '/' . $id]);
            elseif ($modo === 'compartir') $m[$cat . '/' . $id] = wd_version($e);
            else $m[$cat . '/' . $id] = false;
        } else {
            throw new RuntimeException('Acción no válida.');
        }
        wd_escribir_json(WD_ACCESO, $m);
        return count(wd_lista(false));
    });
}
