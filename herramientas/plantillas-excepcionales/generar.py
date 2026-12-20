#!/usr/bin/env python3
"""
Genera los dibujos de las seis plantillas de «Misión excepcional» del Tablón
y el sello de lacre, como SVG (fuente editable) en esta carpeta.

    python3 herramientas/plantillas-excepcionales/generar.py
    node herramientas/plantillas-excepcionales/rasterizar.js   # SVG → tablon/excepcionales/*.webp

Las plantillas NO llevan texto: el título, la categoría, la recompensa, la
ilustración y el sello los pone la web encima (zonas en includes/tablon.php,
TABLON_PLANTILLAS). Medida: 800 × 1160 px (proporción 0,69). Si prefieres un
dibujo hecho a mano, reemplaza tablon/excepcionales/plantilla-N.webp por otro
de la misma medida, con fondo transparente, respetando las zonas.
"""
import math
import os
import random

W, H = 800, 1160
DIR = os.path.dirname(os.path.abspath(__file__))


def svg(body, defs=''):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}">'
            f'<defs>{COMMON_DEFS}{defs}</defs>{body}</svg>')


# Filtros compartidos: grano de papel, manchas, borde irregular, metal.
COMMON_DEFS = '''
<filter id="ragged" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="4" seed="7" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="16" xChannelSelector="R" yChannelSelector="G"/>
</filter>
<filter id="ragged-soft" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves="3" seed="3" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="7" xChannelSelector="R" yChannelSelector="G"/>
</filter>
<filter id="burnt" x="-8%" y="-8%" width="116%" height="116%">
  <feTurbulence type="fractalNoise" baseFrequency="0.022" numOctaves="5" seed="11" result="n"/>
  <feDisplacementMap in="SourceGraphic" in2="n" scale="46" xChannelSelector="R" yChannelSelector="G"/>
</filter>
<filter id="grain" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="3" seed="2" result="g"/>
  <feColorMatrix in="g" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.4 0.95"/>
  <feComposite in2="SourceGraphic" operator="in"/>
</filter>
<filter id="stains" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves="5" seed="21" result="s"/>
  <feColorMatrix in="s" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.6 1.3"/>
  <feComposite in2="SourceGraphic" operator="in"/>
</filter>
<filter id="fibers" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="0.012 0.32" numOctaves="2" seed="5" result="f"/>
  <feColorMatrix in="f" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.1"/>
  <feComposite in2="SourceGraphic" operator="in"/>
</filter>
<filter id="brushed" x="0" y="0" width="100%" height="100%">
  <feTurbulence type="fractalNoise" baseFrequency="0.004 0.6" numOctaves="2" seed="9" result="b"/>
  <feColorMatrix in="b" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 -1.6 1.0"/>
  <feComposite in2="SourceGraphic" operator="in"/>
</filter>
<filter id="emboss" x="-10%" y="-10%" width="120%" height="120%">
  <feGaussianBlur in="SourceAlpha" stdDeviation="1.4" result="b"/>
  <feSpecularLighting in="b" surfaceScale="3" specularConstant=".9" specularExponent="18" lighting-color="#fff2c4" result="s">
    <feDistantLight azimuth="235" elevation="38"/>
  </feSpecularLighting>
  <feComposite in="s" in2="SourceAlpha" operator="in" result="s2"/>
  <feComposite in="SourceGraphic" in2="s2" operator="arithmetic" k1="0" k2="1" k3=".55" k4="0"/>
</filter>
<filter id="shadow" x="-10%" y="-10%" width="120%" height="120%">
  <feDropShadow dx="0" dy="3" stdDeviation="3" flood-color="#000" flood-opacity=".55"/>
</filter>
<filter id="glow" x="-30%" y="-30%" width="160%" height="160%">
  <feGaussianBlur stdDeviation="6"/>
</filter>
<linearGradient id="gold" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#f3d58b"/><stop offset=".35" stop-color="#c79a45"/>
  <stop offset=".55" stop-color="#8f6524"/><stop offset=".8" stop-color="#d6ae5c"/><stop offset="1" stop-color="#6e4b18"/>
</linearGradient>
<linearGradient id="gold-h" x1="0" y1="0" x2="1" y2="0">
  <stop offset="0" stop-color="#7a5320"/><stop offset=".25" stop-color="#e2bf72"/>
  <stop offset=".5" stop-color="#9c7130"/><stop offset=".75" stop-color="#e8c97f"/><stop offset="1" stop-color="#6e4b18"/>
</linearGradient>
<linearGradient id="bronze" x1="0" y1="0" x2="0" y2="1">
  <stop offset="0" stop-color="#c8925a"/><stop offset=".4" stop-color="#8a5a2e"/>
  <stop offset=".7" stop-color="#5e3a1c"/><stop offset="1" stop-color="#a6703e"/>
</linearGradient>
<linearGradient id="iron" x1="0" y1="0" x2="1" y2="1">
  <stop offset="0" stop-color="#3a3836"/><stop offset=".5" stop-color="#1f1e1d"/><stop offset="1" stop-color="#2c2a28"/>
</linearGradient>
<radialGradient id="rivet" cx=".35" cy=".3" r=".75">
  <stop offset="0" stop-color="#fbe3a6"/><stop offset=".35" stop-color="#b8863f"/><stop offset=".8" stop-color="#4a3010"/><stop offset="1" stop-color="#1b1006"/>
</radialGradient>
<radialGradient id="rivet-iron" cx=".35" cy=".3" r=".75">
  <stop offset="0" stop-color="#d0d0cc"/><stop offset=".35" stop-color="#6a6864"/><stop offset=".85" stop-color="#1c1b1a"/><stop offset="1" stop-color="#0a0a0a"/>
</radialGradient>
<radialGradient id="vignette" cx=".5" cy=".5" r=".72">
  <stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".55"/>
</radialGradient>
'''


