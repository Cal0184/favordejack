<?php
declare(strict_types=1);
if (!function_exists('favor_migrar')) { http_response_code(404); exit; }
/*
 * «Las notas de Biscochos»: posición en la hoja e imágenes/dibujos.
 * El servidor aplicó la primera versión de la 008, que creaba BiscochosNota sin
 * estas dos columnas. Esta migración solo las añade si faltan (aditiva).
 */
return [
    'titulo' => 'Notas de Biscochos: posición e imágenes',
    'ejecutar' => static function (mysqli $db): array {
        if (!favor_mig_tabla_existe($db, 'BiscochosNota')) throw new RuntimeException('Falta la tabla BiscochosNota (migración 008).');
        $n = 0;
        if (favor_mig_columna($db, 'BiscochosNota', 'Posicion', "VARCHAR(10) NOT NULL DEFAULT 'centro' AFTER Texto")) $n++;
        if (favor_mig_columna($db, 'BiscochosNota', 'Imagenes', 'TEXT NULL DEFAULT NULL AFTER Posicion')) $n++;
        return [
            $n ? "$n columnas añadidas a BiscochosNota (Posicion, Imagenes)." : 'BiscochosNota ya tenía Posicion e Imagenes: sin cambios.',
            'Las notas que ya existían quedan «en medio» y sin imágenes. Sin cambios en otras tablas.',
        ];
    },
];
