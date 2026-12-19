"""Fase 3: protección de cifras y términos, artículos, avisos, reanudación y memoria."""
import unittest
from unittest import mock

from ayuda import borrar, entorno, registro

from biblioteca_dnd.modelo import Entrada, listar_entradas
from biblioteca_dnd.procesador import procesar
from biblioteca_dnd.traductor import Traductor, traducir
from biblioteca_dnd.traductor.markdown_seg import reensamblar, segmentar
from biblioteca_dnd.traductor.motores.argos import dividir_oraciones
from biblioteca_dnd.traductor.motores.base import Motor
from biblioteca_dnd.traductor.verificacion import comparar
from biblioteca_dnd.util import leer_json


class MotorFalso(Motor):
    """Motor de prueba: aplica una función a cada texto y cuenta las llamadas."""
    nombre = "falso"

    def __init__(self, funcion=lambda t: t, firma="falso:1", cortar_en: int = 0):
        super().__init__({}, {"idioma_origen": "en", "idioma_destino": "es"}, registro("motor"))
        self.funcion = funcion
        self._firma = firma
        self.cortar_en = cortar_en   # simula Ctrl+C en la llamada número N
        self.llamadas = 0
        self.textos: list[str] = []

    def firma(self):
        return self._firma

    def traducir(self, textos, glosario=None):
        self.llamadas += 1
        if self.llamadas == self.cortar_en:
            raise KeyboardInterrupt
        self.textos += textos
        return [self.funcion(t) for t in textos]


def con_motor(motor):
    return mock.patch("biblioteca_dnd.traductor.crear_motor", lambda nombre, cfg, log: motor)


class Base(unittest.TestCase):
    def setUp(self):
        self.tmp, self.cfg = entorno(con_entrada=False)
        self.log = registro("traductor")

    def tearDown(self):
        borrar(self.tmp)

    def traducir_texto(self, texto, motor=None, nombre="diccionario", titulo="Prueba"):
        if motor is not None:
            with con_motor(motor):
                t = Traductor(self.cfg, self.log, nombre)
        else:
            t = Traductor(self.cfg, self.log, nombre)
        t.preparar()
        try:
            return t.traducir_entrada(Entrada(id="prueba", titulo=titulo, categoria="varios", contenido=texto))
        finally:
            t.cerrar()


class Proteccion(Base):
    def test_mecanicas(self):
        e, avisos = self.traducir_texto(
            "The orc moves 30 feet and attacks: +5 to hit, reach 5 ft., one target. Hit: 7 (2d6 + 3) slashing "
            "damage. DC 15 Strength saving throw. It costs 1,500 gp and weighs 20 lb. Range 80/320 ft.")
        c = e.contenido
        for esperado in ("30 pies", "+5 a impactar", "alcance 5 pies", "Impacto: 7 (2d6 + 3) de daño cortante",
                         "CD 15 tirada de salvación de Fuerza", "1.500 po", "20 libras", "80/320 pies"):
            self.assertIn(esperado, c)
        self.assertEqual(avisos, [])

    def test_niveles_y_tablas(self):
        e, _ = self.traducir_texto("*3rd-level evocation*\n\nUse a 2nd-level spell slot.\n\n| Level | Slots |\n| --- | --- |\n| 1st | 2 |\n")
        self.assertIn("*Evocación de nivel 3*", e.contenido)
        self.assertIn("espacio de conjuro de nivel 2", e.contenido)
        self.assertIn("| 1.º | 2 |", e.contenido)
        self.assertIn("| --- | --- |", e.contenido)

    def test_nombres_con_original(self):
        e, _ = self.traducir_texto("# Fireball\n\nYou cast *fireball*. Then you cast *fireball* again.\n",
                                   titulo="Fireball")
        self.assertEqual(e.titulo, "Bola de fuego")
        self.assertTrue(e.contenido.startswith("# Bola de fuego (Fireball)"))
        self.assertEqual(e.contenido.count("*bola de fuego* (fireball)"), 1)  # solo la primera vez
        self.assertEqual(e.contenido.count("*bola de fuego*"), 2)
        self.assertEqual(e.titulo_original, "Fireball")

    def test_terminos_en_minuscula_dentro_de_la_frase(self):
        e, _ = self.traducir_texto("The target makes a Constitution saving throw with advantage.")
        self.assertIn("tirada de salvación de Constitución", e.contenido)
        self.assertIn("ventaja", e.contenido)

    def test_articulos_segun_genero(self):
        motor = MotorFalso(lambda t: t.replace("Make a", "Haz un"))
        e, _ = self.traducir_texto("Make a Wisdom saving throw.", motor=motor, nombre="argos")
        self.assertIn("Haz una tirada de salvación de Sabiduría", e.contenido)
        self.assertIn("[0]", motor.textos[0])  # el motor recibe el marcador, no el término

    def test_aviso_por_cifras(self):
        motor = MotorFalso(lambda t: t.replace("3", "4"))
        e, avisos = self.traducir_texto("The trap deals 3 points.", motor=motor, nombre="argos")
        self.assertTrue(avisos)
        self.assertIn("cifras distintas", avisos[0])
        self.assertTrue(e.extra["revisar"])

    def test_marcador_perdido_conserva_el_original(self):
        motor = MotorFalso(lambda t: t.replace("[0]", "").replace("[1]", ""))
        e, avisos = self.traducir_texto("Move 30 feet now.", motor=motor, nombre="argos")
        self.assertIn("Move 30 feet now.", e.contenido)
        self.assertTrue(any("sin traducir" in a for a in avisos))

    def test_entrada_ya_en_espanol(self):
        t = Traductor(self.cfg, self.log, "diccionario")
        t.preparar()
        nueva, avisos = t.traducir_entrada(Entrada(id="x", titulo="Hola", categoria="varios",
                                                   contenido="# Hola\n\nTexto.", idioma="es"))
        t.cerrar()
        self.assertEqual(nueva.contenido.strip(), "# Hola\n\nTexto.")
        self.assertEqual(avisos, [])


