<?php
declare(strict_types=1);
if (!function_exists('favor_migrar')) { http_response_code(404); exit; }

/*
 * 012 · Archivo de Tiradas: historial de generaciones de estadísticas.
 *
 * Solo AÑADE dos tablas nuevas; no toca ninguna existente ni los datos
 * originales (admin/data/tirada-diaria.json sigue igual).
 *
 *   TiradaEstadistica   una fila = una generación completa (6 valores).
 *                        UNIQUE (Fuente, OrigenID): importar dos veces no
 *                        duplica; dos tiradas con los mismos números tienen
 *                        distinto OrigenID y siguen siendo dos filas.
 *   TiradaSincronizacion registro de cada recuperación/sincronización
 *                        (simulación o real), con su avance para reanudar.
 *
 * Reversión (solo si se quiere quitar la función, con respaldo previo):
 * ver docs/ARCHIVO-TIRADAS.md. Borrar estas dos tablas no afecta a nada más:
 * la fuente original queda intacta y se puede volver a importar.
 */
return [
    'titulo' => 'Archivo de Tiradas (historial de tiradas de estadísticas)',
    'ejecutar' => static function (mysqli $db): array {
        $db->query("CREATE TABLE IF NOT EXISTS TiradaEstadistica (
            ID BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Fuente VARCHAR(40) NOT NULL,
            OrigenID VARCHAR(64) NOT NULL,
            UsuarioID INT UNSIGNED NULL,
            JugadorID VARCHAR(5) NULL,
            PersonajeID VARCHAR(100) NULL,
            Metodo VARCHAR(40) NOT NULL,
            Estado VARCHAR(20) NOT NULL DEFAULT 'completa',
            Vinculo VARCHAR(20) NOT NULL DEFAULT 'auto',
            LanzadaEn DATETIME NULL,
            ElegidaEn DATETIME NULL,
            DiaChile DATE NULL,
            NombreVisible VARCHAR(100) NOT NULL DEFAULT '',
            Dados LONGTEXT NULL,
            Reroll LONGTEXT NULL,
            Cambiado TINYINT NULL,
            V1 TINYINT UNSIGNED NULL, V2 TINYINT UNSIGNED NULL, V3 TINYINT UNSIGNED NULL,
            V4 TINYINT UNSIGNED NULL, V5 TINYINT UNSIGNED NULL, V6 TINYINT UNSIGNED NULL,
            Total SMALLINT NULL,
            Promedio DECIMAL(4,2) NULL,
            Maximo TINYINT UNSIGNED NULL,
            Minimo TINYINT UNSIGNED NULL,
            SumaMods SMALLINT NULL,
            Original LONGTEXT NULL,
            Nota VARCHAR(255) NOT NULL DEFAULT '',
            CreadoEn DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            ActualizadoEn DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_tirada_origen (Fuente, OrigenID),
            KEY idx_tirada_jugador_fecha (JugadorID, LanzadaEn),
            KEY idx_tirada_usuario_fecha (UsuarioID, LanzadaEn),
            KEY idx_tirada_dia (DiaChile),
            KEY idx_tirada_metodo (Metodo),
            KEY idx_tirada_revision (Vinculo, Estado),
            KEY idx_tirada_personaje (PersonajeID)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        $db->query("CREATE TABLE IF NOT EXISTS TiradaSincronizacion (
            ID INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Modo VARCHAR(20) NOT NULL,
            Estado VARCHAR(20) NOT NULL DEFAULT 'en-curso',
            Autor VARCHAR(100) NOT NULL DEFAULT '',
            Inicio DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Fin DATETIME NULL,
            Actualizado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Avance INT UNSIGNED NOT NULL DEFAULT 0,
            TotalFuente INT UNSIGNED NOT NULL DEFAULT 0,
            Encontrados INT UNSIGNED NOT NULL DEFAULT 0,
            Importados INT UNSIGNED NOT NULL DEFAULT 0,
            Actualizados INT UNSIGNED NOT NULL DEFAULT 0,
            Existentes INT UNSIGNED NOT NULL DEFAULT 0,
            Ambiguos INT UNSIGNED NOT NULL DEFAULT 0,
            Incompletos INT UNSIGNED NOT NULL DEFAULT 0,
            Errores INT UNSIGNED NOT NULL DEFAULT 0,
            Detalle LONGTEXT NULL,
            KEY idx_sinc_inicio (Inicio)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        return [
            'Tablas TiradaEstadistica y TiradaSincronizacion listas (vacías).',
            'No se tocó ninguna tabla existente ni admin/data/tirada-diaria.json.',
            'Siguiente paso: Admin → Archivo de Tiradas → Simular y luego Recuperar historial.',
        ];
    },
];
