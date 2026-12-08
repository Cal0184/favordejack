#!/usr/bin/env bash
# Crea el zip para subir al servidor con SOLO los archivos que cambiaron entre
# lo que ya está subido (BASE) y lo nuevo (HEAD), sin datos vivos nunca.
#
# Uso: herramientas/empaquetar.sh <commit-del-servidor> [commit-nuevo=HEAD] [salida.zip]
#
# - Excluye todo lo de herramientas/datos-vivos.txt, docs/, .github/ y los .md.
# - No borra nada en el servidor: los archivos eliminados se listan en
#   BORRAR-A-MANO.txt dentro del zip, para revisarlos a mano (nunca los datos
#   vivos que salieron de Git: esos se quedan en el servidor).
# - Añade version.txt con el commit, que admin/verificar.php muestra.
set -euo pipefail
cd "$(dirname "$0")/.."
base="${1:?Indica el commit que está en el servidor}"
head="${2:-HEAD}"
salida="${3:-paquete-$(git rev-parse --short "$head").zip}"
head_full="$(git rev-parse "$head")"

mapfile -t vivos < <(grep -v '^\s*#' herramientas/datos-vivos.txt | awk 'NF{print $1}')
es_excluido() {
  local f="$1"
  case "$f" in
    herramientas/datos-vivos.txt) return 1;;
    docs/*|.github/*|herramientas/*|*.md|.gitignore|.editorconfig) return 0;;
  esac
  for v in "${vivos[@]}"; do
    v="${v%/}"
    [[ "$f" == "$v" || "$f" == "$v/"* ]] && return 0
  done
  return 1
}

incluidos=(); excluidos=(); borrados=()
while IFS=$'\t' read -r estado f1 f2; do
  case "$estado" in
    D) es_excluido "$f1" || borrados+=("$f1");;
    R*) es_excluido "$f1" || borrados+=("$f1"); f="$f2";;&
    R*|A|M|C*) f="${f2:-$f1}"
       if es_excluido "$f"; then excluidos+=("$f"); else incluidos+=("$f"); fi;;
  esac
done < <(git diff --name-status -M "$base" "$head_full")
# herramientas/datos-vivos.txt viaja siempre: admin/verificar.php lo usa.
[[ " ${incluidos[*]-} " == *" herramientas/datos-vivos.txt "* ]] || incluidos+=("herramientas/datos-vivos.txt")

tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
git archive --format=tar "$head_full" -- "${incluidos[@]}" | tar -x -C "$tmp"
printf '%s %s\n' "$(git rev-parse --short "$head_full")" "$(git log -1 --format=%cd --date=short "$head_full")" > "$tmp/version.txt"
if ((${#borrados[@]})); then
  { echo "Archivos que ya no existen en GitHub. NO se borran solos: revísalos antes."; printf '%s\n' "${borrados[@]}"; } > "$tmp/BORRAR-A-MANO.txt"
fi
rm -f "$salida"; (cd "$tmp" && zip -qr -X - .) > "$salida"
echo "Paquete: $salida  (${#incluidos[@]} archivos; ${#excluidos[@]} excluidos por ser datos vivos o documentación; ${#borrados[@]} borrados listados)"
for f in "${excluidos[@]-}"; do [[ -n "$f" ]] && echo "  excluido: $f"; done
# Última comprobación: ningún dato vivo dentro del zip.
for v in "${vivos[@]}"; do
  if unzip -Z1 "$salida" | grep -qx -- "${v%/}\(/.*\)\?"; then echo "ERROR: el paquete contiene $v"; exit 1; fi
done
