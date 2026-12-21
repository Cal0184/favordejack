// Tarot de Per-Favore · pruebas de punta a punta en Chromium (Playwright).
//
// Uso, con Bonfyr local en marcha (herramientas/entorno-local.sh y `php -S 127.0.0.1:8080`):
//   node tarot/pruebas/e2e.mjs [http://127.0.0.1:8080/] [--fotos carpeta]
//
// - Necesita Playwright con Chromium (npm i playwright && npx playwright install chromium).
// - Las pruebas con cuenta usan «jugadora» y «dm» de herramientas/pruebas (clave en
//   BONFYR_CLAVE_PRUEBA, por defecto prueba-local-123). Sin base de pruebas se saltan.
// - Escribe lecturas y cartas del día de prueba: NUNCA contra producción.
// - Con --fotos guarda capturas de la mesa en 360, 390, 430, 768 y 1440 px.
// - Los móviles se EMULAN en Chromium: no sustituye a probar en un iPhone real con Safari.

import { createRequire } from 'node:module';
import { readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
let chromium; let devices;
try { ({ chromium, devices } = require('playwright')); } catch {
  console.error('Falta Playwright. Instálalo con: npm i playwright && npx playwright install chromium');
  process.exit(2);
}

const args = process.argv.slice(2);
const BASE = (args.find((a) => /^https?:\/\//.test(a)) || 'http://127.0.0.1:8080/').replace(/\/?$/, '/');
const iFotos = args.indexOf('--fotos');
const FOTOS = iFotos >= 0 ? (args[iFotos + 1] || 'capturas-tarot') : '';
const CLAVE = process.env.BONFYR_CLAVE_PRUEBA || 'prueba-local-123';
if (/bonfyr\.cl/i.test(BASE)) { console.error('Estas pruebas escriben datos: no se ejecutan contra producción.'); process.exit(2); }
if (FOTOS) mkdirSync(FOTOS, { recursive: true });

// ---------- Mini arnés ----------
let pasadas = 0; let fallos = 0; let saltadas = 0;
async function prueba(nombre, fn) {
  try { await fn(); pasadas++; console.log(`  ✓ ${nombre}`); } catch (e) {
    if (e.saltar) { saltadas++; console.log(`  · ${nombre} (se salta: ${e.message})`); return; }
    fallos++; console.log(`  ✗ ${nombre}\n      ${String(e.message).split('\n')[0]}`);
  }
}
function ok(c, msg = 'falló la comprobación') { if (!c) throw new Error(msg); }
function igual(a, b, msg = 'distintos') {
  const A = JSON.stringify(a); const B = JSON.stringify(b);
  if (A !== B) throw new Error(`${msg}: ${String(A).slice(0, 140)} ≠ ${String(B).slice(0, 140)}`);
}
const saltar = (m) => Object.assign(new Error(m), { saltar: true });

const navegador = await chromium.launch();
async function nuevaPagina({ ancho = 1440, alto = 900, dispositivo = '', reducido = false, rapida = true, escala } = {}) {
  const base = dispositivo ? { ...devices[dispositivo], viewport: { width: ancho, height: alto } } : { viewport: { width: ancho, height: alto } };
  const ctx = await navegador.newContext({ ...base, ...(escala && !dispositivo ? { deviceScaleFactor: escala } : {}), reducedMotion: reducido ? 'reduce' : 'no-preference', acceptDownloads: true });
  if (rapida) await ctx.addInitScript(() => { if (!localStorage.getItem('bonfyr-tarot:prefs')) localStorage.setItem('bonfyr-tarot:prefs', JSON.stringify({ velocidad: 'rapida' })); });
  const p = await ctx.newPage();
  p.errores = [];
  p.on('pageerror', (e) => p.errores.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) p.errores.push(m.text()); });
  return { ctx, p };
}

// ---------- Ayudas de la mesa ----------
async function abrir(p, hash = 'tres-tiempo') {
  // Sin lectura en curso, para que mande la tirada del enlace.
  await p.evaluate(() => { try { sessionStorage.clear(); } catch { /* página en blanco */ } }).catch(() => {});
  await p.goto(`${BASE}tarot/?p=${Date.now()}#${hash}`);
  await listo(p);
}
const listo = (p) => p.waitForFunction(() => window.__tarot?.cat && window.__tarot.tirada && !document.querySelector('#carga-mesa'), null, { timeout: 20000 });
const estado = (p) => p.evaluate(() => {
  const a = window.__tarot; const l = a.lectura;
  return { fase: a.fase, tirada: a.tirada?.id, elegidas: l?.elegidas.map((c) => ({ id: c.id, inv: c.invertida, rev: c.revelada })) || [], restante: l?.restante.slice() || [], aclaratorias: l?.aclaratorias.map((x) => x.id) || [] };
});
const fase = (p, f, ms = 20000) => p.waitForFunction((f) => [].concat(f).includes(window.__tarot.fase), f, { timeout: ms });

async function barajar(p, corte = 0) {
  await p.click('[data-mesa="barajar"]');
  await fase(p, ['corte', 'eligiendo']);
  if (await p.evaluate(() => window.__tarot.fase === 'corte')) {
    if (corte) { await p.$eval('#canto', (e, v) => { e.value = v; e.dispatchEvent(new Event('input', { bubbles: true })); }, String(corte)); await p.click('#btn-cortar'); } else await p.click('#btn-sin-cortar');
  }
  await fase(p, 'eligiendo');
  await p.waitForFunction(() => document.querySelectorAll('#abanico .naipe-fan').length > 0 && !document.querySelector('#abanico-ayuda').hidden, null, { timeout: 15000 });
}
async function elegirTeclado(p, n) {
  for (let k = 0; k < n; k++) {
    const antes = (await estado(p)).elegidas.length;
    await p.focus('#abanico');
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter');
    await p.waitForFunction((a) => window.__tarot.lectura.elegidas.length > a, antes, { timeout: 5000 });
    await p.waitForTimeout(290); // pasa el bloqueo contra el doble toque (260 ms)
  }
}
async function revelarTodo(p) {
  await fase(p, ['revelando', 'lectura'], 20000);
  if (await p.evaluate(() => window.__tarot.fase === 'revelando')) {
    await p.waitForSelector('[data-mesa="revelar-todas"]');
    await p.click('[data-mesa="revelar-todas"]');
  }
  await fase(p, 'lectura', 30000);
  await p.waitForSelector('#lectura:not([hidden]) .lectura-cab');
}
async function lecturaCompleta(p, hash) {
  await abrir(p, hash); await barajar(p);
  const n = await p.evaluate(() => window.__tarot.lectura.posiciones.length);
  await elegirTeclado(p, n); await revelarTodo(p);
}
/** Punto sobre el abanico y la carta que hay debajo tras pasar el puntero (se eleva al enfocarla). */
async function puntoAbanico(p, fraccion, raton = true) {
  const caja = await p.$eval('#abanico', (e) => { const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width }; });
  const fw = await p.evaluate(() => window.__tarot.mesa.fw);
  const x = caja.x + caja.w * fraccion; const y = caja.y + 36 + fw * 0.95;
  if (raton) { await p.mouse.move(x, y); await p.waitForTimeout(350); }
  const i = await p.evaluate(([x, y]) => window.__tarot.mesa.fan.indexOf(document.elementFromPoint(x, y)?.closest('.naipe-fan')), [x, y]);
  return { x, y, i };
}
const diarioLocal = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('bonfyr-tarot:diario') || '{"lecturas":[],"dias":{}}'));
const nombres = (p) => p.evaluate(() => window.__tarot.cat.mazo.cartas.map((c) => c.nombre));
const foto = async (p, nombre) => { if (FOTOS) await p.screenshot({ path: join(FOTOS, nombre + '.jpg'), type: 'jpeg', quality: 80 }); };

