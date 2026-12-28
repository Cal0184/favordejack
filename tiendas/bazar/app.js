/*
 * El Bazar de Scrachy · catálogo y lista de expedición.
 *
 * Datos: <script id="bazarData"> (productos, categorías, frases) y
 * <script id="favorCompra"> (personajes con su saldo, CSRF, descuento; lo da
 * favor_tienda_client() como en las demás tiendas).
 *
 * La lista se guarda en este navegador, una por personaje
 * (favor:bazar:lista:<id>). Al pagar se manda el total que se ve («esperado») y
 * un «token»: el servidor no cobra dos veces la misma confirmación aunque se
 * reintente, y si el precio cambió pide confirmar otra vez (tiendas/bazar/api.php).
 */
(() => {
'use strict';

const $ = (sel, root = document) => root.querySelector(sel);
const leer = id => { try { return JSON.parse(document.getElementById(id)?.textContent || '{}') || {}; } catch (_) { return {}; } };
const datos = leer('bazarData');
const cfg = leer('favorCompra');
const API = datos.api || 'api.php';
const MAX = 50;
const CLAVE_COMPRADOR = 'favor:comprador';
const CLAVE_RECIBO = 'favor:bazar:recibo';
const CLAVE_PENDIENTE = 'favor:bazar:pendiente';
const movimientoReducido = matchMedia('(prefers-reduced-motion: reduce)');

let productos = Array.isArray(datos.productos) ? datos.productos : [];
let porId = new Map(productos.map(p => [p.id, p]));
let compradores = Array.isArray(cfg.buyers) ? cfg.buyers : [];
let personaje = '';
/** Lista actual: [{id, qty, precio}] (precio = cobre que se vio al añadir). */
let lista = [];
let avisos = [];
let enviando = false;
let pendiente = null;
let usarDescuento = false;
let vaciarArmado = 0;
const filtro = { q: '', cat: '', pmin: null, pmax: null, wmax: null, orden: '' };

/* ---------- utilidades ---------- */
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const norm = v => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function monedas(c) {
  c = Math.max(0, Math.round(Number(c) || 0));
  const po = Math.floor(c / 100), pl = Math.floor(c % 100 / 10), pc = c % 10, partes = [];
  if (po) partes.push(`${po.toLocaleString('es-CL')} po`);
  if (pl) partes.push(`${pl} pl`);
  if (pc) partes.push(`${pc} pc`);
  return partes.join(' ') || '0 po';
}
const num = x => Number(x).toLocaleString('es-CL', { maximumFractionDigits: 2 });
function textoPeso(p) {
  if (p.peso === null || p.peso === undefined) return 'peso sin dato';
  if (p.peso === 0) return 'peso despreciable';
  return `${num(p.peso)} lb` + (p.pesoParcial ? ' + sin dato' : '');
}
const imagen = p => p.image || p.fallback || 'assets/iconos/comunes.svg';
function anunciar(texto) { const a = $('#anuncio'); if (a) { a.textContent = ''; setTimeout(() => { a.textContent = texto; }, 30); } }
function guardar(clave, valor) { try { localStorage.setItem(clave, JSON.stringify(valor)); } catch (_) {} }
function cargar(clave, porDefecto) { try { const v = JSON.parse(localStorage.getItem(clave) || 'null'); return v ?? porDefecto; } catch (_) { return porDefecto; } }
function token() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const a = new Uint8Array(16); crypto.getRandomValues(a);
  return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
}
function pulso(el) {
  if (!el || movimientoReducido.matches) return;
  el.classList.remove('pulso'); void el.offsetWidth; el.classList.add('pulso');
}

/* ---------- personaje y lista ---------- */
const claveLista = () => `favor:bazar:lista:${personaje || 'invitado'}`;
const comprador = () => compradores.find(b => b.id === personaje) || null;

function elegirInicial() {
  let id = '';
  try { id = localStorage.getItem(CLAVE_COMPRADOR) || ''; } catch (_) {}
  if (compradores.some(b => b.id === id)) return id;
  return compradores.length ? compradores[0].id : '';
}

/** Quita lo que ya no se vende y actualiza precios; devuelve avisos para el jugador. */
function revalidar() {
  const notas = [];
  const limpia = [];
  for (const l of lista) {
    const p = porId.get(l.id);
    const qty = Number.isInteger(l.qty) ? Math.min(MAX, l.qty) : 0;
    if (!p) { notas.push('Quité de la lista algo que el bazar ya no vende.'); continue; }
    if (qty < 1) continue;
    if (Number.isInteger(l.precio) && l.precio !== p.copper) notas.push(`${p.name} cambió de precio: antes ${monedas(l.precio)}, ahora ${monedas(p.copper)}.`);
    limpia.push({ id: p.id, qty, precio: p.copper });
  }
  lista = limpia;
  return notas;
}

function cambiarPersonaje(id) {
  guardar(claveLista(), lista);
  personaje = id;
  try { localStorage.setItem(CLAVE_COMPRADOR, id); } catch (_) {}
  lista = cargar(claveLista(), []);
  if (!Array.isArray(lista)) lista = [];
  avisos = revalidar();
  usarDescuento = false;
  guardar(claveLista(), lista);
  pintarTodo();
  const b = comprador();
  if (b) anunciar(`Ahora compras con ${b.name}. Su lista tiene ${lista.length} ${lista.length === 1 ? 'línea' : 'líneas'}.`);
}

function cantidad(id) { return lista.find(l => l.id === id)?.qty || 0; }

function poner(id, qty, origen) {
  const p = porId.get(id);
  if (!p) return;
  qty = Math.max(0, Math.min(MAX, Math.floor(Number(qty) || 0)));
  const i = lista.findIndex(l => l.id === id);
  if (qty === 0) { if (i >= 0) lista.splice(i, 1); }
  else if (i >= 0) { lista[i].qty = qty; lista[i].precio = p.copper; }
  else lista.push({ id, qty, precio: p.copper });
  avisos = [];
  vaciarArmado = 0;
  guardar(claveLista(), lista);
  pintarControl(id);
  pintarLista();
  if (origen) pulso(origen);
  pulso($('#barra-total'));
  pulso($('#totales .total dd'));
  anunciar(qty ? `${p.name}: ${qty} en la lista.` : `${p.name} fuera de la lista.`);
}

/** Líneas con precio, subtotal y peso, en el mismo orden en que se mandan al servidor. */
function lineas() {
  return lista.map(l => {
    const p = porId.get(l.id);
    const peso = p.peso === null || p.peso === undefined ? null : p.peso * l.qty;
    return { p, qty: l.qty, unit: p.copper, sub: p.copper * l.qty, peso };
  });
}

function totales() {
  const ls = lineas();
  const sub = ls.reduce((s, l) => s + l.sub, 0);
  let off = 0, top = null;
  const b = comprador();
  if (usarDescuento && cfg.discount && b?.discount && ls.length) {
    top = ls[0];
    for (const l of ls) if (l.unit > top.unit) top = l;
    off = Math.round(top.unit * cfg.discount.percent / 100);
  }
  const conocido = ls.reduce((s, l) => s + (l.peso || 0), 0);
  const parcial = ls.some(l => l.peso === null || l.p.pesoParcial);
  const sinDato = [...new Set(ls.flatMap(l => l.peso === null ? [l.p.name] : (l.p.sinPeso || [])))];
  const total = sub - off;
  return { ls, sub, off, top, total, peso: conocido, parcial, sinDato, saldo: b ? b.copper : null, queda: b ? b.copper - total : null };
}

/** Lo que entra al Inventario (paquetes → contenido; lotes → piezas), junto por nombre. */
function entregas() {
  const m = new Map();
  const sumar = (nombre, n) => m.set(nombre, (m.get(nombre) || 0) + n);
  for (const { p, qty } of lineas()) {
    if (Array.isArray(p.contenido)) p.contenido.forEach(c => sumar(c.nombre, c.cantidad * qty));
    else if (p.entrega?.nombre) sumar(p.entrega.nombre, (p.entrega.cantidad || 1) * qty);
    else sumar(p.name, qty);
  }
  return [...m].map(([nombre, n]) => ({ nombre, n }));
}

/* ---------- catálogo ---------- */
function coincide(p, palabras) {
  if (!palabras.length) return true;
  const texto = p._busca || (p._busca = norm([p.name, p.en, ...(p.alias || []), p.category, p.unidad].join(' ')));
  return palabras.every(w => texto.includes(w));
}

function filtrar() {
  const palabras = norm(filtro.q).split(/\s+/).filter(Boolean);
  const porTexto = productos.filter(p => coincide(p, palabras));
  let out = porTexto.filter(p => !filtro.cat || p.cat === filtro.cat);
  if (filtro.pmin !== null) out = out.filter(p => p.copper >= filtro.pmin);
  if (filtro.pmax !== null) out = out.filter(p => p.copper <= filtro.pmax);
  if (filtro.wmax !== null) out = out.filter(p => p.peso !== null && p.peso !== undefined && p.peso <= filtro.wmax);
  const o = filtro.orden;
  const pesoOrden = p => (p.peso === null || p.peso === undefined ? Infinity : p.peso);
  if (o === 'nombre') out = [...out].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  else if (o === 'precio') out = [...out].sort((a, b) => a.copper - b.copper);
  else if (o === '-precio') out = [...out].sort((a, b) => b.copper - a.copper);
  else if (o === 'peso') out = [...out].sort((a, b) => pesoOrden(a) - pesoOrden(b));
  else if (o === '-peso') out = [...out].sort((a, b) => (pesoOrden(b) === Infinity ? -1 : pesoOrden(b)) - (pesoOrden(a) === Infinity ? -1 : pesoOrden(a)));
  return { out, porTexto };
}

const hayFiltros = () => !!(filtro.q || filtro.cat || filtro.pmin !== null || filtro.pmax !== null || filtro.wmax !== null || filtro.orden);

function pintarChips(porTexto) {
  const cats = datos.categorias || {};
  const cuenta = {};
  porTexto.forEach(p => { cuenta[p.cat] = (cuenta[p.cat] || 0) + 1; });
  const chip = (clave, nombre, n) => `<button type="button" class="chip" data-cat="${esc(clave)}" aria-pressed="${filtro.cat === clave}"${n || filtro.cat === clave ? '' : ' disabled'}><img src="assets/iconos/${esc(clave || 'paquetes')}.svg" alt="" width="18" height="18">${esc(nombre)} <span>${n}</span></button>`;
  $('#chips').innerHTML = `<button type="button" class="chip" data-cat="" aria-pressed="${filtro.cat === ''}">Todo <span>${porTexto.length}</span></button>`
    + Object.entries(cats).map(([k, v]) => chip(k, v, cuenta[k] || 0)).join('');
}

function controlHtml(p) {
  const n = cantidad(p.id);
  if (!n) return `<button type="button" class="anadir" data-add="${esc(p.id)}" aria-label="Añadir ${esc(p.name)} a la lista">Añadir</button>`;
  return `<div class="paso" role="group" aria-label="Cantidad de ${esc(p.name)}">
    <button type="button" data-menos="${esc(p.id)}" aria-label="Una menos de ${esc(p.name)}">−</button>
    <input type="number" inputmode="numeric" min="0" max="${MAX}" step="1" value="${n}" data-qty="${esc(p.id)}" aria-label="Cantidad de ${esc(p.name)}">
    <button type="button" data-mas="${esc(p.id)}" aria-label="Una más de ${esc(p.name)}"${n >= MAX ? ' disabled' : ''}>+</button>
  </div>`;
}

function filaHtml(p) {
  const meta = p.cat === 'paquetes'
    ? `${p.contenido.length} cosas · ${textoPeso(p)}`
    : `${esc(p.unidad)} · ${textoPeso(p)}`;
  return `<article class="art${cantidad(p.id) ? ' en-lista' : ''}" data-id="${esc(p.id)}">
   <button type="button" class="art-abrir" data-ficha="${esc(p.id)}" aria-haspopup="dialog">
    <span class="art-img"><img src="${esc(imagen(p))}" alt="" loading="lazy" decoding="async" width="44" height="44"></span>
    <span class="art-texto"><span class="art-nombre">${esc(p.name)}</span><span class="art-meta">${meta}</span><span class="art-en" lang="en">${esc(p.en)}</span></span>
   </button>
   <span class="art-precio">${esc(monedas(p.copper))}</span>
   <div class="art-cantidad">${controlHtml(p)}</div>
  </article>`;
}

function pintarCatalogo() {
  const caja = $('#lista');
  if (!productos.length) {
    $('#chips').innerHTML = '';
    $('#resultado').textContent = '';
    caja.innerHTML = `<div class="vacio error" role="alert"><p><strong>${esc(datos.error || 'No pude cargar el catálogo del bazar.')}</strong></p><p>No es tu búsqueda: el catálogo no llegó. Vuelve a intentarlo en un momento.</p><button type="button" class="boton-principal" id="reintentar">Reintentar</button></div>`;
    return;
  }
  const { out, porTexto } = filtrar();
  pintarChips(porTexto);
  const n = out.length;
  $('#resultado').textContent = `${n} ${n === 1 ? 'mercancía' : 'mercancías'}` + (filtro.q ? ` para «${filtro.q}»` : '') + (filtro.cat ? ` en ${datos.categorias[filtro.cat]}` : '');
  $('#limpiar').hidden = !hayFiltros();
  if (!n) {
    caja.innerHTML = `<div class="vacio"><p><strong>${esc(datos.mercader || 'El mercader')} rebusca en las estanterías… y nada.</strong></p><p>${filtro.q ? `Ninguna mercancía coincide con «${esc(filtro.q)}»` : 'Ninguna mercancía cumple esos filtros'}. Prueba con otra palabra (en español o en inglés) o limpia los filtros.</p><button type="button" class="boton-texto" data-limpiar>Limpiar filtros</button></div>`;
    return;
  }
  // Agrupado por categoría cuando se mira «como en el mostrador».
  if (!filtro.orden) {
    const grupos = new Map();
    out.forEach(p => { if (!grupos.has(p.cat)) grupos.set(p.cat, []); grupos.get(p.cat).push(p); });
    caja.innerHTML = [...grupos].map(([cat, ps]) => `<section class="grupo" aria-labelledby="g-${esc(cat)}"><h3 id="g-${esc(cat)}"><img src="assets/iconos/${esc(cat)}.svg" alt="" width="22" height="22">${esc(datos.categorias[cat] || cat)}</h3>${ps.map(filaHtml).join('')}</section>`).join('');
  } else {
    caja.innerHTML = out.map(filaHtml).join('');
  }
}

function pintarControl(id) {
  const fila = document.querySelector(`.art[data-id="${CSS.escape(id)}"]`);
  const p = porId.get(id);
  if (fila && p) {
    const activo = document.activeElement;
    const enfoque = activo && fila.contains(activo) ? (activo.dataset.add ? 'mas' : activo.dataset.menos ? 'menos' : activo.dataset.mas ? 'mas' : 'qty') : '';
    fila.querySelector('.art-cantidad').innerHTML = controlHtml(p);
    fila.classList.toggle('en-lista', cantidad(id) > 0);
    if (enfoque) (fila.querySelector(`[data-${enfoque}]`) || fila.querySelector('[data-add]') || fila.querySelector('[data-qty]'))?.focus();
  }
  if ($('#ficha').open && $('#ficha').dataset.id === id) pintarControlFicha(p);
}

/* ---------- lista de expedición ---------- */
function pintarQuien() {
  const caja = $('#quien');
  if (!cfg.user) {
    caja.innerHTML = `<p>Tu lista se guarda en este navegador. <a href="${esc(cfg.login)}">Inicia sesión</a> para pagar con tu personaje.</p>`;
    return;
  }
  if (!compradores.length) {
    caja.innerHTML = '<p>No tienes personajes activos para comprar. Pídeselo al DM.</p>';
    return;
  }
  const b = comprador();
  const opciones = compradores.map(c => `<option value="${esc(c.id)}"${c.id === personaje ? ' selected' : ''}>${esc(c.name)}${cfg.buyers.some(x => x.playerName !== c.playerName) ? ` (${esc(c.playerName)})` : ''}</option>`).join('');
  caja.innerHTML = `<label class="quien-elegir"><span>Compra</span>${compradores.length > 1 ? `<select id="personaje">${opciones}</select>` : `<strong>${esc(b?.name || '')}</strong>`}</label>
    <p class="quien-saldo">Saldo en la Banca: <strong>${esc(monedas(b?.copper || 0))}</strong></p>`;
}

function pintarLista() {
  const t = totales();
  const caja = $('#lineas');
  caja.innerHTML = t.ls.length
    ? `<ul>${t.ls.map(({ p, qty, sub }) => `<li class="linea" data-id="${esc(p.id)}">
        <div class="linea-nombre"><button type="button" class="linea-abrir" data-ficha="${esc(p.id)}">${esc(p.name)}</button><small>${esc(monedas(p.copper))} · ${esc(p.unidad)}</small></div>
        <div class="paso paso-chico" role="group" aria-label="Cantidad de ${esc(p.name)}">
          <button type="button" data-menos="${esc(p.id)}" aria-label="Una menos de ${esc(p.name)}">−</button>
          <input type="number" inputmode="numeric" min="0" max="${MAX}" step="1" value="${qty}" data-qty="${esc(p.id)}" aria-label="Cantidad de ${esc(p.name)}">
          <button type="button" data-mas="${esc(p.id)}" aria-label="Una más de ${esc(p.name)}"${qty >= MAX ? ' disabled' : ''}>+</button>
        </div>
        <span class="linea-sub">${esc(monedas(sub))}</span>
        <button type="button" class="quitar" data-quitar="${esc(p.id)}" aria-label="Quitar ${esc(p.name)} de la lista">×</button>
      </li>`).join('')}</ul>`
    : '<p class="lista-vacia">La lista está vacía. Añade lo que necesites del mostrador.</p>';

  const b = comprador();
  const filas = [];
  if (t.ls.length) {
    filas.push(['Subtotal', monedas(t.sub)]);
    filas.push(['Peso añadido', `${num(t.peso)} lb` + (t.parcial ? ' (parcial)' : '')]);
  }
  filas.push(['Total', monedas(t.total), 'total']);
  if (b) filas.push(['Saldo previsto', t.queda < 0 ? `Faltan ${monedas(-t.queda)}` : monedas(t.queda), t.queda < 0 ? 'queda falta' : 'queda']);
  $('#totales').innerHTML = filas.map(([k, v, c]) => `<div class="${c || ''}"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');

  const notas = [...avisos];
  if (t.parcial && t.ls.length) notas.push(`Peso parcial: falta el dato de ${t.sinDato.join(', ')}.`);
  $('#aviso-lista').innerHTML = notas.map(n => `<span>${esc(n)}</span>`).join('');

  const pagar = $('#pagar');
  pagar.disabled = !t.ls.length || (cfg.user && (!b || t.queda < 0));
  pagar.textContent = !cfg.user ? 'Inicia sesión para pagar' : (b && t.queda < 0 ? 'No le alcanza' : `Revisar y pagar${t.ls.length ? ' ' + monedas(t.total) : ''}`);
  if (!cfg.user && t.ls.length) pagar.disabled = false;
  $('#vaciar').hidden = !t.ls.length;
  $('#vaciar').textContent = vaciarArmado ? '¿Seguro? Pulsa otra vez para vaciar' : 'Vaciar la lista';

  // Barra del móvil.
  const unidades = t.ls.reduce((s, l) => s + l.qty, 0);
  $('#barra-total').textContent = monedas(t.total);
  $('#barra-cuenta').textContent = t.ls.length ? `${unidades} ${unidades === 1 ? 'cosa' : 'cosas'} · ${num(t.peso)} lb${t.parcial ? '+' : ''}` : 'Lista vacía';
}

function pintarTodo() {
  pintarQuien();
  pintarCatalogo();
  pintarLista();
}

/* ---------- ficha de producto ---------- */
function pintarControlFicha(p) {
  const n = cantidad(p.id);
  const caja = $('#ficha .ficha-cantidad');
  if (!caja) return;
  caja.innerHTML = n
    ? `<p>En la lista: <strong>${n}</strong></p>${controlHtml(p)}`
    : `<button type="button" class="boton-principal" data-add="${esc(p.id)}">Añadir a la lista · ${esc(monedas(p.copper))}</button>`;
}

function abrirFicha(id, desde) {
  const p = porId.get(id);
  if (!p) return;
  const d = $('#ficha');
  d.dataset.id = id;
  const datosFila = [
    ['Precio', `${monedas(p.copper)} · ${p.unidad}`],
    ['Peso', p.cat === 'paquetes' ? `${textoPeso(p)} (la suma de su contenido)` : textoPeso(p)],
  ];
  if (p.lote > 1 && p.entrega) datosFila.push(['Entrega', `${p.entrega.cantidad} × ${p.entrega.nombre}`]);
  if (p.capacidad) datosFila.push(['Capacidad', p.capacidad]);
  if (p.usos) datosFila.push(['Usos', String(p.usos)]);
  datosFila.push(['En inglés', p.en]);
  const contenido = Array.isArray(p.contenido) ? `<h3>Qué trae</h3>
    <table class="desglose"><thead><tr><th scope="col">Cantidad</th><th scope="col">Objeto</th><th scope="col">Peso</th><th scope="col">Suelto</th></tr></thead><tbody>
    ${p.contenido.map(c => `<tr><td>${c.cantidad}</td><td>${esc(c.nombre)}${c.nota ? `<small>${esc(c.nota)}</small>` : ''}</td><td>${c.peso === null ? 'sin dato' : c.peso === 0 ? '—' : esc(num(c.peso) + ' lb')}</td><td>${c.precio ? esc(monedas(c.precio)) : 'no se vende suelto'}</td></tr>`).join('')}
    </tbody></table>
    <p class="nota">Por separado: ${esc(monedas(p.valorSuelto))}${p.sinPrecio?.length ? ` sin contar ${esc(p.sinPrecio.join(', '))}` : ''}. Se cobra el paquete una vez y en el Inventario entra su contenido (no el paquete), así que el peso no se cuenta dos veces.</p>` : '';
  const foto = cfg.photoUrl ? `<div class="foto-admin"><label class="boton-texto">${p.photo ? 'Cambiar foto' : 'Subir foto'} <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" data-foto hidden></label>${p.photo ? '<button type="button" class="boton-texto" data-quitar-foto>Quitar foto</button>' : ''}<span class="foto-msg" aria-live="polite"></span></div>` : '';
  d.innerHTML = `<form method="dialog" class="ficha-caja">
    <header class="ficha-cabeza">
      <span class="ficha-img"><img src="${esc(imagen(p))}" alt="" width="72" height="72"></span>
      <div><p class="ficha-cat">${esc(p.category)}</p><h2 id="ficha-titulo">${esc(p.name)}</h2></div>
      <button value="cerrar" class="cerrar" aria-label="Cerrar la ficha">×</button>
    </header>
    <div class="ficha-cuerpo">
      <p class="ficha-desc">${esc(p.description)}</p>
      <dl class="ficha-datos">${datosFila.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
      ${contenido}
      ${foto}
    </div>
    <footer class="ficha-cantidad"></footer>
  </form>`;
  pintarControlFicha(p);
  d.returnFocus = desde || null;
  d.showModal();
}

async function subirFoto(file, quitar) {
  const d = $('#ficha'), p = porId.get(d.dataset.id), msg = d.querySelector('.foto-msg');
  if (!p || !cfg.photoUrl) return;
  const fd = new FormData();
  fd.append('shop', cfg.shop); fd.append('id', p.id);
  if (quitar) fd.append('quitar', '1'); else fd.append('foto', file);
  msg.textContent = quitar ? 'Quitando…' : 'Subiendo…';
  try {
    const r = await fetch(cfg.photoUrl, { method: 'POST', credentials: 'same-origin', headers: { 'X-CSRF-Token': cfg.csrf || '' }, body: fd });
    const j = await r.json();
    if (!j.ok) throw new Error(j.error || 'No se pudo.');
    if (j.image) { p.image = j.image; p.photo = true; } else { delete p.image; p.photo = false; }
    pintarCatalogo();
    abrirFicha(p.id);
  } catch (e) { msg.textContent = e.message; }
}

/* ---------- pagar ---------- */
const firma = () => personaje + '|' + lista.map(l => `${l.id}:${l.qty}`).join(',');

function abrirConfirmar() {
  if (!cfg.user) { location.href = cfg.login; return; }
  const b = comprador();
  if (!b || !lista.length) return;
  // Mismo carrito y mismo personaje que un intento sin respuesta: se reutiliza su token (no se cobra dos veces).
  const guardado = (() => { try { return JSON.parse(sessionStorage.getItem(CLAVE_PENDIENTE) || 'null'); } catch (_) { return null; } })();
  pendiente = guardado && guardado.firma === firma() ? guardado : { token: token(), firma: firma() };
  pintarConfirmar('');
  $('#confirmar').showModal();
}

function pintarConfirmar(mensaje, tipo = 'error') {
  const b = comprador();
  const t = totales();
  const puedeDescuento = !!(cfg.discount && b?.discount);
  const recibe = entregas();
  $('#confirmar').innerHTML = `<form method="dialog" class="ficha-caja">
    <header class="ficha-cabeza"><div><p class="ficha-cat">Antes de pagar</p><h2 id="confirmar-titulo">¿Confirmas la compra?</h2></div><button value="cerrar" class="cerrar" aria-label="Cerrar sin comprar">×</button></header>
    <div class="ficha-cuerpo">
      <p class="paga">Paga <strong>${esc(b.name)}</strong>${b.playerName ? ` <small>(de ${esc(b.playerName)})</small>` : ''}: saldo ${esc(monedas(b.copper))} → quedan <strong>${esc(monedas(t.queda))}</strong>.</p>
      <table class="desglose"><thead><tr><th scope="col">Cantidad</th><th scope="col">Mercancía</th><th scope="col">Subtotal</th></tr></thead><tbody>
      ${t.ls.map(l => `<tr><td>${l.qty}</td><td>${esc(l.p.name)}<small>${esc(monedas(l.unit))} · ${esc(l.p.unidad)}</small></td><td>${esc(monedas(l.sub))}</td></tr>`).join('')}
      </tbody></table>
      ${puedeDescuento ? `<label class="descuento"><input type="checkbox" id="usar-descuento"${usarDescuento ? ' checked' : ''}> Usar el descuento del DM (${cfg.discount.percent} %): rebaja una unidad de lo más caro${t.off ? ` (−${esc(monedas(t.off))})` : ''}. Solo se usa una vez.</label>` : ''}
      <h3>Recibe en su Inventario</h3>
      <ul class="recibe">${recibe.map(r => `<li><strong>${r.n}</strong> × ${esc(r.nombre)}</li>`).join('')}</ul>
      <p class="nota">Peso que añade: ${esc(num(t.peso))} lb${t.parcial ? ` (parcial: falta el dato de ${esc(t.sinDato.join(', '))})` : ''}.</p>
      <p class="mensaje ${tipo}" role="alert">${esc(mensaje)}</p>
    </div>
    <footer class="ficha-botones">
      <button type="button" class="boton-principal" id="confirmar-pago"${enviando ? ' disabled' : ''}>${enviando ? 'Pagando…' : `Confirmar y pagar ${esc(monedas(t.total))}`}</button>
      <button value="cerrar" class="boton-texto">Seguir mirando</button>
    </footer>
  </form>`;
}

async function pagar() {
  if (enviando || !pendiente) return;
  const b = comprador();
  const t = totales();
  if (!b || !t.ls.length) return;
  enviando = true;
  try { sessionStorage.setItem(CLAVE_PENDIENTE, JSON.stringify(pendiente)); } catch (_) {}
  pintarConfirmar('');
  const cuerpo = {
    character: personaje,
    items: lista.map(l => ({ item: l.id, qty: l.qty })),
    token: pendiente.token,
    esperado: t.total,
    discount: !!(usarDescuento && t.off),
  };
  let r, j;
  try {
    r = await fetch(`${API}?action=comprar`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': cfg.csrf || '' }, body: JSON.stringify(cuerpo) });
    j = await r.json();
  } catch (_) {
    enviando = false;
    pintarConfirmar('Se cortó la conexión con el bazar. Pulsa «Confirmar» otra vez: si la compra ya se hizo, no se cobrará dos veces.');
    return;
  }
  enviando = false;
  if (j?.ok) {
    try { sessionStorage.removeItem(CLAVE_PENDIENTE); } catch (_) {}
    pendiente = null;
    usarDescuento = false;
    if (Array.isArray(j.compradores)) { compradores = j.compradores; cfg.buyers = j.compradores; }
    const quien = j.recibo.personajeId;
    if (quien === personaje) lista = [];
    guardar(`favor:bazar:lista:${quien}`, quien === personaje ? lista : cargar(`favor:bazar:lista:${quien}`, []));
    guardar(CLAVE_RECIBO, { id: j.recibo.id, recibo: j.recibo, inventario: j.inventario });
    $('#confirmar').close();
    pintarTodo();
    pintarUltimo({ recibo: j.recibo, inventario: j.inventario });
    abrirRecibo(j.recibo, j.inventario, j.repetida);
    anunciar(j.repetida ? 'Esa compra ya estaba hecha: no se cobró otra vez.' : `Compra hecha: ${j.recibo.pagado}.`);
    return;
  }
  if (r.status === 409 && j?.code === 'precio' && j.precios) {
    // El catálogo cambió: se actualizan los precios y se pide confirmar otra vez.
    for (const [id, c] of Object.entries(j.precios)) {
      const p = porId.get(id);
      if (p) { p.copper = c; p.price = monedas(c); }
    }
    avisos = revalidar();
    guardar(claveLista(), lista);
    pendiente = { token: token(), firma: firma() };
    try { sessionStorage.removeItem(CLAVE_PENDIENTE); } catch (_) {}
    pintarCatalogo();
    pintarLista();
    pintarConfirmar(j.error, 'aviso');
    return;
  }
  if (r.status === 401) { pintarConfirmar('Tu sesión se cerró. Inicia sesión otra vez; la lista se queda guardada.'); return; }
  // Falló sin cobrar: se puede volver a intentar con un código nuevo.
  try { sessionStorage.removeItem(CLAVE_PENDIENTE); } catch (_) {}
  pendiente = { token: token(), firma: firma() };
  pintarConfirmar((j?.error || 'No se pudo completar la compra.') + ' Tu lista sigue aquí.');
}

/* ---------- recibo ---------- */
function reciboHtml(rc, inventario, repetida) {
  const saldo = compradores.find(c => c.id === rc.personajeId);
  const fecha = rc.fecha ? new Date(rc.fecha).toLocaleString('es-CL', { dateStyle: 'medium', timeStyle: 'short' }) : '';
  return `<form method="dialog" class="ficha-caja">
    <header class="ficha-cabeza"><div><p class="ficha-cat">${esc(datos.nombre)} · recibo ${esc(rc.id)}</p><h2 id="recibo-titulo">${rc.estado === 'anulada' ? 'Compra anulada por el DM' : 'Compra hecha'}</h2></div><button value="cerrar" class="cerrar" aria-label="Cerrar el recibo">×</button></header>
    <div class="ficha-cuerpo">
      ${repetida ? '<p class="mensaje aviso">Esta compra ya estaba hecha: no se cobró otra vez.</p>' : ''}
      <p class="paga"><strong>${esc(rc.personaje)}</strong> pagó <strong>${esc(rc.pagado)}</strong>${fecha ? ` <small>(${esc(fecha)})</small>` : ''}.${saldo ? ` Saldo ahora: ${esc(monedas(saldo.copper))}.` : ''}</p>
      <table class="desglose"><thead><tr><th scope="col">Cantidad</th><th scope="col">Mercancía</th><th scope="col">Subtotal</th></tr></thead><tbody>
      ${(rc.lineas || []).map(l => `<tr><td>${l.cantidad}</td><td>${esc(l.nombre)}<small>${esc(monedas(l.precio))} · ${esc(l.unidad)}</small></td><td>${esc(monedas(l.subtotal))}</td></tr>`).join('')}
      ${rc.descuento ? `<tr><td></td><td>Descuento del DM (${rc.descuento.percent} %)</td><td>−${esc(monedas(rc.descuento.copper))}</td></tr>` : ''}
      <tr class="fila-total"><td></td><td>Total</td><td>${esc(rc.pagado)}</td></tr>
      </tbody></table>
      <h3>Entró en su Inventario</h3>
      <ul class="recibe">${(rc.entregado || []).map(e => `<li><strong>${e.cantidad}</strong> × ${esc(e.nombre)}</li>`).join('')}</ul>
      <p class="nota">Peso añadido: ${esc(num(rc.peso))} lb${rc.pesoParcial ? ' (parcial)' : ''}.</p>
    </div>
    <footer class="ficha-botones">
      <a class="boton-principal" href="${esc(inventario || datos.inventario)}">Ir al Inventario</a>
      <button value="cerrar" class="boton-texto">Seguir comprando</button>
    </footer>
  </form>`;
}

function abrirRecibo(rc, inventario, repetida) {
  const d = $('#recibo');
  d.innerHTML = reciboHtml(rc, inventario, repetida);
  if (!d.open) d.showModal();
}

function pintarUltimo(guardado) {
  const caja = $('#ultimo-recibo');
  if (!guardado?.recibo) { caja.hidden = true; return; }
  const rc = guardado.recibo;
  caja.hidden = false;
  caja.innerHTML = `<p><strong>Último recibo</strong> · ${esc(rc.personaje)} · ${esc(rc.pagado)}${rc.estado === 'anulada' ? ' · <em>anulada por el DM</em>' : ''}</p>
    <p><button type="button" class="boton-texto" data-ver-recibo>Ver recibo</button> <a class="boton-texto" href="${esc(guardado.inventario || datos.inventario)}">Ir al Inventario</a> <button type="button" class="boton-texto" data-olvidar-recibo aria-label="Ocultar el último recibo">Ocultar</button></p>`;
}

async function cargarUltimo() {
  const guardado = cargar(CLAVE_RECIBO, null);
  if (!guardado?.id || !cfg.user) return;
  pintarUltimo(guardado);
  try {
    const r = await fetch(`${API}?action=recibo&id=${encodeURIComponent(guardado.id)}`, { credentials: 'same-origin' });
    const j = await r.json();
    if (j.ok) { guardado.recibo = j.recibo; guardar(CLAVE_RECIBO, guardado); pintarUltimo(guardado); }
    else if (r.status === 404) { localStorage.removeItem(CLAVE_RECIBO); pintarUltimo(null); }
  } catch (_) { /* sin conexión: se queda el recibo guardado */ }
}

/* ---------- móvil: la lista como hoja ---------- */
const movil = matchMedia('(max-width: 999px)');
function abrirHoja(abrir) {
  const aside = $('#expedicion');
  aside.classList.toggle('abierta', abrir);
  document.body.classList.toggle('hoja-abierta', abrir);
  $('#abrir-lista').setAttribute('aria-expanded', String(abrir));
  if (abrir) $('#cerrar-lista').focus(); else if (movil.matches) $('#abrir-lista').focus();
}
function ajustarMovil() {
  $('#barra-lista').hidden = !movil.matches;
  document.body.classList.toggle('con-barra', movil.matches);
  if (!movil.matches) abrirHoja(false);
}
// Con el teclado del móvil abierto, la barra se esconde para no tapar lo que se escribe.
function teclado() {
  const vv = window.visualViewport;
  const abierto = !!vv && vv.height < window.innerHeight * 0.75;
  const escribiendo = document.activeElement && /^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
  document.body.classList.toggle('teclado', movil.matches && (abierto || escribiendo));
}

/* ---------- eventos ---------- */
function conectar() {
  const form = $('#filtros');
  form.addEventListener('submit', e => { e.preventDefault(); $('#q').blur(); });
  let espera = 0;
  $('#q').addEventListener('input', e => { clearTimeout(espera); espera = setTimeout(() => { filtro.q = e.target.value.trim(); pintarCatalogo(); }, 120); });
  const numero = (el, factor) => { const v = parseFloat(String(el.value).replace(',', '.')); return Number.isFinite(v) && v >= 0 ? Math.round(v * factor) : null; };
  $('#pmin').addEventListener('input', e => { filtro.pmin = numero(e.target, 100); pintarCatalogo(); });
  $('#pmax').addEventListener('input', e => { filtro.pmax = numero(e.target, 100); pintarCatalogo(); });
  $('#wmax').addEventListener('input', e => { const v = numero(e.target, 100); filtro.wmax = v === null ? null : v / 100; pintarCatalogo(); });
  $('#orden').addEventListener('change', e => { filtro.orden = e.target.value; pintarCatalogo(); });
  const limpiar = () => {
    Object.assign(filtro, { q: '', cat: '', pmin: null, pmax: null, wmax: null, orden: '' });
    form.reset();
    pintarCatalogo();
    $('#q').focus();
    anunciar('Filtros limpios.');
  };
  $('#limpiar').addEventListener('click', limpiar);

  document.addEventListener('click', e => {
    const el = e.target.closest('button, a');
    if (!el) return;
    if (el.matches('.chip')) { filtro.cat = el.dataset.cat || ''; pintarCatalogo(); document.querySelector(`.chip[data-cat="${CSS.escape(filtro.cat)}"]`)?.focus(); return; }
    if (el.dataset.limpiar !== undefined) { limpiar(); return; }
    if (el.id === 'reintentar') { recargarCatalogo(); return; }
    if (el.dataset.add) { poner(el.dataset.add, cantidad(el.dataset.add) + 1, el.closest('.art, .ficha-cantidad')); return; }
    if (el.dataset.mas) { poner(el.dataset.mas, cantidad(el.dataset.mas) + 1, el.closest('.art, .linea, .ficha-cantidad')); return; }
    if (el.dataset.menos) { poner(el.dataset.menos, cantidad(el.dataset.menos) - 1); return; }
    if (el.dataset.quitar) { poner(el.dataset.quitar, 0); $('#pagar').focus(); return; }
    if (el.dataset.ficha) { abrirFicha(el.dataset.ficha, el); return; }
    if (el.id === 'pagar') { abrirConfirmar(); return; }
    if (el.id === 'confirmar-pago') { pagar(); return; }
    if (el.id === 'vaciar') {
      if (!vaciarArmado) { vaciarArmado = 1; pintarLista(); return; }
      lista = []; vaciarArmado = 0; avisos = []; guardar(claveLista(), lista); pintarCatalogo(); pintarLista(); anunciar('Lista vacía.'); return;
    }
    if (el.id === 'abrir-lista') { abrirHoja(true); return; }
    if (el.id === 'cerrar-lista') { abrirHoja(false); return; }
    if (el.dataset.verRecibo !== undefined) { const g = cargar(CLAVE_RECIBO, null); if (g?.recibo) abrirRecibo(g.recibo, g.inventario, false); return; }
    if (el.dataset.olvidarRecibo !== undefined) { try { localStorage.removeItem(CLAVE_RECIBO); } catch (_) {} pintarUltimo(null); return; }
    if (el.dataset.quitarFoto !== undefined) { subirFoto(null, true); }
  });
  document.addEventListener('change', e => {
    const el = e.target;
    if (el.dataset.qty) {
      const v = Number(el.value);
      if (!Number.isInteger(v) || v < 0) { el.value = String(cantidad(el.dataset.qty)); anunciar('Escribe un número entero.'); return; }
      poner(el.dataset.qty, Math.min(MAX, v));
      return;
    }
    if (el.id === 'personaje') { cambiarPersonaje(el.value); return; }
    if (el.id === 'usar-descuento') { usarDescuento = el.checked; pendiente = { token: token(), firma: firma() }; pintarConfirmar(''); $('#usar-descuento')?.focus(); return; }
    if (el.dataset.foto !== undefined && el.files?.[0]) subirFoto(el.files[0], false);
  });
  // Enter en una cantidad aplica el número sin mandar el formulario.
  document.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.dataset?.qty) { e.preventDefault(); e.target.dispatchEvent(new Event('change', { bubbles: true })); }
    if (e.key === 'Escape' && $('#expedicion').classList.contains('abierta') && !document.querySelector('dialog[open]')) abrirHoja(false);
  });
  for (const d of document.querySelectorAll('dialog')) {
    d.addEventListener('close', () => { document.body.classList.remove('modal-open'); if (d.returnFocus?.isConnected) d.returnFocus.focus(); });
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
  }
  new MutationObserver(() => document.body.classList.toggle('modal-open', !!document.querySelector('dialog[open]')))
    .observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  movil.addEventListener('change', ajustarMovil);
  document.addEventListener('focusin', teclado);
  document.addEventListener('focusout', () => setTimeout(teclado, 50));
  window.visualViewport?.addEventListener('resize', teclado);
  // Otra pestaña cambió la lista o el personaje: se vuelve a leer.
  window.addEventListener('storage', e => {
    if (e.key === claveLista()) { lista = cargar(claveLista(), []); avisos = revalidar(); pintarCatalogo(); pintarLista(); }
  });
}

async function recargarCatalogo() {
  $('#lista').innerHTML = '<p class="vacio">Cargando el catálogo…</p>';
  try {
    const r = await fetch(`${API}?action=catalogo`, { credentials: 'same-origin' });
    const j = await r.json();
    if (!j.ok || !Array.isArray(j.productos) || !j.productos.length) throw new Error();
    productos = j.productos;
    porId = new Map(productos.map(p => [p.id, p]));
    avisos = revalidar();
  } catch (_) {
    datos.error = 'Sigo sin poder cargar el catálogo del bazar.';
  }
  pintarTodo();
}

/* ---------- inicio ---------- */
const frases = Array.isArray(datos.frases) ? datos.frases : [];
if (frases.length > 1) $('#bazar-frase').textContent = frases[Math.floor(Math.random() * frases.length)];
personaje = cfg.user ? elegirInicial() : '';
lista = cargar(claveLista(), []);
if (!Array.isArray(lista)) lista = [];
avisos = revalidar();
guardar(claveLista(), lista);
conectar();
ajustarMovil();
pintarTodo();
cargarUltimo();
})();
