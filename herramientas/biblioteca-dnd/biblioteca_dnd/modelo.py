"""Modelo de una entrada de la biblioteca (un archivo Markdown con cabecera de metadatos)."""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

from .util import front_matter, leer_texto, separar_front_matter

# Mismas categorías que «Mi biblioteca» del Wikidot de Bonfyr (wikidot/lib.php).
CATEGORIAS = ["conjuros", "clases", "razas", "trasfondos", "dotes", "objetos", "reglas", "varios"]
NOMBRE_CATEGORIA = {
    "conjuros": "Conjuros", "clases": "Clases", "razas": "Razas y linajes", "trasfondos": "Trasfondos",
    "dotes": "Dotes", "objetos": "Objetos y equipo", "reglas": "Reglas", "varios": "Varios",
}
ORIGENES = ("oficial", "homebrew", "ua")
NOMBRE_ORIGEN = {"oficial": "Oficial", "homebrew": "Homebrew", "ua": "Unearthed Arcana"}

# Orden de las claves en la cabecera (las desconocidas van al final).
ORDEN_META = [
    "id", "titulo", "titulo_original", "categoria", "subcategoria", "subcategoria_original", "origen",
    "fuente", "pagina", "url", "archivo", "idioma", "etiquetas", "enlaces", "hash", "procesado",
    "traducido", "motor", "revisar", "avisos",
]


@dataclass
class Entrada:
    id: str
    titulo: str
    categoria: str
    contenido: str
    titulo_original: str = ""
    subcategoria: str = ""
    origen: str = "oficial"
    fuente: str = ""
    pagina: str = ""
    url: str = ""
    archivo: str = ""
    idioma: str = "en"
    etiquetas: list = field(default_factory=list)
    enlaces: list = field(default_factory=list)
    hash: str = ""
    extra: dict = field(default_factory=dict)

    @property
    def clave(self) -> str:
        return f"{self.categoria}/{self.id}"

    def meta(self) -> dict:
        base = {
            "id": self.id, "titulo": self.titulo, "titulo_original": self.titulo_original,
            "categoria": self.categoria, "subcategoria": self.subcategoria, "origen": self.origen,
            "fuente": self.fuente, "pagina": self.pagina, "url": self.url, "archivo": self.archivo,
            "idioma": self.idioma, "etiquetas": self.etiquetas, "enlaces": self.enlaces, "hash": self.hash,
        }
        base.update(self.extra)
        orden = {k: i for i, k in enumerate(ORDEN_META)}
        return dict(sorted(base.items(), key=lambda kv: orden.get(kv[0], 999)))

    def a_texto(self) -> str:
        return front_matter(self.meta()) + "\n" + self.contenido.strip() + "\n"

    @classmethod
    def desde_texto(cls, texto: str) -> "Entrada":
        meta, cuerpo = separar_front_matter(texto)
        conocidos = {
            "id", "titulo", "categoria", "titulo_original", "subcategoria", "origen", "fuente", "pagina",
            "url", "archivo", "idioma", "etiquetas", "enlaces", "hash",
        }
        extra = {k: v for k, v in meta.items() if k not in conocidos}
        return cls(
            id=str(meta.get("id", "")), titulo=str(meta.get("titulo", "")),
            categoria=str(meta.get("categoria", "varios")), contenido=cuerpo.strip() + "\n",
            titulo_original=str(meta.get("titulo_original", "")), subcategoria=str(meta.get("subcategoria", "")),
            origen=str(meta.get("origen", "oficial")), fuente=str(meta.get("fuente", "")),
            pagina=str(meta.get("pagina", "")), url=str(meta.get("url", "")), archivo=str(meta.get("archivo", "")),
            idioma=str(meta.get("idioma", "en")), etiquetas=list(meta.get("etiquetas") or []),
            enlaces=list(meta.get("enlaces") or []), hash=str(meta.get("hash", "")), extra=extra,
        )

    @classmethod
    def desde_archivo(cls, ruta: Path) -> "Entrada":
        return cls.desde_texto(leer_texto(ruta))


def listar_entradas(carpeta: Path) -> list[Path]:
    """Archivos .md de una carpeta de entradas (trabajo/entradas o trabajo/traducidas), ordenados."""
    if not carpeta.exists():
        return []
    return sorted(p for p in carpeta.rglob("*.md") if not p.name.startswith("."))
