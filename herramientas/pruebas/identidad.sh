#!/usr/bin/env bash
# Pruebas de la fase 2 (diagnóstico de identidad). Solo para la base de PRUEBAS
# con los datos inventados (herramientas/entorno-local.sh).
#
#   herramientas/pruebas/identidad.sh http://127.0.0.1:8080
#
# Comprueba que admin/identidad.php y su CSV no escriben nada en la base, que
# el par de prueba (Aria: Banca + Archivos) aparece, y que guardar o quitar una
# decisión solo escribe en PersonajeFusionPropuesta.
# Necesita MYSQL con permisos de administrador local (por defecto «mariadb»).
set -euo pipefail
cd "$(dirname "$0")/../.."
URL="${1:-http://127.0.0.1:8080}"
URL="${URL%/}"
MYSQL="${MYSQL:-mariadb}"
BASE="bonfyr_pruebas"
CLAVE="${BONFYR_CLAVE_PRUEBA:-prueba-local-123}"
grep -q "$BASE" config.local.php || { echo "config.local.php no es del entorno de pruebas."; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf -- "$TMP"' EXIT
JAR="$TMP/cookies"
fallos=0
ok()  { echo "  ✓ $1"; }
mal() { echo "  ✗ $1"; fallos=$((fallos+1)); }
log_on()  { $MYSQL -e "SET GLOBAL log_output='TABLE'; SET GLOBAL general_log='OFF'; TRUNCATE mysql.general_log; SET GLOBAL general_log='ON';"; }
log_off() { $MYSQL -e "SET GLOBAL general_log='OFF';"; }
escrituras() {
  $MYSQL -N -B -e "SELECT LEFT(REPLACE(CONVERT(argument USING utf8mb4),'\n',' '),140) FROM mysql.general_log
    WHERE command_type IN ('Query','Execute') AND CONVERT(argument USING utf8mb4) REGEXP '^[[:space:]]*(INSERT|UPDATE|DELETE|REPLACE|CREATE|ALTER|DROP|TRUNCATE)'
      AND CONVERT(argument USING utf8mb4) NOT LIKE '%general_log%'"
}
csrf_de() { grep -o 'name="csrf" value="[^"]*"' "$1" | head -1 | sed 's/.*value="//;s/"$//'; }

echo "Identidad de personajes"
curl -s -c "$JAR" -b "$JAR" "$URL/login.php" -o "$TMP/login.html"
curl -s -c "$JAR" -b "$JAR" -o /dev/null --data-urlencode "csrf=$(csrf_de "$TMP/login.html")" \
  --data-urlencode "username=dm" --data-urlencode "password=$CLAVE" --data-urlencode "next=/" "$URL/login.php"

log_on
codigo="$(curl -s -c "$JAR" -b "$JAR" -o "$TMP/identidad.html" -w '%{http_code}' "$URL/admin/identidad.php")"
csv="$(curl -s -c "$JAR" -b "$JAR" -o "$TMP/identidad.csv" -w '%{http_code}' "$URL/admin/identidad.php?csv=1")"
log_off
[[ "$codigo" == "200" ]] && ok "la página abre (200)" || mal "la página da $codigo"
grep -q 'arch-0000000000000000000000000001' "$TMP/identidad.html" && grep -q 'char-j913-aria' "$TMP/identidad.html" \
  && ok "aparece el par de prueba (Aria)" || mal "no aparece el par de Aria"
[[ "$csv" == "200" ]] && [[ "$(wc -l < "$TMP/identidad.csv")" -ge 3 ]] && ok "CSV con cabecera y filas" || mal "CSV incorrecto ($csv)"
w="$(escrituras)"
[[ -z "$w" ]] && ok "ver la página y el CSV no escribe nada" || { mal "escrituras al ver la página:"; echo "$w" | sed 's/^/      /'; }

a="arch-0000000000000000000000000001"; b="char-j913-aria"
csrf="$(csrf_de "$TMP/identidad.html")"
log_on
curl -s -c "$JAR" -b "$JAR" -o /dev/null --data-urlencode "csrf=$csrf" --data-urlencode "a=$a" --data-urlencode "b=$b" \
  --data-urlencode "decision=mismo" --data-urlencode "conservar=$b" --data-urlencode "nota=prueba" "$URL/admin/identidad.php"
log_off
w="$(escrituras)"
otras="$(echo "$w" | grep -v 'PersonajeFusionPropuesta' || true)"
[[ -n "$w" && -z "$otras" ]] && ok "guardar solo escribe en PersonajeFusionPropuesta" || { mal "escrituras inesperadas al guardar:"; echo "$w" | sed 's/^/      /'; }
fila="$($MYSQL -N -B "$BASE" -e "SELECT CONCAT(Decision,'|',IFNULL(Conservar,'')) FROM PersonajeFusionPropuesta WHERE PersonajeA='$a' AND PersonajeB='$b'")"
[[ "$fila" == "mismo|$b" ]] && ok "decisión guardada" || mal "decisión no guardada ($fila)"
[[ "$($MYSQL -N -B "$BASE" -e "SELECT COUNT(*) FROM Personaje WHERE ID IN ('$a','$b')")" == "2" ]] && ok "los dos personajes siguen intactos" || mal "falta algún personaje"
curl -s -c "$JAR" -b "$JAR" -o /dev/null --data-urlencode "csrf=$csrf" --data-urlencode "a=$a" --data-urlencode "b=$b" \
  --data-urlencode "decision=" "$URL/admin/identidad.php"
[[ "$($MYSQL -N -B "$BASE" -e "SELECT COUNT(*) FROM PersonajeFusionPropuesta")" == "0" ]] && ok "quitar la decisión" || mal "no se quitó la decisión"
falso="$(curl -s -c "$JAR" -b "$JAR" -o /dev/null -w '%{http_code}' --data-urlencode "csrf=falso" --data-urlencode "a=$a" --data-urlencode "b=$b" --data-urlencode "decision=mismo" "$URL/admin/identidad.php")"
[[ "$($MYSQL -N -B "$BASE" -e "SELECT COUNT(*) FROM PersonajeFusionPropuesta")" == "0" ]] && ok "sin CSRF válido no se guarda ($falso)" || mal "se guardó con CSRF falso"

echo
if [[ $fallos -eq 0 ]]; then echo "Identidad: todo correcto."; else echo "Identidad: $fallos fallo(s)."; exit 1; fi