def rivet(x, y, r=9, iron=False):
    g = 'rivet-iron' if iron else 'rivet'
    return (f'<circle cx="{x}" cy="{y+1.5}" r="{r}" fill="#000" opacity=".55"/>'
            f'<circle cx="{x}" cy="{y}" r="{r}" fill="url(#{g})"/>'
            f'<circle cx="{x-r*.3:.1f}" cy="{y-r*.35:.1f}" r="{r*.28:.1f}" fill="#fff" opacity=".35"/>')


def textured(shape, base, grain=.9, stains='#000', stain_op=.5, fibers=None, filt=None):
    """Un relleno base + grano + manchas recortado a una forma (path d)."""
    f = f' filter="url(#{filt})"' if filt else ''
    out = f'<g{f}><path d="{shape}" fill="{base}"/>'
    out += f'<path d="{shape}" fill="{stains}" filter="url(#stains)" opacity="{stain_op}"/>'
    if fibers:
        out += f'<path d="{shape}" fill="{fibers}" filter="url(#fibers)" opacity=".16"/>'
    out += f'<path d="{shape}" fill="#000" filter="url(#grain)" opacity="{grain*.35:.2f}"/>'
    out += '</g>'
    return out


def rect(x, y, w, h):
    return f'M{x} {y}H{x+w}V{y+h}H{x}Z'


def corner_flourish(cx, cy, sx, sy, color='url(#gold)', s=1.0):
    """Adorno de esquina (volutas) escalado y espejado con sx, sy = ±1."""
    t = f'translate({cx} {cy}) scale({sx*s} {sy*s})'
    return (f'<g transform="{t}" fill="none" stroke="{color}" stroke-linecap="round">'
            '<path d="M0 0 C40 0 60 10 70 34 C76 50 62 62 50 54 C40 47 48 34 58 40" stroke-width="5"/>'
            '<path d="M0 0 C0 40 10 60 34 70 C50 76 62 62 54 50 C47 40 34 48 40 58" stroke-width="5"/>'
            '<path d="M14 14 L44 44" stroke-width="4"/>'
            '<path d="M44 44 l10 -4 l-4 10 z" fill="' + color + '" stroke-width="2"/>'
            '<circle cx="0" cy="0" r="9" fill="' + color + '" stroke="none"/>'
            '</g>')


def geo_band(y, x0, x1, color='url(#gold-h)'):
    """Banda geométrica: rombos y líneas (ornamento enano)."""
    out = f'<g fill="none" stroke="{color}" stroke-width="3">'
    out += f'<path d="M{x0} {y-12}H{x1}M{x0} {y+12}H{x1}"/>'
    step = 40
    x = x0 + 20
    while x < x1 - 10:
        out += f'<path d="M{x-14} {y}L{x} {y-10}L{x+14} {y}L{x} {y+10}Z"/>'
        x += step
    return out + '</g>'


