/*
 * Estadísticas del Gremio · gráficos en SVG propios (sin librerías externas).
 *
 * Cada gráfico: valores exactos en el tooltip, porcentaje cuando tiene
 * sentido, clic en una categoría → onClick(item) (la página muestra los
 * personajes que la forman) y botón «Ver como tabla» con la alternativa
 * accesible. La paleta categórica está validada para daltonismo sobre el
 * pergamino (#efe2c0) y se asigna siempre en el mismo orden.
 */
(function (global) {
    'use strict';
    /** Icono SVG de iconos.js (cadena vacía si no está cargado; nunca un emoji). */
    const ico = n => (global.BonfyrIconos ? global.BonfyrIconos.svg(n) : '');
    const NS = 'http://www.w3.org/2000/svg';
    const CAT = ['#2f6fb8', '#c8561e', '#16866f', '#b8860b', '#b8487a', '#3f7f1f', '#6b4fc4', '#b8302f'];
    const OTRO = '#8c7d68';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
    const fmt = (n, d = 1) => (n == null || Number.isNaN(n) ? '—' : Number(n).toLocaleString('es-CL', {maximumFractionDigits: d}));
    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    /* ------------------------------------------------ escalas de color */
    function mezcla(a, b, t) {
        const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
        const c = [16, 8, 0].map(s => Math.round(((pa >> s) & 255) * (1 - t) + ((pb >> s) & 255) * t));
        return '#' + c.map(x => x.toString(16).padStart(2, '0')).join('');
    }
    /** Secuencial de un solo tono (pergamino → sepia oscuro). */
    function secuencial(t) {
        t = Math.max(0, Math.min(1, t));
        return t < .5 ? mezcla('#f3e6c3', '#c9973f', t * 2) : mezcla('#c9973f', '#5a2f10', (t - .5) * 2);
    }
    /** Divergente: rojo (por debajo) ← gris neutro → azul (por encima). */
    function divergente(t) {
        t = Math.max(-1, Math.min(1, t));
        return t < 0 ? mezcla('#d8cdb2', '#b8302f', -t) : mezcla('#d8cdb2', '#2f6fb8', t);
    }
    const colorCat = i => (i < CAT.length ? CAT[i] : OTRO);

    /* ------------------------------------------------ tooltip */
    let tipEl = null;
    function tip() {
        if (tipEl) return tipEl;
        tipEl = document.createElement('div');
        tipEl.className = 'gx-tip';
        tipEl.setAttribute('role', 'status');
        tipEl.hidden = true;
        document.body.appendChild(tipEl);
        return tipEl;
    }
    function mostrar(html, ev) {
        const t = tip();
        t.innerHTML = html;
        t.hidden = false;
        let x, y;
        if (ev && ev.clientX != null && ev.type !== 'focus') { x = ev.clientX; y = ev.clientY; } else {
            const r = (ev?.target || ev?.currentTarget)?.getBoundingClientRect?.() || {left: 0, top: 0, width: 0};
            x = r.left + r.width / 2; y = r.top;
        }
        const w = t.offsetWidth, h = t.offsetHeight;
        t.style.left = Math.max(8, Math.min(innerWidth - w - 8, x + 14)) + 'px';
        t.style.top = Math.max(8, y - h - 12 < 8 ? y + 18 : y - h - 12) + 'px';
    }
    function ocultar() { if (tipEl) tipEl.hidden = true; }

    function el(tag, attrs = {}, parent) {
        const n = document.createElementNS(NS, tag);
        for (const [k, v] of Object.entries(attrs)) if (v != null) n.setAttribute(k, v);
        if (parent) parent.appendChild(n);
        return n;
    }
    function svg(w, h, cls = '') {
        const s = el('svg', {viewBox: `0 0 ${w} ${h}`, class: 'gx-svg ' + cls, role: 'img', preserveAspectRatio: 'xMidYMid meet'});
        return s;
    }
    /** Hace interactiva una marca: tooltip, foco con teclado y clic. */
    function interactiva(node, html, item, onClick) {
        node.setAttribute('tabindex', '0');
        node.classList.add('gx-mark');
        const h = typeof html === 'function' ? html : () => html;
        node.addEventListener('pointerenter', e => mostrar(h(), e));
        node.addEventListener('pointermove', e => mostrar(h(), e));
        node.addEventListener('pointerleave', ocultar);
        node.addEventListener('focus', e => mostrar(h(), e));
        node.addEventListener('blur', ocultar);
        if (onClick && item) {
            node.classList.add('gx-click');
            node.addEventListener('click', () => { ocultar(); onClick(item); });
            node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClick(item); } });
        }
    }
    /** Envuelve el gráfico con su tabla alternativa y leyenda. */
    function montar(host, nodo, tabla, opts = {}) {
        host.innerHTML = '';
        host.classList.add('gx');
        const fig = document.createElement('figure');
        fig.className = 'gx-fig';
        if (opts.leyenda) fig.appendChild(opts.leyenda);
        const lienzo = document.createElement('div');
        lienzo.className = 'gx-lienzo';
        lienzo.appendChild(nodo);
        fig.appendChild(lienzo);
        if (tabla && tabla.filas && tabla.filas.length) {
            const det = document.createElement('details');
            det.className = 'gx-tabla';
            det.innerHTML = `<summary>Ver como tabla</summary><div class="gx-tabla-scroll"><table><thead><tr>${tabla.cols.map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${tabla.filas.map(f => `<tr>${f.map((c, i) => (i === 0 ? `<th scope="row">${esc(c)}</th>` : `<td>${esc(c)}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`;
            fig.appendChild(det);
        }
        if (opts.nota) {
            const p = document.createElement('figcaption');
            p.className = 'gx-nota';
            p.textContent = opts.nota;
            fig.appendChild(p);
        }
        host.appendChild(fig);
        if (!reduce) requestAnimationFrame(() => requestAnimationFrame(() => fig.classList.add('gx-in'))); else fig.classList.add('gx-in');
        return fig;
    }
    function vacio(host, texto = 'Todavía no hay datos suficientes para este gráfico.') {
        host.innerHTML = `<div class="gx-vacio">${ico('floron')}<p>${esc(texto)}</p></div>`;
    }
    function leyenda(items, onToggle) {
        const d = document.createElement('div');
        d.className = 'gx-leyenda';
        items.forEach((it, i) => {
            const b = document.createElement(onToggle ? 'button' : 'span');
            b.className = 'gx-ley';
            if (onToggle) { b.type = 'button'; b.setAttribute('aria-pressed', it.oculto ? 'false' : 'true'); b.addEventListener('click', () => onToggle(it, i, b)); }
            b.innerHTML = `<i style="background:${esc(it.color)}"></i>${esc(it.label)}`;
            d.appendChild(b);
        });
        return d;
    }

    /* ------------------------------------------------ barras horizontales */
    function barras(host, filas, o = {}) {
        if (!filas.length) return vacio(host, o.vacio);
        const max = o.max ?? Math.max(...filas.map(f => Math.abs(f.value)), 1);
        const total = o.total ?? filas.reduce((s, f) => s + Math.max(0, f.value), 0);
        const lista = document.createElement('div');
        lista.className = 'gx-barras' + (o.compacto ? ' compacto' : '');
        const f2 = o.fmt || (v => fmt(v, 1));
        filas.forEach((f, i) => {
            const fila = document.createElement('div');
            fila.className = 'gx-fila';
            const w = Math.max(f.value ? 1.5 : 0, (Math.abs(f.value) / max) * 100);
            const color = f.color || o.color || (o.colores ? colorCat(i) : '#8a5a2b');
            const p = total && o.porcentaje !== false ? ` · ${fmt((f.value / total) * 100, 1)} %` : '';
            fila.innerHTML = `${f.img ? `<img class="gx-ava" src="${esc(f.img)}" alt="" loading="lazy" decoding="async">` : ''}<span class="gx-etq" title="${esc(f.label)}">${esc(f.label)}</span>
                <span class="gx-pista"><span class="gx-barra${f.value < 0 ? ' neg' : ''}" style="--w:${w}%;--c:${esc(color)};--d:${Math.min(i, 20) * 25}ms"></span></span>
                <span class="gx-val">${esc(f2(f.value, f))}${f.sub ? `<small>${esc(f.sub)}</small>` : ''}</span>`;
            interactiva(fila, () => `<strong>${esc(f.label)}</strong><br>${esc(f2(f.value, f))}${esc(p)}${f.nota ? '<br><em>' + esc(f.nota) + '</em>' : ''}${o.onClick && f.ids?.length ? '<br><small>Clic para ver los personajes</small>' : ''}`, f, o.onClick && f.ids?.length ? o.onClick : null);
            lista.appendChild(fila);
        });
        return montar(host, lista, {cols: [o.colEtiqueta || 'Categoría', o.colValor || 'Valor', ...(total && o.porcentaje !== false ? ['%'] : [])],
            filas: filas.map(f => [f.label, f2(f.value, f), ...(total && o.porcentaje !== false ? [fmt((f.value / total) * 100, 1) + ' %'] : [])])}, o);
    }

    /* ------------------------------------------------ columnas / histograma */
    function columnas(host, bins, o = {}) {
        if (!bins.length || !bins.some(b => b.value)) return vacio(host, o.vacio);
        const W = Math.max(320, bins.length * 34), H = o.alto || 210, pl = 30, pb = 34, pt = 14;
        const s = svg(W, H, 'gx-col');
        const max = Math.max(...bins.map(b => b.value), 1);
        const bw = (W - pl - 6) / bins.length;
        const total = bins.reduce((a, b) => a + b.value, 0);
        [0, .5, 1].forEach(t => {
            const y = H - pb - t * (H - pb - pt);
            el('line', {x1: pl, x2: W, y1: y, y2: y, class: 'gx-grid'}, s);
            el('text', {x: pl - 6, y: y + 4, class: 'gx-eje', 'text-anchor': 'end'}, s).textContent = fmt(max * t, 0);
        });
        bins.forEach((b, i) => {
            const h = (b.value / max) * (H - pb - pt);
            const g = el('g', {}, s);
            el('rect', {x: pl + i * bw, y: pt, width: bw, height: H - pb - pt, fill: 'transparent'}, g);
            const r = el('rect', {x: pl + i * bw + 2, y: H - pb - h, width: Math.max(2, bw - 4), height: Math.max(0, h), rx: 3,
                fill: b.color || o.color || (b.destacado ? '#7a2e35' : '#a9741f'), class: 'gx-colbar', style: `--d:${i * 22}ms`}, g);
            r.style.transformOrigin = `0 ${H - pb}px`;
            if (b.value && (bins.length <= 16 || b.value === max)) el('text', {x: pl + i * bw + bw / 2, y: H - pb - h - 4, class: 'gx-lbl', 'text-anchor': 'middle'}, g).textContent = fmt(b.value, 0);
            if (bins.length <= 24 || i % Math.ceil(bins.length / 16) === 0) el('text', {x: pl + i * bw + bw / 2, y: H - pb + 15, class: 'gx-eje', 'text-anchor': 'middle'}, g).textContent = b.label;
            interactiva(g, `<strong>${esc(o.prefijo || '')}${esc(b.label)}</strong><br>${fmt(b.value, 0)} ${esc(o.unidad || 'personajes')}${total ? ' · ' + fmt((b.value / total) * 100, 1) + ' %' : ''}${b.nota ? '<br><em>' + esc(b.nota) + '</em>' : ''}`, b, o.onClick && b.ids?.length ? o.onClick : null);
        });
        if (o.ejeX) el('text', {x: W / 2, y: H - 2, class: 'gx-eje', 'text-anchor': 'middle'}, s).textContent = o.ejeX;
        return montar(host, s, {cols: [o.ejeX || 'Valor', o.unidad || 'Personajes'], filas: bins.map(b => [b.label, b.value])}, o);
    }

    /* ------------------------------------------------ barras apiladas */
    function apiladas(host, filas, claves, o = {}) {
        if (!filas.length) return vacio(host, o.vacio);
        let ocultas = new Set();
        const pintar = () => {
            const lista = document.createElement('div');
            lista.className = 'gx-barras gx-apil';
            const tot = f => claves.reduce((s, k) => s + (ocultas.has(k.key) ? 0 : (f.partes[k.key]?.value || 0)), 0);
            const max = o.relativo ? 1 : Math.max(...filas.map(tot), 1);
            filas.forEach(f => {
                const t = tot(f);
                const fila = document.createElement('div');
                fila.className = 'gx-fila';
                fila.innerHTML = `<span class="gx-etq" title="${esc(f.label)}">${esc(f.label)}</span><span class="gx-pista gx-pila"></span><span class="gx-val">${fmt(t, 0)}</span>`;
                const pista = fila.querySelector('.gx-pila');
                claves.forEach((k, i) => {
                    const v = ocultas.has(k.key) ? 0 : (f.partes[k.key]?.value || 0);
                    if (!v) return;
                    const seg = document.createElement('span');
                    seg.className = 'gx-seg';
                    seg.style.width = ((o.relativo ? v / (t || 1) : v / max) * 100) + '%';
                    seg.style.background = k.color || colorCat(i);
                    interactiva(seg, `<strong>${esc(f.label)} · ${esc(k.label)}</strong><br>${fmt(v, 0)} de ${fmt(t, 0)} (${fmt((v / (t || 1)) * 100, 1)} %)`, f.partes[k.key], o.onClick);
                    pista.appendChild(seg);
                });
                lista.appendChild(fila);
            });
            const ley = leyenda(claves.map((k, i) => ({...k, color: k.color || colorCat(i), oculto: ocultas.has(k.key)})), k => {
                ocultas.has(k.key) ? ocultas.delete(k.key) : ocultas.add(k.key);
                pintar();
            });
            montar(host, lista, {cols: ['', ...claves.map(k => k.label)], filas: filas.map(f => [f.label, ...claves.map(k => f.partes[k.key]?.value || 0)])}, {...o, leyenda: ley});
        };
        pintar();
    }

    /* ------------------------------------------------ radar */
    function radar(host, series, ejes, o = {}) {
        if (!series.length) return vacio(host, o.vacio);
        const S = 300, c = S / 2, R = S / 2 - 46;
        const min = o.min ?? 0, max = o.max ?? 20;
        const s = svg(S, S, 'gx-radar');
        const ang = i => -Math.PI / 2 + (i * 2 * Math.PI) / ejes.length;
        const pto = (i, v) => { const r = ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * R; return [c + Math.cos(ang(i)) * r, c + Math.sin(ang(i)) * r]; };
        [.25, .5, .75, 1].forEach(t => el('polygon', {points: ejes.map((_, i) => { const a = ang(i); return [c + Math.cos(a) * R * t, c + Math.sin(a) * R * t].join(','); }).join(' '), class: 'gx-radar-anillo'}, s));
        ejes.forEach((e, i) => {
            const a = ang(i);
            el('line', {x1: c, y1: c, x2: c + Math.cos(a) * R, y2: c + Math.sin(a) * R, class: 'gx-grid'}, s);
            el('text', {x: c + Math.cos(a) * (R + 22), y: c + Math.sin(a) * (R + 22) + 4, class: 'gx-radar-eje', 'text-anchor': 'middle'}, s).textContent = e.label;
        });
        el('text', {x: c + 4, y: c - R * .5 - 2, class: 'gx-eje'}, s).textContent = fmt(min + (max - min) * .5, 0);
        el('text', {x: c + 4, y: c - R - 2, class: 'gx-eje'}, s).textContent = fmt(max, 0);
        series.forEach((se, si) => {
            const color = se.color || colorCat(si);
            const pts = ejes.map((e, i) => se.valores[e.key] == null ? null : pto(i, se.valores[e.key]));
            if (pts.some(p => p === null)) return;
            el('polygon', {points: pts.map(p => p.join(',')).join(' '), fill: color, 'fill-opacity': se.punteado ? 0 : .16, stroke: color, 'stroke-width': 2,
                'stroke-dasharray': se.punteado ? '5 4' : null, class: 'gx-radar-area'}, s);
            pts.forEach((p, i) => {
                const dot = el('circle', {cx: p[0], cy: p[1], r: 4.5, fill: color, stroke: '#efe2c0', 'stroke-width': 2}, s);
                interactiva(dot, `<strong>${esc(se.label)}</strong><br>${esc(ejes[i].label)}: ${fmt(se.valores[ejes[i].key], 1)}`, null, null);
            });
        });
        const ley = series.length > 1 ? leyenda(series.map((x, i) => ({label: x.label, color: x.color || colorCat(i)}))) : null;
        return montar(host, s, {cols: ['Atributo', ...series.map(x => x.label)], filas: ejes.map(e => [e.label, ...series.map(x => fmt(x.valores[e.key], 1))])}, {...o, leyenda: ley});
    }

    /* ------------------------------------------------ líneas y áreas */
    function lineas(host, series, etiquetas, o = {}) {
        const vis = series.filter(x => x.puntos.some(v => v != null));
        if (!vis.length || etiquetas.length < 2) return vacio(host, o.vacio || 'Hace falta más de un periodo con datos para dibujar la evolución.');
        const W = 640, H = o.alto || 240, pl = 52, pr = 14, pt = 14, pb = 30;
        const s = svg(W, H, 'gx-lin');
        const todos = vis.flatMap(x => x.puntos).filter(v => v != null);
        let ymin = o.ymin ?? Math.min(0, ...todos), ymax = o.ymax ?? Math.max(...todos, 1);
        if (ymax === ymin) ymax = ymin + 1;
        const X = i => pl + (i / (etiquetas.length - 1)) * (W - pl - pr);
        const Y = v => H - pb - ((v - ymin) / (ymax - ymin)) * (H - pb - pt);
        const f2 = o.fmt || (v => fmt(v, 1));
        for (let t = 0; t <= 4; t++) {
            const v = ymin + ((ymax - ymin) * t) / 4;
            el('line', {x1: pl, x2: W - pr, y1: Y(v), y2: Y(v), class: 'gx-grid'}, s);
            el('text', {x: pl - 6, y: Y(v) + 4, class: 'gx-eje', 'text-anchor': 'end'}, s).textContent = o.ejeFmt ? o.ejeFmt(v) : fmt(v, 0);
        }
        const paso = Math.ceil(etiquetas.length / 10);
        etiquetas.forEach((e, i) => { if (i % paso === 0 || i === etiquetas.length - 1) el('text', {x: X(i), y: H - 10, class: 'gx-eje', 'text-anchor': 'middle'}, s).textContent = e; });
        vis.forEach((se, si) => {
            const color = se.color || colorCat(si);
            let d = '', a = '';
            se.puntos.forEach((v, i) => {
                if (v == null) return;
                d += (d ? 'L' : 'M') + X(i) + ',' + Y(v);
            });
            if (o.area) {
                const idx = se.puntos.map((v, i) => (v == null ? null : i)).filter(i => i != null);
                a = `M${X(idx[0])},${Y(Math.max(ymin, 0))}` + idx.map(i => `L${X(i)},${Y(se.puntos[i])}`).join('') + `L${X(idx[idx.length - 1])},${Y(Math.max(ymin, 0))}Z`;
                el('path', {d: a, fill: color, 'fill-opacity': .14}, s);
            }
            const path = el('path', {d, fill: 'none', stroke: color, 'stroke-width': 2.4, 'stroke-linejoin': 'round', 'stroke-dasharray': se.punteado ? '6 4' : null, class: 'gx-linea'}, s);
            if (!reduce) { const L = 2400; path.style.strokeDasharray = se.punteado ? '6 4' : `${L}`; if (!se.punteado) { path.style.strokeDashoffset = L; requestAnimationFrame(() => { path.style.transition = 'stroke-dashoffset 1.1s ease'; path.style.strokeDashoffset = 0; }); } }
            if (etiquetas.length <= 40) se.puntos.forEach((v, i) => { if (v != null) el('circle', {cx: X(i), cy: Y(v), r: 3, fill: color, stroke: '#efe2c0', 'stroke-width': 1.5}, s); });
        });
        // Cruz de lectura: una franja invisible por periodo.
        const cruz = el('line', {class: 'gx-cruz', y1: pt, y2: H - pb, x1: -10, x2: -10}, s);
        etiquetas.forEach((e, i) => {
            const w = (W - pl - pr) / Math.max(1, etiquetas.length - 1);
            const r = el('rect', {x: X(i) - w / 2, y: pt, width: w, height: H - pb - pt, fill: 'transparent'}, s);
            const html = () => `<strong>${esc(e)}</strong>` + vis.map((se, si) => `<br><i class="gx-dot" style="background:${esc(se.color || colorCat(si))}"></i>${esc(se.label)}: ${se.puntos[i] == null ? 'sin dato' : esc(f2(se.puntos[i]))}`).join('');
            r.addEventListener('pointerenter', ev => { cruz.setAttribute('x1', X(i)); cruz.setAttribute('x2', X(i)); mostrar(html(), ev); });
            r.addEventListener('pointermove', ev => mostrar(html(), ev));
            r.addEventListener('pointerleave', () => { ocultar(); cruz.setAttribute('x1', -10); cruz.setAttribute('x2', -10); });
            if (o.onClick) { r.classList.add('gx-click'); r.addEventListener('click', () => o.onClick({label: e, i})); }
        });
        const ley = vis.length > 1 ? leyenda(vis.map((x, i) => ({label: x.label, color: x.color || colorCat(i)}))) : null;
        return montar(host, s, {cols: ['Periodo', ...vis.map(x => x.label)], filas: etiquetas.map((e, i) => [e, ...vis.map(x => (x.puntos[i] == null ? '—' : f2(x.puntos[i])))])}, {...o, leyenda: ley});
    }

    /* ------------------------------------------------ mapa de calor / matriz */
    function calor(host, filas, cols, celda, o = {}) {
        if (!filas.length || !cols.length) return vacio(host, o.vacio);
        const wrap = document.createElement('div');
        wrap.className = 'gx-calor-scroll' + (o.completo ? ' completo' : '');
        const t = document.createElement('table');
        t.className = 'gx-calor' + (o.diagonal ? ' diag' : '');
        let max = 0, min = 0;
        filas.forEach((f, r) => cols.forEach((c, k) => { const x = celda(r, k); if (x && x.v != null) { max = Math.max(max, x.v); min = Math.min(min, x.v); } }));
        const head = `<thead><tr><th></th>${cols.map(c => `<th scope="col"><span>${esc(c.label || c)}</span></th>`).join('')}</tr></thead>`;
        t.innerHTML = head + '<tbody></tbody>';
        const tb = t.querySelector('tbody');
        filas.forEach((f, r) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `<th scope="row" title="${esc(f.label || f)}">${f.img ? `<img src="${esc(f.img)}" alt="" loading="lazy">` : ''}<span>${esc(f.label || f)}</span></th>`;
            cols.forEach((c, k) => {
                const x = celda(r, k);
                const td = document.createElement('td');
                if (!x || x.v == null) { td.className = 'nada'; td.textContent = x?.vacio ?? ''; if (x?.titulo) td.title = x.titulo; tr.appendChild(td); return; }
                const tt = o.divergente ? x.v / (Math.max(Math.abs(min), Math.abs(max)) || 1) : (max ? x.v / max : 0);
                td.style.background = o.divergente ? divergente(tt) : secuencial(tt);
                td.style.color = (o.divergente ? Math.abs(tt) > .55 : tt > .55) ? '#fff8e6' : '#2b2118';
                td.textContent = x.texto ?? (x.v ? fmt(x.v, 1) : '');
                if (x.marca) td.classList.add('marca');
                interactiva(td, `<strong>${esc(f.label || f)} · ${esc(c.label || c)}</strong><br>${esc(x.tip ?? fmt(x.v, 1))}`, x, o.onClick && x.ids?.length ? o.onClick : null);
                tr.appendChild(td);
            });
            tb.appendChild(tr);
        });
        wrap.appendChild(t);
        return montar(host, wrap, null, o);
    }

    /* ------------------------------------------------ dispersión / burbujas */
    function dispersion(host, puntos, o = {}) {
        const P = puntos.filter(p => p.x != null && p.y != null);
        if (P.length < 2) return vacio(host, o.vacio);
        const W = 520, H = 340, pl = 44, pb = 38, pt = 12, pr = 14;
        const s = svg(W, H, 'gx-disp');
        const xs = P.map(p => p.x), ys = P.map(p => p.y);
        let [x0, x1] = [o.xmin ?? Math.min(...xs), o.xmax ?? Math.max(...xs)], [y0, y1] = [o.ymin ?? Math.min(...ys), o.ymax ?? Math.max(...ys)];
        if (x0 === x1) { x0--; x1++; } if (y0 === y1) { y0--; y1++; }
        const X = v => pl + ((v - x0) / (x1 - x0)) * (W - pl - pr), Y = v => H - pb - ((v - y0) / (y1 - y0)) * (H - pb - pt);
        for (let t = 0; t <= 4; t++) {
            const vx = x0 + ((x1 - x0) * t) / 4, vy = y0 + ((y1 - y0) * t) / 4;
            el('line', {x1: X(vx), x2: X(vx), y1: pt, y2: H - pb, class: 'gx-grid'}, s);
            el('line', {x1: pl, x2: W - pr, y1: Y(vy), y2: Y(vy), class: 'gx-grid'}, s);
            el('text', {x: X(vx), y: H - pb + 15, class: 'gx-eje', 'text-anchor': 'middle'}, s).textContent = fmt(vx, 0);
            el('text', {x: pl - 6, y: Y(vy) + 4, class: 'gx-eje', 'text-anchor': 'end'}, s).textContent = fmt(vy, 0);
        }
        if (o.ejeX) el('text', {x: (W + pl) / 2, y: H - 4, class: 'gx-eje fuerte', 'text-anchor': 'middle'}, s).textContent = o.ejeX;
        if (o.ejeY) el('text', {x: 12, y: (H - pb) / 2, class: 'gx-eje fuerte', 'text-anchor': 'middle', transform: `rotate(-90 12 ${(H - pb) / 2})`}, s).textContent = o.ejeY;
        // Puntos que coinciden: se agrupan en uno más grande (con todos sus nombres).
        const grupos = new Map();
        P.forEach(p => { const k = p.x + '|' + p.y; if (!grupos.has(k)) grupos.set(k, []); grupos.get(k).push(p); });
        const rmax = Math.max(...[...grupos.values()].map(g => g.length));
        [...grupos.values()].forEach(g => {
            const p = g[0];
            const r = o.radio ? o.radio(g) : 5 + (g.length - 1) * (10 / Math.max(1, rmax - 1 || 1));
            const c = el('circle', {cx: X(p.x), cy: Y(p.y), r, fill: p.color || '#7a2e35', 'fill-opacity': .72, stroke: '#efe2c0', 'stroke-width': 2, class: 'gx-punto'}, s);
            interactiva(c, `<strong>${esc(g.map(x => x.label).slice(0, 8).join(', '))}${g.length > 8 ? '…' : ''}</strong><br>${esc(o.ejeX || 'x')}: ${fmt(p.x, 1)} · ${esc(o.ejeY || 'y')}: ${fmt(p.y, 1)}${g.length > 1 ? '<br>' + g.length + ' personajes' : ''}`,
                {label: g.map(x => x.label).join(', '), ids: g.map(x => x.id)}, o.onClick);
        });
        if (o.diagonal) el('line', {x1: X(Math.max(x0, y0)), y1: Y(Math.max(x0, y0)), x2: X(Math.min(x1, y1)), y2: Y(Math.min(x1, y1)), class: 'gx-diag'}, s);
        return montar(host, s, {cols: ['Personaje', o.ejeX || 'x', o.ejeY || 'y'], filas: P.map(p => [p.label, fmt(p.x, 1), fmt(p.y, 1)])}, o);
    }

    /* ------------------------------------------------ cajas y bigotes */
    function cajas(host, grupos, o = {}) {
        const G = grupos.filter(g => g.valores.length);
        if (!G.length) return vacio(host, o.vacio);
        const W = 640, fila = 34, pl = 120, pr = 20, H = G.length * fila + 34;
        const s = svg(W, H, 'gx-cajas');
        const all = G.flatMap(g => g.valores);
        const v0 = o.min ?? Math.min(...all), v1 = o.max ?? Math.max(...all);
        const X = v => pl + ((v - v0) / ((v1 - v0) || 1)) * (W - pl - pr);
        for (let v = Math.ceil(v0); v <= v1; v += Math.max(1, Math.round((v1 - v0) / 8))) {
            el('line', {x1: X(v), x2: X(v), y1: 4, y2: H - 24, class: 'gx-grid'}, s);
            el('text', {x: X(v), y: H - 8, class: 'gx-eje', 'text-anchor': 'middle'}, s).textContent = fmt(v, 0);
        }
        const q = (a, t) => { const p = (a.length - 1) * t, l = Math.floor(p), h = Math.ceil(p); return a[l] + (a[h] - a[l]) * (p - l); };
        G.forEach((g, i) => {
            const a = g.valores.slice().sort((x, y) => x - y);
            const y = 10 + i * fila + fila / 2;
            const [mn, q1, md, q3, mx] = [a[0], q(a, .25), q(a, .5), q(a, .75), a[a.length - 1]];
            const gg = el('g', {}, s);
            el('text', {x: pl - 8, y: y + 4, class: 'gx-eje fuerte', 'text-anchor': 'end'}, gg).textContent = g.label;
            el('line', {x1: X(mn), x2: X(mx), y1: y, y2: y, class: 'gx-bigote'}, gg);
            el('line', {x1: X(mn), x2: X(mn), y1: y - 6, y2: y + 6, class: 'gx-bigote'}, gg);
            el('line', {x1: X(mx), x2: X(mx), y1: y - 6, y2: y + 6, class: 'gx-bigote'}, gg);
            el('rect', {x: X(q1), y: y - 10, width: Math.max(2, X(q3) - X(q1)), height: 20, rx: 3, fill: g.color || colorCat(i), 'fill-opacity': .3, stroke: g.color || colorCat(i), 'stroke-width': 1.6}, gg);
            el('line', {x1: X(md), x2: X(md), y1: y - 10, y2: y + 10, stroke: g.color || colorCat(i), 'stroke-width': 3}, gg);
            const m = a.reduce((x, z) => x + z, 0) / a.length;
            el('path', {d: `M${X(m)},${y - 5}l5,5l-5,5l-5,-5z`, fill: '#2b2118'}, gg);
            interactiva(gg, `<strong>${esc(g.label)}</strong> (${a.length})<br>Mín ${fmt(mn)} · Q1 ${fmt(q1)} · Mediana ${fmt(md)} · Q3 ${fmt(q3)} · Máx ${fmt(mx)}<br>Media ${fmt(m)} (el rombo)`, g, o.onClick && g.ids ? o.onClick : null);
        });
        return montar(host, s, {cols: ['Grupo', 'n', 'Mín', 'Q1', 'Mediana', 'Q3', 'Máx', 'Media'], filas: G.map(g => {
            const a = g.valores.slice().sort((x, y) => x - y);
            return [g.label, a.length, a[0], fmt(q(a, .25)), fmt(q(a, .5)), fmt(q(a, .75)), a[a.length - 1], fmt(a.reduce((x, z) => x + z, 0) / a.length)];
        })}, o);
    }

    /* ------------------------------------------------ treemap */
    function treemap(host, filas, o = {}) {
        const F = filas.filter(f => f.value > 0).sort((a, b) => b.value - a.value);
        if (!F.length) return vacio(host, o.vacio);
        const W = 640, H = o.alto || 300;
        const total = F.reduce((s, f) => s + f.value, 0);
        const rects = [];
        // Algoritmo «squarified» (Bruls et al.)
        function peor(fila, lado) {
            const s = fila.reduce((a, b) => a + b.a, 0);
            const mx = Math.max(...fila.map(x => x.a)), mn = Math.min(...fila.map(x => x.a));
            return Math.max((lado * lado * mx) / (s * s), (s * s) / (lado * lado * mn));
        }
        let x = 0, y = 0, w = W, h = H;
        let items = F.map(f => ({f, a: (f.value / total) * W * H}));
        while (items.length) {
            const lado = Math.min(w, h);
            let fila = [items[0]], i = 1;
            while (i < items.length && peor([...fila, items[i]], lado) <= peor(fila, lado)) { fila.push(items[i]); i++; }
            const s = fila.reduce((a, b) => a + b.a, 0);
            if (w >= h) { const ancho = s / h; let yy = y; fila.forEach(it => { const alto = it.a / ancho; rects.push({...it, x, y: yy, w: ancho, h: alto}); yy += alto; }); x += ancho; w -= ancho; }
            else { const alto = s / w; let xx = x; fila.forEach(it => { const ancho = it.a / alto; rects.push({...it, x: xx, y, w: ancho, h: alto}); xx += ancho; }); y += alto; h -= alto; }
            items = items.slice(i);
        }
        const s = svg(W, H, 'gx-tree');
        rects.forEach((r, i) => {
            const g = el('g', {}, s);
            el('rect', {x: r.x + 1, y: r.y + 1, width: Math.max(0, r.w - 2), height: Math.max(0, r.h - 2), rx: 4, fill: r.f.color || colorCat(i), 'fill-opacity': .85}, g);
            if (r.w > 60 && r.h > 26) {
                el('text', {x: r.x + 7, y: r.y + 17, class: 'gx-tree-t'}, g).textContent = r.f.label.length > r.w / 7 ? r.f.label.slice(0, Math.floor(r.w / 7) - 1) + '…' : r.f.label;
                if (r.h > 42) el('text', {x: r.x + 7, y: r.y + 33, class: 'gx-tree-v'}, g).textContent = (o.fmt ? o.fmt(r.f.value) : fmt(r.f.value, 0)) + ' · ' + fmt((r.f.value / total) * 100, 1) + ' %';
            }
            interactiva(g, `<strong>${esc(r.f.label)}</strong><br>${esc(o.fmt ? o.fmt(r.f.value) : fmt(r.f.value, 0))} · ${fmt((r.f.value / total) * 100, 1)} %`, r.f, o.onClick && r.f.ids?.length ? o.onClick : null);
        });
        return montar(host, s, {cols: ['Categoría', 'Valor', '%'], filas: F.map(f => [f.label, o.fmt ? o.fmt(f.value) : f.value, fmt((f.value / total) * 100, 1) + ' %'])}, o);
    }

    /* ------------------------------------------------ calendario de actividad */
    function calendario(host, conteo, o = {}) {
        const fechas = Object.keys(conteo).sort();
        if (!fechas.length) return vacio(host, o.vacio);
        const ini = new Date(fechas[0] + 'T12:00:00'), fin = new Date((o.hasta || fechas[fechas.length - 1]) + 'T12:00:00');
        ini.setDate(ini.getDate() - ((ini.getDay() + 6) % 7));
        const dias = [];
        for (let d = new Date(ini); d <= fin; d.setDate(d.getDate() + 1)) dias.push(d.toISOString().slice(0, 10));
        const semanas = Math.ceil(dias.length / 7);
        const C = 13, W = semanas * (C + 2) + 30, H = 7 * (C + 2) + 22;
        const s = svg(W, H, 'gx-cal');
        const max = Math.max(...Object.values(conteo), 1);
        let mesAnt = '';
        dias.forEach((d, i) => {
            const sem = Math.floor(i / 7), dia = i % 7;
            const v = conteo[d] || 0;
            const r = el('rect', {x: 28 + sem * (C + 2), y: 16 + dia * (C + 2), width: C, height: C, rx: 2, fill: v ? secuencial(.25 + (v / max) * .75) : '#e3d4ae'}, s);
            const mes = d.slice(0, 7);
            if (dia === 0 && mes !== mesAnt) { mesAnt = mes; el('text', {x: 28 + sem * (C + 2), y: 11, class: 'gx-eje'}, s).textContent = new Date(d + 'T12:00:00').toLocaleDateString('es-CL', {month: 'short'}); }
            if (v) interactiva(r, `<strong>${new Date(d + 'T12:00:00').toLocaleDateString('es-CL', {weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'})}</strong><br>${v} ${esc(o.unidad || 'registros')}`, {label: d, ids: o.ids?.[d] || []}, o.onClick);
        });
        ['L', '', 'X', '', 'V', '', 'D'].forEach((t, i) => { if (t) el('text', {x: 2, y: 26 + i * (C + 2), class: 'gx-eje'}, s).textContent = t; });
        return montar(host, s, {cols: ['Día', o.unidad || 'Registros'], filas: fechas.map(f => [f, conteo[f]])}, o);
    }

    /* ------------------------------------------------ red de relaciones */
    function red(host, nodos, enlaces, o = {}) {
        if (!nodos.length) return vacio(host, o.vacio);
        const W = o.ancho || 760, H = o.alto || 520;
        const N = nodos.map((n, i) => ({...n, x: W / 2 + Math.cos(i * 2.4) * (40 + i * 3), y: H / 2 + Math.sin(i * 2.4) * (40 + i * 3), vx: 0, vy: 0}));
        const idx = new Map(N.map((n, i) => [n.id, i]));
        const E = enlaces.filter(e => idx.has(e.a) && idx.has(e.b)).map(e => ({...e, s: idx.get(e.a), t: idx.get(e.b)}));
        // Simulación de fuerzas sencilla (repulsión + muelles + gravedad al centro).
        for (let it = 0; it < 320; it++) {
            const alfa = 1 - it / 320;
            for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) {
                let dx = N[j].x - N[i].x, dy = N[j].y - N[i].y, d2 = dx * dx + dy * dy || .01;
                const f = (1800 / d2) * alfa;
                const d = Math.sqrt(d2);
                dx /= d; dy /= d;
                N[i].vx -= dx * f; N[i].vy -= dy * f; N[j].vx += dx * f; N[j].vy += dy * f;
            }
            E.forEach(e => {
                const a = N[e.s], b = N[e.t];
                const dx = b.x - a.x, dy = b.y - a.y, d = Math.sqrt(dx * dx + dy * dy) || .01;
                const f = ((d - 70) / d) * .06 * alfa;
                a.vx += dx * f; a.vy += dy * f; b.vx -= dx * f; b.vy -= dy * f;
            });
            N.forEach(n => {
                n.vx += (W / 2 - n.x) * .004 * alfa; n.vy += (H / 2 - n.y) * .004 * alfa;
                n.x += n.vx; n.y += n.vy; n.vx *= .6; n.vy *= .6;
                n.x = Math.max(24, Math.min(W - 24, n.x)); n.y = Math.max(24, Math.min(H - 24, n.y));
            });
        }
        const s = svg(W, H, 'gx-red');
        const defs = el('defs', {}, s);
        const gE = el('g', {class: 'gx-red-enlaces'}, s), gN = el('g', {}, s);
        const lineas = E.map(e => {
            const l = el('line', {x1: N[e.s].x, y1: N[e.s].y, x2: N[e.t].x, y2: N[e.t].y, stroke: e.color || OTRO, 'stroke-width': e.grosor || 2.2, 'stroke-linecap': 'round', class: 'gx-red-l'}, gE);
            interactiva(l, `<strong>${esc(N[e.s].label)} y ${esc(N[e.t].label)}</strong><br>${esc(e.texto || '')}`, null, null);
            return l;
        });
        let sel = null;
        const vecinos = i => new Set(E.filter(e => e.s === i || e.t === i).flatMap(e => [e.s, e.t]));
        const circulos = N.map((n, i) => {
            const g = el('g', {class: 'gx-red-n', transform: `translate(${n.x},${n.y})`}, gN);
            const r = 9 + Math.min(10, (n.grado || 0) * 2);
            if (n.img) {
                const cid = 'gxc' + Math.random().toString(36).slice(2);
                const cp = el('clipPath', {id: cid}, defs);
                el('circle', {r}, cp);
                el('circle', {r: r + 2.5, fill: n.color || '#a9741f'}, g);
                el('image', {href: n.img, x: -r, y: -r, width: r * 2, height: r * 2, 'clip-path': `url(#${cid})`, preserveAspectRatio: 'xMidYMid slice'}, g);
            } else el('circle', {r, fill: n.color || '#a9741f', stroke: '#efe2c0', 'stroke-width': 2}, g);
            if (o.nombres !== false) el('text', {y: r + 12, class: 'gx-red-t', 'text-anchor': 'middle'}, g).textContent = n.label.length > 16 ? n.label.slice(0, 15) + '…' : n.label;
            interactiva(g, `<strong>${esc(n.label)}</strong>${n.sub ? '<br>' + esc(n.sub) : ''}<br>${n.grado || 0} lazos`, n, it => {
                sel = sel === i ? null : i;
                const v = sel == null ? null : vecinos(i);
                circulos.forEach((c, k) => c.classList.toggle('apagado', v != null && !v.has(k)));
                lineas.forEach((l, k) => l.classList.toggle('apagado', sel != null && E[k].s !== i && E[k].t !== i));
                if (o.onSelect) o.onSelect(sel == null ? null : n);
            });
            // Arrastrar un nodo.
            g.addEventListener('pointerdown', ev => {
                const pt = s.createSVGPoint();
                const mover = e2 => {
                    pt.x = e2.clientX; pt.y = e2.clientY;
                    const p = pt.matrixTransform(s.getScreenCTM().inverse());
                    n.x = p.x; n.y = p.y;
                    g.setAttribute('transform', `translate(${n.x},${n.y})`);
                    E.forEach((e, k) => { if (e.s === i) { lineas[k].setAttribute('x1', n.x); lineas[k].setAttribute('y1', n.y); } if (e.t === i) { lineas[k].setAttribute('x2', n.x); lineas[k].setAttribute('y2', n.y); } });
                };
                const soltar = () => { removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar); };
                addEventListener('pointermove', mover);
                addEventListener('pointerup', soltar);
                ev.preventDefault();
            });
            return g;
        });
        return montar(host, s, {cols: ['Personaje A', 'Personaje B', 'Vínculo'], filas: E.map(e => [N[e.s].label, N[e.t].label, e.texto || ''])}, o);
    }

    /* ================================================ gráficos «divertidos»
       Pensados para mirar, no para leer números: retratos, iconos, estandartes,
       monedas. Todos tienen tooltip, teclado y su tabla alternativa. */

    /** Mosaico de retratos: cada personaje una ficha con el aro del color de su grupo. */
    function mosaico(host, items, o = {}) {
        if (!items.length) return vacio(host, o.vacio);
        const caja = document.createElement('div');
        caja.className = 'gx-mosaico';
        items.forEach((it, i) => {
            const a = document.createElement(o.href ? 'a' : 'span');
            a.className = 'gx-tesela';
            if (o.href) a.href = o.href(it);
            a.style.setProperty('--c', it.color || '#a9741f');
            a.style.setProperty('--d', Math.min(i, 120) * 8 + 'ms');
            a.innerHTML = it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy" decoding="async">` : `<span>${esc((it.label || '?').slice(0, 1))}</span>`;
            interactiva(a, `<strong>${esc(it.label)}</strong>${it.sub ? '<br>' + esc(it.sub) : ''}`, null, null);
            caja.appendChild(a);
        });
        return montar(host, caja, {cols: ['Personaje', o.colSub || 'Detalle'], filas: items.map(it => [it.label, it.sub || ''])}, o);
    }

    /**
     * Registro censal: una fila por categoría con su icono, el nombre completo,
     * una barra a la misma escala para todas, la cantidad exacta, el porcentaje
     * sobre el total filtrado y el acceso a la lista de personajes.
     * filas: [{label, value, ids, iconoHtml}] · o.total = total filtrado.
     */
    function censo(host, filas, o = {}) {
        filas = filas.filter(f => f.value > 0);
        const total = o.total ?? filas.reduce((a, f) => a + f.value, 0);
        if (!filas.length || !total) return vacio(host, o.vacio || 'Ningún aventurero cumple los filtros: no hay censo que mostrar.');
        const max = Math.max(...filas.map(f => f.value));
        const unidad = o.unidad || 'personajes';
        const reg = document.createElement('div');
        reg.className = 'gx-censo';
        reg.setAttribute('role', 'list');
        reg.innerHTML = `<div class="gx-censo-cab" aria-hidden="true"><span></span><span>${esc(o.colLabel || 'Linaje')}</span><span>Población</span><span>Cantidad</span><span>Del total</span><span></span></div>`;
        filas.forEach((f, i) => {
            const pct = (f.value / total) * 100;
            const fila = document.createElement('div');
            fila.className = 'gx-censo-fila';
            fila.setAttribute('role', 'listitem');
            fila.style.setProperty('--w', (f.value / max) * 100 + '%');
            fila.style.setProperty('--d', i * 55 + 'ms');
            const puede = o.onClick && f.ids?.length;
            fila.innerHTML = `<span class="gx-censo-ico">${f.iconoHtml || ''}</span>
                <span class="gx-censo-nombre">${esc(f.label)}</span>
                <span class="gx-censo-barra"><i></i></span>
                <b class="gx-censo-n">${fmt(f.value, 0)}</b>
                <span class="gx-censo-pct">${fmt(pct, pct < 10 ? 1 : 0)} %</span>
                ${puede ? `<button type="button" class="gx-censo-ver" aria-label="Ver los ${fmt(f.value, 0)} ${esc(unidad)} de ${esc(f.label)}">Ver lista</button>` : '<span></span>'}`;
            const tip = `<strong>${esc(f.label)}</strong><br>${fmt(f.value, 0)} de ${fmt(total, 0)} ${esc(unidad)} (${fmt(pct, 1)} %)${i ? `<br>Puesto ${i + 1} del censo` : '<br>El linaje más numeroso'}${f.extra ? '<br>' + esc(f.extra) : ''}${puede ? '<br><small>Clic o Intro para ver la lista</small>' : ''}`;
            interactiva(fila, tip, f, puede ? o.onClick : null);
            const btn = fila.querySelector('.gx-censo-ver');
            if (btn) { btn.tabIndex = -1; btn.addEventListener('click', e => { e.stopPropagation(); ocultar(); o.onClick(f); }); }
            fila.setAttribute('aria-label', `${f.label}: ${fmt(f.value, 0)} ${unidad}, ${fmt(pct, 1)} % del total${puede ? '. Pulsa Intro para ver la lista' : ''}`);
            reg.appendChild(fila);
        });
        const nota = o.nota || `Total del censo filtrado: ${fmt(total, 0)} ${unidad}. Las barras comparten la misma escala (la más larga = ${fmt(max, 0)}).`;
        return montar(host, reg, {cols: [o.colLabel || 'Linaje', 'Cantidad', '% del total'], filas: filas.map(f => [f.label, fmt(f.value, 0), fmt((f.value / total) * 100, 1) + ' %'])}, {...o, nota});
    }

    /** Estandartes colgantes: el largo de la tela es el número. */
    function estandartes(host, filas, o = {}) {
        filas = filas.filter(f => f.value > 0);
        if (!filas.length) return vacio(host, o.vacio);
        const max = Math.max(...filas.map(f => f.value));
        const fila = document.createElement('div');
        fila.className = 'gx-estandartes';
        filas.forEach((f, i) => {
            const b = document.createElement('div');
            b.className = 'gx-estandarte';
            b.style.setProperty('--h', (28 + (f.value / max) * 72) + '%');
            b.style.setProperty('--c', f.color || colorCat(i % CAT.length));
            b.style.setProperty('--d', i * 60 + 'ms');
            b.innerHTML = `<span class="gx-tela"><span class="gx-emblema">${f.iconoHtml || ico('estrella')}</span><b>${fmt(f.value, 0)}</b></span><span class="gx-est-nombre">${esc(f.label)}</span>`;
            interactiva(b, `<strong>${esc(f.label)}</strong><br>${fmt(f.value, 0)} ${esc(o.unidad || 'personajes')}${o.onClick && f.ids?.length ? '<br><small>Clic para verlos</small>' : ''}`, f, o.onClick && f.ids?.length ? o.onClick : null);
            fila.appendChild(b);
        });
        return montar(host, fila, {cols: ['Categoría', 'Personajes'], filas: filas.map(f => [f.label, fmt(f.value, 0)])}, o);
    }

    /** La fila del gremio: siluetas o retratos a escala por altura, con marcas de metros. */
    function filaAlturas(host, items, o = {}) {
        if (!items.length) return vacio(host, o.vacio);
        const maxA = Math.max(2.2, ...items.map(i => i.altura));
        const caja = document.createElement('div');
        caja.className = 'gx-filaalt';
        const reglas = [0.5, 1, 1.5, 2, 2.5, 3].filter(m => m <= maxA).map(m => `<span class="gx-regla" style="bottom:${(m / maxA) * 100}%"><em>${fmt(m, 1)} m</em></span>`).join('');
        caja.innerHTML = `<div class="gx-reglas">${reglas}</div>`;
        const gente = document.createElement('div');
        gente.className = 'gx-gente';
        items.forEach((it, i) => {
            const p = document.createElement('div');
            p.className = 'gx-persona';
            p.style.setProperty('--h', (it.altura / maxA) * 100 + '%');
            p.style.setProperty('--d', i * 45 + 'ms');
            p.innerHTML = `${it.img ? `<img src="${esc(it.img)}" alt="" loading="lazy">` : '<span class="gx-silueta" aria-hidden="true"></span>'}<small>${esc(it.label)}</small>`;
            interactiva(p, `<strong>${esc(it.label)}</strong><br>${fmt(it.altura, 2)} m${it.sub ? '<br>' + esc(it.sub) : ''}`, it, o.onClick || null);
            gente.appendChild(p);
        });
        caja.appendChild(gente);
        return montar(host, caja, {cols: ['Personaje', 'Altura (m)'], filas: items.map(i => [i.label, fmt(i.altura, 2)])}, o);
    }

    /** Montones de monedas: cada columna es un tesoro. */
    function tesoros(host, filas, o = {}) {
        filas = filas.filter(f => f.value > 0);
        if (!filas.length) return vacio(host, o.vacio);
        const max = Math.max(...filas.map(f => f.value));
        const caja = document.createElement('div');
        caja.className = 'gx-tesoros';
        filas.forEach((f, i) => {
            const n = Math.max(1, Math.round((f.value / max) * 18));
            const t = document.createElement('div');
            t.className = 'gx-tesoro';
            let monedas = '';
            for (let k = 0; k < n; k++) monedas += `<i style="--d:${i * 50 + k * 35}ms"></i>`;
            t.innerHTML = `${i === 0 ? `<span class="gx-corona">${ico('corona')}</span>` : ''}<span class="gx-pila-oro">${monedas}</span>${f.img ? `<img src="${esc(f.img)}" alt="" loading="lazy">` : `<span class="gx-sin-img">${ico('linaje')}</span>`}<small>${esc(f.label)}</small><b>${esc(o.fmt ? o.fmt(f.value) : fmt(f.value, 0))}</b>`;
            interactiva(t, `<strong>${esc(f.label)}</strong><br>${esc(o.fmt ? o.fmt(f.value) : fmt(f.value, 0))}`, f, o.onClick && f.ids?.length ? o.onClick : null);
            caja.appendChild(t);
        });
        return montar(host, caja, {cols: ['Personaje', 'Valor'], filas: filas.map(f => [f.label, o.fmt ? o.fmt(f.value) : fmt(f.value, 0)])}, o);
    }

    /** Medidor de media luna (0–max) con aguja. */
    function medidor(host, valor, o = {}) {
        if (valor == null) return vacio(host, o.vacio);
        const max = o.max ?? 100, t = Math.max(0, Math.min(1, valor / max));
        const W = 240, H = 140, cx = 120, cy = 124, R = 96;
        const s = svg(W, H, 'gx-medidor');
        const arco = (a0, a1, color, w) => {
            const p = a => [cx + Math.cos(Math.PI * (1 - a)) * R, cy - Math.sin(Math.PI * (1 - a)) * R];
            const [x0, y0] = p(a0), [x1, y1] = p(a1);
            return el('path', {d: `M${x0},${y0} A${R},${R} 0 0 1 ${x1},${y1}`, stroke: color, 'stroke-width': w, fill: 'none', 'stroke-linecap': 'round'}, s);
        };
        arco(0, 1, '#dccaa0', 18);
        (o.tramos || [[0, .4, '#b8302f'], [.4, .7, '#b8860b'], [.7, 1, '#3f7f1f']]).forEach(([a, b, c]) => arco(a, b, c, 6).setAttribute('opacity', '.55'));
        const lleno = arco(0, Math.max(.001, t), o.color || '#a9741f', 18);
        lleno.classList.add('gx-medidor-lleno');
        const ag = el('g', {class: 'gx-aguja', style: `--a:${-90 + t * 180}deg`}, s);
        el('line', {x1: cx, y1: cy, x2: cx, y2: cy - R + 14, stroke: '#4a2f1e', 'stroke-width': 3, 'stroke-linecap': 'round'}, ag);
        el('circle', {cx, cy, r: 7, fill: '#4a2f1e'}, s);
        el('text', {x: cx, y: cy - 30, class: 'gx-medidor-v', 'text-anchor': 'middle'}, s).textContent = o.texto || fmt(valor, 0) + (o.unidad || '');
        interactiva(s, `<strong>${esc(o.titulo || '')}</strong><br>${esc(o.detalle || '')}`, null, null);
        return montar(host, s, null, o);
    }

    /** Dona simple con leyenda interactiva (partes de un todo, pocas categorías). */
    function dona(host, partes, o = {}) {
        partes = partes.filter(p => p.value > 0);
        if (!partes.length) return vacio(host, o.vacio);
        const total = partes.reduce((a, p) => a + p.value, 0);
        const S = 220, c = S / 2, R = 92, r = 58;
        const s = svg(S, S, 'gx-dona');
        let a0 = -Math.PI / 2;
        partes.forEach((p, i) => {
            const a1 = a0 + (p.value / total) * Math.PI * 2 - 0.012;
            const big = a1 - a0 > Math.PI ? 1 : 0;
            const P = (rad, a) => [c + Math.cos(a) * rad, c + Math.sin(a) * rad];
            const [x0, y0] = P(R, a0), [x1, y1] = P(R, a1), [x2, y2] = P(r, a1), [x3, y3] = P(r, a0);
            const path = el('path', {d: `M${x0},${y0} A${R},${R} 0 ${big} 1 ${x1},${y1} L${x2},${y2} A${r},${r} 0 ${big} 0 ${x3},${y3}Z`, fill: p.color || colorCat(i), stroke: '#efe2c0', 'stroke-width': 2, class: 'gx-porcion', style: `--d:${i * 80}ms`}, s);
            interactiva(path, `<strong>${esc(p.label)}</strong><br>${fmt(p.value, 0)} (${fmt((p.value / total) * 100, 1)} %)`, p, o.onClick && p.ids?.length ? o.onClick : null);
            a0 = a1 + 0.012;
        });
        el('text', {x: c, y: c + 2, class: 'gx-dona-v', 'text-anchor': 'middle'}, s).textContent = fmt(total, 0);
        el('text', {x: c, y: c + 22, class: 'gx-eje', 'text-anchor': 'middle'}, s).textContent = o.centro || 'en total';
        const ley = leyenda(partes.map((p, i) => ({label: `${p.label} · ${fmt(p.value, 0)}`, color: p.color || colorCat(i)})));
        return montar(host, s, {cols: ['Categoría', 'Valor', '%'], filas: partes.map(p => [p.label, fmt(p.value, 0), fmt((p.value / total) * 100, 1) + ' %'])}, {...o, leyenda: ley});
    }

    global.BonfyrGraficos = {CAT, OTRO, colorCat, secuencial, divergente, esc, fmt, mostrar, ocultar, barras, columnas, apiladas, radar, lineas, calor, dispersion, cajas, treemap, calendario, red, vacio, leyenda, mosaico, censo, estandartes, filaAlturas, tesoros, medidor, dona};
})(window);
