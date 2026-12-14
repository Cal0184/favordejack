<?php
declare(strict_types=1);
if (!function_exists('favor_migrar')) { http_response_code(404); exit; }
/*
 * «Las notas de Biscochos»: comentarios y observaciones del personaje
 * Biscochos sobre los personajes de los jugadores. Solo crea una tabla nueva;
 * no toca ninguna existente.
 */
return [
    'titulo' => 'Las notas de Biscochos (tabla nueva)',
    'ejecutar' => static function (mysqli $db): array {
        // Las pendientes son las de número mayor que la versión aplicada: si la 007
        // (diarios del Inventario) aún no está en el servidor y esta se aplicara antes,
        // la 007 quedaría saltada para siempre. Mejor detenerse y pedirla.
        $anteriores = glob(__DIR__ . '/007-*.php') ?: [];
        if (!$anteriores) {
            throw new RuntimeException('Falta la migración 007 en instalar/migraciones/. Sube primero el paquete que la trae y vuelve a aplicar.');
        }
        $nueva = !favor_mig_tabla_existe($db, 'BiscochosNota');
        $db->query("CREATE TABLE IF NOT EXISTS BiscochosNota (
            ID BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
            PersonajeID VARCHAR(100) NOT NULL,
            Tipo VARCHAR(20) NOT NULL DEFAULT 'observacion',
            Visibilidad VARCHAR(10) NOT NULL DEFAULT 'todos',
            Titulo VARCHAR(150) NOT NULL DEFAULT '',
            Texto TEXT NOT NULL,
            Posicion VARCHAR(10) NOT NULL DEFAULT 'centro',
            Imagenes TEXT NULL DEFAULT NULL,
            Autor VARCHAR(100) NOT NULL DEFAULT '',
            Creada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Editada DATETIME NULL DEFAULT NULL,
            Borrada DATETIME NULL DEFAULT NULL,
            KEY idx_biscochos_personaje (PersonajeID),
            KEY idx_biscochos_creada (Creada)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
        // Por si una versión de prueba de la tabla se creó sin estas columnas.
        $cols = 0;
        if (favor_mig_columna($db, 'BiscochosNota', 'Posicion', "VARCHAR(10) NOT NULL DEFAULT 'centro' AFTER Texto")) $cols++;
        if (favor_mig_columna($db, 'BiscochosNota', 'Imagenes', 'TEXT NULL DEFAULT NULL AFTER Posicion')) $cols++;
        return [
            $nueva ? 'Tabla BiscochosNota creada.' : ($cols ? "Tabla BiscochosNota completada ($cols columnas nuevas)." : 'La tabla BiscochosNota ya existía: sin cambios.'),
            'Sin cambios en personajes, saldos, inventario ni otras tablas.',
        ];
    },
];
