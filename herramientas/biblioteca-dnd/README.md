# Biblioteca D&D 5e · herramienta local

Herramienta para Windows 11 (también funciona en Linux y macOS) que arma una biblioteca de D&D 5e
**en español**, ordenada y navegable, a partir de **tus propios archivos**. Todo corre en tu PC,
es gratuita y no usa servicios de pago.

> Guía paso a paso para instalarla y usarla: **[COMO-USAR.md](COMO-USAR.md)**.
> Esta carpeta es una herramienta local: **no se sube al servidor** de Bonfyr.

| Fase | Orden | Qué hace |
|---|---|---|
| 1 | `indexar` | Lee la navegación pública de dnd5e.wikidot.com y crea un índice JSON con nombres, categorías, subcategorías, enlaces, relaciones y duplicados. Separa oficial, Homebrew y Unearthed Arcana, y excluye las reglas de 2024. |
| 1 | `descargar` | Guarda en tu PC el texto de las páginas del índice (todas, o por categoría y origen) en `entrada/wikidot/`, para que la biblioteca no dependa de la wiki: las clases quedan con sus subclases dentro de tu biblioteca. |
| 2 | `procesar` | Importa los HTML, Markdown, TXT y PDF que copies en `entrada/`. Quita publicidad y menús, conserva tablas, encabezados, listas y referencias, y escribe una entrada Markdown por tema. |
| 3 | `traducir` | Traduce las entradas con un motor local (por defecto Ollama con `translategemma:12b`; Argos y LibreTranslate como alternativa) y el diccionario de D&D 5e. Conserva cifras, dados, CD y distancias en pies, traduce las frases de reglas con la forma oficial, deja el nombre original junto a la traducción, muestra velocidad y tiempo restante, se puede cortar y retomar, y permite repetir solo las entradas con avisos. |
| 4 | `exportar` | Genera Markdown y JSON, índice maestro, enlaces internos, SQLite (con búsqueda de texto), SQL para MariaDB, el formato de «Mi biblioteca» del Wikidot de Bonfyr y los ZIP. |

## Instalación

