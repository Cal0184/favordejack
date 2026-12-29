/*
 * Archivo de Tiradas · la página (pestañas, filtros, gráficos y destino).
 * Datos: tiradas/api.php. Gráficos: graficos.js (window.TG).
 * Nada de lo que viene del servidor entra con innerHTML: todo es textContent.
 */
(function () {
  'use strict';
  const marco = document.querySelector('.ta-marco');
  if (!marco || marco.dataset.sesion !== '1') return;
  const TG = window.TG;
  const { C, num, pct } = TG;
  const $ = (s, r = document) => r.querySelector(s);
  const ROMANOS = ['I', 'II', 'III', 'IV', 'V', 'VI'];
  const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  const quieto = TG.quieto;

  const E = {
    inicio: null,       // respuesta de accion=inicio
    serie: null,        // todas las generaciones (compactas), cuando se piden
    personajes: {},     // ID → nombre
    gremio: {},         // método → comparativa
    tab: 'resumen',
    sucio: new Set(),   // pestañas que hay que volver a dibujar
    pagina: 1,
    comparar: new Map(),// id → registro
    histCache: new Map(),
    escalaB: 'abs',
    carasModo: 'todos',
    calorTodas: false,
  };

  /* ---------- utilidades ---------- */
  function h(tag, attrs, ...hijos) {
    const n = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') n.className = v;
      else if (k === 'text') n.textContent = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k === 'style') n.setAttribute('style', v);
      else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of hijos.flat()) if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    return n;
  }
  const signo = v => v === null || v === undefined ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '±') + num(Math.abs(v), Number.isInteger(v) ? 0 : 2);
  const signoD = (v, d = 2) => { if (v === null || v === undefined || Number.isNaN(v)) return '—'; const r = +v.toFixed(d); return (r > 0 ? '+' : r < 0 ? '−' : '±') + num(Math.abs(r), d); };
  const mod = v => Math.floor((v - 10) / 2);
  const fechaDia = d => { if (!d) return '—'; const [y, m, dd] = d.split('-').map(Number); return `${dd} ${MESES[m - 1]} ${y}`; };
  const fechaHora = iso => {
    if (!iso) return '—';
    const f = new Date(iso);
    if (Number.isNaN(f.getTime())) return iso;
    return f.toLocaleString('es-CL', { timeZone: 'America/Santiago', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const nombrePj = id => !id ? 'Sin personaje' : (E.personajes[id] || id);
  const metodoInfo = c => E.inicio.mate[c] || null;
  const metodoNombre = c => (metodoInfo(c) || {}).nombre || (E.inicio.opciones.metodos.find(m => m.codigo === c) || {}).nombre || c;
  const promedio = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  const desviacion = a => { if (a.length < 2) return null; const m = promedio(a); return Math.sqrt(a.reduce((s, x) => s + (x - m) ** 2, 0) / a.length); };

  async function api(params) {
    const q = new URLSearchParams(params);
    if (marco.dataset.jugador) q.set('jugador', marco.dataset.jugador);
    const r = await fetch('api.php?' + q.toString(), { credentials: 'same-origin', headers: { Accept: 'application/json' } });
    let j;
    try { j = await r.json(); } catch (e) { throw new Error('Respuesta inesperada del servidor.'); }
    if (!j.ok) throw new Error(j.error || 'No se pudo leer el archivo.');
    return j;
  }

  /* ---------- matemática (con las distribuciones exactas del servidor) ---------- */
  function percentil(dist, x) { let menos = 0, igual = 0; for (const [v, p] of dist) { if (v < x) menos += p; else if (v === x) igual += p; } return 100 * (menos + igual / 2); }
  function cola(dist, x) { let p = 0; for (const [v, q] of dist) if (v >= x) p += q; return Math.min(1, p); }
  function percentilDe(r) { const m = metodoInfo(r.metodo); return m && r.total !== null && r.estado === 'completa' ? percentil(m.total, r.total) : null; }
  function clase(p) {
    if (p === null) return { id: 'nada', nombre: 'Sin referencia', icono: '·' };
    if (p >= 97) return { id: 'leyenda', nombre: 'Bendecida por los dioses', icono: '✶' };
    if (p >= 80) return { id: 'favor', nombre: 'Favorecida', icono: '☀' };
    if (p >= 20) return { id: 'templada', nombre: 'Templada', icono: '◆' };
    if (p >= 3) return { id: 'esquiva', nombre: 'Esquiva', icono: '☁' };
    return { id: 'maldita', nombre: 'Maldita', icono: '☠' };
  }
  // Valor original de un valor guardado: [dados, descartado, subido, suma, valor].
  function valorOriginal(dd, m) {
    if (dd[4] !== null && dd[4] !== undefined) return dd[4];
    const suma = dd[3] !== null && dd[3] !== undefined ? dd[3] : dd[0].reduce((s, x, i) => s + (i === dd[1] ? 0 : x), 0);
    return m && m.minimo ? Math.max(suma, m.minimo) : suma;
  }
  // Función gamma incompleta regularizada (para el valor p de la prueba chi-cuadrado).
  function lnGamma(z) {
    const g = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - lnGamma(1 - z);
    z -= 1; let x = 0.99999999999980993;
    for (let i = 0; i < 8; i++) x += g[i] / (z + i + 1);
    const t = z + 7.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
  }
  function gammaQ(a, x) {
    if (x <= 0) return 1;
    if (x < a + 1) { let s = 1 / a, t = s; for (let n = 1; n < 200; n++) { t *= x / (a + n); s += t; if (t < s * 1e-12) break; } return 1 - s * Math.exp(-x + a * Math.log(x) - lnGamma(a)); }
    let b = x + 1 - a, c = 1e300, d = 1 / b, f = d;
    for (let i = 1; i < 200; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; f *= del; if (Math.abs(del - 1) < 1e-12) break; }
    return Math.exp(-x + a * Math.log(x) - lnGamma(a)) * f;
  }
  /** Chi-cuadrado observado vs esperado, juntando casillas con esperado < 5. */
  function chiCuadrado(obs, esp) {
    const grupos = [];
    let o = 0, e = 0;
    for (let i = 0; i < obs.length; i++) { o += obs[i]; e += esp[i]; if (e >= 5) { grupos.push([o, e]); o = 0; e = 0; } }
    if (e > 0 || o > 0) { if (grupos.length) { grupos[grupos.length - 1][0] += o; grupos[grupos.length - 1][1] += e; } else grupos.push([o, e]); }
    if (grupos.length < 2) return null;
    const chi = grupos.reduce((s, [a, b]) => s + (a - b) ** 2 / b, 0);
    const gl = grupos.length - 1;
    return { chi, gl, p: gammaQ(gl / 2, chi / 2) };
  }

  /* ---------- contadores animados ---------- */
  function contar(nodo, valor, dec = 0, pre = '') {
    if (valor === null || valor === undefined) { nodo.textContent = '—'; return; }
    if (quieto()) { nodo.textContent = pre + num(valor, dec); return; }
    const t0 = performance.now(), dur = 900;
    const paso = t => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      nodo.textContent = pre + num(valor * e, dec);
      if (k < 1) requestAnimationFrame(paso);
    };
    requestAnimationFrame(paso);
  }

  /* ---------- estados vacíos ---------- */
  function vacio(icono, titulo, texto, extra) {
    return h('div', { class: 'ta-vacio' }, h('div', { class: 'ta-sello', 'aria-hidden': 'true', text: icono }), h('h3', { text: titulo }), h('p', { text: texto }), extra || null);
  }

  /* ---------- filtros ---------- */
  const forma = $('#ta-filtros-forma');
  function filtros() {
    const f = Object.fromEntries(new FormData(forma).entries());
    for (const k of ['totalMin', 'totalMax', 'modsMin', 'modsMax']) f[k] = f[k] === '' ? null : Number(f[k]);
    return f;
  }
  function metodoActivo() {
    const f = filtros();
    if (f.metodo) return f.metodo;
    const ms = E.inicio.opciones.metodos;
    return ms.length ? ms[0].codigo : '4d6-menor-min8-reroll';
  }
  function filtrar(regs, f) {
    let o = regs.filter(r => {
      if (f.desde && (r.dia || '') < f.desde) return false;
      if (f.hasta && (r.dia || '') > f.hasta) return false;
      if (f.personaje === '-' ? r.pj : (f.personaje && r.pj !== f.personaje)) return false;
      if (f.metodo && r.metodo !== f.metodo) return false;
      if (f.estado !== 'todas' && r.estado !== f.estado) return false;
      if (f.totalMin !== null && !(r.total !== null && r.total >= f.totalMin)) return false;
      if (f.totalMax !== null && !(r.total !== null && r.total <= f.totalMax)) return false;
      if (f.modsMin !== null && !(r.mods !== null && r.mods >= f.modsMin)) return false;
      if (f.modsMax !== null && !(r.mods !== null && r.mods <= f.modsMax)) return false;
      return true;
    });
    if (f.seleccion) {
      const n = E.inicio.umbral.seleccion;
      const con = o.filter(r => r.total !== null);
      con.sort((a, b) => f.seleccion === 'mejores' ? b.total - a.total || a.id - b.id : a.total - b.total || a.id - b.id);
      const ids = new Set(con.slice(0, n).map(r => r.id));
      o = o.filter(r => ids.has(r.id));
    }
    return o;
  }
  /** Generaciones filtradas con sus seis valores (las que sirven para los gráficos). */
  function datos() {
    const f = filtros();
    const todas = filtrar(E.serie.registros, f);
    const conValores = todas.filter(r => r.total !== null && r.v.every(v => v !== null));
    return { f, todas, regs: conValores, metodo: f.metodo || null };
  }
  function actualizarCuenta() {
    const n = E.serie ? filtrar(E.serie.registros, filtros()).length : null;
    $('#ta-cuenta').textContent = n === null ? '' : `${n} ${n === 1 ? 'generación' : 'generaciones'} en el análisis`;
  }
  let reloj = 0;
  forma.addEventListener('input', () => { clearTimeout(reloj); reloj = setTimeout(alFiltrar, 220); });
  forma.addEventListener('change', () => { clearTimeout(reloj); reloj = setTimeout(alFiltrar, 60); });
  forma.addEventListener('reset', () => setTimeout(() => { forma.metodo.value = E.inicio.opciones.metodos.length ? E.inicio.opciones.metodos[0].codigo : ''; alFiltrar(); }, 0));
  forma.addEventListener('submit', e => e.preventDefault());
  function alFiltrar() {
    E.pagina = 1;
    ['generaciones', 'analisis', 'destino', 'comparativas', 'historial'].forEach(t => E.sucio.add(t));
    actualizarCuenta();
    dibujar(E.tab, true);
  }

  /* ---------- pestañas ---------- */
  const pestanas = [...document.querySelectorAll('#ta-pestanas [role=tab]')];
  pestanas.forEach((b, i) => {
    b.addEventListener('click', () => abrir(b.dataset.tab));
    b.addEventListener('keydown', e => {
      const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (k) { e.preventDefault(); const n = pestanas[(i + k + pestanas.length) % pestanas.length]; n.focus(); abrir(n.dataset.tab); }
      if (e.key === 'Home') { e.preventDefault(); pestanas[0].focus(); abrir(pestanas[0].dataset.tab); }
      if (e.key === 'End') { e.preventDefault(); pestanas[pestanas.length - 1].focus(); abrir(pestanas[pestanas.length - 1].dataset.tab); }
    });
  });
  function abrir(tab, sinHash) {
    if (!pestanas.some(b => b.dataset.tab === tab)) tab = 'resumen';
    E.tab = tab;
    marco.dataset.tab = tab;
    for (const b of pestanas) {
      const si = b.dataset.tab === tab;
      b.setAttribute('aria-selected', si ? 'true' : 'false');
      b.tabIndex = si ? 0 : -1;
      $('#panel-' + b.dataset.tab).hidden = !si;
    }
    $('#ta-filtros').hidden = tab === 'resumen' || !E.inicio || !E.inicio.lista || !E.inicio.resumen || !E.inicio.resumen.registros;
    barraComparar();
    if (!sinHash) history.replaceState(null, '', tab === 'resumen' ? location.pathname + location.search : '#' + tab);
    dibujar(tab);
  }
  async function dibujar(tab, forzar) {
    const panel = $('#panel-' + tab);
    if (!forzar && panel.dataset.listo === '1' && !E.sucio.has(tab)) return;
    E.sucio.delete(tab);
    panel.dataset.listo = '1';
    try {
      if (tab === 'resumen') return pintarResumen(panel);
      if (!E.inicio.lista || !E.inicio.resumen.registros) return panel.replaceChildren(vacioGlobal());
      if (tab === 'historial') return await pintarHistorial(panel);
      if (!E.serie) {
        panel.replaceChildren(cargando('Reuniendo los pergaminos…'));
        await cargarSerie();
      }
      if (tab !== E.tab) return;
      if (tab === 'generaciones') await pintarGeneraciones(panel);
      if (tab === 'analisis') pintarAnalisis(panel);
      if (tab === 'destino') pintarDestino(panel);
      if (tab === 'comparativas') await pintarComparativas(panel);
      revelar(panel);
    } catch (e) {
      panel.dataset.listo = '';
      panel.replaceChildren(vacio('⚠', 'No se pudo abrir esta sección', e.message, h('button', { class: 'favor-btn', type: 'button', onclick: () => dibujar(tab, true), text: 'Reintentar' })));
    }
  }
  function cargando(t) { return h('div', { class: 'ta-cargando', role: 'status' }, h('span', { class: 'ta-dado-giro', 'aria-hidden': 'true', text: '⚄' }), h('p', { text: t })); }
  async function cargarSerie() {
    if (E.serie) return E.serie;
    const j = await api({ accion: 'serie' });
    E.serie = j;
    Object.assign(E.personajes, j.personajes || {});
    actualizarCuenta();
    return j;
  }
  async function cargarGremio(metodo) {
    if (E.gremio[metodo]) return E.gremio[metodo];
    const j = await api({ accion: 'gremio', metodo });
    E.gremio[metodo] = j;
    return j;
  }
  // Las tarjetas aparecen al entrar en pantalla.
  const vigia = 'IntersectionObserver' in window ? new IntersectionObserver(es => {
    for (const e of es) if (e.isIntersecting) { e.target.classList.add('visible'); vigia.unobserve(e.target); }
  }, { rootMargin: '0px 0px -40px 0px' }) : null;
  function revelar(raiz) {
    raiz.querySelectorAll('.ta-bloque:not(.visible)').forEach(n => { if (vigia && !quieto()) vigia.observe(n); else n.classList.add('visible'); });
  }
  function bloque(titulo, subtitulo, ...contenido) {
    return h('article', { class: 'ta-bloque' },
      h('header', { class: 'ta-bloque-cab' }, h('h2', { text: titulo }), subtitulo ? h('p', { text: subtitulo }) : null),
      ...contenido);
  }
  function lienzo(clase) { return h('div', { class: 'ta-lienzo ' + (clase || '') }); }
  // Los gráficos se dibujan cuando su contenedor ya tiene ancho.
  function cuandoVisible(nodo, fn) {
    const intentar = () => { if (nodo.isConnected && nodo.clientWidth > 0) fn(); else requestAnimationFrame(intentar); };
    requestAnimationFrame(intentar);
    redibujos.push({ nodo, fn });
  }
  let redibujos = [];
  let relojTam = 0;
  window.addEventListener('resize', () => {
    clearTimeout(relojTam);
    relojTam = setTimeout(() => { redibujos = redibujos.filter(r => r.nodo.isConnected); window.TG_CALMO = true; try { redibujos.forEach(r => { if (r.nodo.clientWidth > 0) r.fn(); }); } finally { window.TG_CALMO = false; } }, 200);
  });
  function leyenda(items) {
    return h('ul', { class: 'ta-leyenda' }, items.map(([color, texto, forma]) => h('li', null, h('i', { class: 'ta-leyenda-marca ' + (forma || ''), style: `--c:${color}` }), texto)));
  }
  function conmutador(nombre, opciones, actual, alCambiar) {
    const g = h('div', { class: 'ta-conmutador', role: 'radiogroup', 'aria-label': nombre });
    for (const [v, t] of opciones) {
      const b = h('button', { type: 'button', role: 'radio', 'aria-checked': v === actual ? 'true' : 'false', text: t });
      b.addEventListener('click', () => { g.querySelectorAll('button').forEach(x => x.setAttribute('aria-checked', x === b ? 'true' : 'false')); alCambiar(v); });
      g.appendChild(b);
    }
    return g;
  }
  function vacioGlobal() {
    if (!E.inicio.lista) return vacio('🔒', 'El archivo aún no está abierto', E.inicio.admin
      ? 'Falta aplicar la migración 012 (Archivo de Tiradas) en Panel del DM → Migraciones. Después, «Recuperar historial» traerá las tiradas guardadas.'
      : 'El DM todavía está preparando los archivos. Vuelve pronto.');
    return vacio('📜', E.inicio.propio ? 'Tu primera página sigue en blanco' : 'Este archivo sigue en blanco',
      E.inicio.propio ? 'Cuando hagas tu tirada diaria de estadísticas en Dados, quedará escrita aquí sola.' : 'Este aventurero aún no tiene generaciones de estadísticas guardadas.',
      E.inicio.propio ? h('a', { class: 'favor-btn favor-btn-primary', href: marco.dataset.base + 'rolldice/', text: 'Ir a Dados' }) : null);
  }

  /* ---------- cabecera ---------- */
  function pintarCabecera() {
    const j = E.inicio.jugador;
    const ret = $('#ta-retrato');
    ret.replaceChildren();
    if (j.fondo) ret.style.background = j.fondo;
    const ini = h('span', { text: j.emoji || (j.nombre || '?').slice(0, 1).toUpperCase() });
    ret.appendChild(ini);
    if (j.icono) {
      const img = h('img', { src: j.icono, alt: '', loading: 'lazy' });
      img.addEventListener('error', () => img.remove());
      ret.appendChild(img);
    }
    $('#ta-nombre').textContent = j.nombre;
    const r = E.inicio.resumen;
    $('#ta-sub').textContent = !E.inicio.lista ? 'El archivo se está preparando.'
      : !r || !r.registros ? 'Aún no hay tiradas de estadísticas en este archivo.'
        : `Desde ${fechaHora(r.primera)} · ${r.generaciones} ${r.generaciones === 1 ? 'generación terminada' : 'generaciones terminadas'}`;
    document.title = `Archivo de Tiradas de ${j.nombre} · Favor de Jack`;
    if (E.inicio.admin && E.inicio.jugadores.length) {
      const sel = $('#ta-jugador');
      sel.replaceChildren(...E.inicio.jugadores.map(p => h('option', { value: p.id, text: `${p.nombre} (${p.n})`, selected: p.id === j.id })));
      if (!E.inicio.jugadores.some(p => p.id === j.id)) sel.prepend(h('option', { value: j.id, text: j.nombre + ' (0)', selected: true }));
      sel.addEventListener('change', () => { const u = new URL(location.href); u.searchParams.set('jugador', sel.value); location.href = u.toString(); });
      $('#ta-dm').hidden = false;
    }
  }

  function pintarFichas() {
    const cont = $('#ta-fichas');
    cont.replaceChildren();
    const r = E.inicio.resumen;
    if (!E.inicio.lista || !r || !r.generaciones) { cont.hidden = true; return; }
    const esperado = r.porMetodo.every(m => m.esperado !== null) && r.porMetodo.length
      ? r.porMetodo.reduce((s, m) => s + m.esperado * m.n, 0) / r.porMetodo.reduce((s, m) => s + m.n, 0) : null;
    const dif = esperado !== null ? r.mediaTotal - esperado : null;
    const fichas = [
      ['⚄', 'Generaciones', r.generaciones, 0, r.registros > r.generaciones ? `${r.registros - r.generaciones} sin terminar` : 'todas terminadas'],
      ['🎲', 'Dados lanzados', r.dados, 0, r.dados === null ? 'sin dados guardados' : r.dadosParcial ? 'solo donde se guardaron' : 'cada d6 del registro'],
      ['⚖', 'Promedio por atributo', r.mediaValor, 2, 'de los seis valores'],
      ['∑', 'Promedio por generación', r.mediaTotal, 2, dif === null ? '' : `${signoD(dif)} frente a lo esperado`, dif === null ? '' : dif >= 0 ? 'sube' : 'baja'],
      ['☀', 'Mejor generación', r.mejor && r.mejor.total, 0, r.mejor ? fechaDia(r.mejor.dia) : '', '', r.mejor],
      ['☁', 'Peor generación', r.peor && r.peor.total, 0, r.peor ? fechaDia(r.peor.dia) : '', '', r.peor],
      ['▲', 'Mayor resultado', r.alto, 0, r.alto === 18 ? `${r.dieciochos} ${r.dieciochos === 1 ? 'dieciocho' : 'dieciochos'}` : 'un solo valor'],
      ['▼', 'Menor resultado', r.bajo, 0, 'un solo valor'],
      ['±', 'Modificadores por generación', r.mediaMods, 2, 'suma de los seis, en promedio'],
      ['☾', 'Primera tirada', null, 0, fechaHora(r.primera), '', null, fechaDia((r.primera || '').slice(0, 10))],
      ['✦', 'Última tirada', null, 0, fechaHora(r.ultima), '', null, fechaDia((r.ultima || '').slice(0, 10))],
    ];
    fichas.forEach(([icono, titulo, valor, dec, nota, tono, reg, texto], i) => {
      const v = h('b', { class: 'ta-ficha-valor' });
      const f = h('div', { class: 'ta-ficha' + (reg ? ' ta-ficha-clic' : '') + (titulo === 'Mayor resultado' && r.alto === 18 ? ' ta-ficha-brillo' : ''), style: `--i:${i}` },
        h('span', { class: 'ta-ficha-icono', 'aria-hidden': 'true', text: icono }),
        h('span', { class: 'ta-ficha-titulo', text: titulo }), v,
        nota ? h('small', { class: tono ? 'ta-tono-' + tono : null, text: nota }) : null);
      if (texto !== undefined) { v.textContent = texto; v.classList.add('ta-ficha-texto'); } else contar(v, valor, dec);
      if (reg) {
        f.tabIndex = 0;
        f.setAttribute('role', 'button');
        f.setAttribute('aria-label', `${titulo}: ${valor}, ${nota}. Ver detalle`);
        const ver = () => verRegistro(reg);
        f.addEventListener('click', ver);
        f.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ver(); } });
      }
      cont.appendChild(f);
    });
    cont.hidden = false;
  }

  /* ---------- gema de un valor ---------- */
  function gema(v, extra) {
    if (v === null) return h('span', { class: 'ta-gema ta-gema-nada', text: '·' });
    const md = mod(v);
    const tono = v >= 18 ? 'leyenda' : v >= 16 ? 'alto' : v <= 9 ? 'bajo' : 'medio';
    return h('span', { class: `ta-gema ta-gema-${tono}` + (extra ? ' ' + extra : ''), title: `Modificador ${signo(md)}` }, h('b', { text: String(v) }), h('small', { text: signo(md) }));
  }
  function insignia(p) {
    const c = clase(p);
    return h('span', { class: 'ta-insignia ta-insignia-' + c.id }, h('i', { 'aria-hidden': 'true', text: c.icono }), c.nombre);
  }

  /* ---------- Resumen ---------- */
  function pintarResumen(panel) {
    const r = E.inicio.resumen;
    if (!E.inicio.lista || !r || !r.registros) { panel.replaceChildren(vacioGlobal()); return; }
    const hijos = [];
    const u = r.ultimaGen;
    if (u) {
      const p = percentilDe(u);
      hijos.push(bloque('Tu última generación', `${fechaHora(u.en)} · ${metodoNombre(u.metodo)} · ${nombrePj(u.pj)}`,
        h('div', { class: 'ta-ultima' },
          h('div', { class: 'ta-gemas ta-gemas-grandes' }, u.v.map((v, i) => gema(v, u.cambiado === i ? 'ta-gema-reroll' : ''))),
          h('div', { class: 'ta-ultima-datos' },
            h('p', null, h('span', { text: 'Total ' }), h('b', { text: String(u.total ?? '—') }), h('span', { text: ' · modificadores ' }), h('b', { text: signo(u.mods) })),
            p !== null ? h('p', { text: `Mejor que el ${num(p, 0)} % de las generaciones posibles con este método.` }) : null,
            insignia(p),
            h('button', { type: 'button', class: 'favor-btn', onclick: () => verRegistro(u), text: 'Ver los dados' })))));
    }
    // Hitos (solo con lo que el registro guardó).
    const hitos = [
      ['✶', r.dieciochos, r.dieciochos === 1 ? 'dieciocho natural o de reroll' : 'dieciochos en total'],
      ['⛨', r.sinDebilidad, r.sinDebilidad === 1 ? 'generación sin ningún valor bajo 10' : 'generaciones sin ningún valor bajo 10'],
      ['↻', r.rerolls, r.rerolls === 1 ? 'vez que el reroll cambió un valor' : 'veces que el reroll cambió un valor'],
    ];
    hijos.push(bloque('Hitos del archivo', 'Contados sobre las generaciones terminadas.',
      h('ul', { class: 'ta-hitos' }, hitos.map(([i, n, t], k) => {
        const b = h('b');
        contar(b, n);
        return h('li', { style: `--i:${k}` }, h('span', { 'aria-hidden': 'true', text: i }), b, h('small', { text: t }));
      }))));
    const metodos = r.porMetodo.filter(m => m.esperado !== null);
    if (metodos.length) {
      hijos.push(bloque('Tu suerte frente al destino', 'Promedio real de tus generaciones frente al promedio matemático de cada método.',
        h('div', { class: 'ta-balanzas' }, metodos.map(m => {
          const d = m.mediaTotal - m.esperado;
          const ancho = Math.min(50, Math.abs(d) / 8 * 50);
          return h('div', { class: 'ta-balanza' },
            h('p', null, h('b', { text: metodoNombre(m.codigo) }), h('small', { text: ` · ${m.n} ${m.n === 1 ? 'generación' : 'generaciones'}` })),
            h('div', { class: 'ta-balanza-barra', role: 'img', 'aria-label': `Diferencia ${signoD(d)} puntos por generación` },
              h('i', { class: d >= 0 ? 'pos' : 'neg', style: `width:${ancho}%;${d >= 0 ? 'left:50%' : 'right:50%'}` })),
            h('p', { class: 'ta-balanza-texto', text: `${num(m.mediaTotal, 2)} de media frente a ${num(m.esperado, 2)} esperado (${signoD(d)}).` }));
        })),
        h('p', { class: 'ta-nota', text: 'Esto describe el pasado; los dados no tienen memoria y no anuncia lo que vendrá.' })));
    }
    hijos.push(h('nav', { class: 'ta-atajos', 'aria-label': 'Ir a una sección' },
      [['generaciones', '⚅', 'Evolución, mapa de calor y calendario'], ['analisis', '⚖', 'Distribuciones, dados y consistencia'], ['destino', '☾', 'Probabilidades exactas y percentiles'], ['comparativas', '⚔', 'Tú frente al gremio'], ['historial', '📜', 'Cada generación, con sus dados']]
        .map(([t, i, d]) => h('button', { type: 'button', class: 'ta-atajo', onclick: () => { abrir(t); $('#tab-' + t).focus(); } }, h('span', { 'aria-hidden': 'true', text: i }), h('b', { text: $('#tab-' + t).textContent.trim().replace(/^\S+\s/, '') }), h('small', { text: d })))));
    panel.replaceChildren(...hijos);
    revelar(panel);
  }

  /* ---------- Generaciones ---------- */
  async function pintarGeneraciones(panel) {
    const { regs, metodo } = datos();
    const met = metodo || null;
    const info = met ? metodoInfo(met) : null;
    if (!regs.length) { panel.replaceChildren(vacio('🕯', 'Nada que mostrar con estos filtros', 'Prueba con otro intervalo de fechas, otro personaje o «Restablecer filtros».')); return; }
    const hijos = [];

    // A. Evolución
    const evo = lienzo('ta-lienzo-alto');
    let gremioMedia = null;
    if (met) { try { const g = await cargarGremio(met); gremioMedia = g.gremio ? g.gremio.mediaTotal : null; } catch (e) { gremioMedia = null; } }
    const totales = regs.map(r => r.total);
    const mediaYo = promedio(totales);
    const movil = totales.map((_, i) => promedio(totales.slice(Math.max(0, i - 4), i + 1)));
    const refs = [{ valor: mediaYo, nombre: 'Tú', color: C.yo }];
    if (gremioMedia !== null) refs.push({ valor: gremioMedia, nombre: 'Gremio', color: C.gremio, guion: '6 4' });
    if (info) refs.push({ valor: info.mediaTotal, nombre: 'Teoría', color: C.teoria, guion: '2 4' });
    const mejorId = regs.reduce((a, b) => (b.total > a.total ? b : a)).id;
    hijos.push(bloque('Evolución histórica', met ? `Suma de cada generación, en orden. ${metodoNombre(met)}.` : 'Suma de cada generación, en orden. Mezcla de métodos: elige uno en los filtros para ver la referencia teórica y la del gremio.',
      leyenda([[C.yo, 'Tus generaciones'], [C.tinta, 'Media de las últimas 5', 'fina'], ...(gremioMedia !== null ? [[C.gremio, 'Promedio del gremio', 'guion']] : []), ...(info ? [[C.teoria, 'Promedio teórico', 'punteado']] : [])]),
      evo));
    cuandoVisible(evo, () => TG.linea(evo, {
      etiqueta: 'Evolución de la suma total de cada generación',
      puntos: regs.map((r, i) => ({
        y: r.total, etiqueta: fechaDia(r.dia), destacado: r.id === mejorId,
        tip: [`${fechaDia(r.dia)} · total ${r.total}`, [['Valores', r.v.join(' · ')], ['Modificadores', signo(r.mods)], ['Percentil', percentilDe(r) === null ? '—' : num(percentilDe(r), 0)], ['Personaje', nombrePj(r.pj)], ['Nº', String(i + 1)]]],
        clic: () => verRegistro(r),
      })),
      media: movil, refs,
    }));

    // H. Mejores y peores
    const orden = regs.slice().sort((a, b) => b.total - a.total || a.id - b.id);
    const cinco = Math.min(5, Math.floor(orden.length / 2) || 1);
    const columna = (titulo, lista, tono) => h('div', { class: 'ta-podio ta-podio-' + tono }, h('h3', { text: titulo }),
      h('ol', null, lista.map((r, k) => h('li', { style: `--i:${k}` },
        h('button', { type: 'button', class: 'ta-podio-fila', onclick: () => verRegistro(r), 'aria-label': `${titulo} ${k + 1}: total ${r.total}, ${fechaDia(r.dia)}` },
          h('span', { class: 'ta-podio-num', text: String(k + 1) }),
          h('span', { class: 'ta-gemas' }, r.v.map((v, i) => gema(v, r.cambiado === i ? 'ta-gema-reroll' : ''))),
          h('span', { class: 'ta-podio-datos' }, h('b', { text: String(r.total) }), h('small', { text: `media ${num(r.total / 6, 2)} · mods ${signo(r.mods)}` }), h('small', { text: fechaDia(r.dia) })))))));
    hijos.push(bloque('Mejores y peores generaciones', orden.length < 2 ? 'Hace falta más de una generación para comparar.' : `Las ${cinco} más altas frente a las ${cinco} más bajas.`,
      h('div', { class: 'ta-podios' }, columna('Las mejores', orden.slice(0, cinco), 'mejor'), orden.length > 1 ? columna('Las peores', orden.slice(-cinco).reverse(), 'peor') : null)));

    // E. Mapa de calor
    const calor = lienzo('ta-lienzo-calor');
    const filasCalor = (E.calorTodas ? regs : regs.slice(-40)).slice().reverse();
    const valoresTodos = regs.flatMap(r => r.v);
    const botonCalor = regs.length > 40 ? h('button', { type: 'button', class: 'favor-btn', text: E.calorTodas ? 'Ver solo las 40 últimas' : `Ver las ${regs.length}`, onclick: () => { E.calorTodas = !E.calorTodas; E.sucio.add('generaciones'); dibujar('generaciones', true); } }) : null;
    hijos.push(bloque('Mapa de calor', 'Cada fila es una generación (la más nueva arriba); cada columna, uno de sus seis valores. Más claro = más alto. El punto violeta marca el valor que cambió el reroll.',
      h('div', { class: 'ta-calor-escala', 'aria-hidden': 'true' }, h('span', { text: 'bajo' }), h('i'), h('span', { text: 'alto' })),
      h('div', { class: 'ta-calor-caja' }, calor), botonCalor));
    cuandoVisible(calor, () => TG.calor(calor, {
      etiqueta: 'Mapa de calor de las generaciones',
      filas: filasCalor.map(r => ({ etiqueta: fechaDia(r.dia), v: r.v, total: r.total, cambiado: r.cambiado, titulo: `${fechaDia(r.dia)} · total ${r.total}`, lineas: [['Percentil', percentilDe(r) === null ? '—' : num(percentilDe(r), 0)]], clic: () => verRegistro(r) })),
      valorMin: Math.min(...valoresTodos), valorMax: Math.max(...valoresTodos),
      totalMin: Math.min(...totales), totalMax: Math.max(...totales),
    }));

    // J. Calendario
    const dias = {};
    for (const r of datos().todas) if (r.dia) (dias[r.dia] = dias[r.dia] || []).push(r);
    const cal = h('div', { class: 'ta-cal-caja' });
    const detalle = h('div', { class: 'ta-cal-detalle', 'aria-live': 'polite' }, h('p', { class: 'ta-nota', text: 'Elige un día marcado para ver sus tiradas.' }));
    hijos.push(bloque('Calendario de actividad', 'Los días con generaciones brillan; cuanto más intenso, más tiradas. La estrella marca un día con una generación bendecida.', cal, detalle));
    cuandoVisible(cal, () => TG.calendario(cal, {
      dias, maxMeses: 24,
      legendario: r => { const p = percentilDe(r); return p !== null && p >= 97; },
      alElegir: (clave, lista, boton) => {
        cal.querySelectorAll('.tg-cal-dia.elegido').forEach(b => b.classList.remove('elegido'));
        boton.classList.add('elegido');
        detalle.replaceChildren(h('h3', { text: fechaDia(clave) }), ...lista.map(r => tarjetaCorta(r)));
      },
    }));
    panel.replaceChildren(...hijos);
  }
  function tarjetaCorta(r) {
    return h('button', { type: 'button', class: 'ta-corta', onclick: () => verRegistro(r) },
      h('span', { class: 'ta-gemas' }, r.v.map((v, i) => gema(v, r.cambiado === i ? 'ta-gema-reroll' : ''))),
      h('span', null, h('b', { text: r.total === null ? '—' : 'Total ' + r.total }), h('small', { text: ` · ${fechaHora(r.en)} · ${nombrePj(r.pj)}` + (r.estado !== 'completa' ? ' · ' + estadoNombre(r.estado) : '') })));
  }
  const estadoNombre = e => ({ completa: 'terminada', pendiente: 'esperando el reroll', incompleta: 'incompleta' })[e] || e;

  /* ---------- Análisis ---------- */
  function pintarAnalisis(panel) {
    const { regs, metodo } = datos();
    const info = metodo ? metodoInfo(metodo) : null;
    if (!regs.length) { panel.replaceChildren(vacio('🕯', 'Nada que analizar con estos filtros', 'Prueba con otro intervalo o «Restablecer filtros».')); return; }
    const hijos = [];
    const valores = regs.flatMap(r => r.v);
    const nV = valores.length;
    const notaTeoria = info ? `Las marcas verdes son lo esperado con «${info.nombre}».` : 'Elige un método en los filtros para ver lo esperado.';

    // B. Distribución de atributos
    const cuentaV = {};
    for (const v of valores) cuentaV[v] = (cuentaV[v] || 0) + 1;
    const espV = info ? Object.fromEntries(info.valorFinal) : {};
    const lo = Math.min(...valores, ...(info ? info.valorFinal.map(x => x[0]) : [])), hi = Math.max(...valores, 18);
    const lb = lienzo();
    const filasB = [];
    const pintarB = () => {
      const rel = E.escalaB === 'pct';
      const d = [];
      filasB.length = 0;
      for (let v = lo; v <= hi; v++) {
        const c = cuentaV[v] || 0, e = espV[v] !== undefined ? espV[v] * nV : null;
        filasB.push([String(v), String(c), pct(c / nV), e === null ? '—' : num(e, 1)]);
        d.push({ etiqueta: String(v), valor: rel ? c / nV : c, esperado: e === null ? null : rel ? e / nV : e, color: v >= 16 ? '#e0b45a' : C.yo,
          tip: [`Resultado ${v}`, [['Veces', String(c)], ['Porcentaje', pct(c / nV)], ['Esperado', e === null ? '—' : `${num(e, 1)} (${pct(e / nV)})`], ['Modificador', signo(mod(v))]]] });
      }
      TG.barras(lb, { datos: d, etiqueta: 'Distribución de los resultados de atributo', formato: rel ? x => num(x * 100, 0) + '%' : x => num(x), eje: 'Resultado del atributo' });
    };
    hijos.push(bloque('Distribución de atributos', `Cuántas veces salió cada resultado entre ${nV} valores. ${notaTeoria}`,
      h('div', { class: 'ta-herramientas' }, conmutador('Escala', [['abs', 'Cantidades'], ['pct', 'Porcentajes']], E.escalaB, v => { E.escalaB = v; pintarB(); }), leyenda([[C.yo, 'Tus resultados'], ...(info ? [[C.teoria, 'Esperado', 'punto']] : [])])),
      lb));
    cuandoVisible(lb, pintarB);
    setTimeout(() => TG.tabla(lb.parentNode, ['Resultado', 'Veces', '%', 'Esperado'], filasB), 0);

    // C. Distribución de modificadores
    const cuentaM = {};
    for (const v of valores) cuentaM[mod(v)] = (cuentaM[mod(v)] || 0) + 1;
    const espM = {};
    if (info) for (const [v, p] of info.valorFinal) espM[mod(v)] = (espM[mod(v)] || 0) + p * nV;
    const ms = Object.keys(cuentaM).concat(Object.keys(espM)).map(Number);
    const lc = lienzo();
    const datosC = [];
    for (let m = Math.min(...ms); m <= Math.max(...ms); m++) {
      const c = cuentaM[m] || 0;
      datosC.push({ etiqueta: signo(m), valor: c, esperado: espM[m] ?? null, color: m < 0 ? C.neg : m === 0 ? C.neu : C.pos,
        tip: [`Modificador ${signo(m)}`, [['Veces', String(c)], ['Porcentaje', pct(c / nV)], ['Esperado', espM[m] === undefined ? '—' : num(espM[m], 1)]]] });
    }
    hijos.push(bloque('Distribución de modificadores', 'Frecuencia de cada modificador de atributo (puntuación 10–11 = ±0).',
      leyenda([[C.neg, 'Negativo'], [C.neu, 'Neutral'], [C.pos, 'Positivo'], ...(info ? [[C.teoria, 'Esperado', 'punto']] : [])]), lc));
    cuandoVisible(lc, () => TG.barras(lc, { datos: datosC, etiqueta: 'Distribución de modificadores', eje: 'Modificador' }));
    TG.tabla(hijos[hijos.length - 1], ['Modificador', 'Veces', 'Esperado'], datosC.map(d => [d.etiqueta, String(d.valor), d.esperado === null ? '—' : num(d.esperado, 1)]));

    // F. Distribución de totales
    const totales = regs.map(r => r.total);
    const tlo = Math.min(...totales), thi = Math.max(...totales);
    const ancho = (thi - tlo) > 30 ? 3 : (thi - tlo) > 14 ? 2 : 1;
    const ini = Math.floor(tlo / ancho) * ancho;
    const datosF = [];
    const espT = info ? info.total : [];
    for (let a = ini; a <= thi; a += ancho) {
      const b = a + ancho - 1;
      const c = totales.filter(t => t >= a && t <= b).length;
      const e = info ? espT.filter(([t]) => t >= a && t <= b).reduce((s, [, p]) => s + p, 0) * totales.length : null;
      const et = ancho === 1 ? String(a) : `${a}–${b}`;
      datosF.push({ etiqueta: et, valor: c, esperado: e, tip: [`Total ${et}`, [['Generaciones', String(c)], ['Esperado', e === null ? '—' : num(e, 1)]]] });
    }
    const lf = lienzo();
    hijos.push(bloque('Distribución de totales', `Frecuencia de las sumas de cada generación (${totales.length}). ${notaTeoria}`, leyenda([[C.yo, 'Tus generaciones'], ...(info ? [[C.teoria, 'Distribución exacta del método', 'punto']] : [])]), lf));
    cuandoVisible(lf, () => TG.barras(lf, { datos: datosF, etiqueta: 'Distribución de los totales', eje: 'Suma de la generación' }));
    TG.tabla(hijos[hijos.length - 1], ['Total', 'Generaciones', 'Esperado'], datosF.map(d => [d.etiqueta, String(d.valor), d.esperado === null ? '—' : num(d.esperado, 1)]));

    // G. Caras del dado
    const conDados = regs.filter(r => r.d);
    if (!conDados.length) {
      hijos.push(bloque('Frecuencia de las caras del dado', '', vacio('🎲', 'Estas generaciones no guardaron sus dados', 'Solo se pueden contar las caras cuando el registro tiene cada d6 (las tiradas diarias sí lo tienen).')));
    } else {
      const lg = lienzo();
      const contarCaras = modo => {
        const c = [0, 0, 0, 0, 0, 0, 0];
        for (const r of conDados) for (const dd of r.d.concat(r.r ? [r.r] : [])) dd[0].forEach((x, i) => { if (modo === 'todos' || (modo === 'usados') === (i !== dd[1])) c[x] = (c[x] || 0) + 1; });
        return c;
      };
      const infoD = info || metodoInfo('4d6-menor-min8-reroll');
      const pintarG = () => {
        const c = contarCaras(E.carasModo);
        const n = c.reduce((s, x) => s + x, 0);
        const esp = infoD && infoD.caras ? Object.fromEntries(infoD.caras[E.carasModo === 'todos' ? 'todos' : E.carasModo === 'usados' ? 'usados' : 'descartados']) : {};
        TG.barras(lg, { etiqueta: 'Frecuencia de las caras del d6', eje: 'Cara del dado', datos: [1, 2, 3, 4, 5, 6].map(k => ({ etiqueta: String(k), valor: c[k], esperado: esp[k] !== undefined ? esp[k] * n : null, color: E.carasModo === 'descartados' ? C.fuera : C.usado,
          tip: [`Cara ${k}`, [['Veces', String(c[k])], ['Porcentaje', pct(c[k] / Math.max(1, n))], ['Esperado', esp[k] === undefined ? '—' : `${num(esp[k] * n, 1)} (${pct(esp[k])})`]]] })) });
        resumenG.textContent = `${n} dados ${E.carasModo === 'todos' ? 'lanzados' : E.carasModo === 'usados' ? 'que contaron' : 'descartados'} en ${conDados.length} generaciones (incluye el reroll).`;
      };
      const resumenG = h('p', { class: 'ta-nota' });
      hijos.push(bloque('Frecuencia de las caras del dado', 'Un dado justo da cada cara 1 de cada 6 veces; el descartado es siempre el menor de los cuatro, por eso abundan los 1 y 2 descartados.',
        h('div', { class: 'ta-herramientas' }, conmutador('Dados', [['todos', 'Todos'], ['usados', 'Usados'], ['descartados', 'Descartados']], E.carasModo, v => { E.carasModo = v; pintarG(); }), leyenda([[C.usado, 'Usados / todos'], [C.fuera, 'Descartados'], [C.teoria, 'Esperado', 'punto']])),
        lg, resumenG));
      cuandoVisible(lg, pintarG);
    }

    // I. Consistencia
    const lcaja = lienzo();
    const explic = h('div', { class: 'ta-explica' });
    hijos.push(bloque('Consistencia', 'Diagrama de caja y bigotes.', lcaja, explic));
    cuandoVisible(lcaja, () => {
      const res = TG.caja(lcaja, { etiqueta: 'Diagrama de caja de los totales y de los valores', series: [{ nombre: 'Totales', datos: totales, color: C.yo }] });
      const lcaja2 = lcaja.querySelector('.ta-caja-valores') || h('div', { class: 'ta-caja-valores' });
      lcaja.appendChild(lcaja2);
      const res2 = TG.caja(lcaja2, { etiqueta: 'Diagrama de caja de los valores individuales', series: [{ nombre: 'Valores', datos: valores, color: C.gremio }] });
      const t = res[0], v = res2[0];
      const sd = desviacion(totales);
      explic.replaceChildren(
        h('p', null, h('b', { text: 'Cómo leerlo. ' }), 'La caja contiene la mitad central de tus generaciones; la raya clara del medio es la mediana (la mitad sacó más, la mitad menos). Los bigotes llegan hasta los resultados habituales y los círculos sueltos son generaciones raras, fuera de lo normal.'),
        h('p', { text: `Tus totales: mediana ${num(t.q2, 1)}; la mitad central está entre ${num(t.q1, 1)} y ${num(t.q3, 1)}${t.atipicos.length ? `; ${t.atipicos.length} ${t.atipicos.length === 1 ? 'generación rara' : 'generaciones raras'} (${t.atipicos.join(', ')})` : ''}.` }),
        h('p', { text: `Valores sueltos: mediana ${num(v.q2, 1)}, mitad central ${num(v.q1, 1)}–${num(v.q3, 1)}.` }),
        sd !== null ? h('p', { text: `Desviación de tus totales: ${num(sd, 2)}${info ? ` (la del método es ${num(info.desvTotal, 2)}: ${sd < info.desvTotal * 0.85 ? 'eres más constante de lo normal' : sd > info.desvTotal * 1.15 ? 'tu suerte oscila más de lo normal' : 'tu constancia es la normal'})` : ''}.` }) : null);
    });
    panel.replaceChildren(...hijos);
  }

  /* ---------- Los designios del destino ---------- */
  function pintarDestino(panel) {
    const d = datos();
    const met = d.metodo || metodoActivo();
    const info = metodoInfo(met);
    const regs = d.regs.filter(r => r.metodo === met && r.estado === 'completa');
    const hijos = [];
    const aviso = h('aside', { class: 'ta-aviso' }, h('span', { 'aria-hidden': 'true', text: '☾' }), h('p', { text: 'Los designios describen la suerte que ya pasó. Cada tirada es independiente: una racha buena o mala no cambia la probabilidad de la siguiente.' }));
    if (!info) {
      panel.replaceChildren(aviso, vacio('?', 'Método sin modelo matemático', `«${metodoNombre(met)}» no tiene todavía una regla conocida para calcular probabilidades exactas.`));
      return;
    }
    hijos.push(h('div', { class: 'ta-destino-cab' },
      h('h2', { text: 'Los designios del destino' }),
      h('p', null, h('b', { text: info.nombre + '. ' }), info.regla),
      info.reroll ? h('p', { class: 'ta-nota', text: 'Con el reroll se calcula la mejor decisión posible (cambiarlo por el valor más bajo si es mayor). Si alguna vez guardaste el reroll para un atributo concreto, tu promedio real puede quedar algo por debajo.' }) : null,
      !d.metodo ? h('p', { class: 'ta-nota', text: `Se muestra el método más usado. Cambia «Método» en los filtros para ver otro.` }) : null));
    hijos.push(aviso);

    const n = regs.length;
    const media = n ? promedio(regs.map(r => r.total)) : null;
    const dif = media === null ? null : media - info.mediaTotal;
    const z = n ? dif / (info.desvTotal / Math.sqrt(n)) : null;
    const lectura = z === null ? '' : Math.abs(z) < 1 ? 'Dentro de lo que cabe esperar del azar.' : Math.abs(z) < 2 ? (z > 0 ? 'Algo favorecido por el destino.' : 'Algo desfavorecido por el destino.') : Math.abs(z) < 3 ? (z > 0 ? 'Claramente favorecido: pasa en menos de 1 de cada 20 archivos.' : 'Claramente desfavorecido: pasa en menos de 1 de cada 20 archivos.') : (z > 0 ? 'Una fortuna extraordinaria.' : 'Una mala racha extraordinaria.');
    const mediaV = n ? promedio(regs.flatMap(r => r.v)) : null;
    const mediaM = n ? promedio(regs.map(r => r.mods)) : null;
    const tarjetas = [
      ['Promedio esperado por generación', num(info.mediaTotal, 4), `exacto; desviación ${num(info.desvTotal, 2)}`],
      ['Promedio esperado por atributo', num(info.mediaValor, 4), info.codigo === '4d6-menor' ? 'el clásico 12,2446' : `clásico sin reglas: 12,2446`],
      ['Modificadores esperados', signoD(info.mediaMods), 'suma de los seis'],
      ['Tu promedio por generación', media === null ? '—' : num(media, 2), n ? `${n} generaciones con este método` : 'sin generaciones'],
      ['Diferencia', dif === null ? '—' : signoD(dif), mediaV === null ? '' : `por atributo ${signoD(mediaV - info.mediaValor)} · mods ${signoD(mediaM - info.mediaMods)}`],
      ['Índice de fortuna', z === null ? '—' : signoD(z, 2), lectura],
    ];
    hijos.push(h('div', { class: 'ta-designios' }, tarjetas.map(([t, v, s], i) => h('div', { class: 'ta-designio', style: `--i:${i}` }, h('span', { text: t }), h('b', { text: v }), h('small', { text: s })))));
    if (z !== null) hijos.push(h('p', { class: 'ta-nota ta-nota-centro', text: 'El índice de fortuna mide cuántas «desviaciones típicas del promedio» te separan de lo esperado: entre −1 y +1 es lo normal; más allá de ±2, raro.' }));

    if (!n) { hijos.push(vacio('🕯', 'Sin generaciones terminadas con este método', 'Con los filtros actuales no hay generaciones de este método que analizar.')); panel.replaceChildren(...hijos); revelar(panel); return; }

    // Percentil de cada generación (si el destino fuera neutral, cada décima tendría un 10 %).
    const pers = regs.map(percentilDe);
    const dec = new Array(10).fill(0);
    for (const p of pers) dec[Math.min(9, Math.floor(p / 10))]++;
    const lp = lienzo();
    hijos.push(bloque('Percentil de cada generación', 'Dónde cae cada una de tus generaciones entre todas las posibles. Si los dados fueran neutrales contigo, cada franja tendría la misma altura (la marca verde).', lp));
    cuandoVisible(lp, () => TG.barras(lp, { etiqueta: 'Percentiles de las generaciones', eje: 'Percentil', datos: dec.map((c, i) => ({ etiqueta: `${i * 10}–${i * 10 + 10}`, valor: c, esperado: n / 10, color: i >= 8 ? '#e0b45a' : i <= 1 ? C.neg : C.yo, tip: [`Percentil ${i * 10}–${i * 10 + 10}`, [['Generaciones', String(c)], ['Esperado', num(n / 10, 1)]]] })) }));

    // Probabilidad de igualar o superar…
    const ultima = regs[regs.length - 1];
    const mejor = regs.reduce((a, b) => b.total > a.total ? b : a);
    const peor = regs.reduce((a, b) => b.total < a.total ? b : a);
    const fila = (t, r) => h('tr', null, h('th', { text: t }), h('td', { text: String(r.total) }), h('td', { text: num(percentilDe(r), 1) }), h('td', { text: pct(cola(info.total, r.total), 2) }), h('td', { text: unoDe(cola(info.total, r.total)) }));
    const unoDe = p => p <= 0 ? '—' : p >= 0.5 ? 'más de la mitad de las veces' : `1 de cada ${num(1 / p, 0)}`;
    hijos.push(bloque('Probabilidad de una generación igual o superior', 'Calculada exactamente con todas las combinaciones posibles de dados.',
      h('div', { class: 'ta-tabla-caja' }, h('table', { class: 'ta-tabla' },
        h('thead', null, h('tr', null, ...['', 'Total', 'Percentil', 'P(igual o más)', 'Frecuencia'].map(t => h('th', { text: t })))),
        h('tbody', null, fila('Tu mejor', mejor), fila('Tu última', ultima), fila('Tu peor', peor)))),
      calculadora(info)));

    // Probabilidad de atributos concretos
    const valorP = Object.fromEntries(info.valor);
    const cuenta = {};
    const nV = regs.length * 6;
    for (const r of regs) for (const v of r.v) cuenta[v] = (cuenta[v] || 0) + 1;
    const espF = Object.fromEntries(info.valorFinal);
    const filasA = [];
    const vs = info.valorFinal.map(x => x[0]);
    for (const v of vs) {
      const pMax = 1 - info.maximo.filter(([m]) => m < v).reduce((s, [, p]) => s + p, 0);
      filasA.push(h('tr', null, h('th', { text: String(v) }), h('td', { text: pct(valorP[v] || 0, 2) }), h('td', { text: pct(cola(info.valor, v), 2) }), h('td', { text: pct(pMax, 1) }), h('td', { text: pct((cuenta[v] || 0) / nV, 1) }), h('td', { text: pct(espF[v] || 0, 1) })));
    }
    hijos.push(bloque('Probabilidad de cada atributo', 'Un valor suelto, antes del reroll; «al menos uno» cuenta la generación completa ya con su reroll.',
      h('div', { class: 'ta-tabla-caja' }, h('table', { class: 'ta-tabla' },
        h('thead', null, h('tr', null, ...['Valor', 'P(exacto)', 'P(ese o más)', 'Al menos uno en la generación', 'Tu frecuencia', 'Frecuencia esperada'].map(t => h('th', { text: t })))),
        h('tbody', null, filasA)))));

    // Observado frente a esperado (chi-cuadrado)
    const obs = vs.map(v => cuenta[v] || 0), esp = vs.map(v => (espF[v] || 0) * nV);
    const chi = chiCuadrado(obs, esp);
    const lo = lienzo();
    hijos.push(bloque('Frecuencia observada frente a esperada', 'Tus resultados de atributo (barras) contra lo que el método da a la larga (marcas).',
      leyenda([[C.yo, 'Observado'], [C.teoria, 'Esperado', 'punto']]), lo,
      chi ? h('p', { class: 'ta-nota', text: `Prueba chi-cuadrado: χ² = ${num(chi.chi, 2)} con ${chi.gl} grados de libertad, p = ${num(chi.p, 3)}. ${chi.p < 0.05 ? 'Tus resultados se apartan de lo habitual más de lo que suele hacerlo el azar (pasa 1 de cada 20 veces por pura casualidad).' : 'Las diferencias son las normales del azar.'}` }) : h('p', { class: 'ta-nota', text: 'Hacen falta más generaciones para una prueba estadística fiable.' })));
    cuandoVisible(lo, () => TG.barras(lo, { etiqueta: 'Frecuencia observada frente a esperada', eje: 'Resultado', datos: vs.map((v, i) => ({ etiqueta: String(v), valor: obs[i], esperado: esp[i], tip: [`Resultado ${v}`, [['Observado', String(obs[i])], ['Esperado', num(esp[i], 1)], ['Diferencia', signoD(obs[i] - esp[i], 1)]]] })) }));

    // El reroll
    if (info.reroll) {
      const conR = regs.filter(r => r.r && r.d);
      if (conR.length) {
        let mejora = 0, cambio = 0, ganado = 0, posible = 0, acierto = 0;
        for (const r of conR) {
          const orig = r.d.map(dd => valorOriginal(dd, info));
          const rv = valorOriginal(r.r, info);
          const menor = Math.min(...orig);
          const optimo = Math.max(0, rv - menor);
          posible += optimo;
          if (rv > menor) mejora++;
          if (r.cambiado !== null) { cambio++; ganado += rv - orig[r.cambiado]; }
          if ((optimo > 0 && r.cambiado !== null && orig[r.cambiado] === menor) || (optimo === 0 && r.cambiado === null)) acierto++;
        }
        hijos.push(bloque('La séptima tirada', 'Cómo aprovechaste el reroll de la mesa.',
          h('div', { class: 'ta-designios' },
            [['El reroll superaba tu valor más bajo', pct(mejora / conR.length, 0), `esperado ${pct(info.probCambio, 1)}`],
              ['Lo cambiaste', pct(cambio / conR.length, 0), `${cambio} de ${conR.length} veces`],
              ['Puntos ganados con el reroll', signoD(ganado, 0), `de ${num(posible)} posibles con la decisión que más suma`],
              ['Decisiones de máxima suma', pct(acierto / conR.length, 0), 'cambiar el menor si el reroll es mayor']]
              .map(([t, v, s], i) => h('div', { class: 'ta-designio', style: `--i:${i}` }, h('span', { text: t }), h('b', { text: v }), h('small', { text: s }))))));
      }
    }
    panel.replaceChildren(...hijos);
  }
  function calculadora(info) {
    const tmin = info.total[0][0], tmax = info.total[info.total.length - 1][0];
    const ini = Math.round(info.mediaTotal + info.desvTotal);
    const entrada = h('input', { type: 'range', min: tmin, max: tmax, value: ini, 'aria-label': 'Total a consultar' });
    const salida = h('output', { class: 'ta-calc-salida', 'aria-live': 'polite' });
    const poner = () => {
      const t = Number(entrada.value);
      const p = cola(info.total, t);
      salida.replaceChildren(h('b', { text: String(t) }), h('span', { text: ` · P(igual o más) = ${pct(p, 2)} (${p >= 0.5 ? 'más de la mitad de las veces' : p > 0 ? '1 de cada ' + num(1 / p, 0) : 'imposible'}) · percentil ${num(percentil(info.total, t), 1)}` }));
    };
    entrada.addEventListener('input', poner);
    poner();
    return h('div', { class: 'ta-calc' }, h('label', { text: 'Consulta un total: ' }), entrada, salida);
  }

  /* ---------- Comparativas ---------- */
  async function pintarComparativas(panel) {
    const metodos = E.inicio.opciones.metodos.filter(m => m.n > 0);
    if (!metodos.length) { panel.replaceChildren(vacioGlobal()); return; }
    const met = filtros().metodo || metodoActivo();
    panel.replaceChildren(cargando('Consultando los archivos del gremio…'));
    const g = await cargarGremio(met);
    const info = metodoInfo(met);
    const hijos = [h('div', { class: 'ta-destino-cab' }, h('h2', { text: 'Tú frente al gremio' }),
      h('p', { text: `Solo se comparan generaciones del mismo método: «${metodoNombre(met)}». Cambia «Método» en los filtros para comparar otro. El gremio se cuenta entero (sin tus filtros de fecha o personaje) y de forma anónima.` }))];
    if (!g.yo || !g.gremio) { hijos.push(vacio('⚔', 'Sin datos para comparar', 'Hace falta al menos una generación terminada tuya con este método.')); panel.replaceChildren(...hijos); return; }
    if (g.nJugadores < 2) hijos.push(h('p', { class: 'ta-nota', text: 'Por ahora eres el único con generaciones de este método: el «gremio» eres tú.' }));
    const metricas = [
      ['Promedio de atributos', 'mediaValor', 2, v => num(v, 2), info ? info.mediaValor : null, true],
      ['Promedio de totales', 'mediaTotal', 2, v => num(v, 2), info ? info.mediaTotal : null, true],
      ['Promedio de modificadores', 'mediaMods', 2, v => signoD(v), info ? info.mediaMods : null, true],
      [`Resultados altos (${E.inicio.umbral.alto}+)`, 'altos', 3, v => pct(v), info ? cola(info.valorFinal, E.inicio.umbral.alto) : null, true],
      [`Resultados bajos (${E.inicio.umbral.bajo} o menos)`, 'bajos', 3, v => pct(v), info ? 1 - cola(info.valorFinal, E.inicio.umbral.bajo + 1) : null, false],
      ['Variación de los totales', 'desv', 2, v => num(v, 2), info ? info.desvTotal : null, null],
    ];
    const filas = metricas.map(([t, k, , f, teo, masEsMejor], i) => {
      const yo = g.yo[k], gr = g.gremio[k];
      const vals = [yo, gr].concat(teo !== null ? [teo] : []);
      const rango = Math.max(...vals) - Math.min(...vals);
      const ancho = Math.max(rango * 2.2, Math.abs(gr) * 0.06, k === 'altos' || k === 'bajos' ? 0.04 : 0.5);
      const centro = (Math.max(...vals) + Math.min(...vals)) / 2;
      const lo = centro - ancho / 2, hi = centro + ancho / 2;
      const pos = v => `${((v - lo) / (hi - lo)) * 100}%`;
      const dif = yo - gr;
      const empate = Math.abs(dif) < (k === 'altos' || k === 'bajos' ? 0.0005 : 0.005);
      const bueno = masEsMejor === null || empate ? null : (masEsMejor ? dif > 0 : dif < 0);
      const texto = k === 'desv' ? (empate ? 'igual de constante que el gremio' : dif < 0 ? 'más constante que el gremio' : 'más variable que el gremio')
        : empate ? 'igual que el gremio' : (k === 'altos' || k === 'bajos' ? signoD(dif * 100, 1) + ' puntos porcentuales' : signoD(dif) + ' frente al gremio');
      const marca = (clase, v, nombre) => h('span', { class: 'ta-pista-marca ' + clase, style: `left:${pos(v)}`, title: `${nombre}: ${f(v)}` }, h('i'), h('em', { text: `${nombre} ${f(v)}` }));
      return h('div', { class: 'ta-metrica', style: `--i:${i}` },
        h('p', { class: 'ta-metrica-titulo' }, h('b', { text: t }), h('span', { class: bueno === null ? '' : bueno ? 'ta-tono-sube' : 'ta-tono-baja', text: texto })),
        h('div', { class: 'ta-pista', role: 'img', 'aria-label': `${t}: tú ${f(yo)}, gremio ${f(gr)}${teo !== null ? ', teoría ' + f(teo) : ''}` },
          h('small', { class: 'ta-pista-lim', text: f(lo) }), h('small', { class: 'ta-pista-lim der', text: f(hi) }),
          teo !== null ? marca('teoria', teo, 'Teoría') : null, marca('gremio', gr, 'Gremio'), marca('yo', yo, 'Tú')));
    });
    hijos.push(bloque('Métricas', `Cada línea es un tramo corto alrededor de los tres valores, para que se vean las diferencias pequeñas. Tus ${g.yo.n} generaciones frente a las ${g.gremio.n} del gremio (${g.nJugadores} ${g.nJugadores === 1 ? 'aventurero' : 'aventureros'}).`, h('div', { class: 'ta-metricas' }, filas)));
    // Puntos anónimos
    const lp = lienzo();
    hijos.push(bloque('Tu lugar entre los aventureros', 'Cada punto violeta es el promedio por generación de otro aventurero (sin nombres). El dorado eres tú.', lp,
      h('p', { class: 'ta-nota', text: (() => { const pos = g.jugadores.filter(x => x.mediaTotal > g.yo.mediaTotal).length + 1; return `Estás en el puesto ${pos} de ${g.nJugadores} por promedio de totales.`; })() })));
    cuandoVisible(lp, () => TG.puntos(lp, {
      etiqueta: 'Promedio por generación de cada aventurero', decimales: 1,
      puntos: g.jugadores.map(x => ({ valor: x.mediaTotal, yo: x.yo, tip: [x.yo ? 'Tú' : 'Un aventurero', [['Promedio', num(x.mediaTotal, 2)], ['Generaciones', String(x.n)]]] })),
      refs: [{ valor: g.gremio.mediaTotal, nombre: 'Gremio', color: C.gremio }, ...(info ? [{ valor: info.mediaTotal, nombre: 'Teoría', color: C.teoria }] : [])],
    }));
    hijos.push(bloque('Comparar dos generaciones', 'En Historial, marca «Comparar» en dos tarjetas y pulsa «Comparar» abajo.', h('button', { type: 'button', class: 'favor-btn', onclick: () => abrir('historial'), text: 'Ir al historial' })));
    panel.replaceChildren(...hijos);
  }

  /* ---------- Historial ---------- */
  async function pintarHistorial(panel) {
    const f = filtros();
    const ordenSel = h('select', { 'aria-label': 'Ordenar' }, [['recientes', 'Más recientes'], ['antiguas', 'Más antiguas'], ['mejores', 'Mejor total'], ['peores', 'Peor total']].map(([v, t]) => h('option', { value: v, text: t, selected: v === (E.orden || 'recientes') })));
    ordenSel.addEventListener('change', () => { E.orden = ordenSel.value; E.pagina = 1; dibujar('historial', true); });
    const lista = h('div', { class: 'ta-historial', 'aria-busy': 'true' }, cargando('Pasando las páginas…'));
    panel.replaceChildren(h('div', { class: 'ta-herramientas' }, h('label', { class: 'ta-orden' }, 'Orden ', ordenSel)), lista);
    const q = { accion: 'historial', pagina: E.pagina, orden: E.orden || 'recientes' };
    for (const [k, v] of Object.entries(f)) if (v !== null && v !== '') q[k] = v;
    const j = await api(q);
    Object.assign(E.personajes, j.personajes || {});
    lista.setAttribute('aria-busy', 'false');
    if (!j.registros.length) { lista.replaceChildren(vacio('📜', 'Ninguna página coincide', 'No hay generaciones con estos filtros.')); return; }
    lista.replaceChildren(h('p', { class: 'ta-nota', text: `${j.total} ${j.total === 1 ? 'generación' : 'generaciones'} · página ${j.pagina} de ${j.paginas}` }), ...j.registros.map(tarjeta));
    if (j.paginas > 1) {
      const pag = h('nav', { class: 'ta-paginas', 'aria-label': 'Páginas del historial' });
      const ir = p => { E.pagina = p; dibujar('historial', true); $('#ta-pestanas').scrollIntoView({ behavior: quieto() ? 'auto' : 'smooth', block: 'start' }); };
      pag.appendChild(h('button', { type: 'button', class: 'favor-btn', disabled: j.pagina <= 1, onclick: () => ir(j.pagina - 1), text: '‹ Anterior' }));
      const desde = Math.max(1, j.pagina - 2), hasta = Math.min(j.paginas, desde + 4);
      for (let p = desde; p <= hasta; p++) pag.appendChild(h('button', { type: 'button', class: 'favor-btn' + (p === j.pagina ? ' actual' : ''), 'aria-current': p === j.pagina ? 'page' : null, onclick: () => ir(p), text: String(p) }));
      pag.appendChild(h('button', { type: 'button', class: 'favor-btn', disabled: j.pagina >= j.paginas, onclick: () => ir(j.pagina + 1), text: 'Siguiente ›' }));
      lista.appendChild(pag);
    }
  }
  function tarjeta(r) {
    E.histCache.set(r.id, r);
    const p = percentilDe(r);
    const c = clase(p);
    const marca = h('input', { type: 'checkbox', checked: E.comparar.has(r.id), 'aria-label': 'Comparar esta generación' });
    marca.addEventListener('change', () => {
      if (marca.checked) { if (E.comparar.size >= 2) { const primero = E.comparar.keys().next().value; E.comparar.delete(primero); document.querySelectorAll(`[data-id="${primero}"] .ta-comparar input`).forEach(x => { x.checked = false; }); } E.comparar.set(r.id, r); }
      else E.comparar.delete(r.id);
      barraComparar();
    });
    const det = h('details', { class: `ta-tarjeta ta-clase-${c.id}`, 'data-id': String(r.id) },
      h('summary', null,
        h('span', { class: 'ta-tarjeta-fecha' }, h('b', { text: fechaDia(r.dia) }), h('small', { text: fechaHora(r.en).split(',').pop().trim() })),
        h('span', { class: 'ta-tarjeta-meta' }, h('span', { text: nombrePj(r.pj) }), h('small', { text: metodoNombre(r.metodo) + (r.estado !== 'completa' ? ' · ' + estadoNombre(r.estado) : '') })),
        h('span', { class: 'ta-gemas' }, r.v.map((v, i) => gema(v, r.cambiado === i ? 'ta-gema-reroll' : ''))),
        h('span', { class: 'ta-tarjeta-total' }, h('b', { text: r.total === null ? '—' : String(r.total) }), h('small', { text: 'mods ' + signo(r.mods) })),
        h('span', { class: 'ta-tarjeta-pct' }, h('b', { text: p === null ? '—' : num(p, 0) }), h('small', { text: 'percentil' })),
        insignia(p)),
      h('div', { class: 'ta-tarjeta-cuerpo' }, detalleDados(r),
        h('label', { class: 'ta-comparar' }, marca, ' Comparar')));
    return det;
  }
  function dadoCara(x, fuera) {
    const n = h('span', { class: 'ta-dado' + (fuera ? ' fuera' : ''), 'aria-label': (fuera ? 'descartado ' : '') + x });
    const puntos = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] }[x];
    for (let i = 1; i <= 9; i++) n.appendChild(h('i', { class: puntos && puntos.includes(i) ? 'p' : '' }));
    if (!puntos) n.textContent = String(x);
    return n;
  }
  function detalleDados(r) {
    const info = metodoInfo(r.metodo);
    const cont = h('div', { class: 'ta-detalle' });
    if (!r.d) {
      cont.appendChild(h('p', { class: 'ta-nota', text: 'Esta generación no guardó los dados uno a uno: solo sus seis valores.' }));
    } else {
      const lista = h('ol', { class: 'ta-dados-lista' });
      r.d.forEach((dd, i) => {
        const orig = valorOriginal(dd, info);
        const suma = dd[3] ?? dd[0].reduce((s, x, k) => s + (k === dd[1] ? 0 : x), 0);
        const usados = dd[0].filter((_, k) => k !== dd[1]);
        const calc = `${usados.join(' + ')}${dd[1] >= 0 ? ` (${dd[0][dd[1]]} fuera)` : ''} = ${suma}${dd[2] ? ` → ${orig} (mínimo de la mesa)` : ''}`;
        const final = r.v[i];
        lista.appendChild(h('li', { class: r.cambiado === i ? 'cambiado' : '' },
          h('span', { class: 'ta-dados-num', text: ROMANOS[i] }),
          h('span', { class: 'ta-dados-fila' }, dd[0].map((x, k) => dadoCara(x, k === dd[1]))),
          h('span', { class: 'ta-dados-calc', text: calc }),
          h('span', { class: 'ta-dados-final' }, r.cambiado === i ? h('s', { text: String(orig) }) : null, h('b', { text: String(final ?? '—') }), h('small', { text: final === null ? '' : signo(mod(final)) }))));
      });
      if (r.r) {
        const orig = valorOriginal(r.r, info);
        const suma = r.r[3] ?? r.r[0].reduce((s, x, k) => s + (k === r.r[1] ? 0 : x), 0);
        lista.appendChild(h('li', { class: 'reroll' },
          h('span', { class: 'ta-dados-num', text: '↻' }),
          h('span', { class: 'ta-dados-fila' }, r.r[0].map((x, k) => dadoCara(x, k === r.r[1]))),
          h('span', { class: 'ta-dados-calc', text: `Reroll: ${suma}${r.r[2] ? ` → ${orig}` : ''}` }),
          h('span', { class: 'ta-dados-final' }, h('small', { text: r.estado === 'pendiente' ? 'sin decidir' : r.cambiado === null ? 'descartado' : `cambió el ${ROMANOS[r.cambiado]}` }))));
      }
      cont.appendChild(lista);
    }
    const p = percentilDe(r);
    cont.appendChild(h('dl', { class: 'ta-datos-gen' },
      h('dt', { text: 'Suma' }), h('dd', { text: r.total === null ? '—' : `${r.v.join(' + ')} = ${r.total}` }),
      h('dt', { text: 'Promedio' }), h('dd', { text: r.total === null ? '—' : num(r.total / 6, 2) }),
      h('dt', { text: 'Modificadores' }), h('dd', { text: r.v.every(v => v !== null) ? `${r.v.map(v => signo(mod(v))).join(' ')} = ${signo(r.mods)}` : '—' }),
      h('dt', { text: 'Percentil' }), h('dd', { text: p === null ? '—' : `${num(p, 1)} · P(igual o más) ${pct(cola(info.total, r.total), 2)}` }),
      h('dt', { text: 'Lanzada' }), h('dd', { text: fechaHora(r.en) }),
      r.elegida ? h('dt', { text: 'Decidida' }) : null, r.elegida ? h('dd', { text: fechaHora(r.elegida) }) : null,
      h('dt', { text: 'Origen' }), h('dd', { text: r.fuente === 'tirada-diaria' ? 'Tirada diaria (Dados)' : r.fuente })));
    return cont;
  }
  function verRegistro(r) {
    dialogo(`${fechaDia(r.dia)} · total ${r.total ?? '—'}`, h('div', null, h('div', { class: 'ta-gemas ta-gemas-grandes' }, r.v.map((v, i) => gema(v, r.cambiado === i ? 'ta-gema-reroll' : ''))), h('p', null, insignia(percentilDe(r)), ' ', h('span', { class: 'ta-nota', text: `${metodoNombre(r.metodo)} · ${nombrePj(r.pj)}` })), detalleDados(r)));
  }
  function dialogo(titulo, cuerpo) {
    const d = $('#ta-dialogo');
    $('#ta-dialogo-titulo').textContent = titulo;
    $('#ta-dialogo-cuerpo').replaceChildren(cuerpo);
    TG.tip.ocultar();
    if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', '');
  }
  $('#ta-dialogo-cerrar').addEventListener('click', () => $('#ta-dialogo').close());
  $('#ta-dialogo').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });

  function barraComparar() {
    const b = $('#ta-comparar-barra');
    b.hidden = E.comparar.size === 0 || E.tab !== 'historial';
    $('#ta-comparar-texto').textContent = E.comparar.size === 1 ? 'Elige otra generación para comparar.' : 'Dos generaciones listas.';
    $('#ta-comparar-ver').disabled = E.comparar.size !== 2;
  }
  $('#ta-comparar-limpiar').addEventListener('click', () => { E.comparar.clear(); document.querySelectorAll('.ta-comparar input').forEach(x => { x.checked = false; }); barraComparar(); });
  $('#ta-comparar-ver').addEventListener('click', () => {
    const [a, b] = [...E.comparar.values()];
    if (!a || !b) return;
    const col = (r, otro) => h('div', { class: 'ta-cmp-col' },
      h('h3', { text: fechaDia(r.dia) }), h('p', { class: 'ta-nota', text: `${nombrePj(r.pj)} · ${metodoNombre(r.metodo)}` }),
      h('ol', { class: 'ta-cmp-valores' }, r.v.map((v, i) => {
        const d = v !== null && otro.v[i] !== null ? v - otro.v[i] : null;
        return h('li', null, h('span', { text: ROMANOS[i] }), gema(v, r.cambiado === i ? 'ta-gema-reroll' : ''), h('small', { class: d > 0 ? 'ta-tono-sube' : d < 0 ? 'ta-tono-baja' : '', text: d === null ? '' : signo(d) }));
      })),
      h('dl', { class: 'ta-datos-gen' },
        h('dt', { text: 'Total' }), h('dd', { text: String(r.total ?? '—') }),
        h('dt', { text: 'Promedio' }), h('dd', { text: r.total === null ? '—' : num(r.total / 6, 2) }),
        h('dt', { text: 'Modificadores' }), h('dd', { text: signo(r.mods) }),
        h('dt', { text: 'Percentil' }), h('dd', { text: percentilDe(r) === null ? '—' : num(percentilDe(r), 1) }),
        h('dt', { text: 'Ordenados' }), h('dd', { text: r.v.slice().sort((x, y) => y - x).join(' · ') })),
      insignia(percentilDe(r)));
    const dt = a.total !== null && b.total !== null ? a.total - b.total : null;
    dialogo('Dos generaciones frente a frente', h('div', null,
      h('div', { class: 'ta-cmp' }, col(a, b), h('div', { class: 'ta-cmp-vs', 'aria-hidden': 'true', text: '⚔' }), col(b, a)),
      dt !== null ? h('p', { class: 'ta-nota ta-nota-centro', text: dt === 0 ? 'Empatan en el total.' : `La del ${fechaDia(dt > 0 ? a.dia : b.dia)} suma ${Math.abs(dt)} ${Math.abs(dt) === 1 ? 'punto' : 'puntos'} más.` }) : null));
  });

  /* ---------- arranque ---------- */
  function prepararFiltros() {
    const o = E.inicio.opciones;
    const sm = forma.metodo;
    sm.replaceChildren(h('option', { value: '', text: 'Todos los métodos' }), ...o.metodos.map(m => h('option', { value: m.codigo, text: `${m.nombre} (${m.n})` })));
    sm.value = o.metodos.length ? o.metodos[0].codigo : '';
    const sp = forma.personaje;
    sp.replaceChildren(h('option', { value: '', text: 'Todos' }), ...(o.sinPersonaje ? [h('option', { value: '-', text: `Sin personaje (${o.sinPersonaje})` })] : []), ...o.personajes.map(p => h('option', { value: p.id, text: `${p.nombre} (${p.n})` })));
    for (const p of o.personajes) E.personajes[p.id] = p.nombre;
    // Por defecto el método más usado (las comparaciones solo valen entre métodos iguales).
    forma.querySelector('[name=metodo] option[value=""]').defaultSelected = false;
    if (o.metodos.length) sm.querySelector(`option[value="${CSS.escape(o.metodos[0].codigo)}"]`).defaultSelected = true;
    if (window.matchMedia('(min-width: 900px)').matches) $('#ta-filtros').open = true;
  }
  async function arrancar() {
    try {
      E.inicio = await api({ accion: 'inicio' });
    } catch (e) {
      $('#ta-nombre').textContent = 'Archivo de Tiradas';
      $('#ta-sub').textContent = e.message;
      $('#panel-resumen').replaceChildren(vacio('⚠', 'No se pudo abrir el archivo', e.message, h('button', { class: 'favor-btn', type: 'button', onclick: () => location.reload(), text: 'Reintentar' })));
      return;
    }
    pintarCabecera();
    pintarFichas();
    prepararFiltros();
    abrir((location.hash || '').slice(1) || 'resumen', true);
  }
  window.addEventListener('hashchange', () => { if (E.inicio) abrir((location.hash || '').slice(1) || 'resumen', true); });
  arrancar();
})();
