<?php
declare(strict_types=1);

/*
 * Migración 001 · Esquema inicial (2026-12).
 *
 * Reúne, sin cambiarlo, todo lo que hasta la fase 1 hacían las funciones
 * *_ensure_* durante las visitas (favor_ensure_schema, tablon_ensure_schema,
 * favor_recompensas_schema, favor_biblioteca_schema, favor_estado_ensure,
 * ficha_ensure_schema, favor_gremio_ensure, armeria_ensure_schema,
 * guild_ensure_profile_category_schema, guild_ensure_mission_drafts,
 * rel_ensure_vinculo, favor_reset_table, favor_login_table y la tabla de
 * tiradas guardadas). Las tablas base (Personaje, Jugador, Mision…) vienen de
 * instalar/esquema.sql o del respaldo restaurado.
 *
 * Idempotente y solo aditiva: en una base que ya lo tiene todo (la de
 * producción en 2026-12) no cambia nada y solo deja schema_version = 1.
 * Las cargas de datos de una sola vez conservan sus banderas de FavorMeta.
 */

if (!function_exists('favor_migrar')) { http_response_code(404); exit; }

if (!defined('MIG001_UTF8')) define('MIG001_UTF8', 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci');

/** Copia congelada de rel_guess_vinculo (archivosdelgremio/relaciones.php, 2026-12). */
if (!function_exists('mig001_vinculo')) {
function mig001_vinculo(string $tipo): string
{
    $t = mb_strtolower($tipo, 'UTF-8');
    $map = ['familia' => ['herman','padre','madre','hij','prim','tio','tía','abuel','famil','espos','sobrin','cuñad'], 'amor' => ['amor','novi','amante','pareja','follaron','casad','enamor','beso'],
        'enemistad' => ['enemig','odio','odia','venganza','némesis','nemesis','traici'], 'rivalidad' => ['rival','competen'], 'mentor' => ['mentor','tutor','maestr','alumn','aprendiz','recluta','comandante','discípul','discipul'],
        'aliados' => ['alia','compañer','companer','socio','equipo','grupo','unidos','gremio'], 'amistad' => ['amig','amistad','colega']];
    foreach ($map as $k => $words) foreach ($words as $w) if (str_contains($t, $w)) return $k;
    return 'otro';
}
}

return [
    'titulo' => 'Esquema inicial: lo que antes se creaba durante las visitas',
    'ejecutar' => static function (mysqli $db): array {
        $pasos = [];
        $crear = static function (string $tabla, string $sql) use ($db, &$pasos): void {
            $existia = favor_mig_tabla_existe($db, $tabla);
            $db->query($sql);
            if (!$existia) $pasos[] = "Tabla $tabla creada.";
        };
        $columna = static function (string $tabla, string $col, string $ddl) use ($db, &$pasos): void {
            if (favor_mig_columna($db, $tabla, $col, $ddl)) $pasos[] = "Columna $tabla.$col añadida.";
        };

        /* --- includes/migrations.php · favor_ensure_schema --- */
        $crear('FavorMeta', "CREATE TABLE IF NOT EXISTS FavorMeta (
            Clave varchar(80) NOT NULL PRIMARY KEY,
            Valor text NULL,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) " . MIG001_UTF8);
        $crear('InventarioItem', "CREATE TABLE IF NOT EXISTS InventarioItem (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            PersonajeID varchar(100) NOT NULL,
            Nombre varchar(160) NOT NULL,
            Categoria varchar(80) NOT NULL DEFAULT 'Objeto',
            Cantidad int unsigned NOT NULL DEFAULT 1,
            Equipado tinyint(1) NOT NULL DEFAULT 0,
            Descripcion text NULL,
            Notas text NULL,
            ImageUrl varchar(500) NULL,
            CreadoPor varchar(50) NULL,
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_inventario_personaje (PersonajeID),
            INDEX idx_inventario_nombre (Nombre)
        ) " . MIG001_UTF8);
        $crear('PersonajeRelacion', "CREATE TABLE IF NOT EXISTS PersonajeRelacion (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            PersonajeA varchar(100) NOT NULL,
            PersonajeB varchar(100) NOT NULL,
            Tipo varchar(80) NOT NULL DEFAULT 'Unidos',
            Nota varchar(500) NULL,
            CreadoPor varchar(50) NULL,
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_relacion_par (PersonajeA,PersonajeB),
            INDEX idx_relacion_a (PersonajeA),
            INDEX idx_relacion_b (PersonajeB)
        ) " . MIG001_UTF8);
        if (!favor_mig_bandera($db, 'media_paths_v1')) {
            $db->query("UPDATE Personaje SET IconUrl=CONCAT('media/icons/',SUBSTRING(IconUrl,7)) WHERE IconUrl LIKE 'icons/%'");
            $db->query("UPDATE Personaje SET PortraitUrl=CONCAT('media/characters/',SUBSTRING(PortraitUrl,12)) WHERE PortraitUrl LIKE 'characters/%'");
            $db->query("UPDATE Jugador SET IconUrl=CONCAT('media/icons/',SUBSTRING(IconUrl,7)) WHERE IconUrl LIKE 'icons/%'");
            favor_mig_marcar($db, 'media_paths_v1');
            $pasos[] = 'Rutas de imágenes pasadas a media/.';
        }

        /* --- archivosdelgremio/auth.php · guild_ensure_profile_category_schema --- */
        $columna('PersonajePerfil', 'Categoria', "VARCHAR(20) NOT NULL DEFAULT 'Personaje' AFTER Estado");

        /* --- archivosdelgremio/relaciones.php · rel_ensure_vinculo --- */
        if (!favor_mig_bandera($db, 'relacion_vinculo_v1')) {
            $columna('PersonajeRelacion', 'Vinculo', 'varchar(20) NULL DEFAULT NULL');
            $st = $db->prepare('UPDATE PersonajeRelacion SET Vinculo=? WHERE ID=?');
            $n = 0;
            foreach ($db->query('SELECT ID,Tipo FROM PersonajeRelacion WHERE Vinculo IS NULL')->fetch_all(MYSQLI_ASSOC) as $row) {
                $v = mig001_vinculo((string)$row['Tipo']);
                $id = (int)$row['ID'];
                $st->bind_param('si', $v, $id);
                $st->execute();
                $n++;
            }
            $st->close();
            favor_mig_marcar($db, 'relacion_vinculo_v1');
            $pasos[] = "Vínculo calculado para $n relaciones.";
        } else {
            $columna('PersonajeRelacion', 'Vinculo', 'varchar(20) NULL DEFAULT NULL');
        }

        /* --- includes/estado.php · favor_estado_ensure --- */
        $columna('Personaje', 'JugadorOriginal', 'varchar(5) NULL DEFAULT NULL');
        if (!favor_mig_bandera($db, 'estado_v1')) favor_mig_marcar($db, 'estado_v1');

        /* --- includes/ficha-import.php · ficha_ensure_schema --- */
        $crear('PersonajeFicha', "CREATE TABLE IF NOT EXISTS PersonajeFicha (
            PersonajeID varchar(100) NOT NULL PRIMARY KEY,
            Datos longtext NOT NULL,
            Archivo varchar(255) NULL,
            ImportadoPor varchar(100) NULL,
            Importado datetime NOT NULL DEFAULT CURRENT_TIMESTAMP
        ) " . MIG001_UTF8);

        /* --- archivosdelgremio/api.php · guild_ensure_mission_drafts --- */
        $crear('MisionBorrador', "CREATE TABLE IF NOT EXISTS MisionBorrador (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            MisionID int unsigned NULL,
            Nombre varchar(160) NOT NULL DEFAULT '',
            Datos mediumtext NOT NULL,
            CreadoPor varchar(50) NULL,
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            INDEX idx_borrador_mision (MisionID)
        ) " . MIG001_UTF8);

        /* --- includes/recompensas.php · favor_recompensas_schema --- */
        foreach ([
            'RecompensaCantidad' => 'int unsigned NULL DEFAULT NULL',
            'RecompensaMoneda' => "varchar(2) NOT NULL DEFAULT 'po'",
            'RecompensaModo' => "varchar(10) NOT NULL DEFAULT 'personaje'",
        ] as $col => $ddl) $columna('Mision', $col, $ddl);
        // Sin clave foránea a Mision a propósito: si alguien borra la misión, el
        // registro del pago se conserva junto al movimiento de la Banca.
        $crear('MisionPago', 'CREATE TABLE IF NOT EXISTS MisionPago ('
            . ' ID int unsigned NOT NULL AUTO_INCREMENT,'
            . ' MisionID int unsigned NOT NULL,'
            . ' MisionNombre varchar(160) NOT NULL DEFAULT \'\','
            . ' PersonajeID varchar(100) NOT NULL,'
            . ' MovimientoID varchar(100) NOT NULL,'
            . ' Cobre int unsigned NOT NULL,'
            . ' Detalle varchar(60) NOT NULL DEFAULT \'\','
            . ' Fecha datetime NOT NULL DEFAULT current_timestamp(),'
            . ' Autor varchar(100) NOT NULL DEFAULT \'\','
            . ' PRIMARY KEY (ID),'
            . ' UNIQUE KEY uq_misionpago (MisionID, PersonajeID),'
            . ' KEY idx_misionpago_personaje (PersonajeID),'
            . ' KEY idx_misionpago_movimiento (MovimientoID)'
            . ') ' . MIG001_UTF8);
        if (!favor_mig_bandera($db, 'recompensas_v1')) favor_mig_marcar($db, 'recompensas_v1');

        /* --- includes/tablon.php · tablon_ensure_schema --- */
        foreach ([
            'EnTablon' => "tinyint(1) NOT NULL DEFAULT 0",
            'Papel' => "tinyint unsigned NOT NULL DEFAULT 1",
            'Tamano' => "tinyint unsigned NOT NULL DEFAULT 2",
            'Letra' => "varchar(20) NOT NULL DEFAULT 'pluma'",
            'Tinta' => "varchar(20) NOT NULL DEFAULT 'negra'",
            'PosX' => "decimal(5,2) NOT NULL DEFAULT 50",
            'PosY' => "decimal(5,2) NOT NULL DEFAULT 50",
            'Giro' => "decimal(4,1) NOT NULL DEFAULT 0",
            'Capa' => "int unsigned NOT NULL DEFAULT 0",
            'Detalles' => "text NULL",
            'MotivoFin' => "varchar(500) NOT NULL DEFAULT ''",
            'Clase' => "varchar(10) NOT NULL DEFAULT 'aviso'",
            'Imagen' => "varchar(300) NOT NULL DEFAULT ''",
            'ImagenRatio' => "decimal(6,4) NOT NULL DEFAULT 1",
            'Estrellas' => "tinyint unsigned NOT NULL DEFAULT 0",
        ] as $col => $ddl) $columna('Mision', $col, $ddl);
        if (!favor_mig_indice_existe($db, 'Mision', 'idx_mision_tablon')) {
            $db->query('ALTER TABLE Mision ADD INDEX idx_mision_tablon (EnTablon)');
            $pasos[] = 'Índice idx_mision_tablon añadido.';
        }
        if (!favor_mig_bandera($db, 'tablon_v2')) favor_mig_marcar($db, 'tablon_v2');

        /* --- includes/biblioteca.php · favor_biblioteca_schema --- */
        $crear('MisionLibro', 'CREATE TABLE IF NOT EXISTS MisionLibro ('
            . ' MisionID int(10) unsigned NOT NULL,'
            . ' Modelo tinyint unsigned NOT NULL,'
            . ' Orden int unsigned NOT NULL,'
            . ' Creado datetime NOT NULL DEFAULT current_timestamp(),'
            . ' PRIMARY KEY (MisionID),'
            . ' UNIQUE KEY uq_misionlibro_orden (Orden),'
            . ' CONSTRAINT fk_misionlibro_mision FOREIGN KEY (MisionID) REFERENCES Mision (ID) ON DELETE CASCADE ON UPDATE CASCADE'
            . ') ' . MIG001_UTF8);
        if (!favor_mig_bandera($db, 'biblioteca_v1')) favor_mig_marcar($db, 'biblioteca_v1');

        /* --- includes/gremio.php · favor_gremio_ensure --- */
        $crear('GremioAlmacen', "CREATE TABLE IF NOT EXISTS GremioAlmacen (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Nombre varchar(160) NOT NULL,
            Categoria varchar(80) NOT NULL DEFAULT 'Objeto mágico',
            Subcategoria varchar(80) NOT NULL DEFAULT '',
            Descripcion text NULL,
            Vinculacion varchar(80) NOT NULL DEFAULT '',
            ImageUrl varchar(500) NULL,
            Destino enum('venta','reservado') NOT NULL DEFAULT 'reservado',
            Existencias int unsigned NOT NULL DEFAULT 1,
            PrecioVenta int unsigned NULL,
            Origen enum('catalogo','aventurero','admin') NOT NULL DEFAULT 'admin',
            CatalogoID varchar(80) NULL,
            ProcedenciaPersonaje varchar(100) NULL,
            ProcedenciaNombre varchar(100) NOT NULL DEFAULT '',
            PrecioPagado int unsigned NULL,
            Revisar varchar(255) NOT NULL DEFAULT '',
            Nota text NULL,
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_gremio_catalogo (CatalogoID),
            INDEX idx_gremio_destino (Destino)
        ) " . MIG001_UTF8);
        $crear('GremioTarifa', "CREATE TABLE IF NOT EXISTS GremioTarifa (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Clave varchar(160) NOT NULL,
            Nombre varchar(160) NOT NULL,
            PrecioCompra int unsigned NOT NULL,
            Nota varchar(255) NOT NULL DEFAULT '',
            ActualizadoPor varchar(100) NOT NULL DEFAULT '',
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_gremio_tarifa (Clave)
        ) " . MIG001_UTF8);
        $crear('GremioOferta', "CREATE TABLE IF NOT EXISTS GremioOferta (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            PersonajeID varchar(100) NOT NULL,
            PersonajeNombre varchar(100) NOT NULL DEFAULT '',
            InventarioID int unsigned NOT NULL,
            Nombre varchar(160) NOT NULL,
            Categoria varchar(80) NOT NULL DEFAULT '',
            Descripcion text NULL,
            Estado enum('pendiente','ofertada','aceptada','rechazada','cancelada') NOT NULL DEFAULT 'pendiente',
            Precio int unsigned NULL,
            NotaJugador varchar(500) NOT NULL DEFAULT '',
            NotaDM varchar(500) NOT NULL DEFAULT '',
            Usuario varchar(100) NOT NULL DEFAULT '',
            AlmacenID int unsigned NULL,
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Resuelto datetime NULL,
            INDEX idx_oferta_personaje (PersonajeID),
            INDEX idx_oferta_estado (Estado),
            INDEX idx_oferta_inventario (InventarioID)
        ) " . MIG001_UTF8);
        $crear('GremioRegistro', "CREATE TABLE IF NOT EXISTS GremioRegistro (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Fecha timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Tipo enum('compra','venta','anulacion','valoracion','almacen') NOT NULL,
            PersonajeID varchar(100) NULL,
            PersonajeNombre varchar(100) NOT NULL DEFAULT '',
            AlmacenID int unsigned NULL,
            Objeto varchar(160) NOT NULL DEFAULT '',
            Cantidad int unsigned NOT NULL DEFAULT 1,
            Cobre int NOT NULL DEFAULT 0,
            Movimiento varchar(100) NOT NULL DEFAULT '',
            InventarioID int unsigned NULL,
            Usuario varchar(100) NOT NULL DEFAULT '',
            Detalle varchar(500) NOT NULL DEFAULT '',
            Anulado tinyint(1) NOT NULL DEFAULT 0,
            INDEX idx_registro_fecha (Fecha),
            INDEX idx_registro_personaje (PersonajeID)
        ) " . MIG001_UTF8);
        if (!favor_mig_bandera($db, 'gremio_catalogo_v1')) {
            require_once dirname(__DIR__, 2) . '/includes/gremio.php';
            favor_gremio_seed($db);
            $pasos[] = 'Catálogo inicial del gremio cargado en el Almacén.';
        }

        /* --- includes/armeria.php · armeria_ensure_schema (solo estructura) --- */
        $crear('ArmaCategoria', "CREATE TABLE IF NOT EXISTS ArmaCategoria (
            Clave varchar(40) NOT NULL PRIMARY KEY,
            Nombre varchar(80) NOT NULL,
            Tipo varchar(12) NOT NULL,
            Orden smallint NOT NULL DEFAULT 0
        ) " . MIG001_UTF8);
        $crear('ArmaRegla', "CREATE TABLE IF NOT EXISTS ArmaRegla (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Clave varchar(120) NOT NULL,
            Titulo varchar(160) NOT NULL,
            Texto mediumtext NOT NULL,
            Origen varchar(12) NOT NULL DEFAULT 'documento',
            Editado tinyint(1) NOT NULL DEFAULT 0,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_armaregla_clave (Clave)
        ) " . MIG001_UTF8);
        $crear('ArmaPropiedad', "CREATE TABLE IF NOT EXISTS ArmaPropiedad (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Clave varchar(60) NOT NULL,
            Nombre varchar(80) NOT NULL,
            TituloDocumento varchar(80) NOT NULL DEFAULT '',
            Definicion mediumtext NOT NULL,
            Orden smallint NOT NULL DEFAULT 0,
            Origen varchar(12) NOT NULL DEFAULT 'documento',
            Editado tinyint(1) NOT NULL DEFAULT 0,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            UNIQUE KEY uq_armapropiedad_clave (Clave)
        ) " . MIG001_UTF8);
        $crear('ArmaObjeto', "CREATE TABLE IF NOT EXISTS ArmaObjeto (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Clave varchar(120) NOT NULL,
            Tipo varchar(12) NOT NULL,
            Categoria varchar(40) NOT NULL,
            Nombre varchar(160) NOT NULL,
            Coste varchar(40) NOT NULL DEFAULT '',
            CosteCobre int unsigned NULL,
            Dano varchar(120) NOT NULL DEFAULT '',
            DanoDados varchar(20) NOT NULL DEFAULT '',
            DanoPromedio decimal(6,2) NULL,
            TiposDano varchar(160) NOT NULL DEFAULT '',
            PropiedadesTexto varchar(500) NOT NULL DEFAULT '',
            Alcance varchar(40) NOT NULL DEFAULT '',
            CA varchar(60) NOT NULL DEFAULT '',
            CABase tinyint unsigned NULL,
            CABono tinyint NULL,
            ModDes varchar(12) NULL,
            DesMax tinyint unsigned NULL,
            Fuerza varchar(40) NOT NULL DEFAULT '',
            FuerzaMin tinyint unsigned NULL,
            Sigilo varchar(40) NOT NULL DEFAULT '',
            SigiloDesventaja tinyint(1) NOT NULL DEFAULT 0,
            ReglaID int unsigned NULL,
            Notas text NULL,
            Original text NULL,
            Orden int NOT NULL DEFAULT 0,
            Activo tinyint(1) NOT NULL DEFAULT 1,
            Origen varchar(12) NOT NULL DEFAULT 'documento',
            Editado tinyint(1) NOT NULL DEFAULT 0,
            CreadoPor varchar(50) NULL,
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            AtaqueAtributo varchar(10) NULL,
            AtaqueBase varchar(10) NULL,
            AtaqueMotivo text NULL,
            AtaqueExcepcion text NULL,
            AtaqueDuda text NULL,
            ClasifEditada tinyint(1) NOT NULL DEFAULT 0,
            Descripcion text NULL,
            UNIQUE KEY uq_armaobjeto_clave (Clave),
            KEY idx_armaobjeto_categoria (Categoria, Activo),
            KEY idx_armaobjeto_ataque (AtaqueAtributo),
            KEY idx_armaobjeto_nombre (Nombre),
            KEY idx_armaobjeto_regla (ReglaID),
            CONSTRAINT fk_armaobjeto_regla FOREIGN KEY (ReglaID) REFERENCES ArmaRegla (ID) ON DELETE SET NULL
        ) " . MIG001_UTF8);
        $crear('ArmaObjetoPropiedad', "CREATE TABLE IF NOT EXISTS ArmaObjetoPropiedad (
            ObjetoID int unsigned NOT NULL,
            PropiedadID int unsigned NOT NULL,
            Detalle varchar(60) NOT NULL DEFAULT '',
            Orden tinyint unsigned NOT NULL DEFAULT 0,
            PRIMARY KEY (ObjetoID, PropiedadID),
            KEY idx_aop_propiedad (PropiedadID),
            CONSTRAINT fk_aop_objeto FOREIGN KEY (ObjetoID) REFERENCES ArmaObjeto (ID) ON DELETE CASCADE,
            CONSTRAINT fk_aop_propiedad FOREIGN KEY (PropiedadID) REFERENCES ArmaPropiedad (ID) ON DELETE CASCADE
        ) " . MIG001_UTF8);
        // Instalaciones con la primera versión del módulo: columnas nuevas.
        foreach ([
            'AtaqueAtributo' => 'varchar(10) NULL', 'AtaqueBase' => 'varchar(10) NULL', 'AtaqueMotivo' => 'text NULL',
            'AtaqueExcepcion' => 'text NULL', 'AtaqueDuda' => 'text NULL', 'ClasifEditada' => 'tinyint(1) NOT NULL DEFAULT 0', 'Descripcion' => 'text NULL',
        ] as $col => $ddl) $columna('ArmaObjeto', $col, $ddl);
        $crear('ArmaAtaqueModo', "CREATE TABLE IF NOT EXISTS ArmaAtaqueModo (
            ObjetoID int unsigned NOT NULL,
            Orden tinyint unsigned NOT NULL,
            Modo varchar(80) NOT NULL,
            Atributo varchar(10) NOT NULL,
            Dano varchar(60) NOT NULL DEFAULT '',
            Nota varchar(300) NOT NULL DEFAULT '',
            PRIMARY KEY (ObjetoID, Orden),
            KEY idx_aam_atributo (Atributo),
            CONSTRAINT fk_aam_objeto FOREIGN KEY (ObjetoID) REFERENCES ArmaObjeto (ID) ON DELETE CASCADE
        ) " . MIG001_UTF8);
        $crear('ArmaRequisito', "CREATE TABLE IF NOT EXISTS ArmaRequisito (
            ObjetoID int unsigned NOT NULL,
            Orden tinyint unsigned NOT NULL,
            Tipo varchar(12) NOT NULL DEFAULT 'requisito',
            Atributo varchar(10) NULL,
            Minimo tinyint unsigned NULL,
            Texto varchar(300) NOT NULL,
            PRIMARY KEY (ObjetoID, Orden),
            KEY idx_areq_atributo (Atributo),
            CONSTRAINT fk_areq_objeto FOREIGN KEY (ObjetoID) REFERENCES ArmaObjeto (ID) ON DELETE CASCADE
        ) " . MIG001_UTF8);
        $crear('ArmaNota', "CREATE TABLE IF NOT EXISTS ArmaNota (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            ObjetoID int unsigned NULL,
            Tipo varchar(12) NOT NULL DEFAULT 'aclaracion',
            Titulo varchar(160) NOT NULL,
            Texto mediumtext NOT NULL,
            Visible tinyint(1) NOT NULL DEFAULT 1,
            Autor varchar(50) NULL,
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_armanota_objeto (ObjetoID),
            CONSTRAINT fk_armanota_objeto FOREIGN KEY (ObjetoID) REFERENCES ArmaObjeto (ID) ON DELETE CASCADE
        ) " . MIG001_UTF8);

        /* --- includes/clave.php · favor_reset_table --- */
        $crear('ClaveSolicitud', "CREATE TABLE IF NOT EXISTS ClaveSolicitud (
            ID int unsigned NOT NULL AUTO_INCREMENT PRIMARY KEY,
            Usuario int unsigned NOT NULL,
            Estado enum('pendiente','temporal','hecha') NOT NULL DEFAULT 'pendiente',
            Creado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            Autor varchar(100) NULL,
            INDEX idx_clave_usuario (Usuario, Estado)
        ) " . MIG001_UTF8);

        /* --- includes/auth.php · favor_login_table --- */
        $crear('LoginIntento', "CREATE TABLE IF NOT EXISTS LoginIntento (
            Clave char(67) NOT NULL PRIMARY KEY,
            Fallos int unsigned NOT NULL DEFAULT 0,
            Primero int unsigned NOT NULL DEFAULT 0,
            BloqueadoHasta int unsigned NOT NULL DEFAULT 0
        ) ENGINE=InnoDB DEFAULT CHARSET=ascii");

        /* --- rolldice/guardadas.php --- */
        $crear('TiradaGuardada', 'CREATE TABLE IF NOT EXISTS TiradaGuardada (
            Usuario int unsigned NOT NULL PRIMARY KEY,
            Datos text NOT NULL,
            Actualizado timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ' . MIG001_UTF8);

        if (!$pasos) $pasos[] = 'La base ya tenía toda esta estructura: no se cambió nada.';
        return $pasos;
    },
];
