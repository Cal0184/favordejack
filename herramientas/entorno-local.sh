#!/usr/bin/env bash
# Entorno de pruebas LOCAL de Bonfyr.cl (Linux o macOS con MariaDB y PHP 8.2+).
#
#   herramientas/entorno-local.sh                 # datos inventados
#   herramientas/entorno-local.sh volcado.sql     # copia real de la base (¡no la subas a Git!)
#   SERVIR=1 herramientas/entorno-local.sh        # además arranca http://127.0.0.1:8080
#
# Qué hace (solo en tu máquina, nunca en el servidor):
#  1. Crea la base «bonfyr_pruebas» y su usuario en el MariaDB local (borra la
#     base de pruebas anterior si existe; nada más).
#  2. Carga instalar/esquema.sql y los datos (inventados o el volcado).
#  3. Escribe config.local.php si no existe (si existe y no apunta a
#     bonfyr_pruebas, se detiene para no tocar otra configuración).
#  4. Aplica las migraciones (instalar/migrar.php; SIN_MIGRAR=1 lo omite) y crea las cuentas de prueba «jugadora» (jugador) y «dm» (admin) con la
#     contraseña de BONFYR_CLAVE_PRUEBA (por defecto: prueba-local-123).
# Variables: MYSQL="mariadb -uroot" (cliente con permisos de administrador local),
#            HOST_USUARIO / HOST_DB (solo para CI).
#            SIN_MIGRAR=1 (base en versión 0, como un servidor sin migrar).
set -euo pipefail
cd "$(dirname "$0")/.."
MYSQL="${MYSQL:-mariadb}"
BASE="bonfyr_pruebas"
USUARIO="bonfyr_pruebas"
HOST_USUARIO="${HOST_USUARIO:-localhost}"   # en CI: %
HOST_DB="${HOST_DB:-127.0.0.1}"
CLAVE_DB="${BONFYR_CLAVE_DB:-pruebas-$(date +%s)}"
VOLCADO="${1:-}"

if [[ -f config.local.php ]] && ! grep -q "$BASE" config.local.php; then
  echo "config.local.php ya existe y no es del entorno de pruebas. No lo toco."; exit 1
fi
if [[ -f config.local.php ]]; then
  CLAVE_DB="$(php -r '$c=require "config.local.php"; echo $c["db"]["password"];')"
fi

echo "1/4 Base de datos $BASE"
$MYSQL -e "DROP DATABASE IF EXISTS \`$BASE\`; CREATE DATABASE \`$BASE\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
  CREATE USER IF NOT EXISTS '$USUARIO'@'$HOST_USUARIO' IDENTIFIED BY '$CLAVE_DB';
  ALTER USER '$USUARIO'@'$HOST_USUARIO' IDENTIFIED BY '$CLAVE_DB';
  GRANT ALL PRIVILEGES ON \`$BASE\`.* TO '$USUARIO'@'$HOST_USUARIO'; FLUSH PRIVILEGES;"

echo "2/4 Esquema y datos"
if [[ -n "$VOLCADO" ]]; then
  # Los volcados de phpMyAdmin traen «CREATE DATABASE …; USE `cal_cal`;»: se quitan
  # para que todo entre en la base de pruebas y nunca en otra.
  sed -E '/^(CREATE DATABASE|USE) /d' "$VOLCADO" | $MYSQL "$BASE"
else
  $MYSQL "$BASE" < instalar/esquema.sql
  $MYSQL "$BASE" < herramientas/pruebas/datos-prueba.sql
fi

echo "3/4 config.local.php"
if [[ ! -f config.local.php ]]; then
  cat > config.local.php <<PHP
<?php
// Entorno de pruebas local (lo creó herramientas/entorno-local.sh). No subir.
return [
    'db' => ['host' => '$HOST_DB', 'port' => 3306, 'database' => '$BASE', 'username' => '$USUARIO', 'password' => '$CLAVE_DB'],
    'base_path' => '/',
];
PHP
fi

echo "4/4 Migraciones y cuentas de prueba"
# SIN_MIGRAR=1 deja la base como una instalación vieja (versión 0) para probar ese caso.
if [[ "${SIN_MIGRAR:-0}" != "1" ]]; then
  php instalar/migrar.php aplicar --sin-respaldo
fi
php herramientas/pruebas/crear-usuarios.php

if [[ "${SERVIR:-0}" == "1" ]]; then
  echo "Sirviendo en http://127.0.0.1:8080 (Ctrl+C para parar)"
  exec php -S 127.0.0.1:8080
fi
echo "Listo. Para abrir la web: php -S 127.0.0.1:8080  y luego  php herramientas/pruebas/humo.php http://127.0.0.1:8080"
