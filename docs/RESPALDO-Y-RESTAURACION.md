# Respaldo y restauración

> Para el dueño de la web (Cal) y para cualquier desarrollador. Pasos en aaPanel y en el panel del DM.
> Los nombres de los menús de aaPanel pueden variar un poco según su versión.
> Regla de oro: **antes de subir cualquier cambio, haz los pasos A y B**. Guarda siempre una copia **fuera del servidor**.

## Qué hay que proteger

| Qué | Dónde vive | Lo guarda… |
|---|---|---|
| Base de datos (personajes, Banca, inventario, misiones, cuentas…) | MariaDB en el servidor | A (aaPanel) y B (Exportar todo) |
| Datos vivos en archivos (reglamento, stock del Emporio, compras, descuentos, crónicas, pedidos) | Ver `herramientas/datos-vivos.txt` | B (Exportar todo) |
| Imágenes subidas (retratos, iconos, cazas, crónicas, cartas del Emporio) y fichas PDF | `media/`, `archivosdelgremio/fichas/`, `tiendas/emporio/Cartas/` | B (Exportar todo) y C (aaPanel) |
| Configuración con la contraseña de la base | `config.local.php` | **Solo C** (a propósito no va en B) |
| Código | GitHub (rama `main`) | GitHub |

## A · Copia de la base de datos en aaPanel (automática + manual)

Ya está programada una copia diaria (se guardan 14). Para hacer una al momento:

1. Entra en aaPanel → **Databases** (Bases de datos).
2. En la fila de la base de la web pulsa **Backup** → **Backup now** (Respaldar ahora).
3. Cuando aparezca en la lista, pulsa **Download** y guarda el `.sql.gz` en tu ordenador o en Google Drive.

## B · «Exportar todo» desde la web (base + datos + imágenes)

1. Entra en la web con tu cuenta de DM y abre **`/admin/respaldo.php`**.
2. Pulsa **Crear paquete ahora** (tarda un minuto por las imágenes).
3. En «Paquetes guardados», pulsa **Descargar** y guarda el `.zip` fuera del servidor.

El paquete lleva `base-de-datos.sql` (todas las tablas), los datos vivos y las imágenes. No lleva el código (está en GitHub) ni `config.local.php`.

## C · Copia de la carpeta completa en aaPanel (semanal)

Programada en aaPanel → **Cron** → «Backup Site» (semanal, se guardan 4). Manual: aaPanel → **Files** → carpeta de la web → **Compress** → descargar el `.zip`. Incluye `config.local.php`: guárdalo en un sitio privado.

## Antes de cada despliegue (lista corta)

1. Paso **A** (base) y paso **B** (Exportar todo) → descargar ambos.
2. Abrir `/admin/verificar.php` y anotar la «Versión subida por última vez».
3. Subir el zip del cambio (creado con `herramientas/empaquetar.sh`: nunca trae datos vivos).
4. Abrir la web y comprobar las secciones afectadas; en `/admin/verificar.php` debe salir la versión nueva.

## Restaurar

Elige el caso. Si dudas, para y pregunta antes de restaurar: restaurar **reemplaza** lo actual.

### 1. Un cambio de código salió mal (los datos están bien)
Cada paquete de cambios trae su `version-anterior.zip` o se puede crear con `empaquetar.sh` desde el commit anterior. Súbelo y descomprímelo encima (aaPanel → Files → Upload → Unzip, «sobrescribir»). No toca datos.

### 2. Se dañaron datos de la web (personajes, saldos, reglamento…)
1. `/admin/respaldo.php` → busca el paquete bueno (o súbelo en «Subir un paquete»; si pesa mucho, súbelo por el administrador de archivos a la carpeta `respaldos/`).
2. «Restaurar este paquete» → escribe **RESTAURAR**.
3. La web guarda **antes** un paquete automático con el estado actual (por si te equivocaste de paquete), prepara todo en una carpeta temporal, comprueba que el volcado está completo y, si algo falla, vuelve atrás sola.

### 3. Solo la base de datos (sin tocar archivos)
aaPanel → **Databases** → fila de la base → **Backup** → elige la copia → **Restore**. Afecta a todos los jugadores: hazlo cuando nadie esté usando la web.

### 4. Desastre total (servidor nuevo)
Código de GitHub + `config.local.php` (copia C) + paquete B → instalador `/instalar/` (ver historial: guía `subir-al-servidor/mudanza/PASO-A-PASO.md` en los archivos del proyecto).

## Probar que un respaldo sirve (cada mes)

En el entorno local: `herramientas/entorno-local.sh volcado.sql` con el `base-de-datos.sql` del paquete B, luego `php herramientas/pruebas/humo.php http://127.0.0.1:8080`. Si pasa, el respaldo es válido. El volcado real **nunca** se sube a GitHub.