def knotwork_frame(x, y, w, h, color='url(#gold)', inset=14):
    """Marco doble con rombos en las esquinas."""
    out = f'<g fill="none" stroke="{color}">'
    out += f'<rect x="{x}" y="{y}" width="{w}" height="{h}" stroke-width="5"/>'
    out += f'<rect x="{x+inset}" y="{y+inset}" width="{w-2*inset}" height="{h-2*inset}" stroke-width="2"/>'
    for cx, cy in ((x, y), (x+w, y), (x, y+h), (x+w, y+h)):
        out += f'<path d="M{cx-18} {cy}L{cx} {cy-18}L{cx+18} {cy}L{cx} {cy+18}Z" fill="#1a1410" stroke-width="4"/>'
        out += f'<circle cx="{cx}" cy="{cy}" r="5" fill="{color}" stroke="none"/>'
    return out + '</g>'


def emblem(cx, cy, r, color='url(#gold)', back='#141010'):
    """Emblema neutro: estrella de ocho puntas dentro de un anillo con muescas."""
    out = f'<g filter="url(#shadow)"><circle cx="{cx}" cy="{cy}" r="{r}" fill="{back}" stroke="{color}" stroke-width="5"/>'
    out += f'<circle cx="{cx}" cy="{cy}" r="{r-10}" fill="none" stroke="{color}" stroke-width="1.6"/>'
    for i in range(24):
        a = i * math.pi / 12
        out += (f'<line x1="{cx + (r-10)*math.cos(a):.1f}" y1="{cy + (r-10)*math.sin(a):.1f}" '
                f'x2="{cx + (r-4)*math.cos(a):.1f}" y2="{cy + (r-4)*math.sin(a):.1f}" stroke="{color}" stroke-width="2"/>')
    pts = []
    for i in range(16):
        a = i * math.pi / 8 - math.pi / 2
        rr = (r - 16) if i % 2 == 0 else (r - 16) * .42
        pts.append(f'{cx + rr*math.cos(a):.1f},{cy + rr*math.sin(a):.1f}')
    out += f'<polygon points="{" ".join(pts)}" fill="{color}" filter="url(#emboss)"/>'
    out += f'<circle cx="{cx}" cy="{cy}" r="{r*.13:.1f}" fill="{back}" stroke="{color}" stroke-width="2"/></g>'
    return out


def ribbon_tails(cx, y, color='#6b1420', dark='#3e0a12'):
    return (f'<g filter="url(#shadow)">'
            f'<path d="M{cx-30} {y} L{cx-62} {y+120} L{cx-44} {y+108} L{cx-34} {y+132} L{cx-8} {y+10}Z" fill="{color}"/>'
            f'<path d="M{cx+30} {y} L{cx+62} {y+120} L{cx+44} {y+108} L{cx+34} {y+132} L{cx+8} {y+10}Z" fill="{dark}"/>'
            '</g>')


# ---------- Plantillas ----------

def t1_decreto():
    """01 · Decreto excepcional: pergamino negro, oro, emblema y lacre."""
    body = rect(48, 40, 704, 1080)
    out = f'<g filter="url(#shadow)">{textured(body, "#1d1915", stains="#000", stain_op=.45, fibers="#5a4a36", filt="ragged")}</g>'
    out += f'<rect x="48" y="40" width="704" height="1080" fill="url(#vignette)" filter="url(#ragged)"/>'
    out += knotwork_frame(84, 76, 632, 1008)
    out += ''.join(corner_flourish(x, y, sx, sy, s=1.1) for x, y, sx, sy in ((108, 100, 1, 1), (692, 100, -1, 1), (108, 1060, 1, -1), (692, 1060, -1, -1)))
    out += emblem(400, 118, 52)
    # Marco del grabado central
    out += '<g fill="none" stroke="url(#gold)"><path d="M150 360 Q400 300 650 360 V790 H150 Z" stroke-width="4"/><path d="M164 372 Q400 316 636 372 V776 H164 Z" stroke-width="1.6"/></g>'
    out += geo_band(838, 150, 650)
    # Lazo para el sello
    out += ribbon_tails(400, 960)
    return svg(out)


