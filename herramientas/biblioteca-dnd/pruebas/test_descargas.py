"""Fase 1 · Guardar en tu PC el texto de las páginas del índice (sin conectarse: descargas simuladas).

Las páginas son sintéticas, con texto inventado: imitan solo la estructura de una página de Wikidot.
"""
import contextlib
import io
import json
import unittest
from unittest import mock

from ayuda import DATOS, borrar, entorno, registro

from biblioteca_dnd import cli
from biblioteca_dnd.descargas import con_direccion, descargar, guardadas, ruta_local
from biblioteca_dnd.exportador import exportar
from biblioteca_dnd.indexador import Descargador, cargar_indice, indexar
from biblioteca_dnd.procesador import procesar
from biblioteca_dnd.traductor import traducir

PAGINA = """<!DOCTYPE html>
<html><head><title>{titulo} - DND 5th Edition</title></head>
<body>
<div id="header"><h1><a href="/">D&amp;D 5th Edition</a></h1></div>
<div id="side-bar"><a href="/system:recent-changes">Recent changes</a></div>
<div class="wd-adunit"><a href="https://ads.example.com/click">Publicidad</a></div>
<div id="main-content">
<div id="page-title">{titulo}</div>
<div id="page-content">
{cuerpo}
</div></div>
<div id="footer"><a href="http://www.wikidot.com/legal:terms-of-service">Terms of Service</a></div>
</body></html>"""

PAGINAS = {
    "wizard": ("Wizard", '<p>Invented class text for the tests.</p>\n'
                         '<h2 id="toc0"><span>Arcane Traditions</span></h2>\n'
                         '<table><tr><th>Subclass</th><th>Source</th></tr>'
                         '<tr><td><a href="/wizard:evocation">School of Evocation</a></td><td>Test Book</td></tr>'
                         '<tr><td><a href="/wizard:chronurgy">Chronurgy Magic</a></td><td>Test Book</td></tr></table>'),
    "wizard:evocation": ("Wizard: School of Evocation",
                         "<p>Source: Test Book</p>\n<p>Invented feature: at 2nd level you gain 2 test points.</p>\n"
                         '<p>Back to the <a href="/wizard">Wizard</a>.</p>'),
    "wizard:chronurgy": ("Wizard: Chronurgy Magic", "<p>Invented feature with a range of 30 feet.</p>"),
    "blood-hunter": ("Blood Hunter", "<p>Invented homebrew class text.</p>"),
    "cleric:beauty-hb": ("Cleric: Beauty Domain", "<p>Invented homebrew subclass text.</p>"),
    "wizard:lore-mastery-ua": ("Lore Mastery", '<p id="404-message">The page you want to access does not exist.</p>'),
    # «blood-hunter:order-of-the-ghostslayer» no está: simula un fallo de red.
}


class WikiFalsa:
    """Sustituye a Descargador.obtener y apunta qué páginas se pidieron."""

    def __init__(self):
        self.pedidas = []

    def __call__(self, url, cache=True):  # sustituye al método: no recibe el Descargador
        pagina = url.rsplit("/", 1)[-1]
        self.pedidas.append(pagina)
        if pagina not in PAGINAS:
            return None
        titulo, cuerpo = PAGINAS[pagina]
        return PAGINA.format(titulo=titulo, cuerpo=cuerpo)


