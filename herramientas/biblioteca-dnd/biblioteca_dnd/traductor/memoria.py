"""Memoria de traducción (SQLite): cada frase traducida se guarda al momento.

Si la traducción se corta (cierre de la ventana, Ctrl+C, apagón), al volver a empezar todo lo ya
traducido sale de aquí en un instante. También evita traducir dos veces la misma frase
(«Source: Player's Handbook» aparece en cientos de páginas).
"""
from __future__ import annotations

import hashlib
import sqlite3
from pathlib import Path

from ..util import ahora_iso


class Memoria:
    def __init__(self, ruta: Path, guardar_cada: int = 20):
        ruta.parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(ruta))
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.execute("PRAGMA synchronous=NORMAL")
        self.db.execute(
            "CREATE TABLE IF NOT EXISTS memoria (clave TEXT PRIMARY KEY, motor TEXT NOT NULL, "
            "origen TEXT NOT NULL, destino TEXT NOT NULL, fecha TEXT NOT NULL)"
        )
        self.pendientes = 0
        self.guardar_cada = max(1, guardar_cada)
        self.aciertos = 0

    @staticmethod
    def clave(motor: str, texto: str) -> str:
        return hashlib.sha1(f"{motor}\x00{texto}".encode("utf-8")).hexdigest()

    def obtener(self, motor: str, texto: str) -> str | None:
        fila = self.db.execute("SELECT destino FROM memoria WHERE clave = ?", (self.clave(motor, texto),)).fetchone()
        if fila:
            self.aciertos += 1
            return fila[0]
        return None

    def guardar(self, motor: str, texto: str, traduccion: str) -> None:
        self.db.execute(
            "INSERT OR REPLACE INTO memoria (clave, motor, origen, destino, fecha) VALUES (?, ?, ?, ?, ?)",
            (self.clave(motor, texto), motor, texto, traduccion, ahora_iso()),
        )
        self.pendientes += 1
        if self.pendientes >= self.guardar_cada:
            self.confirmar()

    def confirmar(self) -> None:
        self.db.commit()
        self.pendientes = 0

    def total(self) -> int:
        return self.db.execute("SELECT COUNT(*) FROM memoria").fetchone()[0]

    def cerrar(self) -> None:
        try:
            self.db.commit()
        finally:
            self.db.close()
