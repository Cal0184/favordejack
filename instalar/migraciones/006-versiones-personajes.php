<?php
declare(strict_types=1);
if (!function_exists('favor_migrar')) { http_response_code(404); exit; }
require_once __DIR__.'/../../includes/versiones.php';
return [
    'titulo' => 'Versiones históricas y registro de correcciones',
    'ejecutar' => static function(mysqli $db): array {
        if ((int)$db->query("SELECT COUNT(*) FROM PersonajeFusion WHERE Estado='pendiente'")->fetch_row()[0]) throw new RuntimeException('Resuelve las fusiones pendientes antes de migrar.');
        $db->query("CREATE TABLE IF NOT EXISTS PersonajeVersion (
            ID BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            PersonajeID VARCHAR(100) NOT NULL, Numero INT UNSIGNED NOT NULL,
            Fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, Origen VARCHAR(30) NOT NULL,
            CreadoPor VARCHAR(100) NOT NULL DEFAULT '', Nota VARCHAR(255) NOT NULL DEFAULT '',
            Nombre VARCHAR(100) NOT NULL, Descripcion VARCHAR(255) NOT NULL DEFAULT '', Perfil LONGTEXT NOT NULL,
            Retrato VARCHAR(500) NULL, Ficha LONGTEXT NULL, ArchivoPDF VARCHAR(255) NULL,
            PdfHash CHAR(64) NULL, FichaAutor VARCHAR(100) NULL, FichaFecha DATETIME NULL,
            UNIQUE KEY uq_version_personaje_numero (PersonajeID,Numero)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $db->query("CREATE TABLE IF NOT EXISTS PersonajeCambio (
            ID BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY, VersionID BIGINT UNSIGNED NOT NULL,
            Fecha DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, Campo VARCHAR(80) NOT NULL,
            Antes LONGTEXT NULL, Despues LONGTEXT NULL, Autor VARCHAR(100) NOT NULL DEFAULT '', Nota VARCHAR(255) NOT NULL DEFAULT '',
            KEY idx_cambio_version (VersionID)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        favor_mig_columna($db,'Personaje','VersionActual','BIGINT UNSIGNED NULL DEFAULT NULL');
        favor_mig_columna($db,'MisionPersonaje','VersionID','BIGINT UNSIGNED NULL DEFAULT NULL');
        $db->begin_transaction();
        try {
            $ids = $db->query('SELECT ID FROM Personaje WHERE FusionadoEn IS NULL AND VersionActual IS NULL ORDER BY ID')->fetch_all(MYSQLI_ASSOC);
            foreach ($ids as $r) favor_version_registrar($db,$r['ID'],'migracion','Sistema','Estado existente al activar el historial',false,false,true);
            $db->commit();
        } catch (Throwable $e) { $db->rollback(); throw $e; }
        $sinPdf = (int)$db->query('SELECT COUNT(*) FROM PersonajeVersion WHERE Ficha IS NOT NULL AND ArchivoPDF IS NULL')->fetch_row()[0];
        return ["$sinPdf versiones con ficha digital sin PDF local verificable (la ficha digital se conserva).", count($ids).' versiones iniciales creadas para personajes vigentes.', 'Las misiones antiguas conservan sus snapshots; no se inventaron versiones anteriores.', 'Sin cambios en saldos, propietarios, inventario o fusiones.'];
    },
];
