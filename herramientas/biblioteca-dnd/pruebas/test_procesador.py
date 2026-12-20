"""Fase 2: HTML, Markdown, TXT y PDF → una entrada Markdown por tema."""
import importlib.util
import unittest

from ayuda import borrar, entorno, registro

from biblioteca_dnd.modelo import Entrada, listar_entradas
from biblioteca_dnd.procesador import procesar
from biblioteca_dnd.procesador.dividir import dividir
from biblioteca_dnd.procesador.html_md import convertir_html
from biblioteca_dnd.procesador.texto import texto_a_markdown


def entradas(cfg) -> dict:
    return {e.clave: e for e in map(Entrada.desde_archivo, listar_entradas(cfg.ruta("trabajo") / "entradas"))}


class Procesar(unittest.TestCase):
    def setUp(self):
        self.tmp, self.cfg = entorno()
        self.log = registro("procesar")

    def tearDown(self):
        borrar(self.tmp)

    def test_archivos_de_prueba(self):
        cuenta = procesar(self.cfg, self.log)
        self.assertEqual(cuenta["procesados"], 3)
        e = entradas(self.cfg)
        self.assertEqual(set(e), {"conjuros/spell-ember-lance", "conjuros/spell-frost-needle", "varios/house-rules"})

        html = e["conjuros/spell-ember-lance"]
        self.assertEqual(html.url, "https://dnd5e.wikidot.com/spell:ember-lance")
        self.assertEqual(html.fuente, "Player's Handbook")
        self.assertEqual(html.etiquetas, ["evocation"])
        self.assertIn("spell:frost-needle", html.enlaces)
        c = html.contenido
        for basura in ("Advertisement", "Join", "Powered by", "D&D 5th Edition", "»"):
            self.assertNotIn(basura, c)
        self.assertTrue(c.startswith("# Ember Lance"))
        self.assertIn("| Level | Damage |", c)                 # tabla
        self.assertIn("- First option: deal 1d6 extra damage.", c)  # lista
        self.assertIn("  - Nested detail.", c)                 # lista anidada
        self.assertIn("**Range:** 60 feet", c)
        self.assertIn("[frost needle](https://dnd5e.wikidot.com/spell:frost-needle)", c)  # referencia

        md = e["conjuros/spell-frost-needle"]
        self.assertEqual(md.titulo, "Frost Needle")
        self.assertEqual(md.fuente, "Player's Handbook")

        txt = e["varios/house-rules"]
        self.assertEqual(txt.origen, "homebrew")  # carpeta «homebrew»
        self.assertEqual(txt.titulo, "House rules")
        self.assertIn("- Inspiration is awarded", txt.contenido)

    def test_reanudar_y_quitar(self):
        procesar(self.cfg, self.log)
        cuenta = procesar(self.cfg, self.log)
        self.assertEqual(cuenta["sin cambios"], 3)
        (self.cfg.ruta("entrada") / "conjuros" / "frost-needle.md").unlink()
        cuenta = procesar(self.cfg, self.log)
        self.assertEqual(cuenta["quitados"], 1)
        self.assertNotIn("conjuros/spell-frost-needle", entradas(self.cfg))
        # Carpeta vacía: no se borra lo procesado (puede ser un error del usuario).
        for p in list(self.cfg.ruta("entrada").rglob("*.*")):
            p.unlink()
        procesar(self.cfg, self.log)
        self.assertEqual(len(entradas(self.cfg)), 2)

    def test_excluye_2024(self):
        (self.cfg.ruta("entrada") / "nueva.html").write_text(
            '<!-- saved from url=(0040)http://dnd2024.wikidot.com/spell:fireball -->'
            '<html><body><div id="page-content"><p>Text.</p></div></body></html>', encoding="utf-8")
        cuenta = procesar(self.cfg, self.log)
        self.assertEqual(cuenta["excluidos (2024)"], 1)

    @unittest.skipUnless(importlib.util.find_spec("pymupdf"), "PyMuPDF no está instalado")
    def test_pdf_dividido(self):
        import pymupdf

        (self.cfg.ruta("entrada") / "libros").mkdir()
        doc = pymupdf.open()
        bloques = [("Chapter 1: Invented Rules", "Short Rest Variant", "A short rest lasts 1 hour and restores 2 Hit Dice."),
                   ("Chapter 2: Invented Items", "Lantern of Echoes", "Wondrous item, uncommon. It sheds light in a 30-foot radius.")]
        for n, (cap, tit, texto) in enumerate(bloques, 1):
            pag = doc.new_page()
            pag.insert_text((72, 40), "Invented Test Book", fontsize=8)
            pag.insert_text((72, 90), cap, fontsize=22, fontname="hebo")
            pag.insert_text((72, 140), tit, fontsize=15, fontname="hebo")
            pag.insert_textbox(pymupdf.Rect(72, 155, 520, 260), texto, fontsize=11)
            pag.insert_text((280, 800), f"Page {n}", fontsize=8)
        doc.save(str(self.cfg.ruta("entrada") / "libros" / "libro.pdf"))
        (self.tmp / "config.toml").write_text(
            (self.tmp / "config.toml").read_text(encoding="utf-8")
            + '\n[[procesar.reglas]]\npatron = "libros/*.pdf"\ndividir_nivel = 2\nfuente = "Invented Test Book"\n',
            encoding="utf-8")
        from biblioteca_dnd.config import cargar
        cfg = cargar(self.tmp / "config.toml")
        procesar(cfg, self.log)
        e = entradas(cfg)
        lampara = e["objetos/lantern-of-echoes"]
        self.assertEqual(lampara.subcategoria, "Chapter 2: Invented Items")
        self.assertEqual(lampara.pagina, "2")
        self.assertEqual(lampara.fuente, "Invented Test Book")
        self.assertTrue(lampara.contenido.startswith("# Lantern of Echoes\n\n"))
        self.assertNotIn("Page 2", lampara.contenido)
        self.assertIn("varios/short-rest-variant", e)
        self.assertFalse(any(k.endswith("chapter-1-invented-rules") for k in e))  # solo encabezado → grupo


