<?php
declare(strict_types=1);

/*
 * Migraciones desde la terminal (mismo motor que admin/migraciones.php):
 *   php instalar/migrar.php estado
 *   php instalar/migrar.php aplicar                  (exige un «Exportar todo» de menos de 1 hora)
 *   php instalar/migrar.php aplicar --sin-respaldo   (solo para bases de prueba)
 */
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }

require_once dirname(__DIR__) . '/includes/auth.php';
require_once dirname(__DIR__) . '/includes/esquema.php';

$accion = $argv[1] ?? 'estado';
$sinRespaldo = in_array('--sin-respaldo', $argv, true);
$db = favor_db();
$actual = favor_esquema_version($db);
$pendientes = favor_migraciones_pendientes($db);
echo "Versión de la base: $actual · versión del código: " . favor_esquema_objetivo() . "\n";
foreach ($pendientes as $m) printf("  pendiente %03d %s\n", $m['numero'], $m['nombre']);

if ($accion === 'estado') exit(0);
if ($accion !== 'aplicar') {
    fwrite(STDERR, "Uso: php instalar/migrar.php estado | aplicar [--sin-respaldo]\n");
    exit(1);
}
if (!$pendientes) { echo "No hay migraciones pendientes.\n"; exit(0); }
if (!$sinRespaldo) {
    $ultimo = favor_migraciones_ultimo_respaldo();
    if ($ultimo < time() - FAVOR_MIGRACIONES_RESPALDO_MAX) {
        fwrite(STDERR, "Antes de migrar haz un respaldo: php instalar/respaldo-cli.php exportar\n");
        exit(2);
    }
}
$r = favor_migrar($db, 'terminal');
foreach ($r['aplicadas'] as $m) {
    printf("Aplicada %03d %s\n", $m['numero'], $m['nombre']);
    foreach ($m['pasos'] as $p) echo "  · $p\n";
}
if ($r['error']) { fwrite(STDERR, $r['error'] . "\n"); exit(3); }
echo "Versión de la base ahora: {$r['version']}\n";
