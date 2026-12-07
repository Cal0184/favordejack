<?php
declare(strict_types=1);

require_once __DIR__ . '/assets.php';

/**
 * Antes creaba tablas durante las visitas. Desde la fase 1 la estructura la
 * aplica el admin en admin/migraciones.php (ver includes/esquema.php e
 * instalar/migraciones/). Se conserva la función para no tocar a quien la llama.
 */
function favor_ensure_schema(mysqli $db): void
{
    // Fase 1: la estructura la crea instalar/migraciones/001-esquema-inicial.php
    // (Panel del DM → Migraciones). Las visitas ya no crean ni alteran tablas.
}
