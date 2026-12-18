<?php
declare(strict_types=1);

/*
 * Favor de Jack · paquete de respaldo («Exportar todo» / «Restaurar»).
 *
 * Un paquete .zip lleva todo lo que NO está en GitHub:
 *   base-de-datos.sql   todas las tablas con sus datos
 *   archivos/...        imágenes subidas, fichas PDF y los JSON que edita la web
 *   paquete.json        fecha, versión y recuento
 *
 * Con el código de GitHub + un paquete se monta la web completa en cualquier
 * servidor con PHP 8 y MySQL/MariaDB.
 */

require_once __DIR__ . '/paths.php';

const FAVOR_BACKUP_VERSION = 1;

/** Carpetas y archivos de datos que viajan en el paquete (relativos a la raíz de la web). */
function favor_backup_paths(): array
{
    return [
        'media/',
        'bancadigital/icons/',
        'bancadigital/characters/',
        'archivosdelgremio/fichas/',
        'tiendas/emporio/Cartas/',
        'tiendas/emporio/data/',
        'tiendas/balas-y-sangre/productos.json',
        'tiendas/ladamadelasllamas/productos.json',
        'tiendas/lapocionpicante/productos.json',
        'tiendas/lapocionpicante/registro-descuentos.json',
        'tiendas/descuentos.json',
        'tiendas/compras.json',
        'tiendas/lavaritaeconomica/productos.json',
        'tiendas/cazadepieles/data/',
        'regulaciones/data/regulations.json',
        'cronicas/data/cronicas.json',
        'mapa/tiendas.json',
        'mapa/data/posiciones.json',
        'admin/data/',
        // Biblioteca privada de Wikidot (PR #36): va también aquí para que subir otra
        // sección no la saque del respaldo. Si la carpeta no existe, se salta.
        'wikidot/privado/',
    ];
}

function favor_backup_root(): string
{
    return dirname(__DIR__);
}

/** Carpeta privada donde se guardan los paquetes (bloqueada al navegador). */
function favor_backup_dir(): string
{
    $dir = favor_backup_root() . '/respaldos';
    if (!is_dir($dir) && !mkdir($dir, 0775, true) && !is_dir($dir)) {
        throw new RuntimeException('No pude crear la carpeta respaldos/. Revisa los permisos.');
    }
    if (!is_file($dir . '/.htaccess')) {
        file_put_contents($dir . '/.htaccess', "Require all denied\n<IfModule !mod_authz_core.c>\n  Deny from all\n</IfModule>\n");
    }
    return $dir;
}

/** Nombre de paquete seguro (sin rutas): favordejack-AAAAMMDD-HHMMSS-<clave>.zip */
function favor_backup_valid_name(string $name): bool
{
    return (bool)preg_match('/^[A-Za-z0-9][A-Za-z0-9._-]{0,160}\.zip$/', $name);
}

/**
 * Añade una clave al azar al nombre. En Hestia, Nginx entrega por su cuenta los
 * .zip y .pdf sin pasar por Apache, así que el .htaccess de respaldos/ podría no
 * aplicarse: con la clave, nadie puede adivinar la dirección de un paquete.
 */
function favor_backup_secret_name(string $name): string
{
    if (preg_match('/-[a-f0-9]{16}\.zip$/', $name)) return $name;
    return substr($name, 0, -4) . '-' . bin2hex(random_bytes(8)) . '.zip';
}

/** Paquetes guardados en respaldos/, el más reciente primero. */
function favor_backup_list(): array
{
    $dir = favor_backup_dir();
    $items = [];
    foreach (glob($dir . '/*.zip') ?: [] as $file) {
        $name = basename($file);
        if (!favor_backup_valid_name($name)) continue;
        // Paquetes de antes (o subidos por FTP) sin clave: se les pone.
        $secret = favor_backup_secret_name($name);
        if ($secret !== $name && !is_file($dir . '/' . $secret) && @rename($file, $dir . '/' . $secret)) {
            $file = $dir . '/' . $secret;
            $name = $secret;
        }
        $items[] = ['name' => $name, 'size' => filesize($file) ?: 0, 'time' => filemtime($file) ?: 0];
    }
    usort($items, static fn(array $a, array $b): int => $b['time'] <=> $a['time']);
    return $items;
}

/* ===================== Exportar ===================== */

function favor_backup_sql_value(mysqli $db, $value): string
{
    if ($value === null) return 'NULL';
    return "'" . $db->real_escape_string((string)$value) . "'";
}

