<?php
declare(strict_types=1);

/*
 * Diarios de personaje (Inventario → pestaña «Diarios»).
 *
 * - Tablas: PersonajeDiario y PersonajeDiarioEntrada (migración 007).
 * - Permisos: escribir = favor_personaje_puede_editar() (dueño del personaje o DM).
 *   Leer un diario privado = lo mismo; un diario público lo lee cualquiera que
 *   pueda ver el inventario.
 * - El contenido llega como HTML del editor y se guarda SANEADO (lista blanca de
 *   etiquetas y clases). Lo que sale de aquí ya es seguro para innerHTML.
 * - Imágenes: se recodifican a WebP (máx. 1600 px) en media/diarios/<personaje>/
 *   con nombre aleatorio. media/diarios/ es dato vivo (no va en Git ni en paquetes).
 * - Borrar = marcar «Borrado» (recuperable desde la base), nunca DELETE.
 */

require_once __DIR__ . '/personaje.php';
require_once __DIR__ . '/esquema.php';

const FAVOR_DIARIO_MEDIA = 'media/diarios';
const FAVOR_DIARIO_IMAGEN_MAX = 1600;
const FAVOR_DIARIO_IMAGEN_BYTES = 8 * 1024 * 1024;
const FAVOR_DIARIO_CONTENIDO_MAX = 200000;
const FAVOR_DIARIO_COLORES = ['cuero', 'vino', 'noche', 'bosque', 'ceniza', 'oro'];
const FAVOR_DIARIO_MAX_POR_PERSONAJE = 30;
const FAVOR_DIARIO_MAX_PAGINAS = 500;

/** ¿Está aplicada la migración 007? Sin ella los diarios se muestran como «pendientes». */
function favor_diarios_listos(mysqli $db): bool
{
    return favor_esquema_version($db) >= 7 || favor_mig_tabla_existe($db, 'PersonajeDiarioEntrada');
}

function favor_diario_q(mysqli $db, string $sql, string $types = '', array $params = []): mysqli_stmt
{
    $st = $db->prepare($sql);
    if ($types !== '') $st->bind_param($types, ...$params);
    $st->execute();
    return $st;
}

function favor_diario_payload(array $r, int $paginas = 0): array
{
    return [
        'id' => (int)$r['ID'],
        'title' => (string)$r['Titulo'],
        'color' => (string)$r['Color'],
        'visibility' => (string)$r['Visibilidad'] === 'publico' ? 'publico' : 'privado',
        'pages' => $paginas,
        'updated' => (string)$r['Actualizado'],
    ];
}

function favor_diario_entrada_payload(array $r): array
{
    return [
        'id' => (int)$r['ID'],
        'diaryId' => (int)$r['DiarioID'],
        'title' => (string)$r['Titulo'],
        'date' => (string)$r['FechaJuego'],
        'html' => (string)$r['Contenido'],
        'author' => (string)($r['EditadoPor'] ?: $r['CreadoPor']),
        'updated' => (string)$r['Actualizado'],
    ];
}

/** Diarios visibles de un personaje (con su número de páginas). */
function favor_diarios_lista(mysqli $db, string $personajeId, bool $puedeEditar): array
{
    $sql = 'SELECT d.*, (SELECT COUNT(*) FROM PersonajeDiarioEntrada e WHERE e.DiarioID=d.ID AND e.Borrado IS NULL) AS Paginas '
        . 'FROM PersonajeDiario d WHERE d.PersonajeID=? AND d.Borrado IS NULL'
        . ($puedeEditar ? '' : " AND d.Visibilidad='publico'")
        . ' ORDER BY d.Orden, d.ID';
    $st = favor_diario_q($db, $sql, 's', [$personajeId]);
    $res = $st->get_result();
    $out = [];
    while ($r = $res->fetch_assoc()) $out[] = favor_diario_payload($r, (int)$r['Paginas']);
    $st->close();
    return $out;
}

