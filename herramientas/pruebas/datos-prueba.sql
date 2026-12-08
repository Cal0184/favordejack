-- Datos INVENTADOS para el entorno de pruebas local (nunca para producción).
-- Imitan los casos reales que importan: un personaje con dos filas («gemelos»
-- Banca/Archivos), los grupos falsos Muertos / Personajes Fuera / NPC, un NPC,
-- movimientos, inventario, una relación y una misión.
-- Las cuentas de usuario las crea herramientas/pruebas/crear-usuarios.php.
SET NAMES utf8mb4;

INSERT INTO Jugador (ID, Nombre, Handle, Emoji, IconBg, IconUrl, Orden, Activo) VALUES
 ('J901', 'Jugadora Prueba', 'jugadora', '🧝', '#22402F', '', 1, 1),
 ('J902', 'DM Prueba', 'dm', '🐉', '#40222F', '', 2, 1),
 ('J911', 'NPC', '', '🎭', '#333333', '', 90, 1),
 ('J912', 'Muertos', '', '✝', '#333333', '', 91, 1),
 ('J913', 'Personajes Fuera', '', '🚪', '#333333', '', 92, 1);

-- Personajes. «aria» tiene dos filas: la de Banca (en Personajes Fuera) y la de Archivos.
INSERT INTO Personaje (ID, Jugador, Nombre, Platino, Oro, Plata, Cobre, Descripcion, Notas, IconUrl, PortraitUrl, Orden, Activo) VALUES
 ('char-j901-brisa', 'J901', 'Brisa', 0, 120, 5, 3, 'Exploradora', '', NULL, NULL, 1, 1),
 ('char-j902-borin', 'J902', 'Borin', 0, 45, 0, 0, 'Herrero', '', NULL, NULL, 1, 1),
 ('char-j913-aria', 'J913', 'Aria', 0, 10, 0, 0, '', '', NULL, NULL, 1, 1),
 ('arch-0000000000000000000000000001', 'J901', 'Aria', 0, 0, 0, 0, '', '', NULL, NULL, 2, 0),
 ('char-j911-tabernero', 'J911', 'Tabernero Gruñón', 0, 0, 0, 0, '', '', NULL, NULL, 1, 1);

INSERT INTO PersonajePerfil (ID, NombreCompleto, Raza, Clase, Nivel, Fuerza, Destreza, Constitucion, Inteligencia, Sabiduria, Carisma, Estado, Categoria, Biografia) VALUES
 ('char-j901-brisa', 'Brisa del Norte', 'Elfa', 'Exploradora', 3, 10, 16, 12, 11, 14, 9, 'Activo', 'Personaje', 'Personaje de prueba.'),
 ('arch-0000000000000000000000000001', 'Aria Vientoseco', 'Humana', 'Maga', 5, 8, 12, 12, 17, 13, 10, 'Retirado', 'Personaje', 'Gemela de prueba (fila de Archivos).'),
 ('char-j911-tabernero', 'Tabernero Gruñón', 'Enano', '', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Activo', 'NPC', '');

INSERT INTO Movimiento (ID, Personaje, Fecha, Tipo, DeltaPlatino, DeltaOro, DeltaPlata, DeltaCobre, Motivo, Autor, SaldoPlatino, SaldoOro, SaldoPlata, SaldoCobre) VALUES
 ('mov-prueba-1', 'char-j901-brisa', '2026-12-01 20:00:00.000', 'initial', 0, 100, 0, 0, 'Saldo inicial', 'prueba', 0, 100, 0, 0),
 ('mov-prueba-2', 'char-j901-brisa', '2026-12-02 20:00:00.000', 'add', 0, 20, 5, 3, 'Recompensa', 'prueba', 0, 120, 5, 3),
 ('mov-prueba-3', 'char-j913-aria', '2026-12-02 21:00:00.000', 'initial', 0, 10, 0, 0, 'Saldo inicial', 'prueba', 0, 10, 0, 0);

INSERT INTO InventarioItem (PersonajeID, Nombre, Categoria, Cantidad, Equipado, Descripcion, Notas, CreadoPor) VALUES
 ('char-j901-brisa', 'Cuerda de cáñamo', 'Utilidad', 1, 0, '15 m', '', 'prueba'),
 ('arch-0000000000000000000000000001', 'Grimorio viejo', 'Objeto', 1, 1, '', '', 'prueba');

INSERT INTO PersonajeRelacion (PersonajeA, PersonajeB, Tipo, Nota, CreadoPor) VALUES
 ('char-j901-brisa', 'char-j902-borin', 'Unidos', 'Compañeros de viaje', 'prueba');

INSERT INTO Mision (ID, Nombre, Fecha, Tipo, Estado, Descripcion, RecompensaGeneral, CreadoPor) VALUES
 (901, 'Misión de prueba', '2026-12-01', 'Escolta', 'Completada', 'Escoltar una caravana de prueba.', '50 po', 'prueba');

INSERT INTO MisionPersonaje (MisionID, PersonajeID, NombreSnapshot, ClaseSnapshot, NivelSnapshot, Recompensa) VALUES
 (901, 'char-j901-brisa', 'Brisa', 'Exploradora', 3, '25 po'),
 (901, 'char-j902-borin', 'Borin', 'Herrero', 2, '25 po');

INSERT INTO PersonajeFicha (PersonajeID, Datos, Archivo, ImportadoPor) VALUES
 ('arch-0000000000000000000000000001', '{"nombre":"Aria","perfil":{"Clase":"Maga","Nivel":5},"hoja":{},"objetos":[]}', NULL, 'prueba');