class Descargas(unittest.TestCase):
    def setUp(self):
        self.tmp, self.cfg = entorno(con_entrada=False)
        self.log = registro("descargas")
        indexar(self.cfg, self.log, desde_archivo=str(DATOS / "portada-wikidot.html"), profundidad=1)
        self.indice = cargar_indice(self.cfg)

    def tearDown(self):
        borrar(self.tmp)

    def bajar(self, **opciones):
        wiki = WikiFalsa()
        with mock.patch.object(Descargador, "obtener", wiki):
            r = descargar(self.cfg, self.log, **opciones)
        return r, wiki.pedidas

    def test_con_direccion(self):
        html = con_direccion("<!DOCTYPE html>\n<html></html>", "https://dnd5e.wikidot.com/wizard:evocation")
        self.assertTrue(html.startswith("<!DOCTYPE html>\n<!-- saved from url=(0042)https://dnd5e.wikidot.com/"
                                        "wizard:evocation -->"))
        self.assertTrue(con_direccion("<html></html>", "https://x.y/z").startswith("<!-- saved from url=(0013)"))

    def test_descarga_y_reanuda(self):
        r, pedidas = self.bajar(categorias=["clases"])
        self.assertEqual(len(pedidas), 7)  # todas las páginas de «clases»: clases y subclases
        self.assertEqual(r["guardadas"], 5)
        self.assertEqual(sorted(r["errores"]), ["blood-hunter:order-of-the-ghostslayer", "wizard:lore-mastery-ua"])
        archivo = ruta_local(self.cfg, self.indice["paginas"]["wizard:evocation"])
        self.assertEqual(archivo, self.cfg.ruta("entrada") / "wikidot" / "clases" / "wizard-evocation.html")
        self.assertIn("saved from url=(0042)https://dnd5e.wikidot.com/wizard:evocation", archivo.read_text(encoding="utf-8"))
        self.assertIn("wizard:evocation", guardadas(self.cfg, self.indice))
        informe = (self.cfg.ruta("indice") / "indice-wikidot.md").read_text(encoding="utf-8")
        self.assertIn("Texto guardado en tu PC: 5 de", informe)
        self.assertIn("(https://dnd5e.wikidot.com/wizard:evocation) — Escuela de Evocación · guardada en tu PC", informe)
        self.assertIn("[Lore Mastery](https://dnd5e.wikidot.com/wizard:lore-mastery-ua) `UA`\n", informe)
        # Segunda pasada: solo se piden las que fallaron.
        r, pedidas = self.bajar(categorias=["clases"])
        self.assertEqual(sorted(pedidas), ["blood-hunter:order-of-the-ghostslayer", "wizard:lore-mastery-ua"])
        self.assertEqual((r["ya_guardadas"], r["guardadas"]), (5, 0))
        # «forzar» las vuelve a pedir todas; «limite» corta la pasada.
        _, pedidas = self.bajar(categorias=["clases"], forzar=True, limite=3)
        self.assertEqual(len(pedidas), 3)

    def test_filtro_por_origen(self):
        r, pedidas = self.bajar(categorias=["clases"], origenes=["oficial"])
        self.assertEqual(sorted(pedidas), ["wizard", "wizard:chronurgy", "wizard:evocation"])
        self.assertEqual(r["errores"], [])

    def test_no_duplica_lo_que_ya_tienes(self):
        manual = self.cfg.ruta("entrada") / "clases" / "mi-mago.html"
        manual.parent.mkdir(parents=True)
        manual.write_text("<!-- saved from url=(0029)https://dnd5e.wikidot.com/wizard -->\n" + PAGINA.format(
            titulo="Wizard", cuerpo="<p>Guardada a mano.</p>"), encoding="utf-8")
        r, pedidas = self.bajar(categorias=["clases"], origenes=["oficial"])
        self.assertNotIn("wizard", pedidas)
        self.assertEqual(r["en_tus_archivos"], 1)

    def test_sin_indice(self):
        (self.cfg.ruta("indice") / "indice-wikidot.json").unlink()
        with self.assertRaises(RuntimeError):
            descargar(self.cfg, self.log)

    def test_de_punta_a_punta(self):
        """La clase enlaza a sus subclases dentro de la biblioteca, no a la wiki."""
        self.bajar(categorias=["clases"])
        procesar(self.cfg, self.log)
        traducir(self.cfg, self.log, motor="diccionario")
        r = exportar(self.cfg, self.log, sin_zip=True)
        self.assertEqual(r["total"], 5)
        bib = self.cfg.ruta("salida") / "biblioteca"
        clase = (bib / "markdown" / "clases" / "wizard.md").read_text(encoding="utf-8")
        self.assertIn("](../clases/wizard-evocation.md)", clase)
        self.assertIn("](../clases/wizard-chronurgy.md)", clase)
        self.assertNotIn("https://dnd5e.wikidot.com/wizard:evocation", clase.split("---", 2)[2])
        sub = json.loads((bib / "json" / "clases" / "wizard-evocation.json").read_text(encoding="utf-8"))
        self.assertEqual((sub["subcategoria_original"], sub["origen"]), ("Wizard", "oficial"))
        self.assertEqual(sub["url"], "https://dnd5e.wikidot.com/wizard:evocation")
        self.assertIn("2 test points", sub["contenido_original"])
        # El título no repite el original: «(Wizard: School of Evocation)» solo una vez, al final.
        self.assertEqual(sub["titulo"], "Mago: Escuela de Evocación")
        self.assertIn("# Mago: Escuela de Evocación (Wizard: School of Evocation)\n", sub["contenido"])
        self.assertNotIn("Publicidad", sub["contenido_original"])
        homebrew = json.loads((bib / "json" / "clases" / "cleric-beauty-hb.json").read_text(encoding="utf-8"))
        self.assertEqual(homebrew["origen"], "homebrew")
        maestro = json.loads((bib / "indice-maestro.json").read_text(encoding="utf-8"))
        pendientes = {p["pagina"] for p in maestro["wikidot"]["pendientes"]}
        self.assertNotIn("wizard:evocation", pendientes)
        self.assertIn("blood-hunter:order-of-the-ghostslayer", pendientes)

    def test_orden_y_estado(self):
        config = str(self.cfg.archivo)
        wiki = WikiFalsa()
        with mock.patch.object(Descargador, "obtener", wiki), contextlib.redirect_stdout(io.StringIO()):
            codigo = cli.main(["--config", config, "descargar", "--categoria", "clases", "--origen", "oficial"])
        self.assertEqual(codigo, 0)
        self.assertEqual(len(wiki.pedidas), 3)
        salida = io.StringIO()
        with contextlib.redirect_stdout(salida):
            cli.main(["--config", config, "estado"])
        total = self.indice["resumen"]["paginas"]
        self.assertIn(f"Páginas de la wiki guardadas en tu PC: 3 de {total}", salida.getvalue())

    def test_menu_opcion_1(self):
        """Índice ya hecho → «usarlo» → guardar solo «clases» → volver → salir."""
        config = str(self.cfg.archivo)
        respuestas = iter(["1", "", "clases", "", "0"])
        wiki = WikiFalsa()
        with mock.patch.object(Descargador, "obtener", wiki), \
                mock.patch("builtins.input", lambda *_: next(respuestas)), \
                contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(cli.main(["--config", config]), 0)
        self.assertEqual(len(wiki.pedidas), 7)
        self.assertEqual(len(guardadas(self.cfg, self.indice)), 5)


if __name__ == "__main__":
    unittest.main()
