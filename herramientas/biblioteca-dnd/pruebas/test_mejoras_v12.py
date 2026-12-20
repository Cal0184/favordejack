"""Versión 1.2.0 (mejoras del complemento V3, generalizadas): títulos de la wiki, reglas protegidas,
reposición estricta, rescate por oraciones, validaciones, entradas defectuosas, config y Bonfyr.
Todo el texto de estas pruebas es inventado."""
import json
import logging
import re
import unittest
from pathlib import Path

from ayuda import borrar, entorno, registro
from test_traductor import Base, MotorFalso, con_motor

from biblioteca_dnd.cli import retirar_complemento_v3
from biblioteca_dnd.config import actualizar_config, cargar
from biblioteca_dnd.exportador import a_formato_bonfyr, sin_titulo
from biblioteca_dnd.glosario import Glosario
from biblioteca_dnd.modelo import Entrada
from biblioteca_dnd.procesador import procesar
from biblioteca_dnd.procesador.html_md import convertir_html
from biblioteca_dnd.registro import Progreso
from biblioteca_dnd.traductor import traducir, validar_entrada
from biblioteca_dnd.traductor.proteccion import Protector
from biblioteca_dnd.util import leer_json

RAIZ = Path(__file__).resolve().parent.parent

PAGINA = """<!DOCTYPE html>
<!-- saved from url=(0042)https://dnd5e.wikidot.com/wizard:evocation -->
<html><head><title>Escuela Inventada - DND 5th Edition</title></head><body>
<div id="header"><h1><a href="/"><span>DND 5th Edition</span></a></h1></div>
<div id="main-content"><div class="page-title page-header"><span>Mago: Escuela Inventada</span></div>
<div id="page-content"><p>Texto inventado de la escuela.</p><h1>Rasgos inventados</h1>
<h3>Primer rasgo</h3><p>Otro texto inventado.</p></div></div></body></html>"""


class Titulos(unittest.TestCase):
    def test_titulo_de_la_pagina_y_no_del_sitio(self):
        d = convertir_html(PAGINA)
        self.assertEqual(d.titulo, "Mago: Escuela Inventada")
        sin_page_title = PAGINA.replace('<div class="page-title page-header"><span>Mago: Escuela Inventada</span></div>', "")
        self.assertEqual(convertir_html(sin_page_title).titulo, "Escuela Inventada")
        sin_nada = sin_page_title.replace("<title>Escuela Inventada - DND 5th Edition</title>", "")
        self.assertNotEqual(convertir_html(sin_nada).titulo, "DND 5th Edition")

    def test_procesar_usa_el_indice_y_ordena_encabezados(self):
        tmp, cfg = entorno(con_entrada=False)
        try:
            carpeta = tmp / "entrada" / "wikidot" / "clases"
            carpeta.mkdir(parents=True)
            # Página sin título propio: debe salir el del índice, nunca «DND 5th Edition».
            html = PAGINA.replace('<div class="page-title page-header"><span>Mago: Escuela Inventada</span></div>', "")
            html = html.replace("<title>Escuela Inventada - DND 5th Edition</title>", "<title>DND 5th Edition</title>")
            (carpeta / "wizard-evocation.html").write_text(html, encoding="utf-8")
            indice = {"generado": "2026-12-20T00:00:00", "resumen": {}, "paginas": {"wizard:evocation": {
                "pagina": "wizard:evocation", "titulo": "Escuela Inventada (índice)", "categoria": "clases",
                "origen": "oficial", "url": "https://dnd5e.wikidot.com/wizard:evocation", "tipo": "entrada"}}}
            (tmp / "indice").mkdir()
            (tmp / "indice" / "indice-wikidot.json").write_text(json.dumps(indice), encoding="utf-8")
            procesar(cfg, registro("titulos"))
            entradas = list((tmp / "trabajo" / "entradas").rglob("*.md"))
            self.assertEqual(len(entradas), 1)
            e = Entrada.desde_archivo(entradas[0])
            self.assertEqual(e.titulo, "Escuela Inventada (índice)")
            self.assertTrue(e.contenido.startswith("# Escuela Inventada (índice)\n"))
            self.assertIn("\n## Rasgos inventados", e.contenido)    # la sección «#» bajó un nivel
            self.assertIn("\n#### Primer rasgo", e.contenido)
            self.assertNotIn("DND 5th Edition", e.contenido)
        finally:
            borrar(tmp)