/** Vuelca todas las tablas a un .sql: una sentencia por línea (salvo CREATE TABLE). */
function favor_backup_dump_sql(mysqli $db, string $target): array
{
    $out = fopen($target, 'wb');
    if (!$out) throw new RuntimeException('No pude escribir el volcado de la base de datos.');

    fwrite($out, "-- Favor de Jack · base de datos · " . gmdate('Y-m-d H:i:s') . " UTC\n");
    fwrite($out, "SET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\nSET time_zone = '+00:00';\n");

    $tables = [];
    $result = $db->query("SHOW FULL TABLES WHERE Table_type = 'BASE TABLE'");
    while ($row = $result->fetch_row()) $tables[] = (string)$row[0];
    $result->free();

    $counts = [];
    foreach ($tables as $table) {
        $quoted = '`' . str_replace('`', '``', $table) . '`';
        $create = $db->query("SHOW CREATE TABLE $quoted")->fetch_row()[1];
        fwrite($out, "\nDROP TABLE IF EXISTS $quoted;\n" . $create . ";\n");

        $rows = $db->query("SELECT * FROM $quoted", MYSQLI_USE_RESULT);
        $columns = null;
        $batch = [];
        $count = 0;
        while ($row = $rows->fetch_assoc()) {
            if ($columns === null) {
                $columns = '(' . implode(', ', array_map(static fn($c) => '`' . str_replace('`', '``', (string)$c) . '`', array_keys($row))) . ')';
            }
            $batch[] = '(' . implode(', ', array_map(static fn($v) => favor_backup_sql_value($db, $v), array_values($row))) . ')';
            $count++;
            if (count($batch) >= 100) {
                fwrite($out, "INSERT INTO $quoted $columns VALUES " . implode(', ', $batch) . ";\n");
                $batch = [];
            }
        }
        if ($batch) fwrite($out, "INSERT INTO $quoted $columns VALUES " . implode(', ', $batch) . ";\n");
        $rows->free();
        $counts[$table] = $count;
    }

    fwrite($out, "\nSET FOREIGN_KEY_CHECKS = 1;\n");
    fclose($out);
    return $counts;
}

