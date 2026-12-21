// Tarot de Per-Favore · controlador de la página.

import * as M from './motor.js';
import { interpretar, textoPlano, citar } from './interpretacion.js';
import { responder } from './oraculo.js';
import { Mesa, esc } from './mesa.js';
import { configurarSonido } from './sonido.js';
import * as P from './persistencia.js';
import * as V from './vistas.js';
import { imagenTirada, descargar } from './exportar.js';

const raiz = document.querySelector('.tarot');
const BASE = new URL('../', import.meta.url).href;        // carpeta del módulo (tarot/)
const VER = raiz.dataset.version || '1';
const $ = (s, el = raiz) => el.querySelector(s);

const app = {
  cat: null, prefs: P.prefs(), favs: P.favoritos(), artes: P.artes(),
  tirada: null, lectura: null, fase: 'reposo', res: null, ampliada: false,
  guardadaId: null, guardada: null, srv: null, diario: null, personaje: '', libre: null,
  hoy: P.hoyBonfyr(),
};
window.__tarot = app; // ayuda para pruebas automáticas (solo lectura del estado)


// ---------- Catálogo ----------
// Los catálogos llegan por datos.php: Nginx de Bonfyr bloquea los .json directos.
async function json(clave) {
  const r = await fetch(`${BASE}datos.php?f=${clave}&v=${VER}`);
  if (!r.ok) throw new Error(`No se pudo cargar «${clave}» (${r.status})`);
  return r.json();
}
let promesaTextos = null;
function textos() {
  if (app.cat.textos) return Promise.resolve(app.cat.textos);
  promesaTextos ||= json('textos').then((d) => { app.cat.textos = d.cartas; return d.cartas; });
  return promesaTextos;
}
const carta = (id) => app.cat.cartas.get(id);
function arteDe(id, artePersonal = app.artes) {
  const alt = app.cat.alternativas.get(id);
  const elegida = artePersonal[id] && alt && alt.id === artePersonal[id] ? alt : null;
  return { imagen: (elegida || carta(id)).imagen, miniatura: (elegida || carta(id)).miniatura, alt: elegida ? elegida.id : '' };
}
const srcArte = (id) => `${BASE}mazo/${arteDe(id).imagen}`;
const srcMini = (id) => `${BASE}mazo/${arteDe(id).miniatura}`;
const srcRuta = (rel) => `${BASE}mazo/${rel}`;
const datosCarta = (id, invertida, pos, extra = {}) => {
  const c = carta(id); const p = app.lectura?.posiciones[pos];
  return { id, nombre: c.nombre, palo: c.palo, arcano: c.arcano, invertida, arte: extra.arte || srcArte(id), posicion: p?.nombre || '', cruzada: !!p?.cruzada, extra };
};

// ---------- Avisos y confirmación ----------
function tostada(texto, ms = 3200) {
  const t = document.createElement('div'); t.className = 'tostada'; t.setAttribute('role', 'status'); t.textContent = texto;
  raiz.appendChild(t); setTimeout(() => t.remove(), ms);
}
function confirmar(texto, si = 'Sí') {
  const d = $('#dlg-confirmar');
  $('#dlg-confirmar-texto').textContent = texto; $('#conf-si').textContent = si;
  return new Promise((resolve) => {
    const fin = (v) => { d.close(); resolve(v); };
    $('#conf-si').onclick = () => fin(true); $('#conf-no').onclick = () => fin(false);
    d.oncancel = (e) => { e.preventDefault(); fin(false); };
    d.showModal(); $('#conf-no').focus();
  });
}
// Lectura que se perdería al cambiar de tirada. La carta del día revelada ya quedó fijada.
const empezada = () => app.lectura && app.fase !== 'reposo' && !app.guardada && app.guardadaId === null && app.lectura.elegidas.length > 0
  && !(app.tirada?.id === 'dia' && app.fase === 'lectura');
async function puedeDescartar() {
  if (!empezada()) return true;
  return confirmar('Hay una lectura empezada que no está guardada. ¿Descartarla?', 'Descartar');
}

// ---------- Ajustes rápidos ----------
const ETIQ = {
  mazo: { completo: '78 cartas', mayores: 'Solo mayores' },
  invertidas: { true: 'Con invertidas', false: 'Sin invertidas' },
  eleccion: { manual: 'Elijo yo', auto: 'Al azar' },
  revelar: { una: 'Revelo una a una', todas: 'Revelar al final' },
  velocidad: { normal: 'Normal', rapida: 'Rápida', reducida: 'Sin movimiento' },
};
function pintarRapidos() {
  const bloqueado = app.lectura && app.lectura.barajado && app.fase !== 'reposo';
  const sinMazo = app.tirada?.manual;
  $('#rapidos').innerHTML = [
    ['mazo', 'Mazo', bloqueado || sinMazo],
    ['invertidas', 'Orientación', bloqueado || sinMazo],
    ['eleccion', 'Elección', sinMazo],
    ['revelar', 'Revelación', sinMazo],
    ['velocidad', 'Animación', false],
  ].map(([k, t, dis]) => `<button type="button" class="chip" data-pref="${k}"${dis ? ' disabled title="Se puede cambiar al empezar otra lectura"' : ''}><span class="sr">${t}: </span><b>${ETIQ[k][String(app.prefs[k])]}</b></button>`).join('');
}
function ciclarPref(k) {
  const opciones = Object.keys(ETIQ[k]);
  const i = opciones.indexOf(String(app.prefs[k]));
  let v = opciones[(i + 1) % opciones.length];
  if (k === 'invertidas') v = v === 'true';
  app.prefs[k] = v;
  if (k === 'velocidad') { P.marcarVelocidadElegida(); mesa.setVelocidad(v); }
  P.guardarPrefs(app.prefs);
  pintarRapidos();
  if (k === 'mazo' && app.fase === 'reposo') prepararReposo();
}

// ---------- Mesa ----------
let mesa;
function posicionesDe(t) {
  if (t.id === 'libre' || t.id === 'mesa' || t.id === 'fisica') {
    const n = app.libre?.n || (t.id === 'mesa' ? 3 : 3);
    const nombres = app.libre?.nombres || [];
    const fila = n <= 4 ? n : Math.ceil(n / 2);
    return Array.from({ length: n }, (_, i) => ({
      id: 'c' + (i + 1), nombre: (nombres[i] || '').trim() || `Carta ${i + 1}`, rol: app.libre?.roles?.[i] || 'presente', desc: '',
      x: n <= 4 ? i : (i % fila) + (i >= fila && n % 2 ? 0.5 : 0), y: n <= 4 ? 0 : Math.floor(i / fila),
    }));
  }
  return t.posiciones;
}
function idsDelMazo() {
  return app.cat.mazo.cartas.filter((c) => app.prefs.mazo !== 'mayores' || c.arcano === 'mayor').map((c) => c.id);
}

function instruccion(html) { $('#instruccion').innerHTML = html; }
function acciones(lista) {
  $('#acciones-mesa').innerHTML = lista.filter(Boolean).map(([id, texto, clase = '', extra = '']) => `<button type="button" class="boton ${clase}" data-mesa="${id}" ${extra}>${texto}</button>`).join('')
    + '<button type="button" class="boton salir-presentacion" data-mesa="presentacion">Mostrar interfaz</button>';
}

function prepararReposo() {
  app.fase = 'reposo';
  const t = app.tirada;
  $('#nombre-tirada').textContent = t.nombre;
  mesa.dibujarTablero(posicionesDe(t));
  mesa.marcarSiguiente(-1);
  mesa.ocultarAbanico(); $('#abanico-ayuda').hidden = true; $('#corte').hidden = true;
  const n = idsDelMazo().length;
  mesa.actualizarMazo(n, n);
  $('#lectura').hidden = true; $('.vista-mesa-grid').classList.remove('con-lectura');
  pintarRapidos();
  if (t.id === 'dia') {
    instruccion(`Carta del día${app.personaje ? ` de <b>${esc(nombrePersonaje())}</b>` : ''}<small>Una por personaje y día (hora de Chile). Baraja y elige tu carta.</small>`);
  } else if (t.manual) {
    instruccion(`${esc(t.nombre)}<small>Elige qué cartas sacaste en tu baraja física y su orientación.</small>`);
  } else {
    instruccion(`${esc(t.nombre)}<small>${esc(t.proposito)}</small>`);
  }
  acciones([
    t.manual ? ['fisica', 'Elegir mis cartas', 'boton-principal'] : ['barajar', t.id === 'dia' ? 'Barajar y sacar la carta del día' : 'Barajar', 'boton-principal'],
    (t.id === 'libre' || t.id === 'mesa' || t.id === 'fisica') && ['config-libre', 'Configurar cartas'],
    ['presentacion', 'Ocultar interfaz', 'boton-suave'],
  ]);
}