class Reglas(unittest.TestCase):
    def setUp(self):
        self.p = Protector(Glosario.cargar(RAIZ / "diccionario"), formato="[{n}]", modo_enfasis="en_linea",
                           enmascarar_terminos=False)

    def valores(self, texto):
        return [m.valor for m in self.p.proteger(texto, set()).marcadores]

    def test_areas_medidas_y_duraciones(self):
        v = self.valores("Each creature in a 20-foot-radius sphere or a 15-foot cone, within 30 feet, "
                         "a wall 10 feet high and 1 foot thick, a 10-foot pole, for 10 minutes.")
        for esperado in ("esfera de 20 pies de radio", "cono de 15 pies", "a 30 pies o menos", "10 pies de altura",
                         "1 pie de grosor", "10 pies", "10 minutos"):
            self.assertIn(esperado, v)

    def test_niveles_dano_salvaciones_y_pruebas(self):
        v = self.valores("Using a spell slot of 4th level or higher, the damage increases by 1d6 for each slot "
                         "level above 3rd. A target takes 8d6 fire damage on a failed save, or half as much damage "
                         "on a successful one. Make a DC 13 Wisdom (Perception) check or a Dexterity saving throw.")
        for esperado in ("un espacio de conjuro de nivel 4 o superior",
                         "por cada nivel del espacio de conjuro por encima del nivel 3", "8d6 de daño de fuego",
                         "si falla la tirada de salvación", "la mitad de ese daño si la supera",
                         "prueba de Sabiduría (Percepción) CD 13", "tirada de salvación de Destreza"):
            self.assertIn(esperado, v)

    def test_campos_y_valores(self):
        self.assertEqual(self.valores("**Range:** Self (15-foot cone)"), ["**Alcance:**", "Personal", "cono de 15 pies"])
        self.assertEqual(self.valores("***At Higher Levels.*** Inventado.")[0], "***A niveles superiores.***")
        self.assertEqual(self.valores("Range is long."), [])   # sin dos puntos no es un campo

    def test_marcadores_en_orden_y_reposicion_estricta(self):
        pr = self.p.proteger("You carry a 10-foot pole and *a shiny* gem near a Dexterity saving throw.", set())
        self.assertEqual(self.p.ids(pr.texto), [0, 1, 2, 3])
        final, problemas = self.p.restaurar("Llevas una pértiga [0] y [1] una gema [2] cerca de un [3].", pr)
        self.assertEqual(problemas, [])
        self.assertIn("una pértiga de 10 pies", final)
        self.assertIn("y *una gema* cerca", final)
        self.assertIn("una tirada de salvación de Destreza", final)
        _, problemas = self.p.restaurar("Llevas [0] y [1]una gema[2] cerca de [3] [3].", pr)
        self.assertEqual(problemas, [3])                       # repetido
        _, problemas = self.p.restaurar("Llevas [0] y [1]una gema[2] cerca [7].", pr)
        self.assertEqual(problemas, [3, 7])                    # falta uno y sobra otro


class Rescate(Base):
    def test_rescate_por_oraciones(self):
        # El motor pierde los marcadores si recibe más de una oración, pero traduce bien una sola.
        def motor(t):
            if t.count(". ") >= 1:
                return re.sub(r"\[\d+\]", "", t)
            return t.replace("Move", "Muévete").replace("Then stop", "Luego detente")
        e, avisos = self.traducir_texto("Move 30 feet now. Then stop for 1 minute.", motor=MotorFalso(motor), nombre="argos")
        self.assertIn("Muévete 30 pies now.", e.contenido)
        self.assertIn("Luego detente for 1 minuto.", e.contenido)
        self.assertEqual(avisos, [])

    def test_unidades_y_estructura(self):
        motor = MotorFalso(lambda t: t.replace("[0]", "[0] (9 metros)") if "creature" in t else t + "\n| roto")
        e, avisos = self.traducir_texto("Each creature within 30 feet of you.\n\n| A | B |\n| --- | --- |\n| uno | dos |\n",
                                        motor=motor, nombre="argos")
        self.assertTrue(any("metros" in a for a in avisos))
        self.assertEqual(e.contenido.count("\n"), "Each creature within 30 feet of you.\n\n| A | B |\n| --- | --- |\n| uno | dos |\n".count("\n"))
        self.assertIn("\\| roto", e.contenido)     # el «|» del motor no rompe la tabla

    def test_validar_entrada(self):
        avisos = validar_entrada("Deals 2d6 + 3 damage within 30 feet.\n- uno\n", "Hace daño a 9 metros.\n")
        texto = " ".join(avisos)
        self.assertIn("2d6+3", texto)
        self.assertIn("30 pies", texto)
        self.assertIn("metros", texto)
        self.assertIn("elementos de lista", texto)
        self.assertEqual(validar_entrada("A 20-foot-radius sphere, 1d6.", "Una esfera de 20 pies de radio, 1d6."), [])


class Defectuosas(Base):
    def setUp(self):
        self.tmp, self.cfg = entorno()
        self.log = registro("defectuosas")
        procesar(self.cfg, self.log)

    def test_solo_defectuosas_y_una_entrada(self):
        traducir(self.cfg, self.log, motor="diccionario")
        ruta = self.cfg.ruta("trabajo") / "estado-traduccion.json"
        estado = leer_json(ruta)
        claves = sorted(estado["entradas"])
        estado["entradas"][claves[0]]["estado"] = "avisos"
        ruta.write_text(json.dumps(estado), encoding="utf-8")
        motor = MotorFalso()
        with con_motor(motor):
            r = traducir(self.cfg, self.log, motor="argos", defectuosas=True)
        self.assertEqual(r["ok"] + r["avisos"] + r["error"], 1)
        r = traducir(self.cfg, self.log, motor="diccionario", entradas=[claves[1]])
        self.assertEqual(r["ok"] + r["avisos"], 1)
        r = traducir(self.cfg, self.log, motor="diccionario", entradas=["no-existe-inventada"])
        self.assertIn("error", r)


