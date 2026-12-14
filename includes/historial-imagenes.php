<?php
declare(strict_types=1);

/** Solo lectura. El índice carga assets.php y versiones.php antes de este archivo. */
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
    return ['key'=>'sha256:'.$hash, 'url'=>favor_asset_url($path)];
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
        $gallery[] = ['url'=>$ref['url'], 'current'=>!empty($candidate['current'])];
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
    foreach ($byId as $id => $candidates) {
        $gallery = favor_historial_imagenes_distintas($candidates, dirname(__DIR__));
        if ($gallery) $galleries[$id] = $gallery;
    }
    return $galleries;
}
