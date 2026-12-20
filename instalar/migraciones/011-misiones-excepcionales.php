<?php
declare(strict_types=1);
if (!function_exists('favor_migrar')) { http_response_code(404); exit; }

/*
 * Misiones Excepcionales en el Tablón (aditiva e idempotente).
 *
 *   Mision.Categoria  'normal' (todas las misiones que ya existen) o 'excepcional'
 *   Mision.Cartel     JSON con el diseño y los datos extra del cartel excepcional
 *   Mision.Escala     tamaño individual del cartel en el tablón (1 = el normal)
 *
 * No toca ninguna fila: las misiones existentes quedan como «normal» por el
 * valor predeterminado de la columna, con su papel, posición e historia.
 */
return [
    'titulo' => 'Misiones Excepcionales en el Tablón (categoría, cartel y tamaño)',
    'ejecutar' => static function (mysqli $db): array {
        // Las migraciones 007–010 llegan en otros paquetes. Si esta base ya usa
        // ese grupo (versión 7 o más) y falta alguno de sus archivos, aplicar la
        // 011 ahora haría que esos números se saltaran para siempre.
        $version = favor_esquema_version($db, true);
        if ($version >= 7 && $version < 10) {
            $hay = favor_migraciones_disponibles();
            $faltan = array_filter(range($version + 1, 10), static fn(int $n): bool => !isset($hay[$n]));
            if ($faltan) {
                $lista = implode(', ', array_map(static fn(int $n): string => sprintf('%03d', $n), $faltan));
                throw new RuntimeException("Faltan en el servidor los archivos de la(s) migración(es) $lista (llegan con los paquetes «notas-biscochos» e «inventario-privado»). Súbelos primero y vuelve a pulsar «Aplicar»: si la 011 se aplica antes, esas quedarían saltadas.");
            }
        }

        $pasos = [];
        if (favor_mig_columna($db, 'Mision', 'Categoria', "varchar(20) NOT NULL DEFAULT 'normal'")) $pasos[] = 'Columna Mision.Categoria añadida (todas las misiones actuales quedan como «normal»).';
        if (favor_mig_columna($db, 'Mision', 'Cartel', 'mediumtext NULL DEFAULT NULL')) $pasos[] = 'Columna Mision.Cartel añadida (diseño de los carteles excepcionales).';
        if (favor_mig_columna($db, 'Mision', 'Escala', 'decimal(4,2) NOT NULL DEFAULT 1.00')) $pasos[] = 'Columna Mision.Escala añadida (tamaño individual en el tablón).';
        if (!favor_mig_indice_existe($db, 'Mision', 'idx_mision_categoria')) {
            $db->query('ALTER TABLE Mision ADD INDEX idx_mision_categoria (Categoria)');
            $pasos[] = 'Índice por categoría añadido.';
        }
        $n = (int)$db->query('SELECT COUNT(*) FROM Mision')->fetch_row()[0];
        $pasos[] = "$n misiones existentes conservadas sin cambios (categoría «normal»).";
        return $pasos ?: ['Las columnas ya existían: nada que hacer.'];
    },
];