/** Un diario del personaje (o null si no existe, está borrado o no se puede leer). */
function favor_diario_fila(mysqli $db, string $personajeId, int $diarioId, bool $puedeEditar): ?array
{
    $st = favor_diario_q($db, 'SELECT * FROM PersonajeDiario WHERE ID=? AND PersonajeID=? AND Borrado IS NULL LIMIT 1', 'is', [$diarioId, $personajeId]);
    $r = $st->get_result()->fetch_assoc() ?: null;
    $st->close();
    if (!$r) return null;
    if (!$puedeEditar && (string)$r['Visibilidad'] !== 'publico') return null;
    return $r;
}

function favor_diario_entradas(mysqli $db, int $diarioId): array
{
    $st = favor_diario_q($db, 'SELECT * FROM PersonajeDiarioEntrada WHERE DiarioID=? AND Borrado IS NULL ORDER BY Orden, ID', 'i', [$diarioId]);
    $res = $st->get_result();
    $out = [];
    while ($r = $res->fetch_assoc()) $out[] = favor_diario_entrada_payload($r);
    $st->close();
    return $out;
}

function favor_diario_texto(string $valor, int $max): string
{
    $valor = trim(preg_replace('/\s+/u', ' ', $valor) ?? '');
    return mb_substr($valor, 0, $max, 'UTF-8');
}

/** Crea o actualiza un diario. Devuelve su ID. */
function favor_diario_guardar(mysqli $db, string $personajeId, int $diarioId, array $datos, string $autor): int
{
    $titulo = favor_diario_texto((string)($datos['title'] ?? ''), 160);
    if ($titulo === '') throw new InvalidArgumentException('El diario necesita un título.');
    $color = in_array((string)($datos['color'] ?? ''), FAVOR_DIARIO_COLORES, true) ? (string)$datos['color'] : 'cuero';
    $vis = (string)($datos['visibility'] ?? '') === 'publico' ? 'publico' : 'privado';

    if ($diarioId > 0) {
        if (!favor_diario_fila($db, $personajeId, $diarioId, true)) throw new DomainException('Ese diario ya no existe.');
        favor_diario_q($db, 'UPDATE PersonajeDiario SET Titulo=?, Color=?, Visibilidad=? WHERE ID=? AND PersonajeID=?', 'sssis', [$titulo, $color, $vis, $diarioId, $personajeId])->close();
        return $diarioId;
    }
    $st = favor_diario_q($db, 'SELECT COUNT(*) FROM PersonajeDiario WHERE PersonajeID=? AND Borrado IS NULL', 's', [$personajeId]);
    $total = (int)$st->get_result()->fetch_row()[0];
    $st->close();
    if ($total >= FAVOR_DIARIO_MAX_POR_PERSONAJE) throw new DomainException('Este personaje ya tiene ' . FAVOR_DIARIO_MAX_POR_PERSONAJE . ' diarios.');
    $orden = $total + 1;
    $autor = mb_substr($autor, 0, 100, 'UTF-8');
    $st = favor_diario_q($db, 'INSERT INTO PersonajeDiario (PersonajeID, Titulo, Color, Visibilidad, Orden, CreadoPor) VALUES (?,?,?,?,?,?)', 'ssssis', [$personajeId, $titulo, $color, $vis, $orden, $autor]);
    $id = (int)$db->insert_id;
    $st->close();
    return $id;
}

/** Marca un diario como borrado (y sus páginas quedan dentro, recuperables). */
function favor_diario_borrar(mysqli $db, string $personajeId, int $diarioId): void
{
    $st = favor_diario_q($db, 'UPDATE PersonajeDiario SET Borrado=NOW() WHERE ID=? AND PersonajeID=? AND Borrado IS NULL', 'is', [$diarioId, $personajeId]);
    $n = $st->affected_rows;
    $st->close();
    if ($n < 1) throw new DomainException('Ese diario ya no existe.');
}

