"""Menú, órdenes y modelos de Argos (sin conexión)."""
import contextlib
import importlib.util
import io
import json
import os
import shutil
import unittest
import zipfile
from pathlib import Path
from unittest import mock

from ayuda import RAIZ, borrar, entorno, registro

from biblioteca_dnd import cli, modelos
from biblioteca_dnd.traductor.motores.argos import MotorArgos, buscar_paquete, extraer_paquete
from biblioteca_dnd.traductor.motores.base import MotorNoDisponible


def silencio():
    return contextlib.redirect_stdout(io.StringIO())


class Ordenes(unittest.TestCase):
    def setUp(self):
        self.tmp, _ = entorno()
        # Diccionario propio: «preparar» escribe ahí personal.json.
        shutil.copytree(RAIZ / "diccionario", self.tmp / "diccionario")
        (self.tmp / "config.toml").write_text("[traduccion]\nmotor = \"diccionario\"\n", encoding="utf-8")
        self.config = str(self.tmp / "config.toml")

    def tearDown(self):
        borrar(self.tmp)

    def test_todo_y_estado(self):
        with silencio():
            self.assertEqual(cli.main(["--config", self.config, "preparar"]), 0)
            self.assertEqual(cli.main(["--config", self.config, "todo", "--sin-zip"]), 0)
            salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            self.assertEqual(cli.main(["--config", self.config, "estado"]), 0)
        texto = salida.getvalue()
        # _LEEME.txt (lo escribe «preparar») no cuenta: la fase 2 no lo procesa.
        self.assertIn("Archivos en «entrada»: 3 (html 1, md 1, txt 1)", texto)
        self.assertIn("Entradas procesadas: 3", texto)
        self.assertIn("Traducidas: 3", texto)
        self.assertTrue((self.tmp / "diccionario" / "personal.json").exists())
        self.assertTrue((self.tmp / "entrada" / "_LEEME.txt").exists())
        self.assertTrue((self.tmp / "salida" / "biblioteca" / "INDICE.md").exists())
        self.assertTrue(list((self.tmp / "registros").glob("todo-*.log")))

    def test_probar_motor(self):
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            self.assertEqual(cli.main(["--config", self.config, "probar-motor"]), 0)
        self.assertIn("CD 13 tirada de salvación de Sabiduría", salida.getvalue())
        self.assertIn("50 po", salida.getvalue())

    def test_menu(self):
        respuestas = iter(["6", "", "0"])
        with silencio(), mock.patch("builtins.input", lambda *_: next(respuestas)):
            self.assertEqual(cli.main(["--config", self.config]), 0)

    def test_config_con_error(self):
        (self.tmp / "config.toml").write_text("[traduccion]\nmotor = \"inexistente\"\n", encoding="utf-8")
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(cli.main(["--config", self.config, "estado"]), 2)


def paquete_falso(ruta: Path, nombre: str = "translate-en_es-1_0", malicioso: bool = False) -> Path:
    with zipfile.ZipFile(ruta, "w") as z:
        z.writestr(f"{nombre}/metadata.json", json.dumps(
            {"package_version": "1.0", "from_code": "en", "to_code": "es", "type": "translate"}))
        z.writestr(f"{nombre}/model/model.bin", b"0")
        z.writestr(f"{nombre}/sentencepiece.model", b"0")
        if malicioso:
            z.writestr("../fuera.txt", "x")
    return ruta


class Modelos(unittest.TestCase):
    def setUp(self):
        self.tmp, self.cfg = entorno(con_entrada=False)
        self.log = registro("modelos")
        self.env = mock.patch.dict(os.environ, {"ARGOS_PACKAGES_DIR": str(self.tmp / "no-existe")})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        borrar(self.tmp)

    def test_elegir_paquete(self):
        indice = [
            {"from_code": "en", "to_code": "es", "package_version": "1.0", "links": ["https://x/a-1_0.argosmodel"]},
            {"from_code": "en", "to_code": "es", "package_version": "1.10", "links": ["ipfs://x", "https://x/a-1_10.argosmodel"]},
            {"from_code": "es", "to_code": "en", "package_version": "9.0", "links": ["https://x/b.argosmodel"]},
        ]
        self.assertEqual(modelos.elegir_paquete(indice, "en", "es")["package_version"], "1.10")
        self.assertIsNone(modelos.elegir_paquete(indice, "en", "fr"))

    def test_instalar_desde_archivo(self):
        archivo = paquete_falso(self.tmp / "translate-en_es-1_0.argosmodel")
        carpeta = modelos.instalar_desde_archivo(self.cfg, self.log, archivo)
        self.assertTrue((carpeta / "metadata.json").exists())
        self.assertEqual(buscar_paquete(self.cfg.ruta("modelos"), "en", "es"), carpeta)
        self.assertEqual(modelos.instalados(self.cfg)[0]["version"], "1.0")

    def test_paquete_con_rutas_peligrosas(self):
        archivo = paquete_falso(self.tmp / "malo.argosmodel", malicioso=True)
        with self.assertRaises(MotorNoDisponible):
            extraer_paquete(archivo, self.tmp / "destino")
        self.assertFalse((self.tmp / "fuera.txt").exists())

    def test_sin_modelo(self):
        motor = MotorArgos(self.cfg["motores"]["argos"], self.cfg["general"], self.log, self.cfg.ruta("modelos"))
        with self.assertRaises(MotorNoDisponible):
            motor.preparar()


@unittest.skipUnless(importlib.util.find_spec("ctranslate2") and os.environ.get("ARGOS_MODELO"),
                     "Define ARGOS_MODELO con la ruta de translate-en_es.argosmodel para probar el modelo real")
class ArgosReal(unittest.TestCase):
    def test_traduce_con_cifras(self):
        tmp, cfg = entorno(con_entrada=False)
        try:
            log = registro("argos")
            modelos.instalar_desde_archivo(cfg, log, os.environ["ARGOS_MODELO"])
            from biblioteca_dnd.traductor import probar_motor
            texto = probar_motor(cfg, log, cli.TEXTO_PRUEBA, "argos")
            for cifra in ("30 pies", "CD 13", "+4 a impactar", "7 (2d6)", "50 po", "3 libras"):
                self.assertIn(cifra, texto)
            print("\n" + texto)
        finally:
            borrar(tmp)


if __name__ == "__main__":
    unittest.main()