def t2_plano():
    """02 · Plano del artesano: pergamino ocre con trazos técnicos."""
    body = rect(46, 36, 708, 1088)
    out = f'<g filter="url(#shadow)">{textured(body, "#c99a58", stains="#6a3c14", stain_op=.22, fibers="#7a4a1c", filt="ragged")}</g>'
    out += f'<rect x="46" y="36" width="708" height="1088" fill="url(#vignette)" opacity=".7" filter="url(#ragged)"/>'
    ink = '#3b2210'
    g = f'<g fill="none" stroke="{ink}" stroke-linecap="round" opacity=".8">'
    # Cuadrícula tenue
    for x in range(90, 720, 38):
        g += f'<path d="M{x} 70V1090" stroke-width=".7" opacity=".35"/>'
    for y in range(80, 1090, 38):
        g += f'<path d="M70 {y}H730" stroke-width=".7" opacity=".35"/>'
    # Círculos y arcos de compás
    g += '<circle cx="400" cy="560" r="300" stroke-width="1.6" stroke-dasharray="8 6"/>'
    g += '<circle cx="400" cy="560" r="250" stroke-width="1"/>'
    g += '<circle cx="400" cy="560" r="330" stroke-width=".8"/>'
    for i in range(12):
        a = i * math.pi / 6
        g += f'<path d="M{400+250*math.cos(a):.1f} {560+250*math.sin(a):.1f} L{400+330*math.cos(a):.1f} {560+330*math.sin(a):.1f}" stroke-width="1.2"/>'
    g += '<path d="M70 560H730M400 200V920" stroke-width="1" stroke-dasharray="14 5 3 5"/>'
    # Engranaje (esquina) y escuadra
    cx, cy, r = 640, 960, 70
    pts = []
    for i in range(32):
        a = i * math.pi / 16
        rr = r if (i // 2) % 2 == 0 else r - 12
        pts.append(f'{cx+rr*math.cos(a):.1f},{cy+rr*math.sin(a):.1f}')
    g += f'<polygon points="{" ".join(pts)}" stroke-width="1.8"/><circle cx="{cx}" cy="{cy}" r="22" stroke-width="1.8"/>'
    g += '<path d="M110 900 L110 1060 L270 1060 Z M126 940 L126 1044 L230 1044 Z" stroke-width="1.8"/>'
    g += '<path d="M120 120 L260 120 M120 112 V128 M260 112 V128" stroke-width="1.5"/>'
    g += '<path d="M560 110 q40 -30 80 0 t80 0" stroke-width="1.4"/>'
    # Anotaciones (garabatos de tinta)
    rnd = random.Random(4)
    for (x, y) in ((96, 200), (600, 200), (96, 760), (590, 760), (120, 860)):
        for k in range(3):
            l = rnd.randint(50, 110)
            pts = ' '.join(f'{x + i*l/10:.0f},{y + k*13 + rnd.uniform(-2, 2):.1f}' for i in range(11))
            g += f'<polyline points="{pts}" stroke-width="1.6"/>'
    g += '</g>'
    out += g
    # Borde de tinta doble
    out += f'<g fill="none" stroke="{ink}" opacity=".8"><rect x="74" y="64" width="652" height="1032" stroke-width="3"/><rect x="84" y="74" width="632" height="1012" stroke-width="1"/></g>'
    out += f'<g fill="none" stroke="{ink}" stroke-width="2.4" opacity=".85"><path d="M150 340 H650 V800 H150 Z"/><path d="M140 330 h30 M140 330 v30 M660 330 h-30 M660 330 v30 M140 810 h30 M140 810 v-30 M660 810 h-30 M660 810 v-30"/></g>'
    # Chinchetas de bronce
    out += ''.join(rivet(x, y, 11) for x, y in ((92, 82), (708, 82), (92, 1078), (708, 1078)))
    return svg(out)


def t3_hierro():
    """03 · Contrato de hierro: placa ennegrecida, borde grueso de bronce y remaches."""
    cut = 34
    outer = f'M{30+cut} 30H{770-cut}L770 {30+cut}V{1130-cut}L{770-cut} 1130H{30+cut}L30 {1130-cut}V{30+cut}Z'
    inner_x0, inner_y0, inner_x1, inner_y1 = 74, 74, 726, 1086
    c2 = 22
    inner = f'M{inner_x0+c2} {inner_y0}H{inner_x1-c2}L{inner_x1} {inner_y0+c2}V{inner_y1-c2}L{inner_x1-c2} {inner_y1}H{inner_x0+c2}L{inner_x0} {inner_y1-c2}V{inner_y0+c2}Z'
    out = f'<g filter="url(#shadow)"><path d="{outer}" fill="url(#bronze)"/>'
    out += f'<path d="{outer}" fill="#000" filter="url(#stains)" opacity=".55"/>'
    out += f'<path d="{outer}" fill="#fff" filter="url(#brushed)" opacity=".10"/>'
    out += f'<path d="{outer}" fill="none" stroke="#2a1708" stroke-width="4"/>'
    out += f'<path d="{outer}" fill="none" stroke="#f0c58a" stroke-width="1.5" opacity=".55" transform="translate(1.5 1.5)"/></g>'
    out += f'<path d="{inner}" fill="url(#iron)"/>'
    out += f'<path d="{inner}" fill="#fff" filter="url(#brushed)" opacity=".07"/>'
    out += f'<path d="{inner}" fill="#000" filter="url(#stains)" opacity=".35"/>'
    out += f'<path d="{inner}" fill="#5a2a10" filter="url(#stains)" opacity=".18" transform="translate(40 -30)"/>'
    out += f'<path d="{inner}" fill="#000" filter="url(#grain)" opacity=".35"/>'
    out += f'<path d="{inner}" fill="none" stroke="#000" stroke-width="6" opacity=".7"/>'
    out += f'<path d="{inner}" fill="none" stroke="#8b8680" stroke-width="1.5" opacity=".35" transform="translate(1 1)"/>'
    # Remaches del borde
    rv = ''
    for x in range(90, 720, 62):
        rv += rivet(x, 52, 8) + rivet(x, 1108, 8)
    for y in range(120, 1060, 62):
        rv += rivet(52, y, 8) + rivet(748, y, 8)
    out += rv
    # Líneas grabadas
    out += '<g fill="none" stroke="#000" stroke-width="3" opacity=".75"><path d="M120 250H680M120 820H680"/></g>'
    out += '<g fill="none" stroke="#6d6a66" stroke-width="1.2" opacity=".55"><path d="M120 252H680M120 822H680"/></g>'
    out += '<g fill="none" stroke="url(#bronze)" stroke-width="5"><rect x="150" y="320" width="500" height="470"/></g>'
    out += ''.join(rivet(x, y, 10) for x, y in ((150, 320), (650, 320), (150, 790), (650, 790)))
    # Placa de bronce para la recompensa
    out += '<g filter="url(#shadow)"><path d="M196 836H604L628 880L604 924H196L172 880Z" fill="url(#bronze)"/><path d="M196 836H604L628 880L604 924H196L172 880Z" fill="none" stroke="#2a1708" stroke-width="2.5"/></g>'
    out += rivet(190, 880, 6) + rivet(610, 880, 6)
    return svg(out)


def t4_brasas():
    """04 · Pergamino de las brasas: bordes carbonizados y brasas."""
    body = rect(70, 56, 660, 1048)
    out = '<g filter="url(#shadow)">'
    # Capa carbonizada (más grande e irregular) + resplandor anaranjado del borde
    out += f'<path d="{rect(52, 40, 696, 1080)}" fill="#ff7a1a" filter="url(#burnt)" opacity=".85"/>'
    out += f'<path d="{rect(56, 44, 688, 1072)}" fill="#120a05" filter="url(#burnt)"/>'
    out += '</g>'
    out += f'<g filter="url(#burnt)"><path d="{rect(84, 72, 632, 1016)}" fill="#3a200c"/></g>'
    out += f'<g filter="url(#burnt)">{textured(rect(98, 88, 604, 984), "#d9b77c", stains="#6a3410", stain_op=.25, fibers="#6a3a12")}</g>'
    out += f'<path d="{rect(98, 88, 604, 984)}" fill="url(#vignette)" filter="url(#burnt)" opacity=".9"/>'
    # Brasas pequeñas en el borde
    rnd = random.Random(13)
    em = ''
    for _ in range(40):
        side = rnd.choice('tblr')
        if side in 'tb':
            x, y = rnd.uniform(80, 720), (rnd.uniform(60, 110) if side == 't' else rnd.uniform(1050, 1100))
        else:
            x, y = (rnd.uniform(64, 110) if side == 'l' else rnd.uniform(690, 736)), rnd.uniform(80, 1080)
        r = rnd.uniform(1.5, 4.2)
        em += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r*2.6:.1f}" fill="#ff6a00" opacity=".35" filter="url(#glow)"/>'
        em += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}" fill="#ffd27a"/>'
    out += em
    ink = '#3a1c08'
    out += f'<g fill="none" stroke="{ink}" opacity=".7"><path d="M170 335H630V800H170Z" stroke-width="2.5"/><path d="M180 345H620V790H180Z" stroke-width="1"/></g>'
    out += f'<g stroke="{ink}" opacity=".55" stroke-width="2"><path d="M200 250H600"/><path d="M260 836H540"/></g>'
    return svg(out)


