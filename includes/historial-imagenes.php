<?php
declare(strict_types=1);

/**
 * Historial de retratos de Archivos. El índice carga assets.php y versiones.php antes.
 * Lee las versiones (solo lectura) y aplica el orden que haya fijado el DM, guardado
 * como dato vivo en admin/data/archivos/orden-retratos.json:
 *   { "<ID de personaje>": ["<clave>", …] }   (de la imagen original a la más nueva)
 * La clave es el comienzo del sha256 de la imagen, así que no expone rutas ni cambia
 * si el archivo se mueve. Nada de esto toca la base de datos ni el retrato actual.
 * Las imágenes que el DM quita del historial (subidas por error) se apuntan en
 * admin/data/archivos/ocultas-retratos.json con el mismo formato: no se borra ningún
 * archivo ni versión, el DM las sigue viendo atenuadas y puede mostrarlas de nuevo.
 */
function favor_historial_imagen_ref(string $path, string $root): ?array {
    $path = trim($path);
    if ($path === '') return null;
    if (preg_match('~^https?://~i', $path)) {
        $parts = parse_url($path);
        if (!$parts || empty($parts['host']) || isset($parts['user']) || isset($parts['pass'])) return null;
        return ['key' => 'url:'.$path, 'url' => $path];
    }
    if (preg_match('~^[a-z][a-z0-9+.-]*:~i', $path)) return null;
    $rel = rawurldecode((string)strtok(favor_asset_db_path($path), '?#'));
    $absolute = realpath($root.'/'.$rel);
    if (!$absolute || !is_file($absolute)) return null;
    $allowed = false;
    foreach (['media/characters','media/icons','media/profiles','bancadigital/characters','bancadigital/icons','assets'] as $dir) {
        $base = realpath($root.'/'.$dir);
        if ($base && str_starts_with($absolute, $base.DIRECTORY_SEPARATOR)) { $allowed = true; break; }
    }
    if (!$allowed) return null;
    $info = @getimagesize($absolute);
    if (!in_array($info['mime'] ?? '', ['image/jpeg','image/png','image/webp','image/gif'], true)) return null;
    // Mismo contenido en distintas rutas = una sola imagen, no una evolución.
    $hash = @hash_file('sha256', $absolute);
    if (!$hash) return null;
    return ['key'=>'sha256:'.$hash, 'url'=>favor_asset_url($path), 'clave'=>substr($hash, 0, 20), 'abs'=>$absolute, 'rel'=>$rel];
}

/** Los candidatos llegan con la versión actual primero. No cuenta cambios de nivel/ficha. */
function favor_historial_imagenes_distintas(array $candidates, string $root): array {
    $paths = [];
    foreach ($candidates as $candidate) {
        $path = trim((string)($candidate['path'] ?? ''));
        if ($path === '') continue;
        if (!isset($paths[$path])) $paths[$path] = $candidate;
        elseif (!empty($candidate['current'])) $paths[$path]['current'] = true;
    }
    // Evita leer/hash de archivos en los personajes que nunca cambiaron de retrato.
    if (count($paths) < 2) return [];
    $seen = [];
    $gallery = [];
    foreach ($paths as $path => $candidate) {
        $ref = favor_historial_imagen_ref((string)$path, $root);
        if (!$ref || isset($seen[$ref['key']])) continue;
        $seen[$ref['key']] = true;
        $gallery[] = ['url'=>$ref['url'], 'current'=>!empty($candidate['current']), 'key'=>$ref['clave'] ?? substr(sha1($ref['key']), 0, 20)];
    }
    return count($gallery) > 1 ? $gallery : [];
}