class Conversores(unittest.TestCase):
    def test_html_tabla_y_enlaces(self):
        doc = convertir_html(
            '<div id="page-content"><table><tr><th colspan="2">Title row</th></tr>'
            '<tr><th>A</th><th>B</th></tr><tr><td>x|y</td><td>1<br>2</td></tr></table>'
            '<p>See <a href="javascript:;">nothing</a> and <a href="/spell:light">light</a>.</p></div>',
            "https://dnd5e.wikidot.com/spell:x")
        self.assertIn("**Title row**", doc.markdown)
        self.assertIn("| A | B |", doc.markdown)
        self.assertIn("x\\|y", doc.markdown)
        self.assertIn("[light](https://dnd5e.wikidot.com/spell:light)", doc.markdown)
        self.assertNotIn("javascript", doc.markdown)

    def test_txt(self):
        md = texto_a_markdown("TITLE\n\nA line that was\nwrapped by hand.\n\n• one\n• two\n\nName\tCost\nRope\t1 gp\n")
        self.assertIn("## Title", md)
        self.assertIn("A line that was wrapped by hand.", md)
        self.assertIn("- one\n- two", md)
        self.assertIn("| Name | Cost |", md)

    def test_dividir_con_grupos(self):
        md = "# Book\n\nIntro.\n\n## Part A\n\n### One\n\nText one.\n\n### Two\n\nText two.\n\n## Part B\n\n### Three\n\nText three.\n"
        partes = dividir(md, 3, "Libro")
        titulos = [(p.titulo, p.grupo) for p in partes]
        self.assertEqual(titulos, [("Book", ""), ("One", "Part A"), ("Two", "Part A"), ("Three", "Part B")])
        self.assertTrue(partes[1].markdown.startswith("# One"))


if __name__ == "__main__":
    unittest.main()