def t5_ceremonial():
    """05 · Decreto ceremonial: pergamino claro, cintas de terciopelo burdeos y oro."""
    body = rect(60, 50, 680, 1060)
    out = f'<g filter="url(#shadow)">{textured(body, "#efe0bb", stains="#a07840", stain_op=.16, fibers="#a8844c", filt="ragged-soft")}</g>'
    out += f'<rect x="60" y="50" width="680" height="1060" fill="url(#vignette)" opacity=".5" filter="url(#ragged-soft)"/>'
    out += knotwork_frame(96, 86, 608, 988, inset=12)
    out += ''.join(corner_flourish(x, y, sx, sy, s=1.0) for x, y, sx, sy in ((118, 108, 1, 1), (682, 108, -1, 1), (118, 1052, 1, -1), (682, 1052, -1, -1)))
    # Cintas de terciopelo (esquinas superiores y cola inferior)
    vel = '<linearGradient id="vel" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3e0a12"/><stop offset=".45" stop-color="#7d1626"/><stop offset=".6" stop-color="#8e1f30"/><stop offset="1" stop-color="#3e0a12"/></linearGradient>'
    out += '<g filter="url(#shadow)">'
    out += '<path d="M40 210 L210 40 L262 40 L40 262 Z" fill="url(#vel)"/><path d="M760 210 L590 40 L538 40 L760 262 Z" fill="url(#vel)"/>'
    out += '<path d="M48 214 L214 48 M56 222 L222 56" stroke="#d6ae5c" stroke-width="2" opacity=".8"/>'
    out += '<path d="M752 214 L586 48 M744 222 L578 56" stroke="#d6ae5c" stroke-width="2" opacity=".8"/>'
    out += '</g>'
    out += '<path d="M40 210 L210 40 L262 40 L40 262 Z M760 210 L590 40 L538 40 L760 262 Z" fill="#000" filter="url(#grain)" opacity=".25"/>'
    out += '<g fill="none" stroke="url(#gold)"><path d="M150 360 Q400 300 650 360 V790 H150 Z" stroke-width="3.5"/></g>'
    out += geo_band(838, 160, 640)
    out += ribbon_tails(400, 950, '#7d1626', '#4e0d18')
    return svg(out, vel)


