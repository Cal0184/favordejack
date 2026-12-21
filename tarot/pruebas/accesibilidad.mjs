// Tarot de Per-Favore · auditoría automática de accesibilidad con axe-core (WCAG 2.1 A y AA).
//
// Uso, con Bonfyr local en marcha (como e2e.mjs):
//   node tarot/pruebas/accesibilidad.mjs [http://127.0.0.1:8080/]
//
// - Necesita Playwright con Chromium y axe-core. axe-core no está en el repositorio:
//     npm i --prefix /tmp/axe axe-core   y luego   AXE_CORE=/tmp/axe/node_modules/axe-core/axe.min.js
//   (o que «axe-core» se pueda resolver desde NODE_PATH).
// - Recorre 12 estados en escritorio (1440 px) y en un iPhone 13 EMULADO: mesa, corte, abanico,
//   lectura, lectura ampliada con oráculo, diálogos de exportar y ajustes, carta ampliada,
//   tiradas, biblioteca, diario con una lectura y ficha de carta.
// - Solo revisa el Tarot (#tarot y sus diálogos), no la barra común de Bonfyr.
// - Guarda una lectura en el diario del navegador de prueba (no toca el servidor).
// - Una auditoría automática no sustituye a probar con VoiceOver o TalkBack.

import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
let chromium; let devices;
try { ({ chromium, devices } = require('playwright')); } catch {
  console.error('Falta Playwright. Instálalo con: npm i playwright && npx playwright install chromium');
  process.exit(2);
}
let rutaAxe = process.env.AXE_CORE || '';
if (!rutaAxe) { try { rutaAxe = require.resolve('axe-core/axe.min.js'); } catch { /* se avisa abajo */ } }
if (!rutaAxe) {
  console.error('Falta axe-core. Instálalo con: npm i --prefix /tmp/axe axe-core\ny ejecuta con AXE_CORE=/tmp/axe/node_modules/axe-core/axe.min.js');
  process.exit(2);
}
const AXE = readFileSync(rutaAxe, 'utf8');
const BASE = (process.argv.slice(2).find((a) => /^https?:\/\//.test(a)) || 'http://127.0.0.1:8080/').replace(/\/?$/, '/');

const navegador = await chromium.launch();
let estados = 0; let conFallos = 0;

async function auditar(p, nombre, alcance = '#tarot') {
  await p.addScriptTag({ content: AXE }).catch(() => {});
  const v = await p.evaluate(async (alc) => {
    const r = await window.axe.run(alc, { resultTypes: ['violations'], runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] } });
    return r.violations.map((x) => ({ id: x.id, impacto: x.impact, ayuda: x.help, n: x.nodes.length, donde: x.nodes.slice(0, 3).map((n) => n.target.join(' ')) }));
  }, alcance);
  estados++;
  if (!v.length) { console.log(`  ✓ ${nombre}`); return; }
  conFallos++;
  console.log(`  ✗ ${nombre}`);
  for (const x of v) console.log(`      [${x.impacto}] ${x.id} (${x.n}): ${x.ayuda}\n        ${x.donde.join(' · ')}`);
}

const listo = (p) => p.waitForFunction(() => window.__tarot?.cat && window.__tarot.tirada && !document.querySelector('#carga-mesa'), null, { timeout: 20000 });
const fase = (p, f) => p.waitForFunction((f) => [].concat(f).includes(window.__tarot.fase), f, { timeout: 30000 });

for (const disp of ['', 'iPhone 13']) {
  const etiqueta = disp ? 'iPhone 13 (emulado)' : 'Escritorio 1440 px';
  console.log(`\n${etiqueta}`);
  const ctx = await navegador.newContext(disp ? { ...devices[disp] } : { viewport: { width: 1440, height: 900 } });
  await ctx.addInitScript(() => { if (!localStorage.getItem('bonfyr-tarot:prefs')) localStorage.setItem('bonfyr-tarot:prefs', JSON.stringify({ velocidad: 'rapida' })); });
  const p = await ctx.newPage();
  await p.goto(`${BASE}tarot/?p=${Date.now()}#tres-tiempo`); await listo(p);
  await auditar(p, 'mesa en reposo');

  await p.click('[data-mesa="barajar"]');
  await fase(p, ['corte', 'eligiendo']);
  if (await p.evaluate(() => window.__tarot.fase === 'corte')) { await auditar(p, 'corte del mazo'); await p.click('#btn-sin-cortar'); }
  await fase(p, 'eligiendo'); await p.waitForTimeout(600);
  await auditar(p, 'abanico para elegir');

  for (let k = 0; k < 3; k++) {
    const a = await p.evaluate(() => window.__tarot.lectura.elegidas.length);
    await p.focus('#abanico'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter');
    await p.waitForFunction((a) => window.__tarot.lectura.elegidas.length > a, a);
    await p.waitForTimeout(300);
  }
  await fase(p, ['revelando', 'lectura']);
  if (await p.evaluate(() => window.__tarot.fase === 'revelando')) await p.click('[data-mesa="revelar-todas"]');
  await fase(p, 'lectura');
  await p.waitForSelector('#lectura:not([hidden]) .lectura-cab'); await p.waitForTimeout(800);
  await auditar(p, 'lectura breve');

  await p.click('[data-ampliada="1"]'); await p.waitForTimeout(300);
  await p.locator('[data-oraculo="peso"]').click(); await p.waitForSelector('#oraculo-chat .oraculo-r');
  await auditar(p, 'lectura ampliada con respuesta del oráculo');

  await p.click('[data-accion="exportar"]'); await p.waitForSelector('#dlg-general[open]'); await p.waitForTimeout(300);
  await auditar(p, 'diálogo «Exportar imagen»', '#dlg-general');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  await p.click('[data-accion="guardar"]');
  await p.waitForFunction(() => /Guardada/.test(document.querySelector('#estado-guardado')?.textContent || ''));
  await p.click('#btn-ajustes'); await p.waitForSelector('#dlg-general[open]'); await p.waitForTimeout(300);
  await auditar(p, 'diálogo «Ajustes del Tarot»', '#dlg-general');
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);

  await p.locator('#tablero .carta').first().click(); await p.waitForTimeout(900);
  await auditar(p, 'carta ampliada desde la mesa', 'body');
  await p.keyboard.press('Escape'); await p.waitForTimeout(500);

  for (const [vista, nombre] of [['tiradas', 'guía de tiradas'], ['biblioteca', 'biblioteca'], ['diario', 'diario con una lectura']]) {
    await p.click(`[data-vista="${vista}"]`); await p.waitForTimeout(800);
    await auditar(p, nombre);
  }
  await p.click('[data-vista="biblioteca"]'); await p.waitForTimeout(300);
  await p.locator('#biblioteca .miniatura').first().click();
  await p.waitForSelector('#dlg-carta[open]'); await p.waitForTimeout(500);
  await auditar(p, 'ficha de carta', '#dlg-carta');
  await ctx.close();
}
await navegador.close();
console.log(`\nResultado: ${estados - conFallos} de ${estados} estados sin fallos de axe-core.`);
process.exit(conFallos ? 1 : 0);