1. Instala Python 3.11 o superior desde python.org (o deja que `instalar.bat` lo instale con winget).
2. Doble clic en **`instalar.bat`**. Crea el entorno `.venv` dentro de esta carpeta e instala:
   * básico: `requests`, `beautifulsoup4` ([requirements.txt](requirements.txt));
   * PDF (opcional): `pymupdf4llm` + `pypdf` ([requirements-pdf.txt](requirements-pdf.txt));
   * traductor Argos (opcional, para PC sin tarjeta gráfica): `ctranslate2` + `sentencepiece` ([requirements-argos.txt](requirements-argos.txt)) y el modelo inglés→español.

   El traductor predeterminado es **Ollama** (aparte, desde <https://ollama.com>) con el modelo
   `translategemma:12b`: después de instalar Ollama, en una ventana de comandos, `ollama pull translategemma:12b`.

   `instalar.bat /todo` instala todo sin preguntar; `instalar.bat /minimo` solo lo básico.
3. Doble clic en **`iniciar.bat`** para abrir el menú.

En Linux o macOS: `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt -r requirements-pdf.txt -r requirements-argos.txt`,
y después `.venv/bin/python -m biblioteca_dnd`.

## Uso

Sin argumentos, `iniciar.bat` abre un menú. También acepta órdenes:

```
iniciar.bat indexar [--desde-archivo portada.html] [--profundidad 1|2|3] [--limite N]
iniciar.bat descargar [--categoria clases …] [--origen oficial|homebrew|ua] [--limite N] [--forzar]
iniciar.bat procesar [--forzar]
iniciar.bat traducir [--motor ollama|argos|libretranslate|diccionario] [--forzar] [--limite N] [--categoria conjuros]
                     [--defectuosas] [--entrada spell:fireball]
iniciar.bat exportar [--sin-zip]
iniciar.bat todo [--indexar] [--descargar] [--motor …] [--sin-zip]      (fases 2, 3 y 4 seguidas)
iniciar.bat estado
iniciar.bat probar-motor [--motor …] ["texto en inglés"]
iniciar.bat modelos [listar | instalar | desde-archivo RUTA]
iniciar.bat preparar
```

Opciones generales: `--config otro.toml` y `--detallado` (todos los mensajes también en pantalla).

## Carpetas

| Carpeta | Contenido |
|---|---|
| `entrada/` | Tus archivos. Las subcarpetas ayudan a clasificar: `conjuros`, `clases`, `razas`, `trasfondos`, `dotes`, `objetos`, `reglas`, `varios` (categoría) y `homebrew`, `ua` (origen). Lo que empieza por `_` se ignora. |
| `entrada/wikidot/` | Las páginas de la wiki que guarda `descargar`: `<categoría>/<página>.html`. |
| `indice/` | `indice-wikidot.json` y `indice-wikidot.md` (fase 1; marca las páginas ya guardadas en tu PC). |
| `trabajo/entradas/` | Una entrada Markdown por tema, en inglés (fase 2). |
| `trabajo/traducidas/` | Las mismas entradas en español (fase 3). |
| `trabajo/memoria-traduccion.sqlite` | Cada frase ya traducida: permite reanudar y no repetir trabajo. |
| `salida/` | Exportación y ZIP (fase 4). |
| `registros/` | Un registro por ejecución y `avisos-traduccion.md`. |
| `modelos/` | Modelos de Argos. |
| `diccionario/` | `dnd5e-es.json` (incluido) y tus archivos `personal.json`, `mecanicas.json`, `correcciones.json`. |

Ninguna de estas carpetas de datos va a Git (ver `.gitignore`).

## Fase 1 · Índice de la wiki

* Lee la portada de `https://dnd5e.wikidot.com/` (solo el contenido central; los menús de Wikidot se ignoran).
* Con `profundidad = 2` (por defecto) abre también las páginas «lista» (conjuros, linajes, trasfondos,
  dotes, objetos, clases…) para registrar sus entradas. Con `3` abre cada entrada solo para anotar sus
  enlaces (miles de pedidos; se puede cortar y retomar).
* Respeta `robots.txt`, espera `pausa_segundos` entre pedidos, reintenta con espera creciente y guarda
  una caché de una semana en `cache/`.
* Origen: Unearthed Arcana si la página termina en `-ua` o aparece bajo «UA», Homebrew si termina en
  `-hb` o aparece bajo «Homebrew»; si no, oficial.
* 2024: cualquier enlace a `dnd2024.wikidot.com` o con «2024» / «One D&D» va a la lista `excluidas`.
* Duplicados: el índice lista los enlaces repetidos en una misma página, las direcciones distintas que
  llevan a la misma página y los títulos repetidos.
* Si no hay conexión, guarda la portada desde el navegador y usa `indexar --desde-archivo portada.html`.

### Guardar el texto de las páginas (`descargar`)

El índice solo tiene nombres y enlaces. `descargar` baja el texto de las páginas del índice y lo deja
en `entrada/wikidot/<categoría>/<página>.html`, igual que «Guardar como» del navegador (con su
dirección). La fase 2 las convierte en entradas, la 3 las traduce y la 4 cambia cada enlace a la wiki
por un enlace a tu copia. Así, por ejemplo, la página de una clase enlaza a sus subclases dentro de tu
biblioteca y ya no hace falta que la wiki siga en línea.

* Todas las páginas, o solo algunas: `--categoria clases` (clases y subclases), `--origen oficial`…
* Misma pausa, `robots.txt` y reintentos que el índice: unas 1.800 páginas por hora como mucho.
* Se puede cortar cuando quieras: lo ya guardado no se vuelve a pedir (`--forzar` para repetirlo).
  Las que fallan se reintentan la próxima vez.
* Las páginas que ya tienes en `entrada` (guardadas a mano, o una entrada con esa `url`) no se
  descargan otra vez, para no duplicarlas.
* En el menú está en la opción 1: después del índice, pregunta qué guardar (Enter = todo).

Estructura de `indice-wikidot.json`: `resumen`, `arbol` (secciones → subsecciones → páginas),
`paginas` (una ficha por página: título, título en español si está en el diccionario, categoría,
subcategoría, origen, tipo, dónde aparece y a qué enlaza), `relaciones` (`desde`, `hacia`, `tipo`:
menu, lista, subpagina o enlace), `duplicados`, `excluidas` y `externos`.

## Fase 2 · Procesamiento

* **HTML**: páginas guardadas desde el navegador (Ctrl+S). Si es de Wikidot, toma la dirección de la
  página, sus etiquetas y migas; abre los bloques plegables, convierte las pestañas en secciones y quita
  menús, publicidad, comentarios y pies.
* **PDF**: con PyMuPDF (columnas, tablas, encabezados, sin encabezados ni pies repetidos). Sin PyMuPDF
  usa pypdf (solo texto). Cada página deja una marca para saber en qué página empieza cada entrada.
* **TXT**: detecta títulos, listas y tablas separadas por tabuladores.
* **Markdown**: se respeta tal cual; puede llevar cabecera `---` con `titulo`, `categoria`, `origen`,
  `fuente`, `url`, `etiquetas`.
* `dividir_nivel = 2` (en `config.toml` o en una regla por archivo) parte un libro en una entrada por
  cada `##`.
* Solo vuelve a procesar los archivos que cambiaron. Si borras un archivo de `entrada`, sus entradas se
  quitan.

Cada entrada es un Markdown con cabecera de metadatos (`id`, `titulo`, `categoria`, `subcategoria`,
`origen`, `fuente`, `pagina`, `url`, `archivo`, `idioma`, `etiquetas`, `enlaces`, `hash`…).

## Fase 3 · Traducción

### Motores

| Motor | Calidad | Requisitos |
|---|---|---|
| `ollama` (por defecto) | La mejor | [Ollama](https://ollama.com) instalado y `ollama pull translategemma:12b` (pide una tarjeta gráfica de unos 10–12 GB, por ejemplo una RTX 3060 de 12 GB). Con menos memoria, `translategemma:4b`. Otros modelos con `estilo = "general"`. |
| `argos` (opcional) | Buena para reglas | Sin tarjeta gráfica ni internet. CTranslate2 + modelo de Argos (menú 8, `iniciar.bat modelos instalar`, o copia un `.argosmodel` a `modelos/`). No necesita PyTorch. |
| `libretranslate` | Como Argos | Un servidor LibreTranslate en tu PC (`url` en `config.toml`). |
| `diccionario` | Solo términos | Para probar el resto del proceso. |

### Qué se protege

Antes de traducir, lo que el traductor no debe cambiar se reemplaza por marcadores y después se repone:

* dados (`2d6 + 3`, `7 (2d6)`), `+5 to hit` → `+5 a impactar`, `DC 15` → `CD 15`, `AC 18` → `CA 18`;
* distancias en pies: `30 feet` / `30 ft.` → `30 pies`, `range 80/320 ft.` → `alcance 80/320 pies`;
* monedas: `50 gp` → `50 po` (pc, pp, pe, po, ppt), libras, millas;
* niveles: `3rd-level evocation` → `evocación de nivel 3`, `2nd-level spell slot` → `espacio de conjuro de nivel 2`,
  `a spell slot of 4th level or higher` → `un espacio de conjuro de nivel 4 o superior`,
  `for each slot level above 3rd` → `por cada nivel del espacio de conjuro por encima del nivel 3`;
* áreas y medidas: `20-foot-radius sphere` → `esfera de 20 pies de radio`, `15-foot cone` → `cono de 15 pies`,
  `10 feet high` → `10 pies de altura` (también radio, diámetro, profundidad, longitud, ancho, grosor y lado),
  `within 30 feet` → `a 30 pies o menos`;
* tiempos: `1 action`, `1 bonus action`, `10 minutes`, `1 round` → `1 acción`, `1 acción adicional`, `10 minutos`, `1 asalto`;
* frases de reglas (`proteger_reglas = true`): `8d6 fire damage` → `8d6 de daño de fuego`,
  `DC 15 Dexterity saving throw` → `tirada de salvación de Destreza CD 15`, `DC 13 Wisdom (Perception) check` →
  `prueba de Sabiduría (Percepción) CD 13`, `half as much damage on a successful one`, `spell save DC`,
  `temporary hit points`, `melee weapon attack`…;
* rótulos de las fichas (`proteger_campos = true`): `**Casting Time:** 1 action` → `**Tiempo de lanzamiento:** 1 acción`,
  `Range`, `Components`, `Duration`, `At Higher Levels`, `Prerequisite`… y valores como `Self`, `Touch` o `Instantaneous`;
* código, HTML, direcciones, imágenes y enlaces;
* los términos y nombres del diccionario.

Las reglas propias de `diccionario/mecanicas.json` se aplican **antes** que las incorporadas, así que
mandan sobre ellas.

Después se corrigen los artículos según el género del término («una tirada de salvación»).

### Validación y recuperación

* Si el traductor pierde, repite o cambia un marcador, o devuelve el texto en inglés, el párrafo se
  traduce **oración por oración** (primero con marcadores, después con una protección más simple y por
  último sin protección, comprobando cifras, dados y pies). Una oración que no sale bien queda en inglés
  con un aviso, nunca a medias.
* Cada entrada se compara con el original: **mismas cifras y dados**, ninguna distancia en pies perdida,
  nada pasado a metros, y el mismo número de encabezados, elementos de lista y filas de tabla. Si algo no
  coincide, la entrada queda marcada `revisar: true` y el aviso va a `registros/avisos-traduccion.md`.
* Se corrige el Markdown que rompen los traductores: saltos de línea dentro de una celda o un título,
  `|` sueltos en tablas, viñetas o `#` añadidos.

### Repetir solo las defectuosas y probar una entrada

* `iniciar.bat traducir --defectuosas` (menú 3 → **D**) traduce otra vez **solo** las entradas con avisos
  o errores, con una variación del motor para que no salga lo mismo.
* `iniciar.bat traducir --entrada spell:fireball` (menú 3 → escribe el nombre) traduce una sola entrada y
  la muestra con sus avisos. Sirve la clave, el id, el final de la dirección de la wiki o el título.

### Progreso

Mientras traduce muestra cuántas lleva, las palabras por minuto, el tiempo que falta y la hora
aproximada de término («1.234 palabras/min · quedan ~2 h 10 min (hacia las 23:40)»). La descarga de la
fase 1 muestra lo mismo en páginas.

Los nombres se muestran con el original: el título como «Bola de fuego (Fireball)» y, según
`mostrar_original`, también la primera vez que aparece cada nombre en el texto.

### Reanudar

Cada frase traducida se guarda al momento en `trabajo/memoria-traduccion.sqlite`. Si cierras la
ventana o pulsas Ctrl+C, vuelve a ejecutar `traducir` y sigue donde iba. Las entradas ya traducidas y
sin cambios se saltan (`--forzar` para repetirlas). Cambiar de motor, de modelo, del diccionario o de las
opciones de `[traduccion]` traduce de nuevo.

### Diccionario

`diccionario/dnd5e-es.json` trae unos 1.600 términos y nombres: reglas, estados, características,
habilidades, tipos de daño, escuelas, tamaños, tipos de criatura, acciones, monedas, rarezas, clases,
rasgos de clase, y los nombres en español del SRD 5.1 (conjuros y objetos mágicos) y del índice del
Wikidot de Bonfyr (subclases, dotes, trasfondos y linajes).

Para cambiar o añadir términos **no edites ese archivo**: usa `diccionario/personal.json` (lo crea
`iniciar.bat preparar` desde `personal.ejemplo.json`). Lo que pongas ahí manda.

```json
{
  "secciones": [
    {
      "nombre": "mis términos",
      "tipo": "termino",
      "coincidir": "minusculas",
      "uso": "texto",
      "palabra_suelta": true,
      "entradas": [
        ["saving throw", "tirada de salvación", "saving throws", "tiradas de salvación"],
        {"en": "tremorsense", "es": "sentido de la vibración"}
      ]
    }
  ]
}
```

* `tipo`: `termino` (reglas) o `nombre` (conjuros, objetos, rasgos…; se muestran con el original).
* `coincidir`: `minusculas` (sin distinguir mayúsculas) o `exacto` (solo como está escrito).
* `uso`: `texto` (también dentro de las frases) o `titulos` (solo títulos, enlaces, cursivas y celdas).
* `palabra_suelta: false`: los nombres de una sola palabra solo se usan cuando son el texto completo.
* cada entrada: `[inglés, español]` o `[inglés, español, plural inglés, plural español]`.

Además, con expresiones regulares (ver los `*.ejemplo.json`):

* `mecanicas.json`: frases que se protegen antes de traducir, por ejemplo
  `["\\b(\\d+)-foot cone\\b", "cono de \\1 pies"]`;
* `correcciones.json`: arreglos del español después de traducir, por ejemplo
  `["\\bpuntos de vida\\b", "puntos de golpe"]`.

## Fase 4 · Exportación

En `salida/biblioteca/`:

| Archivo | Contenido |
|---|---|
| `INDICE.md` | Índice para leer, por categoría y subcategoría, con marca Homebrew / UA. |
| `markdown/<categoría>/<id>.md` | Una entrada por archivo; los enlaces a la wiki que ya están en la biblioteca pasan a ser enlaces internos (`../conjuros/fireball.md`). |
| `json/<categoría>/<id>.json` | Lo mismo en JSON, con el original en inglés si `incluir_original = true`. |
| `indice-maestro.json` | Categorías, entradas, enlaces reconstruidos, enlaces a páginas que faltan, entradas de la wiki aún no incluidas y posibles duplicados. |
| `biblioteca.sqlite` | Tablas `entrada`, `enlace`, `etiqueta`, `categoria`, `glosario`, `wikidot_pagina` y búsqueda de texto completo `busqueda` (FTS5). |
| `mariadb/biblioteca-mariadb.sql` | `CREATE TABLE IF NOT EXISTS` + `INSERT … ON DUPLICATE KEY UPDATE` (utf8mb4, índice FULLTEXT). No borra nada. |
| `bonfyr/privado/<categoría>/<id>.json` | Formato de «Mi biblioteca» del Wikidot de Bonfyr (texto convertido al Markdown sencillo que muestra esa página; las entradas de más de 400 KB se parten). |

Y los ZIP `salida/biblioteca-dnd-<fecha>.zip` (todo) y `salida/mi-biblioteca-bonfyr-<fecha>.zip`
(solo la carpeta `privado/`).

Ejemplo de búsqueda en SQLite:

```sql
SELECT e.categoria, e.titulo FROM busqueda b JOIN entrada e ON e.clave = b.clave
WHERE busqueda MATCH 'bola fuego' ORDER BY rank LIMIT 20;
```

### Integración con PHP y MariaDB

`biblioteca-mariadb.sql` crea `BibliotecaEntrada` y `BibliotecaEnlace` (prefijo configurable). Para
usarlo en Bonfyr, las tablas deben entrar con una **migración numerada** (`instalar/migraciones/`,
desde la 011) aprobada por el dueño y con respaldo previo, como pide `CLAUDE.md`; después basta con
importar el archivo. Para pruebas locales sirve importarlo directo en una base vacía.

## Configuración

`config.toml` se crea la primera vez a partir de [config.ejemplo.toml](config.ejemplo.toml), que
explica cada opción. Las más útiles:

* `procesar.dividir_nivel` y las reglas `[[procesar.reglas]]` por archivo o carpeta;
* `traduccion.motor` (por defecto `ollama`), `traduccion.mostrar_original`, `proteger_reglas` y `proteger_campos`;
* `motores.ollama.modelo` (por defecto `translategemma:12b`), `temperatura_reintento` (variación al repetir
  las defectuosas) y `mantener_cargado` (cuánto tiempo deja Ollama el modelo en la tarjeta gráfica).
* `exportar.*` para activar o desactivar SQLite, MariaDB, «Mi biblioteca» y ZIP.

## Problemas frecuentes

| Problema | Solución |
|---|---|
| «Ollama no responde» | Abre Ollama (queda junto al reloj de Windows) y comprueba en una ventana de comandos que `ollama list` responda. |
| «Ollama no tiene el modelo…» | En una ventana de comandos: `ollama pull translategemma:12b` (se descarga una sola vez). |
| Ollama va muy lento | El modelo no cabe en la tarjeta gráfica: cierra juegos o programas pesados, o usa `translategemma:4b`. |
| «Falta el modelo inglés→español» (Argos) | Menú 8, o descarga el `.argosmodel` desde el índice de Argos y usa `modelos desde-archivo RUTA`. |
| Un PDF sale vacío | Es un PDF escaneado (imágenes). Activa `pdf_ocr` (necesita Tesseract) o usa otro archivo. |
| Muchos avisos «cifras distintas» | Revisa esas entradas en `trabajo/traducidas` y repítelas con menú 3 → D. |
| No se puede borrar `salida/biblioteca` | Cierra los archivos abiertos de esa carpeta (Excel, visor de SQLite…) y vuelve a exportar. |
| El texto se ve con símbolos raros | Abre los archivos como UTF-8 (VS Code, Obsidian o el Bloc de notas de Windows 11 lo hacen solo). |

## Cambios de la versión 1.2.0

* Integra las mejoras del complemento V3 (ya no hace falta `bonfyr_v3.py`, `Menu-V3.bat` ni
  `Probar-V3.bat`; si están en la carpeta, `iniciar.bat` los mueve a `complemento-v3-retirado/`).
* Ollama con `translategemma:12b` es el motor predeterminado; Argos sigue como opción.
* Marcadores `[1]` en vez de `⟦1⟧`, más mecánicas protegidas, rótulos de fichas y frases de reglas.
* El título de las páginas de la wiki ya no sale como «DND 5th Edition»: se toma de la página o del índice.
* Recuperación por oraciones, validaciones de dados, pies y estructura, y repetir solo las defectuosas.
* Progreso con velocidad y tiempo restante.
* «Mi biblioteca»: sin el título repetido dentro del texto e ids únicos por categoría.
* `config.toml` se actualiza solo y **una sola vez** (copia previa en `config.toml.antes-1.2.0`; la línea
  «Versión de la configuración» lo recuerda): cambia el motor, el modelo y los marcadores únicamente si
  seguían con los valores antiguos por defecto, y no toca lo demás. Si después eliges Argos, se respeta.

## Desarrollo

```
biblioteca_dnd/
  cli.py            menú y órdenes
  config.py         valores por defecto y lectura de config.toml
  clasificacion.py  categoría, origen (oficial/homebrew/UA) y reglas de 2024
  indexador.py      fase 1
  procesador/       fase 2 (html_md, pdf, texto, dividir)
  traductor/        fase 3 (markdown_seg, proteccion, oraciones, verificacion, memoria, motores/)
  exportador.py     fase 4
  glosario.py       diccionario
  modelos.py        descarga de modelos de Argos
pruebas/            pruebas automáticas (unittest)
```

Pruebas: `python -m unittest discover -s pruebas -v` desde esta carpeta (con el entorno activado).
Para añadir un motor de traducción, crea una clase hija de `Motor` en `traductor/motores/` y
regístrala en `traductor/motores/__init__.py`.

Uso personal. El índice de la fase 1 solo guarda nombres y enlaces públicos; el texto de la biblioteca
sale de los archivos que tú pones en `entrada/`.
