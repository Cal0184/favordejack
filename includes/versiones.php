<?php
declare(strict_types=1);

require_once __DIR__ . '/personaje.php';
require_once __DIR__ . '/assets.php';

function favor_versiones_disponibles(mysqli $db): bool { return favor_esquema_version($db) >= 6; }

function favor_version_q(mysqli $db, string $sql, array $args = []): mysqli_stmt {
    $st = $db->prepare($sql);
    if ($args) $st->bind_param(str_repeat('s', count($args)), ...$args);
    $st->execute();
    return $st;
}
function favor_version_fila(mysqli $db, string $sql, array $args): ?array {
    $st = favor_version_q($db, $sql, $args);
    $r = $st->get_result()->fetch_assoc(); $st->close(); return $r ?: null;
}
function favor_version_json(mixed $value): string {
    return json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR | JSON_INVALID_UTF8_SUBSTITUTE);
}
function favor_version_perfil_campos(): array {
    return ['NombreCompleto','Altura','Edad','Sexo','Raza','TipoRaza','Clase','Nivel','Fuerza','Destreza','Constitucion','Inteligencia','Sabiduria','Carisma','Dotes','NivelAmenaza','Biografia'];
}

/** Copia inmutable y reutilizable de un retrato local. No se descargan URLs externas. */
function favor_version_retrato(?string $path): ?string {
    $path = trim((string)$path);
    if ($path === '') return null;
    if (preg_match('~^https?://~i', $path)) return $path;
    $root = dirname(__DIR__);
    $rel = favor_asset_db_path($path);
    $rel = rawurldecode((string)strtok($rel, '?#'));
    $source = realpath($root . '/' . $rel);
    if ($source === false || !is_file($source)) return $path; // conserva referencia, sin fingir que se recuperó
    $allowed = false;
    foreach (['media/characters','media/icons','bancadigital/characters','bancadigital/icons','assets'] as $dir) {
        $base = realpath($root . '/' . $dir);
        if ($base !== false && str_starts_with($source, $base . DIRECTORY_SEPARATOR)) { $allowed = true; break; }
    }
    if (!$allowed) return null;
    $info = @getimagesize($source);
    $ext = ['image/jpeg'=>'jpg','image/png'=>'png','image/webp'=>'webp','image/gif'=>'gif'][$info['mime'] ?? ''] ?? null;
    if (!$ext) return $path;
    $hash = hash_file('sha256', $source);
    if (!$hash) throw new RuntimeException('No se pudo leer el retrato para conservarlo.');
    $dir = $root . '/media/characters/versiones';
    if (!is_dir($dir) && !@mkdir($dir, 0755, true) && !is_dir($dir)) throw new RuntimeException('No se pudo crear la carpeta de retratos históricos.');
    $relative = 'media/characters/versiones/' . $hash . '.' . $ext;
    favor_version_copiar($source, $root . '/' . $relative);
    return $relative;
}
function favor_version_copiar(string $source, string $target): void {
    if (is_file($target)) return;
    $tmp = $target . '.' . bin2hex(random_bytes(8)) . '.tmp';
    try {
        if (!@copy($source, $tmp) || !@rename($tmp, $target)) throw new RuntimeException('No se pudo conservar el archivo histórico. Revisa los permisos.');
        @chmod($target, 0644);
    } finally { if (is_file($tmp)) @unlink($tmp); }
}
/** Busca primero el PDF que indica la base. Si no existe, solo acepta un candidato inequívoco. */
function favor_version_pdf_actual(string $id, ?string $archivo): ?string {
    $dir = dirname(__DIR__) . '/archivosdelgremio/fichas';
    if (!is_dir($dir)) return null;
    if (!favor_personaje_id_valido($id)) return null;
    if ($archivo && preg_match('~^'.preg_quote($id,'~').'(?:-[a-f0-9]{24})?\.pdf$~D', $archivo) && is_file($dir.'/'.$archivo)) return $dir.'/'.$archivo;
    $candidates = array_values(array_filter(glob($dir.'/'.$id.'-*.pdf') ?: [], static fn($f) => preg_match('~^'.preg_quote($id,'~').'-[a-f0-9]{24}\.pdf$~D', basename($f))));
    if (is_file($dir.'/'.$id.'.pdf')) $candidates[] = $dir.'/'.$id.'.pdf';
    return count($candidates) === 1 ? $candidates[0] : null;
}
/** Los PDF históricos no coinciden con el patrón que busca ficha_pdf_find(). */
function favor_version_pdf_archivar(string $id, ?string $archivo, ?array $previous): ?string {
    $source = favor_version_pdf_actual($id, $archivo);
    if ($source === null) return null;
    $hash = hash_file('sha256', $source);
    if (!$hash) throw new RuntimeException('No se pudo leer el PDF.');
    if ($previous && ($previous['PdfHash'] ?? '') === $hash && favor_version_pdf_path((string)($previous['ArchivoPDF'] ?? ''))) return (string)$previous['ArchivoPDF'];
    // Nombre impredecible; nunca se publica en el HTML. Se sirve con permiso desde hoja.php.
    $name = 'version-' . bin2hex(random_bytes(12)) . '.pdf';
    favor_version_copiar($source, dirname($source).'/'.$name);
    return $name;
}
function favor_version_pdf_path(string $name): ?string {
    if (!preg_match('~^version-[a-f0-9]{24}\.pdf$~D', $name)) return null;
    $path = dirname(__DIR__) . '/archivosdelgremio/fichas/' . $name;
    return is_file($path) ? $path : null;
}
function favor_version_actual(mysqli $db, string $id): ?array {
    return favor_version_fila($db, 'SELECT v.* FROM Personaje p JOIN PersonajeVersion v ON v.ID=p.VersionActual AND v.PersonajeID=p.ID WHERE p.ID=?', [$id]);
}
function favor_version_snapshot(mysqli $db, string $id, ?array $previous = null): array {
    $p = favor_version_fila($db, 'SELECT Nombre,Descripcion,PortraitUrl,IconUrl FROM Personaje WHERE ID=? AND FusionadoEn IS NULL FOR UPDATE', [$id]);
    if (!$p) throw new RuntimeException('Personaje no vigente.');
    $perfil = favor_version_fila($db, 'SELECT * FROM PersonajePerfil WHERE ID=?', [$id]);
    $ficha = favor_version_fila($db, 'SELECT Datos,Archivo,ImportadoPor,Importado FROM PersonajeFicha WHERE PersonajeID=?', [$id]);
    $data = $perfil === null ? null : array_intersect_key($perfil, array_flip(favor_version_perfil_campos()));
    $pdf = $ficha ? favor_version_pdf_archivar($id, $ficha['Archivo'], $previous) : null;
    // Si desapareció el PDF actual, no descartar una copia histórica ya existente de la misma ficha.
    if (!$pdf && $ficha && $previous && $ficha['Datos'] === $previous['Ficha'] && $ficha['Importado'] === $previous['FichaFecha'] && favor_version_pdf_path((string)$previous['ArchivoPDF'])) $pdf = $previous['ArchivoPDF'];
    $pdfPath = $pdf ? favor_version_pdf_path($pdf) : null;
    return [
        'Nombre' => $p['Nombre'], 'Descripcion' => $p['Descripcion'],
        'Perfil' => favor_version_json($data),
        'Retrato' => favor_version_retrato($p['PortraitUrl'] ?: $p['IconUrl']),
        'Ficha' => $ficha['Datos'] ?? null, 'ArchivoPDF' => $pdf,
        'PdfHash' => $pdfPath ? hash_file('sha256', $pdfPath) : null,
        'FichaAutor' => $ficha['ImportadoPor'] ?? null, 'FichaFecha' => $ficha['Importado'] ?? null,
    ];
}
function favor_version_campos(): array { return ['Nombre','Descripcion','Perfil','Retrato','Ficha','ArchivoPDF','PdfHash','FichaAutor','FichaFecha']; }
function favor_version_diff(array $old, array $new): array {
    $diff = [];
    foreach (favor_version_campos() as $k) {
        if ($k === 'Perfil') {
            $a = json_decode((string)($old[$k] ?? 'null'), true); $b = json_decode((string)($new[$k] ?? 'null'), true);
            if (($a === null) !== ($b === null)) $diff['Expediente'] = [$a !== null, $b !== null];
            foreach (favor_version_perfil_campos() as $field) if (($a[$field] ?? null) !== ($b[$field] ?? null)) $diff[$field] = [$a[$field] ?? null, $b[$field] ?? null];
        } elseif (($old[$k] ?? null) !== ($new[$k] ?? null)) $diff[$k] = [$old[$k] ?? null, $new[$k] ?? null];
    }
    return $diff;
}
/** Debe llamarse dentro de la transacción que modifica el personaje, con su fila bloqueada. */
function favor_version_registrar(mysqli $db, string $id, string $origen, string $autor, string $nota, bool $nueva = false, bool $autoNivel = false, bool $migracion = false): ?string {
    if (!$migracion && !favor_versiones_disponibles($db)) return null;
    $lock = favor_version_fila($db, 'SELECT ID,VersionActual FROM Personaje WHERE ID=? AND FusionadoEn IS NULL FOR UPDATE', [$id]);
    if (!$lock) throw new RuntimeException('Personaje no vigente.');
    $old = favor_version_actual($db, $id);
    $snap = favor_version_snapshot($db, $id, $old);
    $diff = $old ? favor_version_diff($old, $snap) : [];
    if ($old && (($autoNivel && (isset($diff['Nivel']) || isset($diff['Clase']) || isset($diff['Retrato']))) || (in_array($origen, ['banca','sincronizacion'], true) && isset($diff['Retrato'])))) {
        $nueva = true;
        if ($nota === '') $nota = isset($diff['Retrato']) ? 'Cambio de retrato' : 'Cambio de clase o nivel';
    }
    $autor = mb_substr($autor, 0, 100, 'UTF-8'); $nota = mb_substr($nota, 0, 255, 'UTF-8');
    if (!$old || $nueva) {
        $num = favor_version_fila($db, 'SELECT COALESCE(MAX(Numero),0)+1 AS N FROM PersonajeVersion WHERE PersonajeID=?', [$id]);
        $cols = favor_version_campos();
        $args = array_merge([$id,(string)$num['N'],$origen,$autor,$nota], array_values($snap));
        $st = favor_version_q($db, 'INSERT INTO PersonajeVersion (PersonajeID,Numero,Origen,CreadoPor,Nota,'.implode(',',$cols).') VALUES ('.implode(',',array_fill(0,count($args),'?')).')', $args);
        $vid = (string)$st->insert_id; $st->close();
        favor_version_q($db, 'UPDATE Personaje SET VersionActual=? WHERE ID=?', [$vid,$id])->close();
        return $vid;
    }
    $vid = (string)$old['ID'];
    if (!$diff) return $vid;
    favor_version_q($db, 'UPDATE PersonajeVersion SET '.implode(',',array_map(static fn($k)=>$k.'=?',favor_version_campos())).' WHERE ID=? AND PersonajeID=?', array_merge(array_values($snap),[$vid,$id]))->close();
    foreach ($diff as $campo => [$antes,$despues]) {
        favor_version_q($db, 'INSERT INTO PersonajeCambio (VersionID,Campo,Antes,Despues,Autor,Nota) VALUES (?,?,?,?,?,?)', [$vid,$campo,favor_version_json($antes),favor_version_json($despues),$autor,$nota])->close();
    }
    return $vid;
}
/** Captura cambios externos antes de editar/importar, para no congelar una copia obsoleta. */
function favor_version_preparar(mysqli $db, string $id, string $autor): void {
    if (favor_versiones_disponibles($db)) favor_version_registrar($db,$id,'sincronizacion',$autor,'Sincronización previa a la edición');
}
function favor_version_para_mision(mysqli $db, string $id, string $autor): ?string {
    return favor_versiones_disponibles($db) ? favor_version_registrar($db,$id,'mision',$autor,'Registro al incorporar a la misión') : null;
}
