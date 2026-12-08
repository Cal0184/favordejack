<?php
declare(strict_types=1);

/*
 * Migración 004 · Diario de fusiones de personajes (fase 4).
 *
 * - Tabla PersonajeFusion: una fila por fusión (origen → destino) con su
 *   estado (pendiente, completa, deshecha, fallida), lo que había antes y
 *   cada cambio hecho, para poder reanudar, revertir o deshacer sin pisar
 *   cambios posteriores.
 * - Columna Personaje.FusionadoEn: fecha en que la fila se fusionó en otra.
 *   La fila NUNCA se borra; solo deja de aparecer en las listas.
 * Aditiva e idempotente. Nace vacía: no cambia ningún personaje.
 */

if (!function_exists('favor_migrar')) { http_response_code(404); exit; }

return [
    'titulo' => 'Diario de fusiones de personajes (vacío hasta que el DM fusione)',
    'ejecutar' => static function (mysqli $db): array {
        $hecho = [];
        if (!favor_mig_tabla_existe($db, 'PersonajeFusion')) {
            $db->query("CREATE TABLE IF NOT EXISTS PersonajeFusion (
                ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
                Origen varchar(100) NOT NULL,
                Destino varchar(100) NOT NULL,
                Estado enum('pendiente','completa','deshecha','fallida') NOT NULL DEFAULT 'pendiente',
                Paso varchar(20) NOT NULL DEFAULT 'inicio',
                Opciones text NOT NULL,
                Antes longtext NOT NULL,
                Cambios longtext NOT NULL,
                Informe text NOT NULL,
                Error varchar(500) NOT NULL DEFAULT '',
                Autor varchar(100) NOT NULL DEFAULT '',
                DeshechoPor varchar(100) NOT NULL DEFAULT '',
                Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
                Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_fusion_origen (Origen),
                INDEX idx_fusion_destino (Destino),
                INDEX idx_fusion_estado (Estado)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
            $hecho[] = 'Tabla PersonajeFusion creada (vacía).';
        }
        if (favor_mig_columna($db, 'Personaje', 'FusionadoEn', 'datetime NULL DEFAULT NULL')) {
            $hecho[] = 'Columna Personaje.FusionadoEn añadida (vacía en todas las filas).';
        }
        if (!favor_mig_indice_existe($db, 'Personaje', 'idx_personaje_fusionado')) {
            $db->query('ALTER TABLE Personaje ADD INDEX idx_personaje_fusionado (FusionadoEn)');
            $hecho[] = 'Índice idx_personaje_fusionado añadido.';
        }
        return $hecho ?: ['Ya estaba todo: no se cambió nada.'];
    },
];
