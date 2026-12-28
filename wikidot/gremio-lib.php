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
/**
 * Datos de lista de un conjuro o un objeto, leídos de las primeras líneas de su texto original
 * («*3rd-level evocation (ritual)*», «*Wondrous item, rare (requires attunement)*») y de la
 * traducción (tiempo, alcance, duración). Así las fichas entran en las tablas de Conjuros y de
 * Objetos mágicos con sus filtros. Si no se reconoce, no devuelve nada (la ficha va a «Listas»).
 */
function wd_meta(array $e): array
{
    $cat = (string)($e['cat'] ?? '');
    $o = (string)($e['original'] ?? '');
    $t = (string)($e['traduccion'] ?? '');
    $cabeza = implode("\n", array_slice(preg_split('/\R/', $o) ?: [], 0, 8));
    if ($cat === 'conjuros') {
        $esc = ['abjuration' => 'Abjuración', 'conjuration' => 'Conjuración', 'divination' => 'Adivinación', 'enchantment' => 'Encantamiento',
            'evocation' => 'Evocación', 'illusion' => 'Ilusión', 'necromancy' => 'Nigromancia', 'transmutation' => 'Transmutación'];
        if (preg_match('/^\*\s*(\d)(?:st|nd|rd|th)-level\s+([a-z]+)(.*?)\*\s*$/mi', $cabeza, $m)) { $nivel = (int)$m[1]; $e1 = strtolower($m[2]); $resto = $m[3]; }
        elseif (preg_match('/^\*\s*([a-z]+)\s+cantrip(.*?)\*\s*$/mi', $cabeza, $m)) { $nivel = 0; $e1 = strtolower($m[1]); $resto = $m[2]; }
        else return [];
        if (!isset($esc[$e1])) return [];
        $campo = static function (string $etq) use ($t): string {
            return preg_match('/\*\*' . $etq . ':?\*\*:?\s*(.+)$/miu', $t, $m) ? trim(rtrim(trim($m[1]), '.')) : '';
        };
        $clases = [];
        $mapa = ['artificer' => 'Artífice', 'bard' => 'Bardo', 'cleric' => 'Clérigo', 'druid' => 'Druida', 'paladin' => 'Paladín', 'ranger' => 'Explorador',
            'sorcerer' => 'Hechicero', 'warlock' => 'Brujo', 'wizard' => 'Mago'];
        if (preg_match('/Spell Lists\.?\**\.?\s*(.+)$/mi', $o, $m)) {
            foreach (preg_split('/\s*,\s*/', strtolower(preg_replace('/\[([^\]]*)\]\([^)]*\)/', '$1', $m[1]))) as $c) {
                $c = trim(preg_replace('/\s*\(.*$/', '', $c), " .*");
                if (isset($mapa[$c])) $clases[] = $mapa[$c];
            }
        }
        return ['meta' => [
            'nivel' => $nivel, 'escuela' => $esc[$e1], 'ritual' => stripos($resto, 'ritual') !== false,
            'conc' => (bool)preg_match('/\*\*Duration:?\*\*:?\s*Concentration/i', $o),
            'tiempo' => $campo('Tiempo de lanzamiento'), 'alcance' => $campo('Alcance'), 'duracion' => $campo('Duración'),
            'comp' => $campo('Componentes'), 'clases' => array_values(array_unique($clases)),
        ]];
    }
    if ($cat === 'razas') {
        // Tarjeta de la raza: la primera frase de su descripción y cuántas subrazas trae («### …»).
        $resumen = '';
        foreach (preg_split('/\R/', $t) ?: [] as $linea) {
            $l = trim($linea);
            if ($l === '' || $l[0] === '#' || $l[0] === '|' || $l[0] === '-' || stripos($l, 'Fuente:') === 0 || stripos($l, 'Source:') === 0) continue;
            $l = trim(preg_replace(['/\[([^\]]*)\]\([^)]*\)/', '/[*_]+/'], ['$1', ''], $l));
            if (mb_strlen($l) < 25 || preg_match('/^(Fuente|Source)\s*:/i', $l)) continue;
            $resumen = preg_match('/^(.{40,}?[.!?])(\s|$)/u', $l, $m) ? $m[1] : $l;
            if (mb_strlen($resumen) > 170) $resumen = rtrim(mb_substr($resumen, 0, 165), " ,;:") . '…';
            break;
        }
        return ['meta' => ['resumen' => $resumen, 'subrazas' => preg_match_all('/^###\s+\S/m', $t)]];
    }
    if ($cat === 'objetos') {
        $tipos = ['wondrous item' => 'Objeto maravilloso', 'weapon' => 'Arma', 'armor' => 'Armadura', 'shield' => 'Armadura', 'ring' => 'Anillo',
            'potion' => 'Poción', 'scroll' => 'Pergamino', 'staff' => 'Bastón', 'wand' => 'Varita', 'rod' => 'Cetro', 'ammunition' => 'Munición'];
        $tipo = ''; $l = '';
        // La línea de tipo suele ir en cursiva («*Ring, rare*»); en algunas fichas va sin ella.
        foreach (preg_split('/\R/', $cabeza) ?: [] as $linea) {
            $c = strtolower(trim($linea, " *_\t"));
            if (!preg_match('/^[a-z ]+(\(|,)/', $c)) continue;
            foreach ($tipos as $k => $v) if (str_starts_with($c, $k)) { $tipo = $v; $l = $c; break 2; }
        }
        if ($tipo === '') return [];
        $rarezas = ['very rare' => 'Muy raro', 'uncommon' => 'Poco común', 'common' => 'Común', 'rare' => 'Raro', 'legendary' => 'Legendario',
            'artifact' => 'Artefacto', 'varies' => 'Variable', 'unique' => 'Único'];
        $rareza = '';
        foreach ($rarezas as $k => $v) if (str_contains($l, $k)) { $rareza = $v; break; }
        return ['meta' => ['tipo' => $tipo, 'rareza' => $rareza ?: 'Variable', 'sintonia' => str_contains($l, 'attunement')]];
    }
    return [];
}