/** Crea o actualiza una página. Devuelve la fila guardada. */
function favor_diario_entrada_guardar(mysqli $db, int $diarioId, int $entradaId, array $datos, string $autor): array
{
    $titulo = favor_diario_texto((string)($datos['title'] ?? ''), 200);
    $fecha = favor_diario_texto((string)($datos['date'] ?? ''), 80);
    $html = (string)($datos['html'] ?? '');
    if (strlen($html) > FAVOR_DIARIO_CONTENIDO_MAX) throw new InvalidArgumentException('La página es demasiado larga. Divídela en dos.');
    $html = favor_diario_sanear($html);
    $autor = mb_substr($autor, 0, 100, 'UTF-8');
    if ($titulo === '') $titulo = 'Sin título';

    if ($entradaId > 0) {
        $st = favor_diario_q($db, 'UPDATE PersonajeDiarioEntrada SET Titulo=?, FechaJuego=?, Contenido=?, EditadoPor=? WHERE ID=? AND DiarioID=? AND Borrado IS NULL', 'ssssii', [$titulo, $fecha, $html, $autor, $entradaId, $diarioId]);
        $st->close();
        $id = $entradaId;
    } else {
        $st = favor_diario_q($db, 'SELECT COUNT(*), COALESCE(MAX(Orden),0) FROM PersonajeDiarioEntrada WHERE DiarioID=? AND Borrado IS NULL', 'i', [$diarioId]);
        [$total, $max] = array_map('intval', $st->get_result()->fetch_row());
        $st->close();
        if ($total >= FAVOR_DIARIO_MAX_PAGINAS) throw new DomainException('Este diario ya está lleno (' . FAVOR_DIARIO_MAX_PAGINAS . ' páginas). Empieza uno nuevo.');
        $orden = $max + 1;
        $st = favor_diario_q($db, 'INSERT INTO PersonajeDiarioEntrada (DiarioID, Titulo, FechaJuego, Contenido, Orden, CreadoPor) VALUES (?,?,?,?,?,?)', 'isssis', [$diarioId, $titulo, $fecha, $html, $orden, $autor]);
        $id = (int)$db->insert_id;
        $st->close();
    }
    // Tocar el diario para que «actualizado» refleje la última página escrita.
    favor_diario_q($db, 'UPDATE PersonajeDiario SET Actualizado=NOW() WHERE ID=?', 'i', [$diarioId])->close();
    $st = favor_diario_q($db, 'SELECT * FROM PersonajeDiarioEntrada WHERE ID=? AND DiarioID=? AND Borrado IS NULL LIMIT 1', 'ii', [$id, $diarioId]);
    $r = $st->get_result()->fetch_assoc();
    $st->close();
    if (!$r) throw new DomainException('Esa página ya no existe.');
    return favor_diario_entrada_payload($r);
}

function favor_diario_entrada_borrar(mysqli $db, int $diarioId, int $entradaId): void
{
    $st = favor_diario_q($db, 'UPDATE PersonajeDiarioEntrada SET Borrado=NOW() WHERE ID=? AND DiarioID=? AND Borrado IS NULL', 'ii', [$entradaId, $diarioId]);
    $n = $st->affected_rows;
    $st->close();
    if ($n < 1) throw new DomainException('Esa página ya no existe.');
}

/** Cambia el orden de las páginas (lista de IDs en el orden nuevo). */
function favor_diario_entradas_ordenar(mysqli $db, int $diarioId, array $ids): void
{
    $orden = 1;
    $st = $db->prepare('UPDATE PersonajeDiarioEntrada SET Orden=? WHERE ID=? AND DiarioID=? AND Borrado IS NULL');
    foreach (array_slice($ids, 0, FAVOR_DIARIO_MAX_PAGINAS) as $id) {
        $id = (int)$id;
        if ($id < 1) continue;
        $st->bind_param('iii', $orden, $id, $diarioId);
        $st->execute();
        $orden++;
    }
    $st->close();
}

/* ------------------------------------------------------------------ */
/* Saneado del contenido (lista blanca)                                */
/* ------------------------------------------------------------------ */

