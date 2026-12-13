#!/usr/bin/env bash
# Pruebas de la fase 3 (servicio único de personaje). Solo para la base de
# PRUEBAS con los datos inventados (herramientas/entorno-local.sh) y la
# migración 003 aplicada.
#
#   herramientas/pruebas/personaje.sh http://127.0.0.1:8080
#
# Comprueba: un personaje nuevo de la Banca recibe un ID del servidor (p-…),
# no el del navegador; la jugadora no puede tocar personajes ajenos y sí los
# suyos; y un alias (ID antiguo) lleva al personaje que vale en Inventario,
# hoja de personaje, Relaciones y Banca.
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
fallos=0
ok()  { echo "  ✓ $1"; }
mal() { echo "  ✗ $1"; fallos=$((fallos+1)); }
sqlv() { $MYSQL -N -B "$BASE" -e "$1"; }
csrf_de() { grep -o 'name="csrf" value="[^"]*"' "$1" | head -1 | sed 's/.*value="//;s/"$//'; }
entrar() { # entrar <tarro> <usuario>
  curl -s -c "$1" -b "$1" "$URL/login.php" -o "$TMP/login.html"
  curl -s -c "$1" -b "$1" -o /dev/null --data-urlencode "csrf=$(csrf_de "$TMP/login.html")" \
    --data-urlencode "username=$2" --data-urlencode "password=$CLAVE" --data-urlencode "next=/" "$URL/login.php"
}
banca() { # banca <tarro> <accion> <json>  → cuerpo de la respuesta
  local token
  token="$(curl -s -c "$1" -b "$1" "$URL/bancadigital/api.php?action=state" | php -r 'echo json_decode(stream_get_contents(STDIN), true)["csrf"] ?? "";')"
  curl -s -c "$1" -b "$1" -H 'Content-Type: application/json' -H "X-CSRF-Token: $token" \
    --data "$3" "$URL/bancadigital/api.php?action=$2"
}
campo() { php -r '$d=json_decode(stream_get_contents(STDIN), true); $v=$d; foreach (explode(".", $argv[1]) as $k) $v=$v[$k] ?? null; echo is_scalar($v) ? (is_bool($v) ? ($v ? "true" : "false") : $v) : "";' "$1"; }

JUG="$TMP/jugadora"; DM="$TMP/dm"
entrar "$JUG" jugadora
entrar "$DM" dm

echo "1. ID del servidor para personajes nuevos de la Banca"
r="$(banca "$JUG" save_character '{"character":{"id":"provisional-del-navegador","playerId":"J901","name":"Nueva Prueba","description":"","notes":""}}')"
nuevo="$(echo "$r" | campo character.id)"
[[ "$nuevo" =~ ^p-[0-9a-f]{24}$ ]] && ok "el servidor le dio el ID $nuevo" || mal "ID inesperado: $nuevo ($r)"
[[ "$(sqlv "SELECT COUNT(*) FROM Personaje WHERE ID='provisional-del-navegador'")" == "0" ]] && ok "no se guardó el ID del navegador" || mal "se guardó el ID del navegador"
r="$(banca "$JUG" save_character "{\"character\":{\"id\":\"$nuevo\",\"playerId\":\"J901\",\"name\":\"Nueva Prueba 2\",\"description\":\"\",\"notes\":\"\"}}")"
[[ "$(echo "$r" | campo ok)" == "true" && "$(echo "$r" | campo character.id)" == "$nuevo" ]] && ok "editarlo después conserva el ID" || mal "editar falló: $r"
sqlv "DELETE FROM Personaje WHERE ID='$nuevo'"

echo "2. Una sola regla de permiso"
r="$(banca "$JUG" save_character '{"character":{"id":"char-j902-borin","playerId":"J902","name":"Borin hackeado","description":"","notes":""}}')"
[[ "$(echo "$r" | campo ok)" != "true" && "$(sqlv "SELECT Nombre FROM Personaje WHERE ID='char-j902-borin'")" == "Borin" ]] && ok "Banca: no edita un personaje ajeno" || mal "Banca: editó uno ajeno ($r)"
r="$(banca "$JUG" save_character '{"character":{"id":"char-j901-brisa","playerId":"J901","name":"Brisa","description":"Exploradora","notes":"nota de prueba"}}')"
[[ "$(echo "$r" | campo ok)" == "true" ]] && ok "Banca: edita el suyo" || mal "Banca: no pudo editar el suyo ($r)"
r="$(banca "$DM" save_character '{"character":{"id":"char-j902-borin","playerId":"J902","name":"Borin","description":"Herrero","notes":""}}')"
[[ "$(echo "$r" | campo ok)" == "true" ]] && ok "Banca: el DM edita cualquiera" || mal "Banca: el DM no pudo ($r)"

echo "3. Alias: un ID antiguo lleva al personaje que vale"
sqlv "INSERT INTO PersonajeAlias (AliasID, PersonajeID, Origen) VALUES ('alias-prueba-aria','arch-0000000000000000000000000001','prueba')"
c="$(curl -s -o "$TMP/hoja.html" -w '%{http_code}' -b "$JUG" "$URL/archivosdelgremio/hoja.php?id=alias-prueba-aria")"
[[ "$c" == "200" ]] && ok "hoja.php con el alias (200)" || mal "hoja.php con el alias da $c"
inv="$(curl -s -b "$JUG" "$URL/inventario/api.php?action=inventory&characterId=alias-prueba-aria")"
[[ "$(echo "$inv" | campo data.character.id)" == "arch-0000000000000000000000000001" ]] && ok "Inventario con el alias" || mal "Inventario con el alias: $inv"
mov="$(curl -s "$URL/bancadigital/api.php?action=movements&character_id=alias-prueba-aria")"
[[ "$(echo "$mov" | campo ok)" == "true" ]] && ok "Banca (historial) con el alias" || mal "Banca con el alias: $mov"
c="$(curl -s -o "$TMP/rel.html" -w '%{http_code}' -b "$JUG" "$URL/archivosdelgremio/relaciones.php?character=alias-prueba-aria")"
[[ "$c" == "200" ]] && ok "Relaciones con el alias (200)" || mal "Relaciones con el alias da $c"
sqlv "DELETE FROM PersonajeAlias WHERE AliasID='alias-prueba-aria'"
c="$(curl -s -o /dev/null -w '%{http_code}' -b "$JUG" "$URL/archivosdelgremio/hoja.php?id=alias-prueba-aria")"
[[ "$c" == "404" ]] && ok "sin el alias, ese ID no existe (404)" || mal "sin alias da $c"

echo
if [[ $fallos -eq 0 ]]; then echo "Personaje: todo correcto."; else echo "Personaje: $fallos fallo(s)."; exit 1; fi
