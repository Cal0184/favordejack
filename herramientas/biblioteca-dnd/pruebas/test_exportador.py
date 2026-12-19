"""Fase 4: JSON, Markdown, índice maestro, enlaces, SQLite, MariaDB, «Mi biblioteca» y ZIP."""
import json
import re
import sqlite3
import unittest
import zipfile

from ayuda import DATOS, borrar, entorno, registro

from biblioteca_dnd.exportador import LIMITE_BONFYR, _partir, _sql, a_formato_bonfyr, exportar
from biblioteca_dnd.indexador import indexar
from biblioteca_dnd.procesador import procesar
from biblioteca_dnd.traductor import traducir

CAMPOS_BONFYR = {"id", "cat", "n", "en", "grupo", "libro", "pagina", "url", "original", "traduccion", "notas",
                 "creado", "actualizado", "autor"}


class Exportar(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp, cls.cfg = entorno()
        log = registro("exportar")
        indexar(cls.cfg, log, desde_archivo=str(DATOS / "portada-wikidot.html"), profundidad=1)
        procesar(cls.cfg, log)
        traducir(cls.cfg, log, motor="diccionario")
        cls.r = exportar(cls.cfg, log)
        cls.bib = cls.cfg.ruta("salida") / "biblioteca"

    @classmethod
    def tearDownClass(cls):
        borrar(cls.tmp)

    def test_markdown_json_y_enlaces_internos(self):
        md = (self.bib / "markdown" / "conjuros" / "spell-frost-needle.md").read_text(encoding="utf-8")
        self.assertIn("[Ember Lance](../conjuros/spell-ember-lance.md)", md)
        self.assertIn('enlaces: ["conjuros/spell-ember-lance"]', md)
        datos = json.loads((self.bib / "json" / "conjuros" / "spell-ember-lance.json").read_text(encoding="utf-8"))
        self.assertTrue(datos["traducida"])
        self.assertIn("Ember Lance", datos["contenido_original"])
        self.assertIn("conjuros/spell-frost-needle", datos["enlaces_internos"])

    def test_indice_maestro(self):
        m = json.loads((self.bib / "indice-maestro.json").read_text(encoding="utf-8"))
        self.assertEqual(m["total"], 3)
        self.assertEqual({c["id"] for c in m["categorias"]}, {"conjuros", "varios"})
        self.assertEqual(m["enlaces"]["reconstruidos"], 2)
        self.assertIn("spells:wizard", [x["pagina"] for x in m["enlaces"]["a_paginas_fuera_de_la_biblioteca"]])
        self.assertTrue(m["wikidot"]["pendientes"])  # entradas de la wiki que aún no están
        indice = (self.bib / "INDICE.md").read_text(encoding="utf-8")
        self.assertIn("## Conjuros (2)", indice)
        self.assertIn("`Homebrew`", indice)

    def test_sqlite(self):
        db = sqlite3.connect(str(self.bib / "biblioteca.sqlite"))
        try:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM entrada").fetchone()[0], 3)
            self.assertEqual(db.execute("SELECT COUNT(*) FROM enlace").fetchone()[0], 2)
            self.assertGreater(db.execute("SELECT COUNT(*) FROM glosario").fetchone()[0], 1000)
            self.assertGreater(db.execute("SELECT COUNT(*) FROM wikidot_pagina").fetchone()[0], 10)
            tablas = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            if "busqueda" in tablas:  # FTS5 viene con el SQLite de Python en Windows
                filas = db.execute("SELECT e.titulo FROM busqueda b JOIN entrada e ON e.clave = b.clave "
                                   "WHERE busqueda MATCH 'salvacion' ORDER BY rank").fetchall()
                self.assertEqual(len(filas), 2)
        finally:
            db.close()

    def test_mariadb(self):
        sql = (self.bib / "mariadb" / "biblioteca-mariadb.sql").read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS `BibliotecaEntrada`", sql)
        self.assertIn("FULLTEXT KEY", sql)
        self.assertIn("ON DUPLICATE KEY UPDATE", sql)
        self.assertNotRegex(sql, re.compile(r"\b(DROP|DELETE|TRUNCATE)\b", re.I))
        self.assertIn("Player\\'s Handbook", sql)  # comillas escapadas
        self.assertEqual(_sql("a'b\\c\nd"), "'a\\'b\\\\c\\nd'")
        self.assertEqual(_sql(None), "NULL")

    def test_formato_mi_biblioteca(self):
        archivos = sorted((self.bib / "bonfyr" / "privado").rglob("*.json"))
        self.assertEqual(len(archivos), 3)
        for ruta in archivos:
            datos = json.loads(ruta.read_text(encoding="utf-8"))
            self.assertEqual(set(datos), CAMPOS_BONFYR)
            self.assertRegex(datos["id"], r"^[a-z0-9][a-z0-9-]{0,119}$")
            self.assertEqual(ruta.stem, datos["id"])
            self.assertEqual(ruta.parent.name, datos["cat"])
            self.assertTrue(datos["url"] == "" or re.match(r"^https://dnd5e\.wikidot\.com/[A-Za-z0-9:_\-/#]*$", datos["url"]))
            self.assertLessEqual(len(datos["traduccion"].encode("utf-8")), LIMITE_BONFYR)
            self.assertLessEqual(len(datos["n"]), 160)
            self.assertNotIn("](", datos["traduccion"])  # sin enlaces Markdown (la página no los muestra)

    def test_zip(self):
        zips = [z for z in self.r["zips"]]
        self.assertEqual(len(zips), 2)
        with zipfile.ZipFile(zips[0]) as z:
            nombres = z.namelist()
        self.assertIn("biblioteca/INDICE.md", nombres)
        self.assertIn("biblioteca/biblioteca.sqlite", nombres)
        with zipfile.ZipFile(zips[1]) as z:
            self.assertTrue(all(n.startswith("privado/") for n in z.namelist()))


class FormatoBonfyr(unittest.TestCase):
    def test_conversion(self):
        md = ("#### Deep heading\n> A quote\n\nSee [fireball](../conjuros/fireball.md) and ***both***.\n"
              "| A | B |\n| --- | --- |\n| 1<br>2 | x\\|y |\n![img](a.png)\n```\ncode\n```\n")
        r = a_formato_bonfyr(md)
        self.assertIn("### Deep heading", r)
        self.assertIn("A quote", r)
        self.assertNotIn(">", r.replace("<br>", ""))
        self.assertIn("See fireball and **both**.", r)
        self.assertIn("| 1 / 2 | x/y |", r)
        self.assertNotIn("img", r)
        self.assertNotIn("```", r)

    def test_partir_textos_largos(self):
        texto = "\n\n".join("Párrafo número %d con texto de relleno." % i for i in range(30000))
        trozos = _partir(texto, LIMITE_BONFYR)
        self.assertGreater(len(trozos), 1)
        self.assertTrue(all(len(t.encode("utf-8")) <= LIMITE_BONFYR for t in trozos))
        self.assertEqual("\n\n".join(trozos), texto)


if __name__ == "__main__":
    unittest.main()