/** Una lectura por tabla; solo se devuelven imágenes de personajes ya visibles en Archivos. */
function favor_historial_imagenes_listar(mysqli $db, array $ids, bool $admin): array {
    if (!$ids || !favor_versiones_disponibles($db)) return [];
    $allowed = array_fill_keys($ids, true);
    $byId = [];
    $result = $db->query("SELECT v.PersonajeID,v.Retrato,(v.ID=p.VersionActual) AS Actual FROM PersonajeVersion v JOIN Personaje p ON p.ID=v.PersonajeID WHERE p.FusionadoEn IS NULL AND v.Retrato IS NOT NULL AND v.Retrato<>'' ORDER BY Actual DESC,v.Numero DESC");
    while ($row = $result->fetch_assoc()) {
        $id = (string)$row['PersonajeID'];
        if (!isset($allowed[$id])) continue;
        $byId[$id][] = ['path'=>$row['Retrato'],'current'=>(bool)$row['Actual']];
    }
    $result->free();
    // Mantiene la política anterior: los retratos descartados al corregir solo
    // son visibles para el archivero, no se republica una corrección privada.
    if ($admin) {
        $result = $db->query("SELECT v.PersonajeID,c.Antes,c.Despues FROM PersonajeCambio c JOIN PersonajeVersion v ON v.ID=c.VersionID WHERE c.Campo='Retrato' ORDER BY c.ID DESC");
        while ($row = $result->fetch_assoc()) {
            $id = (string)$row['PersonajeID'];
            if (!isset($allowed[$id])) continue;
            foreach (['Despues','Antes'] as $field) {
                $path = json_decode((string)$row[$field], true);
                if (is_string($path) && $path !== '') $byId[$id][] = ['path'=>$path,'current'=>false];
            }
        }
        $result->free();
    }
    $galleries = [];
    $ordenes = favor_historial_orden_leer();
    $ocultas = favor_historial_json_leer(favor_historial_ocultas_ruta());
    foreach ($byId as $id => $candidates) {
        $gallery = favor_historial_imagenes_distintas($candidates, dirname(__DIR__));
        if (!$gallery) continue;
        $gallery = favor_historial_orden_aplicar($gallery, $ordenes[$id] ?? null);
        $gallery = favor_historial_ocultas_aplicar($gallery, $ocultas[$id] ?? null, $admin);
        if ($gallery) $galleries[$id] = $gallery;
    }
    return $galleries;
}

function favor_historial_ocultas_ruta(): string {
    return dirname(__DIR__).'/admin/data/archivos/ocultas-retratos.json';
}

/**
 * Quita del historial las imágenes ocultas por el DM (nunca el retrato actual).
 * El DM las sigue recibiendo marcadas «oculta» para poder mostrarlas de nuevo.
 */
function favor_historial_ocultas_aplicar(array $gallery, $ocultas, bool $admin): array {
    if (!is_array($ocultas) || !$ocultas) return $gallery;
    $set = array_flip(array_filter($ocultas, 'is_string'));
    $out = [];
    foreach ($gallery as $item) {
        $oculta = isset($set[$item['key']]) && empty($item['current']);
        if ($oculta && !$admin) continue;
        if ($oculta) $item['oculta'] = true;
        $out[] = $item;
    }
    $visibles = count(array_filter($out, fn($i) => empty($i['oculta'])));
    if ($visibles < 2 && !($admin && count($out) > 1)) return [];
    return $out;
}

/** Marca o desmarca una imagen como quitada del historial. */
function favor_historial_ocultar(string $id, string $clave, bool $ocultar): void {
    if (!preg_match('/^[a-f0-9]{8,64}$/', $clave)) throw new RuntimeException('Imagen no válida.');
    favor_historial_json_actualizar(favor_historial_ocultas_ruta(), function (array $data) use ($id, $clave, $ocultar): array {
        $lista = array_values(array_filter((array)($data[$id] ?? []), fn($k) => is_string($k) && $k !== $clave));
        if ($ocultar) $lista[] = $clave;
        if ($lista) $data[$id] = $lista; else unset($data[$id]);
        return $data;
    });
}

function favor_historial_orden_ruta(): string {
    return dirname(__DIR__).'/admin/data/archivos/orden-retratos.json';
}