async function seleccionarTirada(id, { sinConfirmar = false } = {}) {
  if (!sinConfirmar && !(await puedeDescartar())) return false;
  const t = app.cat.tiradas.tiradas.find((x) => x.id === id) || app.cat.tiradas.tiradas.find((x) => x.id === 'tres-tiempo');
  if (app.lectura && mesa.tablero.querySelector('.carta')) await mesa.recoger();
  limpiarLectura();
  app.tirada = t;
  history.replaceState(null, '', `#${t.id}`);
  if ((t.id === 'libre' || t.id === 'mesa' || t.id === 'fisica') && !app.libre) app.libre = { n: 3, nombres: [], roles: [] };
  prepararReposo();
  if (t.id === 'dia') await mostrarDiaSiExiste();
  return true;
}

function limpiarLectura() {
  app.lectura = null; app.res = null; app.guardadaId = null; app.guardada = null; app.fase = 'reposo';
  P.borrarEnCurso(); pararVoz();
  raiz.classList.remove('leyendo-guardada');
}

function guardarEstado() {
  if (!app.lectura || app.guardada) return;
  P.guardarEnCurso({ lectura: app.lectura, tirada: app.tirada.id, fase: app.fase, libre: app.libre, personaje: app.personaje, guardadaId: app.guardadaId });
}

// Flujo: barajar → cortar → elegir → revelar → leer
async function comenzar() {
  const t = app.tirada;
  const ids = idsDelMazo();
  const posiciones = posicionesDe(t);
  app.lectura = M.nuevaLectura({ tirada: t.id, posiciones, idsMazo: ids, invertidas: app.prefs.invertidas, mazo: app.prefs.mazo, pregunta: $('#pregunta').value.trim(), etiquetas: [] });
  if (t.sinInterpretacion) app.lectura.sinInterpretacion = true;
  M.barajarLectura(app.lectura);   // identidad y orientación quedan fijadas aquí
  app.fase = 'barajando';
  guardarEstado(); pintarRapidos();
  instruccion('Barajando…<small>Pulsa «Saltar» si tienes prisa: el orden ya está decidido.</small>');
  acciones([['saltar', 'Saltar animación', 'boton-suave']]);
  await mesa.barajar();
  if (t.id === 'dia' || app.prefs.eleccion === 'auto') return empezarEleccion();
  app.fase = 'corte'; guardarEstado();
  mostrarCorte();
}

function mostrarCorte() {
  const n = app.lectura.restante.length;
  const canto = $('#canto');
  canto.max = String(n - 1); canto.value = String(Math.floor(n / 2));
  $('#corte').hidden = false;
  instruccion('¿Cortas el mazo?<small>El punto que elijas cambia de verdad el orden.</small>');
  acciones([]);
  canto.focus({ preventScroll: true });
}

async function cortar(k) {
  $('#corte').hidden = true;
  if (k) { M.cortar(app.lectura, k); await mesa.animarCorte(k / app.lectura.restante.length); }
  empezarEleccion();
}

async function empezarEleccion() {
  app.fase = 'eligiendo'; guardarEstado();
  $('#corte').hidden = true;
  if (app.prefs.eleccion === 'auto' && app.tirada.id !== 'dia') {
    actualizarInstruccionEleccion(true);
    acciones([['saltar', 'Saltar animación', 'boton-suave']]);
    while (!M.completa(app.lectura)) {
      const c = M.elegir(app.lectura, 0);
      guardarEstado();
      mesa.actualizarMazo(app.lectura.restante.length, idsDelMazo().length);
      await mesa.volarDesdeMazo(c.pos);
      await mesa.esperar(90);
    }
    return tiradaCompleta();
  }
  await mesa.mostrarAbanico(app.lectura.restante.length, idsDelMazo().length);
  $('#abanico-ayuda').hidden = false;
  actualizarInstruccionEleccion();
  $('#abanico').focus({ preventScroll: true });
}

function actualizarInstruccionEleccion(auto = false) {
  const l = app.lectura; const sig = M.siguientePosicion(l); const f = M.faltan(l);
  mesa.marcarSiguiente(sig ? l.elegidas.length : -1);
  if (!sig) return;
  instruccion(`${auto ? 'Sacando' : 'Elige la carta para'} «${esc(sig.nombre)}»<small>${sig.desc ? esc(sig.desc) + ' · ' : ''}${f === 1 ? 'Falta 1 carta' : `Faltan ${f} cartas`}</small>`);
  acciones([
    !auto && ['deshacer', 'Deshacer la última', '', M.puedeDeshacer(l) ? '' : 'disabled'],
    ['al-azar', 'Que el azar elija esta'],
    ['presentacion', 'Ocultar interfaz', 'boton-suave'],
  ]);
}

let eligiendo = false;
const vuelos = new Set();
async function elegirDesdeAbanico(i) {
  if (eligiendo || app.fase !== 'eligiendo' || i < 0 || i >= app.lectura.restante.length || M.completa(app.lectura)) return;
  eligiendo = true;
  setTimeout(() => { eligiendo = false; }, 260); // contra el doble toque
  const c = M.elegir(app.lectura, i);         // la carta queda fijada antes de animar
  guardarEstado();
  mesa.actualizarMazo(app.lectura.restante.length, idsDelMazo().length);
  const p = mesa.volarAlTablero(i, c.pos);
  vuelos.add(p); p.finally(() => vuelos.delete(p));
  if (M.completa(app.lectura)) {
    app.fase = 'revelando';
    await Promise.all([...vuelos]);
    mesa.ocultarAbanico(); $('#abanico-ayuda').hidden = true;
    return tiradaCompleta();
  }
  actualizarInstruccionEleccion();
}

async function deshacer() {
  if (vuelos.size) await Promise.all([...vuelos]);
  if (!M.puedeDeshacer(app.lectura)) return;
  const c = M.deshacer(app.lectura);
  guardarEstado();
  if (app.fase !== 'eligiendo') { app.fase = 'eligiendo'; await mesa.mostrarAbanico(app.lectura.restante.length - 1, idsDelMazo().length); $('#abanico-ayuda').hidden = false; }
  mesa.actualizarMazo(app.lectura.restante.length, idsDelMazo().length);
  await mesa.volarAlAbanico(c.pos, c.desde);
  actualizarInstruccionEleccion();
}

async function tiradaCompleta() {
  app.fase = 'revelando'; guardarEstado();
  mesa.marcarSiguiente(-1);
  textos(); // se pide ya, mientras se revela
  if (app.tirada.id === 'dia' || app.prefs.revelar === 'todas') return revelarTodas();
  instruccion('Toca cada carta para revelarla<small>O revélalas todas de una vez. Hasta revelar puedes deshacer la última.</small>');
  acciones([
    ['revelar-todas', 'Revelar todas', 'boton-principal'],
    ['deshacer', 'Deshacer la última', '', M.puedeDeshacer(app.lectura) ? '' : 'disabled'],
    ['presentacion', 'Ocultar interfaz', 'boton-suave'],
  ]);
}

let revelando = 0;
async function revelarPos(pos, aclara = false) {
  const l = app.lectura;
  if (aclara) {
    const a = l.aclaratorias.find((x) => x.para === pos);
    if (!a || a.revelada) return abrirDetalle(pos, true);
    a.revelada = true; guardarEstado();
    revelando++;
    await mesa.revelar(pos, datosCarta(a.id, a.invertida, pos, { aclaratoria: true }), { aclaratoria: true });
    revelando--;
    return mostrarLectura();
  }
  const c = l.elegidas[pos];
  if (!c) return;
  if (c.revelada) return abrirDetalle(pos);
  M.revelar(l, pos); guardarEstado();
  revelando++;
  if (app.fase === 'revelando' && !M.todasReveladas(l)) acciones([['revelar-todas', 'Revelar todas', 'boton-principal'], ['saltar', 'Saltar animación', 'boton-suave']]);
  await mesa.revelar(pos, datosCarta(c.id, c.invertida, pos));
  revelando--;
  if (M.todasReveladas(l) && revelando === 0) await todoRevelado();
}

