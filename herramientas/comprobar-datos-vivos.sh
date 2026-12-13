#!/usr/bin/env bash
# Falla si Git contiene algún dato vivo de herramientas/datos-vivos.txt
# (salvo los .htaccess de las carpetas y las entradas marcadas «en-git»).
set -euo pipefail
cd "$(dirname "$0")/.."
fallos=0
while read -r ruta marca _; do
  [[ -z "$ruta" || "$ruta" == \#* || "${marca:-}" == "en-git" ]] && continue
  while IFS= read -r f; do
    [[ -z "$f" || "$(basename "$f")" == ".htaccess" ]] && continue
    echo "ERROR: dato vivo dentro de Git: $f"; fallos=1
  done < <(git ls-files -- "$ruta")
done < herramientas/datos-vivos.txt
[[ $fallos -eq 0 ]] && echo "OK: ningún dato vivo está en Git."
exit $fallos
