// Convierte los SVG de esta carpeta en las imágenes que usa la web
// (tablon/excepcionales/plantilla-N.png y sello.png, con transparencia).
// Uso: node herramientas/plantillas-excepcionales/rasterizar.js
// Luego herramientas/plantillas-excepcionales/a-webp.py los pasa a WebP.
const fs = require('fs');
const path = require('path');
const {chromium} = require('playwright');

(async () => {
    const dir = __dirname;
    const out = path.join(dir, '..', '..', 'tablon', 'excepcionales');
    fs.mkdirSync(out, {recursive: true});
    const browser = await chromium.launch();
    const page = await browser.newPage({deviceScaleFactor: 1});
    for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.svg'))) {
        const svg = fs.readFileSync(path.join(dir, file), 'utf8');
        const m = svg.match(/width="(\d+)" height="(\d+)"/);
        const [w, h] = [+m[1], +m[2]];
        await page.setViewportSize({width: w, height: h});
        await page.setContent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`);
        await page.screenshot({path: path.join(out, file.replace('.svg', '.png')), omitBackground: true, clip: {x: 0, y: 0, width: w, height: h}});
        console.log('ok', file);
    }
    await browser.close();
})();
