"""Biblioteca D&D 5e · herramienta local (Windows 11, Python 3.11+).

Fases:
  1. indexar   → índice de la navegación pública de dnd5e.wikidot.com (solo nombres y enlaces).
  2. procesar  → convierte tus archivos HTML, Markdown, TXT y PDF en una entrada Markdown por tema.
  3. traducir  → traducción local (Argos, Ollama o LibreTranslate) con diccionario de D&D 5e.
  4. exportar  → JSON, Markdown, índice maestro, SQLite, SQL para MariaDB, «Mi biblioteca» y ZIP.

Todo funciona en tu PC, sin servicios de pago. Ver README.md.
"""

__version__ = "1.0.0"
