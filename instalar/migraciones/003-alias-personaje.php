<?php
declare(strict_types=1);

/*
 * Migración 003 · Alias de personaje (fase 3, servicio único).
 *
 * Tabla nueva PersonajeAlias: AliasID (un ID antiguo) → PersonajeID (el que
 * vale). La usa favor_personaje_resolver() (includes/personaje.php) para que
 * los enlaces y datos con un ID antiguo sigan funcionando después de una
 * fusión (fase 4). Nace vacía: hasta entonces no cambia nada.
 * Aditiva e idempotente.
 */

if (!function_exists('favor_migrar')) { http_response_code(404); exit; }

return [
    'titulo' => 'Alias de personaje (vacía hasta la fase de fusión)',
    'ejecutar' => static function (mysqli $db): array {
        if (favor_mig_tabla_existe($db, 'PersonajeAlias')) {
            return ['La tabla PersonajeAlias ya existía: no se cambió nada.'];
        }
        $db->query("CREATE TABLE IF NOT EXISTS PersonajeAlias (
            AliasID varchar(100) NOT NULL PRIMARY KEY,
            PersonajeID varchar(100) NOT NULL,
            Origen varchar(40) NOT NULL DEFAULT 'fusion',
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_alias_personaje (PersonajeID)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        return ['Tabla PersonajeAlias creada (vacía).'];
    },
];
