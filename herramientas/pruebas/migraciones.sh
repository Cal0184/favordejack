#!/usr/bin/env bash
# Pruebas de la fase 1 (migraciones controladas). Solo para la base de PRUEBAS.
#
#   herramientas/pruebas/migraciones.sh http://127.0.0.1:8080
#
# Comprueba:
#  1. Una visita normal (todas las pruebas de humo) no ejecuta CREATE / ALTER /
#     SHOW COLUMNS: se mira el registro general de consultas de MariaDB.
#  2. Ejecutar las migraciones otra vez no cambia nada (misma estructura).
#  3. Una base «vieja» (sin schema_version) sigue funcionando y queda con la
#     migración 001 pendiente; al aplicarlas vuelve a la última versión.
# Necesita: MYSQL con permisos de administrador local (por defecto «mariadb»)
# y el entorno creado con herramientas/entorno-local.sh.
set -euo pipefail
cd "$(dirname "$0")/../.."
URL="${1:-http://127.0.0.1:8080}"
MYSQL="${MYSQL:-mariadb}"
BASE="bonfyr_pruebas"
grep -q "$BASE" config.local.php || { echo "config.local.php no es del entorno de pruebas."; exit 1; }

fallos=0
OBJETIVO="$(php -r 'require "includes/esquema.php"; echo favor_esquema_objetivo();')"
ok()   { echo "  ✓ $1"; }
mal()  { echo "  ✗ $1"; fallos=$((fallos+1)); }
sqlv() { $MYSQL -N -B "$BASE" -e "$1"; }
estructura() {
  sqlv "SELECT MD5(GROUP_CONCAT(x ORDER BY x SEPARATOR '|')) FROM (
          SELECT CONCAT_WS(':',TABLE_NAME,COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,IFNULL(COLUMN_DEFAULT,'~')) x FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='$BASE' AND TABLE_NAME<>'FavorMigracion'
          UNION ALL SELECT CONCAT_WS(':',TABLE_NAME,INDEX_NAME,COLUMN_NAME,SEQ_IN_INDEX) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA='$BASE' AND TABLE_NAME<>'FavorMigracion') t"
}

echo "1. Visitas sin cambios de estructura"
$MYSQL -e "SET GLOBAL log_output='TABLE'; SET GLOBAL general_log='OFF'; TRUNCATE mysql.general_log; SET GLOBAL general_log='ON';"
php herramientas/pruebas/humo.php "$URL" > /tmp/humo-migraciones.log 2>&1 || { tail -5 /tmp/humo-migraciones.log; mal "las pruebas de humo fallaron"; }
$MYSQL -e "SET GLOBAL general_log='OFF';"
ddl="$($MYSQL -N -B -e "SELECT LEFT(REPLACE(CONVERT(argument USING utf8mb4),'\n',' '),120) FROM mysql.general_log
        WHERE command_type='Query' AND CONVERT(argument USING utf8mb4) REGEXP '^[[:space:]]*(CREATE|ALTER|DROP|SHOW[[:space:]]+COLUMNS)'
          AND CONVERT(argument USING utf8mb4) NOT LIKE '%general_log%'")"
total="$($MYSQL -N -B -e "SELECT COUNT(*) FROM mysql.general_log WHERE command_type='Query'")"
if [[ "$total" -lt 50 ]]; then mal "el registro de consultas casi vacío ($total): ¿funcionan las pruebas?"; elif [[ -z "$ddl" ]]; then ok "0 sentencias de estructura en $total consultas"; else mal "sentencias de estructura durante las visitas:"; echo "$ddl" | sed 's/^/      /'; fi
$MYSQL -e "TRUNCATE mysql.general_log;"

echo "2. Ejecutar dos veces no cambia nada (versión objetivo: $OBJETIVO)"
antes="$(estructura)"
salida="$(php instalar/migrar.php aplicar --sin-respaldo)"
echo "$salida" | grep -q "No hay migraciones pendientes" && ok "sin pendientes tras migrar" || mal "quedaban pendientes: $salida"
sqlv "DELETE FROM FavorMeta WHERE Clave='schema_version'"
salida="$(php instalar/migrar.php aplicar --sin-respaldo)"
echo "$salida" | grep -q "no se cambió nada" && ok "repetir la 001 no cambia nada" || mal "la 001 hizo cambios al repetirla: $salida"
[[ "$(estructura)" == "$antes" ]] && ok "estructura idéntica" || mal "la estructura cambió"
[[ "$(sqlv "SELECT Valor FROM FavorMeta WHERE Clave='schema_version'")" == "$OBJETIVO" ]] && ok "schema_version = $OBJETIVO" || mal "schema_version no es $OBJETIVO"

echo "3. Base vieja (sin schema_version) sigue funcionando"
sqlv "DELETE FROM FavorMeta WHERE Clave='schema_version'"
php instalar/migrar.php estado | grep -q "pendiente 001" && ok "la 001 aparece pendiente" || mal "no aparece pendiente"
php herramientas/pruebas/humo.php "$URL" > /tmp/humo-vieja.log 2>&1 && ok "humo correcto con la base sin migrar" || { tail -5 /tmp/humo-vieja.log; mal "humo falla con la base sin migrar"; }
php instalar/migrar.php aplicar --sin-respaldo > /dev/null
[[ "$(sqlv "SELECT Valor FROM FavorMeta WHERE Clave='schema_version'")" == "$OBJETIVO" ]] && ok "vuelve a la versión $OBJETIVO" || mal "no volvió a la versión $OBJETIVO"
[[ "$(sqlv "SELECT COUNT(*) FROM FavorMigracion WHERE Resultado='ok'")" -ge 3 ]] && ok "registro en FavorMigracion" || mal "falta el registro"

echo
if [[ $fallos -eq 0 ]]; then echo "Migraciones: todo correcto."; else echo "Migraciones: $fallos fallo(s)."; exit 1; fi