/** Ruta pública válida de una imagen de diario (o URL https externa). '' si no vale. */
function favor_diario_imagen_valida(string $src): string
{
    $src = trim($src);
    $base = favor_base_path();
    if ($base !== '/' && str_starts_with($src, $base)) $src = substr($src, strlen($base));
    $src = ltrim($src, '/');
    if (preg_match('#^media/diarios/[a-z0-9\-]{1,100}/[a-f0-9]{24}\.webp$#', $src)) return $src;
    if (preg_match('#^https://[^\s"\'<>]{4,490}$#i', $src)) return $src;
    return '';
}

function favor_diario_sanear(string $html): string
{
    $html = trim($html);
    if ($html === '') return '';
    $permitidas = [
        'p' => 'p', 'div' => 'p', 'br' => 'br', 'h1' => 'h2', 'h2' => 'h2', 'h3' => 'h3', 'h4' => 'h3',
        'strong' => 'strong', 'b' => 'strong', 'em' => 'em', 'i' => 'em', 'u' => 'u', 's' => 's', 'strike' => 's',
        'ul' => 'ul', 'ol' => 'ol', 'li' => 'li', 'blockquote' => 'blockquote', 'hr' => 'hr',
        'figure' => 'figure', 'figcaption' => 'figcaption', 'img' => 'img', 'span' => 'span',
    ];
    $clases = ['tinta-roja', 'tinta-azul', 'tinta-dorada', 'tinta-sepia', 'al-centro', 'al-derecha',
        'img-pequena', 'img-media', 'img-completa', 'nota-margen', 'diario-figura'];
    $eliminar = ['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'button', 'textarea', 'select', 'link', 'meta', 'template', 'noscript', 'head', 'title'];

    $doc = new DOMDocument('1.0', 'UTF-8');
    $prev = libxml_use_internal_errors(true);
    $doc->loadHTML('<?xml encoding="UTF-8"><div id="raiz">' . $html . '</div>', LIBXML_HTML_NOIMPLIED | LIBXML_HTML_NODEFDTD | LIBXML_NONET);
    libxml_clear_errors();
    libxml_use_internal_errors($prev);
    $raiz = $doc->getElementById('raiz');
    if (!$raiz) return '';

    $salida = new DOMDocument('1.0', 'UTF-8');
    $contenedor = $salida->createElement('div');
    $salida->appendChild($contenedor);

    $copiar = static function (DOMNode $origen, DOMNode $destino) use (&$copiar, $salida, $permitidas, $clases, $eliminar): void {
        foreach ($origen->childNodes as $n) {
            if ($n instanceof DOMText) {
                $destino->appendChild($salida->createTextNode($n->nodeValue ?? ''));
                continue;
            }
            if (!$n instanceof DOMElement) continue;
            $tag = strtolower($n->tagName);
            if (in_array($tag, $eliminar, true)) continue;
            if (!isset($permitidas[$tag])) { $copiar($n, $destino); continue; } // se desenvuelve
            $nuevoTag = $permitidas[$tag];
            if ($nuevoTag === 'img') {
                $src = favor_diario_imagen_valida((string)$n->getAttribute('src'));
                if ($src === '') continue;
                $img = $salida->createElement('img');
                $img->setAttribute('src', preg_match('#^https://#i', $src) ? $src : favor_url($src));
                $img->setAttribute('alt', mb_substr(trim((string)$n->getAttribute('alt')), 0, 200, 'UTF-8'));
                $img->setAttribute('loading', 'lazy');
                $destino->appendChild($img);
                continue;
            }
            $el = $salida->createElement($nuevoTag);
            $cls = array_values(array_intersect(preg_split('/\s+/', (string)$n->getAttribute('class')) ?: [], $clases));
            if ($cls) $el->setAttribute('class', implode(' ', $cls));
            if ($nuevoTag === 'span' && !$cls) { $copiar($n, $destino); continue; } // span sin clase útil: fuera
            $destino->appendChild($el);
            if ($nuevoTag !== 'br' && $nuevoTag !== 'hr') $copiar($n, $el);
        }
    };
    $copiar($raiz, $contenedor);

    $out = '';
    foreach ($contenedor->childNodes as $n) $out .= $salida->saveHTML($n);
    return trim($out);
}

/* ------------------------------------------------------------------ */
/* Imágenes                                                            */
/* ------------------------------------------------------------------ */

function favor_diario_carpeta(string $personajeId): string
{
    $slug = strtolower(preg_replace('/[^A-Za-z0-9\-]+/', '-', $personajeId) ?? '');
    $slug = trim(substr($slug, 0, 100), '-');
    return FAVOR_DIARIO_MEDIA . '/' . ($slug !== '' ? $slug : 'sin-id');
}

/** Guarda una imagen subida como WebP. Devuelve la ruta relativa (media/diarios/…). */
function favor_diario_guardar_imagen(string $personajeId, array $file): string
{
    $err = (int)($file['error'] ?? UPLOAD_ERR_NO_FILE);
    if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) throw new InvalidArgumentException('La imagen pesa demasiado (máx. 8 MB).');
    if ($err !== UPLOAD_ERR_OK || !is_uploaded_file((string)($file['tmp_name'] ?? ''))) throw new InvalidArgumentException('No llegó ninguna imagen.');
    if ((int)($file['size'] ?? 0) > FAVOR_DIARIO_IMAGEN_BYTES) throw new InvalidArgumentException('La imagen pesa demasiado (máx. 8 MB).');
    $tmp = (string)$file['tmp_name'];
    $info = @getimagesize($tmp);
    $type = $info[2] ?? 0;
    if (($info[0] ?? 0) * ($info[1] ?? 0) > 40_000_000) throw new InvalidArgumentException('La imagen es demasiado grande.');
    $img = match ($type) {
        IMAGETYPE_JPEG => @imagecreatefromjpeg($tmp),
        IMAGETYPE_PNG => @imagecreatefrompng($tmp),
        IMAGETYPE_WEBP => @imagecreatefromwebp($tmp),
        IMAGETYPE_GIF => @imagecreatefromgif($tmp),
        default => false,
    };
    if (!$img) throw new InvalidArgumentException('La imagen debe ser JPG, PNG, WebP o GIF.');
    if ($type === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
        $o = (int)(@exif_read_data($tmp)['Orientation'] ?? 1);
        $rot = [3 => 180, 6 => -90, 8 => 90][$o] ?? 0;
        if ($rot) { $r = imagerotate($img, $rot, 0); if ($r) { imagedestroy($img); $img = $r; } }
    }
    if (!imageistruecolor($img)) imagepalettetotruecolor($img);
    [$w, $h] = [imagesx($img), imagesy($img)];
    $scale = min(1, FAVOR_DIARIO_IMAGEN_MAX / max($w, $h));
    if ($scale < 1) {
        $nw = max(1, (int)round($w * $scale));
        $nh = max(1, (int)round($h * $scale));
        $dst = imagecreatetruecolor($nw, $nh);
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
        imagecopyresampled($dst, $img, 0, 0, 0, 0, $nw, $nh, $w, $h);
        imagedestroy($img);
        $img = $dst;
    } else {
        imagealphablending($img, false);
        imagesavealpha($img, true);
    }
    $raiz = dirname(__DIR__);
    $carpeta = favor_diario_carpeta($personajeId);
    if (!is_dir($raiz . '/' . $carpeta) && !@mkdir($raiz . '/' . $carpeta, 0755, true) && !is_dir($raiz . '/' . $carpeta)) {
        imagedestroy($img);
        throw new RuntimeException('No pude crear la carpeta de imágenes. Revisa los permisos de media/.');
    }
    $rel = $carpeta . '/' . bin2hex(random_bytes(12)) . '.webp';
    $ok = imagewebp($img, $raiz . '/' . $rel, 82);
    imagedestroy($img);
    if (!$ok) throw new RuntimeException('No pude guardar la imagen. Revisa los permisos de media/.');
    return $rel;
}
