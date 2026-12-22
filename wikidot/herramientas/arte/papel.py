"""Teselado de papel muy tenue (sin costuras): ruido filtrado por FFT + fibras cortas.
Sale en RGBA con color de tinta sepia y alfa bajo; se pinta sobre el color de papel."""
import os
import numpy as np
from PIL import Image
AQUI = os.path.dirname(os.path.abspath(__file__))
DESTINO = os.path.normpath(os.path.join(AQUI, '..', '..', 'assets', 'arte', 'papel.webp'))
PRUEBAS = os.path.join(AQUI, 'pruebas')  # vista previa (no se sube)
N = 320
rng = np.random.default_rng(7)

def banda(lo, hi):
    f = np.fft.fftfreq(N)
    fx, fy = np.meshgrid(f, f)
    r = np.hypot(fx, fy)
    filtro = np.exp(-((r - (lo + hi) / 2) / ((hi - lo) / 2)) ** 2)
    ruido = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * filtro).real
    ruido -= ruido.mean(); ruido /= np.abs(ruido).max()
    return ruido

grano = banda(0.18, 0.45) * 0.55 + banda(0.03, 0.09) * 0.45  # grano fino + nubes suaves
alfa = np.clip(grano, 0, None) * 13.0  # solo oscurece, como pigmento
# Fibras: trazos cortos y finos, con vuelta en los bordes (sin costuras).
fib = np.zeros((N, N))
for _ in range(110):
    x, y = rng.uniform(0, N, 2); a = rng.uniform(0, np.pi); L = rng.uniform(6, 22)
    for t in np.linspace(0, 1, int(L * 2)):
        xx = int(x + np.cos(a) * L * t + np.sin(t * 3) * 1.2) % N
        yy = int(y + np.sin(a) * L * t) % N
        fib[yy, xx] += 1
alfa += np.clip(fib, 0, 1) * rng.uniform(4, 7)
alfa = np.clip(alfa, 0, 16).astype(np.uint8)  # máximo ~6 % de opacidad
img = np.zeros((N, N, 4), np.uint8)
img[..., 0], img[..., 1], img[..., 2], img[..., 3] = 92, 62, 40, alfa
Image.fromarray(img, 'RGBA').save(DESTINO, quality=55, method=6)
# vista previa sobre el color de papel, en mosaico 2x2
bg = Image.new('RGBA', (N * 2, N * 2), (246, 235, 216, 255))
t = Image.open(DESTINO)
for i in range(2):
    for j in range(2):
        bg.alpha_composite(t, (i * N, j * N))
os.makedirs(PRUEBAS, exist_ok=True)
bg.convert('RGB').save(os.path.join(PRUEBAS, 'papel-prueba.png'))
