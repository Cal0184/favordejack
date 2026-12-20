"""Motor «ollama»: un modelo de lenguaje local con Ollama (https://ollama.com, gratis).

Es el motor predeterminado: TranslateGemma 12B (modelo de Google para traducir, con su plantilla
oficial), que cabe en una tarjeta gráfica de 12 GB. Instala Ollama y descarga el modelo una vez:
    ollama pull translategemma:12b
(«translategemma:4b» ocupa unos 3 GB y sirve en PC más modestos, con algo menos de calidad).
Con estilo = "general" sirve cualquier otro modelo (qwen, gemma, llama…): recibe instrucciones
en español y la lista de términos del diccionario que aparecen en cada frase.
"""
from __future__ import annotations

import re

from .base import Motor, MotorNoDisponible

PLANTILLA_TRANSLATEGEMMA = (
    "You are a professional {SOURCE_LANG} ({SOURCE_CODE}) to {TARGET_LANG} ({TARGET_CODE}) translator. "
    "Your goal is to accurately convey the meaning and nuances of the original {SOURCE_LANG} text while "
    "adhering to {TARGET_LANG} grammar, vocabulary, and cultural sensitivities.\n"
    "Produce only the {TARGET_LANG} translation, without any additional explanations or commentary. "
    "Please translate the following {SOURCE_LANG} text into {TARGET_LANG}:\n\n\n{TEXT}"
)

INSTRUCCIONES_GENERAL = (
    "Eres un traductor profesional de Dungeons & Dragons 5.ª edición (reglas de 2014) del inglés al español. "
    "Traduce el texto del usuario al español con la terminología oficial de D&D en español.\n"
    "Reglas obligatorias:\n"
    "- Devuelve solo la traducción, sin comentarios, comillas ni explicaciones.\n"
    "- Copia exactamente los marcadores como {EJEMPLO} y no los traduzcas, muevas de frase ni borres.\n"
    "- Conserva todas las cifras, dados (1d8 + 2) y mecánicas. Las distancias siguen en pies (feet → pies); "
    "no conviertas a metros.\n"
    "- Conserva el formato Markdown (**, *, |, #).\n"
    "{GLOSARIO}"
)

IDIOMAS = {"en": "English", "es": "Spanish"}


class MotorOllama(Motor):
    nombre = "ollama"
    es_llm = True

    def __init__(self, cfg_motor, general, log):
        super().__init__(cfg_motor, general, log)
        self.url = str(cfg_motor.get("url", "http://localhost:11434")).rstrip("/")
        self.modelo = cfg_motor.get("modelo", "translategemma:12b")
        self.estilo = cfg_motor.get("estilo", "translategemma")
        self.sesion = None

    def preparar(self):
        import requests

        self.sesion = requests.Session()
        try:
            r = self.sesion.get(self.url + "/api/tags", timeout=10)
            r.raise_for_status()
        except requests.RequestException:
            raise MotorNoDisponible(
                f"Ollama no responde en {self.url}. Instálalo desde https://ollama.com y ábrelo "
                "(queda junto al reloj de Windows).") from None
        modelos = [m.get("name", "") for m in r.json().get("models", [])]
        base = self.modelo if ":" in self.modelo else self.modelo + ":latest"
        if self.modelo not in modelos and base not in modelos:
            raise MotorNoDisponible(
                f"Ollama no tiene el modelo «{self.modelo}». Descárgalo una vez con:  ollama pull {self.modelo}")

    def firma(self):
        return f"ollama:{self.modelo}:{self.estilo}"

    def _mensajes(self, texto: str, pares: list[tuple[str, str]]) -> list[dict]:
        if self.estilo == "translategemma":
            contenido = PLANTILLA_TRANSLATEGEMMA.format(
                SOURCE_LANG=IDIOMAS.get(self.origen, self.origen), SOURCE_CODE=self.origen,
                TARGET_LANG=IDIOMAS.get(self.destino, self.destino), TARGET_CODE=self.destino, TEXT=texto)
            return [{"role": "user", "content": contenido}]
        glosario = ""
        if pares:
            glosario = "Usa estas traducciones del glosario:\n" + "\n".join(f"- {en} → {es}" for en, es in pares)
        sistema = INSTRUCCIONES_GENERAL.format(EJEMPLO=self.cfg.get("marcador", "[{n}]").format(n=0), GLOSARIO=glosario)
        return [{"role": "system", "content": sistema}, {"role": "user", "content": texto}]

    def _limpiar(self, salida: str, original: str) -> str:
        t = salida.strip()
        t = re.sub(r"^```\w*\n|\n```$", "", t).strip()
        t = re.sub(r"^(Traducción|Translation|Spanish|Español)\s*:\s*", "", t, flags=re.I)
        if len(t) > 1 and t[0] in "\"“«" and t[-1] in "\"”»" and original[:1] not in "\"“«":
            t = t[1:-1].strip()
        return t

    def traducir(self, textos, glosario=None):
        import requests

        salida = []
        for i, texto in enumerate(textos):
            pares = (glosario[i] if glosario else []) or []
            # Segunda oportunidad: algo de variación para que no repita la misma salida defectuosa.
            temperatura = float(self.cfg.get("temperatura_reintento", 0.3) if self.variar
                                else self.cfg.get("temperatura", 0.0))
            cuerpo = {
                "model": self.modelo, "messages": self._mensajes(texto, pares), "stream": False,
                "options": {"temperature": temperatura, "num_ctx": int(self.cfg.get("contexto", 8192))},
                "keep_alive": str(self.cfg.get("mantener_cargado", "15m")),
            }
            try:
                r = self.sesion.post(self.url + "/api/chat", json=cuerpo, timeout=float(self.cfg.get("tiempo_espera", 600)))
                r.raise_for_status()
            except requests.RequestException as e:
                raise RuntimeError(f"Ollama falló: {e}") from e
            salida.append(self._limpiar(r.json().get("message", {}).get("content", ""), texto))
        return salida

    def cerrar(self):
        if self.sesion:
            self.sesion.close()
