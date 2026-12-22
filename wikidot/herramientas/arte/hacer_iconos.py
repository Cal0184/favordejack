"""Genera wikidot/assets/iconos.svg (sprite de <symbol>) y una hoja de prueba en pruebas/iconos.html."""
import os, sys
AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from iconos_cat import ICONOS

DESTINO = os.path.normpath(os.path.join(AQUI, '..', '..', 'assets', 'iconos.svg'))
out = '<svg xmlns="http://www.w3.org/2000/svg">' + ''.join(i.svg() for i in ICONOS) + '</svg>'
with open(DESTINO, 'w') as f:
    f.write(out)
print(DESTINO, len(out), 'bytes')

ids = [i.id for i in ICONOS]
html = '''<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#F6EBD8;color:#751D19;font:14px Georgia}
.f{display:flex;flex-wrap:wrap;gap:14px}.c{display:flex;flex-direction:column;align-items:center;gap:4px;width:104px}
svg.g{width:84px;height:84px}svg.p{width:28px;height:28px}</style><div class="f">''' + ''.join(
    f'<div class="c"><svg class="g"><use href="../../../assets/iconos.svg#{i}"/></svg><svg class="p"><use href="../../../assets/iconos.svg#{i}"/></svg><small>{i[4:]}</small></div>' for i in ids) + '</div>'
os.makedirs(os.path.join(AQUI, 'pruebas'), exist_ok=True)
with open(os.path.join(AQUI, 'pruebas', 'iconos.html'), 'w') as f:
    f.write(html)
