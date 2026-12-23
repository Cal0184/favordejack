# Wikidot · compendio D&D 5e (reglas de 2014)

Sección de Bonfyr ordenada como [dnd5e.wikidot.com](https://dnd5e.wikidot.com/).

## Qué hay

- **SRD 5.1 en español** (`data/*.json`, solo lectura, en Git): 319 conjuros, 12 clases con sus rasgos,
  9 razas, ~240 objetos mágicos y los capítulos de reglas. Material del System Reference Document 5.1
  de Wizards of the Coast (CC BY 4.0), traducción de la comunidad de Foundry VTT
  ([dnd5e-es-compendium](https://github.com/HonzoNebro/dnd5e-es-compendium)).
- **Índice de la wiki**: subclases, linajes, trasfondos, dotes y objetos que no están en el SRD, solo
  con nombre traducido y enlace a la página original.
- **Biblioteca privada del DM** (`privado/<categoría>/<id>.json`): solo la cuenta admin la ve y la edita.
  Es un **dato vivo**: nunca va en Git ni en un paquete; viaja en «Exportar todo». Borrar mueve el archivo
  a `privado/_papelera/`.

## Archivos

| Archivo | Qué hace |
|---|---|
| `index.php` | Página (una sola vista; la dirección `#/categoria/id` decide qué se ve) |
| `api.php` | `GET ?datos=<cat>` sirve el JSON del SRD (Nginx bloquea los .json directos). `POST` = biblioteca privada (admin + CSRF) |
| `lib.php` | Lectura y escritura de la biblioteca privada (`flock` + temporal + `rename`) |
| `assets/` | CSS y JS de la página |
| `herramientas/construir.py` | Regenera `data/*.json` (solo desarrollo, no se sube) |

## Regenerar los datos

```bash
git clone --depth 1 https://github.com/HonzoNebro/dnd5e-es-compendium /tmp/es
git clone --depth 1 https://github.com/5e-bits/5e-database /tmp/5edb
python3 -I wikidot/herramientas/construir.py /tmp/es /tmp/5edb "<portada de dnd5e.wikidot.com guardada .htm>" wikidot/data
```

## Servidor (Nginx)

`privado/` necesita la regla `location ^~ /wikidot/privado/ { deny all; }` en aaPanel (además de la que ya
bloquea todos los `.json`). La carpeta la crea la web al guardar la primera entrada: `wikidot/` debe poder
escribirla el usuario `www`.
