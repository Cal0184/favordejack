<?php
declare(strict_types=1);

/*
 * Migración 002 · Propuestas de fusión (fase 2, diagnóstico de identidad).
 *
 * Tabla nueva PersonajeFusionPropuesta: lo que el DM decide en
 * admin/identidad.php sobre cada par sospechoso («Es el mismo» / «Son
 * distintos»), con el ID que propone conservar y una nota. Solo es una
 * anotación: no mueve ni cambia ningún personaje (eso será la fase 4).
 * Aditiva e idempotente.
 */

if (!function_exists('favor_migrar')) { http_response_code(404); exit; }

return [
    'titulo' => 'Propuestas de fusión de personajes (solo decisiones del DM)',
    'ejecutar' => static function (mysqli $db): array {
        if (favor_mig_tabla_existe($db, 'PersonajeFusionPropuesta')) {
            return ['La tabla PersonajeFusionPropuesta ya existía: no se cambió nada.'];
        }
        $db->query("CREATE TABLE IF NOT EXISTS PersonajeFusionPropuesta (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            PersonajeA varchar(100) NOT NULL,
            PersonajeB varchar(100) NOT NULL,
            Decision enum('mismo','distintos') NOT NULL,
            Conservar varchar(100) NULL,
            Nota varchar(500) NOT NULL DEFAULT '',
            Autor varchar(100) NOT NULL DEFAULT '',
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_fusion_par (PersonajeA, PersonajeB),
            INDEX idx_fusion_b (PersonajeB)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        return ['Tabla PersonajeFusionPropuesta creada.'];
    },
];
