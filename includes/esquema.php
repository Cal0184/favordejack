<?php
declare(strict_types=1);

/*
 * Migraciones controladas (fase 1 del plan).
 *
 * La estructura de la base (tablas, columnas, índices) ya no se crea ni se
 * altera durante las visitas: solo aquí, cuando el admin lo decide desde
 * admin/migraciones.php (o por terminal con instalar/migrar.php).
 *
 * - Cada migración es instalar/migraciones/NNN-nombre.php y devuelve
 *   ['titulo' => …, 'ejecutar' => function (mysqli $db): array {…}].
 *   Debe ser idempotente (IF NOT EXISTS, comprobar columnas) y aditiva.
 * - La versión aplicada se guarda en FavorMeta.schema_version y cada
 *   ejecución queda registrada en la tabla FavorMigracion.
 * - Solo una ejecución a la vez (GET_LOCK).
 */

const FAVOR_MIGRACIONES_DIR = __DIR__ . '/../instalar/migraciones';
const FAVOR_MIGRACIONES_LOCK = 'bonfyr_migraciones';
/** Antigüedad máxima del respaldo «Exportar todo» para poder migrar desde la web. */
const FAVOR_MIGRACIONES_RESPALDO_MAX = 3600;

/** [numero => ['numero', 'nombre', 'archivo']] ordenadas. */
function favor_migraciones_disponibles(): array
{
    $out = [];
    foreach (glob(FAVOR_MIGRACIONES_DIR . '/[0-9][0-9][0-9]-*.php') ?: [] as $file) {
        $base = basename($file, '.php');
        $num = (int)substr($base, 0, 3);
        if ($num < 1) continue;
        $out[$num] = ['numero' => $num, 'nombre' => substr($base, 4), 'archivo' => $file];
    }
    ksort($out);
    return $out;
}

/** Última versión que conoce el código (la migración con número más alto). */
function favor_esquema_objetivo(): int
{
    $all = favor_migraciones_disponibles();
    return $all ? (int)max(array_keys($all)) : 0;
}

/** Versión aplicada en la base. 0 si nunca se migró (o falta FavorMeta). Una consulta, cacheada. */
function favor_esquema_version(mysqli $db, bool $refrescar = false): int
{
    static $cache = null;
    if ($cache !== null && !$refrescar) return $cache;
    try {
        $res = $db->query("SELECT Valor FROM FavorMeta WHERE Clave='schema_version' LIMIT 1");
        $row = $res ? $res->fetch_row() : null;
        $cache = $row ? (int)$row[0] : 0;
    } catch (mysqli_sql_exception) {
        $cache = 0;
    }
    return $cache;
}

/** Migraciones que faltan por aplicar en esta base. */
function favor_migraciones_pendientes(mysqli $db): array
{
    $actual = favor_esquema_version($db);
    return array_values(array_filter(favor_migraciones_disponibles(), static fn(array $m): bool => $m['numero'] > $actual));
}

/** Registro de ejecuciones (más recientes primero). Vacío si la tabla aún no existe. */
function favor_migraciones_registro(mysqli $db, int $limite = 30): array
{
    try {
        $stmt = $db->prepare('SELECT Numero, Nombre, Resultado, Detalle, Autor, Inicio, Duracion FROM FavorMigracion ORDER BY ID DESC LIMIT ?');
        $stmt->bind_param('i', $limite);
        $stmt->execute();
        $rows = $stmt->get_result()->fetch_all(MYSQLI_ASSOC);
        $stmt->close();
        return $rows;
    } catch (mysqli_sql_exception) {
        return [];
    }
}

/** Fecha (timestamp) del respaldo «Exportar todo» más reciente, o 0. */
function favor_migraciones_ultimo_respaldo(): int
{
    require_once __DIR__ . '/respaldo.php';
    try {
        $list = favor_backup_list();
    } catch (Throwable) {
        return 0;
    }
    return $list ? (int)$list[0]['time'] : 0;
}

/* ---- Ayudas para escribir migraciones idempotentes ---- */

function favor_mig_tabla_existe(mysqli $db, string $tabla): bool
{
    $stmt = $db->prepare('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? LIMIT 1');
    $stmt->bind_param('s', $tabla);
    $stmt->execute();
    $ok = (bool)$stmt->get_result()->fetch_row();
    $stmt->close();
    return $ok;
}

function favor_mig_columna_existe(mysqli $db, string $tabla, string $columna): bool
{
    $stmt = $db->prepare('SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND COLUMN_NAME=? LIMIT 1');
    $stmt->bind_param('ss', $tabla, $columna);
    $stmt->execute();
    $ok = (bool)$stmt->get_result()->fetch_row();
    $stmt->close();
    return $ok;
}