function wd_lista(bool $admin = true, int $uid = 0): array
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
            if (!$admin && !wd_llave_abierta(wd_grupo_llave($e), $uid)) continue;
            $out[] = [
                'cat' => $cat, 'id' => $e['id'], 'n' => (string)($e['n'] ?? ''), 'en' => (string)($e['en'] ?? ''),
                'grupo' => (string)($e['grupo'] ?? ''), 'libro' => (string)($e['libro'] ?? ''), 'pagina' => (string)($e['pagina'] ?? ''),
                'traducida' => trim((string)($e['traduccion'] ?? '')) !== '', 'actualizado' => (string)($e['actualizado'] ?? ''),
                'compartida' => $visible,
                'importada' => $admin && wd_importada($e),
            ] + wd_meta($e);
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


/*
 * Fichas bajo llave (el Místico). Aunque estén compartidas, un jugador solo las lee si el DM
 * le dio permiso a su cuenta. Las solicitudes y los permisos viven en privado/_llaves.json
 * (dato vivo, junto a las fichas):
 *   { "mistico": { "permitidos": { "<id>": {"n": "…", "fecha": "…"} }, "solicitudes": { … } } }
 */
const WD_LLAVES = WD_PRIVADO . '/_llaves.json';
/** Grupo bajo llave → nombre y prefijo de las fichas de clases que encierra. */
const WD_BAJO_LLAVE = ['mistico' => ['n' => 'Místico (UA)', 'prefijo' => 'mystic']];

function wd_grupo_llave(array $e): ?string
{
    if (($e['cat'] ?? '') !== 'clases') return null;
    $id = (string)($e['id'] ?? '');
    foreach (WD_BAJO_LLAVE as $g => $info) {
        if ($id === $info['prefijo'] || str_starts_with($id, $info['prefijo'] . '-')) return $g;
    }
    return null;
}

function wd_llaves(): array
{
    if (!is_file(WD_LLAVES)) return [];
    $m = json_decode((string)@file_get_contents(WD_LLAVES), true);
    return is_array($m) ? $m : [];
}

/** ¿Puede la cuenta $uid leer las fichas del grupo $g? (null = la ficha no está bajo llave). */
function wd_llave_abierta(?string $g, int $uid): bool
{
    if ($g === null) return true;
    return $uid > 0 && isset(wd_llaves()[$g]['permitidos'][(string)$uid]);
}

