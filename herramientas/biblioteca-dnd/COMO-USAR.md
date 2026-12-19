# Cómo instalar y usar la Biblioteca D&D (paso a paso)

Esta herramienta funciona **en tu PC con Windows 11**. No se sube al servidor de Bonfyr.

## 1. Instalar (una sola vez)

1. Descomprime el ZIP en una carpeta corta, por ejemplo `C:\BibliotecaDnD`
   (clic derecho en el ZIP → «Extraer todo…»).
2. Abre la carpeta y haz doble clic en **`instalar.bat`**.
   * Si Windows muestra «Windows protegió tu PC», pulsa «Más información» → «Ejecutar de todas formas».
   * Si no tienes Python, el instalador ofrece instalarlo (responde **S**). Si no puede, descárgalo de
     <https://www.python.org/downloads/windows/>, marca **«Add python.exe to PATH»** al instalar y vuelve
     a abrir `instalar.bat`.
3. Responde **S** a las dos preguntas:
   * «Instalar la lectura de PDF»;
   * «Instalar el traductor Argos y su modelo» (descarga el modelo inglés→español una sola vez).
4. Al final verás un resumen («Motor de traducción «argos»: listo…»). Pulsa una tecla para cerrar.

## 2. Poner tus archivos

Las páginas de dnd5e.wikidot.com no hace falta guardarlas a mano: la **opción 1** del menú las baja
a `entrada\wikidot` (apartado 3). Esta carpeta es para lo demás, como tus libros en PDF.

1. Copia tus archivos en la carpeta **`entrada`**: páginas guardadas desde el navegador (`.html`),
   Markdown (`.md`), texto (`.txt`) o PDF (`.pdf`).
2. Si quieres, ordénalos en subcarpetas; el nombre ayuda a clasificarlos:
   * categoría: `conjuros`, `clases`, `razas`, `trasfondos`, `dotes`, `objetos`, `reglas`, `varios`;
   * origen: `homebrew`, `ua`.

   Ejemplo: `entrada\homebrew\conjuros\mi-conjuro.md`.
3. Para guardar una página web: ábrela en el navegador, pulsa **Ctrl+S** y elige «Página web, solo HTML».

## 3. Usar el menú

Doble clic en **`iniciar.bat`**:

```
  1. Fase 1 · La wiki: índice y copia de sus páginas en tu PC (dnd5e.wikidot.com)
  2. Fase 2 · Procesar mis archivos (carpeta «entrada»)
  3. Fase 3 · Traducir al español
  4. Fase 4 · Exportar (JSON, Markdown, SQLite, MariaDB y ZIP)
  5. Hacer 2, 3 y 4 seguidas
  6. Ver estado
  7. Probar el traductor con un texto
  8. Instalar el modelo de traducción (Argos, inglés→español)
  9. Abrir la carpeta «entrada»
 10. Abrir la carpeta «salida»
  0. Salir
```

Lo normal:

1. **Opción 1**: hace el índice de la wiki (unos minutos; si ya tienes uno, pulsa Enter para usarlo)
   y después pregunta qué páginas guardar en tu PC, con cuántas faltan de cada categoría:
   * **Enter** = todas (puede tardar una hora o más: espera 2 segundos entre página y página);
   * o escribe categorías, por ejemplo **`clases`** (clases y todas sus subclases) o `clases conjuros`;
   * **N** = ahora no.

   Puedes cerrar la ventana cuando quieras: al volver a la opción 1 sigue con las que faltan. Las
   páginas quedan en `entrada\wikidot` y ya no dependes de que la wiki siga en línea.
2. **Opción 5**: procesa, traduce y exporta todo lo que haya en `entrada`.
   * La traducción puede tardar (un libro entero, horas). Puedes cerrar la ventana cuando quieras:
     al volver a elegir la opción 3 o 5 sigue donde iba.
3. **Opción 10**: abre `salida`. Ahí está `biblioteca-dnd-<fecha>.zip` y la carpeta `biblioteca`:
   * `INDICE.md`: el índice para leer (ábrelo con Obsidian o VS Code para navegar con los enlaces);
   * `markdown` y `json`: una entrada por archivo;
   * `biblioteca.sqlite`: base de datos (se abre con «DB Browser for SQLite»);
   * `mariadb\biblioteca-mariadb.sql`: para una base de datos MariaDB;
   * `bonfyr\privado`: para «Mi biblioteca» del Wikidot de Bonfyr (paso 5).

## 4. Revisar la traducción

* La **opción 6** dice cuántas entradas hay, cuántas están traducidas y cuántas tienen avisos.
* Las entradas con avisos (por ejemplo, una cifra que no coincide) quedan marcadas «revisar».
  La lista está en `registros\avisos-traduccion.md`.
* Si una palabra sale mal siempre, agrégala a `diccionario\personal.json` (ver README.md, sección
  «Diccionario») y traduce de nuevo esa categoría: `iniciar.bat traducir --forzar --categoria conjuros`.

## 5. Pasar la biblioteca a «Mi biblioteca» de Bonfyr (opcional)

Solo cuando el Wikidot (PR #36) ya esté subido al servidor y su regla de aaPanel que bloquea
`/wikidot/privado/` esté puesta (si no, esos textos quedarían públicos).

1. En `salida` está `mi-biblioteca-bonfyr-<fecha>.zip`.
2. En aaPanel → Archivos, entra en la carpeta `wikidot` del sitio, sube el ZIP y descomprímelo ahí:
   queda `wikidot/privado/<categoría>/<id>.json`. Si una entrada ya existía con el mismo nombre, se
   reemplaza.
3. Revisa que `wikidot/privado` y todo lo que contiene tenga permisos 755 y dueño `www` (en aaPanel,
   al cambiar los permisos marca la casilla de aplicar también a las subcarpetas); si no, la web no podrá
   editar ni borrar esas entradas.
4. Abre «Mi biblioteca» en el Wikidot: las entradas aparecen con el original y la traducción.

## 6. Otras cosas útiles

* **Probar el traductor**: opción 7 (traduce un texto de ejemplo con dados, pies y CD).
* **Mejor calidad con Ollama** (opcional, necesita un PC con buena tarjeta gráfica):
  1. Instala Ollama desde <https://ollama.com>.
  2. En una ventana de comandos: `ollama pull translategemma:4b`.
  3. En `config.toml`, cambia `motor = "argos"` por `motor = "ollama"`.
* **Sin internet**: si la opción 1 no puede conectarse, guarda la portada de dnd5e.wikidot.com con
  Ctrl+S y, en la opción 1 (pulsa **A** si ya tenías un índice), escribe la ruta de ese archivo.
* **Empezar de cero**: borra las carpetas `trabajo` y `salida` (tus archivos de `entrada` no se tocan).
