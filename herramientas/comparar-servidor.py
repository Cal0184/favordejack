#!/usr/bin/env python3
"""Compara las huellas del servidor (admin/verificar.php → «Descargar huellas»)
con un commit de GitHub.

Uso:  python3 -I herramientas/comparar-servidor.py huellas-servidor.json [commit]
      (commit por defecto: HEAD)

Solo lee: no cambia el repositorio. Lista los archivos que son distintos,
los que están solo en el servidor y los que están solo en Git, y para cada
archivo distinto dice si coincide con alguna versión antigua de Git.
"""
import hashlib, json, subprocess, sys

def git(*args, binary=False):
    out = subprocess.run(["git", *args], check=True, capture_output=True)
    return out.stdout if binary else out.stdout.decode()

def main():
    if len(sys.argv) < 2:
        print(__doc__); return 2
    servidor = json.load(open(sys.argv[1], encoding="utf-8"))["archivos"]
    commit = sys.argv[2] if len(sys.argv) > 2 else "HEAD"
    excluir = ("docs/", "herramientas/", ".github/", "CLAUDE.md", "README.md", ".gitignore", ".editorconfig")
    vivos = [l.split()[0] for l in git("show", f"{commit}:herramientas/datos-vivos.txt").splitlines()
             if l.strip() and not l.startswith("#")] if "herramientas/datos-vivos.txt" in git("ls-tree", "-r", "--name-only", commit) else []
    en_git = {}
    for ruta in git("ls-tree", "-r", "--name-only", commit).splitlines():
        if ruta.startswith(excluir) or any(ruta == v.rstrip("/") or ruta.startswith(v.rstrip("/") + "/") for v in vivos):
            continue
        en_git[ruta] = hashlib.sha256(git("show", f"{commit}:{ruta}", binary=True)).hexdigest()
    distintos = sorted(r for r in en_git if r in servidor and servidor[r] != en_git[r])
    solo_servidor = sorted(r for r in servidor if r not in en_git)
    solo_git = sorted(r for r in en_git if r not in servidor)
    iguales = len(en_git) - len(distintos) - len(solo_git)
    print(f"Commit {commit}: {iguales} iguales, {len(distintos)} distintos, "
          f"{len(solo_servidor)} solo en el servidor, {len(solo_git)} solo en Git.\n")
    for r in distintos:
        nota = "no coincide con ninguna versión de Git"
        for c in git("log", "--all", "--format=%h", "--", r).split():
            try:
                if hashlib.sha256(git("show", f"{c}:{r}", binary=True)).hexdigest() == servidor[r]:
                    nota = "= versión antigua " + git("log", "-1", "--format=%h %ad %s", "--date=short", c).strip()[:90]
                    break
            except subprocess.CalledProcessError:
                pass
        print(f"DISTINTO      {r}  ({nota})")
    for r in solo_servidor: print(f"SOLO SERVIDOR {r}")
    for r in solo_git: print(f"SOLO GIT      {r}")
    return 0

if __name__ == "__main__":
    sys.exit(main())