function wd_llave_grupo_valido(string $g): void
{
    if (!isset(WD_BAJO_LLAVE[$g])) throw new RuntimeException('Sección no válida.');
}

/** Estado para el jugador: abierta, pedida (esperando al DM), rechazada (la última vez) o nada. */
function wd_llave_estado(string $g, int $uid): array
{
    wd_llave_grupo_valido($g);
    $m = wd_llaves()[$g] ?? [];
    $k = (string)$uid;
    return ['abierta' => isset($m['permitidos'][$k]), 'pedida' => isset($m['solicitudes'][$k]),
        'rechazada' => isset($m['rechazadas'][$k]) ? (string)($m['rechazadas'][$k]['fecha'] ?? '') : ''];
}

function wd_llave_pedir(string $g, int $uid, string $nombre): array
{
    wd_llave_grupo_valido($g);
    if ($uid <= 0) throw new RuntimeException('Inicia sesión para pedir acceso.');
    return wd_con_candado(static function () use ($g, $uid, $nombre): array {
        $m = wd_llaves();
        if (!isset($m[$g]['permitidos'][(string)$uid])) {
            $m[$g]['solicitudes'][(string)$uid] = ['n' => wd_linea($nombre, 80), 'fecha' => date('c')];
            unset($m[$g]['rechazadas'][(string)$uid]); // una nueva solicitud deja atrás el rechazo
            wd_llaves_guardar($m);
        }
        return wd_llave_estado($g, $uid);
    });
}

/** Guarda _llaves.json sin listas vacías (así cada lista sigue siendo un objeto {id: …}). */
function wd_llaves_guardar(array $m): void
{
    foreach ($m as $g => $partes) {
        foreach (['solicitudes', 'permitidos', 'rechazadas'] as $k) if (empty($m[$g][$k])) unset($m[$g][$k]);
        if (empty($m[$g])) unset($m[$g]);
    }
    wd_escribir_json(WD_LLAVES, $m);
}

/** Admin: permitir o rechazar una solicitud, o quitar un permiso ya dado. */
function wd_llave_resolver(string $g, int $uid, string $modo): array
{
    wd_llave_grupo_valido($g);
    if ($uid <= 0 || !in_array($modo, ['permitir', 'rechazar', 'quitar'], true)) throw new RuntimeException('Acción no válida.');
    return wd_con_candado(static function () use ($g, $uid, $modo): array {
        $m = wd_llaves();
        $k = (string)$uid;
        $sol = $m[$g]['solicitudes'][$k] ?? null;
        unset($m[$g]['solicitudes'][$k]);
        if ($modo === 'permitir') {
            if (!$sol) throw new RuntimeException('Esa solicitud ya no existe.');
            $m[$g]['permitidos'][$k] = ['n' => (string)($sol['n'] ?? ''), 'fecha' => date('c')];
            unset($m[$g]['rechazadas'][$k]);
        } elseif ($modo === 'rechazar') {
            // Se recuerda el rechazo para que el jugador lo vea (y pueda volver a pedirlo).
            if ($sol) $m[$g]['rechazadas'][$k] = ['n' => (string)($sol['n'] ?? ''), 'fecha' => date('c')];
        } elseif ($modo === 'quitar') {
            unset($m[$g]['permitidos'][$k]);
        }
        wd_llaves_guardar($m);
        return wd_llaves_admin($g, $m);
    });
}

/** Admin: solicitudes pendientes y cuentas con permiso, ordenadas por fecha. */
function wd_llaves_admin(string $g, ?array $m = null): array
{
    wd_llave_grupo_valido($g);
    $m = ($m ?? wd_llaves())[$g] ?? [];
    $lista = static function (array $xs): array {
        $out = [];
        foreach ($xs as $id => $x) $out[] = ['id' => (int)$id, 'n' => (string)($x['n'] ?? ''), 'fecha' => (string)($x['fecha'] ?? '')];
        usort($out, static fn(array $a, array $b): int => strcmp($a['fecha'], $b['fecha']));
        return $out;
    };
    return ['solicitudes' => $lista($m['solicitudes'] ?? []), 'permitidos' => $lista($m['permitidos'] ?? [])];
}