/** Crea el paquete en respaldos/ y devuelve su ruta. */
function favor_backup_export(mysqli $db, string $label = ''): string
{
    if (!class_exists('ZipArchive')) throw new RuntimeException('El servidor no tiene la extensión ZIP de PHP activada.');
    @set_time_limit(0);

    $dir = favor_backup_dir();
    $suffix = $label !== '' ? '-' . preg_replace('/[^a-z0-9-]/', '', strtolower($label)) : '';
    $name = favor_backup_secret_name('favordejack-' . gmdate('Ymd-His') . $suffix . '.zip');
    $zipPath = $dir . '/' . $name;
    $sqlPath = $dir . '/.volcado-' . bin2hex(random_bytes(6)) . '.sql';

    try {
        $counts = favor_backup_dump_sql($db, $sqlPath);

        $zip = new ZipArchive();
        if ($zip->open($zipPath, ZipArchive::CREATE | ZipArchive::EXCL) !== true) {
            throw new RuntimeException('No pude crear el paquete .zip.');
        }
        $zip->addFile($sqlPath, 'base-de-datos.sql');

        $root = favor_backup_root();
        $files = 0;
        $bytes = 0;
        foreach (favor_backup_paths() as $path) {
            $full = $root . '/' . $path;
            if (is_file($full)) {
                $list = [$full];
            } elseif (is_dir($full)) {
                $list = [];
                $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($full, FilesystemIterator::SKIP_DOTS));
                foreach ($it as $file) if ($file->isFile()) $list[] = $file->getPathname();
            } else {
                continue;
            }
            foreach ($list as $file) {
                $relative = ltrim(str_replace('\\', '/', substr($file, strlen($root))), '/');
                // Los .htaccess y cualquier código de estas carpetas ya vienen con GitHub.
                if (!favor_backup_allowed_path($relative)) continue;
                $entry = 'archivos/' . $relative;
                $zip->addFile($file, $entry);
                // Las imágenes ya vienen comprimidas: guardarlas tal cual es mucho más rápido.
                if (preg_match('/\.(?:png|jpe?g|webp|gif|pdf|mp3)$/i', $file)) $zip->setCompressionName($entry, ZipArchive::CM_STORE);
                $files++;
                $bytes += (int)filesize($file);
            }
        }

        $manifest = [
            'app' => 'favordejack',
            'version' => FAVOR_BACKUP_VERSION,
            'created' => gmdate('c'),
            'basePath' => PHP_SAPI === 'cli' ? null : favor_base_path(),
            'tables' => $counts,
            'files' => $files,
            'bytes' => $bytes,
        ];
        $zip->addFromString('paquete.json', json_encode($manifest, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        $zip->addFromString('LEEME.txt', favor_backup_readme());
        if (!$zip->close()) throw new RuntimeException('No pude terminar de escribir el paquete .zip.');
    } catch (Throwable $e) {
        if (is_file($zipPath)) @unlink($zipPath);
        throw $e;
    } finally {
        if (is_file($sqlPath)) @unlink($sqlPath);
    }

    return $zipPath;
}

function favor_backup_readme(): string
{
    return "PAQUETE DE RESPALDO · FAVOR DE JACK\n\n"
        . "Contiene la base de datos (base-de-datos.sql) y todos los archivos que la web\n"
        . "guarda fuera de GitHub (carpeta archivos/).\n\n"
        . "Para montar la web en otro servidor:\n"
        . "1. Sube el código de GitHub y crea config.local.php (ver config.example.php).\n"
        . "2. Sube este .zip a la carpeta respaldos/ de la web.\n"
        . "3. Entra como admin en admin/respaldo.php y pulsa «Restaurar».\n\n"
        . "No compartas este archivo: incluye las contraseñas cifradas de los usuarios.\n";
}

/* ===================== Restaurar ===================== */

/** ¿Puede escribirse esta ruta del paquete? Solo datos conocidos, nunca código. */
function favor_backup_allowed_path(string $relative): bool
{
    if ($relative === '' || str_contains($relative, '..') || str_contains($relative, '\\')
        || str_starts_with($relative, '/') || str_contains($relative, "\0")) {
        return false;
    }
    if (preg_match('/\.(?:php\d?|phtml|phar|htaccess|htpasswd|ini|cgi|pl|py|sh)$/i', $relative)
        || preg_match('#(?:^|/)\.ht#i', $relative)) {
        return false;
    }
    foreach (favor_backup_paths() as $allowed) {
        if (str_ends_with($allowed, '/') ? str_starts_with($relative, $allowed) : $relative === $allowed) return true;
    }
    return false;
}

/** Ejecuta un volcado hecho por favor_backup_dump_sql(). */
function favor_backup_run_sql(mysqli $db, $stream): int
{
    $statement = '';
    $executed = 0;
    while (($line = fgets($stream)) !== false) {
        if ($statement === '' && (str_starts_with($line, '-- ') || trim($line) === '')) continue;
        $statement .= $line;
        if (str_ends_with(rtrim($line, "\r\n"), ';')) {
            $db->query($statement);
            $statement = '';
            $executed++;
        }
    }
    if (trim($statement) !== '') throw new RuntimeException('El volcado SQL está incompleto.');
    return $executed;
}

/**
 * Restaura un paquete, sin dejar la web a medias:
 *  1. Revisa el paquete entero: manifiesto, rutas permitidas, y lo descomprime
 *     en una carpeta temporal (respaldos/.restaurando-…) comprobando el tamaño
 *     de cada archivo y que el volcado SQL llegue completo hasta el final.
 *  2. Comprueba que se pueda escribir en cada carpeta de destino.
 *  3. Guarda un respaldo automático del estado actual.
 *  4. Reemplaza la base de datos. Si falla a mitad, vuelve a cargar sola la
 *     base del respaldo automático.
 *  5. Coloca los archivos ya revisados (mover dentro del mismo disco: rápido).
 * Hasta el paso 4 no se toca nada: un paquete roto se rechaza sin cambios.
 */
function favor_backup_restore(mysqli $db, string $zipPath, bool $safetyBackup = true): array
{
    if (!class_exists('ZipArchive')) throw new RuntimeException('El servidor no tiene la extensión ZIP de PHP activada.');
    @set_time_limit(0);

    $zip = new ZipArchive();
    if ($zip->open($zipPath, ZipArchive::RDONLY) !== true) throw new RuntimeException('No pude abrir el paquete .zip.');

    $stage = favor_backup_dir() . '/.restaurando-' . bin2hex(random_bytes(6));
    try {
        $manifest = json_decode((string)$zip->getFromName('paquete.json'), true);
        if (!is_array($manifest) || ($manifest['app'] ?? '') !== 'favordejack') {
            throw new RuntimeException('Este .zip no es un paquete de Favor de Jack.');
        }
        if ((int)($manifest['version'] ?? 0) > FAVOR_BACKUP_VERSION) {
            throw new RuntimeException('El paquete es de una versión más nueva de la web. Actualiza el código primero.');
        }
        if ($zip->locateName('base-de-datos.sql') === false) throw new RuntimeException('Al paquete le falta base-de-datos.sql.');

        // 1. Rutas y contenido, ANTES de tocar nada.
        $entries = [];
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $name = (string)$zip->getNameIndex($i);
            if (!str_starts_with($name, 'archivos/') || str_ends_with($name, '/')) continue;
            $relative = substr($name, strlen('archivos/'));
            if (!favor_backup_allowed_path($relative)) throw new RuntimeException("El paquete contiene una ruta no permitida: $relative");
            $entries[$i] = $relative;
        }
        if (!@mkdir($stage, 0775, true)) throw new RuntimeException('No pude crear la carpeta temporal en respaldos/. Revisa los permisos.');

        $sqlPath = $stage . '/base-de-datos.sql';
        favor_backup_extract($zip, (int)$zip->locateName('base-de-datos.sql'), $sqlPath);
        if (!favor_backup_sql_complete($sqlPath)) throw new RuntimeException('El volcado de la base de datos del paquete está incompleto. No se cambió nada.');
        foreach ($entries as $index => $relative) {
            favor_backup_extract($zip, $index, $stage . '/archivos/' . $relative);
        }

        // 2. ¿Se puede escribir en cada destino?
        $root = favor_backup_root();
        foreach (array_unique(array_map(static fn(string $r): string => dirname($root . '/' . $r), $entries)) as $folder) {
            if (!is_dir($folder) && !@mkdir($folder, 0775, true) && !is_dir($folder)) throw new RuntimeException('No pude crear la carpeta ' . substr($folder, strlen($root) + 1) . '. No se cambió nada.');
            if (!is_writable($folder)) throw new RuntimeException('La carpeta ' . substr($folder, strlen($root) + 1) . ' no deja escribir. No se cambió nada.');
        }

        // 3. Respaldo del estado actual.
        $safetyPath = $safetyBackup ? favor_backup_export($db, 'antes-de-restaurar') : null;
        $safety = $safetyPath ? basename($safetyPath) : null;

        // 4. Base de datos (si falla, vuelve la de antes).
        try {
            $sql = fopen($sqlPath, 'rb');
            if (!$sql) throw new RuntimeException('No pude leer base-de-datos.sql.');
            try { $statements = favor_backup_run_sql($db, $sql); } finally { fclose($sql); }
        } catch (Throwable $e) {
            $back = '';
            if ($safetyPath) {
                try {
                    $old = new ZipArchive();
                    if ($old->open($safetyPath, ZipArchive::RDONLY) === true) {
                        $oldSql = $old->getStream('base-de-datos.sql');
                        if ($oldSql) { favor_backup_run_sql($db, $oldSql); fclose($oldSql); $back = ' Se volvió a cargar la base de datos de antes (' . $safety . ').'; }
                        $old->close();
                    }
                } catch (Throwable $e2) {
                    $back = ' Tampoco pude volver a cargar la de antes: restaura a mano el paquete ' . $safety . '.';
                }
            }
            throw new RuntimeException('Falló la restauración de la base de datos: ' . $e->getMessage() . '.' . $back . ' Los archivos no se tocaron.', 0, $e);
        }

        // 5. Archivos.
        $written = 0;
        $failed = [];
        foreach ($entries as $relative) {
            $target = $root . '/' . $relative;
            if (@rename($stage . '/archivos/' . $relative, $target) || @copy($stage . '/archivos/' . $relative, $target)) $written++;
            else $failed[] = $relative;
        }
    } finally {
        $zip->close();
        favor_backup_rmdir($stage);
    }

    return [
        'created' => (string)($manifest['created'] ?? ''),
        'tables' => $manifest['tables'] ?? [],
        'statements' => $statements,
        'files' => $written,
        'failed' => $failed,
        'safety' => $safety,
    ];
}