class Lotes(Base):
    def setUp(self):
        self.tmp, self.cfg = entorno()
        self.log = registro("lotes")
        procesar(self.cfg, self.log)

    def test_reanudar_por_lotes(self):
        r = traducir(self.cfg, self.log, motor="diccionario", limite=1)
        self.assertEqual(r["ok"] + r["avisos"], 1)
        r = traducir(self.cfg, self.log, motor="diccionario")
        self.assertEqual(r["ok"] + r["avisos"], 2)
        r = traducir(self.cfg, self.log, motor="diccionario")
        self.assertEqual(r.get("traducidas"), 0)
        self.assertEqual(len(listar_entradas(self.cfg.ruta("trabajo") / "traducidas")), 3)
        estado = leer_json(self.cfg.ruta("trabajo") / "estado-traduccion.json")
        self.assertEqual(len(estado["entradas"]), 3)

    def test_interrupcion_y_memoria(self):
        # Una pasada completa para saber cuántas llamadas hacen falta.
        referencia = MotorFalso(firma="referencia")
        with con_motor(referencia):
            traducir(self.cfg, self.log, motor="argos")
        self.assertGreater(referencia.llamadas, 2)
        for ruta in listar_entradas(self.cfg.ruta("trabajo") / "traducidas"):
            ruta.unlink()

        primero = MotorFalso(cortar_en=referencia.llamadas - 1)   # Ctrl+C antes de terminar
        with con_motor(primero):
            r = traducir(self.cfg, self.log, motor="argos")
        hechas = len(listar_entradas(self.cfg.ruta("trabajo") / "traducidas"))
        self.assertLess(hechas, 3)
        segundo = MotorFalso()
        with con_motor(segundo):
            r = traducir(self.cfg, self.log, motor="argos")
        self.assertEqual(r["ok"] + r["avisos"], 3 - hechas)
        self.assertEqual(len(listar_entradas(self.cfg.ruta("trabajo") / "traducidas")), 3)
        # Lo que el primer motor ya tradujo salió de la memoria: el segundo no lo volvió a pedir.
        self.assertTrue(primero.textos)
        self.assertFalse(set(primero.textos) & set(segundo.textos))
        self.assertTrue((self.cfg.ruta("trabajo") / "memoria-traduccion.sqlite").exists())

    def test_motor_no_disponible(self):
        r = traducir(self.cfg, self.log, motor="libretranslate")  # nada escucha en localhost:5000
        self.assertIn("error", r)


class Piezas(unittest.TestCase):
    def test_segmentar_y_reensamblar_sin_cambios(self):
        md = ("# Title\n\n**Range:** 60 feet\n**Duration:** 1 minute\n\nA paragraph\nwrapped.\n\n- item one\n  - nested\n"
              "1. first\n\n> quote line\n\n| A | B |\n| --- | --- |\n| x | 1 |\n\n```\ncode here\n```\n\n---\n")
        plantilla, unidades = segmentar(md)
        tipos = [u.tipo for u in unidades]
        self.assertIn("celda", tipos)
        self.assertNotIn("code here", [u.texto for u in unidades])
        salida = reensamblar(plantilla, [u.texto for u in unidades])
        self.assertIn("**Range:** 60 feet\n**Duration:** 1 minute", salida)  # campos en líneas separadas
        self.assertIn("A paragraph wrapped.", salida)
        self.assertEqual(salida.replace("A paragraph wrapped.", "A paragraph\nwrapped."), md)

    def test_oraciones(self):
        self.assertEqual(dividir_oraciones("It moves 30 ft. away from you. Then it stops, e.g. a dagger falls. Done!"),
                         ["It moves 30 ft. away from you.", "Then it stops, e.g. a dagger falls.", "Done!"])

    def test_comparar_cifras(self):
        self.assertEqual(comparar("Deals 1,000 damage in 2d6", "Hace 1.000 de daño en 2d6"), "")
        self.assertIn("faltan 6", comparar("2d6 damage", "2d de daño"))


if __name__ == "__main__":
    unittest.main()