function favor_mig_indice_existe(mysqli $db, string $tabla, string $indice): bool
{
    $stmt = $db->prepare('SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME=? AND INDEX_NAME=? LIMIT 1');
    $stmt->bind_param('ss', $tabla, $indice);
    $stmt->execute();
    $ok = (bool)$stmt->get_result()->fetch_row();
    $stmt->close();
    return $ok;
}

/** Añade la columna solo si falta. Devuelve true si la añadió. */
function favor_mig_columna(mysqli $db, string $tabla, string $columna, string $definicion): bool
{
    if (favor_mig_columna_existe($db, $tabla, $columna)) return false;
    $db->query("ALTER TABLE `$tabla` ADD COLUMN `$columna` $definicion");
    return true;
}

function favor_mig_bandera(mysqli $db, string $clave): bool
{
    $stmt = $db->prepare('SELECT 1 FROM FavorMeta WHERE Clave=? LIMIT 1');
    $stmt->bind_param('s', $clave);
    $stmt->execute();
    $ok = (bool)$stmt->get_result()->fetch_row();
    $stmt->close();
    return $ok;
}

function favor_mig_marcar(mysqli $db, string $clave, string $valor = 'ok'): void
{
    $stmt = $db->prepare('INSERT INTO FavorMeta (Clave,Valor) VALUES (?,?) ON DUPLICATE KEY UPDATE Valor=VALUES(Valor)');
    $stmt->bind_param('ss', $clave, $valor);
    $stmt->execute();
    $stmt->close();
}

/* ---- Ejecución ---- */

/**
 * Aplica, en orden, las migraciones pendientes. Se detiene en la primera que
 * falle (queda registrada con su error y la versión no avanza).
 * Devuelve ['aplicadas' => [...], 'error' => ?string, 'version' => int].
 */
function favor_migrar(mysqli $db, string $autor): array
{
    $lock = $db->query("SELECT GET_LOCK('" . FAVOR_MIGRACIONES_LOCK . "', 0)")->fetch_row();
    if ((int)($lock[0] ?? 0) !== 1) {
        return ['aplicadas' => [], 'error' => 'Ya hay otra migración en curso. Espera un minuto y recarga.', 'version' => favor_esquema_version($db, true)];
    }
    $aplicadas = [];
    $error = null;
    favor_esquema_version($db, true);
    try {
        // Lo mínimo para poder llevar la cuenta: FavorMeta y el registro.
        $db->query("CREATE TABLE IF NOT EXISTS FavorMeta (
            Clave varchar(80) NOT NULL PRIMARY KEY,
            Valor text NULL,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $db->query("CREATE TABLE IF NOT EXISTS FavorMigracion (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Numero smallint unsigned NOT NULL,
            Nombre varchar(120) NOT NULL,
            Resultado enum('ok','error') NOT NULL,
            Detalle text NULL,
            Autor varchar(100) NOT NULL DEFAULT '',
            Inicio datetime NOT NULL,
            Duracion int unsigned NOT NULL DEFAULT 0,
            INDEX idx_migracion_numero (Numero)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");

        foreach (favor_migraciones_pendientes($db) as $m) {
            $inicio = date('Y-m-d H:i:s');
            $t0 = microtime(true);
            try {
                $def = (static function (string $archivo) { return require $archivo; })($m['archivo']);
                if (!is_array($def) || !isset($def['ejecutar']) || !is_callable($def['ejecutar'])) {
                    throw new RuntimeException('El archivo de la migración no es válido.');
                }
                $pasos = (array)($def['ejecutar'])($db);
                $resultado = 'ok';
                $detalle = implode("\n", array_map('strval', $pasos));
            } catch (Throwable $e) {
                $resultado = 'error';
                $detalle = $e->getMessage();
                $error = sprintf('La migración %03d (%s) falló: %s', $m['numero'], $m['nombre'], $e->getMessage());
            }
            $ms = (int)round((microtime(true) - $t0) * 1000);
            $stmt = $db->prepare('INSERT INTO FavorMigracion (Numero,Nombre,Resultado,Detalle,Autor,Inicio,Duracion) VALUES (?,?,?,?,?,?,?)');
            $stmt->bind_param('isssssi', $m['numero'], $m['nombre'], $resultado, $detalle, $autor, $inicio, $ms);
            $stmt->execute();
            $stmt->close();
            if ($resultado !== 'ok') break;
            favor_mig_marcar($db, 'schema_version', (string)$m['numero']);
            favor_esquema_version($db, true);
            $aplicadas[] = ['numero' => $m['numero'], 'nombre' => $m['nombre'], 'pasos' => $pasos];
        }
    } finally {
        $db->query("SELECT RELEASE_LOCK('" . FAVOR_MIGRACIONES_LOCK . "')");
    }
    return ['aplicadas' => $aplicadas, 'error' => $error, 'version' => favor_esquema_version($db, true)];
}
