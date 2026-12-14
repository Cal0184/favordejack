<?php
declare(strict_types=1);

/*
 * Migración 007 · Diarios de personaje (Inventario).
 *
 * Dos tablas nuevas, vacías:
 *  - PersonajeDiario: los cuadernos de cada personaje (título, color de tapa,
 *    visibilidad privado/público, orden).
 *  - PersonajeDiarioEntrada: las páginas de cada diario (título, fecha dentro
 *    del juego y contenido con formato ya saneado).
 * Nada se borra de verdad: un diario o página eliminados quedan con «Borrado»
 * (fecha) y el DM puede recuperarlos desde la base.
 * Aditiva e idempotente: no toca ninguna tabla existente.
 */

if (!function_exists('favor_migrar')) { http_response_code(404); exit; }

return [
    'titulo' => 'Diarios de personaje (tablas nuevas y vacías)',
    'ejecutar' => static function (mysqli $db): array {
        $notas = [];
        if (favor_mig_tabla_existe($db, 'PersonajeDiario')) {
            $notas[] = 'La tabla PersonajeDiario ya existía: no se cambió.';
        } else {
            $db->query("CREATE TABLE IF NOT EXISTS PersonajeDiario (
                ID INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                PersonajeID VARCHAR(100) NOT NULL,
                Titulo VARCHAR(160) NOT NULL,
                Color VARCHAR(20) NOT NULL DEFAULT 'cuero',
                Visibilidad VARCHAR(10) NOT NULL DEFAULT 'privado',
                Orden INT NOT NULL DEFAULT 0,
                CreadoPor VARCHAR(100) NOT NULL DEFAULT '',
                Creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                Actualizado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                Borrado DATETIME NULL DEFAULT NULL,
                KEY idx_diario_personaje (PersonajeID, Borrado)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
            $notas[] = 'Tabla PersonajeDiario creada (vacía).';
        }
        if (favor_mig_tabla_existe($db, 'PersonajeDiarioEntrada')) {
            $notas[] = 'La tabla PersonajeDiarioEntrada ya existía: no se cambió.';
        } else {
            $db->query("CREATE TABLE IF NOT EXISTS PersonajeDiarioEntrada (
                ID INT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
                DiarioID INT UNSIGNED NOT NULL,
                Titulo VARCHAR(200) NOT NULL DEFAULT '',
                FechaJuego VARCHAR(80) NOT NULL DEFAULT '',
                Contenido MEDIUMTEXT NOT NULL,
                Orden INT NOT NULL DEFAULT 0,
                CreadoPor VARCHAR(100) NOT NULL DEFAULT '',
                EditadoPor VARCHAR(100) NOT NULL DEFAULT '',
                Creado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                Actualizado DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                Borrado DATETIME NULL DEFAULT NULL,
                KEY idx_entrada_diario (DiarioID, Borrado, Orden)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
            $notas[] = 'Tabla PersonajeDiarioEntrada creada (vacía).';
        }
        $notas[] = 'Sin cambios en personajes, inventario, saldos ni fusiones.';
        return $notas;
    },
];
