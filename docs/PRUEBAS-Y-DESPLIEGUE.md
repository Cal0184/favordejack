# Entorno de pruebas, pruebas de humo y despliegue

## Entorno de pruebas local

Requisitos: Linux o macOS con MariaDB (o MySQL) y PHP 8.2+ con `mysqli`, `gd`, `mbstring`, `zip` y `curl`.

```bash
herramientas/entorno-local.sh                  # datos inventados (herramientas/pruebas/datos-prueba.sql)
herramientas/entorno-local.sh volcado.sql      # o una copia real de la base (nunca a Git)
php -S 127.0.0.1:8080                          # abrir http://127.0.0.1:8080
```

- Crea la base `bonfyr_pruebas`, su usuario y `config.local.php` (se niega a tocar uno que no sea de pruebas).
- Cuentas: `jugadora` (jugador) y `dm` (admin), contraseña `BONFYR_CLAVE_PRUEBA` o `prueba-local-123` por defecto.
- Los datos inventados imitan los casos difíciles: un personaje con dos filas (Banca en «Personajes Fuera» + Archivos), los grupos falsos y un NPC.
- `php -S` ignora los `.htaccess`, igual que Nginx: lo que se vea en local se vería en el servidor si faltara una regla Nginx.

## Pruebas de humo

```bash
php herramientas/pruebas/humo.php http://127.0.0.1:8080              # local: 54 comprobaciones
php herramientas/pruebas/humo.php https://bonfyr.cl --produccion     # solo lectura, sin sesión
```

Local: 20 páginas públicas, 3 APIs, páginas de admin bloqueadas sin sesión, sesión de jugadora (hoja, importar, perfil, crear y borrar un objeto, no tocar lo ajeno, CSRF falso rechazado, sin acceso a admin) y de DM (paneles y `verificar.php`).
Producción: páginas y APIs públicas + 19 rutas privadas que deben dar 403/404. No inicia sesión ni escribe nada.

GitHub Actions ejecuta en cada PR: sintaxis PHP y JSON, búsqueda de secretos, «datos vivos fuera de Git» y las pruebas de humo con MariaDB 11.8 + PHP 8.4 (`.github/workflows/humo.yml`), y falla si PHP escribe avisos.

## Despliegue (subir cambios al servidor)

El servidor no se actualiza desde Git: se sube un zip por el administrador de archivos de aaPanel.

1. **Saber qué hay subido**: `/admin/verificar.php` muestra la versión (`version.txt`) y descarga las huellas de todos los archivos. Para comparar con GitHub:
   ```bash
   python3 -I herramientas/comparar-servidor.py huellas-servidor.json [commit]
   ```
   Dice qué archivos son distintos, cuáles sobran o faltan, y si un archivo distinto coincide con una versión antigua de Git.
2. **Crear el paquete** solo con lo cambiado y **sin datos vivos**:
   ```bash
   herramientas/empaquetar.sh <commit-del-servidor> [commit-nuevo] salida.zip
   ```
   Excluye todo lo de `herramientas/datos-vivos.txt`, la documentación y las herramientas; añade `version.txt`; nunca borra nada (lo eliminado va a `BORRAR-A-MANO.txt`); y falla si un dato vivo se colara.
3. **Paquete de vuelta atrás**: el mismo comando con los commits al revés.
4. Respaldo (ver RESPALDO-Y-RESTAURACION.md) → subir → descomprimir sobrescribiendo → comprobar.

## Datos vivos

`herramientas/datos-vivos.txt` es la lista única de lo que escribe la web. Ninguno está en Git (salvo las cartas del Emporio, marcadas `en-git`): en Git van copias iniciales `*.semilla.json`, y `favor_dato_vivo()` (`includes/paths.php`) crea el archivo vivo desde la semilla **solo si no existe** (instalación nueva o entorno de pruebas). En el servidor ya existen, así que nada cambia.
Cualquier archivo nuevo que escriba la web debe añadirse a esa lista, al respaldo (`favor_backup_paths()`) y a las reglas Nginx.