function favor_historial_json_leer(string $ruta): array {
    if (!is_file($ruta)) return [];
    $data = json_decode((string)@file_get_contents($ruta), true);
    return is_array($data) ? $data : [];
}

/** Órdenes guardados por el DM (vacío si todavía no ha ordenado ninguno). */
function favor_historial_orden_leer(): array {
    return favor_historial_json_leer(favor_historial_orden_ruta());
}

/** Lee, modifica y guarda un JSON de admin/data/archivos/ con candado + temporal + rename. */
function favor_historial_json_actualizar(string $ruta, callable $cambio): void {
    $dir = dirname($ruta);
    if (!is_dir($dir) && !@mkdir($dir, 0755, true)) throw new RuntimeException('No pude crear admin/data/archivos/. Revisa los permisos.');
    $lock = @fopen($ruta.'.lock', 'c');
    if (!$lock) throw new RuntimeException('No pude abrir el candado del historial de retratos.');
    try {
        flock($lock, LOCK_EX);
        $data = $cambio(favor_historial_json_leer($ruta));
        $tmp = $ruta.'.tmp'.bin2hex(random_bytes(3));
        $json = json_encode($data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($json === false || @file_put_contents($tmp, $json) === false || !@rename($tmp, $ruta)) {
            @unlink($tmp);
            throw new RuntimeException('No pude guardar el historial de retratos.');
        }
    } finally {
        flock($lock, LOCK_UN);
        fclose($lock);
    }
}

/**
 * Ordena la galería según el DM (de la original a la más nueva) y marca cada imagen
 * con su puesto. Las imágenes nuevas que el DM aún no ha colocado van al final, en
 * el orden automático. Sin orden guardado, la galería queda como siempre.
 */
function favor_historial_orden_aplicar(array $gallery, $orden): array {
    if (!is_array($orden) || !$orden) return $gallery;
    $pos = array_flip(array_values(array_filter($orden, 'is_string')));
    $colocadas = []; $resto = [];
    foreach ($gallery as $item) {
        if (isset($pos[$item['key']])) $colocadas[$pos[$item['key']]] = $item;
        else $resto[] = $item;
    }
    if (!$colocadas) return $gallery;
    ksort($colocadas);
    $out = array_merge(array_values($colocadas), $resto);
    foreach ($out as $i => &$item) { $item['puesto'] = $i + 1; $item['ordenDm'] = isset($pos[$item['key']]); }
    unset($item);
    return $out;
}

/** Guarda (o borra, con lista vacía) el orden de un personaje. */
function favor_historial_orden_guardar(string $id, array $claves): void {
    $claves = array_values(array_unique(array_filter(array_map('strval', $claves), fn($k) => preg_match('/^[a-f0-9]{8,64}$/', $k) === 1)));
    if (count($claves) > 200) throw new RuntimeException('Demasiadas imágenes en el orden.');
    favor_historial_json_actualizar(favor_historial_orden_ruta(), function (array $data) use ($id, $claves): array {
        if ($claves) $data[$id] = $claves; else unset($data[$id]);
        return $data;
    });
}

/* ------------------------------------------------------------------
   Acciones del DM sobre una imagen del historial (por su clave).
   ------------------------------------------------------------------ */

/** Todas las rutas de retrato que el historial de un personaje conoce (actual, versiones y cambios). */
function favor_historial_rutas_personaje(mysqli $db, string $id): array {
    $rutas = [];
    $p = favor_version_fila($db, 'SELECT PortraitUrl,IconUrl FROM Personaje WHERE ID=? AND FusionadoEn IS NULL', [$id]);
    if (!$p) throw new RuntimeException('Personaje no encontrado.');
    foreach ([$p['PortraitUrl'], $p['IconUrl']] as $r) if (trim((string)$r) !== '') $rutas[] = (string)$r;
    $st = favor_version_q($db, "SELECT Retrato FROM PersonajeVersion WHERE PersonajeID=? AND Retrato IS NOT NULL AND Retrato<>''", [$id]);
    foreach ($st->get_result()->fetch_all(MYSQLI_ASSOC) as $row) $rutas[] = (string)$row['Retrato'];
    $st->close();
    $st = favor_version_q($db, "SELECT c.Antes,c.Despues FROM PersonajeCambio c JOIN PersonajeVersion v ON v.ID=c.VersionID WHERE v.PersonajeID=? AND c.Campo='Retrato'", [$id]);
    foreach ($st->get_result()->fetch_all(MYSQLI_ASSOC) as $row) {
        foreach (['Antes','Despues'] as $f) { $r = json_decode((string)$row[$f], true); if (is_string($r) && $r !== '') $rutas[] = $r; }
    }
    $st->close();
    return array_values(array_unique($rutas));
}

/** Las rutas (con archivo) de ese personaje cuya imagen tiene esta clave. */
function favor_historial_buscar(mysqli $db, string $id, string $clave): array {
    if (!preg_match('/^[a-f0-9]{8,64}$/', $clave)) throw new RuntimeException('Imagen no válida.');
    $root = dirname(__DIR__);
    $out = [];
    foreach (favor_historial_rutas_personaje($db, $id) as $ruta) {
        $ref = favor_historial_imagen_ref($ruta, $root);
        if ($ref && ($ref['clave'] ?? '') === $clave && !empty($ref['abs'])) $out[$ref['abs']] = $ref + ['ruta' => $ruta];
    }
    return array_values($out);
}

/**
 * El DM elige qué imagen del historial es el retrato que se muestra. Es una acción
 * explícita, así que queda como versión nueva («Retrato elegido por el DM») y las
 * versiones anteriores conservan sus imágenes. No toca el icono de la Banca.
 */
function favor_historial_usar(mysqli $db, string $id, string $clave, string $autor): void {
    $refs = favor_historial_buscar($db, $id, $clave);
    if (!$refs) throw new RuntimeException('Esa imagen ya no está en el servidor.');
    $ruta = (string)$refs[0]['rel'];
    $db->begin_transaction();
    try {
        favor_version_preparar($db, $id, $autor);
        favor_version_q($db, 'UPDATE Personaje SET PortraitUrl=? WHERE ID=? AND FusionadoEn IS NULL', [$ruta, $id])->close();
        favor_version_registrar($db, $id, 'archivos', $autor, 'Retrato elegido por el DM', true);
        $db->commit();
    } catch (Throwable $e) {
        $db->rollback();
        throw $e;
    }
}

/**
 * Elimina una imagen del historial (subida por error): sus archivos salen de la web
 * (se mueven a respaldos/imagenes-retiradas-<fecha>/, que no se publica y se vacía con
 * la limpieza de respaldos) y se borra su miniatura. Nunca toca el retrato actual, el
 * icono de la Banca ni un archivo que use otro personaje. La base de datos no cambia:
 * las versiones antiguas quedan apuntando a un archivo que ya no existe y el historial
 * simplemente deja de mostrarlo.
 */
function favor_historial_eliminar(mysqli $db, string $id, string $clave): int {
    $root = dirname(__DIR__);
    $refs = favor_historial_buscar($db, $id, $clave);
    if (!$refs) throw new RuntimeException('Esa imagen ya no está en el servidor.');
    $p = favor_version_fila($db, 'SELECT PortraitUrl,IconUrl FROM Personaje WHERE ID=?', [$id]);
    $ref = favor_historial_imagen_ref((string)($p['PortraitUrl'] ?? ''), $root);
    if ($ref && ($ref['clave'] ?? '') === $clave) throw new RuntimeException('Es el retrato que se muestra ahora: elige otra imagen como actual antes de eliminarla.');
    // Si esa imagen también hacía de icono (pasa cuando el personaje no tenía icono propio
    // y se usó el primer retrato), el icono pasa a ser el retrato actual.
    $iconRef = favor_historial_imagen_ref((string)($p['IconUrl'] ?? ''), $root);
    $cambiarIcono = $iconRef && ($iconRef['clave'] ?? '') === $clave;
    // Archivos que usa cualquier otro personaje (retrato, icono o versiones): no se tocan.
    $ajenos = [];
    $res = $db->query("SELECT ID,PortraitUrl,IconUrl FROM Personaje");
    while ($row = $res->fetch_assoc()) {
        foreach (['PortraitUrl','IconUrl'] as $col) {
            if ((string)$row['ID'] === $id) continue; // los suyos ya se revisaron arriba
            $a = favor_historial_abs((string)$row[$col], $root);
            if ($a) $ajenos[$a] = true;
        }
    }
    $res->free();
    $st = favor_version_q($db, "SELECT Retrato FROM PersonajeVersion WHERE PersonajeID<>? AND Retrato IS NOT NULL AND Retrato<>''", [$id]);
    foreach ($st->get_result()->fetch_all(MYSQLI_ASSOC) as $row) { $a = favor_historial_abs((string)$row['Retrato'], $root); if ($a) $ajenos[$a] = true; }
    $st->close();

    $permitidas = array_filter(array_map(fn($d) => realpath($root.'/'.$d), ['media/characters','media/icons','media/profiles','bancadigital/characters','bancadigital/icons']));
    $destino = $root.'/respaldos/imagenes-retiradas-'.date('Y-m-d');
    $movidas = 0; $compartidas = 0;
    foreach ($refs as $ref) {
        $abs = (string)$ref['abs'];
        $ok = false;
        foreach ($permitidas as $base) if (str_starts_with($abs, $base.DIRECTORY_SEPARATOR)) { $ok = true; break; }
        if (!$ok) continue;
        if (isset($ajenos[$abs])) { $compartidas++; continue; }
        $rel = ltrim(substr($abs, strlen((string)realpath($root))), '/\\');
        $to = $destino.'/'.$rel;
        if (!is_dir(dirname($to)) && !@mkdir(dirname($to), 0755, true)) throw new RuntimeException('No pude crear la carpeta de respaldos. Revisa los permisos.');
        if (is_file($to)) $to .= '.'.bin2hex(random_bytes(3));
        if (!@rename($abs, $to)) throw new RuntimeException('No pude eliminar la imagen. Revisa los permisos de media/.');
        $movidas++;
        // La miniatura es una copia de caché: se borra.
        if (preg_match('#^media/((?:characters|icons|profiles)/.+)\.(?:webp|png|jpe?g)$#i', str_replace('\\', '/', $rel), $m)) {
            $mini = $root.'/media/mini/'.$m[1].'.webp';
            if (is_file($mini)) @unlink($mini);
        }
    }
    if (!$movidas) throw new RuntimeException($compartidas ? 'Esa imagen también la usa otro personaje: no se eliminó.' : 'No se pudo eliminar esa imagen.');
    if ($cambiarIcono) favor_version_q($db, 'UPDATE Personaje SET IconUrl=PortraitUrl WHERE ID=?', [$id])->close();
    // Limpia sus marcas de orden y de «quitada».
    foreach ([favor_historial_orden_ruta(), favor_historial_ocultas_ruta()] as $ruta) {
        if (!is_file($ruta)) continue;
        favor_historial_json_actualizar($ruta, function (array $data) use ($id, $clave): array {
            if (isset($data[$id]) && is_array($data[$id])) {
                $data[$id] = array_values(array_filter($data[$id], fn($k) => $k !== $clave));
                if (!$data[$id]) unset($data[$id]);
            }
            return $data;
        });
    }
    return $movidas;
}

/** Ruta absoluta real de un archivo local de imagen (o null). */
function favor_historial_abs(string $ruta, string $root): ?string {
    $ruta = trim($ruta);
    if ($ruta === '' || preg_match('~^[a-z][a-z0-9+.-]*:~i', $ruta)) return null;
    $abs = realpath($root.'/'.rawurldecode((string)strtok(favor_asset_db_path($ruta), '?#')));
    return $abs && is_file($abs) ? $abs : null;
}