def t6_negro_oro():
    """06 · Pergamino negro y oro (predeterminada): placas metálicas arriba y abajo."""
    body = rect(70, 120, 660, 920)
    out = f'<g filter="url(#shadow)">{textured(body, "#191512", stains="#000", stain_op=.45, fibers="#4d3f2e", filt="ragged")}</g>'
    out += f'<rect x="70" y="120" width="660" height="920" fill="url(#vignette)" filter="url(#ragged)"/>'

    def plate(y, h, flip=False):
        # Placa de bronce con remate en punta y relieve
        p = f'M30 {y+12}Q30 {y} 44 {y}H756Q770 {y} 770 {y+12}V{y+h-12}Q770 {y+h} 756 {y+h}H470L400 {y+h+34}L330 {y+h}H44Q30 {y+h} 30 {y+h-12}Z'
        t = f' transform="translate(0 {2*y+h}) scale(1 -1)"' if flip else ''
        s = f'<g{t}><g filter="url(#shadow)"><path d="{p}" fill="url(#gold)"/></g>'
        s += f'<path d="{p}" fill="#3a2408" filter="url(#stains)" opacity=".22"/>'
        s += f'<path d="{p}" fill="#fff" filter="url(#brushed)" opacity=".12"/>'
        s += f'<path d="{p}" fill="none" stroke="#3a2408" stroke-width="3"/>'
        s += f'<path d="M58 {y+18}H742V{y+h-18}H58Z" fill="none" stroke="#3a2408" stroke-width="2" opacity=".7"/>'
        # Grabado: rombos enanos
        x = 90
        while x < 720:
            s += f'<path d="M{x} {y+h/2}l14 -14l14 14l-14 14z" fill="none" stroke="#3a2408" stroke-width="2" opacity=".8"/>'
            x += 44
        s += rivet(52, y + h / 2, 10) + rivet(748, y + h / 2, 10)
        s += '</g>'
        return s

    out += plate(26, 110)
    out += plate(1024, 110, flip=True)
    # Marco geométrico dorado
    g = '<g fill="none" stroke="url(#gold)">'
    g += '<path d="M108 190H692V990H108Z" stroke-width="3"/>'
    g += '<path d="M122 204H678V976H122Z" stroke-width="1.2"/>'
    for cx, cy, sx, sy in ((108, 190, 1, 1), (692, 190, -1, 1), (108, 990, 1, -1), (692, 990, -1, -1)):
        g += f'<path d="M{cx} {cy+60*sy}V{cy}H{cx+60*sx}M{cx+14*sx} {cy+40*sy}L{cx+40*sx} {cy+14*sy}" stroke-width="3"/>'
        g += f'<path d="M{cx+22*sx} {cy+22*sy}l{8*sx} {-8*sy}l{8*sx} {8*sy}l{-8*sx} {8*sy}z" fill="url(#gold)" stroke="none"/>'
    # Arco que enmarca la ilustración
    g += '<path d="M160 800V470Q160 378 400 350Q640 378 640 470V800Z" stroke-width="3.5"/>'
    g += '<path d="M174 786V476Q174 392 400 366Q626 392 626 476V786Z" stroke-width="1.2"/>'
    g += '</g>'
    out += g
    out += geo_band(846, 170, 630)
    return svg(out)


