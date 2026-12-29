/*
 * Archivo de Tiradas · gráficos en SVG hechos a mano (sin librerías).
 * Todo el texto entra con textContent (nunca innerHTML con datos).
 * window.TG = { barras, linea, calor, caja, calendario, puntos, tabla, tip }
 */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  // Sin animación si el usuario lo pide o si solo se redibuja (p. ej. al cambiar el tamaño).
  const quieto = () => window.TG_CALMO === true || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Colores (validados para el fondo oscuro del gremio).
  const C = {
    yo: '#c98f35', gremio: '#9d86e9', teoria: '#3fa58c',
    neg: '#d0584f', neu: '#8a8172', pos: '#3fa58c',
    usado: '#c98f35', fuera: '#d0584f',
    eje: 'rgba(226,190,109,.28)', rejilla: 'rgba(226,190,109,.09)', texto: '#cdb98f', tinta: '#f1e4c6',
  };

  function el(tag, attrs, padre) {
    const n = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) if (attrs[k] !== null && attrs[k] !== undefined) n.setAttribute(k, attrs[k]);
    if (padre) padre.appendChild(n);
    return n;
  }
  function txt(padre, x, y, texto, attrs) {
    const t = el('text', Object.assign({ x, y, fill: C.texto, 'font-size': 12 }, attrs || {}), padre);
    t.textContent = texto;
    return t;
  }
  function lienzo(cont, alto, etiqueta) {
    cont.replaceChildren();
    const ancho = Math.max(280, Math.round(cont.clientWidth || cont.getBoundingClientRect().width || 600));
    const svg = el('svg', { viewBox: `0 0 ${ancho} ${alto}`, width: '100%', height: alto, role: 'img', 'aria-label': etiqueta || '', class: 'tg-svg' }, cont);
    return { svg, ancho, alto };
  }
  const num = (v, d = 0) => (v === null || v === undefined || Number.isNaN(v)) ? '—' : Number(v).toLocaleString('es-CL', { minimumFractionDigits: d, maximumFractionDigits: d });
  const pct = (v, d = 1) => (v === null || v === undefined) ? '—' : num(v * 100, d) + ' %';

  function ticks(min, max, n) {
    if (max <= min) max = min + 1;
    const paso0 = (max - min) / Math.max(1, n);
    const pot = Math.pow(10, Math.floor(Math.log10(paso0)));
    const paso = [1, 2, 2.5, 5, 10].map(m => m * pot).find(p => p >= paso0) || paso0;
    const o = [];
    for (let v = Math.ceil(min / paso) * paso; v <= max + 1e-9; v += paso) o.push(+v.toFixed(6));
    return o;
  }

  /* ---------- Información emergente ---------- */
  const tip = {
    nodo: null,
    mostrar(ev, titulo, lineas, ancla) {
      if (!this.nodo) this.nodo = document.getElementById('ta-tip');
      const n = this.nodo;
      if (!n) return;
      n.replaceChildren();
      const h = document.createElement('strong');
      h.textContent = titulo;
      n.appendChild(h);
      for (const [k, v] of lineas || []) {
        const p = document.createElement('span');
        const a = document.createElement('em');
        a.textContent = k;
        p.appendChild(a);
        p.appendChild(document.createTextNode(' ' + v));
        n.appendChild(p);
      }
      n.hidden = false;
      let x, y;
      if (ev && ev.clientX !== undefined && ev.type !== 'focus') { x = ev.clientX; y = ev.clientY; }
      else {
        const r = (ancla || ev.target).getBoundingClientRect();
        x = r.left + r.width / 2; y = r.top;
      }
      const w = n.offsetWidth, hgt = n.offsetHeight;
      const px = Math.min(window.innerWidth - w - 8, Math.max(8, x - w / 2));
      const py = y - hgt - 14 < 8 ? y + 18 : y - hgt - 14;
      n.style.transform = `translate(${Math.round(px)}px, ${Math.round(py)}px)`;
    },
    ocultar() { if (this.nodo) this.nodo.hidden = true; },
  };
  document.addEventListener('scroll', () => tip.ocultar(), { passive: true });

  /** Conecta ratón, toque y teclado a una marca: su zona sensible es más grande que la marca. */
  function sensible(nodo, titulo, lineas, alClic) {
    nodo.setAttribute('tabindex', '0');
    nodo.setAttribute('focusable', 'true');
    nodo.setAttribute('aria-label', titulo + '. ' + (lineas || []).map(l => l.join(' ')).join('. '));
    const ver = ev => tip.mostrar(ev, titulo, lineas, nodo);
    nodo.addEventListener('pointerenter', ver);
    nodo.addEventListener('pointermove', ver);
    nodo.addEventListener('pointerleave', () => tip.ocultar());
    nodo.addEventListener('focus', ver);
    nodo.addEventListener('blur', () => tip.ocultar());
    if (alClic) {
      nodo.style.cursor = 'pointer';
      nodo.addEventListener('click', alClic);
      nodo.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); alClic(e); } });
    }
  }

  function animarEntrada(svg) {
    if (quieto()) return;
    svg.classList.add('tg-entrando');
    requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.remove('tg-entrando')));
  }

  /**
   * Barras verticales.
   * o.datos: [{ etiqueta, valor, color?, esperado?, tip: [titulo, lineas] }]
   * o.formato: (v) => texto del eje; o.esperadoNombre
   */
  function barras(cont, o) {
    const alto = o.alto || 260;
    const { svg, ancho } = lienzo(cont, alto, o.etiqueta);
    const m = { i: 44, d: 12, a: 16, b: 34 };
    const w = ancho - m.i - m.d, h = alto - m.a - m.b;
    const maxV = Math.max(1e-9, ...o.datos.map(d => Math.max(d.valor || 0, d.esperado || 0)));
    const ys = ticks(0, maxV, 4);
    const paso = ys.length > 1 ? ys[1] - ys[0] : maxV;
    while (ys[ys.length - 1] < maxV - 1e-9) ys.push(+(ys[ys.length - 1] + paso).toFixed(6));
    const top = ys[ys.length - 1] || maxV;
    const y = v => m.a + h - (v / top) * h;
    for (const t of ys) {
      el('line', { x1: m.i, x2: m.i + w, y1: y(t), y2: y(t), stroke: C.rejilla }, svg);
      txt(svg, m.i - 6, y(t) + 4, o.formato ? o.formato(t) : num(t), { 'text-anchor': 'end', 'font-size': 11 });
    }
    el('line', { x1: m.i, x2: m.i + w, y1: m.a + h, y2: m.a + h, stroke: C.eje }, svg);
    const n = o.datos.length;
    const banda = w / n;
    const bw = Math.max(3, Math.min(46, banda * 0.72));
    const cadaCuanto = Math.ceil(n / Math.max(1, Math.floor(w / 28)));
    const grupo = el('g', { class: 'tg-barras' }, svg);
    o.datos.forEach((d, i) => {
      const cx = m.i + banda * i + banda / 2;
      const v = d.valor || 0;
      const yy = y(v);
      const alto = Math.max(0, m.a + h - yy);
      const r = Math.min(4, bw / 2, alto);
      // Barra con el extremo de datos redondeado y la base recta.
      const x0 = cx - bw / 2, x1 = cx + bw / 2, base = m.a + h;
      const dPath = alto <= 0 ? '' : `M${x0},${base}V${yy + r}Q${x0},${yy} ${x0 + r},${yy}H${x1 - r}Q${x1},${yy} ${x1},${yy + r}V${base}Z`;
      const g = el('g', { class: 'tg-barra', style: `--i:${i}` }, grupo);
      el('rect', { x: cx - banda / 2, y: m.a, width: banda, height: h, fill: 'transparent' }, g);
      if (dPath) el('path', { d: dPath, fill: d.color || C.yo, class: 'tg-barra-relleno' }, g);
      if (d.esperado !== undefined && d.esperado !== null) {
        const ye = y(d.esperado);
        el('line', { x1: cx - bw / 2 - 3, x2: cx + bw / 2 + 3, y1: ye, y2: ye, stroke: C.teoria, 'stroke-width': 2, 'stroke-linecap': 'round', class: 'tg-esperado' }, g);
        el('circle', { cx, cy: ye, r: 3, fill: C.teoria, stroke: '#16100b', 'stroke-width': 1.5, class: 'tg-esperado' }, g);
      }
      if (i % cadaCuanto === 0) txt(svg, cx, base + 16, d.etiqueta, { 'text-anchor': 'middle', 'font-size': 11 });
      if (d.tip) sensible(g, d.tip[0], d.tip[1], d.clic);
    });
    if (o.eje) txt(svg, m.i + w / 2, alto - 2, o.eje, { 'text-anchor': 'middle', 'font-size': 11, fill: '#9c8a68' });
    animarEntrada(svg);
    return svg;
  }

  /**
   * Línea cronológica con referencias horizontales.
   * o.puntos: [{ x: índice, y, etiqueta, tip, destacado? }]
   * o.refs: [{ valor, nombre, color, guion? }]; o.media: serie suavizada opcional
   */
  function linea(cont, o) {
    const alto = o.alto || 300;
    const { svg, ancho } = lienzo(cont, alto, o.etiqueta);
    const m = { i: 40, d: ancho < 520 ? 74 : 92, a: 16, b: 30 };
    const w = ancho - m.i - m.d, h = alto - m.a - m.b;
    const valores = o.puntos.map(p => p.y).concat((o.refs || []).map(r => r.valor)).filter(v => v !== null && v !== undefined);
    let minV = Math.min(...valores), maxV = Math.max(...valores);
    const holgura = Math.max(2, (maxV - minV) * 0.08);
    minV -= holgura; maxV += holgura;
    const ys = ticks(minV, maxV, 5);
    const n = o.puntos.length;
    const x = i => m.i + (n <= 1 ? w / 2 : (i / (n - 1)) * w);
    const y = v => m.a + h - ((v - minV) / (maxV - minV)) * h;
    for (const t of ys) {
      if (t < minV || t > maxV) continue;
      el('line', { x1: m.i, x2: m.i + w, y1: y(t), y2: y(t), stroke: C.rejilla }, svg);
      txt(svg, m.i - 6, y(t) + 4, num(t), { 'text-anchor': 'end', 'font-size': 11 });
    }
    // Etiquetas del eje x: primera, última y algunas intermedias.
    const marcas = Math.min(n, Math.max(2, Math.floor(w / 110)));
    for (let k = 0; k < marcas; k++) {
      const i = marcas === 1 ? 0 : Math.round(k * (n - 1) / (marcas - 1));
      txt(svg, x(i), alto - 8, o.puntos[i].etiqueta, { 'text-anchor': k === 0 ? 'start' : k === marcas - 1 ? 'end' : 'middle', 'font-size': 11 });
    }
    // Referencias con su nombre al final (identidad sin depender del color).
    const usados = [];
    for (const r of o.refs || []) {
      if (r.valor === null || r.valor === undefined) continue;
      el('line', { x1: m.i, x2: m.i + w, y1: y(r.valor), y2: y(r.valor), stroke: r.color, 'stroke-width': 2, 'stroke-dasharray': r.guion || null, opacity: .9, class: 'tg-ref' }, svg);
      let ly = y(r.valor) + 4;
      while (usados.some(u => Math.abs(u - ly) < 13)) ly += 13;
      usados.push(ly);
      txt(svg, m.i + w + 6, ly, r.nombre + ' ' + num(r.valor, 1), { 'font-size': 11, fill: C.tinta });
      el('rect', { x: m.i + w + 1, y: ly - 7, width: 3, height: 8, fill: r.color }, svg);
    }
    if (o.media && o.media.length > 1) {
      const d = o.media.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join('');
      el('path', { d, fill: 'none', stroke: C.tinta, 'stroke-width': 1.5, opacity: .45, 'stroke-linejoin': 'round' }, svg);
    }
    const dLinea = o.puntos.map((p, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(p.y).toFixed(1)).join('');
    const camino = el('path', { d: dLinea, fill: 'none', stroke: C.yo, 'stroke-width': 2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', class: 'tg-trazo' }, svg);
    if (!quieto()) {
      const largo = camino.getTotalLength ? camino.getTotalLength() : 0;
      if (largo) {
        camino.style.strokeDasharray = largo;
        camino.style.strokeDashoffset = largo;
        requestAnimationFrame(() => { camino.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(.3,.7,.2,1)'; camino.style.strokeDashoffset = 0; });
      }
    }
    // Puntos (radio ≥ 4) con zona sensible del ancho de su franja.
    const franja = n <= 1 ? w : w / (n - 1);
    const muchos = n > Math.max(40, w / 7);
    o.puntos.forEach((p, i) => {
      const g = el('g', { class: 'tg-punto', style: `--i:${Math.min(i, 60)}` }, svg);
      el('rect', { x: x(i) - Math.max(6, franja / 2), y: m.a, width: Math.max(12, franja), height: h, fill: 'transparent' }, g);
      if (!muchos || p.destacado) {
        el('circle', { cx: x(i), cy: y(p.y), r: p.destacado ? 6 : 4, fill: p.destacado ? '#f6d38a' : C.yo, stroke: '#16100b', 'stroke-width': 2 }, g);
      }
      if (p.tip) sensible(g, p.tip[0], p.tip[1], p.clic);
    });
    animarEntrada(svg);
    return svg;
  }

  /** Mapa de calor: filas = generaciones, columnas = 6 valores + total. */
  function calor(cont, o) {
    const filas = o.filas;
    const fila = 22, cab = 26;
    const alto = cab + filas.length * fila + 6;
    const { svg, ancho } = lienzo(cont, alto, o.etiqueta);
    const izq = Math.min(118, ancho * 0.3), col = (ancho - izq - 8) / 7;
    const escala = (v, lo, hi) => {
      const t = Math.max(0, Math.min(1, (v - lo) / Math.max(1, hi - lo)));
      // Rampa de una sola tinta: ámbar oscuro → oro claro.
      const a = [43, 29, 16], b = [246, 211, 138];
      return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * t)).join(',')})`;
    };
    ['I', 'II', 'III', 'IV', 'V', 'VI', 'Total'].forEach((t, i) => txt(svg, izq + col * i + col / 2, 16, t, { 'text-anchor': 'middle', 'font-size': 11, fill: C.tinta }));
    filas.forEach((f, r) => {
      const yy = cab + r * fila;
      txt(svg, izq - 8, yy + 15, f.etiqueta, { 'text-anchor': 'end', 'font-size': 11 });
      const vals = f.v.concat([f.total]);
      vals.forEach((v, c) => {
        const esTotal = c === 6;
        const fondo = v === null ? '#1d1610' : esTotal ? escala(v, o.totalMin, o.totalMax) : escala(v, o.valorMin, o.valorMax);
        const g = el('g', { class: 'tg-celda', style: `--i:${Math.min(r, 40)}` }, svg);
        el('rect', { x: izq + col * c + 1, y: yy + 1, width: col - 2, height: fila - 2, rx: 3, fill: fondo }, g);
        const claro = v !== null && ((esTotal ? (v - o.totalMin) / Math.max(1, o.totalMax - o.totalMin) : (v - o.valorMin) / Math.max(1, o.valorMax - o.valorMin)) > .55);
        txt(g, izq + col * c + col / 2, yy + 15, v === null ? '·' : String(v), { 'text-anchor': 'middle', 'font-size': 11.5, fill: claro ? '#241405' : C.tinta, 'font-weight': esTotal || f.cambiado === c ? 700 : 400 });
        if (f.cambiado === c) el('circle', { cx: izq + col * c + col - 6, cy: yy + 6, r: 2.5, fill: C.gremio }, g);
        sensible(g, f.titulo, [[esTotal ? 'Total' : 'Valor ' + ['I', 'II', 'III', 'IV', 'V', 'VI'][c], v === null ? '—' : String(v)]].concat(f.lineas || []), f.clic);
      });
    });
    animarEntrada(svg);
    return svg;
  }

  /** Caja y bigotes horizontal: [{ nombre, datos: [números], color }]. */
  function caja(cont, o) {
    const filas = o.series.filter(s => s.datos.length);
    const alto = 40 + filas.length * 64;
    const { svg, ancho } = lienzo(cont, alto, o.etiqueta);
    const m = { i: 120, d: 16 };
    const w = ancho - m.i - m.d;
    const todos = filas.flatMap(s => s.datos);
    const lo = Math.min(...todos, o.min ?? Infinity), hi = Math.max(...todos, o.max ?? -Infinity);
    const x = v => m.i + ((v - lo) / Math.max(1, hi - lo)) * w;
    for (const t of ticks(lo, hi, 6)) {
      if (t < lo || t > hi) continue;
      el('line', { x1: x(t), x2: x(t), y1: 10, y2: alto - 24, stroke: C.rejilla }, svg);
      txt(svg, x(t), alto - 8, num(t), { 'text-anchor': 'middle', 'font-size': 11 });
    }
    const res = [];
    filas.forEach((s, k) => {
      const d = s.datos.slice().sort((a, b) => a - b);
      const q = p => { const i = (d.length - 1) * p, a = Math.floor(i), b = Math.ceil(i); return d[a] + (d[b] - d[a]) * (i - a); };
      const q1 = q(.25), q2 = q(.5), q3 = q(.75), iqr = q3 - q1;
      const bajo = d.find(v => v >= q1 - 1.5 * iqr), alto2 = [...d].reverse().find(v => v <= q3 + 1.5 * iqr);
      const atip = d.filter(v => v < bajo || v > alto2);
      const cy = 34 + k * 64;
      txt(svg, m.i - 10, cy + 4, s.nombre, { 'text-anchor': 'end', fill: C.tinta, 'font-size': 12.5 });
      const g = el('g', { class: 'tg-caja' }, svg);
      el('line', { x1: x(bajo), x2: x(q1), y1: cy, y2: cy, stroke: s.color, 'stroke-width': 2 }, g);
      el('line', { x1: x(q3), x2: x(alto2), y1: cy, y2: cy, stroke: s.color, 'stroke-width': 2 }, g);
      el('line', { x1: x(bajo), x2: x(bajo), y1: cy - 8, y2: cy + 8, stroke: s.color, 'stroke-width': 2 }, g);
      el('line', { x1: x(alto2), x2: x(alto2), y1: cy - 8, y2: cy + 8, stroke: s.color, 'stroke-width': 2 }, g);
      el('rect', { x: x(q1), y: cy - 15, width: Math.max(2, x(q3) - x(q1)), height: 30, rx: 4, fill: s.color, 'fill-opacity': .28, stroke: s.color, 'stroke-width': 2 }, g);
      el('line', { x1: x(q2), x2: x(q2), y1: cy - 15, y2: cy + 15, stroke: C.tinta, 'stroke-width': 2.5 }, g);
      for (const v of atip) el('circle', { cx: x(v), cy, r: 4, fill: 'none', stroke: s.color, 'stroke-width': 2 }, g);
      const lineas = [['Mediana', num(q2, 1)], ['Cuartil 1 – 3', num(q1, 1) + ' – ' + num(q3, 1)], ['Rango habitual', num(bajo) + ' – ' + num(alto2)], ['Atípicos', atip.length ? atip.join(', ') : 'ninguno'], ['Generaciones', String(d.length)]];
      el('rect', { x: m.i, y: cy - 22, width: w, height: 44, fill: 'transparent' }, g);
      sensible(g, s.nombre, lineas);
      res.push({ nombre: s.nombre, q1, q2, q3, bajo, alto: alto2, atipicos: atip, n: d.length });
    });
    animarEntrada(svg);
    return res;
  }

  /** Calendario de actividad por meses: dias = { 'AAAA-MM-DD': [registros] }. */
  function calendario(cont, o) {
    cont.replaceChildren();
    const dias = o.dias;
    const claves = Object.keys(dias).sort();
    if (!claves.length) return;
    const [ay, am] = claves[0].split('-').map(Number);
    const [zy, zm] = claves[claves.length - 1].split('-').map(Number);
    const meses = [];
    for (let y = ay, mm = am; y < zy || (y === zy && mm <= zm); mm === 12 ? (y++, mm = 1) : mm++) meses.push([y, mm]);
    const nombres = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
    const rejilla = document.createElement('div');
    rejilla.className = 'tg-cal';
    const maxN = Math.max(...claves.map(k => dias[k].length));
    for (const [y, mm] of meses.slice(-o.maxMeses || -24)) {
      const mes = document.createElement('div');
      mes.className = 'tg-cal-mes';
      const t = document.createElement('p');
      t.textContent = nombres[mm - 1] + ' ' + y;
      mes.appendChild(t);
      const g = document.createElement('div');
      g.className = 'tg-cal-dias';
      const primero = (new Date(Date.UTC(y, mm - 1, 1)).getUTCDay() + 6) % 7; // lunes = 0
      for (let i = 0; i < primero; i++) g.appendChild(document.createElement('i'));
      const largo = new Date(Date.UTC(y, mm, 0)).getUTCDate();
      for (let d = 1; d <= largo; d++) {
        const clave = `${y}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const regs = dias[clave];
        const b = document.createElement(regs ? 'button' : 'i');
        if (regs) {
          b.type = 'button';
          b.className = 'tg-cal-dia activo';
          b.style.setProperty('--n', String(0.35 + 0.65 * regs.length / maxN));
          const mejor = Math.max(...regs.map(r => r.total ?? 0));
          if (o.legendario && regs.some(o.legendario)) b.classList.add('legendario');
          b.textContent = String(d);
          b.setAttribute('aria-label', `${d} de ${nombres[mm - 1]} de ${y}: ${regs.length} ${regs.length === 1 ? 'generación' : 'generaciones'}, mejor total ${mejor}`);
          b.addEventListener('click', () => o.alElegir(clave, regs, b));
        } else {
          b.className = 'tg-cal-dia';
          b.textContent = String(d);
        }
        g.appendChild(b);
      }
      mes.appendChild(g);
      rejilla.appendChild(mes);
    }
    cont.appendChild(rejilla);
  }

  /** Puntos anónimos en una recta (tú entre el gremio). */
  function puntos(cont, o) {
    const alto = 92;
    const { svg, ancho } = lienzo(cont, alto, o.etiqueta);
    svg.style.marginTop = '14px';
    const m = { i: 18, d: 18 };
    const w = ancho - m.i - m.d;
    const vals = o.puntos.map(p => p.valor).concat(o.refs.map(r => r.valor)).filter(v => v !== null);
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const pad = Math.max(.5, (hi - lo) * .12);
    lo -= pad; hi += pad;
    const x = v => m.i + ((v - lo) / (hi - lo)) * w;
    el('line', { x1: m.i, x2: m.i + w, y1: 46, y2: 46, stroke: C.eje, 'stroke-width': 2 }, svg);
    for (const t of ticks(lo, hi, 5)) {
      if (t < lo || t > hi) continue;
      el('line', { x1: x(t), x2: x(t), y1: 42, y2: 50, stroke: C.eje }, svg);
      txt(svg, x(t), 76, num(t, o.decimales || 0), { 'text-anchor': 'middle', 'font-size': 11 });
    }
    let previo = -1e9, fila = 0;
    for (const r of o.refs.filter(r => r.valor !== null).sort((a, b) => a.valor - b.valor)) {
      fila = x(r.valor) - previo < 70 ? fila + 1 : 0;
      previo = x(r.valor);
      el('line', { x1: x(r.valor), x2: x(r.valor), y1: 18 - fila * 12, y2: 58, stroke: r.color, 'stroke-width': 2, 'stroke-dasharray': '4 3' }, svg);
      txt(svg, x(r.valor), 12 - fila * 12, r.nombre, { 'text-anchor': 'middle', 'font-size': 11, fill: C.tinta });
    }
    o.puntos.forEach(p => {
      const g = el('g', null, svg);
      el('circle', { cx: x(p.valor), cy: 46, r: p.yo ? 9 : 6, fill: p.yo ? C.yo : C.gremio, 'fill-opacity': p.yo ? 1 : .6, stroke: '#16100b', 'stroke-width': 2, class: p.yo ? 'tg-yo' : '' }, g);
      if (p.tip) sensible(g, p.tip[0], p.tip[1]);
    });
    animarEntrada(svg);
  }

  /** Tabla de datos accesible para un gráfico: cabecera + filas de texto. */
  function tabla(cont, cabecera, filas) {
    const det = document.createElement('details');
    det.className = 'tg-datos';
    const s = document.createElement('summary');
    s.textContent = 'Ver los datos en tabla';
    det.appendChild(s);
    const t = document.createElement('table');
    const th = t.createTHead().insertRow();
    for (const c of cabecera) { const x = document.createElement('th'); x.textContent = c; th.appendChild(x); }
    const tb = t.createTBody();
    for (const f of filas) { const r = tb.insertRow(); for (const c of f) r.insertCell().textContent = c; }
    det.appendChild(t);
    cont.appendChild(det);
  }

  window.TG = { C, barras, linea, calor, caja, calendario, puntos, tabla, tip, num, pct, quieto };
})();
