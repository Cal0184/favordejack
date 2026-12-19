"""Motor «libretranslate»: un servidor LibreTranslate en tu PC (gratis, usa los modelos de Argos).

Para quien ya lo tenga funcionando (por ejemplo con Docker): http://localhost:5000
"""
from __future__ import annotations

from .base import Motor, MotorNoDisponible


class MotorLibreTranslate(Motor):
    nombre = "libretranslate"

    def __init__(self, cfg_motor, general, log):
        super().__init__(cfg_motor, general, log)
        self.url = str(cfg_motor.get("url", "http://localhost:5000")).rstrip("/")
        self.sesion = None

    def preparar(self):
        import requests

        self.sesion = requests.Session()
        try:
            r = self.sesion.get(self.url + "/languages", timeout=10)
            r.raise_for_status()
        except requests.RequestException:
            raise MotorNoDisponible(f"LibreTranslate no responde en {self.url}. ¿Está abierto?") from None
        codigos = {l.get("code") for l in r.json()}
        if self.origen not in codigos or self.destino not in codigos:
            raise MotorNoDisponible(f"Tu LibreTranslate no tiene los idiomas {self.origen} y {self.destino}.")

    def firma(self):
        return f"libretranslate:{self.url}"

    def traducir(self, textos, glosario=None):
        import requests

        cuerpo = {"q": list(textos), "source": self.origen, "target": self.destino, "format": "text"}
        if self.cfg.get("clave"):
            cuerpo["api_key"] = self.cfg["clave"]
        try:
            r = self.sesion.post(self.url + "/translate", json=cuerpo, timeout=float(self.cfg.get("tiempo_espera", 120)))
            r.raise_for_status()
        except requests.RequestException as e:
            raise RuntimeError(f"LibreTranslate falló: {e}") from e
        datos = r.json().get("translatedText")
        if isinstance(datos, str):
            datos = [datos]
        if not isinstance(datos, list) or len(datos) != len(textos):
            raise RuntimeError("LibreTranslate devolvió una respuesta inesperada.")
        return datos

    def cerrar(self):
        if self.sesion:
            self.sesion.close()
