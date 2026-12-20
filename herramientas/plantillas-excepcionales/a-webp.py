#!/usr/bin/env python3
"""Pasa tablon/excepcionales/*.png (de rasterizar.js) a WebP con transparencia y borra los PNG."""
import glob, os, sys
from PIL import Image
d = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'tablon', 'excepcionales')
for png in glob.glob(os.path.join(d, '*.png')):
    im = Image.open(png).convert('RGBA')
    if os.path.basename(png).startswith('sello'):
        im = im.resize((300, 300), Image.LANCZOS)
    im.save(png[:-4] + '.webp', 'WEBP', quality=86, method=6)
    os.remove(png)
    print('ok', os.path.basename(png)[:-4] + '.webp')
