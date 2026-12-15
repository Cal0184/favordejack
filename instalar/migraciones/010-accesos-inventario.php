<?php
declare(strict_types=1);

/*
 * Migración 010 · Solicitudes para ver el inventario de otro jugador.
 *
 * Tabla nueva InventarioAcceso: una fila por (personaje, cuenta que pide).
 * Estado: pendiente → aceptada / rechazada; el dueño puede quitar un acceso
 * aceptado (revocada). Nace vacía: hasta que alguien pida, nadie ve inventarios
 * ajenos (salvo el DM). Aditiva e idempotente: no toca ninguna tabla existente.
 */

if (!function_exists('favor_migrar')) { http_response_code(404); exit; }

return [
    'titulo' => 'Solicitudes para ver inventarios ajenos (tabla nueva y vacía)',
    'ejecutar' => static function (mysqli $db): array {
        // Las migraciones van en orden: si faltan 007–009 en el servidor y esta se
        // aplicara antes, aquellas quedarían saltadas para siempre.
        // En bonfyr.cl la 008 ya está aplicada, así que allí se exige que estén las tres.
        // (Una instalación nueva sin Biscochos, como la de las pruebas, no las necesita.)
        $exigir = favor_esquema_version($db, true) >= 8
            ? ['007-diarios-personaje', '008-notas-biscochos', '009-biscochos-imagenes']
            : ['007-diarios-personaje'];
        foreach ($exigir as $previa) {
            if (!is_file(__DIR__ . '/' . $previa . '.php')) {
                throw new RuntimeException("Falta la migración $previa. Sube primero los paquetes de Diarios y de Notas de Biscochos, y vuelve a intentarlo.");
            }
        }
        if (favor_mig_tabla_existe($db, 'InventarioAcceso')) {
            return ['La tabla InventarioAcceso ya existía: no se cambió nada.'];
        }
        $db->query("CREATE TABLE IF NOT EXISTS InventarioAcceso (
            ID INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            PersonajeID VARCHAR(100) NOT NULL,
            Solicitante VARCHAR(100) NOT NULL,
            SolicitanteJugador VARCHAR(100) NOT NULL DEFAULT '',
            Estado VARCHAR(12) NOT NULL DEFAULT 'pendiente',
            Mensaje VARCHAR(300) NOT NULL DEFAULT '',
            Creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Respondido DATETIME NULL DEFAULT NULL,
            RespondidoPor VARCHAR(100) NOT NULL DEFAULT '',
            UNIQUE KEY uq_acceso_personaje_solicitante (PersonajeID, Solicitante),
            KEY idx_acceso_solicitante (Solicitante, Estado),
            KEY idx_acceso_estado (Estado)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        return ['Tabla InventarioAcceso creada (vacía).', 'Sin cambios en personajes, inventario, saldos ni fusiones.'];
    },
];