console.log(`Tarot · pruebas de punta a punta contra ${BASE}\n`);

// =====================================================================
console.log('1. Mesa sin sesión (1440 px)');
{
  const { ctx, p } = await nuevaPagina();
  const pedidas = []; const pesos = new Map(); const red = new Map();
  p.on('response', async (r) => {
    pedidas.push(r.url());
    try { pesos.set(r.url(), (await r.body()).length); red.set(r.url(), (await r.request().sizes()).responseBodySize); } catch { /* redirecciones */ }
  });
  const esCara = (u) => /\/mazo\/(mayores|copas|oros|espadas|bastos|alternativas)\//.test(u);

  await prueba('la carga inicial no pide ninguna cara ni miniatura, y el reverso una sola vez', async () => {
    await abrir(p);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(500);
    ok(pedidas.filter(esCara).length === 0, `se pidieron caras: ${pedidas.filter(esCara).slice(0, 3)}`);
    ok(pedidas.filter((u) => /\/mazo\/mini\//.test(u)).length === 0, 'se pidieron miniaturas');
    ok(pedidas.filter((u) => /reverso\.webp/.test(u)).length <= 1, 'el reverso se pidió más de una vez');
    const suma = (m) => [...m.values()].reduce((a, b) => a + b, 0);
    const grandes = [...red.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([u, b]) => `${u.replace(BASE, '/').replace(/\?v=.*$/, '')} ${(b / 1024).toFixed(0)} KB`);
    console.log(`      carga inicial: ${(suma(red) / 1024).toFixed(0)} KB por la red (${(suma(pesos) / 1024).toFixed(0)} KB descomprimido) en ${pesos.size} archivos; los mayores: ${grandes.join(', ')}`);
  });

  await prueba('el abanico tiene 78 cartas boca abajo y nada en la mesa revela su identidad', async () => {
    await barajar(p);
    const info = await p.evaluate(() => {
      const m = document.querySelector('#mesa');
      const fan = [...m.querySelectorAll('#abanico .naipe-fan')];
      const texto = [m.textContent, ...[...m.querySelectorAll('[aria-label],[title],img')].map((e) => `${e.getAttribute('aria-label') || ''} ${e.getAttribute('title') || ''} ${e.getAttribute('src') || ''} ${e.getAttribute('alt') || ''}`)].join(' ');
      return { n: fan.length, etiquetas: fan.map((b) => b.getAttribute('aria-label')), texto };
    });
    ok(info.n === 78, `hay ${info.n} cartas en el abanico`);
    ok(info.etiquetas.every((t) => /^Carta boca abajo, lugar \d+ de 78$/.test(t)), 'una etiqueta del abanico dice algo más');
    const delata = (await nombres(p)).filter((n) => info.texto.includes(n));
    ok(delata.length === 0, `la mesa nombra cartas boca abajo: ${delata.slice(0, 3)}`);
  });

  let ordenInicial; let punto;
  await prueba('con el ratón se elige la carta que está bajo el puntero', async () => {
    ordenInicial = (await estado(p)).restante;
    punto = await puntoAbanico(p, 0.37);
    ok(punto.i >= 0, 'no hay carta bajo el puntero');
    await p.mouse.click(punto.x, punto.y);
    await p.waitForFunction(() => window.__tarot.lectura.elegidas.length === 1);
    const e = await estado(p);
    igual(e.elegidas[0].id, ordenInicial[punto.i], 'la carta elegida no es la del puntero');
  });

  await prueba('la carta elegida queda boca abajo en su ranura sin delatar cuál es', async () => {
    await p.waitForTimeout(700);
    const info = await p.evaluate(() => { const c = document.querySelector('#tablero .carta'); return { label: c.getAttribute('aria-label'), imgs: c.querySelectorAll('img').length }; });
    ok(/boca abajo/.test(info.label) && info.imgs === 0, `etiqueta «${info.label}», imágenes ${info.imgs}`);
  });

  await prueba('deshacer devuelve la carta a su lugar exacto del mazo', async () => {
    await p.click('[data-mesa="deshacer"]');
    await p.waitForFunction(() => window.__tarot.lectura.elegidas.length === 0);
    await p.waitForTimeout(500);
    igual((await estado(p)).restante, ordenInicial, 'el orden del mazo cambió');
    ok(await p.evaluate(() => { const m = window.__tarot.mesa; return m.fan.length === 78 && [...m.pista.children].every((b, i) => m.fan[i] === b); }), 'el abanico no quedó en el mismo orden');
  });

  await prueba('un doble toque no saca dos cartas', async () => {
    const q = await puntoAbanico(p, 0.55);
    await p.mouse.click(q.x, q.y); await p.waitForTimeout(60); await p.mouse.click(q.x, q.y);
    await p.waitForTimeout(800);
    igual((await estado(p)).elegidas.length, 1, 'cartas elegidas');
  });

  let tras2;
  await prueba('al recargar la página se recupera la tirada a medias, idéntica', async () => {
    await elegirTeclado(p, 1);
    tras2 = await estado(p);
    await p.reload();
    await listo(p);
    await fase(p, 'eligiendo');
    const e = await estado(p);
    igual(e.elegidas, tras2.elegidas, 'cartas elegidas'); igual(e.restante, tras2.restante, 'mazo restante');
    igual(await p.$$eval('#tablero .carta', (l) => l.length), 2, 'cartas en la mesa');
  });

  let completa; const facesAntes = pedidas.filter(esCara).length;
  await prueba('se revela con teclado y con clic; solo se descargan las caras elegidas', async () => {
    await p.waitForFunction(() => !document.querySelector('#abanico-ayuda').hidden);
    await elegirTeclado(p, 1);
    await fase(p, 'revelando');
    await p.waitForTimeout(700);
    await p.locator('#tablero .carta').nth(0).focus();
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => window.__tarot.lectura.elegidas[0].revelada && document.querySelector('#tablero .carta.revelada'));
    await p.locator('#tablero .carta').nth(1).click();
    await p.waitForFunction(() => window.__tarot.lectura.elegidas[1].revelada);
    await p.click('[data-mesa="revelar-todas"]');
    await fase(p, 'lectura', 30000);
    completa = await estado(p);
    const rutas = await p.evaluate((ids) => ids.map((id) => window.__tarot.cat.cartas.get(id).imagen), completa.elegidas.map((c) => c.id));
    const caras = pedidas.filter(esCara).slice(facesAntes).map((u) => u.replace(/\?.*$/, ''));
    ok(caras.every((u) => rutas.some((r) => u.endsWith(r))), `se descargó una cara no elegida: ${caras.find((u) => !rutas.some((r) => u.endsWith(r)))}`);
    const etiquetas = await p.$$eval('#tablero .carta', (l) => l.map((c) => c.getAttribute('aria-label')));
    const nombresElegidas = await p.evaluate((ids) => ids.map((id) => window.__tarot.cat.cartas.get(id).nombre), completa.elegidas.map((c) => c.id));
    ok(etiquetas.every((t, i) => t.includes(nombresElegidas[i])), 'las cartas reveladas no se anuncian por su nombre');
  });

  await prueba('escribir la pregunta después no cambia las cartas ni la lectura', async () => {
    const res = await p.evaluate(() => JSON.stringify(window.__tarot.res.cartas.map((c) => [c.id, c.texto])));
    await p.fill('#pregunta', '¿Qué conviene en la próxima sesión?');
    await p.waitForTimeout(600);
    igual((await estado(p)).elegidas, completa.elegidas, 'cartas');
    igual(await p.evaluate(() => JSON.stringify(window.__tarot.res.cartas.map((c) => [c.id, c.texto]))), res, 'lectura');
    ok((await p.textContent('.pregunta-mostrada')).includes('próxima sesión'), 'la pregunta no aparece en la lectura');
  });

  await prueba('el detalle se abre desde la carta, recorre las posiciones y vuelve sin cambiar nada', async () => {
    const nom = await p.evaluate((ids) => ids.map((id) => window.__tarot.cat.cartas.get(id).nombre), completa.elegidas.map((c) => c.id));
    await p.locator('#tablero .carta').nth(1).click();
    await p.waitForSelector('#dlg-carta[open]');
    igual(await p.textContent('#dlg-carta-titulo'), nom[1], 'título del detalle');
    await p.click('#dlg-carta [data-navpos="1"]');
    await p.waitForFunction((n) => document.querySelector('#dlg-carta-titulo')?.textContent === n, nom[2]);
    await p.click('#dlg-carta .dlg-cab [data-cerrar]');
    await p.waitForFunction(() => !document.querySelector('#dlg-carta').open);
    igual((await estado(p)).elegidas, completa.elegidas, 'cartas tras ver el detalle');
  });

  await prueba('la carta aclaratoria sale de arriba del mazo restante y se lee junto a su posición', async () => {
    const arriba = (await estado(p)).restante[0];
    await p.click('[data-mesa="aclaratoria"]');
    await p.click('#dlg-general [data-aclarar="0"]');
    await p.waitForFunction(() => window.__tarot.lectura.aclaratorias.length === 1);
    igual((await estado(p)).aclaratorias[0], arriba, 'aclaratoria');
    await p.waitForTimeout(900);
    await p.locator('#tablero .carta.aclara').click();
    await p.waitForFunction(() => window.__tarot.lectura.aclaratorias[0].revelada && window.__tarot.res?.cartas[0]?.aclaratoria?.texto);
  });

  await prueba('lectura breve y ampliada; la síntesis dice en qué cartas se apoya', async () => {
    await p.click('[data-ampliada="1"]');
    igual(await p.$$eval('.cartas-lectura .carta-lectura', (l) => l.length), 3, 'cartas en la lectura ampliada');
    ok(await p.$$eval('.sintesis .apoyo', (l) => l.length) > 0, 'falta «Se apoya en»');
    await p.click('[data-ampliada="0"]');
    ok(await p.$('.sintesis .conclusion'), 'falta la conclusión breve');
  });

  await prueba('el oráculo local responde sin cambiar la tirada', async () => {
    await p.locator('[data-oraculo="peso"]').click();
    await p.waitForSelector('#oraculo-chat .oraculo-r');
    igual((await estado(p)).elegidas, completa.elegidas, 'cartas');
  });

  await prueba('desde la lectura se abre la carta en la biblioteca', async () => {
    await p.click('[data-ampliada="1"]');
    await p.locator('#lectura [data-ficha]').first().click();
    await p.waitForSelector('#dlg-carta[open] .ambas');
    await p.click('#dlg-carta .dlg-cab [data-cerrar]');
    await p.waitForFunction(() => !document.querySelector('#dlg-carta').open);
  });

  await prueba('exportar descarga un PNG y no incluye la pregunta salvo que se marque', async () => {
    await p.click('[data-accion="exportar"]');
    ok(!(await p.isChecked('#exp-pregunta')), 'la pregunta viene marcada');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-exportar-ok]')]);
    const buf = readFileSync(await dl.path());
    ok(buf.subarray(1, 4).toString() === 'PNG' && buf.length > 20000, `archivo de ${buf.length} bytes`);
    if (FOTOS) await dl.saveAs(join(FOTOS, 'tarot-exportada.png'));
  });

  let snap;
  await prueba('guardar en el diario del navegador conserva la instantánea completa', async () => {
    await p.click('[data-accion="guardar"]');
    await p.waitForFunction(() => /Guardada/.test(document.querySelector('#estado-guardado')?.textContent || ''));
    const d = await diarioLocal(p);
    igual(d.lecturas.length, 1, 'lecturas');
    snap = d.lecturas[0].datos;
    igual(snap.cartas.filter((c) => !c.aclara).map((c) => c.id), completa.elegidas.map((c) => c.id), 'cartas guardadas');
    ok(snap.cartas.some((c) => c.aclara), 'falta la aclaratoria');
    igual(snap.pregunta, '¿Qué conviene en la próxima sesión?', 'pregunta');
  });

  await prueba('las notas se guardan aparte', async () => {
    await p.fill('#notas', 'Nota de prueba: salió bien.');
    await p.click('[data-accion="guardar-notas"]');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('bonfyr-tarot:diario')).lecturas[0].notas === 'Nota de prueba: salió bien.');
  });

  await prueba('el diario busca sin tildes y reabre la lectura sin volver a sortear', async () => {
    await p.click('[data-vista="diario"]');
    await p.waitForSelector('#dia-lista .entrada');
    await p.fill('#dia-buscar', 'proxima sesion');
    igual(await p.$$eval('#dia-lista .entrada', (l) => l.length), 1, 'resultados con «proxima sesion»');
    await p.fill('#dia-buscar', 'zzzz');
    igual(await p.$$eval('#dia-lista .entrada', (l) => l.length), 0, 'resultados con «zzzz»');
    await p.fill('#dia-buscar', '');
    await p.click('#dia-lista [data-abrir]');
    await p.waitForFunction(() => window.__tarot.guardada && window.__tarot.fase === 'lectura');
    const r = await p.evaluate(() => ({ ids: window.__tarot.lectura.elegidas.map((c) => c.id), res: JSON.stringify(window.__tarot.res), aclara: document.querySelectorAll('#tablero .carta.aclara.revelada').length }));
    igual(r.ids, snap.cartas.filter((c) => !c.aclara).map((c) => c.id), 'cartas reabiertas');
    igual(r.res, JSON.stringify(snap.interpretacion), 'la interpretación se recalculó');
    igual(r.aclara, 1, 'aclaratoria en la mesa');
  });

  await prueba('favorita y borrar con confirmación (cancelar no borra)', async () => {
    await p.click('[data-accion="favorita"]');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('bonfyr-tarot:diario')).lecturas[0].favorita === true);
    await p.click('[data-accion="borrar"]');
    await p.waitForSelector('#dlg-confirmar[open]');
    await p.click('#conf-no');
    igual((await diarioLocal(p)).lecturas.length, 1, 'lecturas tras cancelar');
    await p.click('[data-accion="borrar"]');
    await p.click('#conf-si');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('bonfyr-tarot:diario')).lecturas.length === 0);
    await p.waitForSelector('#vista-diario.activa .vacio-msg');
  });

  await prueba('cambiar de tirada con una lectura empezada pide confirmación', async () => {
    await p.click('[data-vista="mesa"]');
    await barajar(p); await elegirTeclado(p, 1);
    await p.click('[data-vista="tiradas"]');
    await p.click('[data-usar="cinco"]');
    await p.waitForSelector('#dlg-confirmar[open]');
    await p.click('#conf-no');
    const e = await estado(p); igual([e.tirada, e.elegidas.length], ['tres-tiempo', 1], 'tras cancelar');
    await p.click('[data-usar="cinco"]');
    await p.click('#conf-si');
    await p.waitForFunction(() => window.__tarot.tirada.id === 'cinco' && window.__tarot.fase === 'reposo' && document.querySelector('#vista-mesa.activa'));
  });

  await prueba('la mesa no tuvo errores de JavaScript', async () => { igual(p.errores, [], 'errores'); });
  await ctx.close();
}