async function revelarTodas() {
  const l = app.lectura;
  const pendientes = l.elegidas.map((c, pos) => ({ c, pos })).filter((x) => !x.c.revelada);
  M.revelarTodas(l); guardarEstado();
  acciones([['saltar', 'Saltar animación', 'boton-suave']]);
  instruccion('Revelando…');
  revelando++;
  await mesa.revelarTodas(pendientes.map(({ c, pos }) => ({ pos, datos: datosCarta(c.id, c.invertida, pos) })));
  revelando--;
  await todoRevelado();
}

async function todoRevelado() {
  if (app.fase === 'lectura') return mostrarLectura();
  app.fase = 'lectura'; guardarEstado();
  if (app.tirada.id === 'dia') await fijarDia();
  await mostrarLectura();
}

function accionesLectura() {
  const sin = app.lectura && !app.guardada && M.completa(app.lectura) && app.lectura.restante.length > 0 && !app.lectura.manual;
  acciones([
    ['ver-lectura', 'Ver la lectura', 'boton-principal'],
    sin && app.tirada.id !== 'dia' && ['aclaratoria', 'Carta aclaratoria'],
    ['presentacion', 'Ocultar interfaz', 'boton-suave'],
    ['nueva', 'Nueva lectura'],
  ]);
}

async function mostrarLectura() {
  const t = await textos();
  const l = app.lectura;
  if (!app.guardada) {
    l.pregunta = $('#pregunta').value.trim();
    app.res = interpretar(l, app.cat.cartas, t, app.tirada);
  }
  instruccion(app.guardada ? `${esc(app.guardada.datos.tiradaNombre)}<small>Lectura guardada: las cartas son las que salieron ese día.</small>` : app.tirada.id === 'dia' ? `Tu carta de hoy<small>${esc(app.hoy)} · vuelve mañana para otra</small>` : 'La tirada está completa<small>Toca una carta para ampliarla.</small>');
  accionesLectura();
  pintarLectura();
}

function datosSnapshot() {
  const l = app.lectura;
  const cartas = l.elegidas.map((c, i) => {
    const p = l.posiciones[i]; const a = arteDe(c.id);
    return { id: c.id, nombre: carta(c.id).nombre, invertida: c.invertida, arte: a.imagen, mini: a.miniatura, posicion: p.nombre, posicionId: p.id || '', rol: p.rol || '', x: p.x ?? i, y: p.y ?? 0, rot: p.cruzada ? 90 : 0, aclara: '' };
  });
  for (const a of l.aclaratorias) {
    const p = l.posiciones[a.para]; const ar = arteDe(a.id);
    cartas.push({ id: a.id, nombre: carta(a.id).nombre, invertida: a.invertida, arte: ar.imagen, mini: ar.miniatura, posicion: `Aclaratoria de ${p.nombre}`, posicionId: (p.id || '') + '-aclara', rol: 'aclaratoria', x: (p.x ?? a.para) + 0.28, y: (p.y ?? 0) + 0.15, rot: 0, aclara: p.id || String(a.para) });
  }
  return {
    tirada: app.tirada.id, tiradaNombre: app.tirada.nombre, pregunta: l.pregunta || '', etiquetas: l.etiquetas || [], mazo: l.mazo,
    sinInterpretacion: !!l.sinInterpretacion, cartas, interpretacion: app.res, motor: M.VERSION_MOTOR, fechaLectura: new Date().toISOString(),
  };
}

function pintarLectura() {
  const panel = $('#lectura');
  const g = app.guardada;
  const datos = g ? g.datos : { tiradaNombre: app.tirada.nombre, mazo: app.lectura.mazo };
  const pregunta = g ? g.datos.pregunta : app.lectura.pregunta;
  panel.innerHTML = V.htmlLectura({
    res: app.res, datos, ampliada: app.ampliada, guardada: g, tiradaDef: app.tirada,
    srcMini: g ? (id) => srcRuta(g.datos.cartas.find((c) => c.id === id)?.mini || carta(id).miniatura) : srcMini,
    sesion: !!app.srv?.usuario, notas: g ? g.notas : app.notasPendientes, favorita: g?.favorita,
    estadoGuardado: app.guardadaId !== null ? 'guardada' : '', pregunta,
  });
  panel.hidden = false;
  $('.vista-mesa-grid').classList.add('con-lectura');
}

// ---------- Carta del día ----------
function nombrePersonaje() { return app.srv?.personajes?.find((p) => p.id === app.personaje)?.nombre || ''; }
async function mostrarDiaSiExiste() {
  let d = null;
  try { d = await app.diario.diaVer(app.personaje, app.hoy); } catch (e) { tostada(e.message); }
  if (!d || app.tirada.id !== 'dia') return;
  const t = app.tirada;
  app.lectura = M.lecturaManual({ tirada: 'dia', posiciones: t.posiciones, cartas: [{ id: d.carta, invertida: d.invertida }] });
  app.fase = 'lectura';
  const arte = d.arte ? srcRuta(d.arte) : srcArte(d.carta);
  mesa.colocar(0, datosCarta(d.carta, d.invertida, 0, { arte }), true);
  mesa.actualizarMazo(idsDelMazo().length - 1, idsDelMazo().length);
  await mostrarLectura();
  instruccion(`Tu carta de hoy${app.personaje ? ` · ${esc(nombrePersonaje())}` : ''}<small>Ya la sacaste hoy (${esc(app.hoy)}). Mañana podrás sacar otra.</small>`);
}
async function fijarDia() {
  const c = app.lectura.elegidas[0];
  try {
    const guardada = await app.diario.diaFijar(app.personaje, app.hoy, { carta: c.id, invertida: c.invertida, arte: arteDe(c.id).imagen });
    if (guardada && (guardada.carta !== c.id || guardada.invertida !== c.invertida)) {
      tostada('Ya habías sacado la carta de hoy en otro dispositivo: se muestra esa.', 5000);
      await mesa.recoger();
      await mostrarDiaSiExiste();
    }
  } catch (e) { tostada(`No se pudo guardar la carta del día: ${e.message}`, 5000); }
}

// ---------- Aclaratoria ----------
async function pedirAclaratoria() {
  const l = app.lectura;
  const libres = l.posiciones.map((p, i) => ({ p, i })).filter(({ i }) => !l.aclaratorias.some((a) => a.para === i));
  if (!libres.length) return tostada('Todas las posiciones tienen ya una aclaratoria.');
  abrirGeneral(`<div class="dlg-cab"><h2 id="dlg-general-titulo">Carta aclaratoria</h2><button type="button" class="cerrar" data-cerrar aria-label="Cerrar">×</button></div>
    <p>Sale de arriba del mazo restante (${l.restante.length} cartas) y se coloca junto a la posición que quieras matizar. No sustituye a la original.</p>
    <div class="fila">${libres.map(({ p, i }) => `<button type="button" class="boton" data-aclarar="${i}">${esc(p.nombre)}</button>`).join('')}</div>`);
}
async function aclarar(i) {
  cerrarGeneral();
  const a = M.aclaratoria(app.lectura, i);
  guardarEstado();
  mesa.actualizarMazo(app.lectura.restante.length, idsDelMazo().length);
  await mesa.volarDesdeMazo(i, { aclaratoria: true });
  instruccion('Toca la carta aclaratoria para revelarla');
  void a;
}

// ---------- Detalle de una carta de la tirada ----------
async function abrirDetalle(pos, aclara = false) {
  const t = await textos();
  const g = app.guardada;
  let id; let inv; let arte; let posNombre; let cruz = false;
  if (g) {
    const c = g.datos.cartas[pos]; id = c.id; inv = c.invertida; arte = srcRuta(c.arte); posNombre = c.posicion; cruz = c.rot === 90;
  } else {
    const c = aclara ? app.lectura.aclaratorias.find((x) => x.para === pos) : app.lectura.elegidas[pos];
    if (!c || !(c.revelada)) return revelarPos(pos, aclara);
    id = c.id; inv = c.invertida; arte = srcArte(id); posNombre = (aclara ? 'Aclaratoria de ' : '') + app.lectura.posiciones[pos].nombre; cruz = !aclara && !!app.lectura.posiciones[pos].cruzada;
  }
  const entrada = !aclara && app.res?.cartas[pos];
  const posiciones = g ? g.datos.cartas : app.lectura.posiciones;
  const mapa = miniMapa(posiciones, pos);
  const contexto = `<b>${esc(posNombre)}</b>${entrada?.desc ? ' · ' + esc(entrada.desc) : ''}${cruz ? ` · Colocada en cruz; se lee ${inv ? 'invertida' : 'al derecho'}` : ''}`;
  abrirFicha(id, { invertida: inv, arteFijo: arte, contexto, mapa, pos, aclara, cruz, texto: entrada?.texto });
  void t;
}
function miniMapa(posiciones, actual) {
  if (!posiciones || posiciones.length < 2) return '';
  const xs = posiciones.map((p) => p.x ?? 0); const ys = posiciones.map((p) => p.y ?? 0);
  const minX = Math.min(...xs); const minY = Math.min(...ys);
  const w = 16; const h = 24;
  return `<div class="mini-mapa" style="height:${(Math.max(...ys) - minY) * h * 1.25 + h + 4}px;width:${(Math.max(...xs) - minX) * w * 1.2 + w}px;margin:.6rem auto" aria-hidden="true">${posiciones.map((p, i) => `<i class="${i === actual ? 'actual' : ''}" style="left:${((p.x ?? 0) - minX) * w * 1.2}px;top:${((p.y ?? 0) - minY) * h * 1.25}px;width:${w}px;height:${h}px;${p.cruzada || p.rot === 90 ? 'transform:rotate(90deg)' : ''}"></i>`).join('')}</div>`;
}

