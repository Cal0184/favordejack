"""Fase 1: clasificación e índice de la navegación (con páginas guardadas, sin conectarse)."""
import unittest
from unittest import mock

from ayuda import DATOS, borrar, entorno, registro

from biblioteca_dnd.clasificacion import Clasificador
from biblioteca_dnd.indexador import Descargador, indexar
from biblioteca_dnd.util import leer_json, slug


class Utilidades(unittest.TestCase):
    def test_slug(self):
        self.assertEqual(slug("Bola de Fuego!"), "bola-de-fuego")
        self.assertEqual(slug("Ñandú Ágil"), "nandu-agil")
        self.assertEqual(slug("CON"), "con-x")  # nombre reservado de Windows
        self.assertEqual(slug("***"), "entrada")


class Clasificacion(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp, cfg = entorno(con_entrada=False)
        cls.c = Clasificador(cfg)

    @classmethod
    def tearDownClass(cls):
        borrar(cls.tmp)

    def test_url_canonica(self):
        self.assertEqual(self.c.url_canonica("http://www.dnd5e.wikidot.com/Spell:Fireball/#toc3"),
                         "https://dnd5e.wikidot.com/spell:fireball")
        self.assertEqual(self.c.url_canonica("/feat:alert", "https://dnd5e.wikidot.com/"),
                         "https://dnd5e.wikidot.com/feat:alert")
        self.assertEqual(self.c.nombre_pagina("https://dnd5e.wikidot.com/"), "inicio")

    def test_origen(self):
        self.assertEqual(self.c.origen("artificer:archivist-ua"), "ua")
        self.assertEqual(self.c.origen("cleric:beauty-hb"), "homebrew")
        self.assertEqual(self.c.origen("spell:fireball"), "oficial")
        self.assertEqual(self.c.origen("x", secciones=["Homebrew", "Homebrew Subclasses"]), "homebrew")
        self.assertEqual(self.c.origen("x", textos=["Owlin (UA)"]), "ua")

    def test_reglas_2024(self):
        self.assertTrue(self.c.motivo_2024("http://dnd2024.wikidot.com/spell:fireball"))
        self.assertTrue(self.c.motivo_2024("", ["One D&D playtest"]))
        self.assertTrue(self.c.motivo_2024("https://dnd5e.wikidot.com/feat:crusher-2024"))
        self.assertEqual(self.c.motivo_2024("https://dnd5e.wikidot.com/spell:fireball", ["Fireball"]), "")

    def test_categoria(self):
        casos = {"spell:fireball": "conjuros", "spells:wizard": "conjuros", "lineage:elf": "razas",
                 "background:acolyte": "trasfondos", "feat:alert": "dotes", "artificer:alchemist": "clases",
                 "wondrous-items": "objetos", "sidekick:expert": "varios"}
        for pagina, cat in casos.items():
            self.assertEqual(self.c.categoria(pagina), cat, pagina)
        self.assertEqual(self.c.categoria("", ["homebrew", "conjuros"]), "conjuros")


class Indice(unittest.TestCase):
    def setUp(self):
        self.tmp, self.cfg = entorno(con_entrada=False)
        self.log = registro("indice")

    def tearDown(self):
        borrar(self.tmp)

    def test_portada(self):
        indice = indexar(self.cfg, self.log, desde_archivo=str(DATOS / "portada-wikidot.html"), profundidad=1)
        p = indice["paginas"]
        # Solo el contenido central: ni el menú de Wikidot ni la publicidad.
        self.assertNotIn("system:members", p)
        self.assertNotIn("system:recent-changes", p)
        self.assertNotIn("https://ads.example.com/click", [e["url"] for e in indice["externos"]])
        # Categorías, subcategorías y origen.
        self.assertEqual(p["lineage:dwarf"]["categoria"], "razas")
        self.assertEqual(p["lineage:dwarf"]["subcategoria"], "Common")  # pestaña
        self.assertEqual(p["lineage:owlin-ua"]["origen"], "ua")
        self.assertEqual(p["cleric:beauty-hb"]["origen"], "homebrew")
        self.assertEqual(p["blood-hunter"]["origen"], "homebrew")
        self.assertEqual(p["wizard:lore-mastery-ua"]["origen"], "ua")
        self.assertEqual(p["wizard:evocation"]["subcategoria"], "Wizard")
        self.assertEqual(p["wizard:evocation"]["titulo_es"], "Escuela de Evocación")
        self.assertEqual(p["lineage:owlin-ua"]["titulo_es"], "Búhoide")
        self.assertEqual(p["spells"]["tipo"], "lista")
        self.assertEqual(p["feat:alert"]["tipo"], "entrada")
        # Reglas de 2024 fuera.
        excluidas = {e["url"] for e in indice["excluidas"]}
        self.assertIn("https://dnd2024.wikidot.com/", excluidas)
        self.assertIn("https://dnd5e.wikidot.com/feat:crusher-2024", excluidas)
        self.assertNotIn("feat:crusher-2024", p)
        # Duplicados.
        dup = indice["duplicados"]
        self.assertIn("feat:alert", [d["pagina"] for d in dup["repetidos_en_una_pagina"]])
        self.assertIn("background:acolyte", [d["pagina"] for d in dup["variantes_de_direccion"]])
        # Relaciones: subclase cuelga de su clase.
        rel = {(r["desde"], r["hacia"], r["tipo"]) for r in indice["relaciones"]}
        self.assertIn(("wizard", "wizard:evocation", "subpagina"), rel)
        self.assertIn(("inicio", "lineage:dwarf", "menu"), rel)
        self.assertIn("wizard:evocation", p["wizard"]["enlaza_a"])
        # Árbol: Razas → Common → Dwarf, sin hojas repetidas.
        razas = next(n for n in indice["arbol"] if n["titulo"] == "Races")
        common = next(n for n in razas["hijos"] if n.get("titulo") == "Common")
        self.assertEqual([h["pagina"] for h in common["hijos"]], ["lineage:dwarf", "lineage:elf"])
        fondos = next(n for n in indice["arbol"] if n["titulo"] == "Backgrounds")
        self.assertEqual(len([h for h in fondos["hijos"] if h.get("pagina") == "background:acolyte"]), 1)
        # Archivos escritos.
        guardado = leer_json(self.cfg.ruta("indice") / "indice-wikidot.json")
        self.assertEqual(guardado["resumen"]["paginas"], len(p))
        self.assertTrue((self.cfg.ruta("indice") / "indice-wikidot.md").exists())

    def test_profundidad_2_sin_conexion(self):
        lista = (DATOS / "lista-hechizos.html").read_text(encoding="utf-8")

        def falso(self_, url, cache=True):
            return lista if url.endswith("/spells") else None

        with mock.patch.object(Descargador, "obtener", falso):
            indice = indexar(self.cfg, self.log, desde_archivo=str(DATOS / "portada-wikidot.html"), profundidad=2)
        p = indice["paginas"]
        self.assertEqual(p["spell:ember-lance"]["categoria"], "conjuros")
        self.assertEqual(p["spell:ember-lance"]["subcategoria"], "1st Level")
        self.assertEqual(p["spell:frost-needle"]["subcategoria"], "Cantrip")
        self.assertEqual(p["spell:moon-echo-ua"]["origen"], "ua")
        rel = {(r["desde"], r["hacia"]) for r in indice["relaciones"]}
        self.assertIn(("spells", "spell:ember-lance"), rel)
        repetidos = {d["pagina"]: d for d in indice["duplicados"]["repetidos_en_una_pagina"]}
        self.assertEqual(repetidos["spell:ember-lance"]["en"], "spells")


if __name__ == "__main__":
    unittest.main()