// =====================================================================
console.log('\n2. Tiradas especiales');
{
  const { ctx, p } = await nuevaPagina();

  await prueba('Sí o no: la respuesta sale de la carta y su orientación', async () => {
    await lecturaCompleta(p, 'sino');
    const r = await p.evaluate(() => { const a = window.__tarot; const c = a.lectura.elegidas[0]; return { valor: a.res.sino?.valor, esperado: a.cat.textos[c.id][c.invertida ? 'invertido' : 'derecho'].sino, txt: document.querySelector('.respuesta-sino strong')?.textContent }; });
    igual(r.valor, r.esperado, 'respuesta'); ok(['Sí', 'No', 'Depende'].includes(r.txt), `se muestra «${r.txt}»`);
  });

  await prueba('Balanza: se elige el platillo que responde', async () => {
    await lecturaCompleta(p, 'balanza');
    igual(await p.$$eval('[data-fiel]', (l) => l.length), 2, 'platillos');
    await p.click('[data-fiel="1"]');
    await p.waitForFunction(() => window.__tarot.lectura.fiel === 1 && document.querySelector('.respuesta-sino strong'));
  });

  await prueba('Cruz Celta: la carta que cruza va girada y se lee con su orientación real', async () => {
    await lecturaCompleta(p, 'celta');
    const r = await p.evaluate(() => {
      const giro = document.querySelector('#tablero .ranura.cruzada .ranura-giro');
      return { n: document.querySelectorAll('#tablero .ranura.cruzada').length, t: getComputedStyle(giro).transform, c: window.__tarot.res.cartas[1], inv: window.__tarot.lectura.elegidas[1].invertida, cartas: document.querySelectorAll('#tablero .carta.revelada').length };
    });
    igual(r.n, 1, 'cartas cruzadas'); igual(r.cartas, 10, 'cartas reveladas');
    ok(/matrix\((-?[0-9.e-]+), 1, -1/.test(r.t), `giro de colocación: ${r.t}`);
    ok(r.c.cruzada && r.c.nota.includes(r.inv ? 'invertida' : 'al derecho'), `nota: ${r.c.nota}`);
  });

  await prueba('Tirada libre: 5 cartas con nombre y papel propios, configuración guardada', async () => {
    await abrir(p, 'libre');
    await p.click('[data-mesa="config-libre"]');
    await p.$eval('#libre-n', (e) => { e.value = '5'; e.dispatchEvent(new Event('input', { bubbles: true })); });
    await p.fill('[data-nombre="0"]', 'El rumor');
    await p.selectOption('[data-rol="0"]', 'obstaculo');
    await p.fill('#libre-guardar-nombre', 'Consulta de prueba');
    await p.click('[data-guardar-libre]');
    await p.click('[data-aplicar-libre]');
    const r = await p.evaluate(() => ({ n: window.__tarot.mesa.ranuras.length, nombre: window.__tarot.mesa.posiciones[0].nombre, cfg: JSON.parse(localStorage.getItem('bonfyr-tarot:libres') || '[]') }));
    igual([r.n, r.nombre, r.cfg[0]?.nombre], [5, 'El rumor', 'Consulta de prueba'], 'configuración');
    await barajar(p); await elegirTeclado(p, 5); await revelarTodo(p);
    const c = await p.evaluate(() => window.__tarot.res.cartas[0]);
    igual([c.posicion, c.rol], ['El rumor', 'obstaculo'], 'primera carta');
  });

  await prueba('Mi mazo físico: reconoce nombres en español o inglés y avisa si no', async () => {
    await abrir(p, 'fisica');
    await p.click('[data-mesa="fisica"]');
    await p.fill('[data-fis="0"]', 'Carta inventada'); await p.fill('[data-fis="1"]', 'the tower'); await p.fill('[data-fis="2"]', 'as de copas');
    await p.click('[data-aplicar-fisica]');
    ok((await p.textContent('#fis-error')).includes('No reconozco'), 'no avisó del nombre desconocido');
    await p.fill('[data-fis="0"]', 'el loco'); await p.check('[data-fis-inv="2"]');
    await p.click('[data-aplicar-fisica]');
    await fase(p, 'lectura', 30000);
    const r = await p.evaluate(() => { const a = window.__tarot; return a.lectura.elegidas.map((c) => [a.cat.cartas.get(c.id).nombre, c.invertida]); });
    igual(r, [['El Loco', false], ['La Torre', false], ['As de Copas', true]], 'cartas leídas');
  });

  await prueba('Mesa de rol: sin interpretación, con aclaratoria y modo sin interfaz', async () => {
    await lecturaCompleta(p, 'mesa');
    const r = await p.evaluate(() => ({ modo: window.__tarot.res.modo, oraculo: !!document.querySelector('#oraculo-t'), acl: !!document.querySelector('[data-mesa="aclaratoria"]') }));
    igual(r, { modo: 'ninguna', oraculo: false, acl: true }, 'mesa de rol');
    await p.click('[data-mesa="presentacion"]');
    ok(await p.evaluate(() => document.querySelector('.tarot').classList.contains('presentacion')), 'no se ocultó la interfaz');
    await p.keyboard.press('Escape');
    ok(await p.evaluate(() => !document.querySelector('.tarot').classList.contains('presentacion')), 'Escape no devolvió la interfaz');
  });

  await prueba('El encargo de Per-Favore se lee como posibilidades narrativas', async () => {
    await lecturaCompleta(p, 'perfavore');
    await p.click('[data-ampliada="1"]');
    ok(await p.evaluate(() => window.__tarot.res.modo === 'narrativa' && /posibilidades narrativas/.test(document.querySelector('.sintesis h3')?.textContent || '')), 'no es narrativa');
  });

  await prueba('Solo Arcanos Mayores: el abanico tiene 22 cartas y todas son mayores', async () => {
    await abrir(p, 'unica');
    await p.click('[data-pref="mazo"]');
    await barajar(p);
    igual(await p.$$eval('#abanico .naipe-fan', (l) => l.length), 22, 'cartas en el abanico');
    ok(await p.evaluate(() => window.__tarot.lectura.restante.every((id) => window.__tarot.cat.cartas.get(id).arcano === 'mayor')), 'hay menores en el mazo');
  });

  await prueba('sin errores de JavaScript', async () => { igual(p.errores, [], 'errores'); });
  await ctx.close();
}

// =====================================================================
console.log('\n3. Carta del día sin sesión, biblioteca, guía y movimiento reducido');
{
  const { ctx, p } = await nuevaPagina();
  await prueba('la carta del día se fija para hoy (hora de Chile) y se recupera al volver', async () => {
    await abrir(p, 'dia');
    let primera;
    if (await p.evaluate(() => window.__tarot.fase === 'lectura')) primera = (await estado(p)).elegidas[0];
    else { await barajar(p); await elegirTeclado(p, 1); await fase(p, 'lectura', 30000); primera = (await estado(p)).elegidas[0]; }
    const hoy = await p.evaluate(() => window.__tarot.hoy);
    const d = await diarioLocal(p);
    igual([d.dias[`|${hoy}`]?.carta, d.dias[`|${hoy}`]?.invertida], [primera.id, primera.inv], 'carta guardada');
    await abrir(p, 'dia');
    await fase(p, 'lectura');
    igual((await estado(p)).elegidas[0].id, primera.id, 'carta al volver');
    ok(!(await p.$('[data-mesa="barajar"]')), 'deja volver a barajar la carta del día');
    ok((await p.textContent('#instruccion')).includes('Ya la sacaste hoy'), 'no explica que ya salió');
  });

  await prueba('biblioteca: 78 cartas y búsqueda sin tildes en español e inglés', async () => {
    await p.click('[data-vista="biblioteca"]');
    await p.waitForFunction(() => document.querySelectorAll('#bib-rejilla .miniatura').length === 78);
    const buscar = async (q) => { await p.fill('#bib-buscar', q); await p.waitForTimeout(350); return p.$$eval('#bib-rejilla .miniatura .nom', (l) => l.map((e) => e.textContent)); };
    ok((await buscar('ermitano')).includes('El Ermitaño'), '«ermitano»');
    ok((await buscar('tower')).includes('La Torre'), '«tower»');
    ok((await buscar('tamara')).includes('Seis de Espadas'), '«tamara»');
    ok((await buscar('ivan greco')).includes('Rey de Bastos'), '«ivan greco»');
    await buscar('');
    await p.selectOption('#bib-filtro', 'alt');
    await p.waitForTimeout(200);
    igual(await p.$$eval('#bib-rejilla .miniatura', (l) => l.length), 5, 'cartas con ilustración alternativa');
  });

  await prueba('elegir, comparar y restaurar la ilustración alternativa (nunca sale como carta aparte)', async () => {
    const id = await p.getAttribute('#bib-rejilla .miniatura', 'data-carta');
    await p.click('#bib-rejilla .miniatura');
    await p.waitForSelector('#dlg-carta[open] .variantes');
    const alt = await p.evaluate((id) => window.__tarot.cat.alternativas.get(id).id, id);
    await p.click(`#dlg-carta [data-arte="${alt}"]`);
    await p.waitForFunction(([id, alt]) => window.__tarot.artes[id] === alt && JSON.parse(localStorage.getItem('bonfyr-tarot:arte'))[id] === alt, [id, alt]);
    ok((await p.getAttribute('#detalle-img img', 'src')).includes('alternativas/'), 'el detalle no muestra la alternativa');
    await p.click('#dlg-carta [data-comparar]');
    igual(await p.$$eval('#dlg-carta .comparar img', (l) => l.length), 2, 'imágenes al comparar');
    await p.click('#dlg-carta [data-orientar]');
    ok(await p.$('#dlg-carta .detalle-img.inv'), 'no se ve invertida');
    await p.click('#dlg-carta [data-arte=""]');
    await p.waitForFunction((id) => !(id in window.__tarot.artes), id);
    ok(await p.evaluate(() => window.__tarot.cat.mazo.cartas.length === 78 && !window.__tarot.cat.mazo.cartas.some((c) => c.variante_de)), 'una alternativa está en el mazo');
  });

  await prueba('favorita desde la ficha y filtro de favoritas', async () => {
    await p.click('#dlg-carta [data-fav]');
    await p.click('#dlg-carta .dlg-cab [data-cerrar]');
    await p.selectOption('#bib-filtro', 'fav');
    await p.waitForTimeout(200);
    igual(await p.$$eval('#bib-rejilla .miniatura', (l) => l.length), 1, 'favoritas');
  });

  await prueba('guía de tiradas: 21 tiradas con diagrama y glosario', async () => {
    await p.click('[data-vista="tiradas"]');
    const r = await p.evaluate(() => ({ t: document.querySelectorAll('.ficha-tirada').length, d: document.querySelectorAll('.ficha-tirada .diagrama').length, g: document.querySelectorAll('#glosario dt').length }));
    igual(r, { t: 21, d: 21, g: 13 }, 'guía');
    await p.click('[data-usar="celta"]');
    await p.waitForFunction(() => window.__tarot.tirada.id === 'celta' && document.querySelector('#vista-mesa.activa'));
  });
  await prueba('sin errores de JavaScript', async () => { igual(p.errores, [], 'errores'); });
  await ctx.close();

  const r = await nuevaPagina({ reducido: true, rapida: false });
  await prueba('con «reducir movimiento» del sistema la mesa no anima y la tirada es la misma lógica', async () => {
    await abrir(r.p, 'tres-tiempo');
    ok(await r.p.evaluate(() => window.__tarot.prefs.velocidad === 'reducida' && document.querySelector('.tarot').classList.contains('sin-movimiento')), 'no activó el modo sin movimiento');
    const t0 = Date.now();
    await barajar(r.p); await elegirTeclado(r.p, 3); await revelarTodo(r.p);
    ok(Date.now() - t0 < 9000, `tardó ${Date.now() - t0} ms`);
    igual(r.p.errores, [], 'errores');
  });
  await r.ctx.close();

  const s = await nuevaPagina();
  await s.ctx.addInitScript(() => {
    // Cuenta los contextos de audio que se crean y cualquier play/pause sobre <audio> o <video>.
    window.__audio = { contextos: 0, medios: 0 };
    const AC = window.AudioContext;
    if (AC) window.AudioContext = class extends AC { constructor(...a) { super(...a); window.__audio.contextos++; } };
    for (const m of ['play', 'pause']) {
      const f = HTMLMediaElement.prototype[m];
      HTMLMediaElement.prototype[m] = function (...a) { window.__audio.medios++; return f.apply(this, a); };
    }
  });
  await prueba('el sonido viene encendido, suena al mover las cartas, se puede apagar y nunca toca otros <audio>', async () => {
    await abrir(s.p, 'tres-tiempo');
    igual(await s.p.getAttribute('#btn-sonido', 'aria-pressed'), 'true', 'botón de sonido al entrar');
    await barajar(s.p); await elegirTeclado(s.p, 3); await revelarTodo(s.p);
    const a = await s.p.evaluate(() => window.__audio);
    ok(a.contextos === 1 && a.medios === 0, `con sonido: ${JSON.stringify(a)}`);
    await s.p.click('#btn-sonido');
    igual(await s.p.getAttribute('#btn-sonido', 'aria-pressed'), 'false', 'botón al apagarlo');
    await abrir(s.p, 'tres-tiempo');
    igual(await s.p.getAttribute('#btn-sonido', 'aria-pressed'), 'false', 'recuerda que se apagó');
    await barajar(s.p);
    igual(await s.p.evaluate(() => window.__audio), { contextos: 0, medios: 0 }, 'audio con el sonido apagado');
    igual(s.p.errores, [], 'errores');
  });
  await s.ctx.close();
}

// =====================================================================
console.log('\n4. Con cuenta: diario privado, carta del día y aislamiento entre cuentas');
{
  async function entrar(p, usuario) {
    await p.goto(`${BASE}login.php`);
    if (!(await p.$('input[name="username"]'))) return false;
    await p.fill('input[name="username"]', usuario); await p.fill('input[name="password"]', CLAVE);
    await Promise.all([p.waitForLoadState('load'), p.click('form button[type="submit"]')]);
    await p.waitForTimeout(300);
    return !/login\.php/.test(p.url());
  }
  const J = await nuevaPagina(); const D = await nuevaPagina(); const A = await nuevaPagina();
  const PREGUNTA = `Pregunta privada de Brisa ${Date.now().toString(36)}`;
  let hayCuentas = false; let mia = null; let cartaDia = null;

  await prueba('sin sesión, guardar en el servidor se rechaza (401)', async () => {
    await abrir(A.p, 'unica');
    const s = await A.p.evaluate(() => fetch('api.php', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"accion":"guardar"}' }).then((r) => r.status));
    igual(s, 401, 'código');
  });

  await prueba('lo guardado sin sesión se puede pasar a la cuenta al entrar', async () => {
    await lecturaCompleta(J.p, 'unica');
    await J.p.click('[data-accion="guardar"]');
    await J.p.waitForFunction(() => /navegador/.test(document.querySelector('#estado-guardado')?.textContent || ''));
    hayCuentas = await entrar(J.p, 'jugadora');
    if (!hayCuentas) throw saltar('no hay cuentas de prueba (¿base local sin preparar?)');
    await abrir(J.p, 'tres-tiempo');
    const s = await J.p.evaluate(() => ({ u: window.__tarot.srv.usuario, tipo: window.__tarot.diario.tipo, pjs: window.__tarot.srv.personajes.map((x) => x.id) }));
    ok(s.u && s.tipo === 'servidor' && s.pjs.includes('char-j901-brisa') && !s.pjs.includes('char-j902-borin'), JSON.stringify(s));
    await J.p.click('[data-vista="diario"]');
    await J.p.click('[data-subir-locales]');
    await J.p.click('#conf-si');
    await J.p.waitForFunction(() => JSON.parse(localStorage.getItem('bonfyr-tarot:diario')).lecturas.length === 0);
    const l = await J.p.evaluate(() => window.__tarot.srv.get('diario'));
    ok(l.lecturas.some((x) => x.tirada === 'unica'), 'no llegó a la cuenta');
  });

  await prueba('guardar con personaje propio, notas privadas y reabrir desde el servidor', async () => {
    if (!hayCuentas) throw saltar('sin cuentas de prueba');
    await J.p.click('[data-vista="mesa"]');
    await J.p.selectOption('#sel-personaje', 'char-j901-brisa');
    await J.p.fill('#pregunta', PREGUNTA);
    await barajar(J.p); await elegirTeclado(J.p, 3); await revelarTodo(J.p);
    const cartas = (await estado(J.p)).elegidas.map((c) => c.id);
    await J.p.click('[data-accion="guardar"]');
    await J.p.waitForFunction(() => /diario privado/.test(document.querySelector('#estado-guardado')?.textContent || ''));
    await J.p.fill('#notas', 'Notas privadas de Brisa');
    await J.p.click('[data-accion="guardar-notas"]');
    await J.p.waitForFunction(() => /Notas guardadas/.test(document.querySelector('#estado-guardado')?.textContent || ''));
    const l = await J.p.evaluate(() => window.__tarot.srv.get('diario'));
    mia = l.lecturas.find((x) => x.pregunta === PREGUNTA);
    ok(mia && mia.personaje === 'char-j901-brisa' && mia.personajeNombre === 'Brisa' && mia.notas.includes('Notas privadas'), JSON.stringify(mia).slice(0, 200));
    await abrir(J.p, 'tres-tiempo');
    await J.p.click('[data-vista="diario"]');
    await J.p.click(`[data-abrir="${mia.id}"]`);
    await J.p.waitForFunction(() => window.__tarot.guardada && window.__tarot.fase === 'lectura');
    igual(await J.p.evaluate(() => window.__tarot.lectura.elegidas.map((c) => c.id)), cartas, 'cartas reabiertas');
  });

  await prueba('El Ermitaño (su ID lleva «ñ») se guarda entero; una carta inventada se rechaza (400)', async () => {
    if (!hayCuentas) throw saltar('sin cuentas de prueba');
    const r = await J.p.evaluate(async () => {
      const a = window.__tarot; const c = a.cat.cartas.get('mayores-09-el-ermitaño');
      const datos = { tirada: 'unica', tiradaNombre: 'Carta única', pregunta: '', mazo: 'completo', cartas: [{ id: c.id, nombre: c.nombre, invertida: false, arte: c.imagen, mini: c.miniatura, posicion: 'La carta', x: 0, y: 0 }], interpretacion: null };
      const g = await a.srv.post('guardar', { lectura: datos, personaje: '' });
      const l = await a.srv.get('lectura', { id: g.lectura.id });
      const malo = await fetch('api.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': a.srv.csrf }, body: JSON.stringify({ accion: 'guardar', personaje: '', lectura: { ...datos, cartas: [{ ...datos.cartas[0], id: 'mayores-99-inventada' }] } }) }).then((x) => x.status);
      return { id: l.lectura.datos.cartas[0]?.id, arte: l.lectura.datos.cartas[0]?.arte, malo };
    });
    igual(r, { id: 'mayores-09-el-ermitaño', arte: 'mayores/09-el-ermitaño.webp', malo: 400 }, 'resultado');
  });

  await prueba('carta del día en la cuenta: la primera del día gana, también desde otro dispositivo', async () => {
    if (!hayCuentas) throw saltar('sin cuentas de prueba');
    await abrir(J.p, 'dia');
    ok(await J.p.evaluate(() => window.__tarot.personaje === 'char-j901-brisa'), 'no recordó el personaje');
    if (await J.p.evaluate(() => window.__tarot.fase !== 'lectura')) { await barajar(J.p); await elegirTeclado(J.p, 1); await fase(J.p, 'lectura', 30000); }
    cartaDia = (await estado(J.p)).elegidas[0];
    const srv = await J.p.evaluate(() => window.__tarot.srv.get('dia', { personaje: 'char-j901-brisa' }));
    igual([srv.carta?.carta, srv.carta?.invertida], [cartaDia.id, cartaDia.inv], 'carta en el servidor');
    const otra = cartaDia.id === 'mayores-00-el-loco' ? 'mayores-01-el-mago' : 'mayores-00-el-loco';
    const r2 = await J.p.evaluate((otra) => window.__tarot.srv.post('dia', { personaje: 'char-j901-brisa', carta: otra, invertida: false, arte: '' }), otra);
    ok(r2.yaExistia && r2.carta.carta === cartaDia.id, 'un segundo sorteo pisó la carta del día');
    const otro = await nuevaPagina();
    await otro.ctx.addCookies(await J.ctx.cookies());
    await abrir(otro.p, 'dia');
    // En otro navegador hay que elegir el personaje: la carta del día es de cada personaje.
    await otro.p.selectOption('#sel-personaje', 'char-j901-brisa');
    await fase(otro.p, 'lectura');
    igual((await estado(otro.p)).elegidas[0].id, cartaDia.id, 'otro dispositivo ve otra carta');
    await otro.ctx.close();
  });

  await prueba('la jugadora no puede usar un personaje ajeno (403) ni escribir sin CSRF (403)', async () => {
    if (!hayCuentas) throw saltar('sin cuentas de prueba');
    const r = await J.p.evaluate(async () => {
      const post = (cuerpo, token) => fetch('api.php', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token }, body: JSON.stringify(cuerpo) }).then((x) => x.status);
      const t = window.__tarot.srv.csrf;
      return [await post({ accion: 'dia', personaje: 'char-j902-borin', carta: 'mayores-00-el-loco' }, t), await post({ accion: 'notas', id: 1, notas: 'x' }, 'token-falso'), await fetch('api.php?accion=diario&personaje=char-j902-borin').then((x) => x.status)];
    });
    igual(r, [403, 403, 403], 'códigos');
  });

  await prueba('el DM (admin) no ve el diario ni la carta del día de la jugadora', async () => {
    if (!hayCuentas) throw saltar('sin cuentas de prueba');
    ok(await entrar(D.p, 'dm'), 'el DM no pudo entrar');
    await abrir(D.p, 'tres-tiempo');
    const r = await D.p.evaluate(async (id) => {
      const lista = await window.__tarot.srv.get('diario');
      const una = await fetch(`api.php?accion=lectura&id=${id}`).then((x) => x.json());
      const dia = await window.__tarot.srv.get('dia', { personaje: 'char-j901-brisa' });
      return { lista: lista.lecturas.map((x) => x.pregunta), una: una.lectura?.datos?.pregunta || '', dia: dia.carta?.creada || '', pjs: window.__tarot.srv.personajes.map((x) => x.id) };
    }, mia.id);
    ok(!r.lista.includes(PREGUNTA) && r.una !== PREGUNTA, 'el DM ve la lectura de la jugadora');
    ok(!r.dia || r.dia !== cartaDia?.creada, 'el DM ve la carta del día de la jugadora');
    igual(r.pjs, ['char-j902-borin'], 'personajes del DM');
  });

  await prueba('los archivos del diario no se descargan desde la web', async () => {
    if (!hayCuentas) throw saltar('sin cuentas de prueba');
    for (const f of ['admin/data/tarot/u1.php', 'admin/data/tarot/u2.php']) {
      const r = await A.p.request.get(BASE + f);
      const cuerpo = await r.text();
      ok([403, 404].includes(r.status()) && !/lecturas/.test(cuerpo), `${f} → ${r.status()}`);
    }
  });

  await prueba('limpieza: se borran las lecturas de prueba de la jugadora', async () => {
    if (!hayCuentas) throw saltar('sin cuentas de prueba');
    const n = await J.p.evaluate(async () => {
      const l = await window.__tarot.srv.get('diario');
      for (const x of l.lecturas) await window.__tarot.srv.post('borrar', { id: x.id });
      return (await window.__tarot.srv.get('diario')).lecturas.length;
    });
    igual(n, 0, 'lecturas restantes');
    igual([...J.p.errores, ...D.p.errores], [], 'errores de JavaScript');
  });
  for (const x of [J, D, A]) await x.ctx.close();
}