// ---------- Ficha (biblioteca y detalle) ----------
let fichaActual = null;
async function abrirFicha(id, op = {}) {
  const t = await textos();
  const dlg = $('#dlg-carta');
  const c = carta(id);
  fichaActual = { id, ...op, invertida: op.invertida ?? false };
  const alt = app.cat.alternativas.get(id);
  const enLectura = op.pos !== undefined;
  const html = V.htmlFicha({
    carta: c, texto: t[id], srcArte: op.arteFijo && enLectura ? op.arteFijo : srcArte(id), invertidaVista: fichaActual.invertida, fav: app.favs.has(id),
    alternativa: alt, arteElegido: app.artes[id] || '', srcMiniAlt: alt ? srcRuta(alt.miniatura) : '', srcMiniBase: srcRuta(c.miniatura),
    contexto: op.contexto, mapa: op.mapa,
  });
  $('#dlg-carta-cuerpo').innerHTML = html + (op.texto ? `<div class="sintesis texto-lectura"><b>En esta posición.</b> ${esc(op.texto)}</div>` : '');
  if (enLectura) {
    // La navegación recorre las posiciones de la tirada, no el catálogo.
    $('#dlg-carta-cuerpo').querySelector('.detalle-nav').innerHTML = '<button type="button" class="boton" data-navpos="-1">‹ Posición anterior</button><button type="button" class="boton" data-volver-mesa>Volver a la mesa</button><button type="button" class="boton" data-navpos="1">Siguiente ›</button>';
  }
  if (!dlg.open) {
    dlg.showModal();
    if (enLectura && !op.sinZoom) {
      const img = $('#detalle-img'); img.style.visibility = 'hidden';
      await mesa.zoom(mesa.rectCarta(op.pos, op.aclara), img.getBoundingClientRect(), op.arteFijo || srcArte(id), fichaActual.invertida, op.cruz);
      img.style.visibility = '';
    }
  }
  $('[data-cerrar]', dlg).focus({ preventScroll: true });
}
async function cerrarFicha() {
  const dlg = $('#dlg-carta');
  const f = fichaActual;
  if (f && f.pos !== undefined && dlg.open && $('#detalle-img')) {
    const hasta = $('#detalle-img').getBoundingClientRect();
    dlg.close();
    await mesa.zoom(mesa.rectCarta(f.pos, f.aclara), hasta, f.arteFijo || srcArte(f.id), f.invertida, f.cruz, true);
    mesa.ranuras[f.pos]?.querySelector('.carta')?.focus({ preventScroll: true });
  } else dlg.close();
  fichaActual = null;
}

function abrirGeneral(html) { $('#dlg-general-cuerpo').innerHTML = html; const d = $('#dlg-general'); if (!d.open) d.showModal(); }
function cerrarGeneral() { $('#dlg-general').close(); }

// ---------- Configuración de la tirada libre y del mazo físico ----------
function abrirConfigLibre() {
  const l = app.libre || { n: 3, nombres: [], roles: [] };
  const roles = app.cat.tiradas.roles;
  const guardadas = P.configsLibres();
  const fis = app.tirada.manual;
  const filas = (n) => Array.from({ length: n }, (_, i) => `<div class="fila" style="margin:.3rem 0"><label class="campo" style="flex:1 1 12rem;margin:0"><span>Nombre de la carta ${i + 1} (opcional)</span><input data-nombre="${i}" maxlength="40" value="${esc(l.nombres[i] || '')}" placeholder="Carta ${i + 1}"></label>
    ${app.tirada.sinInterpretacion ? '' : `<label class="campo" style="margin:0"><span>Se lee como</span><select data-rol="${i}">${['presente', 'pasado', 'futuro', 'obstaculo', 'recurso', 'consejo', 'desenlace', 'oculto', 'otro'].map((r) => `<option value="${r}"${(l.roles[i] || 'presente') === r ? ' selected' : ''}>${esc(roles[r])}</option>`).join('')}</select></label>`}</div>`).join('');
  abrirGeneral(`<div class="dlg-cab"><h2 id="dlg-general-titulo">${esc(app.tirada.nombre)}</h2><button type="button" class="cerrar" data-cerrar aria-label="Cerrar">×</button></div>
    <p class="aviso-estado">${fis ? 'Cuántas cartas sacaste y cómo se llama cada posición.' : 'De 1 a 8 cartas. Los nombres son opcionales; sin nombre, cada carta se lee completa.'}</p>
    <label class="campo"><span>Número de cartas</span><input type="range" min="1" max="8" value="${l.n}" id="libre-n" aria-valuetext="${l.n} cartas"><output id="libre-n-out">${l.n}</output></label>
    <div id="libre-filas">${filas(l.n)}</div>
    ${guardadas.length ? `<h3 style="font-family:var(--titulo);font-size:1rem;margin:1rem 0 .3rem">Mis configuraciones</h3><div class="fila">${guardadas.map((g, i) => `<span class="chip"><button type="button" class="enlace" data-cargar-libre="${i}">${esc(g.nombre)}</button> <button type="button" class="enlace" data-borrar-libre="${i}" aria-label="Borrar ${esc(g.nombre)}">×</button></span>`).join('')}</div>` : ''}
    <div class="fila" style="margin-top:.8rem"><label class="campo" style="flex:1;margin:0"><span>Guardar esta configuración como</span><input id="libre-guardar-nombre" maxlength="40" placeholder="Ej. Consulta antes de la sesión"></label><button type="button" class="boton" data-guardar-libre style="align-self:end">Guardar</button></div>
    <div class="dlg-pie"><button type="button" class="boton boton-principal" data-aplicar-libre>Aplicar</button></div>`);
  const n = $('#libre-n', $('#dlg-general'));
  n.oninput = () => { $('#libre-n-out').textContent = n.value; n.setAttribute('aria-valuetext', `${n.value} cartas`); leerConfigLibre(); $('#libre-filas').innerHTML = filas(+n.value); };
  function leerConfigLibre() {
    raiz.querySelectorAll('[data-nombre]').forEach((x) => { l.nombres[+x.dataset.nombre] = x.value; });
    raiz.querySelectorAll('[data-rol]').forEach((x) => { l.roles[+x.dataset.rol] = x.value; });
    l.n = +n.value;
  }
  app._leerConfigLibre = () => { leerConfigLibre(); return l; };
}