class Configuracion(unittest.TestCase):
    def test_config_antigua_se_pone_al_dia_con_copia(self):
        tmp, _ = entorno(con_entrada=False)
        try:
            ruta = tmp / "config.toml"
            ruta.write_text('[traduccion]\nmotor = "argos"\n\n[motores.ollama]\nmodelo = "translategemma:4b"  # mío\n'
                            'marcador = "⟦{n}⟧"\n\n[motores.libretranslate]\nmarcador = "⟦{n}⟧"\n', encoding="utf-8")
            cambios = actualizar_config(ruta)
            self.assertEqual(len(cambios), 3)
            texto = ruta.read_text(encoding="utf-8")
            self.assertIn('motor = "ollama"', texto)
            self.assertIn('modelo = "translategemma:12b"  # mío', texto)
            self.assertIn('[motores.libretranslate]\nmarcador = "⟦{n}⟧"', texto)   # lo que no era predeterminado queda
            self.assertTrue((tmp / "config.toml.antes-1.2.0").exists())
            self.assertEqual(actualizar_config(ruta), [])                            # la segunda vez, nada
            cfg = cargar(ruta.parent / "config.toml", base=tmp)
            self.assertEqual(cfg["traduccion"]["motor"], "ollama")
        finally:
            borrar(tmp)

    def test_eleccion_propia_se_respeta(self):
        tmp, _ = entorno(con_entrada=False)
        try:
            ruta = tmp / "config.toml"
            ruta.write_text('[traduccion]\nmotor = "libretranslate"\n', encoding="utf-8")
            self.assertEqual(actualizar_config(ruta), [])
            self.assertIn('motor = "libretranslate"', ruta.read_text(encoding="utf-8"))
        finally:
            borrar(tmp)

    def test_argos_elegido_despues_no_se_vuelve_a_cambiar(self):
        tmp, _ = entorno(con_entrada=False)
        try:
            ruta = tmp / "config.toml"
            ruta.write_text('[traduccion]\nmotor = "argos"\n', encoding="utf-8")
            self.assertEqual(len(actualizar_config(ruta)), 1)
            texto = ruta.read_text(encoding="utf-8")
            self.assertTrue(texto.startswith("# Versión de la configuración: 1.2.0"))
            ruta.write_text(texto.replace('motor = "ollama"', 'motor = "argos"'), encoding="utf-8")
            self.assertEqual(actualizar_config(ruta), [])
            self.assertIn('motor = "argos"', ruta.read_text(encoding="utf-8"))
            # una configuración nueva (copiada del ejemplo) ya trae la marca
            ejemplo = (Path(__file__).resolve().parent.parent / "config.ejemplo.toml").read_text(encoding="utf-8")
            ruta.write_text(ejemplo.replace('motor = "ollama"', 'motor = "argos"', 1), encoding="utf-8")
            self.assertEqual(actualizar_config(ruta), [])
            self.assertIn('motor = "argos"', ruta.read_text(encoding="utf-8"))
        finally:
            borrar(tmp)

    def test_retirar_complemento_v3(self):
        tmp, _ = entorno(con_entrada=False)
        try:
            for nombre in ("bonfyr_v3.py", "Menu-V3.bat", "Probar-V3.bat"):
                (tmp / nombre).write_text("x", encoding="utf-8")
            self.assertEqual(len(retirar_complemento_v3(tmp)), 3)
            self.assertFalse((tmp / "Menu-V3.bat").exists())
            self.assertTrue((tmp / "complemento-v3-retirado" / "bonfyr_v3.py").exists())
            self.assertEqual(retirar_complemento_v3(tmp), [])
        finally:
            borrar(tmp)


class Bonfyr(unittest.TestCase):
    def test_sin_titulo_y_formato(self):
        md = "# Bola inventada (Invented Ball)\n\n## Sección\n\n#### Detalle ~~viejo~~\n"
        texto = a_formato_bonfyr(sin_titulo(md))
        self.assertFalse(texto.startswith("# "))
        self.assertIn("### Detalle viejo", texto)


class Avance(unittest.TestCase):
    def test_velocidad_y_tiempo_restante(self):
        lineas = []

        class Captura(logging.Handler):
            def emit(self, r):
                lineas.append(r.getMessage())
        log = logging.getLogger("biblioteca.pruebas.avance")
        log.handlers[:] = [Captura()]
        log.setLevel(logging.INFO)
        log.propagate = False
        p = Progreso(2, log, cada_segundos=0, pesos=[100, 300], unidad="palabras")
        p.inicio -= 60
        p.avanzar("uno", forzar=True)
        self.assertIn("100 palabras/min", lineas[0])
        self.assertIn("quedan ~3 min 00 s", lineas[0])
        self.assertIn("hacia ", lineas[0])


if __name__ == "__main__":
    unittest.main()