/** Saca una entrada del zip a $target y comprueba que salió entera. */
function favor_backup_extract(ZipArchive $zip, int $index, string $target): void
{
    $stat = $zip->statIndex($index);
    $name = (string)($stat['name'] ?? '?');
    $folder = dirname($target);
    if (!is_dir($folder) && !@mkdir($folder, 0775, true) && !is_dir($folder)) throw new RuntimeException("No pude preparar $name. No se cambió nada.");
    $in = $zip->getStream($name);
    $out = @fopen($target, 'wb');
    if (!$in || !$out) throw new RuntimeException("No pude leer $name del paquete. No se cambió nada.");
    $bytes = stream_copy_to_stream($in, $out);
    fclose($in);
    fclose($out);
    if ($bytes === false || $bytes !== (int)($stat['size'] ?? -1)) throw new RuntimeException("El archivo $name del paquete está dañado. No se cambió nada.");
}

/** El volcado termina con «SET FOREIGN_KEY_CHECKS = 1;»: si no, está cortado. */
function favor_backup_sql_complete(string $path): bool
{
    $size = (int)@filesize($path);
    if ($size <= 0) return false;
    $fh = fopen($path, 'rb');
    fseek($fh, max(0, $size - 200));
    $tail = (string)fread($fh, 200);
    fclose($fh);
    return str_ends_with(rtrim($tail), 'SET FOREIGN_KEY_CHECKS = 1;');
}

/** Borra la carpeta temporal de una restauración. */
function favor_backup_rmdir(string $dir): void
{
    if (!is_dir($dir)) return;
    $items = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dir, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::CHILD_FIRST);
    foreach ($items as $item) $item->isDir() ? @rmdir($item->getPathname()) : @unlink($item->getPathname());
    @rmdir($dir);
}