function abrirFisica() {
  const ps = posicionesDe(app.tirada);
  const lista = app.cat.mazo.cartas;
  abrirGeneral(`<div class="dlg-cab"><h2 id="dlg-general-titulo">Mis cartas físicas</h2><button type="button" class="cerrar" data-cerrar aria-label="Cerrar">×</button></div>
    <p class="aviso-estado">Escribe o elige la carta que salió en cada posición y su orientación. No se sortea nada.</p>
    <datalist id="lista-cartas">${lista.map((c) => `<option value="${esc(c.nombre)}">${esc(c.titulo)}</option>`).join('')}</datalist>
    ${ps.map((p, i) => `<div class="fila" style="margin:.4rem 0"><label class="campo" style="flex:1 1 14rem;margin:0"><span>${esc(p.nombre)}</span><input list="lista-cartas" data-fis="${i}" autocomplete="off" placeholder="Nombre de la carta"></label><label class="check" style="align-self:end"><input type="checkbox" data-fis-inv="${i}"> Invertida</label></div>`).join('')}
    <p class="aviso-estado error" id="fis-error" role="alert"></p>
    <div class="dlg-pie"><button type="button" class="boton boton-principal" data-aplicar-fisica>Leer estas cartas</button></div>`);
}
async function aplicarFisica() {
  const ps = posicionesDe(app.tirada);
  const porNombre = new Map(app.cat.mazo.cartas.map((c) => [V.normalizar(c.nombre), c.id]));
  for (const c of app.cat.mazo.cartas) porNombre.set(V.normalizar(c.titulo), c.id);
  const cartas = [];
  for (let i = 0; i < ps.length; i++) {
    const v = V.normalizar(raiz.querySelector(`[data-fis="${i}"]`).value);
    const id = porNombre.get(v);
    if (!id) { $('#fis-error').textContent = `No reconozco la carta de «${ps[i].nombre}».`; return; }
    cartas.push({ id, invertida: raiz.querySelector(`[data-fis-inv="${i}"]`).checked });
  }
  try {
    app.lectura = M.lecturaManual({ tirada: app.tirada.id, posiciones: ps, cartas, pregunta: $('#pregunta').value.trim() });
  } catch (e) { $('#fis-error').textContent = e.message; return; }
  cerrarGeneral();
  app.fase = 'revelando'; guardarEstado();
  mesa.dibujarTablero(ps);
  for (const [i, c] of app.lectura.elegidas.entries()) { await mesa.volarDesdeMazo(i); await mesa.revelar(i, datosCarta(c.id, c.invertida, i)); }
  await todoRevelado();
}

// ---------- Exportar, copiar y voz ----------
function abrirExportar() {
  const g = app.guardada;
  const tienePregunta = !!(g ? g.datos.pregunta : app.lectura?.pregunta);
  abrirGeneral(`<div class="dlg-cab"><h2 id="dlg-general-titulo">Exportar imagen</h2><button type="button" class="cerrar" data-cerrar aria-label="Cerrar">×</button></div>
    <p>Se descarga una imagen de la tirada en tu dispositivo. No se publica en ningún sitio.</p>
    <label class="check"><input type="checkbox" id="exp-pregunta"${tienePregunta ? '' : ' disabled'}> Incluir la pregunta</label>
    <label class="check"><input type="checkbox" id="exp-personaje"${app.personaje || g?.personajeNombre ? '' : ' disabled'}> Incluir el personaje</label>
    <p class="aviso-estado">Las notas nunca se incluyen.</p>
    <div class="dlg-pie"><button type="button" class="boton boton-principal" data-exportar-ok>Descargar PNG</button></div>`);
}
async function exportar() {
  const g = app.guardada;
  const conPregunta = $('#exp-pregunta').checked; const conPj = $('#exp-personaje').checked;
  const datos = g ? g.datos : datosSnapshot();
  const b = $('[data-exportar-ok]'); b.disabled = true; b.textContent = 'Preparando…';
  try {
    const blob = await imagenTirada({
      titulo: datos.tiradaNombre,
      fecha: new Date(g ? g.creada : Date.now()).toLocaleDateString('es-CL', { dateStyle: 'long' }),
      cartas: datos.cartas.filter((c) => !c.aclara).map((c) => ({ ...c, src: srcRuta(c.arte) })),
      pregunta: conPregunta ? datos.pregunta : '', personaje: conPj ? (g ? g.personajeNombre : nombrePersonaje()) : '',
    });
    descargar(blob, `tarot-${datos.tirada}-${new Date().toISOString().slice(0, 10)}.png`);
    cerrarGeneral();
  } catch (e) { tostada('No se pudo crear la imagen: ' + e.message); b.disabled = false; b.textContent = 'Descargar PNG'; }
}
function pararVoz() {
  if ('speechSynthesis' in globalThis) speechSynthesis.cancel();
  raiz.querySelectorAll('[data-accion="escuchar"]').forEach((b) => { b.textContent = 'Escuchar lectura'; b.setAttribute('aria-pressed', 'false'); });
}
function escuchar(boton) {
  if (speechSynthesis.speaking) return pararVoz();
  const u = new SpeechSynthesisUtterance(textoPlano(app.res, app.ampliada));
  u.lang = 'es-ES';
  const voz = speechSynthesis.getVoices().find((v) => v.lang?.startsWith('es'));
  if (voz) u.voice = voz;
  u.rate = 0.98;
  u.onend = u.onerror = () => pararVoz();
  speechSynthesis.speak(u);
  boton.textContent = 'Detener narración'; boton.setAttribute('aria-pressed', 'true');
  tostada('Narración con la voz de tu dispositivo (no es una llamada ni una IA).');
}

// ---------- Guardar en el diario ----------
async function guardarDiario() {
  const est = $('#estado-guardado');
  if (app.guardadaId !== null) return;
  const datos = datosSnapshot();
  est.className = 'aviso-estado'; est.textContent = 'Guardando…';
  try {
    const r = await app.diario.guardar(datos, app.personaje, nombrePersonaje(), '');
    app.guardadaId = r.id; guardarEstado();
    pintarLectura();
    const e2 = $('#estado-guardado'); e2.className = 'aviso-estado ok'; e2.textContent = app.diario.tipo === 'servidor' ? 'Guardada en tu diario privado.' : 'Guardada en el diario de este navegador.';
  } catch (e) { est.className = 'aviso-estado error'; est.textContent = e.message; }
}
async function guardarNotas() {
  const notas = $('#notas').value;
  const id = app.guardada ? app.guardada.id : app.guardadaId;
  const est = $('#estado-guardado');
  try {
    await app.diario.notas(id, notas);
    if (app.guardada) app.guardada.notas = notas; else app.notasPendientes = notas;
    est.className = 'aviso-estado ok'; est.textContent = 'Notas guardadas.';
  } catch (e) { est.className = 'aviso-estado error'; est.textContent = e.message; }
}

// ---------- Nueva lectura ----------
async function nueva() {
  if (!(await puedeDescartar())) return;
  pararVoz();
  await mesa.recoger();
  const t = app.tirada.id === 'dia' ? app.cat.tiradas.tiradas.find((x) => x.id === 'tres-tiempo') : app.tirada;
  limpiarLectura();
  $('#pregunta').value = '';
  app.tirada = t;
  prepararReposo();
}