def sello():
    """Sello de lacre burdeos con estrella (sirve para cualquier misión)."""
    defs = '''<radialGradient id="wax" cx=".4" cy=".35" r=".7"><stop offset="0" stop-color="#b3283a"/><stop offset=".6" stop-color="#7a1424"/><stop offset="1" stop-color="#3e0810"/></radialGradient>'''
    rnd = random.Random(8)
    pts = []
    for i in range(60):
        a = i * 2 * math.pi / 60
        r = 180 + rnd.uniform(-10, 14)
        pts.append(f'{300 + r*math.cos(a):.1f},{300 + r*math.sin(a):.1f}')
    out = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600" width="600" height="600"><defs>{COMMON_DEFS}{defs}</defs>'
    out += f'<g filter="url(#shadow)"><polygon points="{" ".join(pts)}" fill="url(#wax)" filter="url(#ragged-soft)"/></g>'
    out += '<circle cx="300" cy="300" r="128" fill="#6e1020"/>'
    out += '<circle cx="300" cy="300" r="128" fill="none" stroke="#3e0810" stroke-width="8"/>'
    out += '<circle cx="300" cy="300" r="112" fill="none" stroke="#c24658" stroke-width="3" opacity=".6"/>'
    star = []
    for i in range(16):
        a = i * math.pi / 8 - math.pi / 2
        rr = 92 if i % 2 == 0 else 38
        star.append(f'{300 + rr*math.cos(a):.1f},{300 + rr*math.sin(a):.1f}')
    out += f'<polygon points="{" ".join(star)}" fill="#8e1a2c" filter="url(#emboss)"/>'
    out += '<circle cx="300" cy="300" r="18" fill="#5a0c18"/>'
    out += '<ellipse cx="240" cy="230" rx="60" ry="26" fill="#fff" opacity=".12" transform="rotate(-30 240 230)"/>'
    out += '</svg>'
    return out


PLANTILLAS = {1: t1_decreto, 2: t2_plano, 3: t3_hierro, 4: t4_brasas, 5: t5_ceremonial, 6: t6_negro_oro}

if __name__ == '__main__':
    for n, fn in PLANTILLAS.items():
        with open(os.path.join(DIR, f'plantilla-{n}.svg'), 'w', encoding='utf-8') as f:
            f.write(fn())
    with open(os.path.join(DIR, 'sello.svg'), 'w', encoding='utf-8') as f:
        f.write(sello())
    print('SVG listos en', DIR)