// =====================================================================
console.log('\n5. Anchos de pantalla (móvil y tableta EMULADOS en Chromium)');
for (const [ancho, alto, disp] of [[360, 780, 'iPhone 13'], [390, 844, 'iPhone 13'], [430, 932, 'iPhone 13'], [768, 1024, 'iPad Mini'], [1440, 900, '']]) {
  const { ctx, p } = await nuevaPagina({ ancho, alto, dispositivo: disp, escala: FOTOS ? 2 : 1 });
  await prueba(`${ancho} px: Cruz Celta completa sin desbordes, todo dentro de la mesa`, async () => {
    await abrir(p, 'celta');
    const b = await p.locator('[data-mesa="barajar"]').boundingBox();
    ok(b && b.x >= 0 && b.x + b.width <= ancho && b.y + b.height <= alto, `«Barajar» fuera de pantalla: ${JSON.stringify(b)}`);
    if (FOTOS) { await p.waitForTimeout(900); await foto(p, `tarot-${ancho}-reposo`); }
    await barajar(p);
    if (ancho === 390) {
      // Con el dedo: la carta elegida es la que está bajo el dedo.
      const antes = (await estado(p)).restante;
      const q = await puntoAbanico(p, 0.5, false);
      ok(q.i >= 0, 'no hay carta bajo el dedo');
      await p.touchscreen.tap(q.x, q.y);
      await p.waitForFunction(() => window.__tarot.lectura.elegidas.length === 1);
      igual((await estado(p)).elegidas[0].id, antes[q.i], 'la carta tocada no es la elegida');
      await p.waitForTimeout(300);
    }
    await foto(p, `tarot-${ancho}-abanico`);
    const faltan = await p.evaluate(() => window.__tarot.lectura.posiciones.length - window.__tarot.lectura.elegidas.length);
    await elegirTeclado(p, faltan); await revelarTodo(p);
    await p.waitForTimeout(500);
    const r = await p.evaluate(() => {
      const m = document.querySelector('#mesa').getBoundingClientRect();
      const fuera = [...document.querySelectorAll('#tablero .carta')].filter((c) => { const b = c.getBoundingClientRect(); return b.left < m.left - 2 || b.right > m.right + 2 || b.top < m.top - 2 || b.bottom > m.bottom + 2; }).length;
      return { sw: document.documentElement.scrollWidth, fuera };
    });
    igual(r, { sw: ancho, fuera: 0 }, 'desborde');
    await p.evaluate(() => window.scrollTo(0, 0));
    await foto(p, `tarot-${ancho}-tirada`);
    if (FOTOS) {
      await p.click('[data-ampliada="1"]');
      await p.locator('#lectura').scrollIntoViewIfNeeded();
      await p.evaluate(() => document.querySelector('#lectura').scrollIntoView({ block: 'start' }));
      await foto(p, `tarot-${ancho}-lectura`);
      await p.click('[data-vista="biblioteca"]');
      await p.waitForFunction(() => document.querySelectorAll('#bib-rejilla .miniatura').length === 78);
      await p.waitForTimeout(600);
      await foto(p, `tarot-${ancho}-biblioteca`);
    }
    igual(p.errores, [], 'errores de JavaScript');
  });
  await ctx.close();
}

await navegador.close();
console.log(`\nResultado: ${pasadas} correctas, ${fallos} con fallo, ${saltadas} saltadas.${FOTOS ? ` Capturas en ${FOTOS}/` : ''}`);
process.exit(fallos ? 1 : 0);