// ---------- Vistas: tiradas, biblioteca, diario ----------
function cambiarVista(v) {
  raiz.querySelectorAll('.tarot-pestanas button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.vista === v)));
  raiz.querySelectorAll('.vista').forEach((s) => s.classList.toggle('activa', s.id === `vista-${v}`));
  if (v !== 'mesa') pararVoz();
  if (v === 'tiradas') $('#guia').innerHTML = V.htmlGuia(app.cat, app.tirada?.id);
  if (v === 'biblioteca') pintarBiblioteca();
  if (v === 'diario') pintarDiario();
  if (v === 'mesa') { ajustarAlto(); mesa.reajustar(); }
  window.scrollTo({ top: 0 });
}

async function pintarBiblioteca() {
  const cont = $('#biblioteca');
  if (!cont.dataset.listo) { cont.innerHTML = V.htmlBibliotecaMarco(); cont.dataset.listo = '1'; }
  await textos();
  const lista = V.filtrarCartas(app.cat, $('#bib-buscar').value, $('#bib-filtro').value, app.favs);
  $('#bib-rejilla').innerHTML = V.htmlRejilla(lista, srcMini, app.favs);
  $('#bib-vacio').hidden = lista.length > 0;
  app.bibLista = lista.map((c) => c.id);
}

async function pintarDiario() {
  const cont = $('#diario');
  const locales = new P.DiarioLocal();
  cont.innerHTML = V.htmlDiarioMarco({ tipo: app.diario.tipo, sesion: !!app.srv?.usuario, personajes: app.srv?.personajes || [], tiradas: app.cat.tiradas.tiradas, hayLocales: app.diario.tipo === 'servidor' && locales.todasParaSubir().length > 0 });
  await listarDiario();
}
async function listarDiario() {
  const lista = $('#dia-lista'); if (!lista) return;
  try {
    app.diarioCache = await app.diario.listar();
  } catch (e) { lista.innerHTML = `<p class="vacio-msg">${esc(e.message)}</p>`; return; }
  filtrarDiario();
}
function filtrarDiario() {
  const q = V.normalizar($('#dia-buscar')?.value); const ti = $('#dia-tirada')?.value; const pj = $('#dia-personaje')?.value ?? '*'; const fav = $('#dia-fav')?.checked;
  const l = (app.diarioCache || []).filter((x) => (!ti || x.tirada === ti) && (pj === '*' || x.personaje === pj) && (!fav || x.favorita)
    && (!q || V.normalizar([x.pregunta, x.notas, x.tiradaNombre, ...x.cartas.map((c) => c.nombre)].join(' ')).includes(q)));
  $('#dia-lista').innerHTML = V.htmlEntradas(l, srcRuta);
}

async function abrirGuardada(id) {
  if (!(await puedeDescartar())) return;
  let l;
  try { l = await app.diario.ver(id); } catch (e) { return tostada(e.message); }
  if (mesa.tablero.querySelector('.carta')) await mesa.recoger();
  limpiarLectura();
  app.guardada = l;
  app.tirada = app.cat.tiradas.tiradas.find((t) => t.id === l.datos.tirada) || { id: l.datos.tirada, nombre: l.datos.tiradaNombre, posiciones: [] };
  const principales = l.datos.cartas.filter((c) => !c.aclara);
  const posiciones = principales.map((c) => ({ id: c.posicionId, nombre: c.posicion, rol: c.rol, x: c.x, y: c.y, cruzada: c.rot === 90 }));
  app.lectura = { posiciones, elegidas: principales.map((c, i) => ({ id: c.id, invertida: c.invertida, revelada: true, pos: i })), aclaratorias: [], restante: [] };
  app.res = l.datos.interpretacion || interpretar(app.lectura, app.cat.cartas, await textos(), app.tirada); // instantánea: no se recalcula
  app.fase = 'lectura';
  cambiarVista('mesa');
  $('#nombre-tirada').textContent = l.datos.tiradaNombre;
  $('#pregunta').value = l.datos.pregunta || '';
  mesa.dibujarTablero(posiciones);
  principales.forEach((c, i) => mesa.colocar(i, { ...datosCarta(c.id, c.invertida, i, { arte: srcRuta(c.arte) }) }, true));
  for (const c of l.datos.cartas.filter((x) => x.aclara)) {
    const i = principales.findIndex((p) => (p.posicionId || '') === c.aclara || String(principales.indexOf(p)) === c.aclara);
    if (i >= 0) mesa.colocar(i, { ...datosCarta(c.id, c.invertida, i, { arte: srcRuta(c.arte), aclaratoria: true }) }, true);
  }
  raiz.classList.add('leyendo-guardada');
  pintarRapidos();
  await mostrarLectura();
}

// ---------- Personaje ----------
function pintarPersonajes() {
  const sel = $('#sel-personaje');
  const ps = app.srv?.personajes || [];
  if (!app.srv?.usuario) { sel.hidden = true; app.personaje = ''; return; }
  sel.innerHTML = `<option value="">Sin personaje</option>${ps.map((p) => `<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}`;
  app.personaje = ps.some((p) => p.id === app.prefs.personaje) ? app.prefs.personaje : '';
  sel.value = app.personaje;
  sel.hidden = false;
  $('.tarot-cabecera').classList.add('con-personaje');
}

// ---------- Ajustes ----------
function abrirAjustes() {
  const p = app.prefs;
  const op = (k, v, t) => `<label class="check"><input type="radio" name="aj-${k}" value="${v}"${String(p[k]) === String(v) ? ' checked' : ''}> ${t}</label>`;
  abrirGeneral(`<div class="dlg-cab"><h2 id="dlg-general-titulo">Ajustes del Tarot</h2><button type="button" class="cerrar" data-cerrar aria-label="Cerrar">×</button></div>
    <p class="aviso-estado">Se recuerdan en este navegador. Tus preguntas nunca se guardan aquí.</p>
    <div class="opciones-grid">
      <div class="opcion"><span>Mazo</span>${op('mazo', 'completo', 'Completo (78 cartas)')}${op('mazo', 'mayores', 'Solo Arcanos Mayores (22)')}</div>
      <div class="opcion"><span>Orientación</span>${op('invertidas', 'true', 'Con invertidas (50 % cada carta)')}${op('invertidas', 'false', 'Todas al derecho')}</div>
      <div class="opcion"><span>Elección</span>${op('eleccion', 'manual', 'Elijo yo en el abanico')}${op('eleccion', 'auto', 'Al azar desde arriba del mazo')}</div>
      <div class="opcion"><span>Revelación</span>${op('revelar', 'una', 'Una a una, cuando yo toque')}${op('revelar', 'todas', 'Todas al completar la tirada')}</div>
      <div class="opcion"><span>Animación</span>${op('velocidad', 'normal', 'Normal')}${op('velocidad', 'rapida', 'Rápida')}${op('velocidad', 'reducida', 'Sin movimiento')}</div>
      <div class="opcion"><span>Sonido</span><label class="check"><input type="checkbox" id="aj-sonido"${p.sonido ? ' checked' : ''}> Efectos de la mesa</label>
        <label class="campo"><span>Volumen</span><input type="range" id="aj-volumen" min="0" max="1" step="0.05" value="${p.volumen}"></label>
        <p class="aviso-estado">Efectos breves creados en el navegador. No afectan a la música del Hub.</p></div>
    </div>
    <h3 style="font-family:var(--titulo);font-size:1rem;margin:1rem 0 .3rem">Datos de este navegador</h3>
    <p class="aviso-estado">Favoritas: ${app.favs.size} · Ilustraciones alternativas elegidas: ${Object.keys(app.artes).length}</p>
    <button type="button" class="boton boton-peligro" data-borrar-locales>Borrar preferencias y favoritas de este navegador</button>
    <div class="dlg-pie"><button type="button" class="boton boton-principal" data-cerrar>Listo</button></div>`);
  const dlg = $('#dlg-general');
  dlg.querySelectorAll('input[type=radio]').forEach((r) => { r.onchange = () => {
    const k = r.name.slice(3);
    const bloqueado = (k === 'mazo' || k === 'invertidas') && app.lectura?.barajado && app.fase !== 'reposo';
    if (bloqueado) { tostada('Se aplicará en la próxima lectura.'); }
    app.prefs[k] = k === 'invertidas' ? r.value === 'true' : r.value;
    if (k === 'velocidad') { P.marcarVelocidadElegida(); mesa.setVelocidad(r.value); }
    P.guardarPrefs(app.prefs); pintarRapidos();
    if (k === 'mazo' && app.fase === 'reposo') prepararReposo();
  }; });
  $('#aj-sonido', dlg).onchange = (e) => { app.prefs.sonido = e.target.checked; P.guardarPrefs(app.prefs); aplicarSonido(); };
  $('#aj-volumen', dlg).oninput = (e) => { app.prefs.volumen = +e.target.value; P.guardarPrefs(app.prefs); aplicarSonido(); };
}
function aplicarSonido() {
  configurarSonido(app.prefs.sonido, app.prefs.volumen);
  $('#btn-sonido').setAttribute('aria-pressed', String(!!app.prefs.sonido));
  $('#btn-sonido').title = app.prefs.sonido ? 'Sonido activado (pulsa para silenciar)' : 'Sonido desactivado (pulsa para activar)';
}

// ---------- Alto de la mesa: que quepa entera en la primera pantalla ----------
function ajustarAlto() {
  if (raiz.classList.contains('presentacion')) return;
  const m = $('#mesa');
  if (!m.offsetParent) return; // la mesa no está visible (otra pestaña)
  const arriba = m.getBoundingClientRect().top + window.scrollY;
  const barra = document.querySelector('.favor-tabbar');
  const abajo = barra && getComputedStyle(barra).position === 'fixed' ? barra.getBoundingClientRect().height : 0;
  const minimo = window.innerHeight < 720 ? 360 : 430;
  const pie = parseFloat(getComputedStyle(raiz).paddingBottom) || 0;
  const alto = Math.round(Math.max(minimo, Math.min(900, window.innerHeight - arriba - abajo - pie - 10)));
  raiz.style.setProperty('--alto-mesa', alto + 'px');
}

// ---------- Presentación ----------
function presentacion(on) {
  raiz.classList.toggle('presentacion', on);
  document.body.classList.toggle('tarot-presentando', on);
  setTimeout(() => mesa.reajustar(), 50);
}

// ---------- Eventos ----------
function instalarEventos() {
  raiz.addEventListener('click', async (e) => {
    const b = e.target.closest('button, [data-cerrar]');
    if (!b || !raiz.contains(b)) return;
    const d = b.dataset;
    if (d.vista) return cambiarVista(d.vista);
    if (d.pref) return ciclarPref(d.pref);
    if (d.cerrar !== undefined) { const dlg = b.closest('dialog'); if (dlg?.id === 'dlg-carta') return cerrarFicha(); return dlg?.close(); }
    if (d.mesa) {
      switch (d.mesa) {
        case 'barajar': return comenzar();
        case 'saltar': return mesa.saltar();
        case 'deshacer': return deshacer();
        case 'al-azar': return elegirDesdeAbanico(Math.floor(crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * app.lectura.restante.length));
        case 'revelar-todas': return revelarTodas();
        case 'ver-lectura': $('#lectura').scrollIntoView({ behavior: mesa.reducida ? 'auto' : 'smooth', block: 'start' }); return $('#lectura h2')?.focus?.();
        case 'aclaratoria': return pedirAclaratoria();
        case 'nueva': return nueva();
        case 'presentacion': return presentacion(!raiz.classList.contains('presentacion'));
        case 'config-libre': return abrirConfigLibre();
        case 'fisica': return abrirFisica();
      }
    }
    if (d.usar) { if (await seleccionarTirada(d.usar)) { cambiarVista('mesa'); if (['libre', 'mesa', 'fisica'].includes(d.usar)) abrirConfigLibre(); } return; }
    if (d.accion) {
      switch (d.accion) {
        case 'guardar': return guardarDiario();
        case 'exportar': return abrirExportar();
        case 'escuchar': return escuchar(b);
        case 'copiar': try { await navigator.clipboard.writeText(textoPlano(app.res, app.ampliada)); tostada('Texto copiado.'); } catch { tostada('No se pudo copiar.'); } return;
        case 'nueva': return nueva();
        case 'guardar-notas': return guardarNotas();
        case 'favorita': { const g = app.guardada; await app.diario.favorita(g.id, !g.favorita); g.favorita = !g.favorita; return pintarLectura(); }
        case 'borrar': if (await confirmar('¿Borrar esta lectura del diario? No se puede deshacer.', 'Borrar')) { await app.diario.borrar(app.guardada.id); app.guardada = null; await nuevaTrasBorrar(); } return;
        case 'volver-diario': return cambiarVista('diario');
      }
    }
    if (d.ampliada !== undefined) { app.ampliada = d.ampliada === '1'; return pintarLectura(); }
    if (d.fiel !== undefined) { app.lectura.fiel = +d.fiel; guardarEstado(); return mostrarLectura(); }
    if (d.oraculo) return oraculo(d.oraculo);
    if (d.ficha) return abrirFicha(d.ficha, { sinZoom: true });
    if (d.carta) return abrirFicha(d.carta, {});
    if (d.orientar !== undefined && fichaActual) { fichaActual.invertida = !fichaActual.invertida; return refrescarFicha(); }
    if (d.fav !== undefined && fichaActual) { app.favs.has(fichaActual.id) ? app.favs.delete(fichaActual.id) : app.favs.add(fichaActual.id); P.guardarFavoritos(app.favs); refrescarFicha(); if ($('#vista-biblioteca').classList.contains('activa')) pintarBiblioteca(); return; }
    if (d.arte !== undefined && fichaActual) { if (d.arte) app.artes[fichaActual.id] = d.arte; else delete app.artes[fichaActual.id]; P.guardarArtes(app.artes); tostada(d.arte ? 'Usarás la ilustración alternativa.' : 'Restaurada la ilustración predeterminada.'); refrescarFicha(); if ($('#vista-biblioteca').classList.contains('activa')) pintarBiblioteca(); return; }
    if (d.comparar !== undefined && fichaActual) return comparar(fichaActual.id);
    if (d.nav && fichaActual) { const l = app.bibLista?.length ? app.bibLista : app.cat.mazo.cartas.map((c) => c.id); const i = l.indexOf(fichaActual.id); const id = l[(i + +d.nav + l.length) % l.length]; return abrirFicha(id, {}); }
    if (d.navpos && fichaActual) { const n = app.lectura.posiciones.length; const p = (fichaActual.pos + +d.navpos + n) % n; return abrirDetalleSinZoom(p); }
    if (d.volverMesa !== undefined) return cerrarFicha();
    if (d.aclarar) return aclarar(+d.aclarar);
    if (d.aplicarLibre !== undefined) { app.libre = app._leerConfigLibre(); cerrarGeneral(); return prepararReposo(); }
    if (d.guardarLibre !== undefined) { const nom = $('#libre-guardar-nombre').value.trim(); if (!nom) return tostada('Ponle un nombre.'); const l = app._leerConfigLibre(); const lista = P.configsLibres().filter((x) => x.nombre !== nom); lista.unshift({ nombre: nom, n: l.n, nombres: l.nombres.slice(0, l.n), roles: l.roles.slice(0, l.n) }); P.guardarConfigsLibres(lista); tostada('Configuración guardada.'); return abrirConfigLibre(); }
    if (d.cargarLibre !== undefined) { const g = P.configsLibres()[+d.cargarLibre]; app.libre = { n: g.n, nombres: g.nombres.slice(), roles: (g.roles || []).slice() }; cerrarGeneral(); return prepararReposo(); }
    if (d.borrarLibre !== undefined) { const l = P.configsLibres(); l.splice(+d.borrarLibre, 1); P.guardarConfigsLibres(l); return abrirConfigLibre(); }
    if (d.aplicarFisica !== undefined) return aplicarFisica();
    if (d.exportarOk !== undefined) return exportar();
    if (d.abrir) return abrirGuardada(+d.abrir);
    if (d.favDia) { const it = app.diarioCache.find((x) => x.id === +d.favDia); await app.diario.favorita(it.id, !it.favorita); it.favorita = !it.favorita; return filtrarDiario(); }
    if (d.borrar) { if (await confirmar('¿Borrar esta lectura del diario? No se puede deshacer.', 'Borrar')) { await app.diario.borrar(+d.borrar); await listarDiario(); } return; }
    if (d.exportarDiario !== undefined) { const blob = new Blob([JSON.stringify(new P.DiarioLocal().exportar(), null, 1)], { type: 'application/json' }); return descargar(blob, `diario-tarot-${P.hoyBonfyr()}.json`); }
    if (d.subirLocales !== undefined) return subirLocales();
    if (d.borrarLocales !== undefined) { if (await confirmar('Se borrarán preferencias, favoritas e ilustraciones elegidas de este navegador. El diario no se toca.', 'Borrar')) { for (const k of ['prefs', 'favoritos', 'arte', 'libres', 'prefs-velocidad-elegida']) localStorage.removeItem('bonfyr-tarot:' + k); location.reload(); } return; }
    if (b.id === 'btn-tirada') return cambiarVista('tiradas');
    if (b.id === 'btn-ajustes') return abrirAjustes();
    if (b.id === 'btn-sonido') { app.prefs.sonido = !app.prefs.sonido; P.guardarPrefs(app.prefs); aplicarSonido(); return; }
    if (b.id === 'btn-cortar') return cortar(+$('#canto').value);
    if (b.id === 'btn-sin-cortar') return cortar(0);
    if (b.id === 'mazo' && app.fase === 'reposo' && !app.tirada.manual) return comenzar();
  });
  raiz.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.id === 'sel-personaje') {
      if (app.fase !== 'reposo' && app.tirada.id === 'dia' && !(await puedeDescartar())) { t.value = app.personaje; return; }
      app.personaje = t.value; app.prefs.personaje = t.value; P.guardarPrefs(app.prefs);
      if (app.tirada.id === 'dia') await seleccionarTirada('dia', { sinConfirmar: true }); else guardarEstado();
    }
    if (t.id === 'bib-filtro') pintarBiblioteca();
    if (['dia-tirada', 'dia-personaje', 'dia-fav'].includes(t.id)) filtrarDiario();
    if (t.matches('[data-importar-diario]')) {
      try { const n = new P.DiarioLocal().importar(JSON.parse(await t.files[0].text())); tostada(`${n} lecturas importadas.`); listarDiario(); } catch (err) { tostada(err.message); }
    }
  });
  raiz.addEventListener('input', (e) => {
    if (e.target.id === 'bib-buscar') { clearTimeout(app._tb); app._tb = setTimeout(pintarBiblioteca, 120); }
    if (e.target.id === 'dia-buscar') filtrarDiario();
    if (e.target.id === 'pregunta' && app.lectura && !app.guardada) {
      // Preguntar después no cambia las cartas: solo se anota.
      app.lectura.pregunta = e.target.value.trim(); guardarEstado();
      if (app.fase === 'lectura') { clearTimeout(app._tp); app._tp = setTimeout(() => { const m = $('.pregunta-mostrada'); if (m) { m.textContent = app.lectura.pregunta ? `«${app.lectura.pregunta}»` : ''; m.hidden = !app.lectura.pregunta; } }, 300); }
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && raiz.classList.contains('presentacion') && !document.querySelector('dialog[open]')) presentacion(false);
  });
  $('#dlg-carta').addEventListener('cancel', (e) => { e.preventDefault(); cerrarFicha(); });
  $('#dlg-carta').addEventListener('click', (e) => { if (e.target.id === 'dlg-carta') cerrarFicha(); });
  $('#dlg-general').addEventListener('click', (e) => { if (e.target.id === 'dlg-general') cerrarGeneral(); });
  window.addEventListener('pagehide', pararVoz);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pararVoz(); });
  window.addEventListener('hashchange', () => {
    const id = location.hash.slice(1);
    if (id && id !== app.tirada?.id && app.cat.tiradas.tiradas.some((t) => t.id === id)) seleccionarTirada(id);
  });
}

async function abrirDetalleSinZoom(p) {
  fichaActual = null;
  const dlg = $('#dlg-carta');
  if (dlg.open) dlg.close();
  await abrirDetalle(p);
}
async function refrescarFicha() {
  const f = fichaActual; if (!f) return;
  await abrirFicha(f.id, { ...f, sinZoom: true });
}
function comparar(id) {
  const c = carta(id); const alt = app.cat.alternativas.get(id);
  $('#dlg-carta-cuerpo').insertAdjacentHTML('beforeend', `<div class="sintesis"><h3>Comparar ilustraciones</h3><div class="comparar"><figure><img src="${esc(srcRuta(c.imagen))}" alt="${esc(c.nombre)}, ilustración predeterminada" loading="lazy"><figcaption>Predeterminada</figcaption></figure><figure><img src="${esc(srcRuta(alt.imagen))}" alt="${esc(c.nombre)}, ilustración alternativa" loading="lazy"><figcaption>Alternativa</figcaption></figure></div></div>`);
}
function oraculo(id) {
  const chat = $('#oraculo-chat');
  if (id === 'relacion') { $('#oraculo-dos').hidden = false; return; }
  const extra = id === 'relacion-ok' ? { a: +$('#or-a').value, b: +$('#or-b').value } : {};
  const pid = id === 'relacion-ok' ? 'relacion' : id;
  const pregunta = raiz.querySelector(`[data-oraculo="${pid}"]`)?.textContent || '';
  const r = responder(pid, app.res, app.cat.cartas, extra);
  chat.insertAdjacentHTML('beforeend', `<div class="burbuja yo">${esc(pregunta)}</div><div class="burbuja oraculo-r">${esc(r.texto)}${r.cartas.length ? `<span class="apoyo" style="display:block;font-family:var(--ui);font-size:.76rem;color:var(--texto-2)">Cartas: ${r.cartas.map(esc).join(', ')}</span>` : ''}</div>`);
  chat.lastElementChild.scrollIntoView({ block: 'nearest', behavior: mesa.reducida ? 'auto' : 'smooth' });
}
async function nuevaTrasBorrar() {
  await mesa.recoger();
  limpiarLectura();
  app.tirada = app.cat.tiradas.tiradas.find((x) => x.id === 'tres-tiempo');
  $('#pregunta').value = '';
  prepararReposo();
  cambiarVista('diario');
}
async function subirLocales() {
  const loc = new P.DiarioLocal();
  const l = loc.todasParaSubir();
  if (!(await confirmar(`Se copiarán ${l.length} lecturas de este navegador a tu cuenta (quedan privadas). Después se borrarán de este navegador.`, 'Pasar a mi cuenta'))) return;
  try { const n = await app.diario.importar(l); loc.vaciarLecturas(); tostada(`${n} lecturas pasadas a tu cuenta.`); pintarDiario(); } catch (e) { tostada(e.message); }
}

// ---------- Recuperar una tirada tras recargar ----------
async function recuperar(guardado) {
  try {
    const l = M.restaurar(guardado.lectura);
    const t = app.cat.tiradas.tiradas.find((x) => x.id === guardado.tirada);
    if (!t) return false;
    app.tirada = t; app.libre = guardado.libre || app.libre; app.lectura = l; app.guardadaId = guardado.guardadaId ?? null;
    if (guardado.personaje && app.srv?.personajes?.some((p) => p.id === guardado.personaje)) { app.personaje = guardado.personaje; $('#sel-personaje').value = guardado.personaje; }
    $('#nombre-tirada').textContent = t.nombre;
    $('#pregunta').value = l.pregunta || '';
    mesa.dibujarTablero(l.posiciones);
    const total = idsDelMazo().length;
    mesa.actualizarMazo(l.restante.length, Math.max(total, l.restante.length));
    l.elegidas.forEach((c, i) => mesa.colocar(i, datosCarta(c.id, c.invertida, i), c.revelada));
    l.aclaratorias.forEach((a) => mesa.colocar(a.para, datosCarta(a.id, a.invertida, a.para, { aclaratoria: true }), a.revelada));
    pintarRapidos();
    const fase = guardado.fase;
    tostada('Se recuperó la tirada que tenías a medias.');
    if (fase === 'barajando' || fase === 'corte') { app.fase = 'corte'; mostrarCorte(); return true; }
    if (!M.completa(l)) { app.fase = 'eligiendo'; await empezarEleccion(); return true; }
    if (!M.todasReveladas(l)) { app.fase = 'revelando'; await tiradaCompleta(); return true; }
    app.fase = 'lectura';
    await mostrarLectura();
    return true;
  } catch (e) { console.warn('No se pudo recuperar la tirada', e); P.borrarEnCurso(); return false; }
}

// ---------- Inicio ----------
async function iniciar() {
  mesa = new Mesa(raiz, {
    onElegir: (i) => elegirDesdeAbanico(i),
    onAbrir: (pos, aclara) => {
      if (app.fase === 'eligiendo' || app.fase === 'barajando' || app.fase === 'corte') return;
      if (app.guardada) return abrirDetalle(pos, aclara);
      return revelarPos(pos, aclara);
    },
  });
  app.mesa = mesa;
  mesa.setVelocidad(app.prefs.velocidad);
  aplicarSonido();
  instalarEventos();
  ajustarAlto();
  window.addEventListener('resize', () => { clearTimeout(app._ra); app._ra = setTimeout(ajustarAlto, 120); });
  // Lo que está encima de la mesa cambia de alto al cargar fuentes, chips o el personaje.
  const ro = new ResizeObserver(() => { cancelAnimationFrame(app._rAlto); app._rAlto = requestAnimationFrame(ajustarAlto); });
  for (const el of [document.querySelector('.favor-bar'), $('.tarot-cabecera'), $('.mesa-barra')]) if (el) ro.observe(el);
  try {
    const [mazo, tiradas] = await Promise.all([json('mazo'), json('tiradas')]);
    app.cat = { mazo, tiradas, cartas: new Map(mazo.cartas.map((c) => [c.id, c])), alternativas: new Map(mazo.alternativas.map((a) => [a.variante_de, a])), textos: null };
  } catch (e) {
    $('#carga-mesa').textContent = `No se pudo cargar el mazo: ${e.message}. Recarga la página.`;
    return;
  }
  const srv = new P.Servidor(BASE);
  app.srv = srv;
  await srv.iniciar();
  if (srv.hoy) app.hoy = srv.hoy;
  app.diario = srv.usuario ? new P.DiarioServidor(srv) : new P.DiarioLocal();
  pintarPersonajes();
  $('#carga-mesa').remove();
  ajustarAlto();
  const enCurso = P.leerEnCurso();
  const conEnlace = !!location.hash.slice(1);
  const inicial = location.hash.slice(1) || 'tres-tiempo';
  const recuperada = !!(enCurso && await recuperar(enCurso));
  if (!recuperada) await seleccionarTirada(inicial, { sinConfirmar: true });
  mesa.entrada();
  // Sin enlace a una tirada ni lectura a medias, se empieza eligiendo el tipo de tirada.
  if (!recuperada && !conEnlace) cambiarVista('tiradas');
  // Precarga en reposo del texto de las cartas (no de las imágenes).
  (window.requestIdleCallback || ((f) => setTimeout(f, 1500)))(() => textos().catch(() => {}));
}

iniciar();
export { app, citar };
