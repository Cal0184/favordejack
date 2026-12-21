# Tarot de Per-Favore · instalar, comprobar y revertir

El Tarot es una carpeta nueva, `tarot/`. **No cambia la base de datos** (no hay SQL ni migración),
no toca ningún otro módulo y no necesita servicios nuevos. Lo único opcional es la tarjeta del Hub,
que va aparte.

## Requisitos del servidor

- PHP 8.0 o más nuevo (bonfyr.cl ya lo tiene) con `json` y `mbstring`; `zlib` es opcional (comprime
  los textos al enviarlos).
- Que la web pueda escribir en `admin/data/` (ya escribe ahí la configuración de Discord). El Tarot
  crea solo la carpeta `admin/data/tarot/` la primera vez que alguien guarda una lectura.
- Las reglas de Nginx que ya están en aaPanel (`reglas-nginx-bonfyr.conf`): bloquean los `.json`,
  los `.md` y `admin/data/`. **No hay que añadir ninguna regla nueva**: el Tarot entrega su catálogo
  por `tarot/datos.php` y sus archivos privados terminan en `.php` y empiezan con una línea que corta
  la ejecución, así que tampoco se verían aunque una regla fallara.

## Instalar (aaPanel → Archivos)

1. Entra a la carpeta raíz de bonfyr.cl (donde están `index.php`, `bancadigital/` y
   `archivosdelgremio/`).
2. Sube `Bonfyr-Tarot-Web.zip` ahí y descomprímelo «aquí mismo». Crea la carpeta `tarot/` (debe
   quedar `raíz/tarot/index.php`; unos 58 MB, casi todo el arte del mazo), además de `COMO-SUBIR.md`
   y `documentacion-tarot/`, que son solo para leer.
3. Borra del servidor el zip, `COMO-SUBIR.md` y `documentacion-tarot/` (no hacen falta en la web).
4. No hace falta purgar Cloudflare: todo es nuevo y cada archivo lleva su versión en la dirección.

## Comprobar desde el navegador (2 minutos)

| Abre | Debe pasar |
|---|---|
| `https://bonfyr.cl/tarot/` | Se ve la mesa; «Barajar», elegir 3 cartas y revelarlas funciona |
| `https://bonfyr.cl/tarot/datos.php?f=mazo` | Muestra texto JSON (código 200) |
| `https://bonfyr.cl/tarot/mazo/mazo.json` | 403 o 404 (Nginx bloquea los `.json`: es lo esperado) |
| `https://bonfyr.cl/admin/data/tarot/` | 403 o 404 |
| `https://bonfyr.cl/tarot/lib.php` y `/tarot/pruebas/servidor.php` | Página en blanco o 404 |
| Biblioteca → busca «ermitaño» | Sale El Ermitaño **con su imagen** (su archivo lleva «ñ»; si no se ve, el zip se descomprimió con otra codificación) |
| Con tu cuenta: guarda una lectura y ábrela en el Diario | Se guarda y se reabre igual; aparece `admin/data/tarot/u<tu número>.php` |
| Carta del día con un personaje, en el teléfono y en el computador | Es la misma carta en los dos |

Si al guardar aparece «No pude crear admin/data/tarot/», en aaPanel crea la carpeta
`admin/data/tarot/` y dale dueño `www` y permisos 755 (lo mismo que se hizo con `mapa/data/`).

Para comprobarlo de forma automática desde un computador con PHP:
`php herramientas/pruebas/humo.php https://bonfyr.cl --produccion` (solo lee, sin iniciar sesión;
incluye las rutas privadas del Tarot).

## La tarjeta del Hub (opcional, aparte)

En `documentacion-tarot/hub-opcional/` están los pasos y el bloque exacto (`tarjeta-tarot.txt`) para
añadir «Tarot de Per-Favore» al inicio de Bonfyr: se pega una sola vez en `index.php`, justo antes de
la tarjeta «Funciones Beta». No se entrega un `index.php` completo porque el del servidor puede tener
cambios de otros paquetes (por ejemplo la tarjeta de Tres Alturas o el título de la portada) y se
perderían. Sin la tarjeta el Tarot funciona igual entrando por `https://bonfyr.cl/tarot/`.

## Actualizar más adelante

Sube la carpeta `tarot/` nueva encima de la anterior. Los diarios y las cartas del día no están en
`tarot/` sino en `admin/data/tarot/`, así que no se pierden.

## Revertir

1. Borra la carpeta `tarot/`. Con eso el Tarot desaparece y nada más cambia.
2. Si pusiste la tarjeta del Hub, borra de `index.php` el bloque que pegaste (de `<a class="nav-card"`
   a `</a>`, el que dice «Tarot de Per-Favore»).
3. Opcional: `admin/data/tarot/` guarda los diarios de los jugadores. Si quieres conservarlos para
   una reinstalación, déjala (no se ve desde la web). Bórrala solo si quieres eliminarlos para
   siempre; antes puedes descargarla, o hacer «Exportar todo» en el panel, que ya incluye `admin/data/`.

No hay nada que deshacer en la base de datos.
